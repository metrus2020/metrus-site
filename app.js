{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const zl = n => n == null ? '–' : Math.round(n).toLocaleString('pl-PL').replace(/ /g, ' ');
const zlk = n => n == null ? '–' : n >= 1e6 ? (n / 1e6).toLocaleString('pl-PL', {maximumFractionDigits: 2}) + ' mln zł' : zl(n) + ' zł';
const pct = x => (x > 0 ? '+' : '') + x.toFixed(1).replace('.', ',') + '%';
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pok = n => { n = Math.round(n); const d = n % 10, h = n % 100; return n + (n === 1 ? ' pokój' : d >= 2 && d <= 4 && (h < 12 || h > 14) ? ' pokoje' : ' pokoi'); };
const fmtD = d => d ? d.split('-').reverse().join('.') : '–';
const slug = s => s.replace(/ł/g, 'l').replace(/Ł/g, 'L').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const norm = s => String(s).replace(/ł/g, 'l').replace(/Ł/g, 'l').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const MKT = {P: 'od dewelopera', W: 'z drugiej ręki', '?': 'rynek nieznany'};
const PARTY = {F: 'osoba prywatna', P: 'firma', G: 'gmina', S: 'Skarb Państwa', I: 'inny'};
const RAMP = ['#0d7680', '#4f9f93', '#b5b48c', '#e3a066', '#cf5a4e', '#990f3d'];
const GREY = '#9a8f89', CORAL = '#ff6b4a', INK = '#16213e';
const STEPS = {
  flat: [[8000, '<8 tys. zł/m²'], [10000, '8–10 tys.'], [12000, '10–12 tys.'], [14000, '12–14 tys.'], [17000, '14–17 tys.'], [1e9, '>17 tys. zł/m²']],
  house: [[700000, '<0,7 mln zł'], [900000, '0,7–0,9 mln'], [1100000, '0,9–1,1 mln'], [1400000, '1,1–1,4 mln'], [1800000, '1,4–1,8 mln'], [1e12, '>1,8 mln zł']],
  plot: [[250, '<250 zł/m²'], [400, '250–400'], [550, '400–550'], [700, '550–700'], [900, '700–900'], [1e9, '>900 zł/m²']],
};
const colorFor = (v, k) => { if (v == null) return GREY; const st = STEPS[k]; for (let i = 0; i < st.length; i++) if (v < st[i][0]) return RAMP[i]; return RAMP[5]; };
const mobile = () => innerWidth < 900;
const dist = (la1, lo1, la2, lo2) => { const dx = (lo2 - lo1) * Math.cos(la1 * Math.PI / 180) * 111320, dy = (la2 - la1) * 110540; return Math.hypot(dx, dy); };
const DEF = {time: '24', mkt: ''};

let META, FLATS, HOUSES, PLOTS, FLIPS, map, CUR = {type: 'FeatureCollection', features: []};
let state = {kinds: new Set(['flat']), time: '24', mkt: ''}, mode = 'list', selId = null, radius = 500, IDX = null;
const chunkCache = {};
let lastDate = '2026-12-01', ready = false;
const cutoffFor = t => { if (t === 'all') return '0000'; const d = new Date(lastDate); d.setMonth(d.getMonth() - (+t)); return d.toISOString().slice(0, 7); };
const cutoff = () => cutoffFor(state.time);
const periodLabel = t => ({12: 'ostatnie 12 miesięcy', 24: 'ostatnie 2 lata', all: 'od 2022'})[t];

// pewność wyniku: im więcej typowych sprzedaży, tym pewniej
function conf(n) {
  const l = n >= 20 ? 3 : n >= 8 ? 2 : n >= 1 ? 1 : 0;
  const t = ['brak danych', 'niska pewność', 'średnia pewność', 'wysoka pewność'][l];
  return `<span class="conf" title="Na podstawie ${n} typowych sprzedaży. Wysoka: 20 i więcej, średnia: 8–19, niska: mniej niż 8."><i>${[1, 2, 3].map(i => `<b class="${i <= l ? 'on' : ''}"></b>`).join('')}</i>${t} · ${zl(n)} sprzedaży</span>`;
}

function headline() {
  const o = META.overall, ch = o.med12 && o.medPrev ? (o.med12 / o.medPrev - 1) * 100 : null;
  $('#headline').innerHTML = `Mieszkania, Poznań i okolice: <b>${zl(o.med12)} zł/m²</b> · <span class="${ch > 0 ? 'up' : ''}">${pct(ch ?? 0)} r/r</span><br><span style="font-weight:400;font-size:13px">mediana z ${zl(o.n12)} sprzedaży w 12 mies., ceny z aktów notarialnych</span>`;
}

function flatFeature(b) {
  const c = cutoff();
  const tx = b[6].filter(t => t[0] >= c && (!state.mkt || t[2] === state.mkt));
  if (!tx.length) return null;
  const m = median(tx.filter(t => t[1]).map(t => t[1]));
  return {type: 'Feature', geometry: {type: 'Point', coordinates: [b[2], b[1]]},
    properties: {id: b[0], c: colorFor(m, 'flat'), r: Math.min(4 + Math.sqrt(tx.length) * 1.5, 16), m: m || 0, n: tx.length,
      t: (b[4] ? b[4] + ' ' + b[5] : 'budynek bez adresu') + ', ' + FLATS.towns[b[3]]}};
}

async function loadKind(k) {
  if (k === 'house' && !HOUSES) HOUSES = await (await fetch('/data/houses.json')).json();
  if (k === 'plot' && !PLOTS) PLOTS = await (await fetch('/data/plots.json')).json();
}

const KN = {flat: 'Mieszkania', house: 'Domy', plot: 'Działki'};
const ORDER = ['flat', 'house', 'plot'];
const kinds = (st = state) => ORDER.filter(k => st.kinds.has(k));
const fmtV = (k, v) => v ? (k === 'house' ? zlk(v) : zl(v) + ' zł/m²') : '–';

function features(st = state) {
  const c = cutoffFor(st.time), out = [];
  for (const k of kinds(st)) {
    if (k === 'flat') { const s0 = state; state = st; for (const b of FLATS.b) { const f = flatFeature(b); if (f) { f.properties.k = 'flat'; out.push(f); } } state = s0; }
    else if (k === 'house') {
      HOUSES.forEach((h, i) => { if (h[0].slice(0, 7) < c || (st.mkt && h[5] !== st.mkt)) return;
        out.push({type: 'Feature', geometry: {type: 'Point', coordinates: [h[12], h[11]]}, properties: {k, id: 'h' + i, c: h[7] || !h[14] ? GREY : colorFor(h[1], 'house'), r: 6.5, m: h[1], n: 1, d: h[0], t: (h[9] ? h[9] + ' ' + h[10] : 'dom') + ', ' + h[8]}}); });
    } else {
      PLOTS.forEach((p, i) => { if (p[0].slice(0, 7) < c || (st.mkt && p[5] !== st.mkt)) return;
        const typ = p[14];
        out.push({type: 'Feature', geometry: {type: 'Point', coordinates: [p[12], p[11]]}, properties: {k, id: 'p' + i, c: typ ? colorFor(p[13], 'plot') : GREY, r: typ ? 6 : 4, m: typ ? p[13] : 0, n: 1, d: p[0], t: 'dz. ' + (p[10] || '').split(',')[0] + ', ' + p[8]}}); });
    }
  }
  return {type: 'FeatureCollection', features: out};
}

const MARK = {flat: `<svg width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="5.5" fill="#b5b48c" stroke="#1b1a19" stroke-width="1.2"/></svg>`,
  house: `<svg width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="5" fill="#b5b48c" stroke="#1b1a19" stroke-width=".6"/><circle cx="7" cy="7" r="5" fill="none" stroke="#fff" stroke-width="1.8"/><circle cx="7" cy="7" r="6.4" fill="none" stroke="#1b1a19" stroke-width=".6"/></svg>`,
  plot: `<svg width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="5" fill="none" stroke="#b5b48c" stroke-width="2.6"/></svg>`};
function legend() {
  const ks = kinds(), el = $('#legend'), min = el.classList.contains('min') || (!el.dataset.init && mobile());
  el.dataset.init = 1;
  const one = ks.length === 1, k0 = ks[0];
  const title = min ? 'Legenda' : one ? (k0 === 'flat' ? 'Mediana zł/m² w budynku' : k0 === 'house' ? 'Cena domu z działką' : 'Cena działki za m²') : 'Kolor: od najtańszych do najdroższych';
  let body;
  if (one) body = STEPS[k0].map((s, i) => `<span><i style="background:${RAMP[i]}"></i>${esc(s[1])}</span>`).join('');
  else body = `<span style="gap:2px">${RAMP.map(c => `<i style="background:${c};border-radius:2px;width:22px;height:9px"></i>`).join('')}</span>` +
    ks.map(k => `<span class="foot" style="margin:0">${KN[k]}: ${esc(STEPS[k][0][1])} … ${esc(STEPS[k][5][1])}</span>`).join('') +
    ks.map(k => `<span style="margin-top:2px">${MARK[k]}${KN[k]}</span>`).join('');
  el.innerHTML = `<div class="t"><span>${title}</span><button type="button" id="lgt">${min ? 'pokaż' : 'ukryj'}</button></div><div class="body">` + body +
    `<span><i style="background:${GREY}"></i>brak typowej ceny${ks.includes('plot') ? ', drogi, udziały' : ''}</span>` +
    (ks.includes('flat') ? '<span class="foot">Większe kółko mieszkań = więcej sprzedaży</span>' : '') + '</div>';
  el.classList.toggle('min', min);
  $('#lgt').onclick = () => { el.classList.toggle('min'); legend(); };
}

function chips() {
  const c = [];
  if (state.time !== DEF.time) c.push(['time', periodLabel(state.time)]);
  if (state.mkt) c.push(['mkt', state.mkt === 'P' ? 'Od dewelopera' : 'Z drugiej ręki']);
  $('#chips').innerHTML = c.map(([k, l]) => `<span class="chipx">${esc(l)}<button type="button" data-k="${k}" aria-label="Usuń filtr ${esc(l)}">×</button></span>`).join('');
  $('#fbtn').innerHTML = 'Filtry' + (c.length ? ` <b>${c.length}</b>` : '');
  $('#chips').querySelectorAll('button').forEach(b => b.onclick = () => { state[b.dataset.k] = DEF[b.dataset.k]; syncControls(); redraw(); });
}
function syncControls() { $('#selTime').value = state.time; $('#selMkt').value = state.mkt; $('#selTime2').value = state.time; $('#selMkt2').value = state.mkt; }
function syncKinds() { document.querySelectorAll('#segKind button').forEach(x => x.setAttribute('aria-pressed', state.kinds.has(x.dataset.v))); }

async function redraw() {
  for (const k of kinds()) await loadKind(k);
  CUR = features();
  map?.getSource('pts')?.setData(CUR);
  legend(); chips();
  if (mode === 'list') listView();
}

// ---------- panel: lista w widoku ----------
function inView() {
  const b = map.getBounds();
  return CUR.features.filter(f => { const [x, y] = f.geometry.coordinates; return x >= b.getWest() && x <= b.getEast() && y >= b.getSouth() && y <= b.getNorth(); });
}

function listView() {
  mode = 'list'; selId = null; setSel(null); setRing(null);
  if (!ready) return;
  const v = inView(), ks = kinds(), one = ks.length === 1, lim = one ? 60 : 25;
  let html = installCard() + recentHtml() + `<div class="pmeta" style="margin-top:10px">W widocznym obszarze · ${periodLabel(state.time)}</div>`;
  for (const k of ks) {
    const vk = v.filter(f => f.properties.k === k);
    let m, n;
    if (k === 'flat') {
      const c = cutoff(), ppm = [], ids = new Set(vk.map(f => f.properties.id));
      for (const b of FLATS.b) if (ids.has(b[0])) for (const t of b[6]) if (t[0] >= c && t[1] && (!state.mkt || t[2] === state.mkt)) ppm.push(t[1]);
      m = median(ppm); n = ppm.length;
    } else { const vals = vk.map(f => f.properties.m).filter(Boolean); m = median(vals); n = vals.length; }
    const lbl = k === 'flat' ? 'mediana zł/m² mieszkań' : k === 'house' ? 'mediana ceny domu z działką' : 'mediana ceny ziemi za m², bez dróg i udziałów';
    html += one ? `<div class="big">${m ? fmtV(k, m) : 'brak sprzedaży'}</div><div class="pmeta">${lbl}</div>${conf(n)}`
      : `<div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-top:8px"><b style="font-size:16px">${KN[k]}</b><b style="font-size:21px;white-space:nowrap">${m ? fmtV(k, m) : '–'}</b></div><div class="pmeta" style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><span>${lbl}</span>${conf(n)}</div>`;
  }
  for (const k of ks) {
    const vk = v.filter(f => f.properties.k === k);
    if (!vk.length) continue;
    const items = (k === 'flat' ? vk.sort((a, b) => b.properties.n - a.properties.n) : vk.sort((a, b) => (b.properties.d > a.properties.d ? 1 : -1))).slice(0, lim).map(f => {
      const p = f.properties, [s0, ...r] = p.t.split(', ');
      return `<li tabindex="0" data-id="${p.id}"><i style="${k === 'plot' ? `border:3px solid ${p.c};box-sizing:border-box` : `background:${p.c}`}"></i><span class="a">${esc(s0)}<small>${esc(r.join(', '))}${k === 'flat' ? '' : ' · ' + fmtD(p.d)}</small></span><span class="v">${fmtV(k, p.m)}${k === 'flat' ? `<small>${p.n} sprzedaży</small>` : ''}</span></li>`; }).join('');
    html += `<h3>${k === 'flat' ? `Budynki z mieszkaniami (${vk.length}${vk.length > lim ? `, pokazuję ${lim} z największą liczbą sprzedaży` : ''})` : `${k === 'house' ? 'Domy' : 'Działki'}: najnowsze sprzedaże (${vk.length})`}</h3><ul class="bl">${items}</ul>`;
  }
  if (!v.length) html += '<p class="hint">Przesuń lub oddal mapę, żeby zobaczyć sprzedaże.</p>';
  $('#panel').innerHTML = html +
    `<p class="src">Ceny z Rejestru Cen Nieruchomości (GUGiK), czyli z aktów notarialnych, dane do ${fmtD(META.overall.last)}. Podkład mapy © OpenStreetMap, OpenFreeMap. Metrus nie publikuje danych osobowych. To analiza porównawcza, nie operat szacunkowy. <a href="/o-danych.html">Skąd są dane</a><br>© 2026 metrus.pl · MARCIN SZTABA „ARTEMIS CREATIVE”, NIP 7792282910 · <a href="/regulamin.html">Regulamin</a> · <a href="/prywatnosc.html">Prywatność</a> · <a href="mailto:admin@metrus.pl">Kontakt</a></p>`;
  wireInstall(); $('#panel').querySelectorAll('.rec').forEach(x => x.onclick = () => openRecent(x.dataset.id));
  $('#panel').querySelectorAll('ul.bl li').forEach(li => {
    li.onclick = () => openId(li.dataset.id, true);
    li.onkeydown = e => { if (e.key === 'Enter') openId(li.dataset.id, true); };
    li.onmouseenter = () => setHover(li.dataset.id); li.onmouseleave = () => setHover(null);
  });
}

// ---------- ostatnio oglądane i instalacja aplikacji ----------
const LS = {get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }};
function remember(id, t) { const r = (LS.get('metrus.recent') || []).filter(x => x.id !== id); r.unshift({id, t}); LS.set('metrus.recent', r.slice(0, 8)); }
async function openRecent(id) { const k = id[0] === 'b' ? 'flat' : id[0] === 'h' ? 'house' : 'plot'; if (!state.kinds.has(k)) { state.kinds.add(k); syncKinds(); await redraw(); } await loadKind(k); openId(id, true); }
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (mode === 'list' && ready) listView(); });
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent);
function installCard() {
  if (standalone() || LS.get('metrus.noinstall') || !mobile()) return '';
  return `<div id="inst" style="display:flex;gap:12px;align-items:center;background:color-mix(in srgb,var(--coral) 12%,var(--paper));border:1px solid color-mix(in srgb,var(--coral) 45%,transparent);border-radius:14px;padding:10px 12px;margin:4px 0 12px">
    <img src="/icons/icon-192.png" width="44" height="44" alt="" style="border-radius:11px;flex:none"><div style="flex:1;font-size:14px;line-height:1.35"><b>Metrus jako aplikacja</b><br>${installEvt || !isIOS() ? 'Ikona na ekranie, pełny ekran, działa przy słabym zasięgu.' : 'Stuknij <b>Udostępnij</b> <svg aria-hidden="true" width="14" height="16" viewBox="0 0 14 16" style="vertical-align:-2px"><path d="M7 1v9M3.5 4.5 7 1l3.5 3.5M2 7.5h-.5v7.5h11V7.5H12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>, potem <b>„Do ekranu początkowego”</b>.'}</div>
    ${installEvt ? '<button type="button" id="instgo" style="border:0;border-radius:10px;background:var(--coral);color:#16213e;font:800 14px Archivo,sans-serif;padding:0 14px;min-height:40px;cursor:pointer">Zainstaluj</button>' : isIOS() ? '' : '<a href="/aplikacja.html" style="display:inline-flex;align-items:center;border-radius:10px;background:var(--coral);color:#16213e;font:800 14px Archivo,sans-serif;padding:0 14px;min-height:40px;text-decoration:none;white-space:nowrap">Jak?</a>'}
    <button type="button" id="instx" aria-label="Zamknij" style="border:0;background:none;font-size:20px;width:32px;height:32px;cursor:pointer;color:var(--mute)">×</button></div>`;
}
function wireInstall() {
  const g = $('#instgo'), x = $('#instx');
  if (g) g.onclick = async () => { installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; $('#inst')?.remove(); };
  if (x) x.onclick = () => { LS.set('metrus.noinstall', 1); $('#inst')?.remove(); };
}
function recentHtml() {
  const r = LS.get('metrus.recent') || []; if (!r.length) return '';
  return `<h3 style="margin-top:6px">Ostatnio oglądane</h3><div style="display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;scrollbar-width:none">${r.map(x => `<button type="button" class="rec" data-id="${esc(x.id)}" style="flex:none;border:1px solid var(--line);background:var(--paper);color:var(--ink);border-radius:999px;padding:0 12px;min-height:36px;font:14px Archivo,sans-serif;cursor:pointer;white-space:nowrap">${esc(x.t)}</button>`).join('')}</div>`;
}

