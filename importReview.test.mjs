import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewBatch } from './src/utils/importReview.ts';

const base = {id:'one', date:'2025-07-01', title:'Coffee', type:'expense', amount:5, category:'General'};
const categories = {General:{type:'expense'}, Dining:{type:'expense'}, Travel:{type:'expense'}};
test('equal amounts at different merchants are distinct, repeated rows are flagged',()=>{
  const {duplicates} = reviewBatch([base,{...base,id:'two',title:'Tea'},{...base,id:'three',title:'  COFFEE '}],[],categories);
  assert.deepEqual([...duplicates],['three']);
});
test('repeat imports match existing rows, without rounding away differences',()=>{
  const {duplicates} = reviewBatch([base,{...base,id:'two',amount:5.01}], [base],categories);
  assert.deepEqual([...duplicates],['one']);
});
test('only unambiguous expense history suggests a category',()=>{
  const prior = {...base,category:'Dining'};
  assert.equal(reviewBatch([base],[prior],categories).suggestions.get('one'),'Dining');
  assert.equal(reviewBatch([base],[prior,{...prior,category:'Travel'}],categories).suggestions.size,0);
  assert.equal(reviewBatch([base],[],categories).suggestions.size,0);
  assert.equal(reviewBatch([base],[prior],{}).suggestions.size,0);
  assert.equal(base.category,'General');
});
test('balance mismatches are included in review',()=>{
  assert.ok(reviewBatch([{...base,category:'Dining',balanceMismatch:true}],[],categories).flagged.has('one'));
});
