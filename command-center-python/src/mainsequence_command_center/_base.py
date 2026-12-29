"""The strict model base and the text rules every contract shares."""

from __future__ import annotations

import re
from collections.abc import Hashable, Iterable
from typing import Annotated, Any

from pydantic import AfterValidator, BaseModel, ConfigDict

# Python, JavaScript and JSON Schema validators disagree about a few characters. A text made only
# of characters that any of them treats as space is blank, so all of them accept what is written.
_BLANK = re.compile(r"[\s\x1c-\x1f\x85\ufeff]*")
_SAFE_PATH = re.compile(r"[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*")
_BLOCKED_PATH_SEGMENTS = frozenset({"__proto__", "prototype", "constructor"})


class HttpContractModel(BaseModel):
    """Base model for public HTTP wire shapes.

    Unknown fields are refused. Attributes use Python names; what a model writes uses the names on
    the wire, without having to ask for aliases. An optional field that the contract does not let be
    ``null`` accepts ``None`` as "absent" and is left out of the output.
    """

    model_config = ConfigDict(
        extra="forbid",
        populate_by_name=True,
        serialize_by_alias=True,
        allow_inf_nan=False,
    )


def is_absent(value: Any) -> bool:
    return value is None


def require_unique(values: Iterable[Hashable], what: str) -> None:
    listed = list(values)
    if len(listed) != len(set(listed)):
        raise ValueError(f"{what} must be unique.")


def _validate_not_blank(value: str) -> str:
    if _BLANK.fullmatch(value):
        raise ValueError("The text must not be blank.")
    return value


def _validate_field_path(value: str) -> str:
    if not _SAFE_PATH.fullmatch(value) or _BLOCKED_PATH_SEGMENTS.intersection(value.split(".")):
        raise ValueError(
            f"{value!r} is not a safe field path: use ASCII letters, digits and underscores, "
            "with dots between names."
        )
    return value


NonBlankStr = Annotated[str, AfterValidator(_validate_not_blank)]
"""Text with at least one visible character."""

FieldPath = Annotated[str, AfterValidator(_validate_field_path)]
"""A dotted path to a field of a resource, such as ``owner.display_name``."""


__all__ = ["FieldPath", "HttpContractModel", "NonBlankStr"]
