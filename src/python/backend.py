"""
Prism backend — handles 3D file import/export and Flux script execution.
Runs on localhost:7701.
"""
import json
import os
import re
import struct
import math
from http.server import BaseHTTPRequestHandler, HTTPServer

# ── Flux parser ───────────────────────────────────────────────────────────────

def parse_vec(s):
    """Parse '(x,y,z)' or 'x,y,z' → [float, float, float]"""
    nums = re.findall(r'-?\d+(?:\.\d+)?', s)
    return [float(n) for n in nums]

def parse_flux(source: str) -> dict:
    """Parse a Flux source string into a scene IR dict."""
    lines = source.splitlines()
    scene = {'name': 'scene', 'objects': [], 'materials': {}, 'animations': []}
    current_block = None
    current_obj = None

    for raw in lines:
        line = raw.strip()
        if not line or line.startswith('#'):
            continue

        # scene "name"
        m = re.match(r'^scene\s+"([^"]+)"', line)
        if m:
            scene['name'] = m.group(1)
            current_block = 'scene'
            continue

        # mesh "name"
        m = re.match(r'^mesh\s+"([^"]+)"', line)
        if m:
            current_obj = {'type': 'mesh', 'name': m.group(1), 'meshType': 'cube',
                           'position': [0, 0, 0], 'rotation': [0, 0, 0], 'scale': [1, 1, 1],
                           'material': None, 'color': '#9966ff'}
            scene['objects'].append(current_obj)
            current_block = 'mesh'
            continue

        # bone "name" root=(x,y,z) tail=(x,y,z)
        m = re.match(r'^bone\s+"([^"]+)"', line)
        if m:
            current_obj = {'type': 'bone', 'name': m.group(1)}
            root = re.search(r'root=\(([^)]+)\)', line)
            tail = re.search(r'tail=\(([^)]+)\)', line)
            if root: current_obj['root'] = parse_vec(root.group(1))
            if tail: current_obj['tail'] = parse_vec(tail.group(1))
            scene['objects'].append(current_obj)
            current_block = 'bone'
            continue

        # material "name"
        m = re.match(r'^material\s+"([^"]+)"', line)
        if m:
            name = m.group(1)
            current_obj = {'type': 'material', 'name': name,
                           'color': [1, 1, 1], 'roughness': 0.5, 'metallic': 0.0}
            scene['materials'][name] = current_obj
            current_block = 'material'
            continue

        # animate "name"
        m = re.match(r'^animate\s+"([^"]+)"', line)
        if m:
            current_obj = {'type': 'animation', 'name': m.group(1), 'keyframes': []}
            scene['animations'].append(current_obj)
            current_block = 'animate'
            continue

        # import obj ← "path"
        m = re.match(r'^import\s+(\w+)\s*←\s*"([^"]+)"', line)
        if m:
            scene.setdefault('imports', []).append({'format': m.group(1), 'path': m.group(2)})
            continue

        # export gltf → "path"
        m = re.match(r'^export\s+(\w+)\s*→\s*"([^"]+)"', line)
        if m:
            scene.setdefault('exports', []).append({'format': m.group(1), 'path': m.group(2)})
            continue

        # Block properties
        if current_block == 'mesh' and current_obj:
            if line.startswith('vertices:') and 'auto' in line:
                pass  # auto geometry
            elif line.startswith('material:'):
                current_obj['material'] = re.search(r'"([^"]+)"', line)
                if current_obj['material']: current_obj['material'] = current_obj['material'].group(1)
            elif line.startswith('position:'):
                current_obj['position'] = parse_vec(line)
            elif line.startswith('scale:'):
                current_obj['scale'] = parse_vec(line)

        elif current_block == 'material' and current_obj:
            if line.startswith('color:'):
                vals = parse_vec(line)
                if len(vals) >= 3:
                    r, g, b = [max(0, min(1, v)) for v in vals[:3]]
                    current_obj['color_rgb'] = [r, g, b]
                    current_obj['color'] = '#{:02x}{:02x}{:02x}'.format(
                        int(r*255), int(g*255), int(b*255))
            elif line.startswith('roughness:'):
                m2 = re.search(r'(\d+\.?\d*)', line)
                if m2: current_obj['roughness'] = float(m2.group(1))
            elif line.startswith('metallic:'):
                m2 = re.search(r'(\d+\.?\d*)', line)
                if m2: current_obj['metallic'] = float(m2.group(1))

        elif current_block == 'animate' and current_obj:
            # frame N: prop.attr = (x,y,z)
            m2 = re.match(r'frame\s+(\d+):\s*(.+?)=\s*(.+)', line)
            if m2:
                current_obj['keyframes'].append({
                    'frame': int(m2.group(1)),
                    'prop': m2.group(2).strip(),
                    'value': m2.group(3).strip()
                })
            elif line.startswith('easing:'):
                current_obj['easing'] = line.split(':')[1].strip()

    # Resolve material colors into mesh objects
    for obj in scene['objects']:
        if obj.get('type') == 'mesh' and obj.get('material'):
            mat = scene['materials'].get(obj['material'])
            if mat and 'color' in mat:
                obj['color'] = mat['color']

    return scene


