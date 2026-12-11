const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const clone=rows=>rows.map(row=>row.slice());
function sheet(initial=[]){
  let rows=clone(initial),maxRows=2,maxCols=2;
  maxRows=Math.max(maxRows,rows.length);maxCols=Math.max(maxCols,...rows.map(r=>r.length));
  return {rows,appendRow:r=>rows.push(r.slice()),deleteRow:n=>rows.splice(n-1,1),getLastRow:()=>rows.length,getLastColumn:()=>Math.max(0,...rows.map(r=>r.length)),getMaxRows:()=>maxRows,getMaxColumns:()=>maxCols,
    insertRowsAfter:(_,n)=>maxRows+=n,insertColumnsAfter:(_,n)=>maxCols+=n,setFrozenRows(){},
    getRange:(r,c,n,w)=>({getValues:()=>Array.from({length:n},(_,i)=>Array.from({length:w},(_,j)=>rows[r+i-1]?.[c+j-1]??'')),
      setValues:values=>values.forEach((row,i)=>{rows[r+i-1]??=[];row.forEach((v,j)=>rows[r+i-1][c+j-1]=typeof v==='string'&&v.startsWith("'")?v.slice(1):v);}),setValue:v=>{rows[r-1]??=[];rows[r-1][c-1]=v;},setFontWeight(){},createTextFinder:key=>({matchEntireCell:()=>({findNext:()=>rows.slice(r-1,r-1+n).some(row=>String(row[c-1])===String(key))})})})};
}
function db(id,contents={}){
  const sheets=Object.fromEntries(Object.entries(contents).map(([name,data])=>[name,sheet(data)]));
  return {sheets,getId:()=>id,getUrl:()=>id,getSheetByName:n=>sheets[n]||null,insertSheet:n=>sheets[n]=sheet()};
}
const teacher='teacher@school.example',oldId='old-db',targetId='bound-db';
function harness(target,old=null){
  const props=old?{DB_ID:oldId,OWNER_EMAIL:teacher,SCHOOL_DOMAIN:'school.example'}:{};
  let active=teacher;
  const context=vm.createContext({Date,console:{log(){}},Session:{getActiveUser:()=>({getEmail:()=>active}),getEffectiveUser:()=>({getEmail:()=>teacher})},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperties:v=>Object.assign(props,v)})},
    SpreadsheetApp:{getActiveSpreadsheet:()=>target,openById:id=>{if(target&&id===target.getId())return target;assert.equal(id,oldId);assert.ok(old);return old;},flush(){}},
    LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},Utilities:{getUuid:()=>"new-image-question",formatDate:d=>d.toISOString().slice(0,10)}});
  vm.runInContext(read('Code.gs')+'\n'+read('Seed.gs'),context);
  return {props,run:s=>vm.runInContext(s,context),caller:v=>active=v};
}
const fresh=db(targetId,{Existing:[['keep me']]});
const a=harness(fresh);a.run('setup()');
assert.equal(a.props.DB_ID,targetId);
assert.equal(fresh.sheets.Questions.rows.length,57);
assert.equal(fresh.sheets.Teachers.rows[1][0],teacher);
assert.equal(fresh.sheets.Existing.rows[0][0],'keep me');
a.run('setup()');assert.equal(fresh.sheets.Questions.rows.length,57);
const data=Object.fromEntries(Object.entries(fresh.sheets).filter(([k])=>k!=='Existing').map(([k,s])=>[k,clone(s.rows)]));
data.Students.push(['student@school.example','生徒A','2年1組']);
data.Results.push(['batch',new Date('2026-12-10T00:00:00Z'),'student@school.example','normal','session','[{}]']);
data.Questions[1][8]='=literal text';
data.Questions.push(['Q001',2,2,'気象',1,'編集済','露点','ろてん','解説',false]);
const old=db(oldId,data),target=db(targetId,{Existing:[['untouched']],Questions:data.Questions.slice(0,2)});
const b=harness(target,old);
b.caller('student@school.example');assert.throws(()=>b.run('setup()'),/管理者/);b.caller(teacher);
b.run('setup()');assert.equal(b.props.DB_ID,targetId);assert.equal(b.props.PREVIOUS_DB_ID,oldId);
for(const name of Object.keys(data)){assert.deepEqual(target.sheets[name].rows,data[name]);assert.deepEqual(old.sheets[name].rows,data[name]);}
b.run('setup()');assert.equal(target.sheets.Results.rows.length,2);
const conflicting=db(targetId,{Students:[data.Students[0],['unrelated','name','class']]});
const c=harness(conflicting,old);assert.throws(()=>c.run('setup()'),/異なるデータ/);assert.equal(c.props.DB_ID,oldId);assert.equal(Object.keys(conflicting.sheets).length,1);
const unbound=harness(null,old);assert.throws(()=>unbound.run('setup()'),/紐付け先/);assert.equal(unbound.props.DB_ID,oldId);
console.log('PASS: bound setup, idempotency, migration, resume, date and literal text, conflicts, authorization, unbound');

