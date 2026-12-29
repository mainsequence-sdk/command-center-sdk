# SDK ADR 021: A Python Package for the Backend Contracts

- Status: Accepted
- Date: 2026-12-29
- Implementation: `mainsequence-command-center` 0.1.0
- Owners: Command Center SDK maintainers
- Package: `mainsequence-command-center` on PyPI, imported as `mainsequence_command_center`
- Related: [issue #37](https://github.com/mainsequence-sdk/command-center-sdk/issues/37),
  [SDK ADR 012](./adr-sdk-012-chat-as-a-second-public-package.md),
  [Backend contracts](../../../command-center-sdk/docs/backend-contracts.md),
  [architecture](../architecture.md), [compatibility](../compatibility.md),
  [publishing](../publishing.md)

## Decision summary

The repository publishes a third public package, in Python: the models and builders a backend needs
to implement the SDK's backend contracts. It lives in `command-center-python/`, depends on Pydantic
only, and offers its FastAPI helpers as an extra. The SDK's schemas stay the authority. The package
has its own version, changelog, license (PolyForm Shield 1.0.0) and release workflow.

## Context

The SDK owns the contracts and publishes them as JSON Schema with fixtures. Most backends that
answer a Command Center frontend are written in Python, and the SDK gave them no Python models. A
backend either wrote its own or installed a library made for one domain, with that domain's
dependencies, because the library happened to contain them. A contract change here reached backends
only after a release of that library, and nothing in this repository could tell that a Python model
had stopped agreeing with a schema.

Checking such models against the bundle showed how they drift even when every fixture passes: an
older Pydantic wrote `null` for absent fields, which the schemas refuse; field paths with
non-ASCII letters and blank search fields passed in Python and were refused in the browser; and the
two tutorial contracts had no Python model at all.

## Decision

1. **Contents.** Models for the seven contracts a backend reads or writes, builders for collections,
   discovery and the bulk-delete action, and a copy of those seven schemas.
   `command-center.static_site_iframe@v1` is excluded: only a browser page and its host speak it.
2. **Authority.** The schemas in `command-center-sdk/contracts/` define the wire. The packaged copies
   are byte-identical, and a test fails when they are not. A new backend contract in the manifest
   fails the tests until it has a model.
3. **Agreement is tested in both languages.** The tests run every fixture, change the valid ones
   one place at a time, require that whatever a model accepts it writes as the schema says, and pass
   that output to the SDK's TypeScript parsers. A change to the contracts or to those parsers runs
   them.
4. **Errors, observable operations and progress streams are included as conventions of the Python
   package.** Backends need them and wrote them repeatedly. They are not Command Center contracts:
   they have no contract ID, schema or fixture, and no SDK component reads them. Making one a
   contract is a later decision that starts with a schema in the SDK.
5. **Dependencies.** Pydantic 2.12.2 or later, and FastAPI only for `mainsequence_command_center.fastapi`.
   The package never depends on a library built for one domain or on the platform's SDK. An
   application passes the conflict exceptions of its own client libraries to `api_http_error`.
6. **Tabular frames are excluded.** The SDK removed `core.tabular_frame@v1` with the widgets, so this
   repository has no schema for a model to implement.
7. **License.** PolyForm Shield 1.0.0, as in the organization's other Python libraries of this kind.
   The npm packages' license is not changed by this decision.
8. **Release.** `.github/workflows/command-center-python.yml` tests every change and, on `main`,
   publishes a version PyPI does not have yet, with trusted publishing. It is separate from the npm
   workflow: neither blocks the other.

## Consequences

- A backend in any domain installs one small package.
- A contract change updates the Python models in the same change, or the tests fail.
- A library that contains these models can re-export them from here, so its users keep their imports.
- Contributors who change a contract need Python and `uv` to run the package's tests. The npm checks
  do not run them.
- The PyPI project needs a trusted publisher for this repository, that workflow and the environment
  `pypi` before the first version reaches `main`; until then the publish job fails.

## Alternatives considered

- **Generate the models from the schemas.** Generated models cannot enforce the cross-field rules or
  provide builders, and their names would follow the generator.
- **Publish the fixtures and let each backend write its models.** That is what happened before.
- **One npm-style version for all packages.** The Python package changes when a contract or a helper
  does, which is much less often than the SDK.
