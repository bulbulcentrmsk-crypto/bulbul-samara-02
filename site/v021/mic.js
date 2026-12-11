// Embedded Russian STT. One recognizer for one turn. No audio uploads.
let modelReady, audioBus, node021, decoder, micSource, getLevel, micTimer;
function prepareAudio(){
 if(!audioBus||audioBus.state==='closed')audioBus=new (window.AudioContext||window.webkitAudioContext)({sampleRate:16000});
 if(audioBus.state!=='running')audioBus.resume().catch(()=>{});
}
function resetCapture(){
 clearTimeout(micTimer);
 if(node021){node021.onaudioprocess=null;node021.disconnect();node021=null}
 if(micSource){micSource.disconnect();micSource=null}
 if(decoder){decoder.remove();decoder=null}
 $('volume').value=0;
}
function loadSpeech(){
 if(!modelReady)modelReady=new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(Error('model')),90000);
  Vosk.createModel(new URL('model.tar.gz',location.href).href,-1).then(m=>{clearTimeout(timeout);resolve(m)},err=>{clearTimeout(timeout);reject(err)})
 }).catch(e=>{modelReady=null;throw e});
 return modelReady;
}
function localError(err){
 const m={NotAllowedError:'Нет разрешения. В Chrome откройте настройки этого сайта и разрешите микрофон.',NotFoundError:'Микрофон не найден.',NotReadableError:'Микрофон занят. Закройте другие приложения для звонков.',AbortError:'Микрофон отключён.',model:'Не загрузился русский словарь. Проверьте сеть или выберите распознавание Chrome.',audio:'Браузер приостановил звук. Нажмите «Говорить».',timeout:'Микрофон не отвечает. Проверьте разрешение Chrome и Android.',silent:'Не слышно речи. Проверьте уровень сигнала и повторите.',unclear:'Не разобрал фразу. Скажите ещё раз.',engine:'Локальный движок недоступен. Выберите распознавание Chrome в настройках.'};
 cancel();fallback(m[err?.name]||m[err?.message]||m.engine);
}
async function localHear(probe=false){
 const v=gen, valid=()=>v===gen;
 let chunks=0,peak=0,voiced=0,tail=0,finalizing=false,text='';
 const endError=k=>{if(valid())localError(Error(k))};
 function arm(ms,k){clearTimeout(micTimer);micTimer=setTimeout(()=>endError(k),ms)}
 try{
  prepareAudio();
  sayStatus('listening',probe?'Проверка микрофона…':'Запрашиваю микрофон…','Пауза');
  arm(25000,'timeout');
  const s=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1},video:false});
  if(!valid()){s.getTracks().forEach(t=>t.stop());return}
  stream=s;const track=stream.getAudioTracks()[0];
  track.onended=()=>endError('timeout');
  $('detail').textContent='Доступ разрешён';
  let model;
  if(!probe){
   sayStatus('listening','Готовлю русский словарь…','Пауза');arm(96000,'model');
   try{model=await loadSpeech()}catch{endError('model');return}
   if(!valid())return;
  }
  arm(4800,'audio');
  await audioBus.resume();
  if(!valid())return;
  const sr=audioBus.sampleRate;
  if(!probe){
   decoder=new model.KaldiRecognizer(sr);
   decoder.on('error',()=>endError('engine'));
   decoder.on('partialresult',msg=>{
    if(!valid()||finalizing)return;
    const part=msg.result?.partial?.trim();
    if(part){text=part;live(part);$('detail').textContent='Слышу речь · русский'}
   });
   decoder.on('result',msg=>{
    if(!valid())return;
    const full=msg.result?.text?.trim()||'';
    if(!full&&!finalizing)return;
    if(!full){endError('unclear');return}
    live(full);sayStatus('listening','Распознаю…','Пауза');
    cancel();live(full);$('detail').textContent='Вы сказали «'+full+'»';
    const now=gen;
    timer=setTimeout(()=>{if(now===gen){hearAgain=0;send(full)}},220)
   })
  }
  micSource=audioBus.createMediaStreamSource(stream);
  node021=audioBus.createScriptProcessor(2048,1,1);
  node021.onaudioprocess=e=>{
   if(!valid()||finalizing)return;
   const ar=e.inputBuffer.getChannelData(0);let sum=0;for(const f of ar)sum+=f*f;
   const level=Math.sqrt(sum/ar.length),dt=ar.length/sr;
   peak=Math.max(peak,level);$('volume').value=Math.min(1,level*10);
   if(!chunks++){arm(probe?7000:23000,'timeout');$('detail').textContent='Микрофон работает · '+sr+' Гц'}
   if(probe){
    $('detail').textContent='Скажите пару слов · пик '+Math.round(peak*1000)/10+'%';
    if(chunks*dt>=4){
     cancel();idle();$('detail').textContent=peak>.006?'Микрофон работает · сигнал есть':'Микрофон открыт, звук слишком тихий';$('micCheck').textContent='Повторить проверку'
    }
    return
   }
   try{decoder.acceptWaveform(e.inputBuffer)}catch{endError('engine');return}
   if(level>.009){voiced+=dt;tail=0}else tail+=dt;
   if(voiced>.12&&tail>.48)sayStatus('listening','Распознаю…','Пауза');
   else if(voiced>.12&&tail<.1)sayStatus('listening','Слушаю…','Пауза');
   if((voiced>.12&&tail>1.1)||chunks*dt>15){
    if(peak<.006){endError('silent');return}
    finalizing=true;arm(6000,'unclear');decoder.retrieveFinalResult()
   }
  };
  micSource.connect(node021);node021.connect(audioBus.destination);
  sayStatus('listening',probe?'Скажите пару слов…':'Слушаю…','Пауза')
 }catch(err){if(valid())localError(err)}
}
function live(text){$('live').textContent=text;$('live').hidden=!text}
window.addEventListener('DOMContentLoaded',()=>{$('micCheck').onclick=()=>{cancel();listen=false;warn('');$('modal').close();setTimeout(()=>{if(!document.hidden&&!closed&&!block()){cancel();localHear(true)}},100)};});
