# Theory Pro – רינדור עמודי לוח התמרורים וחיתוך תמונת כל תמרור (Windows: Windows.Data.Pdf + System.Drawing)
# שימוש: powershell -File crop-signs.ps1 -Pdf <pdf> -Jobs <jobs.json> -OutDir <dir> [-Width 1500]
# jobs.json: [{ "file": "101.png", "page": 7, "x0":..,"y0":..,"x1":..,"y1":.., "pageW":.., "pageH":.. }]
param([string]$Pdf, [string]$Jobs, [string]$OutDir, [int]$Width = 1500)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -AssemblyName System.Drawing
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTaskOp = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
$asTaskAct = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
function Await($op, [Type]$t) { $task = $asTaskOp.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }
function AwaitAction($op) { $task = $asTaskAct.Invoke($null, @($op)); $task.Wait(-1) | Out-Null }

$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync((Resolve-Path $Pdf).Path)) ([Windows.Storage.StorageFile])
$doc = Await ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
$list = Get-Content -Raw -Encoding UTF8 $Jobs | ConvertFrom-Json
New-Item -ItemType Directory -Force $OutDir | Out-Null

function Get-PageBitmap([int]$n) {
  $page = $doc.GetPage($n - 1)
  $opts = New-Object Windows.Data.Pdf.PdfPageRenderOptions
  $opts.DestinationWidth = $Width
  $stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
  AwaitAction ($page.RenderToStreamAsync($stream, $opts))
  $net = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream.GetInputStreamAt(0))
  $ms = New-Object System.IO.MemoryStream; $net.CopyTo($ms); $page.Dispose()
  return [System.Drawing.Bitmap]::new($ms)
}

# חיתוך שוליים לבנים
function Get-TrimRect([System.Drawing.Bitmap]$bmp) {
  $rect = New-Object System.Drawing.Rectangle 0, 0, $bmp.Width, $bmp.Height
  $data = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $bytes = New-Object byte[] ($data.Stride * $bmp.Height)
  [System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $bytes, 0, $bytes.Length)
  $bmp.UnlockBits($data)
  $H = $bmp.Height; $W = $bmp.Width
  $rowHas = New-Object bool[] $H
  for ($y = 0; $y -lt $H; $y++) {
    $row = $y * $data.Stride
    for ($x = 0; $x -lt $W; $x++) {
      $i = $row + $x * 4
      if ($bytes[$i] -lt 235 -or $bytes[$i + 1] -lt 235 -or $bytes[$i + 2] -lt 235) { $rowHas[$y] = $true; break }
    }
  }
  # דילוג על פסים דקים מבודדים בקצוות (שאריות של קווי הטבלה)
  $top = 0; $bot = $H - 1
  for ($pass = 0; $pass -lt 3; $pass++) {
    while ($top -lt $H -and -not $rowHas[$top]) { $top++ }
    $e = $top; while ($e -lt $H -and $rowHas[$e]) { $e++ }
    $g = $e; while ($g -lt $H -and -not $rowHas[$g]) { $g++ }
    if (($e - $top) -le 8 -and ($g - $e) -ge 1 -and $g -lt $H) { $top = $g } else { break }
  }
  for ($pass = 0; $pass -lt 3; $pass++) {
    while ($bot -ge 0 -and -not $rowHas[$bot]) { $bot-- }
    $e = $bot; while ($e -ge 0 -and $rowHas[$e]) { $e-- }
    $g = $e; while ($g -ge 0 -and -not $rowHas[$g]) { $g-- }
    if (($bot - $e) -le 8 -and ($e - $g) -ge 1 -and $g -ge 0) { $bot = $g } else { break }
  }
  if ($top -gt $bot) { return $rect }
  $minX = $W; $maxX = -1; $minY = $top; $maxY = $bot
  for ($y = $top; $y -le $bot; $y++) {
    $row = $y * $data.Stride
    for ($x = 0; $x -lt $W; $x++) {
      $i = $row + $x * 4
      if ($bytes[$i] -lt 235 -or $bytes[$i + 1] -lt 235 -or $bytes[$i + 2] -lt 235) { if ($x -lt $minX) { $minX = $x }; if ($x -gt $maxX) { $maxX = $x } }
    }
  }
  if ($maxX -lt 0) { return $rect }
  $pad = 3
  $minX = [Math]::Max(0, $minX - $pad); $minY = [Math]::Max(0, $minY - $pad)
  $maxX = [Math]::Min($bmp.Width - 1, $maxX + $pad); $maxY = [Math]::Min($bmp.Height - 1, $maxY + $pad)
  return New-Object System.Drawing.Rectangle $minX, $minY, ($maxX - $minX + 1), ($maxY - $minY + 1)
}

$byPage = $list | Group-Object page
$count = 0
foreach ($g in $byPage) {
  $bmp = Get-PageBitmap ([int]$g.Name)
  foreach ($j in $g.Group) {
    $scale = $bmp.Width / [double]$j.pageW
    $pad = 0
    $x = [Math]::Max(0, [int][Math]::Floor(($j.x0 - $pad) * $scale))
    $y = [Math]::Max(0, [int][Math]::Floor(($j.pageH - $j.y1 - $pad) * $scale))
    $w = [Math]::Min($bmp.Width - $x, [int][Math]::Ceiling(($j.x1 - $j.x0 + 2 * $pad) * $scale))
    $h = [Math]::Min($bmp.Height - $y, [int][Math]::Ceiling(($j.y1 - $j.y0 + 2 * $pad) * $scale))
    $crop = $bmp.Clone((New-Object System.Drawing.Rectangle $x, $y, $w, $h), [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $t = Get-TrimRect $crop
    $final = $crop.Clone($t, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
    $jpgCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
    $ep = New-Object System.Drawing.Imaging.EncoderParameters 1
    $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]92)
    $final.Save((Join-Path $OutDir $j.file), $jpgCodec, $ep)
    $final.Dispose(); $crop.Dispose(); $count++
  }
  $bmp.Dispose()
}
"cropped $count"
