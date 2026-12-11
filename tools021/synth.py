import time,json,wave,subprocess as sp,os
from pathlib import Path as P
from piper import PiperVoice
import imageio_ffmpeg
os.environ['OMP_NUM_THREADS']='2'
os.environ['OPENBLAS_NUM_THREADS']='1'
out=P('site/v021')
def model(name):
    base='https://huggingface.co/rhasspy/piper-voices/resolve/b955d4c0b44d917ff51af8cd5710545f874ccc54/ru/ru_RU/'+name+'/medium/ru_RU-'+name+'-medium.onnx'
    for ext in ['', '.json']:
        sp.run(['curl','--retry','3','-fsSL',base+ext,'-o',name+'.onnx'+ext],check=True)
    return PiperVoice.load(name+'.onnx')
bot=model('denis')
client=model('dmitri')
def render(engine,text,path):
    for k,v in [('ИИшечка','Иишечка'),('Иишечка','Иишечка'),('13 декабря','тринадцатого декабря'),('15 декабря','пятнадцатого декабря'),('11:30','одиннадцать тридцать'),('16:30','шестнадцать тридцать'),('16:00','шестнадцать часов'),('12:00','двенадцать часов'),('1 200','тысячу двести'),('1 500','тысячу пятьсот'),('45 минут','сорок пять минут'),('30 минут','тридцать минут'),('Лукачёва, 10','улице Лукачёва, дом десять')]:
        text=text.replace(k,v)
    start=time.perf_counter()
    with wave.open('tmp.wav','wb') as wav:
        engine.synthesize_wav(text,wav)
    elapsed=round((time.perf_counter()-start)*1000)
    sp.run([imageio_ffmpeg.get_ffmpeg_exe(),'-loglevel','error','-y','-i','tmp.wav','-ac','1','-ar','24000','-b:a','72k',str(path)],check=True)
    return elapsed
sounds=out/'sounds'
sounds.mkdir(exist_ok=True)
times=[]
mapping={}
for i,t in enumerate(json.load(open('prompts.json'))):
    name='hello.mp3' if i==0 else str(i)+'.mp3'
    mapping[t.strip()]=name
    times.append(render(bot,t,sounds/name))
(out/'samples.js').write_text('window.SAMPLE_MAP='+json.dumps(mapping,ensure_ascii=False))
# Reuse the same parent recordings whenever the text matches, even when updating the bot.
prior=json.loads((out/'inputs.json').read_text()) if (out/'inputs.json').exists() else {}
parents={}
for _,_,*turns in json.load(open('tools021/cases.json')):
    for t in turns:
        if t and t not in parents:
            file='test'+str(len(parents))+'.mp3'
            parents[t]=file
            if prior.get(t)!=file or not (sounds/file).is_file():
                render(client,t,sounds/file)
(out/'inputs.json').write_text(json.dumps(parents,ensure_ascii=False))
if times:
    (out/'synthesis.json').write_text(json.dumps(times))
