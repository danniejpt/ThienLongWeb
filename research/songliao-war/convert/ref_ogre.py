"""Narrow, fail-closed proof parser for observed OGRE 1.30/1.40 meshes.

Container lengths in this client can be inaccurate. Parse known fields and
child boundaries, retaining length discrepancies as evidence, never guessing
unknown chunks. Not a general OGRE converter.
"""
import math
import struct
from collections import defaultdict

class Reader:
    def __init__(self, data):
        self.data, self.pos = data, 0

    def read(self, fmt):
        size = struct.calcsize('<'+fmt)
        if self.pos+size > len(self.data):
            raise ValueError('truncated field')
        value = struct.unpack_from('<'+fmt, self.data, self.pos)
        self.pos += size
        return value[0] if len(value)==1 else value

    def string(self):
        end = self.data.find(b'\n', self.pos)
        if end < 0:
            raise ValueError('unterminated string')
        raw = self.data[self.pos:end]
        self.pos = end+1
        return raw.decode('gb18030')

    def header(self):
        start = self.pos
        kind, size = self.read('HI')
        if size < 6:
            raise ValueError('invalid chunk size')
        return kind, start, size

    def peek(self):
        if self.pos == len(self.data):
            return None
        if self.pos+2 > len(self.data):
            raise ValueError('truncated chunk')
        return struct.unpack_from('<H', self.data, self.pos)[0]

def geometry(r):
    start = r.pos-6
    count = r.read('I')
    if count > 10000000:
        raise ValueError('unreasonable vertex count')
    elements, buffers = [], {}
    while r.peek() in (0x5100, 0x5200):
        kind, p, size = r.header()
        if kind==0x5100:
            while r.peek()==0x5110:
                _, ep, length = r.header()
                if length != 16:
                    raise ValueError('unsupported vertex element')
                elements.append(r.read('5H'))
        else:
            bind, stride = r.read('HH')
            k, q, length = r.header()
            if k != 0x5210 or length != count*stride+6 or q+length > len(r.data):
                raise ValueError('invalid vertex buffer')
            buffers[bind] = (stride, r.data[r.pos:q+length])
            r.pos = q+length
        if r.pos != p+size:
            raise ValueError('geometry child length mismatch')
    attributes = {}
    names = {1:'POSITION', 4:'NORMAL', 7:'TEXCOORD_0'}
    for bind, typ, semantic, offset, index in elements:
        if semantic==5 and typ in (10,11) and index==0:
            if bind not in buffers:raise ValueError('missing colour buffer')
            stride,data=buffers[bind]
            if offset+4>stride:raise ValueError('colour outside vertex stride')
            colours=[]
            for i in range(count):
                packed=struct.unpack_from('<I',data,i*stride+offset)[0]
                channels=[(packed>>shift)&255 for shift in ((16,8,0,24) if typ==10 else (0,8,16,24))]
                colours.append([v/255 for v in channels])
            attributes['COLOR_0']=colours
            continue
        if semantic not in names or index != 0 or typ not in (0,1,2,3):
            raise ValueError(f'unsupported vertex element {bind,typ,semantic,offset,index}')
        if bind not in buffers:
            raise ValueError('missing vertex buffer')
        stride, data = buffers[bind]
        n = typ+1
        if offset+n*4 > stride:
            raise ValueError('vertex element outside stride')
        values = [list(struct.unpack_from('<'+'f'*n, data, i*stride+offset)) for i in range(count)]
        if not all(math.isfinite(v) for row in values for v in row):
            values = [[v if math.isfinite(v) else 0.0 for v in row] for row in values]
        attributes[names[semantic]] = values
    if any(name not in attributes for name in names.values()):
        raise ValueError('proof requires position, normals and UV0')
    return attributes

