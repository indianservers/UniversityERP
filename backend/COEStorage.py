"""Optional S3-compatible storage for encrypted COE document blobs.

The database remains the compatibility fallback. Objects are always encrypted by
COEScansRouter before they reach this adapter; this module never handles plaintext.
"""
import os


def configured() -> bool:
    return bool(os.getenv("ERP_COE_STORAGE_BUCKET", "").strip())


def health() -> dict:
    if not configured():
        return {"configured": False, "dependency_available": True, "ready": False}
    try:
        import boto3  # noqa: F401
    except ImportError:
        return {"configured": True, "dependency_available": False, "ready": False}
    return {"configured": True, "dependency_available": True, "ready": True}


def _client():
    if not configured():
        return None
    try:
        import boto3
    except ImportError as exc:
        raise RuntimeError("ERP_COE_STORAGE_BUCKET requires the optional boto3 dependency.") from exc
    kwargs = {"region_name": os.getenv("ERP_COE_STORAGE_REGION", "us-east-1").strip() or "us-east-1"}
    endpoint = os.getenv("ERP_COE_STORAGE_ENDPOINT", "").strip()
    if endpoint:
        kwargs["endpoint_url"] = endpoint
    access = os.getenv("ERP_COE_STORAGE_ACCESS_KEY", "").strip()
    secret = os.getenv("ERP_COE_STORAGE_SECRET_KEY", "").strip()
    if access and secret:
        kwargs.update(aws_access_key_id=access, aws_secret_access_key=secret)
    return boto3.client("s3", **kwargs)


def put(key: str, content: bytes) -> str | None:
    client = _client()
    if client is None:
        return None
    response = client.put_object(
        Bucket=os.environ["ERP_COE_STORAGE_BUCKET"].strip(),
        Key=key,
        Body=content,
        ContentType="application/octet-stream",
        ServerSideEncryption=os.getenv("ERP_COE_STORAGE_SSE", "AES256").strip() or "AES256",
    )
    return response.get("ETag", "").strip('"') or None


def get(key: str) -> bytes:
    client = _client()
    if client is None:
        raise RuntimeError("COE object storage is not configured.")
    response = client.get_object(Bucket=os.environ["ERP_COE_STORAGE_BUCKET"].strip(), Key=key)
    return response["Body"].read()

