<#
open-video-pipelines installer for Windows 10 and 11 (64-bit Intel or AMD). Safe to run again: it only does what is
missing. Start it with install-windows.cmd.

  install-windows.cmd                 full install (asks once before downloading)
  install-windows.cmd -Light          smaller and faster: cut, captions, punch-ins and sound, with a smaller speech model
  install-windows.cmd -Check          change nothing, list what is missing
  install-windows.cmd -Yes            do not ask
  install-windows.cmd -Language pt    word-timing models to fetch now: pt, en or both (default: your Windows language)
  install-windows.cmd -WithMatting    add graphics BEHIND you (GPL-3.0 code, runs on the CPU, slow)
  install-windows.cmd -Gpu            transcribe on an NVIDIA card. UNTESTED. Falls back to the CPU by itself
  install-windows.cmd -WithCrisper    add CrisperWhisper (check its licence before commercial use)
  install-windows.cmd -SkipModels     leave the speech models for the first use
  install-windows.cmd -DataDir D:\vp  keep programs and models in this folder instead

Everything goes in one folder, %LOCALAPPDATA%\video-pipelines. No administrator rights, no change to PATH, the registry
or any security setting. The one exception: a PC without the Microsoft Visual C++ runtime needs it, and Windows then
asks for permission to install it (through winget). To uninstall, delete that folder and the skill links in
%USERPROFILE%\.claude\skills.
#>
param(
  [switch]$Light, [switch]$Full, [switch]$Check, [switch]$Yes, [switch]$WithMatting, [switch]$Gpu, [switch]$WithCrisper,
  [switch]$SkipModels, [ValidateSet('auto', 'pt', 'en', 'both')][string]$Language = 'auto', [string]$DataDir = '', [switch]$Help
)
$ErrorActionPreference = 'Stop'
# This file is ASCII on purpose: Windows PowerShell 5.1 reads scripts without a BOM in the local code page.
$Repo = $PSScriptRoot
$Sys = Join-Path $env:SystemRoot 'System32'

function Stop-Install([string]$Message) { Write-Host ''; Write-Host "STOPPED: $Message" -ForegroundColor Red; exit 1 }
function Get-Stamp([string]$Relative) {
  $f = Join-Path $DataDir $Relative
  if (Test-Path -LiteralPath $f) { return ([string](Get-Content -LiteralPath $f -TotalCount 1)).Trim() }
  return ''
}
function Test-Ascii([string]$Text) { return $Text -notmatch '[^\x00-\x7F]' }

if ($Help) { Get-Content -LiteralPath $PSCommandPath -TotalCount 19 | Select-Object -Skip 1; exit 0 }
if ($Light -and $Full) { Stop-Install 'choose -Light or -Full, not both.' }

# ---------------------------------------------------------------- 1. this PC
Write-Host '== This PC'
$os = [Environment]::OSVersion.Version
$arch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
if ($arch -ne 'AMD64') { Stop-Install "this toolbox needs a 64-bit Intel or AMD processor. This one is $arch (Windows on ARM and 32-bit are not supported)." }
if ($os.Major -lt 10 -or $os.Build -lt 17763) { Stop-Install "Windows 10 version 1809 or newer is needed. This is build $($os.Build)." }
$ram = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)
Write-Host "ok       Windows build $($os.Build), $arch, $ram GB of memory"
if ($Repo -match '\\OneDrive') { Write-Host 'warning  this folder is inside OneDrive, which locks and uploads files while they are being made. Moving it to, for example, your Videos folder is safer.' -ForegroundColor Yellow }

# ---------------------------------------------------------------- 2. choices, remembered from the last run
$mark = Join-Path $Repo '.vp-local'
if (-not $DataDir) {
  if (Test-Path -LiteralPath $mark) { $DataDir = (Get-Content -LiteralPath $mark -Encoding UTF8 -TotalCount 1).Trim() }
  elseif (Test-Ascii $env:LOCALAPPDATA) { $DataDir = Join-Path $env:LOCALAPPDATA 'video-pipelines' }
  else { $DataDir = Join-Path $env:ProgramData 'video-pipelines' }   # accents in the user name break the speech models
}
$DataDir = [IO.Path]::GetFullPath($DataDir)
if (-not (Test-Ascii $DataDir)) { Stop-Install "the programs folder cannot have accents in its path (the speech models fail to open): $DataDir. Pass another one, for example -DataDir C:\video-pipelines. Your videos and this folder can have accents." }

