# Lists the archive files the scene names, looked up in the archive index.
import re,sys,xml.etree.ElementTree as E,os,glob
Z=sys.argv[1];stage=sys.argv[2]
idx={}
for l in open(Z,encoding='utf8',errors='replace'):
    f=l.rstrip('\n').split('\t')
    if len(f)<3 or 'Data/' not in f[0]:continue
    n=f[0].split('Data/',1)[1];d,_,r=n.partition('/');idx.setdefault((re.sub(r'\d*Folder$','',d),r.lower()),[]).append((n,int(f[2])))
def look(kind,r):
    c=idx.get((kind,r.lower()));
    if not c:print('MISSING',kind,r,file=sys.stderr);return
    return max(c,key=lambda x:x[1])[0]
r=E.parse('src/SceneFolder/PhoenixPlain.Scene').getroot();w=set()
if stage=='1':
    for o in r.iter('Object'):
        for p in o.findall('Property'):
            if p.get('name') in('mesh name','model name'):
                w.add(look('Model',p.get('value')))
                if p.get('name')=='model name':w.add(look('Model',p.get('value').replace('.model','.frame')))
    for x in E.parse('src/SceneFolder/PhoenixPlain.Terrain').getroot().findall('textures/texture'):w.add(look('Brushes',x.get('filename')))
if stage=='2':
    for f in glob.glob('src/Model*Folder/**/*.model',recursive=True):
        t=open(f,'rb').read().decode('utf8')
        for m in re.findall(r'[^\s"=]+\.(?:mesh|skeleton)',t):m=m.replace(chr(92),'/');d=re.sub(r'.*Folder/','',os.path.dirname(f).replace(chr(92),'/'));w.add(look('Model',m if ('Model',m.lower()) in idx else d+'/'+m))
if stage=='3':
    for l in open('texs.txt',encoding='utf8'):
        if l.strip():w.add(look('Material',l.strip()))
w.discard(None);w={x for x in w if not os.path.exists('src/'+x)}
open('want.txt','w',encoding='utf8').write('\n'.join(sorted(w)));print(len(w),'wanted')
