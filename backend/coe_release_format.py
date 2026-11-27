"""Signed interchange format shared by the isolated and public COE deployments."""
import base64
import binascii
import hashlib
import io
import json
import os
import re
import zipfile
import zlib
from pathlib import Path
from typing import Annotated, Literal

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.serialization import load_pem_private_key, load_pem_public_key
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError, model_validator

MAX_ZIP = 10 * 1024 * 1024
MAX_PAYLOAD = 8 * 1024 * 1024
SIGNING_CONTEXT = b"college-coe-results-v1\x00"
Identifier = Annotated[str, StringConstraints(min_length=1, max_length=120)]
Hash = Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{64}$")]


class ReleaseResult(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code_hash: Hash
    exam_candidate: Hash | None = None
    status: Literal["graded", "absent"]
    grade: Annotated[str, StringConstraints(min_length=1, max_length=12)]
    percent: Annotated[str, StringConstraints(pattern=r"^[0-9]{1,3}(\.[0-9]{1,2})?$")] | None
    passed: bool
    marks: dict[Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,24}$")],
                Annotated[str, StringConstraints(pattern=r"^[0-9]{1,5}(\.[0-9]{1,2})?$")]] = Field(max_length=20)


class Release(BaseModel):
    model_config = ConfigDict(extra="forbid")
    format: Literal[1] = 1
    issuer: Identifier
    paper_id: int = Field(gt=0)
    sequence: int = Field(gt=0)
    exam: Identifier
    subject_code: Identifier
    subject: Identifier
    academic_year: Identifier
    results: list[ReleaseResult] = Field(min_length=1, max_length=50000)

    @model_validator(mode="after")
    def validate_unique(self):
        if len({row.code_hash for row in self.results}) != len(self.results):
            raise ValueError("Duplicate result lookup codes.")
        return self


def code_digest(code):
    if not re.fullmatch(r"[A-Za-z0-9_-]{27}", code):
        return None
    try:
        if len(base64.urlsafe_b64decode(code + "=")) != 20:
            return None
    except (ValueError, binascii.Error):
        return None
    return hashlib.sha256(code.encode("ascii")).hexdigest()


def load_key(env, private=False):
    location = os.getenv(env)
    if not location:
        raise ValueError("Result release signing is not configured.")
    with Path(location).open("rb") as handle:
        contents = handle.read(32769)
    if len(contents) > 32768:
        raise ValueError("Result release key is too large.")
    key = load_pem_private_key(contents, password=None) if private else load_pem_public_key(contents)
    if not isinstance(key, Ed25519PrivateKey if private else Ed25519PublicKey):
        raise ValueError("An Ed25519 key is required.")
    return key


def pack_release(release, signer):
    payload = release.model_dump_json().encode("utf-8")
    if len(payload) > MAX_PAYLOAD:
        raise ValueError("Result payload is too large.")
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w", zipfile.ZIP_DEFLATED) as package:
        package.writestr("results.json", payload)
        package.writestr("signature.ed25519", signer.sign(SIGNING_CONTEXT + payload))
    value = stream.getvalue()
    if len(value) > MAX_ZIP:
        raise ValueError("Result ZIP is too large.")
    return value


def unpack_release(raw, key):
    if len(raw) > MAX_ZIP:
        raise ValueError("Result ZIP is too large.")
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as package:
            entries = package.infolist()
            bounds = {"results.json": MAX_PAYLOAD, "signature.ed25519": 64}
            if len(entries) != 2 or {entry.filename for entry in entries} != set(bounds):
                raise ValueError("The result ZIP contains unexpected files.")
            if any(entry.file_size > bounds[entry.filename] or entry.flag_bits & 1
                   or entry.compress_type not in (zipfile.ZIP_DEFLATED, zipfile.ZIP_STORED) for entry in entries):
                raise ValueError("The result ZIP contains an invalid entry.")
            with package.open("results.json") as handle:
                payload = handle.read(MAX_PAYLOAD + 1)
            with package.open("signature.ed25519") as handle:
                signature = handle.read(65)
        if len(payload) > MAX_PAYLOAD or len(signature) != 64:
            raise ValueError("The result ZIP contains an invalid payload.")
        key.verify(signature, SIGNING_CONTEXT + payload)
        release = Release.model_validate_json(payload)
    except (zipfile.BadZipFile, InvalidSignature, ValidationError, RuntimeError, NotImplementedError,
            EOFError, ValueError, OSError, zlib.error) as exc:
        raise ValueError("The result ZIP is invalid or its signature could not be verified.") from exc
    return release, hashlib.sha256(payload).hexdigest()
