"""Retouche : recettes, rendu, retouche intelligente, lot et export fidèle."""
import hashlib, io, json, shutil, sys, tempfile, time
from pathlib import Path
import numpy as np
from PIL import Image, ImageCms, JpegImagePlugin

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1] / 'engine'))
import retouch as R
PRO = (HERE.parents[1] / 'engine' / 'retouch_pro.py').exists()  # absent dans le dépôt public
if PRO:
    import retouch_pro as P
    P.install(vars(R))
from main import Studio

WORK = HERE.parents[3] / 'work'
FIX = WORK / 'fixtures'
root = Path(tempfile.mkdtemp(prefix='retouch-test-', dir=WORK))
shoot = root / 'seance'; shoot.mkdir()
checks = []


def check(label):
    checks.append(label)


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def luma(a):
    return float(np.mean(a @ R.LUMA))


# --- Images de test -----------------------------------------------------------------------------------------
yy, xx = np.mgrid[0:600, 0:900].astype(np.float32)
scene = np.stack([xx / 900, yy / 600, (xx + yy) / 1500], axis=2) * .8 + .1
scene[200:400, 300:600] += (np.sin(xx[200:400, 300:600] / 3) * .08)[..., None]  # fine texture
scene = np.clip(scene, 0, 1)
icc = ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()
exif = Image.Exif(); exif[271] = 'TestCam'; exif[274] = 6  # Make + rotation 90°
Image.fromarray((scene * 255).astype(np.uint8)).save(shoot / 'scene.jpg', 'JPEG', quality=93, icc_profile=icc, exif=exif.tobytes())
astro = Image.open(FIX / 'astronaut.png').convert('RGB')
astro.save(shoot / 'portrait.jpg', 'JPEG', quality=95)
dark = (np.asarray(astro, np.float32) / 255) ** 2.2 * .18  # 2.5 stops under
Image.fromarray((np.clip(dark ** (1 / 2.2), 0, 1) * 255).astype(np.uint8)).save(shoot / 'sombre.jpg', 'JPEG', quality=95)
grey = np.full((300, 400, 3), .5, np.float32); grey[..., 0] *= 1.25; grey[..., 2] *= .7  # warm cast
Image.fromarray((np.clip(grey, 0, 1) * 255).astype(np.uint8)).save(shoot / 'dominante.jpg', 'JPEG', quality=95)
(shoot / 'Profoto_Retouche_ancien').mkdir(); Image.new('RGB', (10, 10)).save(shoot / 'Profoto_Retouche_ancien' / 'x.jpg')

# --- Recettes -------------------------------------------------------------------------------------------------
n = R.neutral_recipe(); assert R.is_neutral(n)
c = R.clean_recipe({'exposure': 9, 'contrast': -500, 'crop': {'x': 0, 'y': 0, 'w': 1, 'h': 1}})
assert c['exposure'] == 3 and c['contrast'] == -100 and c['crop'] is None
for bad in ({'exposure': float('nan')}, {'crop': {'x': 'a'}}, 'texte'):
    try:
        R.clean_recipe(bad); raise AssertionError(bad)
    except ValueError:
        pass
merged = R.merge_groups(n, {**n, 'exposure': 1, 'temperature': 30}, ['color'])
assert merged['temperature'] == 30 and merged['exposure'] == 0
check('Recettes validées, bornées et copiables par groupes')

