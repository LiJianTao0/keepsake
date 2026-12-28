param(
  [switch]$NoBrowser,
  [int]$Port = 4173
)

# Keepsake local preview server (pure PowerShell, no dependencies, loopback only).
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File .\serve.ps1 [-Port 4173] [-NoBrowser]

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$rootFull = [System.IO.Path]::GetFullPath($root).TrimEnd('\')

$mime = @{
  '.html'        = 'text/html; charset=utf-8'
  '.htm'         = 'text/html; charset=utf-8'
  '.js'          = 'text/javascript; charset=utf-8'
  '.mjs'         = 'text/javascript; charset=utf-8'
  '.css'         = 'text/css; charset=utf-8'
  '.json'        = 'application/json; charset=utf-8'
  '.webmanifest' = 'application/manifest+json; charset=utf-8'
  '.svg'         = 'image/svg+xml'
  '.png'         = 'image/png'
  '.jpg'         = 'image/jpeg'
  '.jpeg'        = 'image/jpeg'
  '.webp'        = 'image/webp'
  '.ico'         = 'image/x-icon'
  '.woff2'       = 'font/woff2'
  '.txt'         = 'text/plain; charset=utf-8'
  '.map'         = 'application/json; charset=utf-8'
}

if (-not (Test-Path -LiteralPath (Join-Path $rootFull 'index.html') -PathType Leaf)) {
  Write-Host ''
  Write-Host '  [提示] 没有找到 index.html。' -ForegroundColor Red
  Write-Host '         请先把压缩包完整解压到一个文件夹，再双击「打开 Keepsake.bat」。'
  Write-Host ''
  exit 1
}

$listener = $null
$chosen = 0
for ($p = $Port; $p -lt $Port + 20; $p++) {
  $l = $null
  try {
    $l = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $p)
    $l.Start()
    $listener = $l
    $chosen = $p
    break
  } catch {
    if ($l) { try { $l.Stop() } catch { } }
  }
}
if (-not $listener) {
  Write-Host "  [错误] 端口 $Port-$($Port + 19) 全部被占用，无法启动本地预览服务。" -ForegroundColor Red
  Write-Host '         请关闭占用端口的程序，或使用 -Port 指定其他端口后重试。'
  exit 1
}

$url = "http://127.0.0.1:$chosen/"
try { $Host.UI.RawUI.WindowTitle = 'Keepsake · 本地预览' } catch { }
Write-Host ''
Write-Host '  ============================================================' -ForegroundColor DarkGray
Write-Host '   Keepsake · 本地预览服务' -ForegroundColor Cyan
Write-Host '  ============================================================' -ForegroundColor DarkGray
Write-Host "   目录 : $rootFull"
Write-Host "   地址 : $url" -ForegroundColor Green
Write-Host '   说明 : 仅监听本机 127.0.0.1，不会联网或上传。'
Write-Host '          浏览器会自动打开页面；使用期间请保持本窗口开启。'
Write-Host '          关闭本窗口或按 Ctrl+C 即可停止服务。'
Write-Host '  ============================================================' -ForegroundColor DarkGray
Write-Host ''

