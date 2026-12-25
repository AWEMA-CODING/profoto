"""Retouche Profoto : individuelle, par lot et intelligente.

Principes :
- non destructive : chaque photo garde une « recette » JSON ; l'original n'est jamais modifié ;
- une recette neutre exporte une copie identique, octet pour octet, du fichier d'origine ;
- les flous et rayons sont proportionnels à la taille de l'image : l'aperçu et l'export se ressemblent ;
- l'export garde le profil couleur (ICC) et les métadonnées, en JPEG 4:4:4 de haute qualité.

Chargé depuis le disque par engine/main.py (préfixe d'action « retouch_ »).
"""
from __future__ import annotations
import base64, copy, hashlib, io, json, math, os, secrets, shutil, threading, uuid
from collections import OrderedDict
from datetime import datetime
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = 120_000_000

# --- Recette -----------------------------------------------------------------------------------------------

FIELDS = {
    'exposure': (-3.0, 3.0), 'contrast': (-100, 100), 'highlights': (-100, 100), 'shadows': (-100, 100),
    'whites': (-100, 100), 'blacks': (-100, 100),
    'curveShadows': (-100, 100), 'curveMidtones': (-100, 100), 'curveHighlights': (-100, 100),
    'temperature': (-100, 100), 'tint': (-100, 100), 'vibrance': (-100, 100), 'saturation': (-100, 100),
    'clarity': (-100, 100), 'sharpness': (0, 100), 'noise': (0, 100),
    'faceLight': (0, 100), 'skinSmooth': (0, 100),
    'angle': (-45.0, 45.0),
}
GROUPS = {
    'light': ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks',
              'curveShadows', 'curveMidtones', 'curveHighlights'],
    'color': ['temperature', 'tint', 'vibrance', 'saturation'],
    'detail': ['clarity', 'sharpness', 'noise'],
    'portrait': ['faceLight', 'skinSmooth'],
    'crop': ['angle', 'crop', 'ratio'],
    'zones': ['zones'],
}
# Réglages par zone (visage, peau, reste de la photo) : offre payante, découpe par engine/segment.py.
ZONES = ('skin', 'face', 'rest')
ZONE_FIELDS = {
    'exposure': (-2.0, 2.0), 'contrast': (-100, 100), 'highlights': (-100, 100), 'shadows': (-100, 100),
    'temperature': (-100, 100), 'tint': (-100, 100), 'saturation': (-100, 100), 'clarity': (-100, 100),
    'smooth': (0, 100),
}
RATIOS = {'free': None, 'original': None, '1:1': 1.0, '4:5': 4 / 5, '5:4': 5 / 4, '2:3': 2 / 3, '3:2': 3 / 2, '9:16': 9 / 16, '16:9': 16 / 9}
LUMA = np.array([.2126, .7152, .0722], dtype=np.float32)


def neutral_recipe():
    recipe = {k: 0 for k in FIELDS}
    recipe['exposure'] = 0.0
    recipe['angle'] = 0.0
    recipe.update(crop=None, ratio='original')
    return recipe


def clean_recipe(raw):
    """Validate and clamp a recipe coming from the interface."""
    recipe = neutral_recipe()
    if not isinstance(raw, dict):
        raise ValueError('Recette de retouche invalide.')
    for key, (lo, hi) in FIELDS.items():
        if key in raw and raw[key] is not None:
            value = float(raw[key])
            if not math.isfinite(value):
                raise ValueError('Réglage de retouche invalide.')
            value = max(lo, min(hi, value))
            recipe[key] = round(value, 2) if key in ('exposure', 'angle') else int(round(value))
    if raw.get('ratio') in RATIOS:
        recipe['ratio'] = raw['ratio']
    crop = raw.get('crop')
    if crop:
        try:
            x, y, w, h = (float(crop[k]) for k in ('x', 'y', 'w', 'h'))
        except (KeyError, TypeError, ValueError):
            raise ValueError('Recadrage invalide.')
        if not all(math.isfinite(v) for v in (x, y, w, h)):
            raise ValueError('Recadrage invalide.')
        w = max(.05, min(1.0, w)); h = max(.05, min(1.0, h))
        x = max(0.0, min(1 - w, x)); y = max(0.0, min(1 - h, y))
        if not (x < 1e-4 and y < 1e-4 and w > 1 - 1e-4 and h > 1 - 1e-4):
            recipe['crop'] = {'x': round(x, 5), 'y': round(y, 5), 'w': round(w, 5), 'h': round(h, 5)}
    zones = clean_zones(raw.get('zones'))
    if zones:
        recipe['zones'] = zones
    return recipe


def clean_zones(raw):
    """Keep only known zones and non-zero settings ; an empty result means « no zone retouch »."""
    if not raw:
        return None
    if not isinstance(raw, dict) or set(raw) - set(ZONES):
        raise ValueError('Zone de retouche inconnue.')
    out = {}
    for zone, values in raw.items():
        if not values:
            continue
        if not isinstance(values, dict) or set(values) - set(ZONE_FIELDS):
            raise ValueError('Réglage de zone inconnu.')
        kept = {}
        for key, (lo, hi) in ZONE_FIELDS.items():
            if values.get(key) is None:
                continue
            value = float(values[key])
            if not math.isfinite(value):
                raise ValueError('Réglage de zone invalide.')
            value = max(lo, min(hi, value))
            value = round(value, 2) if key == 'exposure' else int(round(value))
            if value:
                kept[key] = value
        if kept:
            out[zone] = kept
    return out or None


def is_neutral(recipe):
    return all(not recipe.get(k) for k in FIELDS) and not recipe.get('crop') and not recipe.get('zones')


def needs_faces(recipe):
    return bool(recipe.get('faceLight') or recipe.get('skinSmooth') or recipe.get('zones'))