// Existing installations can upgrade without losing their five original sheets.
const legacy=Object.fromEntries(Object.entries(data).filter(([key])=>key!=='QuestionImages'));
const legacyDb=db(oldId,legacy),upgraded=db(targetId);
const u=harness(upgraded,legacyDb);u.run('setup()');assert.equal(upgraded.sheets.QuestionImages.rows.length,1);
const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXxkAAAAASUVORK5CYII=';
const payload={grade:2,unit:'気象',difficulty:1,question:'図の名称は？',answer:'露点',aliases:'ろてん',explanation:'解説',imageData:image};
const save=p=>u.run('saveQuestion('+JSON.stringify(p)+')');
const first=save(payload);
assert.equal(first.revision,1);
assert.equal(u.run('getBootstrap().questions.find(q=>q.id==="new-image-question").hasImage'),true);
assert.equal(u.run('getQuestionImages([{id:"new-image-question",revision:1}])["new-image-question:1"]'),image);
const {imageData,...textOnly}=payload;
const latest=save({...textOnly,id:first.id,revision:1});assert.equal(latest.revision,2);
assert.equal(u.run('getQuestionImages([{id:"new-image-question",revision:2}])["new-image-question:2"]'),image);
save({...textOnly,id:first.id,revision:2,imageData:''});
assert.equal(u.run('getBootstrap().questions.find(q=>q.id==="new-image-question").hasImage'),false);
assert.equal(u.run('getQuestionImages([{id:"new-image-question",revision:1}])["new-image-question:1"]'),image);
assert.throws(()=>save({...payload,imageData:'data:image/svg+xml;base64,AAAA'}),/画像形式/);
assert.throws(()=>u.run('validateImage_("data:image/png;base64,AAAA")'),/画像データ/);
const long='data:image/png;base64,iVBORw0KGgoA'+'A'.repeat(80000);
u.run('putImage_({getSheetByName:n=>null}, "x", 1, "")');
// A long payload crosses the 40k sheet-cell boundary; round trip preserves it.
save({...payload,id:first.id,revision:3,imageData:long});
assert.equal(u.run('getQuestionImages([{id:"new-image-question",revision:4}])["new-image-question:4"]'),long);
u.caller('student@school.example');assert.throws(()=>save(payload),/教員専用/);
u.caller('other@outside.example');assert.throws(()=>u.run('getQuestionImages([{id:"new-image-question",revision:1}])'),/学校アカウント/);
console.log('PASS: image upgrade, upload, revision preservation, deletion, validation, chunking and access control');
// Classroom assignment: teacher-only editing, optional/required scopes, pause, migration.
u.caller('teacher@school.example');
const assign=p=>u.run('saveAssignment('+JSON.stringify(p)+')');
const lesson={title:'前線の復習',policy:'optional',questionIds:['Q002','Q003']};
const savedSet=assign(lesson);
assert.equal(savedSet.active,true);assert.equal(savedSet.required,false);
u.caller('student@school.example');
assert.equal(u.run('getBootstrap().assignment.title'),'前線の復習');
assert.equal(u.run('getBootstrap().assignment.questionIds.length'),2);
assert.ok(u.run('getBootstrap().questions.length')>2);
assert.throws(()=>assign(lesson),/教員専用/);
assert.throws(()=>u.run('pauseAssignment()'),/教員専用/);
u.caller('teacher@school.example');
assign({...lesson,id:savedSet.id,policy:'required'});
assert.ok(u.run('getBootstrap().questions.length')>2);
u.caller('student@school.example');
assert.equal(u.run('getBootstrap().questions.length'),2);
assert.equal(u.run('getBootstrap().assignment.required'),true);
u.caller('teacher@school.example');
assert.throws(()=>assign({...lesson,questionIds:['missing']}),/非公開/);
u.run('pauseAssignment()');
u.caller('student@school.example');
assert.equal(u.run('getBootstrap().assignment'),null);
assert.ok(u.run('getBootstrap().questions.length')>2);
u.caller('teacher@school.example');
assert.equal(u.run('getTeacherData().assignments.length'),1);
console.log('PASS: classroom sets, optional / required scope, teacher guard, pause and reuse');

