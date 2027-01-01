#!/usr/bin/env python3
"""Generate the Chrono-Origami kit assets (textures + starter GLBs).
The original kit zip was not present in the connected Google Drive, so these
faithful equivalents are generated from the written spec in the task prompt.
Textures are seamless-ish (all strokes wrap at edges). GLBs are written with a
minimal hand-rolled exporter: flat-shaded primitives, one node per part.
"""
import json, math, random, struct, os
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KIT = os.path.join(ROOT, "chrono-origami-agent-kit")
TEX = os.path.join(KIT, "textures")
MOD = os.path.join(KIT, "models")
os.makedirs(TEX, exist_ok=True); os.makedirs(MOD, exist_ok=True)
random.seed(20270101)
S = 512

def wrapped(draw_fn, img):
    for dx in (-S, 0, S):
        for dy in (-S, 0, S):
            draw_fn(img, dx, dy)

# ---------- washi albedo ----------
img = Image.new("RGB", (S, S), (247, 239, 224))
d = ImageDraw.Draw(img, "RGBA")
for _ in range(2600):  # paper fibres
    x, y = random.uniform(0, S), random.uniform(0, S)
    a = random.uniform(0, math.pi); L = random.uniform(4, 26)
    col = random.choice([(232,220,196,90),(255,252,244,110),(214,198,170,70),(238,226,204,80)])
    def f(im, dx, dy, x=x, y=y, a=a, L=L, col=col):
        ImageDraw.Draw(im, "RGBA").line([x+dx, y+dy, x+math.cos(a)*L+dx, y+math.sin(a)*L+dy], fill=col, width=1)
    wrapped(f, img)
for _ in range(900):  # speckles / flecks
    x, y = random.uniform(0, S), random.uniform(0, S); r = random.uniform(0.6, 2.2)
    col = random.choice([(225,210,182,120),(255,255,250,130),(205,188,158,90)])
    d.ellipse([x-r, y-r, x+r, y+r], fill=col)
for _ in range(26):  # soft blotches
    x, y = random.uniform(0, S), random.uniform(0, S); r = random.uniform(30, 110)
    d.ellipse([x-r, y-r*0.6, x+r, y+r*0.6], fill=(240, 228, 202, 26))
img = img.filter(ImageFilter.GaussianBlur(0.4))
img.save(f"{TEX}/washi_paper_albedo.png")

# ---------- washi normal (gentle fibre bump encoded as normal-ish) ----------
n = Image.new("RGB", (S, S), (128, 128, 255))
dn = ImageDraw.Draw(n, "RGBA")
for _ in range(2200):
    x, y = random.uniform(0, S), random.uniform(0, S)
    a = random.uniform(0, math.pi); L = random.uniform(5, 24)
    gx = int(128 + math.sin(a) * random.uniform(10, 42)); gy = int(128 + math.cos(a) * random.uniform(10, 42))
    dn.line([x, y, x+math.cos(a)*L, y+math.sin(a)*L], fill=(gx, gy, 255, 90), width=1)
n = n.filter(ImageFilter.GaussianBlur(0.8)); n.save(f"{TEX}/washi_paper_normal.png")

# ---------- washi roughness (mostly bright = matte) ----------
r = Image.new("RGB", (S, S), (232, 232, 232))
dr = ImageDraw.Draw(r, "RGBA")
for _ in range(200):
    x, y = random.uniform(0, S), random.uniform(0, S); rad = random.uniform(8, 46)
    v = random.randint(205, 245)
    dr.ellipse([x-rad, y-rad*0.7, x+rad, y+rad*0.7], fill=(v, v, v, 60))
r = r.filter(ImageFilter.GaussianBlur(2)); r.save(f"{TEX}/washi_paper_roughness.png")

# ---------- kintsugi gold emissive (black bg, bright gold cracks) ----------
k = Image.new("RGB", (S, S), (0, 0, 0)); dk = ImageDraw.Draw(k)
for _ in range(14):
    x, y = random.uniform(0, S), random.uniform(0, S); ang = random.uniform(0, 6.28)
    pts = [(x, y)]
    for _ in range(14):
        ang += random.uniform(-0.7, 0.7); step = random.uniform(14, 44)
        x += math.cos(ang) * step; y += math.sin(ang) * step; pts.append((x, y))
    dk.line(pts, fill=(255, 176, 32), width=3)
    dk.line(pts, fill=(255, 224, 130), width=1)
