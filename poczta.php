<?php
// Wysyłka maili Pixigo (logowanie, potwierdzenia, powiadomienia) przez pocztę hostingu cyber_Folks.
// Serwer Pixigo (netcup) ma zablokowane porty pocztowe, więc przekazuje gotową wiadomość tutaj przez HTTPS.
// Nadawca jest stały: konto@pixigo.pl (SPF i DKIM domeny pixigo.pl wskazują na cyber_Folks).
// Dostęp: nagłówek X-Token (ten sam co w pobierz.php; w repozytorium tylko skrót SHA-256).
// Zabezpieczenia: jeden odbiorca, limit wiadomości na godzinę i na dobę, limity długości.
header('Content-Type: application/json; charset=utf-8');
const SKROT = 'f416eb2d0a0c6e7bb0d83f3a9ac59cb425c7e1d759708ffa005c273fabc06346';
const NADAWCA = 'konto@pixigo.pl';
const NAZWA = 'Pixigo';
const NA_GODZINE = 150, NA_DOBE = 800;

function koniec($kod, $tresc) { http_response_code($kod); echo json_encode($tresc, JSON_UNESCAPED_UNICODE); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') koniec(405, ['error' => 'tylko POST']);
if (!hash_equals(SKROT, hash('sha256', $_SERVER['HTTP_X_TOKEN'] ?? ''))) koniec(403, ['error' => 'brak dostępu']);

$d = json_decode(file_get_contents('php://input', false, null, 0, 400000), true);
$do = trim($d['do'] ?? '');
$temat = trim(str_replace(["\r", "\n"], ' ', $d['temat'] ?? ''));
$tekst = (string)($d['tekst'] ?? '');
$html = (string)($d['html'] ?? '');
if (!filter_var($do, FILTER_VALIDATE_EMAIL) || preg_match('/[\r\n,;]/', $do)) koniec(400, ['error' => 'zły adres odbiorcy']);
if ($temat === '' || mb_strlen($temat) > 200) koniec(400, ['error' => 'zły temat']);
if ($tekst === '' || strlen($tekst) > 100000 || strlen($html) > 200000) koniec(400, ['error' => 'zła treść']);

// limit wysyłek (plik poza katalogiem strony)
$plik = sys_get_temp_dir() . '/pixigo-poczta-' . md5(__DIR__) . '.json';
$f = fopen($plik, 'c+'); flock($f, LOCK_EX);
$log = json_decode(stream_get_contents($f) ?: '[]', true) ?: [];
$teraz = time();
$log = array_values(array_filter($log, fn($t) => $t > $teraz - 86400));
$godz = count(array_filter($log, fn($t) => $t > $teraz - 3600));
if ($godz >= NA_GODZINE || count($log) >= NA_DOBE) { flock($f, LOCK_UN); fclose($f); koniec(429, ['error' => 'limit wysyłek']); }
$log[] = $teraz;
ftruncate($f, 0); rewind($f); fwrite($f, json_encode($log)); flock($f, LOCK_UN); fclose($f);

$granica = 'px' . bin2hex(random_bytes(12));
$naglowki = implode("\r\n", [
  'From: ' . mb_encode_mimeheader(NAZWA, 'UTF-8') . ' <' . NADAWCA . '>',
  'Reply-To: ' . NADAWCA,
  'MIME-Version: 1.0',
  'Message-ID: <' . bin2hex(random_bytes(16)) . '@pixigo.pl>',
  'Date: ' . date('r'),
  'Auto-Submitted: auto-generated',
  $html !== '' ? "Content-Type: multipart/alternative; boundary=\"$granica\"" : 'Content-Type: text/plain; charset=UTF-8',
  'Content-Transfer-Encoding: ' . ($html !== '' ? '7bit' : 'base64'),
]);
if ($html !== '') {
  $tresc = "--$granica\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($tekst))
    . "--$granica\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($html))
    . "--$granica--\r\n";
} else {
  $tresc = chunk_split(base64_encode($tekst));
}
$ok = mail($do, mb_encode_mimeheader($temat, 'UTF-8'), $tresc, $naglowki, '-f' . NADAWCA);
koniec($ok ? 200 : 502, $ok ? ['ok' => true] : ['error' => 'serwer poczty odrzucił wiadomość']);
