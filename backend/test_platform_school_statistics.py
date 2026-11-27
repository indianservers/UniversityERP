import os
import json
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

import test_platform_onboarding as onboarding
BASE = onboarding.BASE
import PlatformOnboarding as platform
import usage_meter
import company_access
import tenant_config


class SchoolStatisticsTests(unittest.TestCase):
    login = onboarding.PlatformTests.login

    def setUp(self):
        store_patch = patch.dict(os.environ, {'ERP_COMPANY_STORE': 'sqlite'})
        store_patch.start(); self.addCleanup(store_patch.stop)
        onboarding.PlatformTests.setUp(self)
        meter_patch = patch.object(usage_meter, 'DB_PATH', Path(self.tmp.name)/'usage.db')
        meter_patch.start(); self.addCleanup(meter_patch.stop)
        aggregate = patch.object(platform, 'aggregate_usage', return_value={'students': 12, 'staff': 3, 'campuses': 1, 'storage': None})
        aggregate.start(); self.addCleanup(aggregate.stop)
        self.registry.write_text(json.dumps({'tenants': [dict(tenant_id=key,school_code=key.upper(),branch_code='MAIN',display_name='School '+key,hostnames=[key+'.example.test'],database_name='disposable_'+key,settings={'subscription':'standard','limits':{'students':50,'staff':10,'campuses':1}}) for key in ('a','b','empty')]}))
        tenant_config.clear_tenant_registry_cache()
        today = datetime.now(timezone.utc).replace(hour=0,minute=0,second=0,microsecond=0)
        self.start=(today-timedelta(days=6)).date().isoformat(); self.end=today.date().isoformat()
        # Two very different schools catch accidental fleet totals leaking into a selected school.
        usage_meter.record('a','students',200,100,10,200,at=today-timedelta(days=1))
        usage_meter.record('a','fees',500,900,20,300,at=today-timedelta(days=1))
        usage_meter.record('a','fees',403,2000,30,400,at=today-timedelta(days=2))
        usage_meter.record('a','students',200,50,5,50,at=today-timedelta(days=8))
        for _ in range(9):usage_meter.record('b','library',200,50,1,10,at=today-timedelta(days=1))
        usage_meter.record('orphan_not_a_tenant','other',200,9999,100,99999,at=today-timedelta(days=1))
        self.query=f'?start={self.start}&end={self.end}'

    def test_school_scoped_weighted_metrics_and_previous_period(self):
        self.login();r=self.client.get(BASE+'/schools/a/statistics'+self.query)
        self.assertEqual(r.status_code,200,r.text);data=r.json()
        self.assertEqual(data['totals']['requests'],3)
        self.assertEqual(data['totals']['billable'],1)
        self.assertEqual(data['totals']['errors'],1);self.assertEqual(data['totals']['rejected'],1)
        self.assertEqual(data['totals']['slow'],1)
        self.assertEqual(data['totals']['average_ms'],1000)
        self.assertEqual(data['totals']['outbound'],900)
        self.assertAlmostEqual(data['totals']['error_rate'],1/3)
        self.assertEqual(data['previous']['requests'],1)
        self.assertEqual(data['comparison']['requests']['percent'],200)
        self.assertEqual(len(data['series']),7)
        self.assertEqual(sum(r['requests'] for r in data['series']),3)
        self.assertEqual({r['module'] for r in data['modules']},{'fees','students'})
        self.assertEqual(data['resources']['students'],12)
        self.assertIsNone(data['resources']['storage']);self.assertEqual(data['usage_plan'], {'pack': 'Free', 'quota': 5000})
        self.assertIn('Latency percentiles',data['unavailable'])

    def test_fleet_has_each_registry_school_but_excludes_orphan_usage(self):
        self.login();data=self.client.get(BASE+'/statistics'+self.query).json()
        self.assertEqual({r['school']['id'] for r in data['items']},{'a','b','empty'})
        self.assertEqual(data['totals']['requests'],12)
        self.assertEqual(data['totals']['errors'],1)
        self.assertEqual(data['totals']['outbound'],990)
        self.assertEqual(data['totals']['average_ms'],3450/12)
        self.assertEqual(data['items'][0]['school']['id'],'b')
        self.assertEqual(sum(sum(r['series']) for r in data['items']),12)

    def test_empty_school_distinguishes_zero_from_unavailable(self):
        self.login();data=self.client.get(BASE+'/schools/empty/statistics'+self.query).json()
        self.assertEqual(data['totals']['requests'],0)
        self.assertIsNone(data['totals']['average_ms']);self.assertIsNone(data['totals']['error_rate'])
        self.assertIsNone(data['comparison']['requests']['percent']);self.assertIsNone(data['last_observed_at'])
        self.assertTrue(all(r['average_ms'] is None for r in data['series']))

    def test_dates_unknown_ids_and_hourly_buckets(self):
        self.login()
        for query in ['?start=bad','?start=2026-11-06&end=2026-01-01','?start=2020-01-01&end=2026-01-01','?end=2999-01-01','?start=0001-01-01&end=0001-01-01']:
            self.assertEqual(self.client.get(BASE+'/schools/a/statistics'+query).status_code,422,query)
        self.assertEqual(self.client.get(BASE+'/schools/orphan_not_a_tenant/statistics').status_code,404)
        day=(datetime.now(timezone.utc)-timedelta(days=1)).date().isoformat()
        data=self.client.get(BASE+f'/schools/a/statistics?start={day}&end={day}').json()
        self.assertEqual(data['granularity'],'hourly');self.assertEqual(len(data['series']),24)
        self.assertEqual(data['totals']['requests'],2)

    def test_platform_sessions_only_and_read_role_access(self):
        for path in ('/statistics','/schools/a/statistics','/schools/b/statistics'):
            self.assertEqual(self.client.get(BASE+path,headers={'Cookie':'erp_token=school-admin','X-Company-Admin-Password':'test-owner-secret'}).status_code,401)
        self.login()
        self.assertEqual(self.client.put(BASE+'/team',json={'email':'analyst@example.test','role':'analyst','active':True,'password':'test-staff-secret','reason':'Test statistics read access'}).status_code,200)
        self.login('analyst@example.test','test-staff-secret')
        self.assertEqual(self.client.get(BASE+'/schools/a/statistics').status_code,200)
        self.assertEqual(self.client.get(BASE+'/export').status_code,403)

    def test_configured_allowance_and_monthly_use_are_separate_from_period(self):
        self.login()
        usage_meter.record('a','students',200,25,1,10)
        with usage_meter.connection() as db:
            db.execute('INSERT INTO usage_plans VALUES (?,?,?,?,?,?)',('a','Premier',2000,100,5,datetime.now(timezone.utc).isoformat()))
        past=(datetime.now(timezone.utc)-timedelta(days=30)).date().isoformat()
        data=self.client.get(BASE+f'/schools/a/statistics?start={past}&end={past}').json()
        self.assertEqual(data['totals']['requests'],0)
        self.assertEqual(data['usage_plan'],{'pack':'Premier','quota':2000})
        self.assertNotIn('base_price',data['usage_plan'])
        self.assertGreaterEqual(data['monthly']['billable'],1)


if __name__=='__main__':unittest.main()
