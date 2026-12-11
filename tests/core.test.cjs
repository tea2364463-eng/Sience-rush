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

// Correctness is tied to the saved choice ID, not to its displayed A/B/C/D position.
const multiple={answer:'雲',aliases:[],choices:[{id:'C1',text:'雨',correct:false},{id:'C2',text:'',correct:true},{id:'C3',text:'雪',correct:false},{id:'C4',text:'霧',correct:false}]};
for(const id of ['C1','C2','C3','C4','B','雲','']){
  assert.equal(core.matches(multiple,id),run('matches_('+JSON.stringify(multiple)+','+JSON.stringify(id)+')'));
}
assert.equal(core.matches(multiple,'C2'),true);
assert.equal(core.matches(multiple,'B'),false);
for(const count of [2,3,4]){
  const list=multiple.choices.slice(0,count),first=core.choiceOrder(list,[],()=>.3);
  const second=core.choiceOrder(list,first.map(c=>c.id),()=>.3);
  assert.notEqual(first.map(c=>c.id).join(),second.map(c=>c.id).join());
  assert.equal(first.map(c=>c.id).sort().join(),second.map(c=>c.id).sort().join());
}
active='student@school.example';
questions.push(['Qchoice',1,2,'気象',1,'どの図？','正解の画像','','解説',true]);
values.QuestionChoices=multiple.choices.map(c=>['Qchoice',1,c.id,c.text,c.correct]);
const choiceBatch={...batch,id:'choice-result',events:[{...batch.events[0],id:'Qchoice',answer:'C2'}]};
assert.equal(run('saveBatch('+JSON.stringify(choiceBatch)+')').saved,true);
assert.throws(()=>run('saveBatch('+JSON.stringify({...choiceBatch,id:'choice-wrong',events:[{...choiceBatch.events[0],answer:'C1'}]})+')'),/一致しません/);
console.log('PASS: stable choice IDs, non-repeating shuffle, client/server match and choice results');

// BGM uses independent user opt-in, accelerates with remaining time and stops cleanly.
const html=read('Index.html'),bgmStart=html.indexOf('let audio,bgmTimer'),bgmEnd=html.indexOf('function tone(',bgmStart);
let clock=0,serial=0,notes=[],timers=new Map(),stops=0;
const audioMock={state:'running',currentTime:0,destination:{},createOscillator(){return {frequency:{},connect(){},disconnect(){},start(){notes.push(this.frequency.value);},stop(){stops++;}};},createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}};}};
const toggles={bgm:{checked:true},sound:{checked:false}};
const bgmGame={mode:'normal',phase:'active',duration:30,deadline:30000},bgmState={screen:'game',game:bgmGame};
const bgm=new Function('$','window','state','Core','performance','document','setTimeout','clearTimeout',html.slice(bgmStart,bgmEnd)+';return {unlockAudio,startBgm,stopBgm};')(k=>toggles[k],{AudioContext:function(){return audioMock;}},bgmState,core,{now:()=>clock},{hidden:false},(fn,ms)=>{timers.set(++serial,{fn,ms});return serial;},id=>timers.delete(id));
function pulse(t){clock=t;const next=[...timers.values()][0];timers.clear();next.fn();return [...timers.values()][0]?.ms;}
bgm.unlockAudio();bgm.startBgm();assert.equal([...timers.values()][0].ms,440);
assert.equal(pulse(16000),310);assert.equal(pulse(26000),180);assert.ok(notes.length>=5);
bgm.stopBgm();assert.equal(timers.size,0);assert.ok(stops>0);
bgmGame.mode='practice';bgm.startBgm();assert.equal(timers.size,0);
bgmGame.mode='normal';toggles.bgm.checked=false;bgm.startBgm();assert.equal(timers.size,0);
toggles.bgm.checked=true;bgmGame.phase='feedback';bgm.startBgm();assert.equal(timers.size,0);
console.log('PASS: optional BGM, 3-stage tempo, practice silence and feedback stop');

