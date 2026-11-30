{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const zl = n => n == null ? '–' : Math.round(n).toLocaleString('pl-PL').replace(/ /g, ' ');
const zlk = n => n == null ? '–' : n >= 1e6 ? (n / 1e6).toLocaleString('pl-PL', {maximumFractionDigits: 2}) + ' mln zł' : zl(n) + ' zł';
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const fmtD = d => d ? d.split('-').reverse().join('.') : '–';
const slug = s => s.replace(/ł/g, 'l').replace(/Ł/g, 'L').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const MKT = {P: 'od dewelopera', W: 'z drugiej ręki', '?': 'rynek nieznany'};
const PARTY = {F: 'osoba prywatna', P: 'firma', G: 'gmina', S: 'Skarb Państwa', I: 'inny'};
const RAMP = ['#0d7680', '#4f9f93', '#b5b48c', '#e3a066', '#cf5a4e', '#990f3d'];
const STEPS = {
  flat: [[8000, '<8 tys. zł/m²'], [10000, '8–10 tys.'], [12000, '10–12 tys.'], [14000, '12–14 tys.'], [17000, '14–17 tys.'], [1e9, '>17 tys. zł/m²']],
  house: [[700000, '<0,7 mln zł'], [900000, '0,7–0,9 mln'], [1100000, '0,9–1,1 mln'], [1400000, '1,1–1,4 mln'], [1800000, '1,4–1,8 mln'], [1e12, '>1,8 mln zł']],
  plot: [[250, '<250 zł/m²'], [400, '250–400'], [550, '400–550'], [700, '550–700'], [900, '700–900'], [1e9, '>900 zł/m²']],
};
const colorFor = (v, k) => { if (v == null) return '#9a8f89'; const st = STEPS[k]; for (let i = 0; i < st.length; i++) if (v < st[i][0]) return RAMP[i]; return RAMP[5]; };

let META, FLATS, HOUSES, PLOTS, map, state = {kind: 'flat', time: '24', mkt: ''};
const chunkCache = {};
let lastDate = '2026-12-01';
const cutoff = () => { if (state.time === 'all') return '0000'; const d = new Date(lastDate); d.setMonth(d.getMonth() - (+state.time)); return d.toISOString().slice(0, 7); };

function kpis() {
  const o = META.overall, ch = o.med12 && o.medPrev ? (o.med12 / o.medPrev - 1) * 100 : null;
  const pzn = META.towns.find(t => t.name === 'Poznań');
  $('#headline').textContent = `Mieszkanie w Poznaniu i okolicach: ok. ${zl(Math.round(o.med12 / 100) * 100)} zł za metr`;
  const k = [
    [zl(o.med12) + ' zł/m²', `mediana z ${zl(o.n12)} sprzedaży mieszkań w ostatnich 12 miesiącach`],
    [(ch > 0 ? '+' : '') + (ch ?? 0).toFixed(1).replace('.', ',') + '%', `zmiana r/r (rok wcześniej ${zl(o.medPrev)} zł/m²)`, ch > 0 ? 'up' : ''],
    [pzn ? zl(pzn.med12) + ' zł/m²' : '–', 'sam Poznań, 12 miesięcy'],
    [zl(o.nAll), `sprzedaży mieszkań od 2022, ${zl(o.nHouses)} domów, ${zl(o.nPlots)} działek`],
  ];
  $('#kpis').innerHTML = k.map(([b, t, c]) => `<div class="kpi"><b class="${c || ''}">${esc(b)}</b><span>${esc(t)}</span></div>`).join('');
}

function flatFeature(b) {
  const c = cutoff();
  const tx = b[6].filter(t => t[0] >= c && (!state.mkt || t[2] === state.mkt));
  if (!tx.length) return null;
  const m = median(tx.filter(t => t[1]).map(t => t[1]));
  return {type: 'Feature', geometry: {type: 'Point', coordinates: [b[2], b[1]]},
    properties: {id: b[0], c: colorFor(m, 'flat'), r: Math.min(4 + Math.sqrt(tx.length) * 1.5, 16), m: m || 0, n: tx.length,
      t: (b[4] ? b[4] + ' ' + b[5] : 'budynek') + ', ' + FLATS.towns[b[3]]}};
}

async function loadKind(k) {
  if (k === 'house' && !HOUSES) HOUSES = await (await fetch('/data/houses.json')).json();
  if (k === 'plot' && !PLOTS) PLOTS = await (await fetch('/data/plots.json')).json();
}

function features() {
  const c = cutoff(), k = state.kind, out = [];
  if (k === 'flat') { for (const b of FLATS.b) { const f = flatFeature(b); if (f) out.push(f); } }
  else if (k === 'house') {
    HOUSES.forEach((h, i) => { if (h[0].slice(0, 7) < c || (state.mkt && h[5] !== state.mkt)) return;
      out.push({type: 'Feature', geometry: {type: 'Point', coordinates: [h[12], h[11]]}, properties: {id: 'h' + i, c: h[7] || !h[14] ? '#9a8f89' : colorFor(h[1], 'house'), r: 6, t: (h[9] ? h[9] + ' ' + h[10] : 'dom') + ', ' + h[8]}}); });
  } else {
    PLOTS.forEach((p, i) => { if (p[0].slice(0, 7) < c || (state.mkt && p[5] !== state.mkt)) return;
      const typ = p[14];
      out.push({type: 'Feature', geometry: {type: 'Point', coordinates: [p[12], p[11]]}, properties: {id: 'p' + i, c: typ ? colorFor(p[13], 'plot') : '#9a8f89', r: typ ? 6 : 3.5, t: 'dz. ' + (p[10] || '').split(',')[0] + ', ' + p[8]}}); });
  }
  return {type: 'FeatureCollection', features: out};
}

function legend() {
  const k = state.kind;
  $('#legend').innerHTML = STEPS[k].map((s, i) => `<span><i style="background:${RAMP[i]}"></i>${esc(s[1])}</span>`).join('') +
    `<span><i style="background:#9a8f89"></i>${k === 'flat' ? 'brak typowej ceny' : k === 'plot' ? 'droga / udział / nietypowa' : 'udział / nietypowa'}</span>` +
    `<span>${k === 'flat' ? 'Kolor: mediana zł/m² w budynku, wielkość: liczba sprzedaży' : k === 'house' ? 'Kolor: cena całego domu z działką' : 'Kolor: cena za m² działki'}</span>`;
}

async function redraw() { await loadKind(state.kind); map.getSource('pts').setData(features()); legend(); }

function intro() {
  const o = META.overall;
  $('#panel').innerHTML = `<div class="pmeta">Poznań i powiat poznański</div><div class="ptitle">Kliknij kropkę na mapie</div>
  <p class="hint">Zobaczysz każdą sprzedaż w budynku: datę, metraż, piętro i cenę z aktu notarialnego. Na górze zmienisz okres i rynek.</p>
  <h3 style="margin:16px 0 6px">Najwięcej sprzedaży</h3><table><tbody>${META.towns.filter(t => t.n12).sort((a, b) => b.n12 - a.n12).slice(0, 14).map(t =>
    `<tr><td><a href="/m/${t.slug}/">${esc(t.name)}</a></td><td class="n">${zl(t.med12)} zł/m²</td><td class="n hint">${t.n12}</td></tr>`).join('')}</tbody></table>
  <p class="hint">Dane do ${fmtD(o.last)}. <a href="/odsprzedaze.html">${zl(o.nFlips)} szybkich odsprzedaży</a> w rejestrze.</p>`;
}

function cmp(rows) {
  const v = rows.map(r => r[1]).filter(Boolean), max = Math.max(...v), min = Math.min(...v) * 0.85;
  return `<div class="cmp">${rows.map(([l, x]) => `<div><span>${esc(l)}</span><span class="tr"><i style="width:${x ? Math.max(4, (x - min) / (max - min || 1) * 100) : 0}%"></i></span><em>${x ? zl(x) : '–'}</em></div>`).join('')}</div>`;
}

async function showFlat(bid) {
  const b = FLATS.b.find(x => x[0] === bid); if (!b) return;
  const ch = b[8];
  if (!chunkCache[ch]) chunkCache[ch] = await (await fetch('/data/b/' + ch + '.json')).json();
  const tx = chunkCache[ch][bid] || [];
  const town = FLATS.towns[b[3]], tm = META.towns.find(t => t.name === town) || {};
  const c = cutoff().slice(0, 7);
  const typ = tx.filter(t => t[8] && t[0].slice(0, 7) >= c).map(t => t[7]);
  const m = median(typ);
  const rows = tx.map(t => {
    const notes = [];
    if (!t[8]) notes.push(t[10] ? 'sprzedaż udziału ' + t[10] : t[6] === 'G' || t[6] === 'S' ? 'sprzedaż przez ' + PARTY[t[6]] : 'nietypowa, pominięta w medianie');
    if (t[9]) notes.push('cała umowa ' + zl(t[9]) + ' zł (np. z miejscem postojowym)');
    if (t[11]) notes.push('ten lokal sprzedano ponownie w ciągu 2 lat');
    return `<tr style="${t[8] ? '' : 'opacity:.55'}"><td>${fmtD(t[0])}<span class="note"><span class="chip ${t[5]}">${MKT[t[5]] || ''}</span>${t[11] ? ' <span class="chip F">odsprzedaż</span>' : ''}</span></td>
      <td class="n">${String(t[2]).replace('.', ',')} m²<span class="note">${t[3] ? 'kond. ' + esc(t[3]) : ''}${t[4] ? ' · ' + t[4] + ' izby' : ''}</span></td>
      <td class="n">${zlk(t[1])}<span class="note">${t[7] ? zl(t[7]) + ' zł/m²' : ''}</span>${notes.length ? `<span class="note" style="text-align:left;white-space:normal">${esc(notes.join('; '))}</span>` : ''}</td></tr>`;
  }).join('');
  $('#panel').innerHTML = `<div class="pmeta">Budynek · <a href="/m/${slug(town)}/">${esc(town)}</a></div>
   <div class="ptitle">${b[4] ? (b[9] ? 'ok. ' : '') + 'ul. ' + esc(b[4]) + ' ' + esc(b[5]) : 'Budynek bez adresu w rejestrze'}</div>${b[9] ? '<p class="note">Adres dopasowany do najbliższego punktu adresowego. Rejestr cen nie podaje adresu dla tego budynku.</p>' : ''}
   <div class="big">${m ? zl(m) + ' zł/m²' : 'brak typowej ceny'}</div>
   <div class="pmeta">mediana z ${typ.length} typowych sprzedaży w wybranym okresie · ${tx.length} wpisów od 2022</div>
   ${cmp([['Ten budynek', m], [town, tm.med12], ['Poznań i okolice', META.overall.med12]])}
   ${b[4] ? `<p class="hint"><a href="/m/${slug(town)}/${slug(b[4])}/">Wszystkie budynki przy ul. ${esc(b[4])} →</a></p>` : ''}
   <table><thead><tr><th>Data</th><th class="n">Metraż</th><th class="n">Cena</th></tr></thead><tbody>${rows}</tbody></table>`;
  $('#panel').scrollTop = 0;
}

function showHouse(i) {
  const h = HOUSES[i];
  const ppm = h[2] ? Math.round(h[1] / h[2]) : null;
  $('#panel').innerHTML = `<div class="pmeta">Dom / nieruchomość zabudowana · ${fmtD(h[0])} · <a href="/m/${slug(h[8])}/">${esc(h[8])}</a></div>
  <div class="ptitle">${h[9] ? 'ul. ' + esc(h[9]) + ' ' + esc(h[10]) : 'Nieruchomość bez adresu w rejestrze'}</div>
  <div class="big">${zlk(h[1])}</div><div class="pmeta"><span class="chip ${h[5]}">${MKT[h[5]] || ''}</span> · sprzedał(a): ${PARTY[h[6]] || 'inny'}${h[7] ? ' · udział ' + esc(h[7]) : ''}</div>
  <table style="margin-top:12px"><tbody><tr><td>Powierzchnia budynku</td><td class="n">${h[2] ? zl(h[2]) + ' m²' : 'nie podano'}</td></tr>
  <tr><td>Działka</td><td class="n">${h[3] ? zl(h[3] * 10000) + ' m²' : '–'}</td></tr><tr><td>Cena za m² budynku</td><td class="n">${ppm ? zl(ppm) + ' zł' : '–'}</td></tr>
  <tr><td>Rodzaj budynku</td><td class="n">${esc(h[4] || '–')}</td></tr></tbody></table>${h[13] ? `<p class="hint">Uwagi z rejestru: ${esc(h[13])}</p>` : ''}
  <p class="hint">Cena obejmuje budynek razem z gruntem.</p>`;
}

function showPlot(i) {
  const p = PLOTS[i];
  $('#panel').innerHTML = `<div class="pmeta">Działka · ${fmtD(p[0])} · <a href="/m/${slug(p[8])}/">${esc(p[8])}</a></div>
  <div class="ptitle">Dz. nr ${esc((p[10] || '–').replace(/,/g, ', '))}</div>
  <div class="big">${p[14] ? zl(p[13]) + ' zł/m²' : zlk(p[1])}</div><div class="pmeta">${p[14] ? 'cena ' + zlk(p[1]) + ' · ' : ''}<span class="chip ${p[5]}">${MKT[p[5]] || ''}</span> · sprzedał(a): ${PARTY[p[6]] || 'inny'}</div>
  <table style="margin-top:12px"><tbody><tr><td>Powierzchnia</td><td class="n">${p[2] ? zl(p[2]) + ' m²' : '–'}</td></tr><tr><td>Udział</td><td class="n">${p[7] ? esc(p[7]) : 'całość'}</td></tr>
  <tr><td>Plan miejscowy</td><td>${esc((p[3] || 'brak danych').replace(/([A-Z])/g, ' $1').toLowerCase())}</td></tr><tr><td>Ulica</td><td>${esc(p[9] || '–')}</td></tr></tbody></table>
  ${p[16] ? `<p class="hint">Uwagi z rejestru: ${esc(p[16])}</p>` : ''}${p[14] ? '' : `<p class="hint">Ta sprzedaż nie pokazuje rynkowej ceny ziemi: ${p[15] ? 'to droga albo udział w drodze dojazdowej.' : p[7] ? 'sprzedano tylko udział.' : 'cena jest nietypowa albo działka bardzo mała.'}</p>`}`;
}

function search(v) {
  v = v.trim().toLowerCase(); if (!v) return;
  const town = META.towns.find(t => t.name.toLowerCase() === v);
  let pts = [];
  if (town) pts = FLATS.b.filter(b => FLATS.towns[b[3]] === town.name).map(b => [b[2], b[1]]);
  else { const [ul, tn] = v.split(',').map(s => s.trim()); pts = FLATS.b.filter(b => b[4].toLowerCase() === ul && (!tn || FLATS.towns[b[3]].toLowerCase() === tn)).map(b => [b[2], b[1]]); }
  if (!pts.length) { $('#panel').innerHTML = '<p class="hint">Nie znaleziono. Wpisz nazwę miejscowości albo ulicę, np. „Kminkowa, Plewiska”.</p>'; return; }
  const bb = pts.reduce((a, p) => [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])], [180, 90, -180, -90]);
  map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], {padding: 40, maxZoom: 16});
}