# ── Minimal GLTF export ───────────────────────────────────────────────────────

def export_gltf(scene_ir: dict, output_path: str):
    """Write a minimal valid GLTF 2.0 file from scene IR."""
    meshes_gltf = []
    nodes = []
    accessors = []
    buffer_views = []
    buffer_data = bytearray()

    def add_buffer_view(data_bytes, target=34962):
        offset = len(buffer_data)
        buffer_data.extend(data_bytes)
        # pad to 4 bytes
        while len(buffer_data) % 4:
            buffer_data.append(0)
        bv = {'buffer': 0, 'byteOffset': offset, 'byteLength': len(data_bytes)}
        if target: bv['target'] = target
        buffer_views.append(bv)
        return len(buffer_views) - 1

    def add_accessor(bv_idx, count, comp_type, type_str, min_v=None, max_v=None):
        acc = {'bufferView': bv_idx, 'componentType': comp_type,
               'count': count, 'type': type_str}
        if min_v: acc['min'] = min_v
        if max_v: acc['max'] = max_v
        accessors.append(acc)
        return len(accessors) - 1

    # Unit cube vertices (8 corners × 3 floats)
    cube_verts = [
        -0.5,-0.5,-0.5,  0.5,-0.5,-0.5,  0.5, 0.5,-0.5, -0.5, 0.5,-0.5,
        -0.5,-0.5, 0.5,  0.5,-0.5, 0.5,  0.5, 0.5, 0.5, -0.5, 0.5, 0.5,
    ]
    cube_indices = [
        0,1,2,2,3,0,  4,5,6,6,7,4,  0,4,7,7,3,0,
        1,5,6,6,2,1,  3,2,6,6,7,3,  0,1,5,5,4,0,
    ]

    for obj in scene_ir.get('objects', []):
        if obj.get('type') != 'mesh':
            continue

        vb = struct.pack(f'{len(cube_verts)}f', *cube_verts)
        ib = struct.pack(f'{len(cube_indices)}H', *cube_indices)

        bv_pos  = add_buffer_view(vb, 34962)
        bv_idx  = add_buffer_view(ib, 34963)

        acc_pos = add_accessor(bv_pos, len(cube_verts)//3, 5126, 'VEC3',
                               [-0.5,-0.5,-0.5], [0.5,0.5,0.5])
        acc_idx = add_accessor(bv_idx, len(cube_indices), 5123, 'SCALAR')

        mesh_gltf = {
            'name': obj['name'],
            'primitives': [{'attributes': {'POSITION': acc_pos}, 'indices': acc_idx}]
        }
        meshes_gltf.append(mesh_gltf)

        pos = obj.get('position', [0, 0, 0])
        nodes.append({'mesh': len(meshes_gltf)-1, 'translation': pos, 'name': obj['name']})

    import base64
    b64 = base64.b64encode(bytes(buffer_data)).decode()

    gltf = {
        'asset': {'version': '2.0', 'generator': 'Prism'},
        'scene': 0,
        'scenes': [{'name': scene_ir.get('name', 'Scene'), 'nodes': list(range(len(nodes)))}],
        'nodes': nodes,
        'meshes': meshes_gltf,
        'accessors': accessors,
        'bufferViews': buffer_views,
        'buffers': [{'byteLength': len(buffer_data), 'uri': f'data:application/octet-stream;base64,{b64}'}]
    }

    with open(output_path, 'w') as f:
        json.dump(gltf, f, indent=2)
    return {'ok': True, 'path': output_path}


