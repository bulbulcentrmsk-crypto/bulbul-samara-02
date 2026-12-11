// Public smoke test. Chrome captures a synthetic WAV via its built-in test device.
const fs=require('node:fs'),assert=require('node:assert/strict'),pw=require('playwright-core');
const url='https://bulbulcentrmsk-crypto.github.io/bulbul-samara-02/v021/';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const expected=fs.readFileSync('site/v021/test.json','utf8');
 let current=false;
 for(let n=0;n<32;n++){
   try{const r=await fetch(url+'test.json?verify='+Date.now());if(r.ok&&(await r.text())===expected){current=true;break}}catch{}
   await wait(6000);
 }
 assert(current,'Deployed report does not match this build yet');
 const b=await pw.chromium.launch({channel:'chrome',args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+process.cwd()+'/mic-test.wav']});
 try{
  const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,locale:'ru-RU'});
  const errors=[];
  p.on('pageerror',e=>{console.error(String(e));errors.push(String(e))});
  await p.addInitScript(()=>{
   window.playedURLs=[];
   const play=HTMLMediaElement.prototype.play;
   HTMLMediaElement.prototype.play=function(){this.addEventListener('playing',()=>window.playedURLs.push(this.currentSrc),{once:true});return play.call(this)}
  });
  const home=await p.goto(url);
  assert.equal(home.status(),200);assert.equal(p.url(),url);
  const files=['sounds/hello.mp3','source.zip','report.html','../finance.html','../','test.json'];
  await Promise.all(files.map(async name=>{
    const r=await p.request.get(new URL(name,url).href);
    const buf=await r.body();
    console.log('public',name,r.status(),buf.length);
    assert(r.ok()&&buf.length>500);
    if(name==='source.zip'||name==='sounds/hello.mp3'||name==='test.json'||name==='report.html'){
      assert(buf.equals(fs.readFileSync('site/v021/'+name)),name+' must match tested commit')
    }
    if(name.endsWith('.mp3'))assert(buf.slice(0,3).toString()==='ID3'||buf[0]===255);
    if(name.endsWith('.zip'))assert.equal(buf.slice(0,2).toString(),'PK');
    if(name==='report.html')assert(buf.toString().includes('Распознавание'));
  }));
  const sha=require('node:crypto').createHash;
  const production=await p.evaluate(async()=>Promise.all(['app.js','mic.js','voice.js','samples.js'].map(async f=>{
    const r=await fetch(f);const digest=await crypto.subtle.digest('SHA-256',await r.arrayBuffer());
    return [f,Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')];
  })));
  for(const [name,digest] of production)assert.equal(digest,sha('sha256').update(fs.readFileSync('site/v021/'+name)).digest('hex'));
  console.log('Live JS verified');
  const width=await p.evaluate(()=>document.documentElement.scrollWidth);console.log('page width',width);assert(width<=390);
  const t=Date.now();await p.evaluate(async()=>{await loadSpeech()});console.log('public load ms',Date.now()-t);
  await p.locator('#talk').tap();
  await p.waitForFunction(()=>document.querySelector('#status').textContent==='Слушаю…',null,{timeout:35000});
  await p.waitForFunction(()=>desk.turns.length>=3||!listen,null,{timeout:26000});
  await wait(1200);
  const result=await p.evaluate(()=>({text:document.querySelector('#transcript').innerText,tag:desk.tag,visits:desk.count,detail:document.querySelector('#detail').textContent,warning:document.querySelector('#alert').textContent,played:window.playedURLs}));
  console.log('PUBLIC_TRIAL',JSON.stringify(result));
  assert.equal(result.tag,'offer');assert.equal(result.visits,0);assert(/ванн/.test(result.text));assert(result.played.length>=2);
  await p.locator('#hang').tap();
  assert(await p.evaluate(()=>!stream&&!listen&&!call));
  // Additional guest trials. The first smoke test above uses Chrome's native fake device.
  // Here only the microphone source is replaced; the app decodes all MP3s itself.
  const extra=await p.evaluate(async()=>{
    const context=new AudioContext({sampleRate:16000});await context.resume();
    const files=await (await fetch('inputs.json')).json();
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));
    async function waitUntil(fn){for(let i=0;i<1600;i++){if(fn())return true;await sleep(25)}return false}
    let dest,played=window.playedURLs;
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{
      dest=context.createMediaStreamDestination();return dest.stream
    }});
    async function trial(name,queue){
      $('clear').click();$('talk').click();
      const history=[];
      for(let i=0;i<queue.length;i++){
        const phrase=queue[i];
        const input=await context.decodeAudioData(await (await fetch('sounds/'+files[phrase])).arrayBuffer());
        if(!(await waitUntil(()=>$('status').textContent==='Слушаю…'&&node021))){history.push({error:$('status').textContent});break}
        await sleep(300);const before=desk.turns.length,n=played.length;
        const clip=context.createBufferSource();clip.buffer=input;clip.connect(dest);
        clip.start();const last=performance.now()+input.duration*1000;
        if(!await waitUntil(()=>desk.turns.length>before||!listen)){history.push({error:'no response'});break}
        const delay=Math.round(performance.now()-last);
        await sleep(700);
        history.push({phrase,heard:desk.turns[before]?.text,tag:desk.tag,reply:desk.turns.at(-1).text,delay,audio:played.length>n});
        if(name==='coach'&&desk.tag==='age'&&i===0)queue.push('Два года');
        if(desk.tag==='done'||block()||!listen)break
      }
      const res={name,history,tag:desk.tag,count:desk.count};
      $('hang').click();return res
    }
    const arr=[await trial('coach',['Ребёнку два года к Вере']),await trial('bath',['Ребёнку один месяц','Да подтверждаю','Да подтверждаю'])];
    await context.close();return arr
  });
  console.log('LIVE_EXTRA',JSON.stringify(extra));
  const [coach,bath]=extra;
  const picked=coach.tag==='offer'&&/Вера/.test(coach.history.at(-1).reply);
  console.log('PUBLIC_RESULTS',JSON.stringify({coach:picked,bath:bath.tag==='done'&&bath.count===1}));
  const fin=await p.goto(new URL('../finance.html',url).href);
  assert(fin.ok());console.log('finance',await p.title(),await p.locator('input').count());assert(await p.locator('input').count()>0);
  const before=await p.locator('#results').innerText();
  await p.locator('#n').fill('9500');
  assert.notEqual(await p.locator('#results').innerText(),before);
  await p.locator('#reset').click();
  assert.equal(await p.locator('#results').innerText(),before);
  console.log('Finance recalculated, reset OK');
  assert.deepEqual(errors,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
