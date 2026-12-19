param([string]$name = "propuesta_v4", [string]$out = "Propuesta_ICDE_Venta_Administracion_v4.pdf")
$p = (Resolve-Path propuesta_pdf).Path
$c = "C:\Program Files\Google\Chrome\Application\chrome.exe"
$u = "file:///$($p -replace '\\','/')/$name.html"
$o = "$p\$out"
Remove-Item $o -ErrorAction SilentlyContinue
$a = Start-Process $c -ArgumentList "--headless=new","--disable-gpu","--no-sandbox","--no-pdf-header-footer","--user-data-dir=$p\chrome_profile","--print-to-pdf=$o",$u -PassThru
$a.WaitForExit(30000) | Out-Null; if (-not $a.HasExited) { $a.Kill() }
$b = Start-Process $c -ArgumentList "--headless=new","--disable-gpu","--no-sandbox","--hide-scrollbars","--user-data-dir=$p\chrome_profile","--window-size=720,1300","--screenshot=$p\shot_cover.png",$u -PassThru
$b.WaitForExit(30000) | Out-Null; if (-not $b.HasExited) { $b.Kill() }
Get-Item $o | Select Name,Length
