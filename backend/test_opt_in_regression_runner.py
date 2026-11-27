"""Guards for executing every opt-in suite without sharing mutable test context."""
import copy
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('opt_in_launcher', Path(__file__).parents[1] / 'scripts/run-opt-in-regression.py')
launcher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(launcher)


class OptInRegressionRunnerTests(unittest.TestCase):
    def setUp(self):
        self.tenant = {'tenant_id':'qa_regression_01','database_name':'qa_regression_01','db_host':'127.0.0.1','db_port':3307,'settings':{'test_only':True}}
        self.manifest = {'run':'regression','schools':[{'tenant':self.tenant}]}
        self.registry = {'tenants':[copy.deepcopy(self.tenant)]}

    def test_only_requested_opt_in_is_enabled_and_input_environment_is_unchanged(self):
        base = {flag:'1' for flag in launcher.FLAGS}
        base.update(ERP_DB_NAME='existing_school',PYTHONPATH='existing_path')
        env = launcher.suite_environment(self.tenant,'test-only-secret','ERP_DRIVE_MYSQL_TESTS',base)
        self.assertEqual(env['ERP_DRIVE_MYSQL_TESTS'],'1')
        self.assertNotIn('ERP_TEST_DB',env)
        self.assertNotIn('ERP_INVENTORY_INTEGRATION',env)
        self.assertEqual(env['ERP_DB_NAME'],'qa_regression_01')
        self.assertEqual(env['PRODUCTION_SAFE_MODE'],'true')
        self.assertEqual(env['ERP_COMPANY_STORE'],'sqlite')
        self.assertEqual(base['ERP_TEST_DB'],'1')
        self.assertEqual(base['ERP_DB_NAME'],'existing_school')

    def test_matching_qa_run_and_registry_are_required(self):
        self.assertEqual(launcher.verified_tenant(self.manifest,self.registry,1),self.tenant)
        for changes in ({'database_name':'qa_regression_02'},{'db_host':'other.example'},{'db_port':3306},{'settings':{'test_only':False}}):
            registry=copy.deepcopy(self.registry)
            registry['tenants'][0].update(changes)
            with self.subTest(changes=changes),self.assertRaises(RuntimeError):
                launcher.verified_tenant(self.manifest,registry,1)

    def test_remote_or_unrelated_school_is_rejected_before_execution(self):
        for changes in ({'database_name':'school_actual'},{'database_name':'qa_other_run_01'},{'db_host':'db.example.com'}):
            tenant={**self.tenant,**changes}
            with self.subTest(changes=changes),self.assertRaises(RuntimeError):
                launcher.verified_tenant({'run':'regression','schools':[{'tenant':tenant}]},{'tenants':[tenant]},1)

    def test_unknown_opt_in_flag_is_rejected(self):
        with self.assertRaises(ValueError):
            launcher.suite_environment(self.tenant,'test-only-secret','ERP_UNKNOWN_TESTS',{})


if __name__=='__main__':
    unittest.main()
