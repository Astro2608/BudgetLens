import {test} from 'node:test';
import assert from 'node:assert/strict';
import {incomeGap,nextBills,purchaseImpact} from './src/utils/runwayPlan.ts';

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

test('purchase reduces time without changing the ongoing pace',()=>{
  const {remaining,projection:p}=purchaseImpact(3921,400*30.4167/31,500,3,100);
  assert.equal(remaining,3421);
  assert.equal(p.daysLost,39);
  assert.equal(p.after.toFixed(1),'8.7');
  assert.equal(p.limit,2743.57);
  assert.equal(p.margin,2243.57);
});
test('the limit keeps the reserve including fractional units',()=>{
  for(const scale of [1,100]){
    const {projection:p}=purchaseImpact(2000,333.333,0,3,scale);
    assert.equal(p.limit,1000);
    assert.equal(purchaseImpact(2000,333.333,p.limit,3,scale).projection.margin,0);
    assert.ok(purchaseImpact(2000,333.333,p.limit+1/scale,3,scale).projection.margin<0);
  }
});
test('shortfalls never produce negative runway or fictitious days lost',()=>{
  const {remaining,projection:p}=purchaseImpact(100,100,125,3,100);
  assert.equal(remaining,-25);
  assert.equal(p.after,0);
  assert.equal(p.limit,0);
  assert.equal(p.daysLost,30);
  assert.equal(purchaseImpact(-100,100,50,1,100).projection.daysLost,0);
});
test('insufficient history gives only a balance',()=>{
  assert.deepEqual(purchaseImpact(500,0,30,1,100),{remaining:470,projection:null});
});