def needs_zones(recipe):
    return bool(recipe.get('zones'))


def recipe_key(recipe):
    return hashlib.sha1(json.dumps(recipe, sort_keys=True).encode()).hexdigest()[:16]


def merge_groups(target, source, groups):
    out = copy.deepcopy(target)
    for group in groups:
        if group not in GROUPS:
            raise ValueError('Groupe de réglages inconnu.')
        for key in GROUPS[group]:
            if key in source:
                out[key] = copy.deepcopy(source[key])
            else:
                out.pop(key, None)  # ex. coller « Zones » depuis une photo sans zone : les zones sont retirées
    return clean_recipe(out)

# --- Lecture des images ------------------------------------------------------------------------------------


def load(path, max_size=None):
    """Return (rgb float32 in [0,1], alpha uint8 or None, meta). Colour space of the file is kept as is."""
    with Image.open(path) as src:
        fmt = src.format
        icc = src.info.get('icc_profile')
        exif = src.getexif()
        if max_size and fmt == 'JPEG':
            src.draft('RGB', (max_size, max_size))
        src.load()
        im = ImageOps.exif_transpose(src)
    if 274 in exif:
        del exif[274]
    alpha = None
    if im.mode == 'CMYK':
        im = im.convert('RGB'); icc = None
    if im.mode in ('I;16', 'I;16B', 'I;16L', 'I'):
        arr = np.asarray(im, dtype=np.float32) / (65535.0 if np.asarray(im).max() > 255 else 255.0)
        arr = np.repeat(arr[..., None], 3, axis=2)
        im = None
    else:
        if im.mode in ('RGBA', 'LA') or (im.mode == 'P' and 'transparency' in im.info):
            im = im.convert('RGBA'); alpha = np.asarray(im.getchannel('A'))
        im = im.convert('RGB')
    if im is not None:
        if max_size and max(im.size) > max_size:
            scale = max_size / max(im.size)
            size = (max(1, round(im.width * scale)), max(1, round(im.height * scale)))
            im = im.resize(size, Image.Resampling.LANCZOS)
            if alpha is not None:
                alpha = np.asarray(Image.fromarray(alpha).resize(size, Image.Resampling.LANCZOS))
        arr = np.asarray(im, dtype=np.float32) / 255.0
    elif max_size and max(arr.shape[:2]) > max_size:
        scale = max_size / max(arr.shape[:2])
        arr = cv2.resize(arr, (max(1, round(arr.shape[1] * scale)), max(1, round(arr.shape[0] * scale))), interpolation=cv2.INTER_AREA)
    return np.ascontiguousarray(arr), alpha, {'format': fmt, 'icc': icc, 'exif': exif.tobytes() if len(exif) else b''}


def header(path):
    with Image.open(path) as src:
        size = src.size
        if src.getexif().get(274) in (5, 6, 7, 8):
            size = size[::-1]
        return size, src.format

# --- Visages et peau ---------------------------------------------------------------------------------------


def detect_faces(rgb, model):
    """Faces as normalised [x, y, w, h] boxes on an image of at most 900 px."""
    h, w = rgb.shape[:2]
    scale = min(1.0, 900 / max(h, w))
    small = cv2.resize((rgb * 255).astype(np.uint8), (max(1, round(w * scale)), max(1, round(h * scale))), interpolation=cv2.INTER_AREA)
    sh, sw = small.shape[:2]
    bgr = cv2.cvtColor(small, cv2.COLOR_RGB2BGR)
    boxes = []
    if model and Path(model).exists():
        detector = cv2.FaceDetectorYN.create(str(model), '', (sw, sh), score_threshold=.72, nms_threshold=.3, top_k=50)
        _, found = detector.detect(bgr)
        if found is not None:
            boxes = [list(map(float, f[:4])) for f in found]
    else:
        cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')
        boxes = [list(map(float, b)) for b in cascade.detectMultiScale(cv2.cvtColor(small, cv2.COLOR_RGB2GRAY), 1.1, 5, minSize=(24, 24))]
    out = []
    for x, y, fw, fh in boxes:
        if fw < 6 or fh < 6:
            continue
        out.append([round(max(0., x / sw), 5), round(max(0., y / sh), 5), round(min(1., fw / sw), 5), round(min(1., fh / sh), 5)])
    return out


def small_shape(shape, edge=720):
    h, w = shape[:2]
    scale = min(1.0, edge / max(h, w))
    return max(1, round(h * scale)), max(1, round(w * scale))


def upscale(mask, shape):
    h, w = shape[:2]
    return mask if mask.shape == (h, w) else cv2.resize(mask, (w, h), interpolation=cv2.INTER_LINEAR)


def face_mask(shape, faces):
    """Soft elliptic mask (0..1) covering each face and a little of the neck (computed small, then enlarged)."""
    h, w = small_shape(shape)
    mask = np.zeros((h, w), np.float32)
    if not faces:
        return upscale(mask, shape)
    for fx, fy, fw, fh in faces:
        cx, cy = (fx + fw / 2) * w, (fy + fh * .55) * h
        ax, ay = max(1, fw * w * .62), max(1, fh * h * .78)
        cv2.ellipse(mask, (int(cx), int(cy)), (int(ax), int(ay)), 0, 0, 360, 1.0, -1)
    size = max(fw * w for _, _, fw, _ in faces)
    mask = cv2.GaussianBlur(mask, (0, 0), max(.8, .18 * size))
    return upscale(mask, shape)


