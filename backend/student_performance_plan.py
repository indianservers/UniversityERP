"""Structured academic plans stored on the existing Faculty HR workflow task."""
from datetime import date
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator
import json


class PerformancePlan(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False)
    version: Literal[1] = 1
    kind: Literal['goal', 'intervention']
    student_id: str = Field(min_length=1, max_length=45)
    academic_year: str = Field(min_length=1, max_length=45)
    course: str = Field(min_length=1, max_length=45)
    section: str = Field(min_length=1, max_length=45)
    overall_target: float = Field(ge=0, le=100)
    subject_targets: dict[str, float] = Field(default_factory=dict, max_length=20)
    baseline_exam: str = Field(min_length=1, max_length=45)
    baseline_score: float | None = Field(default=None, ge=0, le=100)
    target_exam: str = Field(min_length=1, max_length=45)
    start_date: date
    target_date: date
    review_date: date
    review_frequency: Literal['Weekly', 'Fortnightly', 'Monthly'] = 'Weekly'
    evidence: str = Field(default='', max_length=2000)

    @model_validator(mode='after')
    def validate_plan(self):
        if not self.start_date <= self.review_date <= self.target_date:
            raise ValueError('Review date must be between start date and target date.')
        if any(not name.strip() or len(name)>100 or not 0<=score<=100 for name,score in self.subject_targets.items()):
            raise ValueError('Subject targets must have valid names and percentages from 0 to 100.')
        return self


def decode_plan(value):
    if not value:
        return None
    try:
        return PerformancePlan.model_validate(json.loads(value)).model_dump(mode='json')
    except (ValueError, TypeError):
        return None


def check_plan_student(cursor, plan):
    # Current roster context is verified; the plan is never associated by a free-text name.
    cursor.execute('SELECT Stud_ID FROM studfulldetails WHERE Stud_ID=%s AND Course=%s AND Section=%s AND COALESCE(Deactive,0)=0',
                   (plan.student_id, plan.course, plan.section))
    if not cursor.fetchone():
        from fastapi import HTTPException
        raise HTTPException(422, 'The student does not belong to this active class/section context.')


def performance_scope(student_id, academic_year):
    import hashlib
    # Source has a 60-character limit. This also avoids putting student identifiers into shared labels.
    legacy = f'StudentPerformance:{student_id}:{academic_year}'
    if len(legacy) <= 60:
        return legacy
    return 'SP:' + hashlib.sha256((str(student_id)+'\0'+academic_year).encode()).hexdigest()[:48]
