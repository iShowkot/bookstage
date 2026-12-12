"""Split a sky capture into soft sky light and the sun itself.

A browser lights its book from a small, blurred copy of the sky. If the sun
is left in that copy its enormous brightness leaks onto surfaces that face
away from it. So the sun is cut out of the copy and handed over separately
as a direction and a strength, to become a proper lamp.
"""
import math

import numpy as np


def split_sun(pixels, turn_deg, cap_factor=8.0):
    """pixels: float array (rows bottom-up, cols, 4), edited in place.
    Returns (direction in Blender world coordinates, irradiance RGB)."""
    h, w = pixels.shape[:2]
    rgb = pixels[..., :3]
    lum = rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    cap = float(np.median(lum)) * cap_factor
    over = lum > cap
    if not over.any():
        return None, [0.0, 0.0, 0.0]
    el = (np.arange(h) + 0.5) / h * math.pi - math.pi / 2
    phi = ((np.arange(w) + 0.5) / w - 0.5) * 2 * math.pi
    solid = (2 * math.pi / w) * (math.pi / h) * np.cos(el)[:, None] * np.ones((1, w))
    keep = np.where(over, cap / np.maximum(lum, 1e-9), 1.0)[..., None]
    removed = rgb * (1 - keep)
    energy = (removed * solid[..., None]).sum(axis=(0, 1))
    # Where each column of the picture sits in the world once the sky has been
    # turned (measured against Cycles, see the hand-off notes).
    az = -phi - math.radians(turn_deg)
    wgt = (removed.sum(axis=2) * solid)
    d = np.array([
        (wgt * (np.cos(el)[:, None] * np.cos(az)[None, :])).sum(),
        (wgt * (np.cos(el)[:, None] * np.sin(az)[None, :])).sum(),
        (wgt * np.sin(el)[:, None]).sum(),
    ])
    d /= np.linalg.norm(d)
    rgb *= keep
    return [float(x) for x in d], [float(x) for x in energy]
