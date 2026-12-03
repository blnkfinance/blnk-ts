import {IdentityDataResponse} from "./identity";
import {CreateLedgerResp} from "./ledger";
import {PreciseInteger} from "./preciseInteger";

/** Fund allocation strategy when `track_fund_lineage` is enabled. */
export type AllocationStrategy = `FIFO` | `LIFO` | `PROPORTIONAL`;

export interface CreateLedgerBalance<T extends Record<string, unknown>> {
  ledger_id: string;
  identity_id?: string;
  /**
   * General Ledger indicator (must start with `@`). Required when
   * `ledger_id` is `general_ledger_id` (Core 0.15.3+).
   */
  indicator?: string;
  currency: string;
  /** Enables fund lineage tracking. Requires `identity_id`. */
  track_fund_lineage?: boolean;
  /** How tagged provider funds are allocated when spending. Defaults to `FIFO`. */
  allocation_strategy?: AllocationStrategy;
  meta_data?: T;
}

export interface CreateLedgerBalanceResp<T extends Record<string, unknown>> {
  /** Minor units. See {@link PreciseInteger}. */
  balance: PreciseInteger;
  version: number;
  /** Minor units. See {@link PreciseInteger}. */
  inflight_balance: PreciseInteger;
  /** Minor units. See {@link PreciseInteger}. */
  credit_balance: PreciseInteger;
  /** Minor units. See {@link PreciseInteger}. */
  inflight_credit_balance: PreciseInteger;
  /** Minor units. See {@link PreciseInteger}. */
  debit_balance: PreciseInteger;
  /** Minor units. See {@link PreciseInteger}. */
  inflight_debit_balance: PreciseInteger;
  /**
   * @deprecated Removed from Core balance responses in 0.15.0. Core no longer
   * sends it, so it is always `undefined`. Use `precision` on transactions.
   */
  currency_multiplier?: number;
  ledger_id: string;
  identity_id: string;
  balance_id: string;
  indicator: string;
  currency: string;
  created_at: string;
  /** Minor units. See {@link PreciseInteger}. */
  queued_credit_balance?: PreciseInteger;
  /** Minor units. See {@link PreciseInteger}. */
  queued_debit_balance?: PreciseInteger;
  track_fund_lineage?: boolean;
  allocation_strategy?: AllocationStrategy;
  meta_data?: T;
  /**
   * The balance's identity. Only present when `LedgerBalances.get` is called
   * with `include: ['identity']` and the balance has an identity.
   */
  identity?: IdentityDataResponse<Record<string, unknown>>;
  /**
   * The balance's ledger. Only present when `LedgerBalances.get` is called
   * with `include: ['ledger']`.
   */
  ledger?: CreateLedgerResp<Record<string, unknown>>;
}

/** Per-provider fund breakdown in `BalanceLineageResponse.providers`. */
export interface LineageProviderBreakdown {
  provider: string;
  /** Total received from this provider, in minor units. */
  amount: PreciseInteger;
  /** Still available from this provider, in minor units. */
  available: PreciseInteger;
  /** Already spent from this provider, in minor units. */
  spent: PreciseInteger;
  shadow_balance_id: string;
}

/**
 * Response from `GET /balances/{balance_id}/lineage`.
 *
 * @see https://docs.blnkfinance.com/reference/get-balance-lineage
 */
export interface BalanceLineageResponse {
  balance_id: string;
  aggregate_balance_id: string;
  /** Total lineage-tracked funds available, in minor units. */
  total_with_lineage: PreciseInteger;
  providers: LineageProviderBreakdown[];
}

/** Request body for `PUT /balances/{id}/identity`. */
export interface UpdateBalanceIdentity {
  identity_id: string;
}

/** Response from `PUT /balances/{id}/identity`. */
export interface UpdateBalanceIdentityResponse {
  message: string;
}

/** Optional request for `POST /balances-snapshots`. */
export interface CreateBalanceSnapshotRequest {
  /** Balances processed per batch. Omit or zero uses the server default (1000). */
  batch_size?: number;
}

/** Response from `POST /balances-snapshots`. */
export interface CreateBalanceSnapshotResponse {
  message: string;
}

/** Balance amounts in `GetBalanceAtResponse.balance`. */
export interface HistoricalBalanceDetails {
  /** Minor units. See {@link PreciseInteger}. */
  balance: PreciseInteger;
  balance_id: string;
  /** Minor units. See {@link PreciseInteger}. */
  credit_balance: PreciseInteger;
  currency: string;
  /** Minor units. See {@link PreciseInteger}. */
  debit_balance: PreciseInteger;
}

/** Related records `GET /balances/{balance_id}` can embed in the response. */
export type BalanceInclude = `identity` | `ledger`;

/** Options for `GET /balances/{balance_id}`. */
export interface GetBalanceRequest {
  /**
   * Embeds related records in the response: `identity` fills
   * `CreateLedgerBalanceResp.identity` and `ledger` fills `.ledger`. Sent as
   * `?include=identity&include=ledger`.
   */
  include?: BalanceInclude[];
  /** Reconstruct balance from transactions instead of snapshots when true. */
  from_source?: boolean;
  /** Include queued credit and debit balances when true. */
  with_queued?: boolean;
}

/** Options for `GET /balances/{balance_id}/at`. */
export interface GetBalanceAtRequest {
  /** ISO 8601 timestamp (RFC3339), e.g. `2025-02-24T08:55:26Z`. */
  timestamp: string;
  /** Reconstruct from transactions instead of snapshots when true. */
  from_source?: boolean;
}

/** Response from `GET /balances/{balance_id}/at`. */
export interface GetBalanceAtResponse {
  balance: HistoricalBalanceDetails;
  timestamp: string;
  from_source: boolean;
}
