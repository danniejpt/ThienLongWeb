import json,glob,os,re
from ref_ogre import mesh,skeleton
b=open('src/MaterialFolder/all.material','rb').read().decode('gb18030','replace')
blocks={m[1].strip():m[0] for m in re.finditer(r'^material[ \t]+([^\r\n:]+?)[ \t]*(?::[^\r\n]*)?\r?\n\{.*?^\}',b,re.S|re.M)}
out={};mats={}
fs=[f for f in glob.glob('src/ModelFolder/*.mesh') if re.search('100907|100911|100914|100917|npc鼎|100816|宋军帅|军车|军炮车',f)]+glob.glob('src/Model7Folder/长春谷/*.mesh')
for f in fs:
    n=os.path.basename(f)[:-5];d=mesh(open(f,'rb').read());k=f.replace('/长春谷/','/').replace('\\','/').replace('/长春谷/','/')[:-5]+'.skeleton';k=k.replace('破损','')
    lo=[1e9]*3;hi=[-1e9]*3
    for s in d['submeshes']:
        for p in s['attributes']['POSITION']:
            for a in range(3):lo[a]=min(lo[a],p[a]);hi[a]=max(hi[a],p[a])
        t=blocks.get(s['material'],'');mats[s['material']]=t
    r=None
    if os.path.exists(k) and '破' not in n:
        try:r=skeleton(open(k,'rb').read())
        except Exception as e:print('SKEL',k,e)
    print(n,[s['material'] for s in d['submeshes']],sum(len(s['indices'])//3 for s in d['submeshes']),[round(v/100,1) for v in lo+hi],r and (len(r['bones']),[(c['name'],round(c['duration'],2)) for c in r.get('animations',r.get('clips',[]))]))
    out[n]=dict(mesh=d,skel=r)
json.dump(out,open('actors.json','w'),default=str)
for m,t in mats.items():print('==',m,re.findall(r'(?:texture|set_texture_alias|texture_alias)\s+(.+)',t)[:5],[x for x in t.split('\n') if 'dds' in x][:4])
