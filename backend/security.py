import base64
import hashlib
import hmac
import os


PBKDF2_PREFIX = "pbkdf2_sha256"
PBKDF2_ITERATIONS = 390000


def hash_password(password: str) -> str:
    password = password or ""
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return f"{PBKDF2_PREFIX}${PBKDF2_ITERATIONS}${base64.b64encode(salt).decode('ascii')}${base64.b64encode(digest).decode('ascii')}"


def is_password_hashed(password: str | None) -> bool:
    return isinstance(password, str) and password.startswith(f"{PBKDF2_PREFIX}$")


def verify_password(password: str, stored_password: str | None) -> bool:
    if not stored_password:
        return False

    if not is_password_hashed(stored_password):
        return hmac.compare_digest((password or "").encode("utf-8"), stored_password.encode("utf-8"))

    try:
        _, iterations, encoded_salt, encoded_digest = stored_password.split("$", 3)
        salt = base64.b64decode(encoded_salt.encode("ascii"))
        expected_digest = base64.b64decode(encoded_digest.encode("ascii"))
        candidate_digest = hashlib.pbkdf2_hmac(
            "sha256",
            (password or "").encode("utf-8"),
            salt,
            int(iterations),
        )
        return hmac.compare_digest(candidate_digest, expected_digest)
    except Exception:
        return False
