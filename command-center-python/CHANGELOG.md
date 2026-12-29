# Changelog

## 0.1.0

First release (SDK ADR 021).

- Models for the seven backend contracts of the Command Center SDK: resource collection and
  discovery, bulk-action discovery, preflight and execution, tutorial progress and step action.
- Builders for collections, discovery responses and the bulk-delete action, and checks for query
  keys, option values and UUID selections.
- The JSON Schemas of those contracts, through `contract_schema` and `contract_schemas`.
- Error bodies, observable operations with an in-memory store, and progress streams.
- FastAPI helpers in `mainsequence_command_center.fastapi`, with the `fastapi` extra.
