"""Machine-local encrypted credentials; never used for a remote MySQL host."""
import json
from pathlib import Path

from cryptography.fernet import Fernet

ROOT = Path(__file__).resolve().parent
VAULT = ROOT / '.local-school-credentials.json'
KEY = ROOT / '.local-school-credentials.key'
LOOPBACK = {'localhost', '127.0.0.1', '::1'}


def identity(config):
    if str(config.get('host', '')).lower() not in LOOPBACK:
        raise ValueError('Local migration refuses non-loopback MySQL hosts')
    return f"{int(config.get('port', 3306))}:{config['database']}"


def lookup(config):
    if str(config.get('host', '')).lower() not in LOOPBACK or not VAULT.exists():
        return None
    payload = json.loads(VAULT.read_text(encoding='utf-8'))
    encrypted = payload.get(identity(config))
    if not encrypted:
        return None
    return json.loads(Fernet(KEY.read_bytes()).decrypt(encrypted.encode()))


def save(config, credentials):
    name = identity(config)
    if not KEY.exists():
        with KEY.open('xb') as stream:
            stream.write(Fernet.generate_key())
    payload = json.loads(VAULT.read_text(encoding='utf-8')) if VAULT.exists() else {}
    payload[name] = Fernet(KEY.read_bytes()).encrypt(json.dumps(credentials).encode()).decode()
    temporary = VAULT.with_suffix('.tmp')
    temporary.write_text(json.dumps(payload, indent=2), encoding='utf-8')
    temporary.replace(VAULT)
