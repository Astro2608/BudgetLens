import test from 'node:test';
import assert from 'node:assert/strict';
import { prepare, summarize, generate, shiftMonth } from './src/health/engine.ts';
import { singaporePrices, worldPrices, matchTopic, downloadPrices, SG_URL, WORLD_URL } from './src/health/prices.ts';
import { suggestTopics } from './src/health/localModel.ts';
import { clearAccountReports, savedReports, storeReports } from './src/health/history.ts';
import { rememberReport,tabReport,forgetReport } from './src/health/history.ts';
import { testLimit,priceExample } from './src/health/planning.ts';

const row = (date, title, amount, type='expense', other={}) => ({date, title, category:'General', type, amount, ...other});
const ledger = (rows, extra={}) => ({id:'a', name:'Personal', currency:'SGD', loans:[],labels:{},opening:500, rows,...extra});
const records = ['2025-12-01','2026-01-01'].flatMap((date,i)=>[
  row(date,'Employer private',2000+500*i,'income'),
  row(date,'Rent',800), row(date,'Supermarket',200+20*i), row(date,'Cafe',100),
  row(date,'Holiday',300,'savings'), row(date,'Card payment',200,'expense',{loanAllocations:{loan:175}})
]);
const profile = {months:3, income:'Regular pay', country:'SG', household:'Just me', goal:'Build emergency savings'};
const feed = {result:{records:[
  {DataSeries:'All Items', '2025Jan':100,'2026Jan':103},
  {DataSeries:' Food Excl Food & Beverage Serving Services ', '2025Dec':'100','2026Jan':'102'},
  {DataSeries:'Actual Rentals For Housing', '2025Dec':'na','2026Jan':'105'}
]}};
const prices = singaporePrices(feed);
const draft = prepare([ledger(records)],'2026-01',2);

test('tab reports survive navigation, stay scoped and replace only their own account',()=>{
  const r=generate(draft,profile,[],0,prices);
  rememberReport(r);
  assert.equal(tabReport('a'),r);
  assert.equal(tabReport('b'),undefined);
  const next={...r,created:'2030-01-01T00:00:00Z'};
  rememberReport(next);
  forgetReport(r);
  assert.equal(tabReport('a'),next);
  forgetReport(next);
  assert.equal(tabReport('a'),undefined);
});
test('price comparison and monthly choices distinguish a smaller bill from spare cash',()=>{
  const r=generate(draft,{...profile,income:'No income now'},[],0,prices);
  assert.deepEqual(priceExample(r.prices.comparisons[0],'SGD'),{estimate:204,difference:16});
  assert.deepEqual(testLimit(r,0,10),{cut:10,limit:90,after:-1610});
  assert.equal(testLimit({...r,choices:undefined},0,10),null);
  assert.equal(testLimit({...r,available:null},0,10),null);
});

test('uses closed months, prior cash and one currency at a time',()=>{
  assert.equal(shiftMonth('2026-01',-1),'2025-12');
  assert.deepEqual(draft.months,['2025-12','2026-01']);
  const prior = row('2025-11-15','Other',100);
  const future = row('2026-02-15','Other',1000);
  const review = prepare([ledger([...records,prior,future])],'2026-01',2);
  assert.equal(review.balance,draft.balance-100);
  assert.equal(review.entries.length,draft.entries.length);
  assert.throws(()=>prepare([ledger(records),ledger([],{id:'b',currency:'JPY'})],'2026-01',2),/one currency/);
});

test('partial loan payments never double count, savings remain in cash but reduce spending room',()=>{
  const report = generate(draft,profile,[],1000,prices);
  assert.equal(report.balance,2380);
  assert.equal(report.average.needs,1035);
  assert.equal(report.average.loans,175);
  assert.equal(report.average.choices,100);
  assert.equal(report.average.savings,300);
  assert.equal(report.base,1210);
  assert.equal(report.target,3630);
  assert.equal(report.gap,2630);
  assert.equal(report.remaining,640);
  assert.equal(report.available,640);
  assert.equal(report.axes.length,6);
  assert.ok(report.axes.every(v=>v>=0 && v<=1));
  assert.ok(!JSON.stringify(report).includes('Employer private'));
  assert.ok(!JSON.stringify(report).includes('DataSeries'));
});

test('cash limits override monthly surplus and missing income does not imply new pay',()=>{
  assert.equal(generate(draft,profile,[],2280,prices).available,100);
  assert.equal(generate(draft,profile,[],2280,prices,90).available,10);
  assert.throws(()=>generate(draft,profile,[],2280,prices,110),/other plans/);
  assert.equal(generate(draft,{...profile,income:'Pay varies'},[],0,prices).available,390);
  assert.equal(generate(draft,{...profile,income:'No income now'},[],0,prices).available,0);
  for(const amount of [2400,-1,Infinity,NaN]) assert.throws(()=>generate(draft,profile,[],amount,prices),/savings/);
});

test('only confirmed transfers are excluded and earlier account balances stay intact',()=>{
  const debit = row('2026-01-30','Move',200);
  const credit = row('2026-01-31','Deposit',200,'income');
  const review = prepare([ledger([debit]),ledger([credit],{id:'b'})],'2026-01',1);
  assert.equal(review.balance,1000);
  assert.ok(review.entries.every(e=>e.possibleTransfer));
  assert.equal(summarize(review,[]).count,2);
  const skip = review.entries.map(e=>e.id);
  assert.equal(summarize(review,skip).count,0);
  assert.throws(()=>generate(review,profile,skip,0,prices),/No entries/);
  assert.equal(prepare([ledger([debit,credit])],'2026-01',1).entries.some(e=>e.possibleTransfer),false);
});