// Selectable text / image questions, revision preservation and validation.
const choose=[{text:'雲',correct:false,imageData:''},{text:'',correct:true,imageData:image}];
const current={...payload,id:first.id,revision:4,choices:choose};
const multiple=save(current);assert.equal(multiple.revision,5);
assert.equal(u.run('getBootstrap().questions.find(q=>q.id==="new-image-question").choices.length'),2);
assert.equal(u.run('getBootstrap().questions.find(q=>q.id==="new-image-question").choices[1].hasImage'),true);
assert.equal(u.run('getQuestionImages([{id:"new-image-question#choice#C2",revision:5}])["new-image-question#choice#C2:5"]'),image);
assert.throws(()=>save({...current,revision:5,choices:[choose[0]]}),/2〜4/);
assert.throws(()=>save({...current,revision:5,choices:[{...choose[0],correct:true},choose[1]]}),/正解/);
assert.throws(()=>save({...current,revision:5,choices:[{text:'',correct:false},choose[1]]}),/文字または画像/);
assert.throws(()=>save({...current,revision:5,choices:[choose[0],{...choose[1],imageData:'data:image/svg+xml;base64,AAAA'}]}),/画像形式/);
save({...current,revision:5,choices:[{text:'雲',correct:true},{text:'雨',correct:false},{text:'雪',correct:false},{text:'霧',correct:false}]});
assert.equal(u.run('getBootstrap().questions.find(q=>q.id==="new-image-question").choices.length'),4);
assert.equal(u.run('getQuestionImages([{id:"new-image-question#choice#C2",revision:5}])["new-image-question#choice#C2:5"]'),image);
save({...textOnly,id:first.id,revision:6,choices:[]});
assert.equal(u.run('getBootstrap().questions.find(q=>q.id==="new-image-question").choices.length'),0);
assert.equal(u.run('questions_(db_()).find(q=>q.id==="new-image-question"&&q.revision===5).choices[1].correct'),true);
u.run('setup()');assert.equal(upgraded.sheets.QuestionChoices.rows.length,7);
console.log('PASS: 2–4 choices, image-only answers, validation, revision history and migration');

