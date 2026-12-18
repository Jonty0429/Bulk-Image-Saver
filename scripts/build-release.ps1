<#
.SYNOPSIS
  打包「图片批量下载 · 高清原图 Pro」发布用纯净 ZIP 包（适用于 GitHub Releases 与 Chrome 应用商店上传）。
.DESCRIPTION
  仅打包运行所需的扩展核心文件（manifest.json、JS/HTML/CSS、icons/），自动排除 docs/、scripts/、.git/ 等仓库文档目录。
#>
$ErrorActionPreference = 'Stop'

$RootDir = Split-Path -Parent $PSScriptRoot
$ManifestPath = Join-Path $RootDir 'manifest.json'
$Manifest = Get-Content $ManifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
$Version = $Manifest.version

$DistDir = Join-Path $RootDir 'dist'
$StageDir = Join-Path $DistDir '_stage'
$ZipName = "Bulk-Image-Saver-v$Version.zip"
$ZipPath = Join-Path $DistDir $ZipName

if (Test-Path $StageDir) { Remove-Item $StageDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $StageDir | Out-Null

$IncludeItems = @(
  'manifest.json',
  'background.js',
  'popup.html',
  'popup.css',
  'popup.js',
  'icons'
)

foreach ($item in $IncludeItems) {
  $src = Join-Path $RootDir $item
  if (Test-Path $src) {
    Copy-Item -Path $src -Destination $StageDir -Recurse -Force
  } else {
    throw "缺少核心文件: $src"
  }
}

if (Test-Path $ZipPath) { Remove-Item $ZipPath -Force }
Compress-Archive -Path (Join-Path $StageDir '*') -DestinationPath $ZipPath -Force
Remove-Item $StageDir -Recurse -Force

Write-Host "✓ 打包完成: $ZipPath" -ForegroundColor Green
