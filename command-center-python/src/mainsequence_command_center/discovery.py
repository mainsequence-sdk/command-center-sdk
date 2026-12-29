"""Builders and query validation for resource discovery endpoints."""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass

from .bulk_actions import BulkActionDefinition
from .collections import (
    FilterValue,
    ResourceBooleanFilter,
    ResourceColumn,
    ResourceColumnDataType,
    ResourceColumnImportance,
    ResourceDescriptor,
    ResourceDiscovery,
    ResourceFilter,
    ResourceFilterOption,
    ResourceIdentity,
    ResourceListControls,
    ResourceListDiscovery,
    ResourceSearchControl,
    ResourceSelectFilter,
    ResourceTextFilter,
)

PRESENTATION_QUERY_KEYS = frozenset(
    {"light", "limit", "offset", "ordering", "page", "page_size", "sort"}
)


@dataclass(frozen=True)
class ResourceDiscoverySpec:
    """A validated discovery response and the query keys that may scope it."""

    response: ResourceDiscovery
    semantic_query_keys: frozenset[str]


def resolve_resource_discovery(
    spec_key: str,
    query_keys: Iterable[str],
    *,
    specs: Mapping[str, ResourceDiscoverySpec],
) -> ResourceDiscovery:
    """Resolve one discovery response after refusing presentation and unknown query keys.

    Raises ``LookupError`` for an unknown specification and ``ValueError`` for a query key.
    """

    try:
        spec = specs[spec_key]
    except KeyError as exc:
        raise LookupError(f"Resource discovery specification {spec_key!r} was not found.") from exc

    supplied = set(query_keys)
    presentation_keys = sorted(supplied & PRESENTATION_QUERY_KEYS)
    if presentation_keys:
        raise ValueError(
            "Resource discovery does not accept presentation query keys: "
            f"{', '.join(presentation_keys)}."
        )
    unknown = sorted(supplied - spec.semantic_query_keys)
    if unknown:
        raise ValueError(f"Unsupported resource discovery query keys: {', '.join(unknown)}.")
    return spec.response


def resource_column(
    value_path: str,
    header: str,
    data_type: ResourceColumnDataType = "text",
    *,
    column_id: str | None = None,
    importance: ResourceColumnImportance | None = None,
    sortable_key: str | None = None,
    filter_key: str | None = None,
) -> ResourceColumn:
    """Build a visible column that shows the value at a dotted path.

    The column id is the path with ``-`` for ``_`` and ``.``. Pass ``column_id`` when that is not
    lowercase letters, digits and dashes starting with a letter.
    """

    return ResourceColumn(
        id=column_id or value_path.replace("_", "-").replace(".", "-"),
        header=header,
        value_path=value_path,
        data_type=data_type,
        importance=importance,
        sortable_key=sortable_key,
        filter_key=filter_key,
    )


def resource_text_filter(key: str, label: str) -> ResourceTextFilter:
    return ResourceTextFilter(key=key, label=label)


def resource_boolean_filter(key: str, label: str) -> ResourceBooleanFilter:
    return ResourceBooleanFilter(key=key, label=label)


def resource_select_filter(
    key: str,
    label: str,
    values: Sequence[tuple[FilterValue, str]],
) -> ResourceSelectFilter:
    """Build a select filter from ``(value, label)`` pairs."""

    return ResourceSelectFilter(
        key=key,
        label=label,
        options=[
            ResourceFilterOption(value=value, label=option_label) for value, option_label in values
        ],
    )


def build_resource_discovery_spec(
    *,
    resource_id: str,
    label: str,
    item_label: str,
    identity_fields: Sequence[str],
    columns: Sequence[ResourceColumn],
    search: bool = False,
    filters: Sequence[ResourceFilter] = (),
    ordering: Sequence[str] = (),
    bulk_actions: Sequence[BulkActionDefinition] = (),
) -> ResourceDiscoverySpec:
    """Build the discovery metadata of one resource list.

    ``ordering`` lists the values the list endpoint can sort by; a column's ``sortable_key`` must be
    one of them.
    """

    semantic_query_keys = {item.key for item in filters}
    search_control = None
    if search:
        semantic_query_keys.add("search")
        search_control = ResourceSearchControl(
            placeholder=f"Search {item_label}",
            fields=[column.id for column in columns],
        )
    return ResourceDiscoverySpec(
        response=ResourceDiscovery(
            resource=ResourceDescriptor(
                id=resource_id,
                label=label,
                item_label=item_label,
                identity=ResourceIdentity(fields=list(identity_fields)),
            ),
            list=ResourceListDiscovery(
                controls=ResourceListControls(
                    search=search_control,
                    filters=list(filters),
                    ordering=list(ordering),
                ),
                columns=list(columns),
            ),
            bulk_actions=list(bulk_actions),
        ),
        semantic_query_keys=frozenset(semantic_query_keys),
    )


__all__ = [
    "PRESENTATION_QUERY_KEYS",
    "ResourceDiscoverySpec",
    "build_resource_discovery_spec",
    "resolve_resource_discovery",
    "resource_boolean_filter",
    "resource_column",
    "resource_select_filter",
    "resource_text_filter",
]