// ---------- mapa: podświetlenia, okrąg ----------
function setSel(id) { if (map?.getLayer('sel')) map.setFilter('sel', ['==', ['get', 'id'], id || '']); }
function setHover(id) { if (map?.getLayer('hov')) map.setFilter('hov', ['==', ['get', 'id'], id || '']); }
function setRing(c, r) {
  const src = map?.getSource('ring'); if (!src) return;
  if (!c) { src.setData({type: 'FeatureCollection', features: []}); return; }
  const pts = []; for (let i = 0; i <= 64; i++) { const a = i / 64 * 2 * Math.PI; pts.push([c[0] + r * Math.cos(a) / (111320 * Math.cos(c[1] * Math.PI / 180)), c[1] + r * Math.sin(a) / 110540]); }
  src.setData({type: 'Feature', geometry: {type: 'Polygon', coordinates: [pts]}});
}
function focusPoint(lng, lat, zoom) {
  const pad = mobile() ? {top: 20, bottom: innerHeight * 0.5, left: 20, right: 20} : {top: 40, bottom: 40, left: 40, right: 40};
  map.easeTo({center: [lng, lat], zoom: Math.max(map.getZoom(), zoom || 15), padding: pad, duration: 600});
}

function openId(id, fly) {
  if (id[0] === 'b') { history.replaceState(null, '', '#b=' + id); showFlat(id, fly); }
  else if (id[0] === 'h') showHouse(+id.slice(1), fly); else showPlot(+id.slice(1), fly);
  sheet(mobile() ? 'half' : null);
}

function backBtn() { return `<button class="back" type="button" id="back">← Wróć do listy</button>`; }
function wireBack() { const b = $('#back'); if (b) b.onclick = () => { history.replaceState(null, '', location.pathname); listView(); sheet(mobile() ? 'peek' : null); }; }

function cmp(rows) {
  const v = rows.map(r => r[1]).filter(Boolean); if (!v.length) return '';
  const max = Math.max(...v), min = Math.min(...v) * 0.85;
  return `<div class="cmp">${rows.map(([l, x, me]) => `<div class="${me ? 'me' : ''}"><span>${esc(l)}</span><span class="tr"><i style="width:${x ? Math.max(4, (x - min) / (max - min || 1) * 100) : 0}%"></i></span><em>${x ? zl(x) : '–'}</em></div>`).join('')}</div>`;
}

