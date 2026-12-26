# Makes the key that signs the Android app. Run it once, in PowerShell, from the project folder:
#   powershell -ExecutionPolicy Bypass -File scripts\make-signing-key.ps1
# The key is saved outside the project so it can't be uploaded by accident. BACK IT UP:
# without it you can never update the app on phones that already have it.

$ErrorActionPreference = 'Stop'
$folder = Join-Path $HOME 'roost-signing'
$key = Join-Path $folder 'roost.jks'
if (Test-Path $key) { Write-Host "You already have a key: $key"; exit 1 }

$candidates = @(
    (Get-Command keytool -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Source),
    $(if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME 'bin\keytool.exe' }),
    (Join-Path $env:ProgramFiles 'Android\Android Studio\jbr\bin\keytool.exe')
)
$keytool = $candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $keytool) { Write-Host 'keytool was not found. It comes with Android Studio or Java.'; exit 1 }

New-Item -ItemType Directory -Force $folder | Out-Null
Write-Host 'Choose a password for the key (6 characters or more) and keep it somewhere safe.'
& $keytool -genkeypair -keystore $key -alias roost -keyalg RSA -keysize 4096 -validity 20000 -storetype PKCS12 -dname 'CN=Roost'
if ($LASTEXITCODE -ne 0) { exit 1 }

$text = Join-Path $folder 'KEYSTORE_BASE64.txt'
[IO.File]::WriteAllText($text, [Convert]::ToBase64String([IO.File]::ReadAllBytes($key)))

Write-Host ''
Write-Host "Done. Your key is in $folder"
Write-Host 'On GitHub, open the project, then Settings > Secrets and variables > Actions, and add two repository secrets:'
Write-Host '  KEYSTORE_BASE64     everything in KEYSTORE_BASE64.txt'
Write-Host '  KEYSTORE_PASSWORD   the password you just chose'
Write-Host 'Then delete KEYSTORE_BASE64.txt and back up roost.jks.'
