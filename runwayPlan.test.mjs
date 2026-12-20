import {test} from 'node:test';
import assert from 'node:assert/strict';
import {incomeGap,nextBills} from './src/utils/runwayPlan.ts';

test('a late payment cannot erase a shortfall before it arrives',()=>{
  const result=incomeGap(100,304.167,14,200);
  assert.ok(Math.abs(result.shortfall-40)<0.001);
  assert.ok(Math.abs(result.after-160)<0.001);
});
test('a zero payment preserves the projected closing balance',()=>{
  const result=incomeGap(600,300,30,0);
  assert.equal(result.before,result.after);
  assert.equal(result.shortfall,0);
});
const bill = {title:'Rent',isRecurring:true,type:'expense',category:'Rent',amount:900};
const jan = {...bill,date:'2024-01-31'};
const feb = {...bill,date:'2024-02-29'};
test('monthly bill estimates handle short months and respect the ledger date',()=>{
  assert.deepEqual(nextBills([jan,feb],'2024-02-29'),[{title:'Rent',date:'2024-03-31',amount:900}]);
  assert.deepEqual(nextBills([jan,feb],'2025-02-28'),[]);
});
test('one-off transactions, savings, and income are not projected as bills',()=>{
  assert.deepEqual(nextBills([jan,{...feb,isRecurring:false},{...feb,type:'income'},{...feb,category:'Savings'}],'2024-02-29'),[]);
});
