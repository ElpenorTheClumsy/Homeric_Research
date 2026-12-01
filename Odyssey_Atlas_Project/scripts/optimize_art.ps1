<#
.SYNOPSIS
  Batch-resizes artwork images in Odyssey_Atlas_Project/Art/ in place to web-friendly
  dimensions (max 1400px on the long edge, 83% JPEG quality) for fast web loading and
  a lightweight GitHub repository.
#>
[CmdletBinding()]
param(
    [int]$MaxEdge = 1400,
    [long]$JpegQuality = 83
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$ArtRoot = Join-Path $ProjectRoot "Art"
if (-not (Test-Path $ArtRoot)) { throw "Art directory not found at $ArtRoot" }

$jpgCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() |
    Where-Object { $_.MimeType -eq "image/jpeg" } |
    Select-Object -First 1
$encParams = New-Object System.Drawing.Imaging.EncoderParameters 1
$encParams.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), $JpegQuality

$files = Get-ChildItem $ArtRoot -Recurse -File
$beforeSum = ($files | Measure-Object Length -Sum).Sum
$resized = 0
$skipped = 0
$errors = @()

foreach ($f in $files) {
    $ext = $f.Extension.ToLower()
    if ($ext -notin @(".jpg", ".jpeg", ".png")) {
        $skipped++
        continue
    }
    try {
        $bytes = [System.IO.File]::ReadAllBytes($f.FullName)
        $ms = New-Object System.IO.MemoryStream (,$bytes)
        $img = [System.Drawing.Image]::FromStream($ms)
        $w = $img.Width
        $h = $img.Height
        $needsResize = ($w -gt $MaxEdge -or $h -gt $MaxEdge -or $f.Length -gt 350KB)
        if (-not $needsResize) {
            $img.Dispose()
            $ms.Dispose()
            $skipped++
            continue
        }

        $scale = [Math]::Min(1.0, [Math]::Min($MaxEdge / [double]$w, $MaxEdge / [double]$h))
        $nw = [Math]::Max(1, [int][Math]::Round($w * $scale))
        $nh = [Math]::Max(1, [int][Math]::Round($h * $scale))

        $bmp = New-Object System.Drawing.Bitmap $nw, $nh, ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
        $g.InterpolationMode  = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.SmoothingMode      = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
        $g.PixelOffsetMode    = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $g.DrawImage($img, 0, 0, $nw, $nh)
        $g.Dispose()
        $img.Dispose()
        $ms.Dispose()

        $outMs = New-Object System.IO.MemoryStream
        $bmp.Save($outMs, $jpgCodec, $encParams)
        $outBytes = $outMs.ToArray()
        $outMs.Dispose()
        $bmp.Dispose()

        if ($outBytes.Length -lt $f.Length) {
            [System.IO.File]::WriteAllBytes($f.FullName, $outBytes)
            $resized++
        } else {
            $skipped++
        }
    } catch {
        $errors += "$($f.Name): $($_.Exception.Message)"
    }
}

$afterFiles = Get-ChildItem $ArtRoot -Recurse -File
$afterSum = ($afterFiles | Measure-Object Length -Sum).Sum
Write-Output ("Before: {0:N2} MB -> After: {1:N2} MB | Resized: {2}, Skipped: {3}, Errors: {4}" -f ($beforeSum / 1MB), ($afterSum / 1MB), $resized, $skipped, $errors.Count)
if ($errors.Count -gt 0) {
    $errors | ForEach-Object { Write-Output "ERR: $_" }
}
