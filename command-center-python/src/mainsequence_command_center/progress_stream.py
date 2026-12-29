"""Progress events on the response of a long request.

A caller that wants progress sends the action's own request with
``Accept: text/event-stream``. An application that supports it answers ``200`` with
an event stream instead of its ordinary JSON body:

- zero or more ``progress`` events, each a whole ``OperationProgress``;
- then exactly one final event: ``result``, whose data is the body the action
  answers without the stream, or ``error``, whose data is a
  ``ProgressStreamError``.

A request refused before the work starts is answered as the ordinary HTTP
error, not as a stream. A stream that ends without a final event tells the
caller nothing about the outcome: ``ProgressStreamParser.close`` raises
``ProgressStreamEndedEarly``.

Framing the ``result`` and ``error`` events and answering the stream need FastAPI:
see ``mainsequence_command_center.fastapi``.
"""

from __future__ import annotations

import json
from collections.abc import Iterable, Iterator
from typing import Any, Literal

from pydantic import Field, field_validator, model_validator

from ._base import HttpContractModel, NonBlankStr
from .operations import ObservableOperation, OperationStep

PROGRESS_STREAM_MEDIA_TYPE = "text/event-stream"
ProgressStreamEventType = Literal["progress", "result", "error"]
PROGRESS_EVENT: Literal["progress"] = "progress"
RESULT_EVENT: Literal["result"] = "result"
ERROR_EVENT: Literal["error"] = "error"


class OperationProgress(HttpContractModel):
    """Where a running action is: its ordered steps and the one in progress.

    Every ``progress`` event carries the whole snapshot. A later one replaces
    the earlier one.
    """

    action: NonBlankStr
    operation_uid: str | None = Field(
        default=None,
        pattern=r"^[0-9a-f-]{36}$",
        description=(
            "Set when the action records an operation the caller can read from the "
            "application if the stream is lost."
        ),
    )
    current_step: str | None = None
    steps: list[OperationStep] = Field(min_length=1)
    message: NonBlankStr | None = None

    @field_validator("steps")
    @classmethod
    def validate_unique_step_keys(cls, value: list[OperationStep]) -> list[OperationStep]:
        keys = [step.key for step in value]
        if len(keys) != len(set(keys)):
            raise ValueError("Progress step keys must be unique.")
        return value

    @model_validator(mode="after")
    def validate_current_step(self) -> OperationProgress:
        running = [step.key for step in self.steps if step.status == "running"]
        if len(running) > 1:
            raise ValueError("Progress has at most one running step.")
        if running and self.current_step != running[0]:
            raise ValueError("current_step must name the running step.")
        if not running and self.current_step is not None:
            raise ValueError("current_step is set only while a step is running.")
        return self

    @classmethod
    def from_operation(
        cls,
        operation: ObservableOperation[Any, Any],
        *,
        message: str | None = None,
    ) -> OperationProgress:
        """Project an ``ObservableOperation`` to its progress, without request or result."""

        running = next((step.key for step in operation.steps if step.status == "running"), None)
        return cls(
            action=operation.action,
            operation_uid=operation.operation_uid,
            current_step=running,
            steps=[step.model_copy(deep=True) for step in operation.steps],
            message=message,
        )


class ProgressStreamError(HttpContractModel):
    """The HTTP error an action would have answered, sent as the final ``error`` event.

    ``detail`` is the ``detail`` of that error's body, unchanged: an
    ``ApiErrorDetail`` in the shared error contract.
    """

    status_code: int = Field(ge=400, le=599)
    detail: Any


class ProgressStreamEvent(HttpContractModel):
    """One parsed event of a progress stream."""

    event: ProgressStreamEventType
    data: Any

    @property
    def is_final(self) -> bool:
        return self.event != PROGRESS_EVENT


class ProgressStreamEndedEarly(RuntimeError):
    """The stream ended without a ``result`` or ``error`` event.

    The outcome of the action is not known. It is neither a failure nor a
    reason to send the action again.
    """


