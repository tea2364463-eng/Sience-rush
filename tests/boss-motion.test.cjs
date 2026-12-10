const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','Index.html'),'utf8');
const start=html.indexOf('function bossPose('),end=html.indexOf('const BossMotion=',start);
assert.ok(start>=0&&end>start);
const {bossPose,drawPixelBoss}=new Function(html.slice(start,end)+';return {bossPose,drawPixelBoss};')();
// Dependency-free raster surface: every draw writes actual integer pixels, including alpha.
function surface(){
  const pixels=new Uint32Array(96*96),stack=[];
  const ctx={fillStyle:'#000000',globalAlpha:1,save(){stack.push(this.globalAlpha);},restore(){this.globalAlpha=stack.pop();},
    fillRect(x,y,w,h){assert.ok([x,y,w,h].every(Number.isInteger));const rgb=parseInt(this.fillStyle.slice(1),16),a=this.globalAlpha;
      for(let j=Math.max(0,y);j<Math.min(96,y+h);j++)for(let i=Math.max(0,x);i<Math.min(96,x+w);i++){
        const k=j*96+i,old=pixels[k];let mixed=0;for(const shift of [0,8,16])mixed|=Math.round(((rgb>>shift)&255)*a+((old>>shift)&255)*(1-a))<<shift;pixels[k]=mixed;
      }
    }};
  return {pixels,ctx};
}
function frame(kind,phase,f){const s=surface();drawPixelBoss(s.ctx,kind,{phase,frame:f});return s.pixels;}
const difference=(a,b)=>a.reduce((n,p,i)=>n+(p!==b[i]?1:0),0);
for(let kind=0;kind<3;kind++){
  const idle=frame(kind,'idle',0),peak=frame(kind,'idle',2),hit=frame(kind,'hit',0),recovery=frame(kind,'hit',2),defeat=frame(kind,'defeat',3);
  assert.ok(difference(idle,peak)>100,'idle pose must visibly change');
  assert.ok(difference(idle,hit)>100,'hit pose must visibly change');
  assert.ok(difference(hit,recovery)>100,'hit must animate through intermediate poses');
  assert.ok(difference(idle,defeat)>100,'defeat pose must visibly change');
  for(const pixels of [peak,hit,recovery,defeat])for(const k of [0,95,96*95,96*96-1])assert.equal(pixels[k],idle[k],'fixed background corners');
}
assert.deepEqual(bossPose(0,-1,false),{phase:'idle',frame:0});
assert.deepEqual(bossPose(300,-1,false),{phase:'idle',frame:2});
assert.deepEqual(bossPose(900,-1,false),{phase:'idle',frame:0});
for(let n=0;n<4;n++){
  assert.deepEqual(bossPose(900,n*135,false),{phase:'hit',frame:n});
  assert.deepEqual(bossPose(900,n*150,true),{phase:'defeat',frame:n});
}
assert.equal(bossPose(1000,540,false).phase,'idle');
assert.deepEqual(bossPose(3000,3000,true),{phase:'defeat',frame:3});
assert.deepEqual(bossPose(3000,100,false,false),{phase:'idle',frame:0});
assert.deepEqual(bossPose(3000,100,true,false),{phase:'defeat',frame:3});
// Controller uses one RAF loop, starts hit immediately, stops on end or reduced motion.
const controllerEnd=html.indexOf('function renderBoss(',end);
let now=10,id=0,reduce=false;const pending=new Map(),calls=[];
const canvas={hidden:true,getContext:()=>({})},checkbox={checked:true},state={screen:'game',game:{mode:'dungeon'}};
const fn=new Function('$','state','performance','document','matchMedia','requestAnimationFrame','cancelAnimationFrame','bossPose','drawPixelBoss',html.slice(end,controllerEnd)+';return BossMotion;');
const controller=fn(k=>k==='motion'?checkbox:canvas,state,{now:()=>now},{hidden:false},()=>({matches:reduce}),f=>{pending.set(++id,f);return id;},k=>pending.delete(k),bossPose,(_,kind,pose)=>calls.push({kind,...pose}));
function tick(ms){now+=ms;const tasks=[...pending.values()];pending.clear();for(const task of tasks)task(now);}
controller.set(0,false,false,true);assert.equal(canvas.hidden,false);assert.equal(pending.size,1);
tick(300);assert.equal(calls.at(-1).frame,2);
controller.set(0,true,false,true);assert.equal(calls.at(-1).phase,'hit');assert.equal(calls.at(-1).frame,0);
tick(270);assert.equal(calls.at(-1).frame,2);tick(300);assert.equal(calls.at(-1).phase,'idle');
controller.set(0,true,true,true);tick(500);assert.equal(calls.at(-1).frame,3);assert.equal(pending.size,0);
controller.set(1,false,false,true);assert.equal(calls.at(-1).kind,1);reduce=true;tick(300);assert.equal(calls.at(-1).frame,0);assert.equal(pending.size,0);
controller.set(2,false,false,false);assert.equal(calls.at(-1).kind,2);assert.equal(canvas.hidden,false);assert.equal(pending.size,0);
controller.stop();assert.equal(canvas.hidden,true);
console.log('PASS: three distinct pixel bosses, idle/hit/defeat frames, fixed background and RAF lifecycle');
