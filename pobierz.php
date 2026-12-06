<?php
// Pośrednik Pixigo w Polsce: część publicznych serwisów miast (Gdańsk, ZGKiKM Wrocław) odpowiada tylko na połączenia z Polski.
// Serwer Pixigo (Niemcy) pobiera przez ten skrypt wyłącznie dane z listy hostów poniżej.
// Dostęp: nagłówek X-Token zgodny z plikiem proxy.token w katalogu kopie-pixigo (poza public_html, nie w repozytorium).
$HOSTY = ['geogdansk.pl', 'zgkikm.wroc.pl', 'iwms.zgkikm.wroc.pl', 'mapa.gdansk.gda.pl', 'bip.gdansk.pl'];

$plik = null;
foreach ([getenv('HOME'), '/home/fggpltqmoe', dirname($_SERVER['DOCUMENT_ROOT'] ?? '', 3)] as $h) {
  if ($h && is_readable("$h/kopie-pixigo/proxy.token")) { $plik = "$h/kopie-pixigo/proxy.token"; break; }
}
$token = $plik ? trim(file_get_contents($plik)) : '';
$podany = $_SERVER['HTTP_X_TOKEN'] ?? '';
if (strlen($token) < 32 || !hash_equals($token, $podany)) { http_response_code(403); exit('brak dostępu'); }

$u = $_GET['u'] ?? '';
$p = parse_url($u);
if (!$p || ($p['scheme'] ?? '') !== 'https' || !in_array(strtolower($p['host'] ?? ''), $HOSTY, true)) { http_response_code(400); exit('niedozwolony adres'); }

set_time_limit(900);
$ch = curl_init($u);
curl_setopt_array($ch, [CURLOPT_FOLLOWLOCATION => false, CURLOPT_CONNECTTIMEOUT => 30, CURLOPT_TIMEOUT => 850,
  CURLOPT_USERAGENT => 'Pixigo/1.0 (+https://pixigo.pl)', CURLOPT_HEADERFUNCTION => function ($c, $h) {
    if (preg_match('/^(content-type|content-disposition|content-length):/i', $h)) header(trim($h));
    elseif (preg_match('#^HTTP/\S+\s+(\d+)#', $h, $m)) http_response_code((int)$m[1]);
    return strlen($h);
  }, CURLOPT_WRITEFUNCTION => function ($c, $d) { echo $d; flush(); return strlen($d); }]);
if (!curl_exec($ch)) { http_response_code(502); echo 'błąd pobierania: ' . curl_error($ch); }
curl_close($ch);
