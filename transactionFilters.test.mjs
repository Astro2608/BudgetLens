import test from 'node:test';
import assert from 'node:assert/strict';
import {dateRows,withoutMonth,flowRows} from './src/utils/transactionFilters.ts';
import {generateChartBuckets} from './src/utils/financeCalculator.ts';

const rows = ['2024-02-29','2024-03-01','2024-02-01','2023-02-01','2024-02-20','2024-02-21']
  .map((date,id)=>({date,id,amount:id+1,category:id===4?'Savings':'General',type:id===2?'income':id===5?'savings':'expense'}));
const ids = list=>list.map(t=>t.id);
test('inclusive date filters preserve source order and handle leap day',()=>{
  assert.deepEqual(ids(dateRows(rows,'2024-02','','')),[0,5,4,2]);
  assert.deepEqual(ids(dateRows(rows,'','2024-02-29','2024-03-01',true)),[0,1]);
  assert.deepEqual(dateRows(rows,'','2024-03-01','2024-02-29'),[]);
  assert.deepEqual(ids(rows),[0,1,2,3,4,5]);
});
test('month removal covers every page and type but preserves other years',()=>{
  assert.deepEqual(ids(withoutMonth([...rows,...Array(150).fill(rows[0])],'2024-02')),[1,3]);
  for(const value of ['','2024','2024-13']) assert.equal(withoutMonth(rows,value),rows);
});
test('cash flow details match each bucket and direction without savings',()=>{
  for(const period of ['1M','3M','1Y','ALL']) for(const bin of generateChartBuckets(rows,period)){
    for(const [kind,total] of [['income',bin.totalInflow],['expense',bin.totalOutflow]]){
      const matches=flowRows(rows,bin,'General',kind);
      assert.equal(matches.reduce((s,t)=>s+t.amount,0),total);
    }
  }
});
