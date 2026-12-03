/* eslint-disable n/no-unpublished-import */
import tap from "tap";
import {readResponseJsonBody} from "../../../../src/blnk/utils/httpClient";
import {
  parseJsonPreservingPreciseIntegers,
  serializeRequestBody,
} from "../../../../src/blnk/utils/preciseIntegers";

const UNSAFE = `123456789012345678901234567890`;
const MAX_SAFE = `9007199254740991`;
const PAST_MAX_SAFE = `9007199254740992`;

tap.test(`serializeRequestBody`, t => {
  t.test(`writes an integer string precise_amount as a JSON number`, tt => {
    tt.equal(
      serializeRequestBody({
        precise_amount: `1000000000000000001`,
        precision: 1,
      }),
      `{"precise_amount":1000000000000000001,"precision":1}`,
    );
    tt.end();
  });

  t.test(`normalizes whitespace and leading zeros`, tt => {
    tt.equal(
      serializeRequestBody({
        transactions: [{precise_amount: ` 007 `}, {precise_amount: `8`}],
      }),
      `{"transactions":[{"precise_amount":7},{"precise_amount":8}]}`,
    );
    tt.end();
  });

  t.test(`leaves meta_data and other strings quoted`, tt => {
    const body = serializeRequestBody({
      precise_amount: `1000000000000000001`,
      sources: [{identifier: `bln_a`, precise_distribution: `500`}],
      meta_data: {
        precise_amount: `1000000000000000001`,
        note: `"precise_amount":"1"`,
        nested: [{precise_amount: `42`}],
      },
    });

    tt.equal(
      body,
      `{"precise_amount":1000000000000000001,"sources":[{"identifier":"bln_a","precise_distribution":"500"}],"meta_data":{"precise_amount":"1000000000000000001","note":"\\"precise_amount\\":\\"1\\"","nested":[{"precise_amount":"42"}]}}`,
    );
    tt.end();
  });

  t.test(`does not mutate the caller's object`, tt => {
    const data = {
      precise_amount: `1000000000000000001`,
      meta_data: {precise_amount: `1000000000000000001`},
    };

    serializeRequestBody(data);
    tt.equal(data.precise_amount, `1000000000000000001`);
    tt.equal(data.meta_data.precise_amount, `1000000000000000001`);
    tt.end();
  });

  t.test(`leaves a non-integer precise_amount quoted`, tt => {
    tt.equal(
      serializeRequestBody({precise_amount: `12.5`}),
      `{"precise_amount":"12.5"}`,
    );
    tt.end();
  });

  t.test(`preserves toJSON output inside meta_data`, tt => {
    class Widget {
      constructor(readonly secret: string) {}

      toJSON(): {public: string} {
        return {public: `safe`};
      }
    }

    tt.equal(
      serializeRequestBody({
        precise_amount: `1000000000000000001`,
        note: new Widget(`do-not-leak`),
        meta_data: {
          precise_amount: `1000000000000000001`,
          widget: new Widget(`do-not-leak`),
        },
      }),
      `{"precise_amount":1000000000000000001,"note":{"public":"safe"},"meta_data":{"precise_amount":"1000000000000000001","widget":{"public":"safe"}}}`,
    );
    tt.end();
  });

  t.test(
    `writes a bare precise_amount when crypto.randomUUID is unavailable`,
    tt => {
      const descriptor = Object.getOwnPropertyDescriptor(globalThis, `crypto`);
      Object.defineProperty(globalThis, `crypto`, {
        configurable: true,
        value: undefined,
      });
      try {
        tt.equal(globalThis.crypto, undefined);
        tt.equal(
          serializeRequestBody({
            precise_amount: `1000000000000000001`,
            meta_data: {
              precise_amount: `1000000000000000001`,
              note: `"precise_amount":9007199254740992`,
            },
          }),
          `{"precise_amount":1000000000000000001,"meta_data":{"precise_amount":"1000000000000000001","note":"\\"precise_amount\\":9007199254740992"}}`,
        );
      } finally {
        if (descriptor) {
          Object.defineProperty(globalThis, `crypto`, descriptor);
        } else {
          delete (globalThis as {crypto?: Crypto}).crypto;
        }
      }
      tt.end();
    },
  );

  t.test(`rejects a bigint in meta_data the way JSON.stringify does`, tt => {
    const data = {
      meta_data: {raw: BigInt(`1000000000000000001`)},
    };
    const withAmount = {
      precise_amount: `1000000000000000001`,
      meta_data: {raw: BigInt(`1000000000000000001`)},
    };

    for (const body of [data, withAmount]) {
      let native: unknown;
      try {
        JSON.stringify(body);
      } catch (error) {
        native = error;
      }
      let thrown: unknown;
      try {
        serializeRequestBody(body);
      } catch (error) {
        thrown = error;
      }

      tt.type(native, TypeError);
      tt.type(thrown, TypeError);
      tt.equal((thrown as Error).message, (native as Error).message);
      tt.equal(
        (thrown as Error).message,
        `Do not know how to serialize a BigInt`,
      );
    }
    tt.end();
  });

  t.end();
});

