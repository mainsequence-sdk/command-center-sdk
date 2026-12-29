# Backend Contract Schemas

This directory is the language-neutral schema bundle shipped with
`@dev-mainsequence/command-center-sdk`. Backend teams can validate SDK-owned payloads without
reading TypeScript source.

[`manifest.json`](./manifest.json) is authoritative. Each entry names the stable contract and
schema `$id`, public npm path, payload role, TypeScript type, and valid/invalid fixtures. All schemas
use JSON Schema draft 2020-12.

Resolve package paths from the manifest, pin an exact SDK release, register every indexed schema
by `$id`, accept every valid fixture, and reject every invalid fixture. Do not validate against a
moving branch.

A Python backend can install `mainsequence-command-center`, whose models implement every contract here
except the iframe protocol, instead of writing its own.

Portable JSON Schema cannot express every cross-field uniqueness and browser-origin rule. Runtime
parsers additionally enforce unique action IDs and discovery fields, valid resource references,
and exact iframe origins and windows. For `command-center.static_site_iframe@v1`, runtime checks
also enforce WebSocket request/response correlation, exact ticket UID/Origin/path binding, future
expiry, secure scheme, reserved protocol ordering, application-protocol limits, cancellation, and
lifecycle invalidation. For platform requests they refuse a request whose `userUid` is not the
host's current person, count body caps in UTF-8 bytes and decoded base64 bytes where the schema
bounds characters, and enforce correlation, cancellation, in-flight limits, and timeouts. Tests keep those parsers aligned with indexed fixtures.

Schema filenames and contract IDs are immutable after release. Additive changes require fixtures;
breaking semantics require a new versioned schema, a migration plan, mixed-version tests, and a
coordinated frontend/backend rollout and rollback.

The iframe v1 initialize payload accepts optional `locale` (SDK 0.5.19). The
`initialize-locale` and `invalid-locale` fixtures cover the additive field; omitted
locale retains old-host compatibility and normalizes to English in the client.

Locale negotiation preserves strict legacy validators: new clients advertise
`ready.payload.capabilities: ["locale-context-v1"]`. The host includes locale only
for that capability. Missing/unknown capabilities retain the frozen legacy payload;
malformed declarations are rejected. The normalized new-client context still
defaults to English when an old host omits locale. See SDK ADR 019.

SDK 0.5.22 adds `command-center.tutorial_progress@v1` and `command-center.tutorial_step_action@v1`:
the progress an application's own backend returns for its guided tutorials and the action on one
step it receives. Runtime parsers also refuse a step key listed twice for one scope.

SDK 0.5.21 adds optional `retryAfterMs` to the iframe v1 `fastapi-credential-error` payload.
It is a non-negative safe integer and is allowed for `runtime_starting` only. Hosts send it
when the child advertises `fastapi-credential-retry-after-v1` in `ready.payload.capabilities`.
Use the `fastapi-runtime-starting` and `fastapi-runtime-retry-after` fixtures for both shapes and
the invalid retry-after fixtures for validation failures. A new child uses a two-second delay
when the field is absent.
