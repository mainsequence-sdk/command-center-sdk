from __future__ import annotations

import json
from collections.abc import Iterator
from copy import deepcopy
from functools import cache
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator
from pydantic import BaseModel
from referencing import Registry, Resource

from mainsequence_command_center import (
    BulkActionDiscovery,
    BulkActionExecutionRequest,
    BulkActionPreflightResponse,
    ResourceCollection,
    ResourceDiscovery,
    TutorialProgress,
    TutorialStepActionRequest,
    contract_schema,
    contract_schemas,
)

REPOSITORY = Path(__file__).resolve().parents[2]
BUNDLE = REPOSITORY / "command-center-sdk" / "contracts"

MODELS: dict[str, type[BaseModel]] = {
    "command-center.resource_collection@v1": ResourceCollection[dict[str, Any]],
    "command-center.resource_discovery@v1": ResourceDiscovery,
    "command-center.bulk_action_discovery@v1": BulkActionDiscovery,
    "command-center.bulk_action_execution@v1": BulkActionExecutionRequest,
    "command-center.bulk_action_preflight@v1": BulkActionPreflightResponse,
    "command-center.tutorial_progress@v1": TutorialProgress,
    "command-center.tutorial_step_action@v1": TutorialStepActionRequest,
}


def manifest_entries() -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = json.loads((BUNDLE / "manifest.json").read_text())["schemas"]
    return entries


def fixtures(kind: str) -> list[tuple[str, str]]:
    return [
        (entry["contract"], file)
        for entry in manifest_entries()
        if entry["contract"] in MODELS
        for file in entry["fixtures"][kind]
    ]


def read_fixture(file: str) -> Any:
    return json.loads((BUNDLE / file).read_text())


@cache
def validator(contract: str) -> Draft202012Validator:
    registry: Registry = Registry().with_resources(
        (schema["$id"], Resource.from_contents(schema)) for schema in contract_schemas().values()
    )
    return Draft202012Validator(contract_schema(contract), registry=registry)


def written(model: BaseModel) -> Any:
    return json.loads(model.model_dump_json())


REPLACEMENTS: tuple[Any, ...] = (
    None, True, False, 0, 1, -1, 1.5, "", " ", "\ufeff", "\x85", "5", "é", "año", "a b", "a.b",
    "a..b", "__proto__", "a.constructor", "Upper", "name\n", "/", "//x", "/a/../b", "/a/%2E/b",
    "/a?b", "/a b", "/café", "/a/{uid}", "/ok/path/", "2026-12-22", "2026-12-22T10:00:00",
    "2026-12-22T10:00:00+02:00", [], [None], ["a", "a"], {}, {"limit": 1},
)  # fmt: skip


def mutations(value: Any) -> Iterator[Any]:
    """The payload with one thing changed, for every place in it."""

    def places(node: Any, path: tuple[Any, ...]) -> Iterator[tuple[Any, ...]]:
        yield path
        if isinstance(node, dict):
            for key, child in node.items():
                yield from places(child, (*path, key))
        elif isinstance(node, list):
            for index, child in enumerate(node):
                yield from places(child, (*path, index))

    for path in places(value, ()):
        changed = deepcopy(value)
        target = changed
        for part in path:
            target = target[part]
        if isinstance(target, dict):
            target["not_in_contract"] = 1
            yield changed
        elif isinstance(target, list) and target:
            target.append(deepcopy(target[0]))
            yield changed
        if not path:
            continue
        for replacement in REPLACEMENTS:
            changed = deepcopy(value)
            parent = changed
            for part in path[:-1]:
                parent = parent[part]
            parent[path[-1]] = replacement
            yield changed
        changed = deepcopy(value)
        parent = changed
        for part in path[:-1]:
            parent = parent[part]
        del parent[path[-1]]
        yield changed
