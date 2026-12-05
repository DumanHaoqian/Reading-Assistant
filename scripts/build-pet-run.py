"""Split Kanshan's official resting frame into layers for the running rig.

Usage: python scripts/build-pet-run.py

Reads frame 0 of assets/kanshan/official-idle.webp (and of each outfit's idle
atlas) and writes, all 192 x 192:

  run-body.webp          the body with both arms and the legs taken away
  run-arms.webp          just the two arms, exactly as drawn in the official frame
  run-<outfit>.webp      each outfit, continued under the arm it used to stop at

Composited back together at rest, arms over body reproduce the official
frame. The fur hidden behind the back arm (the body's edge and where the tail
meets it) is filled smoothly from the fur around it, so the arm can swing
away without leaving a hole.
"""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets" / "kanshan"
SIZE = 192
OUTFITS = ("scarf", "vest")
# Measured from the official frame: the body's left edge above the arm, how far
# its bottom corner curls in by the hips, and the tail as a circle (x, y, r).
BODY_EDGE, BODY_CORNER = 62.5, 9
TAIL = (55.8, 133.6, 11.8)


def frame_zero(path):
    image = Image.open(path).convert("RGBA").crop((0, 0, SIZE, SIZE))
    return np.asarray(image).astype(np.float64) / 255


def premultiply(rgba):
    out = rgba.copy()
    out[..., :3] *= out[..., 3:]
    return out


def unpremultiply(p):
    out = p.copy()
    alpha = np.clip(out[..., 3:], 1e-6, None)
    out[..., :3] = np.where(out[..., 3:] > 1e-6, out[..., :3] / alpha, 0)
    return np.clip(out, 0, 1)


def dilate(mask, steps=1):
    for _ in range(steps):
        grown = mask.copy()
        grown[1:] |= mask[:-1]
        grown[:-1] |= mask[1:]
        grown[:, 1:] |= mask[:, :-1]
        grown[:, :-1] |= mask[:, 1:]
        mask = grown
    return mask


def harmonic_fill(p, hole, iterations=3000):
    """Fill `hole` so each pixel is the mean of its neighbours (premultiplied)."""
    out = p.copy()
    out[hole] = 0
    for _ in range(iterations):
        mean = (np.roll(out, 1, 0) + np.roll(out, -1, 0) + np.roll(out, 1, 1) + np.roll(out, -1, 1)) / 4
        out[hole] = mean[hole]
    return out


def save(p, name):
    rgba = np.rint(unpremultiply(p) * 255).astype(np.uint8)
    Image.fromarray(rgba, "RGBA").save(ASSETS / name, lossless=True, quality=100, method=6)
    print("wrote", name)


def main():
    base = frame_zero(ASSETS / "official-idle.webp")
    p = premultiply(base)
    ys, xs = np.mgrid[0:SIZE, 0:SIZE]
    dark = (base[..., 3] > .4) & (base[..., :3].max(axis=2) < .35)
    arm_rows = (ys >= 104) & (ys < 152)
    back_core = dark & arm_rows & (xs >= 40) & (xs < 80)
    front_core = dark & arm_rows & (xs >= 130) & (xs < 160)
    # Include the soft edge pixels that blend the arm into the fur or the background.
    back = dilate(back_core, 2)
    front = dilate(front_core, 1) & (base[..., 3] > 0)

    # Behind the back arm the outline is two shapes the frame shows elsewhere:
    # the body's straight left edge, rounding into its bottom corner, and the
    # round tail. Their union is the coverage; the fur colour is filled
    # smoothly from the opaque fur around the hole.
    edge = BODY_EDGE + BODY_CORNER * np.clip((ys - 128) / 20, 0, None) ** 2
    body_cover = np.clip(xs + .5 - edge, 0, 1)
    tail_cover = np.clip(TAIL[2] - np.hypot(xs + .5 - TAIL[0], ys + .5 - TAIL[1]) + .5, 0, 1)
    cover = np.maximum(body_cover, tail_cover)
    fill = harmonic_fill(p, back)
    colour = fill[..., :3] / np.clip(fill[..., 3:], 1e-6, None)
    body = p.copy()
    body[back, :3] = np.clip(colour[back], 0, 1) * cover[back][:, None]
    body[back, 3] = cover[back]

    # The front arm hangs outside the outline; the body ends one column before it.
    boundary = np.where(ys < 136.5, 135, np.where(ys < 139.5, 134, 133))
    front_cut = front & (xs >= boundary)
    body[front_cut] = 0

    # Legs come from the rig; keep the fur between their tops.
    floor = np.where((xs >= 93.5) & (xs < 111.5), 157, 155)
    body[ys >= floor] = 0
    body[(ys >= 150) & dark] = 0

    # Each arm is what the official pixel holds beyond the fur behind it, so the
    # layers composite back to the original.
    arms = np.zeros_like(p)
    for region in (back, front_cut):
        rest = body[region]
        orig = p[region]
        arm_color = np.array([.06, .06, .06, 1])
        # Solve orig = k * arm + (1 - k) * rest for the arm's coverage k.
        d = arm_color - rest
        k = np.clip(((orig - rest) * d).sum(1) / np.clip((d * d).sum(1), 1e-6, None), 0, 1)
        layer = orig - (1 - k)[:, None] * rest
        layer[:, 3] = k
        layer[:, :3] = np.clip(layer[:, :3], 0, layer[:, 3:])
        arms[region] = layer
    save(body, "run-body.webp")
    save(arms, "run-arms.webp")

    # Outfits stop at the back arm; carry the edge column under it.
    for outfit in OUTFITS:
        g = premultiply(frame_zero(ASSETS / f"wardrobe-{outfit}-idle.webp"))
        covered = back & (body[..., 3] > .5)
        for y in range(SIZE):
            cols = np.nonzero(covered[y])[0]
            if not len(cols):
                continue
            right = cols.max() + 1
            if right < SIZE and g[y, right, 3] > .5:
                for x in cols[::-1]:
                    g[y, x] = g[y, right] * (1 if right - x <= 5 else 0)
        g[ys >= floor] = 0
        save(g, f"run-{outfit}.webp")

    # Check: arms over body over the original background must match the official frame.
    rebuilt = arms + body * (1 - arms[..., 3:])
    error = np.abs(rebuilt - p)[..., 3][ys < 155].max()
    print("max alpha difference above the hips:", round(float(error), 4))


if __name__ == "__main__":
    main()
