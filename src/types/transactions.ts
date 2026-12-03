import {PreciseInteger} from "./preciseInteger";

/**
 * Transaction datetime input. Prefer a `Date` object so the SDK serializes it.
 *
 * String values must match Blnk Core `time.Parse("2006-01-02T15:04:05Z07:00")`
 * (e.g. `2024-04-22T15:28:03+00:00` or `2025-02-15T10:30:00Z`). Date-only
 * strings are rejected.
 */
export type TransactionDateInput = Date | string;

/**
 * Dry-run form of a request body. `dry_run` is narrowed to the literal `true`,
 * so an endpoint that receives it returns a preview type and can never be
 * mistaken for a posted transaction.
 *
 * @example
 * const preview: DryRun<CreateTransactions<Meta>> = {...body, dry_run: true};
 */
export type DryRun<T> = Omit<T, `dry_run`> & {dry_run: true};

/**
 * Either form of a request body. Use when `dry_run` is only known at runtime;
 * the endpoint then returns the posted-or-preview union, forcing a narrow
 * before posted-only fields such as `transaction_id` are read.
 */
export type MaybeDryRun<T> = Omit<T, `dry_run`> & {dry_run?: boolean};

export interface CreateTransactions<T extends Record<string, unknown>> {
  /**
   * Human-readable amount. Provide `amount` or `precise_amount`, not both.
   * Omit this field when sending `precise_amount`.
   */
  amount?: number;
  /**
   * Amount in minor units after `precision` is applied. Provide `amount` or
   * `precise_amount`, not both. Core returns `400 TXN_VALIDATION_ERROR`
   * (`either amount or precise_amount should be provided, not both`) when a
   * create request sends both, and the SDK rejects that pair before the
   * request is sent. Pass a numeric string for values outside
   * `Number.MIN_SAFE_INTEGER..Number.MAX_SAFE_INTEGER`. The SDK sends that
   * string as a bare JSON number. A JS `number` outside the safe range is
   * rejected because it has already lost digits.
   */
  precise_amount?: PreciseInteger;
  precision: number;
  reference: string;
  description: string;
  currency: string;
  rate?: number;
  source?: string;
  sources?: MultipleSourcesT[];
  destinations?: MultipleSourcesT[];
  destination?: string;
  inflight?: boolean;
  /** When `inflight` is true, void the transaction after this time. */
  inflight_expiry_date?: TransactionDateInput;
  /** When `inflight` is true, automatically commit at this time. */
  inflight_commit_date?: TransactionDateInput;
  scheduled_for?: TransactionDateInput;
  /**
   * Financial effective date for the transaction (ISO 8601). Defaults to
   * `created_at` when omitted.
   */
  effective_date?: TransactionDateInput;
  /** Process synchronously without queuing. Default: `false`. */
  skip_queue?: boolean;
  /**
   * When true on a split transaction (`sources` or `destinations`), all legs
   * succeed or fail together. Optional; omit for default Core behavior.
   */
  atomic?: boolean;
  allow_overdraft?: boolean;
  /**
   * Maximum overdraft in major units (same units as `amount`) when
   * `allow_overdraft` is true. The source balance may go down to
   * `-overdraft_limit`. Omit or `0` allows an unlimited overdraft.
   *
   * @see https://docs.blnkfinance.com/transactions/overdrafts
   */
  overdraft_limit?: number;
  /**
   * Preview the post without writing. Default: `false`.
   * Pass `dry_run: true` (or use `DryRun<CreateTransactions<T>>`) to get
   * HTTP 200 and a `TransactionPreview` instead of a posted transaction.
   */
  dry_run?: false;
  meta_data?: T;
}

export type PryTransactionStatus =
  | `QUEUED`
  | `APPLIED`
  | `REJECTED`
  | `COMMIT`
  | `VOID`
  | `INFLIGHT`
  | `EXPIRED`;
export type InflightStatus = `commit` | `void`;
export type StatusType = PryTransactionStatus;

/**
 * Response from `POST /transactions` and related transaction mutations.
 * Field shapes follow the Blnk Core create-transaction reference.
 *
 * @see https://docs.blnkfinance.com/reference/create-transaction
 */
