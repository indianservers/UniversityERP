"""Server-only encryption for school WhatsApp credentials (legacy plaintext readable)."""
import os
from cryptography.fernet import Fernet


def cipher():
    key = os.environ.get("ERP_WHATSAPP_TOKEN_KEY", "").strip()
    if not key:
        raise ValueError("WhatsApp credential encryption is not configured")
    return Fernet(key.encode())


def encrypt(value):
    return "enc:v1:" + cipher().encrypt(value.encode()).decode()


def decrypt(value):
    return cipher().decrypt(value[7:].encode()).decode() if value.startswith("enc:v1:") else value