// Frontend choice rendering and stable click handling with a minimal DOM.
function element(){const cls=new Set();return {children:[],dataset:{},classList:{add:x=>cls.add(x),contains:x=>cls.has(x),toggle:(x,on)=>on?cls.add(x):cls.delete(x)},append(...nodes){this.children.push(...nodes);},replaceChildren(...nodes){this.children=nodes;},disabled:false,hidden:false};}
const ids=Object.fromEntries(['choices','answer','submit','combo','feedback'].map(k=>[k,element()])),arena=element();
const choiceGame={question:{...multiple,id:'q',revision:1},phase:'active',deadline:1000,wrong:0,combo:4};
const choiceState={game:choiceGame},choiceSettled=[],choiceNodes=new Map([['q#choice#C2:1','data:image/png;base64,test']]);
const cut=html.slice(html.indexOf('const choiceHistory='),html.indexOf('function nextQuestion(){'));
const choiceUI=new Function('$','document','Core','state','performance','settle','tone','imageKey','choiceImageKey','imageCache',cut+';return {renderChoices,revealChoices};')(k=>ids[k],{querySelector:()=>arena,createElement:element},core,choiceState,{now:()=>100},(...args)=>choiceSettled.push(args),()=>{},q=>q.id+':'+q.revision,(q,c)=>q.id+'#choice#'+c.id+':'+q.revision,choiceNodes);
choiceUI.renderChoices(choiceGame);assert.equal(ids.answer.hidden,true);assert.equal(ids.choices.children.length,4);
const wrong=ids.choices.children.find(b=>b.dataset.choiceId==='C1');wrong.onclick();wrong.onclick();assert.equal(choiceGame.wrong,1);assert.equal(choiceGame.combo,0);assert.equal(wrong.disabled,true);
const right=ids.choices.children.find(b=>b.dataset.choiceId==='C2');assert.equal(right.children[1].children[0].src,'data:image/png;base64,test');right.onclick();assert.deepEqual(choiceSettled,[['correct','C2']]);
choiceUI.revealChoices(choiceGame);assert.equal(right.classList.contains('correct-choice'),true);assert.ok(ids.choices.children.every(b=>b.disabled));
choiceGame.question={id:'text',revision:1,answer:'露点',aliases:[]};choiceUI.renderChoices(choiceGame);assert.equal(ids.answer.hidden,false);assert.equal(ids.choices.hidden,true);
console.log('PASS: choice rendering, image option, retry, correct answer reveal, text mode');

// Roster order is preserved regardless of class/name, including non-playing students.
values.Students.splice(0,values.Students.length,
 ['z@school.example','最後に見える名前','2年3組'],
 ['student@school.example','生徒A','2年1組'],
 ['a@school.example','先に見える名前','2年3組']);
const unknownEvent=JSON.parse(saved[0][5]);
saved.push(['unknown',new Date(),'unregistered@school.example','normal','unregistered-session',JSON.stringify(unknownEvent)]);
values.PlayRestrictions=[['student@school.example',true],['unregistered@school.example',true]];
active='teacher@school.example';
const all=run('getDashboard({days:0})').students;
assert.equal(all.map(s=>s.email).join(), 'z@school.example,student@school.example,a@school.example,unregistered@school.example');
assert.equal(all[0].attempted,0);assert.equal(all[1].playBlocked,true);assert.equal(all[3].playBlocked,true);
assert.equal(run('getDashboard({days:0,className:"2年3組"})').students.map(s=>s.email).join(),'z@school.example,a@school.example');
active='student@school.example';
assert.equal(run('getPlayAccess().blocked'),true);
// Previously completed / queued answers may still be uploaded without losing prior records.
assert.equal(run('saveBatch('+JSON.stringify({...batch,id:'pending-before-ban'})+')').saved,true);
console.log('PASS: dashboard roster order, filtered order, unregistered appendix, blocked pending record sync');

