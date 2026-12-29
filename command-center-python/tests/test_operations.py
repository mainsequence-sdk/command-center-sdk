from __future__ import annotations

import pytest
from pydantic import BaseModel

from mainsequence_command_center import (
    InMemoryOperationStore,
    OperationError,
    OperationNotFoundError,
    OperationStateError,
)


class ExampleRequest(BaseModel):
    names: list[str]


def test_observable_operations_are_owner_scoped_and_follow_lifecycle() -> None:
    store = InMemoryOperationStore[ExampleRequest, dict[str, int]](poll_after_ms=250)
    created = store.create(
        action="register",
        request=ExampleRequest(names=["one"]),
        owner_uid="user-a",
        steps=[("prepare", "Prepare"), ("register", "Register")],
    )

    running = store.start(created.operation_uid, step_key="prepare")
    registering = store.advance(created.operation_uid, step_key="register")
    completed = store.succeed(created.operation_uid, result={"created": 1})

    assert running.status == "running"
    assert registering.current_step == "register"
    assert completed.status == "succeeded"
    assert completed.result == {"created": 1}
    assert completed.poll_after_ms == 250
    assert store.get(created.operation_uid, owner_uid="user-a") == completed

    try:
        store.get(created.operation_uid, owner_uid="user-b")
    except OperationNotFoundError:
        pass
    else:
        raise AssertionError("Operation reads must be scoped to their owner UID.")


def test_observable_operation_failure_retains_sanitized_public_error() -> None:
    store = InMemoryOperationStore[ExampleRequest, dict[str, int]]()
    created = store.create(
        action="register",
        request=ExampleRequest(names=["two"]),
        owner_uid="user-a",
        steps=[("register", "Register")],
    )
    store.start(created.operation_uid, step_key="register")

    failed = store.fail(
        created.operation_uid,
        error=OperationError(
            code="dependency_unavailable",
            message="The operation could not be completed by a required service.",
            retryable=True,
        ),
    )

    assert failed.status == "failed"
    assert failed.error is not None
    assert failed.error.retryable is True
    assert failed.steps[0].status == "failed"


def test_an_operation_refuses_a_step_out_of_order() -> None:
    store = InMemoryOperationStore[ExampleRequest, dict[str, int]]()
    created = store.create(
        action="register",
        request=ExampleRequest(names=[]),
        owner_uid=None,
        steps=[("prepare", "Prepare")],
    )

    with pytest.raises(OperationStateError, match="Only a running operation can succeed"):
        store.succeed(created.operation_uid, result={})
    with pytest.raises(OperationStateError, match="does not exist"):
        store.start(created.operation_uid, step_key="other")
    assert store.get(created.operation_uid, owner_uid=None).status == "queued"
