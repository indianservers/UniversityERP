"""Exam-network COE publication and signed export."""
import base64
import csv
import io
import hmac
import json
import os
import secrets
from decimal import Decimal

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.serialization import Encoding, PrivateFormat, NoEncryption
from fastapi import APIRouter, Depends, HTTPException, Response as APIResponse
from pydantic import Field
from starlette.responses import Response

from COEMarksRouter import HOLD_STATUSES, batch_for, check_access, ensure_current_snapshot, marks_workspace, verified_revision
from COERouter import audit
from COEScansRouter import require_controller
from CollegeAcademicsRouter import AcademicInput, MarksEntry, attempt_details, json_object, require_exam_receipt, save_result, workspace
from coe_release_format import Release, ReleaseResult, code_digest, load_key, pack_release, unpack_release
from AuthRouter import require_roles

router = APIRouter(prefix="/api/coe/releases", tags=["COE result release"])
TABLE = "coe_result_releases"
ERP_SIGNATURE_CONTEXT = b"college-coe-erp-results-v1\x00"
erp_router = APIRouter(prefix="/api/college-exam-workspace", tags=["College examination workspace"])


def ensure_tables(conn):
    with conn.cursor() as cursor:
        cursor.execute("""CREATE TABLE IF NOT EXISTS coe_result_releases (
            offering_id BIGINT NOT NULL, sequence INT NOT NULL,
            package LONGBLOB NOT NULL, codes JSON NOT NULL, published_by VARCHAR(50) NOT NULL,
            published_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (offering_id,sequence),
            FOREIGN KEY (offering_id) REFERENCES college_exam_offerings(id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
    conn.commit()


class Publish(AcademicInput):
    revision: int


def latest_release(cursor, offering_id):
    cursor.execute("""SELECT sequence,codes FROM coe_result_releases
        WHERE offering_id=%s ORDER BY sequence DESC LIMIT 1""", (offering_id,))
    return cursor.fetchone()


def candidate_link(signer, issuer, paper, attempt_type, student_id):
    # The public service receives a scoped pseudonym, never the student identifier.
    payload = json.dumps([issuer, paper["academic_year"], paper["name"], attempt_type, student_id],
                         ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    seed = signer.private_bytes(Encoding.Raw, PrivateFormat.Raw, NoEncryption())
    return hmac.digest(seed, b"coe-public-exam-candidate-v1\x00" + payload, "sha256").hex()


def public_marks(official):
    private_codes = {item["code"] for item in official["rules"]["components"]
                     if item["kind"] in {"internal", "assignment"}}
    return {code: format(abs(Decimal(value)), "f") for code, value in official["marks"].items()
            if code not in private_codes}


@router.get("/papers/{offering_id}")
def history(offering_id: int, user: dict = Depends(require_controller)):
    with marks_workspace(release=True) as cursor:
        check_access(cursor, offering_id, user)
        cursor.execute("""SELECT sequence,published_by,published_at FROM coe_result_releases
            WHERE offering_id=%s ORDER BY sequence DESC""", (offering_id,))
        return cursor.fetchall()


@router.post("/papers/{offering_id}")
def publish(offering_id: int, payload: Publish, user: dict = Depends(require_controller)):
    with marks_workspace(write=True, release=True) as cursor:
        paper = check_access(cursor, offering_id, user)
        batch = batch_for(cursor, offering_id)
        previous = latest_release(cursor, offering_id)
        if batch and batch["state"] == "published" and previous and payload.revision in (batch["revision"], batch["revision"] - 1):
            return {"state": "published", "revision": batch["revision"], "sequence": previous["sequence"]}
        verified_revision(batch, payload.revision)
        if batch["state"] != "transferred":
            raise HTTPException(409, "Transfer the approved marks before publishing.")
        issuer = os.getenv("COE_RELEASE_ISSUER", "").strip()
        if not issuer:
            raise HTTPException(503, "Configure the exam-network release issuer.")
        try:
            signer = load_key("COE_RELEASE_PRIVATE_KEY", private=True)
        except (OSError, TypeError, ValueError) as exc:
            raise HTTPException(503, "Configure the exam-network Ed25519 private key.") from exc
        sequence = previous["sequence"] + 1 if previous else 1
        previous_codes = json_object(previous["codes"]) if previous else {}
        codes = {}
        results = []
        ids = []
        snapshot = ensure_current_snapshot(cursor, paper, batch)
        for attempt_id, result in snapshot.items():
            if result["status"] in HOLD_STATUSES:
                continue
            attempt = attempt_details(cursor, int(attempt_id))
            require_exam_receipt(cursor, attempt)
            cursor.execute("""SELECT id,status,source_reference,result_data FROM college_exam_result_versions
                WHERE attempt_id=%s ORDER BY revision DESC LIMIT 1""", (int(attempt_id),))
            version = cursor.fetchone()
            expected_id = result.get("result_version_id")
            if (not version or version["status"] != "approved"
                    or (expected_id is not None and version["id"] != expected_id)
                    or not version["source_reference"].startswith((f"COE:{offering_id}:", "COE "))):
                raise HTTPException(409, "A transferred result was changed. Reconcile it before publishing.")
            official = json_object(version["result_data"])
            official_marks = {code: Decimal(value) for code, value in official["marks"].items()}
            if (official.get("result_status", "graded") != result["status"]
                    or official_marks != {code: Decimal(value) for code, value in result["marks"].items()}):
                raise HTTPException(409, "The college marks do not match the approved COE snapshot.")
            token = previous_codes.get(attempt_id, {}).get("code") or secrets.token_urlsafe(20)
            codes[attempt_id] = {"student_id": attempt["student_id"], "code": token, "marks": official["marks"],
                                 "enrolment_year": attempt["enrolment_year"], "enrolment_term": attempt["enrolment_term"]}
            results.append(ReleaseResult(code_hash=code_digest(token),
                                         exam_candidate=candidate_link(signer, issuer, paper, attempt["attempt_type"], attempt["student_id"]),
                                         status=result["status"], grade=official["grade"],
                                         percent=official["percent"], passed=official["passed"],
                                         marks=public_marks(official)))
            ids.append(version["id"])
        try:
            archive = pack_release(Release(
                issuer=issuer, paper_id=offering_id, sequence=sequence, exam=paper["name"], subject_code=paper["code"],
                subject=paper["title"], academic_year=paper["academic_year"], results=results,
            ), signer)
        except ValueError as exc:
            raise HTTPException(422, "This result batch cannot be packaged.") from exc
        cursor.executemany("""UPDATE college_exam_result_versions SET status='published',published_by=%s,
            published_at=CURRENT_TIMESTAMP WHERE id=%s""", [(user["username"], version_id) for version_id in ids])
        cursor.execute("""INSERT INTO coe_result_releases (offering_id,sequence,package,codes,published_by)
            VALUES (%s,%s,%s,%s,%s)""", (offering_id, sequence, archive, json.dumps(codes), user["username"]))
        revision = payload.revision + 1
        cursor.execute("UPDATE coe_marks_batches SET state='published',revision=%s WHERE offering_id=%s", (revision, offering_id))
        audit(cursor, offering_id, user, "Results published", {"sequence": sequence, "revision": revision})
        return {"state": "published", "revision": revision, "sequence": sequence}


class Reissue(AcademicInput):
    sequence: int = Field(gt=0)


@router.post("/papers/{offering_id}/reissue")
def reissue(offering_id: int, payload: Reissue, user: dict = Depends(require_controller)):
    from CollegeExamWorkspaceRouter import _get_offering

    with marks_workspace(write=True, release=True) as cursor:
        check_access(cursor, offering_id, user)
        paper = _get_offering(cursor, offering_id)
        cursor.execute("""SELECT sequence,package,codes FROM coe_result_releases
            WHERE offering_id=%s ORDER BY sequence DESC LIMIT 1""", (offering_id,))
        previous = cursor.fetchone()
        if not previous:
            raise HTTPException(404, "No published package is available to reissue.")
        try:
            signer = load_key("COE_RELEASE_PRIVATE_KEY", private=True)
        except (OSError, TypeError, ValueError) as exc:
            raise HTTPException(503, "Configure the exam-network Ed25519 private key.") from exc
        try:
            release, _ = unpack_release(previous["package"], signer.public_key())
        except ValueError as exc:
            raise HTTPException(409, "The previous package could not be verified with the configured signing key.") from exc
        if (release.issuer != os.getenv("COE_RELEASE_ISSUER", "").strip()
                or release.paper_id != offering_id or release.sequence != previous["sequence"]):
            raise HTTPException(409, "The previous package does not match this issuer and paper.")
        if all(item.exam_candidate for item in release.results):
            return {"sequence": release.sequence, "status": "current"}
        if payload.sequence != release.sequence:
            raise HTTPException(409, "Reload the release history before reissuing.")
        codes = json_object(previous["codes"])
        candidates = {code_digest(entry["code"]): entry["student_id"] for entry in codes.values()}
        if set(candidates) != {item.code_hash for item in release.results}:
            raise HTTPException(409, "The previous package and private distribution do not match.")
        for item in release.results:
            item.exam_candidate = candidate_link(signer, release.issuer,
                {"academic_year": release.academic_year, "name": release.exam},
                paper["attempt_type"], candidates[item.code_hash])
        sequence = release.sequence + 1
        release.sequence = sequence
        try:
            archive = pack_release(release, signer)
        except ValueError as exc:
            raise HTTPException(422, "The updated result package exceeds the release limit.") from exc
        cursor.execute("""INSERT INTO coe_result_releases (offering_id,sequence,package,codes,published_by)
            VALUES (%s,%s,%s,%s,%s)""", (offering_id, sequence, archive, previous["codes"], user["username"]))
        audit(cursor, offering_id, user, "Public package reissued", {"sequence": sequence, "previous_sequence": sequence - 1})
        return {"sequence": sequence, "status": "reissued"}


def download_headers(filename):
    return {"Content-Disposition": f'attachment; filename="{filename}"', "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff"}


@router.get("/papers/{offering_id}/{sequence}/erp")
def download_erp_results(offering_id: int, sequence: int, user: dict = Depends(require_controller)):
    from CollegeExamWorkspaceRouter import _get_offering, roster_paper

    with marks_workspace(release=True) as cursor:
        check_access(cursor, offering_id, user)
        cursor.execute("SELECT package,codes FROM coe_result_releases WHERE offering_id=%s AND sequence=%s",
                       (offering_id, sequence))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(404, "Release not found.")
        try:
            signer = load_key("COE_RELEASE_PRIVATE_KEY", private=True)
        except (OSError, TypeError, ValueError) as exc:
            raise HTTPException(503, "Configure the exam-network Ed25519 private key.") from exc
        candidates = []
        for attempt_id, entry in json_object(row["codes"]).items():
            if "enrolment_year" not in entry:
                attempt = attempt_details(cursor, int(attempt_id))
                entry.update(enrolment_year=attempt["enrolment_year"], enrolment_term=attempt["enrolment_term"])
            candidates.append({"student_id": entry["student_id"], "enrolment_year": entry["enrolment_year"],
                               "enrolment_term": entry["enrolment_term"], "hash": code_digest(entry["code"]),
                               "marks": entry.get("marks")})
        payload = json.dumps({"paper": roster_paper(_get_offering(cursor, offering_id)), "candidates": candidates,
                              "release": base64.b64encode(row["package"]).decode("ascii")}).encode("utf-8")
        package = {"payload": base64.b64encode(payload).decode("ascii"),
                   "signature": base64.b64encode(signer.sign(ERP_SIGNATURE_CONTEXT + payload)).decode("ascii")}
        return Response(json.dumps(package), media_type="application/json",
                        headers=download_headers(f"erp-results-{offering_id}-{sequence}.json"))


class ERPResultPackage(AcademicInput):
    payload: str = Field(max_length=40 * 1024 * 1024)
    signature: str = Field(max_length=88)


@erp_router.post("/offerings/{offering_id}/public-release")
def export_affiliated_release(offering_id: int, user: dict = Depends(require_roles("admin"))):
    from CollegeExamWorkspaceRouter import _get_offering

    with workspace(write=True, coe_release=True) as cursor:
        paper = _get_offering(cursor, offering_id)
        if paper["exam_authority"] != "affiliated":
            raise HTTPException(409, "Export this paper's public release from the COE.")
        cursor.execute("""SELECT a.id,e.student_id,v.result_data
            FROM college_exam_attempts a JOIN college_enrolments e ON e.id=a.enrolment_id
            JOIN college_exam_result_versions v ON v.id=(
                SELECT p.id FROM college_exam_result_versions p WHERE p.attempt_id=a.id AND p.status='published'
                ORDER BY p.revision DESC LIMIT 1)
            WHERE a.offering_id=%s ORDER BY a.id""", (offering_id,))
        rows = cursor.fetchall()
        if not rows:
            raise HTTPException(409, "Publish at least one result before creating a public release.")
        previous = latest_release(cursor, offering_id)
        previous_codes = json_object(previous["codes"]) if previous else {}
        sequence = previous["sequence"] + 1 if previous else 1
        codes, results = {}, []
        issuer = os.getenv("COE_RELEASE_ISSUER", "").strip()
        try:
            signer = load_key("COE_RELEASE_PRIVATE_KEY", private=True)
            if not issuer:
                raise ValueError("Missing issuer")
        except (OSError, TypeError, ValueError) as exc:
            raise HTTPException(503, "Configure the public release issuer and Ed25519 private key.") from exc
        try:
            for row in rows:
                official = json_object(row["result_data"])
                token = previous_codes.get(str(row["id"]), {}).get("code") or secrets.token_urlsafe(20)
                codes[str(row["id"])] = {"student_id": row["student_id"], "code": token}
                results.append(ReleaseResult(code_hash=code_digest(token),
                                             exam_candidate=candidate_link(signer, issuer, paper, paper["attempt_type"], row["student_id"]),
                                             status=official.get("result_status", "graded"),
                                             grade=official["grade"], percent=official["percent"], passed=official["passed"],
                                             marks=public_marks(official)))
            archive = pack_release(Release(issuer=issuer, paper_id=offering_id, sequence=sequence, exam=paper["name"],
                                   subject_code=paper["code"], subject=paper["title"], academic_year=paper["academic_year"],
                                   results=results), signer)
        except ValueError as exc:
            raise HTTPException(422, "This result batch cannot be packaged.") from exc
        cursor.execute("""INSERT INTO coe_result_releases (offering_id,sequence,package,codes,published_by)
            VALUES (%s,%s,%s,%s,%s)""", (offering_id, sequence, archive, json.dumps(codes), user["username"]))
        return {"sequence": sequence}


@erp_router.post("/offerings/{offering_id}/coe-results")
def import_erp_results(offering_id: int, data: ERPResultPackage, user: dict = Depends(require_roles("admin"))):
    from CollegeExamWorkspaceRouter import _get_offering, roster_paper

    issuer = os.getenv("COE_ERP_ISSUER", "").strip()
    try:
        verifier = load_key("COE_ERP_PUBLIC_KEY")
        if not issuer:
            raise ValueError("Missing issuer")
    except (OSError, TypeError, ValueError) as exc:
        raise HTTPException(503, "Configure the trusted COE issuer and public key on the ERP.") from exc
    try:
        payload = base64.b64decode(data.payload, validate=True)
        verifier.verify(base64.b64decode(data.signature, validate=True), ERP_SIGNATURE_CONTEXT + payload)
        contents = json.loads(payload)
        archive = base64.b64decode(contents["release"], validate=True)
        release, _ = unpack_release(archive, verifier)
        candidates = {entry["hash"]: entry for entry in contents["candidates"]}
        if (release.issuer != issuer or len(contents["candidates"]) != len(candidates)
                or set(candidates) != {row.code_hash for row in release.results}):
            raise ValueError("Release details do not match.")
    except (InvalidSignature, ValueError, KeyError, TypeError) as exc:
        raise HTTPException(422, "The result package or its COE signature is invalid.") from exc
    with workspace(write=True, coe_release=True) as cursor:
        offering = _get_offering(cursor, offering_id)
        if (contents["paper"] != roster_paper(offering)
                or (release.exam, release.subject_code, release.academic_year) !=
                (offering["name"], offering["code"], offering["academic_year"])):
            raise HTTPException(422, "The result package does not match this paper.")
        previous = latest_release(cursor, offering_id)
        if previous and release.sequence <= previous["sequence"]:
            cursor.execute("SELECT package FROM coe_result_releases WHERE offering_id=%s AND sequence=%s",
                           (offering_id, release.sequence))
            stored = cursor.fetchone()
            if stored and stored["package"] == archive:
                return {"imported": 0, "sequence": release.sequence}
            raise HTTPException(409, "A release with the same or a newer sequence is already present.")
        cursor.execute("""SELECT a.id,e.student_id,e.academic_year,e.semester
            FROM college_exam_attempts a JOIN college_enrolments e ON e.id=a.enrolment_id
            WHERE a.offering_id=%s""", (offering_id,))
        attempts = {(row["student_id"], row["academic_year"], row["semester"]): row["id"] for row in cursor.fetchall()}
        seen = set()
        for result in release.results:
            candidate = candidates[result.code_hash]
            attempt_id = attempts.get((candidate["student_id"], candidate["enrolment_year"], candidate["enrolment_term"]))
            if not attempt_id or attempt_id in seen:
                raise HTTPException(422, "Each result must match a unique ERP exam registration.")
            seen.add(attempt_id)
            require_exam_receipt(cursor, attempt_details(cursor, attempt_id))
            reference = f"COE:{offering_id}:{release.sequence}"
            version = save_result(cursor, attempt_id, MarksEntry(
                source="college", source_reference=reference,
                marks=candidate["marks"] if candidate.get("marks") is not None else result.marks, result_status=result.status,
                revision_reason=f"Verified COE release {release.sequence}",
            ), user, coe_transfer=True)
            cursor.execute("SELECT result_data FROM college_exam_result_versions WHERE id=%s", (version["id"],))
            official = json_object(cursor.fetchone()["result_data"])
            if (official["grade"], official["passed"], official["percent"]) != (result.grade, result.passed, result.percent):
                raise HTTPException(409, "The ERP assessment does not match the signed COE result.")
            cursor.execute("""UPDATE college_exam_result_versions SET status='published', published_by=%s,
                published_at=CURRENT_TIMESTAMP WHERE id=%s""", (user["username"], version["id"]))
        cursor.execute("""INSERT INTO coe_result_releases (offering_id,sequence,package,codes,published_by)
            VALUES (%s,%s,%s,'{}',%s)""", (offering_id, release.sequence, archive, user["username"]))
        return {"imported": len(seen), "sequence": release.sequence}


@router.get("/papers/{offering_id}/{sequence}/zip")
def download_zip(offering_id: int, sequence: int, user: dict = Depends(require_controller)):
    with marks_workspace(release=True) as cursor:
        check_access(cursor, offering_id, user)
        return release_file(cursor, offering_id, sequence, "zip")


@router.get("/papers/{offering_id}/{sequence}/codes")
def download_codes(offering_id: int, sequence: int, user: dict = Depends(require_controller)):
    with marks_workspace(release=True) as cursor:
        check_access(cursor, offering_id, user)
        return release_file(cursor, offering_id, sequence, "codes")


@router.get("/papers/{offering_id}/{sequence}/distribution")
def view_distribution(offering_id: int, sequence: int, response: APIResponse,
                      user: dict = Depends(require_controller)):
    with marks_workspace(release=True) as cursor:
        check_access(cursor, offering_id, user)
        cursor.execute("SELECT codes FROM coe_result_releases WHERE offering_id=%s AND sequence=%s",
                       (offering_id, sequence))
        release = cursor.fetchone()
        if not release:
            raise HTTPException(404, "Release not found.")
        response.headers["Cache-Control"] = "private, no-store"
        return [{"student_id": entry["student_id"], "code": entry["code"]}
                for entry in json_object(release["codes"]).values()]


@erp_router.get("/offerings/{offering_id}/public-release/{sequence}/{kind}")
def download_affiliated_release(offering_id: int, sequence: int, kind: str,
                                user: dict = Depends(require_roles("admin"))):
    from CollegeExamWorkspaceRouter import _get_offering

    with workspace(coe_release=True) as cursor:
        if kind not in {"zip", "codes"} or _get_offering(cursor, offering_id)["exam_authority"] != "affiliated":
            raise HTTPException(404, "Release not found.")
        return release_file(cursor, offering_id, sequence, kind)


def release_file(cursor, offering_id, sequence, kind):
    column = "package" if kind == "zip" else "codes"
    cursor.execute(f"SELECT {column} FROM coe_result_releases WHERE offering_id=%s AND sequence=%s", (offering_id, sequence))
    row = cursor.fetchone()
    if not row:
        raise HTTPException(404, "Release not found.")
    if kind == "zip":
        return Response(row["package"], media_type="application/zip",
                        headers=download_headers(f"results-{offering_id}-{sequence}.zip"))
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(("student_id", "access_code"))
    for entry in json_object(row["codes"]).values():
        student = str(entry["student_id"])
        if student.lstrip().startswith(("=", "+", "-", "@")) or student.startswith(("\t", "\r", "\n")):
            student = "'" + student
        writer.writerow((student, entry["code"]))
    return Response(output.getvalue(), media_type="text/csv",
                    headers=download_headers(f"private-access-codes-{offering_id}-{sequence}.csv"))