// Restriction sheet is optional for old installs and leaves the roster untouched.
delete upgraded.sheets.PlayRestrictions;
const rosterBefore=JSON.stringify(upgraded.sheets.Students.rows);
u.caller('student@school.example');
assert.equal(u.run('getPlayAccess().blocked'),false);
assert.throws(()=>u.run('setPlayRestriction("student@school.example",true)'),/教員専用/);
u.caller(teacher);
assert.throws(()=>u.run('setPlayRestriction("teacher@school.example",true)'),/教員アカウント/);
assert.throws(()=>u.run('setPlayRestriction("student@outside.example",true)'),/学校メール/);
assert.throws(()=>u.run('setPlayRestriction("student@school.example","true")'),/学校メール/);
assert.equal(u.run('setPlayRestriction(" STUDENT@school.example ",true).blocked'),true);
assert.equal(u.run('getPlayAccess().blocked'),false);
assert.equal(u.run('getTeacherData().students.find(s=>s.email==="student@school.example").playBlocked'),true);
u.caller('student@school.example');
assert.equal(u.run('getPlayAccess().blocked'),true);
assert.equal(u.run('getBootstrap().playBlocked'),true);
assert.equal(u.run('getBootstrap().questions.length'),0);
assert.equal(u.run('getBootstrap().assignment'),null);
assert.throws(()=>u.run('getQuestionImages([{id:"new-image-question",revision:5}])'),/プレイが制限/);
u.caller(teacher);
assert.equal(u.run('setPlayRestriction("student@school.example",false).blocked'),false);
u.caller('student@school.example');
assert.equal(u.run('getPlayAccess().blocked'),false);
assert.ok(u.run('getBootstrap().questions.length')>0);
assert.equal(u.run('getQuestionImages([{id:"new-image-question",revision:5}])["new-image-question:5"]'),image);
u.caller(teacher);u.run('setup()');
assert.equal(upgraded.sheets.PlayRestrictions.rows.length,2);
assert.equal(JSON.stringify(upgraded.sheets.Students.rows),rosterBefore);
console.log('PASS: teacher-only block/unblock, existing roster preservation, blocked bootstrap and images, migration');
// Global classroom lock is independent of individual restrictions.
u.caller(teacher);u.run('setPlayRestriction("student@school.example",true)');
assert.equal(u.run('setAllPlayRestriction(true).blocked'),true);
assert.equal(u.run('getTeacherData().allPlayBlocked'),true);
assert.equal(u.run('getPlayAccess().blocked'),false);
u.caller('another@school.example');assert.equal(u.run('getPlayAccess().blocked'),true);
assert.equal(u.run('getBootstrap().questions.length'),0);
assert.throws(()=>u.run('setAllPlayRestriction(false)'),/教員専用/);
u.caller(teacher);u.run('setAllPlayRestriction(false)');
u.caller('another@school.example');assert.equal(u.run('getPlayAccess().blocked'),false);
u.caller('student@school.example');assert.equal(u.run('getPlayAccess().blocked'),true);
console.log('PASS: all-student restriction, teacher exemption, individual bans preserved on global release');

// Old Settings sheets need no migration and default to free; teachers can save all three modes.
u.caller(teacher);u.run('setPlayRestriction("student@school.example",false)');
const oldSettings=upgraded.sheets.Settings.rows;
for(let i=oldSettings.length-1;i>=1;i--)if(['timePolicy','minStart','maxStart'].includes(oldSettings[i][0]))oldSettings.splice(i,1);
assert.equal(u.run('getBootstrap().settings.timePolicy'),'free');
const timeSettings={seconds:20,count:10,decreaseEvery:5,decreaseBy:2,minimum:8,minStart:10,maxStart:30};
for(const mode of ['free','fixed','range']){
 const config={...timeSettings,timePolicy:mode};
 assert.equal(u.run('saveSettings('+JSON.stringify(config)+').timePolicy'),mode);
 assert.equal(u.run('getTeacherData().settings.timePolicy'),mode);
 u.caller('student@school.example');
 assert.equal(u.run('getPlayAccess(true).settings.timePolicy'),mode);
 assert.equal(u.run('getPlayAccess(true).settings.seconds'),20);
 assert.equal(u.run('getPlayAccess().settings'),undefined);
 assert.throws(()=>u.run('saveSettings('+JSON.stringify(config)+')'),/教員専用/);
 u.caller(teacher);
}
assert.throws(()=>u.run('saveSettings('+JSON.stringify({...timeSettings,timePolicy:'range',minStart:40,maxStart:30})+')'),/下限/);
assert.throws(()=>u.run('saveSettings('+JSON.stringify({...timeSettings,timePolicy:'range',seconds:60})+')'),/範囲内/);
assert.throws(()=>u.run('saveSettings('+JSON.stringify({...timeSettings,timePolicy:'other'})+')'),/設定方式/);
assert.equal(u.run('getTeacherData().settings.timePolicy'),'range');
console.log('PASS: time policy defaults, teacher-only save, server start settings, range validation');

