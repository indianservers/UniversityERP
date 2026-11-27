import os
os.environ.setdefault('ERP_AUTH_SECRET','sample-runtime-tests-only')
import unittest
from unittest.mock import MagicMock,patch
import ParentRouter,FeePaymentRouter,CertificateRecordsRouter
import certificate_builtin_seed,TemplateRouter

class SampleRuntimeTests(unittest.TestCase):
    def test_parent_runtime_never_changes_schema(self):
        with patch.object(ParentRouter.database,'is_production_safe_mode',return_value=True):
            for operation in (ParentRouter._ensure_parent_admin_tables,ParentRouter._ensure_parent_engagement_tables,ParentRouter._ensure_parent_absence_notes_table,ParentRouter._ensure_parent_notification_tables):
                target=MagicMock();operation(target);target.execute.assert_not_called();target.cursor.assert_not_called()

    def test_fee_runtime_never_changes_schema(self):
        connection=MagicMock()
        with patch.object(FeePaymentRouter,'is_production_safe_mode',return_value=True):FeePaymentRouter.ensure_fee_transaction_extensions(connection)
        connection.cursor.assert_not_called()

    def test_certificate_runtime_never_changes_schema(self):
        connection=MagicMock()
        with patch.object(CertificateRecordsRouter.database,'is_production_safe_mode',return_value=True):CertificateRecordsRouter.ensure_student_certificate_log_table(connection)
        connection.cursor.assert_not_called()

    def test_builtin_designs_are_migrated_not_seeded_by_runtime(self):
        connection=MagicMock()
        with patch.object(ParentRouter.database,'is_production_safe_mode',return_value=True):certificate_builtin_seed.ensure_certificate_studio_builtins(connection)
        connection.cursor.assert_not_called()

    def test_template_bootstrap_error_is_not_masked_by_cleanup(self):
        import asyncio
        connection=MagicMock()
        with patch.object(TemplateRouter.database,'get_db_connection',return_value=connection),patch.object(TemplateRouter.database,'ensure_certificate_templates_table',side_effect=RuntimeError('schema unavailable')):
            with self.assertRaisesRegex(RuntimeError,'schema unavailable'):asyncio.run(TemplateRouter.list_certificate_templates())
        connection.close.assert_called_once()

if __name__=='__main__':unittest.main()
