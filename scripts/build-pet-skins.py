"""Fit interchangeable clothing to the bundled official animation frames.

Run python scripts/build-pet-skins.py with Pillow, numpy, scipy and resvg-py.
The SVG drawings are in the coordinate space of the 192 px idle poster.
"""
import io
import json
from pathlib import Path
from runpy import run_path

import numpy as np
from PIL import Image
from resvg_py import svg_to_bytes
from scipy import ndimage, signal

HERE = Path(__file__).resolve().parent
ART = HERE.parent / "assets" / "kanshan"
CLOTH = run_path(str(HERE / "build-pet-wardrobe.py"))
SIDE = 192
HEADGEAR = ("beanie", "beret", "glasses", "mask")
SS = 3


def landmarks(actor, eye_box):
    rgba = np.asarray(actor)
    light = rgba[:, :, :3].mean(axis=2)
    solid = rgba[:, :, 3] > 160
    # Ear peaks remain visible even when the near eye is closed or the two
    # ears project close together as the official character turns to the side.
    fur = solid[:90] & (light[:90] > 178)
    contour = ndimage.median_filter(np.where(fur.any(axis=0), fur.argmax(axis=0), 200), 3)
    peaks, _ = signal.find_peaks(-contour, prominence=1, distance=7)
    tips = sorted(sorted(peaks, key=lambda x: contour[x])[:2])
    ears = np.array([(x, contour[x]) for x in tips])
    labels, count = ndimage.label(solid & (light < 105))
    sizes = np.bincount(labels.ravel(), minlength=count+1)
    centers = ndimage.center_of_mass(solid & (light < 105), labels, range(1, count+1))
    nose_id = max((i for i, (y, x) in enumerate(centers, 1)
                   if 28 < y < 125 and x > ears.mean(axis=0)[0] - 6), key=sizes.__getitem__)
    nose_mask = labels == nose_id
    rows, cols = np.nonzero(nose_mask)
    if np.ptp(rows) > 43:
        # In one catch pose a fingertip touches the nose. Use the round top
        # profile to separate it before fitting the glasses to the muzzle.
        top = rows.min()
        cx = np.median(cols[rows < top + 9])
        yy, xx = np.ogrid[:SIDE, :SIDE]
        nose_mask &= ((xx-cx)/21)**2 + ((yy-top-17)/19)**2 < 1
    nose = np.array(ndimage.center_of_mass(nose_mask)[::-1])
    if eye_box:
        x, y, w, h = eye_box[:4]
        eye = np.array([x+w/2, y+h/2])
    else:
        # The sleeping sheet already contains its eye. Slit-shaped eyes were
        # also left in the regular body atlases by the official-art builder.
        predicted = nose + [-44, 0]
        candidates = [np.array([x, y]) for i, (y, x) in enumerate(centers, 1)
                      if 5 <= sizes[i] <= 110 and abs(x-predicted[0]) < 20 and abs(y-predicted[1]) < 30]
        eye = min(candidates, key=lambda p: np.linalg.norm(p-predicted)) if candidates else predicted
    return ears, eye, nose, nose_mask


def pose(ref, target, axis, horizontal, vertical):
    angle = np.arctan2(axis[1], axis[0])
    cs, sn = np.cos(angle), np.sin(angle)
    linear = np.array([[cs, -sn], [sn, cs]]) @ np.diag([horizontal, vertical])
    return linear, target - linear @ ref


def transform(drawing, matrix, contain_crown=False):
    linear, shift = matrix
    if contain_crown:
        # At the top of the greeting jump, gently compress the wool above
        # its brim rather than cutting the beret's stem at the tile edge.
        x0, y0, x1, _ = np.array(drawing.getbbox())/SS
        top = min((linear @ (x, y0) + shift)[1] for x in (x0, x1))
        if top < 1:
            brim = (linear @ (93, 54) + shift)[1]
            squeeze = (brim-1)/(brim-top)
            linear, shift = linear.copy(), shift.copy()
            linear[1] *= squeeze
            shift[1] = brim+(shift[1]-brim)*squeeze
    inverse = np.linalg.inv(linear)
    coeff = np.column_stack((inverse, -inverse @ shift * SS)).flatten()
    return drawing.transform(drawing.size, Image.Transform.AFFINE, coeff, Image.Resampling.BICUBIC
                             ).resize((SIDE, SIDE), Image.Resampling.LANCZOS)


def head_layers(actor, eye_box, far_eye, drawings):
    ears, eye, nose, nose_mask = landmarks(actor, eye_box)
    ear_axis = ears[1] - ears[0]
    # Keep the hat's volume when the head yaws and the ears overlap.
    hat = pose(np.array([93, 35]), ears.mean(axis=0), ear_axis,
               np.clip(np.linalg.norm(ear_axis)/40, .90, 1.08), 1)
    direction = nose-eye
    face = pose(np.array([91., 73.]), eye, direction,
                np.clip(np.linalg.norm(direction)/45, .74, 1.12), 1)
    if far_eye:
        x, y, w, h = far_eye[:4]
        eye_line = np.array([x+w/2, y+h/2])-eye
        front = pose(np.array([71., 73.]), eye, eye_line, np.linalg.norm(eye_line)/59, 1)
    rim_occlusion = ndimage.gaussian_filter(nose_mask.astype(float), .65)
    layers = {}
    for name in HEADGEAR:
        if name in ("beanie", "beret"):
            item = transform(drawings[name], hat, contain_crown=True)
        elif far_eye:
            item = transform(drawings[name+"-front"], front)
        else:
            item = transform(drawings[name], face)
        if name in ("glasses", "mask"):
            # The nose projects in front of the bridge and the face covering.
            alpha = np.asarray(item.getchannel("A")) * (1-rim_occlusion)
            item.putalpha(Image.fromarray(np.uint8(np.round(alpha))))
        layers[name] = item
    return layers


