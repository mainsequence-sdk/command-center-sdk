"""Resource collections and the discovery response that describes a resource list."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Annotated, Any, Generic, Literal, TypeVar

from pydantic import (
    BaseModel,
    Field,
    StrictBool,
    StrictFloat,
    StrictInt,
    field_validator,
    model_validator,
)

from ._base import FieldPath, HttpContractModel, NonBlankStr, is_absent, require_unique
from .bulk_actions import BulkActionDefinitions

RESOURCE_COLLECTION_CONTRACT = "command-center.resource_collection@v1"
RESOURCE_DISCOVERY_CONTRACT: Literal["command-center.resource_discovery@v1"] = (
    "command-center.resource_discovery@v1"
)

ResourceT = TypeVar("ResourceT")
FilterValue = StrictBool | StrictInt | StrictFloat | str
ResourceColumnDataType = Literal[
    "text", "number", "boolean", "date", "datetime", "badge", "list", "json"
]
ResourceColumnImportance = Literal["primary", "secondary", "tertiary"]


class ResourcePageInfo(HttpContractModel):
    page_index: StrictInt = Field(alias="pageIndex", ge=0)
    page_size: StrictInt = Field(alias="pageSize", ge=1)
    total_items: StrictInt = Field(alias="totalItems", ge=0)
    has_next_page: StrictBool = Field(alias="hasNextPage")
    has_previous_page: StrictBool = Field(alias="hasPreviousPage")


class ResourceSearchControl(HttpContractModel):
    placeholder: NonBlankStr
    fields: list[NonBlankStr] = Field(min_length=1)

    @field_validator("fields")
    @classmethod
    def _validate_unique_fields(cls, value: list[str]) -> list[str]:
        require_unique(value, "Search fields")
        return value


class ResourceFilterOption(HttpContractModel):
    value: FilterValue
    label: NonBlankStr


class ResourceTextFilter(HttpContractModel):
    key: NonBlankStr
    label: NonBlankStr
    type: Literal["text"] = "text"


class ResourceBooleanFilter(HttpContractModel):
    key: NonBlankStr
    label: NonBlankStr
    type: Literal["boolean"] = "boolean"


class ResourceSelectFilter(HttpContractModel):
    key: NonBlankStr
    label: NonBlankStr
    type: Literal["select"] = "select"
    options: list[ResourceFilterOption] = Field(min_length=1)

    @model_validator(mode="after")
    def _validate_unique_options(self) -> ResourceSelectFilter:
        require_unique(
            ((type(option.value).__name__, option.value) for option in self.options),
            "Select filter option values",
        )
        return self


ResourceFilter = Annotated[
    ResourceTextFilter | ResourceBooleanFilter | ResourceSelectFilter,
    Field(discriminator="type"),
]


class ResourceListControls(HttpContractModel):
    search: ResourceSearchControl | None
    filters: list[ResourceFilter]
    ordering: list[NonBlankStr]

    @model_validator(mode="after")
    def _validate_unique_controls(self) -> ResourceListControls:
        require_unique((item.key for item in self.filters), "Filter keys")
        require_unique(self.ordering, "Ordering values")
        return self


class ResourceCollection(HttpContractModel, Generic[ResourceT]):
    """``command-center.resource_collection@v1``: one page of resources."""

    items: list[ResourceT]
    page_info: ResourcePageInfo = Field(alias="pageInfo")
    controls: ResourceListControls | None = Field(default=None, exclude_if=is_absent)
    bulk_actions: BulkActionDefinitions | None = Field(
        default=None, alias="bulkActions", exclude_if=is_absent
    )

    @field_validator("items")
    @classmethod
    def _validate_items_are_objects(cls, value: list[ResourceT]) -> list[ResourceT]:
        if not all(isinstance(item, (BaseModel, Mapping)) for item in value):
            raise ValueError("Every item of a resource collection must be a model or a mapping.")
        return value


def build_resource_collection(
    *,
    items: Sequence[ResourceT],
    limit: int,
    offset: int,
    total_items: int,
) -> ResourceCollection[ResourceT]:
    """Build one exact page from an already paginated result set."""

    if limit < 1:
        raise ValueError("limit must be greater than or equal to 1.")
    if offset < 0:
        raise ValueError("offset must be greater than or equal to 0.")
    if offset % limit:
        raise ValueError("offset must be aligned to the requested page size.")
    if total_items < 0:
        raise ValueError("total_items must be greater than or equal to 0.")

    page_items = list(items)
    if len(page_items) > limit:
        raise ValueError("items must contain at most one requested page.")
    return ResourceCollection[ResourceT](
        items=page_items,
        page_info=ResourcePageInfo(
            page_index=offset // limit,
            page_size=limit,
            total_items=total_items,
            has_next_page=offset + len(page_items) < total_items,
            has_previous_page=offset > 0,
        ),
    )


class ResourceIdentity(HttpContractModel):
    fields: list[FieldPath] = Field(min_length=1)

    @field_validator("fields")
    @classmethod
    def _validate_unique_fields(cls, value: list[str]) -> list[str]:
        require_unique(value, "Identity fields")
        return value


class ResourceDescriptor(HttpContractModel):
    id: str = Field(pattern=r"^[a-z][a-z0-9-]*$")
    label: NonBlankStr
    item_label: NonBlankStr
    identity: ResourceIdentity
    extensions: dict[str, Any] | None = Field(default=None, exclude_if=is_absent)


class ResourceColumn(HttpContractModel):
    """One column. Without ``value_path`` the frontend renders it with its own column of that id."""

    id: str = Field(pattern=r"^[a-z][a-z0-9-]*$")
    header: NonBlankStr
    value_path: FieldPath | None = Field(default=None, exclude_if=is_absent)
    data_type: ResourceColumnDataType | None = Field(default=None, exclude_if=is_absent)
    default_visible: StrictBool = True
    hideable: StrictBool = True
    sortable_key: str | None = Field(default=None, exclude_if=is_absent)
    filter_key: str | None = Field(default=None, exclude_if=is_absent)
    importance: ResourceColumnImportance | None = Field(default=None, exclude_if=is_absent)
    align: Literal["start", "center", "end"] | None = Field(default=None, exclude_if=is_absent)
    extensions: dict[str, Any] | None = Field(default=None, exclude_if=is_absent)

    @model_validator(mode="after")
    def _validate_generic_column_pair(self) -> ResourceColumn:
        if (self.value_path is None) != (self.data_type is None):
            raise ValueError("value_path and data_type must be provided together.")
        return self


class ResourceListDiscovery(HttpContractModel):
    controls: ResourceListControls
    columns: list[ResourceColumn] = Field(min_length=1)

    @model_validator(mode="after")
    def _validate_column_references(self) -> ResourceListDiscovery:
        require_unique((column.id for column in self.columns), "Column ids")
        ordering = set(self.controls.ordering)
        filter_keys = {item.key for item in self.controls.filters}
        for column in self.columns:
            if column.sortable_key is not None and column.sortable_key not in ordering:
                raise ValueError(
                    f"Column {column.id!r} references undeclared ordering key "
                    f"{column.sortable_key!r}."
                )
            if column.filter_key is not None and column.filter_key not in filter_keys:
                raise ValueError(
                    f"Column {column.id!r} references undeclared filter key {column.filter_key!r}."
                )
        return self


class ResourceDiscovery(HttpContractModel):
    """``command-center.resource_discovery@v1``: a resource list as this caller may use it."""

    contract: Literal["command-center.resource_discovery@v1"] = RESOURCE_DISCOVERY_CONTRACT
    resource: ResourceDescriptor
    list: ResourceListDiscovery
    bulk_actions: BulkActionDefinitions
    extensions: dict[str, Any] | None = Field(default=None, exclude_if=is_absent)


__all__ = [
    "RESOURCE_COLLECTION_CONTRACT",
    "RESOURCE_DISCOVERY_CONTRACT",
    "FilterValue",
    "ResourceBooleanFilter",
    "ResourceCollection",
    "ResourceColumn",
    "ResourceColumnDataType",
    "ResourceColumnImportance",
    "ResourceDescriptor",
    "ResourceDiscovery",
    "ResourceFilter",
    "ResourceFilterOption",
    "ResourceIdentity",
    "ResourceListControls",
    "ResourceListDiscovery",
    "ResourcePageInfo",
    "ResourceSearchControl",
    "ResourceSelectFilter",
    "ResourceTextFilter",
    "build_resource_collection",
]
