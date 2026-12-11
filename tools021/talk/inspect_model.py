from pathlib import Path as P
import os,sys,subprocess as sp,hashlib,json,time
import numpy as np
from vosk_tts import Model,Synth
name='vosk-model-tts-ru-0.9-multi'
def trigger():
    sp.run(['curl','--fail','--retry','3','-sSL','https://alphacephei.com/vosk/models/'+name+'.zip','-o','ru-voices.zip'],check=True)
    print('META SHA',hashlib.sha256(P('ru-voices.zip').read_bytes()).hexdigest())
    assert hashlib.sha256(P('ru-voices.zip').read_bytes()).hexdigest()=='0aa332451ce46bfdbd620e74765fc16a4087988067c299969121ed0f8ed5bdf2'
    sp.run(['unzip','-q','ru-voices.zip'],check=True)
    print('META FILES',[(str(x),x.stat().st_size) for x in P(name).rglob('*') if x.is_file()][:14])
    if sys.argv[1]!='inspect':return
    m=Model(model_path=name);s=Synth(m)
    print('META CONFIG',{k:str(v)[:120] for k,v in m.config.items() if k not in ['phoneme_id_map','phoneme_map','espeak']})
    print('META INPUTS',[(x.name,x.type,x.shape) for x in m.onnx.get_inputs()])
    for id in range(5):
        clock=time.perf_counter()
        out=s.synth_audio('Здравствуйте! Добро пожаловать в Буль-Буль! Подскажите, сколько вашему малышу месяцев или лет? Я помогу подобрать занятие и удобное время',speaker_id=id)
        ms=round(1000*(time.perf_counter()-clock))
        f=[]
        for i in range(0,len(out)-1024,512):
            w=out[i:i+1024].astype('float32')/32768
            if np.mean(w**2)<.00045:continue
            a=np.correlate(w,w,'full')[1023:]
            lag=int(np.argmax(a[65:266]))+65
            if a[lag]>.46*a[0]:f.append(22050/lag)
        print('VOICE',id,ms,round(len(out)/22050,2),np.percentile(f,[10,50,90]).round(1))
if __name__=='__main__':trigger()