export type CreateTransactionResponse<T extends Record<string, unknown>> = {
  transaction_id: string;
  amount: number;
  precision: number;
  /** Minor units. See {@link PreciseInteger}. */
  precise_amount: PreciseInteger;
  reference: string;
  description: string;
  /** Removed from Core 0.15.0 responses; optional for request bodies and legacy payloads. */
  rate?: number;
  currency: string;
  status: StatusType;
  /** SHA-256 hash of the transaction details. */
  hash: string;
  /** Parent transaction ID, or empty string when none. */
  parent_transaction: string;
  source?: string;
  destination?: string;
  sources?: MultipleSourcesT[];
  destinations?: MultipleSourcesT[];
  allow_overdraft: boolean;
  skip_queue?: boolean;
  inflight: boolean;
  /** When true, commit/void was queued for async processing (Core 0.15.0 default). */
  queued?: boolean;
  /** When true, all split legs succeed or fail together. */
  atomic?: boolean;
  overdraft_limit?: number;
  created_at: Date | string;
  scheduled_for: Date | string;
  inflight_expiry_date: Date | string;
  inflight_commit_date: Date | string;
  effective_date?: Date | string;
  meta_data?: T;
};

export type MultipleSourcesT = {
  identifier: string;
  /**
   * Percentage, fixed amount, or `left`. Required on a leg unless `precise_distribution`
   * is set for an exact minor-unit value.
   * see @link https://docs.blnkfinance.com/transactions/multiple-destinations#using-precise_distribution-with-precise_amount
   */
  distribution?: Distribution;
  /**
   * Fixed leg amount in minor units. Replaces `distribution` for exact values; the API
   * accepts string values for large integers. Prefer strings for values larger than
   * `Number.MAX_SAFE_INTEGER`.
   */
  precise_distribution?: string | number;
  narration?: string;
};

/** Percentage share of the transaction total, e.g. `"20%"`. */
export type PercentageDistribution = `${number}%`;

/** Remaining balance after other split legs. */
export type LeftDistribution = `left`;

/**
 * Fixed amount in transaction amount units. Matches API `distribution` strings,
 * including decimals such as `"240.23"`. Exponent (`1e3`) and hex (`0x10`)
 * forms are rejected by the SDK validator.
 */
export type FixedAmountDistribution =
  | `${number}`
  | `${number}.${number}`
  | `${number}.${number}${number}`;

export type Distribution =
  | PercentageDistribution
  | LeftDistribution
  | FixedAmountDistribution;

//we can only update transactions with COMMIT or VOID
//create function called commit, that takes in a transaction id and commits it
//do the same for void
//so transaction.commit(id), transaction.commitPartial(id,amount)
export type UpdateTransactionStatus<T extends Record<string, unknown>> = {
  status: InflightStatus;
  /**
   * Human-readable partial commit amount. Omit both amount fields for a full
   * commit. Do not send this with `precise_amount`.
   */
  amount?: number;
  /**
   * Partial commit amount in minor units. Omit both amount fields for a full
   * commit. Do not send this with `amount`; the SDK rejects that pair before
   * the request is sent. Pass a numeric string for values outside the safe
   * integer range; the SDK sends it as a bare JSON number.
   */
  precise_amount?: PreciseInteger;
  meta_data?: T;
  /** Process synchronously without queuing. Default: `false` (Core 0.15.0 queues commit/void). */
  skip_queue?: boolean;
  /**
   * Idempotency key for this commit or void (Core 0.15.7+). Repeating a
   * request with the same reference returns the original result instead of
   * applying it again. Reusing it with a different amount is a conflict.
   * Must not be blank or have leading or trailing whitespace: Core compares
   * it exactly, so `"ref"` and `"ref "` would be different keys.
   */
  reference?: string;
  /**
   * Preview commit/void without settling the hold. Default: `false`.
   * Pass `dry_run: true` (or use `DryRun<UpdateTransactionStatus<T>>`) to get
   * HTTP 200 and a `TransactionPreview` instead of a posted transaction.
   */
  dry_run?: false;
};

/** Optional body for `POST /refund-transaction/{transaction_id}`. */
export interface RefundTransactionRequest<
  T extends Record<string, unknown> = Record<string, unknown>,
