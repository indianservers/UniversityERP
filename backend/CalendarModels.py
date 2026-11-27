import calendar
from datetime import date, time
from typing import Literal
from pydantic import BaseModel, Field, model_validator

class DayEntry(BaseModel):
    on_date: date
    status: Literal["working", "holiday", "unmarked"]
    note: str = Field(default="", max_length=250)
    hours: float | None = Field(default=None, ge=0, le=24, allow_inf_nan=False)
    periods: int | None = Field(default=None, ge=0, le=24)
    holiday_type: Literal["National", "State", "Institute", "Class-specific", "Other"] = "Institute"
    start_time: time | None = None
    end_time: time | None = None

    @model_validator(mode="after")
    def validate_hours(self):
        if self.status != "working":
            self.hours = 0
            self.periods = 0
            self.start_time = self.end_time = None
        if self.start_time and self.end_time and self.end_time <= self.start_time:
            raise ValueError("End time must be after start time")
        return self


class Scope(BaseModel):
    course: str = Field(default="", max_length=45)
    section: str = Field(default="", max_length=45)


class MonthlyEntry(BaseModel):
    year: int = Field(ge=1900, le=2200)
    month: int = Field(ge=1, le=12)
    working: float | None = Field(default=None, ge=0, le=31, allow_inf_nan=False)
    holidays: float | None = Field(default=None, ge=0, le=31, allow_inf_nan=False)
    hours: float | None = Field(default=None, ge=0, le=744, allow_inf_nan=False)
    restore: bool = False
    review_note: str = Field(default="", max_length=250)

    @model_validator(mode="after")
    def valid_totals(self):
        maximum = calendar.monthrange(self.year, self.month)[1]
        if (self.working or 0) + (self.holidays or 0) > maximum:
            raise ValueError("Working days plus holidays cannot exceed calendar days")
        if self.working is not None and self.working * 2 != round(self.working * 2):
            raise ValueError("Use whole or half working days")
        if self.holidays is not None and self.holidays * 2 != round(self.holidays * 2):
            raise ValueError("Use whole or half holidays")
        if self.hours is not None and self.working is not None and self.hours > self.working * 24:
            raise ValueError("Working hours cannot exceed 24 hours per working day")
        return self

