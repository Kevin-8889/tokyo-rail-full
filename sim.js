/* 模擬核心：路線、速限、號誌、列車物理、評分。與畫面無關，可用 node 單獨測試。
   距離單位公尺、速度 m/s。s 是沿行進方向的里程，列車位置指車頭。 */
const DS = 10, CH = 100, KMH = 3.6, OPP = 3.8;
const AL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz012345678';
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function mulberry(a){ return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function boxBlur(a, r){ const n = a.length, o = Float64Array.from(a); let s = 0; for (let i = -r; i <= r; i++) s += o[clamp(i, 0, n - 1)]; for (let i = 0; i < n; i++) { a[i] = s / (2 * r + 1); s += o[clamp(i + r + 1, 0, n - 1)] - o[clamp(i - r, 0, n - 1)]; } }

/* ---------- 路線目錄 ---------- */
const LINES = {};
for (const id in RAIL) {
  const q = RAIL[id], m = LM[id], st = q.st.map((a, i) => ({ n: a[0], r: a[1], z: a[2], km: a[3], x: a[4], y: a[5], i, tip: TIPS[a[0]] || '' }));
  const L = LINES[id] = { id, name: q.n.replace(/（.*/, ''), zh: (q.z || q.n).replace(/[（(].*/, ''), st, k: q.k, u: q.u, h0: q.h0, map: q.m, ...m, kind: m.kind || 'rail', cars: q.cars || 2, car: m.car || 20, acc: m.acc || .9 };
  if (id === 'YokohamaMunicipal.Blue') L.name = '横浜市営 ブルーライン', L.zh = '橫濱地鐵藍線'; if (id === 'YokohamaMunicipal.Green') L.name = '横浜市営 グリーンライン', L.zh = '橫濱地鐵綠線'; if (id === 'Enoden.Enoden') L.name = '江ノ電', L.zh = '江之島電鐵'; if (id === 'Toei.Arakawa') L.name = '都電荒川線', L.zh = '都電荒川線'; if (id === 'Tobu.TobuSkytree') L.zh = '晴空塔線'; if (id === 'Tobu.TobuUrbanPark') L.zh = '都市公園線'; if (id === 'TokyoMonorail.HanedaAirport') L.name = '東京モノレール', L.zh = '東京單軌電車';
  const lum = c => { const n = parseInt(c.slice(1), 16), f = v => (v /= 255) <= .04 ? v / 12.9 : ((v + .055) / 1.055) ** 2.4; return .2126 * f(n >> 16) + .7152 * f(n >> 8 & 255) + .0722 * f(n & 255); };
  const own = /^(metro|toei|jre|kana)$/.test(m.co); L.co = m.co || 'thru'; L.clr = m.clr || (own ? q.c : CO[L.co].c); L.ink = own ? (1.05 / (lum(L.clr) + .05) >= 3.6 ? '#fff' : '#14181b') : CO[L.co].ink; L.map = q.m;
  const P0 = m.def || 'g'; L.codes = st.map(() => P0); L.cap = st.map(() => 999); for (const t of (m.el || '').split(' ').filter(Boolean)) { const [r, c] = t.split(':'), [a, b] = r.split('~').map(n => st.findIndex(s => s.n === n)); for (let i = Math.min(a, b); i <= Math.max(a, b); i++) L.codes[i] = c; }
  st.forEach(a => { a.c = L.clr; a.ink = L.ink; a.ln = L.name; a.lz = L.zh; });
  for (const t of (m.caps || '').split(' ').filter(Boolean)) { const [r, v] = t.split(':'), [a, b] = r.split('~').map(n => st.findIndex(s => s.n === n)); for (let i = a; i < b; i++) L.cap[i] = +v; }
  if (q.pt) { L.over = 1; L.rv = {}; L.mt = {}; const sea = [], up = []; L.pt = q.pt.map(([id, i], k) => ({ L: LINES[id], a: i, b: k + 1 < q.pt.length ? q.pt[k + 1][1] : st.length - 1 }));
    for (const { L: B, a, b } of L.pt) { const ix = n => { for (let i = a; i <= b; i++) if (st[i].n === n) return i; return -1; }; for (let i = a; i <= b; i++) { const j = B.st.findIndex(s => s.n === st[i].n), s = B.st[j]; if (i > a || !a) { st[i].c = B.clr; st[i].ink = B.ink; } if (i > a || !a) L.codes[i] = B.codes[j]; if (i < b) { L.cap[i] = B.v; st[i].ln = B.name; st[i].lz = B.zh; } }
      for (const k of ['rv', 'mt']) for (const x in B[k] || {}) { const [p, q2] = x.split('-').map(ix); if (p >= 0 && q2 >= 0 && Math.abs(p - q2) === 1) L[k][x] = B[k][x]; } for (const t of (B.sea || '').split(' ').filter(Boolean)) { const [r, c] = t.split(':'), [p, q2] = r.split('~').map(ix); if (p >= 0 && q2 >= 0) sea.push(p <= q2 ? t : r.split('~').reverse().join('~') + ':' + (c === 'W' ? c : c === 'L' ? 'R' : 'L')); } for (const t of (B.up || '').split(' ').filter(Boolean)) if (t.split('~').every(n => ix(n) >= 0)) up.push(t); }
    L.sea = sea.join(' '); L.up = up.join(' '); L.noLocal = 0; L.rvr = 1; }
  L.svc = []; if (q.sv) for (const [n, z, c, s] of q.sv) L.svc.push({ key: n, n, z, c, stops: s }); for (const [t, c, s] of q.ty) if (s.length > 1 && !L.svc.some(v => v.key === t || (v.stops ? v.stops.length : st.length) === s.length && (v.stops || st.map((_, i) => i)).every((x, i) => x === s[i]))) L.svc.push({ key: t, n: TYPE[t][0], z: TYPE[t][1], c: c || '#5b6166', stops: s.length === st.length ? null : s });
  if (!m.noLocal) if (!L.svc.length || L.svc[0].stops && L.svc[0].stops.length < st.length && !L.svc.some(v => !v.stops)) L.svc.unshift({ key: 'Local', n: '各駅停車', z: '各站停車', c: '#5b6166', stops: null });
  if (L.kind !== 'rail') for (const v of L.svc) if (v.key === 'Local') v.n = '普通', v.z = '普通';
  for (const [n, z, c, s, lv, cars, v] of m.ext || []) L.svc.push({ key: n, n, z, c, stops: s.map(x => st.findIndex(a => a.n === x)).sort((a, b) => a - b), lv, cars: cars || undefined, v, acc: LIV[lv].t === 'ltd' ? .62 : undefined });
}
const ORDER = Object.keys(LINES).filter(i => !LINES[i].hide);

const legOf = (L, i, dir) => L.st[clamp(dir > 0 ? i : i - 1, 0, L.st.length - 1)];
/* ---------- 一趟路線 ---------- */
class Route {
  constructor(line, from, to, svcIdx = 0){
    const L = this.line = line, dir = this.dir = to > from ? 1 : -1, sv = this.svc = line.svc[svcIdx]; this.from = from; this.to = to;
    this.liv = LIV[sv.lv || L.lv]; this.cars = sv.cars || L.cars; this.carLen = L.car; const tl = this.trainLen = this.cars * L.car, vmax = this.vmax = (sv.v || L.v);
    const rnd = mulberry([...L.id].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7) + dir), M = L.st.length, Q = L.st[M - 1].km;
    // 延伸到起訖站外側各一段，讓前後都有風景
    const all = dir > 0 ? L.st : [...L.st].reverse(), a0 = L.st[from], pos = a => (a.km - a0.km) * dir, off = 260 + tl / 2;
    this.st = []; for (const a of all) { const p = pos(a); if (p < 0 || p > pos(L.st[to])) continue; this.st.push({ ...a, s: Math.round((p + off + tl / 2) / 5) * 5, stop: a.i === from || a.i === to || !sv.stops || sv.stops.includes(a.i) }); }
    const last = this.st[this.st.length - 1], beyond = (dir > 0 ? Q - L.st[to].km : L.st[to].km); this.terminal = beyond < 50; this.end = last.s + (this.terminal ? 45 : Math.min(1500, beyond));
    const N = this.N = Math.ceil((this.end + 60) / DS) + 2, kap = this.kap = new Float64Array(N), hg = this.hgt = new Float64Array(N);
    this.city = new Float32Array(N); this.mtn = new Float32Array(N); this.sea = new Float32Array(N); this.seaR = new Float32Array(N); this.dip = new Float32Array(N); this.xs = new Uint8Array(N);
    const km = s => a0.km + dir * (s - off), NC = Math.ceil(this.end / CH) + 2; this.tun = new Uint8Array(NC); this.mt = new Uint8Array(NC); this.street = new Uint8Array(NC);
    const ix = n => L.st.findIndex(a => a.n === n), H = { g: 0, c: 0, v: 7, m: .1, s: 0, b: 9, a: 8 };
    // 曲率
    for (let i = 0; i < N; i++) { const d = km(i * DS) / 20, j = Math.floor(d); if (d < 0 || j + 1 >= L.k.length) continue; const dc = c => { const v = (AL.indexOf(c) - 30) / 30; return Math.sign(v) * v * v / 110; }; kap[i] = dir * lerp(dc(L.k[j]), dc(L.k[j + 1]), d - j); }
    for (const a of this.st) { const c = a.s - tl / 2; for (let i = Math.max(0, Math.floor((a.s - tl - 20) / DS)); i < Math.min(N, (a.s + 20) / DS); i++) { const cap = L.kind === 'tram' ? 1 / 200 : 1 / 480; kap[i] = clamp(kap[i], -cap, cap); } }
    if (this.terminal) for (let i = Math.max(0, Math.floor((last.s + 5) / DS)); i < N; i++) kap[i] = 0;
    boxBlur(kap, 2);
    // 構造
    const code = L.codes, rng = (str, f) => (str || '').split(' ').filter(Boolean).forEach(t => { const [r, c] = t.split(':'), [a, b] = r.split('~').map(ix); f(a, b, c); });
    const segS = (k1, k2) => { const a = off + (k1 - a0.km) * dir, b = off + (k2 - a0.km) * dir; return [Math.min(a, b), Math.max(a, b)]; };
    const typ = this.typ = new Uint8Array(N); // 0 平面 1 無平交道 2 山區
    for (let i = 0; i < N; i++) { const d = clamp(km(i * DS), 0, Q); let k = 0; while (k < M - 2 && L.st[k + 1].km <= d) k++; const A = L.st[k], B = L.st[k + 1], t = (d - A.km) / Math.max(1, B.km - A.km), c = t < .5 ? code[k] : code[k + 1];
      hg[i] = H[c] + (c === 'c' ? 4.6 * Math.sin(d / 390 + k) : 0); typ[i] = c === 'g' || c === 's' ? 0 : c === 'm' ? 2 : 1;
      if (code[k] === 's' && code[k + 1] === 's') this.street[clamp(Math.floor(i * DS / CH), 0, NC - 1)] = 1;
      const x = lerp(A.x, B.x, t) * 10, y = lerp(A.y, B.y, t) * 10, km0 = Math.hypot(x - 6100, y - 900) / 1000; this.city[i] = clamp(1.12 - km0 / 46, .1, 1.05); this.mtn[i] = c === 'm' ? 1 : 0; if (c === 'm') this.city[i] *= .35; }
    const ups = []; rng((L.up || '').replace(/(\S+)/g, '$1:u'), (a, b) => ups.push(segS(L.st[Math.min(a, b)].km - 330, L.st[Math.max(a, b)].km + 330))); const isUp = s => ups.some(([p, q]) => s > p && s < q);
    for (const [a, b] of L.u) { const [p, q] = segS(a, b); for (let i = Math.max(0, Math.floor(p / DS)); i < Math.min(N, q / DS); i++) if (!isUp(i * DS)) { hg[i] = -11; typ[i] = 1; } if (p <= off - tl / 2 + 40) for (let i = 0; i < Math.min(N, off / DS); i++) hg[i] = -11; if (q >= last.s - tl / 2 - 40) for (let i = Math.max(0, Math.floor((last.s - tl) / DS)); i < N; i++) hg[i] = -11; }
    this.rivers = []; for (const k in L.rv || {}) { const [f, w] = L.rv[k]; if (!w) continue; const [a, b] = k.split('-').map(ix), c = off + (lerp(L.st[a].km, L.st[b].km, f) - a0.km) * dir; if (c < 60 || c > this.end - 60) continue; this.rivers.push({ s: c, w }); for (let i = Math.max(0, Math.floor((c - w / 2 - 90) / DS)); i < Math.min(N, (c + w / 2 + 90) / DS); i++) { hg[i] = Math.max(hg[i], 6); typ[i] = 1; } }
    if (L.bridge) { const [a, b] = L.bridge[0].split('-').map(ix), g = f => off + (lerp(L.st[a].km, L.st[b].km, f) - a0.km) * dir, p = g(L.bridge[1]), q = g(L.bridge[2]); this.bridge = [Math.min(p, q), Math.max(p, q)]; for (let i = Math.max(0, Math.floor(this.bridge[0] / DS)); i < Math.min(N, this.bridge[1] / DS); i++) hg[i] = 34; }
    rng(L.sea, (a, b, c) => { const [p, q] = segS(L.st[a].km - (a === b ? 500 : 230), L.st[b].km + (a === b ? 300 : 120)); for (let i = Math.max(0, Math.floor(p / DS)); i < Math.min(N, q / DS); i++) { if (c === 'W' || (c === 'L') === (dir > 0)) this.sea[i] = 1; if (c === 'W' || (c === 'R') === (dir > 0)) this.seaR[i] = 1; } });
    for (const a of this.st) for (let i = Math.max(0, Math.floor((a.s - tl / 2 - 350) / DS)); i < Math.min(N, (a.s - tl / 2 + 350) / DS); i++) this.city[i] = Math.max(this.city[i], Math.min(1.1, this.city[i] + .22));
    // 車站內保持水平：月台範圍取站中心高度
    boxBlur(hg, 20); boxBlur(hg, 20); for (const r of [this.mtn, this.sea, this.seaR, this.city]) boxBlur(r, 10);
    for (let c = 0; c < NC; c++) { let m = -99; for (let i = c * 10; i <= c * 10 + 10; i++) m = Math.max(m, hg[clamp(i, 0, N - 1)]); if (m < -6) this.tun[c] = 1; }
    for (const k in L.mt || {}) { const [a, b] = k.split('-').map(ix), [p, q] = segS(L.st[a].km, L.st[b].km), A = p + tl / 2 + 60, B = q - tl / 2 - 60, w = Math.min(B - A, (q - p) * L.mt[k]); let c0 = Math.ceil(((A + B) / 2 - w / 2) / CH), c1 = Math.floor(((A + B) / 2 + w / 2) / CH); if (c1 <= c0) c1 = c0 + 1; for (let c = Math.max(1, c0); c < Math.min(NC - 1, c1); c++) { this.tun[c] = this.mt[c] = 1; } }
    // 中心線（保留真實方位，遠方地標才會在對的方向）
    this.x = new Float64Array(N); this.y = new Float64Array(N); this.z = new Float64Array(N); this.h = new Float64Array(N);
    { let h = L.h0 + (dir < 0 ? Math.PI : 0); const j0 = dir > 0 ? a0.km / 20 : a0.km / 20; let acc = 0; for (let j = 0; j < j0; j++) { const v = (AL.indexOf(L.k[Math.min(j, L.k.length - 1)]) - 30) / 30; acc += Math.sign(v) * v * v / 110 * 20; } h += acc; let back = 0; for (let i = 0; i < off / DS; i++) back += kap[i] * DS; this.h[0] = h - back; }
    let bx = 0; for (let i = 1; i < N; i++) { this.h[i] = this.h[i - 1] + (kap[i] + kap[i - 1]) / 2 * DS; const m = (this.h[i] + this.h[i - 1]) / 2; this.x[i] = this.x[i - 1] + Math.sin(m) * DS; this.z[i] = this.z[i - 1] - Math.cos(m) * DS; }
    for (let i = 0; i < N; i++) { const p = i * DS; bx = 2.2 * Math.sin(p / 610 + 1) + 3.5 * this.mtn[i] * Math.sin(p / 900); this.y[i] = hg[i] + bx; }
    if (L.elev) { const e = new Float64Array(N); for (let i = 0; i < N; i++) { const d = clamp(km(i * DS), 0, Q); let k = 0; while (k < M - 2 && L.st[k + 1].km <= d) k++; const A = L.st[k], B = L.st[k + 1], w = Math.min(.12, 60 / (B.km - A.km)); e[i] = lerp(L.elev[k], L.elev[k + 1], clamp(((d - A.km) / (B.km - A.km) - w) / (1 - 2 * w), 0, 1)); } boxBlur(e, 6); for (let i = 0; i < N; i++) this.y[i] += e[i]; }
    this.noe = new Uint8Array(NC); rng((L.noe || '') && L.noe + ':x', (a, b) => { const [p, q] = segS(L.st[Math.min(a, b)].km + 200, L.st[Math.max(a, b)].km + 900); for (let c = Math.max(0, Math.floor(p / CH)); c < Math.min(NC, q / CH); c++) this.noe[c] = 1; });
    this.anchors();
    // 平交道
    this.xing = []; const inSt = s => this.st.some(a => s > a.s - tl - 22 && s < a.s + 16);
    if (L.kind === 'rail' || L.kind === 'tram') { let s = 120 + rnd() * 200; while (s < this.end - 80) { const i = Math.floor(s / DS), c = Math.floor(s / CH); if (typ[i] === 0 && Math.abs(hg[i]) < .9 && !this.tun[c] && !this.street[c] && !inSt(s - 6) && !inSt(s + 6) && !this.rivers.some(r => Math.abs(r.s - s) < r.w / 2 + 120)) { this.xing.push({ s: Math.round(s), w: rnd() < .3 ? 9 : 5.5 }); s += 170 + rnd() * (300 + 900 * (1 - this.city[i])); } else s += 25; } }
    // 速限：彎道、終點
    const vm = vmax, base = new Float32Array(NC); for (let c = 0; c < NC; c++) { let v = vm; { const d = clamp(km(c * CH + 50), 0, Q); let k = 0; while (k < M - 2 && L.st[k + 1].km <= d) k++; v = Math.min(v, L.cap[k]); } for (let i = c * 10; i <= c * 10 + 10; i++) { const k = Math.abs(kap[clamp(i, 0, N - 1)]); if (k > 1e-5) v = Math.min(v, Math.max(L.kind === 'tram' ? 20 : 25, Math.floor(KMH * Math.sqrt(1.35 / k) / 5) * 5)); } if (this.street[c]) v = Math.min(v, L.sv || 40); base[c] = v; }
    for (let n = 0; n < 3; n++) for (let c = 1; c < NC - 1; c++) { if (base[c] > base[c - 1] && base[c] > base[c + 1]) base[c] = Math.max(base[c - 1], base[c + 1]); else if (Math.abs(base[c] - base[c + 1]) <= 5) base[c] = base[c + 1] = Math.min(base[c], base[c + 1]); }
    if (this.terminal) for (let c = Math.max(0, Math.floor((last.s - tl - 60) / CH)); c < NC; c++) base[c] = Math.min(base[c], L.kind === 'tram' ? 25 : 45);
    if (dir > 0 ? from === 0 : from === M - 1) for (let c = 0; c < Math.min(NC, Math.ceil(this.st[0].s / CH) + 1); c++) base[c] = Math.min(base[c], 45);
    this.zone = base; this.signs = []; for (let c = 1; c < NC; c++) if (base[c] !== base[c - 1] && c * CH < this.end - 40) this.signs.push({ s: c * CH, v: base[c], up: base[c] > base[c - 1] });
    this.vz = new Float32Array(N); for (let i = 0; i < N; i++) this.vz[i] = base[clamp(Math.floor(i * DS / CH), 0, NC - 1)] / KMH;
    this.ap = .72; this.bmax = L.kind === 'tram' ? 1.15 : 1.1; this.acc = sv.acc || L.acc; this.vk = (vmax > 100 ? 45 : vmax > 70 ? 40 : 32) / KMH; this.lim = new Float32Array(N); this.pat = new Float32Array(N); this.rebuild();
    // 號誌：出發、場內、閉塞
    const sg = []; this.st.forEach((a, k) => { sg.push({ s: a.s + 12, t: 'dep', n: a.n }); const b = this.st[k + 1]; if (!b) return; const h = b.s - tl - 70, g = h - a.s - 12; if (g < 60) return; const n = Math.max(1, Math.round(g / 480)); for (let i = 1; i < n; i++) sg.push({ s: a.s + 12 + g * i / n, t: 'blk' }); sg.push({ s: h, t: 'home', n: b.n }); });
    this.sig = sg.filter(q => q.s < this.end - 10);
  }
  rebuild(){ const N = this.N, tl = Math.ceil(this.trainLen / DS); for (let i = 0; i < N; i++) { let m = this.vz[i]; for (let j = Math.max(0, i - tl); j < i; j++) if (this.vz[j] < m) m = this.vz[j]; this.lim[i] = m; } this.pat[N - 1] = this.lim[N - 1]; for (let i = N - 2; i >= 0; i--) this.pat[i] = Math.min(this.lim[i], Math.sqrt(this.pat[i + 1] ** 2 + 2 * this.ap * DS)); }
  restrict(a, b, v){ for (let i = Math.max(0, Math.floor(a / DS)); i < Math.min(this.N, b / DS); i++) this.vz[i] = Math.min(this.vz[i], v / KMH); this.rebuild(); }
  at(s, o = {}){ const f = clamp(s / DS, 0, this.N - 1.001), i = f | 0, t = f - i; o.x = lerp(this.x[i], this.x[i + 1], t); o.y = lerp(this.y[i], this.y[i + 1], t); o.z = lerp(this.z[i], this.z[i + 1], t); o.h = lerp(this.h[i], this.h[i + 1], t); o.k = lerp(this.kap[i], this.kap[i + 1], t); o.g = (this.y[i + 1] - this.y[i]) / DS; return o; }
  val(a, s){ const f = clamp(s / DS, 0, this.N - 1.001), i = f | 0; return lerp(a[i], a[i + 1], f - i); }
  inTunnel(s){ return !!this.tun[clamp(Math.floor(s / CH), 0, this.tun.length - 1)]; }
  patAt(s){ return this.val(this.pat, s); }
  // 每站的方位漂移，用來把真實座標的地標放進遊戲座標
  anchors(){ const S = this.st, o = {}; S.forEach(a => { this.at(a.s - this.trainLen / 2, o); a.px = o.x; a.pz = o.z; }); const th = []; for (let k = 0; k < S.length - 1; k++) { const A = S[k], B = S[k + 1]; let d = Math.atan2(B.px - A.px, -(B.pz - A.pz)) - Math.atan2(B.x - A.x, -(B.y - A.y)); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; th.push(d); } S.forEach((a, k) => a.th = k === 0 ? th[0] : k === S.length - 1 ? th[k - 1] : (th[k - 1] + th[k]) / 2); }
  geo(s, X, Y){ const S = this.st, c = s + 0; let k = 0; while (k < S.length - 2 && S[k + 1].s < c) k++; const A = S[k], B = S[k + 1], t = clamp((c - A.s) / (B.s - A.s), 0, 1), th = lerp(A.th, B.th, t), gx = lerp(A.x, B.x, t) * 10, gy = lerp(A.y, B.y, t) * 10, px = lerp(A.px, B.px, t), pz = lerp(A.pz, B.pz, t), dx = X - gx, dy = Y - gy, C = Math.cos(th), Q = Math.sin(th); return [px + dx * C - dy * Q, pz + dx * Q + dy * C]; }
  accel(v, f = 1){ const k = this.vk; return this.acc * f * (v < k ? 1 : v < k * 2.1 ? k / v : k * k * 2.1 / (v * v)); }
  drag(v){ return .015 + .00035 * v + 1.9e-5 * v * v; }
  legTime(s0, s1){ const n = Math.max(2, Math.round((s1 - s0) / DS)), v = new Float32Array(n + 1); for (let i = 0; i <= n; i++) v[i] = Math.max(1, this.patAt(s0 + i * DS) - 1.3); v[0] = v[n] = 0; for (let i = 1; i <= n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * DS * Math.max(.03, this.accel(v[i - 1]) * .9 - this.drag(v[i - 1])))); for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * DS * this.ap * .8)); const T = new Float32Array(n + 1); for (let i = 0; i < n; i++) T[i + 1] = T[i] + DS / Math.max(1.3, (v[i] + v[i + 1]) / 2); return { t: T[n] + 4, T }; }
}

