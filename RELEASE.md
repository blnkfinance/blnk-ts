# Release Notes

## Unreleased

### Breaking: ledger integer contract

This is a breaking SDK contract change. The package version is unchanged until the release is cut. It addresses issue #144. It replaces the request approach in #143 and the response approach in #145: values are not returned as `bigint`, and customer `meta_data` is not rewritten.

#### Sending amounts

Core binds `precise_amount` into a Go `*big.Int` and accepts only a bare JSON number. Pass a numeric string (`"1000000000000000001"`). The SDK writes that string as a bare number. `precise_distribution` is still sent as a string. A `precise_amount` string nested inside `meta_data` is not rewritten.

Two request shapes are now rejected locally, before the request is sent:

- A JavaScript `number` outside `Number.MIN_SAFE_INTEGER..Number.MAX_SAFE_INTEGER`. Those digits were already rounded. Pass a numeric string.
- Both `amount` and `precise_amount` on the same create, inflight commit, or bulk inflight commit item. [Transaction precision](https://docs.blnkfinance.com/transactions/precision) says the two fields cannot be passed together. Core returns `400 TXN_VALIDATION_ERROR` with `either amount or precise_amount should be provided, not both.`

#### Reading amounts

Ledger integer fields widen from `number` to `PreciseInteger` (`number | string`). That covers `precise_amount`, balance fields (`balance`, `inflight_balance`, `credit_balance`, `inflight_credit_balance`, `debit_balance`, `inflight_debit_balance`, `queued_debit_balance`, `queued_credit_balance`), `precise_value`, and `total_with_lineage`. On a lineage `providers` entry, `amount`, `available`, and `spent` use that type too. Those three names are left alone everywhere else.

- Integers inside the safe range stay `number`.
- Integers outside that range are exact decimal strings.
- `JSON.stringify` on an SDK response still works. Use `BigInt(value)` for exact arithmetic.
- Fields that are not ledger integers, and everything inside `meta_data`, are unchanged.

Search balance and transaction documents use the same `number | string` type for those fields. Dry-run projections are already decimal strings.

#### Migration

- Send `amount` or `precise_amount`, not both. A payload that used to rely on one field winning now fails validation.
- Callers passing a JavaScript `number` larger than `Number.MAX_SAFE_INTEGER` must switch to a numeric string.
- Code that treats `precise_amount` or a balance as `number` only should accept `string` as well. `value + 1` concatenates when `value` is a string. `BigInt(value)` works for both forms.

## v1.7.1

v1.7.1 adds the Apache 2.0 license. The SDK code is unchanged from v1.7.0, and it still targets **Blnk Core 0.15.9**.

- Ship the Apache 2.0 `LICENSE` file, added on main in #154. Earlier releases shipped without one.
- Package metadata now declares `Apache-2.0`: `package.json` changed in #154, and `package-lock.json` in this release. Both said `MIT` before, but no license file backed that.

## v1.7.0

v1.7.0 targets **Blnk Core 0.15.9** and closes the remaining SDK gaps against
that release. It adds monitor trigger and partial-update support, idempotency
references for inflight decisions, overdraft limits, and expanded balance
responses.

See the [Core changelog](https://docs.blnkfinance.com/changelog/blnk-core).

### Balance monitors

- **`trigger`** — Set `edge` to notify when a condition becomes true, or `level`
  to notify on every matching transaction. Core defaults to `edge`.
- **`updatePartial`** — Update only the monitor fields provided. This requires
  Core 0.15.9 or later; use the full update method against older Core.
- Monitor responses include `condition_state` and the precise threshold value.

### Transactions, balances, and identities

- Pass a `reference` when committing or voiding an inflight transaction to make
  repeated decisions idempotent. Blank or padded references are rejected.
- Set a finite, non-negative `overdraft_limit` when creating a transaction.
- Request embedded identity and ledger data with `LedgerBalances.get`'s
  `include` option.
- `Identity.list()` returns all identities. To page them, use
  `Search.filter` with `limit` and `offset`.
- Resource IDs in request paths are validated and escaped before sending.

## v1.6.0

v1.6.0 adds Cloud Proxy support. Set `instanceId` on `BlnkClientOptions` to route
Core requests through Blnk Cloud; each request includes `instance_id`. Use the
Cloud API origin as `baseUrl` and a Cloud API key or OAuth token. Leave
`instanceId` unset for direct Core clients.

## v1.5.0

v1.5.0 targets **Blnk Core 0.15.4**. v1.4.0 shipped Core 0.15.3 parity; this release adds the full Core error catalogue, `Search.multiSearch`, and list methods for ledgers, balances, transactions, and monitors by balance id.

See the [error codes guide](https://docs.blnkfinance.com/advanced/error-codes) and the [Core changelog](https://docs.blnkfinance.com/changelog/blnk-core).

### List

Core's list routes have been present since ~0.14.x (`api/api.go`); this SDK is aligned with Core 0.15.4.

- **`Ledgers.list(options?)`** — `GET /ledgers`. Optional `limit` (at least 1) and `offset` (at least 0) as query parameters. Unset fields fall back to Core's defaults of `10` and `0`. Invalid pagination is rejected client-side with HTTP 400.
- **`LedgerBalances.list(options?)`** — `GET /balances`, same `ListOptions` and Core defaults as ledgers.
- **`Transactions.list(options?)`** — `GET /transactions`, same `ListOptions`. Core's default page here is `limit=20`. Core silently falls back to those defaults on invalid pagination; the SDK rejects them with 400 so mistakes stay visible.
- **`BalanceMonitor.listByBalanceId(balanceId)`** — `GET /balance-monitors/balances/{balance_id}`. Existing `BalanceMonitor.list()` (all monitors) is unchanged. Live coverage is gated on `BLNK_E2E=1`.

### Errors

- **`BlnkErrorCode`** — Now mirrors Core's full `error_detail.code` catalogue (`internal/apierror/codes.go`), grouped by prefix: `GEN_`, `AUTH_`, `APIKEY_`, `TXN_`, `BAL_`, `LGR_`, `ACC_`, `IDT_`, `RECON_`, `META_`, `HOOK_`, `QUEUE_`, `SRCH_`, and `ADMIN_`. Each constant documents the HTTP status Core pairs it with. [Guide](https://docs.blnkfinance.com/advanced/error-codes)
- Codes introduced or re-routed in Core 0.15.4 that callers should branch on:
  - `TXN_ALREADY_REFUNDED` (`409`): refunding a transaction twice, or refunding a refund. Previously the reversal went through.
  - `BAL_NOT_FOUND` (`404`): a transaction naming a missing balance. Previously reported as `TXN_NOT_FOUND`.
  - `TXN_VALIDATION_ERROR` (`400`) is now also returned for a split request that carries both `sources` and `destinations`.
  - `GEN_CONFLICT` (`409`) is now also returned when a multi-leg refund fails.
- The three existing constants (`TXN_INVALID_AMOUNT`, `GEN_CONFLICT`, `TXN_VALIDATION_ERROR`) keep their values; no caller changes are needed.

### Search

- **`Search.multiSearch(params)`** — Wraps Core's `POST /multi-search`
  (`api/api.go`: `router.POST("/multi-search", a.MultiSearch)`). That route has
  been in Core since v0.10.0 (`b396752`); this SDK release is aligned with Core
  0.15.4. Core binds the body to Typesense's `MultiSearchSearchesParameter` and
  forwards it unchanged, so the wire shape is
  `{"searches": [{"collection": ..., "q": ..., ...}]}`. The response has
  `results` in the same order as `searches`. Each entry is validated client-side
  with the same rules as `search()`, and failures name the entry
  (`searches[1].collection ...`). Live coverage is gated on `BLNK_E2E=1`.

## v1.4.0

v1.4.0 targets **Blnk Core 0.15.3**. v1.3.0 shipped Core 0.15.0 parity; this release adds dry-run previews, General Ledger `indicator` on create, refund narration/metadata, and named Core error codes.

See [Dry-run transactions](https://docs.blnkfinance.com/transactions/dry-run) and the [Core changelog](https://docs.blnkfinance.com/changelog/blnk-core).

### Transactions

- **`dry_run`** — Optional on `Transactions.create`, `createBulk`, `refund`, `updateStatus`, `bulkCommitInflight`, and `bulkVoidInflight`. Core returns HTTP 200 with a preview (`would_apply`, `rejection`, `balances`). Nothing is written; `reference` is not consumed. Typed as `TransactionPreview` / `BulkTransactionPreview`. [Guide](https://docs.blnkfinance.com/transactions/dry-run)

- **`DryRun<T>` / `MaybeDryRun<T>`** — `dry_run` is discriminated, so a preview can never be typed as a posted transaction. Existing calls are unaffected: a body typed with a plain request type (for example `CreateTransactions<T>`) still resolves to the posted response, and `data.transaction_id` keeps compiling. Pass `dry_run: true` inline or type the body as `DryRun<CreateTransactions<T>>` to get a preview. When the flag is only known at runtime, the result widens to the posted-or-preview union and must be narrowed before reading posted-only fields.

- **`Transactions.refund`** — Accepts `description` and `meta_data` in addition to `skip_queue`. Empty description inherits the original; metadata is merged onto the inherited copy. [Reference](https://docs.blnkfinance.com/reference/refund-transaction)

### Balances

- **`LedgerBalances.create`** — Optional `indicator` (must start with `@`, no spaces) when `ledger_id` is `"general_ledger_id"`. Duplicate indicator + currency returns `409` / `GEN_CONFLICT`. [Guide](https://docs.blnkfinance.com/balances/internal-balances)

### Hooks

- **`Hooks.list()`** — `type` remains optional. Omitting it lists PRE and POST hooks (`GET /hooks`).

### Errors

- **`BlnkErrorCode`** — Exported constants for `TXN_INVALID_AMOUNT`, `GEN_CONFLICT`, and `TXN_VALIDATION_ERROR`. Core 0.15.3 uses `TXN_VALIDATION_ERROR` for negative amounts and for source equal to destination; duplicate GL indicators return `GEN_CONFLICT`. Branch on `response.error?.code`. [Guide](https://docs.blnkfinance.com/advanced/error-codes)

## v1.2.0

v1.2.0 extends the SDK beyond ledger, balance, and transaction APIs. **v1.1.0** closed the Core parity gap for those domains; this release adds search, reconciliation, identity, metadata, hooks, and API key management, plus a modernized HTTP client.

It also hardens the client layer: native `fetch`, configurable timeouts and retries, typed API errors, and redacted logging.

### Search

- **`Search.search(params, collection)`** — Full-text search via Typesense. Now supports the `identities` collection and typed `SearchResponse` per collection. [Guide](https://docs.blnkfinance.com/search/overview) · [Guide: collections](https://docs.blnkfinance.com/search/typesense/introduction#searchable-collections)

- **`Search.filter(params, collection)`** — Structured DB filters via `POST /{collection}/filter`. [Guide](https://docs.blnkfinance.com/search/db/filtering)

- **`Search.startReindex(options?)`** — Rebuilds the Typesense index from the database via `POST /search/reindex`. [Reference](https://docs.blnkfinance.com/reference/start-reindex) · [Guide](https://docs.blnkfinance.com/search/typesense/reindex)

- **`Search.getReindexStatus()`** — Returns reindex progress via `GET /search/reindex`. [Reference](https://docs.blnkfinance.com/reference/get-reindex)

### Reconciliation

- **`Reconciliation.updateMatchingRule(id, data)`** — Updates a matching rule via `PUT /reconciliation/matching-rules/{rule_id}`. [Reference](https://docs.blnkfinance.com/reference/update-matching-rule) · [Guide](https://docs.blnkfinance.com/reconciliations/matching-rules)

- **`Reconciliation.deleteMatchingRule(id)`** — Deletes a matching rule via `DELETE /reconciliation/matching-rules/{rule_id}`. [Reference](https://docs.blnkfinance.com/reference/delete-matching-rule)

- **`Reconciliation.get(id)`** — Returns reconciliation status and counts via `GET /reconciliation/{reconciliation_id}`. [Reference](https://docs.blnkfinance.com/reference/get-reconciliations) · [Guide](https://docs.blnkfinance.com/reconciliations/overview)

- **`Reconciliation.runInstant(data)`** — Runs inline reconciliation via `POST /reconciliation/start-instant`. [Reference](https://docs.blnkfinance.com/reference/instant-reconciliation) · [Guide](https://docs.blnkfinance.com/reconciliations/overview#option-2-instant-reconciliation)

### Identity

- **`Identity.create`** — Accepts optional caller-supplied `identity_id` (`idt_` + UUID) and ISO 8601 `dob`. Validation relaxed to match Core field optionality. [Reference](https://docs.blnkfinance.com/reference/create-identity) · [Guide](https://docs.blnkfinance.com/identity/overview)

- **`Identity.getTokenizedFields(id)`** — Lists tokenized PII fields via `GET /identities/{identity_id}/tokenized-fields`. [Reference](https://docs.blnkfinance.com/reference/get-tokenized-fields)

- **`Identity.tokenizeField(id, field)`** — Tokenizes one PII field via `POST /identities/{identity_id}/tokenize/{field}`. [Reference](https://docs.blnkfinance.com/reference/tokenize-field)

- **`Identity.tokenize(id, { fields })`** — Tokenizes multiple PII fields via `POST /identities/{identity_id}/tokenize`. [Reference](https://docs.blnkfinance.com/reference/tokenize-identity) · [Guide](https://docs.blnkfinance.com/identities/pii-tokenization)

- **`Identity.detokenize(id, { fields })`** — Detokenizes PII fields via `POST /identities/{identity_id}/detokenize`. [Reference](https://docs.blnkfinance.com/reference/detokenize-identity)

- **`Identity.detokenizeField(id, field)`** — Detokenizes one field via `GET /identities/{identity_id}/detokenize/{field}`. [Reference](https://docs.blnkfinance.com/reference/detokenize-field)

### Metadata

- **`Metadata.update(id, { meta_data })`** — Adds or updates metadata on a ledger, balance, transaction, or identity via `POST /{id}/metadata`. [Reference](https://docs.blnkfinance.com/reference/update-metadata) · [Guide](https://docs.blnkfinance.com/metadata/update-metadata)

### Hooks

- **`Hooks.create(data)`** — Registers a pre- or post-transaction webhook via `POST /hooks`. [Reference](https://docs.blnkfinance.com/reference/create-hooks) · [Guide](https://docs.blnkfinance.com/hooks/create-hooks)

- **`Hooks.list({ type? })`** — Lists hooks via `GET /hooks`. [Reference](https://docs.blnkfinance.com/reference/list-hooks-by-type)

- **`Hooks.get(id)`** — Returns hook details via `GET /hooks/{id}`. [Reference](https://docs.blnkfinance.com/reference/view-hooks)

- **`Hooks.update(id, data)`** — Updates a hook via `PUT /hooks/{id}`. [Reference](https://docs.blnkfinance.com/reference/update-hooks)

- **`Hooks.delete(id)`** — Deletes a hook via `DELETE /hooks/{id}`. [Reference](https://docs.blnkfinance.com/reference/delete-hooks)

### API Keys

- **`ApiKeys.create(data)`** — Creates a scoped API key via `POST /api-keys`. [Reference](https://docs.blnkfinance.com/reference/create-api-key) · [Guide](https://docs.blnkfinance.com/advanced/secure-blnk#authentication-methods)

- **`ApiKeys.list({ owner? })`** — Lists API keys via `GET /api-keys`. [Reference](https://docs.blnkfinance.com/reference/get-api-key)

- **`ApiKeys.delete(id, { owner? })`** — Revokes an API key via `DELETE /api-keys/{id}`. [Reference](https://docs.blnkfinance.com/reference/delete-api-key)

### Client

- **Native `fetch`** — Replaces `node-fetch`; requires Node.js 18+. [Guide](https://docs.blnkfinance.com/home/install)

- **`BlnkClientOptions`** — New `retryCount` and `retryDelayMs`; default HTTP timeout is 10s. Retries apply only to idempotent `GET` requests. Exported constants: `DEFAULT_TIMEOUT_MS`, `DEFAULT_RETRY_COUNT`, `DEFAULT_RETRY_DELAY_MS`.

- **Typed API errors** — `parseBlnkApiErrorBody` exported from the package entry point for structured `error_detail` parsing.

- **Safe logging** — Request/response log metadata redacts API keys and sensitive fields.

- **Empty API key** — `X-Blnk-Key` header is omitted when the API key is an empty string.

- **204 No Content** — Shared request layer no longer attempts JSON parsing on `204`/`205` responses.

### Breaking changes since v1.1.0

**Runtime and HTTP**

- **`node-fetch` removed** — SDK uses `globalThis.fetch`. Minimum Node.js version is **18** (`engines.node` in `package.json`).
- **`fetchType` renamed to `FetchType`** — Now `typeof fetch` instead of `node-fetch` types.
- **`Blnk.getApiKey` removed** — The public getter on the client instance is no longer exposed.
- **Default timeout** — Explicit default is **10s** (`DEFAULT_TIMEOUT_MS`). Previously the client defaulted to 3s despite a comment referencing 30s.

**Search**

- **`Search.search`** — `identities` is now a valid collection. `SearchResponse` is generic per collection; the default type argument is `SearchBalanceDocument`.

**Identity**

- **`Identity.create` validation** — Only `identity_type` is required; other fields are optional and validated only when provided.
