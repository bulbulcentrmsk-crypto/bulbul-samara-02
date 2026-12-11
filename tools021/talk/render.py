from inspect_model import P,sp,sys,np,Model,Synth,time,json,name,hashlib
import re, imageio_ffmpeg, vosk, wave
from scipy.signal import resample_poly
from scipy.io.wavfile import write
import shutil
from time import perf_counter as clock
base=P('site/v021'); folder=P('tools021/talk'); root=base/'lab';root.mkdir(exist_ok=True)
shutil.copyfile(folder/'session.js',root/'session.js')
a=json.loads((folder/'session.js').read_text().split('=',1)[1].split(';\n')[0])
sr=22050
def silence(sec):return np.zeros(int(sr*sec),np.int16)
def elapsed(t):return round(1000*(clock()-t))
def clean(w):
    w=w.astype('float64')/32768
    idx=np.where(abs(w)>.009)[0]
    assert len(idx)>500
    w=w[max(0,idx[0]-600):idx[-1]+1050]
    w*=min(.122/np.sqrt((w*w).mean()),.947/max(abs(w)))
    return np.round(w*32767).astype('int16')
def save(path,w):
    sp.run([imageio_ffmpeg.get_ffmpeg_exe(),'-loglevel','error','-y','-f','s16le','-ar',str(sr),'-ac','1','-i','pipe:0','-codec:a','libmp3lame','-b:a','96k',str(root/path)],input=w.tobytes(),check=True)
    return round(len(w)/sr,2)
def tone(wav):
    values=[]
    for i in range(0,len(wav)-1024,256):
        w=wav[i:i+1024].astype('float64')/32768
        w-=w.mean()
        if np.mean(w*w)<.00045:continue
        r=np.correlate(w,w,'full')[1023:]
        peaks=[j for j in range(61,221) if r[j]>r[j-1] and r[j]>=r[j+1]]
        if not peaks:continue
        j=max(peaks,key=lambda j:r[j])
        if r[j]>.48*r[0]:values.append(sr/j)
    return np.percentile(values,[10,50,90]).round().astype('int').tolist()