> {
  /** Process synchronously without queuing. Default: `false`. */
  skip_queue?: boolean;
  /** Replaces the reversal description. Otherwise inherits the original. */
  description?: string;
  /** Merged onto metadata inherited from the original transaction. */
  meta_data?: T;
  /**
   * Preview the refund without writing. Default: `false`.
   * Pass `dry_run: true` (or use `DryRun<RefundTransactionRequest>`) to get
   * HTTP 200 and a `TransactionPreview` instead of a posted transaction.
   */
  dry_run?: false;
}

export interface BulkTransactions<T extends Record<string, unknown>> {
  atomic?: boolean;
  inflight?: boolean;
  run_async?: boolean;
  /** Process synchronously without queuing. Default: `false`. */
  skip_queue?: boolean;
  /**
   * Preview the batch without writing. Default: `false`.
   * Pass `dry_run: true` (or use `DryRun<BulkTransactions<T>>`) to get
   * HTTP 200 and a `BulkTransactionPreview` instead of a posted batch.
   */
  dry_run?: false;
  transactions: CreateTransactions<T>[];
}

/** Bulk batch status from `POST /transactions/bulk`. */
export type BulkTransactionStatus = `applied` | `inflight` | `queued`;

/**
 * Response from `POST /transactions/bulk`.
 * Field shapes follow the Blnk Core bulk-transactions reference.
 *
 * @see https://docs.blnkfinance.com/reference/bulk-transactions
 */
export interface BulkTransactionResponse {
  batch_id: string;
  status: BulkTransactionStatus | string;
  /** Present when processing finished synchronously and the batch succeeded. */
  transaction_count?: number;
  /** Present when `run_async` is true (background processing started). */
  message?: string;
}

/** Maximum items per bulk commit or bulk void inflight request. */
export const MAX_BULK_INFLIGHT_ITEMS = 100;

/** Maximum items per `POST /transactions/bulk` request (Core 0.15.0). */
export const MAX_BULK_CREATE_ITEMS = 10000;

/** One transaction in `POST /transactions/inflight/bulk/commit`. */
export interface BulkCommitInflightItem {
  transaction_id: string;
  /**
   * Optional partial commit amount. When omitted, Core commits the full
   * remaining inflight amount. Do not send this with `precise_amount`.
   */
  amount?: number;
  /**
   * Optional partial commit amount in minor units. Do not send this with
   * `amount`; the SDK rejects that pair before the request is sent. Pass a
   * numeric string outside the safe integer range; the SDK sends it as a
   * bare JSON number.
   */
  precise_amount?: PreciseInteger;
}

/** Request body for `POST /transactions/inflight/bulk/commit`. */
export interface BulkCommitInflightRequest {
  /** Process synchronously without queuing. Default: `false` (Core 0.15.0 queues commit/void). */
  skip_queue?: boolean;
  /**
   * Preview the batch without committing. Default: `false`.
   * Pass `dry_run: true` (or use `DryRun<BulkCommitInflightRequest>`) to get
   * a `BulkTransactionPreview` (HTTP 200); holds stay INFLIGHT.
   */
  dry_run?: false;
  transactions: BulkCommitInflightItem[];
}

export type BulkInflightResultStatus = `succeeded` | `failed` | `queued`;

/** Per-item outcome in `BulkCommitInflightResponse`. */
export interface BulkCommitInflightResult {
  transaction_id: string;
  status: BulkInflightResultStatus | string;
  code?: string;
  message?: string;
}

/**
 * Response from `POST /transactions/inflight/bulk/commit`.
 *
 * @see https://docs.blnkfinance.com/reference/bulk-commit-inflight
 */
export interface BulkCommitInflightResponse {
  succeeded: number;
  failed: number;
  results: BulkCommitInflightResult[];
}

/** Request body for `POST /transactions/inflight/bulk/void`. */
export interface BulkVoidInflightRequest {
  /** Process synchronously without queuing. Default: `false` (Core 0.15.0 queues commit/void). */
  skip_queue?: boolean;
  /**
   * Preview the batch without voiding. Default: `false`.
   * Pass `dry_run: true` (or use `DryRun<BulkVoidInflightRequest>`) to get
   * a `BulkTransactionPreview` (HTTP 200); holds stay INFLIGHT.
   */
  dry_run?: false;
  transaction_ids: string[];
}

