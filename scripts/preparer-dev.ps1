# Prépare un poste de développement Profoto (Windows). Voir docs/INSTALLER-POUR-DEVELOPPER.md.
# Usage : powershell -ExecutionPolicy Bypass -File scripts\preparer-dev.ps1
param([switch]$SansTests)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$work = [IO.Path]::GetFullPath((Join-Path $root '..\..\work'))
function Etape($t) { Write-Host "`n== $t" -ForegroundColor Cyan }

Etape '1/7 Outils'
$node = (node -v) -replace '^v', ''
if ([version]$node -lt [version]'20.0') { throw "Node.js 20 ou plus est nécessaire (trouvé : $node)." }
$py = (& py -3.12 -c "import sys;print(sys.executable)" 2>$null)
if (-not $py) { throw 'Python 3.12 est nécessaire (commande « py -3.12 » introuvable).' }
Write-Host "Node $node, Python 3.12 : $py"

Etape '2/7 Dépendances JavaScript (npm ci, environ 250 Mo avec Electron)'
if (-not (Test-Path (Join-Path $root 'node_modules\electron\dist\electron.exe'))) { Push-Location $root; npm ci; Pop-Location } else { Write-Host 'Déjà installées.' }

Etape '3/7 Environnement Python (environ 2,5 Go, surtout PyTorch pour la signature invisible)'
$venvPy = Join-Path $work 'venv\Scripts\python.exe'
if (-not (Test-Path $venvPy)) {
    New-Item -ItemType Directory -Force -Path $work | Out-Null
    & py -3.12 -m venv (Join-Path $work 'venv')
    & $venvPy -m pip install --upgrade pip
    & $venvPy -m pip install -r (Join-Path $root 'engine\requirements.lock')
} else { Write-Host "Déjà prêt : $venvPy" }

Etape '4/7 Modèles libres (OpenCV Zoo)'
$models = Join-Path $root 'engine\models'
New-Item -ItemType Directory -Force -Path $models | Out-Null
$liste = @(
    @{ Nom = 'face_detection_yunet_2023mar.onnx'; Url = 'https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx'; Sha = '8F2383E4DD3CFBB4553EA8718107FC0423210DC964F9F4280604804ED2552FA4' },
    @{ Nom = 'human_segmentation_pphumanseg_2023mar.onnx'; Url = 'https://github.com/opencv/opencv_zoo/raw/main/models/human_segmentation_pphumanseg/human_segmentation_pphumanseg_2023mar.onnx'; Sha = '552D8A984054E59B5D773D24B9B12022B22046CEB2BBC4C9AAEACEB36A9DDF24' }
)
foreach ($m in $liste) {
    $cible = Join-Path $models $m.Nom
    if (-not (Test-Path $cible)) { Write-Host "Téléchargement de $($m.Nom)..."; Invoke-WebRequest -Uri $m.Url -OutFile $cible -UseBasicParsing }
    if ((Get-FileHash $cible).Hash -ne $m.Sha) { Remove-Item $cible; throw "Empreinte inattendue pour $($m.Nom) : fichier retiré, réessayez ou prévenez l'équipe." }
    Write-Host "OK $($m.Nom)"
}

Etape '5/7 Images de test'
$fixtures = Join-Path $work 'fixtures'
New-Item -ItemType Directory -Force -Path $fixtures | Out-Null
Get-ChildItem (Join-Path $root 'tests\fixtures') -File | Where-Object { $_.Extension -ne '.md' } | ForEach-Object {
    if (-not (Test-Path (Join-Path $fixtures $_.Name))) { Copy-Item $_.FullName $fixtures }
}
Write-Host "Dans $fixtures"

Etape '6/7 Application de développement (Electron)'
$app = Join-Path $root 'application'
if (-not (Test-Path (Join-Path $app 'SIGNE.exe'))) {
    Copy-Item (Join-Path $root 'node_modules\electron\dist') $app -Recurse
    Rename-Item (Join-Path $app 'electron.exe') 'SIGNE.exe'
    $res = Join-Path $app 'resources\app'
    New-Item -ItemType Directory -Force -Path $res | Out-Null
    Set-Content (Join-Path $res 'package.json') '{"name":"profoto-dev","version":"0.0.0","main":"main.cjs","private":true}' -Encoding ASCII
    Set-Content (Join-Path $res 'main.cjs') "require('../../../desktop.cjs');" -Encoding ASCII
}
Write-Host "Lanceur : $app\SIGNE.exe"

Etape '7/7 Construction de l''interface et premier test'
Push-Location $root
npx tsc --noEmit
npx vite build
npx vite build --outDir dist-lab
if (-not $SansTests) { & $venvPy -I tests\retouch_test.py | Select-Object -Last 3 }
Pop-Location
Write-Host "`nPrêt. Lancez l'app avec : application\SIGNE.exe --ux-lab --ux-guided" -ForegroundColor Green