// Lightweight in-session checks only, stop a live run on denial and ignore stale responses.
(async()=>{
 const begin=html.indexOf('let preparing=false,playWatchTimer=0;'),end=html.indexOf('async function start(){',begin);
 const watchState={screen:'game',user:{teacher:false},game:{phase:'active'},questions:[{}],assignment:{},scope:'assigned'};
 const ui={again:{},reviewNow:{}};let completed=0,updates=0,serial=0,blocked=false,requests=0;
 const timers=new Map();
 const watch=new Function('state','$','updateUnits','call','finish','setTimeout','clearTimeout',html.slice(begin,end)+';return {startPlayWatch,stopPlayWatch};')(
   watchState,k=>ui[k],()=>updates++,async name=>{assert.equal(name,'getPlayAccess');requests++;return {blocked};},
   ()=>{completed++;watchState.game.phase='finished';watch.stopPlayWatch();},
   (fn,delay)=>{assert.ok(delay>=60000&&delay<75000);timers.set(++serial,fn);return serial;},id=>timers.delete(id));
 const runTimer=async()=>{const [key,fn]=timers.entries().next().value;timers.delete(key);await fn();};
 watch.startPlayWatch(watchState.game);assert.equal(timers.size,1);assert.equal(requests,0);
 await runTimer();assert.equal(requests,1);assert.equal(completed,0);assert.equal(timers.size,1);
 blocked=true;await runTimer();assert.equal(completed,1);assert.equal(watchState.game.endReason,'blocked');assert.equal(watchState.playBlocked,true);assert.equal(watchState.questions.length,0);assert.equal(timers.size,0);assert.equal(updates,1);
 watchState.game={phase:'active'};watchState.user.teacher=true;watch.startPlayWatch(watchState.game);assert.equal(timers.size,0);
 watchState.user.teacher=false;watchState.screen='home';watch.startPlayWatch(watchState.game);assert.equal(timers.size,0);
 console.log('PASS: scheduled live play restriction, cutoff and no home/teacher polling');
})().catch(e=>{console.error(e);process.exitCode=1;});

// Home time policy is applied to start seconds; existing mode-specific duration rules remain.
const rangeTime={seconds:20,timePolicy:'range',minStart:10,maxStart:40,minimum:8,decreaseEvery:5,decreaseBy:2};
assert.equal(core.startSeconds('45',{seconds:30}),45);
assert.equal(core.startSeconds('60',{...rangeTime,timePolicy:'fixed'}),20);
assert.equal(core.startSeconds('1',rangeTime),10);
assert.equal(core.startSeconds('100',rangeTime),40);
assert.equal(core.startSeconds('27',rangeTime),27);
assert.equal(core.startSeconds('',rangeTime),20);
assert.equal(core.duration('endless',core.startSeconds('90',{...rangeTime,timePolicy:'fixed'}),5,rangeTime),18);
assert.equal(core.duration('dungeon',20,0,rangeTime,2),14);
assert.equal(core.duration('practice',20,0,rangeTime),null);
// Verify DOM behavior without a live browser.
const timeElements={seconds:{value:'75',setAttribute(k,v){this[k]=v;}},timePolicyHint:{}};
const timeState={settings:{...rangeTime,timePolicy:'fixed'}};
const applyTime=new Function('state','$','Core',html.slice(html.indexOf('function applyTimePolicy('),html.indexOf('function updateTimePolicyEditor('))+';return applyTimePolicy;')(timeState,k=>timeElements[k],core);
applyTime();assert.equal(timeElements.seconds.value,'20');assert.equal(timeElements.seconds.readOnly,true);
timeState.settings=rangeTime;timeElements.seconds.value='100';applyTime();assert.equal(timeElements.seconds.value,'40');assert.equal(timeElements.seconds.readOnly,false);assert.equal(timeElements.seconds.min,10);assert.equal(timeElements.seconds.max,40);
timeState.settings={...rangeTime,timePolicy:'free'};timeElements.seconds.value='100';applyTime();assert.equal(timeElements.seconds.value,'100');assert.equal(timeElements.seconds.max,120);
console.log('PASS: fixed/range/free time policy and home controls, existing countdown rules');
// Latest teacher policy takes precedence over stale home state on the next start.
(async()=>{
 const source=html.slice(html.indexOf('async function start(){'),html.indexOf('const choiceHistory='));
 const config={...rangeTime,timePolicy:'fixed',seconds:20};
 const session={user:{teacher:false},settings:{...rangeTime,timePolicy:'free'},screen:'home',mode:'normal',queue:[],assignment:null};
 const dom={seconds:{value:'90'},count:{value:'1'},order:{value:'random'},start:{},again:{}};
 const question={id:'q1',difficulty:1};let started=0,accessCalls=0;
 const code='let preparing=false;'+source+';return start;';
 const start=new Function('state','$','Core','pool','assignedScope','error','flush','unlockAudio','tone','notice','call','markPlayBlocked','show','updateUnits','applyTimePolicy','imageRefs','fetchImages','updatePool','uid','nextQuestion','startPlayWatch',code)(
 session,k=>dom[k],core,()=>[question],()=>false,e=>{throw e instanceof Error?e:new Error(e);},()=>{},()=>{},()=>{},()=>{},async (name,flag)=>{assert.equal(name,'getPlayAccess');assert.equal(flag,true);accessCalls++;return {blocked:false,settings:config};},()=>{},id=>{session.screen=id;},()=>{},()=>{dom.seconds.value=String(core.startSeconds(dom.seconds.value,session.settings));},()=>[],async()=>{},()=>{},()=> 'run',()=>started++,()=>{});
 await start();assert.equal(accessCalls,1);assert.equal(session.game.base,20);assert.equal(started,1);
 console.log('PASS: stale home setting overridden at actual start without extra RPC');
})().catch(e=>{console.error(e);process.exitCode=1;});

