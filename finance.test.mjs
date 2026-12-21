import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFinanceSummary as summary, generateChartBuckets } from './src/utils/financeCalculator.ts';

const income = { date: '2025-01-01', type: 'income', category: 'Salary', amount: 500 };
const expense = { date: '2025-01-30', type: 'expense', category: 'General', amount: 100 };

test('30 days unlocks runway, 29 days does not', () => {
  assert.equal(summary([income, expense]).overallRunwayMonths, 4);
  assert.equal(summary([expense, income]).lastRecordedDate, expense.date);
  assert.equal(summary([income, {...expense, date: '2025-01-29'}]).hasMinimumDataForRunway, false);
});

test('no spending never produces a runway estimate', () => {
  const result = summary([income, {...income, date: expense.date}]);
  assert.equal(result.hasMinimumDataForRunway, false);
  assert.equal(result.overallRunwayMonths, 0);
});

test('spending outside configured categories still counts, including cents', () => {
  const result = summary([income, expense, {...expense, category: 'Old', amount: 1.45}]);
  assert.equal(result.overallMonthlyBurn, 101.45);
});

test('both savings representations stay out of expense charts and runway', () => {
  const today = new Date();
  const date = [today.getFullYear(), String(today.getMonth()+1).padStart(2,'0'), String(today.getDate()).padStart(2,'0')].join('-');
  const rows = [{...expense, date}, {...expense, date, type:'savings'}, {...expense, date, category:'Savings'}];
  assert.equal(summary(rows, 350).totalBalance, 250);
  assert.equal(summary(rows).totalSavings, 200);
  for (const period of ['1M','3M','1Y','ALL']) {
    assert.equal(generateChartBuckets(rows, period).reduce((sum,b) => sum+b.totalOutflow,0),100);
  }
});

test('historical charts include leap day, month boundaries and their latest ledger day', () => {
  const rows = [{...expense, date:'2024-03-01'}, {...income, date:'2024-02-29'}, {...expense, date:'2024-02-01'}];
  for (const period of ['1M','3M','1Y','ALL']) {
    const bins = generateChartBuckets(rows, period);
    assert.equal(bins.at(-1).endDate, '2024-03-01');
    assert.equal(bins.reduce((sum,b) => sum+b.totalOutflow,0), 200);
    assert.equal(bins.reduce((sum,b) => sum+b.totalInflow,0), 500);
  }
  assert.equal(generateChartBuckets(rows, '1Y').at(-2).totalInflow, 500);
  assert.equal(generateChartBuckets(rows, '1M')[0].startDate, '2024-02-01');
});

test('all time includes old years and groups repeated categories without losing amounts', () => {
  const bins = generateChartBuckets([{...income,date:'1980-03-31'}, expense, expense], 'ALL');
  assert.deepEqual(bins.map(b => b.label), ['1980','2025']);
  assert.equal(bins[0].totalInflow, 500);
  assert.equal(bins[1].outflowCategories[0].amount, 200);
  assert.deepEqual(generateChartBuckets([], 'ALL'), []);
});
