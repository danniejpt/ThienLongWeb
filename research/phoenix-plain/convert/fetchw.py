import subprocess,struct,zlib,sys,os,re
from concurrent.futures import ThreadPoolExecutor
sys.stdout.reconfigure(encoding='utf-8')
U='https://drive.usercontent.google.com/download?id=1FG-BSvarnmCeezwr4PqqC0zHMf7syia4&export=download&confirm=t'
import fixfn
def rng(a,b):
    r=subprocess.run(['curl','-sfL','--retry','2','-m','80','--max-filesize','80000000','-r',f'{a}-{b}',U],capture_output=True)
    if len(r.stdout)!=b-a+1: raise SystemExit(f'range failed {r.returncode} {len(r.stdout)} wanted {b-a+1}')
    return r.stdout
if not os.path.exists('cd.bin'): open('cd.bin','wb').write(rng(12374820909,12374820909+16188553-1))
c=open('cd.bin','rb').read();p=0;ent=[]
while c[p:p+4]==b'PK\x01\x02':
    fl,m=struct.unpack_from('<HH',c,p+8);crc,cs,us=struct.unpack_from('<III',c,p+16);n,e,k=struct.unpack_from('<HHH',c,p+28);off,=struct.unpack_from('<I',c,p+42)
    x=c[p+46+n:p+46+n+e];q=0
    while q+4<=len(x):
        i,l=struct.unpack_from('<HH',x,q)
        if i==1:
            v=list(struct.unpack_from('<%dQ'%(l//8),x,q+4))
            if us==0xffffffff:us=v.pop(0)
            if cs==0xffffffff:cs=v.pop(0)
            if off==0xffffffff:off=v.pop(0)
        q+=4+l
    ent.append((fixfn.fx(c[p+46:p+46+n].decode('utf-8' if fl&0x800 else 'cp1252','replace')),m,crc,cs,us,off));p+=46+n+e+k
D='Assets/CanonicalCY/Data/'
W=set(open("want.txt",encoding="utf8").read().split("\n"))
want=sorted([e for e in ent if e[0].replace(D,"") in W and e[4]],key=lambda e:e[5])
g=[]
for e in want:
    end=e[5]+e[3]+30+2000
    if g and e[5]-g[-1][1]<60000: g[-1][1]=end;g[-1][2].append(e)
    else: g.append([e[5],end,[e]])
print(len(want),'files',len(g),'ranges',sum(x[1]-x[0] for x in g)//1024,'KB')
if 0: print('\n'.join(e[0] for e in want));sys.exit()
def do(x):
    b=rng(x[0],x[1])
    for name,m,crc,cs,us,off in x[2]:
        o=off-x[0];assert b[o:o+4]==b'PK\x03\x04',name
        n,e=struct.unpack_from('<HH',b,o+26);s=o+30+n+e;d=b[s:s+cs];d=zlib.decompress(d,-15) if m==8 else d
        assert zlib.crc32(d)==crc and len(d)==us,name
        assert '..' not in name
        t='src/'+name.replace(D,'');os.makedirs(os.path.dirname(t),exist_ok=True);open(t,'wb').write(d)
    return len(x[2])
with ThreadPoolExecutor(6) as ex: print('ok',sum(ex.map(do,g)))