// Allowed modes are stored independently; missing legacy key = all five, empty = none.
u.caller(teacher);
const existingSettings=upgraded.sheets.Settings.rows;
for(let i=existingSettings.length-1;i>=1;i--)if(existingSettings[i][0]==='allowedModes')existingSettings.splice(i,1);
assert.equal(u.run('getBootstrap().settings.allowedModes'),'normal,endless,review,practice,dungeon');
for(const allowed of ['normal,practice','', 'normal,endless,review,practice,dungeon']){
 const config={...timeSettings,timePolicy:'range',allowedModes:allowed};
 assert.equal(u.run('saveSettings('+JSON.stringify(config)+').allowedModes'),allowed);
 u.caller('student@school.example');assert.equal(u.run('getPlayAccess(true).settings.allowedModes'),allowed);
 assert.throws(()=>u.run('saveSettings('+JSON.stringify(config)+')'),/教員専用/);u.caller(teacher);
}
assert.throws(()=>u.run('saveSettings('+JSON.stringify({...timeSettings,allowedModes:'dungeon,unknown'})+')'),/演習モード/);
const beforeKey=u.run('getPlayAccess(true).assignmentKey');
u.run('saveAssignment('+JSON.stringify({...lesson,id:savedSet.id,policy:'required'})+')');
const newKey=u.run('getPlayAccess(true).assignmentKey');
assert.notEqual(beforeKey,newKey);
assert.equal(u.run('getBootstrap().assignment.assignmentKey'),newKey);
u.caller('student@school.example');assert.equal(u.run('getPlayAccess(true).assignmentKey'),newKey);
assert.equal(u.run('getBootstrap().questions.length'),2);
console.log('PASS: independent mode allowlist, legacy defaults, no-mode configuration, fresh assignment detection');