k = k.filter(ImageFilter.GaussianBlur(0.6)); k.save(f"{TEX}/kintsugi_gold_emissive.png")

# ---------- brass ----------
b = Image.new("RGB", (S, S), (176, 132, 64)); db = ImageDraw.Draw(b, "RGBA")
for _ in range(1600):
    x, y = random.uniform(0, S), random.uniform(0, S); L = random.uniform(6, 40)
    col = random.choice([(150,108,48,80),(205,165,90,80),(128,92,40,70),(222,184,105,70)])
    db.line([x, y, x+L, y+random.uniform(-2, 2)], fill=col, width=1)
b.save(f"{TEX}/brass_albedo.png")
br = Image.new("RGB", (S, S), (120, 120, 120)); dbr = ImageDraw.Draw(br, "RGBA")
for _ in range(240):
    x, y = random.uniform(0, S), random.uniform(0, S); rad = random.uniform(8, 50); v = random.randint(80, 165)
    dbr.ellipse([x-rad, y-rad, x+rad, y+rad], fill=(v, v, v, 55))
br = br.filter(ImageFilter.GaussianBlur(2)); br.save(f"{TEX}/brass_roughness.png")

# ---------- water normal ----------
w = Image.new("RGB", (S, S), (128, 128, 255)); dw = ImageDraw.Draw(w, "RGBA")
for _ in range(380):
    x, y = random.uniform(0, S), random.uniform(0, S); L = random.uniform(24, 90)
    gx = int(128 + random.uniform(-55, 55)); dw.line([x, y, x+random.uniform(-6, 6), y+L], fill=(gx, 128, 255, 80), width=2)
w = w.filter(ImageFilter.GaussianBlur(1)); w.save(f"{TEX}/water_normal.png")
print("textures done")

# ================= GLB exporter (flat shaded, per-part nodes) =================
def sub(a, b): return (a[0]-b[0], a[1]-b[1], a[2]-b[2])
def cross(a, b): return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])
def norm(v):
    l = math.sqrt(sum(x*x for x in v)) or 1.0; return (v[0]/l, v[1]/l, v[2]/l)
def xform(p, t=(0,0,0), s=(1,1,1), ry=0, rz=0, rx=0):
    x, y, z = p[0]*s[0], p[1]*s[1], p[2]*s[2]
    cz, sz = math.cos(rz), math.sin(rz); x, y = x*cz-y*sz, x*sz+y*cz
    cx, sx = math.cos(rx), math.sin(rx); y, z = y*cx-z*sx, y*sx+z*cx
    cy, sy = math.cos(ry), math.sin(ry); x, z = x*cy+z*sy, -x*sy+z*cy
    return (x+t[0], y+t[1], z+t[2])