def pause(wav):
    v=wav[:len(wav)//220*220].astype('float64').reshape(-1,220)
    mask=np.sqrt(np.mean(v*v,axis=1))<345
    groups=np.diff(np.where(np.r_[True,~mask,True])[0])-1
    return round(np.sum(groups[groups>=15])*220/sr,2)
print('META MODEL', (P(name)/'README.md').read_text()[:500].replace('\n',' / '))
sp.run(['tar','xzf',str(base/'model.tar.gz')],check=True)
vosk.SetLogLevel(-1); recog=vosk.Model('model')
start=clock()
m=Model(model_path=name);s=Synth(m)
cold=elapsed(start)
assert all(m.config['speaker_id_map']['female_'+str(i)]==i for i in range(3))
print('META model ready',cold)
def raw(text,i):
    text=text.replace('«','').replace('»','').replace('—',',')
    return s.synth_audio(text,speaker_id=i,noise_level=.66,duration_noise_level=.53,speech_rate=[1.055,.94,1.,1.,1.][i])
def hear(w):
    r=vosk.KaldiRecognizer(recog,16000)
    b=resample_poly(w.astype('float32'),320,441).clip(-32767,32767).astype('<i2').tobytes()
    texts=[]
    for pos in range(0,len(b),4096):
        if r.AcceptWaveform(b[pos:pos+4096]):texts.append(json.loads(r.Result())['text'])
    start=clock()
    texts.append(json.loads(r.FinalResult())['text'])
    return ' '.join(filter(None,texts)),elapsed(start)
def sentence(t,i):
    words=re.split(r'(?<=[.!?])\s+',t)
    y=[];chunks=[]
    for phrase in words:
        start=clock()
        w=clean(raw(phrase,i));chunks.append(elapsed(start))
        if y:y.append(silence(.16))
        y.append(w)
    return np.concatenate(y),chunks
def parent(lines):
    for man in [4,3]:
        x=[];heard=[]
        for j,t in enumerate(lines):
            w=clean(raw(t,man))
            h,ms=hear(w)
            print('DATA input',man,j,h)
            x.append(w);heard.append(h)
        out=sp.run(['node',str(folder/'agent.cjs')],text=True,input=''.join(json.dumps(t)+'\n' for t in heard),capture_output=True,check=True)
        tags=[json.loads(l)['label'] for l in out.stdout.splitlines()]
        print('DATA intents',tags)
        if tags==['bath','length','offer','later']:return man,x
    return None
reference=a['parents']
trial=parent(reference)
if not trial:
    reference=['Ребёнку один месяц','Сколько времени занимает занятие?','В воскресенье','Мы пока подумаем']
    trial=parent(reference)
assert trial,'ASR did not produce the four intended branches'
man,parents=trial
for j,w in enumerate(parents):write(str(root/f'parent{j}.wav'),sr,w)
report=dict(model=name,loadMs=cold,parents=reference,male=man,variants=[],phrases={},sources=['https://github.com/alphacep/vosk-tts','https://alphacephei.com/vosk/models/'+name+'.zip'])
for i in range(3):
    start=clock()
    child=sp.Popen(['node',str(folder/'agent.cjs')],text=True,stdout=sp.PIPE,stdin=sp.PIPE)
    hi,tm=sentence(a['intro'],i)
    dur=save(f'hello{i}.mp3',hi)
    greetingText,_=hear(hi)
    record=dict(id=i,hello=dur,helloMs=tm,asrHello=greetingText,turns=[])
    print('VOICE',i,'greeting',dur,tm,greetingText)
    both=[];woman=[];history=[]
    for j,w in enumerate(parents):
        t,ms=hear(w)
        start=clock()
        child.stdin.write(json.dumps(t)+'\n');child.stdin.flush()
        d=json.loads(child.stdout.readline())
        logicMs=elapsed(start)
        assert d['label']==['bath','length','offer','later'][j] and d['visits']==0,(d,t)
        f,chunks=sentence(d['text'],i)
        first=ms+logicMs+chunks[0]
        tts=elapsed(start)-logicMs
        item=dict(input=t,reply=d['text'],label=d['label'],finalMs=ms,logicMs=logicMs,ttsMs=chunks,firstMs=first,fullMs=tts,duration=round(len(f)/sr,2),parentSeconds=round(len(w)/sr,2),start=round(sum(map(len,both))/sr,2))
        record['turns'].append(item)
        woman.append(f)
        print('DETAIL reply',i,j,first,tts,item['duration'],d['label'])
        both.extend([w,silence(first/1000),f,silence(.37)])
        save(f'{i}-{d["label"]}.mp3',f)
    child.stdin.close();child.wait()
    voice=np.concatenate(woman)
    record.update(dialog=save(f'call{i}.mp3',np.concatenate(both)),tone=tone(voice),pause=pause(voice),syllables=round(sum(len(re.findall('[аеёиоуыэюя]',t['reply'].lower())) for t in record['turns'])/(len(voice)/sr),2))
    record['median']=round(np.median([t['firstMs'] for t in record['turns']]))
    record['ttsMedian']=round(np.median([t['ttsMs'][0] for t in record['turns']]))
    report['variants'].append(record)
    print('RESULT',i,{k:record[k] for k in ['hello','dialog','median','ttsMedian','tone','pause','syllables']})
    assert 30<=record['dialog']<=60,record['dialog']
    (root/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=1))
# Audio for very fast on-device responses. No speech or text from users is sent to the build.
for k,t in a.items():
    if k=='parents':continue
    report['phrases'][t]=k
    if k in ['intro','bath','length','offer','later']:continue
    for i in range(3):
        save(f'{i}-{k}.mp3',sentence(t,i)[0])
(root/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=1))
shutil.copyfile(folder/'page.html',base/'talk.html')
print('RESULT assets',len(list(root.glob('*.mp3'))))
