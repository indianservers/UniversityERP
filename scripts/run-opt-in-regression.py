"""Run the opt-in MySQL suites against guarded, existing local synthetic schools.

Usage: python scripts/run-opt-in-regression.py [--school 1]
Each suite runs in a fresh process. Drive tests create and remove their own
isolated erp_drive_test_ schema; inventory tests also verify a second QA tenant.
No external Drive service is contacted: its integration suite uses FakeDrive.
"""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
STATE = ROOT / 'artifacts' / 'ten-school-qa'
FLAGS = ('ERP_TEST_DB', 'ERP_DRIVE_MYSQL_TESTS', 'ERP_INVENTORY_INTEGRATION')
SUITES = (
    ('test_exam_configuration.ExamConfigurationTests', 'ERP_TEST_DB', 7),
    ('test_marks_workspace.WorkspaceIntegrationTests', 'ERP_TEST_DB', 4),
    ('test_marks_corrections.CorrectionIntegrationTests', 'ERP_TEST_DB', 7),
    ('test_tc_workflow_integration.TcWorkflowIntegrationTests', 'ERP_TEST_DB', 3),
    ('test_drive_documents.MySQLDocumentTests', 'ERP_DRIVE_MYSQL_TESTS', 19),
    ('test_inventory_cash_integration.InventoryCashIntegration', 'ERP_INVENTORY_INTEGRATION', 4),
)


def load_environment_builder():
    spec = importlib.util.spec_from_file_location('school_regression', ROOT / 'scripts' / 'run-three-school-regression.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.database_test_environment


def suite_environment(tenant, secret, flag, base=None):
    if flag not in FLAGS:
        raise ValueError('Unknown opt-in flag')
    env = load_environment_builder()(tenant, secret, base)
    # Inherited opt-ins must not activate a different fixture or database context.
    for name in FLAGS:
        env.pop(name, None)
    env[flag] = '1'
    env['PYTHONPATH'] = str(ROOT / 'backend') + (os.pathsep + env['PYTHONPATH'] if env.get('PYTHONPATH') else '')
    env['TENANT_REGISTRY_PATH'] = str(STATE / 'tenants.json')
    env['ERP_SIGNUP_DB'] = str(STATE / 'applications.sqlite3')
    return env


def verified_tenant(manifest, registry, school):
    tenant = manifest['schools'][school - 1]['tenant']
    expected = 'qa_' + manifest['run'] + '_'
    if not tenant.get('settings', {}).get('test_only') or not tenant['database_name'].startswith(expected):
        raise RuntimeError('Manifest must name a synthetic database from this QA run')
    registered = next((row for row in registry['tenants'] if row['tenant_id'] == tenant['tenant_id']), None)
    if registered is None or any(registered.get(key) != tenant.get(key) for key in ('database_name', 'db_host', 'db_port')):
        raise RuntimeError('QA manifest and tenant registry database targets differ')
    if not registered.get('settings', {}).get('test_only'):
        raise RuntimeError('Registry does not identify this school as synthetic')
    # Apply the shared loopback/database guard before any test process starts.
    load_environment_builder()(tenant, 'guard-only', {})
    return tenant


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--school', type=int, default=1, choices=range(1, 11))
    args = parser.parse_args()
    manifest = json.loads((STATE / 'manifest.json').read_text(encoding='utf-8'))
    registry = json.loads((STATE / 'tenants.json').read_text(encoding='utf-8'))
    tenant = verified_tenant(manifest, registry, args.school)
    # The authenticated inventory fixture always targets schools 1 and 2.
    for number in (1, 2):
        verified_tenant(manifest, registry, number)
    secret = (ROOT / 'backend' / '.erp_auth_secret').read_text().strip()
    out = ROOT / 'artifacts' / 'opt-in-regression'
    out.mkdir(parents=True, exist_ok=True)
    report = {'school': args.school, 'database': tenant['database_name'], 'suites': [], 'passed': False}
    for name, flag, expected in SUITES:
        print(f'Running {name} ({expected} tests)', flush=True)
        result = subprocess.run([sys.executable, '-m', 'unittest', '-v', name], cwd=ROOT,
                                env=suite_environment(tenant, secret, flag), capture_output=True,
                                text=True, encoding='utf-8', errors='replace', timeout=180)
        log = result.stdout + result.stderr
        log_name = name + '.log'
        (out / log_name).write_text(log, encoding='utf-8')
        count = re.search(r'Ran (\d+) tests?', log)
        tests = int(count[1]) if count else 0
        skipped = re.search(r'skipped=(\d+)', log)
        skip_count = int(skipped[1]) if skipped else 0
        ok = result.returncode == 0 and tests == expected and skip_count == 0
        report['suites'].append(dict(name=name, tests=tests, expected=expected, skipped=skip_count, passed=ok, log=log_name))
        report['executed'] = sum(item['tests'] for item in report['suites'])
        report['skipped'] = sum(item['skipped'] for item in report['suites'])
        report['passed'] = len(report['suites']) == len(SUITES) and all(item['passed'] for item in report['suites'])
        (out / 'summary.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
        print(f'{"PASS" if ok else "FAIL"}: {tests} executed, {skip_count} skipped', flush=True)
        if not ok:
            print(log[-8000:])
            return 1
    print(f"PASS: {report['executed']} opt-in tests executed with zero skips", flush=True)
    return 0


if __name__ == '__main__':
    sys.exit(main())
