# Build the Android debug APK with the local toolchain prepared by setup-android-toolchain.ps1.
param([string]$Task = "assembleDebug")
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
if (-not $env:JAVA_HOME) { $env:JAVA_HOME = "D:\AndroidToolchain\jdk17" }
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = "D:\AndroidToolchain\sdk" }
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:GRADLE_USER_HOME = Join-Path $root "android\.gradle-cache"
$gradle = "D:\AndroidToolchain\gradle-8.11.1\bin\gradle.bat"
if (-not (Test-Path $gradle)) { throw "Gradle not found: $gradle" }
Push-Location (Join-Path $root "android")
try {
  & $gradle --no-daemon --console=plain $Task
  exit $LASTEXITCODE
} finally {
  Pop-Location
}