class Part:
    def __init__(self, name, color): self.name, self.color, self.tris = name, color, []
    def tri(self, a, b, c): self.tris.append((a, b, c))
    def quad(self, a, b, c, d): self.tri(a, b, c); self.tri(a, c, d)
    def box(self, t, s, ry=0, rx=0, rz=0):
        c = [(xform(p, t, s, ry, rz, rx)) for p in [(-.5,-.5,-.5),(.5,-.5,-.5),(.5,.5,-.5),(-.5,.5,-.5),(-.5,-.5,.5),(.5,-.5,.5),(.5,.5,.5),(-.5,.5,.5)]]
        for q in [(0,1,2,3),(5,4,7,6),(4,0,3,7),(1,5,6,2),(3,2,6,7),(4,5,1,0)]: self.quad(*[c[i] for i in q])
    def cone(self, t, s, n=4, ry=0, rx=0, rz=0, apex=(0,.5,0)):
        ring = [xform((math.cos(2*math.pi*i/n)*.5, -.5, math.sin(2*math.pi*i/n)*.5), t, s, ry, rz, rx) for i in range(n)]
        ap = xform(apex, t, s, ry, rz, rx)
        for i in range(n): self.tri(ring[i], ring[(i+1) % n], ap)
        for i in range(1, n-1): self.tri(ring[0], ring[i+1], ring[i])
    def octa(self, t, s, ry=0, rx=0, rz=0):
        v = [xform(p, t, s, ry, rz, rx) for p in [(0,1,0),(0,-1,0),(1,0,0),(-1,0,0),(0,0,1),(0,0,-1)]]
        for a, b, c in [(0,2,4),(0,4,3),(0,3,5),(0,5,2),(1,4,2),(1,3,4),(1,5,3),(1,2,5)]: self.tri(v[a], v[b], v[c])
    def cylinder(self, t, rad, h, n=18, axis='z', ry=0, rx=0):
        ring1, ring2 = [], []
        for i in range(n):
            a = 2*math.pi*i/n; p = (math.cos(a)*rad, math.sin(a)*rad, -h/2); q = (math.cos(a)*rad, math.sin(a)*rad, h/2)
            if axis == 'y': p, q = (p[0], p[2], p[1]), (q[0], q[2], q[1])
            ring1.append(xform(p, t)); ring2.append(xform(q, t))
        for i in range(n):
            j = (i+1) % n; self.quad(ring1[i], ring1[j], ring2[j], ring2[i])