// New session metadata, exact question log, idempotence and legacy history.
u.caller(teacher);u.run('setAllPlayRestriction(false)');u.run('setPlayRestriction("student@school.example",false)');
const sessionNow=Date.now();
const loggedEvent={id:'Q002',revision:1,answer:'風向',status:'correct',wrong:1,ms:2300,seq:1,answeredAt:sessionNow-1000,wrongAnswers:['風速'],duration:20,combo:0,bossDefeated:0};
const sessionBatch={id:'new-session-batch',sessionId:'new-session',mode:'normal',assignmentId:'',events:[loggedEvent],summary:{startedAt:sessionNow-5000,endedAt:sessionNow,base:20,reason:'complete',assignmentTitle:''}};
u.caller('student@school.example');
assert.equal(u.run('saveBatch('+JSON.stringify(sessionBatch)+').saved'),true);
assert.equal(u.run('saveBatch('+JSON.stringify(sessionBatch)+').saved'),true);
assert.equal(upgraded.sheets.SessionLogs.rows.filter(r=>r[2]==='new-session').length,1);
const zero={...sessionBatch,id:'zero-session-batch',sessionId:'zero-session',events:[],summary:{...sessionBatch.summary,reason:'quit'}};
assert.equal(u.run('saveBatch('+JSON.stringify(zero)+').saved'),true);
assert.throws(()=>u.run('getStudentLogs("student@school.example",{days:0})'),/教員専用/);
assert.throws(()=>u.run('getSessionDetails("student@school.example","new-session")'),/教員専用/);
assert.throws(()=>u.run('getStudentPreview("student@school.example")'),/教員専用/);
u.caller(teacher);
const logs=u.run('getStudentLogs("student@school.example",{days:0})');
assert.ok(logs.sessions.some(s=>s.id==='new-session'&&s.attempted===1&&s.reason==='complete'&&s.timeKind==='開始'));
assert.ok(logs.sessions.some(s=>s.id==='zero-session'&&s.attempted===0&&s.score===0));
const detail=u.run('getSessionDetails("student@school.example","new-session")');
assert.equal(detail.events[0].answer,'風向');assert.equal(detail.events[0].wrongAnswers[0],'風速');assert.equal(detail.events[0].correctAnswer,'風向');
assert.equal(detail.events[0].duration,20);assert.equal(detail.events[0].seq,1);
assert.equal(detail.events[0].answeredAt,sessionNow-1000);
assert.equal(u.run('getStudentLogs("student@school.example",{days:0,mode:"practice"}).total'),0);
console.log('PASS: session metadata, no-answer sessions, answer details, deduplicated history, teacher-only logs');
// Preview mirrors student restrictions; teacher remains unaffected.
u.run('setPlayRestriction("student@school.example",true)');
assert.equal(u.run('getStudentPreview("student@school.example").playBlocked'),true);
assert.equal(u.run('getStudentPreview("student@school.example").questions.length'),0);
assert.equal(u.run('getStudentPreview("").playBlocked'),false);
assert.equal(u.run('getBootstrap().user.teacher'),true);
u.run('setPlayRestriction("student@school.example",false)');
assert.equal(u.run('getStudentPreview("student@school.example").questions.length'),2);
assert.throws(()=>u.run('getStudentPreview("not-registered@school.example")'),/名簿/);
// Presets persist current set, mode and time; applying does not lift individual/global bans.
const savedPreset=u.run('saveLessonPreset("テスト授業")');
assert.equal(u.run('getTeacherData().presets.length'),1);assert.equal(u.run('getTeacherData().activePresetId'),'');
u.run('pauseAssignment()');u.run('setAllPlayRestriction(true)');
u.run('saveSettings('+JSON.stringify({...timeSettings,timePolicy:'free',allowedModes:'normal'})+')');
u.run('applyLessonPreset('+JSON.stringify(savedPreset.id)+')');
assert.equal(u.run('getTeacherData().allPlayBlocked'),true);
assert.equal(u.run('getTeacherData().assignment.required'),true);assert.equal(u.run('getTeacherData().activePresetId'),savedPreset.id);
assert.equal(u.run('getTeacherData().settings.allowedModes'),'normal,endless,review,practice,dungeon');
u.run('setAllPlayRestriction(false)');u.run('pauseAssignment()');u.run('publishAssignment('+JSON.stringify(savedSet.id)+',false)');
assert.equal(u.run('getTeacherData().assignment.required'),false);
console.log('PASS: student preview with actual restrictions, preset persistence, apply, separate publication');

// Only the explicitly applied preset is marked active; manual changes invalidate the match.
assert.equal(u.run('getTeacherData().activePresetId'),'');
u.run('applyLessonPreset('+JSON.stringify(savedPreset.id)+')');
const alternate={...timeSettings,timePolicy:'free',allowedModes:'normal'};
upgraded.sheets.LessonPresets.rows.push(['preset-second','別の授業','',false,JSON.stringify(alternate)]);
assert.equal(u.run('getTeacherData().activePresetId'),savedPreset.id);
u.run('applyLessonPreset("preset-second")');
assert.equal(u.run('getTeacherData().activePresetId'),'preset-second');
assert.equal(u.run('getTeacherData().assignment'),null);
u.run('saveSettings('+JSON.stringify({...alternate,seconds:25})+')');
assert.equal(u.run('getTeacherData().activePresetId'),'');
console.log('PASS: saved vs active preset, switching and manual edits');
