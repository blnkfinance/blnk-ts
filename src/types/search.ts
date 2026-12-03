import {IdentityDataResponse} from "./identity";
import {CreateLedgerResp} from "./ledger";
import {CreateLedgerBalanceResp} from "./ledgerBalances";
import {PreciseInteger} from "./preciseInteger";
import {CreateTransactionResponse} from "./transactions";

export interface SearchParams {
  q: string;
  query_by?: string;
  filter_by?: string;
  sort_by?: string;
  page?: number;
  per_page?: number;
}

/**
 * One entry in a `POST /multi-search` body. `collection` names the Typesense
 * collection; remaining fields match `SearchParams`.
 */
export interface MultiSearchCollectionParams extends SearchParams {
  collection: SearchCollection;
}

/**
 * Request body for `POST /multi-search`. Wire shape is Typesense's
 * `{"searches":[{"collection":..., "q":..., ...}]}`; results come back in the
 * same order.
 */
export interface MultiSearchParams {
  searches: MultiSearchCollectionParams[];
}

/** Collection names supported by `Search.search` and `Search.multiSearch`. */
export type SearchCollection =
  | `ledgers`
  | `transactions`
  | `balances`
  | `identities`;

/** Request params echoed by Typesense (may include `collection_name`). */
export interface SearchRequestParams extends SearchParams {
  collection_name?: string;
}

export interface SearchHit<TDocument = SearchBalanceDocument> {
  document: TDocument;
  highlights?: unknown[];
  highlight?: Record<string, unknown>;
  text_match?: number;
}

export interface SearchGroupedHit<TDocument = SearchBalanceDocument> {
  group_key?: string[];
  hits: SearchHit<TDocument>[];
}

/**
 * Generic Typesense search response. Defaults to `SearchBalanceDocument` so
 * existing `SearchResponse` imports remain valid without a type argument.
 */
export interface SearchResponse<TDocument = SearchBalanceDocument> {
  found: number;
  out_of: number;
  page: number;
  request_params: SearchRequestParams;
  search_time_ms: number;
  facet_counts?: unknown[];
  search_cutoff?: boolean;
  hits: SearchHit<TDocument>[];
  grouped_hits?: SearchGroupedHit<TDocument>[];
}

/** Ledger document shape returned by `POST /search/ledgers`. */
export interface SearchLedgerDocument {
  id: string;
  ledger_id: string;
  name: string;
  /** Typesense-indexed creation time (Unix timestamp seconds). */
  created_at: number;
  meta_data?: Record<string, unknown> | null;
}

/** Balance document shape returned by `POST /search/balances`. */
export interface SearchBalanceDocument {
  id: string;
  balance_id: string;
  /** Minor units. Typesense stores this as a string. See {@link PreciseInteger}. */
  balance: PreciseInteger;
  /** Minor units. See {@link PreciseInteger}. */
  credit_balance?: PreciseInteger;
  /** Minor units. See {@link PreciseInteger}. */
  debit_balance?: PreciseInteger;
  /** Minor units. See {@link PreciseInteger}. */
  inflight_balance?: PreciseInteger;
  /** Minor units. See {@link PreciseInteger}. */
  inflight_credit_balance?: PreciseInteger;
  /** Minor units. See {@link PreciseInteger}. */
  inflight_debit_balance?: PreciseInteger;
  currency?: string;
  precision?: number;
  ledger_id?: string;
  identity_id?: string;
  indicator?: string;
  version?: number;
  allocation_strategy?: string;
  track_fund_lineage?: boolean;
  inflight_expires_at?: number;
  /** Typesense-indexed creation time (Unix timestamp seconds). */
  created_at: number;
  meta_data?: Record<string, unknown> | null;
}

/** Transaction document shape returned by `POST /search/transactions`. */
export interface SearchTransactionDocument {
  id: string;
  transaction_id: string;
  amount?: number;
  amount_string?: string;
  /** Minor units. Typesense stores this as a string. See {@link PreciseInteger}. */
  precise_amount?: PreciseInteger;
  precision?: number;
  source?: string;
  destination?: string;
  reference?: string;
  description?: string;
  currency?: string;
  status?: string;
  hash?: string;
  parent_transaction?: string;
  atomic?: boolean;
  inflight?: boolean;
  allow_overdraft?: boolean;
  overdraft_limit?: number;
  skip_queue?: boolean;
  /** Typesense-indexed creation time (Unix timestamp seconds). */
  created_at: number;
  scheduled_for?: number;
  inflight_expiry_date?: number;
  effective_date?: number;
  meta_data?: Record<string, unknown> | null;
}

