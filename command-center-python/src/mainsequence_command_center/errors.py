"""Error bodies an application returns: a stable code, a safe message, and whether to retry."""

from __future__ import annotations

from typing import Literal

from pydantic import Field, StrictBool

from ._base import HttpContractModel, NonBlankStr

ErrorCode = Literal["bad_request", "not_found", "conflict", "dependency_unavailable"]
"""The codes this package uses itself. An application adds its own."""


class ErrorResponse(HttpContractModel):
    """The body of an endpoint whose error detail is plain text."""

    detail: str


class ApiErrorDetail(HttpContractModel):
    """Machine-readable error detail that is safe to show to the caller."""

    code: str = Field(pattern=r"^[a-z][a-z0-9_]*$")
    message: NonBlankStr
    retryable: StrictBool = False


class ApiErrorResponse(HttpContractModel):
    detail: ApiErrorDetail


class ApiInputError(HttpContractModel):
    """One input an error is about, and why; never the value that was sent."""

    input: str
    message: str


class ApiErrorDetailWithInputs(ApiErrorDetail):
    """``ApiErrorDetail`` plus the inputs the error is about, when the code lists them."""

    errors: list[ApiInputError] = Field(default_factory=list)


class ApiErrorWithInputsResponse(HttpContractModel):
    detail: ApiErrorDetailWithInputs


__all__ = [
    "ApiErrorDetail",
    "ApiErrorDetailWithInputs",
    "ApiErrorResponse",
    "ApiErrorWithInputsResponse",
    "ApiInputError",
    "ErrorCode",
    "ErrorResponse",
]
