"""The JSON Schemas of the contracts this package models, exactly as the SDK publishes them."""

from __future__ import annotations

import json
from functools import cache
from importlib.resources import files
from typing import Any

from .bulk_actions import (
    BULK_ACTION_DISCOVERY_CONTRACT,
    BULK_ACTION_EXECUTION_CONTRACT,
    BULK_ACTION_PREFLIGHT_CONTRACT,
)
from .collections import RESOURCE_COLLECTION_CONTRACT, RESOURCE_DISCOVERY_CONTRACT
from .tutorials import TUTORIAL_PROGRESS_CONTRACT, TUTORIAL_STEP_ACTION_CONTRACT

SCHEMA_FILES = {
    RESOURCE_COLLECTION_CONTRACT: "resource-collection-v1.schema.json",
    RESOURCE_DISCOVERY_CONTRACT: "resource-discovery-v1.schema.json",
    BULK_ACTION_DISCOVERY_CONTRACT: "bulk-action-discovery-v1.schema.json",
    BULK_ACTION_EXECUTION_CONTRACT: "bulk-action-execution-v1.schema.json",
    BULK_ACTION_PREFLIGHT_CONTRACT: "bulk-action-preflight-v1.schema.json",
    TUTORIAL_PROGRESS_CONTRACT: "tutorial-progress-v1.schema.json",
    TUTORIAL_STEP_ACTION_CONTRACT: "tutorial-step-action-v1.schema.json",
}


@cache
def _schema_text(contract: str) -> str:
    try:
        name = SCHEMA_FILES[contract]
    except KeyError as exc:
        raise LookupError(f"This package has no schema for contract {contract!r}.") from exc
    return (files(__package__) / "schemas" / name).read_text(encoding="utf-8")


def contract_schema(contract: str) -> dict[str, Any]:
    """The JSON Schema (draft 2020-12) of one contract, by its contract id.

    Some schemas refer to another by its ``$id``: register all of ``contract_schemas()`` with the
    validator.
    """

    schema: dict[str, Any] = json.loads(_schema_text(contract))
    return schema


def contract_schemas() -> dict[str, dict[str, Any]]:
    """Every schema of this package, by contract id."""

    return {contract: contract_schema(contract) for contract in SCHEMA_FILES}


__all__ = ["SCHEMA_FILES", "contract_schema", "contract_schemas"]
