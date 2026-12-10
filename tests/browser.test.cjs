/* Optional browser smoke test: npm install --no-save playwright; chromium available. */
const {chromium}=require('playwright');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const questions=vm.runInNewContext(read('Seed.gs')+';seedQuestions_()').map((q,i)=>({id:'Q'+i,revision:1,grade:q[0],unit:q[1],difficulty:q[2],question:q[3],answer:q[4],aliases:q[5].split('|'),explanation:q[6],active:true}));
const html=read('Index.html').replace('<?!= core ?>',read('Core.html')).replace('<?!= bossArt ?>',read('BossArt.html'));
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:1000,height:800}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://science-core.test/',r=>r.fulfill({contentType:'text/html',body:html}));
 await page.addInitScript(({questions})=>{
  const settings={seconds:5,count:2,decreaseEvery:1,decreaseBy:1,minimum:3};
  const user={email:'student@school.example',teacher:false};
  window.calls=[];window.mockUser=user;window.playBlocked=false;window.mockSettings=settings;
  const api={getBootstrap:()=>({user,questions:window.playBlocked?[]:questions,settings,playBlocked:window.playBlocked}),getPlayAccess:(includeSettings)=>({blocked:window.playBlocked,...(includeSettings&&!window.playBlocked?{settings}:{})}),saveBatch:()=>({saved:true}),
    getTeacherData:()=>({questions,settings,students:[]}),getDashboard:()=>({students:[],items:[],units:[],classes:[],availableUnits:[]})};
  const runner=(success,failure)=>new Proxy({}, {get(_,k){
    if(k==='withSuccessHandler')return f=>runner(f,failure);
    if(k==='withFailureHandler')return f=>runner(success,f);
    return (...args)=>{window.calls.push(k);setTimeout(()=>{try{success(api[k](...args))}catch(e){failure(e)}},0)};
  }});
  window.google={script:{get run(){return runner(()=>{},()=>{})}}};
 },{questions});
 await page.goto('https://science-core.test/');
 await page.locator('#start').waitFor({state:'visible'});
 await page.locator('#unit').selectOption('気象');
 await page.locator('[data-mode=endless]').click();
 await page.locator('#start').click();
 await page.locator('#game').waitFor({state:'visible'});
 assert.equal(await page.locator('#timer').innerText(),'5');
 const answer=await page.evaluate(()=>state.game.question.aliases[0]);
 await page.locator('#answer').fill('誤答');
 await page.locator('#answer').press('Enter');
 assert.match(await page.locator('#feedback').innerText(),/違う用語/);
 await page.locator('#answer').fill(answer);
 await page.locator('#answer').press('Enter');
 await page.locator('#next').click();
 assert.equal(await page.locator('#timer').innerText(),'4');
 assert.deepEqual(await page.evaluate(()=>window.calls),['getBootstrap','getPlayAccess']);
 await page.locator('#skip').click();
 await page.locator('#next').click();
 await page.locator('#result').waitFor({state:'visible'});
 await page.waitForFunction(()=>window.calls.includes('saveBatch')&&state.queue.length===0);
 assert.match(await page.locator('#resultTitle').innerText(),/1問/);
 await page.locator('#resultHome').click();
 await page.locator('[data-mode=practice]').click();
 await page.locator('#start').click();
 await page.locator('#game').waitFor({state:'visible'});
 assert.equal(await page.locator('#timer').innerText(),'∞');
 await page.locator('#skip').click();
 assert.match(await page.locator('#feedback').innerText(),/正解を見る/);
 await page.locator('#next').click();
 page.on('dialog',d=>d.accept());
 await page.locator('#quit').click();
 await page.locator('#resultHome').click();
 await page.locator('[data-mode=normal]').click();
 await page.locator('#start').click();
 await page.locator('#game').waitFor({state:'visible'});
 await page.evaluate(()=>{state.game.deadline=performance.now()-1;tick();});
 await page.locator('#result').waitFor({state:'visible'});
 assert.match(await page.locator('#resultTitle').innerText(),/TIME OVER/);
 await page.locator('#resultHome').click();
 await page.locator('[data-mode=dungeon]').click();
 await page.locator('#start').click();
 await page.locator('#game').waitFor({state:'visible'});
 for(let j=0;j<25;j++){
   const phase=await page.evaluate(()=>state.game.phase);if(phase==='finished')break;
   await page.evaluate(()=>{document.getElementById('answer').value=state.game.question.answer;submit();});
   await page.locator('#next').click();
 }
 await page.locator('#result').waitFor({state:'visible'});
 assert.match(await page.locator('#resultTitle').innerText(),/DUNGEON CLEAR/);
 assert.match(await page.locator('#newTitles').innerText(),/SCIENCE HERO/);
 await page.locator('#resultHome').click();
 await page.evaluate(()=>{window.playBlocked=true;});
 await page.locator('#start').click();
 await page.locator('#playBlockedBanner').waitFor({state:'visible'});
 assert.equal(await page.locator('#missionPanel').isVisible(),false);
 await page.evaluate(()=>{window.playBlocked=false;});
 await page.locator('#refreshPlayAccess').click();
 await page.locator('#missionPanel').waitFor({state:'visible'});
 assert.equal(await page.locator('#start').isEnabled(),true);
 // A home already open before the teacher changes the rule uses the latest restriction at Start.
 await page.locator('[data-mode=normal]').click();
 await page.locator('#seconds').fill('60');
 await page.evaluate(()=>Object.assign(window.mockSettings,{seconds:20,timePolicy:'fixed',minStart:5,maxStart:120}));
 await page.locator('#start').click();
 await page.locator('#game').waitFor({state:'visible'});
 assert.equal(await page.evaluate(()=>state.game.base),20);
 assert.equal(await page.locator('#timer').innerText(),'20');
 await page.locator('#quit').click();
 await page.locator('#resultHome').click();
 assert.equal(await page.locator('#seconds').evaluate(e=>e.readOnly),true);
 await page.evaluate(()=>Object.assign(window.mockSettings,{seconds:15,timePolicy:'range',minStart:10,maxStart:30}));
 await page.locator('#refreshAssignment').click();
 await page.waitForFunction(()=>state.settings.timePolicy==='range');
 await page.locator('#seconds').fill('90');
 await page.locator('#start').click();
 await page.locator('#game').waitFor({state:'visible'});
 assert.equal(await page.evaluate(()=>state.game.base),30);
 assert.equal(errors.length,0,errors.join('\n'));
 console.log('PASS: browser boot, wrong/retry, answer, shortening, no per-question RPC, end, sync');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
