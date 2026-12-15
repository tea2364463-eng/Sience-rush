/* Run with Playwright and Chromium installed. GAS calls are mocked. */
const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(f,'utf8');
const html=read('Index.html').replace('<?!= core ?>',read('Core.html')).replace('<?!= bossArt ?>',read('BossArt.html')).replace('<?!= homeworkUI ?>',read('HomeworkUI.html'));
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844}});
  let missionBlocked=false,allPlayBlocked=false;const calls=[];
  const settings={seconds:20,count:1,decreaseEvery:1,decreaseBy:1,minimum:3};
  const q={id:'q1',revision:1,grade:2,unit:'気象',difficulty:1,question:'水蒸気が水滴になることは？',answer:'凝結',aliases:[],explanation:''};
  const pageFor=async teacher=>{
   const page=await context.newPage(),errors=[],user={email:teacher?'teacher@school.example':'student@school.example',teacher};
   page.on('pageerror',err=>errors.push(err.message));
   await page.exposeFunction('mockGAS',async(name,...args)=>{
    calls.push([name,...args]);
    const blocked=allPlayBlocked&&!teacher,limited=missionBlocked&&!teacher,now=Date.now(),period={id:'p1',label:'年内',start:now-3600000,end:now+3600000,progress:{visited:0,correct:0}};
    switch(name){
     case 'getBootstrap':return {user,questions:blocked||limited?[]:[q],settings,playBlocked:blocked,missionBlocked:limited};
     case 'getPlayAccess':return {blocked,missionBlocked:limited,...(args[0]&&!blocked&&!limited?{settings,assignmentKey:''}:{})};
     case 'getTeacherData':return {questions:[q],settings,students:[],assignments:[],presets:[],allPlayBlocked,missionBlocked};
     case 'getDashboard':return {students:[],items:[],units:[],classes:[],availableUnits:[],allPlayBlocked,missionBlocked};
     case 'setMissionPlayRestriction':assert.equal(teacher,true);missionBlocked=args[0];return {blocked:missionBlocked};
     case 'homeworkStudentList':return {serverNow:now,blocked,tasks:[{id:'hw1',title:'冬休み理科',total:1,target:null,periods:[period]}]};
     case 'homeworkStart':assert.equal(blocked,false);return {title:'冬休み理科',serverNow:now,end:period.end,language:'ja',settings,questions:[q]};
     case 'homeworkSaveAnswers':return {saved:true};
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
  await student.waitForFunction(()=>!hwSending&&hwQueue.length===0);
  assert.ok(calls.some(([name])=>name==='homeworkSaveAnswers'));
  assert.equal(await student.locator('#again').isEnabled(),true);
  await student.locator('#resultHome').click();
  await teacher.getByRole('button',{name:'SELECT MISSION を再開'}).click();
  await teacher.getByRole('button',{name:'SELECT MISSION を停止'}).waitFor();
  await student.locator('#refreshMissionAccess').click();
  await student.locator('#missionPanel').waitFor();
  assert.equal(await student.locator('#start').isEnabled(),true);
  assert.deepEqual([...studentErrors,...teacherErrors],[]);
  console.log('PASS: teacher switch, stale student home, homework play/save/retry, and unlock at mobile width.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
