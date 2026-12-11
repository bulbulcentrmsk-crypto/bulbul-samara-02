const {chromium}=require('playwright-core'), fs=require('fs'), cp=require('child_process'), assert=require('node:assert/strict'), hash=x=>require('crypto').createHash('sha256').update(x).digest('hex');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pub=process.argv[2]==='check', site='site/v021/', lab=site+'lab/';
const base=pub?'https://bulbulcentrmsk-crypto.github.io/bulbul-samara-02/v021/':'http://127.0.0.1:8429/v021/';
(async()=>{
 const proc=pub?null:cp.spawn('python3',['-m','http.server','8429','--directory','site','--bind','127.0.0.1'],{stdio:'ignore'});
 const browser=await chromium.launch({channel:'chrome',args:['--autoplay-policy=no-user-gesture-required']});
 try{
 let ok=false;
 for(let k=0;k<72&&!ok;k++){try{const x=await fetch(base+'talk.html?test='+Date.now());ok=x.ok&&hash(await x.text())===hash(fs.readFileSync(site+'talk.html'))}catch{}if(!ok)await wait(5000)}
 assert(ok,'Page does not match this revision');
 const page=await browser.newPage({viewport:{width:360,height:800},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ru-RU'});
 const errors=[];page.on('response',r=>{if(r.status()>=400)console.log('ERR HTTP',r.status(),r.url().slice(0,180))});page.on('pageerror',e=>{errors.push(String(e));console.log('ERR',String(e).slice(0,240))});
 page.on('console',e=>{if(e.type()==='error')console.log('ERR LOG',e.text().slice(0,160))});
 console.log('CHECK',browser.version(),base+'talk.html');
 await page.goto(base+'talk.html',{waitUntil:'domcontentloaded'});
 const sessionScript=await page.request.get(base+'lab/session.js?v=2');assert.equal(hash(await sessionScript.body()),hash(fs.readFileSync(lab+'session.js')));
 await page.waitForFunction(()=>window.qaReady===true,null,{timeout:20000});
 const sizes=await page.evaluate(()=>[innerWidth,document.documentElement.scrollWidth]);
 assert.equal(sizes[0],sizes[1]);
 const data=JSON.parse(fs.readFileSync(lab+'report.json'));
 for(const x of data.variants){
  const i=x.id;
  for(const [kind,dur] of [['hello',x.hello],['call',x.dialog]]){
   const file=kind+i+'.mp3',u=base+'lab/'+file,req=await page.request.get(u);
   assert.equal(req.status(),200);assert.equal(hash(await req.body()),hash(fs.readFileSync(lab+file)));
   await page.locator('#'+kind+i).tap();
   await page.waitForFunction(name=>{const a=document.getElementById('audio');return a.src.includes(name)&&!a.paused&&a.currentTime>.22},file);
   const duration=await page.evaluate(()=>document.getElementById('audio').duration);
   assert(Math.abs(dur-duration)<.15);
   console.log('AUDIO',file,req.status(),duration.toFixed(2),'sha256 OK playback OK')
  }
 }
 await page.evaluate(()=>document.getElementById('audio').pause());
 await page.locator('#rate13').tap();await page.locator('#tab2').tap();
 await page.locator('#begin').waitFor({state:'visible'});
 assert(await page.locator('#player').isHidden());
 assert(await page.locator('#pick2').evaluate(e=>e.getAttribute('aria-pressed')==='true'));
 const extra=await page.evaluate(async()=>{
  const files=Object.values(report.phrases).filter(x=>x!=='intro');
  prepareAudio();let count=0;
  for(const file of files)await Promise.all([0,1,2].map(async id=>{
    const buf=await clipAudio(id+'-'+file+'.mp3');
    if(buf.duration>0.35&&buf.numberOfChannels===1)count++
  }));
  cache.clear();return [count,files.length*3]
 });
 console.log('CHECK response clips decoded',...extra);
 assert.equal(extra[0],extra[1]);
 const prosody=await page.evaluate(async()=>{
  const a=new AudioContext({sampleRate:22050});
  function pitch(x){
    const y=new Float32Array(1024),buf=new Float32Array(222),out=[];
    for(let i=0;i+1024<x.length;i+=220){
      let mean=0,energy=0;
      for(let j=0;j<1024;j++)mean+=x[i+j]/1024;
      for(let j=0;j<1024;j++){y[j]=x[i+j]-mean;energy+=y[j]*y[j]}
      if(energy<.5)continue;
      for(let d=60;d<=221;d++){
       let r=0;for(let j=0;j<1024-d;j++)r+=y[j]*y[j+d];buf[d]=r/energy
      }
      let best=.5,lag=0;
      for(let d=61;d<=220;d++)if(buf[d]>buf[d-1]&&buf[d]>=buf[d+1]&&buf[d]>best){best=buf[d];lag=d}
      if(lag>0)out.push([i/22050,22050/lag])
    }
    const median=values=>{let ar=values.map(p=>p[1]).sort((a,b)=>a-b);return Math.round(ar[Math.floor(ar.length/2)])};
    const end=out.at(-1)[0],tail=out.filter(p=>p[0]>=end-.23),first=out.filter(p=>p[0]<end-.23&&p[0]>end-.50);
    return {endHz:median(tail),priorHz:first.length?median(first):null,n:tail.length,med:median(out)}
  }
  const results=[];
  for(let i=0;i<3;i++){
    const measure=async file=>pitch((await a.decodeAudioData(await(await fetch('lab/'+file+'.mp3')).arrayBuffer())).getChannelData(0));
    results.push({i,intro:await measure('hello'+i),question:await measure(i+'-offer'),final:await measure(i+'-later')})
  }
  await a.close();return results
 });
 for(const row of prosody)console.log('DATA prosody',JSON.stringify(row));
 const result=await page.evaluate(async()=>{
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const until=async(fn,ms=28000)=>{const t=performance.now();while(performance.now()-t<ms){if(fn())return;await sleep(20)}throw Error('State timeout '+$('status').textContent+' / '+$('detail').textContent+' / '+$('live').textContent)};
  const a=new AudioContext({sampleRate:16000});await a.resume();
  const clips=await Promise.all([0,1,2,3].map(async j=>a.decodeAudioData(await(await fetch('lab/parent'+j+'.wav')).arrayBuffer())));
  const t0=performance.now(); await loadSpeech();const cold=Math.round(performance.now()-t0);
  let dest,deny=true;
  Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{if(deny)throw new DOMException('test','NotAllowedError');dest=a.createMediaStreamDestination();return dest.stream}});
  await localHear();const blocked=$('detail').textContent.includes('Нет разрешения');deny=false;
  const trials=[];
  for(let i=0;i<3;i++){
    $('pick'+i).click();$('begin').click();
    await until(()=>phase==='talking',60000);
    if(i!==1){await sleep(250);$('toggle').click()}
    for(let j=0;j<4;j++){
      await until(()=>$('status').textContent==='Слушаю…'&&node021);
      await sleep(210);const n=eventsLog.length;
      const src=a.createBufferSource();src.buffer=clips[j];src.connect(dest);
      src.start();const end=performance.now()+src.buffer.duration*1000;
      await until(()=>eventsLog.length>n&&eventsLog.at(-1).play>0||phase==='error',19000);
      const z=eventsLog.at(-1);
      if(eventsLog.length===n||!z.play){trials.push({i,j,error:$('detail').textContent});break}
      trials.push({i,j,heard:z.heard,label:z.label,voice:z.id,asr:Math.round(z.at-end),delay:Math.round(z.play-end),src:z.file});
      if(j<3&&i!==1){await sleep(250);$('toggle').click()}
    }
    $('end').click()
  }
  const desk=trainingSession();
  for(const t of ['Один месяц','В воскресенье','Да подходит','Да подтверждаю','Да подтверждаю'])desk.reply(t);
  for(const phrase of ['а если мы думаем','а если мы перед думаем','а если мы передумает','пока не уверены']){const d=trainingSession();d.reply('ребёнку месяц');d.reply('в воскресенье');if(d.reply(phrase).label!=='later'||d.desk.count)throw Error('hesitation: '+phrase)}
  const single=desk.desk.count===1&&trainingSession().reply('Позовите администратора').block;
  $('pick0').click();$('begin').click();await until(()=>phase==='talking');
  $('pick2').click();send('Один месяц',false);await until(()=>phase==='talking');
  const switched=eventsLog.at(-1).file==='2-bath.mp3';
  $('end').click();if(!switched)throw Error("Voice switch failed");
  
  return {cold,trials,blocked,single}
 });
 for(const t of result.trials)console.log('DATA android',JSON.stringify(t));
 console.log('CHECK switch passed, cold/denied/duplicate',result.cold,result.blocked,result.single);
 const passed=result.trials.filter(t=>t.label===['bath','length','offer','later'][t.j]&&t.i===t.voice&&t.delay>0&&t.src===t.i+'-'+t.label+'.mp3');
 const seq=passed.map(t=>t.delay).sort((a,b)=>a-b);
 console.log('RESULT browser',passed.length,'of 12',seq,Math.round((seq[5]+seq[6])/2));
 assert(result.blocked&&result.single);assert.equal(passed.length,12);assert.equal(errors.length,0);
 }finally{await browser.close();proc?.kill()}
})().catch(e=>{console.error('ERR',e);process.exitCode=1});
