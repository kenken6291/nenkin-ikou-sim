import * as E from '../js/engine.js';
import assert from 'node:assert';
const near=(a,b,t=1,msg='')=>assert(Math.abs(a-b)<=t,`${msg} got ${a} want ${b}`);
// 標準報酬
assert.equal(E.healthStd(260000),260000);assert.equal(E.healthStd(394999),380000);assert.equal(E.healthStd(395000),410000);
// 給与所得控除
near(E.salaryDeduction(2026,2200000),740000);near(E.salaryDeduction(2028,2000000),690000);near(E.salaryDeduction(2025,6000000),1640000);
near(E.pensionDeduction(2000000,true),1100000);near(E.pensionDeduction(3300000,true),1100000);near(E.pensionDeduction(1300000,false),600000);
// 所得税: 課税最低限178万
assert.equal(E.incomeTaxOf(2026,1780000-740000,0,'none'),0);
assert(E.incomeTaxOf(2026,1800000-740000,0,'none')>0);
// 雇用継続 40万→24万(60%)
near(E.keizokuBenefit(240000,400000,false).amount,24000);near(E.keizokuBenefit(240000,400000,true).amount,36000);
near(E.keizokuBenefit(280000,400000,false).amount,Math.floor((-64*280000+48*400000)/110));
near(E.keizokuBenefit(256000,400000,false).amount,25600);assert.equal(E.keizokuBenefit(300000,400000,false).amount,0);
// 在職: 賃金46万+厚年20万=66万 → 5千円停止 (総報酬 = 470000等級になるので賞与なし470000想定)
let p={birth:'1961-06-15',startYear:2027,endAge:70,phases:[{name:'a',type:'employee',payMode:'monthly',monthly:470000,daysPerWeek:5,hoursPerDay:8,bonus:0,untilAge:70}],kosei65:200000,kiso65:70608};
let r=E.simulate(p);let m=r.months.find(x=>x.ym==='2027-02');near(m.stopped,10000+0,1500,'在職');console.log('在職',m.stopped,m.kosei,m.kiso);
// 繰下げ・繰上げ率
r=E.simulate({birth:'1964-06-15',kisoStart:840,koseiStart:840,phases:[],endAge:80});near(r.kisoFactor,1.42,1e-9);
m=r.months.find(x=>x.ageM===845);near(m.kiso,70608*1.42);near(m.kosei,142000);
assert.equal(r.months.find(x=>x.ageM===840).kiso,0);assert(r.months.find(x=>x.ageM===841).kiso>0);
r=E.simulate({birth:'1964-06-15',kisoStart:720,phases:[],startYear:2026});near(r.kisoFactor,.76,1e-9);
// 1日生まれ: 65歳到達は前月
r=E.simulate({birth:'1964-07-01',phases:[],startYear:2029,endAge:67});assert.equal(r.months.find(x=>x.kiso>0).ym,'2029-07');
r=E.simulate({birth:'1964-07-02',phases:[],startYear:2029,endAge:67});assert.equal(r.months.find(x=>x.kiso>0).ym,'2029-08');
// 手取り整合
r=E.simulate({});for(const y of r.years){near(y.net,y.gross-y.expense-y.health-y.care-y.pensionPrem-y.empPrem-y.incomeTax-y.resident,12,'net');assert(Number.isFinite(y.balance));}
console.table(r.years.map(({y,age,phase,work,benefit,kiso,kosei,health,care,pensionPrem,incomeTax,resident,net,travel,balance,workDays})=>({y,age,phase,work,benefit,kiso,kosei,health,care,pp:pensionPrem,it:incomeTax,rt:resident,net,travel,balance,workDays})));
console.log(r.notes,r.milestones.map(x=>x.ym+x.label));
// 貯蓄整合
let b=1e7;for(const y of r.years)b+=y.surplus+y.lump-y.travel-y.otherEvent-Math.max(0,y.travelEvent-y.travel);near(b,r.years.at(-1).balance,60);
// 変な入力でも壊れない
for(const bad of [{birth:'x',phases:null},{phases:[{}],living:'abc',endAge:999},{startYear:1900,travelPct:-5}]){const q=E.simulate(bad);assert(q.years.every(v=>Number.isFinite(v.net)));}
console.log(E.compareStarts({}).map(c=>[c.start,c.points.at(-1).total,c.points.find(q=>q.age===80).total]));
console.log('ENGINE OK');