# --- Rendu : chaque réglage va dans le bon sens --------------------------------------------------------------
base = scene.copy()
r = lambda **kw: R.render(base, R.clean_recipe(kw))
assert np.array_equal(R.render(base, n), base)
assert luma(r(exposure=1)) > luma(base) + .05 and luma(r(exposure=-1)) < luma(base) - .05
warm = r(temperature=50); assert np.mean(warm[..., 0] - warm[..., 2]) > np.mean(base[..., 0] - base[..., 2]) + .02
assert np.std(r(contrast=60) @ R.LUMA) > np.std(base @ R.LUMA) and np.std(r(contrast=-60) @ R.LUMA) < np.std(base @ R.LUMA)
y = base @ R.LUMA; dark_px = y < .3; bright_px = y > .7
assert np.mean((r(shadows=80) @ R.LUMA)[dark_px]) > np.mean(y[dark_px]) + .02
assert np.mean((r(highlights=-80) @ R.LUMA)[bright_px]) < np.mean(y[bright_px]) - .02
sat = lambda a: float(np.mean(a.max(2) - a.min(2)))
assert sat(r(saturation=50)) > sat(base) and sat(r(saturation=-100)) < .01 and sat(r(vibrance=60)) > sat(base)
hf = lambda a: float(np.mean(np.abs(np.diff(a @ R.LUMA, axis=1))))
assert hf(r(sharpness=80)) > hf(base) and hf(r(noise=80)) < hf(base)
assert r(crop={'x': .1, 'y': .2, 'w': .5, 'h': .5}).shape[:2] == (300, 450)
rotated = r(angle=8); assert rotated.shape == base.shape and float(rotated[0, 0].sum()) > 0
check('Exposition, balance des blancs, contraste, ombres, hautes lumières, couleur, netteté, bruit, recadrage, redressement')

# Courbe de tons (3 points) : neutre = identité, points tenus, jamais décroissante.
assert np.array_equal(r(curveShadows=0, curveMidtones=0, curveHighlights=0), base)
assert R.is_neutral(R.clean_recipe({'curveShadows': 0})) and not R.is_neutral(R.clean_recipe({'curveMidtones': 1}))
assert R.clean_recipe({'curveShadows': 500})['curveShadows'] == 100
lut0 = R.tone_curve_lut(R.neutral_recipe())
assert np.allclose(lut0, np.linspace(0, 1, 1025), atol=1e-6)
for s_ in (-100, 0, 100):
    for m_ in (-100, 0, 100):
        for h_ in (-100, 0, 100):
            lut = R.tone_curve_lut(R.clean_recipe({'curveShadows': s_, 'curveMidtones': m_, 'curveHighlights': h_}))
            assert lut[0] == 0 and lut[-1] == 1 and np.all(np.diff(lut) >= -1e-6), (s_, m_, h_)
grey_ramp = np.tile(np.linspace(0, 1, 257, dtype=np.float32)[None, :, None], (4, 1, 3))
up = R.render(grey_ramp, R.clean_recipe({'curveShadows': 100}))[0, :, 0]
assert abs(float(up[64]) - .37) < .01 and abs(float(up[128]) - .5) < .03 and up[0] == 0 and up[-1] == 1
down = R.render(grey_ramp, R.clean_recipe({'curveHighlights': -100}))[0, :, 0]
assert abs(float(down[192]) - .63) < .01 and abs(float(down[128]) - .5) < .03
mid = R.render(grey_ramp, R.clean_recipe({'curveMidtones': 100}))[0, :, 0]
assert abs(float(mid[128]) - .62) < .01
# Même rendu aperçu/export : la courbe ne dépend pas de la taille de l'image.
small_curve = R.render(grey_ramp[:, ::4], R.clean_recipe({'curveShadows': 60, 'curveHighlights': -40}))
big_curve = R.render(grey_ramp, R.clean_recipe({'curveShadows': 60, 'curveHighlights': -40}))
assert np.allclose(small_curve, big_curve[:, ::4], atol=1e-6)
# Copie par groupes : la courbe voyage avec le groupe Lumière.
merged_curve = R.merge_groups(n, {**n, 'curveMidtones': 45}, ['light'])
assert merged_curve['curveMidtones'] == 45
# S-curve extrême : ombres baissées, hautes lumières relevées, milieu ancré.
s_curve = R.render(grey_ramp, R.clean_recipe({'curveShadows': -100, 'curveHighlights': 100}))[0, :, 0]
assert abs(float(s_curve[64]) - .13) < .01 and abs(float(s_curve[128]) - .5) < .01 and abs(float(s_curve[192]) - .87) < .01
# Recette ancienne (sans les champs courbe) et valeurs abîmées : jamais de casse.
assert R.clean_recipe({})['curveShadows'] == 0
assert np.all(np.diff(R.tone_curve_lut({'curveShadows': 500, 'curveMidtones': float('nan')})) >= -1e-6)
# Aperçu rapide et canal alpha : la courbe donne le même rendu, l'alpha est intact.
alpha = np.full(grey_ramp.shape[:2], .5, np.float32)
fast_curve, kept_alpha = R.render(grey_ramp, R.clean_recipe({'curveMidtones': 40}), alpha=alpha, fast=True)
assert np.array_equal(fast_curve, R.render(grey_ramp, R.clean_recipe({'curveMidtones': 40})))
assert np.array_equal(kept_alpha, alpha)
check('Courbe de tons 3 points : identité à zéro, monotonie, points tenus, aperçu = export')

