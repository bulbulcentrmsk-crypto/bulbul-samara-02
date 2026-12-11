"""Second, text-blind transcription of the actual two synthetic MP3s. No speech API."""
from pathlib import Path
import os,subprocess as sp,sys,hashlib
def run(*args):
    sp.run(list(map(str,args)),check=True,timeout=420)
if len(sys.argv)==1:
    cached=sorted(Path(os.getenv('RUNNER_TOOL_CACHE','/opt/hostedtoolcache')).glob('Python/3.12.*/x64/bin/python3'))
    run(cached[-1] if cached else sys.executable,'-m','venv','verify-env')
    py='verify-env/bin/python'
    pip=[py,'-m','pip','--disable-pip-version-check','install','--no-cache-dir','-q']
    run(*pip,'--index-url','https://download.pytorch.org/whl/cpu','torch==2.8.0+cpu')
    run(*pip,'imageio-ffmpeg==0.6.0','more-itertools==10.7.0','numba==0.61.2','numpy==2.2.6','tiktoken==0.11.0','tqdm==4.67.1')
    run(*pip,'--no-deps','openai-whisper==20250625')
    run(py,'-u',__file__,'transcribe')
    sys.exit()
import numpy as np,torch,whisper,imageio_ffmpeg
torch.set_num_threads(4)
torch.set_num_interop_threads(1)
digest='345ae4da62f9b3d59415adc60127b97c714f32e89e936602e85993674d08dcb1'
for domain in ['openaipublic.azureedge.net','openaipublic.blob.core.windows.net']:
    try:
        run('curl','--max-time','190','-fsSL','https://'+domain+'/main/whisper/models/'+digest+'/medium.pt','-o','medium.pt')
        with open('medium.pt','rb') as f:
            if hashlib.file_digest(f,'sha256').hexdigest()==digest:break
    except sp.CalledProcessError:pass
else:raise RuntimeError('Could not verify Whisper weights')
recognizer=whisper.load_model('./medium.pt',device='cpu')
import json
outputs={}
for n in (('0','1','2','3') if 'takes' in sys.argv else ('01','03')):
    path='take'+n+'.mp3' if 'takes' in sys.argv else 'site/v021/greeting/'+n+'.mp3'
    raw=sp.check_output([imageio_ffmpeg.get_ffmpeg_exe(),'-loglevel','error','-i',path,'-ac','1','-ar','16000','-f','f32le','-'])
    inp=np.frombuffer(raw,dtype='<f4').copy()
    result=recognizer.transcribe(inp,language='ru',fp16=False,temperature=0,beam_size=5,condition_on_previous_text=False)
    print('TRANSCRIPT',n,result['text'].strip(),flush=True)
    outputs[n]=result['text'].strip()
if 'takes' in sys.argv: Path("blind-text.json").write_text(json.dumps(outputs,ensure_ascii=False))