function route() {
  const h = location.hash.slice(1);
  if (h.startsWith('b=')) { const b = FLATS.b.find(x => x[0] === h.slice(2)); if (b) { map.jumpTo({center: [b[2], b[1]], zoom: 17}); showFlat(b[0]); } }
  else if (h.startsWith('m=')) { const t = META.towns.find(t => t.slug === h.slice(2)); if (t) search(t.name); }
}

Promise.all([fetch('/data/meta.json').then(r => r.json()), fetch('/data/flats.json').then(r => r.json())]).then(([meta, flats]) => {
  META = meta; FLATS = flats; lastDate = meta.overall.last;
  kpis(); intro(); legend();
  const opts = new Set(META.towns.map(t => t.name));
  for (const b of FLATS.b) if (b[4]) opts.add(b[4] + ', ' + FLATS.towns[b[3]]);
  $('#ql').innerHTML = [...opts].slice(0, 6000).map(o => `<option value="${esc(o)}">`).join('');
  map = new maplibregl.Map({container: 'map', style: 'https://tiles.openfreemap.org/styles/positron', center: [16.93, 52.41], zoom: 10.3, attributionControl: {compact: true}});
  map.addControl(new maplibregl.NavigationControl({showCompass: false}), 'top-left');
  let fell = false;
  map.on('error', () => { if (!fell && !map.isStyleLoaded()) { fell = true; map.setStyle({version: 8, sources: {}, layers: [{id: 'bg', type: 'background', paint: {'background-color': '#efe9e1'}}]}); } });
  map.on('load', () => {
    map.addSource('pts', {type: 'geojson', data: features()});
    map.addLayer({id: 'pts', type: 'circle', source: 'pts', paint: {
      'circle-color': ['get', 'c'], 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, ['*', ['get', 'r'], 0.35], 13, ['*', ['get', 'r'], 0.7], 16, ['get', 'r']],
      'circle-stroke-color': '#1b1a19', 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 10, 0, 14, 0.8], 'circle-opacity': 0.9}});
    const pop = new maplibregl.Popup({closeButton: false, closeOnClick: false, offset: 8});
    map.on('mouseenter', 'pts', e => { map.getCanvas().style.cursor = 'pointer'; const p = e.features[0].properties; pop.setLngLat(e.lngLat).setHTML(`<b>${esc(p.t)}</b>${p.m ? '<br>' + zl(p.m) + ' zł/m² · ' + p.n + ' sprzedaży' : ''}`).addTo(map); });
    map.on('mouseleave', 'pts', () => { map.getCanvas().style.cursor = ''; pop.remove(); });
    map.on('click', 'pts', e => { const id = e.features[0].properties.id; if (id[0] === 'b') { history.replaceState(null, '', '#b=' + id); showFlat(id); } else if (id[0] === 'h') showHouse(+id.slice(1)); else showPlot(+id.slice(1)); if (innerWidth < 900) $('#panel').scrollIntoView({behavior: 'smooth'}); });
    route();
  });
  document.querySelectorAll('#segKind button').forEach(b => b.addEventListener('click', () => {
    state.kind = b.dataset.v; document.querySelectorAll('#segKind button').forEach(x => x.setAttribute('aria-pressed', x === b)); redraw(); intro(); }));
  $('#selTime').addEventListener('change', e => { state.time = e.target.value; redraw(); });
  $('#selMkt').addEventListener('change', e => { state.mkt = e.target.value; redraw(); });
  $('#q').addEventListener('change', e => search(e.target.value));
  addEventListener('hashchange', route);
}).catch(() => { $('#panel').innerHTML = '<p class="hint">Nie udało się wczytać danych. Odśwież stronę.</p>'; });
}
