# mainsequence-command-center

Python models and builders for the backend contracts of
[Command Center](https://github.com/mainsequence-sdk/command-center-sdk). An application's backend
uses them to answer a Command Center frontend with JSON the frontend accepts, without writing its
own models from the schemas.

```bash
pip install "mainsequence-command-center[fastapi]"
```

The package needs Python 3.11 or later and Pydantic only. The `fastapi` extra adds the helpers in
`mainsequence_command_center.fastapi`; leave it out for a worker, a client or another framework.

## Contracts

| Contract | Model |
| --- | --- |
| `command-center.resource_collection@v1` | `ResourceCollection[T]` |
| `command-center.resource_discovery@v1` | `ResourceDiscovery` |
| `command-center.bulk_action_discovery@v1` | `BulkActionDiscovery` |
| `command-center.bulk_action_preflight@v1` | `BulkActionPreflightResponse` |
| `command-center.bulk_action_execution@v1` | `BulkActionExecutionRequest` |
| `command-center.tutorial_progress@v1` | `TutorialProgress` |
| `command-center.tutorial_step_action@v1` | `TutorialStepActionRequest` |

`command-center.static_site_iframe@v1` is not here: it is spoken between a browser page and its
host, never by a backend.

The SDK's schemas are the authority; the models implement them. `contract_schema(contract_id)`
returns the schema of one contract as the SDK publishes it, and `contract_schemas()` all of them.

## A resource list

```python
from fastapi import FastAPI, HTTPException, Request

from mainsequence_command_center import (
    ResourceCollection,
    ResourceDiscovery,
    build_resource_discovery_spec,
    resolve_resource_discovery,
    resource_column,
    resource_select_filter,
)
from mainsequence_command_center.fastapi import resource_collection_response

app = FastAPI()

RECORDS = build_resource_discovery_spec(
    resource_id="records",
    label="Records",
    item_label="records",
    identity_fields=["uid"],
    columns=[
        resource_column("name", "Name", sortable_key="name", importance="primary"),
        resource_column("created_at", "Created", "datetime"),
    ],
    search=True,
    filters=[resource_select_filter("status", "Status", [("open", "Open"), ("closed", "Closed")])],
    ordering=["name", "-name"],
)


@app.get("/records/discovery/")
def discover_records(request: Request) -> ResourceDiscovery:
    try:
        return resolve_resource_discovery(
            "records", request.query_params.keys(), specs={"records": RECORDS}
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/records/")
def list_records(limit: int = 25, offset: int = 0) -> ResourceCollection[dict[str, str]]:
    rows = [{"uid": "1", "name": "First", "created_at": "2026-12-22T10:00:00Z"}]
    return resource_collection_response(items=rows, limit=limit, offset=offset, total_items=1)
```

## A bulk action

```python
from mainsequence_command_center import (
    BulkActionExecutionRequest,
    BulkActionPreflightResponse,
    build_bulk_delete_action,
    explicit_uuid_selection,
)

DELETE_RECORDS = build_bulk_delete_action(
    action_id="delete",
    label="Delete records",
    endpoint="/records/bulk-delete/",
    preflight_endpoint="/records/bulk-delete/preflight/",
    confirmation_title="Delete records?",
    confirmation_warning="This cannot be undone.",
)


def preflight(request: BulkActionExecutionRequest) -> BulkActionPreflightResponse:
    uids = explicit_uuid_selection(request)
    return BulkActionPreflightResponse(allowed=True, matched_count=len(uids))
```

Pass the action in `bulk_actions` of `build_resource_discovery_spec`. The preflight contract allows
fields of your own: subclass `BulkActionPreflightResponse` to declare them.

## Tutorial progress

```python
from mainsequence_command_center import (
    TutorialKey,
    TutorialProgress,
    TutorialStepActionRequest,
    TutorialStepRecord,
)


def act(key: TutorialKey, request: TutorialStepActionRequest) -> TutorialProgress:
    record = TutorialStepRecord(key=key, scope=request.scope, answer=request.answer)
    return TutorialProgress(steps=[record])
```

The [guided tutorials guide](https://github.com/mainsequence-sdk/command-center-sdk/blob/main/command-center-sdk/docs/guided-tutorials.md)
says what each action does. Your backend identifies the person and decides who may act on an
organization step.

## Errors, long operations and progress streams

These shapes are conventions of this package, for backends that need them. They are not Command
Center contracts: the SDK publishes no schema for them and no SDK component reads them.

- **Errors.** `ApiErrorDetail` is a code, a message that is safe to show, and whether to retry.
  `mainsequence_command_center.fastapi` raises it with `bad_request`, `not_found`, `conflict`,
  `dependency_unavailable` and `api_error`. `api_http_error` turns an exception into one and says
  nothing about an unexpected cause. Pass your client libraries' conflict exceptions in
  `conflict_types` to answer 409 for them.
- **Long operations.** `ObservableOperation` is an operation with ordered steps that its owner can
  poll. `InMemoryOperationStore` keeps operations in one process and loses them on restart; keep
  the same model in your own database when you run several workers.
- **Progress streams.** An action answers `text/event-stream` to a caller that asks for it by name:
  `progress` events, then one `result` or `error`. Frame them with `progress_event`, `result_event`
  and `error_event`, answer with `progress_stream_response`, and read them with
  `iter_progress_stream`. A stream that ends without its final event raises
  `ProgressStreamEndedEarly`: the outcome is unknown, so do not send the action again on that alone.

## Behavior

- What a model accepts, it writes as the schema says. Unknown fields are refused, except in a
  preflight response and inside `extensions`, `filters` and `options`.
- An optional field that may not be `null` on the wire takes `None` as "absent" and is left out.
- `model_dump()` and `model_dump_json()` use the names on the wire (`pageInfo`); attributes use
  Python names (`page_info`).
- The models enforce the rules a schema cannot say: unique ids and keys, columns that refer to
  declared filters and ordering, and endpoints a browser sends unchanged.
- Authorization, filtering, pagination and storage stay with your backend.

## Maintenance

- `src/mainsequence_command_center/schemas/` holds copies. Change a schema in
  `command-center-sdk/contracts/`, then run `python scripts/sync_schemas.py`.
- A backend contract added to the SDK's manifest fails the tests until it has a model here.
- The package never depends on a library built for one domain, nor on the platform's SDK.
- `tests/test_contracts.py` checks the models against every fixture and against changed copies of
  the valid ones, and passes what they write to the SDK's TypeScript parsers. That last part needs
  Node and a built SDK (`npm run sdk:build` at the root) and is skipped without them, except in CI.

```bash
uv sync --all-extras
uv run ruff check . && uv run ruff format --check . && uv run mypy
uv run pytest
```

Decisions: [SDK ADR 021](https://github.com/mainsequence-sdk/command-center-sdk/blob/main/docs/packages/adr/adr-sdk-021-python-package-for-backend-contracts.md).

## License

[PolyForm Shield 1.0.0](https://github.com/mainsequence-sdk/command-center-sdk/blob/main/command-center-python/LICENSE).
The npm packages of this repository have their own license.
