"""The regression launcher must never silently select the default school database."""
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('regression_launcher', Path(__file__).parents[1] / 'scripts/run-three-school-regression.py')
launcher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(launcher)

class RegressionDatabaseEnvironmentTests(unittest.TestCase):
    def tenant(self, **fields):
        return dict(settings={'test_only': True}, database_name='qa_regression_01', db_host='127.0.0.1', db_port=3307, **fields)

    def test_overrides_the_database_name_actually_consumed_by_database_module(self):
        base={'ERP_DB_NAME':'existing_school','ERP_DB_DATABASE':'wrong_school','ERP_COMPANY_STORE':'mysql'}
        env=launcher.database_test_environment(self.tenant(),'test-only-secret',base)
        self.assertEqual(env['ERP_DB_NAME'],'qa_regression_01')
        self.assertEqual(env['ERP_DB_PORT'],'3307')
        self.assertNotIn('ERP_DB_DATABASE',env)
        self.assertEqual(base['ERP_DB_NAME'],'existing_school')

    def test_uses_restricted_runtime_safe_mode_and_isolated_registry(self):
        env=launcher.database_test_environment(self.tenant(),'test-only-secret',{})
        self.assertEqual(env['PRODUCTION_SAFE_MODE'],'true')
        self.assertEqual(env['ERP_COMPANY_STORE'],'sqlite')
        self.assertEqual(env['MULTI_TENANT_MODE'],'false')

    def test_rejects_non_test_non_qa_and_remote_databases(self):
        for changes in ({'settings':{}},{'database_name':'school_actual'},{'db_host':'db.example.com'}):
            with self.subTest(changes=changes),self.assertRaises(RuntimeError):
                launcher.database_test_environment({**self.tenant(),**changes},'test-only-secret',{})

if __name__=='__main__':unittest.main()