# Aperçu fidèle à l'export : même recette sur 1600 px et sur l'original réduit.
full = np.asarray(astro.resize((2048, 2048), Image.Resampling.LANCZOS), np.float32) / 255
recipe = R.clean_recipe({'exposure': .4, 'shadows': 40, 'clarity': 40, 'sharpness': 40, 'vibrance': 30})
small = R.render(np.asarray(astro.resize((512, 512), Image.Resampling.LANCZOS), np.float32) / 255, recipe, None, 2048)
big = R.render(full, recipe, None, 2048)
reduced = np.asarray(Image.fromarray((big * 255).astype(np.uint8)).resize((512, 512), Image.Resampling.LANCZOS), np.float32) / 255
assert float(np.mean(np.abs(reduced - small))) < .02, float(np.mean(np.abs(reduced - small)))
check('Aperçu et export donnent le même rendu (rayons proportionnels à la taille)')

# --- Retouche intelligente -----------------------------------------------------------------------------------
portrait = np.asarray(astro, np.float32) / 255
faces = R.detect_faces(portrait, HERE.parents[1] / 'engine' / 'models' / 'face_detection_yunet_2023mar.onnx')
assert len(faces) == 1, faces
fm = R.face_mask(portrait.shape[:2], faces) > .5
lit = R.render(portrait, R.clean_recipe({'faceLight': 60}), faces)
gain_face = luma(lit[fm]) - luma(portrait[fm]); gain_rest = luma(lit[~fm]) - luma(portrait[~fm])
assert gain_face > .04 and gain_face > 3 * max(gain_rest, 1e-3), (gain_face, gain_rest)
smooth = R.render(portrait, R.clean_recipe({'skinSmooth': 80}), faces)
ys, xs = np.where(fm); box = (slice(ys.min(), ys.max()), slice(xs.min(), xs.max()))
assert hf(smooth[box]) < hf(portrait[box]) * .97, (hf(smooth[box]), hf(portrait[box]))
assert np.allclose(smooth[~(R.face_mask(portrait.shape[:2], faces) > 0)], portrait[~(R.face_mask(portrait.shape[:2], faces) > 0)])
check('Visage détecté ; éclairage du visage et lissage de peau limités au visage')

if PRO:  # partie Pro : seulement si engine/retouch_pro.py est présent
    dark_img = np.asarray(Image.open(shoot / 'sombre.jpg'), np.float32) / 255
    auto = P.auto_recipe(dark_img, R.detect_faces(dark_img, HERE.parents[1] / 'engine' / 'models' / 'face_detection_yunet_2023mar.onnx'))
    assert auto['exposure'] >= 1, auto
    fixed = R.render(dark_img, auto, faces)
    assert luma(fixed) > luma(dark_img) + .15
    chroma = lambda a: float(np.mean(a.max(-1) - a.min(-1)))
    assert chroma(fixed[fm]) >= chroma(dark_img[fm]), 'la peau ne doit pas devenir grise'
    assert auto['blacks'] == 0, 'les noirs ne sont jamais délavés'
    cast = np.asarray(Image.open(shoot / 'dominante.jpg'), np.float32) / 255
    auto_cast = P.auto_recipe(cast, [])
    corrected = R.render(cast, auto_cast)
    assert auto_cast['temperature'] < 0 and abs(np.mean(corrected[..., 0] - corrected[..., 2])) < abs(np.mean(cast[..., 0] - cast[..., 2]))
    warm_scene = R.render(scene, R.clean_recipe({'temperature': 45}))
    auto_scene = P.auto_recipe(warm_scene, [])
    assert auto_scene['temperature'] < -10, auto_scene
    back = R.render(warm_scene, auto_scene)
    assert abs(np.mean(back[..., 0] - back[..., 2]) - np.mean(scene[..., 0] - scene[..., 2])) < abs(np.mean(warm_scene[..., 0] - warm_scene[..., 2]) - np.mean(scene[..., 0] - scene[..., 2]))
    check('Auto : photo sous-exposée relevée, dominante corrigée, peau ni grisée ni délavée')