tap.test(`parseJsonPreservingPreciseIntegers`, t => {
  t.test(`keeps safe integers as numbers`, tt => {
    tt.same(
      parseJsonPreservingPreciseIntegers(
        `{"balance":${MAX_SAFE},"debit_balance":-100,"precise_amount":0}`,
      ),
      {balance: Number(MAX_SAFE), debit_balance: -100, precise_amount: 0},
    );
    tt.end();
  });

  t.test(`returns exact decimal strings outside the safe range`, tt => {
    const parsed = parseJsonPreservingPreciseIntegers(
      `{"balance":${UNSAFE},"debit_balance":-${PAST_MAX_SAFE},"queued_credit_balance":-${UNSAFE},"precise_value":${PAST_MAX_SAFE}}`,
    ) as Record<string, unknown>;

    tt.equal(parsed.balance, UNSAFE);
    tt.equal(parsed.debit_balance, `-${PAST_MAX_SAFE}`);
    tt.equal(parsed.queued_credit_balance, `-${UNSAFE}`);
    tt.equal(parsed.precise_value, PAST_MAX_SAFE);
    tt.equal(typeof parsed.balance, `string`);
    tt.end();
  });

  t.test(
    `converts lineage provider amounts and leaves transaction amount`,
    tt => {
      const parsed = parseJsonPreservingPreciseIntegers(
        `{"amount":${UNSAFE},"total_with_lineage":${UNSAFE},"providers":[{"amount":${UNSAFE},"available":${PAST_MAX_SAFE},"spent":1}]}`,
      ) as {
        amount: number;
        total_with_lineage: string;
        providers: Array<{amount: string; available: string; spent: number}>;
      };

      tt.equal(parsed.amount, JSON.parse(UNSAFE) as number);
      tt.equal(typeof parsed.amount, `number`);
      tt.equal(parsed.total_with_lineage, UNSAFE);
      tt.equal(parsed.providers[0].amount, UNSAFE);
      tt.equal(parsed.providers[0].available, PAST_MAX_SAFE);
      tt.equal(parsed.providers[0].spent, 1);
      tt.end();
    },
  );

  t.test(`leaves meta_data and unrelated fields untouched`, tt => {
    const raw = `{
      "balance": ${UNSAFE},
      "version": ${UNSAFE},
      "note": "${UNSAFE}",
      "flag": true,
      "meta_data": {
        "balance": ${UNSAFE},
        "precise_amount": "${UNSAFE}",
        "nested": [{"precise_amount": ${UNSAFE}}]
      }
    }`;
    const parsed = parseJsonPreservingPreciseIntegers(raw) as {
      balance: string;
      version: number;
      note: string;
      flag: boolean;
      meta_data: {
        balance: number;
        precise_amount: string;
        nested: Array<{precise_amount: number}>;
      };
    };
    const plain = JSON.parse(raw) as typeof parsed;

    tt.equal(parsed.balance, UNSAFE);
    tt.equal(parsed.version, plain.version);
    tt.equal(typeof parsed.version, `number`);
    tt.equal(parsed.note, UNSAFE);
    tt.equal(parsed.flag, true);
    tt.equal(parsed.meta_data.balance, plain.meta_data.balance);
    tt.equal(typeof parsed.meta_data.balance, `number`);
    tt.not(parsed.meta_data.balance, UNSAFE);
    tt.equal(parsed.meta_data.precise_amount, UNSAFE);
    tt.equal(
      parsed.meta_data.nested[0].precise_amount,
      plain.meta_data.balance,
    );
    tt.end();
  });

  t.test(`does not rewrite numbers inside strings`, tt => {
    tt.same(
      parseJsonPreservingPreciseIntegers(
        `{"ref":"${UNSAFE}","note":"a \\" ${UNSAFE}","balance":${UNSAFE}}`,
      ),
      {ref: UNSAFE, note: `a " ${UNSAFE}`, balance: UNSAFE},
    );
    tt.end();
  });

  t.test(
    `ignores quotes, backslashes, and fake field names inside strings`,
    tt => {
      const decoy = `"precise_amount":${PAST_MAX_SAFE}`;
      const nestedNote = `quote " and \\ backslash`;
      const payload = {
        note: `say ${decoy} and \\\\`,
        path: `C:\\tmp\\a\\"b`,
        meta_data: {
          label: decoy,
          nested: [nestedNote, {precise_amount: decoy}],
        },
        available: `spent":${UNSAFE}`,
      };
      const raw = `${JSON.stringify(payload).slice(0, -1)},"balance":${PAST_MAX_SAFE},"providers":[{"amount":${UNSAFE},"available":${PAST_MAX_SAFE},"spent":1}]}`;
      const parsed = parseJsonPreservingPreciseIntegers(raw) as {
        note: string;
        path: string;
        meta_data: {
          label: string;
          nested: [string, {precise_amount: string}];
        };
        available: string;
        balance: string;
        providers: Array<{amount: string; available: string; spent: number}>;
      };

      tt.equal(parsed.note, payload.note);
      tt.equal(parsed.path, payload.path);
      tt.equal(parsed.meta_data.label, payload.meta_data.label);
      tt.equal(parsed.meta_data.nested[0], nestedNote);
      tt.equal(parsed.meta_data.nested[1].precise_amount, decoy);
      tt.equal(parsed.available, payload.available);
      tt.equal(parsed.balance, PAST_MAX_SAFE);
      tt.equal(typeof parsed.balance, `string`);
      tt.equal(parsed.providers[0].amount, UNSAFE);
      tt.equal(parsed.providers[0].available, PAST_MAX_SAFE);
      tt.equal(parsed.providers[0].spent, 1);
      tt.end();
    },
  );

  t.test(`surfaces JSON parse errors for malformed responses`, tt => {
    const unchanged = [`{`, `{"balance":`, `not-json`, `{"note":"unterminated`];
    for (const sample of unchanged) {
      let native: unknown;
      try {
        JSON.parse(sample);
      } catch (error) {
        native = error;
      }
      let thrown: unknown;
      try {
        parseJsonPreservingPreciseIntegers(sample);
      } catch (error) {
        thrown = error;
      }

      tt.type(native, SyntaxError);
      tt.type(thrown, SyntaxError);
      tt.equal((thrown as Error).message, (native as Error).message);
    }

    let rewritten: unknown;
    try {
      parseJsonPreservingPreciseIntegers(`{"precise_amount":${PAST_MAX_SAFE}`);
    } catch (error) {
      rewritten = error;
    }
    tt.type(rewritten, SyntaxError);
    tt.end();
  });

  t.test(`leaves available and spent outside lineage providers`, tt => {
    const raw = `{
      "available": ${UNSAFE},
      "spent": -${PAST_MAX_SAFE},
      "nested": {"available": ${UNSAFE}, "spent": ${PAST_MAX_SAFE}},
      "meta_data": {
        "available": ${UNSAFE},
        "providers": [{"amount": ${UNSAFE}, "available": ${UNSAFE}, "spent": ${UNSAFE}}]
      },
      "providers": [{
        "amount": ${UNSAFE},
        "available": ${PAST_MAX_SAFE},
        "spent": ${UNSAFE},
        "detail": {"available": ${UNSAFE}, "spent": ${UNSAFE}}
      }]
    }`;
    const parsed = parseJsonPreservingPreciseIntegers(raw) as {
      available: number;
      spent: number;
      nested: {available: number; spent: number};
      meta_data: {
        available: number;
        providers: Array<{amount: number; available: number; spent: number}>;
      };
      providers: Array<{
        amount: string;
        available: string;
        spent: string;
        detail: {available: number; spent: number};
      }>;
    };
    const plain = JSON.parse(raw) as typeof parsed;

    tt.equal(parsed.available, plain.available);
    tt.equal(typeof parsed.available, `number`);
    tt.not(String(parsed.available), UNSAFE);
    tt.equal(parsed.spent, plain.spent);
    tt.equal(typeof parsed.spent, `number`);
    tt.equal(parsed.nested.available, plain.nested.available);
    tt.equal(parsed.nested.spent, plain.nested.spent);
    tt.equal(typeof parsed.nested.spent, `number`);
    tt.equal(parsed.meta_data.available, plain.meta_data.available);
    tt.equal(
      parsed.meta_data.providers[0].amount,
      plain.meta_data.providers[0].amount,
    );
    tt.equal(
      parsed.meta_data.providers[0].available,
      plain.meta_data.providers[0].available,
    );
    tt.equal(
      parsed.meta_data.providers[0].spent,
      plain.meta_data.providers[0].spent,
    );
    tt.equal(parsed.providers[0].amount, UNSAFE);
    tt.equal(parsed.providers[0].available, PAST_MAX_SAFE);
    tt.equal(parsed.providers[0].spent, UNSAFE);
    tt.equal(
      parsed.providers[0].detail.available,
      plain.providers[0].detail.available,
    );
    tt.equal(parsed.providers[0].detail.spent, plain.providers[0].detail.spent);
    tt.equal(typeof parsed.providers[0].detail.available, `number`);
    tt.end();
  });

  t.test(`leaves floats and exponents alone`, tt => {
    tt.same(parseJsonPreservingPreciseIntegers(`{"amount":1.5,"b":1e21}`), {
      amount: 1.5,
      b: 1e21,
    });
    tt.end();
  });

  t.test(`converts nested balance lists`, tt => {
    const parsed = parseJsonPreservingPreciseIntegers(
      `[{"balance":${UNSAFE},"inflight_balance":2},{"balance":3}]`,
    ) as Array<{balance: string | number; inflight_balance?: number}>;

    tt.equal(parsed[0].balance, UNSAFE);
    tt.equal(parsed[0].inflight_balance, 2);
    tt.equal(parsed[1].balance, 3);
    tt.end();
  });

  t.test(`round-trips through JSON.stringify`, tt => {
    const parsed = parseJsonPreservingPreciseIntegers(
      `{"precise_amount":${UNSAFE},"precision":100,"meta_data":{"precise_amount":${UNSAFE}}}`,
    );

    tt.same(JSON.parse(JSON.stringify(parsed)), parsed);
    tt.match(JSON.stringify(parsed), `"precise_amount":"${UNSAFE}"`);
    tt.end();
  });

  t.end();
});

tap.test(
  `readResponseJsonBody keeps a balance above MAX_SAFE_INTEGER exact`,
  async t => {
    const response = {
      text: async () => `{"balance":${UNSAFE},"inflight_balance":4}`,
    } as Response;

    const body = (await readResponseJsonBody(response)) as {
      balance: string;
      inflight_balance: number;
    };
    t.equal(body.balance, UNSAFE);
    t.equal(body.inflight_balance, 4);
    t.end();
  },
);

tap.test(`readResponseJsonBody surfaces malformed JSON`, async t => {
  const truncated = {
    text: async () => `{`,
  } as Response;
  const unsafeTruncated = {
    text: async () => `{"balance":${PAST_MAX_SAFE}`,
  } as Response;

  await t.rejects(readResponseJsonBody(truncated), SyntaxError);
  await t.rejects(readResponseJsonBody(unsafeTruncated), SyntaxError);
  t.end();
});
