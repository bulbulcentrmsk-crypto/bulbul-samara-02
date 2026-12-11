import pathlib as pl, json, subprocess as sp, sys, time, os, zipfile, traceback
P=pl.Path
d=P('site/v021')
src=P('tools021')
def read(name):
    return (src/name).read_text()
def patch(old, new, pairs):
    body=(P('site')/old).read_text()
    for a,b in pairs:
        assert a in body, a
        body=body.replace(a,b,1)
    (d/new).write_text(body)
def run(*cmd):
    sp.run(cmd,check=True,timeout=540)
def build():
    patch('voice.js','voice.js',json.loads(read('logic.json'))+json.loads(read('age.json')))
    app,index=json.loads(read('ui.json'))
    patch('app.js','app.js',app)
    patch('index.html','index.html',index)
    (d/'mic.js').write_text(read('mic.js'))
    for f in ['app.js','voice.js','mic.js']:
        run('node','--check',str(d/f))
    run('node','tools021/prompts.cjs')
    run(sys.executable,'-m','pip','install','piper-tts==1.3.0','imageio-ffmpeg==0.6.0')
    run(sys.executable,'tools021/synth.py')
    run('npm','install','--no-save','--ignore-scripts','playwright-core@1.55.0')
    proc=sp.Popen([sys.executable,'-m','http.server','8331','--directory','site','--bind','127.0.0.1'])
    try:
        time.sleep(1)
        run('node','tools021/browser.cjs')
    finally:
        proc.terminate()
    run(sys.executable,'tools021/report.py')
    with zipfile.ZipFile(d/'source.zip','w',zipfile.ZIP_DEFLATED) as z:
        for folder in [d,src]:
            for f in folder.rglob('*'):
                if f.is_file() and f.suffix not in ['.zip','.gz'] and f.name!='vosk.js':
                    z.write(f)
        for f in ['samara.js','finance.html','style.css','index.html','voice.js','app.js']:
            z.write(P('site')/f)
        z.write('.github/workflows/voice021.yml')
def verify():
    run(sys.executable,'-m','pip','install','--target','media-deps','imageio-ffmpeg==0.6.0')
    sys.path.insert(0,str(P('media-deps').resolve()))
    import imageio_ffmpeg
    file=json.loads((d/'inputs.json').read_text())['Ребёнку один месяц']
    run(imageio_ffmpeg.get_ffmpeg_exe(),'-loglevel','error','-y','-i',str(d/'sounds'/file),'-af','adelay=900:all=1,apad=pad_dur=4','-ar','48000','-ac','1','-c:a','pcm_s16le','mic-test.wav')
    run('npm','install','--no-save','--ignore-scripts','playwright-core@1.55.0')
    run('node','tools021/public-check.cjs')
if read('launch').strip().startswith('talk-'):
    job=read('launch').strip().split('-')[1]
    if job in ['inspect','make','render']:
        py=sorted(P(os.environ['RUNNER_TOOL_CACHE']).glob('Python/3.12.*/x64/bin/python3'))[-1]
        run(py,'-m','venv','voice-env')
        py='voice-env/bin/python'
        run(py,'-m','pip','install','--disable-pip-version-check','-q','vosk-tts==0.3.61','onnxruntime==1.23.2','tokenizers==0.22.1','numpy==2.2.6','imageio-ffmpeg==0.6.0','scipy==1.15.3','vosk==0.3.45')
        run(py,'-u','tools021/talk/inspect_model.py',job)
    if job in ['make','render']:
        sp.run([py,'-u','tools021/talk/render.py'],check=True,timeout=1400)
    if job in ['make','check']:
        run('npm','install','--no-save','--ignore-scripts','playwright-core@1.55.0','onnxruntime-web@1.22.0')
        sp.run(['node','tools021/talk/test.cjs',job],check=True,timeout=680)
elif read('launch').strip().startswith('greeting-render'):
    sp.run([sys.executable,'-u','tools021/greeting.py'],check=True,timeout=2500)
elif read('launch').strip().startswith('greeting-check'):
    run('npm','install','--no-save','--ignore-scripts','playwright-core@1.55.0')
    check=sp.Popen([sys.executable,'-u','tools021/verify-speech.py'])
    try:
        run('node','tools021/greeting-check.cjs')
    finally:
        assert check.wait(timeout=700)==0, 'Independent speech test failed'
elif read('launch').strip().startswith('voice-audition'):
    run('npm','install','--no-save','--ignore-scripts','playwright-core@1.55.0')
    run('node','tools021/audition.cjs')
elif read('launch').strip().startswith('public-check'):
    verify()
else:
    build()
