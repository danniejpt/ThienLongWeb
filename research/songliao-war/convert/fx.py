import json,re,os,xml.etree.ElementTree as E
from ref_ogre import mesh,skeleton
MD='src/ModelFolder/'
rd=lambda p:open(p,'rb').read().decode('gb18030','replace')
P,F=rd('src/EffectFolder/all.particle'),rd('src/EffectFolder/all.effect')
def blk(s,pat):
    m=re.search(pat,s,re.M);i=s.index('{',m.start());d=0
    for j in range(i,len(s)):
        d+={'{':1,'}':-1}.get(s[j],0)
        if d==0:return s[i+1:j]
def val(v):
    try:
        a=[float(x) for x in v.split()];return a[0] if len(a)==1 else a
    except ValueError:return v.strip()
def params(t):return {l.split(None,1)[0]:val(l.split(None,1)[1]) for l in t.splitlines() if len(l.split(None,1))==2 and not l.strip().startswith('//')}
def system(n):
    b=blk(P,'^'+re.escape(n)+r'\s*$');parts=re.findall(r'(emitter|affector)\s+(\w+)\s*\{([^}]*)\}',b);top=re.sub(r'(emitter|affector)\s+\w+\s*\{[^}]*\}','',b)
    return dict(params(top),emitters=[dict(params(t),kind=k) for a,k,t in parts if a=='emitter'],affectors={k:params(t) for a,k,t in parts if a=='affector'})
def geo(m):
    s=mesh(open(MD+m,'rb').read())['submeshes'][0];a=s['attributes'];return dict(pos=[round(v/100,4) for p in a['POSITION'] for v in p],uv=[round(v,4) for p in a['TEXCOORD_0'] for v in p[:2]],idx=s['indices'])
TEX={'cj_kvk_03':'jpg_shandian01','宋辽大战副本辽将台背景_01':'jpg_effect510_0147','凤凰战场_大火烟':'png_烟试验12','huoba01':'png_explosion','huoxing':'png_effect510_0082','宋辽大战副本宋帅台背景_03':'jpg_effect510_0048','宋辽大战副本宋帅台背景_02':'jpg_effect510_0453'}
r=E.parse('src/SceneFolder/Songliao_War.Scene').getroot();S={};inst=[];lights=[];env={}
for o in r.iter('Object'):
    t=o.get('type');p={x.get('name'):x.get('value') for x in o.findall('Property')}
    if t in('Effect','ParticleSystem'):
        ns=[p['particle system name']] if t=='ParticleSystem' else re.findall(r'ParticleSystem\s+(\S+)',blk(F,r'^\s*effect\s+'+p['effect name']+r'\s*$'))
        for n in ns:
            if n not in S:
                S[n]=system(n);S[n]['tex']=TEX[n];S[n]['blend']='darken' if n=='凤凰战场_大火烟' else 'add';S[n]['gain']=4 if n=='huoxing' else 1 if n in('cj_kvk_03','宋辽大战副本宋帅台背景_03') else 2
                if 'mesh_name' in S[n]:S[n]['mesh']=geo(S[n]['mesh_name'])
            inst.append(dict(s=n,p=[v/100 for v in val(p['position'])],q=val(p.get('orientation','1 0 0 0')),scale=val(p.get('scale','1 1 1'))))
    elif t=='Light':lights.append({k:val(v) for k,v in p.items()})
    elif t=='Enviroment':env={k:val(v) for k,v in p.items()}
json.dump(dict(systems=S,instances=inst,lights=lights,env=env),open('out/effects.json','w',encoding='utf-8'),ensure_ascii=False)
import collections;print(len(S),len(inst),collections.Counter(str([round(x,2) for x in i['q']])+i['s'] for i in inst).most_common(8),{str(i['scale']) for i in inst})
D=json.load(open('dump.json'));R={}
for m in D['meshes']:
    d=mesh(open(MD+m,'rb').read())
    if not d['animated']:continue
    f=d['skeleton'];f=next(q for q in(MD+f,MD+'宋辽副本/'+f) if os.path.exists(q));k=skeleton(open(f,'rb').read())
    R[m]=dict(bones=k['bones'],parents=k['parents'],clip=k['clips'][0],weights=[s['weights'] for s in d['submeshes']])
json.dump(R,open('rigs.json','w'));json.dump(sorted(set(TEX.values())),open('fxtex.json','w'))
print({m.split('/')[-1]:sum(o['m']==m for o in D['objs']) for m in R})
