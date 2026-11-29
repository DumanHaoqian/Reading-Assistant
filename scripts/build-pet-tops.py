"""Build just the raincoat, cardigan and overalls. Uses the standard skin-atlas tooling."""
import json
from pathlib import Path
from runpy import run_path

import numpy as np
from PIL import Image

SKINS = run_path(str(Path(__file__).with_name("build-pet-skins.py")))
ball_layer = run_path(str(Path(__file__).with_name("build-pet-ball-mask.py")))["ball_layer"]
ART, SIDE, CLOTH = (SKINS[k] for k in ("ART", "SIDE", "CLOTH"))
tile, save = (SKINS[k] for k in ("tile", "save"))


def ellipse(u, v, x, y, rx, ry):
    return ((u - x) / rx)**2 + ((v - y) / ry)**2 < 1


def raincoat(u, v, color):
    curve = np.sin(np.pi * u.clip(0, 1))
    neck = -.045 + .09 * curve
    hem = .92 + .065 * curve
    edge = .65 + .016 * np.sin(np.pi * v)
    color[:] = (249, 198, 74)
    # A folded hood across both shoulders, split where the snaps meet.
    flap = np.interp(u, [0,.16,.33,.50,.65,.79,.91,1], [.18,.26,.23,.15,.065,.19,.20,.13])
    color[v < flap + .038] = (187, 128, 46)
    color[v < flap] = (255, 220, 114)
    color[np.abs(v - neck - .018) < .014] = (255, 236, 160)
    color[(abs(u - edge) < .042) & (v > flap)] = (225, 161, 49)
    color[(abs(u - edge + .032) < .009) & (v > flap)] = (252, 217, 124)
    for y in (.23, .52, .80):
        color[ellipse(u, v, .66, y, .027, .034)] = (127, 94, 53)
        color[ellipse(u, v, .655, y - .007, .014, .018)] = (254, 233, 168)
    for x in (.30, .86):
        welt = v - (.65 - (u - x) * .36)
        pocket = abs(u - x) < .09
        color[pocket & (abs(welt) < .025)] = (177, 123, 41)
        color[pocket & (welt > -.048) & (welt < -.015)] = (255, 221, 120)
    color[v > hem - .043] = (221, 159, 55)
    return (v > neck) & (v < hem), 1 + .022 * np.cos(13 * u + 1.2 * v)


def cardigan(u, v, color):
    # The V reveals a wedge of the mascot's own fur. The knitted binding then
    # continues down the front as a single, clearly visible button band.
    neck = np.interp(u, [0,.22,.36,.63,.84,1], [.065,-.042,-.02,.36,-.01,.075])
    hem = .85 + .073 * np.sin(np.pi * u.clip(0, 1))
    front = .635 + .010 * v
    color[:] = (193, 99, 120)
    ribbing = (v < neck + .089) | (v > hem - .115) | (abs(u - front) < .055)
    color[ribbing] = (158, 69, 90)
    color[((v < neck + .025) | (abs(u - front + .056) < .011)) & (v < hem - .11)] = (232, 157, 164)
    pocket = (abs(u - .33) < .105) & (v > .56) & (v < .70 + .055 * np.cos((u - .33) * 13))
    color[pocket] = (177, 81, 105)
    color[pocket & (v < .585)] = (235, 167, 171)
    for y in (.41, .59, .77):
        color[ellipse(u, v, .64, y, .033, .042)] = (115, 62, 68)
        color[ellipse(u, v, .636, y - .005, .027, .031)] = (250, 221, 178)
    knit = np.where(ribbing, .033 * np.cos(u * 132), .016 * np.cos(132 * u + .8 * np.cos(v * 82)))
    return (v > neck) & (v < hem), 1 + knit


