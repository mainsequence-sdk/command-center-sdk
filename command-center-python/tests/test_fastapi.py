from __future__ import annotations

import subprocess
import sys

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from pydantic import BaseModel, ValidationError

from mainsequence_command_center import (
    BulkActionPreflightResponse,
    ErrorResponse,
    ResourceCollection,
    TutorialKey,
    TutorialProgress,
    TutorialStepActionRequest,
    TutorialStepRecord,
    iter_progress_stream,
)
from mainsequence_command_center.fastapi import (
    api_error_with_inputs,
    api_http_error,
    bad_request,
    error_event,
    resource_collection_response,
)


class ClientConflict(Exception):
    """What an application's client library raises on a conflict."""


def test_the_package_works_without_fastapi() -> None:
    program = (
        "import sys; sys.modules['fastapi'] = None; import mainsequence_command_center as package; "
        "assert all(hasattr(package, name) for name in package.__all__)"
    )
    subprocess.run([sys.executable, "-c", program], check=True)


def test_routes_answer_with_the_wire_shape() -> None:
    app = FastAPI()

    @app.get("/records/", responses={400: {"model": ErrorResponse}})
    def records(limit: int, offset: int) -> ResourceCollection[dict[str, str]]:
        return resource_collection_response(
            items=[{"uid": "a"}], limit=limit, offset=offset, total_items=1
        )

    @app.post("/preflight/")
    def preflight() -> BulkActionPreflightResponse:
        return BulkActionPreflightResponse(allowed=True)

    @app.post("/tutorial/steps/{key}/")
    def act(key: TutorialKey, request: TutorialStepActionRequest) -> TutorialProgress:
        return TutorialProgress(
            steps=[TutorialStepRecord(key=key, scope=request.scope, answer=request.answer)]
        )

    client = TestClient(app)
    page = client.get("/records/", params={"limit": 5, "offset": 0}).json()
    assert page["pageInfo"]["pageSize"] == 5
    assert set(page) == {"items", "pageInfo"}
    assert client.get("/records/", params={"limit": 5, "offset": 3}).status_code == 400
    assert client.post("/preflight/").json() == {"allowed": True}

    answer = {"action": "answer", "scope": "user", "answer": "own"}
    assert client.post("/tutorial/steps/explore/", json=answer).json()["steps"][0] == {
        "key": "explore",
        "scope": "user",
        "completed_at": None,
        "completed_how": None,
        "answer": "own",
        "turned_off": False,
    }
    assert client.post("/tutorial/steps/Explore/", json=answer).status_code == 422
    assert client.get("/openapi.json").status_code == 200


def test_expected_exceptions_become_their_http_error() -> None:
    own = HTTPException(status_code=418, detail="own")

    assert api_http_error(own) is own
    assert api_http_error(LookupError("No such record.")).detail == {
        "code": "not_found",
        "message": "No such record.",
        "retryable": False,
    }
    assert api_http_error(ValueError("Bad window.")).status_code == 400
    assert bad_request("Bad window.").detail["code"] == "bad_request"


@pytest.mark.parametrize(("exc", "status"), [(ValueError(), 400), (LookupError(" "), 404)])
def test_an_exception_without_text_still_has_a_message(exc: Exception, status: int) -> None:
    error = api_http_error(exc)

    assert error.status_code == status
    assert error.detail["message"].strip()


def test_an_unexpected_failure_says_nothing_about_its_cause() -> None:
    error = api_http_error(RuntimeError("SECRET provider details"))

    assert error.status_code == 503
    assert error.detail["retryable"] is True
    assert "SECRET" not in str(error.detail)


def test_the_applications_conflicts_are_sanitized() -> None:
    failure = ClientConflict("SECRET duplicate key")

    assert api_http_error(failure).status_code == 503
    error = api_http_error(failure, conflict_types=(ClientConflict,))
    assert (error.status_code, error.detail["code"]) == (409, "conflict")
    assert "SECRET" not in str(error.detail)

    (event,) = iter_progress_stream(
        error_event(failure, conflict_types=(ClientConflict,)).split("\n")
    )
    assert event.data.status_code == 409


def test_a_validation_error_names_the_field_and_not_the_value() -> None:
    class Settings(BaseModel):
        level: int

    with pytest.raises(ValidationError) as failure:
        Settings.model_validate({"level": "SECRET"})
    error = api_http_error(failure.value)

    assert error.status_code == 400
    assert error.detail["message"].startswith("level: ")
    assert "SECRET" not in str(error.detail)


def test_an_error_lists_the_inputs_it_is_about() -> None:
    error = api_error_with_inputs(
        status_code=422,
        code="invalid_inputs",
        message="Some inputs are not valid.",
        errors=[{"input": "name", "message": "Unknown."}],
    )

    assert error.detail["errors"] == [{"input": "name", "message": "Unknown."}]
