const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const clone=rows=>rows.map(row=>row.slice());
function sheet(initial=[]){
  let rows=clone(initial),maxRows=2,maxCols=2;
  maxRows=Math.max(maxRows,rows.length);maxCols=Math.max(maxCols,...rows.map(r=>r.length));
  return {rows,getLastRow:()=>rows.length,getLastColumn:()=>Math.max(0,...rows.map(r=>r.length)),getMaxRows:()=>maxRows,getMaxColumns:()=>maxCols,
    insertRowsAfter:(_,n)=>maxRows+=n,insertColumnsAfter:(_,n)=>maxCols+=n,setFrozenRows(){},
    getRange:(r,c,n,w)=>({getValues:()=>Array.from({length:n},(_,i)=>Array.from({length:w},(_,j)=>rows[r+i-1]?.[c+j-1]??'')),
      setValues:values=>values.forEach((row,i)=>{rows[r+i-1]??=[];row.forEach((v,j)=>rows[r+i-1][c+j-1]=typeof v==='string'&&v.startsWith("'")?v.slice(1):v);}),setFontWeight(){}})};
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
    SpreadsheetApp:{getActiveSpreadsheet:()=>target,openById:id=>{assert.equal(id,oldId);assert.ok(old);return old;},flush(){}},
    LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})}});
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
