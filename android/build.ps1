# Builds ChurchChords.apk (no Gradle). Run again after changing web\ or android\.
#   powershell -ExecutionPolicy Bypass -File android\build.ps1           normal build
#   powershell -ExecutionPolicy Bypass -File android\build.ps1 -Debug    allows inspecting it from the PC
#   powershell -ExecutionPolicy Bypass -File android\build.ps1 -Play     writes ChurchChords.aab for Google Play
# The Play build targets a newer Android and leaves the updater out (see android\play).
# -Package publishes it under another name, if com.churchchords.app is not available.
param([switch]$Debug, [switch]$Play, [string]$Package)
$ErrorActionPreference = 'Stop'

$here = $PSScriptRoot
$project = Split-Path $here
$tools = "$env:LOCALAPPDATA\ChurchChords-android-tools"
$jdk = (Get-ChildItem "$tools\jdk" -Directory | Select-Object -First 1).FullName + '\bin'
$bt = (Get-ChildItem "$tools\sdk\build-tools-35.0.0" -Directory | Select-Object -First 1).FullName
$api = if ($Play) { 36 } else { 35 } # Play asks for 36
$android = (Get-ChildItem "$tools\sdk\platforms-android-$api" -Directory | Select-Object -First 1).FullName + '\android.jar'
if ($Package -and -not $Play) { throw '-Package is for the Play build: the GitHub app must keep its name.' }
$out = "$here\build"

function Invoke-Tool($exe) {
    & $exe @args
    if ($LASTEXITCODE -ne 0) { throw "$exe failed" }
}

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Force "$out\assets\web", "$out\classes", "$out\dex", "$out\res" | Out-Null
Copy-Item "$project\web\*" "$out\assets\web" -Recurse
Copy-Item "$here\res\*" "$out\res" -Recurse

$manifest = "$here\AndroidManifest.xml"
$sources = @((Get-ChildItem "$here\src" -Recurse -Filter *.java).FullName)
if ($Play) {
    # Play updates its own apps, and does not allow an app to install itself: leave all of that out
    function Edit-Copy($from, $to, $pattern, $new) {
        $text = [IO.File]::ReadAllText($from)
        if ($text -notmatch $pattern) { throw "Nothing to remove in ${from}: $pattern" }
        [IO.File]::WriteAllText($to, ($text -replace $pattern, $new))
    }
    Edit-Copy $manifest "$out\AndroidManifest.xml" '(?m)^.*<!-- installing a new version.*\r?\n.*REQUEST_INSTALL_PACKAGES.*\r?\n' ''
    $manifest = "$out\AndroidManifest.xml"
    $page = "$out\assets\web\index.html"
    Edit-Copy $page $page '(?s)<h3>Updates</h3>.*?(?=<h3>)' ''
    Edit-Copy $page $page '<br><a href="https://github\.com/[^"]*">[^<]*</a>' ''
    Copy-Item "$here\play\update.js" "$out\assets\web\update.js" -Force
    $sources = @($sources | Where-Object { $_ -notlike '*\Updater.java' }) + "$here\play\Updater.java"
}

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
$link = @('link', '-o', "$out\unaligned.apk", '-I', $android, '--manifest', $manifest,
    '--min-sdk-version', '29', '--target-sdk-version', $api,
    '--version-code', $version, '--version-name', $name)
if ($Debug) { $link += '--debug-mode' }
if ($Play) { $link += '--proto-format' } # the form an app bundle holds
if ($Package) { $link += @('--rename-manifest-package', $Package) }

Invoke-Tool "$bt\aapt2.exe" compile --dir "$out\res" -o "$out\res.zip"
Invoke-Tool "$bt\aapt2.exe" @link "$out\res.zip"
Invoke-Tool "$jdk\javac.exe" -nowarn -source 11 -target 11 -classpath $android -d "$out\classes" `
    @sources
$classes = (Get-ChildItem "$out\classes" -Recurse -Filter *.class).FullName
Invoke-Tool "$jdk\java.exe" -cp "$bt\lib\d8.jar" com.android.tools.r8.D8 --release --min-api 29 --lib $android --output "$out\dex" @classes
if ($Play) {
    # an app bundle: lay out the base module as bundletool wants it, then sign with the upload key
    New-Item -ItemType Directory -Force "$out\module\manifest", "$out\module\dex" | Out-Null
    Push-Location "$out\module"
    Invoke-Tool "$jdk\jar.exe" xf "$out\unaligned.apk"
    Pop-Location
    Move-Item "$out\module\AndroidManifest.xml" "$out\module\manifest"
    Copy-Item "$out\dex\classes.dex" "$out\module\dex"
    Copy-Item "$out\assets" "$out\module" -Recurse
    Invoke-Tool "$jdk\jar.exe" cMf "$out\base.zip" -C "$out\module" .
    $bundle = "$project\ChurchChords.aab"
    if (Test-Path $bundle) { Remove-Item $bundle }
    $bundletool = (Get-ChildItem "$tools\sdk\bundletool" -Filter bundletool*.jar | Select-Object -First 1).FullName
    Invoke-Tool "$jdk\java.exe" -jar $bundletool build-bundle "--modules=$out\base.zip" "--output=$bundle"
    # Play signs what people install; this key only proves an upload is from you, and can be reset
    $upload = "$here\upload.keystore"
    $uploadPassword = "$here\upload-password.txt"
    if (-not (Test-Path $upload)) {
        $bytes = New-Object byte[] 24
        [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
        Set-Content $uploadPassword ([Convert]::ToBase64String($bytes)) -Encoding ascii -NoNewline
        Invoke-Tool "$jdk\keytool.exe" -genkeypair -keystore $upload -alias upload -keyalg RSA -keysize 2048 `
            -validity 10000 '-storepass:file' $uploadPassword -dname 'CN=Church Chords upload'
    }
    Invoke-Tool "$jdk\jarsigner.exe" -keystore $upload '-storepass:file' $uploadPassword -sigalg SHA256withRSA `
        -digestalg SHA-256 $bundle upload | Out-Null
    Get-Item $bundle | Select-Object Name, Length, LastWriteTime
    Write-Host "Version $name ($version)"
    return
}
# assets are added with jar: aapt2 -A on Windows stores sub-folders with backslashes, which Android cannot open
Invoke-Tool "$jdk\jar.exe" uf "$out\unaligned.apk" -C "$out\dex" classes.dex -C "$out" assets
if (-not ((& "$jdk\jar.exe" tf "$out\unaligned.apk") -ccontains 'assets/web/index.html')) { throw 'web files are missing from the APK' }
Invoke-Tool "$bt\zipalign.exe" -f 4 "$out\unaligned.apk" "$out\aligned.apk"
Invoke-Tool "$jdk\java.exe" -jar "$bt\lib\apksigner.jar" sign --ks $keystore --ks-pass "file:$password" `
    --out "$project\ChurchChords.apk" "$out\aligned.apk"
Remove-Item "$project\ChurchChords.apk.idsig" -ErrorAction SilentlyContinue
Get-Item "$project\ChurchChords.apk" | Select-Object Name, Length, LastWriteTime
