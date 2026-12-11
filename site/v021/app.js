'use strict';
const $=id=>document.getElementById(id), SR=window.SpeechRecognition||window.webkitSpeechRecognition, syn=window.speechSynthesis;
let desk,call=false,listen=false,phase='',gen=0,rec=null,timer=0,watch=0,utt=null,hearAgain=0,lastInput='',lastAt=0;
let stream=null,ctx=null,frame=0,monitor=0,clip=null,played=0,closed=false;
const block=()=>desk.state.task||desk.state.stop||desk.tag==='bye';
const add=(e,t,cls='',txt='')=>{const n=document.createElement(t);n.className=cls;n.textContent=txt;e.append(n);return n};
const sayStatus=(p,msg,label)=>{phase=p;$('sea').className='sea '+p;$('status').textContent=msg;$('action').textContent=label;$('hang').hidden=!call;$('talk').hidden=!!block()&&p!=='talking';document.body.classList.toggle('active',call)};
const warn=t=>{$('alert').textContent=t;$('alert').hidden=!t};
function micOff(){resetCapture();monitor++;cancelAnimationFrame(frame);if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;if(ctx)ctx.close().catch(()=>{});ctx=null}
function cancel(){
 gen++;clearTimeout(timer);clearTimeout(watch);micOff();
 const old=rec;rec=null;try{old?.abort()}catch{}
 if(clip){clip.onended=null;clip.onerror=null;clip.pause();clip=null}
 if(utt){utt.onend=utt.onerror=utt.onstart=null;utt=null}try{syn?.cancel()}catch{}
 $('live').hidden=true;
}
function idle(){if(block()){call=listen=false;sayStatus('','Учебный разговор завершён','Начать заново');return}
 sayStatus('',call?'Можно говорить по кнопке':closed?'Разговор завершён':'Готова к разговору',call?'Говорить':closed?'Новый разговор':'Начать разговор')}
