/* Metrus: wycena mieszkania metodą porównawczą.
   Dane: FLATS.b = [bid, lat, lon, townIdx, ul, nr, tx[], flip, chunk, approx],
   tx = [ym, ppm (0 = nietypowa), rynek, metraż, piętro (-1 nieznane)].
   Działa w przeglądarce i w Node (test trafności). */
(function (root) {
  const COS = Math.cos(52.4 * Math.PI / 180);
  const dist = (la1, lo1, la2, lo2) => Math.hypot((lo2 - lo1) * COS * 111320, (la2 - la1) * 110540);
  const ymNum = ym => (+ym.slice(0, 4)) * 12 + (+ym.slice(5, 7)) - 1;
  const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  function wq(items, q) { // ważony kwantyl z [wartość, waga]
    const s = [...items].sort((a, b) => a[0] - b[0]), tot = s.reduce((a, x) => a + x[1], 0);
    let acc = 0; for (const [v, w] of s) { acc += w; if (acc >= q * tot) return v; } return s[s.length - 1][0];
  }

  // indeks cen: mediana kwartalna w okolicy (fallback: cały obszar), wygładzona
  function priceIndex(FLATS, lat, lon, asOf, radius) {
    const qOf = m => Math.floor(m / 3), byQ = {}, all = {};
    for (const b of FLATS.b) {
      const near = dist(lat, lon, b[1], b[2]) <= radius;
      for (const t of b[6]) { if (!t[1]) continue; const m = ymNum(t[0]); if (m > asOf) continue; const q = qOf(m);
        (all[q] ||= []).push(t[1]); if (near) (byQ[q] ||= []).push(t[1]); }
    }
    const raw = {}; for (const q in all) raw[q] = (byQ[q]?.length >= 30 ? median(byQ[q]) : median(all[q]) * localRatio()) ;
    function localRatio() { const a = [], b = []; for (const q in byQ) if (byQ[q].length >= 5) { a.push(median(byQ[q])); b.push(median(all[q])); } return a.length ? median(a.map((x, i) => x / b[i])) : 1; }
    const qs = Object.keys(raw).map(Number).sort((a, b) => a - b), sm = {};
    qs.forEach((q, i) => { const w = [raw[qs[i - 1]], raw[q], raw[qs[i + 1]]].filter(Boolean); sm[q] = median(w); });
    const last = sm[qs[qs.length - 1]];
    return m => { const q = Math.floor(m / 3); const v = sm[q] ?? sm[qs.find(x => x >= q)] ?? last; return last / v; };
  }

  /* opts: {lat, lon, bid, area, floor(-1), cond: ''|'remont'|'standard'|'po', asOf: 'YYYY-MM', exclude(b, t) -> bool} */
  function valuate(FLATS, o) {
    const asOf = ymNum(o.asOf), A = o.area, F = o.floor ?? -1;
    const idx = o.index || priceIndex(FLATS, o.lat, o.lon, asOf, 2500);
    let comps = [];
    for (const R of [700, 1200, 2000, 3000]) {
      comps = []; const seen = new Set();
      for (const b of FLATS.b) {
        if (Math.abs(b[1] - o.lat) > R / 110000) continue;
        const d = b[0] === o.bid ? 0 : dist(o.lat, o.lon, b[1], b[2]); if (d > R) continue;
        for (const t of b[6]) {
          if (!t[1] || !t[3]) continue; const m = ymNum(t[0]); if (m > asOf || asOf - m > 42) continue;
          if (o.exclude && o.exclude(b, t)) continue;
          const k = b[0] + t[0] + t[1] + t[3]; if (seen.has(k)) continue; seen.add(k);
          const r = t[3] / A; if (r < 0.6 || r > 1.65) continue;
          const wd = b[0] === o.bid ? 6 : Math.exp(-d / 300);
          const wa = Math.exp(-Math.abs(Math.log(r)) / 0.22);
          const wt = Math.exp(-(asOf - m) / 12);
          const wf = F >= 0 && t[4] >= 0 ? Math.exp(-Math.abs(F - t[4]) / 6) : 1;
          const wm = t[2] === 'P' ? 0.75 : 1;
          comps.push({b, t, d, adj: t[1] * idx(m), w: wd * wa * wt * wf * wm});
        }
      }
      const sw = comps.reduce((a, c) => a + c.w, 0), sw2 = comps.reduce((a, c) => a + c.w * c.w, 0);
      if (comps.length >= 8 && sw * sw / sw2 >= 6) break;
    }
    if (comps.length < 3) return null;
    const items = comps.map(c => [c.adj, c.w]);
    const sw = comps.reduce((a, c) => a + c.w, 0), sw2 = comps.reduce((a, c) => a + c.w * c.w, 0), nEff = sw * sw / sw2;
    let ppm = wq(items, 0.5), lo = wq(items, 0.2), hi = wq(items, 0.8);
    lo = Math.min(lo, ppm * 0.96); hi = Math.max(hi, ppm * 1.04);
    const cf = {remont: 0.93, po: 1.05}[o.cond] || 1; ppm *= cf; lo *= cf; hi *= cf;
    const spread = (hi - lo) / ppm, same = comps.filter(c => c.b[0] === o.bid).length;
    const conf = nEff >= 12 && spread <= 0.2 ? 3 : nEff >= 6 && spread <= 0.32 ? 2 : 1;
    const r1k = v => Math.round(v / 1000) * 1000;
    return {ppm: Math.round(ppm), lo: Math.round(lo), hi: Math.round(hi), value: r1k(ppm * A), vlo: r1k(lo * A), vhi: r1k(hi * A),
      conf, nEff: Math.round(nEff), n: comps.length, same, comps: comps.sort((a, b) => b.w - a.w).slice(0, 10)};
  }
  const api = {valuate, priceIndex, ymNum, dist};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MetrusWycena = api;
})(typeof window !== 'undefined' ? window : globalThis);
