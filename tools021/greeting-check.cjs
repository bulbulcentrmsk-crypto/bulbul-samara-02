// New public files, guest session. Play and decode both clips on a narrow screen.
const pw=require('playwright-core'),fs=require('node:fs'),assert=require('node:assert/strict');
const url='https://bulbulcentrmsk-crypto.github.io/bulbul-samara-02/v021/greeting/';
const d='site/v021/greeting/';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const expected=fs.readFileSync(d+'index.html','utf8');
 const meta=JSON.parse(fs.readFileSync(d+'render.json'));
 let visible=false;
 for(let n=0;n<40;n++){
  try{const r=await fetch(url+'?verify='+Date.now());if(r.ok&&(await r.text())===expected){visible=true;break}}catch{}
  await sleep(4800)
 }
 assert(visible,'Waiting for matching GitHub Pages release');
 const b=await pw.chromium.launch({channel:'chrome'});
 try{
  const errors=[];
  const p=await b.newPage({viewport:{width:360,height:800},hasTouch:true,isMobile:true,locale:'ru-RU'});
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{
   window.historyAudio=[];
   const orig=HTMLMediaElement.prototype.play;
   HTMLMediaElement.prototype.play=function(){
    if(!this.observed){
     this.observed=true;window.listened=this;
     for(const name of ['playing','ended','error'])this.addEventListener(name,()=>window.historyAudio.push([name,this.currentSrc.split('/').pop(),this.currentTime]));
    }
    return orig.apply(this,arguments)
   }
  });
  const r=await p.goto(url);
  assert.equal(r.status(),200);assert.equal(p.url(),url);
  assert.equal(await p.locator('blockquote').innerText(),meta.text);
  const width=await p.evaluate(()=>document.documentElement.scrollWidth);
  assert(width<=360);console.log('VIEW',r.status(),width);
  const clips=await p.evaluate(async()=>{
    const ctx=new AudioContext();
    try{
     return await Promise.all(Array.from(document.querySelectorAll('article a')).map(async a=>{
      const res=await fetch(a.href,{cache:'reload'});
      const bytes=await res.arrayBuffer();
      const sha=await crypto.subtle.digest('SHA-256',bytes);
      const data=await ctx.decodeAudioData(bytes.slice(0));
      const channel=data.getChannelData(0);
      let sum=0,peak=0;
      for(const f of channel){sum+=f*f;peak=Math.max(peak,Math.abs(f))}
      return {status:res.status,type:res.headers.get('content-type'),key:a.closest('article').dataset.n,duration:data.duration,bytes:bytes.byteLength,volume:Math.sqrt(sum/channel.length),peak,sha256:Array.from(new Uint8Array(sha),x=>x.toString(16).padStart(2,'0')).join('')}
     }))
    }finally{await ctx.close()}
  });
  console.log('DECODE',JSON.stringify(clips));
  assert.equal(clips.length,2);assert.notEqual(clips[0].sha256,clips[1].sha256);
  for(const c of clips){
   assert.equal(c.status,200);assert.equal(meta.takes[c.key].sha256,c.sha256);
   assert(c.volume>.01&&c.peak<=1&&c.duration>6&&c.duration<19);
  }
  const play=p.locator('button.play');
  for(let i=0;i<2;i++){
   await play.nth(i).tap();
   await p.waitForFunction(index=>window.listened&&!window.listened.paused&&window.listened.currentTime>.55&&document.querySelectorAll('article')[index].classList.contains('on'),i,{timeout:12000});
   await play.nth(i).tap();
   assert(await p.evaluate(()=>window.listened.paused));
  }
  await p.evaluate(()=>window.historyAudio=[]);
  await p.locator('#both').tap();
  await p.waitForFunction(()=>window.historyAudio.filter(x=>x[0]==='ended').length===2,null,{timeout:48000});
  const log=await p.evaluate(()=>window.historyAudio);
  console.log('PLAYBACK',JSON.stringify(log));
  assert.deepEqual(log.filter(x=>x[0]==='ended').map(x=>x[1]),['01.mp3','03.mp3']);
  assert.deepEqual(errors,[]);
  assert.equal(await p.locator('article.on').count(),0);
  console.log('VERIFIED',url)
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)})