def accepts_progress_stream(accept: str | None) -> bool:
    """Whether an ``Accept`` header asks for the event stream by name.

    ``*/*`` and ``text/*`` do not count: a caller gets the stream only when it
    names ``text/event-stream`` with a quality above zero.
    """

    for media_range in (accept or "").split(","):
        media_type, *parameters = (part.strip() for part in media_range.split(";"))
        if media_type.lower() != PROGRESS_STREAM_MEDIA_TYPE:
            continue
        quality = 1.0
        for parameter in parameters:
            name, _, value = parameter.partition("=")
            if name.strip().lower() == "q":
                try:
                    quality = float(value.strip())
                except ValueError:
                    quality = 0.0
        if quality > 0:
            return True
    return False


def progress_event(progress: OperationProgress) -> str:
    """Frame one ``progress`` event."""

    return frame_event(PROGRESS_EVENT, progress.model_dump(mode="json"))


class ProgressStreamParser:
    """Turn the lines of a progress stream into events, for a caller.

    Feed it the response's lines without their line endings, as HTTP clients
    yield them. ``feed`` returns an event when a line completes one. Call
    ``close`` when the response ends: it raises ``ProgressStreamEndedEarly``
    unless a final event arrived.
    """

    def __init__(self) -> None:
        self._event: str | None = None
        self._data: list[str] = []
        self._finished = False

    @property
    def finished(self) -> bool:
        return self._finished

    def feed(self, line: str) -> ProgressStreamEvent | None:
        if self._finished:
            return None
        if line == "":
            return self._dispatch()
        if line.startswith(":"):
            return None
        field, _, value = line.partition(":")
        value = value.removeprefix(" ")
        if field == "event":
            self._event = value
        elif field == "data":
            self._data.append(value)
        return None

    def close(self) -> None:
        if not self._finished:
            raise ProgressStreamEndedEarly(
                "The progress stream ended without a result or an error. "
                "The outcome of the action is not known."
            )

    def _dispatch(self) -> ProgressStreamEvent | None:
        event, data = self._event, self._data
        self._event, self._data = None, []
        if not data:
            return None
        text = "\n".join(data)
        if event == PROGRESS_EVENT:
            parsed = ProgressStreamEvent(
                event=PROGRESS_EVENT, data=OperationProgress.model_validate(json.loads(text))
            )
        elif event == RESULT_EVENT:
            parsed = ProgressStreamEvent(event=RESULT_EVENT, data=json.loads(text))
        elif event == ERROR_EVENT:
            parsed = ProgressStreamEvent(
                event=ERROR_EVENT, data=ProgressStreamError.model_validate(json.loads(text))
            )
        else:
            return None
        self._finished = parsed.is_final
        return parsed


def iter_progress_stream(lines: Iterable[str]) -> Iterator[ProgressStreamEvent]:
    """Yield the events of a progress stream and stop after its final event.

    Raises ``ProgressStreamEndedEarly`` when the lines end without one.
    """

    parser = ProgressStreamParser()
    for line in lines:
        event = parser.feed(line)
        if event is not None:
            yield event
            if parser.finished:
                return
    parser.close()


def frame_event(event: ProgressStreamEventType, data: Any) -> str:
    """Frame one event from JSON-ready data."""

    payload = json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    # JSON leaves these line separators as they are, and HTTP clients that split a response into
    # lines break the event there.
    for separator in ("\x85", "\u2028", "\u2029"):
        payload = payload.replace(separator, f"\\u{ord(separator):04x}")
    return f"event: {event}\ndata: {payload}\n\n"


__all__ = [
    "ERROR_EVENT",
    "PROGRESS_EVENT",
    "PROGRESS_STREAM_MEDIA_TYPE",
    "RESULT_EVENT",
    "OperationProgress",
    "ProgressStreamEndedEarly",
    "ProgressStreamError",
    "ProgressStreamEvent",
    "ProgressStreamEventType",
    "ProgressStreamParser",
    "accepts_progress_stream",
    "frame_event",
    "iter_progress_stream",
    "progress_event",
]
