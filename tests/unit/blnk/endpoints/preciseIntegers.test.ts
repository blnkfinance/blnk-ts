/* eslint-disable n/no-unpublished-import */
import tap from "tap";
import {Blnk} from "../../../../src/blnk/endpoints/baseBlnkClient";
import {LedgerBalances} from "../../../../src/blnk/endpoints/ledgerBalances";
import {Transactions} from "../../../../src/blnk/endpoints/transactions";
import {FormatResponse} from "../../../../src/blnk/utils/httpClient";
import {BlnkClientOptions} from "../../../../src/types/blnkClient";
import {createMockLogger} from "../../../mocks/blnkClientMocks";
import {
  CreateTransactions,
  UpdateTransactionStatus,
} from "../../../../src/types/transactions";

const UNSAFE = `1000000000000000001`;
const BALANCE = `123456789012345678901234567890`;
const MAX_SAFE = 9007199254740991;

function jsonResponse(status: number, body: string): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 201 ? `Created` : `OK`,
    text: async () => body,
    headers: new Headers(),
  } as Response;
}

function clientWith(fetchImpl: typeof fetch) {
  const options: BlnkClientOptions = {
    baseUrl: `http://mock-api.com`,
    timeout: 5000,
    logger: createMockLogger(),
  };
  return new Blnk(
    `test-key`,
    options,
    {Transactions, LedgerBalances},
    FormatResponse,
    fetchImpl,
  );
}

