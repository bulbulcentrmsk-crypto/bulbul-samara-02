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
    if(name.endsWith('.mp3'))assert(buf.slice(0,3).toString()==='ID3'||buf[0]===255);
    if(name.endsWith('.zip'))assert.equal(buf.slice(0,2).toString(),'PK');
    if(name==='report.html')assert(buf.toString().includes('Распознавание'));
  }));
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
  const fin=await p.goto(new URL('../finance.html',url).href);
  assert(fin.ok());console.log('finance',await p.title(),await p.locator('input').count());assert(await p.locator('input').count()>0);
  assert.deepEqual(errors,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
