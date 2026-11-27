import assert from 'node:assert/strict';
import fs from 'node:fs';
import { analyze, aggregate, filterLedger, pivotAccounts, collectionForecast, percent, money, exactRupees, compactMoney } from '../frontend/fee-intelligence-model.mjs';
const snapshot=JSON.parse(fs.readFileSync(new URL('../artifacts/fee-intelligence-qa/snapshot.json',import.meta.url)));
let scenarios=0;
const check=(name,test)=>{assert(test,name);scenarios++;};
const baseline=analyze(snapshot,{population:'all'});
check('gross minus concession equals net',baseline.metrics.gross-baseline.metrics.concession===baseline.metrics.net);
check('net minus collections equals balances less advances',baseline.metrics.net-baseline.metrics.paid===baseline.metrics.outstanding-baseline.metrics.advance);
check('receipt flow reconciles to all-session net collections',baseline.periodPaid===baseline.metrics.paid);
check('zero demand gives no artificial percentage',percent(0,0)===null);
check('integer paise format exactly',money(30)==='₹0.30');
const courses=[...new Set(snapshot.accounts.map(row=>row.course))];
const heads=[...new Set(snapshot.accounts.map(row=>row.head))];
const status=row=>row.advance>0?'Advance':row.outstanding===0?'Settled':row.paid>0?'Partial':'Unpaid';
for(const course of courses)for(const head of heads)for(const selectedStatus of ['', 'Unpaid','Partial','Settled','Advance']){
 const expected=snapshot.accounts.filter(row=>row.course===course&&row.head===head&&(!selectedStatus||status(row)===selectedStatus));
 if(!expected.length)continue;
 const model=analyze(snapshot,{population:'all',course:[course],head:[head],status:selectedStatus});
 check(`${course}/${head}/${selectedStatus} row selection`,model.accounts.length===expected.length);
 check(`${course}/${head}/${selectedStatus} net amount`,model.metrics.net===expected.reduce((s,r)=>s+r.net,0));
 check(`${course}/${head}/${selectedStatus} unique-student count`,model.metrics.students===new Set(expected.map(r=>r.id)).size);
 const keys=new Set(expected.map(r=>r.key));
 const expectedCash=snapshot.transactions.filter(row=>keys.has(row.account)).reduce((s,r)=>s+(r.kind==='Refund'?-r.amount:r.amount),0);
 check(`${course}/${head}/${selectedStatus} actual receipt reconciliation`,model.periodPaid===expectedCash);
 const pivot=pivotAccounts(model.accounts);
 check(`${course}/${head}/${selectedStatus} pivot demand parity`,pivot.reduce((s,r)=>s+r.net,0)===model.metrics.net);
 check(`${course}/${head}/${selectedStatus} pivot collections parity`,pivot.reduce((s,r)=>s+r.paid,0)===model.metrics.paid);
}
for(const population of ['active','inactive','all']){
 const model=analyze(snapshot,{population});
 check(population+' cohort membership',model.accounts.every(row=>population==='all'||(population==='active'?row.active:!row.active)));
 for(const field of ['course','section','head','seat','category'])check(population+' '+field+' rollup reconciles',model.groups[field].reduce((s,r)=>s+r.net,0)===model.metrics.net);
}
for(const mode of [...new Set(snapshot.transactions.map(row=>row.mode))]){
 const filtered=filterLedger(snapshot,{population:'all',mode:[mode]});
 const expected=snapshot.transactions.filter(row=>row.mode===mode);
 check('payment mode lines '+mode,filtered.transactions.length===expected.length);
 const accounts=new Set(expected.map(row=>row.account));
 check('payment mode cohort '+mode,filtered.accounts.length===snapshot.accounts.filter(row=>accounts.has(row.key)).length);
}
for(const month of [...new Set(snapshot.transactions.filter(row=>row.date).map(row=>row.date.slice(0,7)))]){
 const [year,m]=month.split('-').map(Number);const to=new Date(Date.UTC(year,m,0)).toISOString().slice(0,10);
 const model=analyze(snapshot,{population:'all',from:month+'-01',to});
 const expected=snapshot.transactions.filter(row=>row.date.startsWith(month));
 check('inclusive date bounds '+month,model.transactions.length===expected.length);
 check('cash-flow date amount '+month,model.periodPaid===expected.reduce((s,r)=>s+(r.kind==='Refund'?-r.amount:r.amount),0));
}
check('no financial matches is a valid empty state',analyze(snapshot,{search:'NO-MATCH-THIS-IS-NOT-A-STUDENT'}).accounts.length===0);
check('missing dates cannot manufacture forecast',!collectionForecast([{date:'',kind:'Payment',amount:100}],{outstanding:1000,paid:100},'2026-11-09').available);
check('forecast includes refunds and is capped at dues',collectionForecast([{date:'2026-11-01',kind:'Payment',amount:10000},{date:'2026-11-02',kind:'Payment',amount:10000},{date:'2026-11-03',kind:'Payment',amount:10000}],{outstanding:100,paid:30000},'2026-11-09').additional===100);
const [first]=snapshot.accounts;
check('non-monetary floating precision rejected',(()=>{try{aggregate([{...first,net:.1}]);return false;}catch{return true;}})());
const receiptQuery=snapshot.transactions.find(row=>row.receipt);const receiptModel=analyze(snapshot,{population:'all',search:receiptQuery.id});check('global search finds exact transaction IDs',receiptModel.transactions.some(row=>row.id===receiptQuery.id));
check('maximum safe paise formatting retains cents',exactRupees(9007199254740991)==='90071992547409.91');check('negative paise formatting retains sign',money(-10)==='-₹0.10');check('sub-paise chart tick formats without crashing',compactMoney(.5)==='₹0.01');
const result={scenarios,source:'Actual authenticated QA snapshot; independent filter and receipt-line sums',passed:true};fs.writeFileSync(new URL('../artifacts/fee-intelligence-qa/model-tests.json',import.meta.url),JSON.stringify(result,null,2));console.log(result);
// Scale checks are synthetic performance tests, not evidence of live financial correctness.
const largeAccounts=Array.from({length:10000},(_,index)=>({...first,key:'SCALE-'+index,id:'SCALE-'+index,course:'Scale '+index%20,head:'Head '+index%5}));
const largeTransactions=Array.from({length:100000},(_,index)=>({id:'SCALE-P-'+index,account:'SCALE-'+index%10000,student_id:'SCALE-'+index%10000,kind:'Payment',amount:10,date:'2026-11-01',head:'Head '+index%5,mode:'Cash',flags:[]}));
const began=performance.now();const largeModel=analyze({accounts:largeAccounts,transactions:largeTransactions},{population:'all'});check('100k transaction scale retains all records',largeModel.transactions.length===100000);check('100k transaction scale preserves integer cash total',largeModel.periodPaid===1000000);check('10k accounts scale deduplicates students',largeModel.metrics.students===10000);console.log({syntheticScaleMilliseconds:Math.round(performance.now()-began)});