# ── OBJ parser (basic) ────────────────────────────────────────────────────────

def import_obj(path: str) -> dict:
    verts, faces = [], []
    try:
        with open(path) as f:
            for line in f:
                parts = line.strip().split()
                if not parts: continue
                if parts[0] == 'v':
                    verts.append([float(x) for x in parts[1:4]])
                elif parts[0] == 'f':
                    face = [int(p.split('/')[0]) - 1 for p in parts[1:]]
                    faces.append(face)
    except Exception as e:
        return {'error': str(e)}

    name = os.path.splitext(os.path.basename(path))[0]
    return {
        'scene': {
            'name': name,
            'objects': [{
                'type': 'mesh',
                'name': name,
                'meshType': 'imported',
                'vertices': verts,
                'faces': faces,
                'position': [0, 0, 0],
                'scale': [1, 1, 1],
                'color': '#aaaaaa'
            }]
        }
    }


# ── HTTP server ────────────────────────────────────────────────────────────────

class PrismHandler(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def do_OPTIONS(self):
        self.send_response(200); self._cors(); self.end_headers()

    def do_POST(self):
        length = int(self.headers.get('Content-Length', 0))
        body = json.loads(self.rfile.read(length)) if length else {}

        if self.path == '/flux':
            try:
                ir = parse_flux(body.get('source', ''))
                self._json({'scene': ir})
            except Exception as e:
                self._json({'error': str(e)})

        elif self.path == '/import':
            path = body.get('path', '')
            ext = os.path.splitext(path)[1].lower()
            if ext == '.obj':
                self._json(import_obj(path))
            elif ext in ('.gltf', '.glb'):
                self._json({'scene': {'name': os.path.basename(path), 'objects': []}})
            else:
                self._json({'error': f'Unsupported format: {ext}'})

        elif self.path == '/export':
            output = body.get('path', 'export.gltf')
            ext = os.path.splitext(output)[1].lower()
            scene_ir = body.get('scene', {'name': 'Scene', 'objects': []})
            if ext == '.gltf':
                self._json(export_gltf(scene_ir, output))
            elif ext == '.flx':
                lines = [f'# Exported from Prism\nscene "{scene_ir.get("name","Scene")}"\n']
                for obj in scene_ir.get('objects', []):
                    if obj.get('type') == 'mesh':
                        lines.append(f'mesh "{obj["name"]}"\n  vertices: auto\n  material: "default"\n')
                with open(output, 'w') as f:
                    f.write('\n'.join(lines))
                self._json({'ok': True, 'path': output})
            else:
                self._json({'error': f'Unsupported export format: {ext}'})
        else:
            self.send_response(404); self.end_headers()

    def _cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')

    def _json(self, data):
        payload = json.dumps(data).encode()
        self.send_response(200); self._cors()
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(payload)))
        self.end_headers(); self.wfile.write(payload)


if __name__ == '__main__':
    server = HTTPServer(('localhost', 7701), PrismHandler)
    print('Prism backend running on localhost:7701')
    server.serve_forever()