tap.test(`Issue #144 — precise integers through SDK methods`, t => {
  const transactionResponse = `{
    "transaction_id": "txn_1",
    "amount": 1.5,
    "precision": 100,
    "precise_amount": ${UNSAFE},
    "reference": "ref_large",
    "description": "large",
    "currency": "USD",
    "status": "APPLIED",
    "hash": "abc",
    "parent_transaction": "",
    "allow_overdraft": false,
    "inflight": false,
    "created_at": "2024-01-01T00:00:00Z",
    "scheduled_for": "0001-01-01T00:00:00Z",
    "inflight_expiry_date": "0001-01-01T00:00:00Z",
    "inflight_commit_date": "0001-01-01T00:00:00Z",
    "meta_data": {
      "precise_amount": ${UNSAFE},
      "label": "keep"
    }
  }`;

  t.test(
    `Transactions.create sends a bare precise_amount and returns it as a string`,
    async tt => {
      let wireBody = ``;
      const blnk = clientWith(async (_input, init) => {
        wireBody = String(init?.body ?? ``);
        return jsonResponse(201, transactionResponse);
      });

      const data: CreateTransactions<{
        precise_amount: string;
        label: string;
      }> = {
        precise_amount: UNSAFE,
        precision: 100,
        reference: `ref_large`,
        description: `large`,
        currency: `USD`,
        source: `bln_source`,
        destination: `bln_destination`,
        meta_data: {precise_amount: UNSAFE, label: `keep`},
      };

      const response = await blnk.Transactions.create(data);

      tt.equal(response.status, 201);
      tt.match(wireBody, `"precise_amount":${UNSAFE}`);
      tt.match(wireBody, `"meta_data":{"precise_amount":"${UNSAFE}"`);
      tt.equal(response.data?.precise_amount, UNSAFE);
      tt.equal(typeof response.data?.precise_amount, `string`);
      tt.equal(typeof response.data?.precision, `number`);
      tt.equal(response.data?.precision, 100);
      const meta = response.data?.meta_data as unknown as {
        precise_amount: number;
        label: string;
      };
      tt.equal(typeof meta.precise_amount, `number`);
      tt.equal(meta.precise_amount, JSON.parse(UNSAFE) as number);
      tt.not(String(meta.precise_amount), UNSAFE);
      tt.equal(meta.label, `keep`);
      tt.same(JSON.parse(JSON.stringify(response.data)), response.data);
      tt.end();
    },
  );

  t.test(
    `Transactions.create rejects amount and precise_amount together`,
    async tt => {
      let called = false;
      const blnk = clientWith(async () => {
        called = true;
        return jsonResponse(201, transactionResponse);
      });

      const response = await blnk.Transactions.create({
        amount: 100,
        precise_amount: UNSAFE,
        precision: 100,
        reference: `ref_both`,
        description: `both`,
        currency: `USD`,
        source: `bln_source`,
        destination: `bln_destination`,
      });

      tt.equal(called, false);
      tt.equal(response.status, 400);
      tt.equal(
        response.message,
        `Either 'amount' or 'precise_amount' should be provided, not both.`,
      );
      tt.equal(response.data, null);
      tt.end();
    },
  );

  t.test(`Transactions.create rejects both amounts on a split`, async tt => {
    let called = false;
    const blnk = clientWith(async () => {
      called = true;
      return jsonResponse(201, transactionResponse);
    });

    const response = await blnk.Transactions.create({
      amount: 100,
      precise_amount: UNSAFE,
      precision: 100,
      reference: `ref_both_split`,
      description: `both split`,
      currency: `USD`,
      source: `bln_source`,
      destinations: [
        {identifier: `bln_a`, precise_distribution: `1000000000000000000`},
        {identifier: `bln_b`, precise_distribution: `1`},
      ],
    });

    tt.equal(called, false);
    tt.equal(response.status, 400);
    tt.equal(
      response.message,
      `Either 'amount' or 'precise_amount' should be provided, not both.`,
    );
    tt.equal(response.data, null);
    tt.end();
  });

  t.test(`Transactions.create rejects an unsafe JS number`, async tt => {
    let called = false;
    const blnk = clientWith(async () => {
      called = true;
      return jsonResponse(201, transactionResponse);
    });

    const response = await blnk.Transactions.create({
      precise_amount: Number(UNSAFE),
      precision: 100,
      reference: `ref_unsafe`,
      description: `unsafe`,
      currency: `USD`,
      source: `bln_source`,
      destination: `bln_destination`,
    });

    tt.equal(called, false);
    tt.equal(response.status, 400);
    tt.match(response.message, /Pass it as a numeric string/);
    tt.equal(response.data, null);
    tt.end();
  });

  t.test(`Transactions.updateStatus sends a bare precise_amount`, async tt => {
    let wireBody = ``;
    const blnk = clientWith(async (_input, init) => {
      wireBody = String(init?.body ?? ``);
      return jsonResponse(200, transactionResponse);
    });

    const update: UpdateTransactionStatus<Record<string, never>> = {
      status: `commit`,
      precise_amount: UNSAFE,
    };
    const response = await blnk.Transactions.updateStatus(`txn_1`, update);

    tt.equal(response.status, 200);
    tt.equal(wireBody, `{"status":"commit","precise_amount":${UNSAFE}}`);
    tt.equal(response.data?.precise_amount, UNSAFE);
    tt.end();
  });

  t.test(
    `Transactions.bulkCommitInflight sends each precise_amount as a bare number`,
    async tt => {
      let wireBody = ``;
      const blnk = clientWith(async (_input, init) => {
        wireBody = String(init?.body ?? ``);
        return jsonResponse(
          200,
          `{"succeeded":1,"failed":0,"results":[{"transaction_id":"txn_1","status":"succeeded"}]}`,
        );
      });

      const response = await blnk.Transactions.bulkCommitInflight({
        transactions: [
          {transaction_id: `txn_1`, precise_amount: UNSAFE},
          {transaction_id: `txn_2`, precise_amount: `8`},
        ],
      });

      tt.equal(response.status, 200);
      tt.equal(
        wireBody,
        `{"transactions":[{"transaction_id":"txn_1","precise_amount":${UNSAFE}},{"transaction_id":"txn_2","precise_amount":8}]}`,
      );
      tt.end();
    },
  );

  t.test(
    `LedgerBalances.get returns large balances as strings and safe ones as numbers`,
    async tt => {
      const body = `{
        "balance": ${BALANCE},
        "version": 3,
        "inflight_balance": 10,
        "credit_balance": ${MAX_SAFE},
        "inflight_credit_balance": 0,
        "debit_balance": -9007199254740992,
        "inflight_debit_balance": 0,
        "queued_credit_balance": ${BALANCE},
        "queued_debit_balance": 1,
        "ledger_id": "ldg_1",
        "identity_id": "idt_1",
        "balance_id": "bln_1",
        "currency": "USD",
        "created_at": "2024-01-01T00:00:00Z",
        "meta_data": {
          "balance": ${BALANCE},
          "precise_amount": "leave-this-string"
        }
      }`;
      const blnk = clientWith(async () => jsonResponse(200, body));
      const response = await blnk.LedgerBalances.get<{
        balance: number;
        precise_amount: string;
      }>(`bln_1`, {with_queued: true});

      tt.equal(response.status, 200);
      tt.equal(response.data?.balance, BALANCE);
      tt.equal(typeof response.data?.balance, `string`);
      tt.equal(response.data?.inflight_balance, 10);
      tt.equal(typeof response.data?.inflight_balance, `number`);
      tt.equal(response.data?.credit_balance, MAX_SAFE);
      tt.equal(typeof response.data?.credit_balance, `number`);
      tt.equal(response.data?.debit_balance, `-9007199254740992`);
      tt.equal(typeof response.data?.debit_balance, `string`);
      tt.equal(response.data?.queued_credit_balance, BALANCE);
      tt.equal(response.data?.queued_debit_balance, 1);
      tt.equal(response.data?.version, 3);
      const meta = response.data?.meta_data as unknown as {
        balance: number;
        precise_amount: string;
      };
      tt.equal(typeof meta.balance, `number`);
      tt.equal(meta.balance, JSON.parse(BALANCE) as number);
      tt.equal(meta.precise_amount, `leave-this-string`);
      tt.same(JSON.parse(JSON.stringify(response.data)), response.data);
      tt.end();
    },
  );

  t.test(`LedgerBalances.getLineage keeps provider amounts exact`, async tt => {
    const body = `{
        "balance_id": "bln_1",
        "aggregate_balance_id": "bln_agg",
        "total_with_lineage": ${BALANCE},
        "providers": [{
          "provider": "stripe",
          "amount": ${BALANCE},
          "available": ${UNSAFE},
          "spent": 25,
          "shadow_balance_id": "bln_shadow"
        }]
      }`;
    const blnk = clientWith(async () => jsonResponse(200, body));
    const response = await blnk.LedgerBalances.getLineage(`bln_1`);

    tt.equal(response.status, 200);
    tt.equal(response.data?.total_with_lineage, BALANCE);
    tt.equal(response.data?.providers[0].amount, BALANCE);
    tt.equal(response.data?.providers[0].available, UNSAFE);
    tt.equal(response.data?.providers[0].spent, 25);
    tt.equal(typeof response.data?.providers[0].spent, `number`);
    tt.same(JSON.parse(JSON.stringify(response.data)), response.data);
    tt.end();
  });

  t.end();
});
