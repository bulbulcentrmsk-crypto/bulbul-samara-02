// Smoke-test the published comparison from a guest Chrome profile.
// Only the catalog's public speech previews are played.
const pw=require('playwright-core'),assert=require('node:assert/strict'),fs=require('node:fs');
const url='https://bulbulcentrmsk-crypto.github.io/bulbul-samara-02/v021/voices.html';
const sleep=t=>new Promise(r=>setTimeout(r,t));
(async()=>{
 const expected=fs.readFileSync('site/v021/voices.html','utf8');
 let current=false;
 for(let i=0;i<32;i++){
   try{const r=await fetch(url+'?rev='+Date.now());if(r.ok&&await r.text()===expected){current=true;break}}catch{}
   await sleep(6000);
 }
 assert(current,'Publication not ready');
 const b=await pw.chromium.launch({channel:'chrome'});
 try{
  const p=await b.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true,locale:'ru-RU'});
  p.on('pageerror',e=>console.log('PAGE-ERROR',e.message));
  p.on('response',r=>{if(new URL(r.url()).pathname.endsWith('.mp3'))console.log('AUDIO',r.status(),r.headers()['content-type'])});
  const home=await p.goto(url);
  assert(home.ok());
  const buttons=p.locator('.play');assert.equal(await buttons.count(),5);
  const bad=[];
  for(let i=0;i<5;i++){
   await buttons.nth(i).tap();
   try{await p.waitForFunction(n=>{const a=document.querySelectorAll('section')[n].audio;return a.error||a.currentTime>.8},i,{timeout:12500})}catch{}
   const x=await p.evaluate(n=>{const el=document.querySelectorAll('section')[n],a=el.audio;return {name:el.querySelector('h2').innerText,duration:a.duration,elapsed:a.currentTime,playing:[...document.querySelectorAll('section')].filter(e=>!e.audio.paused).length,width:document.documentElement.scrollWidth,error:a.error?.message||el.querySelector('.error').textContent}},i);
   console.log('PREVIEW',i+1,JSON.stringify(x));
   if(x.elapsed<.7||x.playing!==1||x.width>375||x.error)bad.push(i+1);
  }
  await buttons.nth(4).tap();
  await p.locator('.like').first().tap();
  assert((await p.locator('#selection').innerText()).includes('Маруся'));
  await p.locator('.like').first().tap();assert.equal(await p.locator('#selection').innerText(),'');
  console.log('FAVORITES OK');assert.deepEqual(bad,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
