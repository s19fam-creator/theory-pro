# Theory Pro – "טביעת אצבע" חזותית לתמונות: חיתוך שוליים בהירים, הקטנה ל-16x16 והחזרת וקטור RGB (JSON)
# שימוש: powershell -File image-fingerprints.ps1 -Out <out.json> -Dirs "<dir1>;<dir2>"
param([string]$Out, [string]$Dirs, [int]$Size = 16)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$result = [ordered]@{}
foreach ($d in ($Dirs -split ";")) {
  foreach ($f in Get-ChildItem $d -File | Where-Object { $_.Extension -match '\.(jpe?g|png|gif)$' }) {
    $img = [System.Drawing.Bitmap]::FromFile($f.FullName)
    try {
      $W = $img.Width; $H = $img.Height
      $small = New-Object System.Drawing.Bitmap $img, ([Math]::Max(1, [int]($W / 2))), ([Math]::Max(1, [int]($H / 2)))
      $minX = $small.Width; $minY = $small.Height; $maxX = -1; $maxY = -1
      for ($y = 0; $y -lt $small.Height; $y++) { for ($x = 0; $x -lt $small.Width; $x++) {
        $c = $small.GetPixel($x, $y)
        if ($c.R -lt 225 -or $c.G -lt 225 -or $c.B -lt 225) { if ($x -lt $minX) { $minX = $x }; if ($x -gt $maxX) { $maxX = $x }; if ($y -lt $minY) { $minY = $y }; if ($y -gt $maxY) { $maxY = $y } }
      } }
      if ($maxX -lt 0) { $minX = 0; $minY = 0; $maxX = $small.Width - 1; $maxY = $small.Height - 1 }
      $rect = New-Object System.Drawing.Rectangle ($minX * 2), ($minY * 2), (($maxX - $minX + 1) * 2), (($maxY - $minY + 1) * 2)
      $rect.Intersect((New-Object System.Drawing.Rectangle 0, 0, $W, $H))
      $thumb = New-Object System.Drawing.Bitmap $Size, $Size
      $g = [System.Drawing.Graphics]::FromImage($thumb)
      $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $g.DrawImage($img, (New-Object System.Drawing.Rectangle 0, 0, $Size, $Size), $rect, [System.Drawing.GraphicsUnit]::Pixel)
      $g.Dispose()
      $v = New-Object System.Collections.Generic.List[int]
      for ($y = 0; $y -lt $Size; $y++) { for ($x = 0; $x -lt $Size; $x++) { $c = $thumb.GetPixel($x, $y); $v.Add($c.R); $v.Add($c.G); $v.Add($c.B) } }
      $result[$f.Name] = @{ v = $v.ToArray(); aspect = [Math]::Round($rect.Width / [double]$rect.Height, 3) }
      $thumb.Dispose(); $small.Dispose()
    } finally { $img.Dispose() }
  }
}
$result | ConvertTo-Json -Depth 4 -Compress | Set-Content -Encoding UTF8 $Out
"fingerprints $($result.Count)"
