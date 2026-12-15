/** Period-based homework is independent of lesson sets and ordinary exercise logs. */
function homeworkRoster_(db){
  const byEmail=new Map();
  for(const r of rows_(db,'Students')){
    const email=String(r[0]).trim().toLowerCase(),className=String(r[2]).trim();
    if(email&&className&&!byEmail.has(email))byEmail.set(email,{email,name:String(r[1]),className});
  }
  return byEmail;
}
function homeworkId_(v){
  const id=String(v??'');
  if(!/^[A-Za-z0-9-]{1,80}$/.test(id))throw Error('課題または期間が見つかりません。');
  return id;
}
function homeworkDate_(v){
  const s=String(v??'');
  if(!/^20\d{2}-\d\d-\d\dT\d\d:\d\d$/.test(s))throw Error('日時を日本時間で入力してください。');
  const time=Date.parse(s+':00+09:00');
  if(!Number.isFinite(time)||new Date(time+9*3600000).toISOString().slice(0,16)!==s)throw Error('存在しない日時です。');
  return time;
}
function homeworkCatalog_(db){
  return optionalRows_(db,'Homework').map((r,i)=>({r,row:i+2})).filter(x=>x.r[0]).map(({r,row})=>({row,id:String(r[0]),title:String(r[1]),sourceId:String(r[2]),classes:JSON.parse(String(r[3])),periods:JSON.parse(String(r[4])),target:r[5]===''?null:Number(r[5]),refs:JSON.parse(String(r[6])),publishedAt:Math.abs(Number(r[7])||0)>1?Math.abs(Number(r[7])):0,archived:Number(r[7])<0}));
}
function homeworkFind_(db,id){
  const a=homeworkCatalog_(db).find(x=>x.id===homeworkId_(id));
  if(!a)throw Error('課題が見つかりません。');
  return a;
}
function homeworkQuestions_(db,refs){
  const byKey=new Map(questions_(db).map(q=>[imageKey_(q.id,q.revision),q]));
  return refs.map(([id,rev])=>{
    const q=byKey.get(imageKey_(id,rev));
    if(!q)throw Error('公開時の問題の版が見つかりません。管理者に連絡してください。');
    return q;
  });
}
function homeworkDecorate_(db,questions){
  const keys=imageIndex_(db).map;
  return questions.map(q=>({...q,hasImage:keys.has(imageKey_(q.id,q.revision)),choices:q.choices.map(c=>({...c,hasImage:keys.has(imageKey_(choiceImageId_(q.id,c.id),q.revision))}))}));
}
function homeworkPublic_(a){
  return {id:a.id,title:a.title,periods:a.periods,target:a.target,total:a.refs.length};
}
function homeworkSaveDraft(input){
  const db=db_();identity_(db,true);
  const title=plain_(input.title,100,true),sourceId=homeworkId_(input.sourceId),id=input.id?homeworkId_(input.id):Utilities.getUuid();
  const validClasses=new Set(Array.from(homeworkRoster_(db).values(),p=>p.className));
  const classes=Array.isArray(input.classes)?Array.from(new Set(input.classes.map(x=>String(x).trim()))):[];
  if(!classes.length||classes.some(c=>!validClasses.has(c)))throw Error('名簿に登録されている対象クラスを選んでください。');
  const target=input.target===''||input.target==null?null:Number(input.target);
  if(target!==null&&(!Number.isInteger(target)||target<0||target>100))throw Error('目標到達率は0〜100％です。');
  if(!Array.isArray(input.periods)||!input.periods.length||input.periods.length>12)throw Error('期間を1〜12件設定してください。');
  const periods=input.periods.map((p,i)=>({id:'p'+(i+1),label:plain_(p.label,40,true),start:homeworkDate_(p.start),end:homeworkDate_(p.end)})).sort((a,b)=>a.start-b.start);
  if(periods.some((p,i)=>p.end<=p.start||(i>0&&periods[i-1].end>p.start)))throw Error('各期間の終了は開始より後にし、期間を重ねないでください。');
  return withLock_(()=>{
    const source=assignments_(db).find(s=>s.id===sourceId);if(!source?.questionIds.length)throw Error('元の問題セットがありません。');
    const all=homeworkCatalog_(db),i=all.findIndex(a=>a.id===id);
    if(input.id&&i<0)throw Error('下書きが見つかりません。');
    if(all[i]?.archived)throw Error('削除済みの下書きは復元してから編集してください。');
    if(all[i]?.publishedAt)throw Error('公開済みの課題は変更できません。新しい課題を作成してください。');
    const sheet=ensureOptionalSheet_(db,'Homework');
    const row=[cell_(id),cell_(title),cell_(sourceId),JSON.stringify(classes),JSON.stringify(periods),target??'','[]',0];
    if(i<0)sheet.appendRow(row);else sheet.getRange(all[i].row,1,1,row.length).setValues([row]);
    return id;
  });
}
function homeworkPublish(id){
  const db=db_();identity_(db,true);
  return withLock_(()=>{
    const all=homeworkCatalog_(db),i=all.findIndex(a=>a.id===homeworkId_(id)),a=all[i];
    if(!a)throw Error('下書きがありません。');
    if(a.archived||a.publishedAt)throw Error('この下書きは公開できません。');
    const now=Date.now();
    if(a.periods[0].start<now)throw Error('公開は最初の期間が始まる前に行ってください。');
    const source=assignments_(db).find(s=>s.id===a.sourceId);
    const live=new Map(questions_(db).filter(q=>q.active).map(q=>[q.id,q.revision]));
    if(!source?.questionIds.length||source.questionIds.some(id=>!live.has(id)))throw Error('元のセットを確認してください。非公開の問題が含まれています。');
    const refs=Array.from(new Set(source.questionIds)).map(id=>[id,live.get(id)]);
    const translation=hwZhStored_(db,a.id);
    if(translation&&translation.stamp!==hwZhStamp_(a.sourceId,refs))throw Error('問題の変更後は、先に中国語訳を作り直して保存してください。');
    ensureOptionalSheet_(db,'HomeworkProgress');
    db.getSheetByName('Homework').getRange(a.row,7,1,2).setValues([[JSON.stringify(refs),now]]);
    return homeworkPublic_({...a,refs,publishedAt:now});
  });
}
/**
 * The last column also encodes a reversible removal without changing the prior sheet schema:
 * 0 = draft, -1 = archived draft, positive = published, negative timestamp = archived published.
 */
