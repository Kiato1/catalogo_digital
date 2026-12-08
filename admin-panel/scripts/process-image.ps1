param(
  [Parameter(Mandatory = $true)][string]$InputPath,
  [Parameter(Mandatory = $true)][string]$OutputPath
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$img = $null
try {
  $img = [System.Drawing.Image]::FromFile($InputPath)

  # Aplicar rotación EXIF (Tag 0x0112 = 274) si existe
  $orientationId = 274
  if ($img.PropertyIdList -contains $orientationId) {
    $prop = $img.GetPropertyItem($orientationId)
    if ($prop -and $prop.Value -and $prop.Value.Length -ge 2) {
      $orient = [BitConverter]::ToUInt16($prop.Value, 0)
      switch ($orient) {
        2 { $img.RotateFlip([System.Drawing.RotateFlipType]::RotateNoneFlipX) }
        3 { $img.RotateFlip([System.Drawing.RotateFlipType]::Rotate180FlipNone) }
        4 { $img.RotateFlip([System.Drawing.RotateFlipType]::Rotate180FlipX) }
        5 { $img.RotateFlip([System.Drawing.RotateFlipType]::Rotate90FlipX) }
        6 { $img.RotateFlip([System.Drawing.RotateFlipType]::Rotate90FlipNone) }
        7 { $img.RotateFlip([System.Drawing.RotateFlipType]::Rotate270FlipX) }
        8 { $img.RotateFlip([System.Drawing.RotateFlipType]::Rotate270FlipNone) }
      }
    }
  }

  $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() |
    Where-Object { $_.MimeType -eq 'image/jpeg' } |
    Select-Object -First 1

  $bgColor = [System.Drawing.Color]::FromArgb(236, 233, 225) # #ECE9E1
  $maxBytes = 240 * 1024
  $dimensions = @(800, 640, 512)
  $qualities = @(85, 75, 65, 55)
  $saved = $false

  foreach ($maxDim in $dimensions) {
    $scale = [Math]::Min([double]$maxDim / $img.Width, [double]$maxDim / $img.Height)
    if ($scale -gt 1.0) { $scale = 1.0 }
    $targetW = [Math]::Max(1, [int][Math]::Round($img.Width * $scale))
    $targetH = [Math]::Max(1, [int][Math]::Round($img.Height * $scale))

    $bmp = $null
    $g = $null
    try {
      $bmp = New-Object System.Drawing.Bitmap $targetW, $targetH
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      $g.Clear($bgColor)
      $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
      $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
      $g.DrawImage($img, 0, 0, $targetW, $targetH)
      $g.Dispose()
      $g = $null

      foreach ($q in $qualities) {
        $ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
        $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter(
          [System.Drawing.Imaging.Encoder]::Quality,
          [long]$q
        )
        $bmp.Save($OutputPath, $codec, $ep)
        $ep.Dispose()

        if ((Get-Item $OutputPath).Length -le $maxBytes) {
          $saved = $true
          break
        }
      }
    }
    finally {
      if ($g) { $g.Dispose() }
      if ($bmp) { $bmp.Dispose() }
    }

    if ($saved) { break }
  }

  if (-not $saved) {
    throw "No se pudo comprimir la imagen por debajo de 240 KB."
  }
}
finally {
  if ($img) { $img.Dispose() }
}
