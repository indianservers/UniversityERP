"""Idempotent additive seed of editable built-ins into the existing template table."""
import base64
import json
from pathlib import Path


def ensure_certificate_studio_builtins(conn):
    import database
    if database.is_production_safe_mode():return
    cursor = conn.cursor(dictionary=True)
    try:
        cursor.execute('SHOW COLUMNS FROM certificate_templates')
        columns = {row['Field'] for row in cursor.fetchall()}
        for name, definition in {
            'builtin_key': 'VARCHAR(100) NULL',
            'builtin_version': 'INT NULL',
            'is_default': 'TINYINT(1) NOT NULL DEFAULT 0',
        }.items():
            if name not in columns:
                cursor.execute(f'ALTER TABLE certificate_templates ADD COLUMN {name} {definition}')
        cursor.execute("SHOW INDEX FROM certificate_templates WHERE Key_name='uq_certificate_builtin'")
        if not cursor.fetchone():
            cursor.execute('ALTER TABLE certificate_templates ADD UNIQUE KEY uq_certificate_builtin (builtin_key)')
        legacy = 'CertificateName' in columns
        legacy_column = 'CertificateName, ' if legacy else ''
        legacy_placeholder = '%s, ' if legacy else ''
        designs = json.loads(Path(__file__).with_name('certificate_builtin_designs.json').read_text(encoding='utf-8'))
        for design in designs:
            encoded = base64.b64encode(json.dumps(design['doc'], ensure_ascii=True).encode()).decode()
            svg = design['svg'].encode('ascii', 'xmlcharrefreplace').decode()
            body = '<!--CERTIFICATE_STUDIO_V1:' + encoded + '-->' + svg
            cursor.execute(f'''
                INSERT IGNORE INTO certificate_templates
                    ({legacy_column}template_name, certificate_type, page_size, orientation, body_html, is_active, builtin_key, builtin_version)
                VALUES ({legacy_placeholder}%s,%s,%s,%s,%s,1,%s,%s)
            ''', (('studio-' + design['builtin_key'],) if legacy else ()) + (design['template_name'].replace('—', '-'), design['certificate_type'], design['page_size'], design['orientation'], body, design['builtin_key'], design['builtin_version']))
            # Only reserved built-in rows receive versioned seed upgrades; copies have no builtin_key.
            cursor.execute(
                "UPDATE certificate_templates SET body_html=%s, builtin_version=%s WHERE builtin_key=%s AND COALESCE(builtin_version,0)<%s",
                (body, design['builtin_version'], design['builtin_key'], design['builtin_version']),
            )
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        cursor.close()