// sprzedaże mieszkań w promieniu (z indeksu kompaktowego)
function around(lat, lon, r, from) {
  const out = [];
  for (const b of FLATS.b) { if (Math.abs(b[1] - lat) > r / 100000 || dist(lat, lon, b[1], b[2]) > r) continue;
    for (const t of b[6]) if (t[1] && t[0] >= from && (!state.mkt || t[2] === state.mkt)) out.push(t); }
  return out;
}

// wykres: kwartalna mediana w promieniu + sprzedaże w budynku
function chart(areaTx, ownTx) {
  const q = ym => ym.slice(0, 4) + 'Q' + (Math.floor((+ym.slice(5, 7) - 1) / 3) + 1);
  const g = {}; for (const t of areaTx) (g[q(t[0])] ||= []).push(t[1]);
  const qs = Object.keys(g).sort().filter(k => g[k].length >= 3), line = qs.map(k => [k, median(g[k])]);
  const own = ownTx.filter(t => t[8] && t[7]).map(t => [t[0].slice(0, 7), t[7]]);
  if (line.length < 2 && own.length < 2) return '';
  const xs = ym => { const y = +ym.slice(0, 4), m = ym.includes('Q') ? (+ym.slice(5) - 1) * 3 + 1.5 : +ym.slice(5, 7); return y * 12 + m; };
  const x0 = xs('2022-01'), x1 = xs(lastDate.slice(0, 7)) + 1;
  const vals = [...line.map(l => l[1]), ...own.map(o => o[1])], lo = Math.min(...vals) * 0.92, hi = Math.max(...vals) * 1.05;
  const W = 380, H = 150, L = 40, B = 20, X = v => L + (xs(v) - x0) / (x1 - x0) * (W - L - 6), Y = v => 8 + (1 - (v - lo) / (hi - lo)) * (H - B - 8);
  const ticks = [lo + (hi - lo) * 0.15, lo + (hi - lo) * 0.5, lo + (hi - lo) * 0.85];
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Wykres ceny za metr w czasie">
    ${ticks.map(t => `<line x1="${L}" x2="${W}" y1="${Y(t)}" y2="${Y(t)}" stroke="currentColor" opacity=".1"/><text x="${L - 5}" y="${Y(t) + 4}" text-anchor="end">${Math.round(t / 1000)}k</text>`).join('')}
    ${['2022', '2023', '2024', '2025', '2026'].map(y => `<text x="${X(y + '-07')}" y="${H - 4}" text-anchor="middle">${y}</text>`).join('')}
    ${line.length > 1 ? `<polyline fill="none" stroke="${INK}" stroke-width="2.2" points="${line.map(([k, v]) => X(k) + ',' + Y(v)).join(' ')}"/>` : ''}
    ${own.map(([k, v]) => `<circle cx="${X(k)}" cy="${Y(v)}" r="3.6" fill="${CORAL}" stroke="#fff" stroke-width="1"/>`).join('')}
  </svg><div class="lg"><span><i style="background:${INK}"></i>mediana w promieniu ${radius} m (kwartały)</span><span><i style="background:${CORAL};height:8px;width:8px;border-radius:50%"></i>sprzedaże w tym budynku</span></div>`;
}

async function showFlat(bid, fly) {
  const b = FLATS.b.find(x => x[0] === bid); if (!b) return;
  mode = 'card'; selId = bid; setSel(bid);
  if (fly) focusPoint(b[2], b[1], 16);
  const ch = b[8];
  if (!chunkCache[ch]) chunkCache[ch] = await (await fetch('/data/b/' + ch + '.json')).json();
  if (selId !== bid) return;
  if (!FLIPS && b[7]) FLIPS = await (await fetch('/data/flips.json')).json();
  const tx = chunkCache[ch][bid] || [];
  const town = FLATS.towns[b[3]], tm = META.towns.find(t => t.name === town) || {};
  const c = cutoff();
  const typ = tx.filter(t => t[8] && t[0].slice(0, 7) >= c && (!state.mkt || t[5] === state.mkt)).map(t => t[7]);
  const m = median(typ);
  let streetM = null, streetN = 0;
  if (b[4]) { const s = [], nb4 = norm(b[4]); for (const x of FLATS.b) if (x[3] === b[3] && x[4] && norm(x[4]) === nb4) for (const t of x[6]) if (t[0] >= c && t[1] && (!state.mkt || t[2] === state.mkt)) s.push(t[1]); streetM = median(s); streetN = s.length; }
  const area = around(b[1], b[2], radius, c), areaAll = around(b[1], b[2], radius, '0000');
  const am = median(area.map(t => t[1]));
  const flips = b[7] && FLIPS ? FLIPS.filter(f => f[11] === bid) : [];
  const rows = tx.map(t => {
    const notes = [];
    if (!t[8]) notes.push(t[10] ? 'sprzedaż udziału ' + t[10] : t[6] === 'G' || t[6] === 'S' ? 'sprzedaż przez ' + PARTY[t[6]] : 'nietypowa, pominięta w medianie');
    if (t[9]) notes.push('cała umowa ' + zl(t[9]) + ' zł (np. z miejscem postojowym)');
    return `<tr style="${t[8] ? '' : 'opacity:.55'}"><td>${fmtD(t[0])}<span class="note"><span class="chip ${t[5]}">${MKT[t[5]] || ''}</span>${t[11] ? ' <span class="chip F">odsprzedaż</span>' : ''}</span></td>
      <td class="n">${String(t[2]).replace('.', ',')} m²<span class="note">${t[3] ? 'piętro ' + esc(t[3]) : ''}${t[4] ? ' · ' + pok(t[4]) : ''}</span></td>
      <td class="n">${zlk(t[1])}<span class="note">${t[7] ? zl(t[7]) + ' zł/m²' : ''}</span>${notes.length ? `<span class="note" style="text-align:left;white-space:normal">${esc(notes.join('; '))}</span>` : ''}</td></tr>`;
  }).join('');
  const sv = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${b[1]},${b[2]}`;
  $('#panel').innerHTML = `${backBtn()}<div class="pmeta">Budynek · <a href="/m/${slug(town)}/">${esc(town)}</a></div>
   <div class="ptitle">${b[4] ? (b[9] ? 'ok. ' : '') + 'ul. ' + esc(b[4]) + ' ' + esc(b[5]) : 'Budynek bez adresu w rejestrze'}</div>
   ${b[9] ? '<p class="note">Adres dopasowany do najbliższego punktu adresowego, bo rejestr nie podaje go dla tego budynku.</p>' : ''}
   <div class="big">${m ? zl(m) + ' zł/m²' : 'brak typowej ceny'}</div>
   <div class="pmeta">mediana w budynku · ${periodLabel(state.time)}</div>${conf(typ.length)}
   ${cmp([['Ten budynek', m, 1], b[4] ? ['ul. ' + b[4], streetM] : null, [`Promień ${radius} m`, am], [town, tm.med12], ['Poznań i okolice', META.overall.med12]].filter(Boolean))}
   <button type="button" class="valcta" id="valgo"><b>Ile jest warte Twoje mieszkanie?</b><span>Wycena w 10 sekund na podstawie sprzedaży w tym budynku i okolicy</span></button>
   <h3>Okolica</h3>
   <div class="rad" role="group" aria-label="Promień">${[250, 500, 1000].map(r => `<button type="button" data-r="${r}" aria-pressed="${r === radius}">${r < 1000 ? r + ' m' : '1 km'}</button>`).join('')}</div>
   <div class="pmeta">W promieniu ${radius} m: <b style="color:var(--ink)">${am ? zl(am) + ' zł/m²' : 'brak sprzedaży'}</b> · ${conf(area.length)}</div>
   ${chart(areaAll, tx)}
   ${flips.length ? `<h3>Odsprzedaże w tym budynku</h3><table><tbody>${flips.map(f => `<tr><td>${String(f[3]).replace('.', ',')} m²<span class="note">kupno ${fmtD(f[4])} · ${zlk(f[5])}</span></td><td class="n"><b>${pct(f[10])}</b><span class="note">sprzedaż ${fmtD(f[7])} · ${zlk(f[8])}, po ${String(f[9]).replace('.', ',')} mies.</span></td></tr>`).join('')}</tbody></table><p class="note">Zmiana ceny tego samego lokalu. Nie uwzględnia kosztów remontu.</p>` : ''}
   <h3>Wszystkie sprzedaże (${tx.length})</h3>
   <table><thead><tr><th>Data</th><th class="n">Metraż</th><th class="n">Cena</th></tr></thead><tbody>${rows}</tbody></table>
   <p class="note">Liczba pokoi według rejestru (tzw. izby), w niektórych aktach wliczona jest kuchnia.</p>
   <div class="links">${b[4] ? `<a href="/m/${slug(town)}/${slug(b[4])}/">Ulica ${esc(b[4])} →</a>` : ''}<a href="${sv}" target="_blank" rel="noopener">Street View ↗</a></div>`;
  wireBack(); remember(bid, b[4] ? b[4] + ' ' + b[5] + ', ' + town : 'budynek, ' + town);
  $('#panel').querySelectorAll('.rad button').forEach(x => x.onclick = () => { radius = +x.dataset.r; showFlat(bid); });
  $('#valgo').onclick = () => showValForm(bid);
  if (wantVal) { wantVal = false; showValForm(bid); return; }
  setRing([b[2], b[1]], radius);
  $('#panel').scrollTop = 0;
}

function nearby(arr, lat, lon, r, val) {
  const c = cutoff(), v = [];
  for (const x of arr) if (x[0].slice(0, 7) >= c && val(x) && dist(lat, lon, x[11], x[12]) <= r) v.push(val(x));
  return v;
}

