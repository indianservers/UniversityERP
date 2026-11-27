import unittest
from unittest.mock import MagicMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

import UniversityOrganizationRouter as organization
from AuthRouter import get_current_user


class UniversityOrganizationTests(unittest.TestCase):
    def setUp(self):
        self.app = FastAPI()
        self.app.include_router(organization.router)
        async def admin():
            return {"role": "admin", "username": "admin"}
        self.app.dependency_overrides[get_current_user] = admin
        self.client = TestClient(self.app)

    def test_invalid_node_type_is_rejected(self):
        response = self.client.get("/api/university-organization/nodes?node_type=building")
        self.assertEqual(response.status_code, 422)

    def test_list_nodes_reuses_tenant_database_and_filters_type(self):
        connection = MagicMock()
        cursor = connection.cursor.return_value
        cursor.fetchall.return_value = [{"id": 4, "node_type": "college", "name": "Engineering", "code": "ENG", "parent_id": 1, "active": 1, "metadata_json": "{}"}]
        with patch.object(organization.database, "get_db_connection", return_value=connection):
            response = self.client.get("/api/university-organization/nodes?node_type=college&parent_id=1")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["nodes"][0]["code"], "ENG")
        self.assertIn("node_type=%s", cursor.execute.call_args.args[0])

    def test_hierarchy_parent_type_is_enforced(self):
        cursor = MagicMock()
        cursor.fetchone.return_value = {"node_type": "batch", "active": 1}
        with self.assertRaises(Exception) as error:
            organization._validate_parent(cursor, "department", 7)
        self.assertEqual(error.exception.status_code, 422)

    def test_tree_builds_nested_scope_data_from_one_query(self):
        connection = MagicMock()
        cursor = connection.cursor.return_value
        cursor.fetchall.return_value = [
            {"id": 1, "node_type": "institution", "parent_id": None, "name": "University", "code": "U", "active": 1, "metadata_json": "{}"},
            {"id": 2, "node_type": "college", "parent_id": 1, "name": "College", "code": "C", "active": 1, "metadata_json": "{}"},
        ]
        with patch.object(organization.database, "get_db_connection", return_value=connection):
            response = self.client.get("/api/university-organization/tree")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["tree"][0]["children"][0]["name"], "College")

    def test_parent_grant_covers_descendant_scope(self):
        connection = MagicMock()
        cursor = connection.cursor.return_value
        cursor.fetchone.side_effect = [
            {"id": 3, "parent_id": 2},
            {"id": 2, "parent_id": 1},
            {"id": 1, "parent_id": None},
            {"ok": 1},
        ]
        with patch.object(organization, "_conn", return_value=connection):
            self.assertTrue(organization.user_has_node_access(connection, "faculty", 3))


if __name__ == "__main__":
    unittest.main()
