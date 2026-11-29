"""Build the break-time mini scenes from the verified Zhihu S3 animation pack.

python scripts/build-pet-break.py path/to/kanshan_material.zip
Pillow, numpy and scipy are also used by the base actor and wardrobe builders.
"""
from functools import lru_cache
import hashlib
import io
import math
from pathlib import Path
from runpy import run_path
import sys
import zipfile

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
base = run_path(str(HERE / "build-pet-art.py"))
cloth = run_path(str(HERE / "build-pet-wardrobe.py"))
DEST = HERE.parent / "assets" / "kanshan"
TILE = 192
SIZE = (TILE, TILE)
LANCZOS = Image.Resampling.LANCZOS
OUTFITS = ("original", "scarf", "vest")


def crop_mask(shape, points):
    scale = 3
    mask = Image.new("L", (TILE * scale, TILE * scale))
    draw = ImageDraw.Draw(mask)
    scaled = [round(v * scale) for v in points]
    if shape == "ellipse":
        draw.ellipse(scaled, fill=255)
    else:
        draw.polygon(scaled, fill=255)
    return mask.resize(SIZE, LANCZOS)


def bare():
    return Image.new("RGBA", SIZE)


def isolate(img, mask):
    return Image.composite(img, bare(), mask)


def wear(actor, outfit, silhouette=None):
    if outfit == "original":
        return actor.copy()
    fit = cloth["torso_coordinates"](silhouette if silhouette is not None else actor)
    return Image.alpha_composite(actor, cloth["fabric"](outfit, *fit))


def build(archive):
    content = archive.read_bytes()
    if hashlib.sha256(content).hexdigest() != base["PACKAGE_SHA"]:
        raise ValueError("Expected the official S3 archive used by the base actor.")
    with zipfile.ZipFile(io.BytesIO(content)) as z:
        def read(prefix):
            entry = next(e for e in z.infolist() if base["archive_name"](e).startswith("刘看山素材/刘看山动态/" + prefix + "_"))
            return Image.open(io.BytesIO(z.read(entry)))
        sleepy, playing = read("瞌睡"), read("运球")

    def frame(gif, index):
        gif.seek(index)
        return gif.convert("RGBA").resize(SIZE, LANCZOS)

    # The official catch has the paw outstretched on frame 7 and both paws
    # wrapped around the football on frame 9. Separate the reaching arm at its
    # shoulder so it can push the same ball down twice and roll it back.
    ready = frame(playing, 0)
    reach = frame(playing, 7)
    arm_mask = crop_mask("polygon", [134,106,141,106,177,124,178,133,167,130,145,121,134,116])
    arm = isolate(reach, arm_mask)
    ball_mask = crop_mask("ellipse", [102,120,160,176])
    ball_frame = frame(playing, 18)
    football = isolate(ball_frame, ball_mask).crop((104,120,158,175))
    # Use a clean circular edge from the ball, excluding the foot just behind it.
    circle = Image.new("L", (216,216))
    ImageDraw.Draw(circle).ellipse((2,2,213,213),fill=255)
    football = football.resize((54,54),LANCZOS)
    football.putalpha(circle.resize(football.size,LANCZOS))

    # Replace the resting far arm with the extended one. The torso and feet
    # remain in their original position throughout both bounces.
    erase = crop_mask("polygon", [134,108,150,111,152,153,133,151,132,145,136,135])
    torso = Image.composite(bare(), ready, erase)
    @lru_cache(maxsize=None)
    def dressed_reach(outfit):
        return wear(torso, outfit, ready)

    @lru_cache(maxsize=None)
    def official_hold(outfit, index):
        shot = frame(playing, index)
        if outfit == "original":
            return shot
        result = wear(shot, outfit, ready)
        # Preserve the hands and ball in front of the chest. Their exact pixels
        # come from the catch, including the shadows along the fingertips.
        mask = crop_mask("polygon", [56,105,69,108,91,116,105,115,113,101,129,97,185,100,187,177,108,173,104,139,82,131,63,122])
        return Image.composite(shot,result,mask)

    def drop(img, obj, x, y, radius, angle):
        size = max(1,round(2 * radius))
        stamp = obj.rotate(angle,Image.Resampling.BICUBIC).resize((size,size),LANCZOS)
        img.alpha_composite(stamp,(round(x-radius),round(y-radius)))

    def dribble(outfit, x, y, radius, angle, wrist):
        result = dressed_reach(outfit).copy()
        drop(result,football,x,y,radius,angle)
        moved_arm = arm.rotate(wrist,Image.Resampling.BICUBIC,center=(135,109))
        return Image.alpha_composite(result,moved_arm)

    def sequence(outfit):
        frames=[]
        # Incoming pass (10 frames), catch, two hand taps and a single return.
        for i in range(10):
            p=i/9
            frames.append(dribble(outfit,210-51*p,131-22*math.sin(math.pi*p)+15*p,
                                  13+9*p,86*(1-p),10*(1-p)))
        held = official_hold(outfit,10)
        frames.extend([official_hold(outfit,8), official_hold(outfit,9)] + [held]*3)
        for i in range(5):
            if i < 3:
                frames.append(official_hold(outfit,9-i))
            else:
                p=(i-2)/2
                frames.append(dribble(outfit,159-p,146-10*p,22-2*p,18*p,10*p))
        for beat in range(2):
            for i in range(13):
                p=(i+1)/13
                descent = (2*p)**2 if p<=.5 else (2*(1-p))**2
                frames.append(dribble(outfit,158+2*math.sin(math.pi*p),136+33*descent,
                                      20,18+160*(beat+p),10-18*math.sin(math.pi*p)))
        for i in range(5):
            if i < 2:
                p=(i+1)/2
                frames.append(dribble(outfit,158+p,136+10*p,20+2*p,338+20*p,10*(1-p)))
            else:
                frames.append(official_hold(outfit,5+i))
        frames.extend([held]*3)
        for i in range(10):
            if i < 3:
                frames.append(official_hold(outfit,9-i))
            else:
                p=(i-2)/7
                frames.append(dribble(outfit,159+54*p,146-25*math.sin(math.pi*p)+p,
                                      22-10*p,110*p,12*math.sin(math.pi*p)))
        frames.extend([wear(ready, outfit)]*3)
        return frames

    for outfit in OUTFITS:
        nap = [wear(frame(sleepy,i),outfit) for i in range(0,51,2)]
        for action,frames in [('nap',nap),('ball',sequence(outfit))]:
            base["encode"](base["atlas"](frames,TILE),DEST/f"break-{action}-{outfit}.webp")
            print(action,outfit,len(frames),flush=True)


if __name__ == "__main__":
    build(Path(sys.argv[1]))
