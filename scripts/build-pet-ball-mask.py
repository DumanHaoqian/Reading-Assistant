"""Keep the moving paws and football in front of fitted torso wearables."""
import numpy as np
from PIL import Image

# The catch sequence in build-pet-break.py reuses four poses while the ball
# overlaps the torso. Each entry gives its center, radius and output frames.
CATCHES = (
    ((155, 152), 25, (17, 48, 56)),
    ((146, 140), 26, (10, 16, 49, 55)),
    ((134, 132), 26, (11, 15, 50, 54)),
    ((130, 132), 26, (12, 13, 14, 51, 52, 53)),
)
BALLS = {index: (center, radius) for center, radius, indices in CATCHES for index in indices}


def ball_layer(garment, bare, index):
    actor = np.asarray(bare, dtype=float)
    light = actor[:, :, :3].mean(axis=2)
    # Dark paws cover the clothing. Use the current catch, since the paw
    # crosses the pale belly as the ball approaches and recedes.
    visibility = np.clip((light - 36) / 69, 0, 1) * (actor[:, :, 3] / 255)
    if index in BALLS:
        (x, y), radius = BALLS[index]
        yy, xx = np.indices(light.shape)
        visibility *= np.clip(np.hypot(xx - x, yy - y) - radius + .5, 0, 1)
    garment.putalpha(Image.fromarray(np.uint8(np.asarray(garment.getchannel("A")) * visibility)))
