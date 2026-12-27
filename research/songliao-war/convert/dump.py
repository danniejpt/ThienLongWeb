import json,re,glob,os,xml.etree.ElementTree as E
from ref_ogre import mesh
S='src/SceneFolder/Songliao_War'
r=E.parse(S+'.Scene').getroot();objs=[];used=set()
for o in r.iter('Object'):
    p={x.get('name'):x.get('value') for x in o.findall('Property')};t=o.get('type')
    if t=='StaticEntity':m=p['mesh name']
    elif t=='Actor':m=p['actor name'].replace('.obj','.mesh')
    else:continue
    if not os.path.exists('src/ModelFolder/'+m):print('NO MESH',m);continue
    used.add(m);objs.append(dict(m=m,t=t,p=[*map(float,p['position'].split())],q=[*map(float,p.get('orientation','1 0 0 0').split())],s=[*map(float,p.get('scale','1 1 1').split())]))
ms={};mats={}
b=open('src/MaterialFolder/all.material','rb').read().decode('gb18030','replace')
for m in sorted(used):
    d=mesh(open('src/ModelFolder/'+m,'rb').read());subs=[]
    for s in d['submeshes']:
        a=s['attributes'];c=a.get('COLOR_0');subs.append(dict(mat=s['material'],pos=sum(a['POSITION'],[]),nor=sum(a['NORMAL'],[]),uv=sum([u[:2] for u in a['TEXCOORD_0']],[]),idx=s['indices']))
        if c and min(min(x[:3]) for x in c)<.95:subs[-1]['col']=sum(c,[])
        n=s['material']
        if n not in mats:
            t=re.search(r'^material\s+'+re.escape(n)+r'\s*(?::[^\n]*)?\r?\n\{.*?^\}',b,re.S|re.M).group()
            mats[n]=dict(tex=re.search(r'([^\s]+\.dds)',t).group(1),mask='alpha_rejection' in t,lit=not re.search(r'emissive 1 1 1',t))
    ms[m]=subs
t=E.parse(S+'.Terrain').getroot()
pm=[{'left':0.,'top':0.,'right':1.,'bottom':1.,'textureId':0}|{k:float(v) for k,v in p.attrib.items()} for p in t.findall('pixmaps/pixmap')]
json.dump(dict(objs=objs,meshes=ms,mats=mats,pix=pm,tex=[x.get('filename') for x in t.findall('textures/texture')]),open('dump.json','w'))
print(len(objs),len(ms),len(mats),len(pm),'colored',sum('col' in s for v in ms.values() for s in v))