def write_glb(path, parts):
    binblob = bytearray(); buffers = []; accessors = []; bufferViews = []; meshes = []; nodes = []
    def add_view(data):
        off = len(binblob); binblob.extend(data)
        while len(binblob) % 4: binblob.append(0)
        bufferViews.append({"buffer": 0, "byteOffset": off, "byteLength": len(data)}); return len(bufferViews)-1
    mats = []
    for part in parts:
        pos, nor, idx = [], [], []
        for (a, b, c) in part.tris:
            n = norm(cross(sub(b, a), sub(c, a)))
            base = len(pos)//3
            for p in (a, b, c): pos.extend(p); nor.extend(n)
            idx.extend([base, base+1, base+2])
        pb = struct.pack("<%df" % len(pos), *pos); nb = struct.pack("<%df" % len(nor), *nor); ib = struct.pack("<%dH" % len(idx), *idx)
        mi = len(mats); mats.append({"name": part.name+"_mat", "pbrMetallicRoughness": {"baseColorFactor": [*part.color, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.92}})
        acc_p = len(accessors); accessors.append({"bufferView": add_view(pb), "componentType": 5126, "count": len(pos)//3, "type": "VEC3", "min": [min(pos[0::3]), min(pos[1::3]), min(pos[2::3])], "max": [max(pos[0::3]), max(pos[1::3]), max(pos[2::3])]})
        acc_n = len(accessors); accessors.append({"bufferView": add_view(nb), "componentType": 5126, "count": len(nor)//3, "type": "VEC3"})
        acc_i = len(accessors); accessors.append({"bufferView": add_view(ib), "componentType": 5123, "count": len(idx), "type": "SCALAR"})
        meshes.append({"name": part.name, "primitives": [{"attributes": {"POSITION": acc_p, "NORMAL": acc_n}, "indices": acc_i, "material": mi}]})
        nodes.append({"mesh": len(meshes)-1, "name": part.name})
    gltf = {"asset": {"version": "2.0", "generator": "chrono-origami kit"}, "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes, "materials": mats, "accessors": accessors, "bufferViews": bufferViews, "buffers": [{"byteLength": len(binblob)}]}
    js = json.dumps(gltf).encode(); js += b" " * ((4 - len(js) % 4) % 4)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binblob))
    out += struct.pack("<II", len(js), 0x4E4F534A) + js
    out += struct.pack("<II", len(binblob), 0x004E4942) + bytes(binblob)
    open(path, "wb").write(out); print("wrote", path, len(out))

PAPER=(0.96,0.92,0.84); ORANGE=(0.92,0.52,0.20); DARK=(0.36,0.20,0.12); BRASS=(0.72,0.54,0.24); ROOF=(0.85,0.62,0.48)

# --- origami fox (facing +X) ---
body = Part("body", PAPER); body.octa((0,0.6,0),(0.95,0.36,0.42))
head = Part("head", PAPER); head.octa((0.82,1.02,0),(0.48,0.46,0.4))
snout = Part("snout", PAPER); snout.cone((1.2,0.92,0),(0.55,0.45,0.32),4,rz=-1.57)
ears = Part("ears", ORANGE)
for zz in (-0.17,0.17): ears.cone((0.72,1.42,zz),(0.42,0.5,0.18),4,ry=0.78)
tail = Part("tail", PAPER); tail.cone((-0.9,0.85,0),(0.95,0.62,0.22),4,rz=1.01)
tailtip = Part("tail_tip", ORANGE); tailtip.cone((-1.38,1.08,0),(0.55,0.42,0.18),4,rz=1.01)
legs = Part("legs", ORANGE)
for lx in (0.38,-0.38):
    for lz in (-0.15,0.15): legs.box((lx,0.26,lz),(0.11,0.58,0.11))
write_glb(f"{MOD}/origami_fox.glb", [body, head, snout, ears, tail, tailtip, legs])

# --- origami crane (facing +X) ---
cb = Part("body", PAPER); cb.octa((0,0,0),(1.1,0.32,0.3))
neck = Part("neck", PAPER); neck.cone((0.55,0.35,0),(0.5,0.8,0.5),4,rz=-0.7)
beak = Part("beak", ORANGE); beak.cone((0.95,0.62,0),(0.45,0.25,0.25),4,rz=-1.35)
wl = Part("wing_l", PAPER); wl.box((0,0.35,0.85),(1.2,0.06,1.7),ry=0.5,rz=0.35)
wr = Part("wing_r", PAPER); wr.box((0,0.35,-0.85),(1.2,0.06,1.7),ry=-0.5,rz=-0.35)
ct = Part("tail", PAPER); ct.box((-0.85,0.2,0),(0.9,0.06,0.5),rz=0.5)
write_glb(f"{MOD}/origami_crane.glb", [cb, neck, beak, wl, wr, ct])

# --- clockwork gear (facing +Z) ---
gear = Part("gear", BRASS); gear.cylinder((0,0,0),0.85,0.18,24)
for i in range(12):
    a = 2*math.pi*i/12; gear.box((math.cos(a)*1.05, math.sin(a)*1.05, 0),(0.28,0.28,0.18),rz=a)
for i in range(4): gear.box((0,0,0.02),(1.5,0.2,0.24),rz=i*math.pi/4)
hub = Part("hub", (0.55,0.4,0.18)); hub.cylinder((0,0,0.05),0.28,0.3,16)
write_glb(f"{MOD}/clockwork_gear.glb", [gear, hub])

# --- astrolabe ring ---
ring = Part("ring", BRASS)
for i in range(36):
    a = 2*math.pi*i/36
    ring.box((math.cos(a)*1.6, math.sin(a)*1.6, 0),(0.12,0.3,0.1),rz=a+1.57)
for i in range(4): ring.box((0,0,0),(3.1,0.09,0.07),rz=i*math.pi/4)
write_glb(f"{MOD}/astrolabe_ring.glb", [ring])

# --- pagoda island starter ---
isl = Part("island", (0.90,0.82,0.70)); isl.cone((0,-1.4,0),(4.6,3.0,4.6),9,rx=3.14159,apex=(0,.5,0))
top = Part("top", PAPER); top.cylinder((0,0.15,0),2.3,0.3,9,axis='y')
walls = Part("walls", PAPER); walls.box((0,1.1,0),(2.2,1.9,2.2))
p1 = Part("roof1", ROOF); p1.cone((0,2.3,0),(3.6,0.9,3.6),4,ry=0.785)
w2 = Part("walls2", PAPER); w2.box((0,3.1,0),(1.6,1.4,1.6))
p2 = Part("roof2", ROOF); p2.cone((0,4.1,0),(2.7,0.8,2.7),4,ry=0.785)
sp = Part("spire", BRASS); sp.cone((0,4.9,0),(0.3,1.0,0.3),6)
write_glb(f"{MOD}/pagoda_island_starter.glb", [isl, top, walls, p1, w2, p2, sp])
print("done")