function showHouse(i, fly) {
  const h = HOUSES[i]; mode = 'card'; selId = 'h' + i; setSel(selId);
  if (fly) focusPoint(h[12], h[11], 15);
  const ppm = h[2] ? Math.round(h[1] / h[2]) : null;
  const nb = nearby(HOUSES, h[11], h[12], 1000, x => !x[7] && x[14] ? x[1] : 0), nm = median(nb);
  setRing([h[12], h[11]], 1000);
  $('#panel').innerHTML = `${backBtn()}<div class="pmeta">Dom / nieruchomość zabudowana · ${fmtD(h[0])} · <a href="/m/${slug(h[8])}/">${esc(h[8])}</a></div>
  <div class="ptitle">${h[9] ? 'ul. ' + esc(h[9]) + ' ' + esc(h[10]) : 'Nieruchomość bez adresu w rejestrze'}</div>
  <div class="big">${zlk(h[1])}</div><div class="pmeta"><span class="chip ${h[5]}">${MKT[h[5]] || ''}</span> · sprzedał(a): ${PARTY[h[6]] || 'inny'}${h[7] ? ' · udział ' + esc(h[7]) : ''}</div>
  <table style="margin-top:12px"><tbody><tr><td>Powierzchnia budynku</td><td class="n">${h[2] ? zl(h[2]) + ' m²' : 'nie podano'}</td></tr>
  <tr><td>Działka</td><td class="n">${h[3] ? zl(h[3] * 10000) + ' m²' : '–'}</td></tr><tr><td>Cena za m² budynku</td><td class="n">${ppm ? zl(ppm) + ' zł' : '–'}</td></tr>
  <tr><td>Rodzaj budynku</td><td class="n">${esc(h[4] || '–')}</td></tr></tbody></table>${h[13] ? `<p class="hint">Uwagi z rejestru: ${esc(h[13])}</p>` : ''}
  <h3>Okolica: domy w promieniu 1 km</h3><div class="pmeta">mediana ${nm ? zlk(nm) : '–'} · ${conf(nb.length)}</div>
  <p class="hint">Cena obejmuje budynek razem z gruntem.</p>
  <div class="links"><a href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${h[11]},${h[12]}" target="_blank" rel="noopener">Street View ↗</a></div>`;
  wireBack(); remember('h' + i, 'dom ' + (h[9] ? h[9] + ' ' + h[10] : '') + ', ' + h[8]); $('#panel').scrollTop = 0;
}

function showPlot(i, fly) {
  const p = PLOTS[i]; mode = 'card'; selId = 'p' + i; setSel(selId);
  if (fly) focusPoint(p[12], p[11], 15);
  const nb = nearby(PLOTS, p[11], p[12], 1000, x => x[14] ? x[13] : 0), nm = median(nb);
  setRing([p[12], p[11]], 1000);
  $('#panel').innerHTML = `${backBtn()}<div class="pmeta">Działka · ${fmtD(p[0])} · <a href="/m/${slug(p[8])}/">${esc(p[8])}</a></div>
  <div class="ptitle">Dz. nr ${esc((p[10] || '–').replace(/,/g, ', '))}</div>
  <div class="big">${p[14] ? zl(p[13]) + ' zł/m²' : zlk(p[1])}</div><div class="pmeta">${p[14] ? 'cena ' + zlk(p[1]) + ' · ' : ''}<span class="chip ${p[5]}">${MKT[p[5]] || ''}</span> · sprzedał(a): ${PARTY[p[6]] || 'inny'}</div>
  <table style="margin-top:12px"><tbody><tr><td>Powierzchnia</td><td class="n">${p[2] ? zl(p[2]) + ' m²' : '–'}</td></tr><tr><td>Udział</td><td class="n">${p[7] ? esc(p[7]) : 'całość'}</td></tr>
  <tr><td>Plan miejscowy</td><td>${esc((p[3] || 'brak danych').replace(/([A-Z])/g, ' $1').toLowerCase())}</td></tr><tr><td>Ulica</td><td>${esc(p[9] || '–')}</td></tr></tbody></table>
  ${p[16] ? `<p class="hint">Uwagi z rejestru: ${esc(p[16])}</p>` : ''}${p[14] ? '' : `<p class="hint">Ta sprzedaż nie pokazuje rynkowej ceny ziemi: ${p[15] ? 'to droga albo udział w drodze dojazdowej.' : p[7] ? 'sprzedano tylko udział.' : 'cena jest nietypowa albo działka bardzo mała.'}</p>`}
  <h3>Okolica: działki w promieniu 1 km</h3><div class="pmeta">mediana ${nm ? zl(nm) + ' zł/m²' : '–'} · ${conf(nb.length)}</div>
  <div class="links"><a href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p[11]},${p[12]}" target="_blank" rel="noopener">Street View ↗</a></div>`;
  wireBack(); remember('p' + i, 'dz. ' + (p[10] || '').split(',')[0] + ', ' + p[8]); $('#panel').scrollTop = 0;
}

// ---------- przełącznik Mapa / Satelita ----------
class SatControl {
  onAdd(m) {
    this.m = m; const d = document.createElement('div'); d.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    d.innerHTML = '<button type="button" class="satbtn" aria-pressed="false" title="Zdjęcia lotnicze (Geoportal)" style="width:auto;padding:0 10px;font:700 13px Archivo,sans-serif;color:#16213e">Satelita</button>';
    this.b = d.querySelector('button'); this.b.onclick = () => this.set(this.b.getAttribute('aria-pressed') !== 'true');
    if (LS.get('metrus.sat')) setTimeout(() => this.set(true), 0);
    return d;
  }
  set(on) {
    if (!this.m.getLayer('orto')) return;
    this.m.setLayoutProperty('orto', 'visibility', on ? 'visible' : 'none');
    this.b.setAttribute('aria-pressed', on); this.b.textContent = on ? 'Mapa' : 'Satelita';
    this.b.title = on ? 'Wróć do zwykłej mapy' : 'Zdjęcia lotnicze (Geoportal)';
    this.m.setPaintProperty('pts', 'circle-stroke-color', on ? ['match', ['get', 'k'], 'plot', ['get', 'c'], '#ffffff'] : ['match', ['get', 'k'], 'house', '#ffffff', 'plot', ['get', 'c'], '#1b1a19']);
    this.m.setPaintProperty('pts', 'circle-stroke-width', on ? ['match', ['get', 'k'], 'plot', 3, 1.6] : ['interpolate', ['linear'], ['zoom'], 10, ['match', ['get', 'k'], 'house', 1.2, 'plot', 2, 0], 14, ['match', ['get', 'k'], 'house', 2.2, 'plot', 3, 0.8]]);
    LS.set('metrus.sat', on ? 1 : 0);
  }
}

// ---------- wyszukiwarka z podpowiedziami ----------
function buildIndex() {
  const idx = [], streets = new Map();
  for (const t of META.towns) if (t.nAll || t.nH || t.nD) idx.push({ty: 0, label: t.name, sub: t.med12 ? zl(t.med12) + ' zł/m²' : '', key: norm(t.name), town: t.name});
  for (const b of FLATS.b) {
    if (!b[4]) continue; const town = FLATS.towns[b[3]], k = town + '|' + norm(b[4]);
    let s = streets.get(k); if (!s) { s = {ty: 1, label: 'ul. ' + b[4], sub: town, key: norm(b[4] + ' ' + town), town, street: norm(b[4]), n: 0}; streets.set(k, s); }
    else if (s.label === s.label.toUpperCase() && b[4] !== b[4].toUpperCase()) s.label = 'ul. ' + b[4];
    s.n += b[6].length;
    idx.push({ty: 2, label: b[4] + ' ' + b[5], sub: town, key: norm(b[4] + ' ' + b[5] + ' ' + town), bid: b[0], n: b[6].length});
  }
  for (const s of streets.values()) idx.push(s);
  return idx;
}
const TYL = ['miejscowość', 'ulica', 'budynek'];
function suggest(q) {
  const qn = norm(q); if (!qn) return [];
  const toks = qn.split(' ');
  const res = [];
  for (const it of IDX) {
    const words = it.key.split(' ');
    if (!toks.every(t => words.some(w => w.startsWith(t)) || (t.length > 3 && it.key.includes(t)))) continue;
    const score = it.ty * 10 + (it.key.startsWith(qn) ? 0 : 5) - Math.min(4, Math.log10((it.n || 1) + 1)) + it.key.length / 100;
    res.push([score, it]);
  }
  return res.sort((a, b) => a[0] - b[0]).slice(0, 8).map(r => r[1]);
}
let acItems = [], acSel = -1;
function renderAc() {
  const ul = $('#ac'), q = $('#q').value.trim();
  if (!q) { ul.hidden = true; $('#q').setAttribute('aria-expanded', 'false'); return; }
  ul.innerHTML = acItems.length ? acItems.map((it, i) => `<li role="option" id="ac${i}" aria-selected="${i === acSel}" data-i="${i}"><span class="ty">${TYL[it.ty]}</span><span>${esc(it.label)}</span><span class="sub">${esc(it.sub || '')}</span></li>`).join('')
    : '<li class="empty">Nie znaleziono. Spróbuj nazwy ulicy albo miejscowości, np. „Kminkowa”.</li>';
  ul.hidden = false; $('#q').setAttribute('aria-expanded', 'true');
  if (acSel >= 0) $('#q').setAttribute('aria-activedescendant', 'ac' + acSel); else $('#q').removeAttribute('aria-activedescendant');
  ul.querySelectorAll('li[data-i]').forEach(li => li.onmousedown = e => { e.preventDefault(); pick(acItems[+li.dataset.i]); });
}
function fitPts(pts) {
  if (!pts.length) return;
  const bb = pts.reduce((a, p) => [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])], [180, 90, -180, -90]);
  map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], {padding: mobile() ? {top: 30, bottom: 170, left: 30, right: 30} : 50, maxZoom: 16});
}
function pick(it) {
  $('#ac').hidden = true; $('#q').setAttribute('aria-expanded', 'false'); $('#q').blur();
  $('#q').value = it.ty === 0 ? it.label : it.label + ', ' + it.sub;
  if (!state.kinds.has('flat') && it.ty) { state.kinds.add('flat'); syncKinds(); redraw(); }
  if (it.ty === 2) { openId(it.bid, true); return; }
  const pts = FLATS.b.filter(b => FLATS.towns[b[3]] === it.town && (it.ty === 0 || norm(b[4]) === it.street)).map(b => [b[2], b[1]]);
  if (it.ty === 0) history.replaceState(null, '', '#m=' + slug(it.town));
  sheet(mobile() ? 'peek' : null); mode = 'list';
  fitPts(pts);
}
function search(name) { const t = META.towns.find(t => t.name === name); if (t) pick({ty: 0, label: t.name, town: t.name}); }

