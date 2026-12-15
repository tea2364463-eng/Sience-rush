/* Run with Playwright and Chromium installed. GAS calls are mocked. */
const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(f,'utf8');
const html=read('Index.html').replace('<?!= core ?>',read('Core.html')).replace('<?!= bossArt ?>',read('BossArt.html')).replace('<?!= homeworkUI ?>',read('HomeworkUI.html'));
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844}});
  let missionBlocked=false,allPlayBlocked=false,offline=true,saved=false;const calls=[];
  const settings={seconds:20,count:1,decreaseEvery:1,decreaseBy:1,minimum:3};
  const q={id:'q1',revision:1,grade:2,unit:'気象',difficulty:1,question:'水蒸気が水滴になることは？',answer:'凝結',aliases:[],explanation:''};
  const pageFor=async teacher=>{
   const page=await context.newPage(),errors=[],user={email:teacher?'teacher@school.example':'student@school.example',teacher};
   page.on('pageerror',err=>errors.push(err.message));if(teacher)await page.setViewportSize({width:1280,height:800});
   await page.exposeFunction('mockGAS',async(name,...args)=>{
    calls.push([name,...args]);
    const blocked=allPlayBlocked&&!teacher,limited=missionBlocked&&!teacher,now=Date.now(),period={id:'p1',label:'年内',start:now-3600000,end:now+3600000,progress:{visited:saved?2:1,correct:saved?2:1,percent:saved?100:50,status:saved?'22':'20'}};
    switch(name){
     case 'getBootstrap':return {user,questions:blocked||limited?[]:[q],settings,playBlocked:blocked,missionBlocked:limited};
     case 'getPlayAccess':return {blocked,missionBlocked:limited,...(args[0]&&!blocked&&!limited?{settings,assignmentKey:''}:{})};
     case 'getTeacherData':return {questions:[q],settings,students:[],assignments:[],presets:[],allPlayBlocked,missionBlocked};
     case 'getDashboard':return {students:[],items:[],units:[],classes:[],availableUnits:[],allPlayBlocked,missionBlocked};
     case 'setMissionPlayRestriction':assert.equal(teacher,true);missionBlocked=args[0];return {blocked:missionBlocked};
     case 'homeworkStudentList':return {serverNow:now,blocked,tasks:[{id:'hw1',title:'冬休み理科',total:2,target:null,periods:[period]},{id:'future',title:'次回の課題',total:2,target:null,periods:[{...period,start:now+3600000,end:now+7200000}]}]};
     case 'homeworkStart':assert.equal(blocked,false);return {title:'冬休み理科',total:2,progress:period.progress,serverNow:now,end:period.end,language:'ja',settings,questions:[q]};
     case 'homeworkSaveAnswers':if(offline)throw Error('offline');saved=true;return {saved:true,progress:{correct:2,percent:100}};
     case 'homeworkTeacherList':return {serverNow:now,classes:['2年1組','2年2組'],sets:[],tasks:Array.from({length:32},(_,i)=>({id:'hw'+(i+1),title:i?'課題 '+(i+1):'冬休み理科',classes:['2年1組','2年2組'],sourceId:'',periods:[period],publishedAt:now-3600000,total:2}))};
     case 'homeworkTeacherReport':return {title:'冬休み理科',total:2,periods:[period],questions:[q.question,'次の問題'],students:Array.from({length:45},(_,i)=>({name:'テスト生徒 '+(i+1),className:args[1]||'2年1組',periods:[{visited:2,correct:1,percent:50,status:'21'}]}))};
     case 'saveBatch':return {saved:true};
     default:throw new Error(name);
    }
   });
   await page.addInitScript(()=>{
    const chain=(ok,fail)=>new Proxy({}, {get(_,name){
      if(name==='withSuccessHandler')return cb=>chain(cb,fail);
      if(name==='withFailureHandler')return cb=>chain(ok,cb);
      return (...args)=>window.mockGAS(name,...args).then(ok,fail);
    }});
    window.google={script:{get run(){return chain(()=>{},()=>{})}}};
   });
   await page.route('https://science-core.test/',r=>r.fulfill({contentType:'text/html',body:html}));
   await page.goto('https://science-core.test/');await page.locator('#home').waitFor({state:'visible'});return {page,errors};
  };
  const {page:student,errors:studentErrors}=await pageFor(false);
  const {page:teacher,errors:teacherErrors}=await pageFor(true);
  await student.getByRole('button',{name:'課題を解く'}).waitFor();
  assert.equal(await student.locator('#hwList details.ui-fold').nth(0).getAttribute('open'),'');
  assert.equal(await student.locator('#hwList details.ui-fold').nth(1).getAttribute('open'),null);
  assert.match(await student.locator('#missionPanel').innerText(),/課題の成績には入りません/);
  if(process.env.UI_SCREENSHOTS)await student.screenshot({path:process.env.UI_SCREENSHOTS+'/rush-home.png',fullPage:true});
  await teacher.locator('#adminBtn').click();
  await teacher.locator('[data-tab=classroom]').click();
  await teacher.getByRole('button',{name:'SELECT MISSION を停止'}).click();
  await teacher.getByRole('button',{name:'SELECT MISSION を再開'}).waitFor();
  // Already-open home still uses the new restriction before starting.
  await student.locator('#start').click();
  await student.locator('#missionBlockedBanner').waitFor();
  assert.equal(await student.locator('#missionPanel').isVisible(),false);
  assert.equal(await student.locator('#game').isVisible(),false);
  await student.getByLabel('年内のモード').selectOption('practice');
  await student.getByRole('button',{name:'課題を解く'}).click();
  await student.locator('#game').waitFor();
  await student.locator('#answer').fill('凝結');
  await student.locator('#answer').press('Enter');await student.locator('#next').click();
  await student.locator('#result').waitFor();
  await student.locator('#hwResultRetry').waitFor({state:'visible'});
  assert.match(await student.locator('#hwResultState').innerText(),/未送信/);
  assert.match(await student.locator('#hwPeriodProgress').innerText(),/50/);
  offline=false;await student.locator('#hwResultRetry').click();
  await student.waitForFunction(()=>!hwSending&&hwQueue.length===0);
  assert.match(await student.locator('#hwResultState').innerText(),/記録済み/);
  assert.match(await student.locator('#hwRunCorrect').innerText(),/1問/);
  assert.match(await student.locator('#hwPeriodProgress').innerText(),/100/);
  if(process.env.UI_SCREENSHOTS)await student.screenshot({path:process.env.UI_SCREENSHOTS+'/rush-result.png'});
  assert.ok(calls.some(([name])=>name==='homeworkSaveAnswers'));
  assert.equal(await student.locator('#again').isEnabled(),true);
  await student.locator('#resultHome').click();
  await teacher.getByRole('button',{name:'SELECT MISSION を再開'}).click();
  await teacher.getByRole('button',{name:'SELECT MISSION を停止'}).waitFor();
  await student.locator('#refreshMissionAccess').click();
  await student.locator('#missionPanel').waitFor();
  assert.equal(await student.locator('#start').isEnabled(),true);
  await teacher.locator('[data-tab=homeworkAdmin]').click();
  const assignmentList=teacher.locator('#hwTeacherList');
  await assignmentList.getByRole('button',{name:'結果を見る'}).first().waitFor();
  assert.match(await assignmentList.innerText(),/公開済み/);
  assert.equal(await teacher.locator('#hwEditor').getAttribute('open'),null);
  if(process.env.UI_SCREENSHOTS)await teacher.screenshot({path:process.env.UI_SCREENSHOTS+'/rush-admin.png'});
  await assignmentList.getByRole('button',{name:'結果を見る'}).nth(18).scrollIntoViewIfNeeded();
  await assignmentList.getByRole('button',{name:'結果を見る'}).nth(18).click();
  const listScroll=await assignmentList.evaluate(el=>el.scrollTop);
  assert.ok(listScroll>0);
  await teacher.locator('#hwReportClass').selectOption('2年2組');
  await teacher.getByText('表示中：45人').waitFor();
  assert.equal(calls.some(x=>x[0]==='homeworkTeacherReport'&&x[2]==='2年2組'),true);
  const reportTable=teacher.locator('#hwReportTable');
  await reportTable.getByRole('button',{name:'問題別の内訳'}).nth(20).scrollIntoViewIfNeeded();
  await reportTable.getByRole('button',{name:'問題別の内訳'}).nth(20).click();
  const reportScroll=await reportTable.evaluate(el=>el.scrollTop);
  await teacher.getByRole('button',{name:'生徒一覧に戻る'}).click();
  assert.equal(await reportTable.evaluate(el=>el.scrollTop),reportScroll);
  assert.equal(await teacher.locator('#hwReportClass').inputValue(),'2年2組');
  await teacher.getByRole('button',{name:'課題一覧に戻る'}).click();
  assert.equal(await assignmentList.evaluate(el=>el.scrollTop),listScroll);
  await assignmentList.getByRole('button',{name:'結果を見る'}).nth(18).click();
  assert.equal(await teacher.locator('#hwReportClass').inputValue(),'2年2組');
  await teacher.getByRole('button',{name:'課題一覧に戻る'}).click();
  await teacher.setViewportSize({width:390,height:844});
  assert.equal(await teacher.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await student.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual([...studentErrors,...teacherErrors],[]);
  console.log('PASS: homework hierarchy, restriction, result sync/retry, teacher filters and scroll, mobile widths.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
