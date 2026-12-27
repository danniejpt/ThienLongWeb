import json,re,os,sys,xml.etree.ElementTree as E
from ref_ogre import mesh,skeleton
S='src/SceneFolder/PhoenixPlain'
def find(p):
    import glob
    c=[d+'/'+p for d in sorted(glob.glob('src/Model*Folder')) if os.path.exists(d+'/'+p)]
    return max(c,key=os.path.getsize) if c else None
fl=lambda s:[*map(float,s.split())]
def parts(model):
    d=os.path.dirname(model);r=E.parse(find(model)).getroot();fr=r.find('frame');B={}
    if fr is not None:
        k=skeleton(open(find(d+'/'+fr.get('name')) or find(fr.get('name')),'rb').read());assert not k['parents'],model
        B={b['name']:b for b in k['bones']}
    out=[]
    for e in r.findall('entity'):
        b=B.get(e.get('node'));o=e.find('offset');t=[0,0,0]
        if e.get('node') and not b:print('NO NODE',model,e.get('node'),list(B))
        if o is not None:
            x=o.find('translate');t=[float(x.get(a)) for a in 'xyz'];assert len(list(o))==1,model
        m=e.get('mesh').replace('\\','/');m=m if find(m) else d+'/'+m
        out.append(dict(m=m,bp=b['position'] if b else [0,0,0],bq=b['rotation_xyzw'] if b else [0,0,0,1],bs=b['scale'] if b else [1,1,1],t=t))
    return out
objs=[];pm_={};used=set();alpha={}
for o in E.parse(S+'.Scene').getroot().iter('Object'):
    p={x.get('name'):x.get('value') for x in o.findall('Property')};t=o.get('type')
    if t not in('StaticEntity','Model'):continue
    base=dict(p=fl(p['position']),q=fl(p.get('orientation','1 0 0 0')),s=fl(p.get('scale','1 1 1')))
    if t=='StaticEntity':L=[dict(m=p['mesh name'])]
    else:
        n=p['model name'];pm_.setdefault(n,None);pm_[n]=pm_[n] or parts(n);L=pm_[n]
    for x in L:
        if not find(x['m']):print('NO MESH',x['m']);continue
        used.add(x['m']);objs.append({**base,**x})
b=open('src/MaterialFolder/all.material','rb').read().decode('gb18030','replace')
M={m.group(1).strip():m.start() for m in re.finditer(r'^material\s+([^\r\n:]+?)\s*(?::[^\r\n]*)?\r?$',b,re.M)}
ms={};mats={};anim=[]
for m in sorted(used):
    d=mesh(open(find(m),'rb').read());subs=[]
    if d['animated']:anim.append((m,d['skeleton'],len(d['submeshes'])))
    for s in d['submeshes']:
        a=s['attributes'];n=s['material'];uv=a.get('TEXCOORD_0') or [[0,0]]*len(a['POSITION'])
        subs.append(dict(mat=n,pos=sum(a['POSITION'],[]),nor=sum(a['NORMAL'],[]),uv=[v for u in uv for v in u[:2]],idx=s['indices']))
        if n not in mats:
            if n not in M:print('NO MATERIAL',n,'in',m);mats[n]=dict(tex=None,mask=False,lit=True,raw='');continue
            t=b[M[n]:];t=t[:re.search(r'^\}',t,re.M).end()];x=re.search(r'([^\s"]+\.(?:dds|tga|jpg|png))',t)
            mats[n]=dict(tex=x and x.group(1),mask='alpha_rejection' in t,lit=not re.search(r'emissive 1 1 1',t),blend=(re.search(r'scene_blend\s+(.*)',t) or [None,None])[1],raw=t if not x else '')
    ms[m]=subs
t=E.parse(S+'.Terrain').getroot()
pm=[{'left':0.,'top':0.,'right':1.,'bottom':1.,'textureId':0}|{k:float(v) for k,v in p.attrib.items()} for p in t.findall('pixmaps/pixmap')]
json.dump(dict(objs=objs,meshes=ms,mats=mats,pix=pm,tex=[x.get('filename') for x in t.findall('textures/texture')]),open('dump.json','w',encoding='utf8'),ensure_ascii=False)
open('texs.txt','w',encoding='utf8').write('\n'.join(sorted({m['tex'] for m in mats.values() if m['tex']})))
print(len(objs),'objs',len(ms),'meshes',len(mats),'mats',len(pm),'pix');print('animated',anim);print({k:(v['blend'],v['tex']) for k,v in mats.items() if v['blend']});print([v['raw'] for v in mats.values() if v['raw']])
i=M.get('haihuwater');print(b[i:i+1500] if i else [k for k in M if 'haihu' in k])
