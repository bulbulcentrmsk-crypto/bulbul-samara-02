"""Two original speech renders, no voice reference, on the project's Linux runner."""
from pathlib import Path
import os,sys,json,time,subprocess as sp,concurrent.futures as cf,hashlib,re,shutil,random
TEXT="Здравствуйте! Добро пожаловать в Буль-Буль! Подскажите, сколько вашему малышу месяцев или лет? Я помогу подобрать занятие и удобное время"
MODEL="Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign"
REV="5ecdb67327fd37bb2e042aab12ff7391903235d3"
OUT=Path("site/v021/greeting")
WEIGHTS=Path("voice-design-weights")
FILES=["config.json","generation_config.json","merges.txt","model.safetensors","preprocessor_config.json","speech_tokenizer/config.json","speech_tokenizer/configuration.json","speech_tokenizer/model.safetensors","speech_tokenizer/preprocessor_config.json","tokenizer_config.json","vocab.json"]
SEED=260111
def cmd(*args,seconds=550):
    sp.run([str(a) for a in args],check=True,timeout=seconds)
def setup():
    pythons=sorted(Path(os.getenv('RUNNER_TOOL_CACHE','/opt/hostedtoolcache')).glob('Python/3.12.*/x64/bin/python3'))
    py=pythons[-1] if pythons else shutil.which('python3.12') or sys.executable
    cmd(py,'-m','venv','greeting-env')
    py=Path('greeting-env/bin/python')
    pip=[py,'-m','pip','--disable-pip-version-check','install','--no-cache-dir','-q']
    cmd(*pip,'--index-url','https://download.pytorch.org/whl/cpu','torch==2.8.0+cpu','torchaudio==2.8.0+cpu')
    cmd(*pip,'transformers==4.57.3','accelerate==1.12.0','numpy==2.2.6','librosa==0.11.0','soundfile==0.13.1','sox==1.5.0','onnxruntime==1.23.2','einops==0.8.1','imageio-ffmpeg==0.6.0','vosk==0.3.45','huggingface-hub==0.36.0')
    # The Gradio web UI is not used on the batch runner.
    cmd(*pip,'--no-deps','qwen-tts==0.1.1')
def weights(name):
    dst=WEIGHTS/name
    dst.parent.mkdir(parents=True,exist_ok=True)
    cmd('curl','--fail','--location','--silent','--show-error','--retry','3','--retry-all-errors','--max-time','400','https://huggingface.co/'+MODEL+'/resolve/'+REV+'/'+name,'-o',dst,seconds=840)
    print('Model file',name,dst.stat().st_size,flush=True)
    if name.endswith('.safetensors'): assert dst.stat().st_size>10**7
def main():
    with cf.ThreadPoolExecutor(max_workers=4) as pool:
        jobs=[pool.submit(setup)]+[pool.submit(weights,n) for n in FILES]
        for job in jobs: job.result()
    os.environ.update(HF_HUB_OFFLINE='1',TRANSFORMERS_OFFLINE='1',OMP_NUM_THREADS='4',MKL_NUM_THREADS='4',OPENBLAS_NUM_THREADS='1',TOKENIZERS_PARALLELISM='false')
    cmd('greeting-env/bin/python','-u',__file__,'render',seconds=1560)
    cmd('greeting-env/bin/python','-u',__file__,'evaluate',seconds=830)
def render():
    import numpy as np,torch,soundfile as sf
    from qwen_tts import Qwen3TTSModel
    caps=Path('/proc/cpuinfo').read_text()
    usebf='avx512_bf16' in caps or 'amx_bf16' in caps
    dtype=torch.bfloat16 if usebf else torch.float32
    torch.set_num_threads(min(os.cpu_count() or 2,4))
    torch.set_num_interop_threads(1)
    random.seed(SEED);np.random.seed(SEED);torch.manual_seed(SEED)
    print("Loading",MODEL,REV,"CPU",dtype,torch.get_num_threads(),flush=True)
    q=Qwen3TTSModel.from_pretrained(str(WEIGHTS),device_map='cpu',dtype=dtype,attn_implementation='sdpa')
    common="Speak fluent standard Russian. Clear, relaxed, animated studio speech addressed to a single parent. Articulate the word занятие in the singular, with a distinctly audible final е, followed by a short breath before continuing. No added words."
    styles=[
      "Native Russian woman about 29, cheerful and attentive, clear sweet mid-register voice with an audible smile. Express calm enthusiasm in the welcome and genuine curiosity in the question. Moderate tempo. ",
      "Native Russian woman around 36. Soft and comforting, warm soothing lower female register, kind and reassuring, clear and measured. Use gentle pauses like a thoughtful professional. ",
      "Молодая женщина, естественный московский говор, дружелюбный администратор. Улыбка в голосе, тёплая уверенная интонация. Очень ясная дикция. Говори с теплом, не спеша. ",
      "Взрослая женщина, носитель русского языка. Мягкий бархатный женский голос, чуть ниже среднего. Спокойно и участливо, без напора. Неторопливо, с очень чёткими окончаниями и естественными паузами. "]
    # Batch the autoregressive model and decode audio one item at a time to limit RAM.
    tok=q.model.speech_tokenizer
    decode=tok.decode
    def serial(items):
        waves=[]
        for item in items:
            wave,sr=decode([item])
            waves.append(wave[0])
        return waves,sr
    tok.decode=serial
    t=time.monotonic()
    print("Synthesizing a pair of takes per style",flush=True)
    with torch.inference_mode():
        waves,sr=q.generate_voice_design(text=[TEXT]*len(styles),language="Russian",
             instruct=[style+common for style in styles],temperature=.84,top_p=.92,
             subtalker_temperature=.83,max_new_tokens=238)
    print('Rendered in',round(time.monotonic()-t,1),'seconds',sr,'Hz',flush=True)
    for i,w in enumerate(waves):
        assert np.isfinite(w).all()
        sf.write('take'+str(i)+'.wav',w,sr,subtype='PCM_16')
        print('Take',i,round(len(w)/sr,3))