// ---------- panel dolny (telefon) ----------
function sheet(s) { if (!s) return; $('#sheet').dataset.s = s; }
function sheetDrag() {
  const el = $('#sheet'), g = $('#grab'), order = ['peek', 'half', 'full'];
  let y0 = null, t0 = 0, moved = false;
  const start = e => { if (!mobile()) return; y0 = e.clientY; t0 = el.getBoundingClientRect().top - el.parentNode.getBoundingClientRect().top; moved = false; el.classList.add('drag'); };
  const move = e => { if (y0 == null) return; const dy = e.clientY - y0; if (Math.abs(dy) > 4) moved = true; const H = el.parentNode.clientHeight; el.style.transform = `translateY(${Math.min(H - 70, Math.max(0, t0 + dy))}px)`; };
  const end = e => { if (y0 == null) return; el.classList.remove('drag'); const H = el.parentNode.clientHeight, top = t0 + (e.clientY - y0); el.style.transform = ''; y0 = null;
    if (!moved) { const i = order.indexOf(el.dataset.s); sheet(order[(i + 1) % 3]); return; }
    const snaps = {full: 0, half: H * 0.45, peek: H - 128}; sheet(Object.entries(snaps).sort((a, b) => Math.abs(a[1] - top) - Math.abs(b[1] - top))[0][0]); };
  g.addEventListener('pointerdown', e => { g.setPointerCapture(e.pointerId); start(e); });
  g.addEventListener('pointermove', move); g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  // przeciąganie za nagłówek panelu, gdy treść jest na górze
  const p = $('#panel');
  p.addEventListener('pointerdown', e => { if (mobile() && e.pointerType !== 'mouse' && (el.dataset.s === 'peek' || p.scrollTop <= 0) && !e.target.closest('a,button,li,select')) { p.setPointerCapture(e.pointerId); start(e); } });
  p.addEventListener('pointermove', e => { if (y0 != null) move(e); });
  p.addEventListener('pointerup', e => { if (y0 != null) { if (!moved) { el.classList.remove('drag'); y0 = null; el.style.transform = ''; if (el.dataset.s === 'peek') sheet('half'); } else end(e); } });
  p.addEventListener('pointercancel', end);
}