test('gaps, short histories and missing loan payments withhold the spending estimate',()=>{
  const sparse = generate(prepare([ledger(records)],'2026-01',3),profile,[],50,prices);
  assert.equal(sparse.available,null);
  assert.equal(sparse.axes[0],null);
  assert.equal(sparse.axes[1],null);
  const single = generate(prepare([ledger(records)],'2026-01',1),profile,[],0,prices);
  assert.equal(single.available,null);
  assert.equal(single.axes[5],null);
  const noLoan = ledger(records.filter(r=>!r.loanAllocations),{loans:[{linkedTag:'home'}]});
  assert.equal(generate(prepare([noLoan],'2026-01',2),profile,[],0,prices).available,null);
});

test('uses expense tags and editable spending groups without modifying the ledger',()=>{
  const input = [row('2026-01-23','Unknown',60,'expense',{tags:['transit']}),
    row('2026-01-24','Other',10,'expense',{tags:['loan']})];
  const review = prepare([ledger(input,{loans:[{linkedTag:'loan'}]})],'2026-01',1);
  assert.equal(review.groups[0].topic,'Transit');
  review.groups[0].role='Choices';
  assert.equal(summarize(review,[]).average.choices,60);
  assert.equal(summarize(review,[]).average.loans,10);
  assert.equal(input[0].category,'General');
  assert.equal(matchTopic('groceries and petrol'),undefined);
});

test('compares only consecutive months with matching public prices and spending',()=>{
  const {comparisons,period,change} = generate(draft,profile,[],0,prices).prices;
  assert.equal(period,'2026-01');
  assert.equal(change.toFixed(1),'3.0');
  assert.equal(comparisons.length,1);
  assert.equal(comparisons[0].topic,'Groceries');
  assert.equal(comparisons[0].cost.toFixed(1),'2.0');
  assert.equal(comparisons[0].personal.toFixed(1),'10.0');
  assert.throws(()=>singaporePrices({result:{records:[]}}));
});

test('selects the most recent published annual figure locally, with no invented values',()=>{
  const rows = [2022,2024,2023].map(y=>({date:String(y),country:{id:'IN'},indicator:{id:'FP.CPI.TOTL.ZG'},value:y-2020}));
  assert.equal(worldPrices([{},rows],'IN').change,4);
  assert.equal(worldPrices([{},rows],'MY').change,null);
});

test('fixed price downloads omit credentials, referrer and private data, and fail closed offline',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    calls.push(url);
    assert.equal(opts.credentials,'omit');
    assert.equal(opts.referrerPolicy,'no-referrer');
    assert.equal(opts.cache,'no-store');
    assert.equal(opts.redirect,'error');
    assert.equal(opts.body,undefined);
    return Response.json(url===SG_URL?feed:[{},[]]);
  });
  const {signal}=new AbortController();
  await downloadPrices('SG',signal);
  await downloadPrices('IN',signal);
  await downloadPrices('US',signal);
  assert.deepEqual(calls,[SG_URL,WORLD_URL,WORLD_URL]);
  globalThis.fetch.mock.mockImplementation(async()=>{throw Error('offline');});
  await assert.rejects(downloadPrices('SG',signal),/offline/);
});

test('resetting a participating account removes only reports that use it',()=>{
  const old = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const store = new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)
  }});
  try {
    storeReports([{accounts:[{id:'a'},{id:'b'}]},{accounts:[{id:'c'}]}]);
    clearAccountReports('b');
    assert.deepEqual(savedReports(),[{accounts:[{id:'c'}]}]);
    clearAccountReports('c');
    assert.equal(store.size,0);
  } finally {
    if(old) Object.defineProperty(globalThis,'localStorage',old);
    else delete globalThis.localStorage;
  }
});

test('monthly category changes use only the selected months and exclude loan allocations',()=>{
  const report = generate(draft,profile,[],0,prices);
  const grocery = report.categories.find(c=>c.name==='Groceries');
  assert.deepEqual(grocery,{name:'Groceries',amount:210,first:200,last:220});
  assert.equal(report.categories.find(c=>c.name==='General').amount,25);
});

test('local suggestions never download a model or accept unknown output, and release the session',async t=>{
  let created = 0, closed = 0;
  const model = {
    availability:async ()=>'downloadable',
    create:async ()=>{
      created++;
      return {prompt:async ()=>'["Groceries","Unexpected"]', destroy:()=>closed++};
    }
  };
  globalThis.window = {LanguageModel:model};
  const network = t.mock.method(globalThis,'fetch',async()=>{throw Error('Unexpected network request');});
  try {
    const signal = new AbortController().signal;
    await assert.rejects(suggestTopics(['Food'],signal),/unavailable/);
    assert.equal(created,0);
    model.availability=async ()=>'available';
    assert.deepEqual(await suggestTopics(['Food','Trip'],signal),['Groceries','']);
    assert.equal(closed,1);
    await assert.rejects(suggestTopics(['Food'],signal),/Invalid/);
    assert.equal(closed,2);
    assert.equal(network.mock.callCount(),0);
  } finally {delete globalThis.window;}
});
