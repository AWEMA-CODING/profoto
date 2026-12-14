param([string]$Destination,[switch]$SansRaccourcis)
$ErrorActionPreference='Stop'
$source=[IO.Path]::GetFullPath($PSScriptRoot)
if(-not $Destination){$Destination=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Programs\Profoto\0.2.1'}
$target=[IO.Path]::GetFullPath($Destination)
if($target.Equals($source,[StringComparison]::OrdinalIgnoreCase) -or $target.StartsWith($source+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw 'Choisissez un dossier hors du dossier source.'}
if(Test-Path -LiteralPath $target){throw "Le dossier existe déjà : $target. Rien n'a été remplacé. Choisissez un autre dossier ou utilisez la version portable."}
$required=@('application\Profoto.exe','desktop.cjs','runtime\profoto-engine.exe','runtime\faces\profoto-faces.exe','engine\models\face_detection_yunet_2023mar.onnx','engine\models\selfie_multiclass_256x256.tflite','runtime\pylibs\ai_edge_litert\_pywrap_litert_interpreter_wrapper.pyd','runtime\pylibs\ai_edge_litert\pywrap_litert_common.dll','dist\index.html','dist-lab\index.html')
foreach($name in $required){if(-not(Test-Path -LiteralPath (Join-Path $source $name))){throw "Fichier manquant : $name. Extrayez toute l'archive avant l'installation."}}
Write-Host 'Installation de Profoto 0.2.1...'
New-Item -ItemType Directory -Path $target -Force | Out-Null
Get-ChildItem -LiteralPath $source | ForEach-Object {Copy-Item -LiteralPath $_.FullName -Destination $target -Recurse -ErrorAction Stop}
foreach($name in $required){if((Get-FileHash -LiteralPath (Join-Path $source $name)).Hash -ne (Get-FileHash -LiteralPath (Join-Path $target $name)).Hash){throw "Vérification échouée : $name"}}
if(-not $SansRaccourcis){
 $desktop=[Environment]::GetFolderPath('Desktop')
 $menu=Join-Path ([Environment]::GetFolderPath('Programs')) 'Profoto'
 New-Item -ItemType Directory -Path $menu -Force | Out-Null
 $shell=New-Object -ComObject WScript.Shell
 foreach($place in @($desktop,$menu)){
  $shortcut=$shell.CreateShortcut((Join-Path $place 'Profoto.lnk'));$shortcut.TargetPath=Join-Path $target 'application\Profoto.exe';$shortcut.Arguments='--ux-lab --ux-guided';$shortcut.WorkingDirectory=$target;$shortcut.IconLocation=Join-Path $target 'public\profoto.ico';$shortcut.Save()
 }
 $guide=$shell.CreateShortcut((Join-Path $menu 'Tutoriel Profoto.lnk'));$guide.TargetPath=Join-Path $target 'TUTORIEL-COMPLET.html';$guide.Save()
}
Write-Host "Installation vérifiée : $target"
Write-Host 'Vos données restent dans AppData\Roaming\Profoto. Lancez Profoto depuis le Bureau.'
