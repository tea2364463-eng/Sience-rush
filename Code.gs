/** Sience Rush — GAS backend. Functions ending in _ are not callable from clients. */
const HEADERS = {
  Questions: ['id','revision','grade','unit','difficulty','question','answer','aliases','explanation','active'],
  Teachers: ['email'],
  Students: ['email','name','class'],
  Results: ['batchId','receivedAt','email','mode','sessionId','eventsJson'],
  Settings: ['key','value'],
  QuestionImages: ['id','revision','part1','part2','part3','part4','part5','part6'],
  Assignments: ['id','title','questionIds','active','required'],
  QuestionChoices: ['id','revision','choiceId','text','correct'],
  PlayRestrictions: ['email','blocked'],
  SessionLogs: ['key','email','sessionId','mode','startedAt','endedAt','receivedAt','assignmentId','assignmentTitle','base','reason'],
  LessonPresets: ['id','title','assignmentId','required','settingsJson'],
  Homework: ['id','title','sourceSetId','classesJson','periodsJson','target','questionRevisionsJson','publishedAt'],
  HomeworkProgress: ['key','status','updatedAt'],
  HomeworkTranslations: ['homeworkId','questionVersions',...Array.from({length:20},(_,i)=>'text'+(i+1))]
};
const DEFAULTS = {seconds:30, count:10, decreaseEvery:5, decreaseBy:2, minimum:8,timePolicy:'free',minStart:5,maxStart:120,allowedModes:'normal,endless,review,practice,dungeon'};
function doGet() {
  const page = HtmlService.createTemplateFromFile('Index');
  page.core = HtmlService.createHtmlOutputFromFile('Core').getContent();
  page.bossArt = HtmlService.createHtmlOutputFromFile('BossArt').getContent();
  page.homeworkUI = HtmlService.createHtmlOutputFromFile('HomeworkUI').getContent();
  return page.evaluate().setTitle('Sience Rush | 理科用語演習').addMetaTag('viewport','width=device-width, initial-scale=1');
}
/** Select setup in the GAS editor and run as the deploying school administrator. */
function setup() {
  const active=email_();
  const effective=String(Session.getEffectiveUser().getEmail()||'').trim().toLowerCase();
  const owner=PropertiesService.getScriptProperties().getProperty('OWNER_EMAIL');
  if(!active||!effective||active!==effective||(owner&&active!==owner)){
    throw Error('初期設定はデプロイ管理者本人のみ実行できます。');
  }
  setup_();
}
/** Initialize or migrate the database to the spreadsheet bound to this GAS project. */
function setup_() {
  const p=PropertiesService.getScriptProperties();
  const email=email_();
  if(!email)throw Error('学校アカウントでスクリプトエディタから実行してください。');
  const db=SpreadsheetApp.getActiveSpreadsheet();
  if(!db)throw Error('紐付け先のスプレッドシートを取得できません。スプレッドシートの「拡張機能 → Apps Script」から開き、エディタで setup を実行してください。');
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    const owner=p.getProperty('OWNER_EMAIL');
    if(owner&&owner!==email)throw Error('初期設定は管理者本人のみ実行できます。');
    const oldId=p.getProperty('DB_ID'),targetId=db.getId();
    if(oldId===targetId){
      Object.keys(HEADERS).filter(name=>!['QuestionImages','Assignments','QuestionChoices','PlayRestrictions','SessionLogs','LessonPresets','Homework','HomeworkProgress','HomeworkTranslations'].includes(name)).forEach(name=>readSetupSheet_(db,name,true));
      ensureImageSheet_(db);ensureAssignmentSheet_(db);ensureChoiceSheet_(db);ensurePlayRestrictionSheet_(db);ensureOptionalSheet_(db,'SessionLogs');ensureOptionalSheet_(db,'LessonPresets');
      console.log('設定済み。管理用スプレッドシート: '+db.getUrl());
      return;
    }
    const old=oldId?SpreadsheetApp.openById(oldId):null;
    const initial=old?null:{
      Questions:seedQuestions_().map((q,i)=>['Q'+String(i+1).padStart(3,'0'),1,...q,true]),
      Teachers:[[email]],Students:[],Results:[],Settings:Object.entries(DEFAULTS),QuestionImages:[],Assignments:[],QuestionChoices:[],PlayRestrictions:[],SessionLogs:[],LessonPresets:[],Homework:[],HomeworkProgress:[],HomeworkTranslations:[]
    };
    // Preflight every destination before writing. Never overwrite existing data.
    const plans=Object.keys(HEADERS).map(name=>{
      let source=old?readSetupSheet_(old,name,!['QuestionImages','Assignments','QuestionChoices','PlayRestrictions','SessionLogs','LessonPresets','Homework','HomeworkProgress','HomeworkTranslations'].includes(name)):[HEADERS[name],...initial[name]];
      if(!source.length)source=[HEADERS[name]];
      const existing=readSetupSheet_(db,name,false);
      if(existing.length>source.length||existing.some((row,i)=>!sameSetupRow_(row,source[i]))){
        throw Error('移行先の「'+name+'」シートに異なるデータがあります。既存データを保護するため初期設定を中止しました。');
      }
      return {name,source,existing};
    });
    plans.forEach(({name,source,existing})=>{
      const sheet=db.getSheetByName(name)||db.insertSheet(name);
      const width=HEADERS[name].length;
      if(sheet.getMaxRows()<source.length)sheet.insertRowsAfter(sheet.getMaxRows(),source.length-sheet.getMaxRows());
      if(sheet.getMaxColumns()<width)sheet.insertColumnsAfter(sheet.getMaxColumns(),width-sheet.getMaxColumns());
      // Append only missing rows; a partially completed migration can be safely retried.
      for(let offset=existing.length;offset<source.length;offset+=500){
        const rows=source.slice(offset,offset+500).map(row=>row.map(cell_));
        sheet.getRange(offset+1,1,rows.length,width).setValues(rows);
      }
      sheet.getRange(1,1,1,width).setFontWeight('bold');sheet.setFrozenRows(1);
    });
    SpreadsheetApp.flush();
    plans.forEach(({name,source})=>{
      const actual=readSetupSheet_(db,name,true);
      if(actual.length!==source.length||actual.some((row,i)=>!sameSetupRow_(row,source[i])))throw Error('移行先の「'+name+'」の検証に失敗しました。元のデータベースは変更していません。');
    });
    const properties={DB_ID:targetId,OWNER_EMAIL:owner||email,SCHOOL_DOMAIN:p.getProperty('SCHOOL_DOMAIN')||email.split('@')[1]};
    if(oldId)properties.PREVIOUS_DB_ID=oldId;
    p.setProperties(properties);
    console.log('管理用スプレッドシート: '+db.getUrl());
    if(oldId)console.log('既存データをコピーしました。旧スプレッドシートはバックアップとして保持しています。');
  }finally{lock.releaseLock();}
}
function sameSetupRow_(a,b){
  return !!b&&a.length===b.length&&a.every((v,i)=>v instanceof Date&&b[i] instanceof Date?v.getTime()===b[i].getTime():v===b[i]);
}
function readSetupSheet_(db,name,required){
  const sheet=db.getSheetByName(name),width=HEADERS[name].length;
  if(!sheet||sheet.getLastRow()===0){
    if(required)throw Error('管理データの「'+name+'」シートが見つからないか、空です。');
    return [];
  }
  if(sheet.getLastColumn()>width||sheet.getMaxColumns()<width)throw Error('「'+name+'」シートの列構成が異なります。');
  const data=sheet.getRange(1,1,sheet.getLastRow(),width).getValues();
  if(!sameSetupRow_(data[0],HEADERS[name]))throw Error('「'+name+'」シートのヘッダーが異なります。既存データは変更していません。');
  return data;
}
function email_(){return String(Session.getActiveUser().getEmail()||'').trim().toLowerCase();}
function db_(){
  const id=PropertiesService.getScriptProperties().getProperty('DB_ID');
  if(!id) throw Error('管理者による初期設定が必要です。');
  return SpreadsheetApp.openById(id);
}
function rows_(db,name){
  const s=db.getSheetByName(name);
  if(!s) throw Error('管理シートが見つかりません: '+name);
  const n=s.getLastRow()-1;
  return n>0?s.getRange(2,1,n,HEADERS[name].length).getValues():[];
}
function identity_(db,requireTeacher){
  const email=email_();
  const p=PropertiesService.getScriptProperties();
  const domain=p.getProperty('SCHOOL_DOMAIN');
  if(!/^[^\s@]+@[^\s@]+$/.test(email) || !domain || email.split('@')[1]!==domain) throw Error('学校アカウントを確認できません。学校アカウントでアクセスしてください。');
  const teacher=email===p.getProperty('OWNER_EMAIL') || rows_(db,'Teachers').some(r=>String(r[0]).trim().toLowerCase()===email);
  if(requireTeacher&&!teacher) throw Error('教員専用機能です。');
  return {email,teacher};
}
function ensureOptionalSheet_(db,name){
  const width=HEADERS[name].length,s=db.getSheetByName(name)||db.insertSheet(name);
  if(s.getLastRow()===0){if(s.getMaxColumns()<width)s.insertColumnsAfter(s.getMaxColumns(),width-s.getMaxColumns());const h=s.getRange(1,1,1,width);h.setValues([HEADERS[name]]);h.setFontWeight('bold');s.setFrozenRows(1);}
  else if(s.getLastColumn()>width||s.getMaxColumns()<width||!sameSetupRow_(s.getRange(1,1,1,width).getValues()[0],HEADERS[name]))throw Error(name+' の列構成が異なります。');
  return s;
}
function optionalRows_(db,name){return db.getSheetByName(name)?rows_(db,name):[];}
function playRestrictions_(db){
  const sheet=db.getSheetByName('PlayRestrictions'),map=new Map();
  if(sheet&&sheet.getLastRow()>1)for(const r of rows_(db,'PlayRestrictions')){
    const email=String(r[0]).trim().toLowerCase();if(email)map.set(email,r[1]===true||String(r[1]).toUpperCase()==='TRUE');
  }
  return map;
}
// Keep the stored class keys so previous teacher choices are not lost.
const ALL_PLAY_KEY='__all__', MISSION_PLAY_KEY='__select_mission__', CLASS_PLAY_PREFIX='__class_mission__:', CLASS_ALLOW_PREFIX='__all_play_except__:';
function classPlayKey_(className){
  const label=String(className||'').normalize('NFKC').trim().replace(/\s+/g,'').replace(/^(\d+)組$/,'$1');
  return label?CLASS_PLAY_PREFIX+encodeURIComponent(label.toLowerCase()).toLowerCase():'';
}
function classAllowKey_(classKey){return CLASS_ALLOW_PREFIX+classKey.slice(CLASS_PLAY_PREFIX.length);}
function classPlayControls_(db,restrictions,roster){
  const controls=new Map(),allBlocked=restrictions.get(ALL_PLAY_KEY)===true;
  for(const row of (roster??rows_(db,'Students'))){
    if(!String(row[0]).trim())continue;
    const label=String(row[2]||'').trim(),key=classPlayKey_(label);
    if(key&&!controls.has(key))controls.set(key,{key,label,blocked:restrictions.get(key)===true,excepted:allBlocked&&restrictions.get(classAllowKey_(key))===true,registered:true});
  }
  for(const [stored,value] of restrictions){
    if(!value)continue;
    const allow=stored.startsWith(CLASS_ALLOW_PREFIX);
    if(allow&&!allBlocked||!allow&&!stored.startsWith(CLASS_PLAY_PREFIX))continue;
    const key=allow?CLASS_PLAY_PREFIX+stored.slice(CLASS_ALLOW_PREFIX.length):stored;
    if(controls.has(key))continue;
    let label;try{label=decodeURIComponent(key.slice(CLASS_PLAY_PREFIX.length));}catch(_){continue;}
    if(label)controls.set(key,{key,label:label+'（名簿外）',blocked:restrictions.get(key)===true,excepted:allBlocked&&restrictions.get(classAllowKey_(key))===true,registered:false});
  }
  return [...controls.values()].sort((a,b)=>a.label.localeCompare(b.label,'ja',{numeric:true}));
}
function setClassPlayRestriction(key,blocked,duringGlobal=false){
  const db=db_();identity_(db,true);
  if(typeof key!=='string'||!key.startsWith(CLASS_PLAY_PREFIX)||typeof blocked!=='boolean'||typeof duringGlobal!=='boolean')throw Error('学級と利用制限を確認してください。');
  return withLock_(()=>{
    identity_(db,true);
    const roster=rows_(db,'Students'),flags=playRestrictions_(db),allPlayBlocked=flags.get(ALL_PLAY_KEY)===true;
    if(allPlayBlocked!==duringGlobal)throw Error('全体の禁止設定が変わりました。教員画面を再読み込みしてください。');
    const stored=duringGlobal?classAllowKey_(key):key,value=duringGlobal?!blocked:blocked;
    const registered=roster.some(r=>String(r[0]).trim()&&classPlayKey_(r[2])===key);
    if(!registered&&!(flags.get(stored)===true&&!value))throw Error('名簿の学級を選んでください。');
    savePlayFlag_(db,stored,value);
    flags.set(stored,value);
    return {allPlayBlocked,classPlayControls:classPlayControls_(db,flags,roster)};
  });
}
function playBlocked_(db,user,restrictions,student){
  if(user.teacher)return false;
  const flags=restrictions??playRestrictions_(db);
  if(flags.get(user.email)===true)return true;
  const allBlocked=flags.get(ALL_PLAY_KEY)===true, prefix=allBlocked?CLASS_ALLOW_PREFIX:CLASS_PLAY_PREFIX;
  if(!Array.from(flags).some(([key,active])=>active&&key.startsWith(prefix)))return allBlocked;
  if(student===undefined)student=rows_(db,'Students').find(r=>String(r[0]).trim().toLowerCase()===user.email);
  const key=classPlayKey_(student?.[2]);
  return allBlocked?(!key||flags.get(classAllowKey_(key))!==true):!!key&&flags.get(key)===true;
}
function ensurePlayRestrictionSheet_(db){
  const name='PlayRestrictions',width=HEADERS[name].length,s=db.getSheetByName(name)||db.insertSheet(name);
  if(s.getLastRow()===0){
    if(s.getMaxColumns()<width)s.insertColumnsAfter(s.getMaxColumns(),width-s.getMaxColumns());
    const header=s.getRange(1,1,1,width);header.setValues([HEADERS[name]]);header.setFontWeight('bold');s.setFrozenRows(1);
  }else readSetupSheet_(db,name,true);
  return s;
}
// Small authorization check: never sends other students' restrictions or question data.
function getPlayAccess(includeSettings){
  const db=db_(),user=identity_(db,false),restrictions=user.teacher?new Map():playRestrictions_(db);
  const blocked=playBlocked_(db,user,restrictions),missionBlocked=restrictions.get(MISSION_PLAY_KEY)===true;
  return includeSettings===true&&!blocked&&!missionBlocked?{blocked,missionBlocked,settings:settings_(db),assignmentKey:assignmentKey_(assignments_(db).find(a=>a.active))}:{blocked,missionBlocked};
}
function savePlayFlag_(db,key,blocked){
  const sheet=ensurePlayRestrictionSheet_(db),rows=rows_(db,'PlayRestrictions');
  const matches=rows.map((r,i)=>String(r[0]).trim().toLowerCase()===key?i:-1).filter(i=>i>=0);
  if(!matches.length)sheet.appendRow([cell_(key),blocked]);else for(const i of matches)sheet.getRange(i+2,2).setValue(blocked);
}
function setAllPlayRestriction(blocked,applyToEveryClass=false){
  const db=db_();identity_(db,true);
  if(typeof blocked!=='boolean'||typeof applyToEveryClass!=='boolean')throw Error('利用制限を確認してください。');
  return withLock_(()=>{
    const flags=playRestrictions_(db),wasBlocked=flags.get(ALL_PLAY_KEY)===true;
    // The bulk class controls explicitly reset exemptions, even if the global flag is unchanged.
    for(const [key,active] of flags){
      if(!active)continue;
      const resetException=key.startsWith(CLASS_ALLOW_PREFIX)&&(wasBlocked!==blocked||applyToEveryClass);
      const resetClass=key.startsWith(CLASS_PLAY_PREFIX)&&applyToEveryClass&&!blocked;
      if(resetException||resetClass){savePlayFlag_(db,key,false);flags.set(key,false);}
    }
    savePlayFlag_(db,ALL_PLAY_KEY,blocked);
    flags.set(ALL_PLAY_KEY,blocked);
    return {blocked,classPlayControls:classPlayControls_(db,flags)};
  });
}
function setMissionPlayRestriction(blocked){
  const db=db_();identity_(db,true);
  if(typeof blocked!=='boolean')throw Error('利用制限を確認してください。');
  return withLock_(()=>{savePlayFlag_(db,MISSION_PLAY_KEY,blocked);return {blocked};});
}
function setPlayRestriction(email,blocked){
  const db=db_();identity_(db,true);
  email=plain_(String(email||'').trim().toLowerCase(),254,true);
  const p=PropertiesService.getScriptProperties();
  if(!/^[^\s@]+@[^\s@]+$/.test(email)||email.split('@')[1]!==p.getProperty('SCHOOL_DOMAIN')||typeof blocked!=='boolean')throw Error('学校メールアドレスと利用制限を確認してください。');
  return withLock_(()=>{
    if(email===p.getProperty('OWNER_EMAIL')||rows_(db,'Teachers').some(r=>String(r[0]).trim().toLowerCase()===email))throw Error('教員アカウントはプレイ制限の対象外です。');
    savePlayFlag_(db,email,blocked);
    return {email,blocked};
  });
}
function getBootstrap(){
  const db=db_(), user=identity_(db,false),restrictions=user.teacher?new Map():playRestrictions_(db);
  const playBlocked=playBlocked_(db,user,restrictions),missionBlocked=restrictions.get(MISSION_PLAY_KEY)===true;
  if(playBlocked||missionBlocked)return {user,questions:[],assignment:null,settings:settings_(db),playBlocked,missionBlocked};
  let questions=activeQuestions_(db);const assignment=activeAssignment_(db,questions);
  if(assignment?.required&&!user.teacher){const ids=new Set(assignment.questionIds);questions=questions.filter(q=>ids.has(q.id));}
  return {user,questions,assignment,settings:settings_(db),playBlocked:false,missionBlocked:false};
}
function getStudentPreview(email){
  const db=db_();identity_(db,true);email=String(email||'').trim().toLowerCase();
  const student=email?rows_(db,'Students').find(r=>String(r[0]).trim().toLowerCase()===email):null;
  if(email&&!student)throw Error('名簿の生徒を選択してください。');
  const restrictions=playRestrictions_(db),playBlocked=playBlocked_(db,{email,teacher:false},restrictions,student);
  const missionBlocked=restrictions.get(MISSION_PLAY_KEY)===true;
  let questions=playBlocked||missionBlocked?[]:activeQuestions_(db),assignment=playBlocked||missionBlocked?null:activeAssignment_(db,questions);
  if(assignment?.required){const ids=new Set(assignment.questionIds);questions=questions.filter(q=>ids.has(q.id));}
  return {questions,assignment,settings:settings_(db),playBlocked:!!playBlocked,missionBlocked,previewName:student?String(student[1]):'標準の生徒'};
}
function question_(r){
  return {id:String(r[0]),revision:Number(r[1]),grade:Number(r[2]),unit:String(r[3]),difficulty:Number(r[4]),question:String(r[5]),answer:String(r[6]),aliases:String(r[7]||'').split('|').map(x=>x.trim()).filter(Boolean),explanation:String(r[8]||''),active:r[9]===true||String(r[9]).toUpperCase()==='TRUE'};
}
function choiceImageId_(id,choiceId){return id+'#choice#'+choiceId;}
function ensureChoiceSheet_(db){
  const name='QuestionChoices',width=HEADERS[name].length,s=db.getSheetByName(name)||db.insertSheet(name);
  if(s.getLastRow()===0){
    if(s.getMaxColumns()<width)s.insertColumnsAfter(s.getMaxColumns(),width-s.getMaxColumns());
    s.getRange(1,1,1,width).setValues([HEADERS[name]]).setFontWeight('bold');s.setFrozenRows(1);
  }else readSetupSheet_(db,name,true);
  return s;
}
function choiceIndex_(db){
  const map=new Map(),s=db.getSheetByName('QuestionChoices');
  if(s&&s.getLastRow()>1)for(const r of s.getRange(2,1,s.getLastRow()-1,5).getValues()){
    const key=imageKey_(r[0],r[1]);if(!map.has(key))map.set(key,[]);
    map.get(key).push({id:String(r[2]),text:String(r[3]||''),correct:r[4]===true||String(r[4]).toUpperCase()==='TRUE'});
  }
  return map;
}
function questions_(db){
  const choices=choiceIndex_(db);
  return rows_(db,'Questions').map(question_).filter(q=>q.id&&q.question&&q.answer).map(q=>({...q,choices:choices.get(imageKey_(q.id,q.revision))||[]}));
}
function validateChoices_(choices){
  if(!Array.isArray(choices)||choices.length===1||choices.length>4)throw Error('選択肢は2〜4個にしてください。');
  const list=choices.map((c,i)=>{
    const text=plain_(c?.text||'',100,false),imageData=validateImage_(c?.imageData||'');
    if(!text&&!imageData)throw Error('選択肢には文字または画像を登録してください。');
    return {id:'C'+(i+1),text,imageData,correct:c.correct===true};
  });
  if(list.length&&list.filter(c=>c.correct).length!==1)throw Error('正解の選択肢を1つ指定してください。');
  return list;
}
function putChoices_(db,id,revision,list){
  const existing=db.getSheetByName('QuestionChoices');if(!existing&&!list.length)return;
  const s=ensureChoiceSheet_(db);
  if(s.getLastRow()>1){const rows=s.getRange(2,1,s.getLastRow()-1,3).getValues();for(let i=rows.length-1;i>=0;i--)if(String(rows[i][0])===id&&Number(rows[i][1])===revision)s.deleteRow(i+2);}
  for(const c of list){
    putImage_(db,choiceImageId_(id,c.id),revision,c.imageData);
    s.appendRow([id,revision,c.id,cell_(c.text),c.correct]);
  }
}
// Separate image data keeps the question bank, results and dashboard lightweight.
const IMAGE_MAX=240000, IMAGE_CHUNK=40000;
function imageKey_(id,revision){return String(id)+':'+Number(revision);}
function ensureImageSheet_(db){
  const name='QuestionImages',width=HEADERS[name].length;
  const s=db.getSheetByName(name)||db.insertSheet(name);
  if(s.getLastRow()===0){
    if(s.getMaxColumns()<width)s.insertColumnsAfter(s.getMaxColumns(),width-s.getMaxColumns());
    s.getRange(1,1,1,width).setValues([HEADERS[name]]).setFontWeight('bold');s.setFrozenRows(1);
  }else{
    if(s.getLastColumn()>width||s.getMaxColumns()<width||!sameSetupRow_(s.getRange(1,1,1,width).getValues()[0],HEADERS[name]))throw Error('QuestionImages の列構成が異なります。');
  }
  return s;
}
function imageIndex_(db){
  const s=db.getSheetByName('QuestionImages'),map=new Map();
  if(s&&s.getLastRow()>1)s.getRange(2,1,s.getLastRow()-1,2).getValues().forEach((r,i)=>map.set(imageKey_(r[0],r[1]),i+2));
  return {sheet:s,map};
}
function activeQuestions_(db){
  const keys=imageIndex_(db).map;
  return questions_(db).filter(q=>q.active).map(q=>({...q,hasImage:keys.has(imageKey_(q.id,q.revision)),choices:q.choices.map(c=>({...c,hasImage:keys.has(imageKey_(choiceImageId_(q.id,c.id),q.revision))}))}));
}
function validateImage_(data){
  if(data==='')return '';
  if(typeof data!=='string'||data.length>IMAGE_MAX||!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data))throw Error('画像形式または容量が不正です。PNG・JPEG・WebPのみ登録できます。');
  const [prefix,b64]=data.split(',');
  if(b64.length%4||!(prefix.includes('png')?b64.startsWith('iVBORw0KGgo'):prefix.includes('jpeg')?b64.startsWith('/9j/'):b64.startsWith('UklGR')))throw Error('画像データが不正です。');
  return data;
}
function readImage_(index,id,revision){
  const row=index.map.get(imageKey_(id,revision));
  return row?index.sheet.getRange(row,3,1,6).getValues()[0].join(''):'';
}
function putImage_(db,id,revision,data){
  if(!data){const index=imageIndex_(db),row=index.map.get(imageKey_(id,revision));if(row)index.sheet.deleteRow(row);return;}
  const sheet=ensureImageSheet_(db),index=imageIndex_(db);
  const parts=Array.from({length:6},(_,i)=>data.slice(i*IMAGE_CHUNK,(i+1)*IMAGE_CHUNK));
  // A retry after an interrupted write replaces only the orphan for this revision.
  const row=index.map.get(imageKey_(id,revision));
  const values=[id,revision,...parts.map(cell_)];
  if(row)sheet.getRange(row,1,1,8).setValues([values]);else sheet.appendRow(values);
}
function getQuestionImages(request){
  const db=db_(),user=identity_(db,false);
  if(playBlocked_(db,user))throw Error('教員によりプレイが制限されています。');
  if(!Array.isArray(request)||request.length>12)throw Error('画像の取得件数が不正です。');
  const allowed=new Set(),index=imageIndex_(db),result={};
  for(const q of questions_(db)){allowed.add(imageKey_(q.id,q.revision));for(const c of q.choices)allowed.add(imageKey_(choiceImageId_(q.id,c.id),q.revision));}
  for(const item of request){
    const key=imageKey_(item?.id,item?.revision);
    if(!allowed.has(key))throw Error('問題が見つかりません。');
    const data=readImage_(index,item.id,item.revision);
    if(data)result[key]=validateImage_(data);
  }
  return result;
}
function ensureAssignmentSheet_(db){
  const name='Assignments',width=HEADERS[name].length,s=db.getSheetByName(name)||db.insertSheet(name);
  if(s.getLastRow()===0){
    if(s.getMaxColumns()<width)s.insertColumnsAfter(s.getMaxColumns(),width-s.getMaxColumns());
    s.getRange(1,1,1,width).setValues([HEADERS[name]]).setFontWeight('bold');s.setFrozenRows(1);
  }else readSetupSheet_(db,name,true);
  return s;
}
function assignments_(db){
  const sheet=db.getSheetByName('Assignments');if(!sheet||sheet.getLastRow()<2)return [];
  return rows_(db,'Assignments').map(r=>{
    let ids=[];try{ids=JSON.parse(String(r[2]));}catch(e){throw Error('Assignments シートの問題IDが不正です。');}
    if(!Array.isArray(ids))throw Error('Assignments シートの問題IDが不正です。');
    return {id:String(r[0]),title:String(r[1]),questionIds:ids.map(String),active:r[3]===true||String(r[3]).toUpperCase()==='TRUE',required:r[4]===true||String(r[4]).toUpperCase()==='TRUE'};
  });
}
function assignmentKey_(a){return a?JSON.stringify([a.id,a.title,a.required,a.questionIds]):'';}
function activeAssignment_(db,questions){
  const a=assignments_(db).find(s=>s.active);if(!a)return null;
  const current=new Set(questions.map(q=>q.id));return {...a,assignmentKey:assignmentKey_(a),questionIds:a.questionIds.filter(id=>current.has(id)),originalCount:a.questionIds.length};
}
function saveAssignment(input){
  const db=db_();identity_(db,true);
  const title=plain_(input.title,100,true),policy=String(input.policy||'draft');
  if(!['draft','optional','required'].includes(policy)||!Array.isArray(input.questionIds)||!input.questionIds.length||input.questionIds.length>100)throw Error('セット名・公開方法・問題数（1〜100問）を確認してください。');
  const ids=[...new Set(input.questionIds.map(x=>plain_(x,80,true)))];
  return withLock_(()=>{
    const available=new Set(questions_(db).filter(q=>q.active).map(q=>q.id));
    if(ids.some(id=>!available.has(id)))throw Error('非公開・削除済みの問題が含まれています。再読み込みしてください。');
    const s=ensureAssignmentSheet_(db),all=assignments_(db),id=input.id?plain_(input.id,80,true):Utilities.getUuid();
    const idx=all.findIndex(a=>a.id===id);if(input.id&&idx<0)throw Error('指定セットが見つかりません。');
    if(idx<0&&all.length>=100)throw Error('セットは100件まで登録できます。');
    const value={id,title,questionIds:ids,active:policy!=='draft',required:policy==='required'};
    if(value.active)all.forEach(a=>a.active=false);
    if(idx<0)all.push(value);else all[idx]=value;
    s.getRange(2,1,all.length,5).setValues(all.map(a=>[cell_(a.id),cell_(a.title),JSON.stringify(a.questionIds),a.active,a.required]));
    return value;
  });
}
function pauseAssignment(){
  const db=db_();identity_(db,true);
  return withLock_(()=>{const s=db.getSheetByName('Assignments'),all=assignments_(db);if(s&&all.length)s.getRange(2,4,all.length,1).setValues(all.map(()=>[false]));return true;});
}
function publishAssignment_(db,id,required){
  const all=assignments_(db),selected=id?all.find(a=>a.id===id):null;
  if(id&&!selected)throw Error('指定セットが見つかりません。');
  if(selected){
    const available=new Set(questions_(db).filter(q=>q.active).map(q=>q.id));
    if(!selected.questionIds.length||selected.questionIds.some(q=>!available.has(q)))throw Error('非公開の問題が含まれています。セットを編集してください。');
  }
  if(all.length){const s=db.getSheetByName('Assignments');s.getRange(2,4,all.length,2).setValues(all.map(a=>[a.id===id,a.id===id?required:a.required]));}
}
function publishAssignment(id,required){const db=db_();identity_(db,true);if(typeof required!=='boolean')throw Error('公開方法を確認してください。');return withLock_(()=>{publishAssignment_(db,plain_(id,80,true),required);return true;});}
function lessonPresets_(db){return optionalRows_(db,'LessonPresets').map(r=>({id:String(r[0]),title:String(r[1]),assignmentId:String(r[2]||''),required:r[3]===true||String(r[3]).toUpperCase()==='TRUE',settings:validateSettings_(JSON.parse(String(r[4])))}));}
function saveLessonPreset(title){
  const db=db_();identity_(db,true);title=plain_(title,100,true);
  return withLock_(()=>{const list=lessonPresets_(db);if(list.length>=100)throw Error('プリセットは100件までです。');if(list.some(p=>p.title===title))throw Error('同じ名前のプリセットがあります。別名を指定してください。');
    const a=assignments_(db).find(x=>x.active),settings=settings_(db),id=Utilities.getUuid(),s=ensureOptionalSheet_(db,'LessonPresets');
    s.appendRow([id,cell_(title),a?.id||'',!!a?.required,JSON.stringify(settings)]);return {id};});
}
function applyLessonPreset(id){
  const db=db_();identity_(db,true);id=plain_(id,80,true);
  return withLock_(()=>{const preset=lessonPresets_(db).find(p=>p.id===id);if(!preset)throw Error('プリセットが見つかりません。');
    const settings=validateSettings_(preset.settings);publishAssignment_(db,preset.assignmentId,preset.required);writeSettings_(db,settings);PropertiesService.getScriptProperties().setProperties({ACTIVE_LESSON_PRESET_ID:preset.id});return true;});
}
function activeLessonPreset_(presets,assignment,settings){
  const id=PropertiesService.getScriptProperties().getProperty('ACTIVE_LESSON_PRESET_ID')||'';
  const p=presets.find(p=>p.id===id);
  if(!p||p.assignmentId!==(assignment?.id||'')||(p.assignmentId&&p.required!==!!assignment?.required))return '';
  return Object.keys(settings).every(k=>p.settings[k]===settings[k])?p.id:'';
}
function settings_(db){
  const s=Object.assign({},DEFAULTS);
  rows_(db,'Settings').forEach(r=>{if(!Object.prototype.hasOwnProperty.call(s,r[0]))return;if(r[0]==='timePolicy'||r[0]==='allowedModes')s[r[0]]=String(r[1]??'');else if(String(r[1]).trim()!==''&&Number.isFinite(Number(r[1])))s[r[0]]=Number(r[1]);});
  return validateSettings_(s);
}
function validateSettings_(s){
  const range={seconds:[5,120],count:[1,100],decreaseEvery:[1,50],decreaseBy:[1,30],minimum:[3,120],minStart:[5,120],maxStart:[5,120]};
  const out={};
  Object.keys(range).forEach(k=>{
    const raw=(k==='minStart'||k==='maxStart')?(s[k]??DEFAULTS[k]):s[k];
    const n=Number(raw); if(!Number.isInteger(n)||n<range[k][0]||n>range[k][1]) throw Error('設定値が範囲外です: '+k);
    out[k]=n;
  });
  out.timePolicy=s.timePolicy??DEFAULTS.timePolicy;
  const modeList=String(s.allowedModes??DEFAULTS.allowedModes).split(',').map(v=>v.trim()).filter(Boolean),allModes=DEFAULTS.allowedModes.split(',');
  if(modeList.some(mode=>!allModes.includes(mode)))throw Error('演習モードの設定が不正です。');
  out.allowedModes=allModes.filter(mode=>modeList.includes(mode)).join(',');
  if(!['free','fixed','range'].includes(out.timePolicy))throw Error('制限時間の設定方式が不正です。');
  if(out.minStart>out.maxStart)throw Error('開始時間の下限は上限以下にしてください。');
  if(out.timePolicy==='range'&&(out.seconds<out.minStart||out.seconds>out.maxStart))throw Error('開始秒数は指定範囲内にしてください。');
  if(out.minimum>out.seconds) throw Error('最短時間は開始時間以下にしてください。');
  return out;
}
function normalize_(s){
  return String(s||'').normalize('NFKC').trim().replace(/\s+/g,'').replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
}
function matches_(q,s){if(q.choices?.length)return q.choices.some(c=>c.id===s&&c.correct);const v=normalize_(s);return !!v&&[q.answer,...q.aliases].some(a=>normalize_(a)===v);}
function plain_(s,max,required){
  if(typeof s!=='string') throw Error('文字列を指定してください。');
  s=s.trim();if((required&&!s)||s.length>max)throw Error('入力が空、または長すぎます。');
  return s;
}
/** Escape spreadsheet formulas while preserving displayed text. */
function cell_(s){return typeof s==='string'&&/^[=+\-@']/.test(s)?"'"+s:s;}
function withLock_(fn){const lock=LockService.getScriptLock();lock.waitLock(20000);try{return fn();}finally{lock.releaseLock();}}
function getTeacherData(){
  const db=db_(); identity_(db,true);
  const questions=activeQuestions_(db),restrictions=playRestrictions_(db),presets=lessonPresets_(db),assignment=activeAssignment_(db,questions),settings=settings_(db),roster=rows_(db,'Students');return {questions,presets,classPlayControls:classPlayControls_(db,restrictions,roster),activePresetId:activeLessonPreset_(presets,assignment,settings),allPlayBlocked:restrictions.get(ALL_PLAY_KEY)===true,missionBlocked:restrictions.get(MISSION_PLAY_KEY)===true,assignment,assignments:assignments_(db),settings,students:roster.filter(r=>String(r[0]).trim()).map(r=>({email:String(r[0]).trim().toLowerCase(),name:String(r[1]),className:String(r[2]),playBlocked:restrictions.get(String(r[0]).trim().toLowerCase())===true}))};
}
/** Edits create new revision, retaining original version for already running exercises. */
function saveQuestion(input){
  const db=db_();identity_(db,true);
  const choices=validateChoices_(input.choices??[]);
  const q={grade:Number(input.grade),unit:plain_(input.unit,60,true),difficulty:Number(input.difficulty),question:plain_(input.question,600,true),answer:choices.length?(choices.find(c=>c.correct).text||'正解の画像'):plain_(input.answer,100,true),aliases:choices.length?'':plain_(input.aliases||'',500,false),explanation:plain_(input.explanation||'',600,false)};
  if(![1,2,3].includes(q.grade)||![1,2,3].includes(q.difficulty))throw Error('学年・難易度は1〜3です。');
  if(q.aliases.split('|').some(a=>a.length>100))throw Error('別解は1件100文字以下にしてください。');
  const suppliedImage=Object.prototype.hasOwnProperty.call(input,'imageData');
  const image=suppliedImage?validateImage_(input.imageData):null;
  return withLock_(()=>{
    const s=db.getSheetByName('Questions'), rows=rows_(db,'Questions');
    const id=input.id?plain_(input.id,80,true):Utilities.getUuid();
    let rev=1, oldIndex=-1;
    if(input.id){
      oldIndex=rows.findIndex(r=>String(r[0])===id&&question_(r).active);
      if(oldIndex<0||Number(rows[oldIndex][1])!==Number(input.revision))throw Error('他の教員が更新しました。再読み込みしてください。');
      rev=Number(rows[oldIndex][1])+1;
    }
    const data=suppliedImage?image:(oldIndex>=0?readImage_(imageIndex_(db),id,rev-1):'');
    putImage_(db,id,rev,data);
    putChoices_(db,id,rev,choices);
    s.appendRow([id,rev,q.grade,cell_(q.unit),q.difficulty,cell_(q.question),cell_(q.answer),cell_(q.aliases),cell_(q.explanation),true]);
    if(oldIndex>=0)s.getRange(oldIndex+2,10).setValue(false);
    return {id,revision:rev};
  });
}
function archiveQuestion(id,revision){
  const db=db_();identity_(db,true);
  return withLock_(()=>{
    const i=rows_(db,'Questions').findIndex(r=>String(r[0])===id&&Number(r[1])===Number(revision)&&question_(r).active);
    if(i<0)throw Error('問題は更新済みです。再読み込みしてください。');
    db.getSheetByName('Questions').getRange(i+2,10).setValue(false);
    return true;
  });
}
function writeSettings_(db,v){const sheet=db.getSheetByName('Settings'),rows=Object.entries(v);if(sheet.getMaxRows()<rows.length+1)sheet.insertRowsAfter(sheet.getMaxRows(),rows.length+1-sheet.getMaxRows());sheet.getRange(2,1,rows.length,2).setValues(rows);return v;}
function saveSettings(s){const db=db_();identity_(db,true);const v=validateSettings_(s);return withLock_(()=>writeSettings_(db,v));}
function saveStudent(input){
  const db=db_();identity_(db,true);
  const email=plain_(String(input.email||'').toLowerCase(),254,true);
  if(!/^[^\s@]+@[^\s@]+$/.test(email)||email.split('@')[1]!==PropertiesService.getScriptProperties().getProperty('SCHOOL_DOMAIN'))throw Error('学校メールアドレスを入力してください。');
  const name=plain_(input.name,100,true),className=plain_(input.className,50,true);
  return withLock_(()=>{
    const rows=rows_(db,'Students'),i=rows.findIndex(r=>String(r[0]).trim().toLowerCase()===email);
    const s=db.getSheetByName('Students'),r=[cell_(email),cell_(name),cell_(className)];
    if(i<0)s.appendRow(r);else s.getRange(i+2,1,1,3).setValues([r]);return true;
  });
}
/** 20-question batches, idempotent. Client-reported timing/attempt count are formative only. */
function saveBatch(batch){
  const db=db_(),user=identity_(db,false);
  if(user.teacher)return {saved:false,practice:true};
  const id=plain_(batch.id,100,true),session=plain_(batch.sessionId,100,true);
  if(!/^[a-zA-Z0-9-]+$/.test(id)||!/^[a-zA-Z0-9-]+$/.test(session)||!['normal','endless','review','practice','dungeon'].includes(batch.mode))throw Error('不正な記録形式です。');
  const summary=batch.summary?validateSessionSummary_(batch.summary):null;
  if(!Array.isArray(batch.events)||(!batch.events.length&&!summary)||batch.events.length>20)throw Error('記録件数が不正です。');
  const map=new Map(batch.events.length?questions_(db).map(q=>[q.id+':'+q.revision,q]):[]);
  const assignmentId=batch.assignmentId?plain_(batch.assignmentId,80,true):'';
  const events=batch.events.map(e=>{
    const q=map.get(String(e.id)+':'+Number(e.revision));if(!q)throw Error('問題の履歴が見つかりません。');
    const answer=plain_(e.answer||'',100,false);
    if(!['correct','timeout','skip','wrong'].includes(e.status))throw Error('結果が不正です。');
    const correct=e.status==='correct'&&matches_(q,answer);
    if(e.status==='correct'&&!correct)throw Error('解答が問題データと一致しません。');
    const wrong=Number(e.wrong),ms=Number(e.ms);
    if(e.status==='wrong'&&(wrong!==1||!q.choices?.some(c=>c.id===answer&&!c.correct)))throw Error('選択式の不正解記録が不正です。');
    if(!Number.isInteger(wrong)||wrong<0||wrong>1000||!Number.isFinite(ms)||ms<0||ms>180000)throw Error('記録値が不正です。');
    const result={id:q.id,revision:q.revision,grade:q.grade,unit:q.unit,question:q.question,correct,first:correct&&wrong===0,wrong,ms:Math.round(ms),status:e.status,assignmentId};
    if(e.seq!==undefined){
      const seq=Number(e.seq);if(!Number.isInteger(seq)||seq<1||seq>1000000)throw Error('出題順が不正です。');
      const display=value=>q.choices?.length?(q.choices.find(c=>c.id===value)?.text||('画像選択肢 '+value)):value;
      const wrongAnswers=Array.isArray(e.wrongAnswers)?e.wrongAnswers.slice(0,5).map(v=>display(plain_(v,100,false))):[];
      Object.assign(result,{seq,answeredAt:validLogTime_(e.answeredAt),answer:answer?display(answer):'',correctAnswer:q.choices?.length?display(q.choices.find(c=>c.correct)?.id||''):q.answer,wrongAnswers});
    }
    if(e.duration!==undefined){
      const seconds=Number(e.duration),combo=Number(e.combo),boss=Number(e.bossDefeated??0);
      if(!Number.isInteger(seconds)||(batch.mode==='practice'?seconds!==0:seconds<3||seconds>120)||!Number.isInteger(combo)||combo<0||combo>1000000||(!correct||wrong>0)&&combo!==0||!Number.isInteger(boss)||boss<0||boss>3||(boss>0&&(batch.mode!=='dungeon'||!correct)))throw Error('スコア記録が不正です。');
      const base=scoreEvent_(correct,wrong,combo,ms,seconds),bonus=[0,300,600,1000][boss];
      Object.assign(result,{score:base+bonus,combo,bossDefeated:boss,duration:seconds,clear:correct&&batch.mode==='normal'&&e.clear===true});
    }
    return result;
  });
  const json=JSON.stringify(events);if(json.length>45000)throw Error('記録が長すぎます。');
  return withLock_(()=>{
    const s=db.getSheetByName('Results'), key=user.email+'|'+id;
    const found=s.getLastRow()>1&&s.getRange(2,1,s.getLastRow()-1,1).createTextFinder(key).matchEntireCell(true).findNext();
    if(!found&&events.length)s.appendRow([cell_(key),new Date(),cell_(user.email),batch.mode,session,json]);
    if(summary){
      const logs=ensureOptionalSheet_(db,'SessionLogs'),sessionKey=user.email+'|'+session;
      const previous=logs.getLastRow()>1&&logs.getRange(2,1,logs.getLastRow()-1,1).createTextFinder(sessionKey).matchEntireCell(true).findNext();
      const row=[cell_(sessionKey),cell_(user.email),session,batch.mode,summary.startedAt??'',summary.endedAt??'',new Date(),cell_(assignmentId),cell_(summary.assignmentTitle),summary.base,summary.reason];
      if(!previous)logs.appendRow(row); // duplicate delivery leaves original terminal metadata intact
    }
    return {saved:true};
  });
}
function validLogTime_(value){const n=Number(value);return Number.isFinite(n)&&n>=Date.UTC(2020,0,1)&&n<=Date.now()+86400000?Math.round(n):null;}
function validateSessionSummary_(summary){
  let startedAt=validLogTime_(summary.startedAt),endedAt=validLogTime_(summary.endedAt);const base=Number(summary.base),reason=String(summary.reason||'');
  if(startedAt&&endedAt&&endedAt<startedAt){startedAt=null;endedAt=null;}
  if(!Number.isInteger(base)||base<0||base>120||!['complete','timeout','skip','quit','blocked'].includes(reason))throw Error('演習終了記録が不正です。');
  return {startedAt,endedAt,base,reason,assignmentTitle:plain_(summary.assignmentTitle||'',100,false)};
}
function scoreEvent_(correct,wrong,combo,ms,seconds){
  const speed=seconds>0?Math.max(0,Math.min(1,1-ms/(seconds*1000))):0;
  return correct&&seconds>0?100+(wrong===0?50:0)+Math.floor(150*speed)+25*Math.min(12,Math.max(0,combo-1)):0;
}
// Optional cross-device sync. No result-log scan on ordinary startup or during a game.
function getMyProgress(){
  const db=db_(),user=identity_(db,false);
  const profile={score:0,combo:0,endless:0,bosses:0,normalClear:false,first:false};
  if(user.teacher)return profile;
  const sessions=new Map();
  rows_(db,'Results').forEach(r=>{
    if(String(r[2])!==user.email||r[3]==='practice')return;
    const key=String(r[4]);if(!sessions.has(key))sessions.set(key,{score:0,combo:0,correct:0,bosses:0,streak:0,mode:r[3]});
    const s=sessions.get(key);let events;try{events=JSON.parse(r[5]);}catch(e){return;}if(!Array.isArray(events))return;
    events.forEach(e=>{
      s.score+=Number(e.score)||0;s.correct+=e.correct?1:0;
      s.streak=e.first?s.streak+1:0;s.combo=Math.max(s.combo,s.streak,Number(e.combo)||0);
      s.bosses=Math.max(s.bosses,Number(e.bossDefeated)||0);
      profile.first=profile.first||!!e.correct;profile.normalClear=profile.normalClear||!!e.clear;
    });
  });
  for(const s of sessions.values()){
    profile.score=Math.max(profile.score,s.score);profile.combo=Math.max(profile.combo,s.combo);profile.bosses=Math.max(profile.bosses,s.bosses);
    if(s.mode==='endless')profile.endless=Math.max(profile.endless,s.correct);
  }
  return profile;
}
function getDashboard(filter){
  const db=db_();identity_(db,true);
  const days=Number(filter?.days ?? 30);if(![7,30,90,365,0].includes(days))throw Error('期間が不正です。');
  const unit=String(filter&&filter.unit||''); const className=String(filter&&filter.className||'');const assignmentId=String(filter?.assignmentId||'');
  const restrictions=playRestrictions_(db);
  const roster=new Map(rows_(db,'Students').filter(r=>String(r[0]).trim()).map(r=>[String(r[0]).trim().toLowerCase(),{name:String(r[1]),className:String(r[2])}]));
  const students=new Map(), items=new Map(), units=new Map();
  const today=Utilities.formatDate(new Date(),'Asia/Tokyo','yyyy-MM-dd');
  const threshold=days?Date.now()-days*86400000:0;
  const blank=()=>({attempted:0,correct:0,first:0,wrong:0,ms:0});
  const add=(a,e)=>{a.attempted++;a.correct+=e.correct?1:0;a.first+=e.first?1:0;a.wrong+=Number(e.wrong)||0;a.ms+=Number(e.ms)||0;};
  const getStudent=email=>{if(!students.has(email)){const r=roster.get(email)||{};students.set(email,{email,name:r.name||'',className:r.className||'',playBlocked:restrictions.get(email)===true,...blank(),sessions:new Set(),today:0,last:'',lastAt:0,lastTimeKind:'',endless:0,endlessSessions:new Map(),scoreSessions:new Map(),score:0,bosses:0});}return students.get(email);};
  roster.forEach((r,email)=>{if(!className||r.className===className)getStudent(email);});
  rows_(db,'Results').forEach(r=>{
    const date=new Date(r[1]);if(!Number.isFinite(date.getTime())||date.getTime()<threshold)return;
    const email=String(r[2]).trim().toLowerCase();if(!email)return;if(className&&(roster.get(email)||{}).className!==className)return;
    let events;try{events=JSON.parse(r[5]);}catch(e){return;}if(!Array.isArray(events))return;
    const day=Utilities.formatDate(date,'Asia/Tokyo','yyyy-MM-dd');
    events.forEach(e=>{
      if(unit&&e.unit!==unit)return;if(assignmentId&&(assignmentId==='__free__'?!!e.assignmentId:e.assignmentId!==assignmentId))return;
      const st=getStudent(email);add(st,e);st.sessions.add(String(r[4]));st.score+=Number(e.score)||0;if(r[3]!=='practice'&&e.score!==undefined)st.scoreSessions.set(String(r[4]),(st.scoreSessions.get(String(r[4]))||0)+(Number(e.score)||0));const at=Number(e.answeredAt)||date.getTime();if(at>st.lastAt){st.lastAt=at;st.lastTimeKind=e.answeredAt?'解答':'受信';}if(r[3]==='dungeon')st.bosses=Math.max(st.bosses,Number(e.bossDefeated)||0);
      if(day===today)st.today++;if(day>st.last)st.last=day;
      if(r[3]==='endless'&&e.correct){const n=(st.endlessSessions.get(String(r[4]))||0)+1;st.endlessSessions.set(String(r[4]),n);st.endless=Math.max(st.endless,n);}
      const key=e.id+':'+e.revision;
      if(!items.has(key))items.set(key,{id:e.id,revision:e.revision,question:e.question,unit:e.unit,...blank()});
      add(items.get(key),e);
      if(!units.has(e.unit))units.set(e.unit,{unit:e.unit,...blank()});
      add(units.get(e.unit),e);
    });
  });
  const studentRows=Array.from(students.values()).map(s=>{const {sessions,endlessSessions,scoreSessions,...rest}=s;return {...rest,sessions:sessions.size,maxScore:scoreSessions.size?Math.max(...scoreSessions.values()):null};}); // Map insertion order: roster sheet order first, unregistered accounts appended.
  return {allPlayBlocked:restrictions.get(ALL_PLAY_KEY)===true,missionBlocked:restrictions.get(MISSION_PLAY_KEY)===true,classPlayControls:classPlayControls_(db,restrictions,[...roster].map(([email,entry])=>[email,entry.name,entry.className])),assignments:assignments_(db).map(a=>({id:a.id,title:a.title})),students:studentRows,items:Array.from(items.values()).sort((a,b)=>a.first/a.attempted-b.first/b.attempted||b.attempted-a.attempted),units:Array.from(units.values()),classes:[...new Set(Array.from(roster.values()).map(r=>r.className).filter(Boolean))].sort(),availableUnits:[...new Set(questions_(db).map(q=>q.unit))].sort()};
}
function studentLogData_(db,email){
  const roster=rows_(db,'Students').find(r=>String(r[0]).trim().toLowerCase()===email),names=new Map(assignments_(db).map(a=>[a.id,a.title]));
  const sessions=new Map(),get=(id,mode)=>{if(!sessions.has(id))sessions.set(id,{id,mode,startedAt:null,endedAt:null,receivedAt:0,assignmentId:'',assignmentTitle:'',base:null,reason:'unknown',events:[]});return sessions.get(id);};
  for(const r of optionalRows_(db,'SessionLogs')){if(String(r[1]).trim().toLowerCase()!==email)continue;const s=get(String(r[2]),String(r[3]));Object.assign(s,{startedAt:Number(r[4])||null,endedAt:Number(r[5])||null,receivedAt:new Date(r[6]).getTime()||0,assignmentId:String(r[7]||''),assignmentTitle:String(r[8]||''),base:Number(r[9]),reason:String(r[10]||'unknown')});}
  for(const r of rows_(db,'Results')){
    if(String(r[2]).trim().toLowerCase()!==email)continue;
    let events;try{events=JSON.parse(String(r[5]));}catch(e){continue;}if(!Array.isArray(events)||!events.length)continue;
    const s=get(String(r[4]),String(r[3])),receivedAt=new Date(r[1]).getTime()||0;
    s.receivedAt=Math.max(s.receivedAt,receivedAt);
    for(const e of events){if(!s.assignmentId)s.assignmentId=String(e.assignmentId||'');s.events.push(e);}
  }
  for(const s of sessions.values()){
    s.events.sort((a,b)=>(a.seq??999999999)-(b.seq??999999999));if(!s.assignmentTitle&&s.assignmentId)s.assignmentTitle=names.get(s.assignmentId)||'旧指定セット';
    s.time=s.startedAt||s.events.find(e=>e.answeredAt)?.answeredAt||s.receivedAt;
    s.timeKind=s.startedAt?'開始':s.events.some(e=>e.answeredAt)?'解答':'受信';s.units=[...new Set(s.events.map(e=>e.unit).filter(Boolean))];
    s.attempted=s.events.length;s.correct=s.events.filter(e=>e.correct).length;s.first=s.events.filter(e=>e.first).length;s.ms=s.events.reduce((n,e)=>n+(Number(e.ms)||0),0);
    s.score=s.mode==='practice'||(!s.events.length&&s.reason==='unknown')||s.events.some(e=>e.score===undefined)?null:s.events.reduce((n,e)=>n+(Number(e.score)||0),0);
    s.best=0;let combo=0;for(const e of s.events){combo=e.first?combo+1:0;s.best=Math.max(s.best,combo,Number(e.combo)||0);}
    s.bosses=s.events.reduce((n,e)=>Math.max(n,Number(e.bossDefeated)||0),0);
  }
  return {student:{email,name:roster?String(roster[1]):'',className:roster?String(roster[2]):''},sessions:[...sessions.values()].sort((a,b)=>b.time-a.time)};
}
function getStudentLogs(email,filter){
  const db=db_();identity_(db,true);email=plain_(String(email||'').trim().toLowerCase(),254,true);
  const {student,sessions}=studentLogData_(db,email),days=Number(filter?.days??30),mode=String(filter?.mode||''),page=Math.max(0,Math.min(100000,Math.floor(Number(filter?.page)||0))),cut=days?Date.now()-days*86400000:0;
  if(![0,7,30,90,365].includes(days)||mode&&!['normal','endless','review','practice','dungeon'].includes(mode))throw Error('履歴の絞り込みが不正です。');
  const list=sessions.filter(s=>s.time>=cut&&(!mode||s.mode===mode)),summary={sessions:list.length,attempted:0,correct:0,first:0,ms:0,highest:null,best:0,last:list[0]?.time||null};
  const daily=new Map(),units=new Map(),items=new Map(),modes={},profile={score:0,combo:0,endless:0,bosses:0,normalClear:false,first:false};
  for(const s of sessions){if(s.mode==='practice')continue;profile.score=Math.max(profile.score,s.score??0);profile.combo=Math.max(profile.combo,s.best);profile.bosses=Math.max(profile.bosses,s.bosses);if(s.mode==='endless')profile.endless=Math.max(profile.endless,s.correct);profile.first=profile.first||s.correct>0;profile.normalClear=profile.normalClear||s.events.some(e=>e.clear);}
  for(const s of list){
    summary.attempted+=s.attempted;summary.correct+=s.correct;summary.first+=s.first;summary.ms+=s.ms;summary.best=Math.max(summary.best,s.best);if(s.score!==null)summary.highest=Math.max(summary.highest??0,s.score);modes[s.mode]=(modes[s.mode]||0)+1;
    const date=Utilities.formatDate(new Date(s.time),'Asia/Tokyo','yyyy-MM-dd');if(!daily.has(date))daily.set(date,{date,attempted:0,first:0,score:null,ms:0});const d=daily.get(date);d.attempted+=s.attempted;d.first+=s.first;d.ms+=s.ms;if(s.score!==null)d.score=Math.max(d.score??0,s.score);
    for(const e of s.events){const add=(map,key,label)=>{if(!map.has(key))map.set(key,{label,attempted:0,first:0,wrong:0,ms:0});const x=map.get(key);x.attempted++;x.first+=e.first?1:0;x.wrong+=Number(e.wrong)||0;x.ms+=Number(e.ms)||0;};add(units,e.unit,e.unit);add(items,e.id+':'+e.revision,e.question);}
  }
  return {student,summary,profile,modes,daily:[...daily.values()].sort((a,b)=>a.date.localeCompare(b.date)),units:[...units.values()],weak:[...items.values()].filter(x=>x.first<x.attempted).sort((a,b)=>a.first/a.attempted-b.first/b.attempted||b.wrong-a.wrong).slice(0,20),total:list.length,page,sessions:list.slice(page*25,page*25+25).map(({events,...s})=>s)};
}
function getSessionDetails(email,id){
  const db=db_();identity_(db,true);email=plain_(String(email||'').trim().toLowerCase(),254,true);id=plain_(String(id||''),100,true);
  const s=studentLogData_(db,email).sessions.find(s=>s.id===id);if(!s)throw Error('演習履歴が見つかりません。');return s;
}
