(() => {
  const W = 960, H = 600, F = 520, CZ = -1.2;
  const $ = id => document.getElementById(id);
  const rand = (a, b) => a + Math.random() * (b - a);
  const FONT = '"Trebuchet MS","Malgun Gothic","Apple SD Gothic Neo",sans-serif';
  const cv = $('c'), ctx = cv.getContext('2d'), app = $('app');

  function fit() {
    const scale = Math.min((innerWidth - 32) / W, (innerHeight - 92) / H, 1.35);
    app.style.transform = 'scale(' + Math.max(0.5, scale) + ')';
  }
  addEventListener('resize', fit);
  fit();

  /* ---------- 누적 통계 & 랭킹 히스토리 ---------- */
  let stats = { best: 0, runs: 0, maxStage: 1, kills: 0, bossKills: 0, matsTotal: 0, evoCount: 0 };
  try {
    const sv = JSON.parse(localStorage.getItem('bd3_evo_stats') || 'null');
    if (sv) Object.assign(stats, sv);
  } catch (e) {}

  function saveStats() {
    try { localStorage.setItem('bd3_evo_stats', JSON.stringify(stats)); } catch (e) {}
  }

  function recordRunToRanking(finalScore, finalStage, evoWeaponId) {
    if (finalScore <= 0) return;
    try {
      const history = JSON.parse(localStorage.getItem('bd3_rank_history') || '[]');
      const wObj = UPG.find(u => u.id === evoWeaponId);
      const now = new Date();
      const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      history.push({
        name: 'PLAYER (나)',
        weapon: wObj ? wObj.evoName : '표준 주포',
        stage: finalStage,
        score: finalScore,
        date: dateStr,
        isUser: true
      });
      history.sort((a, b) => b.score - a.score);
      localStorage.setItem('bd3_rank_history', JSON.stringify(history.slice(0, 10)));
    } catch (e) {}
  }

  /* ---------- 사운드 ---------- */
  let AC = null, mute = false;
  function snd(f, d, t, v, s) {
    if (mute) return;
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      const n = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
      o.type = t || 'square';
      o.frequency.setValueAtTime(f, n);
      if (s) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + s), n + d);
      g.gain.setValueAtTime(v || .05, n);
      g.gain.exponentialRampToValueAtTime(.0001, n + d);
      o.connect(g); g.connect(AC.destination);
      o.start(); o.stop(n + d);
    } catch (e) {}
  }

  /* ---------- 3D 원근 투영 ---------- */
  const cam = { x: 0, y: 0 };
  const LX = -.4, LY = .7, LZ = -.6;
  function proj(x, y, z) {
    const d = z - CZ;
    if (d < .4) return null;
    const s = F / d;
    return { x: W / 2 + (x - cam.x) * s, y: H * .5 - (y - cam.y) * s, s, d };
  }
  function rot(v, r) {
    let x = v[0], y = v[1], z = v[2], c = Math.cos(r[2]), s = Math.sin(r[2]), t = x * c - y * s;
    y = x * s + y * c; x = t;
    c = Math.cos(r[0]); s = Math.sin(r[0]); t = y * c - z * s; z = y * s + z * c; y = t;
    c = Math.cos(r[1]); s = Math.sin(r[1]); t = x * c + z * s; z = -x * s + z * c; x = t;
    return [x, y, z];
  }
  function shade(c, lit, d, fl) {
    const fg = Math.min(.85, Math.max(0, (d - 40) / 160));
    let r = c[0] * lit, g = c[1] * lit, b = c[2] * lit;
    if (fl) { r = r * .4 + 150; g = g * .4 + 150; b = b * .4 + 150; }
    r += (10 - r) * fg; g += (14 - g) * fg; b += (36 - b) * fg;
    return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
  }
  function drawMesh(m, px, py, pz, r, sc, pal, fl) {
    const tv = m.v.map(v => { const q = rot(v, r); return [px + q[0] * sc, py + q[1] * sc, pz + q[2] * sc]; });
    const fs = [];
    for (const f of m.f) {
      const a = tv[f[1]], b = tv[f[2]], c = tv[f[3]];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      let cx = 0, cy = 0, cz = 0; const n = f.length - 1;
      for (let i = 1; i <= n; i++) { const t = tv[f[i]]; cx += t[0]; cy += t[1]; cz += t[2]; }
      cx /= n; cy /= n; cz /= n;
      if (nx * (cx - px) + ny * (cy - py) + nz * (cz - pz) < 0) { nx = -nx; ny = -ny; nz = -nz; }
      if (nx * (cx - cam.x) + ny * (cy - cam.y) + nz * (cz - CZ) >= 0) continue;
      fs.push([cz, f, .3 + .7 * Math.max(0, nx * LX + ny * LY + nz * LZ)]);
    }
    fs.sort((a, b) => b[0] - a[0]);
    for (const o of fs) {
      const f = o[1]; let ok = true; ctx.beginPath();
      for (let i = 1; i < f.length; i++) {
        const t = tv[f[i]], p = proj(t[0], t[1], t[2]);
        if (!p) { ok = false; break; }
        if (i > 1) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
      }
      if (!ok) continue;
      ctx.closePath(); ctx.fillStyle = shade(pal[f[0]], o[2], o[0] - CZ, fl); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 1; ctx.stroke();
    }
  }

  /* ---------- 3D 메시 & 보스 정의 ---------- */
  const TT = (1 + Math.sqrt(5)) / 2;
  const ICOV = [[-1, TT, 0], [1, TT, 0], [-1, -TT, 0], [1, -TT, 0], [0, -1, TT], [0, 1, TT], [0, -1, -TT], [0, 1, -TT], [TT, 0, -1], [TT, 0, 1], [-TT, 0, -1], [-TT, 0, 1]].map(v => { const l = Math.hypot(v[0], v[1], v[2]); return v.map(a => a / l); });
  const ICOF = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]].map((f, i) => [i % 2].concat(f));
  const OCTV = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const OCTF = [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [0, 5, 2], [2, 5, 1], [1, 5, 3], [3, 5, 0]].map((f, i) => [i % 2].concat(f));
  const sm = (v, a, b, c) => v.map(p => [p[0] * a, p[1] * b, p[2] * c]);
  const M = {
    ship: { v: [[0, 0, 2.6], [-2.2, -.1, -1.2], [2.2, -.1, -1.2], [0, .6, -.4], [0, -.5, -.5], [0, 0, -1.8]], f: [[0, 0, 1, 3], [0, 0, 3, 2], [1, 0, 4, 1], [1, 0, 2, 4], [0, 3, 1, 5], [0, 3, 5, 2], [1, 4, 5, 1], [1, 4, 2, 5]] },
    fighter: { v: sm(OCTV, 1.6, .5, 1.2), f: OCTF }, drone: { v: sm(OCTV, .7, .7, 1.3), f: OCTF },
    boss: { v: sm(ICOV, 1.5, .65, 1.1), f: ICOF }, wing: { v: sm(OCTV, 1.7, .25, .9), f: OCTF }, gem: { v: sm(OCTV, .5, .85, .5), f: OCTF },
    bossB: { v: sm(ICOV, 1.15, 1, 1.15), f: ICOF }, crys: { v: sm(OCTV, .9, 1.5, 1), f: OCTF }, spike: { v: sm(OCTV, .35, .35, 1.5), f: OCTF },
    wingV: { v: sm(OCTV, .3, 1.5, .8), f: OCTF }, ring: { v: sm(ICOV, 1.7, .5, 1.4), f: ICOF }, orb: { v: sm(OCTV, .8, .8, .8), f: OCTF }
  };
  const BD = [
    { n: '수호함', r: 6, body: 'boss', bs: 3.6, pal: [[108, 92, 231], [75, 63, 184]], parts: [[-6.3, 0, 0, 'wing', 2.6], [6.3, 0, 0, 'wing', 2.6]], wp: [[255, 107, 87], [200, 80, 70]], core: '#ffc94d', ax: 6, fx: .7, ay: 2.2, fy: 1.1, pats: [0, 1, 2] },
    { n: '가시 요새', r: 6, body: 'bossB', bs: 3.6, pal: [[190, 50, 60], [120, 30, 50]], parts: [[-4.6, 2.6, 0, 'spike', 2.4], [4.6, 2.6, 0, 'spike', 2.4], [-4.6, -2.6, 0, 'spike', 2.4], [4.6, -2.6, 0, 'spike', 2.4]], wp: [[255, 201, 77], [255, 150, 60]], core: '#46e0d0', ax: 7, fx: 1, ay: 1.6, fy: .8, pats: [3, 0, 2] },
    { n: '수정 쌍날', r: 5.5, body: 'crys', bs: 3.4, pal: [[70, 224, 208], [40, 170, 160]], parts: [[-5, 0, 0, 'wingV', 2.6], [5, 0, 0, 'wingV', 2.6]], wp: [[244, 236, 216], [190, 200, 220]], core: '#ff6b57', ax: 4, fx: .8, ay: 3.4, fy: 1.5, pats: [4, 1, 0] },
    { n: '고리 전함', r: 6.5, body: 'ring', bs: 3.2, pal: [[255, 170, 60], [200, 110, 40]], orbit: 6, wp: [[108, 92, 231], [75, 63, 184]], core: '#6c5ce7', ax: 5, fx: .6, ay: 2.6, fy: .9, pats: [3, 1, 4] }
  ];
  const PAL = {
    ship: [[240, 232, 210], [255, 107, 87]], rock: [[[96, 90, 128], [122, 114, 152]], [[56, 150, 160], [90, 196, 206]]],
    fighter: [[108, 92, 231], [255, 201, 77]], drone: [[255, 107, 87], [255, 201, 77]],
    gem: { s: [[190, 200, 220], [140, 150, 180]], c: [[70, 224, 208], [40, 170, 160]], k: [[255, 201, 77], [255, 150, 60]] }
  };

  /* ---------- 무기 진화 데이터 ---------- */
  const UPG = [
    { id: 'dmg', n: '화력 증폭', evoName: '플라즈마 캐논 (진화)', d: '탄환 피해량 증가 · 풀강 시 거대한 보라색 플라즈마탄으로 진화!', max: 5, cost: l => ({ s: 4 + l * 4, k: l === 4 ? 1 : 0 }) },
    { id: 'rate', n: '연사 장치', evoName: '투시 펄스 레이저 (진화)', d: '발사 속도 증가 · 풀강 시 주무기가 투시도법 레이저 빔으로 교체!', max: 5, cost: l => ({ c: 4 + l * 4, k: l === 4 ? 1 : 0 }) },
    { id: 'multi', n: '멀티샷', evoName: '흡혈 산탄포 (진화)', d: '동시 발사 수 증가 · 풀강 시 5발 무작위 난사 & 명중마다 체력 +0.2 회복!', max: 3, cost: l => ({ s: 5 + l * 5, c: 3 + l * 3, k: l === 2 ? 1 : 0 }) },
    { id: 'msl', n: '유도 미사일', evoName: '2분열 집속탄 (진화)', d: '자동 추적 미사일 · 풀강 시 2발 발사 & 명중 시 2개의 탄으로 분열 추적!', max: 4, cost: l => ({ c: 5 + l * 4, k: 1 + (l >> 1) }) }
  ];
  const NAME = { s: '강철', c: '수정', k: '코어' };
  let state = 'menu', flashT = 0;
  let P, lv, evolvedId, mat, bul, eb, en, rk, it, ms, pt, score, stage, prog, boss, shake, banner = '', bannerT = 0, toast = '', toastT = 0, time = 0, tR, tE;
  const keys = {}, ptr = { on: false, tx: 0, ty: 0 };
  const stars = Array.from({ length: 110 }, () => ({ x: rand(-70, 70), y: rand(-40, 40), z: rand(1, 220) }));
  function costText(c) { return Object.keys(c).filter(k => c[k] > 0).map(k => NAME[k] + ' ' + c[k]).join(' · ') || '무료'; }

  function reset() {
    P = { x: 0, y: 0, roll: 0, vx: 0, vy: 0, hp: 100, max: 100, cd: 0, mt: 2.4, inv: 0, ult: 0, ultType: null, ultT: 0, sx: 0, rateBeamT: 0 };
    lv = { dmg: 0, rate: 0, multi: 0, msl: 0 }; evolvedId = null; mat = { s: 0, c: 0, k: 0 };
    bul = []; eb = []; en = []; rk = []; it = []; ms = []; pt = [];
    score = 0; stage = 1; prog = 0; boss = null; shake = 0; time = 0; tR = .8; tE = 5; cam.x = 0; cam.y = 0;
    showBanner('스테이지 1'); updMini();
  }
  function updMini() {
    const ready = P && P.ult >= 100 && !P.ultType;
    $('bl').classList.toggle('ult-ready', !!ready); $('bf').classList.toggle('ult-ready', !!ready);
    $('bl').textContent = P && P.ultType === 'laser' ? '레이저 발사중!' : ready ? '필살 레이저 (Q)' : '필살 레이저 (' + Math.floor(P ? P.ult : 0) + '%)';
    $('bf').textContent = P && P.ultType === 'flame' ? '화염 발사중!' : ready ? '필살 화염 (E)' : '필살 화염 (' + Math.floor(P ? P.ult : 0) + '%)';
  }
  const target = () => 18 + stage * 7;
  function showBanner(t) { banner = t; bannerT = 2.4; }
  function say(t) { toast = t; toastT = 1.2; }
  function triggerUlt(type) {
    if (state !== 'play' || P.ult < 100 || P.ultType) return;
    P.ult = 0; P.ultType = type; P.ultT = 3.5; shake = .3;
    if (type === 'laser') { showBanner('필살기: 투시 관통 레이저'); snd(280, .45, 'sawtooth', .09, 400); }
    else { showBanner('필살기: 초열 화염 방사'); snd(110, .45, 'sawtooth', .1, -60); }
    updMini();
  }

  /* ---------- 생성 & 전투 ---------- */
  function mkRock(s, x, y, z, vx, vy, vz) {
    const kind = Math.random() < .24 ? 1 : 0;
    const m = { v: ICOV.map(v => { const k = rand(.75, 1.15); return v.map(a => a * k); }), f: ICOF };
    const hp = [6, 3, 1.5][s] * (1 + stage * .12);
    return { s, kind, x, y, z, vx: vx == null ? rand(-2, 2) : vx, vy: vy == null ? rand(-1, 1) : vy, vz: vz || -(rand(26, 38) + stage * 3) - (2 - s) * 4, r: [3, 1.9, 1.1][s], hp, m, rot: [rand(0, 6), rand(0, 6), rand(0, 6)], sp: [rand(-1.5, 1.5), rand(-1.5, 1.5), rand(-1.5, 1.5)], fl: 0 };
  }
  function spawnEn(drone) {
    const x = rand(-8.5, 8.5), y = rand(-3.8, 3.8);
    en.push({ k: drone ? 1 : 0, x, y, z: 130, bx: x, by: y, hz: rand(45, 65), st: 0, hp: drone ? 3.5 + stage * .4 : 6 + stage * 1.5, r: drone ? 1.15 : 1.6, cd: rand(.4, 1.3), ph: rand(0, 6), t: 0, fl: 0, dead: false });
  }
  function mkBoss() {
    const hp = 160 + stage * 135, d = BD[(stage - 1) % BD.length], g = 1 + .08 * Math.floor((stage - 1) / BD.length);
    boss = { x: 0, y: 1, z: 140, r: d.r * g, hp, max: hp, cd: 2, pat: -1, t: 0, fl: 0, d, g };
    showBanner('경고! ' + d.n + ' 출현'); snd(90, .8, 'sawtooth', .1, 40);
  }
  function ebul(x, y, z, vx, vy, vz) { eb.push({ x, y, z, vx, vy, vz, r: .5 }); }
  function eShot(x, y, z, sp, ox, oy) {
    const dx = P.x + (ox || 0) - x, dy = P.y + (oy || 0) - y, dz = 0 - z, l = Math.hypot(dx, dy, dz) || 1;
    ebul(x, y, z, dx / l * sp, dy / l * sp, dz / l * sp); snd(250, .1, 'square', .03, -100);
  }
  function burst(x, y, z, n, c, sp) { for (let i = 0; i < n; i++) { const a = rand(0, 6.283), b = rand(-1, 1), s = rand(.3, 1) * sp; pt.push({ x, y, z, vx: Math.cos(a) * s, vy: b * s, vz: Math.sin(a) * s, l: rand(.3, .8), ml: .8, c }); } }
  function dropItems(x, y, z, list) { for (const t of list) it.push({ x, y, z, vx: rand(-3, 3), vy: rand(-2, 2), vz: -26, t, r: .8, rt: rand(0, 6) }); }

  function hurt(d) {
    if (P.inv > 0 || state !== 'play') return;
    P.hp -= d; P.inv = .9; shake = .5; snd(120, .3, 'sawtooth', .1, -60); burst(P.x, P.y, 3, 14, '#ff6b57', 10); flashT = .3;
    if (P.hp <= 0) { P.hp = 0; gameOver(); }
  }
  function gainUlt(v) {
    if (P.ultType) return;
    const prev = P.ult; P.ult = Math.min(100, P.ult + v);
    if (prev < 100 && P.ult >= 100) { say('필살기 게이지 100%! (Q / E)'); snd(580, .2, 'triangle', .06, 240); }
  }
  function killRock(r) {
    r.dead = true; score += [30, 20, 10][r.s]; prog++; stats.kills++; gainUlt(3.5);
    burst(r.x, r.y, r.z, 14, r.kind ? '#46e0d0' : '#a79fc9', 12); snd(90 + r.s * 40, .22, 'sawtooth', .06, -50);
    const main = r.kind ? 'c' : 's', d = [];
    if (r.s === 0) d.push(main, main); else if (r.s === 1) d.push(main); else if (Math.random() < .5) d.push(main);
    if (Math.random() < .05) d.push('k');
    dropItems(r.x, r.y, r.z, d);
    if (r.s < 2) for (let i = 0; i < 2; i++) { const sg = i ? 1 : -1; rk.push(mkRock(r.s + 1, r.x + sg * r.r * .5, r.y, r.z, sg * 5, rand(-2, 2), r.vz)); }
  }
  function killEn(e) {
    e.dead = true; score += e.k ? 60 : 100; prog++; stats.kills++; gainUlt(6);
    burst(e.x, e.y, e.z, 20, e.k ? '#ff6b57' : '#ffc94d', 14); snd(160, .3, 'sawtooth', .07, -100);
    const d = []; if (Math.random() < (e.k ? .3 : .55)) d.push('k'); if (!e.k) d.push('c');
    dropItems(e.x, e.y, e.z, d);
  }
  function killBoss() {
    const B = boss; B.dead = true; burst(B.x, B.y, B.z, 80, '#ffc94d', 22); burst(B.x, B.y, B.z, 50, '#ff6b57', 18); shake = 1; snd(70, .9, 'sawtooth', .12, -40);
    score += 3000 + stage * 500; boss = null; eb = []; stats.bossKills++; gainUlt(40);
    const gs = 10 + stage * 2, gc = 6 + stage, gk = 2 + (stage >> 1);
    mat.s += gs; mat.c += gc; mat.k += gk; stats.matsTotal += gs + gc + gk;
    const cleared = stage; stage++; if (stage > stats.maxStage) stats.maxStage = stage;
    saveStats(); prog = 0;
    showBanner(cleared === 2 ? '2보스 격파! 공격 편대 증원 개시' : '보스 격파! 스테이지 ' + stage);
    say('강철 +' + gs + ' · 수정 +' + gc + ' · 코어 +' + gk);
    setTimeout(() => { if (state === 'play') openShop(); }, 1800);
  }
  function gameOver() {
    state = 'over'; burst(P.x, P.y, 3, 60, '#ffc94d', 16); burst(P.x, P.y, 3, 40, '#ff6b57', 14); flashT = .6; shake = 1; snd(80, .9, 'sawtooth', .12, -50);
    const rec = score > stats.best; if (rec) stats.best = score;
    if (stage > stats.maxStage) stats.maxStage = stage;
    saveStats();
    recordRunToRanking(score, stage, evolvedId);
    $('oinfo').innerHTML = '점수 <b>' + score.toLocaleString() + '</b> · 도달 스테이지 <b>' + stage + '</b><br>최고 기록 <b>' + stats.best.toLocaleString() + '</b>' + (rec ? ' (신기록!)' : '');
    $('mini').classList.remove('on');
    setTimeout(() => { if (state === 'over') show('over'); }, 1000);
  }

  /* ---------- 무기 개발소 ---------- */
  function afford(c) { for (const k in c) if (mat[k] < c[k]) return false; return true; }
  function getCap(u) { return evolvedId && evolvedId !== u.id ? u.max - 1 : u.max; }
  function renderShop() {
    $('mats').innerHTML = '보유 재료 — 강철 <b>' + mat.s + '</b> · 수정 <b>' + mat.c + '</b> · 코어 <b>' + mat.k + '</b>' + (evolvedId ? ' · <b style="color:var(--vio)">각성 병기: ' + UPG.find(x => x.id === evolvedId).evoName + '</b>' : '');
    let h = '';
    UPG.forEach((u, i) => {
      const l = lv[u.id], cap = getCap(u), isEvo = evolvedId === u.id, locked = evolvedId && !isEvo && l >= cap;
      const full = l >= cap, c = full ? {} : u.cost(l);
      const lbl = isEvo ? '진화 완료 ★' : locked ? '진화 잠김 (타 무기 각성)' : (l === u.max - 1 && !evolvedId ? '진화 각성! ' : '') + costText(c);
      h += '<div class="u ' + (isEvo ? 'evolved' : locked ? 'locked-evo' : '') + '"><div><b>' + (i + 1) + '. ' + (isEvo ? u.evoName : u.n) + '</b> Lv ' + l + '/' + u.max + (l === u.max - 1 && !evolvedId ? ' <span style="color:var(--gold)">[다음 단계 진화!]</span>' : '') + '</div><button data-i="' + i + '" ' + (full || !afford(c) ? 'disabled' : '') + '>' + lbl + '</button><span>' + u.d + '</span></div>';
    });
    h += '<div class="u"><div><b>' + (UPG.length + 1) + '. 기체 긴급 수리</b> 현재 체력 ' + Math.ceil(P.hp) + '/' + P.max + '</div><button data-i="' + UPG.length + '" ' + (P.hp >= P.max || mat.s < 4 ? 'disabled' : '') + '>강철 4</button><span>기체 내구도를 40 회복합니다</span></div>';
    $('slist').innerHTML = h;
  }
  function buy(i) {
    if (state !== 'shop') return;
    if (i === UPG.length) { if (P.hp < P.max && mat.s >= 4) { mat.s -= 4; P.hp = Math.min(P.max, P.hp + 40); snd(500, .15, 'triangle', .06, 30); } }
    else {
      const u = UPG[i]; if (!u) return;
      const l = lv[u.id], cap = getCap(u); if (l >= cap) return;
      const c = u.cost(l); if (!afford(c)) return;
      for (const k in c) mat[k] -= c[k];
      lv[u.id]++;
      if (lv[u.id] === u.max && !evolvedId) { evolvedId = u.id; stats.evoCount++; saveStats(); showBanner('무기 진화! ' + u.evoName); snd(520, .45, 'sawtooth', .09, 500); }
      else snd(440, .25, 'triangle', .07, 200);
    }
    renderShop();
  }
  $('slist').addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.disabled) buy(+b.dataset.i); });
  function openShop() { if (state !== 'play') return; state = 'shop'; ptr.on = false; renderShop(); show('shop'); }
  function closeShop() { if (state === 'shop') { state = 'play'; show(''); } }

  /* ---------- 컨트롤 ---------- */
  function show(id) { ['menu', 'pause', 'shop', 'over'].forEach(k => $(k).classList.toggle('on', k === id)); }
  function startGame() { reset(); stats.runs++; saveStats(); state = 'play'; show(''); $('mini').classList.add('on'); if (AC && AC.state === 'suspended') AC.resume(); }
  function toMenu() { state = 'menu'; reset(); $('mbest').innerHTML = '최고 기록 <b>' + stats.best.toLocaleString() + '</b>'; $('mini').classList.remove('on'); show('menu'); }
  function pauseGame() { if (state === 'play') { state = 'pause'; ptr.on = false; show('pause'); } }
  function resumeGame() { if (state === 'pause') { state = 'play'; show(''); } }
  function toggleMute() { mute = !mute; $('bm').textContent = mute ? '무음' : '소리'; }

  addEventListener('keydown', e => {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if ([' ', 'Tab'].includes(k)) e.preventDefault();
    keys[k] = true; if (e.repeat) return;
    if (state === 'shop') { if (k >= '1' && k <= '5') buy(+k - 1); else if (k === 'u' || k === 'Tab' || k === 'Escape' || k === 'Enter') closeShop(); return; }
    if (k === 'p' || k === 'Escape') { state === 'play' ? pauseGame() : resumeGame(); }
    else if (k === 'u' || k === 'Tab') openShop();
    else if (k === 'm') toggleMute();
    else if (k === 'q' && state === 'play') triggerUlt('laser');
    else if (k === 'e' && state === 'play') triggerUlt('flame');
    else if (k === 'Enter' && (state === 'menu' || state === 'over')) startGame();
    else if (k === 'Enter' && state === 'pause') resumeGame();
  });
  addEventListener('keyup', e => { keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; ptr.on = false; pauseGame(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });
  document.addEventListener('click', e => { if (e.target.tagName === 'BUTTON') e.target.blur(); });
  function pxy(e) { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; }
  cv.addEventListener('pointerdown', e => { if (state !== 'play') return; const p = pxy(e); ptr.lx = p[0]; ptr.ly = p[1]; ptr.tx = P.x; ptr.ty = P.y; ptr.on = true; try { cv.setPointerCapture(e.pointerId); } catch (x) {} });
  cv.addEventListener('pointermove', e => { if (!ptr.on) return; const p = pxy(e); ptr.tx = Math.max(-8, Math.min(8, ptr.tx + (p[0] - ptr.lx) * 30)); ptr.ty = Math.max(-4.5, Math.min(4.5, ptr.ty - (p[1] - ptr.ly) * 20)); ptr.lx = p[0]; ptr.ly = p[1]; });
  ['pointerup', 'pointercancel'].forEach(ev => cv.addEventListener(ev, () => { ptr.on = false; }));
  $('bstart').onclick = startGame; $('bre').onclick = startGame; $('bres').onclick = resumeGame;
  $('bq').onclick = toMenu; $('bp').onclick = pauseGame; $('bm').onclick = toggleMute;
  $('bl').onclick = () => triggerUlt('laser'); $('bf').onclick = () => triggerUlt('flame');
  $('bu').onclick = openShop; $('bgo').onclick = closeShop;

  /* ---------- 업데이트 ---------- */
  const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const allT = () => rk.concat(en, boss ? [boss] : []);
  function updFx(dt) {
    for (const s of stars) { s.z -= 40 * dt; if (s.z < 1) { s.z = 220; s.x = rand(-70, 70); s.y = rand(-40, 40); } }
    for (const p of pt) { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.l -= dt; }
    pt = pt.filter(p => p.l > 0);
    if (shake > 0) shake = Math.max(0, shake - 2 * dt);
    if (flashT > 0) flashT -= dt;
  }
  function pickTarget(m, exclude) {
    let bt = null, bd = 1e9;
    for (const t of allT()) { if (t.dead || t === exclude || t.z < m.z - 2) continue; const d = d3(m, t); if (d < bd) { bd = d; bt = t; } }
    return bt;
  }
  function dmgTarget(t, d) {
    t.hp -= d; t.fl = .06;
    if (t.hp <= 0 && !t.dead) { if (t === boss) killBoss(); else if (t.m) killRock(t); else killEn(t); }
  }
  function update(dt) {
    time += dt; updFx(dt);
    const dx = (keys.d ? 1 : 0) - (keys.a ? 1 : 0), dy = (keys.w ? 1 : 0) - (keys.s ? 1 : 0);
    const ox = P.x, oy = P.y;
    P.x += dx * 11 * dt; P.y += dy * 9 * dt;
    if (ptr.on) { const k = Math.min(1, dt * 9); P.x += (ptr.tx - P.x) * k; P.y += (ptr.ty - P.y) * k; }
    P.x = Math.max(-8, Math.min(8, P.x)); P.y = Math.max(-4.5, Math.min(4.5, P.y));
    P.vx = (P.x - ox) / dt; P.vy = (P.y - oy) / dt;
    P.roll += (Math.max(-.08, Math.min(.08, -P.vx * .004)) - P.roll) * Math.min(1, dt * 6);
    if (P.inv > 0) P.inv -= dt; if (P.rateBeamT > 0) P.rateBeamT -= dt; P.cd -= dt;
    if (!P.ultType && P.ult < 100) P.ult = Math.min(100, P.ult + 1.5 * dt);
    updMini();

    if ((keys[' '] || ptr.on) && P.cd <= 0) {
      const rm = Math.pow(.85, lv.rate);
      if (evolvedId === 'rate') {
        P.cd = .11; P.rateBeamT = .12; const dmg = 2.4 + lv.dmg * .5;
        for (const t of allT()) { if (t.dead || t.z < 0) continue; if (Math.hypot(t.x - P.x, t.y - P.y) < t.r + 1.1) dmgTarget(t, dmg); }
        snd(880, .05, 'sawtooth', .022, -200);
      } else if (evolvedId === 'multi') {
        P.cd = .22 * rm; const dmg = 1.7 + lv.dmg * .6;
        for (let i = 0; i < 5; i++) bul.push({ x: P.x + rand(-.5, .5), y: P.y - .8, z: 2.6, vx: rand(-16, 16), vy: rand(-10, 12), vz: 165, dmg, life: 1.3, kind: 'vamp', r: .7 });
        snd(680, .07, 'triangle', .03, -200);
      } else if (evolvedId === 'dmg') {
        P.cd = .26 * rm; const offs = [[0], [-.6, .6], [-.9, 0, .9]][Math.min(2, lv.multi)];
        for (const o of offs) bul.push({ x: P.x + o, y: P.y - .8, z: 2.6, vx: -o * 1.5, vy: 3.2, vz: 155, dmg: 7.5, life: 1.4, kind: 'plasma', r: 1.3 });
        snd(340, .09, 'sawtooth', .04, -150);
      } else {
        P.cd = .24 * rm; const offs = [[0], [-.5, .5], [-.8, 0, .8]][Math.min(2, lv.multi)];
        const dmg = 1.5 + lv.dmg * .6;
        for (const o of offs) bul.push({ x: P.x + o, y: P.y - .9, z: 2.6, vx: -o * 2, vy: 3.8, vz: 170, dmg, life: 1.3, kind: 'norm', r: .6 });
        snd(720, .06, 'square', .025, -300);
      }
    }

    if (P.ultType) {
      P.ultT -= dt; P.sx -= dt;
      if (P.ultType === 'laser') {
        for (const t of allT()) { if (t.dead || t.z < 0) continue; if (Math.hypot(t.x - P.x, t.y - P.y) < t.r + 1.5) dmgTarget(t, 55 * dt); }
        for (const b of eb) if (b.z > 0 && Math.hypot(b.x - P.x, b.y - P.y) < 2.2) b.dead = true;
        if (P.sx <= 0) { P.sx = .07; snd(220 + Math.random() * 70, .07, 'sawtooth', .035, -80); }
      } else {
        const dps = 55, rg = 58;
        for (const t of allT()) {
          if (t.dead || t.z < 0 || t.z - t.r > rg) continue;
          if (Math.hypot(t.x - P.x, t.y - P.y) < t.r + 1.6 + t.z * .18) dmgTarget(t, dps * dt);
        }
        for (const b of eb) if (b.z > 0 && b.z < rg && Math.hypot(b.x - P.x, b.y - P.y) < 1.8 + b.z * .16) b.dead = true;
        for (let i = 0; i < 9; i++) { const vz = rand(45, 75); pt.push({ x: P.x + rand(-.4, .4), y: P.y - .8, z: 2.5, vx: rand(-1, 1) * vz * .15, vy: rand(-1, 1) * vz * .15 + vz * .02, vz, l: rand(.35, .6), ml: .6, c: ['#ffc94d', '#ff9a3d', '#ff6b57'][i % 3], sz: rand(2, 5) }); }
        if (P.sx <= 0) { P.sx = .08; snd(75 + Math.random() * 40, .08, 'sawtooth', .04, -30); }
      }
      if (P.ultT <= 0) { P.ultType = null; updMini(); }
    }

    if (lv.msl > 0) {
      P.mt -= dt;
      if (P.mt <= 0 && (rk.length || en.length || boss)) {
        if (evolvedId === 'msl') {
          P.mt = 1.5;
          for (let i = 0; i < 2; i++) { const sg = i ? 1 : -1; ms.push({ x: P.x + sg * .9, y: P.y - .9, z: 2.5, vx: sg * 10, vy: 6, vz: 65, l: 3.2, t: null, split: false }); }
        } else {
          P.mt = 4 - .45 * lv.msl;
          for (let i = 0; i < lv.msl; i++) ms.push({ x: P.x + (i - (lv.msl - 1) / 2) * .9, y: P.y - .9, z: 2.5, vx: (i - (lv.msl - 1) / 2) * 8, vy: 6, vz: 60, l: 3, t: null, split: false });
        }
        snd(300, .3, 'sawtooth', .05, 300);
      }
    }
    if (bannerT > 0) bannerT -= dt; if (toastT > 0) toastT -= dt;

    if ((tR -= dt) <= 0) {
      tR = Math.max(.35, 1 - stage * .07) * rand(.7, 1.3) * (boss ? 1.8 : 1);
      const r = Math.random();
      rk.push(mkRock(r < .25 ? 0 : r < .65 ? 1 : 2, rand(-11, 11), rand(-6, 6), 135));
    }
    if (!boss && stage >= 2 && (tE -= dt) <= 0) {
      if (stage >= 3) { tE = Math.max(1.4, 3.4 - stage * .25) * rand(.75, 1.15); spawnEn(Math.random() < .45); if (Math.random() < .55) spawnEn(true); }
      else { tE = 4.8 * rand(.85, 1.2); spawnEn(false); }
    }
    if (!boss && prog >= target()) mkBoss();

    for (const b of bul) { b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.life -= dt; if (b.life <= 0 || b.z > 190) b.dead = true; }
    for (const b of eb) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.z < -10 || b.z > 200) b.dead = true;
      else if (d3(b, { x: P.x, y: P.y, z: 0 }) < 1.5 + b.r) { b.dead = true; hurt(12); }
    }
    for (const r of rk) {
      r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt;
      for (let i = 0; i < 3; i++) r.rot[i] += r.sp[i] * dt;
      if (r.fl > 0) r.fl -= dt;
      if (r.z < -9 || Math.abs(r.x) > 30) { r.dead = true; continue; }
      if (d3(r, { x: P.x, y: P.y, z: 0 }) < r.r + 1.2) { r.dead = true; burst(r.x, r.y, r.z, 10, '#a79fc9', 10); hurt([26, 15, 8][r.s]); }
    }
    for (const e of en) {
      e.t += dt; if (e.fl > 0) e.fl -= dt;
      if (e.k === 0) {
        if (e.st === 0) { e.z -= 30 * dt; if (e.z <= e.hz) e.st = 1; }
        else if (e.st === 1) {
          e.x = e.bx + Math.sin(e.t * 1.3 + e.ph) * 4; e.y = e.by + Math.sin(e.t * .9 + e.ph) * 1.5;
          if ((e.cd -= dt) <= 0) { e.cd = stage >= 3 ? 1.45 : 1.8; eShot(e.x, e.y, e.z, 58); }
          if (e.t > 10) e.st = 2;
        } else { e.z -= 45 * dt; e.x += (P.x - e.x) * dt; e.y += (P.y - e.y) * dt; }
      } else {
        e.z -= 40 * dt;
        e.x += Math.sign(P.x - e.x) * Math.min(Math.abs(P.x - e.x), 6.5 * dt);
        e.y += Math.sign(P.y - e.y) * Math.min(Math.abs(P.y - e.y), 5.5 * dt);
      }
      if (e.z < -9) { e.dead = true; continue; }
      if (d3(e, { x: P.x, y: P.y, z: 0 }) < e.r + 1.2) { killEn(e); hurt(e.k ? 18 : 22); }
    }

    if (boss) {
      const B = boss; B.t += dt; if (B.fl > 0) B.fl -= dt;
      if (B.z > 48) B.z -= 38 * dt;
      else {
        B.x = Math.sin(B.t * B.d.fx) * B.d.ax; B.y = 1 + Math.sin(B.t * B.d.fy) * B.d.ay;
        if ((B.cd -= dt) <= 0) {
          B.pat = (B.pat + 1) % 3; B.cd = B.hp < B.max / 2 ? 1.1 : 1.6;
          const pid = B.d.pats[B.pat];
          if (pid === 0) { for (let i = -2; i <= 2; i++) eShot(B.x, B.y, B.z - 3, 60, i * 2.4, 0); }
          else if (pid === 1) { for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; ebul(B.x, B.y, B.z - 3, Math.cos(a) * 14, Math.sin(a) * 14, -55); } snd(140, .25, 'sawtooth', .06, -60); }
          else if (pid === 2) { for (let i = 0; i < 3; i++) rk.push(mkRock(1, P.x + rand(-5, 5), rand(-4, 4), B.z - 4, 0, 0, -55)); }
          else if (pid === 3) { for (let i = 0; i < 18; i++) { const a = i * .55 + B.t; ebul(B.x, B.y, B.z - 3, Math.cos(a) * (6 + i * .5), Math.sin(a) * (6 + i * .5), -(40 + i * 1.2)); } snd(180, .3, 'sawtooth', .06, -80); }
          else { const gx = rand(-6, 6), gy = rand(-3, 3); for (let ix = -9; ix <= 9; ix += 2.2) for (let iy = -5; iy <= 5; iy += 2.2) if (Math.hypot(ix - gx, iy - gy) > 2.8) ebul(B.x, B.y, B.z - 3, (ix - B.x) * .05, (iy - B.y) * .05, -42); snd(100, .35, 'square', .06, -30); }
        }
      }
    }

    for (const m of it) {
      m.rt += dt * 3;
      const dx2 = P.x - m.x, dy2 = P.y - m.y, dz2 = 0 - m.z, d = Math.hypot(dx2, dy2, dz2) || 1;
      if (d < 14) { const k = Math.min(1, dt * 5); m.vx += (dx2 / d * 26 - m.vx) * k; m.vy += (dy2 / d * 26 - m.vy) * k; m.vz += (dz2 / d * 26 - m.vz) * k; }
      m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
      if (m.z < -9) { m.dead = true; continue; }
      if (d < 2.3) { m.dead = true; const n = m.t === 's' ? 2 : 1; mat[m.t] += n; stats.matsTotal += n; snd(660, .15, 'triangle', .06, 500); say('+' + n + ' ' + NAME[m.t]); }
    }

    const splits = [];
    for (const m of ms) {
      m.l -= dt; if (m.l <= 0) { m.dead = true; continue; }
      if (!m.t || m.t.dead) m.t = pickTarget(m, m.ignore);
      let tx = 0, ty = 0, tz = 92;
      if (m.t) { const a = m.t.x - m.x, b = m.t.y - m.y, c = m.t.z - m.z, l = Math.hypot(a, b, c) || 1; tx = a / l * 92; ty = b / l * 92; tz = c / l * 92; }
      const k = Math.min(1, dt * 4.8); m.vx += (tx - m.vx) * k; m.vy += (ty - m.vy) * k; m.vz += (tz - m.vz) * k;
      m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
      if (Math.random() < .65) pt.push({ x: m.x, y: m.y, z: m.z - .5, vx: 0, vy: 0, vz: 0, l: .28, ml: .28, c: m.split ? '#46e0d0' : '#ffc94d' });
      for (const t of allT()) {
        if (t.dead || t === m.ignore) continue;
        if (d3(m, t) < t.r + .9) {
          m.dead = true; burst(m.x, m.y, m.z, 14, m.split ? '#46e0d0' : '#ffc94d', 10); snd(110, .22, 'sawtooth', .06, -50);
          dmgTarget(t, m.split ? 7.5 : 11 + 3 * lv.msl + lv.dmg);
          if (!m.split && evolvedId === 'msl') {
            for (let s = 0; s < 2; s++) { const sg = s ? 1 : -1; splits.push({ x: m.x + sg * 1.2, y: m.y + rand(-1, 1), z: m.z, vx: sg * 22, vy: rand(-8, 8), vz: 40, l: 2.4, t: pickTarget({ x: m.x + sg * 3, y: m.y, z: m.z }, t), split: true, ignore: t }); }
          }
          break;
        }
      }
    }
    if (splits.length) ms.push(...splits);

    for (const b of bul) {
      if (b.dead) continue;
      const all = allT();
      for (const t of all) {
        if (t.dead) continue;
        const dz = Math.min(Math.abs(b.z - t.z), Math.abs(b.z - b.vz * .012 - t.z)), dx3 = b.x - t.x, dy3 = b.y - t.y;
        if (Math.hypot(dx3, dy3, dz) < t.r + (b.r || .6)) {
          b.dead = true; dmgTarget(t, b.dmg);
          if (b.kind === 'plasma') {
            burst(b.x, b.y, b.z, 16, '#b36bff', 12);
            for (const u of all) { if (!u.dead && u !== t && d3(b, u) < u.r + 3.5) dmgTarget(u, b.dmg * .5); }
            snd(150, .12, 'sawtooth', .05, -60);
          } else if (b.kind === 'vamp') {
            P.hp = Math.min(P.max, P.hp + .2); burst(b.x, b.y, b.z, 5, '#46e0d0', 8);
          } else if (t.hp > 0) snd(200, .05, 'square', .03, -50);
          break;
        }
      }
    }
    bul = bul.filter(o => !o.dead); eb = eb.filter(o => !o.dead); rk = rk.filter(o => !o.dead); en = en.filter(o => !o.dead); it = it.filter(o => !o.dead); ms = ms.filter(o => !o.dead);
  }

  /* ---------- 렌더링 ---------- */
  function line(a, b, c, w) { if (!a || !b) return; ctx.strokeStyle = c; ctx.lineWidth = w || 1; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  function circ(x, y, r, c) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill(); }
  function drawPerspectiveLaser(isUlt) {
    const far = proj(P.x, P.y, 190), L = proj(P.x - 1.6, P.y - 1.2, 2.2), R = proj(P.x + 1.6, P.y - 1.2, 2.2);
    if (!far || !L || !R) return;
    const pulse = .85 + Math.random() * .15;
    const oc = isUlt ? 'rgba(255,79,139,' + (.26 * pulse) + ')' : 'rgba(70,224,208,' + (.24 * pulse) + ')';
    const mc = isUlt ? 'rgba(255,140,180,' + (.55 * pulse) + ')' : 'rgba(130,245,235,' + (.55 * pulse) + ')';
    const wo = isUlt ? 26 : 16, wm = isUlt ? 11 : 7;
    for (const n of [L, R]) {
      const dx = far.x - n.x, dy = far.y - n.y, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
      ctx.fillStyle = oc; ctx.beginPath(); ctx.moveTo(n.x + nx * wo, n.y + ny * wo); ctx.lineTo(n.x - nx * wo, n.y - ny * wo); ctx.lineTo(far.x - nx * 1.5, far.y - ny * 1.5); ctx.lineTo(far.x + nx * 1.5, far.y + ny * 1.5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = mc; ctx.beginPath(); ctx.moveTo(n.x + nx * wm, n.y + ny * wm); ctx.lineTo(n.x - nx * wm, n.y - ny * wm); ctx.lineTo(far.x - nx * .8, far.y - ny * .8); ctx.lineTo(far.x + nx * .8, far.y + ny * .8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(n.x + nx * wm * .35, n.y + ny * wm * .35); ctx.lineTo(n.x - nx * wm * .35, n.y - ny * wm * .35); ctx.lineTo(far.x, far.y); ctx.closePath(); ctx.fill();
    }
    circ(far.x, far.y, isUlt ? 14 : 9, isUlt ? 'rgba(255,120,170,.45)' : 'rgba(70,224,208,.45)'); circ(far.x, far.y, isUlt ? 5 : 3, '#fff');
  }
  function drawBG() {
    ctx.fillStyle = '#0a0e24'; ctx.fillRect(0, 0, W, H);
    let g = ctx.createRadialGradient(220, 190, 10, 220, 190, 380); g.addColorStop(0, 'rgba(108,92,231,.25)'); g.addColorStop(1, 'rgba(108,92,231,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    g = ctx.createRadialGradient(780, 150, 5, 780, 150, 100); g.addColorStop(0, '#ffb48a'); g.addColorStop(.6, '#c4506a'); g.addColorStop(1, '#4b2a5e');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(780, 150, 100, 0, 6.283); ctx.fill();
    ctx.strokeStyle = 'rgba(244,236,216,.25)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(780, 150, 170, 28, -.35, 0, 6.283); ctx.stroke();
    for (const s of stars) { const a = proj(s.x, s.y, s.z), b = proj(s.x, s.y, s.z + 3.5); if (!a || !b) continue; line(a, b, 'rgba(244,236,216,' + Math.max(.1, .9 * (1 - s.z / 220)) + ')', a.s > 1.5 ? 2 : 1); }
    const gy = -6.5, off = (time * 30) % 12;
    for (let x = -30; x <= 30; x += 6)line(proj(x, gy, 0), proj(x, gy, 220), 'rgba(108,92,231,.22)');
    for (let z = -off; z < 220; z += 12) { if (z < -6) continue; line(proj(-30, gy, z), proj(30, gy, z), 'rgba(108,92,231,' + (.3 * (1 - Math.max(0, z) / 220)) + ')'); }
  }
  function drawShip() { drawMesh(M.ship, 0, -.2, 10, [.3, time, 0], 1.3, PAL.ship, false); }
  function drawScene() {
    const L = [];
    for (const r of rk) L.push([r.z, () => drawMesh(r.m, r.x, r.y, r.z, r.rot, r.r, PAL.rock[r.kind], r.fl > 0)]);
    for (const e of en) L.push([e.z, () => drawMesh(e.k ? M.drone : M.fighter, e.x, e.y, e.z, [0, Math.sin(e.t * 2) * .4, Math.sin(e.t * 1.5) * .3], 1, e.k ? PAL.drone : PAL.fighter, e.fl > 0)]);
    if (boss) {
      const B = boss; L.push([B.z, () => {
        const d = B.d, g = B.g, r = [0, Math.sin(B.t) * .15, Math.sin(B.t * .7) * .1], fl = B.fl > 0, orb = [];
        if (d.orbit) for (let i = 0; i < d.orbit; i++) { const a = B.t * 1.5 + i * 6.283 / d.orbit; orb.push([Math.sin(a), () => drawMesh(M.orb, B.x + Math.cos(a) * 8.5 * g, B.y + Math.sin(a) * 3 * g, B.z + Math.sin(a) * 2.5, [a, a, 0], 1.1 * g, d.wp, fl)]); }
        for (const o of orb) if (o[0] > 0) o[1]();
        for (const p of d.parts || []) drawMesh(M[p[3]], B.x + p[0] * g, B.y + p[1] * g, B.z + p[2], r, p[4] * g, d.wp, fl);
        drawMesh(M[d.body], B.x, B.y, B.z, r, d.bs * g, d.pal, fl);
        for (const o of orb) if (o[0] <= 0) o[1]();
        const p = proj(B.x, B.y, B.z - 4 * g); if (p) { circ(p.x, p.y, .9 * p.s * (1 + Math.sin(time * 6) * .1), d.core); circ(p.x, p.y, .4 * p.s, '#0a0e24'); }
      }]);
    }
    for (const m of it) L.push([m.z, () => drawMesh(M.gem, m.x, m.y, m.z, [0, m.rt, 0], 1, PAL.gem[m.t], false)]);
    for (const b of bul) L.push([b.z, () => {
      if (b.kind === 'plasma') { const p = proj(b.x, b.y, b.z); if (!p) return; const rad = Math.max(5, b.r * p.s); circ(p.x, p.y, rad * 1.75, 'rgba(155,109,255,.32)'); circ(p.x, p.y, rad, '#9b6dff'); circ(p.x, p.y, rad * .45, '#f3e5ff'); }
      else if (b.kind === 'vamp') { line(proj(b.x, b.y, b.z), proj(b.x, b.y, b.z - 3), 'rgba(255,107,157,.45)', 5); line(proj(b.x, b.y, b.z), proj(b.x, b.y, b.z - 3), '#9effe8', 2); }
      else { line(proj(b.x, b.y, b.z), proj(b.x, b.y, b.z - 3), 'rgba(70,224,208,.35)', 6); line(proj(b.x, b.y, b.z), proj(b.x, b.y, b.z - 3), '#d8fff9', 2.5); }
    }]);
    for (const b of eb) L.push([b.z, () => { const p = proj(b.x, b.y, b.z); if (!p) return; circ(p.x, p.y, b.r * p.s * 1.8, 'rgba(255,107,87,.35)'); circ(p.x, p.y, b.r * p.s, '#ff6b57'); circ(p.x, p.y, b.r * p.s * .4, '#fff'); }]);
    for (const m of ms) L.push([m.z, () => {
      const p = proj(m.x, m.y, m.z), q = proj(m.x - m.vx * .03, m.y - m.vy * .03, m.z - m.vz * .03);
      if (p && q) { line(p, q, m.split ? '#46e0d0' : '#ffc94d', m.split ? 3 : 4); circ(p.x, p.y, Math.max(2, .3 * p.s), '#fff'); }
    }]);
    if (state === 'menu') L.push([10, drawShip]);
    L.sort((a, b) => b[0] - a[0]);
    for (const o of L) o[1]();
    if (state === 'play') { if (P.ultType === 'laser') drawPerspectiveLaser(true); else if (P.rateBeamT > 0) drawPerspectiveLaser(false); }
    for (const p of pt) { const q = proj(p.x, p.y, p.z); if (!q) continue; ctx.globalAlpha = Math.max(0, p.l / p.ml); ctx.fillStyle = p.c; const s = Math.max(1.5, .14 * q.s * (p.sz || 1)); ctx.fillRect(q.x - s / 2, q.y - s / 2, s, s); }
    ctx.globalAlpha = 1;
  }
  function drawCockpit() {
    ctx.fillStyle = '#0d1128';
    ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, H - 46); ctx.lineTo(W * .2, H - 72); ctx.lineTo(W * .8, H - 72); ctx.lineTo(W, H - 46); ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(70,224,208,.55)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, H - 46); ctx.lineTo(W * .2, H - 72); ctx.lineTo(W * .8, H - 72); ctx.lineTo(W, H - 46); ctx.stroke();
    ctx.fillStyle = '#0d1128';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(120, 0); ctx.lineTo(0, 130); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(W, 0); ctx.lineTo(W - 120, 0); ctx.lineTo(W, 130); ctx.closePath(); ctx.fill();
    ctx.fillRect(0, 0, 14, H - 46); ctx.fillRect(W - 14, 0, 14, H - 46);
    ctx.strokeStyle = 'rgba(108,92,231,.6)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(120, 0); ctx.lineTo(0, 130); ctx.moveTo(W - 120, 0); ctx.lineTo(W, 130); ctx.moveTo(14, 130); ctx.lineTo(14, H - 46); ctx.moveTo(W - 14, 130); ctx.lineTo(W - 14, H - 46); ctx.stroke();
  }
  function drawCross() {
    const x = W / 2, y = H / 2; ctx.strokeStyle = 'rgba(70,224,208,.85)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, 16, 0, 6.283); ctx.moveTo(x - 30, y); ctx.lineTo(x - 20, y); ctx.moveTo(x + 20, y); ctx.lineTo(x + 30, y); ctx.moveTo(x, y - 30); ctx.lineTo(x, y - 20); ctx.moveTo(x, y + 20); ctx.lineTo(x, y + 30); ctx.stroke();
  }
  function txt(t, x, y, sz, c, al) { ctx.font = 'bold ' + sz + 'px ' + FONT; ctx.fillStyle = c; ctx.textAlign = al || 'left'; ctx.fillText(t, x, y); }
  function drawHUD() {
    ctx.fillStyle = 'rgba(244,236,216,.15)'; ctx.fillRect(20, 18, 220, 14);
    ctx.fillStyle = P.hp > P.max * .3 ? '#46e0d0' : '#ff6b57'; ctx.fillRect(20, 18, 220 * P.hp / P.max, 14);
    txt('기체 ' + P.hp.toFixed(1) + ' / ' + P.max, 20, 50, 13, '#f4ecd8');
    txt('강철 ' + mat.s, 20, 72, 15, '#c5cce0'); txt('수정 ' + mat.c, 92, 72, 15, '#46e0d0'); txt('코어 ' + mat.k, 164, 72, 15, '#ffc94d');
    const ur = P.ultType ? P.ultT / 3.5 : P.ult / 100;
    ctx.fillStyle = 'rgba(244,236,216,.15)'; ctx.fillRect(20, 84, 220, 9);
    ctx.fillStyle = P.ultType ? '#ff6b57' : P.ult >= 100 ? '#ffc94d' : '#6c5ce7'; ctx.fillRect(20, 84, 220 * ur, 9);
    txt(P.ultType ? '필살기 가동 중!' : P.ult >= 100 ? '필살기 준비 완료! [Q] 레이저 / [E] 화염' : '필살기 충전 ' + Math.floor(P.ult) + '%', 20, 108, 12, P.ult >= 100 ? '#ffc94d' : '#c9c3b3');
    txt(String(score), W - 20, 36, 26, '#f4ecd8', 'right'); txt('최고 ' + Math.max(stats.best, score) + ' · 스테이지 ' + stage, W - 20, 56, 13, '#c9c3b3', 'right');
    if (boss) { const w = 360; ctx.fillStyle = 'rgba(244,236,216,.15)'; ctx.fillRect(W / 2 - w / 2, 18, w, 12); ctx.fillStyle = '#ff6b57'; ctx.fillRect(W / 2 - w / 2, 18, w * Math.max(0, boss.hp) / boss.max, 12); txt(boss.d.n + ' · 스테이지 ' + stage, W / 2, 48, 14, '#ff6b57', 'center'); }
    else { const w = 260, pr = Math.min(1, prog / target()); ctx.fillStyle = 'rgba(244,236,216,.15)'; ctx.fillRect(W / 2 - w / 2, 18, w, 8); ctx.fillStyle = '#ffc94d'; ctx.fillRect(W / 2 - w / 2, 18, w * pr, 8); txt('보스 접근도', W / 2, 44, 12, '#c9c3b3', 'center'); }
    const evo = evolvedId ? ' ★각성: ' + UPG.find(x => x.id === evolvedId).evoName : '';
    txt('화력 ' + lv.dmg + ' · 연사 ' + lv.rate + ' · 멀티 ' + lv.multi + ' · 미사일 ' + lv.msl + evo, 20, H - 16, 13, evolvedId ? '#d3bfff' : '#9d98b0');
    if (bannerT > 0) { ctx.globalAlpha = Math.min(1, bannerT * 2); txt(banner, W / 2, H * .3, 36, '#f4ecd8', 'center'); ctx.globalAlpha = 1; }
    if (toastT > 0) { ctx.globalAlpha = Math.min(1, toastT * 2); txt(toast, W / 2, H - 90, 18, '#46e0d0', 'center'); ctx.globalAlpha = 1; }
  }
  function draw() {
    ctx.save();
    if (shake > 0) ctx.translate(rand(-1, 1) * shake * 14, rand(-1, 1) * shake * 14);
    cam.x = P.x; cam.y = P.y;
    ctx.translate(W / 2, H / 2); ctx.rotate(state === 'menu' ? 0 : P.roll); ctx.translate(-W / 2, -H / 2);
    drawBG(); drawScene();
    ctx.restore();
    if (state !== 'menu') {
      drawCockpit();
      if (state === 'play') drawCross();
      if (flashT > 0) { ctx.fillStyle = 'rgba(255,60,40,' + Math.min(.45, flashT) + ')'; ctx.fillRect(0, 0, W, H); }
      drawHUD();
    }
  }

  let last = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    const dt = Math.min(.033, (t - last) / 1000 || .016); last = t;
    if (state === 'play') update(dt);
    else if (state === 'over' || state === 'menu') { time += dt; updFx(dt); }
    draw();
  }

  reset();
  $('mbest').innerHTML = '최고 기록 <b>' + stats.best.toLocaleString() + '</b>';
  requestAnimationFrame(loop);
})();