def mesh(data):
    r = Reader(data)
    if r.read('H') != 0x1000:
        raise ValueError('unsupported endian/header')
    version = r.string()
    if version not in ('[MeshSerializer_v1.30]', '[MeshSerializer_v1.40]'):
        raise ValueError('unsupported serializer')
    kind, p, size = r.header()
    if kind != 0x3000:
        raise ValueError('missing mesh chunk')
    result = dict(serializer=version, animated=bool(r.read('?')), submeshes=[], skeleton=None, unknown=[], length_discrepancies=[])
    containers = [(p,size)]
    shared = None
    while r.peek() is not None:
        kind, p, size = r.header()
        if kind==0x5000:
            shared = geometry(r)
        elif kind==0x4000:
            material = r.string()
            use_shared, n, wide = r.read('?I?')
            if n > (len(data)-r.pos)//(4 if wide else 2) or n%3:
                raise ValueError('invalid triangle index count')
            indices = [r.read('I' if wide else 'H') for _ in range(n)]
            attributes, weights = shared if use_shared else None, []
            while r.peek() in (0x5000,0x4010,0x4100):
                k,q,s = r.header()
                if k==0x5000:
                    attributes = geometry(r)
                elif k==0x4010:
                    if r.read('H')!=4:
                        raise ValueError('only triangle list supported')
                else:
                    weights.append(list(r.read('IHf')))
                if r.pos != q+s:
                    raise ValueError('submesh child length mismatch')
            if attributes is None or max(indices,default=0)>=len(attributes['POSITION']):
                raise ValueError('invalid geometry/index reference')
            result['submeshes'].append(dict(material=material, attributes=attributes, indices=indices, weights=weights))
            if r.pos != p+size:
                result['length_discrepancies'].append(dict(chunk=hex(kind), offset=p, declared=size, actual=r.pos-p))
            continue
        elif kind==0x6000:
            result['skeleton'] = r.string()
        elif kind==0x9000:
            result['source_bounds'] = list(r.read('7f'))
        elif kind==0xA000:
            # Optional names table, retained via source hash, irrelevant to proof.
            if p+size > len(data):
                raise ValueError('invalid names table')
            r.pos = p+size
        elif kind==0xB000:
            # Reviewed pinned OgreMeshFileFormat.h: edge adjacency for stencil
            # shadow volumes. This presentation renderer does not cast shadows.
            # Keep a traceable range; never interpret it as render geometry.
            if p+size>len(data):raise ValueError('invalid edge adjacency table')
            result.setdefault('edge_adjacency',[]).append(dict(offset=p,bytes=size,rendered=False))
            r.pos=p+size
        else:
            raise ValueError(f'unsupported mesh chunk {hex(kind)}')
        if r.pos != p+size:
            raise ValueError('leaf chunk length mismatch')
    p,size = containers[0]
    if r.pos != p+size:
        result['length_discrepancies'].append(dict(chunk='0x3000', offset=p, declared=size, actual=r.pos-p))
    return result

def validate_hierarchy(bones, parents):
    handles={b['handle'] for b in bones}
    if len(handles)!=len(bones) or len(dict(parents))!=len(parents) or any(a not in handles or b not in handles or a==b for a,b in parents):
        raise ValueError('invalid bone hierarchy')
    if any(not math.isfinite(v) for b in bones for key in ('position','rotation_xyzw','scale') for v in b[key]):
        raise ValueError('nonfinite bone transform')
    parent_map=dict(parents)
    for handle in handles:
        visited=set()
        while handle in parent_map:
            if handle in visited:raise ValueError('cyclic skeleton')
            visited.add(handle);handle=parent_map[handle]
    return handles

