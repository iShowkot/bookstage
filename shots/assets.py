"""Download Poly Haven assets (CC0) for the composed shots.

Models come as glTF with their textures; HDRIs as .hdr. Files land in
shots/cache/ which is not committed. Runs on the build machine.
"""
import json
import os
import sys
import urllib.request

UA = {"User-Agent": "bookstage (https://github.com/iShowkot/bookstage)"}
CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cache")


def _get(url):
    if os.environ.get("SHOTS_OFFLINE"):
        raise OSError("offline")
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def _save(url, path):
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = _get(url)
    with open(path, "wb") as f:
        f.write(data)


def model(asset, res="2k"):
    """Return the path of the asset's .gltf, downloading it if needed."""
    folder = os.path.join(CACHE, "models", asset)
    main = os.path.join(folder, f"{asset}_{res}.gltf")
    if os.path.exists(main):
        return main
    files = json.loads(_get(f"https://api.polyhaven.com/files/{asset}"))
    entry = files["gltf"].get(res) or files["gltf"][sorted(files["gltf"])[0]]
    g = entry["gltf"]
    for rel, inc in g.get("include", {}).items():
        _save(inc["url"], os.path.join(folder, rel))
    _save(g["url"], main)
    return main


def hdri(asset, res="4k"):
    path = os.path.join(CACHE, "hdris", f"{asset}_{res}.hdr")
    if not os.path.exists(path):
        files = json.loads(_get(f"https://api.polyhaven.com/files/{asset}"))
        _save(files["hdri"][res]["hdr"]["url"], path)
    return path


def texture(asset, res="2k"):
    """Return {map name: path} for a material (diffuse, normal, rough...)."""
    folder = os.path.join(CACHE, "textures", asset)
    files = json.loads(_get(f"https://api.polyhaven.com/files/{asset}"))
    out = {}
    for name, sizes in files.items():
        if not isinstance(sizes, dict) or res not in sizes:
            continue
        fmt = sizes[res].get("jpg") or sizes[res].get("png")
        if not fmt:
            continue
        path = os.path.join(folder, os.path.basename(fmt["url"]))
        _save(fmt["url"], path)
        out[name] = path
    return out


if __name__ == "__main__":
    for a in sys.argv[1:]:
        print(a, model(a))
