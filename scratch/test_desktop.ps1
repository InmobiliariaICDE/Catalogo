$root = (Get-Location).Path
$c = "C:\Program Files\Google\Chrome\Application\chrome.exe"
$src = Get-Content "$root\index.html" -Raw -Encoding UTF8
$jsGif = "<script>setTimeout(function(){var g=document.querySelector('.gif-container');g.querySelector('.menu').classList.add('active');g.classList.add('open-panel1','open-panel2');},4000);</script></body>"
$jsFix = "<script>setTimeout(function(){document.querySelector('.gif-container').style.display='none';var f=document.querySelector('.fixed-header');f.classList.add('active','open-panel1','open-panel2');f.querySelector('.menu').classList.add('active');},4000);</script></body>"
[IO.File]::WriteAllText("$root\_t_gif.html", $src.Replace('</body>', $jsGif), [Text.Encoding]::UTF8)
[IO.File]::WriteAllText("$root\_t_fix.html", $src.Replace('</body>', $jsFix), [Text.Encoding]::UTF8)
foreach ($t in @(@('gif',956,651),@('gif',1440,800),@('fix',1440,800),@('fix',956,651))) {
  $n=$t[0]; $w=$t[1]; $h=$t[2]
  $out = "$root\scratch\desk_${n}_$w.png"
  $b = Start-Process $c -ArgumentList "--headless=new","--disable-gpu","--no-sandbox","--hide-scrollbars","--user-data-dir=$root\scratch\chrome_d","--window-size=$w,$h","--virtual-time-budget=22000","--screenshot=$out","file:///$($root -replace '\\','/')/_t_$n.html" -PassThru
  $b.WaitForExit(60000) | Out-Null; if (-not $b.HasExited) { $b.Kill() }
}
Remove-Item "$root\_t_gif.html","$root\_t_fix.html" -ErrorAction SilentlyContinue
Get-ChildItem "$root\scratch\desk_*.png" | Select Name,Length

