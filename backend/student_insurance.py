from datetime import date

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field

import database

TABLE = "student_insurance"


class InsurancePolicy(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    company: str = Field(default="", max_length=150)
    policy_number: str = Field(default="", max_length=100)
    member_id: str = Field(default="", max_length=100)
    valid_until: date | None = None

    def has_details(self):
        return bool(self.company or self.policy_number or self.member_id or self.valid_until)


class StudentInsurance(BaseModel):
    life: InsurancePolicy | None = None
    health: InsurancePolicy | None = None

    def changes(self):
        return ((kind, getattr(self, kind)) for kind in ("life", "health") if kind in self.model_fields_set)


def ensure_student_insurance_table(conn):
    cursor = conn.cursor()
    try:
        cursor.execute("""CREATE TABLE IF NOT EXISTS student_insurance (
            Stud_ID VARCHAR(45) NOT NULL,
            insurance_type VARCHAR(12) NOT NULL,
            company VARCHAR(150) NOT NULL DEFAULT '',
            policy_number VARCHAR(100) NOT NULL DEFAULT '',
            member_id VARCHAR(100) NOT NULL DEFAULT '',
            valid_until DATE NULL,
            PRIMARY KEY (Stud_ID, insurance_type)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
    finally:
        cursor.close()


def prepare_insurance_write(conn, cursor, records):
    populated = any(policy and policy.has_details() for record in records if record is not None
                    for _, policy in record.changes())
    if not populated or database._table_exists(cursor, TABLE):
        return
    if database.is_production_safe_mode():
        raise HTTPException(503, "Student insurance requires a database upgrade.")
    ensure_student_insurance_table(conn)


def load_student_insurance(cursor, student_id):
    if not database._table_exists(cursor, TABLE):
        return {}
    cursor.execute("""SELECT insurance_type, company, policy_number, member_id, valid_until
        FROM student_insurance WHERE Stud_ID = %s""", (student_id,))
    return {row["insurance_type"]: {key: value for key, value in row.items() if key != "insurance_type"}
            for row in cursor.fetchall()}


def save_student_insurance(cursor, student_id, insurance):
    if insurance is None or not database._table_exists(cursor, TABLE):
        return
    for kind, policy in insurance.changes():
        if policy is None or not policy.has_details():
            cursor.execute("DELETE FROM student_insurance WHERE Stud_ID = %s AND insurance_type = %s",
                           (student_id, kind))
        else:
            cursor.execute("""INSERT INTO student_insurance
                (Stud_ID, insurance_type, company, policy_number, member_id, valid_until)
                VALUES (%s, %s, %s, %s, %s, %s) ON DUPLICATE KEY UPDATE
                company = %s, policy_number = %s, member_id = %s, valid_until = %s""",
                (student_id, kind, policy.company, policy.policy_number, policy.member_id, policy.valid_until,
                 policy.company, policy.policy_number, policy.member_id, policy.valid_until))
