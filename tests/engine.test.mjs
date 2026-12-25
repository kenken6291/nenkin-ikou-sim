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
// ---- 配偶者
const D=E.spouseDeduction;assert.equal(D(3e6,620000,false).income,380000);assert.equal(D(3e6,620000,true).income,480000);assert.equal(D(3e6,900000,true).income,380000);assert.equal(D(3e6,1040000,false).income,310000);assert.equal(D(3e6,1400000,false).income,0);assert.equal(D(11e6,0,false).income,0);
// オフなら以前と同じ
const base=E.simulate({}),off=E.simulate({spBirth:'1950-01-01',spKiso65:99999});assert.deepEqual(base.years,off.years);
const S={spOn:true,spouse:'auto',spBirth:'1969-04-10',spKiso65:70000,spKosei65:20000,kakyu:35308};
r=E.simulate(S);
assert.equal(r.months.find(x=>x.spKiso>0).ym,'2034-05');            // 65歳到達の翌月
near(r.months.find(x=>x.ym==='2035-01').spKiso,70000);
assert(r.months.find(x=>x.ym==='2034-04').kakyu>0&&r.months.find(x=>x.ym==='2034-05').kakyu===0,'加給は配偶者65歳まで');
// 60歳(2029-04)前: 本人が65歳(2029-06)より先に60歳→国民年金なし。5歳若い人は負担あり
assert(r.months.every(x=>x.spKokunen===0));
let q=E.simulate({...S,spBirth:'1972-04-10'});assert.equal(q.months.find(x=>x.spKokunen>0).ym,'2029-07');assert.equal(q.months.filter(x=>x.spKokunen>0).at(-1).ym,'2032-03');
// 本人が社会保険の間は扶養で健康保険0、抜けたら国保
assert.equal(r.months.find(x=>x.ym==='2029-05').spHealth,0);assert(r.months.find(x=>x.ym==='2029-08').spHealth>0);
for(const y of r.years){near(y.net,y.ownNet+y.spIncome-y.spCost,8,'世帯');assert(Number.isFinite(y.balance));}
q=E.simulate({...S,spKisoStart:840,spKoseiStart:840});near(q.months.find(x=>x.ym==='2039-05').spKiso,70000*1.42);
q=E.simulate({...S,spWork:80000,spWorkUntil:62});assert.equal(q.months.filter(x=>x.spWork>0).at(-1).ym,'2031-04','旧データの引き継ぎ');assert.equal(q.months[0].spWork,80000);
// ---- 配偶者の収入（1969-04-10生まれ）
const job=(o)=>({name:'パート',type:'employee',payMode:'monthly',monthly:80000,daysPerWeek:3,hoursPerDay:5,bonus:0,fromAge:57,untilAge:63,...o});
q=E.simulate({...S,startYear:2027,spPhases:[job({fromAge:59})]});
assert.equal(q.months.find(x=>x.spWork>0).ym,'2028-05');assert.equal(q.months.filter(x=>x.spWork>0).at(-1).ym,'2032-04');
assert.equal(q.months.find(x=>x.ym==='2028-06').spCost,0,'扶養内なら負担なし');
// 週30時間・月20万：自分の社会保険
q=E.simulate({...S,startYear:2027,spPhases:[job({monthly:200000,daysPerWeek:5,hoursPerDay:6,bonus:200000,untilAge:67})]});
{const x=q.months.find(v=>v.ym==='2028-02');near(x.spPensionPrem,200000*.183/2);near(x.spHealth,200000*(.0985+.0023)/2);near(x.spCare,200000*.0162/2);near(x.spEmpPrem,1000);assert.equal(x.spKokunen,0);}
near(q.months.find(x=>x.ym==='2034-05').spKosei,20000+(200000*61+200000*5)*5.481/1000/12,300,'60歳以降の加入で増える');
assert(q.years[1].incomeTax>r.years[1].incomeTax,'収入が増えると配偶者控除が減る');
// 年収130万円以上で社会保険に入らない → 国民年金と国保
q=E.simulate({...S,startYear:2027,spPhases:[job({monthly:120000,shaho:'no'})]});{const x=q.months.find(v=>v.ym==='2028-06');assert.equal(x.spKokunen,17920);assert(x.spHealth>0);}
// 在職による停止：65万＋20万−65万の半分
q=E.simulate({...S,startYear:2027,spBirth:'1961-01-10',spKosei65:200000,spPhases:[job({monthly:650000,daysPerWeek:5,hoursPerDay:8,fromAge:65,untilAge:69})]});near(q.months.find(x=>x.ym==='2027-02').spKosei,100000,3000,'在職停止');
// 自営は経費を引く
q=E.simulate({...S,startYear:2027,spPhases:[job({type:'gig',monthly:100000,expenseRate:30})]});near(q.months.find(x=>x.ym==='2027-06').spWork,70000);
for(const y of q.years)near(y.net,y.ownNet+y.spIncome-y.spCost,8);
// 試算より前に繰下げ受給を始めている
q=E.simulate({birth:'1955-06-15',spOn:true,spBirth:'1955-06-15',kisoStart:840,koseiStart:840,spKisoStart:840,spKoseiStart:840,spKosei65:50000,phases:[],startYear:2027});near(q.months[0].kosei,142000);near(q.months[0].spKosei,71000);
// ---- 旅行予算を引く／引かない
{let k=1e7;for(const y of base.years)k+=y.surplus;near(k,base.years.at(-1).balanceNoTravel,60);near(base.years.at(-1).balanceNoTravel-base.years.at(-1).balance,base.years.reduce((a,y)=>a+y.travel,0),60);}
q=E.simulate({travelPct:0,travelDraw:0,savingsRate:2});assert.equal(q.years.at(-1).balance,q.years.at(-1).balanceNoTravel);
// ---- 物価上昇率
q=E.simulate({livingUp:2,pensionUp:1});near(q.years[1].living,base.years[1].living*1.02,2);near(q.years[10].living,base.years[10].living*1.02**10,20);near(q.years[10].kiso,base.years[10].kiso*(1.01**9*3+1.01**10*9)/12,20);near(q.years[5].real*1.02**5,q.years[5].balance,2);assert.equal(base.years[5].real,base.years[5].balance);
near(E.simulate({livingUp:2,travelPct:0}).years[3].travel,Math.floor(200000*1.02**3/1000)*1000);
q=E.simulate({...S,spBirth:'1955-03-03'});assert(q.months[0].spKiso>0&&q.months.at(-1).spHealth>0);
assert(!JSON.stringify(E.summarize(r)).includes('1969'));
// ---- 利息
q=E.simulate({savings:10000000,savingsRate:1,living:0,family:0,travelPct:0,travelDraw:0,phases:[],kiso65:0,kosei65:0,prevSalary:0,healthMode:'fuyo',care1Base:0,startYear:2027,endAge:65});
near(q.years[0].interest,10000000*0.01*(1-0.20315),1,'利息');near(q.years[1].interest,q.years[0].balance*0.01*(1-0.20315),1,'複利');
assert.equal(E.simulate({savingsRate:0}).years.at(-1).balance,base.years.at(-1).balance);
q=E.simulate({savingsRate:2});{let b=1e7;for(const y of q.years)b+=y.surplus+y.interest-y.travel;near(b,q.years.at(-1).balance,60);}
assert(E.simulate({savings:0,living:900000,savingsRate:5}).years.every(y=>y.interest===0),'マイナスには利息なし');
q.years.forEach((y,i)=>assert.equal(y.net,base.years[i].net));
console.table(r.years.map(({y,age,spAge,ownNet,spIncome,spCost,net,kosei})=>({y,age,spAge,ownNet,spIncome,spCost,net,kosei})));
console.log(r.notes,r.milestones.map(x=>x.ym+x.label).join(' / '));
console.log('ENGINE OK');
