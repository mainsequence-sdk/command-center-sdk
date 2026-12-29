from __future__ import annotations

from typing import Any
from uuid import uuid4

import pytest
from pydantic import BaseModel, ValidationError

from mainsequence_command_center import (
    BulkActionExecutionRequest,
    BulkActionOption,
    BulkActionPreflightResponse,
    ResourceCollection,
    ResourceColumn,
    ResourceDiscoverySpec,
    build_bulk_delete_action,
    build_resource_collection,
    build_resource_discovery_spec,
    bulk_action_option_values,
    explicit_uuid_selection,
    resolve_resource_discovery,
    resource_boolean_filter,
    resource_column,
    resource_select_filter,
    resource_text_filter,
)


class Row(BaseModel):
    uid: str


CASCADE = BulkActionOption(
    key="cascade", type="boolean", default=False, label="Cascade", description="Delete children."
)


def _spec(**changes: Any) -> ResourceDiscoverySpec:
    arguments: dict[str, Any] = {
        "resource_id": "records",
        "label": "Records",
        "item_label": "records",
        "identity_fields": ("uid",),
        "columns": (resource_column("display_name", "Name"),),
    }
    return build_resource_discovery_spec(**(arguments | changes))


def _request(uids: list[Any], **options: Any) -> BulkActionExecutionRequest:
    return BulkActionExecutionRequest.model_validate(
        {"selection": {"mode": "explicit", "uids": uids}, "options": options}
    )


def test_a_collection_writes_the_names_on_the_wire_without_asking_for_aliases() -> None:
    page = build_resource_collection(items=[Row(uid="a")], limit=2, offset=2, total_items=3)

    assert page.page_info.has_previous_page is True
    assert page.model_dump() == {
        "items": [{"uid": "a"}],
        "pageInfo": {
            "pageIndex": 1,
            "pageSize": 2,
            "totalItems": 3,
            "hasNextPage": False,
            "hasPreviousPage": True,
        },
    }


@pytest.mark.parametrize(
    ("window", "reason"),
    [
        ({"limit": 0, "offset": 0, "total_items": 0}, "limit"),
        ({"limit": 10, "offset": -10, "total_items": 0}, "offset"),
        ({"limit": 10, "offset": 5, "total_items": 0}, "aligned"),
        ({"limit": 10, "offset": 0, "total_items": -1}, "total_items"),
        ({"limit": 1, "offset": 0, "total_items": 2, "items": [{}, {}]}, "at most one"),
    ],
)
def test_a_collection_refuses_an_impossible_window(window: dict[str, Any], reason: str) -> None:
    with pytest.raises(ValueError, match=reason):
        build_resource_collection(**({"items": []} | window))


def test_a_collection_holds_objects_only() -> None:
    with pytest.raises(ValidationError, match="model or a mapping"):
        build_resource_collection(items=["a"], limit=1, offset=0, total_items=1)
    assert ResourceCollection[Row].model_validate(
        {
            "items": [{"uid": "a"}],
            "pageInfo": {
                "pageIndex": 0,
                "pageSize": 1,
                "totalItems": 1,
                "hasNextPage": False,
                "hasPreviousPage": False,
            },
        }
    ).items == [Row(uid="a")]


def test_discovery_describes_search_filters_and_sorting() -> None:
    spec = _spec(
        columns=(
            resource_column("display_name", "Name", sortable_key="name"),
            resource_column("owner.createdAt", "Created", "datetime", column_id="created"),
        ),
        search=True,
        filters=(
            resource_text_filter("owner", "Owner"),
            resource_boolean_filter("active", "Active"),
            resource_select_filter("level", "Level", [(1, "One"), ("2", "Two")]),
        ),
        ordering=("name", "-name"),
    )
    written = spec.response.model_dump()

    assert spec.semantic_query_keys == {"search", "owner", "active", "level"}
    assert [column["id"] for column in written["list"]["columns"]] == ["display-name", "created"]
    assert written["list"]["controls"]["ordering"] == ["name", "-name"]
    assert written["list"]["controls"]["filters"][2]["options"][0] == {"value": 1, "label": "One"}
    assert "extensions" not in written