function homeworkSetArchived(id,archived){
  const db=db_();identity_(db,true);
  if(typeof archived!=='boolean')throw Error('公開状態が不正です。');
  return withLock_(()=>{
    const a=homeworkFind_(db,id);
    db.getSheetByName('Homework').getRange(a.row,8).setValue(archived?-(a.publishedAt||1):a.publishedAt);
    return true;
  });
}
function homeworkEditPublished(input){
  const db=db_();identity_(db,true);
  const title=plain_(input.title,100,true);
  return withLock_(()=>{
    const a=homeworkFind_(db,input.id),now=Date.now();
    if(!a.publishedAt||a.archived)throw Error('公開中の課題を選択してください。');
    if(!Array.isArray(input.periods)||input.periods.length!==a.periods.length)throw Error('公開後は期間数を変更できません。');
    const started=a.periods.some(p=>p.start<=now);
    const classes=started?a.classes:Array.from(new Set(Array.isArray(input.classes)?input.classes.map(x=>String(x).trim()):[]));
    const target=started?a.target:(input.target===''||input.target==null?null:Number(input.target));
    if(!started){
      const valid=new Set(Array.from(homeworkRoster_(db).values(),p=>p.className));
      if(!classes.length||classes.some(c=>!valid.has(c)))throw Error('名簿に登録された対象クラスを選んでください。');
      if(target!==null&&(!Number.isInteger(target)||target<0||target>100))throw Error('目標到達率は0〜100％です。');
    }
    const periods=a.periods.map((old,i)=>{
      const f=input.periods[i],label=plain_(f.label,40,true);
      const start=homeworkDate_(f.start),end=homeworkDate_(f.end);
      if(old.start<=now&&(start!==old.start||end<old.end))throw Error('開始済みの期間は開始時刻を変更したり締切を早めたりできません。');
      if(old.start>now&&start<=now)throw Error('まだ始まっていない期間は、今より後の開始時刻にしてください。');
      if(end<=start)throw Error('締切は開始より後にしてください。');
      return {id:old.id,label,start,end};
    });
    if(periods.some((p,i)=>i>0&&p.start<periods[i-1].end))throw Error('期間が重なっています。');
    // Only editable fields are written. In particular refs, publication date and period IDs stay intact.
    const s=db.getSheetByName('Homework');
    s.getRange(a.row,2,1,5).setValues([[cell_(title),cell_(a.sourceId),JSON.stringify(classes),JSON.stringify(periods),target??'']]);
    return homeworkPublic_({...a,title,classes,periods,target});
  });
}
function homeworkTeacherList(){
  const db=db_();identity_(db,true);
  return {serverNow:Date.now(),tasks:homeworkCatalog_(db).map(a=>({...homeworkPublic_(a),sourceId:a.sourceId,classes:a.classes,publishedAt:a.publishedAt,archived:a.archived})),sets:assignments_(db),classes:Array.from(new Set(Array.from(homeworkRoster_(db).values(),p=>p.className))).sort((a,b)=>a.localeCompare(b,'ja',{numeric:true}))};
}
function homeworkMarks_(a,value){
  const s=String(value??'');
  return /^q[012]+$/.test(s)&&s.length===a.refs.length+1?s.slice(1):'0'.repeat(a.refs.length);
}
function homeworkSummary_(a,value){
  const status=homeworkMarks_(a,value),visited=status.replace(/0/g,'').length,correct=status.replace(/[^2]/g,'').length;
  return {status,visited,correct,percent:Math.round(100*correct/Math.max(1,a.refs.length)),complete:visited===a.refs.length,goal:a.target===null?null:100*correct>=a.target*a.refs.length};
}
function homeworkKey_(a,p,email){return a.id+'|'+p.id+'|'+email;}
function homeworkRow_(sheet,key){
  if(!sheet||sheet.getLastRow()<2)return 0;
  const found=sheet.getRange(2,1,sheet.getLastRow()-1,1).createTextFinder(key).matchEntireCell(true).findNext();
  return found?found.getRow():0;
}
function homeworkMarksFor_(db,a,p,email){
  const s=db.getSheetByName('HomeworkProgress'),row=homeworkRow_(s,homeworkKey_(a,p,email));
  return row?s.getRange(row,2).getValue():'';
}
function homeworkPeriod_(a,id){
  const p=a.periods.find(x=>x.id===homeworkId_(id));if(!p)throw Error('課題の期間が見つかりません。');return p;
}
function homeworkAccess_(db,user,id,previewEmail,loaded,allowArchived=false){
  const a=loaded||homeworkFind_(db,id);
  if(!a.publishedAt||a.archived&&!allowArchived)throw Error('課題は公開されていません。');
  const email=user.teacher&&previewEmail?String(previewEmail).toLowerCase():user.email;
  const who=homeworkRoster_(db).get(email);
  if(!user.teacher&&previewEmail)throw Error('試遊は教員専用です。');
  if((!user.teacher||previewEmail)&&(!who||!a.classes.includes(who.className)))throw Error('対象のクラスに登録されていません。');
  if(playBlocked_(db,{email,teacher:user.teacher&&!previewEmail}))throw Error('教員によりプレイが制限されています。');
  return {a,email,who};
}
function homeworkStudentList(previewEmail){
  const db=db_(),user=identity_(db,false);
  if(previewEmail&&!user.teacher)throw Error('試遊は教員専用です。');
  const email=user.teacher&&previewEmail?String(previewEmail).toLowerCase():user.email;
  const who=homeworkRoster_(db).get(email),now=Date.now();
  const visible=homeworkCatalog_(db).filter(a=>a.publishedAt&&!a.archived&&(user.teacher&&!previewEmail||who&&a.classes.includes(who.className)));
  // This endpoint returns only the signed-in student's progress, or a teacher's explicit non-saving preview.
  const taskIds=new Set(visible.map(a=>a.id)),suffix='|'+email,values=new Map();
  if(taskIds.size)for(const r of optionalRows_(db,'HomeworkProgress')){
    const key=String(r[0]);if(key.endsWith(suffix)&&taskIds.has(key.split('|',1)[0]))values.set(key,r[1]);
  }
  const translationSheet=db.getSheetByName('HomeworkTranslations'),translationRows=(translationSheet?.getLastRow()||0)-1;
  const translated=new Map(taskIds.size&&translationRows>0?translationSheet.getRange(2,1,translationRows,2).getValues():[]);
  return {serverNow:now,blocked:playBlocked_(db,{email,teacher:user.teacher&&!previewEmail}),tasks:visible.map(a=>({...homeworkPublic_(a),hasChinese:translated.get(a.id)===hwZhStamp_(a.sourceId,a.refs),periods:a.periods.map(p=>({...p,progress:homeworkSummary_(a,values.get(homeworkKey_(a,p,email)))}))}))};
}
function homeworkMyDetails(id,periodId,previewEmail){
  const db=db_(),user=identity_(db,false),{a,email}=homeworkAccess_(db,user,id,previewEmail),p=homeworkPeriod_(a,periodId);
  if(Date.now()<p.start)throw Error('まだこの期間は始まっていません。');
  const progress=homeworkSummary_(a,homeworkMarksFor_(db,a,p,email));
  return {questions:homeworkQuestions_(db,a.refs).map((q,i)=>({question:q.question,status:Number(progress.status[i])}))};
}

