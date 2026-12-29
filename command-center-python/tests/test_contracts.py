"""The models against the SDK's contract bundle: its schemas, fixtures and TypeScript parsers."""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
from typing import Any

import pytest
from conftest import (
    BUNDLE,
    MODELS,
    REPOSITORY,
    fixtures,
    manifest_entries,
    mutations,
    read_fixture,
    validator,
    written,
)
from pydantic import ValidationError

from mainsequence_command_center import SCHEMA_FILES, BulkActionExecutionRequest, contract_schema

# The browser-to-host protocol of an embedded site: no backend reads or writes it.
NOT_BACKEND_CONTRACTS = {"command-center.static_site_iframe@v1"}

# What the models refuse although the schema cannot say it. Most are the
# rules the SDK's own parsers add; refusing an empty sort or filter key, a repeated select value or
# a time without a zone is stricter than they are.
RULES_BEYOND_THE_SCHEMAS = re.compile(
    r"must be unique"
    r"|references undeclared (ordering|filter) key"
    r"|is not a safe bulk-action endpoint"
    r"|must not be blank"
    r"|timezone"
    r"|valid datetime"
    # Not a rule: `$` in a schema pattern matches before a last newline in Python's `re`, which
    # jsonschema uses. JavaScript and the models refuse the newline.
    r"|input_value='name\\n'"
)


def test_every_backend_contract_has_a_model() -> None:
    contracts = {entry["contract"] for entry in manifest_entries()}

    assert set(MODELS) == contracts - NOT_BACKEND_CONTRACTS
    assert set(SCHEMA_FILES) == set(MODELS)


def test_the_packaged_schemas_are_the_ones_the_sdk_publishes() -> None:
    package = REPOSITORY / "command-center-python/src/mainsequence_command_center/schemas"
    bundled = {entry["contract"]: entry["file"] for entry in manifest_entries()}

    assert {path.name for path in package.iterdir()} == set(SCHEMA_FILES.values())
    for contract, name in SCHEMA_FILES.items():
        published = (BUNDLE / bundled[contract]).read_bytes()
        assert (package / name).read_bytes() == published, (
            f"{name} differs: run python scripts/sync_schemas.py"
        )


def test_an_unknown_contract_has_no_schema() -> None:
    with pytest.raises(LookupError, match="no schema"):
        contract_schema("command-center.unknown@v1")


@pytest.mark.parametrize(("contract", "file"), fixtures("valid"))
def test_valid_fixtures_are_read_and_written_unchanged(contract: str, file: str) -> None:
    payload = read_fixture(file)

    assert written(MODELS[contract].model_validate(payload)) == payload
    assert MODELS[contract].model_validate_json(json.dumps(payload))


@pytest.mark.parametrize(("contract", "file"), fixtures("invalid"))
def test_invalid_fixtures_are_refused(contract: str, file: str) -> None:
    with pytest.raises(ValidationError):
        MODELS[contract].model_validate(read_fixture(file))


def _read_mutations() -> tuple[list[tuple[str, Any]], list[tuple[str, Any, str]]]:
    outputs, refusals = [], []
    for contract, file in fixtures("valid"):
        for payload in mutations(read_fixture(file)):
            try:
                model = MODELS[contract].model_validate(payload)
            except ValidationError as error:
                refusals.append((contract, payload, str(error)))
            else:
                outputs.append((contract, written(model)))
    return outputs, refusals


OUTPUTS, REFUSALS = _read_mutations()


def test_whatever_a_model_accepts_it_writes_as_the_schema_says() -> None:
    assert len(OUTPUTS) > 500
    wrong = [
        (contract, output)
        for contract, output in OUTPUTS
        if not validator(contract).is_valid(output)
    ]
    assert wrong == []


def test_a_model_refuses_what_the_schema_accepts_only_for_a_known_rule() -> None:
    assert len(REFUSALS) > 500
    unexplained = [
        (contract, payload, error)
        for contract, payload, error in REFUSALS
        if validator(contract).is_valid(payload) and not RULES_BEYOND_THE_SCHEMAS.search(error)
    ]
    assert unexplained == []


def test_the_sdk_reads_what_the_models_write_and_the_models_read_what_the_sdk_sends() -> None:
    node = shutil.which("node")
    built = (REPOSITORY / "command-center-sdk/dist/guide/index.js").exists()
    if not (node and built) and not os.environ.get("CI"):
        pytest.skip("Needs Node and a built SDK: run npm run sdk:build.")
    assert node and built

    cases = [
        {"contract": contract, "payload": output}
        for contract, output in OUTPUTS
        if contract != "command-center.bulk_action_execution@v1"
    ]
    answer = subprocess.run(
        [node, "tests/typescript_parsers.mjs"],
        cwd=REPOSITORY / "command-center-python",
        input=json.dumps(cases),
        capture_output=True,
        text=True,
        check=True,
    )
    result = json.loads(answer.stdout)

    refused = [(case, error) for case, error in zip(cases, result["errors"], strict=True) if error]
    assert refused == []
    for request in result["requests"]:
        assert written(BulkActionExecutionRequest.model_validate(request)) == request