$old = $null
$infoFile = Join-Path $DataDir 'install.json'
if (Test-Path -LiteralPath $infoFile) { $old = Get-Content -LiteralPath $infoFile -Raw -Encoding UTF8 | ConvertFrom-Json }
if ($old -and -not $Light -and -not $Full -and $old.mode -eq 'light') { $Light = $true }
if ($old -and $old.matting) { $WithMatting = $true }
if ($old -and $old.device -eq 'cuda') { $Gpu = $true }
if ($Language -eq 'auto') {
  if ($old) { $Language = $old.language }
  elseif ((Get-UICulture).TwoLetterISOLanguageName -eq 'pt') { $Language = 'pt' } else { $Language = 'en' }
}
if (-not $Light -and -not $old -and $ram -lt 12) { Write-Host "advice   with $ram GB of memory, the light install (-Light) will run much better." -ForegroundColor Yellow }

# ---------------------------------------------------------------- 3. what is missing
$all = Get-Content -LiteralPath (Join-Path $Repo 'scripts\windows\components.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$todo = @()
foreach ($t in $all.tools) {
  if ((Get-Stamp "tools\$($t.id)\.sha256") -ne $t.sha256) { $todo += $t }
}
$model = if ($Light) { 'small' } else { 'large-v3-turbo' }
$steps = @('base', 'sync', 'speech')
if (-not $SkipModels) {
  $steps += "whisper-$model"
  if ($Language -in 'pt', 'both') { $steps += 'align-pt' }
  if ($Language -in 'en', 'both') { $steps += 'align-en' }
}
$steps += $(if ($Light) { 'node-light' } else { 'node-full' })
if ($WithMatting) { $steps += 'matting' }
if ($Gpu) { $steps += 'gpu' }
if ($WithCrisper) { $steps += 'crisper' }
foreach ($s in $all.steps) {
  if ($steps -notcontains $s.id) { continue }
  $want = 'ok'
  if ($s.files) { $want = (@($s.files | ForEach-Object { (Get-FileHash -LiteralPath (Join-Path $Repo $_) -Algorithm SHA256).Hash.ToLower() }) -join ' ') }
  if ((Get-Stamp "done\$($s.id)") -ne $want) { $todo += $s }
}
$vc = -not ((Test-Path "$Sys\msvcp140.dll") -and (Test-Path "$Sys\vcruntime140_1.dll"))

Write-Host ''
Write-Host "== Programs and models folder: $DataDir"
$mb = ($todo | Measure-Object -Property download -Sum).Sum
$disk = ($todo | Measure-Object -Property disk -Sum).Sum
if ($todo.Count -eq 0 -and -not $vc) { Write-Host 'ok       everything is downloaded' }
foreach ($t in $todo) { Write-Host ('{0,6} MB  {1}' -f $t.download, $t.label); Write-Host ('           licence: {0}' -f $t.licence) }
if ($vc) { Write-Host '    25 MB  Microsoft Visual C++ runtime. Windows will ask for permission for this one.'; Write-Host '           licence: Microsoft' }
if ($Check -and ($todo.Count -gt 0 -or $vc)) { Write-Host ''; Write-Host "$($todo.Count) item(s) missing. Run install-windows.cmd to install them."; exit 1 }

# ---------------------------------------------------------------- 4. disk space, one question
if ($todo.Count -gt 0 -or $vc) {
  $root = [IO.Path]::GetPathRoot($DataDir)
  $free = [math]::Round((New-Object IO.DriveInfo $root).AvailableFreeSpace / 1GB, 1)
  $need = [math]::Round(($disk + $mb) / 1024 + 3, 1)   # archives and unpacked files side by side, plus room for a video
  Write-Host ''
  Write-Host ("Download about {0:N1} GB. {1} GB free on {2}, {3} GB needed." -f ($mb / 1024), $free, $root, $need)
  if ($free -lt $need) { Stop-Install "not enough free disk space on $root. Free some, use another disk (-DataDir D:\video-pipelines) or the smaller install (-Light)." }
  if (-not $Yes) {
    $a = Read-Host 'Install all of this now? Instalar tudo agora? [y/s/N]'
    if ($a -notmatch '^(y|yes|s|sim)$') { Write-Host 'Nothing was installed.'; exit 1 }
  }
}

# ---------------------------------------------------------------- 5. Visual C++ runtime
if ($vc) {
  $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
  if (-not $winget) { Stop-Install 'install the Microsoft Visual C++ runtime from https://aka.ms/vs/17/release/vc_redist.x64.exe , then run this again.' }
  & $winget.Source install --id Microsoft.VCRedist.2015+.x64 --exact --source winget --accept-package-agreements --accept-source-agreements
  if (-not (Test-Path "$Sys\msvcp140.dll")) { Stop-Install 'the Visual C++ runtime was not installed. Get it from https://aka.ms/vs/17/release/vc_redist.x64.exe , then run this again.' }
}

# ---------------------------------------------------------------- 6. folder, uv, Python; the rest is install.py
$fresh = -not (Test-Path -LiteralPath $DataDir)
if (-not $fresh) {
  # programs run from here, so a folder another Windows user made is not acceptable
  $me = [Security.Principal.WindowsIdentity]::GetCurrent()
  $owner = (Get-Acl -LiteralPath $DataDir).GetOwner([Security.Principal.SecurityIdentifier])
  if ($owner -ne $me.User -and $owner.Value -ne 'S-1-5-32-544') { Stop-Install "$DataDir belongs to another Windows user. Pass another folder with -DataDir." }
}
New-Item -ItemType Directory -Force -Path $DataDir, "$DataDir\tools", "$DataDir\done", "$DataDir\logs" | Out-Null
if ($fresh -and $DataDir.StartsWith($env:ProgramData, [StringComparison]::OrdinalIgnoreCase)) {
  # ProgramData is shared: keep this folder writable by this user (and Windows) only
  $me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  & "$Sys\icacls.exe" $DataDir /inheritance:r /grant:r "*${me}:(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
  if ($LASTEXITCODE -ne 0) { Stop-Install "could not set the permissions of $DataDir" }
}
[IO.File]::WriteAllText($mark, "$DataDir`r`n", (New-Object Text.UTF8Encoding $false))

$uvDir = Join-Path $DataDir 'tools\uv'
$uv = Join-Path $uvDir 'uv.exe'
$c = $all.tools | Where-Object { $_.id -eq 'uv' }
if ((Get-Stamp 'tools\uv\.sha256') -ne $c.sha256) {
  $zip = Join-Path $DataDir 'tools\uv.zip'
  Write-Host ''; Write-Host "fetch    $($c.label)"
  & "$Sys\curl.exe" -fsSL --retry 3 -o $zip $c.url
  if ($LASTEXITCODE -ne 0) { Stop-Install "download failed: $($c.url). Check the internet connection and run this again." }
  $got = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash
  if ($got -ne $c.sha256) { Remove-Item -LiteralPath $zip; Stop-Install "the downloaded uv file is not the expected one (sha256 $got). Nothing was run from it." }
  New-Item -ItemType Directory -Force -Path $uvDir | Out-Null
  & "$Sys\tar.exe" -xf $zip -C $uvDir
  if ($LASTEXITCODE -ne 0) { Stop-Install 'could not unpack uv.' }
  Remove-Item -LiteralPath $zip
  Set-Content -LiteralPath (Join-Path $uvDir '.sha256') -Value $c.sha256 -Encoding ASCII
}

$env:VP_DATA_DIR = $DataDir
$env:PYTHONUTF8 = '1'
$env:UV_HTTP_TIMEOUT = '300'
$env:UV_CACHE_DIR = Join-Path $DataDir 'uv-cache'
$env:UV_PYTHON_INSTALL_DIR = Join-Path $DataDir 'python'
$python = Join-Path $DataDir 'venvs\base\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python)) {
  Write-Host 'build    Python 3.12'
  & $uv venv --quiet --python-preference only-managed --python 3.12 (Join-Path $DataDir 'venvs\base')
  if ($LASTEXITCODE -ne 0) { Stop-Install 'could not set up Python. Check the internet connection and run this again.' }
}
$mode = if ($Light) { 'light' } else { 'full' }
$device = if ($Gpu) { 'cuda' } else { 'cpu' }
$pyArgs = @((Join-Path $Repo 'scripts\windows\install.py'), '--mode', $mode, '--language', $Language, '--device', $device)
if ($SkipModels) { $pyArgs += '--skip-models' }
if ($WithMatting) { $pyArgs += '--matting' }
if ($WithCrisper) { $pyArgs += '--crisper' }
if ($Check) { $pyArgs += '--check' }
& $python $pyArgs
exit $LASTEXITCODE
