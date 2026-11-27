"""Canonical tenant-scoped university organization hierarchy.

This is organizational metadata only; student, faculty and authentication
records remain owned by their existing modules and reference these stable IDs
when a deployment elects to add the relationship columns.
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

import database
from AuthRouter import get_current_user, require_roles

router = APIRouter(prefix="/api/university-organization", tags=["University Organization"])


class OrganizationNode(BaseModel):
    name: str = Field(min_length=1, max_length=180)
    code: str = Field(default="", max_length=60)
    parent_id: Optional[int] = None
    active: bool = True
    metadata_json: str = "{}"


class OrganizationAccess(BaseModel):
    username: str = Field(min_length=1, max_length=120)
    node_id: int
    scope_role: str = Field(default="member", min_length=1, max_length=40)


NODE_TYPES = ("institution", "college", "campus", "department", "programme", "batch")


def _validate_parent(cursor, node_type: str, parent_id: Optional[int]) -> None:
    index = NODE_TYPES.index(node_type)
    if index == 0:
        if parent_id is not None:
            raise HTTPException(422, "Institution nodes cannot have a parent")
        return
    if parent_id is None:
        raise HTTPException(422, f"{node_type} nodes require a {NODE_TYPES[index - 1]} parent")
    cursor.execute("SELECT node_type,active FROM university_organization_nodes WHERE id=%s", (parent_id,))
    parent = cursor.fetchone()
    if not parent or not int(parent.get("active", 0) or 0):
        raise HTTPException(422, "Parent organization node is missing or inactive")
    if parent.get("node_type") != NODE_TYPES[index - 1]:
        raise HTTPException(422, f"{node_type} nodes must be children of {NODE_TYPES[index - 1]} nodes")


def ensure_tables(connection) -> None:
    cursor = connection.cursor()
    try:
        cursor.execute("""CREATE TABLE IF NOT EXISTS university_organization_nodes (
            id BIGINT AUTO_INCREMENT PRIMARY KEY,
            node_type VARCHAR(30) NOT NULL,
            parent_id BIGINT NULL,
            name VARCHAR(180) NOT NULL,
            code VARCHAR(60) NOT NULL DEFAULT '',
            active TINYINT(1) NOT NULL DEFAULT 1,
            metadata_json JSON NULL,
            created_by VARCHAR(120) NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_university_org_node (node_type, parent_id, code),
            KEY idx_university_org_parent (parent_id, node_type, active)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        cursor.execute("""CREATE TABLE IF NOT EXISTS university_organization_audit (
            id BIGINT AUTO_INCREMENT PRIMARY KEY,
            node_id BIGINT NULL, action VARCHAR(40) NOT NULL,
            actor VARCHAR(120) NULL, detail_json JSON NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            KEY idx_university_org_audit_node (node_id, created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        cursor.execute("""CREATE TABLE IF NOT EXISTS university_organization_access (
            id BIGINT AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(120) NOT NULL, node_id BIGINT NOT NULL,
            scope_role VARCHAR(40) NOT NULL DEFAULT 'member',
            active TINYINT(1) NOT NULL DEFAULT 1,
            created_by VARCHAR(120) NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_university_org_access (username,node_id),
            KEY idx_university_org_access_user (username,active),
            KEY idx_university_org_access_node (node_id,active)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        connection.commit()
    finally:
        cursor.close()


def _conn():
    connection = database.get_db_connection()
    if not connection:
        raise HTTPException(500, "Database connection failed")
    ensure_tables(connection)
    return connection


def user_has_node_access(connection, username: str, node_id: int, *, admin_roles: tuple[str, ...] = ()) -> bool:
    """Shared authorization primitive for downstream college-scoped modules.

    A grant on a parent node covers its descendants. Callers still enforce
    their own business role; this function only answers organization scope.
    """
    if not username or not node_id:
        return False
    cursor = connection.cursor(dictionary=True)
    try:
        current = node_id
        ancestors = []
        while current:
            cursor.execute("SELECT id,parent_id FROM university_organization_nodes WHERE id=%s AND active=1", (current,))
            row = cursor.fetchone()
            if not row:
                return False
            ancestors.append(row["id"])
            current = row.get("parent_id")
        marks = ",".join(["%s"] * len(ancestors))
        cursor.execute(f"SELECT 1 FROM university_organization_access WHERE username=%s AND active=1 AND node_id IN ({marks}) LIMIT 1", tuple([username] + ancestors))
        return cursor.fetchone() is not None
    finally:
        cursor.close()


@router.get("/nodes")
def list_nodes(node_type: str = "", parent_id: Optional[int] = None, user: dict = Depends(get_current_user)):
    if node_type and node_type not in NODE_TYPES:
        raise HTTPException(422, "Unsupported organization node type")
    connection = _conn()
    try:
        cursor = connection.cursor(dictionary=True)
        clauses, params = ["active=1"], []
        if node_type:
            clauses.append("node_type=%s"); params.append(node_type)
        if parent_id is not None:
            clauses.append("parent_id=%s"); params.append(parent_id)
        cursor.execute("SELECT id,node_type,parent_id,name,code,active,metadata_json FROM university_organization_nodes WHERE " + " AND ".join(clauses) + " ORDER BY node_type,name", tuple(params))
        return {"status": "success", "nodes": cursor.fetchall()}
    finally:
        connection.close()


@router.get("/tree")
def organization_tree(user: dict = Depends(get_current_user)):
    """Return the canonical tenant hierarchy for scopes and dashboards."""
    connection = _conn()
    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute("SELECT id,node_type,parent_id,name,code,active,metadata_json FROM university_organization_nodes WHERE active=1 ORDER BY node_type,name")
        rows = cursor.fetchall()
        by_parent: dict[object, list[dict]] = {}
        for row in rows:
            by_parent.setdefault(row.get("parent_id"), []).append(row)

        def branch(parent_id):
            result = []
            for row in by_parent.get(parent_id, []):
                item = dict(row)
                item["children"] = branch(row["id"])
                result.append(item)
            return result

        return {"status": "success", "tree": branch(None)}
    finally:
        connection.close()


@router.get("/access/{username}")
def list_access(username: str, user: dict = Depends(require_roles("admin", "company_admin"))):
    connection = _conn()
    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute("""SELECT a.username,a.node_id,a.scope_role,a.active,n.node_type,n.name,n.code
            FROM university_organization_access a JOIN university_organization_nodes n ON n.id=a.node_id
            WHERE a.username=%s AND a.active=1 ORDER BY n.node_type,n.name""", (username,))
        return {"status": "success", "access": cursor.fetchall()}
    finally:
        connection.close()


@router.post("/access")
def grant_access(payload: OrganizationAccess, user: dict = Depends(require_roles("admin", "company_admin"))):
    connection = _conn()
    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute("SELECT id FROM university_organization_nodes WHERE id=%s AND active=1", (payload.node_id,))
        if not cursor.fetchone():
            raise HTTPException(422, "Organization node is missing or inactive")
        cursor.execute("""INSERT INTO university_organization_access (username,node_id,scope_role,created_by)
            VALUES (%s,%s,%s,%s) ON DUPLICATE KEY UPDATE scope_role=VALUES(scope_role),active=1,created_by=VALUES(created_by)""", (payload.username.strip(), payload.node_id, payload.scope_role.strip(), user.get("username")))
        cursor.execute("INSERT INTO university_organization_audit (node_id,action,actor,detail_json) VALUES (%s,'access_granted',%s,%s)", (payload.node_id, user.get("username"), payload.model_dump_json()))
        connection.commit()
        return {"status": "success", "username": payload.username, "node_id": payload.node_id}
    finally:
        connection.close()


@router.delete("/access/{username}/{node_id}")
def revoke_access(username: str, node_id: int, user: dict = Depends(require_roles("admin", "company_admin"))):
    connection = _conn()
    try:
        cursor = connection.cursor()
        cursor.execute("UPDATE university_organization_access SET active=0 WHERE username=%s AND node_id=%s", (username, node_id))
        cursor.execute("INSERT INTO university_organization_audit (node_id,action,actor,detail_json) VALUES (%s,'access_revoked',%s,%s)", (node_id, user.get("username"), '{"username":"' + username.replace('"', '') + '"}'))
        connection.commit()
        return {"status": "success", "revoked": True}
    finally:
        connection.close()


@router.post("/{node_type}")
def create_node(node_type: str, payload: OrganizationNode, user: dict = Depends(require_roles("admin", "company_admin"))):
    if node_type not in NODE_TYPES:
        raise HTTPException(422, "Unsupported organization node type")
    connection = _conn()
    try:
        cursor = connection.cursor(dictionary=True)
        _validate_parent(cursor, node_type, payload.parent_id)
        cursor.execute("INSERT INTO university_organization_nodes (node_type,parent_id,name,code,active,metadata_json,created_by) VALUES (%s,%s,%s,%s,%s,%s,%s)", (node_type, payload.parent_id, payload.name.strip(), payload.code.strip(), int(payload.active), payload.metadata_json, user.get("username")))
        node_id = cursor.lastrowid
        cursor.execute("INSERT INTO university_organization_audit (node_id,action,actor,detail_json) VALUES (%s,'created',%s,%s)", (node_id, user.get("username"), payload.model_dump_json()))
        connection.commit()
        return {"status": "success", "id": node_id, "node_type": node_type}
    except Exception as exc:
        connection.rollback()
        if "Duplicate" in str(exc):
            raise HTTPException(409, "Organization code already exists at this level") from exc
        raise
    finally:
        connection.close()


@router.patch("/nodes/{node_id}")
def update_node(node_id: int, payload: OrganizationNode, user: dict = Depends(require_roles("admin", "company_admin"))):
    connection = _conn()
    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute("SELECT id,node_type FROM university_organization_nodes WHERE id=%s", (node_id,))
        existing = cursor.fetchone()
        if not existing:
            raise HTTPException(404, "Organization node not found")
        _validate_parent(cursor, existing["node_type"], payload.parent_id)
        cursor.execute("UPDATE university_organization_nodes SET parent_id=%s,name=%s,code=%s,active=%s,metadata_json=%s WHERE id=%s", (payload.parent_id, payload.name.strip(), payload.code.strip(), int(payload.active), payload.metadata_json, node_id))
        cursor.execute("INSERT INTO university_organization_audit (node_id,action,actor,detail_json) VALUES (%s,'updated',%s,%s)", (node_id, user.get("username"), payload.model_dump_json()))
        connection.commit()
        return {"status": "success", "id": node_id}
    finally:
        connection.close()
