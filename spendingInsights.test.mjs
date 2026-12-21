import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spendingInsights } from './src/utils/spendingInsights.ts';

const expense = (date, amount, title = 'Coffee', category = 'Food') => ({
  id: `${date}-${title}`, date, amount, title, category, type: 'expense',
});

test('adjacent inclusive windows compare recorded expenses and exclude savings and income', () => {
  const rows = [expense('2025-06-29', 12), expense('2025-07-05', 8),
    expense('2025-07-06', 10), expense('2025-07-12', 20), expense('2025-07-13', 100),
    expense('2025-07-10', 500, 'Transfer', 'Savings'),
    {...expense('2025-07-10', 1000), type: 'income'}];
  const result = spendingInsights(rows, '2025-07-12', 7);
  assert.equal(result.from, '2025-07-06');
  assert.equal(result.covered, true);
  assert.equal(result.current, 30);
  assert.equal(result.previous, 20);
  assert.deepEqual(result.categories, [{key: 'Food', current: 30, previous: 20}]);
  assert.equal(spendingInsights(rows, '2025-07-12', 30).covered, false);
});

test('unusual expense needs at least three earlier comparable purchases', () => {
  const rows = [expense('2025-07-01', 8), expense('2025-07-02', 10),
    expense('2025-07-03', 12), expense('2025-07-10', 25), expense('2025-07-11', 50, 'Train', 'Transit')];
  const result = spendingInsights(rows, '2025-07-12', 7);
  assert.deepEqual(result.unusual.map(({ row, median }) => [row.amount, median]), [[25, 10]]);
});

test('only consistent, recent monthly merchant patterns are suggested', () => {
  const rows = [expense('2025-04-30', 50, 'Internet'), expense('2025-05-30', 52, 'internet'),
    expense('2025-06-30', 50, ' Internet '), expense('2025-04-01', 10, 'Coffee'),
    expense('2025-05-01', 15, 'Coffee'), expense('2025-06-01', 10, 'Coffee')];
  const result = spendingInsights(rows, '2025-07-12', 7);
  assert.equal(result.repeating.length, 1);
  assert.equal(result.repeating[0].row.title, ' Internet ');
  assert.equal(result.repeating[0].confirmed, false);
  assert.equal(spendingInsights(rows, '2025-08-15', 7).repeating.length, 0);
});