/* ---------- 列車 ---------- */
const PW = [0, .3, .5, .7, .86, 1], LV = [
  { n: '見習', tol: 3, slack: 1.1, tip: 1, d: '把手會標出建議檔位，停車容許 ±3 公尺，時刻寬鬆' },
  { n: '一般', tol: 1.5, slack: 1.05, tip: 0, d: '沒有提示，停車容許 ±1.5 公尺' },
  { n: '達人', tol: .75, slack: 1.02, tip: 0, d: '停車容許 ±0.75 公尺，時刻緊湊' }];
class Sim {
  constructor(route, o = {}){
    const r = this.r = route; this.o = o; this.lv = LV[o.lv || 0]; this.emit = o.emit || (() => {}); this.rnd = o.rnd || Math.random;
    this.s = r.st[0].s; this.v = 0; this.a = 0; this.n = -7; this.tr = 0; this.br = r.bmax; this.auto = !!o.auto; this.usedAuto = this.auto; this.pen = {}; this.results = []; this.bonus = 0; this.done = false;
    this.t = o.t0 || 9 * 3600; this.from = 0; this.allow = 0; this.door = 1; this.state = 'board'; this.dwell = o.fast ? 0 : 7; this.ats = 0; this.leadD = 0; this.evt = null; this.xi = 0; this.si = 0;
    // 時刻表與先行列車（同一套運行曲線，早一個班距）
    this.plan = []; let t = this.t + (o.fast ? 8 : 20); r.st.forEach((a, k) => { if (!k) { this.plan.push({ k, s: a.s, dep: t }); return; } if (!a.stop) return; const p = this.plan[this.plan.length - 1], g = r.legTime(p.s, a.s); t = p.dep + Math.ceil(g.t * this.lv.slack / 5) * 5; p.T = g.T; p.tt = g.t; this.plan.push({ k, s: a.s, arr: t, dep: t + (r.line.kind === 'tram' ? 20 : a.city > 1 ? 40 : 30) }); t += 30; });
    this.lp = this.plan.map(p => ({ ...p })); this.leadX = 0; this.headway = r.line.kind === 'tram' ? 200 : 240; this.pi = 0; this.reset(); this.sigUp();
  }
  get next(){ return this.plan[this.pi + 1]; } get target(){ return this.next ? this.next.s : this.s; } get dist(){ return this.target - this.s; } get st(){ return this.r.st[this.next.k]; }
  reset(){ this.pen = { ats: 0, jerk: 0, eb: 0, sig: 0 }; this.cued = {}; this.jt = 0; this.shock = 0; }
  leadPos(){ const t = this.t + this.headway - this.leadD, P = this.lp; for (let i = 0; i < P.length - 1; i++) { if (t < P[i].dep) return P[i].s; const u = t - P[i].dep; if (u < P[i].T[P[i].T.length - 1]) { const T = P[i].T; let a = 0, b = T.length - 1; while (b - a > 1) { const m = a + b >> 1; T[m] <= u ? a = m : b = m; } return P[i].s + (a + (u - T[a]) / Math.max(.01, T[b] - T[a])) * DS; } if (t < P[i + 1].arr) return P[i + 1].s; } return Infinity; }
  sigUp(){ // 每個號誌：0 停止 1 注意 2 減速 3 進行
    const S = this.r.sig, L = this.lead = Math.max(this.leadPos(), this.s + 60), tail = L - this.r.trainLen; let occ = S.length; if (L < Infinity) { occ = -1; for (let i = 0; i < S.length; i++) if (S[i].s <= tail) occ = i; }
    for (let i = 0; i < S.length; i++) S[i].a = L === Infinity || i > occ ? 3 : Math.min(3, occ - i); 
    const d = S.findIndex(q => q.s > this.s); if (d >= 0 && this.state === 'board' && S[d].t === 'dep') S[d].a = Math.min(S[d].a, this.t < this.plan[this.pi].dep - 14 ? 0 : S[d].a); }
  sigV(a){ const m = this.r.vmax; return (a === 3 ? 999 : a === 2 ? Math.min(75, m * .75) : a === 1 ? Math.min(45, m * .6) : 0) / KMH; }
  // 現在允許的速度：固定速限、號誌、事件
  permit(s, ahead = true){ const r = this.r; let v = r.patAt(s); const S = r.sig; for (let i = this.si; i < S.length && S[i].s < s + 1500; i++) { if (S[i].a >= 3) continue; const d = S[i].s - s, q = this.sigV(S[i].a); if (d <= 0) continue; v = Math.min(v, Math.sqrt(q * q + 2 * r.ap * Math.max(0, d - (S[i].a ? 0 : 12)))); }
    const cur = this.blk; if (cur != null) v = Math.min(v, this.sigV(cur)); return v; }
  get limit(){ return this.permit(this.s); }
  set(n){ n = clamp(n, -9, 5); if (n > 0 && this.door) { this.emit('msg', this.state === 'board' ? '車門還開著。先按「關門」，等戶閉燈亮' : '先按「關門」'); n = 0; } if (this.n === -9 && n > -9 && this.v > .3 && this.evt) return; if (n === -9 && this.n !== -9 && this.v > 1 && !(this.evt && this.evt.type === 'xing')) this.pen.eb++; this.n = n; }
  // 車門
  canClose(){ return this.state === 'board' && this.door && this.dwell <= 0; }
  close(){ if (!this.canClose()) { if (this.state === 'board') this.emit('msg', '旅客還在上下車，請稍等'); return; } if (this.t < this.plan[this.pi].dep - 12) return this.emit('msg', `還沒到發車時間，再等 ${Math.ceil(this.plan[this.pi].dep - 12 - this.t)} 秒`); this.state = 'closing'; this.ct = 2.6; this.emit('close'); }
  open(){ if (this.state !== 'run' || this.v > .01 || !this.next) return; const e = this.s - this.target; if (Math.abs(e) > 8) return this.emit('msg', e < 0 ? `還差 ${Math.round(-e)} 公尺，再往前開一點` : '已經衝過月台'); this.arrive(e, false); }
  arrive(e, over){ const p = this.next, a = this.r.st[p.k], late = this.t - p.arr - this.allow, tol = this.lv.tol, ab = Math.abs(e);
    const stop = over ? 0 : Math.round(40 * (ab <= tol * .25 ? 1 : 1 - smooth(tol * .25, tol * 2.6, ab) * .95)), time = Math.round(30 * (1 - smooth(12, 75, Math.max(late, -late - 30)))), ride = clamp(30 - this.pen.ats * 6 - this.pen.jerk * 3 - this.pen.eb * 12 - this.pen.sig * 15 - (this.shock > .75 ? 4 : 0), 0, 30);
    const res = { a, err: e, late, stop, time, ride, over, total: stop + time + ride, pen: this.pen, auto: this.usedAuto }; this.results.push(res); this.usedAuto = this.auto; this.v = 0; this.a = 0; this.tr = 0; this.n = Math.min(this.n, -6); this.s = over ? this.target : this.s; this.blk = null; this.pi++; const last = !this.next; this.door = 1; this.state = last ? 'end' : 'board'; this.dwell = this.o.fast ? 0 : this.r.line.kind === 'tram' ? 6 : 8; if (!last) p.dep = Math.max(p.dep + Math.max(0, this.allow), this.t + (this.o.fast ? 3 : 17)); if (!last) { const q = this.next, d = p.dep + Math.ceil(p.tt * this.lv.slack / 5) * 5; if (d > q.arr) { const x = d - q.arr; for (let i = this.pi + 1; i < this.plan.length; i++) { this.plan[i].arr += x; this.plan[i].dep += x; } } } this.allow = 0; this.reset(); this.emit('arrive', res, last); if (last) { this.done = true; } }
  need(){ // 自動駕駛與見習提示共用：希望的加速度
    const r = this.r, d = this.dist, v = this.v, ap = r.ap; let vt = Math.min(this.permit(this.s) - 1, this.permit(this.s + v * 1.4) - .8), ff = 0; const vs = d > 0 ? Math.sqrt(2 * ap * .82 * Math.max(0, d - .2)) : 0; if (this.evt && this.evt.type === 'xing' && this.evt.on) { const q = Math.sqrt(2 * .85 * Math.max(0, this.evt.s - 25 - this.s)); if (q < vt) { vt = q; ff = -.85; } }
    if (vs <= vt + .4) { vt = Math.min(vt, vs); ff = -ap * .82; } else if (!ff && this.permit(this.s + v) < this.permit(this.s) - .1) ff = -ap * .95; const g = this.gr || 0; return clamp((vt - v) * .75, -1.4, 1) + ff + r.drag(v) - g; }
  notchFor(q){ const r = this.r; if (this.dist < .3 && this.v < .7) return this.v < .02 ? -6 : -4; if (q > 0) { const f = q / Math.max(.05, r.accel(this.v)); let i = 0; while (i < 5 && PW[i] < f - .06) i++; return i; } return -clamp(Math.round(-q / r.bmax * 8), 0, 8); }
  advise(){ if (this.state !== 'run') return -6; return this.notchFor(this.need()); }
  step(dt){
    if (this.done) return; const r = this.r; this.t += dt; if (this.leadD < this.leadX) this.leadD += dt; else { this.leadX = 0; this.leadD = Math.max(0, this.leadD - dt * .25); } this.sigUp();
    if (this.state === 'board') { this.v = 0; if (this.dwell > 0) { this.dwell -= dt; if (this.dwell <= 0) this.emit('boarded'); } const w = this.plan[this.pi].dep - this.t; if (w < 11 && !this.mel) { this.mel = 1; this.emit('melody'); } if (this.auto && this.dwell <= 0 && w <= 3) this.close(); return; }
    if (this.state === 'closing') { if ((this.ct -= dt) <= 0) { this.door = 0; this.mel = 0; this.state = 'run'; this.si = r.sig.findIndex(q => q.s > this.s); if (this.si < 0) this.si = r.sig.length; this.blk = null; this.emit('ready'); this.cue('go', '出発進行', '出發進行'); } return; }
    // 通過號誌
    while (this.si < r.sig.length && r.sig[this.si].s <= this.s) { const q = r.sig[this.si]; if (q.a === 0) { this.pen.sig++; this.trip = 1; this.emit('spad'); } this.blk = q.a >= 3 ? null : q.a; this.si++; }
    if (this.blk != null) { const nx = r.sig[this.si]; if (r.line.atc || nx && nx.s - this.s < 160) { const c = this.si ? r.sig[this.si - 1].a : 3; if (c > this.blk) this.blk = c >= 3 ? null : c; } } // 接近下一架號誌時解除
    const lim = this.limit, over = this.v - lim; this.lm = lim;
    if (!this.ats && this.v > 1 && over > (r.line.atc ? .8 : 1.4)) { this.ats = 1; this.pen.ats++; this.emit('ats'); } else if (this.ats && over < -.8) { this.ats = 0; this.emit('atsoff'); }
    if (this.trip) { this.n = -9; if (this.v < .05) { this.trip = 0; } }
    const E = this.evt; if (E) { E.t += dt; if (E.type === 'xing') { if (E.on && this.s < E.s && this.v > 3 && this.v ** 2 / (2 * 1.25) > E.s - 12 - this.s) { this.n = -9; if (!E.ats) { E.ats = 1; this.pen.sig++; this.emit('xats'); } } if (E.on && this.v < .1) { E.w = (E.w || 0) + dt; if (E.w > 9) { E.on = 0; this.allow += E.t + 28; this.evt = null; if (this.n === -9) this.n = -7; this.emit('xclear'); } } } else if (E.type === 'lead' && E.t > 150) this.evt = null; }
    const o = r.at(this.s - r.trainLen / 2, this._o || (this._o = {})), grade = this.gr = -9.8 * o.g * .55;
    let P = 0, B = 0, eb = this.n === -9;
    if (this.auto && !eb) { const q = this.need(); if (this.dist < .3 && this.v < .7) B = 4; else if (q > 0) P = clamp(q / Math.max(.05, r.accel(this.v)), 0, 1); else B = clamp(-q / r.bmax * 8, 0, 8); this.n = this.notchFor(q); if (this.v < .05 && this.dist < .5) B = 7; }
    else { P = this.n > 0 ? PW[this.n] : 0; B = this.n < 0 ? -this.n : 0; if (eb) B = 8; }
    let ta = P * r.accel(this.v), tb = eb ? 1.35 : B / 8 * r.bmax; if (this.ats) { ta = 0; tb = Math.max(tb, r.bmax * .85); }
    this.tr += (ta - this.tr) * Math.min(1, dt / .55); const pb = this.br; this.br += (tb - this.br) * Math.min(1, dt / (eb ? .3 : .45));
    const j = Math.abs(this.br - pb) / dt; if (j > 1.05 && !eb && !this.ats && !this.auto && this.v > 1.5 && this.jt <= 0) { this.pen.jerk++; this.jt = 4; this.emit('jerk'); } this.jt -= dt;
    const F = this.tr + grade; let nv; if (this.v < .02 && F <= this.br + .03) nv = 0; else nv = this.v + (F - this.br - r.drag(this.v)) * dt; if (nv <= 0) { if (this.v > 0) { this.shock = this.br; this.emit('halt', this.br); } nv = 0; } this.a = (nv - this.v) / dt; this.v = nv; this.s += nv * dt;
    this.cues(); this.events(); if (this.cu && (this.cu.t -= dt) <= 0) { this.cu = null; this.emit('cue', null); }
    if (this.s > this.target + 25 && this.next) { this.v = 0; this.arrive(this.s - this.target, true); return; }
    if (this.v === 0) { this.ht = (this.ht || 0) + dt; const e = this.s - this.target; if (this.auto && Math.abs(e) < 3 && this.ht > .7) this.open(); else if (e > 8 && this.ht > 2) this.arrive(e, true); else if (e < -8 && e > -300 && this.ht > 2.5 && !this.sh && this.lm > 1) { this.sh = 1; this.emit('msg', `還差 ${Math.round(-e)} 公尺，再往前開一點`); } else if (Math.abs(e) <= 8 && this.ht > .5 && !this.oh) { this.oh = 1; this.emit('stopped'); } } else { this.ht = 0; this.sh = 0; this.oh = 0; }
  }
  cue(id, jp, zh){ if (this.cued[id]) return; this.cued[id] = 1; this.cu = { jp, zh, t: 6 }; this.emit('cue', this.cu); }
  hit(){ if (this.cu) { this.bonus++; this.cu = null; this.emit('cuehit'); } }
  cues(){ const r = this.r, s = this.s; if (this.v < 4) return; const q = r.sig[this.si]; if (!r.line.atc && q && q.s - s < Math.max(140, this.v * 9) && q.a < 3) this.cue('q' + this.si + q.a, ['停止', '注意', '減速'][q.a], ['停止號誌', '注意號誌 45 公里', '減速號誌 75 公里'][q.a]);
    const sg = r.signs.find(q => !q.up && q.s > s && q.s - s < Math.max(260, this.v * 14)); if (sg && sg.v < this.v * KMH + 15) this.cue('v' + sg.s, `制限 ${sg.v}`, `前方速限 ${sg.v} 公里`);
    for (let k = this.plan[this.pi].k + 1; k <= this.next.k; k++) { const a = r.st[k], d = a.s - s; if (!a.stop && d > 0 && d < r.trainLen + this.v * 7) this.cue('p' + k, `${a.n} 通過`, `${a.n} 通過`); if (k === this.next.k && d < Math.max(420, this.v ** 2 / 1.3 + 260)) { if (!this.cued['s' + k]) this.emit('approach', a); this.cue('s' + k, `${a.n} 停車`, `下一站 ${a.n} 停車`); } } }
  events(){ if (!this.o.events || this.cued.e || this.v < 8) return; const r = this.r, A = r.st[this.plan[this.pi].k].s, f = (this.s - A) / (this.target - A); if (f < .15) return; this.cued.e = 1; const q = this.rnd(); if (q < .16 || this.o.force === 'xing') { const nd = this.v ** 2 / (2 * .75) + 150, x = r.xing.find(x => x.s > this.s + nd && x.s < this.s + nd + 500 && x.s < this.target - r.trainLen - 60); if (x) { this.evt = { type: 'xing', s: x.s, x, on: 1, t: 0 }; this.emit('event', 'xing'); return; } } if (q > .16 && q < .34 && this.lead < Infinity || this.o.force === 'lead') { this.leadX = Math.min(150, this.leadD + 90 + this.rnd() * 40); this.allow += 45; this.evt = { type: 'lead', t: 0 }; this.emit('event', 'lead'); } }
  summary(){ const n = this.results.length, sc = Math.min(100, Math.round(this.results.reduce((a, x) => a + x.total, 0) / n + Math.min(5, this.bonus * .5))); return { score: sc, grade: sc >= 95 ? 'S' : sc >= 85 ? 'A' : sc >= 70 ? 'B' : sc >= 50 ? 'C' : 'D', auto: this.results.some(x => x.auto) }; }
}
