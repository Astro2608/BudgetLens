import { test } from 'node:test';
import assert from 'node:assert/strict';
import { savingsGoal, vaultSummary } from './src/utils/savingsGoal.ts';

test('matched savings increase the vault in both ledger formats', () => {
  const vault = { initialBalance: 100, linkRule: { linkedTags: ['trip'], matchType: 'any' } };
  const rows = [
    {type:'income', amount:20}, {type:'expense', amount:10},
    {type:'savings', amount:30}, {type:'expense', category:'Savings', amount:40},
  ].map(row => ({...row, tags:['trip']}));
  const result = vaultSummary(vault, [...rows, {type:'income', amount:999}]);
  assert.equal(result.currentBalance, 180);
  assert.equal(result.totalOutflow, 10);
  assert.equal(result.totalInflow, 90);
});

test('month-end deposits respect leap years and round up', () => {
  const start = new Date(2024, 0, 15);
  const plan = savingsGoal(200, 1200, '2024-02-29', 100, start);
  assert.equal(plan.deposits, 2);
  assert.equal(plan.monthly(3), 333.34);
  assert.equal(plan.monthEnd(2).getDate(), 29);
  assert.equal(savingsGoal(0, 1000, '2024-02-28', 1, start).deposits, 1);
  assert.equal(savingsGoal(0, 1000, '2023-12-31', 1, start).deposits, 0);
});

test('negative balances and completed targets have bounded progress', () => {
  assert.equal(savingsGoal(-50, 100, undefined, 1).percent, 0);
  assert.equal(savingsGoal(-50, 100, undefined, 1).monthly(4), 38);
  assert.equal(savingsGoal(110, 100, undefined, 1).remaining, 0);
});
