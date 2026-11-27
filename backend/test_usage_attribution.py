"""Exercise the production request middleware without starting unrelated services."""
import ast
import os
import tempfile
import time
import unittest
import uuid
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import anyio
from fastapi import FastAPI, Request, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient
import usage_meter as meter
import request_context
from tenant_config import TenantResolutionError


class UsageAttributionTests(unittest.TestCase):
    def test_production_middleware_counts_rejections_preflight_and_reports(self):
        app = FastAPI()
        app.add_middleware(CORSMiddleware, allow_origins=['https://school.test'], allow_methods=['*'])
        def tenant(host):
            if host != 'alpha.test':
                raise TenantResolutionError('Unknown host')
            return SimpleNamespace(tenant_id='alpha')
        namespace = dict(app=app, Request=Request, JSONResponse=JSONResponse, uuid=uuid, time=time, anyio=anyio,
            get_client_ip_from_request=lambda request: '127.0.0.1', peek_auth_claims=lambda token: None,
            is_multi_tenant_mode=lambda: True, resolve_tenant_from_host=tenant,
            TenantResolutionError=TenantResolutionError, normalize_hostname=lambda host: host,
            _is_ip_literal=lambda host: False, log_backend_event=Mock(),
            set_request_context=request_context.set_request_context, clear_request_context=request_context.clear_request_context)
        module = ast.parse(Path(__file__).with_name('main.py').read_text(encoding='utf-8'))
        function = next(node for node in module.body if isinstance(node, ast.AsyncFunctionDef) and node.name == 'request_logging_middleware')
        exec(compile(ast.Module(body=[function], type_ignores=[]), 'main.py', 'exec'), namespace)
        @app.get('/api/ok')
        def ok():
            return {}
        @app.get('/api/usage')
        def usage():
            raise HTTPException(401)
        @app.get('/api/crash')
        def crash():
            raise ValueError('Example failure')
        app.add_middleware(meter.UsageMiddleware)
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {'ERP_COMPANY_STORE': 'sqlite'}), \
             patch.object(meter, 'DB_PATH', Path(tmp) / 'usage.db'), patch.object(meter, 'student_count', return_value=101), \
             patch('subscription_policy.denied_module', side_effect=lambda tenant, path: path == '/api/private'):
            with TestClient(app, base_url='http://alpha.test', raise_server_exceptions=False) as client:
                for path, expected in [('/api/ok', 200), ('/api/missing', 404), ('/api/usage', 401),
                                       ('/api/private', 403), ('/api/setup/install', 403), ('/api', 404),
                                       ('/api/integrations/whatsapp/onboarding/bootstrap', 404), ('/api/crash', 500)]:
                    self.assertEqual(client.get(path).status_code, expected, path)
                self.assertEqual(client.options('/api/ok', headers={'Origin': 'https://school.test', 'Access-Control-Request-Method': 'GET'}).status_code, 200)
                client.get('/Pricing.html')
                client.get('/api/ok', headers={'host': 'unknown.test'})
            result = meter.report('alpha')
            self.assertEqual(result['monthly']['requests'], 9)
            self.assertEqual(result['monthly']['errors'], 1)
            self.assertEqual(result['monthly']['rejected'], 6)
            self.assertEqual(result['billing']['free_requests_remaining'], 4991)
            self.assertEqual(result['billing']['estimated_monthly_inr'], 499)
            self.assertEqual(meter.report('standalone')['monthly']['requests'], 0)


if __name__ == '__main__':
    unittest.main()
