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
  let dest,deny=false;
  Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{if(deny)throw new DOMException('test','NotAllowedError');dest=a.createMediaStreamDestination();return dest.stream}});
  let play=0;
  document.addEventListener('playing',()=>play=performance.now(),true);
  const original=HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play=function(){this.addEventListener('playing',()=>play=performance.now(),{once:true});return original.call(this)};
  init();deny=true;const empty=desk.count;await localHear(true);
  const blocked=$('alert').textContent.includes('Нет разрешения')&&desk.count===empty;
  deny=false;init();
  rows.push(['Неразборчивый звук','noise','~']);
  for(const [name,goal,...phrases] of rows){
   init();const turns=[];let interrupted=false;
   $('talk').click();await wait(()=>phase==='talking');
   await sleep(350);
   if(name==='Перебивание'){interrupted=phase==='talking';$('talk').click()}
   for(const t of phrases){
    const ready=await wait(()=>$('status').textContent==='Слушаю…'&&node021,25);
    if(!ready){turns.push({t,error:$('alert').textContent||$('status').textContent});break}
    await sleep(210);const n=desk.turns.length;play=0;let rendered=0;
    const observer=new MutationObserver(()=>{if(!rendered&&desk.turns.length>n)rendered=performance.now()});
    observer.observe($('transcript'),{childList:true});
    const clip=a.createBufferSource();clip.buffer=t&&t!=='~'?decoded[t]:a.createBuffer(1,16000,16000);
    if(t==='~'){
      const ar=clip.buffer.getChannelData(0);
      for(let i=0;i<ar.length;i++)ar[i]=.055*Math.sin(i*.22)+.021*Math.sin(i*.83)
    }
    clip.connect(dest);
    clip.start();const last=performance.now()+clip.buffer.duration*1000;
    const got=await wait(()=>desk.turns.length!==n||!listen,21);
    observer.disconnect();const delay=Math.round((rendered||performance.now())-last);
    const heard=desk.turns[n]?.text||'';
    if(heard)await wait(()=>play,4);
    turns.push({t:t==='~'?'Синтетический шум':t,heard,reply:desk.turns[n+1]?.text||'',tag:desk.tag,delay,voice:play?Math.round(play-last):null,warning:$('alert').textContent});
    if(!got||!heard||block())break;
    // Keep the original input. After an explicit request, simulate a parent repeating the consent in full.
    if(['done','duplicate'].includes(goal)&&t==='Да'&&['offer','confirm'].includes(desk.tag)&&desk.turns[n+1]?.text.includes('Повторите, пожалуйста, полную фразу')){
      phrases.splice(turns.length,0,'Да подтверждаю')
    }
   }
   const all=turns.length===phrases.length&&turns.every(x=>!!x.heard&&x.voice!==null);
   const ok=goal==='noise'?desk.count===0&&turns[0].heard===''&&/Не разобрал|Не слышно/.test(turns[0].warning):goal==='silent'?desk.count===0&&turns[0].heard===''&&/Не слышно/.test(turns[0].warning):all&&desk.tag===goal&&(name!=='Инструктор'||/Вера/.test(turns[0].reply))&&(name!=='Изменить время'||/16:30/.test(turns.at(-1).reply))&&(name!=='Запись младенца'||/ванн/.test(turns[0].reply))&&desk.count===(['done','duplicate'].includes(goal)?1:0)&&(name!=='Перебивание'||interrupted);
   out.push({name,goal,ok,turns,visits:desk.count});end()
  }
  return {blocked,loadMs,width:document.documentElement.scrollWidth,out}
 },cases);
 fs.writeFileSync('site/v021/test.json',JSON.stringify(data,null,2));
 console.log(JSON.stringify(data))
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)})