// ---------- wycena mieszkania ----------
let wantVal = false, VIDX = {};
const ymNow = () => lastDate.slice(0, 7);
function valTitle(b) { return b[4] ? 'ul. ' + b[4] + ' ' + b[5] + ', ' + FLATS.towns[b[3]] : 'budynek, ' + FLATS.towns[b[3]]; }
function showValForm(bid, pre) {
  const b = FLATS.b.find(x => x[0] === bid); if (!b) return;
  mode = 'card'; selId = bid; setSel(bid); setRing(null);
  const v = pre || LS.get('metrus.val.' + bid) || {};
  const areas = b[6].map(t => t[3]).filter(Boolean), typA = areas.length ? Math.round(areas.sort((x, y) => x - y)[areas.length >> 1]) : '';
  $('#panel').innerHTML = `<button class="back" type="button" id="vback">← Wróć do budynku</button>
   <div class="pmeta">Wycena mieszkania</div><div class="ptitle">${esc(valTitle(b))}</div>
   <form id="vform" class="vform" novalidate>
    <label for="va">Powierzchnia</label><div class="vin"><input id="va" inputmode="decimal" autocomplete="off" required placeholder="np. ${typA || 50}" value="${v.a || ''}"><span>m²</span></div>
    <label for="vf">Piętro <small>(opcjonalnie)</small></label>
    <select id="vf"><option value="-1">nie podam</option><option value="0">parter</option>${Array.from({length: 15}, (_, i) => `<option value="${i + 1}">${i + 1}${i === 14 ? ' i wyżej' : ''}</option>`).join('')}</select>
    <label>Stan mieszkania <small>(opcjonalnie)</small></label>
    <div class="rad vcond" role="group" aria-label="Stan">${[['remont', 'do remontu'], ['', 'standard'], ['po', 'po remoncie']].map(([k, l]) => `<button type="button" data-c="${k}" aria-pressed="${(v.c || '') === k}">${l}</button>`).join('')}</div>
    <p class="verr" id="verr" role="alert"></p>
    <button class="go" type="submit">Wyceń mieszkanie</button>
    <p class="note">Nic nie wysyłamy ani nie zapisujemy na serwerze. Wycena liczy się w Twojej przeglądarce.</p>
   </form>`;
  if (v.f != null) $('#vf').value = v.f;
  let cond = v.c || '';
  $('#panel').querySelectorAll('.vcond button').forEach(x => x.onclick = () => { cond = x.dataset.c; $('#panel').querySelectorAll('.vcond button').forEach(y => y.setAttribute('aria-pressed', y === x)); });
  $('#vback').onclick = () => showFlat(bid);
  $('#vform').onsubmit = e => { e.preventDefault();
    const a = parseFloat(String($('#va').value).replace(',', '.'));
    if (!(a >= 12 && a <= 400)) { $('#verr').textContent = 'Podaj powierzchnię w metrach, np. 48 albo 62,5.'; $('#va').focus(); return; }
    const inp = {a, f: +$('#vf').value, c: cond}; LS.set('metrus.val.' + bid, inp); showValResult(bid, inp); };
  sheet(mobile() ? 'full' : null); $('#panel').scrollTop = 0;
  if (!mobile()) $('#va').focus();
}
function showValResult(bid, inp) {
  const b = FLATS.b.find(x => x[0] === bid); if (!b) return;
  mode = 'card'; selId = bid; setSel(bid);
  const key = Math.round(b[1] * 100) + ':' + Math.round(b[2] * 100);
  const index = VIDX[key] ||= MetrusWycena.priceIndex(FLATS, b[1], b[2], MetrusWycena.ymNum(ymNow()), 2500);
  const r = MetrusWycena.valuate(FLATS, {lat: b[1], lon: b[2], bid, area: inp.a, floor: inp.f, cond: inp.c, asOf: ymNow(), index});
  history.replaceState(null, '', `#w=${bid}&a=${inp.a}&f=${inp.f}&c=${inp.c}`);
  const tys = v => (v / 1000).toLocaleString('pl-PL', {maximumFractionDigits: 0}) + ' tys. zł';
  const confTxt = ['', 'niska: mało podobnych sprzedaży w pobliżu albo duży rozrzut cen', 'średnia', 'wysoka: dużo podobnych sprzedaży w pobliżu'][r?.conf || 0];
  $('#panel').innerHTML = `<button class="back" type="button" id="vback">← Zmień dane</button>
   <div class="pmeta">Wycena · ${esc(valTitle(b))} · ${String(inp.a).replace('.', ',')} m²${inp.f >= 0 ? ' · ' + (inp.f ? inp.f + '. piętro' : 'parter') : ''}${inp.c ? ' · ' + (inp.c === 'po' ? 'po remoncie' : 'do remontu') : ''}</div>` +
   (!r ? '<p class="hint">Za mało podobnych sprzedaży w okolicy, żeby uczciwie wycenić to mieszkanie.</p>' : `
   <div class="vbig">ok. ${tys(r.value)}</div>
   <div class="vrange">najczęściej od <b>${tys(r.vlo)}</b> do <b>${tys(r.vhi)}</b></div>
   <div class="pmeta">${zl(r.ppm)} zł/m² (od ${zl(r.lo)} do ${zl(r.hi)} zł/m²)</div>
   <span class="conf" title="Na podstawie ${r.n} sprzedaży, w tym ${r.same} w tym budynku"><i>${[1, 2, 3].map(i => `<b class="${i <= r.conf ? 'on' : ''}"></b>`).join('')}</i>pewność ${confTxt}</span>
   <h3>Na czym opieramy wycenę</h3>
   <p class="note" style="margin:0 0 6px">Najbardziej podobne sprzedaże: ten sam budynek lub najbliższa okolica, podobny metraż i piętro, ostatnie 3,5 roku. Starsze ceny przeliczamy na dziś według zmian cen w okolicy.</p>
   <ul class="bl">${r.comps.map(c => { const [ym, ppm, mk, ar, fl] = c.t, cb = c.b;
     return `<li tabindex="0" data-id="${cb[0]}"><i style="background:${colorFor(ppm, 'flat')}"></i><span class="a">${cb[0] === bid ? 'Ten budynek' : esc(cb[4] ? cb[4] + ' ' + cb[5] : 'budynek bez adresu')}<small>${ym.split('-').reverse().join('.')} · ${String(ar).replace('.', ',')} m²${fl >= 0 ? ' · ' + (fl ? fl + '. p.' : 'parter') : ''}${cb[0] === bid ? '' : ' · ' + (c.d < 1000 ? Math.round(c.d / 10) * 10 + ' m' : (c.d / 1000).toFixed(1).replace('.', ',') + ' km')}</small></span><span class="v">${zl(ppm)} zł/m²<small>${Math.round(ppm * ar / 1000).toLocaleString('pl-PL')} tys. zł</small></span></li>`; }).join('')}</ul>
   <div class="vsoon"><b>Wkrótce: śledzenie wartości co miesiąc</b><br>Mail z nową wyceną i sprzedażami w Twoim budynku. Pracujemy nad tym.</div>
   <p class="src">Jak trafna jest wycena? Sprawdziliśmy ją na 1 500 prawdziwych sprzedażach z ostatnich 6 miesięcy: połowa wycen różniła się od ceny z aktu o mniej niż 8%, a przy wysokiej pewności 7 na 10 mieściło się w ±10%. To orientacyjna analiza porównawcza z cen transakcyjnych (RCN), a nie operat szacunkowy rzeczoznawcy. Nie znamy stanu ani wyposażenia konkretnego mieszkania.</p>`);
  $('#vback').onclick = () => showValForm(bid, inp);
  $('#panel').querySelectorAll('ul.bl li').forEach(li => { li.onclick = () => openId(li.dataset.id, true); li.onmouseenter = () => setHover(li.dataset.id); li.onmouseleave = () => setHover(null); });
  sheet(mobile() ? 'full' : null); $('#panel').scrollTop = 0;
}
// ---------- w mojej okolicy, tryb pasażera, komunikat głosowy ----------
let here = null, watchId = null, paxOn = false, wakeLock = null, lastCalc = null;
function nearStats(lat, lon, r) {
  const c = cutoff(), lastM = MetrusWycena.ymNum(ymNow()), now12 = [], prev12 = [], per = [], blds = [], pairs = [];
  for (const b of FLATS.b) {
    if (Math.abs(b[1] - lat) > r / 100000 * 1.2) continue;
    const d = dist(lat, lon, b[1], b[2]); if (d > r) continue;
    let n = 0, pp = [], bn = [], bp = [];
    for (const t of b[6]) { if (!t[1]) continue; const m = MetrusWycena.ymNum(t[0]);
      if (lastM - m < 12) { now12.push(t[1]); bn.push(t[1]); } else if (lastM - m < 24) { prev12.push(t[1]); bp.push(t[1]); }
      if (t[0] >= c && (!state.mkt || t[2] === state.mkt)) { per.push(t[1]); pp.push(t[1]); n++; } }
    blds.push({b, d, n, m: median(pp)});
    if (bn.length && bp.length) pairs.push([median(bn) / median(bp), Math.min(bn.length, bp.length)]);
  }
  blds.sort((x, y) => x.d - y.d);
  // zmiana r/r liczona w tych samych budynkach (bez efektu „sprzedały się inne mieszkania”)
  let ch = null;
  if (pairs.length >= 5) { const sp = pairs.sort((x, y) => x[0] - y[0]), tot = sp.reduce((a, x) => a + x[1], 0); let acc = 0; for (const [v, w] of sp) { acc += w; if (acc >= tot / 2) { ch = (v - 1) * 100; break; } } }
  const cnt = arr => arr ? arr.filter(x => x[0].slice(0, 7) >= c && dist(lat, lon, x[11], x[12]) <= r).length : null;
  return {r, med: median(per), n: per.length, ch,
    blds, houses: cnt(HOUSES), plots: cnt(PLOTS), near: blds[0] || null};
}
function placeName(st) { const nb = st.near?.b; if (!nb) return 'Twoja okolica'; return (nb[4] ? 'ul. ' + nb[4] + ', ' : '') + FLATS.towns[nb[3]]; }
function sayText(st) {
  if (!st.med) return 'W pobliżu nie ma sprzedaży mieszkań w wybranym okresie.';
  const per = {12: 'w ostatnim roku', 24: 'w ostatnich dwóch latach', all: 'od 2022 roku'}[state.time];
  let t = `${placeName(st)}. W promieniu ${st.r} metrów mediana ceny mieszkań to ${Math.round(st.med / 100) * 100} złotych za metr kwadratowy.`;
  if (st.ch != null) t += ` To o ${Math.abs(Math.round(st.ch))} procent ${st.ch >= 0 ? 'więcej' : 'mniej'} niż rok wcześniej.`;
  t += ` ${per[0].toUpperCase() + per.slice(1)} sprzedano tu ${st.n} mieszkań.`;
  return t;
}
function speak(st) {
  if (!('speechSynthesis' in window)) { alertNote('Ta przeglądarka nie umie czytać na głos.'); return; }
  speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(sayText(st)); u.lang = 'pl-PL'; u.rate = 1;
  const v = speechSynthesis.getVoices().find(v => v.lang && v.lang.toLowerCase().startsWith('pl')); if (v) u.voice = v;
  speechSynthesis.speak(u);
}
function alertNote(t) { const n = $('#nearnote'); if (n) n.textContent = t; }
function locate(cb, err) {
  if (!navigator.geolocation) { err('Ta przeglądarka nie udostępnia lokalizacji.'); return; }
  navigator.geolocation.getCurrentPosition(p => cb(p.coords.latitude, p.coords.longitude),
    e => err(e.code === 1 ? 'Brak zgody na lokalizację. Włącz ją dla metrus.pl w ustawieniach przeglądarki.' : 'Nie udało się ustalić lokalizacji. Spróbuj na zewnątrz albo za chwilę.'),
    {enableHighAccuracy: true, timeout: 15000, maximumAge: 30000});
}
async function startNear() {
  mode = 'near'; setSel(null);
  $('#panel').innerHTML = '<p class="hint" style="margin-top:12px">Ustalam Twoją lokalizację…</p>';
  sheet(mobile() ? 'half' : null);
  await loadKind('house'); await loadKind('plot');
  locate((lat, lon) => { here = [lat, lon]; showNear(true); }, msg => { $('#panel').innerHTML = `<p class="hint" style="margin-top:12px">${esc(msg)}</p><button class="back" type="button" id="nback">← Wróć do listy</button>`; $('#nback').onclick = () => listView(); });
}
function showNear(fly) {
  if (!here) return; mode = 'near';
  const [lat, lon] = here, r = radius;
  const st = nearStats(lat, lon, r); lastCalc = st;
  if (fly) map.easeTo({center: [lon, lat], zoom: r >= 1000 ? 14 : 15.3, padding: mobile() ? {top: 20, bottom: innerHeight * 0.5, left: 20, right: 20} : 40, duration: 700});
  setRing([lon, lat], r); setHere(lon, lat);
  const far = !st.blds.length && !st.houses && !st.plots;
  $('#panel').innerHTML = `<button class="back" type="button" id="nback">← Wróć do listy</button>
   <div class="pmeta">W mojej okolicy · ${esc(placeName(st))}</div>
   ${far ? '<p class="hint">W pobliżu nie mamy jeszcze danych. Na razie obejmujemy Poznań i powiat poznański.</p>' : `
   <div class="big">${st.med ? zl(st.med) + ' zł/m²' : 'brak sprzedaży mieszkań'}</div>
   <div class="pmeta">mediana mieszkań w promieniu ${r < 1000 ? r + ' m' : '1 km'} · ${periodLabel(state.time)}${st.ch != null ? ` · <b style="color:${st.ch >= 0 ? 'var(--coral)' : 'var(--teal)'}">${pct(st.ch)} r/r</b>` : ''}</div>${conf(st.n)}
   <div class="nstat"><div><b>${st.n}</b><span>sprzedaży mieszkań</span></div><div><b>${st.houses ?? '–'}</b><span>domów</span></div><div><b>${st.plots ?? '–'}</b><span>działek</span></div></div>`}
   <div class="rad" role="group" aria-label="Promień">${[250, 500, 1000].map(x => `<button type="button" data-r="${x}" aria-pressed="${x === r}">${x < 1000 ? x + ' m' : '1 km'}</button>`).join('')}</div>
   <div class="nact">
    <button type="button" id="nsay" class="nbtn">🔊 Powiedz mi o okolicy</button>
    <button type="button" id="npax" class="nbtn">🚗 Tryb pasażera</button>
    <button type="button" id="naim" class="nbtn">🎯 Celownik</button>
    <label class="nwalk"><input type="checkbox" id="nwalk" ${watchId != null && !paxOn ? 'checked' : ''}> Odświeżaj, gdy się przemieszczam</label>
   </div><p class="note" id="nearnote">Lokalizacja zostaje w Twoim telefonie, nigdzie jej nie wysyłamy.</p>
   ${st.near ? `<button type="button" class="valcta" id="nval"><b>Wyceń mieszkanie: ${esc(st.near.b[4] ? st.near.b[4] + ' ' + st.near.b[5] : 'najbliższy budynek')}</b><span>${Math.round(st.near.d)} m stąd · na podstawie sprzedaży w budynku i okolicy</span></button>` : ''}
   ${st.blds.length ? `<h3>Najbliższe budynki (${st.blds.length})</h3><ul class="bl">${st.blds.slice(0, 25).map(x => `<li tabindex="0" data-id="${x.b[0]}"><i style="background:${colorFor(x.m, 'flat')}"></i><span class="a">${esc(x.b[4] ? x.b[4] + ' ' + x.b[5] : 'budynek bez adresu')}<small>${Math.round(x.d / 10) * 10} m · ${x.n} sprzedaży</small></span><span class="v">${x.m ? zl(x.m) + ' zł/m²' : '–'}</span></li>`).join('')}</ul>` : ''}`;
  $('#nback').onclick = () => { stopWatch(); setHere(); listView(); sheet(mobile() ? 'peek' : null); };
  $('#panel').querySelectorAll('.rad button').forEach(x => x.onclick = () => { radius = +x.dataset.r; showNear(true); });
  $('#nsay').onclick = () => speak(st);
  $('#npax').onclick = () => paxStart();
  $('#naim').onclick = () => aimStart();
  $('#nwalk').onchange = e => e.target.checked ? startWatch(false) : stopWatch();
  const nv = $('#nval'); if (nv) nv.onclick = () => showValForm(st.near.b[0]);
  $('#panel').querySelectorAll('ul.bl li').forEach(li => { li.onclick = () => { stopWatch(); openId(li.dataset.id, true); }; li.onmouseenter = () => setHover(li.dataset.id); li.onmouseleave = () => setHover(null); });
}
function setHere(lon, lat) { const s = map?.getSource('here'); if (s) s.setData(lon == null ? {type: 'FeatureCollection', features: []} : {type: 'Feature', geometry: {type: 'Point', coordinates: [lon, lat]}}); }
function startWatch(forPax) {
  stopWatch(true);
  watchId = navigator.geolocation.watchPosition(p => {
    const nl = [p.coords.latitude, p.coords.longitude];
    const moved = !here || dist(here[0], here[1], nl[0], nl[1]) > (forPax ? 150 : 100);
    if (!moved) return; here = nl;
    if (paxOn) paxRender(); else if (mode === 'near') showNear(true);
  }, () => {}, {enableHighAccuracy: true, maximumAge: 10000, timeout: 20000});
}
function stopWatch(keepPax) { if (watchId != null) navigator.geolocation.clearWatch(watchId); watchId = null; if (!keepPax && paxOn) paxStop(); }
async function paxStart() {
  paxOn = true; $('#pax').hidden = false; paxRender(); startWatch(true);
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch (e) {}
  try { await document.documentElement.requestFullscreen?.(); } catch (e) {}
}
function paxStop() { paxOn = false; $('#pax').hidden = true; if (watchId != null) { navigator.geolocation.clearWatch(watchId); watchId = null; } try { wakeLock?.release(); } catch (e) {} wakeLock = null; if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); if (mode === 'near') showNear(false); }
function paxRender() {
  if (!here) return; const st = nearStats(here[0], here[1], 500); lastCalc = st;
  $('#paxPlace').textContent = placeName(st);
  $('#paxMed').textContent = st.med ? zl(st.med) : '—';
  $('#paxCh').textContent = st.ch != null ? pct(st.ch) + ' r/r' : '';
  $('#paxCh').style.color = st.ch != null && st.ch < 0 ? '#7fd1c7' : '#ff8a6e';
  $('#paxN').textContent = st.med ? `${st.n} sprzedaży mieszkań w promieniu 500 m · ${periodLabel(state.time)}` : 'brak sprzedaży mieszkań w pobliżu';
  $('#paxTime').textContent = 'aktualizacja ' + new Date().toLocaleTimeString('pl-PL', {hour: '2-digit', minute: '2-digit'});
  if (map) { map.jumpTo({center: [here[1], here[0]]}); setHere(here[1], here[0]); }
}

