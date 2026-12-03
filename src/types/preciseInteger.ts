/**
 * Minor-unit integer stored by Blnk Core as a Go `*big.Int`.
 *
 * Core sends these as bare JSON numbers. Values inside
 * `Number.MIN_SAFE_INTEGER..Number.MAX_SAFE_INTEGER` stay `number`. Integers
 * outside that range are exact decimal strings, so `JSON.stringify` still
 * works and no digits are lost. Use `BigInt(value)` for exact arithmetic.
 *
 * Customer `meta_data` is not rewritten. A `precise_amount` key there keeps
 * whatever the caller stored.
 */
export type PreciseInteger = number | string;
