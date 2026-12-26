# Makes the key that signs the Android app, and stores it on GitHub for the release builds.
# Run it once, in PowerShell, from the project folder:
#   powershell -ExecutionPolicy Bypass -File scripts\make-signing-key.ps1
# If keytool is somewhere unusual, add:  -Keytool "C:\path\to\keytool.exe"
#
# The key is saved outside the project so it can't be uploaded by accident. BACK IT UP:
# without it you can never update the app on phones that already have it.

param([string]$Keytool = '')

$ErrorActionPreference = 'Stop'
$folder = Join-Path $HOME 'roost-signing'
$key = Join-Path $folder 'roost.jks'

# ---------- find keytool ----------
function Find-Keytool {
    $exe = if ($env:OS -eq 'Windows_NT') { 'keytool.exe' } else { 'keytool' }
    $onPath = Get-Command keytool -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($onPath) { return $onPath.Source }

    $places = @()
    foreach ($java in $env:JAVA_HOME, $env:STUDIO_JDK) { if ($java) { $places += $java } }
    foreach ($root in $env:ProgramW6432, $env:ProgramFiles, ${env:ProgramFiles(x86)}, 'C:\Program Files') {
        if ($root) { foreach ($name in 'Android', 'Java', 'Eclipse Adoptium', 'Microsoft') { $places += "$root\$name" } }
    }
    if ($env:LOCALAPPDATA) { $places += "$env:LOCALAPPDATA\Programs\Android Studio" }
    $places += (Join-Path $HOME '.gradle/jdks'), (Join-Path $HOME '.jdks')

    foreach ($place in $places | Select-Object -Unique) {
        if (Test-Path -LiteralPath $place) {
            $found = Get-ChildItem -LiteralPath $place -Filter $exe -Recurse -File -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($found) { return $found.FullName }
        }
    }
    Write-Host 'keytool was not found. I looked in:'
    $places | Select-Object -Unique | ForEach-Object { Write-Host "  $_" }
    Write-Host 'Run this again with  -Keytool "C:\path\to\keytool.exe"'
    exit 1
}

# ---------- the key ----------
$text = $null
if (Test-Path -LiteralPath $key) {
    Write-Host "You already have a key, so I'll use it: $key"
    $question = 'Its password'
} else {
    $question = 'Choose a password (at least 8 letters and numbers)'
}
$secret = Read-Host $question -AsSecureString
$password = (New-Object System.Management.Automation.PSCredential 'x', $secret).GetNetworkCredential().Password
if ($password -notmatch '^[A-Za-z0-9._-]{8,}$') {
    Write-Host 'Please use 8 or more letters, numbers, dots, dashes or underscores, with no spaces.'
    exit 1
}
if (-not $Keytool) { $Keytool = Find-Keytool }
Write-Host "Using $Keytool"

$env:ROOST_PW = $password
try {
    if (Test-Path -LiteralPath $key) {
        & $Keytool -list -keystore $key -alias roost -storepass:env ROOST_PW | Out-Null
        if ($LASTEXITCODE -ne 0) { Write-Host 'That password does not open the key.'; exit 1 }
    } else {
        $again = (New-Object System.Management.Automation.PSCredential 'x', (Read-Host 'The same password again' -AsSecureString)).GetNetworkCredential().Password
        if ($again -cne $password) { Write-Host 'Those did not match. Nothing was made.'; exit 1 }
        New-Item -ItemType Directory -Force $folder | Out-Null
        & $Keytool -genkeypair -keystore $key -alias roost -keyalg RSA -keysize 4096 -validity 20000 -storetype PKCS12 -dname 'CN=Roost' -storepass:env ROOST_PW -keypass:env ROOST_PW
        if ($LASTEXITCODE -ne 0) { Write-Host 'keytool could not make the key.'; exit 1 }
        Write-Host "Your key is saved: $key"
    }
} finally { Remove-Item Env:ROOST_PW -ErrorAction SilentlyContinue }

# ---------- store it on GitHub ----------
$text = [Convert]::ToBase64String([IO.File]::ReadAllBytes($key))
$sent = $false
if (Get-Command gh -ErrorAction SilentlyContinue) {
    $answer = Read-Host 'Store the key and password as secrets in this GitHub repository now? (y/n)'
    if ($answer -match '^[Yy]') {
        $text | gh secret set KEYSTORE_BASE64
        $first = $LASTEXITCODE
        $password | gh secret set KEYSTORE_PASSWORD
        $sent = ($first -eq 0) -and ($LASTEXITCODE -eq 0)
        if (-not $sent) { Write-Host 'GitHub did not accept them. If you are not signed in, run  gh auth login  and then this script again.' }
    }
}
if (-not $sent) {
    $copy = Join-Path $folder 'KEYSTORE_BASE64.txt'
    [IO.File]::WriteAllText($copy, $text)
    Write-Host ''
    Write-Host 'To add them yourself: on GitHub, open the repository, then Settings > Secrets and variables > Actions,'
    Write-Host 'and make two repository secrets:'
    Write-Host "  KEYSTORE_BASE64     everything in $copy"
    Write-Host '  KEYSTORE_PASSWORD   the password'
    Write-Host 'Then delete that text file.'
} else {
    Write-Host 'Stored on GitHub. Your release builds will now be signed with this key.'
}
Write-Host ''
Write-Host "Now back up $key and its password somewhere safe, away from this computer."
