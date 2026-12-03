/* eslint-disable n/no-unsupported-features/es-builtins */

/**
 * Ledger integers Core stores as `*big.Int`.
 *
 * On the way in, a numeric string is written as a bare JSON number. Core
 * rejects a quoted value with `400 GEN_MALFORMED_REQUEST`. On the way out,
 * integers outside the safe range come back as exact decimal strings so
 * responses stay `JSON.stringify`-safe. `bigint` is not part of the public
 * contract: it breaks `JSON.stringify` and mixed arithmetic.
 *
 * Only the fields below are rewritten, and never inside `meta_data`.
 * `amount`, `available`, and `spent` are rewritten only on objects inside a
 * lineage `providers` array. Transaction `amount` is a float.
 * `precise_distribution` is a Go string and stays quoted.
 */

const META_DATA_KEY = `meta_data`;
const PRECISE_AMOUNT_KEY = `precise_amount`;
const PROVIDERS_KEY = `providers`;

/**
 * Response fields whose JSON value is a Go `*big.Int` wherever they appear
 * outside `meta_data`.
 */
const PRECISE_INTEGER_FIELDS = new Set<string>([
  `precise_amount`,
  `balance`,
  `inflight_balance`,
  `credit_balance`,
  `inflight_credit_balance`,
  `debit_balance`,
  `inflight_debit_balance`,
  `queued_debit_balance`,
  `queued_credit_balance`,
  `precise_value`,
  `total_with_lineage`,
]);

/**
 * `*big.Int` fields on a lineage provider object. The same names elsewhere
 * (`amount` on a transaction, `available` on another endpoint) stay untouched.
 */
const LINEAGE_PROVIDER_INTEGER_FIELDS = new Set<string>([
  `amount`,
  `available`,
  `spent`,
]);

const INTEGER_STRING = /^\s*\d+\s*$/;
const MIN_SAFE = BigInt(Number.MIN_SAFE_INTEGER);
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);

export function unsafePreciseIntegerMessage(field: string): string {
  return (
    `${field} is outside Number.MIN_SAFE_INTEGER..Number.MAX_SAFE_INTEGER ` +
    `and has already lost precision. Pass it as a numeric string.`
  );
}

export function isUnsafeIntegerNumber(value: unknown): boolean {
  return (
    typeof value === `number` &&
    Number.isInteger(value) &&
    !Number.isSafeInteger(value)
  );
}

/**
 * Marker for one transformed `precise_amount`. `JSON.stringify` calls
 * `toJSON` and quotes the token; nothing else is rewritten. A `bigint` still
 * throws, and objects with their own `toJSON` are left in place.
 */
class BareJsonNumber {
  constructor(private readonly token: string) {}

  toJSON(): string {
    return this.token;
  }
}

/**
 * Serializes a JSON request body. Integer-string `precise_amount` values
 * outside `meta_data` are written as bare JSON numbers. `meta_data` and any
 * object that does not need that rewrite are passed to `JSON.stringify`
 * unchanged.
 */
export function serializeRequestBody(data: unknown): string {
  const placeholders: string[] = [];
  const nonce = newPlaceholderNonce();
  const normalized = normalizePreciseRequestFields(data, placeholders, nonce);
  const json = JSON.stringify(normalized);

  let result = json;
  for (let index = 0; index < placeholders.length; index++) {
    const quoted = JSON.stringify(`\u0000${nonce}:${index}`);
    const next = result.replace(quoted, placeholders[index]);
    if (next === result) {
      throw new Error(
        `Failed to serialize precise_amount ${placeholders[index]} as a bare JSON number.`,
      );
    }
    result = next;
  }
  return result;
}

/**
 * Parses a JSON response. Known ledger integer fields outside `meta_data`
 * that do not fit in a safe JS integer become exact decimal strings. Every
 * other value, including customer `meta_data`, is parsed with `JSON.parse`.
 */
export function parseJsonPreservingPreciseIntegers(text: string): unknown {
  return JSON.parse(quoteUnsafePreciseIntegers(text));
}