def skin_mask(rgb, full=False):
    """Skin probability (0..1) in YCrCb ; the chroma box is wide enough for dark and light skin.
    Computed on a reduced copy unless full=True : the mask is smooth by nature."""
    if not full and max(rgb.shape[:2]) > 900:
        h, w = small_shape(rgb.shape, 900)
        return upscale(skin_mask(cv2.resize(rgb, (w, h), interpolation=cv2.INTER_AREA), True), rgb.shape)
    ycc = cv2.cvtColor(np.clip(rgb, 0, 1).astype(np.float32), cv2.COLOR_RGB2YCrCb)
    cr = ycc[..., 1] * 255; cb = ycc[..., 2] * 255; y = ycc[..., 0]
    inside = ((cr - 153) / 26) ** 2 + ((cb - 102) / 27) ** 2
    mask = np.clip(1.4 - inside, 0, 1) * np.clip((y - .03) / .06, 0, 1)
    return mask.astype(np.float32)

# --- Rendu -------------------------------------------------------------------------------------------------


def _srgb_to_lin_exact(x):
    return np.where(x <= .04045, x / 12.92, np.power((np.maximum(x, 0) + .055) / 1.055, 2.4)).astype(np.float32)


def _lin_to_srgb_exact(x):
    x = np.maximum(x, 0)
    return np.where(x <= .0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - .055).astype(np.float32)


# Lookup tables (65 536 steps): exact to well under one 8-bit level, and ~10x faster on large photos.
_STEPS = 65535
_TO_LIN = _srgb_to_lin_exact(np.linspace(0, 1, _STEPS + 1, dtype=np.float64)).astype(np.float32)
_LIN_RANGE = 4.0
_lin_axis = np.linspace(0, 1, _STEPS + 1, dtype=np.float64) ** 2 * _LIN_RANGE  # denser near black
_TO_SRGB = _lin_to_srgb_exact(np.minimum(_lin_axis, 1)).astype(np.float32)


def _shoulder_exact(x, knee=.86):
    over = np.maximum(x - knee, 0)
    return np.where(x > knee, knee + (1 - knee) * (1 - np.exp(-over / (1 - knee))), x)


_TO_SRGB_SOFT = _lin_to_srgb_exact(np.minimum(_shoulder_exact(_lin_axis), 1)).astype(np.float32)


def srgb_to_lin(x):
    idx = np.empty(x.shape, np.uint16)
    np.rint(np.clip(x, 0, 1) * _STEPS, out=idx, casting='unsafe')
    return _TO_LIN[idx]


def lin_to_srgb(x, soft=False):
    """Linear -> sRGB through a table ; soft=True rolls the highlights off (filmic shoulder)."""
    t = np.sqrt(np.clip(x, 0, _LIN_RANGE) / _LIN_RANGE)
    idx = np.empty(x.shape, np.uint16)
    np.rint(t * _STEPS, out=idx, casting='unsafe')
    return (_TO_SRGB_SOFT if soft else _TO_SRGB)[idx]


def soft_blur(channel, sigma_frac):
    """Large gaussian blur computed on a reduced copy (fast and resolution independent)."""
    h, w = channel.shape
    scale = min(1.0, 640 / max(h, w))
    small = cv2.resize(channel, (max(1, round(w * scale)), max(1, round(h * scale))), interpolation=cv2.INTER_AREA) if scale < 1 else channel
    sigma = max(.8, sigma_frac * max(small.shape))
    blurred = cv2.GaussianBlur(small, (0, 0), sigma)
    return cv2.resize(blurred, (w, h), interpolation=cv2.INTER_LINEAR) if scale < 1 else blurred


def wb_gains(temperature, tint):
    t, g = temperature / 100, tint / 100
    gains = np.array([2 ** (.35 * t), 2 ** (-.25 * g), 2 ** (-.35 * t)], np.float32)
    return gains / float(gains @ LUMA)


def apply_luma(rgb, y_old, y_new):
    """Scale RGB so that its luminance becomes y_new (hue kept). In-place on rgb.
    The ratio is capped near black ; the remainder is added evenly, so luminance stays exact."""
    ratio = y_new / np.maximum(y_old, 1e-4)
    np.minimum(ratio, 6.0, out=ratio)
    rest = y_new - y_old * ratio
    rgb *= ratio[..., None]
    rgb += rest[..., None]
    return rgb


CURVE_KEYS = ('curveShadows', 'curveMidtones', 'curveHighlights')
CURVE_X = np.array([0.0, .25, .5, .75, 1.0])
# ±100 déplace un point de ±0,12 : c'est le maximum qui garde les 5 points toujours
# croissants (au-delà de 0,125, deux points voisins en extrêmes opposés se croiseraient),
# et à l'ancre des ombres l'effet égale celui du curseur Ombres à +100.
CURVE_MAX = .12


def tone_curve_lut(recipe):
    """Table de la courbe de tons (3 points) : interpolation cubique monotone (Fritsch–Carlson).

    Les extrémités restent fixes (noir pur et blanc pur inchangés) et la courbe ne
    redescend jamais, même avec des réglages extrêmes opposés : deux luminosités
    voisines ne peuvent pas s'inverser. Recette à zéro = table identité exacte.
    """
    def offset(key):  # borné ici aussi : une recette ancienne ou abîmée ne casse jamais la courbe
        try:
            value = float(recipe.get(key) or 0)
        except (TypeError, ValueError):
            value = 0.0
        return max(-100.0, min(100.0, value)) / 100 * CURVE_MAX if math.isfinite(value) else 0.0
    offsets = [offset(k) for k in CURVE_KEYS]
    ys = np.array([0.0, .25 + offsets[0], .5 + offsets[1], .75 + offsets[2], 1.0])
    h = np.diff(CURVE_X)
    delta = np.diff(ys) / h
    slopes = np.zeros(5)
    slopes[0], slopes[-1] = delta[0], delta[-1]
    for i in range(1, 4):
        if delta[i - 1] * delta[i] <= 0:
            slopes[i] = 0.0
        else:  # moyenne harmonique pondérée : garantit la monotonie du segment
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            slopes[i] = (w1 + w2) / (w1 / delta[i - 1] + w2 / delta[i])
    axis = np.linspace(0, 1, 1025)
    seg = np.minimum((axis * 4).astype(int), 3)
    t = (axis - CURVE_X[seg]) / h[seg]
    t2, t3 = t * t, t * t * t
    lut = ((2 * t3 - 3 * t2 + 1) * ys[seg] + (t3 - 2 * t2 + t) * h[seg] * slopes[seg]
           + (-2 * t3 + 3 * t2) * ys[seg + 1] + (t3 - t2) * h[seg] * slopes[seg + 1])
    return np.clip(lut, 0, 1).astype(np.float32)