/** Per-item outcome in `BulkVoidInflightResponse`. */
export interface BulkVoidInflightResult {
  transaction_id: string;
  status: BulkInflightResultStatus | string;
  code?: string;
  message?: string;
}

/**
 * Response from `POST /transactions/inflight/bulk/void`.
 *
 * @see https://docs.blnkfinance.com/reference/bulk-void-inflight
 */
export interface BulkVoidInflightResponse {
  succeeded: number;
  failed: number;
  results: BulkVoidInflightResult[];
}

/** One provider entry in `TransactionLineageResponse.fund_allocation`. */
export type TransactionLineageFundAllocation = Record<
  string,
  string | number | boolean | null
>;

/**
 * Shadow transaction created for fund lineage tracking.
 * Items mirror Core transaction objects; fields vary by lineage type.
 */
export type TransactionLineageShadowTransaction<
  T extends Record<string, unknown> = Record<string, unknown>,
> = {
  transaction_id: string;
  reference?: string;
  /** Minor units. See {@link PreciseInteger}. */
  precise_amount?: PreciseInteger;
  amount?: number;
  precision?: number;
  currency?: string;
  status?: StatusType | string;
  parent_transaction?: string;
  meta_data?: T;
} & Record<string, unknown>;

/**
 * Response from `GET /transactions/{transaction_id}/lineage`.
 *
 * @see https://docs.blnkfinance.com/reference/get-transaction-lineage
 */
export interface TransactionLineageResponse<
  T extends Record<string, unknown> = Record<string, unknown>,
> {
  transaction_id: string;
  /** Present for debits from lineage-enabled balances. Amounts are minor units. */
  fund_allocation?: TransactionLineageFundAllocation[] | null;
  /** Empty when no shadow transactions exist; Core may return `null`. */
  shadow_transactions: TransactionLineageShadowTransaction<T>[] | null;
}

/** Optional query options for `POST /transactions/recover`. */
export interface RecoverQueueRequest {
  /**
   * Minimum age of queued transactions to recover (Go duration string).
   * Examples: `5m`, `10m`, `1h`. Core default: `2m`.
   */
  threshold?: string;
}

/**
 * Response from `POST /transactions/recover`.
 *
 * @see https://docs.blnkfinance.com/reference/queue-recovery
 */
export interface RecoverQueueResponse {
  /** Number of transactions re-enqueued for processing. */
  recovered: number;
  /** Threshold duration Core applied (e.g. `5m0s`). */
  threshold: string;
}

/** Why a dry-run projection would not apply. */
export interface PreviewRejection {
  code: string;
  reason: string;
  message: string;
}

/** One balance's current and projected state in a dry-run. Amounts are minor-unit strings. */
export interface BalanceProjection {
  balance_id: string;
  role: string;
  currency: string;
  virtual?: boolean;
  current_balance: string;
  current_available?: string;
  current_credit_balance?: string;
  current_debit_balance?: string;
  current_inflight_debit_balance?: string;
  current_inflight_credit_balance?: string;
  resulting_balance: string;
  resulting_available?: string;
  resulting_credit_balance?: string;
  resulting_debit_balance?: string;
  resulting_inflight_debit_balance?: string;
  resulting_inflight_credit_balance?: string;
}

/** One split leg in a multi-source or multi-destination dry-run. */
export interface LegProjection {
  identifier: string;
  role: string;
  precise_amount: string;
  amount: number;
}

/**
 * Response from a dry-run create, refund, or inflight update (HTTP 200).
 *
 * @see https://docs.blnkfinance.com/transactions/dry-run
 */
export interface TransactionPreview {
  dry_run: true;
  would_apply: boolean;
  rejection?: PreviewRejection;
  operation?: `commit` | `void` | string;
  status?: StatusType | string;
  reference?: string;
  currency: string;
  amount: number;
  precise_amount: string;
  precision: number;
  balances: BalanceProjection[];
  legs?: LegProjection[];
  notes?: string[];
}

/**
 * Response from a dry-run bulk create (HTTP 200).
 *
 * @see https://docs.blnkfinance.com/transactions/dry-run
 */
export interface BulkTransactionPreview {
  dry_run: true;
  would_apply: boolean;
  cumulative: boolean;
  atomic?: boolean;
  results: TransactionPreview[];
  balances?: BalanceProjection[];
  notes?: string[];
}