def overalls(u, v, color):
    hem = .94 + .045 * np.sin(np.pi * u.clip(0, 1))
    left = .255 + .135 * v
    right = .915 - .075 * v
    straps = (abs(u - left) < .059) | (abs(u - right) < .059)
    bib_left = .28 - .025 * v
    bib_right = .92 + .03 * v
    bib_top = .26 + .027 * np.cos((u - .61) * 6)
    bib = (u > bib_left) & (u < bib_right) & (v > bib_top)
    waist = .64 + .08 * np.sin(np.pi * u.clip(0, 1))
    color[:] = (83, 135, 118)
    color[straps] = (95, 147, 126)
    color[straps & ((abs(abs(u - left) - .046) < .009) | (abs(abs(u - right) - .046) < .009))] = (174, 188, 145)
    color[bib & (v < bib_top + .029)] = (158, 180, 143)
    for x in (.287, .897):
        color[(abs(u - x) < .056) & (abs(v - .224) < .037)] = (217, 182, 113)
        color[(abs(u - x) < .030) & (abs(v - .222) < .011)] = (82, 95, 80)
    # A shield-shaped patch pocket with a broad contrasting stitched rim.
    pocket_x = abs(u - .601)
    pocket_bottom = .64 - pocket_x * .42
    pocket = (pocket_x < .149) & (v > .367) & (v < pocket_bottom)
    color[pocket] = (186, 194, 153)
    inner = (pocket_x < .133) & (v > .392) & (v < pocket_bottom - .022)
    color[inner] = (71, 118, 104)
    color[(u > .708) & (u < .765) & (v > .39) & (v < .435)] = (214, 156, 89)
    color[(v > waist) & (v < waist + .045)] = (64, 108, 96)
    color[(v > hem - .033)] = (64, 106, 94)
    shape = (straps & (v < .35)) | bib | (v > waist)
    twill = 1 + .016 * np.cos(157 * u - 88 * v)
    return shape & (v > -.045) & (v < hem), twill


TOPS = (raincoat, cardigan, overalls)


def fit(top, coords):
    u, v, light, opacity = coords
    color = np.empty((*u.shape, 3), dtype=float)
    shape, texture = top(u, v, color)
    edge = (u >= -.004) & (u <= 1.005)
    shade = (.84 + .16 * np.sin(np.pi * u.clip(0, 1))) * np.clip(light / 229, .52, 1.08)
    pixels = np.dstack((color * (shade * texture)[:, :, None], 255 * opacity * shape * edge))
    return Image.fromarray(np.uint8(pixels.clip(0, 255))).resize((SIDE, SIDE), Image.Resampling.LANCZOS)


def build(poses=("idle", "wave", "sway", "nap", "ball")):
    metadata = json.loads((ART / "official-frames.js").read_text().split("OfficialArt=")[1].rstrip(";\n"))
    for pose in poses:
        clip = metadata["clips"].get(pose)
        count = len(clip["frames"]) if clip else {"nap": 26, "ball": 67}[pose]
        source = f"official-{pose}.webp" if clip else f"break-{pose}-original.webp"
        actor = Image.open(ART / source).convert("RGBA")
        atlases = {top: Image.new("RGBA", actor.size) for top in TOPS}
        if pose == "ball":
            reference = tile(actor, 0)
            coords = CLOTH["torso_coordinates"](reference)
            clean_tops = {top: fit(top, coords) for top in TOPS}
        for index in range(count):
            frame = tile(actor, index)
            if pose != "ball":
                coords = CLOTH["torso_coordinates"](frame)
            for top, atlas in atlases.items():
                if pose == "ball":
                    layer = clean_tops[top].copy()
                    ball_layer(layer, frame, index)
                else:
                    layer = fit(top, coords)
                atlas.paste(layer, ((index % 10) * SIDE, (index // 10) * SIDE))
                if pose == "idle" and index == 0:
                    save(layer, top.__name__, "poster")
        for top, atlas in atlases.items():
            save(atlas, top.__name__, pose)
        print(f"{pose}: {count} frames per top", flush=True)


if __name__ == "__main__":
    build()