def striped_shirt(coords):
    u, v, light, opacity = coords
    curve = np.sin(np.pi*np.clip(u, 0, 1))
    neck = -.04 + .14 * curve**2
    hem = .89 + .06*curve
    border = (u >= -.005) & (u <= 1.008) & (v >= neck) & (v < hem)
    seam = v - .063 * curve - .026*u
    pigment = np.zeros((*u.shape, 3))
    pigment[:] = [240, 229, 201]
    pigment[(seam > .18) & ((seam-.18) % .19 < .074)] = [53, 100, 142]
    pigment[v < neck + .043] = [63, 98, 125]
    pigment[v > hem - .026] = [207, 185, 147]
    # A little woven red flag at the side seam.
    pigment[(u > .84) & (u < .96) & (v > .62) & (v < .685)] = [185, 77, 63]
    shade = (.81+.19*curve) * np.clip(light/229, .52, 1.08)
    pixels = np.dstack((pigment * shade[:, :, None], 255 * border * opacity))
    return Image.fromarray(np.uint8(np.clip(pixels, 0, 255))).resize((SIDE, SIDE), Image.Resampling.LANCZOS)


def ball_layer(garment, bare, dressed, reference, fitted_vest):
    # The existing dressed ball sheet is a clean foreground matte: wherever
    # its vest disappears behind a paw or the football, hide the new cloth too.
    a = np.asarray(bare, dtype=float)[:, :, :3]
    b = np.asarray(dressed, dtype=float)[:, :, :3]
    base = np.asarray(reference, dtype=float)[:, :, :3]
    vest = np.asarray(fitted_vest, dtype=float)
    diff = np.linalg.norm(b-a, axis=2)
    strength = np.linalg.norm(vest[:, :, :3]-base, axis=2) * vest[:, :, 3]/255
    coverage = np.clip(diff/np.maximum(1, strength), 0, 1)
    # Below the collar, the ball only enters from the front. A new sleeve
    # can reach outside the vest silhouette if the underlying official pose
    # is still fur. The raised paw and stitch pattern stay visible.
    change = np.max(abs(a-base), axis=2)
    yy, xx = np.indices(change.shape)
    front = (xx > 88) & (yy > 105) & (yy < 165)
    visible = np.where(strength > 18, coverage, np.where(front & (change > 26), 0, 1))
    garment.putalpha(Image.fromarray(np.uint8(np.asarray(garment.getchannel("A")) * visible)))


def tile(sheet, index):
    x, y = SIDE*(index % 10), SIDE*(index // 10)
    return sheet.crop((x, y, x+SIDE, y+SIDE))


def save(layer, name, pose_name):
    layer.save(ART / f"skin-{name}-{pose_name}.webp", method=4, quality=91, alpha_quality=100)


def build():
    metadata = json.loads((ART / "official-frames.js").read_text().split("OfficialArt=")[1].rstrip(";\n"))
    drawings = {n: Image.open(io.BytesIO(svg_to_bytes(svg_path=str(HERE / "skin-art" / f"{n}.svg"),
                                                    zoom=SS, skip_system_fonts=True))).convert("RGBA")
                for n in (*HEADGEAR, "glasses-front", "mask-front")}
    for name in ("idle", "nap", "ball", "sway", "wave"):
        clip = metadata["clips"].get(name)
        eyes = clip["frames"] if clip else [None]*(26 if name == "nap" else 67)
        sheet = Image.open(ART / (f"official-{name}.webp" if clip else f"break-{name}-original.webp")).convert("RGBA")
        layers = {n: Image.new("RGBA", sheet.size) for n in (*HEADGEAR, "stripe")}
        if not clip:
            layers["scarf"] = Image.new("RGBA", sheet.size)
        if name == "ball":
            reference = tile(sheet, 0)
            stable_fit = CLOTH["torso_coordinates"](reference)
            baked = Image.open(ART / "break-ball-vest.webp").convert("RGBA")
            fitted_vest = CLOTH["fabric"]("vest", *stable_fit)
        for i, box in enumerate(eyes):
            actor = tile(sheet, i)
            far_eye = clip["farEyes"].get(str(i)) if clip else None
            items = head_layers(actor, box, far_eye, drawings)
            coords = stable_fit if name == "ball" else CLOTH["torso_coordinates"](actor)
            items["stripe"] = striped_shirt(coords)
            if not clip or (name == "idle" and i == 0):
                items["scarf"] = CLOTH["fabric"]("scarf", *coords)
            if name == "ball":
                for clothing in ("stripe", "scarf"):
                    ball_layer(items[clothing], actor, tile(baked, i), reference, fitted_vest)
            for n, layer in items.items():
                if n in layers:
                    layers[n].paste(layer, ((i%10)*SIDE, (i//10)*SIDE))
                if name == "idle" and i == 0:
                    save(layer, n, "poster")
        for n, layer in layers.items():
            save(layer, n, name)
        print(name, len(eyes), "frames fitted", flush=True)


if __name__ == "__main__":
    build()