if (-not $NoBrowser) {
  $opened = $false
  $candidates = New-Object System.Collections.ArrayList
  if (${env:ProgramFiles(x86)}) { [void]$candidates.Add((Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe')) }
  if ($env:ProgramFiles) { [void]$candidates.Add((Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe')) }
  if ($env:ProgramFiles) { [void]$candidates.Add((Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe')) }
  if (${env:ProgramFiles(x86)}) { [void]$candidates.Add((Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe')) }
  foreach ($exe in $candidates) {
    if ($exe -and (Test-Path -LiteralPath $exe -PathType Leaf)) {
      try {
        Start-Process -FilePath $exe -ArgumentList $url
        $opened = $true
        break
      } catch { }
    }
  }
  if (-not $opened) {
    try {
      Start-Process $url
      $opened = $true
    } catch { }
  }
  if (-not $opened) {
    Write-Host '   未能自动打开浏览器，请手动把上面的地址复制到 Edge 或 Chrome 中打开。' -ForegroundColor Yellow
    Write-Host ''
  }
}

function Write-Response {
  param(
    [System.IO.Stream]$Stream,
    [int]$Status,
    [string]$StatusText,
    [string]$ContentType,
    [byte[]]$Body,
    [bool]$HeadOnly
  )
  $len = if ($Body) { $Body.Length } else { 0 }
  $head = "HTTP/1.1 $Status $StatusText`r`n" +
          "Content-Type: $ContentType`r`n" +
          "Content-Length: $len`r`n" +
          "Cache-Control: no-cache`r`n" +
          "X-Content-Type-Options: nosniff`r`n" +
          "Connection: close`r`n`r`n"
  $hb = [System.Text.Encoding]::ASCII.GetBytes($head)
  $Stream.Write($hb, 0, $hb.Length)
  if (-not $HeadOnly -and $len -gt 0) {
    $Stream.Write($Body, 0, $len)
  }
  $Stream.Flush()
}

while ($true) {
  $client = $listener.AcceptTcpClient()
  try {
    $client.ReceiveTimeout = 5000
    $client.SendTimeout = 15000
    $stream = $client.GetStream()

    $sb = New-Object System.Text.StringBuilder
    $buf = New-Object byte[] 8192
    $deadline = (Get-Date).AddSeconds(5)
    while ($sb.Length -lt 32768) {
      $n = $stream.Read($buf, 0, $buf.Length)
      if ($n -le 0) { break }
      [void]$sb.Append([System.Text.Encoding]::ASCII.GetString($buf, 0, $n))
      $text = $sb.ToString()
      if ($text.Contains("`r`n`r`n") -or $text.Contains("`n`n")) { break }
      if ((Get-Date) -gt $deadline) { break }
    }
    $req = $sb.ToString()
    $first = ($req -split "`r?`n")[0]
    $parts = $first -split ' '
    $method = ''
    if ($parts.Length -ge 1) { $method = $parts[0].ToUpperInvariant() }
    $target = '/'
    if ($parts.Length -ge 2) { $target = $parts[1] }
    $headOnly = ($method -eq 'HEAD')

    if ($method -ne 'GET' -and $method -ne 'HEAD') {
      $body = [System.Text.Encoding]::UTF8.GetBytes('Method Not Allowed')
      Write-Response $stream 405 'Method Not Allowed' 'text/plain; charset=utf-8' $body $headOnly
      continue
    }

    $path = $target
    $qi = $path.IndexOf('?')
    if ($qi -ge 0) { $path = $path.Substring(0, $qi) }
    $hi = $path.IndexOf('#')
    if ($hi -ge 0) { $path = $path.Substring(0, $hi) }
    try { $path = [System.Uri]::UnescapeDataString($path) } catch { }

    $status = 200
    $statusText = 'OK'
    $ct = 'application/octet-stream'
    $body = [byte[]]@()
    $full = ''

    if ($path -eq '' -or $path -eq '/') { $path = '/index.html' }
    $rel = $path.TrimStart('/').Replace('/', '\')
    $bad = $false
    try {
      $full = [System.IO.Path]::GetFullPath((Join-Path $rootFull $rel))
    } catch {
      $bad = $true
    }
    if ($bad -or -not $full.StartsWith($rootFull + '\', [System.StringComparison]::OrdinalIgnoreCase)) {
      $status = 403; $statusText = 'Forbidden'
      $body = [System.Text.Encoding]::UTF8.GetBytes('403 Forbidden')
      $ct = 'text/plain; charset=utf-8'
    } else {
      if (Test-Path -LiteralPath $full -PathType Container) {
        $idx = Join-Path $full 'index.html'
        if (Test-Path -LiteralPath $idx -PathType Leaf) { $full = $idx }
      }
      if (-not (Test-Path -LiteralPath $full -PathType Leaf)) {
        $ext = [System.IO.Path]::GetExtension($full)
        if ([string]::IsNullOrEmpty($ext)) {
          # SPA fallback: extensionless routes (for example /favorites) serve index.html
          $full = Join-Path $rootFull 'index.html'
        } else {
          $status = 404; $statusText = 'Not Found'
          $body = [System.Text.Encoding]::UTF8.GetBytes('404 Not Found')
          $ct = 'text/plain; charset=utf-8'
        }
      }
      if ($status -eq 200 -and (Test-Path -LiteralPath $full -PathType Leaf)) {
        $ext = [System.IO.Path]::GetExtension($full).ToLowerInvariant()
        if ($mime.ContainsKey($ext)) { $ct = $mime[$ext] }
        $body = [System.IO.File]::ReadAllBytes($full)
      }
    }
    Write-Response $stream $status $statusText $ct $body $headOnly
  } catch {
    # ignore per-request errors and keep serving
  } finally {
    try { $client.Close() } catch { }
  }
}
