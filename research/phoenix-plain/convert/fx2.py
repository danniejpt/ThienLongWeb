import json,re,math,xml.etree.ElementTree as E
src=open('fx.py',encoding='utf8').read().split("def geo(m)")[0].split("MD=")
exec("import json,re,os\n"+"MD="+src[1])
TEX={'凤凰战场_烟':('png_烟试验12',2,'darken'),'凤凰战场_大火烟':('png_烟试验12',2,'darken'),'凤凰战场_大火星':('png_flare',2,'add'),'凤凰战场_小火星01':('png_flare',2,'add'),'huo7mi01':('png_explosion',2,'add'),'yan01':('png_effect510_0253',2,'darken'),'cj_闪电01':('jpg_306',1,'add'),'凤凰战场_大火01':('jpg_火03',1,'add'),'凤凰战场_大火02':('jpg_火04',1,'add'),'凤凰战场_大火03':('jpg_火05',1,'add'),'凤凰战场_大火04':('jpg_火06',1,'add'),'凤凰战场_小火01':('png_火01',1,'add')}
S={};inst=[];lights=[];env={};water=[]
def rot(q,v):
    w,x,y,z=q;n=math.sqrt(w*w+x*x+y*y+z*z);w,x,y,z=w/n,x/n,y/n,z/n
    t=[2*(y*v[2]-z*v[1]),2*(z*v[0]-x*v[2]),2*(x*v[1]-y*v[0])];return [v[0]+w*t[0]+y*t[2]-z*t[1],v[1]+w*t[1]+z*t[0]-x*t[2],v[2]+w*t[2]+x*t[1]-y*t[0]]
for o in E.parse('src/SceneFolder/PhoenixPlain.Scene').getroot().iter('Object'):
    t=o.get('type');p={x.get('name'):x.get('value') for x in o.findall('Property')}
    if t in('Effect','ParticleSystem'):
        q=val(p.get('orientation','1 0 0 0'));P0=val(p['position']);sc=val(p.get('scale','1 1 1'))
        if t=='ParticleSystem':L=[(p['particle system name'],[0,0,0])]
        else:L=[(e[1],val(e[0])) for e in re.findall(r'Position\s+([^\r\n]+?)\s*[\r\n].*?ParticleSystem\s+(\S+)',blk(F,r'^\s*effect\s+'+p['effect name']+r'\s*$'),re.S)]
        for n,off in L:
            if n not in S:
                S[n]=system(n);S[n]['tex'],S[n]['gain'],S[n]['blend']=TEX[n]
                assert 'mesh_name' not in S[n]
            d=rot(q,[a*b for a,b in zip(off,sc)]);inst.append(dict(s=n,p=[(a+b)/100 for a,b in zip(P0,d)],q=q,scale=sc))
    elif t=='Light':lights.append({k:val(v) for k,v in p.items()})
    elif t=='Enviroment':env={k:val(v) for k,v in p.items()}
    elif t=='TerrainLiquid':water.append([v/100 for v in val(p['position'])])
import os;os.makedirs('out',exist_ok=True)
json.dump(dict(systems=S,instances=inst,lights=lights,env=env),open('out/effects.json','w',encoding='utf-8'),ensure_ascii=False)
json.dump(water,open('water.json','w'));json.dump(sorted({v[0] for v in TEX.values()}),open('fxtex.json','w',encoding='utf8'),ensure_ascii=False)
import collections;print(len(S),len(inst),collections.Counter(str(i['scale']) for i in inst),collections.Counter(l['type'] for l in lights),lights[1],[ (k,len(v['emitters'])) for k,v in S.items() if len(v['emitters'])!=1])
