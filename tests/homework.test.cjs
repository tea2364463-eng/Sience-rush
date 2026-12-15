const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=f=>fs.readFileSync(f,'utf8');
for(const file of ['Index.html','HomeworkUI.html','Core.html'])for(const a of read(file).matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(a[1],{filename:file});
const rendered=read('Index.html')+read('HomeworkUI.html');
const markup=read('Index.html').split('<script>')[0],idList=[...markup.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(idList).size,idList.length);
for(const m of read('HomeworkUI.html').matchAll(/\$\('([^']+)'\)/g))assert.ok(idList.includes(m[1]),m[1]);
class Sheet{
 constructor(rows=[]){this.rows=structuredClone(rows);}
 getLastRow(){return this.rows.length;}getLastColumn(){return this.rows[0]?.length||0;}getMaxColumns(){return 26;}
 appendRow(row){this.rows.push([...row]);}setFrozenRows(){}
 getRange(row,col,n=1,w=1){
  const sheet=this,r=row-1,c=col-1;
  return {getValues(){return Array.from({length:n},(_,i)=>Array.from({length:w},(_,j)=>sheet.rows[r+i]?.[c+j]??''));},
   getValue(){return this.getValues()[0][0];},
   setValues(values){values.forEach((a,i)=>a.forEach((v,j)=>{sheet.rows[r+i]??=[];sheet.rows[r+i][c+j]=v;}));return this;},
   setFontWeight(){return this;},setValue(v){return this.setValues([[v]]);},
   createTextFinder(key){return {matchEntireCell(){return this;},findNext(){const i=sheet.rows.slice(r,r+n).findIndex(a=>a[c]===key);return i<0?null:{getRow:()=>r+i+1};}}}};
 }
}
let now=Date.parse('2026-12-29T00:00:00+09:00'),serial=0;
const records={};
const db={getSheetByName:n=>records[n]||null,insertSheet:n=>records[n]=new Sheet()};
const put=(name,rows)=>records[name]=new Sheet([Array.from(context.headers[name]),...rows]);
const users={teacher:{email:'teacher@example.test',teacher:true},a:{email:'a@example.test',teacher:false},b:{email:'b@example.test',teacher:false},other:{email:'other@example.test',teacher:false},unlisted:{email:'unlisted@example.test',teacher:false}};
let who='teacher',blocked=false,allow='normal,endless,practice,review,dungeon';
const clock=class extends Date{static now(){return now;}};
const context=vm.createContext({Date:clock,Utilities:{getUuid:()=>('test-'+(++serial))},CacheService:{getScriptCache(){return {get(){return null},put(){}};}},console,dbMock:()=>db,userMock:()=>users[who],blockedMock:()=>blocked,settingsMock:()=>({allowedModes:allow})});
vm.runInContext(read('Code.gs')+'\n'+read('Homework.gs')+`
globalThis.headers=HEADERS;
db_=()=>dbMock();identity_=(_,requireTeacher)=>{const u=userMock();if(requireTeacher&&!u.teacher)throw Error('teacher only');return u;};
withLock_=f=>f();playBlocked_=()=>blockedMock();settings_=()=>settingsMock();
`,context);
const keys=()=>records.HomeworkProgress?.rows.length||0;
put('Students',[[users.a.email,'架空A','2年1組'],[users.b.email,'架空B','2年1組'],[users.other.email,'架空C','2年2組']]);
put('Questions',[['q1',1,2,'気象',1,'最初の問題','凝結','ぎょうけつ','水滴',true],['q2',1,2,'気象',1,'選択問題','寒冷前線','','',true]]);
put('QuestionChoices',[['q2',1,'c1','寒冷前線',true],['q2',1,'c2','温暖前線',false]]);
put('Assignments',[['set-1','練習セット','["q1"]',true,false]]);
put('Results',[]);
put('SessionLogs',[]);
const periods=[{label:'年内',start:'2026-12-30T00:00',end:'2027-01-01T00:00'},{label:'年始',start:'2027-01-02T00:00',end:'2027-01-08T00:00'}];
const draft={title:'冬休み課題',sourceId:'set-1',classes:['2年1組'],target:75,periods};
const start=(id,p='p1',mode='practice',only=false,preview='')=>context.homeworkStart(id,p,mode,only,preview);
const getTask=(id,p=0)=>context.homeworkStudentList().tasks.find(x=>x.id===id).periods[p].progress;
const save=(id,p,events)=>context.homeworkSaveAnswers({id,periodId:p,events});
const q1=(answer,status='correct',revision=1)=>({id:'q1',revision,answer,status});
const q2=(answer,status='correct')=>({id:'q2',revision:1,answer,status});
assert.throws(()=>context.homeworkSaveDraft({...draft,periods:[periods[0],{...periods[1],start:'2026-12-31T00:00'}]}),/重ね/);
assert.throws(()=>context.homeworkSaveDraft({...draft,periods:[{...periods[0],start:'2026-02-30T00:00'}]}),/存在/);
const id=context.homeworkSaveDraft(draft);
who='a';assert.equal(context.homeworkStudentList().tasks.length,0);assert.throws(()=>context.homeworkTeacherReport(id),/teacher/);
who='teacher';records.Assignments.rows[1][2]='["q1","q2"]';assert.equal(context.homeworkPublish(id).total,2);
assert.throws(()=>context.homeworkSaveDraft({...draft,id}),/変更できません/);
records.Assignments.rows[1][2]='["q2"]';
records.Questions.rows[1][9]=false;
records.Questions.appendRow(['q1',2,2,'気象',1,'編集後','別の答え','','',true]);
who='a';assert.throws(()=>start(id),/期間では/);assert.equal(getTask(id).correct,0);
now=Date.parse('2026-12-30T00:00:00+09:00');
for(const m of ['normal','endless','practice','review','dungeon']){
 const run=start(id,'p1',m);assert.equal(run.questions.length,2);assert.equal(run.questions[0].question,'最初の問題');
}
allow='normal';assert.throws(()=>start(id),/モード/);allow='normal,endless,practice,review,dungeon';
blocked=true;assert.throws(()=>start(id),/制限/);blocked=false;
assert.throws(()=>context.homeworkStudentList(users.b.email),/教員/);
assert.throws(()=>save(id,'p1',[q1('別の答え','correct',2)]),/対象/);
assert.throws(()=>save(id,'p1',[q2('c2','correct')]),/一致/);
const sessionEvent={id:'q2',revision:1,answer:'c1',status:'correct',wrong:0,ms:140};
context.saveBatch({id:'practice-batch',sessionId:'practice-run',mode:'practice',assignmentId:'set-1',events:[sessionEvent]});
assert.equal(getTask(id).correct,0);assert.equal(records.Results.rows.length,2);
assert.equal(save(id,'p1',[q1('蒸発','wrong')]).progress.status,'10');
assert.equal(save(id,'p1',[q1('ぎょうけつ')]).progress.status,'20');
assert.equal(save(id,'p1',[q1('蒸発','wrong'),q1('凝結')]).progress.status,'20');
assert.equal(save(id,'p1',[q2('','timeout')]).progress.status,'20');
assert.equal(save(id,'p1',[q2('','skip')]).progress.status,'21');assert.equal(getTask(id).complete,true);
assert.equal(start(id,'p1','review',true).questions.length,1);
assert.equal(save(id,'p1',[q2('c2','wrong'),q2('c1')]).progress.status,'22');
assert.equal(getTask(id).percent,100);assert.equal(keys(),2);
who='b';assert.equal(getTask(id).correct,0);
who='other';assert.equal(context.homeworkStudentList().tasks.length,0);assert.throws(()=>start(id),/対象/);
who='unlisted';assert.throws(()=>save(id,'p1',[q2('c1')]),/対象/);
who='teacher';assert.equal(context.homeworkTeacherReport(id).students.length,2);assert.equal(context.homeworkTeacherReport(id).students[0].periods[0].correct,2);
assert.throws(()=>save(id,'p1',[q2('c1')]),/試遊/);
assert.equal(start(id,'p1','practice',false,users.b.email).questions.length,2);
who='a';now=Date.parse('2027-01-01T00:00:00+09:00');
assert.throws(()=>start(id),/期間では/);assert.equal(save(id,'p1',[q2('c1')]).closed,true);
assert.throws(()=>start(id,'p2'),/期間では/);
now=Date.parse('2027-01-02T00:00:00+09:00');assert.equal(getTask(id,1).correct,0);
assert.equal(save(id,'p2',[q2('c1')]).progress.status,'02');
assert.equal(getTask(id,0).correct,2);assert.equal(getTask(id,1).correct,1);
assert.equal(records.Results.rows.length,2);
console.log('PASS: JST boundaries, non-overlapping windows, publish freeze/revisions, five modes, normal-practice separation, retry and dedupe, class isolation, own result, teacher report, and separate period counts.');

who='teacher';
const labels=[periods[0],{...periods[1],label:'年始・延長',end:'2027-01-09T00:00'}];
const edit={id,title:'冬休み課題・改',sourceId:'not-a-replacement',classes:['2年2組'],target:100,periods:labels};
assert.throws(()=>context.homeworkEditPublished({...edit,periods:[labels[0]]}),/期間数/);
assert.throws(()=>context.homeworkEditPublished({...edit,periods:[{...labels[0],start:'2026-12-31T00:00'},labels[1]]}),/開始時刻/);
assert.throws(()=>context.homeworkEditPublished({...edit,periods:[labels[0],{...labels[1],end:'2027-01-07T00:00'}]}),/締切を早め/);
context.homeworkEditPublished(edit);
let teacher=context.homeworkTeacherList().tasks.find(a=>a.id===id);
assert.equal(teacher.title,'冬休み課題・改');assert.equal(teacher.sourceId,'set-1');
assert.equal(teacher.classes[0],'2年1組');assert.equal(teacher.target,75);
assert.equal(context.homeworkTeacherReport(id).students[0].periods[0].correct,2);
assert.equal(context.homeworkTeacherReport(id).students[0].periods[1].correct,1);
context.homeworkSetArchived(id,true);
assert.equal(context.homeworkTeacherList().tasks.find(a=>a.id===id).archived,true);
assert.equal(context.homeworkTeacherReport(id).students[0].periods[0].correct,2);
who='a';assert.equal(context.homeworkStudentList().tasks.length,0);assert.throws(()=>start(id,'p2'),/公開されて/);
assert.equal(save(id,'p2',[q1('凝結')]).closed,true);assert.throws(()=>context.homeworkSetArchived(id,false),/teacher/);
who='other';assert.throws(()=>save(id,'p2',[q1('凝結')]),/対象/);
who='teacher';context.homeworkSetArchived(id,false);
now=Date.parse('2027-01-08T12:00:00+09:00');who='a';
assert.equal(start(id,'p2').questions.length,2);assert.equal(getTask(id,1).correct,1);
who='teacher';
const scratch=context.homeworkSaveDraft({...draft,title:'下書きのみ'});
context.homeworkSetArchived(scratch,true);assert.throws(()=>context.homeworkSaveDraft({...draft,id:scratch}),/削除済み/);
context.homeworkSetArchived(scratch,false);assert.equal(context.homeworkSaveDraft({...draft,id:scratch}),scratch);
const mockState={user:{teacher:true},preview:null};let calls=0;
const ui=vm.createContext({state:mockState,$:()=>({}),call:()=>{calls++;throw Error('demo must not write');}});
const uiSource=read('HomeworkUI.html');
vm.runInContext(uiSource.slice(uiSource.indexOf('const hwQueue'),uiSource.indexOf('async function hwFlush'))+
 '\nglobalThis.record=hwRecord;globalThis.summary=hwDemoProgress;',ui);
const demo={homework:{id,periodId:'p2',demoIndex:new Map([['q1:1',0],['q2:1',1]])}};
const demoTask={id,total:2,target:75},demoPeriod={id:'p2'};
assert.equal(ui.summary(demoTask,demoPeriod).percent,0);
ui.record(demo,q1('蒸発','wrong'));ui.record(demo,q1('凝結'));ui.record(demo,q1('蒸発','wrong'));
assert.equal(ui.summary(demoTask,demoPeriod).percent,50);
mockState.preview={email:'a@example.test'};mockState.user.teacher=false;
assert.equal(ui.summary(demoTask,demoPeriod).percent,0);
ui.record(demo,q2('c1'));assert.equal(ui.summary(demoTask,demoPeriod).status,'02');assert.equal(calls,0);
mockState.preview=null;mockState.user.teacher=true;
assert.equal(ui.summary(demoTask,demoPeriod).status,'20');
console.log('PASS: teacher and student-preview scores update locally without RPC, frozen problems, editable published metadata, deadline extension, archive/restore and authorization.');

// Scoped, reviewed Simplified Chinese overlays; translation is mock-only under Node.
now=Date.parse('2026-12-29T00:00:00+09:00');
who='teacher';blocked=false;allow='normal,endless,practice,review,dungeon';
records.Assignments.rows[1][2]='["q1","q2"]';
const translationCalls=[];
context.LanguageApp={translate:(s,from,to)=>{translationCalls.push([s,from,to]);return '简 '+s;}};
const zhId=context.homeworkSaveDraft(draft);
const editor=context.homeworkTranslationEditor(zhId);
assert.equal(editor.items.length,2);assert.equal(editor.state,'new');
who='a';assert.throws(()=>context.homeworkTranslationEditor(zhId),/teacher/);assert.throws(()=>context.homeworkGenerateTranslations(zhId,editor.stamp,0),/teacher/);assert.throws(()=>context.homeworkSaveTranslations(zhId,editor.stamp,[]),/teacher/);
who='teacher';const zh=context.homeworkGenerateTranslations(zhId,editor.stamp,0);
assert.equal(zh.length,2);assert.ok(translationCalls.every(x=>x[1]==='ja'&&x[2]==='zh-CN'&&!x[0].includes('@')));
assert.throws(()=>context.homeworkSaveTranslations(zhId,editor.stamp,[]),/すべて/);
zh[1].choices[0]='冷锋';zh[1].choices[1]='暖锋';zh[1].question='下列选项中哪一个正确？';
zh[0].answer='凝结';zh[0].chineseAliases=['凝結','  凝结  '];
assert.equal(zh[0].acceptChineseInput,true);
assert.equal(context.homeworkSaveTranslations(zhId,editor.stamp,zh),true);
const backup=records.Assignments.rows[1][2];
records.Assignments.rows[1][2]='["q2"]';
assert.equal(context.homeworkTranslationEditor(zhId).state,'stale');
assert.throws(()=>context.homeworkPublish(zhId),/中国語訳/);
assert.throws(()=>context.homeworkSaveTranslations(zhId,editor.stamp,zh),/変わりました/);
records.Assignments.rows[1][2]=backup;
assert.equal(context.homeworkTranslationEditor(zhId).overlays[1].choices[0],'冷锋');
assert.equal(context.homeworkPublish(zhId).total,2);
assert.throws(()=>context.homeworkTranslationEditor(zhId),/公開前/);
const afterTranslation=translationCalls.length;
who='a';
assert.ok(context.homeworkStudentList().tasks.find(x=>x.id===zhId).hasChinese);
assert.throws(()=>context.homeworkStart(zhId,'p1','practice',false,'','zh-CN'),/期間では/);
now=Date.parse('2026-12-30T00:00:00+09:00');
const jp=context.homeworkStart(zhId,'p1','practice',false,'','ja'),cn=context.homeworkStart(zhId,'p1','practice',false,'','zh-CN');
assert.equal(jp.language,'ja');assert.ok(!jp.questions[1].zh);
assert.equal(cn.language,'zh-CN');assert.equal(cn.questions[1].zh.answer,'冷锋');
assert.equal(cn.questions[1].choices[0].id,'c1');
assert.ok(cn.questions[0].chineseInput);
assert.ok(cn.questions[0].aliases.includes('凝结'));
assert.ok(jp.questions[0].aliases.includes('凝结'));
assert.ok(!cn.questions[1].chineseInput);
assert.equal(cn.questions[0].aliases.filter(a=>a==='凝结').length,1);
assert.throws(()=>save(zhId,'p1',[q1('蒸发','correct',2)]),/一致/);
assert.equal(save(zhId,'p1',[q1('蒸发','wrong',2)]).progress.correct,0);
assert.equal(save(zhId,'p1',[q1(' 凝 结 ','correct',2)]).progress.correct,1);
assert.equal(save(zhId,'p1',[q1('別の答え','correct',2)]).progress.correct,1);

assert.equal(translationCalls.length,afterTranslation,'student view does not request a translation');
assert.equal(save(zhId,'p1',[q2('c1')]).progress.correct,2);
assert.equal(context.homeworkStart(zhId,'p1','practice',true,'','zh-CN').questions.length,0);
who='other';assert.throws(()=>context.homeworkStart(zhId,'p1','practice',false,'','zh-CN'),/対象/);
assert.equal(jp.questions[1].id,cn.questions[1].id);
console.log('PASS: teacher-only generation and review, source change protection, frozen translations, per-student language view, no student translation calls, original choice IDs and homework scores.');
// Presentation layer only: shuffled visual order cannot change the chosen stable ID.
const zhUiSource=read('HomeworkUI.html').split('function hwChoiceText')[1].split('function hwSummary')[0];
const visible={};const zhUi=vm.createContext({$:id=>visible[id]??={setAttribute(){}}, q:cn.questions[1]});
vm.runInContext('function hwChoiceText'+zhUiSource,zhUi);
assert.equal(zhUi.hwChoiceText(cn.questions[1],cn.questions[1].choices[1]),'暖锋');
assert.equal(zhUi.hwChoiceText(jp.questions[1],jp.questions[1].choices[0]),'寒冷前線');
zhUi.hwPlayLabels({mode:'practice',homework:{language:'zh-CN'},question:cn.questions[1]});
assert.equal(visible.feedback.textContent,'请选择正确的选项。');
zhUi.hwPlayLabels({mode:'practice',question:{choices:[]}});
assert.equal(visible.submit.textContent,'解答 ↵');
console.log('PASS: Chinese option rendering by stable ID and Japanese controls restored for normal practice.');

zhUi.hwPlayLabels({mode:'practice',homework:{language:'zh-CN'},question:cn.questions[0]});
assert.equal(visible.answer.lang,'zh-CN');
assert.match(visible.feedback.textContent,/中文或日语/);
const core=vm.runInNewContext(read('Core.html').replace(/<\/?script>/g,'')+'\nCore');
assert.ok(core.matches(cn.questions[0],'凝结'));
assert.ok(core.matches(cn.questions[0],'別の答え'));
assert.ok(!core.matches(cn.questions[0],'蒸发'));
assert.ok(!core.matches(cn.questions[1],'冷锋'));
assert.deepEqual(Array.from(context.hwZhAnswerTerms_({choices:[]},{answer:'凝结'})),[]);
assert.deepEqual(Array.from(context.hwZhAnswerTerms_({choices:[]},{answer:'凝结',acceptChineseInput:false})),[]);
console.log('PASS: reviewed Chinese typed answers and aliases match in both browser and server, rejected answers stay wrong, legacy translations and choice scoring are unchanged.');
// Drive the live key handlers: Enter confirming the Chinese IME candidate is not a submission.
const inputHandlers={};let inputTime=0,submissions=0;
const handlerSource=read('Index.html').split('let composing=false,compositionEnded=-Infinity;')[1].split('function submit(){')[0];
const ime=vm.createContext({$:()=>({addEventListener:(type,fn)=>inputHandlers[type]=fn}),performance:{now:()=>inputTime},submit:()=>submissions++});
vm.runInContext('let composing=false,compositionEnded=-Infinity;'+handlerSource,ime);
const enter=(args={})=>inputHandlers.keydown({key:'Enter',preventDefault(){},...args});
inputHandlers.compositionstart();enter({isComposing:true});enter({keyCode:229});
inputHandlers.compositionend();enter();
assert.equal(submissions,0);
inputTime=71;enter();assert.equal(submissions,1);
console.log('PASS: Chinese IME candidate confirmation does not submit; a subsequent Enter does.');
