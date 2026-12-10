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
// New modes, timing, score and title progression.
assert.equal(core.duration('practice',30,0,s),null);
assert.equal(core.duration('dungeon',30,0,s,0),30);
assert.equal(core.duration('dungeon',30,0,s,1),26);
assert.equal(core.duration('dungeon',30,0,s,2),21);
for(const mode of ['normal','review','endless','dungeon'])assert.equal(core.end(mode,'timeout',1,10,0),true);
assert.equal(core.end('practice','skip',1,10,0),false);
assert.equal(core.end('practice','correct',10,10,0),true);
assert.equal(core.end('normal','correct',10,10,0),true);
assert.equal(core.end('dungeon','correct',100,1,2),false);
assert.equal(core.end('dungeon','correct',100,1,3),true);
assert.equal(core.end('dungeon','skip',1,1,0),true);
for(const [correct,wrong,combo,ms,seconds] of [[true,0,1,0,30],[true,0,5,12000,30],[false,1,0,3000,30],[true,1,0,3000,30],[true,0,100,1000,8],[true,0,10,180000,0]]){
 const client=core.score(correct,wrong,combo,ms,seconds);
 assert.equal(client,run('scoreEvent_('+[correct,wrong,combo,ms,seconds].join(',')+')'));
}
assert.ok(core.score(true,0,3,1000,30)>core.score(true,0,1,1000,30));
assert.ok(core.score(true,0,1,1000,30)>core.score(true,0,1,20000,30));
assert.ok(core.score(true,0,1,1000,30)>core.score(true,1,0,1000,30));
assert.equal(core.score(true,0,4,1000,0),0);
assert.ok(core.damage(true,0,4,1000,30)>core.damage(true,1,0,20000,30));
assert.equal(core.damage(false,0,0,1000,30),0);
assert.equal(core.unlocked(core.emptyProfile()).length,0);
const top=core.mergeProfile(core.emptyProfile(),{score:10000,combo:20,endless:50,bosses:3,normalClear:true,first:true});
assert.equal(core.unlocked(top).length,15);
active='student@school.example';
const scored={...batch,id:'boss-batch',sessionId:'boss-run',mode:'dungeon',events:[{...batch.events[0],duration:30,combo:1,bossDefeated:1}]};
assert.equal(run('saveBatch('+JSON.stringify(scored)+')').saved,true);
const logged=JSON.parse(saved.at(-1)[5])[0];
assert.equal(logged.score,core.score(true,0,1,1000,30)+300);
assert.equal(logged.bossDefeated,1);
const profile=run('getMyProgress()');
assert.equal(profile.bosses,1);assert.equal(profile.score,logged.score);
assert.equal(profile.first,true);
const practice={...batch,id:'practice',sessionId:'practice-run',mode:'practice',events:[{...batch.events[0],duration:0,combo:1,bossDefeated:0}]};
assert.equal(run('saveBatch('+JSON.stringify(practice)+')').saved,true);
assert.equal(JSON.parse(saved.at(-1)[5])[0].score,0);
assert.throws(()=>run('saveBatch('+JSON.stringify({...scored,id:'invalid',events:[{...scored.events[0],combo:-1}]})+')'),/スコア記録/);
active='teacher@school.example';assert.equal(run('getDashboard({days:0}).students.find(s=>s.email==="student@school.example").bosses'),1);
assert.equal(run('getMyProgress().score'),0);
console.log('PASS: unlimited practice, timeout termination, dungeon timing, score parity, titles, result storage, progress sync');
active='student@school.example';
const classroom={...batch,id:'assigned-batch',sessionId:'assigned-run',assignmentId:'lesson123'};
assert.equal(run('saveBatch('+JSON.stringify(classroom)+')').saved,true);
assert.equal(JSON.parse(saved.at(-1)[5])[0].assignmentId,'lesson123');
active='teacher@school.example';
assert.equal(run('getDashboard({days:0,assignmentId:"lesson123"}).students.find(s=>s.email==="student@school.example").attempted'),1);
assert.equal(run('getDashboard({days:0,assignmentId:"__free__"}).students.find(s=>s.email==="student@school.example").attempted'),3);
console.log('PASS: classroom result tags and dashboard filtering');