// ---------- celownik: skieruj telefon na budynek ----------
const AIM = {on: false, pos: null, acc: null, head: null, stream: null, watch: null, cand: null, since: 0, target: null, raf: 0, lastUI: 0};
const D2R = Math.PI / 180;
function compassFromEuler(alpha, beta, gamma) { // kierunek tylnego aparatu (wg przykładu W3C)
  const x = beta * D2R, y = gamma * D2R, z = alpha * D2R, cX = Math.cos(x), cY = Math.cos(y), cZ = Math.cos(z), sX = Math.sin(x), sY = Math.sin(y), sZ = Math.sin(z);
  const Vx = -cZ * sY - sZ * sX * cY, Vy = -sZ * sY + cZ * sX * cY;
  let h = Math.atan(Vx / Vy); if (Vy < 0) h += Math.PI; else if (Vx < 0) h += 2 * Math.PI; return h / D2R;
}
const angDiff = (a, b) => ((a - b + 540) % 360) - 180;
const bearing = (la1, lo1, la2, lo2) => { const y = Math.sin((lo2 - lo1) * D2R) * Math.cos(la2 * D2R), x = Math.cos(la1 * D2R) * Math.sin(la2 * D2R) - Math.sin(la1 * D2R) * Math.cos(la2 * D2R) * Math.cos((lo2 - lo1) * D2R); return (Math.atan2(y, x) / D2R + 360) % 360; };
function onOrient(e) {
  let h = null;
  if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0) h = e.webkitCompassHeading;
  else if (e.absolute !== false && e.alpha != null && e.beta != null) h = compassFromEuler(e.alpha, e.beta, e.gamma);
  if (h == null || isNaN(h)) return;
  AIM.head = AIM.head == null ? h : (AIM.head + angDiff(h, AIM.head) * 0.25 + 360) % 360;
}
async function aimStart() {
  if (AIM.on) return;
  try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) { const r = await DeviceOrientationEvent.requestPermission(); if (r !== 'granted') throw 0; } }
  catch (e) { aimMsg('Bez zgody na czujniki ruchu celownik nie zadziała. Zezwól w ustawieniach Safari.'); }
  AIM.on = true; AIM.head = null; AIM.target = null; AIM.cand = null; $('#aim').hidden = false; $('#aimCard').innerHTML = '';
  aimMsg('Ustalam lokalizację i kierunek… Porusz telefonem ruchem ósemki, żeby skalibrować kompas.');
  if ('ondeviceorientationabsolute' in window) addEventListener('deviceorientationabsolute', onOrient); else addEventListener('deviceorientation', onOrient);
  AIM.watch = navigator.geolocation?.watchPosition(p => { AIM.pos = [p.coords.latitude, p.coords.longitude]; AIM.acc = p.coords.accuracy; },
    e => aimMsg(e.code === 1 ? 'Brak zgody na lokalizację. Włącz ją dla metrus.pl.' : 'Szukam sygnału GPS…'), {enableHighAccuracy: true, maximumAge: 3000, timeout: 20000});
  try { AIM.stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: 'environment'}}, audio: false}); $('#aimVid').srcObject = AIM.stream; }
  catch (e) { $('#aimVid').srcObject = null; $('#aimNoCam').hidden = false; }
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch (e) {}
  AIM.raf = requestAnimationFrame(aimTick);
}
function aimStop() {
  AIM.on = false; cancelAnimationFrame(AIM.raf); $('#aim').hidden = true; $('#aimNoCam').hidden = true;
  removeEventListener('deviceorientationabsolute', onOrient); removeEventListener('deviceorientation', onOrient);
  if (AIM.watch != null) navigator.geolocation.clearWatch(AIM.watch); AIM.watch = null;
  AIM.stream?.getTracks().forEach(t => t.stop()); AIM.stream = null; try { wakeLock?.release(); } catch (e) {} wakeLock = null;
}
function aimMsg(t) { $('#aimMsg').textContent = t; $('#aimMsg').hidden = !t; }
function aimTick(ts) {
  if (!AIM.on) return; AIM.raf = requestAnimationFrame(aimTick);
  if (ts - AIM.lastUI < 120) return; AIM.lastUI = ts;
  if (!AIM.pos || AIM.head == null) return;
  const [lat, lon] = AIM.pos, H = AIM.head, c = cutoff(), W = innerWidth, FOV = 30;
  $('#aimInfo').textContent = `${Math.round(H)}° ${['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(H / 45) % 8]} · GPS ±${Math.round(AIM.acc || 0)} m`;
  const seen = [];
  for (const b of FLATS.b) {
    if (Math.abs(b[1] - lat) > 0.0045 || Math.abs(b[2] - lon) > 0.0075) continue;
    const d = dist(lat, lon, b[1], b[2]); if (d > 400 || d < 3) continue;
    const df = angDiff(bearing(lat, lon, b[1], b[2]), H); if (Math.abs(df) > FOV) continue;
    const pp = b[6].filter(t => t[1] && t[0] >= c).map(t => t[1]);
    seen.push({b, d, df, m: median(pp), n: pp.length});
  }
  seen.sort((x, y) => x.d - y.d);
  const tol = Math.max(8, Math.min(18, (AIM.acc || 10) / 2 + 6));
  const inCone = seen.filter(x => Math.abs(x.df) <= tol).sort((x, y) => x.d * (1 + Math.abs(x.df) / tol) - y.d * (1 + Math.abs(y.df) / tol));
  // etykiety (najbliższe 10)
  const short = x => { let t = x.b[4] ? x.b[4].replace(/^(Aleje|Aleja|Osiedle|Plac|Rondo)\s+/i, '') + ' ' + x.b[5] : 'budynek'; return t.length > 18 ? t.slice(0, 17) + '…' : t; };
  const rows = [], RH = 60, top0 = innerHeight * 0.12, nRows = Math.max(1, Math.floor((innerHeight * 0.52 - top0) / RH));
  const placed = seen.filter(x => x.m).slice(0, 12).map(x => { const lab = short(x), w = Math.min(170, lab.length * 7 + 22), px = Math.max(w / 2 + 4, Math.min(W - w / 2 - 4, W / 2 + x.df / FOV * W / 2));
    let r = 0; while (r < nRows && (rows[r] || []).some(q => Math.abs(q[0] - px) < (q[1] + w) / 2 + 6)) r++;
    if (r >= nRows) return null; (rows[r] ||= []).push([px, w]); return {...x, lab, px, py: innerHeight * 0.52 - r * RH}; }).filter(Boolean);
  $('#aimLabels').innerHTML = placed.map(x => { const px = x.px, py = x.py;
    return `<button type="button" class="aimlbl${AIM.target && AIM.target.b[0] === x.b[0] ? ' on' : ''}" data-id="${x.b[0]}" style="left:${px}px;top:${py}px;border-color:${colorFor(x.m, 'flat')}">${esc(x.lab)}<b>${x.m ? zl(x.m) + ' zł/m²' : '–'}</b><small>${Math.round(x.d / 10) * 10} m</small></button>`; }).join('');
  $('#aimLabels').querySelectorAll('.aimlbl').forEach(el => el.onclick = () => { const x = seen.find(s => s.b[0] === el.dataset.id); if (x) { AIM.target = x; AIM.cand = x.b[0]; aimCard(x, inCone); } });
  // wybór z przytrzymaniem ~0,7 s
  const top = inCone[0];
  if (!top) { if (!AIM.target) aimMsg(seen.length ? 'Skieruj celownik na budynek z etykietą.' : 'W tym kierunku nie ma budynków ze sprzedażami w promieniu 400 m.'); return; }
  aimMsg('');
  if (AIM.cand !== top.b[0]) { AIM.cand = top.b[0]; AIM.since = ts; return; }
  if (ts - AIM.since > 700 && (!AIM.target || AIM.target.b[0] !== top.b[0])) { AIM.target = top; aimCard(top, inCone); if (navigator.vibrate) navigator.vibrate(15); }
}
function aimCard(x, inCone) {
  const b = x.b, alt = inCone.filter(y => y.b[0] !== b[0]).slice(0, 3);
  $('#aimCard').innerHTML = `<div class="pmeta">${Math.round(x.d)} m · ${esc(FLATS.towns[b[3]])}</div>
   <div class="ptitle" style="font-size:20px">${b[4] ? (b[9] ? 'ok. ' : '') + 'ul. ' + esc(b[4]) + ' ' + esc(b[5]) : 'Budynek bez adresu'}</div>
   <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap"><span class="big" style="font-size:26px">${x.m ? zl(x.m) + ' zł/m²' : 'brak typowej ceny'}</span><span class="pmeta">mediana · ${periodLabel(state.time)}</span></div>${conf(x.n)}
   <div class="aimbtns"><button type="button" id="aimFull">Pełna karta</button><button type="button" id="aimVal" class="hot">Wyceń mieszkanie</button></div>
   ${alt.length ? `<div class="pmeta" style="margin-top:8px">Może chodziło o: ${alt.map(y => `<button type="button" class="aimalt" data-id="${y.b[0]}">${esc(y.b[4] ? y.b[4] + ' ' + y.b[5] : 'budynek')} (${Math.round(y.d)} m)</button>`).join(' ')}</div>` : ''}`;
  $('#aimFull').onclick = () => { aimStop(); openId(b[0], true); };
  $('#aimVal').onclick = () => { aimStop(); showValForm(b[0]); };
  $('#aimCard').querySelectorAll('.aimalt').forEach(el => el.onclick = () => { const y = inCone.find(s => s.b[0] === el.dataset.id); if (y) { AIM.target = y; AIM.cand = y.b[0]; aimCard(y, inCone); } });
}
class AimControl {
  onAdd() { const d = document.createElement('div'); d.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    d.innerHTML = '<button type="button" title="Celownik: skieruj telefon na budynek" style="width:auto;padding:0 10px;font:700 13px Archivo,sans-serif;color:#16213e">🎯 Celownik</button>';
    d.querySelector('button').onclick = aimStart; return d; }
  onRemove() {}
}