def fast_pow(a, b):
    """a ** b for positive arrays, through exp/log (OpenCV, vectorised)."""
    out = cv2.log(np.maximum(a, 1e-6).astype(np.float32))
    out *= b
    return cv2.exp(out)


def geometry(rgb, recipe, alpha=None, fast=False):
    angle = float(recipe.get('angle') or 0)
    if abs(angle) > 1e-3:
        h, w = rgb.shape[:2]
        th = math.radians(abs(angle)); c, s = math.cos(th), math.sin(th)
        zoom = max((w * c + h * s) / w, (w * s + h * c) / h)
        matrix = cv2.getRotationMatrix2D((w / 2, h / 2), -angle, zoom)
        rgb = cv2.warpAffine(rgb, matrix, (w, h), flags=cv2.INTER_LINEAR if fast else cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT)
        if alpha is not None:
            alpha = cv2.warpAffine(alpha, matrix, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    crop = recipe.get('crop')
    if crop:
        h, w = rgb.shape[:2]
        x0, y0 = int(round(crop['x'] * w)), int(round(crop['y'] * h))
        x1, y1 = max(x0 + 1, int(round((crop['x'] + crop['w']) * w))), max(y0 + 1, int(round((crop['y'] + crop['h']) * h)))
        rgb = rgb[y0:min(h, y1), x0:min(w, x1)]
        if alpha is not None:
            alpha = alpha[y0:min(h, y1), x0:min(w, x1)]
    return rgb, alpha


def smooth_region(out, weight, amount, feature_px):
    """Soft skin smoothing inside weight (0..1) ; feature_px ~ face width. Pores and fine texture stay."""
    ys, xs = np.where(weight > .02)
    if not len(ys):
        return out
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    patch = out[y0:y1, x0:x1]
    # Work on a copy where the face is ~280 px wide: same look at every size, and fast.
    k = min(1.0, 280 / max(8.0, feature_px))
    ph, pw = patch.shape[:2]
    small = cv2.resize(patch, (max(1, round(pw * k)), max(1, round(ph * k))), interpolation=cv2.INTER_AREA) if k < 1 else patch
    smooth = cv2.bilateralFilter(small, 13, .06 + .08 * amount, 18)
    delta = smooth - small
    if k < 1:
        delta = cv2.resize(delta, (pw, ph), interpolation=cv2.INTER_LINEAR)
    # Only the low frequencies move (no plastic skin).
    out[y0:y1, x0:x1] = patch + delta * (amount * .8 * weight[y0:y1, x0:x1])[..., None]
    return out


def apply_zones(out, recipe, masks, faces, source_edge):
    """Local settings per zone (skin, then face, then rest), blended through soft masks."""
    h, w = out.shape[:2]
    for name in ZONES:
        settings = (recipe.get('zones') or {}).get(name)
        small = masks.get(name) if masks else None
        if not settings or small is None:
            continue
        ys, xs = np.where(small > .004)
        if not len(ys):
            continue
        sy, sx = h / small.shape[0], w / small.shape[1]
        y0, y1 = max(0, int((ys.min() - 2) * sy)), min(h, int(math.ceil((ys.max() + 3) * sy)))
        x0, x1 = max(0, int((xs.min() - 2) * sx)), min(w, int(math.ceil((xs.max() + 3) * sx)))
        full = cv2.resize(small, (w, h), interpolation=cv2.INTER_LINEAR) if small.shape != (h, w) else small
        weight = np.clip(full[y0:y1, x0:x1], 0, 1)
        patch = out[y0:y1, x0:x1]
        if any(v for k, v in settings.items() if k != 'smooth'):
            sub = neutral_recipe()
            sub.update({k: v for k, v in settings.items() if k != 'smooth'})
            adjusted = render(patch, sub, None, source_edge, geometry_too=False)
            out[y0:y1, x0:x1] = patch + (adjusted - patch) * weight[..., None]
        if settings.get('smooth'):
            face_px = max([fw * w for _, _, fw, _ in faces or []] or [w * .08])
            out[y0:y1, x0:x1] = smooth_region(out[y0:y1, x0:x1], weight, settings['smooth'] / 100, face_px)
    np.clip(out, 0, 1, out=out)
    return out


def render(rgb, recipe, faces=None, source_edge=None, geometry_too=True, alpha=None, fast=False, zones=None):
    """Apply a recipe to a float RGB image. source_edge: long edge of the original (for detail radii).
    zones: soft masks {'face', 'skin', 'rest'} (engine/segment.py), any size, in the un-cropped frame."""
    out = rgb.astype(np.float32, copy=True)
    h, w = out.shape[:2]
    long_edge = max(h, w)
    pixel_scale = long_edge / float(source_edge or long_edge)
    fmask = face_mask((h, w), faces) if (faces and needs_faces(recipe)) else None

    # 1. Linear light: white balance, exposure, face light.
    ev, temp, tint, face_light = recipe['exposure'], recipe['temperature'], recipe['tint'], recipe['faceLight']
    if ev or temp or tint or (face_light and fmask is not None):
        gains = (wb_gains(temp, tint) if (temp or tint) else np.ones(3, np.float32)) * np.float32(2.0 ** ev)
        soft = ev > 0 or bool(face_light)
        if face_light and fmask is not None:
            lin = srgb_to_lin(out)
            lin *= gains
            lin *= cv2.exp((fmask * np.float32(math.log(2) * .9 * face_light / 100)).astype(np.float32))[..., None]
            out = lin_to_srgb(lin, soft)
        else:
            # Per-channel curve only: one small table per channel, applied directly to the pixels.
            axis = np.linspace(0, 1, _STEPS + 1, dtype=np.float32)
            idx = np.empty(out.shape[:2], np.uint16)
            for c in range(3):
                table = lin_to_srgb(_TO_LIN * gains[c], soft)
                np.rint(np.clip(out[..., c], 0, 1) * _STEPS, out=idx, casting='unsafe')
                out[..., c] = table[idx]

    # 2. Tone on luminance (keeps hue).
    sh, hi, wh, bl, con, cla = (recipe[k] / 100 for k in ('shadows', 'highlights', 'whites', 'blacks', 'contrast', 'clarity'))
    if sh or hi or wh or bl or con or cla:
        y = np.clip(out @ LUMA, 0, 1)
        y2 = y.copy()
        if sh or hi:
            base = np.clip(soft_blur(y, .025), 0, 1)
            if sh:
                y2 = fast_pow(np.clip(y2, 1e-5, 1), 1 - .5 * sh * (1 - base) ** 2)
            if hi:
                y2 = 1 - fast_pow(np.clip(1 - y2, 1e-5, 1), 1 + .55 * hi * base ** 2)
        if bl:
            y2 = y2 + .09 * bl * (1 - y2) ** 6
        if wh:
            y2 = y2 + .09 * wh * y2 ** 6
        if con > 0:
            y2 = y2 + con * .6 * ((y2 * y2 * (3 - 2 * y2)) - y2)
        elif con < 0:
            y2 = y2 + con * .4 * (y2 - .5)
        if cla:
            detail = y2 - soft_blur(y2, .012)
            y2 = y2 + cla * .9 * detail * (4 * y2 * (1 - y2))
        y2 = np.clip(y2, 0, 1).astype(np.float32)
        out = apply_luma(out, y, y2)
        np.clip(out, 0, 1, out=out)

    # 2b. Courbe de tons (3 points) sur la luminance, teinte gardée. Même table
    # pour l'aperçu et l'export, quelle que soit la taille de l'image.
    if any(recipe.get(k) for k in CURVE_KEYS):
        lut = tone_curve_lut(recipe)
        y = np.clip(out @ LUMA, 0, 1)
        idx = np.rint(y * 1024).astype(np.uint16)
        out = apply_luma(out, y, lut[idx])
        np.clip(out, 0, 1, out=out)

    # 3. Colour: saturation and skin-aware vibrance.
    sat, vib = recipe['saturation'] / 100, recipe['vibrance'] / 100
    if sat or vib:
        y = (out @ LUMA)[..., None]
        if vib:
            r, g, b = cv2.split(out)
            top = cv2.max(cv2.max(r, g), b)
            dull = 1 - np.clip((top - cv2.min(cv2.min(r, g), b)) / np.maximum(top, 1e-3), 0, 1)
            dull *= np.sqrt(dull)
            if vib > 0:
                dull *= 1 - .55 * skin_mask(out)
            factor = (1 + sat) * (1 + vib * dull)
        else:
            factor = np.float32(1 + sat)
        out -= y
        out *= factor[..., None] if np.ndim(factor) else factor
        out += y
        np.clip(out, 0, 1, out=out)

    # 3b. Zones (payant) : réglages propres à la peau, au visage et au reste de la photo.
    if zones and recipe.get('zones'):
        out = apply_zones(out, recipe, zones, faces, source_edge or long_edge)

    # 4. Portrait: gentle skin smoothing that keeps pores (high frequencies partly kept).
    if recipe['skinSmooth'] and fmask is not None and fmask.max() > 0:
        face_px = max(8.0, max(fw * w for _, _, fw, _ in faces))
        out = smooth_region(out, fmask * skin_mask(out), recipe['skinSmooth'] / 100, face_px)

    # 5. Noise reduction: chroma noise first, then a light luminance pass.
    if recipe['noise']:
        amount = recipe['noise'] / 100
        ycc = cv2.cvtColor(np.clip(out, 0, 1), cv2.COLOR_RGB2YCrCb)
        sigma_c = max(.3, (1 + 3 * amount) * pixel_scale)
        ycc[..., 1] = cv2.GaussianBlur(ycc[..., 1], (0, 0), sigma_c)
        ycc[..., 2] = cv2.GaussianBlur(ycc[..., 2], (0, 0), sigma_c)
        luma = ycc[..., 0]
        d = int(max(3, min(9, round(5 * pixel_scale))))
        ycc[..., 0] = luma + (cv2.bilateralFilter(luma, d, .03 + .05 * amount, d) - luma) * amount * .8
        out = cv2.cvtColor(ycc, cv2.COLOR_YCrCb2RGB)
        np.clip(out, 0, 1, out=out)

    # 6. Sharpening (unsharp mask on luminance, radius follows the output scale).
    if recipe['sharpness']:
        amount = recipe['sharpness'] / 100 * 1.3
        y = out @ LUMA
        sigma = max(.45, 1.1 * pixel_scale)
        detail = y - cv2.GaussianBlur(y, (0, 0), sigma)
        detail = np.where(np.abs(detail) < .004, 0, detail)
        out = out + (amount * detail)[..., None]
        np.clip(out, 0, 1, out=out)

    if geometry_too:
        out, alpha = geometry(out, recipe, alpha, fast)
    return (out, alpha) if alpha is not None else out

# --- Session ----------------------------------------------------------------------------------------------


PRO_MESSAGE = "Fonction de Profoto Pro (abonnement) : elle n'est pas incluse dans la version gratuite."
PRO_GROUPS = ['portrait', 'zones']
PRO_CALLS = ('auto', 'autoIntensity', 'harmonize', 'preset_save', 'preset_delete', 'preset_apply')  # réglages payants : rendus par le noyau, mais modifiables seulement avec Pro


def _load_module(root, filename, name):
    path = Path(root) / 'engine' / filename
    if not path.exists():
        return None
    import importlib.util
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _load_pro(root):
    """engine/retouch_pro.py (module payant) : absent = version gratuite, les appels Pro sont refusés proprement."""
    module = _load_module(root, 'retouch_pro.py', 'profoto_retouch_pro')
    return module.install(dict(globals())) if module else None


def _load_segmenter(root):
    """engine/segment.py (module payant) chargé depuis le disque, comme ce fichier ; absent = pas de zones."""
    module = _load_module(root, 'segment.py', 'profoto_segment')
    return module.Segmenter(root) if module else None


class Retouch:
    THUMB = 360
    PREVIEW = 1600

    def __init__(self, data, root, pro=None):
        self.dir = Path(data); self.dir.mkdir(parents=True, exist_ok=True)
        self.model = Path(root) / 'engine' / 'models' / 'face_detection_yunet_2023mar.onnx'
        self.lock = threading.RLock(); self.stop = threading.Event()
        self.bases = OrderedDict(); self.thumbs = {}; self.masks = OrderedDict()
        self.segmenter = _load_segmenter(root)
        if pro is None:
            pro = os.environ.get('PROFOTO_SANS_PRO') != '1'
        self.pro = _load_pro(root) if pro else None
        saved = self._read('session.json', {})
        self.photos = saved.get('photos', [])
        self.presets = self._read('presets.json', {'presets': []}).get('presets', [])
        self.job = saved.get('job', {'kind': 'idle', 'status': 'idle', 'done': 0, 'total': 0, 'errors': []})
        if self.job.get('status') == 'running':
            self.job['status'] = 'cancelled'
        self.rev = 1

    # persistence
    def _read(self, name, default):
        try:
            return json.loads((self.dir / name).read_text('utf-8'))
        except (FileNotFoundError, ValueError):
            return default

    def _write(self, name, payload):
        temp = self.dir / (name + '.tmp')
        temp.write_text(json.dumps(payload, ensure_ascii=False, indent=1), 'utf-8')
        os.replace(temp, self.dir / name)

    def save(self):
        with self.lock:
            self.rev += 1
            self._write('session.json', {'version': 1, 'photos': self.photos, 'job': self.job})

    def busy(self):
        return self.job.get('status') == 'running'

    def ensure_free(self):
        if self.busy():
            raise ValueError('Un traitement de retouche est en cours. Attendez ou annulez-le.')

    def photo(self, pid):
        for p in self.photos:
            if p['id'] == pid:
                return p
        raise ValueError('Photo introuvable dans la retouche.')

    def targets(self, ids):
        if not isinstance(ids, list) or not ids:
            raise ValueError('Choisissez au moins une photo.')
        wanted = set(ids)
        found = [p for p in self.photos if p['id'] in wanted]
        if len(found) != len(wanted):
            raise ValueError('Certaines photos ne sont plus dans la retouche.')
        return found

    # images
    def base(self, p):
        key = p['id']
        with self.lock:
            if key in self.bases:
                self.bases.move_to_end(key); return self.bases[key]
        rgb, _, _ = load(p['path'], self.PREVIEW)
        with self.lock:
            self.bases[key] = rgb
            while len(self.bases) > 8:
                self.bases.popitem(last=False)
        return rgb

    def faces(self, p, rgb=None):
        if p.get('faces') is None:
            p['faces'] = detect_faces(rgb if rgb is not None else self.base(p), self.model)
            self.save()
        return p['faces']

    def zones_available(self):
        return bool(self.segmenter and self.segmenter.available())

    def zone_masks(self, p, recipe=None, force=False):
        """Zone masks for a photo, always computed from the 1600 px base: preview and export use the same masks."""
        if not force and not needs_zones(recipe if recipe is not None else p['recipe']):
            return None
        if not self.zones_available():
            raise ValueError('Retouche par zones indisponible : le module de découpe des portraits n’est pas installé.')
        key = p['id']
        with self.lock:
            if key in self.masks:
                self.masks.move_to_end(key); return self.masks[key]
        rgb = self.base(p)
        masks = self.segmenter.zones(rgb, self.faces(p, rgb))
        with self.lock:
            self.masks[key] = masks
            while len(self.masks) > 8:
                self.masks.popitem(last=False)
        return masks

    def encode(self, rgb, quality=88):
        im = Image.fromarray((np.clip(rgb, 0, 1) * 255 + .5).astype(np.uint8))
        buf = io.BytesIO(); im.save(buf, 'JPEG', quality=quality, subsampling=0)
        return 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode()

    def thumbnail(self, p):
        key = (p['id'], recipe_key(p['recipe']))
        if key not in self.thumbs:
            rgb, _, _ = load(p['path'], self.THUMB)
            faces = self.faces(p) if needs_faces(p['recipe']) else None
            zones = self.zone_masks(p) if needs_zones(p['recipe']) and self.zones_available() else None
            self.thumbs[key] = self.encode(render(rgb, p['recipe'], faces, max(p['width'], p['height']), zones=zones), 82)
        return self.thumbs[key]

    # actions
    def state(self, params):
        with self.lock:
            out = {'revision': self.rev, 'job': copy.deepcopy(self.job), 'changed': params.get('revision') != self.rev}
            if not out['changed']:
                return out
            out['photos'] = [{k: p[k] for k in ('id', 'name', 'path', 'width', 'height', 'recipe', 'version')} | {'edited': not is_neutral(p['recipe']), 'autoIntensity': p.get('autoIntensity'), 'autoBase': p.get('autoBase')} for p in self.photos]
            out['presets'] = copy.deepcopy(self.presets)
            out['groups'] = GROUPS
            out['neutral'] = neutral_recipe()
            out['features'] = {'pro': bool(self.pro), 'zones': bool(self.pro) and self.zones_available()}
            return out

    def thumbs_for(self, params):
        out = {}
        budget = 24
        for p in self.targets(params.get('ids') or []):
            if budget <= 0:
                break
            try:
                out[p['id']] = {'version': p['version'], 'src': self.thumbnail(p)}
            except Exception as e:
                out[p['id']] = {'version': p['version'], 'src': '', 'error': str(e)}
            budget -= 1
        return out

    def import_photos(self, params):
        self.ensure_free()
        files, skipped = [], []
        for raw in params.get('paths', []):
            path = Path(raw).resolve()
            if path.is_dir():
                files.extend(sorted(x for x in path.rglob('*') if x.suffix.lower() in ('.jpg', '.jpeg', '.png') and 'Profoto_Retouche_' not in str(x.relative_to(path))))
            elif path.suffix.lower() in ('.jpg', '.jpeg', '.png'):
                files.append(path)
            else:
                skipped.append(path.name + ' : format non pris en charge')
        known = {p['path'] for p in self.photos}
        added = 0
        for path in dict.fromkeys(str(x) for x in files):
            if path in known:
                continue
            try:
                (w, h), _ = header(path)
            except Exception as e:
                skipped.append(f'{Path(path).name} : {e}'); continue
            self.photos.append({'id': uuid.uuid4().hex, 'path': path, 'name': Path(path).name, 'width': w, 'height': h, 'recipe': neutral_recipe(), 'version': 1, 'faces': None})
            added += 1
        if added:
            self.save()
        return {'added': added, 'skipped': skipped, 'message': (f'{added} photo{"s" if added > 1 else ""} ajoutée{"s" if added > 1 else ""}.' if added else 'Aucune nouvelle photo JPEG ou PNG.') + (f' {len(skipped)} fichier(s) ignoré(s).' if skipped else '')}

    def set_recipe(self, params):
        self.ensure_free()
        targets = self.targets(params.get('ids') or [])
        if 'recipe' in params:
            new = clean_recipe(params['recipe'])
            groups = params.get('groups')
            if not self.pro and groups:
                groups = [g for g in groups if g not in PRO_GROUPS]
                if not groups:
                    raise ValueError(PRO_MESSAGE)
            for p in targets:
                old = p['recipe']
                p['recipe'] = merge_groups(old, new, groups) if groups else copy.deepcopy(new)
                if not self.pro and not groups:
                    # Version gratuite : les réglages Portrait et Zones de la photo restent tels quels.
                    p['recipe'] = merge_groups(p['recipe'], old, PRO_GROUPS)
                if not groups:
                    p['autoIntensity'] = None
                p['version'] += 1
        elif 'changes' in params:
            changes = params['changes']
            if not isinstance(changes, dict) or set(changes) - set(FIELDS) - {'crop', 'ratio', 'zones'}:
                raise ValueError('Réglage de retouche inconnu.')
            if not self.pro:
                paid = {k for g in PRO_GROUPS for k in GROUPS[g]}
                if any(k in paid and clean_recipe({**p['recipe'], k: changes[k]}).get(k) != p['recipe'].get(k) for p in targets for k in changes):
                    raise ValueError(PRO_MESSAGE)
            for p in targets:
                p['recipe'] = clean_recipe({**p['recipe'], **changes}); p['version'] += 1
        else:
            raise ValueError('Aucun réglage à appliquer.')
        self.save()
        return {'updated': len(targets)}

    def reset(self, params):
        self.ensure_free()
        groups = params.get('groups')
        for p in self.targets(params.get('ids') or []):
            p['recipe'] = merge_groups(p['recipe'], neutral_recipe(), groups) if groups else neutral_recipe()
            if not groups:
                p['autoIntensity'] = None
            p['version'] += 1
        self.save(); return True

    def preview(self, params):
        p = self.photo(params.get('id'))
        recipe = clean_recipe(params['recipe']) if params.get('recipe') is not None else p['recipe']
        rgb = self.base(p)
        if params.get('live'):
            # While a slider moves: a lighter copy keeps the preview fluid.
            key = (p['id'], 'live')
            with self.lock:
                small = self.bases.get(key)
            if small is None:
                h, w = small_shape(rgb.shape, 1000)
                small = cv2.resize(rgb, (w, h), interpolation=cv2.INTER_AREA)
                with self.lock:
                    self.bases[key] = small
            rgb = small
        if params.get('before'):
            return {'src': self.encode(rgb), 'width': rgb.shape[1], 'height': rgb.shape[0]}
        faces = self.faces(p, rgb) if needs_faces(recipe) or params.get('withFaces') else None
        show = params.get('showZone')
        if show is not None and show not in ZONES:
            raise ValueError('Zone de retouche inconnue.')
        zones = self.zone_masks(p, recipe, force=bool(show))
        out = render(rgb, recipe, faces, max(p['width'], p['height']), geometry_too=False, fast=True, zones=zones)
        if show:
            # Zone surlignée : voile turquoise (visible sur toutes les peaux), le reste assombri.
            m = cv2.resize(zones[show], (out.shape[1], out.shape[0]), interpolation=cv2.INTER_LINEAR)[..., None]
            out = out * (.45 + .55 * m)
            out = out * (1 - .45 * m) + np.array([.1, .85, .9], np.float32) * (.45 * m)
        if not params.get('noGeometry'):
            out, _ = geometry(out, recipe, None, True)
        return {'src': self.encode(out), 'width': out.shape[1], 'height': out.shape[0], 'faces': len(faces or [])}

    # background jobs
    def launch(self, kind, total, fn, output=''):
        with self.lock:
            self.ensure_free(); self.stop.clear()
            self.job = {'kind': kind, 'status': 'running', 'done': 0, 'total': total, 'errors': [], 'output': output}
            self.save()

        def run():
            try:
                fn()
                with self.lock:
                    self.job['status'] = 'cancelled' if self.stop.is_set() else ('partial' if self.job['errors'] else 'done')
            except Exception as e:
                with self.lock:
                    self.job['errors'].append(str(e)); self.job['status'] = 'failed'
            finally:
                self.save()
        threading.Thread(target=run, daemon=True).start()
        return {'started': True}

    def step(self, error=None):
        with self.lock:
            if error:
                self.job['errors'].append(error)
            self.job['done'] += 1; self.save()

    def export(self, params):
        self.ensure_free()
        if not self.photos:
            raise ValueError('Ajoutez des photos à retoucher.')
        targets = self.targets(params.get('ids') or [p['id'] for p in self.photos])
        fmt = params.get('format', 'jpeg')
        if fmt not in ('jpeg', 'png'):
            raise ValueError('Format d’export inconnu.')
        quality = int(params.get('quality', 95))
        if not 80 <= quality <= 100:
            raise ValueError('Qualité JPEG invalide (80 à 100).')
        parent = Path(params.get('directory') or Path(targets[0]['path']).parent).resolve()
        if not parent.is_dir():
            raise ValueError('Choisissez un dossier de destination existant.')
        output = parent / f"Profoto_Retouche_{datetime.now():%Y%m%d_%H%M%S}_{secrets.token_hex(2)}"
        output.mkdir()
        jobs = [(copy.deepcopy(p), copy.deepcopy(p['recipe'])) for p in targets]
        if any(needs_zones(r) for _, r in jobs) and not self.zones_available():
            raise ValueError('Certaines photos ont des réglages par zone, mais le module de découpe des portraits n’est pas installé.')

        def run():
            used = set()
            for p, recipe in jobs:
                if self.stop.is_set():
                    break
                src = Path(p['path'])
                ext = '.jpg' if fmt == 'jpeg' else '.png'
                stem = src.stem; name = stem + ext; n = 2
                while name.casefold() in used:
                    name = f'{stem}_{n}{ext}'; n += 1
                used.add(name.casefold())
                dest = output / name; temp = output / (name + '.tmp')
                try:
                    if not src.is_file():
                        raise ValueError('original introuvable')
                    same_format = (src.suffix.lower() in ('.jpg', '.jpeg')) == (fmt == 'jpeg')
                    if is_neutral(recipe) and same_format:
                        # No retouch: the delivered file is the original, byte for byte.
                        shutil.copyfile(src, temp)
                    else:
                        self.write_rendered(src, recipe, p, temp, fmt, quality)
                    os.link(temp, dest); temp.unlink()
                    self.step()
                except Exception as e:
                    if temp.exists():
                        temp.unlink()
                    self.step(f"{p['name']} : {e}")
        return self.launch('export', len(jobs), run, str(output))

    def write_rendered(self, src, recipe, p, temp, fmt, quality):
        rgb, alpha, meta = load(src)
        faces = None
        if needs_faces(recipe):
            faces = p.get('faces')
            if faces is None:
                faces = detect_faces(rgb, self.model)
        zones = self.zone_masks(p, recipe) if needs_zones(recipe) else None
        result = render(rgb, recipe, faces, max(rgb.shape[:2]), alpha=alpha, zones=zones)
        out, alpha = result if isinstance(result, tuple) else (result, None)
        image = Image.fromarray((np.clip(out, 0, 1) * 255 + .5).astype(np.uint8))
        kwargs = {}
        if meta['icc']:
            kwargs['icc_profile'] = meta['icc']
        if meta['exif']:
            kwargs['exif'] = meta['exif']
        if fmt == 'jpeg':
            image.save(temp, 'JPEG', quality=quality, subsampling=0, optimize=True, **kwargs)
        else:
            if alpha is not None:
                image.putalpha(Image.fromarray(alpha.astype(np.uint8)))
            image.save(temp, 'PNG', **kwargs)

    def dispatch(self, method, params):
        name = method[len('retouch_'):]
        if name == 'state': return self.state(params)
        if name == 'thumbs': return self.thumbs_for(params)
        if name == 'import': return self.import_photos(params)
        if name == 'set': return self.set_recipe(params)
        if name == 'reset': return self.reset(params)
        if name == 'preview': return self.preview(params)
        if name in PRO_CALLS:
            if not self.pro:
                raise ValueError(PRO_MESSAGE)
            return self.pro[name](self, params)
        if name == 'export': return self.export(params)
        if name == 'cancel': self.stop.set(); return True
        if name == 'remove':
            self.ensure_free(); wanted = set(params.get('ids') or [])
            self.photos = [p for p in self.photos if p['id'] not in wanted]; self.save(); return True
        if name == 'clear':
            self.ensure_free(); self.photos = []; self.bases.clear(); self.thumbs.clear(); self.save(); return True
        raise ValueError('Action de retouche inconnue.')