function homeworkStart(id,periodId,mode,missingOnly,previewEmail,language){
  const db=db_(),user=identity_(db,false),{a,email}=homeworkAccess_(db,user,id,previewEmail),p=homeworkPeriod_(a,periodId);
  const now=Date.now(),settings=settings_(db);
  if(now<p.start||now>=p.end)throw Error('課題に解答できる期間ではありません。');
  if(!['normal','endless','review','practice','dungeon'].includes(mode)||(!user.teacher||previewEmail)&&!String(settings.allowedModes).split(',').includes(mode))throw Error('この演習モードは利用できません。');
  const summary=homeworkSummary_(a,homeworkMarksFor_(db,a,p,email));
  const overlays=hwZhPublished_(db,a),zh=language==='zh-CN'?overlays:null;
  const questions=homeworkDecorate_(db,homeworkQuestions_(db,a.refs))
    .map((q,i)=>{
      const terms=hwZhAnswerTerms_(q,overlays?.[i]);
      return {...q,aliases:[...q.aliases,...terms],...(zh?{zh:zh[i],chineseInput:terms.length>0}:{})};
    }).filter((q,i)=>!missingOnly||summary.status[i]!=='2');
  return {id:a.id,periodId:p.id,title:a.title+' / '+p.label,total:a.refs.length,progress:summary,questions,language:zh?'zh-CN':'ja',settings,serverNow:Date.now(),end:p.end};
}
function homeworkSolutions_(db,a){
  let cache=null;
  try{cache=CacheService.getScriptCache();const v=cache.get('homework-v2:'+a.id);if(v)return JSON.parse(v);}catch(_){}
  const overlays=hwZhPublished_(db,a);
  const keys=homeworkQuestions_(db,a.refs).map((q,i)=>q.choices.length
    ?{options:q.choices.map(c=>c.id),answer:q.choices.find(c=>c.correct)?.id}
    :{texts:[q.answer,...q.aliases,...hwZhAnswerTerms_(q,overlays?.[i])].map(normalize_)});
  try{cache?.put('homework-v2:'+a.id,JSON.stringify(keys),600);}catch(_){}
  return keys;
}
function homeworkSaveAnswers(input){
  const received=Date.now(),db=db_(),user=identity_(db,false);
  if(user.teacher)throw Error('教員の試遊記録は保存されません。');
  const savedTask=homeworkFind_(db,input.id);
  const {a,email}=homeworkAccess_(db,user,input.id,'',savedTask,true),p=homeworkPeriod_(a,input.periodId);
  if(a.archived)return {saved:false,closed:true};
  if(received<p.start||received>=p.end)return {saved:false,closed:true};
  if(!Array.isArray(input.events)||!input.events.length||input.events.length>8)throw Error('課題の解答件数が不正です。');
  const byKey=new Map(a.refs.map(([id,rev],i)=>[imageKey_(id,rev),i])),solutions=homeworkSolutions_(db,a);
  const changes=input.events.map(e=>{
    const i=byKey.get(imageKey_(e.id,e.revision));
    if(i===undefined||!['correct','wrong','skip','timeout'].includes(e.status))throw Error('対象の問題または解答状態が不正です。');
    const q=solutions[i],answer=plain_(e.answer||'',100,false);
    if(e.status==='skip'||e.status==='timeout'){
      if(answer)throw Error('未解答の記録が不正です。');
      return [i,e.status==='skip'?1:0];
    }
    const normalized=normalize_(answer);
    if(!normalized||(q.options&&!q.options.includes(answer)))throw Error('解答が不正です。');
    const correct=q.options?q.answer===answer:q.texts.includes(normalized);
    if(correct!==(e.status==='correct'))throw Error('課題の正誤が一致しません。');
    return [i,correct?2:1];
  });
  return withLock_(()=>{
    const current=homeworkFind_(db,a.id);
    if(current.archived)return {saved:false,closed:true};
    const s=ensureOptionalSheet_(db,'HomeworkProgress'),key=homeworkKey_(a,p,email),row=homeworkRow_(s,key);
    const before=homeworkMarks_(a,row?s.getRange(row,2).getValue():''),next=before.split('');
    for(const [i,mark] of changes)next[i]=String(Math.max(Number(next[i]),mark)); // retries never erase mastery
    const value='q'+next.join('');
    if(value!=='q'+before){
      if(row)s.getRange(row,2,1,2).setValues([[value,received]]);
      else s.appendRow([cell_(key),value,received]);
    }
    return {saved:true,progress:homeworkSummary_(a,value)};
  });
}
function homeworkTeacherReport(id,className){
  const db=db_();identity_(db,true);
  const a=homeworkFind_(db,id);if(!a.publishedAt)throw Error('課題は公開されていません。');
  const students=Array.from(homeworkRoster_(db).values()).filter(p=>a.classes.includes(p.className)&&(!className||p.className===className))
    .sort((u,v)=>u.className.localeCompare(v.className,'ja',{numeric:true})); // preserve roster order within a class
  const byKey=new Map(optionalRows_(db,'HomeworkProgress').filter(r=>String(r[0]).startsWith(a.id+'|')).map(r=>[String(r[0]),r[1]]));
  return {...homeworkPublic_(a),questions:homeworkQuestions_(db,a.refs).map(q=>q.question),
    students:students.map(({name,className,email})=>({name,className,periods:a.periods.map(p=>homeworkSummary_(a,byKey.get(homeworkKey_(a,p,email))))}))};
}

