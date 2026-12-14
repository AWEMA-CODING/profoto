import json,os,subprocess,tempfile,time,shutil
from pathlib import Path
root=Path(__file__).resolve().parents[1]
fixtures=root.parent.parent/'work'/'fixtures'
with tempfile.TemporaryDirectory(prefix='signe-packaged-') as tmp:
    err=open(Path(tmp)/'engine.log','w',encoding='utf-8')
    env={**os.environ,'SIGNE_ROOT':str(root),'PYTHONPATH':'','PYTHONHOME':''}
    engine=Path(os.environ['PROFOTO_ENGINE']) if os.environ.get('PROFOTO_ENGINE') else next(x for x in [root/'runtime'/'profoto-engine.exe',root/'runtime'/'awema-engine.exe'] if x.is_file());print('Engine:',engine.name)
    p=subprocess.Popen([str(engine),'--data',tmp],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=err,text=True,encoding='utf-8',env=env,cwd=tmp)
    seq=0
    def rpc(method,params=None):
        global seq
        seq+=1;p.stdin.write(json.dumps({'id':seq,'method':method,'params':params or {}},ensure_ascii=False)+'\n');p.stdin.flush()
        line=p.stdout.readline()
        if not line:
            err.flush();raise RuntimeError((Path(tmp)/'engine.log').read_text('utf-8'))
        response=json.loads(line)
        if response.get('error'):raise RuntimeError(response['error'])
        return response['result']
    def wait():
        deadline=time.time()+90
        while time.time()<deadline:
            state=rpc('state')
            if state['job']['status']!='running':
                assert state['job']['status']=='done',state['job'];return state
            time.sleep(.1)
        raise TimeoutError('packaged job timeout')
    try:
        assert rpc('state')['trustReady']
        rpc('settings',{'logo':str(fixtures/'logo-white.png'),'slot':0})
        source=Path(tmp)/'Séance été';source.mkdir();source=source/'portrait cœur.png';shutil.copyfile(fixtures/'astronaut.png',source)
        rpc('import',{'paths':[str(source)]});state=wait()
        assert state['photos'][0]['faces']
        versions={x['id']:x['version'] for x in state['photos']}
        assert 'preview' not in rpc('state',{'photoVersions':versions})['photos'][0]
        rpc('settings',{'changes':{'invisible':True,'creator':'Créateur AwemA — été'}})
        rpc('export',{'directory':tmp});state=wait()
        output=next(Path(state['job']['output']).glob('*.jpg'))
        result=rpc('identify',{'path':str(output)})
        assert result['status']=='known' and result['creator']=='Créateur AwemA — été',result
        # Plain frame (studio backdrop): a placement must be proposed, not an empty plan.
        from PIL import Image
        plain=Path(tmp)/'fond uni.jpg';Image.new('RGB',(1200,800),(30,30,30)).save(plain,quality=95)
        rpc('import',{'paths':[str(plain)]});state=wait()
        assert next(x for x in state['photos'] if x['name']=='fond uni.jpg').get('plan'),'no placement on plain frame'
        print('Packaged engine passed: faces, incremental previews, JPEG export, invisible watermark and creator lookup, plain-frame placement; no Python installation used.')
    finally:
        p.terminate();p.wait(timeout=10);err.close()