/** Identity document shape returned by `POST /search/identities`. */
export interface SearchIdentityDocument {
  id: string;
  identity_id: string;
  identity_type: string;
  organization_name?: string;
  category?: string;
  first_name?: string;
  last_name?: string;
  other_names?: string;
  gender?: string;
  email_address?: string;
  phone_number?: string;
  nationality?: string;
  street?: string;
  country?: string;
  state?: string;
  post_code?: string;
  city?: string;
  /** Typesense-indexed date of birth (Unix timestamp seconds). */
  dob?: number;
  /** Typesense-indexed creation time (Unix timestamp seconds). */
  created_at: number;
  meta_data?: Record<string, unknown> | null;
}

export type SearchDocumentByCollection = {
  ledgers: SearchLedgerDocument;
  transactions: SearchTransactionDocument;
  balances: SearchBalanceDocument;
  identities: SearchIdentityDocument;
};

export type SearchResponseByCollection = {
  [K in SearchCollection]: SearchResponse<SearchDocumentByCollection[K]>;
};

export type SearchIdentityHit = SearchHit<SearchIdentityDocument>;
export type SearchIdentityResponse = SearchResponse<SearchIdentityDocument>;
export type SearchLedgerResponse = SearchResponse<SearchLedgerDocument>;
export type SearchBalanceResponse = SearchResponse<SearchBalanceDocument>;
export type SearchTransactionResponse =
  SearchResponse<SearchTransactionDocument>;

/** Mixed-collection document union for `POST /multi-search` result buckets. */
export type SearchDocument =
  | SearchLedgerDocument
  | SearchTransactionDocument
  | SearchBalanceDocument
  | SearchIdentityDocument;

/** Response from `POST /multi-search`; `results` match `searches` order. */
export interface MultiSearchResponse {
  results: SearchResponse<SearchDocument>[];
}

/** Filter operators supported by `POST /{collection}/filter`. */
export type FilterOperator =
  | `eq`
  | `ne`
  | `gt`
  | `gte`
  | `lt`
  | `lte`
  | `in`
  | `between`
  | `like`
  | `ilike`
  | `isnull`
  | `isnotnull`;

export type FilterLogicalOperator = `and` | `or`;
export type FilterSortOrder = `asc` | `desc`;

/** Single filter condition in a DB filter request. */
export interface FilterCondition {
  field: string;
  operator: FilterOperator;
  value?: unknown;
  values?: unknown[];
}

/** Request body for `POST /{collection}/filter` (Search via DB). */
export interface FilterParams {
  filters: FilterCondition[];
  logical_operator?: FilterLogicalOperator;
  sort_by?: string;
  sort_order?: FilterSortOrder;
  include_count?: boolean;
  limit?: number;
  offset?: number;
}

/** Response from `POST /{collection}/filter`. */
export interface FilterResponse<TRecord> {
  data: TRecord[];
  total_count?: number;
}

export type FilterRecordByCollection = {
  ledgers: CreateLedgerResp<Record<string, unknown>>;
  transactions: CreateTransactionResponse<Record<string, unknown>>;
  balances: CreateLedgerBalanceResp<Record<string, unknown>>;
  identities: IdentityDataResponse<Record<string, unknown>>;
};

export type FilterResponseByCollection = {
  [K in SearchCollection]: FilterResponse<FilterRecordByCollection[K]>;
};

/** Optional body for `POST /search/reindex`. */
export interface StartReindexRequest {
  batch_size?: number;
}

/** Progress snapshot returned by reindex endpoints. */
export interface ReindexProgress {
  status: string;
  phase: string;
  total_records: number;
  processed_records: number;
  started_at: string;
  completed_at?: string;
  errors?: string[];
}

/** Response from `POST /search/reindex`. */
export interface StartReindexResponse {
  message: string;
  progress: ReindexProgress;
}

/** Response from `GET /search/reindex`. */
export type GetReindexStatusResponse = ReindexProgress;
