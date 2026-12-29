"""Bulk actions: how a backend advertises them, checks a selection and receives the request."""

from __future__ import annotations

import re
from collections.abc import Sequence
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import (
    AfterValidator,
    Field,
    StrictBool,
    StrictFloat,
    StrictInt,
    field_validator,
    model_validator,
)

from ._base import HttpContractModel, NonBlankStr, is_absent, require_unique

BULK_ACTION_DISCOVERY_CONTRACT = "command-center.bulk_action_discovery@v1"
BULK_ACTION_EXECUTION_CONTRACT = "command-center.bulk_action_execution@v1"
BULK_ACTION_PREFLIGHT_CONTRACT = "command-center.bulk_action_preflight@v1"

_PRESENTATION_FILTER_KEYS = frozenset(
    {"light", "limit", "offset", "ordering", "page", "page_size", "search", "sort"}
)
# The printable ASCII characters a browser leaves unchanged in a URL path.
_ENDPOINT = re.compile(r"/(?!/)[A-Za-z0-9\-._~!$&'()*+,;=:@%|\[\]/]+")
_DOT_SEGMENT = re.compile(r"(?:\.|%2e){1,2}", re.IGNORECASE)


def _validate_endpoint(value: str) -> str:
    if not _ENDPOINT.fullmatch(value) or any(
        _DOT_SEGMENT.fullmatch(segment) for segment in value.split("/")
    ):
        raise ValueError(
            f"{value!r} is not a safe bulk-action endpoint: use an absolute path without a query, "
            "a fragment, spaces, dot segments or characters that need percent-encoding."
        )
    return value


BulkActionEndpoint = Annotated[str, AfterValidator(_validate_endpoint)]
"""An absolute path on the application's own backend, exactly as a browser sends it."""

BulkActionResourceId = str | StrictInt | StrictFloat


class BulkActionExplicitSelection(HttpContractModel):
    mode: Literal["explicit"]
    uids: list[BulkActionResourceId] = Field(min_length=1)

    @field_validator("uids")
    @classmethod
    def _validate_uids(cls, value: list[BulkActionResourceId]) -> list[BulkActionResourceId]:
        if any(isinstance(uid, str) and not uid.strip() for uid in value):
            raise ValueError("Bulk-action resource string ids must not be blank.")
        require_unique(value, "Bulk-action resource ids")
        return value


class BulkActionAllMatchingQuery(HttpContractModel):
    filters: dict[str, Any]
    search: str | None = Field(default=None, exclude_if=is_absent)

    @field_validator("filters")
    @classmethod
    def _refuse_presentation_filters(cls, value: dict[str, Any]) -> dict[str, Any]:
        invalid = sorted(_PRESENTATION_FILTER_KEYS.intersection(value))
        if invalid:
            raise ValueError(
                f"Bulk-action filters contain presentation keys: {', '.join(invalid)}."
            )
        return value


class BulkActionAllMatchingSelection(HttpContractModel):
    mode: Literal["all_matching"]
    query: BulkActionAllMatchingQuery


BulkActionSelection = Annotated[
    BulkActionExplicitSelection | BulkActionAllMatchingSelection,
    Field(discriminator="mode"),
]


class BulkActionExecutionRequest(HttpContractModel):
    """``command-center.bulk_action_execution@v1``: what preflight and execution receive."""

    selection: BulkActionSelection
    options: dict[str, Any]


class BulkActionConfirmation(HttpContractModel):
    title: str
    word: str
    button_label: str
    warning: str


class BulkActionOption(HttpContractModel):
    key: NonBlankStr
    type: Literal["boolean"]
    default: StrictBool
    label: str
    description: str


class BulkActionDefinition(HttpContractModel):
    """One action a resource list offers on a selection."""

    id: NonBlankStr
    label: NonBlankStr
    endpoint: BulkActionEndpoint
    method: Literal["POST"]
    selection_modes: list[Literal["explicit", "all_matching"]] = Field(min_length=1)
    options: list[BulkActionOption]
    tone: Literal["default", "primary", "warning", "danger"] | None = Field(
        default=None, exclude_if=is_absent
    )
    confirmation: BulkActionConfirmation | None = Field(default=None, exclude_if=is_absent)
    preflight_endpoint: BulkActionEndpoint | None = Field(default=None, exclude_if=is_absent)

    @model_validator(mode="after")
    def _validate_unique_values(self) -> BulkActionDefinition:
        require_unique(self.selection_modes, "Bulk-action selection modes")
        require_unique((option.key for option in self.options), "Bulk-action option keys")
        return self


