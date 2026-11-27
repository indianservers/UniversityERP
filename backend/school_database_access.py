"""Create school-only runtime accounts; company access is granted separately."""
import os
import secrets

import database


def grant_database_name(cursor, name):
    name = database.validate_database_name(name)
    # MySQL database-level grants treat underscores as wildcards unless
    # partial_revokes is enabled. Quoting an identifier alone is insufficient.
    cursor.execute("SHOW GLOBAL VARIABLES LIKE 'partial_revokes'")
    setting = cursor.fetchone()
    literal = setting and str(setting[1]).upper() in {'ON', '1'}
    return name if literal else name.replace('_', r'\_')


def provision_access(database_name, config, *, publish=True):
    import company_store

    database.validate_database_name(database_name)
    username = 'school_' + secrets.token_hex(12)
    password = secrets.token_urlsafe(36)
    account_host = os.getenv('ERP_SCHOOL_DB_USER_HOST', 'localhost')
    company = database.refresh_master_db_config()
    company_host = os.getenv('ERP_COMPANY_DB_USER_HOST', 'localhost')
    admin = database.get_provisioning_connection(host=config['host'], port=config['port'])
    try:
        cur = admin.cursor()
        try:
            target = grant_database_name(cur, database_name)
            # Never adopt an existing account: it may have global privileges,
            # role memberships, or grants belonging to another school.
            cur.execute('CREATE USER %s@%s IDENTIFIED BY %s', (username, account_host, password))
            cur.execute('ALTER USER %s@%s WITH MAX_USER_CONNECTIONS %s',
                        (username, account_host, int(os.getenv('ERP_SCHOOL_DB_MAX_CONNECTIONS', '12'))))
            cur.execute(f'GRANT SELECT,INSERT,UPDATE,DELETE ON `{target}`.* TO %s@%s', (username, account_host))
            # Explicit grants keep company access to every approved school
            # without giving school accounts global SHOW DATABASES privileges.
            cur.execute(f'GRANT SELECT,INSERT,UPDATE,DELETE ON `{target}`.* TO %s@%s',
                        (company['user'], company_host))
            admin.commit()
        finally:
            cur.close()
        if publish:
            company_store.save_credentials(database_name, username, password)
        return dict(user=username, password=password)
    finally:
        admin.close()
