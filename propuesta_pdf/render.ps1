$p = (Resolve-Path propuesta_pdf).Path
$c = "C:\Program Files\Google\Chrome\Application\chrome.exe"
foreach ($v in 'A','B') {
  $u = "file:///$($p -replace '\\','/')/propuesta_v3$v.html"
  $o = "$p\Propuesta_ICDE_v3_Logo$v.pdf"
  Remove-Item $o -ErrorAction SilentlyContinue
  $a = Start-Process $c -ArgumentList "--headless=new","--disable-gpu","--no-sandbox","--no-pdf-header-footer","--user-data-dir=$p\chrome_profile","--print-to-pdf=$o",$u -PassThru
  $a.WaitForExit(30000) | Out-Null; if (-not $a.HasExited) { $a.Kill() }
  $b = Start-Process $c -ArgumentList "--headless=new","--disable-gpu","--no-sandbox","--hide-scrollbars","--user-data-dir=$p\chrome_profile","--window-size=720,1300","--screenshot=$p\shot$v.png",$u -PassThru
  $b.WaitForExit(30000) | Out-Null; if (-not $b.HasExited) { $b.Kill() }
}
Get-Item "$p\Propuesta_ICDE_v3_*.pdf" | Select Name,Length