def test_discovery_refuses_what_a_browser_would() -> None:
    for unsafe in ("año", "a b", "constructor", "a..b", ""):
        with pytest.raises(ValidationError, match="safe field path"):
            ResourceColumn(id="c", header="C", value_path=unsafe, data_type="text")
        with pytest.raises(ValidationError, match="safe field path"):
            _spec(identity_fields=(unsafe,))
    with pytest.raises(ValidationError, match="undeclared ordering key"):
        _spec(columns=(resource_column("name", "Name", sortable_key="name"),))
    with pytest.raises(ValidationError, match="provided together"):
        ResourceColumn(id="c", header="C", value_path="name")


def test_discovery_is_resolved_for_known_semantic_keys_only() -> None:
    specs = {"records": _spec(search=True)}

    assert resolve_resource_discovery("records", ["search"], specs=specs).resource.id == "records"
    with pytest.raises(ValueError, match="presentation query keys: limit"):
        resolve_resource_discovery("records", ["limit"], specs=specs)
    with pytest.raises(ValueError, match="Unsupported .*: other"):
        resolve_resource_discovery("records", ["other"], specs=specs)
    with pytest.raises(LookupError, match="'missing'"):
        resolve_resource_discovery("missing", [], specs=specs)


def test_the_delete_action_asks_for_confirmation() -> None:
    action = build_bulk_delete_action(
        action_id="delete",
        label="Delete records",
        endpoint="/v1/records/bulk-delete/",
        preflight_endpoint="/v1/records/bulk-delete/preflight/",
        confirmation_title="Delete records?",
        confirmation_warning="This cannot be undone.",
        options=[CASCADE],
    )

    assert action.confirmation is not None and action.confirmation.word == "DELETE"
    assert action.options == [CASCADE]
    assert action.model_dump()["tone"] == "danger"


def test_option_values_take_defaults_and_refuse_the_undeclared() -> None:
    assert bulk_action_option_values(_request(["a"]), [CASCADE]) == {"cascade": False}
    assert bulk_action_option_values(_request(["a"], cascade=True), [CASCADE]) == {"cascade": True}
    with pytest.raises(ValueError, match="does not support options: cascade"):
        bulk_action_option_values(_request(["a"], cascade=True))
    with pytest.raises(ValueError, match="true or false"):
        bulk_action_option_values(_request(["a"], cascade=1), [CASCADE])


def test_a_uuid_selection_is_canonical_and_names_each_resource_once() -> None:
    uid = str(uuid4())

    assert explicit_uuid_selection(_request([uid.upper()])) == [uid]
    with pytest.raises(ValueError, match="must be unique"):
        explicit_uuid_selection(_request([uid, uid.upper()]))
    with pytest.raises(ValueError, match="is not a UUID"):
        explicit_uuid_selection(_request([5]))
    with pytest.raises(ValueError, match="only explicit"):
        explicit_uuid_selection(
            BulkActionExecutionRequest.model_validate(
                {"selection": {"mode": "all_matching", "query": {"filters": {}}}, "options": {}}
            )
        )


def test_resource_ids_are_unique_however_large_or_written() -> None:
    assert _request([10**400, "1", 1]).selection
    for repeated in (["a", "a"], [1, 1.0]):
        with pytest.raises(ValidationError, match="must be unique"):
            _request(repeated)
    with pytest.raises(ValidationError):
        _request([True])


def test_a_preflight_carries_fields_of_the_application() -> None:
    class Preflight(BulkActionPreflightResponse):
        impact: list[str]

    assert Preflight(allowed=False, blockers=["In use."], impact=["children"]).model_dump() == {
        "allowed": False,
        "blockers": ["In use."],
        "impact": ["children"],
    }
