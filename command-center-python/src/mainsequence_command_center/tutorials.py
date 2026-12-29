"""Guided tutorials: the progress a backend returns and the action on one step it receives."""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import AwareDatetime, Field, StrictBool, field_validator, model_validator

from ._base import HttpContractModel, is_absent, require_unique

TUTORIAL_PROGRESS_CONTRACT = "command-center.tutorial_progress@v1"
TUTORIAL_STEP_ACTION_CONTRACT = "command-center.tutorial_step_action@v1"

TutorialKey = Annotated[str, Field(pattern=r"^[a-z][a-z0-9_]{0,63}$")]
"""A step key or an answer: lowercase words joined by ``_``, at most 64 characters."""

TutorialStepScope = Literal["organization", "user"]
TutorialStepAction = Literal["mark_done", "turn_off", "turn_on", "redo", "answer"]
TutorialCompletedHow = Literal["recorded", "marked"]


class TutorialStepRecord(HttpContractModel):
    """What a backend keeps of one step.

    The record is the Organization's for an organization step and the caller's own for a user step.
    ``turned_off`` is always the caller's own.
    """

    key: TutorialKey
    scope: TutorialStepScope
    completed_at: AwareDatetime | None = None
    completed_how: TutorialCompletedHow | None = Field(
        default=None,
        description="`recorded`: the backend saw what completes the step. "
        "`marked`: a person marked it done.",
    )
    answer: TutorialKey | None = None
    turned_off: StrictBool = False

    @model_validator(mode="after")
    def _validate_completion(self) -> TutorialStepRecord:
        if (self.completed_at is None) != (self.completed_how is None):
            raise ValueError("completed_at and completed_how must be provided together.")
        return self


class TutorialProgress(HttpContractModel):
    """``command-center.tutorial_progress@v1``: the steps that have a record."""

    steps: list[TutorialStepRecord]

    @field_validator("steps")
    @classmethod
    def _validate_unique_steps(cls, value: list[TutorialStepRecord]) -> list[TutorialStepRecord]:
        require_unique(((step.scope, step.key) for step in value), "Step keys of one scope")
        return value


class TutorialStepActionRequest(HttpContractModel):
    """``command-center.tutorial_step_action@v1``: one action on the step named in the path."""

    action: TutorialStepAction
    scope: TutorialStepScope
    answer: TutorialKey | None = Field(default=None, exclude_if=is_absent)

    @model_validator(mode="after")
    def _validate_answer(self) -> TutorialStepActionRequest:
        if (self.action == "answer") != (self.answer is not None):
            raise ValueError("answer comes with the action `answer`, and only with it.")
        return self


__all__ = [
    "TUTORIAL_PROGRESS_CONTRACT",
    "TUTORIAL_STEP_ACTION_CONTRACT",
    "TutorialCompletedHow",
    "TutorialKey",
    "TutorialProgress",
    "TutorialStepAction",
    "TutorialStepActionRequest",
    "TutorialStepRecord",
    "TutorialStepScope",
]
