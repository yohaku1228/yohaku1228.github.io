import test from 'node:test';
import assert from 'node:assert/strict';
import { starter } from '../refresh/src/seed.ts';
import { foodWeek, today } from '../refresh/src/finance.ts';
import { sanitizeReceipt, receiptAssist, runReceipt } from '../functions/_server/receipt-assist.mjs';
const tx=(id,date,amount,other={})=>({id,date,merchant:'店',paymentId:'card',memo:'',personal:false,items:[{id:id+'-item',categoryId:'food',name:'買い物',quantity:1,amount,discount:0}],...other});
const ledger=()=>{const d=starter();d.transactions=[];d.budgets=[];d.weeklyBudgets=[];d.defaultBudget={food:60000};return d};
test('weekly budget stays fixed from Sunday and spending subtracts exactly without calendar decay',()=>{
 const d=ledger();d.defaultBudget.food=37170;const sunday=foodWeek(d,'2026-12','2026-12-13');assert.equal(sunday.allocated,13694);
 d.transactions.push(tx('sun','2026-12-13',2000));assert.equal(foodWeek(d,'2026-12','2026-12-13').remaining,11694);
 d.transactions.push(tx('mon','2026-12-14',1500));assert.equal(foodWeek(d,'2026-12','2026-12-14').remaining,10194);assert.equal(foodWeek(d,'2026-12','2026-12-15').remaining,10194);
 d.transactions.push(tx('wed','2026-12-16',3000));assert.equal(foodWeek(d,'2026-12','2026-12-16').remaining,7194);
 const next=foodWeek(d,'2026-12','2026-12-20');assert.equal(next.allocated,Math.floor((37170-6500)*7/12));assert.equal(next.remaining,next.allocated);
});
test('month split, revised budget and retroactive category/refund/tax changes reconstruct opening funds without extra carry',()=>{
 const d=ledger();d.transactions=[tx('prior','2026-12-01',10000),tx('now','2026-12-13',2000),tx('excluded','2026-12-13',5000,{personal:true}),tx('fixed','2026-12-13',7000,{fixedExpenseId:'loan'})];
 let w=foodWeek(d,'2026-12','2026-12-15');assert.equal(w.allocated,Math.floor(50000*7/19));assert.equal(w.spent,2000);
 d.defaultBudget.food=80000;w=foodWeek(d,'2026-12','2026-12-15');assert.equal(w.allocated,Math.floor(70000*7/19));
 d.transactions[0].items[0].categoryId='snacks';assert.equal(foodWeek(d,'2026-12','2026-12-15').allocated,Math.floor(80000*7/19));
 d.transactions[1].items[0].amount=3000;assert.equal(foodWeek(d,'2026-12','2026-12-15').spent,3000);
 d.transactions.push(tx('refund','2026-12-14',-500),tx('tax','2026-12-14',1000,{externalTax:80}));assert.equal(foodWeek(d,'2026-12','2026-12-15').spent,3580);
 d.transactions=d.transactions.filter(t=>t.id!=='now');assert.equal(foodWeek(d,'2026-12','2026-12-15').spent,580);
 const end=foodWeek(d,'2026-12','2026-12-31');assert.equal(end.startDate,'2026-12-27');assert.equal(end.endDate,'2026-12-31');assert.equal(end.allocated,79420);
 const start=foodWeek(d,'2027-01','2027-01-01');assert.equal(start.startDate,'2027-01-01');assert.equal(start.endDate,'2027-01-02');assert.equal(start.allocated,Math.floor(80000*2/31));
});
test('week and month overages remain visible while daily guide is floored at zero; manual weekly override is preserved',()=>{
 const d=ledger();d.defaultBudget.food=1000;d.transactions=[tx('over','2026-12-13',2000)];const w=foodWeek(d,'2026-12','2026-12-15');assert.ok(w.remaining<0);assert.equal(w.daily,0);
 d.weeklyBudgets=[{month:'2026-12',start:'2026-12-13',categoryId:'food',amount:4000}];assert.equal(foodWeek(d,'2026-12','2026-12-15').remaining,2000);
 assert.equal(today(),new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Tokyo'}));
});
const receipt=(patch={})=>({date:'2026-12-13',store:'ヤマザワ 天童西店',amount:2500,paymentEvidence:{label:'クレジットカード',amount:2500,method:'credit',explicit:true},items:['牛乳','たまご','外税44円'],...patch});
test('receipt amount needs an explicit consistent payment line; points math, cash, totals, tax and invalid dates rejected',()=>{
 assert.equal(sanitizeReceipt(receipt()).amount,2500);assert.deepEqual(sanitizeReceipt(receipt()).items,['牛乳','たまご']);
 for(const label of ['合計','小計','ポイント利用','外税','お預り','カード合計'])assert.equal(sanitizeReceipt(receipt({paymentEvidence:{label,amount:2500,method:'credit',explicit:true}})).amount,null);
 assert.equal(sanitizeReceipt(receipt({paymentEvidence:{label:'クレジット',amount:3000,method:'credit',explicit:true}})).amount,null);
 assert.equal(sanitizeReceipt(receipt({paymentEvidence:{label:'現金',amount:2500,method:'cash',explicit:true}})).amount,null);
 assert.equal(sanitizeReceipt(receipt({date:'2026-02-30'})).date,null);
 assert.equal(sanitizeReceipt(receipt({amount:null})).amount,null);
});
test('AI assist parses candidates only and does not write ledger or accept remote image URLs',async()=>{
 let input;const result=await runReceipt({run:async(model,args)=>{input=args;return{choices:[{finish_reason:'stop',message:{content:JSON.stringify(receipt())}}]}}},'data:image/jpeg;base64,abc');assert.equal(result.amount,2500);assert.equal(input.temperature,0);assert.match(input.messages[0].content,/推測.*禁止/);
 const r=await receiptAssist(new Request('https://test/api'),{AI:{run:async()=>{throw Error('must not run')}},DB:{prepare(){throw Error('must not write')}}},async()=>({image:'https://untrusted.test/a.jpg'}));assert.equal(r.status,400);
 await assert.rejects(()=>runReceipt({run:async()=>({choices:[{finish_reason:'length',message:{content:'{}'}}]})},'image'),/Incomplete/);
});
