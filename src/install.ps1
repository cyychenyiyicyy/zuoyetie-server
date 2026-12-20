$env:PSModulePath = Join-Path $PSHOME 'Modules'
Import-Module Microsoft.PowerShell.Utility,Microsoft.PowerShell.Management
$ErrorActionPreference='Stop'
$assetUrl='@@url@@'
$sha='@@sha@@'
$invite='@@invite@@'
if ($env:ZYT_INVITE) { $invite=$env:ZYT_INVITE }
if (!$assetUrl -or $sha -notmatch '^[a-f0-9]{64}$') {throw 'Cache a verified Windows ZIP first'}
if ($invite -notmatch '^[a-zA-Z0-9_-]{4,128}$') {throw 'Set ZYT_INVITE before installation'}
$base=Join-Path $env:LOCALAPPDATA 'Zuoyetie'
$app=Join-Path $base 'app'
$cfg=Join-Path $env:APPDATA 'zuoyetie'
New-Item -ItemType Directory -Path $base,$cfg -Force | Out-Null
$stage=Join-Path $base ('.install-'+[guid]::NewGuid().ToString('N'))
$zip="$stage.zip"
try {
  Write-Host '1/4 Downloading verified Windows ZIP'
  Invoke-WebRequest -Headers @{'X-Zuoyetie-Invite'=$invite} -MaximumRedirection 0 -UseBasicParsing -Uri $assetUrl -OutFile $zip -TimeoutSec 600
  if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $sha) { throw 'SHA-256 mismatch' }
  Write-Host '2/4 Checking application bundle'
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [IO.Compression.ZipFile]::ExtractToDirectory($zip,$stage)
  foreach ($item in 'zuoyetie.exe','flutter_windows.dll','msvcp140.dll','data\app.so','data\icudtl.dat','data\flutter_assets\AssetManifest.bin') {
    if ((Get-Item -LiteralPath (Join-Path $stage $item)).Length -eq 0) {throw "Missing $item"}
  }
  [IO.File]::WriteAllText("$stage\.version",'@@version@@')
  $pending = Join-Path $app '.install-pending'
  if (Test-Path -LiteralPath $app) {
    if (!(Test-Path -LiteralPath $pending) -or [IO.File]::ReadAllText($pending) -ne $sha) {
      throw 'Already installed. Use in-app updates or retry with the original package.'
    }
    [IO.Directory]::Move($app,"$stage.incomplete")
  }
  [IO.File]::WriteAllText("$stage\.install-pending",$sha)
  [IO.Directory]::Move($stage,$app)
  Write-Host '3/4 Configuring enrollment.json and autostart'
  $obj=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('@@cfg@@')) | ConvertFrom-Json
  $obj | Add-Member -NotePropertyName inviteCode -NotePropertyValue $invite
  [IO.File]::WriteAllText("$cfg\enrollment.json",($obj | ConvertTo-Json -Compress),(New-Object Text.UTF8Encoding $false))
  $exe=Join-Path $app 'zuoyetie.exe'
  $ws=New-Object -ComObject WScript.Shell
  $desktop=[Environment]::GetFolderPath('Desktop')
  $name=[string][char]0x4f5c+[char]0x4e1a+[char]0x5e16+'.lnk'
  # WScript.Save uses the system ANSI code page on some Windows builds.
  # Let .NET move the finished link to its Unicode display name.
  $link=Join-Path $desktop ('Zuoyetie-' + [guid]::NewGuid().ToString('N') + '.lnk')
  $shortcut=$ws.CreateShortcut($link)
  $shortcut.TargetPath=$exe
  $shortcut.WorkingDirectory=$app
  try {
    $shortcut.Save()
    [IO.File]::Copy($link,(Join-Path $desktop $name),$true)
  } finally { if ([IO.File]::Exists($link)) { [IO.File]::Delete($link) } }
  Set-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name Zuoyetie -Value ('"'+$exe+'"')
  Write-Host '4/4 Starting Zuoyetie'
  $child=Start-Process -FilePath $exe -WorkingDirectory $app -PassThru
  if ($child.WaitForExit(2000)) {throw 'Application did not start'}
  [IO.File]::Delete($pending)
  Write-Host 'Installed and started. Check enrollment in the console.'
} finally {
  if ([IO.File]::Exists($zip)) { [IO.File]::Delete($zip) }
}