# --- Session complète via le moteur ----------------------------------------------------------------------------
studio = Studio(root / 'data')
call = studio.dispatch


def wait():
    for _ in range(1500):
        if studio.retouch().job['status'] != 'running':
            break
        time.sleep(.02)
    job = studio.retouch().job
    assert job['status'] == 'done', job
    return job


res = call('retouch_import', {'paths': [str(shoot)]})
assert res['added'] == 4, res
st = call('retouch_state', {})
ids = {p['name']: p['id'] for p in st['photos']}
assert set(ids) == {'scene.jpg', 'portrait.jpg', 'sombre.jpg', 'dominante.jpg'}
assert next(p for p in st['photos'] if p['name'] == 'scene.jpg')['width'] == 600  # rotation EXIF prise en compte
assert call('retouch_import', {'paths': [str(shoot)]})['added'] == 0
assert call('retouch_state', {'revision': st['revision']})['changed'] is False
check('Import d’un dossier (sans les anciens exports), sans doublon, orientation lue')

prev = call('retouch_preview', {'id': ids['portrait.jpg'], 'recipe': {'exposure': .5}})
assert prev['src'].startswith('data:image/jpeg;base64,') and prev['width'] == 512
before = call('retouch_preview', {'id': ids['portrait.jpg'], 'before': True})
assert before['src'] != prev['src']
thumbs = call('retouch_thumbs', {'ids': list(ids.values())}); assert all(t['src'] for t in thumbs.values())
check('Aperçu avant/après et vignettes')

call('retouch_set', {'ids': [ids['portrait.jpg']], 'recipe': {'exposure': .3, 'temperature': 15, 'sharpness': 30, 'crop': {'x': .1, 'y': .1, 'w': .8, 'h': .8}}})
src = call('retouch_state', {})['photos']
portrait_recipe = next(p for p in src if p['id'] == ids['portrait.jpg'])['recipe']
call('retouch_set', {'ids': [ids['scene.jpg'], ids['dominante.jpg']], 'recipe': portrait_recipe, 'groups': ['light', 'color']})
after = {p['id']: p for p in call('retouch_state', {})['photos']}
assert after[ids['scene.jpg']]['recipe']['temperature'] == 15 and after[ids['scene.jpg']]['recipe']['crop'] is None and after[ids['scene.jpg']]['recipe']['sharpness'] == 0
call('retouch_set', {'ids': [ids['scene.jpg']], 'changes': {'contrast': 20}})
assert call('retouch_state', {})['photos'][0]['recipe']['contrast'] == 20 or any(p['recipe']['contrast'] == 20 for p in call('retouch_state', {})['photos'])
if PRO:  # partie Pro : seulement si engine/retouch_pro.py est présent
    preset = call('retouch_preset_save', {'name': 'Studio chaud', 'recipe': portrait_recipe, 'groups': ['color']})
    call('retouch_preset_apply', {'ids': [ids['sombre.jpg']], 'preset': preset['id']})
    sombre = next(p for p in call('retouch_state', {})['photos'] if p['id'] == ids['sombre.jpg'])
    assert sombre['recipe']['temperature'] == 15 and sombre['recipe']['exposure'] == 0
    assert Studio(root / 'data').dispatch('retouch_state', {})['presets'][0]['name'] == 'Studio chaud'
