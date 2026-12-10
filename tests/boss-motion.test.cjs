const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','Index.html'),'utf8');
const start=html.indexOf('function bossMotionFields('),end=html.indexOf('const BossMotion=',start);
assert.ok(start>=0&&end>start);
const {bossMotionFields,renderBossPixels,bossImpact}=new Function(html.slice(start,end)+';return {bossMotionFields,renderBossPixels,bossImpact};')();
const size=128,length=size*size*4,source={data:new Uint8ClampedArray(length)},output={data:new Uint8ClampedArray(length)};
for(let y=0;y<size;y++)for(let x=0;x<size;x++){const k=(y*size+x)*4;source.data.set([x,y,(x+y)%255,255],k);}
for(let n=0;n<3;n++){
  const f=bossMotionFields(n,size);
  renderBossPixels(source,output,f,0,0);assert.deepEqual(output.data,source.data);
  for(const [breath,hit] of [[1,0],[0,1]]){
    renderBossPixels(source,output,f,breath,hit);
    assert.notDeepEqual(output.data,source.data);
    for(const k of [0,size-1,size*(size-1),size*size-1])assert.deepEqual(output.data.slice(k*4,k*4+4),source.data.slice(k*4,k*4+4));
  }
  assert.ok(f.indices.length<size*size);
}
assert.equal(bossImpact(0),0);assert.ok(bossImpact(84)>.9);assert.equal(bossImpact(440),0);
console.log('PASS: localized boss deformation, preserved corners, neutral pose and damage curve');
