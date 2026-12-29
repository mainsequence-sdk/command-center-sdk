from __future__ import annotations

import datetime as dt

import pytest
from pydantic import ValidationError

from mainsequence_command_center import (
    TutorialProgress,
    TutorialStepActionRequest,
    TutorialStepRecord,
)

DONE_AT = dt.datetime(2026, 12, 22, 10, tzinfo=dt.UTC)


def test_a_record_writes_every_field_of_the_contract() -> None:
    answered = TutorialStepRecord(key="database", scope="organization", answer="own")

    assert answered.model_dump(mode="json") == {
        "key": "database",
        "scope": "organization",
        "completed_at": None,
        "completed_how": None,
        "answer": "own",
        "turned_off": False,
    }


def test_a_completion_says_when_and_how() -> None:
    done = TutorialStepRecord(
        key="explore", scope="user", completed_at=DONE_AT, completed_how="marked"
    )

    assert done.model_dump(mode="json")["completed_at"] == "2026-12-22T10:00:00Z"
    with pytest.raises(ValidationError, match="provided together"):
        TutorialStepRecord(key="explore", scope="user", completed_at=DONE_AT)
    with pytest.raises(ValidationError, match="timezone"):
        TutorialStepRecord(
            key="explore",
            scope="user",
            completed_at=DONE_AT.replace(tzinfo=None),
            completed_how="marked",
        )


def test_a_step_is_listed_once_per_scope() -> None:
    own = TutorialStepRecord(key="explore", scope="user")
    shared = TutorialStepRecord(key="explore", scope="organization")

    assert len(TutorialProgress(steps=[own, shared]).steps) == 2
    with pytest.raises(ValidationError, match="must be unique"):
        TutorialProgress(steps=[own, own])


def test_an_answer_comes_with_its_action_only() -> None:
    assert TutorialStepActionRequest(action="redo", scope="user").model_dump() == {
        "action": "redo",
        "scope": "user",
    }
    for refused in ({"action": "answer"}, {"action": "redo", "answer": "own"}):
        with pytest.raises(ValidationError, match="only with it"):
            TutorialStepActionRequest.model_validate({"scope": "user", **refused})
