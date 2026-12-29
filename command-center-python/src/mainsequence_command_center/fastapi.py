"""The parts that need FastAPI: HTTP errors, collection responses and progress streams.

Install them with ``mainsequence-command-center[fastapi]``. Nothing else in the package imports
FastAPI.
"""

from __future__ import annotations

from collections.abc import AsyncIterable, Iterable, Mapping, Sequence
from typing import Any

from fastapi import HTTPException
from fastapi.encoders import jsonable_encoder
from fastapi.responses import StreamingResponse
from pydantic import ValidationError

from .collections import ResourceCollection, ResourceT, build_resource_collection
from .errors import ApiErrorDetail, ApiErrorDetailWithInputs, ApiInputError
from .progress_stream import (
    ERROR_EVENT,
    PROGRESS_STREAM_MEDIA_TYPE,
    RESULT_EVENT,
    ProgressStreamError,
    frame_event,
)


def api_error(
    *,
    status_code: int,
    code: str,
    message: str,
    retryable: bool = False,
) -> HTTPException:
    """Create a structured HTTP exception without exposing an underlying exception."""

    detail = ApiErrorDetail(code=code, message=message, retryable=retryable)
    return HTTPException(status_code=status_code, detail=detail.model_dump())


def api_error_with_inputs(
    *,
    status_code: int,
    code: str,
    message: str,
    errors: Sequence[ApiInputError | Mapping[str, str]] = (),
) -> HTTPException:
    """Create a structured HTTP exception that lists the inputs it is about."""

    detail = ApiErrorDetailWithInputs(
        code=code,
        message=message,
        errors=[ApiInputError.model_validate(error) for error in errors],
    )
    return HTTPException(status_code=status_code, detail=detail.model_dump())


def bad_request(message: str) -> HTTPException:
    return api_error(status_code=400, code="bad_request", message=message)


def not_found(message: str) -> HTTPException:
    return api_error(status_code=404, code="not_found", message=message)


def conflict(message: str) -> HTTPException:
    return api_error(status_code=409, code="conflict", message=message)


def dependency_unavailable(
    message: str = "The operation could not be completed by a required service.",
) -> HTTPException:
    return api_error(
        status_code=503,
        code="dependency_unavailable",
        message=message,
        retryable=True,
    )


def api_http_error(
    exc: Exception,
    *,
    conflict_types: tuple[type[Exception], ...] = (),
) -> HTTPException:
    """The HTTP error for an exception raised while serving a request.

    - an ``HTTPException`` is returned unchanged;
    - one of ``conflict_types``, the exceptions with which the application's own client libraries
      report a conflict, becomes 409 with a fixed message;
    - ``LookupError`` becomes 404 and ``TypeError`` or ``ValueError`` 400, with the exception's own
      message: raise them with text the caller may read;
    - anything else becomes a retryable 503 that says nothing about the cause.
    """

    if isinstance(exc, HTTPException):
        return exc
    if isinstance(exc, conflict_types):
        # The message of a client library can carry the upstream request and response.
        return conflict("The request conflicts with the current state of the resource.")
    if isinstance(exc, ValidationError):
        return bad_request(_validation_message(exc))
    if isinstance(exc, LookupError):
        return not_found(_message(exc, "The resource was not found."))
    if isinstance(exc, (TypeError, ValueError)):
        return bad_request(_message(exc, "The request is not valid."))
    return dependency_unavailable()


def resource_collection_response(
    *,
    items: Sequence[ResourceT],
    limit: int,
    offset: int,
    total_items: int,
) -> ResourceCollection[ResourceT]:
    """Build one page at a FastAPI boundary, answering an invalid window with HTTP 400."""

    try:
        return build_resource_collection(
            items=items,
            limit=limit,
            offset=offset,
            total_items=total_items,
        )
    except ValidationError:
        # The rows are the application's own: the caller did nothing wrong.
        raise
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def result_event(body: Any) -> str:
    """Frame the final ``result`` event from the body the action answers without the stream."""

    return frame_event(RESULT_EVENT, jsonable_encoder(body))


def error_event(
    exc: Exception,
    *,
    conflict_types: tuple[type[Exception], ...] = (),
) -> str:
    """Frame the final ``error`` event from the exception the action would have raised.

    The exception goes through ``api_http_error`` first, so an unexpected failure says as little as
    it does outside a stream.
    """

    http_error = api_http_error(exc, conflict_types=conflict_types)
    error = ProgressStreamError(
        status_code=http_error.status_code,
        detail=jsonable_encoder(http_error.detail),
    )
    return frame_event(ERROR_EVENT, error.model_dump(mode="json"))


def progress_stream_response(events: Iterable[str] | AsyncIterable[str]) -> StreamingResponse:
    """Answer framed events as ``text/event-stream`` that no cache may store."""

    return StreamingResponse(
        events,
        media_type=PROGRESS_STREAM_MEDIA_TYPE,
        headers={"Cache-Control": "no-store"},
    )


def _message(exc: Exception, fallback: str) -> str:
    text = str(exc)
    return text if text.strip() else fallback


def _validation_message(exc: ValidationError) -> str:
    """What is wrong and where, without the values: Pydantic's own text repeats them."""

    problems = []
    for error in exc.errors(include_url=False, include_context=False, include_input=False):
        location = ".".join(str(part) for part in error["loc"])
        problems.append(f"{location}: {error['msg']}" if location else error["msg"])
    return "; ".join(problems)


__all__ = [
    "api_error",
    "api_error_with_inputs",
    "api_http_error",
    "bad_request",
    "conflict",
    "dependency_unavailable",
    "error_event",
    "not_found",
    "progress_stream_response",
    "resource_collection_response",
    "result_event",
]
