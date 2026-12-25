"""Build the mobile map assets from their desktop counterparts using Pillow."""

import io
import json
from pathlib import Path
import struct

from PIL import Image


ASSETS = Path(__file__).resolve().parents[2] / 'public/assets/lac-duong-local'
MAPS = ('city.glb', 'songshan/map.glb')
MINIMAPS = ('ui-map-luoyang.webp', 'songshan/minimap.webp')


def mobile_map(source):
    raw = source.read_bytes()
    magic, version, _, json_size, json_type = struct.unpack_from('<4sIII4s', raw)
    binary_header = 20 + json_size
    binary_size, binary_type = struct.unpack_from('<I4s', raw, binary_header)
    if (magic, version, json_type, binary_type) != (b'glTF', 2, b'JSON', b'BIN\0'):
        raise ValueError(f'Expected a glTF 2.0 binary map in {source}')

    document = json.loads(raw[20:binary_header])
    binary = memoryview(raw)[binary_header + 8:binary_header + 8 + binary_size]
    images = {image['bufferView']: image for image in document['images']}
    packed = bytearray()
    for index, view in enumerate(document['bufferViews']):
        offset = view.get('byteOffset', 0)
        data = binary[offset:offset + view['byteLength']]
        if index in images:
            with Image.open(io.BytesIO(data)) as image:
                if max(image.size) > 256:
                    # Resample alpha with the color so foliage and cutout edges stay intact.
                    has_alpha = 'A' in image.getbands() or 'transparency' in image.info
                    scaled = image.convert('RGBA' if has_alpha else 'RGB')
                    scaled.thumbnail((256, 256), Image.Resampling.LANCZOS)
                    encoded = io.BytesIO()
                    if image.format == 'JPEG':
                        scaled.save(encoded, format='JPEG', quality=89, subsampling=0, optimize=True)
                    else:
                        scaled.save(encoded, format='PNG', optimize=True)
                        images[index]['mimeType'] = 'image/png'
                    data = encoded.getvalue()
        view['byteOffset'] = len(packed)
        view['byteLength'] = len(data)
        packed.extend(data)
        packed.extend(b'\0' * (-len(packed) % 4))

    document['buffers'][0]['byteLength'] = len(packed)
    metadata = json.dumps(document, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    metadata += b' ' * (-len(metadata) % 4)
    target = source.with_suffix('.mobile.glb')
    with target.open('wb') as output:
        output.write(struct.pack('<4sIII4s', b'glTF', 2, 28 + len(metadata) + len(packed), len(metadata), b'JSON'))
        output.write(metadata)
        output.write(struct.pack('<I4s', len(packed), b'BIN\0'))
        output.write(packed)


if __name__ == '__main__':
    for filename in MAPS:
        mobile_map(ASSETS / filename)
    for filename in MINIMAPS:
        source = ASSETS / filename
        with Image.open(source) as image:
            image.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
            image.save(source.with_suffix('.mobile.webp'), quality=86, method=6)