def evaluate():
    import numpy as np, imageio_ffmpeg as ff,vosk
    # Reuse the pilot's Russian recognizer for a rough intelligibility check.
    Path('asr').mkdir(exist_ok=True)
    cmd('tar','xzf','site/v021/model.tar.gz','-C','asr')
    vosk.SetLogLevel(-1)
    recognizer=vosk.Model('asr/model')
    OUT.mkdir(parents=True,exist_ok=True)
    def words(s): return re.findall('[а-я]+',s.lower().replace('ё','е'))
    def distance(a,b):
        row=list(range(len(b)+1))
        for x in a:
            nr=[row[0]+1]
            for j,y in enumerate(b): nr.append(min(row[j]+(x!=y),nr[-1]+1,row[j+1]+1))
            row=nr
        return row[-1]
    candidates=[]
    for i in range(4):
        tmp=Path('take'+str(i)+'.mp3')
        cmd(ff.get_ffmpeg_exe(),'-hide_banner','-loglevel','error','-y','-i',tmp.with_suffix('.wav'),'-af','loudnorm=I=-18:TP=-2:LRA=9','-ar','24000','-ac','1','-b:a','112k','-metadata','title=Буль-Буль. Приветствие '+('01' if i%2==0 else '03'),tmp)
        audio=sp.check_output([ff.get_ffmpeg_exe(),'-loglevel','error','-i',str(tmp),'-ar','16000','-ac','1','-f','s16le','-'])
        signal=np.frombuffer(audio,dtype='<i2').astype(np.float32)/32768
        rec=vosk.KaldiRecognizer(recognizer,16000)
        parts=[]
        for j in range(0,len(audio),6800):
            if rec.AcceptWaveform(audio[j:j+6800]):parts.append(json.loads(rec.Result())['text'])
        parts.append(json.loads(rec.FinalResult())['text'])
        heard=' '.join(parts).strip()
        faults=distance(words(TEXT),words(heard))
        sec=round(len(signal)/16000,3)
        pitch=[]
        for j in range(0,len(signal)-800,320):
            w=signal[j:j+800]
            if np.mean(w*w)<.00045:continue
            c=np.correlate(w,w,'full')[799:]
            lag=44+np.argmax(c[44:161])
            if c[lag]>.48*c[0]:pitch.append(16000/lag)
        meta=dict(take=i,seconds=sec,asr=heard,wordDistance=faults,medianHz=round(float(np.median(pitch))) if pitch else None,peak=round(float(np.max(abs(signal))),4),sha256=hashlib.sha256(tmp.read_bytes()).hexdigest())
        print('RENDER',json.dumps(meta,ensure_ascii=False))
        candidates.append(meta)
    # Validate the actual MP3s with a separate recognizer, no initial text prompt.
    cmd('greeting-env/bin/python','-m','pip','install','--no-cache-dir','-q','more-itertools==10.7.0','numba==0.61.2','tiktoken==0.11.0','tqdm==4.67.1')
    cmd('greeting-env/bin/python','-m','pip','install','--no-cache-dir','-q','--no-deps','openai-whisper==20250625')
    cmd('greeting-env/bin/python','-u','tools021/verify-speech.py','takes',seconds=570)
    checked=json.loads(Path("blind-text.json").read_text())
    def same(t):return ''.join(words(t))==''.join(words(TEXT))
    for m in candidates:
        m['blindTranscription']=checked[str(m['take'])]
    previous=json.loads((OUT/'render.json').read_text()) if (OUT/'render.json').exists() else None
    selected={}
    for j,k in enumerate(['01','03']):
        valid=[m for m in candidates[j::2] if 6.5<m['seconds']<18.7 and m['peak']>.09 and m['wordDistance']<=11]
        valid=[m for m in valid if same(m['blindTranscription']) and m['medianHz'] and 160<m['medianHz']<315]
        if not valid:
            print('No confirmed improvement for',k)
            if previous is None:raise RuntimeError('Need another take')
            selected[k]=previous['takes'][k]
            selected[k].setdefault('seed',previous.get('seed'))
            continue
        best=min(valid,key=lambda m:(m['wordDistance'],abs(m['medianHz']-(245 if j==0 else 210)),abs(m['seconds']-(10 if not j else 11.6))))
        best['seed']=SEED
        shutil.copyfile('take'+str(best['take'])+'.mp3',OUT/(k+'.mp3'))
        selected[k]=best
    assert selected['01']['sha256']!=selected['03']['sha256']
    if not any(t.get('seed')==SEED for t in selected.values()):return
    meta={'model':MODEL,'revision':REV,'text':TEXT,'referenceAudio':False,'sampleRate':24000,'takes':selected}
    (OUT/'render.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2)+'\n')
if __name__=='__main__':
    if len(sys.argv)==1:main()
    elif sys.argv[1]=='render':render()
    elif sys.argv[1]=='evaluate':evaluate()
