"""Fee plan and concession rules shared by the ledger and its controllers."""
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field, model_validator

from database import assert_schema_writes_allowed


def active_concession_sql(alias=""):
    prefix = f"{alias}." if alias else ""
    return (
        f"{prefix}ApprovalStatus = 'approved'"
        f" AND ({prefix}ValidFrom IS NULL OR {prefix}ValidFrom <= CURRENT_DATE)"
        f" AND ({prefix}ValidTo IS NULL OR {prefix}ValidTo >= CURRENT_DATE)"
    )


def ensure_fee_terms_schema(connection):
    columns = {
        "fees_feestructure": {"Installments": "SMALLINT UNSIGNED NOT NULL DEFAULT 1"},
        "fees_feestransactions": {"ConcessionSnapshot": "JSON NULL"},
        "fee_consessions": {
            "ConcessionMode": "VARCHAR(12) NOT NULL DEFAULT 'amount'",
            "ConcessionValue": "DECIMAL(18,2) NULL",
            "ValidFrom": "DATE NULL",
            "ValidTo": "DATE NULL",
            "ApprovalRequired": "TINYINT(1) NOT NULL DEFAULT 0",
            "ApprovalStatus": "VARCHAR(12) NOT NULL DEFAULT 'approved'",
            "ApprovedBy": "VARCHAR(50) NULL",
            "ApprovedAt": "DATETIME NULL",
        },
    }
    with connection.cursor(buffered=True) as cursor:
        for table, definitions in columns.items():
            cursor.execute(f"SHOW COLUMNS FROM `{table}`")
            existing = {row[0].lower(): row for row in cursor.fetchall()}
            for column, definition in definitions.items():
                if column.lower() not in existing:
                    sql = f"ALTER TABLE `{table}` ADD COLUMN `{column}` {definition}"
                    assert_schema_writes_allowed(sql, action="fee terms migration")
                    cursor.execute(sql)
            if table == "fee_consessions" and "auto_increment" not in existing["id"][5]:
                sql = "ALTER TABLE fee_consessions MODIFY COLUMN id INT NOT NULL AUTO_INCREMENT"
                assert_schema_writes_allowed(sql, action="fee terms migration")
                cursor.execute(sql)
    connection.commit()


class ConcessionTerms(BaseModel):
    # Older callers send only amount. For percentage mode this is the percentage.
    amount: float = Field(gt=0, allow_inf_nan=False, lt=1e16)
    remarks1: str = Field(default="", max_length=100)
    remarks2: str = Field(default="", max_length=100)
    mode: Literal["amount", "percentage"] = "amount"
    valid_from: date | None = None
    valid_to: date | None = None
    approval_required: bool = False
    approval_status: Literal["pending", "approved", "rejected"] | None = None

    @model_validator(mode="after")
    def validate_terms(self):
        if self.valid_from and self.valid_to and self.valid_from > self.valid_to:
            raise ValueError("Valid From must be on or before Valid To.")
        if self.mode == "percentage" and self.amount > 100:
            raise ValueError("A percentage concession cannot exceed 100%.")
        return self


def money(value):
    return Decimal(str(value or 0)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def concession_amount(value, mode, expected):
    if mode == "percentage":
        if value > 100:
            raise HTTPException(400, "A percentage concession cannot exceed 100%.")
        return money(money(expected) * Decimal(str(value)) / 100)
    return money(value)


def approval_decision(terms, existing, user):
    """An approval stamp always comes from the authenticated admin."""
    required = terms.approval_required or bool(existing.get("ApprovalRequired"))
    requested = terms.approval_status
    if not required:
        if requested not in (None, "approved"):
            raise HTTPException(400, "Enable approval before setting a decision.")
        return False, "approved", None

    if requested in ("approved", "rejected"):
        if user.get("role") != "admin":
            raise HTTPException(403, "Only ERP administrators can approve or reject concessions.")
        return True, requested, user.get("username") if requested == "approved" else None

    # A new request or a change to the financial terms requires a new review.
    return True, "pending", None


def installment_position(expected, paid, concession, count):
    """Split the net charge into equal installments, with remainder cents in the first ones."""
    count = max(1, min(int(count or 1), 24))
    net_cents = int(max(0, money(expected) - money(concession)) * 100)
    paid_cents = int(max(0, money(paid)) * 100)
    cents, remainder = divmod(net_cents, count)
    cumulative = 0
    for number in range(1, count + 1):
        cumulative += cents + (number <= remainder)
        if paid_cents < cumulative:
            return count, number, (cumulative - paid_cents) / 100
    return count, None, 0.0