function end(){cancel();call=listen=false;closed=true;warn('');idle();$('phrase').disabled=true;$('typing').hidden=true;$('hints').replaceChildren()}
function init(){cancel();$('detail').textContent='';desk=voiceDesk();closed=call=listen=false;lastAt=0;lastInput='';hearAgain=0;warn('');$('mode').value='ok';$('phrase').value='';$('phrase').disabled=false;render(desk.begin());idle()}
function render(res){
 const view=$('transcript');view.replaceChildren();
 for(const t of desk.turns){const b=add(view,'div','turn '+(t.who==='bot'?'bot':'you'));add(b,'small','',t.who==='bot'?'ИИшечка':'Вы');add(b,'p','',t.text)}
 if(desk.turns.length===1){const hint=add(view,'div','sample');add(hint,'b','','Попробуйте сказать');add(hint,'span','','«Ребёнку два года. Хотим в бассейн во вторник после обеда».')}
 $('hints').replaceChildren();
 if(!block())for(const h of res.hints){const b=add($('hints'),'button','',h);b.onclick=()=>send(h)}
 let extra=$('extra');extra.hidden=true;extra.replaceChildren();
 if(desk.state.task){
   extra.hidden=false;add(extra,'strong','',desk.state.stop?'Запрет связи':desk.state.owner?'Принято дежурным':'Передача администратору');
   add(extra,'div','',desk.state.reason+' · Только в тренажёре');
   if(!desk.state.owner&&!desk.state.stop){let b=add(extra,'button','','Принять как администратор');b.onclick=()=>{cancel();desk.take();render(res);idle()}}
 }else if(desk.count&&desk.state.done){extra.hidden=false;extra.textContent='Учебный визит '+desk.state.result.member+' · Всего по запросу '+desk.count}
 $('typing').hidden=!!block();view.scrollTop=desk.turns.length===1?0:view.scrollHeight
}
function populate(){
 let all=syn?.getVoices?.()||[],sel=$('voices'),v=sel.value;sel.length=1;
 for(const voice of all.filter(v=>/^ru\b/i.test(v.lang))){let opt=add(sel,'option','',voice.name);opt.value=voice.voiceURI}
 if([...sel.options].some(x=>x.value===v))sel.value=v
}
function fallback(msg){listen=false;warn(msg+' Можно использовать микрофон клавиатуры или написать ответ.');idle()}
function hear(){
 if(call&&!block()&&!closed&&$('engine').value==='local'){cancel();localHear();return}
 if(!call||block()||closed){idle();return}
 cancel();if(!SR){fallback('В этом браузере нет распознавания речи.');return}
 let id=gen, r,done=false,partial='',message='';
 const valid=()=>id===gen&&r===rec&&!closed;
 try{
  r=rec=new SR();r.lang='ru-RU';r.interimResults=true;r.maxAlternatives=1;r.continuous=false;
  sayStatus('listening','Включаю микрофон…','Пауза');
  r.onstart=()=>{if(valid()){warn('');sayStatus('listening','Слушаю…','Пауза')}};
  r.onspeechend=()=>{if(valid()&&!done)sayStatus('listening','Распознаю…','Пауза')};
  r.onresult=e=>{
   if(!valid()||done)return;
   let final='';partial='';
   for(let i=0;i<e.results.length;i++){let item=e.results[i];if(item.isFinal)final+=' '+item[0].transcript;else partial+=' '+item[0].transcript}
   $('live').textContent=partial;$('live').hidden=!partial;
   if(final.trim()){done=true;
    let certainty=e.results[e.results.length-1][0].confidence;
    $('detail').textContent='Вы сказали «'+final.trim()+'»';if(certainty>0&&certainty<.45){cancel();$('phrase').value=final.trim();fallback('Проверьте распознанную фразу и нажмите отправку.');return}
    hearAgain=0;let t=final.trim();
    if(t===lastInput&&Date.now()-lastAt<1500){cancel();idle();return}
    lastInput=t;lastAt=Date.now();send(t)
   }
  };
  r.onerror=e=>{if(valid()){message=e.error;warn('Chrome · '+message)}};
  r.onend=()=>{
   if(!valid()||done)return;
   rec=null;clearTimeout(watch);$('live').hidden=true;
   if(message&&message!=='no-speech'&&message!=='aborted'){
     fallback(({'not-allowed':'Разрешите микрофон и распознавание в настройках браузера.','audio-capture':'Микрофон недоступен.','network':'Сервис распознавания недоступен.','service-not-allowed':'Браузер запретил распознавание.','language-not-supported':'Браузер не поддерживает русский язык.'})[message]||'Не удалось разобрать речь.');return
   }
   if(partial.trim()){$('phrase').value=partial.trim();fallback('Реплика прервалась. Проверьте текст.');return}
   if(listen&&++hearAgain<2){timer=setTimeout(hear,360);return}
   fallback('Не расслышала. Нажмите «Говорить», чтобы продолжить.')
  };
  watch=setTimeout(()=>{if(valid()){cancel();fallback('Время ожидания истекло.')}},21000);
  r.start()
 }catch{cancel();fallback('Не удалось запустить микрофон.')}
}
async function barge(){
 if(!$('vad').checked||!call||block())return;
 let turn=monitor;
 try{
   const AC=window.AudioContext||window.webkitAudioContext;ctx=new AC();await ctx.resume();
   if(turn!==monitor)return;
   let s=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:false}});
   if(turn!==monitor){s.getTracks().forEach(t=>t.stop());return}
   stream=s;let meter=ctx.createAnalyser();meter.fftSize=1024;ctx.createMediaStreamSource(s).connect(meter);
   const samples=new Float32Array(meter.fftSize);let high=0,noise=0,started=performance.now();
   function loop(now){
    if(turn!==monitor)return;
    meter.getFloatTimeDomainData(samples);let v=0;for(let x of samples)v+=x*x;
    v=Math.sqrt(v/samples.length);if(now-started<360)noise=Math.max(noise,v);
    else if(v>Math.max(.044,noise*1.9)){
     high=high||now;if(now-high>150){interrupt();return}
    }else high=0;
    frame=requestAnimationFrame(loop)
   }
   frame=requestAnimationFrame(loop)
 }catch{if(turn===monitor){micOff();warn('Перебивание голосом недоступно. Нажмите «Перебить».')}}
}
function interrupt(){cancel();if(!call||block()){idle();return}listen=true;hearAgain=0;hear()}
function verbal(s){return s.replaceAll('ИИшечка','Иишечка').replaceAll('Лукачева, 10','улица Лукачева, дом десять').replaceAll('13 декабря','тринадцатого декабря').replaceAll('15 декабря','пятнадцатого декабря').replaceAll('11:30','одиннадцать тридцать').replaceAll('16:30','шестнадцать тридцать').replaceAll('16:00','шестнадцать часов').replaceAll('1 200','тысячу двести').replaceAll('1 500','тысячу пятьсот')}
function speak(text,probe=false){
 cancel();let id=gen,finished=false,started=false;
 function finish(){
  if(gen!==id||finished)return;finished=true;micOff();clearTimeout(watch);utt=null;clip=null;
  if(!probe&&call&&listen&&!block()&&$('auto').checked){sayStatus('','Готовлю микрофон…','Говорить');timer=setTimeout(hear,320)}else idle()
 }
 function fail(){
  if(gen!==id||finished)return;
  if(utt){utt.onstart=utt.onerror=utt.onend=null;utt=null;syn.cancel()}
  let asset=window.SAMPLE_MAP?.[text.trim()];
  if(asset&&!clip){
   clip=new Audio('./sounds/'+asset);clip.onended=finish;clip.onerror=()=>{if(id===gen){warn('Не удалось включить резервный звук.');finish()}};
   clip.play().then(()=>{if(gen===id){warn('Системный голос не сработал. Звучит резервный синтезатор.');watch=setTimeout(finish,35000)}}).catch(()=>{if(gen===id){warn('Звук заблокирован. Проверьте голос в настройках.');finish()}});return
  }
  warn('Установите русский голос в настройках телефона. Ответ доступен в тексте.');finish()
 }
 if(!text||(!$('vocal').checked&&!probe)){finish();return}
 sayStatus('talking','Отвечаю…',block()||!call?'Остановить':'Перебить');
 if(!probe)barge();
 const asset=window.SAMPLE_MAP?.[text.trim()];
 if(asset&&!$('voices').value){
   const player=clip=new Audio('sounds/'+asset);
   player.playbackRate=Number($('rate').value);
   player.onended=finish;
   player.onerror=()=>{if(gen===id&&!finished){warn('Не удалось загрузить голос. Проверьте подключение.');finish()}};
   player.play().then(()=>{if(id===gen&&!finished)watch=setTimeout(finish,45000)}).catch(()=>{if(id===gen&&!finished){warn('Звук не запустился. Нажмите «Проверить звук» в настройках.');finish()}});
   return
 }
 if(!syn||!window.SpeechSynthesisUtterance){fail();return}
 try{
  let voices=syn.getVoices(),ru=voices.filter(v=>/^ru\b/i.test(v.lang));
  if(voices.length&&!ru.length){fail();return}
  let selected=ru.find(v=>v.voiceURI===$('voices').value)||ru.find(v=>v.localService)||ru[0];
  utt=new SpeechSynthesisUtterance(verbal(text));utt.lang='ru-RU';utt.rate=Number($('rate').value);utt.pitch=text.endsWith('?')?1.05:1;
  if(selected)utt.voice=selected;
  utt.onend=finish;utt.onerror=fail;
  utt.onstart=()=>{if(id!==gen)return;started=true;clearTimeout(watch);watch=setTimeout(()=>{if(gen===id){syn.cancel();finish()}},Math.max(10000,text.length*180+9000))};
  watch=setTimeout(()=>{if(!started)fail()},3800);syn.resume();syn.speak(utt)
 }catch{fail()}
}
function send(x){
 const t=x.trim();if(!t||block()||closed)return;
 cancel();warn('');$('phrase').value='';hearAgain=0;
 let res=desk.handle(t);if(['done','review'].includes(res.tag)||res.reply.includes('Место уже заняли'))$('mode').value='ok';
 render(res);speak(res.reply)
}
$('talk').onclick=()=>{
 if(phase==='talking'){interrupt();return}
 if(phase==='listening'){cancel();listen=false;idle();return}
 if(closed||block())init();
 warn('');hearAgain=0;listen=true;
 if(!call){try{prepareAudio()}catch{}call=true;if(desk.turns.length===1)speak(desk.turns[0].text);else hear()}
 else hear()
};
$('hang').onclick=end;$('clear').onclick=init;$('typing').onsubmit=e=>{e.preventDefault();send($('phrase').value)};
$('phrase').onfocus=()=>{if(phase==='listening'||phase==='talking'||call){cancel();listen=false;idle()}};
const dict={age:'Уточнение возраста',hello:'Приветствие',confirm:'Запрос подтверждения',offer:'Подбор',done:'Результат сверён',duplicate:'Повтор',human:'Сотрудник',price:'Учебный тариф',medical:'Вопрос о здоровье',kids:'Несколько детей',center:'Другой филиал',review:'Ручная проверка',stop:'Запрет связи',empty:'Нет мест',busy:'Занят',clarify:'Уточнение',services:'Услуги',addresses:'Адреса',cancel:'Отказ',bye:'Завершение'};
function show(settings){
 cancel();listen=false;idle();$('settings').hidden=!settings;$('journal').hidden=settings;
 $('title').textContent=settings?'Голос и сценарий':'Журнал действий';
 if(!settings){let j=$('journal');j.replaceChildren();add(j,'strong','','Попыток '+desk.ops+' · Учебных результатов '+desk.count);
 for(const row of desk.logs)add(j,'div','event',row.n+' · '+row.action+(row.why?' — '+(dict[row.why]||row.why):''))}
 $('modal').showModal()
}
$('pref').onclick=()=>show(true);$('audit').onclick=()=>show(false);
$('close').onclick=()=>$('modal').close();$('modal').onclose=()=>{cancel();idle()};
$('rate').oninput=()=>$('rateLabel').textContent=Number($('rate').value).toFixed(2).replace('.',',')+'×';
$('mode').onchange=e=>desk.experiment(e.target.value);
$('tryVoice').onclick=()=>speak(voiceDesk().begin().reply,true);
window.addEventListener('pagehide',()=>{cancel();listen=false;call=false});
document.addEventListener('visibilitychange',()=>{if(document.hidden){cancel();listen=false;call=false;idle()}});
syn?.addEventListener?.('voiceschanged',populate);populate();init();