// Mode availability and assignment filters are independent of each other.
for(const mode of core.MODES)assert.equal(core.modeAllowed(mode,{}),true);
assert.equal(core.modeAllowed('endless',{allowedModes:'normal,practice'}),false);
assert.equal(core.modeAllowed('practice',{allowedModes:'normal,practice'}),true);
assert.equal(core.modeAllowed('normal',{allowedModes:''}),false);
assert.equal(core.modeAllowed('dungeon',{allowedModes:''},true),true);
assert.equal(core.modeAllowed('unknown',{},true),false);
const selectionBank=[
 {id:'a',grade:2,unit:'気象',difficulty:1,question:'雲ができる',answer:'凝結',choices:[]},
 {id:'b',grade:2,unit:'気象',difficulty:2,question:'前線の図',answer:'寒冷前線',choices:[{},{}]},
 {id:'c',grade:1,unit:'化学',difficulty:1,question:'水溶液',answer:'溶質',choices:[]}
];
const selected=new Set(['a','c']);
assert.deepEqual(Array.from(core.filterAssignmentQuestions(selectionBank,{grade:'2',unit:'気象',type:'choice'},selected),q=>q.id),['b']);
assert.deepEqual(Array.from(core.filterAssignmentQuestions(selectionBank,{difficulty:'1',selectedOnly:true},selected),q=>q.id),['a','c']);
assert.deepEqual(Array.from(core.filterAssignmentQuestions(selectionBank,{search:'寒冷前線'},selected),q=>q.id),['b']);
assert.equal(selected.size,2);
console.log('PASS: mode permissions and combined assignment filters');
// A mode disabled since page load is rejected without starting a different game.
(async()=>{
 const source=html.slice(html.indexOf('async function start(){'),html.indexOf('const choiceHistory='));
 const session={user:{teacher:false},settings:{...rangeTime,allowedModes:'normal,endless'},screen:'home',mode:'endless',queue:[],assignment:null};
 const dom={seconds:{value:'20'},count:{value:'1'},order:{value:'random'},start:{},again:{}};let started=0,err='';
 const start=new Function('state','$','Core','pool','assignedScope','error','flush','unlockAudio','tone','notice','call','markPlayBlocked','show','updateUnits','applyTimePolicy','imageRefs','fetchImages','updatePool','uid','nextQuestion','startPlayWatch','let preparing=false;'+source+';return start;')(
 session,k=>dom[k],core,()=>[{id:'q1',difficulty:1}],()=>false,e=>err=String(e),()=>{},()=>{},()=>{},()=>{},async()=>({blocked:false,settings:{...rangeTime,allowedModes:'normal'}}),()=>{},id=>{session.screen=id;},()=>{},()=>{},()=>[],async()=>{},()=>{},()=> 'run',()=>started++,()=>{});
 await start();assert.equal(started,0);assert.equal(session.game,undefined);assert.match(err,/利用が制限/);
 console.log('PASS: stale disabled mode refused at actual start');
})().catch(e=>{console.error(e);process.exitCode=1;});
(async()=>{
 const source=html.slice(html.indexOf('async function start(){'),html.indexOf('const choiceHistory='));
 const session={user:{teacher:false},settings:rangeTime,screen:'home',mode:'normal',queue:[],assignment:null};
 const dom={seconds:{value:'20'},count:{value:'1'},order:{value:'random'},start:{},again:{}};
 let steps=[],started=0,err='';
 const newAssignment={id:'new',assignmentKey:'new-key',required:true,questionIds:['q2']};
 const start=new Function('state','$','Core','pool','assignedScope','error','flush','unlockAudio','tone','notice','call','markPlayBlocked','show','updateUnits','applyTimePolicy','imageRefs','fetchImages','updatePool','uid','nextQuestion','startPlayWatch','let preparing=false;'+source+';return start;')(
 session,k=>dom[k],core,()=>[{id:'q1',difficulty:1}],()=>false,e=>err=String(e),()=>{},()=>{},()=>{},()=>{},async(name)=>{steps.push(name);return name==='getPlayAccess'?{blocked:false,settings:rangeTime,assignmentKey:'new-key'}:{playBlocked:false,settings:rangeTime,questions:[{id:'q2'}],assignment:newAssignment};},()=>{},id=>{session.screen=id;},()=>{},()=>{},()=>[],async()=>{},()=>{},()=> 'run',()=>started++,()=>{});
 await start();assert.equal(started,0);assert.equal(session.assignment,newAssignment);assert.equal(session.scope,'assigned');assert.deepEqual(steps,['getPlayAccess','getBootstrap']);assert.match(err,/授業指定が更新/);
 console.log('PASS: changed assignment refreshes before any stale question can start');
})().catch(e=>{console.error(e);process.exitCode=1;});
// Preview role must not write local storage, queue results or call saveBatch.
const localStart=html.indexOf('function readLocal('),localEnd=html.indexOf('function options(',localStart);
const previewState={preview:{},user:{email:'preview',teacher:false},queue:[],sending:false};
const localMock={getItem(){throw Error('preview must not read local storage');},setItem(){throw Error('preview must not write local storage');}};
const previewFns=new Function('state','localStorage','$','call','uid',html.slice(localStart,localEnd)+';return {readLocal,writeLocal,record,seal,flush};')(previewState,localMock,()=>{throw Error('preview log DOM access');},()=>{throw Error('preview RPC');},()=> 'id');
assert.equal(previewFns.readLocal('review','fallback'),'fallback');
assert.equal(previewFns.writeLocal('review',['q1']),true);previewFns.record({sessionId:'p'},{id:'q1'});previewFns.seal({sessionId:'p'});assert.equal(previewState.queue.length,0);
previewFns.flush().catch(e=>{console.error(e);process.exitCode=1;});
const formsBegin=html.indexOf('function formField('),formsEnd=html.indexOf('const modeNames=',formsBegin);
const fields={seconds:{value:''},title:{value:''}},form={elements:{namedItem:k=>fields[k]||null}};
const safeForm=new Function(html.slice(formsBegin,formsEnd)+';return setFormValues;')();
safeForm(form,{seconds:20,allowedModes:'normal',title:'test'});assert.equal(fields.seconds.value,20);assert.equal(fields.title.value,'test');
console.log('PASS: preview storage/results isolation, safe form population for unknown settings');