def _validate_action_ids(value: list[BulkActionDefinition]) -> list[BulkActionDefinition]:
    require_unique((action.id for action in value), "Bulk-action ids")
    return value


BulkActionDefinitions = Annotated[list[BulkActionDefinition], AfterValidator(_validate_action_ids)]
"""The actions of one resource list, each with its own id."""


class BulkActionDiscovery(HttpContractModel):
    """``command-center.bulk_action_discovery@v1``: the actions the caller may run."""

    actions: BulkActionDefinitions


class BulkActionPreflightResponse(HttpContractModel):
    """``command-center.bulk_action_preflight@v1``.

    The contract allows fields of the application's own: subclass this model to declare them.
    """

    model_config = HttpContractModel.model_config | {"extra": "allow"}

    allowed: StrictBool
    detail: str | None = Field(default=None, exclude_if=is_absent)
    matched_count: StrictInt | None = Field(default=None, ge=0, exclude_if=is_absent)
    blockers: list[str] | None = Field(default=None, exclude_if=is_absent)
    warnings: list[str] | None = Field(default=None, exclude_if=is_absent)


class BulkDeletedRow(HttpContractModel):
    """One row a bulk delete removed."""

    uid: str
    unique_identifier: str | None = Field(default=None, exclude_if=is_absent)


class BulkDeleteFailure(HttpContractModel):
    """One selected row a bulk delete did not remove, and why."""

    uid: str
    detail: str


def build_bulk_delete_action(
    *,
    action_id: str,
    label: str,
    endpoint: str,
    preflight_endpoint: str,
    confirmation_title: str,
    confirmation_warning: str,
    options: Sequence[BulkActionOption] = (),
) -> BulkActionDefinition:
    """Build the standard destructive action on an explicit selection.

    ``options`` are the action's declared options; its routes read their values with
    ``bulk_action_option_values``.
    """

    return BulkActionDefinition(
        id=action_id,
        label=label,
        endpoint=endpoint,
        preflight_endpoint=preflight_endpoint,
        method="POST",
        tone="danger",
        selection_modes=["explicit"],
        confirmation=BulkActionConfirmation(
            title=confirmation_title,
            word="DELETE",
            button_label=label,
            warning=confirmation_warning,
        ),
        options=list(options),
    )


def bulk_action_option_values(
    request: BulkActionExecutionRequest,
    options: Sequence[BulkActionOption] = (),
) -> dict[str, Any]:
    """The request's value of each declared option, or its default.

    An option the action does not declare, or a value of the wrong type, raises ``ValueError``.
    """

    declared = {option.key: option for option in options}
    unsupported = sorted(key for key in request.options if key not in declared)
    if unsupported:
        raise ValueError(f"This bulk action does not support options: {', '.join(unsupported)}.")
    values: dict[str, Any] = {}
    for key, option in declared.items():
        value = request.options.get(key, option.default)
        if not isinstance(value, bool):
            raise ValueError(f"Bulk-action option {key!r} must be true or false.")
        values[key] = value
    return values


def explicit_uuid_selection(
    request: BulkActionExecutionRequest,
    *,
    options: Sequence[BulkActionOption] = (),
) -> list[str]:
    """The selected UUIDs in canonical form, for an action that takes only explicit UUIDs.

    The request may carry only the action's declared ``options``. Anything else raises
    ``ValueError``.
    """

    if not isinstance(request.selection, BulkActionExplicitSelection):
        raise ValueError("This bulk action supports only explicit UID selection.")
    bulk_action_option_values(request, options)

    normalized: list[str] = []
    for resource_id in request.selection.uids:
        try:
            normalized.append(str(UUID(str(resource_id))))
        except ValueError as exc:
            raise ValueError(f"Bulk-action resource id {resource_id!r} is not a UUID.") from exc
    require_unique(normalized, "Bulk-action resource ids")
    return normalized


__all__ = [
    "BULK_ACTION_DISCOVERY_CONTRACT",
    "BULK_ACTION_EXECUTION_CONTRACT",
    "BULK_ACTION_PREFLIGHT_CONTRACT",
    "BulkActionAllMatchingQuery",
    "BulkActionAllMatchingSelection",
    "BulkActionConfirmation",
    "BulkActionDefinition",
    "BulkActionDefinitions",
    "BulkActionDiscovery",
    "BulkActionEndpoint",
    "BulkActionExecutionRequest",
    "BulkActionExplicitSelection",
    "BulkActionOption",
    "BulkActionPreflightResponse",
    "BulkActionResourceId",
    "BulkActionSelection",
    "BulkDeleteFailure",
    "BulkDeletedRow",
    "build_bulk_delete_action",
    "bulk_action_option_values",
    "explicit_uuid_selection",
]