def skeleton(data):
    r=Reader(data)
    if r.read('H')!=0x1000 or r.string()!='[Serializer_v1.10]':
        raise ValueError('unsupported skeleton')
    bones, parents, clips, links, discrepancies = [], [], [], [], []
    while r.peek() is not None:
        k,p,s=r.header()
        if k==0x2000:
            name=r.string();handle=r.read('H');position=list(r.read('3f'));rotation=list(r.read('4f'))
            # v1.10 bone chunk length excludes its string (observed OGRE convention).
            scale=list(r.read('3f')) if s==48 else [1,1,1]
            if s not in (36,48):raise ValueError('unsupported bone size')
            bones.append(dict(name=name, handle=handle, position=position, rotation_xyzw=rotation, scale=scale))
        elif k==0x3000:
            if s!=10:raise ValueError('invalid parent chunk size')
            parents.append(list(r.read('HH')))
        elif k==0x4000:
            name=r.string();duration=r.read('f');tracks=[];animation_delta=0
            while r.peek()==0x4100:
                _,q,t=r.header();bone=r.read('H');keys=[];track_delta=0
                while r.peek() in (0x4110,0x4120):
                    key_kind,z,v=r.header()
                    if key_kind==0x4120:
                        # Reviewed TLBB source 1c45aa9 readKeyFrameList. Writer
                        # calcKeyFrameListSize omits uint16 flags in declared size.
                        count,flags=r.read('HH')
                        width=1+(4 if flags&1 else 0)+(3 if flags&2 else 0)+(3 if flags&4 else 0)
                        actual=10+count*width*4
                        if not count or flags&~7 or v not in (actual,actual-2) or z+actual>len(data):
                            raise ValueError('invalid keyframe list count/flags/length')
                        track_delta+=actual-v
                        if actual!=v:discrepancies.append(dict(chunk='0x4120',offset=z,declared=v,actual=actual))
                    else:
                        if v not in (38,50):raise ValueError('unsupported keyframe size')
                        count,flags,actual=1,7 if v==50 else 3,v
                    for _ in range(count):
                        time=r.read('f');rotate=list(r.read('4f')) if flags&1 else [0,0,0,1]
                        translate=list(r.read('3f')) if flags&2 else [0,0,0]
                        scale=list(r.read('3f')) if flags&4 else [1,1,1]
                        if not all(math.isfinite(x) for x in [time,*rotate,*translate,*scale]) or abs(sum(x*x for x in rotate)-1)>1e-3:
                            raise ValueError('invalid keyframe transform/quaternion')
                        keys.append(dict(time=time, rotation_xyzw=rotate, translation=translate, scale=scale))
                    if r.pos!=z+actual:raise ValueError('keyframe size mismatch')
                if r.pos-q not in (t,t+track_delta):raise ValueError('animation track container length mismatch')
                if r.pos != q+t:
                    discrepancies.append(dict(chunk='0x4100',offset=q,declared=t,actual=r.pos-q))
                animation_delta+=r.pos-q-t
                tracks.append(dict(bone=bone, keys=keys))
            if r.pos-p not in (s,s+animation_delta):raise ValueError('animation container length mismatch')
            clips.append(dict(name=name,duration=duration,tracks=tracks))
        elif k==0x5000:
            links.append(dict(skeleton=r.string(),scale=r.read('f')))
        else:
            raise ValueError(f'unsupported skeleton chunk {hex(k)}')
        if r.pos != p+s:
            discrepancies.append(dict(chunk=hex(k), offset=p, declared=s, actual=r.pos-p))
    handles=validate_hierarchy(bones,parents)
    for clip in clips:
        if not math.isfinite(clip['duration']) or clip['duration']<0:raise ValueError('invalid clip duration')
        if len({t['bone'] for t in clip['tracks']})!=len(clip['tracks']):raise ValueError('duplicate animation track')
        for track in clip['tracks']:
            times=[k['time'] for k in track['keys'] if 'time' in k]
            if not times or track['bone'] not in handles or any(a>=b for a,b in zip(times,times[1:])) or any(t<0 or t>clip['duration']+1e-4 for t in times):
                raise ValueError('invalid animation track')
    return dict(bones=bones,parents=parents,clips=clips,links=links,length_discrepancies=discrepancies,status='decoded')

def table(data, encoding='gb18030'):
    if len(data)<16:
        raise ValueError('truncated table')
    magic,cols,rows,strings=struct.unpack_from('<4I',data)
    start=16+cols*4+rows*cols*4
    if magic!=0xDDBBCC00 or cols>1024 or rows>1000000 or start+strings!=len(data):
        raise ValueError('unsupported binary table')
    types=struct.unpack_from('<'+'I'*cols,data,16)
    if any(t not in (0,1,2) for t in types):raise ValueError('unsupported column type')
    result=[]
    for row in range(rows):
        cells=[]
        for col,typ in enumerate(types):
            pos=16+cols*4+(row*cols+col)*4
            if typ in (0,1):cells.append(struct.unpack_from('<i' if typ==0 else '<f',data,pos)[0])
            else:
                offset=struct.unpack_from('<I',data,pos)[0]
                if offset>=strings:raise ValueError('string offset out of range')
                end=data.find(b'\0',start+offset)
                if end<0:raise ValueError('unterminated table string')
                raw=data[start+offset:end]
                # Localized content is mixed; preserve raw bytes, do not guess fallback.
                try: text=raw.decode(encoding)
                except UnicodeDecodeError: text=None
                cells.append(dict(text=text,raw_hex=raw.hex(),encoding=encoding))
        result.append(cells)
    return dict(types=list(types),rows=result)
