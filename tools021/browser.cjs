const fs=require('fs'),pw=require('playwright-core');
(async()=>{
 const browser=await pw.chromium.launch({channel:'chrome',args:['--autoplay-policy=no-user-gesture-required']});
 try{
 const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ru-RU'});
 p.on('pageerror',e=>console.log(String(e)));
 await p.goto('http://127.0.0.1:8331/v021/');
 const cases=JSON.parse(fs.readFileSync('tools021/cases.json'));
 const data=await p.evaluate(async rows=>{
  const inputs=await (await fetch('inputs.json')).json(),out=[];
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const wait=async(fn,sec=10)=>{for(let i=0;i!=sec*40;i++){if(fn())return true;await sleep(25)}return false};
  const a=new AudioContext({sampleRate:16000});await a.resume();
  const decoded={};
  for(const [t,file] of Object.entries(inputs))decoded[t]=await a.decodeAudioData(await (await fetch('sounds/'+file)).arrayBuffer());
  const start=performance.now();await loadSpeech();const loadMs=Math.round(performance.now()-start);
  let dest;
  Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{dest=a.createMediaStreamDestination();return dest.stream}});
  let play=0;
  document.addEventListener('playing',()=>play=performance.now(),true);
  const original=HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play=function(){this.addEventListener('playing',()=>play=performance.now(),{once:true});return original.call(this)};
  for(const [name,goal,...phrases] of rows){
   init();const turns=[];let interrupted=false;
   $('talk').click();await wait(()=>phase==='talking');
   await sleep(350);
   if(name==='Перебивание'){interrupted=phase==='talking';$('talk').click()}
   for(const t of phrases){
    const ready=await wait(()=>$('status').textContent==='Слушаю…'&&node021,25);
    if(!ready){turns.push({t,error:$('alert').textContent||$('status').textContent});break}
    await sleep(210);const n=desk.turns.length;play=0;
    const clip=a.createBufferSource();clip.buffer=t?decoded[t]:a.createBuffer(1,16000,16000);clip.connect(dest);
    clip.start();const last=performance.now()+clip.buffer.duration*1000;
    const got=await wait(()=>desk.turns.length!==n||!listen,21);
    const delay=Math.round(performance.now()-last);
    const heard=desk.turns[n]?.text||'';
    if(heard)await wait(()=>play,4);
    turns.push({t,heard,tag:desk.tag,delay,voice:play?Math.round(play-last):null,warning:$('alert').textContent});
    if(!got||!heard||block())break
   }
   const ok=goal==='silent'?desk.count===0&&turns[0].heard===''&&/Не слышно/.test(turns[0].warning):desk.tag===goal&&desk.count===(['done','duplicate'].includes(goal)?1:0)&&(name!=='Перебивание'||interrupted);
   out.push({name,goal,ok,turns,visits:desk.count});end()
  }
  return {loadMs,width:document.documentElement.scrollWidth,out}
 },cases);
 fs.writeFileSync('site/v021/test.json',JSON.stringify(data,null,2));
 console.log(JSON.stringify(data))
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)})
