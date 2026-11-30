#!/usr/bin/env python3
"""Download CC0 assets from Poly Haven (polyhaven.com, CC0) and convert them for the web.
textures -> assets/tex/<name>_{diff,nor,rough}.webp (1k)
models   -> raw gltf, then optimized by gltf-transform into assets/models/<name>.glb
Usage: python3 tools/fetch_assets.py [textures|models|all]
"""
import json, os, sys, subprocess, urllib.request, concurrent.futures as cf
from io import BytesIO
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'raw_assets')
OUT_T = os.path.join(ROOT, 'assets', 'tex')
OUT_M = os.path.join(ROOT, 'assets', 'models')

TEXTURES = {
    # name in game        : poly haven id
    'floor':      'old_wooden_floor_02',
    'floor2':     'wood_floor_worn',
    'wallpaper':  'decrepit_wallpaper',
    'plaster':    'worn_plaster_wall',
    'peel':       'peeling_painted_wall',
    'panel':      'wood_cabinet_worn_long',
    'ceiling':    'white_planks_clean',
    'tile_floor': 'worn_tile_floor',
    'tile_wall':  'square_tiled_wall',
    'lino':       'old_linoleum_flooring_01',
    'velvet':     'velour_velvet',
    'carpet':     'dirty_carpet',
    'linen':      'rough_linen',
    'roof':       'roof_planks',
    'beam':       'rough_wood',
    'ground':     'forest_ground_06',
    'ext_wall':   'weathered_planks',
}

MODELS = [
    'Rockingchair_01', 'vintage_grandfather_clock_01', 'Television_01', 'painted_wooden_sofa',
    'chinese_tea_table', 'side_table_01', 'WoodenChair_01', 'plastic_monobloc_chair_01',
    'WoodenTable_01', 'painted_wooden_cabinet', 'painted_wooden_cabinet_02', 'vintage_cabinet_01',
    'painted_wooden_nightstand', 'old_bed_frame', 'SchoolDesk_01', 'SchoolChair_01', 'ceiling_fan',
    'potted_plant_01', 'ceramic_pot', 'pot_enamel_01', 'wooden_bucket_01', 'plastic_crate_01',
    'cardboard_box_01', 'vintage_suitcase', 'wall_clock', 'security_camera_01', 'desk_lamp_arm_01',
    'cassette_player', 'wooden_bookshelf_worn', 'wicker_basket_01', 'vintage_microwave',
    'wooden_crate_01', 'television_02', 'jug_01', 'wooden_broom', 'trashbag', 'old_tyre',
]

def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'house44-asset-fetch'})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()

def fetch_texture(game, ph):
    files = json.loads(get(f'https://api.polyhaven.com/files/{ph}'))
    out = {}
    for key, suffix in (('Diffuse', 'diff'), ('nor_gl', 'nor'), ('Rough', 'rough')):
        if key not in files:
            continue
        url = files[key]['1k']['jpg']['url']
        img = Image.open(BytesIO(get(url)))
        if suffix == 'rough':
            img = img.convert('L')
        else:
            img = img.convert('RGB')
        path = os.path.join(OUT_T, f'{game}_{suffix}.webp')
        img.save(path, 'WEBP', quality=88 if suffix == 'nor' else 82, method=6)
        out[suffix] = os.path.getsize(path)
    return game, ph, out

def fetch_model(ph):
    files = json.loads(get(f'https://api.polyhaven.com/files/{ph}'))
    g = files['gltf']['1k']['gltf']
    d = os.path.join(RAW, ph)
    os.makedirs(os.path.join(d, 'textures'), exist_ok=True)
    gl = os.path.join(d, os.path.basename(g['url']))
    open(gl, 'wb').write(get(g['url']))
    for rel, info in g['include'].items():
        p = os.path.join(d, rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        open(p, 'wb').write(get(info['url']))
    out = os.path.join(OUT_M, f'{ph}.glb')
    subprocess.run(['npx', 'gltf-transform', 'optimize', gl, out, '--compress', 'meshopt', '--texture-compress', 'webp',
                    '--texture-size', '512', '--simplify', 'false'], cwd=ROOT, check=True, capture_output=True)
    return ph, os.path.getsize(out)

if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'
    os.makedirs(OUT_T, exist_ok=True); os.makedirs(OUT_M, exist_ok=True); os.makedirs(RAW, exist_ok=True)
    with cf.ThreadPoolExecutor(6) as ex:
        if what in ('textures', 'all'):
            for r in ex.map(lambda kv: fetch_texture(*kv), TEXTURES.items()):
                print('tex', r, flush=True)
        if what in ('models', 'all'):
            futs = {ex.submit(fetch_model, m): m for m in MODELS}
            for f in cf.as_completed(futs):
                try: print('model', f.result(), flush=True)
                except Exception as e: print('FAIL', futs[f], e, flush=True)