call('retouch_reset', {'ids': [ids['sombre.jpg']]})
check('Lot : coller par groupes, modifier une sélection, préréglages enregistrés et appliqués')

if PRO:  # partie Pro : seulement si engine/retouch_pro.py est présent
    call('retouch_auto', {'ids': [ids['sombre.jpg'], ids['dominante.jpg']]}); wait()
    st = {p['id']: p for p in call('retouch_state', {})['photos']}
    assert st[ids['sombre.jpg']]['recipe']['exposure'] >= 1 and st[ids['dominante.jpg']]['recipe']['temperature'] < 0
    check('Retouche automatique en tâche de fond')

    # Intensité de l'automatique : proportionnelle, réglable après coup, retouches manuelles gardées, allers-retours exacts.
    sid0 = ids['sombre.jpg']; full = st[sid0]['recipe']; auto_keys = [k for k in P.AUTO_FIELDS if full.get(k)]
    assert st[sid0]['autoIntensity'] == 100 and auto_keys
    call('retouch_autoIntensity', {'ids': [sid0], 'intensity': 50})
    half = {p['id']: p for p in call('retouch_state', {})['photos']}[sid0]
    assert half['autoIntensity'] == 50 and abs(half['recipe']['exposure'] - full['exposure'] / 2) <= .01
    call('retouch_set', {'ids': [sid0], 'changes': {'saturation': 30}})
    for v in (0, 150, 37, 100): call('retouch_autoIntensity', {'ids': [sid0], 'intensity': v})
    back = {p['id']: p for p in call('retouch_state', {})['photos']}[sid0]['recipe']
    assert all(back[k] == full[k] for k in auto_keys if k != 'saturation') and back['saturation'] == full['saturation'] + 30, (back, full)
    call('retouch_auto', {'ids': [sid0], 'intensity': 0}); wait()
    assert R.is_neutral({**{p['id']: p for p in call('retouch_state', {})['photos']}[sid0]['recipe'], 'crop': None})
    call('retouch_reset', {'ids': [sid0]})
    try:
        call('retouch_autoIntensity', {'ids': [sid0], 'intensity': 80}); raise AssertionError
    except ValueError:
        pass
    check('Auto : intensité réglable de 0 à 150 %, retouches manuelles gardées, allers-retours exacts')

    # Harmonisation : la même photo, développée de 4 façons différentes, converge.
    series = shoot / 'serie'; series.mkdir()
    for i, (ev, t) in enumerate([(-.8, -30), (0, 0), (.6, 25), (.2, 40)]):
        img = R.render(np.asarray(astro, np.float32) / 255, R.clean_recipe({'exposure': ev, 'temperature': t}))
        Image.fromarray((img * 255).astype(np.uint8)).save(series / f's{i}.jpg', quality=95)
    call('retouch_import', {'paths': [str(series)]})
    sid = [p['id'] for p in call('retouch_state', {})['photos'] if p['name'].startswith('s') and len(p['name']) == 6]
    def spread():
        rows = [P.lab_stats(R.render(np.asarray(Image.open(p['path']), np.float32) / 255, p['recipe'])) for p in call('retouch_state', {})['photos'] if p['id'] in sid]
        return float(np.std([r[0] for r in rows])), float(np.std([r[2] for r in rows]))
    l0, b0 = spread()
    call('retouch_harmonize', {'ids': sid}); wait()
    l1, b1 = spread()
    assert l1 < l0 * .6 and b1 < b0 * .6, (l0, l1, b0, b1)
    check('Harmonisation d’une série : luminosité et couleur rapprochées')
else:
    sid = []

