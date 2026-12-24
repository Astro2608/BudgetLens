import test from 'node:test';
import assert from 'node:assert/strict';
import { accountBalances, groupBalances, readPreferences } from './src/utils/accountBalances.ts';
import { readAccountLedger } from './src/utils/accountLedger.ts';

const accounts = [
  {id: 'home', currency: 'SGD'}, {id: 'work', currency: 'SGD'}, {id: 'trip', currency: 'JPY'}
];

test('linked savings, opening vault amounts and overlapping rules never inflate the total', () => {
  const transactions = [
    {type: 'income', amount: 200},
    {type: 'expense', amount: 80},
    {type: 'savings', category: 'Savings', amount: 45},
    {type: 'expense', category: 'Savings', amount: 25}
  ];
  const vault = {parentAccountId: 'home', initialBalance: 30, linkRule: {linkedCategory: 'Savings'}};
  const balances = accountBalances('home', transactions, 80, [
    {...vault, id:'one'}, {...vault, id:'two'}, {...vault, id:'three', parentAccountId:'work'}
  ]);
  assert.deepEqual(balances, {home:200, one:100, two:100});
  const [group] = groupBalances(accounts, {...balances, work:600}, ['trip']);
  assert.equal(group.total, 800);
  assert.deepEqual(group.entries.map(entry => entry.share), [.25, .75]);
});

test('group by currency, keep cents and exclude selected accounts', () => {
  const balances = {home:0.1, work:0.2, trip:7000};
  const totals = excluded => groupBalances(accounts, balances, excluded).map(g => [g.currency, g.total]);
  assert.deepEqual(totals([]), [['SGD',0.3], ['JPY',7000]]);
  assert.deepEqual(totals(['home']), [['SGD',0.2], ['JPY',7000]]);
  assert.deepEqual(totals(['home','work']), [['JPY',7000]]);
  assert.deepEqual(totals(['home','work','trip']), []);
});

test('zero and negative amounts do not produce misleading percentages', () => {
  for (const [home,work] of [[0,0],[10,-5],[-10,5]]) {
    const [group] = groupBalances(accounts, {home,work}, ['trip']);
    assert.equal(group.total, home+work);
    assert.ok(group.entries.every(e => e.share === null));
  }
});

test('missing or unreadable accounts never silently turn into zero balances', () => {
  for (const [work, expected] of [[undefined, undefined],[null, null],[NaN, null]]) {
    const [sgd,jpy] = groupBalances(accounts, {home:100,work,trip:400}, []);
    assert.equal(sgd.total, expected);
    assert.equal(jpy.total, 400);
  }
});

test('legacy data belongs only to the default account and never overrides zero or empty scoped data', async () => {
  const store = {BudgetLens_transactions:[{amount:20}], budgetlens_initial_balance: 40};
  const read = async key => store[key];
  assert.deepEqual(await readAccountLedger('vault-default',read),{rows:[{amount:20}],opening:40});
  assert.deepEqual(await readAccountLedger('work',read),{rows:[],opening:0});
  store['budgetlens_txs_vault-default'] = [];
  store['budgetlens_bal_vault-default'] = 0;
  assert.deepEqual(await readAccountLedger('vault-default',read),{rows:[],opening:0});
  store.budgetlens_bal_work = 'invalid';
  await assert.rejects(readAccountLedger('work',read), /Invalid opening balance/);
});

test('combined balance is opt-in', () => {
  assert.deepEqual(readPreferences(), {combined:false, excluded:[]});
});
