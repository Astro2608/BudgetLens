import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLedgerBackup } from './src/utils/accountBackup.ts';

const backup = {
  format: 'budgetlens-ledger', version: 1, accountName: 'Test', currency: 'SGD',
  createdAt: '2026-12-21T12:00:00Z', openingBalance: 100,
  transactions: [{ id: 'one', date: '2024-02-29', title: 'Coffee', type: 'expense', category: 'General', amount: 5 }],
};
test('backup preserves the opening balance and transaction details', () => {
  assert.deepEqual(parseLedgerBackup(JSON.stringify(backup)), backup);
});
test('malformed files and unsupported versions are rejected', () => {
  for (const data of ['oops', '{}', JSON.stringify({...backup, version: 2})]) {
    assert.throws(() => parseLedgerBackup(data));
  }
});
test('invalid dates, amounts, duplicate ids and allocation values are rejected', () => {
  for (const change of [{ date: '2025-02-29' }, { amount: -1 }, { tags: [1] }, { category: '__proto__' }, { type: ['income'] }, { loanAllocations: {loan: -5} }]) {
    assert.throws(() => parseLedgerBackup(JSON.stringify({...backup, transactions: [{...backup.transactions[0], ...change}]})));
  }
  assert.throws(() => parseLedgerBackup(JSON.stringify({...backup, transactions: [backup.transactions[0], backup.transactions[0]]})));
});