function startVal() {
  if (selId && selId[0] === 'b') { showValForm(selId); return; }
  wantVal = true;
  if (!state.kinds.has('flat')) { state.kinds.add('flat'); syncKinds(); redraw(); }
  $('#panel').innerHTML = `<div class="ptitle" style="margin-top:6px">Ile jest warte Twoje mieszkanie?</div>
   <p>Wpisz adres budynku w wyszukiwarce na górze albo kliknij budynek na mapie. Potem podasz metraż i gotowe.</p>
   <p class="note">Wycena liczy się w Twojej przeglądarce, nic nie zapisujemy.</p><button class="back" type="button" id="vcancel">← Anuluj</button>`;
  $('#vcancel').onclick = () => { wantVal = false; listView(); };
  mode = 'val'; sheet(mobile() ? 'half' : null); $('#q').focus();
}

function route() {
  const h = location.hash.slice(1);
  if (h.startsWith('b=')) { const b = FLATS.b.find(x => x[0] === h.slice(2)); if (b) { map.jumpTo({center: [b[2], b[1]], zoom: 16}); openId(b[0], true); } }
  else if (h.startsWith('w=')) { const q = new URLSearchParams(h); const b = FLATS.b.find(x => x[0] === q.get('w'));
    if (b) { map.jumpTo({center: [b[2], b[1]], zoom: 16}); const a = parseFloat(q.get('a')); a ? showValResult(b[0], {a, f: +(q.get('f') ?? -1), c: q.get('c') || ''}) : showValForm(b[0]); } }
  else if (h.startsWith('m=')) { const t = META.towns.find(t => t.slug === h.slice(2)); if (t) search(t.name); }
}

Promise.all([fetch('/data/meta.json').then(r => r.json()), fetch('/data/flats.json').then(r => r.json())]).then(([meta, flats]) => {
  META = meta; FLATS = flats; lastDate = meta.overall.last;
  headline(); legend(); chips(); sheetDrag();
  IDX = buildIndex();
  CUR = features();
  const gl = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } })();
  if (!gl || typeof maplibregl === 'undefined') {
    $('#panel').innerHTML = `<p class="hint">${gl ? 'Nie udało się wczytać biblioteki mapy. Odśwież stronę.' : 'Twoja przeglądarka nie wyświetla map 3D (WebGL jest wyłączony). Otwórz stronę w Chrome, Firefoksie, Safari lub Edge.'}</p>
      <p class="hint">Możesz też przeglądać ceny bez mapy: <a href="/m/">lista miejscowości i ulic</a>.</p>`;
    return;
  }
  map = new maplibregl.Map({container: 'map', style: 'https://tiles.openfreemap.org/styles/positron', center: [16.93, 52.41], zoom: mobile() ? 9.6 : 10.3, attributionControl: {compact: true}});
  map.addControl(new maplibregl.NavigationControl({showCompass: false}), 'top-left');
  map.addControl(new maplibregl.GeolocateControl({positionOptions: {enableHighAccuracy: true}, fitBoundsOptions: {maxZoom: 15}}), 'top-left');
  let fell = false;
  map.on('error', () => { if (!fell && !map.isStyleLoaded()) { fell = true; map.setStyle({version: 8, sources: {}, layers: [{id: 'bg', type: 'background', paint: {'background-color': '#efe9e1'}}]}); } });
  map.on('load', () => {
    map.addSource('pts', {type: 'geojson', data: CUR});
    map.addSource('ring', {type: 'geojson', data: {type: 'FeatureCollection', features: []}});
    map.addSource('here', {type: 'geojson', data: {type: 'FeatureCollection', features: []}});
    map.addSource('orto', {type: 'raster', tileSize: 256, maxzoom: 19, attribution: 'Ortofotomapa © <a href="https://www.geoportal.gov.pl" target="_blank" rel="noopener">GUGiK</a>',
      tiles: ['https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMTS/StandardResolution?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTOFOTOMAPA&STYLE=default&FORMAT=image/jpeg&TILEMATRIXSET=EPSG:3857&TILEMATRIX=EPSG:3857:{z}&TILEROW={y}&TILECOL={x}']});
    map.addLayer({id: 'orto', type: 'raster', source: 'orto', layout: {visibility: 'none'}, paint: {'raster-fade-duration': 150}});
    map.addControl(new SatControl(), 'top-left');
    if (matchMedia('(pointer: coarse)').matches) map.addControl(new AimControl(), 'top-left');
    map.addLayer({id: 'ring-f', type: 'fill', source: 'ring', paint: {'fill-color': CORAL, 'fill-opacity': 0.06}});
    map.addLayer({id: 'ring-l', type: 'line', source: 'ring', paint: {'line-color': CORAL, 'line-width': 2, 'line-dasharray': [2, 1.5]}});
    const radP = d => ['interpolate', ['linear'], ['zoom'], 9, ['+', ['*', ['get', 'r'], 0.35], d], 13, ['+', ['*', ['get', 'r'], 0.7], d], 16, ['+', ['get', 'r'], d]], rad = radP(0);
    map.addLayer({id: 'pts', type: 'circle', source: 'pts', paint: {
      'circle-color': ['case', ['==', ['get', 'k'], 'plot'], 'rgba(0,0,0,0)', ['get', 'c']], 'circle-radius': rad,
      'circle-stroke-color': ['match', ['get', 'k'], 'house', '#ffffff', 'plot', ['get', 'c'], '#1b1a19'],
      'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 10, ['match', ['get', 'k'], 'house', 1.2, 'plot', 2, 0], 14, ['match', ['get', 'k'], 'house', 2.2, 'plot', 3, 0.8]], 'circle-opacity': 0.92}});
    map.addLayer({id: 'hov', type: 'circle', source: 'pts', filter: ['==', ['get', 'id'], ''], paint: {'circle-color': 'rgba(0,0,0,0)', 'circle-radius': radP(5), 'circle-stroke-color': INK, 'circle-stroke-width': 2.5}});
    map.addLayer({id: 'sel', type: 'circle', source: 'pts', filter: ['==', ['get', 'id'], ''], paint: {'circle-color': 'rgba(0,0,0,0)', 'circle-radius': radP(6), 'circle-stroke-color': CORAL, 'circle-stroke-width': 3.5}});
    map.addLayer({id: 'here-h', type: 'circle', source: 'here', paint: {'circle-radius': 16, 'circle-color': '#2a7fff', 'circle-opacity': 0.18}});
    map.addLayer({id: 'here', type: 'circle', source: 'here', paint: {'circle-radius': 7, 'circle-color': '#2a7fff', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5}});
    const pop = new maplibregl.Popup({closeButton: false, closeOnClick: false, offset: 8});
    map.on('mouseenter', 'pts', e => { if (matchMedia('(hover: none)').matches) return; map.getCanvas().style.cursor = 'pointer'; const p = e.features[0].properties;
      pop.setLngLat(e.lngLat).setHTML(`<b>${esc(p.t)}</b>${p.m ? '<br>' + fmtV(p.k, p.m) + (p.k === 'flat' ? ' · ' + p.n + ' sprzedaży' : '') : ''}`).addTo(map); });
    map.on('mouseleave', 'pts', () => { map.getCanvas().style.cursor = ''; pop.remove(); });
    map.on('click', 'pts', e => openId(e.features[0].properties.id, mobile()));
    let tm; map.on('moveend', () => { clearTimeout(tm); tm = setTimeout(() => { if (mode === 'list') listView(); }, 150); });
    ready = true; listView();
    route();
  });
  document.querySelectorAll('#segKind button').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.v; if (state.kinds.has(k)) { if (state.kinds.size > 1) state.kinds.delete(k); } else state.kinds.add(k);
    syncKinds(); mode = 'list'; history.replaceState(null, '', location.pathname); redraw(); }));
  $('#selTime').addEventListener('change', e => { state.time = e.target.value; syncControls(); mode === 'card' && selId?.[0] === 'b' ? (redraw(), showFlat(selId)) : redraw(); });
  $('#selMkt').addEventListener('change', e => { state.mkt = e.target.value; syncControls(); mode === 'card' && selId?.[0] === 'b' ? (redraw(), showFlat(selId)) : redraw(); });
  $('#vbtn').onclick = startVal;
  $('#nbtn').onclick = startNear;
  $('#paxSay').onclick = () => lastCalc && speak(lastCalc);
  $('#paxX').onclick = () => paxStop();
  $('#aimX').onclick = () => aimStop();
  document.addEventListener('visibilitychange', async () => { if (paxOn && document.visibilityState === 'visible') { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch (e) {} } });
  // filtry w panelu (telefon)
  const dlg = $('#fdlg'), cnt = () => { const n = features({kinds: state.kinds, time: $('#selTime2').value, mkt: $('#selMkt2').value}).features.length; $('#fgo').textContent = `Pokaż ${zl(n)} ${state.kinds.size === 1 && state.kinds.has('flat') ? 'budynków' : 'punktów na mapie'}`; };
  $('#fbtn').onclick = async () => { for (const k of kinds()) await loadKind(k); syncControls(); cnt(); dlg.showModal(); };
  $('#selTime2').onchange = cnt; $('#selMkt2').onchange = cnt;
  $('#fgo').onclick = () => { state.time = $('#selTime2').value; state.mkt = $('#selMkt2').value; syncControls(); dlg.close(); mode = 'list'; redraw(); };
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  // wyszukiwarka
  const q = $('#q');
  q.addEventListener('input', () => { acItems = suggest(q.value); acSel = acItems.length ? 0 : -1; renderAc(); });
  q.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!acItems.length) return; e.preventDefault(); acSel = (acSel + (e.key === 'ArrowDown' ? 1 : -1) + acItems.length) % acItems.length; renderAc(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (acItems[acSel]) pick(acItems[acSel]); }
    else if (e.key === 'Escape') { $('#ac').hidden = true; q.setAttribute('aria-expanded', 'false'); }
  });
  q.addEventListener('blur', () => setTimeout(() => { $('#ac').hidden = true; q.setAttribute('aria-expanded', 'false'); }, 120));
  q.addEventListener('focus', () => { if (q.value.trim()) { acItems = suggest(q.value); renderAc(); } });
  addEventListener('keydown', e => { if (e.key === '/' && document.activeElement !== q && !e.target.closest('input,select,textarea')) { e.preventDefault(); q.focus(); } });
  addEventListener('hashchange', route);
}).catch(err => { console.error(err); $('#panel').innerHTML = '<p class="hint">Nie udało się wczytać danych. Odśwież stronę.</p>'; });
}