// Dashboard has independent panels and the time settings shortcut always opens config.
const navigationStart=html.indexOf('function updateTimeShortcut()'),navigationEnd=html.indexOf("$$('[data-tab]').forEach(b=>b.onclick",navigationStart);
const routeIds=['dashboard','classroom','bank','roster','classOverview','assignments','config','dashStudents','dashUnits','dashItems','goTimeSettings','overviewTimeSettings'];
const routeNodes=Object.fromEntries(routeIds.map(id=>[id,{hidden:true,scrollTop:100,setAttribute(k,v){this[k]=v;}}]));
const navGroups={
  '[data-tab]':['dashboard','classroom','bank','roster'].map(tab=>({dataset:{tab},setAttribute(k,v){this[k]=v;}})),
  '[data-class-tab]':['classOverview','assignments','config'].map(classTab=>({dataset:{classTab},setAttribute(k,v){this[k]=v;}})),
  '[data-dash-tab]':['dashStudents','dashUnits','dashItems'].map(dashTab=>({dataset:{dashTab},setAttribute(k,v){this[k]=v;}}))
};
const navigation=new Function('$','$$',html.slice(navigationStart,navigationEnd)+';return {openAdminTab,openClassTab,openDashboardTab,openTimeSettings};')(id=>routeNodes[id],s=>navGroups[s]);
navigation.openTimeSettings();
assert.equal(routeNodes.classroom.hidden,false);assert.equal(routeNodes.config.hidden,false);assert.equal(routeNodes.classOverview.hidden,true);assert.equal(routeNodes.goTimeSettings['aria-pressed'],'true');assert.equal(routeNodes.classroom.scrollTop,0);
navigation.openAdminTab('dashboard');assert.equal(routeNodes.goTimeSettings['aria-pressed'],'false');
navigation.openDashboardTab('dashUnits');assert.equal(routeNodes.dashUnits.hidden,false);assert.equal(routeNodes.dashStudents.hidden,true);assert.equal(routeNodes.dashItems.hidden,true);
navigation.openDashboardTab('dashItems');assert.equal(routeNodes.dashItems.hidden,false);assert.equal(routeNodes.dashUnits.hidden,true);
assert.match(html,/#dashboard \.dashboard-pane \.table-wrap\{[^}]*min-height:240px[^}]*max-height:none/);
assert.match(html,/id="config"[^>]*hidden/);
console.log('PASS: independent dashboard tables, minimum vertical space and direct settings navigation');

// Student history stays inside a native modal; opening it does not navigate away.
assert.doesNotMatch(html,/data-tab="logs"/);
assert.match(html,/<dialog id="logs" class="student-log-dialog"/);
assert.doesNotMatch(html,/#goTimeSettings\s*\{/);
const dialogNodes={logs:{open:false,showModal(){this.open=true;},close(){this.open=false;},addEventListener(k,f){this.listener=f;}},logStudent:{value:''},logDialogBody:{scrollTop:200},closeStudentLog:{},loadLogs:{},logDetail:{},logError:{}};
let rendered=0,loads=0;
const dialogStart=html.indexOf('function openStudentLog('),dialogEnd=html.indexOf('function logRate(',dialogStart);
const popup=new Function('$','renderLogStudents','loadStudentLogs','let logPage=9,logRequest=0,detailRequest=0;'+html.slice(dialogStart,dialogEnd)+';return {openStudentLog,closeStudentLog};')(id=>dialogNodes[id],()=>rendered++,()=>loads++);
popup.openStudentLog('student@school.example');assert.equal(dialogNodes.logs.open,true);assert.equal(dialogNodes.logStudent.value,'student@school.example');assert.equal(dialogNodes.logDialogBody.scrollTop,0);assert.equal(rendered,1);assert.equal(loads,1);
popup.closeStudentLog();assert.equal(dialogNodes.logs.open,false);dialogNodes.logs.listener();assert.equal(dialogNodes.logDetail.hidden,true);
const matchStart=html.indexOf('function presetMatchesCurrent('),matchEnd=html.indexOf('function renderClassroom(',matchStart);
const matchPreset=new Function(html.slice(matchStart,matchEnd)+';return presetMatchesCurrent;')();
const ps={assignmentId:'a',required:true,settings:{seconds:20,timePolicy:'fixed'}};
assert.equal(matchPreset(ps,{id:'a',required:true},{seconds:20,timePolicy:'fixed'}),true);
assert.equal(matchPreset(ps,{id:'a',required:false},{seconds:20,timePolicy:'fixed'}),false);
assert.equal(matchPreset(ps,{id:'a',required:true},{seconds:25,timePolicy:'fixed'}),false);
console.log('PASS: log modal without navigation, inactive button styling, preset exact match');