/** Reviewed text overlays are frozen with the course, independently of grading. */
function hwZhDraft_(db,id){
  const a=homeworkFind_(db,id);
  if(a.archived||a.publishedAt)throw Error('中国語訳は公開前の下書きで整えてください。');
  const set=assignments_(db).find(x=>x.id===a.sourceId);
  const live=new Map(questions_(db).filter(q=>q.active).map(q=>[q.id,q]));
  const questions=Array.from(new Set(set?.questionIds||[])).map(id=>live.get(id));
  if(!questions.length||questions.length>100||questions.some(q=>!q))throw Error('元の問題セットに非公開または見つからない問題があります。');
  return {a,questions,stamp:hwZhStamp_(a.sourceId,questions.map(q=>[q.id,q.revision]))};
}
function hwZhStamp_(source,refs){return JSON.stringify([source,refs]);}
function hwZhStored_(db,id){
  const rows=optionalRows_(db,'HomeworkTranslations'),i=rows.findIndex(r=>r[0]===id);
  if(i<0)return null;
  const r=rows[i],body=r.slice(2).filter(Boolean).map(s=>String(s).slice(1)).join('');
  return {row:i+2,stamp:String(r[1]),data:JSON.parse(body)};
}
function homeworkTranslationEditor(id){
  const db=db_();identity_(db,true);
  const {a,questions,stamp}=hwZhDraft_(db,id),stored=hwZhStored_(db,a.id);
  return {stamp,items:questions.map(q=>({question:q.question,answer:q.answer,explanation:q.explanation,choices:q.choices.map(c=>c.text)})),
    state:!stored?'new':stored.stamp===stamp?'saved':'stale',overlays:stored?.stamp===stamp?stored.data:[]};
}
function homeworkGenerateTranslations(id,stamp,offset){
  const db=db_();identity_(db,true);
  const d=hwZhDraft_(db,id);
  if(stamp!==d.stamp)throw Error('問題セットが変わりました。翻訳欄を開き直してください。');
  if(!Number.isInteger(offset)||offset<0||offset>=d.questions.length)throw Error('翻訳対象が見つかりません。');
  const translate=s=>s?LanguageApp.translate(s,'ja','zh-CN'):'';
  // Only educator-authored question texts go to Google; never user/response objects.
  return d.questions.slice(offset,offset+4).map(q=>{
    const choices=q.choices.map(c=>translate(c.text));
    const index=q.choices.findIndex(c=>c.correct);
    return {question:translate(q.question),answer:index<0?translate(q.answer):choices[index]||'',explanation:translate(q.explanation),choices,acceptChineseInput:index<0,chineseAliases:[]};
  });
}
function homeworkSaveTranslations(id,stamp,items){
  const db=db_();identity_(db,true);
  return withLock_(()=>{
    const d=hwZhDraft_(db,id);
    if(stamp!==d.stamp)throw Error('問題セットが変わりました。翻訳欄を開き直してください。');
    if(!Array.isArray(items)||items.length!==d.questions.length)throw Error('すべての訳文を確認してください。');
    const data=items.map((x,i)=>{
      const q=d.questions[i];
      if(!x||!Array.isArray(x.choices)||x.choices.length!==q.choices.length)throw Error('選択肢と訳文の数が一致しません。');
      const choices=x.choices.map((s,j)=>plain_(s,650,!!q.choices[j].text));
      const at=q.choices.findIndex(c=>c.correct);
      const acceptChineseInput=!q.choices.length&&x.acceptChineseInput===true;
      const answer=at<0?plain_(x.answer,acceptChineseInput?100:360,true):choices[at]||'';
      const aliasInput=acceptChineseInput&&Array.isArray(x.chineseAliases)?x.chineseAliases:[];
      if(aliasInput.length>12)throw Error('中国語の別解は1問につき12個までです。');
      if(acceptChineseInput&&!normalize_(answer))throw Error('採点に使う中国語の正答を入力してください。');
      const seen=new Set([normalize_(answer),normalize_(q.answer),...q.aliases.map(normalize_)]);
      const chineseAliases=aliasInput.map(s=>plain_(s,100,true)).filter(s=>{
        const key=normalize_(s);if(!key||seen.has(key))return false;seen.add(key);return true;
      });
      return {question:plain_(x.question,1800,true),answer,explanation:plain_(x.explanation,1800,!!q.explanation),choices,acceptChineseInput,chineseAliases};
    });
    const json=JSON.stringify(data),chunks=[];let pos=0;
    // Prefix every cell to keep it text and avoid spreadsheet formula interpretation.
    while(pos<json.length){
      let end=Math.min(pos+36000,json.length);
      if(end<json.length&&/[\uD800-\uDBFF]/.test(json[end-1]))end--;
      chunks.push('~'+json.slice(pos,end));pos=end;
    }
    if(chunks.length>20)throw Error('訳文が長すぎます。');
    const old=hwZhStored_(db,d.a.id),sheet=ensureOptionalSheet_(db,'HomeworkTranslations');
    const row=[d.a.id,d.stamp,...chunks,...Array(20-chunks.length).fill('')];
    if(old)sheet.getRange(old.row,1,1,row.length).setValues([row]);else sheet.appendRow(row);
    return true;
  });
}
function hwZhPublished_(db,a){
  const stored=hwZhStored_(db,a.id);
  return stored?.stamp===hwZhStamp_(a.sourceId,a.refs)&&stored.data.length===a.refs.length?stored.data:null;
}

function hwZhAnswerTerms_(q,z){
  return !q.choices.length&&z?.acceptChineseInput===true&&z.answer?[z.answer,...(z.chineseAliases||[])]:[];
}
