# Builds ChurchChords.apk (no Gradle). Run again after changing web\ or android\.
#   powershell -ExecutionPolicy Bypass -File android\build.ps1           normal build
#   powershell -ExecutionPolicy Bypass -File android\build.ps1 -Debug    allows inspecting it from the PC
param([switch]$Debug)
$ErrorActionPreference = 'Stop'

$here = $PSScriptRoot
$project = Split-Path $here
$tools = "$env:LOCALAPPDATA\ChurchChords-android-tools"
$jdk = (Get-ChildItem "$tools\jdk" -Directory | Select-Object -First 1).FullName + '\bin'
$bt = (Get-ChildItem "$tools\sdk\build-tools-35.0.0" -Directory | Select-Object -First 1).FullName
$android = (Get-ChildItem "$tools\sdk\platforms-android-35" -Directory | Select-Object -First 1).FullName + '\android.jar'
$out = "$here\build"

function Invoke-Tool($exe) {
    & $exe @args
    if ($LASTEXITCODE -ne 0) { throw "$exe failed" }
}

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Force "$out\assets\web", "$out\classes", "$out\dex", "$out\res" | Out-Null
Copy-Item "$project\web\*" "$out\assets\web" -Recurse
Copy-Item "$here\res\*" "$out\res" -Recurse

# The key that signs the app. Updates only install over an app signed with the same key: keep it safe.
$keystore = "$here\signing.keystore"
$password = "$here\signing-password.txt"
if (-not (Test-Path $keystore)) {
    $bytes = New-Object byte[] 24
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    Set-Content $password ([Convert]::ToBase64String($bytes)) -Encoding ascii -NoNewline
    Invoke-Tool "$jdk\keytool.exe" -genkeypair -keystore $keystore -alias churchchords -keyalg RSA -keysize 2048 `
        -validity 10000 '-storepass:file' $password -dname 'CN=Church Chords'
}

# higher for every build, so a newer one installs over an older one
$version = [int]((Get-Date).ToUniversalTime() - [datetime]'2026-01-01').TotalMinutes
# the version name is the day and how many times it has been built that day: yyyy.MM.dd.xx
$day = Get-Date -Format 'yyyy.MM.dd'
$count = 0
$countFile = "$here\build-count.txt"
if (Test-Path $countFile) {
    $last = (Get-Content $countFile -Raw).Trim() -split ' '
    if ($last[0] -eq $day) { $count = [int]$last[1] }
}
$count++
Set-Content $countFile "$day $count" -Encoding ascii -NoNewline
$name = "$day.$($count.ToString('00'))"
$link = @('link', '-o', "$out\unaligned.apk", '-I', $android, '--manifest', "$here\AndroidManifest.xml",
    '--min-sdk-version', '29', '--target-sdk-version', '35',
    '--version-code', $version, '--version-name', $name)
if ($Debug) { $link += '--debug-mode' }

Invoke-Tool "$bt\aapt2.exe" compile --dir "$out\res" -o "$out\res.zip"
Invoke-Tool "$bt\aapt2.exe" @link "$out\res.zip"
Invoke-Tool "$jdk\javac.exe" -nowarn -source 11 -target 11 -classpath $android -d "$out\classes" `
    (Get-ChildItem "$here\src" -Recurse -Filter *.java).FullName
$classes = (Get-ChildItem "$out\classes" -Recurse -Filter *.class).FullName
Invoke-Tool "$jdk\java.exe" -cp "$bt\lib\d8.jar" com.android.tools.r8.D8 --release --min-api 29 --lib $android --output "$out\dex" @classes
# assets are added with jar: aapt2 -A on Windows stores sub-folders with backslashes, which Android cannot open
Invoke-Tool "$jdk\jar.exe" uf "$out\unaligned.apk" -C "$out\dex" classes.dex -C "$out" assets
if (-not ((& "$jdk\jar.exe" tf "$out\unaligned.apk") -ccontains 'assets/web/index.html')) { throw 'web files are missing from the APK' }
Invoke-Tool "$bt\zipalign.exe" -f 4 "$out\unaligned.apk" "$out\aligned.apk"
Invoke-Tool "$jdk\java.exe" -jar "$bt\lib\apksigner.jar" sign --ks $keystore --ks-pass "file:$password" `
    --out "$project\ChurchChords.apk" "$out\aligned.apk"
Remove-Item "$project\ChurchChords.apk.idsig" -ErrorAction SilentlyContinue
Get-Item "$project\ChurchChords.apk" | Select-Object Name, Length, LastWriteTime
