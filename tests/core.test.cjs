const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const core=vm.runInNewContext(read('Core.html').replace(/<\/?script>/g,'')+';Core');
const props={DB_ID:'fake',OWNER_EMAIL:'teacher@school.example',SCHOOL_DOMAIN:'school.example'};
let active='student@school.example',saved=[];
const questions=[['Q001',1,2,'気象',1,'温度を何というか。','露点','ろてん','解説',true]];
const values={Questions:questions,Teachers:[['teacher@school.example']],Students:[[active,'生徒A','2年1組'],['absent@school.example','生徒B','2年1組']],Results:saved,Settings:[]};
const sheet=name=>({getLastRow:()=>values[name].length+1,getRange:()=>({getValues:()=>values[name],createTextFinder:key=>({matchEntireCell:()=>({findNext:()=>saved.some(r=>r[0]===key)})})}),appendRow:r=>values[name].push(r)});
const context=vm.createContext({
 Session:{getActiveUser:()=>({getEmail:()=>active})},
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]})},
 SpreadsheetApp:{openById:()=>({getSheetByName:name=>Object.hasOwn(values,name)?sheet(name):null})},
 LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
 Utilities:{formatDate:d=>d.toISOString().slice(0,10)},console
});
vm.runInContext(read('Code.gs')+'\n'+read('Seed.gs'),context);
const run=s=>vm.runInContext(s,context);
const q={answer:'露点',aliases:['ろてん']};
for(const input of ['露点','ろてん','ロテン',' ロ テ ン ','ﾛﾃﾝ','沸点','']){
 assert.equal(core.matches(q,input),run('matches_('+JSON.stringify(q)+','+JSON.stringify(input)+')'));
}
assert.equal(core.matches(q,'ﾛﾃﾝ'),true);
assert.equal(core.matches(q,'沸点'),false);
assert.equal(core.matches({answer:'A',aliases:[]},'a'),false);
const s={minimum:8,decreaseEvery:5,decreaseBy:2};
assert.equal(core.duration('endless',30,0,s),30);
assert.equal(core.duration('endless',30,5,s),28);
assert.equal(core.duration('endless',30,1000,s),8);
assert.equal(core.duration('endless',5,100,s),5);
assert.equal(core.duration('normal',30,50,s),30);
assert.equal(core.deck([{id:'a',difficulty:1},{id:'b',difficulty:2}],true,'a')[0].id,'b');
assert.equal(run('seedQuestions_().length'),56);
assert.equal(run('getBootstrap().user.teacher'),false);
assert.throws(()=>run('getTeacherData()'),/教員専用/);
assert.throws(()=>run('getDashboard({days:0})'),/教員専用/);
assert.throws(()=>run('saveSettings({})'),/教員専用/);
const batch={id:'abc',sessionId:'def',mode:'endless',events:[{id:'Q001',revision:1,answer:'ロテン',status:'correct',wrong:0,ms:1000}]};
const expression='saveBatch('+JSON.stringify(batch)+')';
assert.equal(run(expression).saved,true);
assert.equal(run(expression).saved,true);
assert.equal(saved.length,1);
assert.throws(()=>run('saveBatch('+JSON.stringify({...batch,id:'bad',events:[{...batch.events[0],answer:'沸点'}]})+')'),/一致しません/);
active='teacher@school.example';
assert.equal(run('getBootstrap().user.teacher'),true);
assert.equal(run(expression).practice,true);
const dash=run('getDashboard({days:0})');
assert.equal(dash.students.length,2);
assert.equal(dash.students.find(s=>s.name==='生徒A').first,1);
assert.equal(dash.students.find(s=>s.name==='生徒B').attempted,0);
active='';assert.throws(()=>run('getBootstrap()'),/学校アカウント/);
active='stranger@outside.example';assert.throws(()=>run('getBootstrap()'),/学校アカウント/);
assert.throws(()=>run('validateSettings_({seconds:10,count:5,decreaseEvery:1,decreaseBy:2,minimum:11})'),/最短時間/);
console.log('PASS: normalization, timer, deck, seed, role checks, duplicate batches, dashboard, validation');