function newPlaceholderNonce(): string {
  if (typeof globalThis.crypto?.randomUUID === `function`) {
    return globalThis.crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function hasToJSON(value: object): boolean {
  return typeof (value as {toJSON?: unknown}).toJSON === `function`;
}

/**
 * Returns the original value when nothing has to change, so `JSON.stringify`
 * still sees custom `toJSON` methods. `meta_data` is never walked.
 */
function normalizePreciseRequestFields(
  value: unknown,
  placeholders: string[],
  nonce: string,
): unknown {
  if (value === null || typeof value !== `object`) {
    return value;
  }

  if (hasToJSON(value)) {
    return value;
  }

  if (Array.isArray(value)) {
    let changed = false;
    const copy = value.map(item => {
      const next = normalizePreciseRequestFields(item, placeholders, nonce);
      if (next !== item) {
        changed = true;
      }
      return next;
    });
    return changed ? copy : value;
  }

  const record = value as Record<string, unknown>;
  let changed = false;
  const output: Record<string, unknown> = {};
  for (const key of Object.keys(record)) {
    const child = record[key];
    if (key === META_DATA_KEY) {
      output[key] = child;
      continue;
    }
    if (
      key === PRECISE_AMOUNT_KEY &&
      typeof child === `string` &&
      INTEGER_STRING.test(child)
    ) {
      const digits = BigInt(child.trim()).toString();
      const token = `\u0000${nonce}:${placeholders.length}`;
      placeholders.push(digits);
      output[key] = new BareJsonNumber(token);
      changed = true;
      continue;
    }

    const next = normalizePreciseRequestFields(child, placeholders, nonce);
    if (next !== child) {
      changed = true;
    }
    output[key] = next;
  }
  return changed ? output : value;
}

interface JsonFrame {
  kind: `object` | `array`;
  meta: boolean;
  providersArray: boolean;
}

function quoteUnsafePreciseIntegers(text: string): string {
  const frames: JsonFrame[] = [];
  const chunks: string[] = [];
  let index = 0;
  let pendingKey: string | null = null;

  const current = () => frames[frames.length - 1];

  const pushContainer = (kind: `object` | `array`) => {
    const parent = current();
    const key = parent?.kind === `object` ? pendingKey : null;
    const meta = (parent?.meta ?? false) || key === META_DATA_KEY;
    frames.push({
      kind,
      meta,
      providersArray: kind === `array` && key === PROVIDERS_KEY && !meta,
    });
    pendingKey = null;
  };

  while (index < text.length) {
    const character = text[index];
    if (
      character === ` ` ||
      character === `\n` ||
      character === `\r` ||
      character === `\t`
    ) {
      chunks.push(character);
      index++;
      continue;
    }

    if (character === `{` || character === `[`) {
      chunks.push(character);
      index++;
      pushContainer(character === `{` ? `object` : `array`);
      continue;
    }

    if (character === `}` || character === `]`) {
      chunks.push(character);
      index++;
      frames.pop();
      pendingKey = null;
      continue;
    }

    if (character === `:` || character === `,`) {
      chunks.push(character);
      index++;
      if (character === `,`) {
        pendingKey = null;
      }
      continue;
    }

    if (character === `"`) {
      const parsed = readJsonString(text, index);
      const frame = current();
      const readingKey = frame?.kind === `object` && pendingKey === null;
      if (readingKey) {
        pendingKey = parsed.value;
      } else {
        pendingKey = null;
      }
      chunks.push(text.slice(index, parsed.end));
      index = parsed.end;
      continue;
    }

    if (character === `-` || isDigit(character)) {
      const end = readJsonNumber(text, index);
      const literal = text.slice(index, end === index ? index + 1 : end);
      const frame = current();
      const key = frame?.kind === `object` ? pendingKey : null;
      if (
        key !== null &&
        frame !== undefined &&
        !frame.meta &&
        shouldPreserveInteger(key, frames) &&
        isUnsafeIntegerLiteral(literal)
      ) {
        chunks.push(`"`, literal, `"`);
      } else {
        chunks.push(literal);
      }
      pendingKey = null;
      index += literal.length;
      continue;
    }

    const keyword = readJsonKeyword(text, index);
    if (keyword !== null) {
      chunks.push(keyword);
      index += keyword.length;
    } else {
      chunks.push(character);
      index++;
    }
    pendingKey = null;
  }

  return chunks.join(``);
}

function shouldPreserveInteger(key: string, frames: JsonFrame[]): boolean {
  if (PRECISE_INTEGER_FIELDS.has(key)) {
    return true;
  }
  if (!LINEAGE_PROVIDER_INTEGER_FIELDS.has(key)) {
    return false;
  }
  const objectFrame = frames[frames.length - 1];
  const parent = frames[frames.length - 2];
  return (
    objectFrame?.kind === `object` &&
    !objectFrame.meta &&
    parent?.kind === `array` &&
    parent.providersArray
  );
}

function isUnsafeIntegerLiteral(literal: string): boolean {
  if (!/^-?(?:0|[1-9]\d*)$/.test(literal)) {
    return false;
  }
  const value = BigInt(literal);
  return value < MIN_SAFE || value > MAX_SAFE;
}

function readJsonKeyword(text: string, start: number): string | null {
  if (text.startsWith(`true`, start)) {
    return `true`;
  }
  if (text.startsWith(`false`, start)) {
    return `false`;
  }
  if (text.startsWith(`null`, start)) {
    return `null`;
  }
  return null;
}

function isDigit(character: string): boolean {
  return character >= `0` && character <= `9`;
}

function readJsonNumber(text: string, start: number): number {
  let index = start;
  if (text[index] === `-`) {
    index++;
  }
  if (text[index] === `0`) {
    index++;
  } else {
    while (isDigit(text[index] ?? ``)) {
      index++;
    }
  }
  if (text[index] === `.`) {
    index++;
    while (isDigit(text[index] ?? ``)) {
      index++;
    }
  }
  if (text[index] === `e` || text[index] === `E`) {
    index++;
    if (text[index] === `+` || text[index] === `-`) {
      index++;
    }
    while (isDigit(text[index] ?? ``)) {
      index++;
    }
  }
  return index;
}

function readJsonString(
  text: string,
  start: number,
): {value: string; end: number} {
  let index = start + 1;
  let value = ``;
  while (index < text.length) {
    const character = text[index];
    if (character === `"`) {
      return {value, end: index + 1};
    }
    if (character === `\\`) {
      const next = text[index + 1];
      if (next === `u`) {
        const hex = text.slice(index + 2, index + 6);
        value += String.fromCharCode(Number.parseInt(hex, 16));
        index += 6;
        continue;
      }
      value += JSON_ESCAPE[next] ?? next ?? ``;
      index += 2;
      continue;
    }
    value += character;
    index++;
  }
  return {value, end: index};
}

const JSON_ESCAPE: Record<string, string> = {
  '"': `"`,
  "\\": `\\`,
  "/": `/`,
  b: `\b`,
  f: `\f`,
  n: `\n`,
  r: `\r`,
  t: `\t`,
};
