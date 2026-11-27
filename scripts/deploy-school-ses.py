"""Targeted SES rollout; credentials stay in process memory and server secret store.

Usage: python scripts/deploy-school-ses.py HOST SMTP_CSV
Prompts for the existing root SSH password; verifies the known SSH host key.
"""
import csv
import getpass
import json
import pathlib
import subprocess
import sys
import time
import paramiko

ROOT = pathlib.Path(__file__).resolve().parents[1]
BACKEND = '/var/www/bestschool.app/app/backend'


def deploy(host, password, csv_path):
    rows = list(csv.DictReader(pathlib.Path(csv_path).open(encoding='utf-8-sig')))
    if len(rows) != 1:
        raise RuntimeError('Expected exactly one SMTP credential row')
    values = {'SES_SMTP_USERNAME': rows[0]['SMTP user name'], 'SES_SMTP_PASSWORD': rows[0]['SMTP password'], 'ERP_EMAIL_ENABLED': 'true'}
    client = paramiko.SSHClient(); client.load_system_host_keys()
    client.set_missing_host_key_policy(paramiko.RejectPolicy())
    client.connect(host, username='root', password=password, timeout=15, look_for_keys=False, allow_agent=False)

    def run(command, data=None):
        stdin, stdout, stderr = client.exec_command(command, timeout=45)
        if data is not None:
            stdin.write(data); stdin.flush(); stdin.channel.shutdown_write()
        output, error = stdout.read().decode(), stderr.read().decode()
        if stdout.channel.recv_exit_status():
            # Never echo SMTP exceptions or process environments.
            raise RuntimeError('Remote rollout check failed')
        return output

    sftp = client.open_sftp()
    env_path = '/etc/bestschool/erp.env'
    previous = sftp.open(env_path).read()
    auth_path = BACKEND + '/AuthRouter.py'
    previous_auth = sftp.open(auth_path).read()
    normalized = previous_auth.decode().replace('\r', '')
    baseline = subprocess.check_output(['git', 'show', 'HEAD:backend/AuthRouter.py'], cwd=ROOT).decode().replace('\r', '')
    current = (ROOT / 'backend/AuthRouter.py').read_text(encoding='utf-8')
    start = '@router.post("/auth/parent/forgot-password")'
    end = '@router.post("/auth/parent/reset-password")'
    def section(text):
        return text[text.index(start):text.index(end)]
    if section(normalized) != section(baseline):
        raise RuntimeError('Live password reset differs from reviewed baseline; no files changed')
    replacement = normalized.replace(section(baseline), section(current), 1)
    backup = '/etc/bestschool/ses-rollback-' + time.strftime('%Y%m%d%H%M%S', time.gmtime())
    sftp.mkdir(backup, mode=0o700)
    for name, data in [('erp.env', previous), ('AuthRouter.py', previous_auth)]:
        with sftp.open(backup + '/' + name, 'wb') as stream: stream.write(data)
        sftp.chmod(backup + '/' + name, 0o600)
    with sftp.open(BACKEND + '/email_service.py', 'w') as stream:
        stream.write((ROOT / 'backend/email_service.py').read_text(encoding='utf-8'))
    # Verify the real SMTP credentials from this server before enabling the flow.
    code = "import os,json,sys; os.environ.update(json.load(sys.stdin)); sys.path.insert(0," + repr(BACKEND) + "); import email_service; assert email_service.verify_authentication(); print('SMTP authentication verified; no mail sent')"
    import shlex
    print(run('/var/www/bestschool.app/venv/bin/python -c ' + shlex.quote(code), json.dumps(values)).strip())
    original = previous.decode()
    lines = [line for line in original.splitlines() if line.split('=', 1)[0].strip() not in values]
    lines.extend(key + '=' + json.dumps(value) for key, value in values.items())
    try:
        with sftp.open(env_path, 'w') as stream: stream.write('\n'.join(lines) + '\n')
        with sftp.open(auth_path, 'w') as stream: stream.write(replacement)
        run('/var/www/bestschool.app/venv/bin/python -m py_compile ' + auth_path + ' ' + BACKEND + '/email_service.py')
        run('systemctl restart bestschool-erp')
        for _ in range(45):
            result = run("curl --max-time 3 -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8020/api/auth/me || true").strip()
            if result in {'200', '401', '404'}: break
            time.sleep(1)
        else: raise RuntimeError('Service health check failed')
        print('BestSchool deployed; API responds HTTP', result, '; rollback:', backup)
    except Exception:
        with sftp.open(env_path, 'wb') as stream: stream.write(previous)
        with sftp.open(auth_path, 'wb') as stream: stream.write(previous_auth)
        run('systemctl restart bestschool-erp')
        raise
    finally:
        client.close()


if __name__ == '__main__':
    deploy(sys.argv[1], getpass.getpass('Existing SSH password: '), sys.argv[2])
