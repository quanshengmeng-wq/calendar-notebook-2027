# One-time local toolchain bootstrap for building the Android client.
# Installs a private JDK, Gradle and Android SDK under D:\AndroidToolchain (does not modify system env).
$ErrorActionPreference = 'Stop'
$root = 'D:\AndroidToolchain'
$dl = Join-Path $root 'downloads'
$jdkDir = Join-Path $root 'jdk17'
$gradleDir = Join-Path $root 'gradle-8.11.1'
$sdk = Join-Path $root 'sdk'
New-Item -ItemType Directory -Force -Path $dl, $root, $sdk | Out-Null

function Get-File([string]$url, [string]$out, [string[]]$fallback = @()) {
  if (Test-Path $out) { $len = (Get-Item $out).Length; if ($len -gt 100000000) { Write-Host "cached $out ($len)"; return } }
  $urls = @($url) + $fallback
  for ($attempt = 1; $attempt -le 12; $attempt++) {
    $u = $urls[($attempt - 1) % $urls.Count]
    $have = if (Test-Path $out) { (Get-Item $out).Length } else { 0 }
    Write-Host "downloading $u (attempt $attempt, have $have)"
    & curl.exe -fL -C - --retry 3 --retry-all-errors --retry-delay 2 --connect-timeout 30 --max-time 1800 -o $out $u
    $code = $LASTEXITCODE
    if ($code -eq 33) { Remove-Item $out -Force -ErrorAction SilentlyContinue }
    if ($code -eq 0) {
      $now = (Get-Item $out).Length
      if ($now -gt 100000000) { Write-Host "saved $out ($now)"; return }
    }
    Start-Sleep -Seconds 2
  }
  throw "download failed for $url"
}

$jdkZip = Join-Path $dl 'jdk17.zip'
Get-File 'https://aka.ms/download-jdk/microsoft-jdk-17.0.13-windows-x64.zip' $jdkZip
if (-not (Test-Path (Join-Path $jdkDir 'bin\javac.exe'))) {
  if (Test-Path $jdkDir) { Remove-Item -Recurse -Force $jdkDir }
  $tmp = Join-Path $root 'jdk-unzipped'
  if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp }
  Expand-Archive -Path $jdkZip -DestinationPath $tmp -Force
  $inner = Get-ChildItem $tmp -Directory | Select-Object -First 1
  Move-Item $inner.FullName $jdkDir
  Remove-Item -Recurse -Force $tmp
}
$env:JAVA_HOME = $jdkDir
$env:Path = "$jdkDir\bin;$env:Path"
& "$jdkDir\bin\java.exe" -version

$gradleZip = Join-Path $dl 'gradle-8.11.1-bin.zip'
Get-File 'https://mirror.nju.edu.cn/gradle/gradle-8.11.1-bin.zip' $gradleZip @('https://downloads.gradle.org/distributions/gradle-8.11.1-bin.zip','https://github.com/gradle/gradle-distributions/releases/download/v8.11.1/gradle-8.11.1-bin.zip')
if (-not (Test-Path (Join-Path $gradleDir 'bin\gradle.bat'))) {
  Expand-Archive -Path $gradleZip -DestinationPath $root -Force
}

$cmdZip = Join-Path $dl 'commandlinetools.zip'
Get-File 'https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip' $cmdZip
$latest = Join-Path $sdk 'cmdline-tools\latest'
if (-not (Test-Path (Join-Path $latest 'bin\sdkmanager.bat'))) {
  $tmp = Join-Path $root 'cmdline-unzipped'
  if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp }
  Expand-Archive -Path $cmdZip -DestinationPath $tmp -Force
  New-Item -ItemType Directory -Force -Path (Join-Path $sdk 'cmdline-tools') | Out-Null
  Move-Item (Join-Path $tmp 'cmdline-tools') $latest
  Remove-Item -Recurse -Force $tmp
}
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
$sdkManager = Join-Path $latest 'bin\sdkmanager.bat'
Write-Host 'accepting licenses...'
$y = (1..30 | ForEach-Object { 'y' }) -join "`n"
$y | & $sdkManager --sdk_root=$sdk --licenses | Out-Host
Write-Host 'installing SDK packages...'
& $sdkManager --sdk_root=$sdk 'platform-tools' 'platforms;android-35' 'build-tools;35.0.0' | Out-Host
Write-Host 'TOOLCHAIN_READY'
& "$sdk\build-tools\35.0.0\aapt2.exe" version
& (Join-Path $gradleDir 'bin\gradle.bat') --version | Select-Object -First 12
