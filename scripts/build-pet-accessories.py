"""Fit the celadon bucket hat, headphones, bow tie and star pin to Kanshan.

Run with the same Pillow, numpy, scipy and resvg-py environment as
build-pet-skins.py. SVG sources live in skin-art. Outputs share the official
sprite grid, including the padded final row.
"""
from io import BytesIO
import json
from pathlib import Path
from runpy import run_path
from xml.etree import ElementTree

import numpy as np
from PIL import Image
from resvg_py import svg_to_bytes
from scipy.ndimage import map_coordinates

HERE = Path(__file__).resolve().parent
SKINS = run_path(str(HERE / "build-pet-skins.py"))
ART, SIDE = SKINS["ART"], SKINS["SIDE"]
CLOTH = SKINS["CLOTH"]
ball_layer = run_path(str(HERE / "build-pet-ball-mask.py"))["ball_layer"]
NAMES = ("bucket", "headphones", "bowtie", "starpin")
# In torso UV space, the book opens below these two lapel pieces.
LAPEL = {"bowtie": (.415, -.012, .96, .305), "starpin": (.177, .072, .374, .364)}


def drawing(name, part=None):
    root = ElementTree.parse(HERE / "skin-art" / f"{name}.svg").getroot()
    if part:
        for element in list(root):
            if element.get("id") and element.get("id") != part:
                root.remove(element)
    pixels = svg_to_bytes(svg_string=ElementTree.tostring(root, encoding="unicode"),
                          zoom=SKINS["SS"], skip_system_fonts=True)
    return Image.open(BytesIO(pixels)).convert("RGBA")


def headwear(actor, eye_box, art):
    ears, _, _, _ = SKINS["landmarks"](actor, eye_box)
    axis = ears[1] - ears[0]
    placement = SKINS["pose"](np.array([93, 35]), ears.mean(axis=0), axis,
                              np.clip(np.linalg.norm(axis) / 40, .90, 1.08), 1)
    bucket = SKINS["transform"](art["bucket"], placement, contain_crown=True)
    rear = SKINS["transform"](art["headphones-back"], placement, contain_crown=True)
    # The far ear cup and arch pass behind the face; only the near swivel and
    # near pad touch the visible side. This also protects both eyes in profile.
    background = 1 - np.asarray(actor.getchannel("A"), dtype=float) / 255
    rear.putalpha(Image.fromarray(np.uint8(np.asarray(rear.getchannel("A")) * background)))
    rear.alpha_composite(SKINS["transform"](art["headphones-front"], placement))
    return {"bucket": bucket, "headphones": rear}


def lapel_piece(texture, coords, bounds):
    u, v, luminance, opacity = coords
    u0, v0, u1, v1 = bounds
    ys, xs = np.nonzero((u >= u0) & (u <= u1) & (v >= v0) & (v <= v1))
    layer = Image.new("RGBA", (SIDE * 2, SIDE * 2))
    if len(ys):
        area = np.s_[ys.min():ys.max()+1, xs.min():xs.max()+1]
        h, w = texture.shape[:2]
        uv = [(v[area]-v0) / (v1-v0) * (h-1), (u[area]-u0) / (u1-u0) * (w-1)]
        patch = np.stack([map_coordinates(texture[:, :, ch], uv, order=1)
                          for ch in range(4)], axis=2).astype(float)
        shade = .55 + .45 * np.clip(luminance[area]/225, .4, 1.06)
        patch[:, :, :3] *= shade[:, :, None]
        patch[:, :, 3] *= opacity[area]
        layer.paste(Image.fromarray(patch.clip(0, 255).astype("uint8")), (xs.min(), ys.min()))
    return layer.resize((SIDE, SIDE), Image.Resampling.LANCZOS)


def build():
    metadata = json.loads((ART / "official-frames.js").read_text().split("OfficialArt=")[1].rstrip(";\n"))
    art = {name: drawing(name) for name in ("bucket", *LAPEL)}
    for part in ("back", "front"):
        art[f"headphones-{part}"] = drawing("headphones", part)
    for name in LAPEL:
        art[name] = np.asarray(art[name])
    for name in ("idle", "nap", "ball", "sway", "wave"):
        clip = metadata["clips"].get(name)
        eyes = clip["frames"] if clip else [None] * (26 if name == "nap" else 67)
        path = ART / (f"official-{name}.webp" if clip else f"break-{name}-original.webp")
        sheet = Image.open(path).convert("RGBA")
        atlases = {key: Image.new("RGBA", sheet.size) for key in NAMES}
        if name == "ball":
            stable_fit = CLOTH["torso_coordinates"](SKINS["tile"](sheet, 0))
        for i, box in enumerate(eyes):
            actor = SKINS["tile"](sheet, i)
            items = headwear(actor, box, art)
            torso = stable_fit if name == "ball" else CLOTH["torso_coordinates"](actor)
            for key, bounds in LAPEL.items():
                items[key] = lapel_piece(art[key], torso, bounds)
                if name == "ball":
                    ball_layer(items[key], actor, i)
            for key, layer in items.items():
                atlases[key].paste(layer, ((i % metadata["columns"])*SIDE, (i // metadata["columns"])*SIDE))
                if name == "idle" and i == 0:
                    SKINS["save"](layer, key, "poster")
        for key, atlas in atlases.items():
            SKINS["save"](atlas, key, name)
        print(name, len(eyes), "frames fitted", flush=True)


if __name__ == "__main__":
    build()