# --- Export ----------------------------------------------------------------------------------------------------
call('retouch_reset', {'ids': [ids['scene.jpg']]})
out_dir = root / 'livraison'; out_dir.mkdir()
call('retouch_export', {'ids': [ids['scene.jpg'], ids['portrait.jpg']], 'directory': str(out_dir)}); job = wait()
folder = Path(job['output'])
assert sha(folder / 'scene.jpg') == sha(shoot / 'scene.jpg')
check('Photo sans retouche : fichier livré identique à l’original, octet pour octet')
with Image.open(folder / 'portrait.jpg') as done:
    assert done.size == (410, 410), done.size
    assert JpegImagePlugin.get_sampling(done) == 0, 'JPEG 4:4:4'
    q = done.quantization[0]; assert q[0] <= 2 and max(q) <= 12, q  # qualité 95
call('retouch_set', {'ids': [ids['scene.jpg']], 'changes': {'exposure': .2}})
call('retouch_export', {'ids': [ids['scene.jpg']], 'directory': str(out_dir), 'quality': 97}); job = wait()
with Image.open(Path(job['output']) / 'scene.jpg') as done:
    assert done.size == (600, 900) and done.info.get('icc_profile') == icc
    ex = done.getexif(); assert ex.get(271) == 'TestCam' and 274 not in ex
check('Photo retouchée : JPEG 4:4:4 qualité 95+, profil couleur et métadonnées gardés, rotation appliquée')

call('retouch_export', {'ids': list(ids.values()), 'directory': str(out_dir), 'format': 'png'}); job = wait()
assert len(list(Path(job['output']).glob('*.png'))) == 4 and not list(Path(job['output']).glob('*.tmp'))
check('Export PNG du lot, sans fichier temporaire')

# Annulation
call('retouch_export', {'ids': list(ids.values()) + sid, 'directory': str(out_dir)}); call('retouch_cancel', {})
for _ in range(1500):
    if studio.retouch().job['status'] != 'running':
        break
    time.sleep(.02)
assert studio.retouch().job['status'] in ('cancelled', 'done')
try:
    call('retouch_export', {'ids': ['inconnu'], 'directory': str(out_dir)}); raise AssertionError
except ValueError:
    pass
check('Annulation et erreurs propres')
# Version gratuite (sans engine/retouch_pro.py) : curseurs libres, appels Pro refusés, recettes Pro toujours rendues.
free = R.Retouch(root / 'libre', HERE.parents[1], pro=False)
free.import_photos({'paths': [str(shoot / 'portrait.jpg')]}); fp = free.photos[0]['id']
assert free.state({})['features']['pro'] is False and free.state({})['features']['zones'] is False
for name, params in [('retouch_auto', {'ids': [fp]}), ('retouch_harmonize', {'ids': [fp]}), ('retouch_preset_save', {'name': 'x'})]:
    try:
        free.dispatch(name, params); raise AssertionError(name)
    except ValueError as e:
        assert 'Profoto Pro' in str(e)
free.dispatch('retouch_set', {'ids': [fp], 'changes': {'exposure': .5, 'contrast': 10}})
for bad in [{'faceLight': 30}, {'zones': {'face': {'exposure': .3}}}]:
    try:
        free.dispatch('retouch_set', {'ids': [fp], 'changes': bad}); raise AssertionError(bad)
    except ValueError as e:
        assert 'Profoto Pro' in str(e)
free.photos[0]['recipe'] = R.clean_recipe({**free.photos[0]['recipe'], 'faceLight': 40})  # photo retouchée avec Pro
free.dispatch('retouch_set', {'ids': [fp], 'recipe': {**R.neutral_recipe(), 'exposure': .2}})
assert free.photos[0]['recipe']['faceLight'] == 40 and free.photos[0]['recipe']['exposure'] == .2
free.dispatch('retouch_export', {'ids': [fp], 'directory': str(out_dir)})
for _ in range(1500):
    if free.job['status'] != 'running':
        break
    time.sleep(.02)
assert free.job['status'] == 'done', free.job
check('Version gratuite : curseurs libres, fonctions Pro refusées proprement, photo retouchée avec Pro exportée')
studio.db.close()
shutil.rmtree(root, ignore_errors=True)
print(json.dumps({'passed': True, 'checks': checks}, ensure_ascii=False, indent=1))
