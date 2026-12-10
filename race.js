// 눈썰매 레이스 — 최대 6명, 방장 브라우저가 판정(아이템·순위), 각자 자기 썰매는 직접 움직임
import * as THREE from './vendor/three.module.min.js';

const $ = (id) => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const wrapA = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

const PEER_PREFIX = 'undongjang-sled-v1-';
const COLORS = ['#ff5a5f', '#3d8be0', '#3cc46b', '#ffb51e', '#a66bf0', '#ff7fc0'];
const BOT_NAMES = ['눈사람', '펭귄', '북극곰', '고드름', '눈토끼', '썰매'];
const MAX_PLAYERS = 6, LAPS = 3;
const HW = 9, WALL = 11;               // 길 반폭, 눈둑 위치
const MAXV = 27, BOOSTV = 46, OFFV = 13, ACC = 15, TURN = 1.75;
const ITEMS = { boost: '🚀', snow: '❄️', ice: '🧊', boost3: '⚡' };
const ITEM_NAME = { boost: '부스터', snow: '눈덩이', ice: '빙판', boost3: '3단 부스터' };

// ───────── 코스 ─────────
const CP = [[30, 0, 0], [90, 0, 0], [130, 15, 1], [150, 50, 4], [140, 90, 7], [100, 105, 8], [70, 85, 6], [60, 55, 4], [30, 50, 3], [0, 70, 5],
  [-20, 110, 8], [-60, 120, 9], [-100, 95, 6], [-110, 50, 3], [-80, 20, 1], [-60, -20, 0], [-90, -60, 2], [-60, -95, 3], [-10, -90, 1], [15, -55, 0], [10, -20, 0]];
const curve = new THREE.CatmullRomCurve3(CP.map(([x, z, y]) => new THREE.Vector3(x, y, z)), true, 'centripetal');
const TRACK_LEN = curve.getLength();
const N = Math.round(TRACK_LEN);
const SAMP = [];
{
  const pts = curve.getSpacedPoints(N);
  for (let i = 0; i < N; i++) {
    const a = pts[i], b = pts[(i + 1) % N];
    let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    SAMP.push({ x: a.x, y: a.y, z: a.z, tx, tz, nx: tz, nz: -tx, d: i * TRACK_LEN / N, ty: (b.y - a.y) / l });
  }
}
function nearestIdx(x, z, from) {
  let best = from, bd = Infinity;
  const scan = (a, b) => { for (let k = a; k <= b; k++) { const i = ((k % N) + N) % N, s = SAMP[i], d = (s.x - x) ** 2 + (s.z - z) ** 2; if (d < bd) { bd = d; best = i; } } };
  if (from == null) scan(0, N - 1); else { scan(from - 12, from + 40); if (bd > 400) scan(0, N - 1); }
  return best;
}
function lateral(x, z, i) { const s = SAMP[i]; return (x - s.x) * s.nx + (z - s.z) * s.nz; }
function atD(d, lat) { const i = ((Math.floor(d / TRACK_LEN * N) % N) + N) % N, s = SAMP[i]; return { x: s.x + s.nx * lat, z: s.z + s.nz * lat, y: s.y, i }; }
function headingAt(i) { const s = SAMP[i]; return Math.atan2(s.tx, s.tz); }

// ───────── 썰매 물리 (방장·참가자 모두 같은 함수) ─────────
function newRacer() { return { x: 0, z: 0, y: 0, h: 0, sp: 0, idx: 0, lat: 0, spin: 0, boostT: 0, lap: 0 }; }
function stepRacer(r, inp, dt) {
  let maxV = MAXV * (r.vmul || 1);
  if (r.boostT > 0) { r.boostT -= dt; maxV = BOOSTV; r.sp = Math.max(r.sp, BOOSTV * 0.92); }
  if (r.spin > 0) {
    r.spin -= dt; r.spinA = (r.spinA || 0) + 11 * dt; r.sp *= Math.pow(0.2, dt);
  } else {
    r.spinA = 0;
    if (inp.gas) r.sp += ACC * (r.sp < 8 ? 1.4 : 1) * dt;
    else if (!inp.brake) r.sp -= 5 * dt * Math.sign(r.sp);
    if (inp.brake) r.sp -= (r.sp > 0 ? 28 : 10) * dt;
    const sf = clamp(Math.abs(r.sp) / 10, 0, 1);
    r.h -= inp.steer * TURN * (0.35 + 0.65 * sf) * (r.sp >= -0.5 ? 1 : -1) * (r.sp > 24 ? 0.9 : 1) * dt;
  }
  const s = SAMP[r.idx];
  r.sp -= 7 * s.ty * (Math.sin(r.h) * s.tx + Math.cos(r.h) * s.tz) * dt; // 오르막은 느리게, 내리막은 빠르게
  if (Math.abs(r.lat) > HW) maxV = Math.min(maxV, OFFV);
  if (r.sp > maxV) r.sp = Math.max(maxV, r.sp - 30 * dt);
  r.sp = Math.max(r.sp, -7);
  r.x += Math.sin(r.h) * r.sp * dt; r.z += Math.cos(r.h) * r.sp * dt;
  r.idx = nearestIdx(r.x, r.z, r.idx);
  r.lat = lateral(r.x, r.z, r.idx);
  if (Math.abs(r.lat) > WALL) { // 눈둑에 부딪힘
    const s2 = SAMP[r.idx], over = Math.abs(r.lat) - WALL, sg = Math.sign(r.lat);
    r.x -= s2.nx * over * sg; r.z -= s2.nz * over * sg; r.lat = WALL * sg;
    const th = Math.atan2(s2.tx, s2.tz), fw = Math.cos(wrapA(r.h - th)) >= 0 ? th : th + Math.PI;
    r.h += wrapA(fw - r.h) * 0.25; r.sp *= Math.pow(0.35, dt * 4);
    r.bump = 0.25;
  }
  r.y = SAMP[r.idx].y;
}
function trackLap(r, oldIdx) {
  if (oldIdx > N * 0.75 && r.idx < N * 0.25) r.lap++;
  else if (oldIdx < N * 0.25 && r.idx > N * 0.75) r.lap--;
}
function progress(p) { return p.lap * TRACK_LEN + SAMP[p.idx].d; }

// ───────── 저장/코인 ─────────
function addCoins(n, why) {
  const c = +(localStorage.getItem('nn-coins') ?? 15) + n;
  localStorage.setItem('nn-coins', c);
  feed(`+${n} 코인 · ${why}`);
}

// ───────── 상태 ─────────
let role = null, peer = null, roomCode = '', hostConn = null, nextId = 1;
const conns = new Map();
const me = { id: null, name: '', color: 0 };
let S = null;            // 방장 상태
let snap = null, snapAt = 0; // 참가자가 받은 최신 상태
let lastEv = 0;
const local = newRacer(); // 내 썰매 (내가 직접 움직임)
let localFin = 0, useN = 0, phase = 'title';

// ───────── 화면 ─────────
function show(id) { ['screen-title', 'screen-lobby', 'screen-result'].forEach((s) => $(s).classList.toggle('hidden', s !== id)); }
function flash(id, text, color) { const el = $(id); el.textContent = text; el.style.color = color || ''; }
function busy(b) { $('btn-create').disabled = b; $('btn-join').disabled = b; }
function warpTo(url) { $('warp').className = 'warp out'; setTimeout(() => location.href = url, 520); }

(function initTitle() {
  me.name = localStorage.getItem('nn-name') || '';
  me.color = +(localStorage.getItem('nn-color') || Math.floor(Math.random() * 6));
  $('name').value = me.name;
  COLORS.forEach((c, i) => { const d = document.createElement('div'); d.style.background = c; d.onclick = () => { me.color = i; draw(); }; $('colors').appendChild(d); });
  function draw() { [...$('colors').children].forEach((d, i) => d.classList.toggle('on', i === me.color)); }
  draw();
  const qs = new URLSearchParams(location.search).get('room');
  if (qs) $('code').value = qs.toUpperCase().slice(0, 4);
  $('btn-create').onclick = () => { if (readName()) createRoom(); };
  $('btn-join').onclick = () => { if (readName()) joinRoom($('code').value.trim().toUpperCase()); };
  $('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-join').click(); });
  $('btn-home').onclick = () => warpTo('index.html');
  $('btn-leave').onclick = () => location.href = location.pathname;
  $('btn-copy').onclick = () => {
    const url = location.origin + location.pathname + '?room=' + roomCode;
    navigator.clipboard?.writeText(url).then(() => flash('lobby-msg', '링크 복사됨!', '#3cc46b'), () => flash('lobby-msg', url, '#3d8be0'));
  };
  $('btn-bot').onclick = () => hostAddBot();
  $('btn-start').onclick = () => hostStart();
  $('btn-again').onclick = () => { if (role === 'host') { S.ph = 'lobby'; } };
  setTimeout(() => $('warp').className = 'warp', 700);
})();
function readName() {
  const n = $('name').value.trim().slice(0, 8);
  if (!n) { flash('title-msg', '닉네임을 입력해 줘'); $('name').focus(); return false; }
  me.name = n; localStorage.setItem('nn-name', n); localStorage.setItem('nn-color', me.color);
  return true;
}

// ───────── 방장 ─────────
function makeCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let s = ''; for (let i = 0; i < 4; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }
function createRoom(tries = 0) {
  busy(true); flash('title-msg', '방 만드는 중…', '#3d8be0');
  roomCode = makeCode();
  peer = new Peer(PEER_PREFIX + roomCode, { debug: 0 });
  peer.on('open', () => {
    role = 'host'; me.id = 'h';
    S = { ph: 'lobby', tm: 0, players: new Map(), order: [], pj: [], ice: [], box: [], ev: [], evId: 0, finN: 0, endT: 0, raceT: 0 };
    initBoxes();
    addPlayer('h', me.name, me.color, false);
    startHostTicker();
    $('room-code').textContent = roomCode;
    history.replaceState(null, '', '?room=' + roomCode);
    show('screen-lobby'); renderLobby();
  });
  peer.on('connection', onHostConnection);
  peer.on('error', (e) => {
    if (e.type === 'unavailable-id' && tries < 5) { peer.destroy(); createRoom(tries + 1); return; }
    if (role !== 'host') { busy(false); flash('title-msg', '연결 실패: ' + e.type + ' (학교 와이파이가 막고 있을 수 있어)'); }
  });
  peer.on('disconnected', () => { if (role === 'host') peer.reconnect(); });
}
function freeColor(pref) {
  const used = new Set([...S.players.values()].map((p) => p.color));
  if (!used.has(pref)) return pref;
  for (let i = 0; i < COLORS.length; i++) if (!used.has(i)) return i;
  return pref;
}
function addPlayer(id, name, color, bot) {
  const p = Object.assign(newRacer(), { id, name, color: freeColor(color), bot, it: null, itN: 0, fin: 0, ft: 0, useSeen: 0, last: 0,
    ai: { lane: rand(-5, 5), laneT: 0, useT: rand(1, 3), skill: rand(0.9, 0.97) } });
  S.players.set(id, p); S.order.push(id);
  return p;
}
function removePlayer(id) {
  const p = S.players.get(id); if (!p) return;
  S.players.delete(id); S.order = S.order.filter((x) => x !== id);
  pushEv({ k: 'msg', t: `${p.name} 나감` });
  if (S.ph === 'lobby') renderLobby();
}
function onHostConnection(conn) {
  conn.on('data', (d) => {
    if (!d || typeof d !== 'object') return;
    if (d.t === 'hello') {
      if (S.players.size >= MAX_PLAYERS) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 300); return; }
      if (S.ph !== 'lobby') { conn.send({ t: 'busy' }); setTimeout(() => conn.close(), 300); return; }
      const id = 'p' + (nextId++);
      conn.pid = id; conns.set(id, conn);
      const p = addPlayer(id, String(d.name || '?').slice(0, 8), clamp(+d.color || 0, 0, 5), false);
      conn.send({ t: 'welcome', id, code: roomCode });
      pushEv({ k: 'msg', t: `${p.name} 들어옴` });
      renderLobby();
    } else if (d.t === 'st' && conn.pid) {
      const p = S.players.get(conn.pid);
      if (!p || S.ph !== 'race') return;
      const old = p.idx;
      p.x = +d.x || 0; p.z = +d.z || 0; p.h = +d.h || 0; p.sp = clamp(+d.sp || 0, -8, BOOSTV + 2);
      p.idx = nearestIdx(p.x, p.z, p.idx); p.y = SAMP[p.idx].y; p.lat = lateral(p.x, p.z, p.idx);
      trackLap(p, old); p.last = performance.now();
      if ((+d.u || 0) > p.useSeen) { p.useSeen = +d.u; useItem(p); }
    }
  });
  conn.on('close', () => { if (conn.pid) { conns.delete(conn.pid); removePlayer(conn.pid); } });
  conn.on('error', () => {});
}
function hostAddBot() {
  if (role !== 'host' || S.ph !== 'lobby' || S.players.size >= MAX_PLAYERS) return;
  const used = new Set([...S.players.values()].map((p) => p.name));
  const name = BOT_NAMES.find((n) => !used.has(n + '봇')) || '봇';
  addPlayer('b' + (nextId++), name + '봇', Math.floor(Math.random() * 6), true);
  renderLobby();
}
function hostKick(id) { const c = conns.get(id); if (c) { c.send({ t: 'kicked' }); setTimeout(() => c.close(), 200); } removePlayer(id); }
function pushEv(e) { e.id = ++S.evId; S.ev.push(e); if (S.ev.length > 40) S.ev.shift(); }

function initBoxes() {
  S.box = [];
  for (const f of [0.1, 0.36, 0.6, 0.83]) for (const lat of [-6, -2, 2, 6]) { const a = atD(f * TRACK_LEN, lat); S.box.push({ x: a.x, z: a.z, y: a.y, on: true, t: 0 }); }
}
function gridSpot(k) {
  const row = Math.floor(k / 2), lat = k % 2 ? 3.5 : -3.5;
  const a = atD(TRACK_LEN - 5 - row * 6, lat);
  return { x: a.x, z: a.z, y: a.y, idx: a.i, h: headingAt(a.i) };
}
function hostStart() {
  if (role !== 'host' || S.ph !== 'lobby') return;
  if (S.players.size < 2) hostAddBot();
  const ids = [...S.order].sort(() => Math.random() - 0.5);
  ids.forEach((id, k) => {
    const p = S.players.get(id), g = gridSpot(k);
    Object.assign(p, { x: g.x, z: g.z, y: g.y, idx: g.idx, h: g.h, sp: 0, lap: 0, lat: 0, spin: 0, boostT: 0, it: null, itN: 0, fin: 0, ft: 0, grid: k });
  });
  S.pj = []; S.ice = []; initBoxes(); S.finN = 0; S.endT = 0; S.raceT = 0;
  S.ph = 'count'; S.tm = 3.6;
}
function rankList() {
  const arr = [...S.players.values()];
  arr.sort((a, b) => (a.fin && b.fin) ? a.fin - b.fin : a.fin ? -1 : b.fin ? 1 : progress(b) - progress(a));
  return arr;
}
function rollItem(place, n) {
  const back = n <= 1 ? 0 : (place - 1) / (n - 1); // 0 = 1등, 1 = 꼴찌
  const w = { boost: 3 + back * 2, snow: 3, ice: 3 - back * 2, boost3: back * back * 5 };
  let t = Object.values(w).reduce((a, b) => a + b, 0) * Math.random();
  for (const [k, v] of Object.entries(w)) { t -= v; if (t <= 0) return k; }
  return 'boost';
}
function useItem(p) {
  if (!p.it || p.fin) return;
  const it = p.it;
  if (it === 'boost3') { p.itN--; if (p.itN <= 0) p.it = null; } else p.it = null;
  if (it === 'boost' || it === 'boost3') giveBoost(p, 2);
  else if (it === 'snow') {
    const lat = p.lat || 0;
    S.pj.push({ o: p.id, d: SAMP[p.idx].d + 3 + (p.lap * TRACK_LEN), lat, v: Math.max(p.sp + 26, 48), t: 0 });
    pushEv({ k: 'sfx', s: 'throw', x: p.x, z: p.z });
  } else if (it === 'ice') {
    const bx = p.x - Math.sin(p.h) * 3.2, bz = p.z - Math.cos(p.h) * 3.2, i = nearestIdx(bx, bz, p.idx);
    S.ice.push({ x: bx, z: bz, y: SAMP[i].y, t: 0, o: p.id });
    if (S.ice.length > 10) S.ice.shift();
    pushEv({ k: 'sfx', s: 'ice', x: bx, z: bz });
  }
}
function giveBoost(p, dur) {
  if (p.bot) p.boostT = dur;
  pushEv({ k: 'boost', p: p.id, d: dur });
}
function spinOut(p, why, by) {
  if (p.fin || p.spin > 0.2) return;
  if (p.bot) { p.spin = 1.2; p.boostT = 0; }
  p.spinShow = 1.2;
  pushEv({ k: 'spin', p: p.id, d: 1.2, t: by ? `${by} → ${p.name} ${why}` : `${p.name} ${why}` });
}

function botInput(p, dt) {
  const a = p.ai;
  a.laneT -= dt; if (a.laneT <= 0) { a.laneT = rand(1.5, 4); a.lane = rand(-6, 6); }
  // 가까운 선물상자 쪽으로
  if (!p.it) for (const b of S.box) if (b.on) { const dx = b.x - p.x, dz = b.z - p.z, fw = dx * Math.sin(p.h) + dz * Math.cos(p.h); if (fw > 4 && fw < 30 && Math.abs(dx * Math.cos(p.h) - dz * Math.sin(p.h)) < 8) { const i2 = nearestIdx(b.x, b.z, p.idx); a.lane = lateral(b.x, b.z, i2); break; } }
  const look = clamp(Math.round(10 + p.sp * 0.45), 8, 26);
  const t = SAMP[(p.idx + look) % N];
  const tx = t.x + t.nx * a.lane, tz = t.z + t.nz * a.lane;
  const want = Math.atan2(tx - p.x, tz - p.z), diff = wrapA(want - p.h);
  // 앞쪽 커브가 급하면 살짝 감속
  const far = SAMP[(p.idx + 30) % N], turn = Math.abs(wrapA(Math.atan2(far.tx, far.tz) - Math.atan2(SAMP[p.idx].tx, SAMP[p.idx].tz)));
  return { steer: clamp(-diff * 2.6, -1, 1), gas: !(turn > 1.2 && p.sp > 22), brake: false };
}
function botItems(p, dt, ranks) {
  if (!p.it) return;
  const a = p.ai; a.useT -= dt; if (a.useT > 0) return;
  if (p.it === 'snow') {
    const ahead = ranks.find((q) => q !== p && !q.fin && progress(q) > progress(p) && progress(q) - progress(p) < 45);
    if (!ahead && Math.random() > 0.01) return;
  }
  useItem(p); a.useT = rand(0.6, 2.5);
}

function hostTick(dt) {
  if (S.ph === 'count') {
    S.tm -= dt;
    if (S.tm <= 0) { S.ph = 'race'; S.raceT = 0; pushEv({ k: 'go' }); }
    return;
  }
  if (S.ph !== 'race') return;
  S.raceT += dt;
  const ranks = rankList();
  const leaderProg = progress(ranks[0]);
  for (const p of S.players.values()) {
    if (p.spinShow > 0) p.spinShow -= dt;
    if (!p.bot && p.id !== me.id) continue; // 참가자는 자기 위치를 보내줌
    if (p.id === me.id) { Object.assign(p, { x: local.x, z: local.z, y: local.y, h: local.h, sp: local.sp, lat: local.lat, spin: local.spin, boostT: local.boostT }); const old = p.idx; p.idx = local.idx; trackLap(p, old); continue; }
    const old = p.idx;
    // 뒤처진 봇은 조금 빠르게 (따라잡기)
    const gap = leaderProg - progress(p);
    p.vmul = p.ai.skill * (gap > 60 ? 1.06 : gap > 25 ? 1.02 : 1) * (p.fin ? 0.85 : 1);
    stepRacer(p, botInput(p, dt), dt);
    trackLap(p, old);
    botItems(p, dt, ranks);
  }
  // 썰매끼리 부딪힘 (봇만 밀어냄, 사람은 각자 화면에서 밀림)
  const arr = [...S.players.values()];
  for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
    const a = arr[i], b = arr[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    if (d < 2.2 && d > 0.01) { const push = (2.2 - d) / 2, ux = dx / d, uz = dz / d; if (a.bot) { a.x -= ux * push; a.z -= uz * push; } if (b.bot) { b.x += ux * push; b.z += uz * push; } }
  }
  // 선물상자
  for (const b of S.box) {
    if (!b.on) { b.t -= dt; if (b.t <= 0) b.on = true; continue; }
    for (const p of arr) {
      if (p.fin || (p.x - b.x) ** 2 + (p.z - b.z) ** 2 > 2.6 * 2.6) continue;
      b.on = false; b.t = 3;
      if (!p.it) { const place = ranks.indexOf(p) + 1; p.it = rollItem(place, arr.length); p.itN = p.it === 'boost3' ? 3 : 1; pushEv({ k: 'item', p: p.id, it: p.it }); }
      break;
    }
  }
  // 눈덩이
  for (let i = S.pj.length - 1; i >= 0; i--) {
    const pj = S.pj[i]; pj.t += dt; pj.d += pj.v * dt;
    const a = atD(pj.d, pj.lat); pj.x = a.x; pj.z = a.z; pj.y = a.y;
    let hit = false;
    for (const p of arr) {
      if ((p.id === pj.o && pj.t < 0.4) || p.fin) continue;
      if ((p.x - pj.x) ** 2 + (p.z - pj.z) ** 2 < 2.4 * 2.4) { const o = S.players.get(pj.o); spinOut(p, '눈덩이 맞음!', o && o !== p ? o.name : null); hit = true; break; }
    }
    if (hit || pj.t > 3.2) { if (hit) pushEv({ k: 'sfx', s: 'hit', x: pj.x, z: pj.z }); S.pj.splice(i, 1); }
  }
  // 빙판
  for (let i = S.ice.length - 1; i >= 0; i--) {
    const c = S.ice[i]; c.t += dt;
    let hit = false;
    for (const p of arr) { if ((p.id === c.o && c.t < 1) || p.fin) continue; if ((p.x - c.x) ** 2 + (p.z - c.z) ** 2 < 2.1 * 2.1) { spinOut(p, '빙판에 미끄러짐!'); hit = true; break; } }
    if (hit || c.t > 30) S.ice.splice(i, 1);
  }
  // 결승
  for (const p of arr) {
    if (!p.fin && p.lap > LAPS) {
      p.fin = ++S.finN; p.ft = S.raceT; p.it = null;
      pushEv({ k: 'fin', p: p.id, pl: p.fin, t: `${p.name} ${p.fin}등으로 골인!` });
      if (S.finN === 1) S.endT = 30;
    }
  }
  if (S.endT > 0) {
    S.endT -= dt;
    const humansLeft = arr.some((p) => !p.bot && !p.fin);
    if (S.endT <= 0 || !humansLeft) finishRace();
  }
  if (S.raceT > 420) finishRace();
}
function finishRace() {
  const ranks = rankList();
  S.result = ranks.map((p, i) => ({ i: p.id, n: p.name, c: p.color, b: p.bot, pl: i + 1, ft: p.fin ? Math.round(p.ft * 10) / 10 : 0 }));
  S.ph = 'result';
}

function makeSnap() {
  const ranks = rankList();
  return {
    t: 'snap', ph: S.ph, tm: Math.round(S.tm * 10) / 10, rt: Math.round(S.raceT * 10) / 10, et: Math.round(S.endT),
    pl: S.order.map((id) => {
      const p = S.players.get(id);
      return { i: p.id, n: p.name, c: p.color, b: p.bot, x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100, y: Math.round(p.y * 100) / 100,
        h: Math.round(p.h * 1000) / 1000, sp: Math.round(p.sp * 10) / 10, lap: p.lap, idx: p.idx, it: p.it, itN: p.itN, fin: p.fin,
        rk: ranks.indexOf(p) + 1, sn: (p.spinShow > 0 || p.spin > 0) ? 1 : 0, bo: p.boostT > 0 ? 1 : 0, g: p.grid ?? 0 };
    }),
    pj: S.pj.map((q) => ({ x: Math.round(q.x * 10) / 10, z: Math.round(q.z * 10) / 10, y: q.y })),
    ic: S.ice.map((c) => ({ x: Math.round(c.x * 10) / 10, z: Math.round(c.z * 10) / 10, y: c.y })),
    bx: S.box.map((b) => b.on ? 1 : 0).join(''),
    res: S.ph === 'result' ? S.result : null,
    ev: S.ev.slice(-20),
  };
}

let lastTick = 0, sendAcc = 0;
function startHostTicker() {
  const wk = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),16)'], { type: 'text/javascript' })));
  lastTick = performance.now();
  wk.onmessage = () => {
    const now = performance.now();
    let dt = Math.min((now - lastTick) / 1000, 0.1); lastTick = now;
    const n = Math.ceil(dt / 0.02);
    for (let i = 0; i < n; i++) hostTick(dt / n);
    sendAcc += dt;
    snap = makeSnap(); snapAt = now;
    if (sendAcc >= 1 / 30) { sendAcc = 0; for (const c of conns.values()) if (c.open) { try { c.send(snap); } catch (e) {} } }
    onSnap(snap);
  };
}

// ───────── 참가자 ─────────
function joinRoom(code) {
  if (!/^[A-Z]{4}$/.test(code)) { flash('title-msg', '방 코드는 영어 4글자야'); return; }
  busy(true); flash('title-msg', '접속 중…', '#3d8be0');
  roomCode = code;
  peer = new Peer({ debug: 0 });
  let opened = false;
  const fail = (msg) => { busy(false); flash('title-msg', msg); try { peer.destroy(); } catch (e) {} };
  const timer = setTimeout(() => { if (!opened) fail('방에 연결이 안 돼. 코드를 확인하거나 다시 시도해 줘'); }, 12000);
  peer.on('open', () => {
    hostConn = peer.connect(PEER_PREFIX + code, { reliable: true });
    hostConn.on('open', () => { opened = true; clearTimeout(timer); hostConn.send({ t: 'hello', name: me.name, color: me.color }); });
    hostConn.on('data', onClientData);
    hostConn.on('close', () => { if (role === 'client') { role = null; alert('방장과 연결이 끊어졌어.'); location.href = location.pathname; } });
  });
  peer.on('error', (e) => {
    clearTimeout(timer);
    if (e.type === 'peer-unavailable') fail('그런 방이 없어. 코드를 다시 확인해 줘');
    else if (!opened) fail('연결 실패: ' + e.type);
  });
}
function onClientData(d) {
  if (!d || typeof d !== 'object') return;
  if (d.t === 'welcome') { role = 'client'; me.id = d.id; $('room-code').textContent = roomCode; history.replaceState(null, '', '?room=' + roomCode); show('screen-lobby'); phase = 'lobby'; }
  else if (d.t === 'full') { busy(false); flash('title-msg', '방이 꽉 찼어 (최대 6명)'); }
  else if (d.t === 'busy') { busy(false); flash('title-msg', '지금 레이스 중이야. 끝나면 다시 들어와 줘'); }
  else if (d.t === 'kicked') { role = null; alert('방에서 내보내졌어.'); location.href = location.pathname; }
  else if (d.t === 'snap') {
    if (!snap) lastEv = d.ev.length ? d.ev[d.ev.length - 1].id : 0;
    snap = d; snapAt = performance.now(); onSnap(d);
  }
}
setInterval(() => {
  if (role === 'client' && hostConn && hostConn.open && phase === 'race')
    hostConn.send({ t: 'st', x: Math.round(local.x * 100) / 100, z: Math.round(local.z * 100) / 100, h: Math.round(local.h * 1000) / 1000, sp: Math.round(local.sp * 10) / 10, u: useN });
}, 33);

// ───────── 공통: 상태 받기 ─────────
function myEntry() { return snap && snap.pl.find((p) => p.i === me.id); }
function onSnap(d) {
  if (d.ph !== phase) onPhase(d.ph, phase);
  if (d.ph === 'lobby' && !$('screen-lobby').classList.contains('hidden')) renderLobby();
  for (const e of d.ev) {
    if (e.id <= lastEv) continue;
    lastEv = e.id; onEvent(e);
  }
}
function onPhase(ph, prev) {
  phase = ph;
  if (ph === 'lobby') { show('screen-lobby'); renderLobby(); $('hud').classList.add('hidden'); $('rtouch').classList.add('hidden'); coinsGiven = false; }
  if (ph === 'count') {
    show(null); $('hud').classList.remove('hidden'); if (touchMode) $('rtouch').classList.remove('hidden');
    const m = myEntry();
    if (m) Object.assign(local, newRacer(), { x: m.x, z: m.z, y: m.y, h: m.h, idx: m.idx });
    localFin = 0; useN = 0; held = { it: null, n: 0 };
    camSnap = true; sfx('count');
  }
  if (ph === 'result') showResult();
}
let coinsGiven = false;
function showResult() {
  $('hud').classList.add('hidden'); $('rtouch').classList.add('hidden');
  const res = snap.res || [];
  $('result-list').innerHTML = res.map((r) => `<li><span class="dot" style="background:${COLORS[r.c]}"></span>${r.pl}등 ${esc(r.n)}${r.b ? ' 🤖' : ''}<span class="num">${r.ft ? r.ft.toFixed(1) + '초' : '완주 못함'}</span></li>`).join('');
  const mine = res.find((r) => r.i === me.id);
  $('result-title').textContent = mine ? (mine.pl === 1 ? '🏆 1등!' : `${mine.pl}등`) : '결과';
  if (mine && !coinsGiven) {
    coinsGiven = true;
    const c = [5, 3, 2][mine.pl - 1] || 1;
    addCoins(c, `${mine.pl}등`);
    $('result-coin').textContent = `+${c} 코인 (인형뽑기 가게에서 쓸 수 있어)`;
  }
  $('btn-again').style.display = role === 'host' ? '' : 'none';
  $('result-msg').textContent = role === 'host' ? '' : '방장이 다음 레이스를 준비 중…';
  show('screen-result');
  sfx(mine && mine.pl === 1 ? 'win' : 'fin');
}
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
function renderLobby() {
  const list = role === 'host' ? S.order.map((id) => { const p = S.players.get(id); return { i: p.id, n: p.name, c: p.color, b: p.bot }; }) : (snap ? snap.pl : []);
  let html = '';
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const p = list[i];
    if (!p) { html += '<li class="empty">빈 자리</li>'; continue; }
    let tag = p.i === 'h' ? '<span class="tag">방장</span>' : p.i === me.id ? '<span class="tag">나</span>' : '';
    if (role === 'host' && p.i !== 'h') tag = `<button class="kick" data-k="${p.i}">빼기</button>`;
    html += `<li><span class="dot" style="background:${COLORS[p.c]}"></span>${esc(p.n)}${p.b ? ' 🤖' : ''}${tag}</li>`;
  }
  $('lobby-list').innerHTML = html;
  $('lobby-list').querySelectorAll('.kick').forEach((b) => b.onclick = () => hostKick(b.dataset.k));
  $('host-tools').style.display = role === 'host' ? '' : 'none';
  if (role !== 'host') flash('lobby-msg', '방장이 시작하길 기다리는 중…', '#3d8be0');
  else flash('lobby-msg', list.length < 2 ? '혼자면 봇을 추가해서 달려 봐' : '', '#3d8be0');
}

let held = { it: null, n: 0 };
function onEvent(e) {
  if (e.k === 'msg') feed(e.t);
  else if (e.k === 'go') { bigText('출발!', 900); sfx('go'); }
  else if (e.k === 'item' && e.p === me.id) { rollItemUI(e.it); sfx('item'); }
  else if (e.k === 'boost') { if (e.p === me.id) { local.boostT = e.d; sfx('boost'); boostKick = 1; bigText('부스터!', 600); } }
  else if (e.k === 'spin') {
    if (e.p === me.id) { local.spin = e.d; local.boostT = 0; sfx('spin'); shake = 0.4; }
    if (e.t) feed(e.t);
  }
  else if (e.k === 'fin') { feed(e.t); if (e.p === me.id) { localFin = e.pl; bigText(`${e.pl}등 골인!`, 2500); sfx('fin'); } }
  else if (e.k === 'sfx') { const m = myPos(); const d = Math.hypot(e.x - m.x, e.z - m.z); if (d < 60) sfx(e.s, 1 - d / 60); }
}
function myPos() { return local; }

// ───────── HUD ─────────
let feedEls = [];
function feed(t) {
  const el = document.createElement('div'); el.textContent = t; $('h-feed').appendChild(el); feedEls.push(el);
  if (feedEls.length > 4) feedEls.shift().remove();
  setTimeout(() => { el.remove(); feedEls = feedEls.filter((x) => x !== el); }, 3500);
}
let bigT = null;
function bigText(t, ms) {
  const el = $('h-big'); el.textContent = t; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  clearTimeout(bigT); if (ms) bigT = setTimeout(() => el.textContent = '', ms);
}
let rollT = 0;
function rollItemUI(it) { rollT = 0.7; $('h-item').classList.add('roll'); setTimeout(() => $('h-item').classList.remove('roll'), 700); }
let lastCount = -1;
function updateHUD(dt) {
  if (!snap) return;
  const m = myEntry(); if (!m) return;
  const n = snap.pl.length;
  const pl = $('h-place'); pl.innerHTML = `${m.rk}<small>/${n}등</small>`; pl.className = 'h-place' + (m.rk <= 3 ? ' p' + m.rk : '');
  $('h-lap').textContent = m.fin ? '골인!' : `랩 ${clamp(m.lap, 1, LAPS)}/${LAPS}`;
  if (rollT > 0) { rollT -= dt; const ks = Object.values(ITEMS); $('h-item-ic').textContent = ks[Math.floor(performance.now() / 90) % ks.length]; }
  else $('h-item-ic').textContent = m.it ? ITEMS[m.it] + (m.it === 'boost3' && m.itN > 1 ? '' : '') : '';
  $('h-item-key').textContent = m.it ? (m.it === 'boost3' ? `x${m.itN} · 스페이스` : ITEM_NAME[m.it] + ' · 스페이스') : (touchMode ? '' : '스페이스');
  $('h-spd').textContent = Math.max(0, Math.round(local.sp * 3.6)) + ' km/h';
  if (snap.ph === 'count') {
    const c = Math.ceil(snap.tm);
    if (c !== lastCount && c > 0 && c <= 3) { bigText(String(c)); sfx('count'); }
    lastCount = c;
  } else lastCount = -1;
  if (snap.ph === 'race' && snap.et > 0 && !m.fin) $('h-spd').textContent = `남은 시간 ${snap.et}초 · ` + $('h-spd').textContent;
  drawMinimap(m);
}
const mm = $('minimap').getContext('2d');
let mmBounds = null;
function drawMinimap(m) {
  if (!mmBounds) { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (const s of SAMP) { a = Math.min(a, s.x); b = Math.max(b, s.x); c = Math.min(c, s.z); d = Math.max(d, s.z); } mmBounds = { a, b, c, d, sc: 150 / Math.max(b - a, d - c) }; }
  const B = mmBounds, X = (x) => 10 + (x - B.a) * B.sc + (150 - (B.b - B.a) * B.sc) / 2, Y = (z) => 10 + (z - B.c) * B.sc + (150 - (B.d - B.c) * B.sc) / 2;
  // 화면 오른쪽 = -x 방향이라 좌우 뒤집어서 그림
  const fx = (x) => 170 - X(x);
  mm.clearRect(0, 0, 170, 170);
  mm.lineCap = mm.lineJoin = 'round';
  mm.beginPath(); SAMP.forEach((s, i) => i ? mm.lineTo(fx(s.x), Y(s.z)) : mm.moveTo(fx(s.x), Y(s.z))); mm.closePath();
  mm.strokeStyle = '#24354a'; mm.lineWidth = 9; mm.stroke(); mm.strokeStyle = '#ffffff'; mm.lineWidth = 5; mm.stroke();
  const s0 = SAMP[0]; mm.fillStyle = '#24354a'; mm.fillRect(fx(s0.x) - 4, Y(s0.z) - 4, 8, 8);
  for (const p of snap.pl) {
    if (p.i === me.id) continue;
    mm.beginPath(); mm.arc(fx(p.x), Y(p.z), 4.5, 0, 7); mm.fillStyle = COLORS[p.c]; mm.fill(); mm.lineWidth = 1.5; mm.strokeStyle = '#24354a'; mm.stroke();
  }
  mm.beginPath(); mm.arc(fx(local.x), Y(local.z), 6.5, 0, 7); mm.fillStyle = COLORS[m.c]; mm.fill(); mm.lineWidth = 2.5; mm.strokeStyle = '#fff'; mm.stroke();
}

// ───────── 입력 ─────────
const keys = new Set();
let touchMode = false, tLeft = false, tRight = false, tBrake = false;
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  keys.add(e.code);
  if (['Space', 'KeyJ', 'ShiftLeft', 'ShiftRight'].includes(e.code) && !e.repeat) tryUse();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && phase !== 'title' && phase !== 'lobby') e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
function tryUse() {
  if (phase !== 'race' || localFin) return;
  const m = myEntry(); if (!m || !m.it || rollT > 0) return;
  if (role === 'host') useItem(S.players.get(me.id)); else useN++;
  sfx('use');
}
function holdBtn(id, set) {
  const el = $(id);
  const on = (e) => { e.preventDefault(); set(true); el.classList.add('on'); };
  const off = (e) => { e.preventDefault(); set(false); el.classList.remove('on'); };
  el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('pointerleave', off);
}
holdBtn('rt-left', (v) => tLeft = v); holdBtn('rt-right', (v) => tRight = v); holdBtn('rt-brake', (v) => tBrake = v);
$('rt-item').addEventListener('pointerdown', (e) => { e.preventDefault(); tryUse(); });
addEventListener('touchstart', () => { if (!touchMode) { touchMode = true; if (phase === 'count' || phase === 'race') $('rtouch').classList.remove('hidden'); } }, { passive: true });
function myInput() {
  const k = (...c) => c.some((x) => keys.has(x));
  let steer = (k('ArrowRight', 'KeyD') || tRight ? 1 : 0) - (k('ArrowLeft', 'KeyA') || tLeft ? 1 : 0);
  const brake = k('ArrowDown', 'KeyS') || tBrake;
  const gas = (k('ArrowUp', 'KeyW') || touchMode) && !brake;
  return { steer, gas, brake };
}

// ───────── 소리 ─────────
let AC = null;
function sfx(kind, vol = 1) {
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
    const P = { count: [520, 520, 0.15, 'square'], go: [780, 1040, 0.35, 'square'], item: [600, 1200, 0.2, 'triangle'], use: [400, 700, 0.12, 'triangle'],
      boost: [200, 900, 0.5, 'sawtooth'], spin: [700, 120, 0.6, 'sawtooth'], hit: [300, 90, 0.25, 'square'], throw: [500, 300, 0.12, 'triangle'],
      ice: [900, 1500, 0.2, 'sine'], fin: [660, 990, 0.5, 'triangle'], win: [523, 1046, 0.9, 'triangle'], bump: [120, 80, 0.1, 'square'] }[kind] || [440, 440, 0.1, 'sine'];
    o.type = P[3]; o.frequency.setValueAtTime(P[0], t); o.frequency.exponentialRampToValueAtTime(P[1], t + P[2]);
    g.gain.setValueAtTime(0.12 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + P[2]);
    o.connect(g).connect(AC.destination); o.start(t); o.stop(t + P[2] + 0.02);
  } catch (e) {}
}

// ───────── 3D ─────────
const cv = $('race3d');
const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
const scene = new THREE.Scene();
scene.background = new THREE.Color('#bfe0ff');
scene.fog = new THREE.Fog('#d8ecff', 90, 260);
const camera = new THREE.PerspectiveCamera(70, 1, 0.3, 600);
scene.add(new THREE.HemisphereLight('#ffffff', '#9fb6d0', 1.6));
const sun = new THREE.DirectionalLight('#ffffff', 1.5); sun.position.set(60, 120, 40); scene.add(sun);
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 82 : 70; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const grad = (() => { const d = new Uint8Array([90, 170, 255]); const t = new THREE.DataTexture(d, 3, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; })();
const matCache = new Map();
const toon = (c) => { const k = new THREE.Color(c).getHexString(); if (!matCache.has(k)) matCache.set(k, new THREE.MeshToonMaterial({ color: c, gradientMap: grad })); return matCache.get(k); };
const inkMat = new THREE.MeshBasicMaterial({ color: '#24354a', side: THREE.BackSide });

// 땅
const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), toon('#f4f8ff'));
ground.rotation.x = -Math.PI / 2; ground.position.y = -0.4; scene.add(ground);

// 길: 연석 + 눈둑 + 옆면을 한 메쉬로
const vmat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: grad, side: THREE.DoubleSide });
// 단면: 왼쪽 바깥 바닥 → 눈둑 → 연석 → 길 → 연석 → 눈둑 → 오른쪽 바닥
const PROFILE = [[-15, -0.4 - 0.001], [-13.2, 1.1], [-11.6, 1.5], [-10.4, 0.6], [-9.6, 0.05], [-9, 0.05], [-8.2, 0.05], [0, 0.05], [8.2, 0.05], [9, 0.05], [9.6, 0.05], [10.4, 0.6], [11.6, 1.5], [13.2, 1.1], [15, -0.4 - 0.001]];
const trackGeo = (() => {
  const pos = [], col = [], idx = [], W = PROFILE.length;
  for (let i = 0; i <= N; i++) {
    const s = SAMP[i % N];
    PROFILE.forEach(([lat, dy], k) => {
      const base = (k === 0 || k === W - 1) ? -0.4 : s.y; // 맨 바깥은 땅까지 내림
      pos.push(s.x + s.nx * lat, (k === 0 || k === W - 1) ? -0.4 : base + dy, s.z + s.nz * lat);
      let c;
      if (Math.abs(lat) <= 8.2) c = Math.abs(lat) < 0.5 && Math.floor(i / 4) % 2 ? '#f4f8fc' : (Math.floor(i / 6) % 2 ? '#dbe5f1' : '#e9f0f8');
      else if (Math.abs(lat) <= 9.6) c = Math.floor(i / 3) % 2 ? '#ff5a5f' : '#ffffff';
      else c = '#ffffff';
      const cc = new THREE.Color(c); col.push(cc.r, cc.g, cc.b);
    });
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < W - 1; k++) { const a = i * W + k, b = a + 1, c = a + W, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals(); return g;
})();
scene.add(new THREE.Mesh(trackGeo, vmat));
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
// 출발선
{
  const tex = canvasTex(256, 32, (g, w, h) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { g.fillStyle = (x + y) % 2 ? '#24354a' : '#ffffff'; g.fillRect(x * 16, y * 16, 16, 16); } });
  const s = SAMP[0];
  const line = new THREE.Mesh(new THREE.PlaneGeometry(18, 2.2), new THREE.MeshBasicMaterial({ map: tex }));
  line.rotation.x = -Math.PI / 2;
  const holder = new THREE.Group(); holder.position.set(s.x, s.y + 0.09, s.z); holder.rotation.y = Math.atan2(s.tx, s.tz);
  holder.add(line); scene.add(holder);
  // 아치
  const arch = new THREE.Group(); arch.position.set(s.x, s.y, s.z); arch.rotation.y = Math.atan2(s.tx, s.tz); scene.add(arch);
  for (const sx of [-12.2, 12.2]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 9, 12), toon('#3d8be0')); post.position.set(sx, 4.5, 0); arch.add(post); }
  const bannerTex = canvasTex(512, 96, (g, w, h) => { g.fillStyle = '#ff5a5f'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = '64px Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('눈썰매 레이스', w / 2, h / 2 + 4); });
  const banner = new THREE.Mesh(new THREE.BoxGeometry(25, 3, 0.6), [toon('#ff5a5f'), toon('#ff5a5f'), toon('#ff5a5f'), toon('#ff5a5f'), new THREE.MeshBasicMaterial({ map: bannerTex }), new THREE.MeshBasicMaterial({ map: bannerTex })]);
  banner.position.set(0, 9.2, 0); arch.add(banner);
  document.fonts?.ready.then(() => { const g = bannerTex.image.getContext('2d'); g.fillStyle = '#ff5a5f'; g.fillRect(0, 0, 512, 96); g.fillStyle = '#fff'; g.font = '64px Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('눈썰매 레이스', 256, 52); bannerTex.needsUpdate = true; });
}
// 깃발 기둥 (눈둑 위, 빨강/파랑 번갈아)
{
  const geo = new THREE.ConeGeometry(0.35, 2.4, 6);
  const cnt = Math.floor(N / 14) * 2;
  const inst = new THREE.InstancedMesh(geo, new THREE.MeshToonMaterial({ gradientMap: grad }), cnt);
  const m4 = new THREE.Matrix4(); let k = 0;
  for (let i = 0; i < N && k < cnt; i += 14) for (const sd of [-1, 1]) {
    const s = SAMP[i]; m4.makeTranslation(s.x + s.nx * 11.6 * sd, s.y + 2.6, s.z + s.nz * 11.6 * sd); inst.setMatrixAt(k, m4);
    inst.setColorAt(k, new THREE.Color(k % 4 < 2 ? '#ff5a5f' : '#3d8be0')); k++;
  }
  inst.count = k; scene.add(inst);
}
// 나무
const minTrackD2 = (x, z) => { let b = Infinity; for (let i = 0; i < N; i += 3) { const s = SAMP[i]; const d = (s.x - x) ** 2 + (s.z - z) ** 2; if (d < b) b = d; } return b; };
{
  const spots = [];
  let guard = 0;
  while (spots.length < 170 && guard++ < 4000) {
    const x = rand(-200, 230), z = rand(-170, 200);
    if (minTrackD2(x, z) < 20 * 20) continue;
    if (Math.hypot(x - 50, z - 26) < 30) continue; // 학교 자리
    spots.push([x, z, rand(0.8, 1.5)]);
  }
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.6, 2.4, 6), toon('#8a5a3c'), spots.length);
  const leaf1 = new THREE.InstancedMesh(new THREE.ConeGeometry(3, 5, 7), toon('#2f8f5b'), spots.length);
  const leaf2 = new THREE.InstancedMesh(new THREE.ConeGeometry(2.2, 3.6, 7), toon('#3aa86a'), spots.length);
  const snowcap = new THREE.InstancedMesh(new THREE.ConeGeometry(1.3, 1.8, 7), toon('#ffffff'), spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  spots.forEach(([x, z, s], i) => {
    const put = (mesh, y) => { sc.set(s, s, s); v.set(x, y * s - 0.4, z); m.compose(v, q, sc); mesh.setMatrixAt(i, m); };
    put(trunk, 1.2); put(leaf1, 4.4); put(leaf2, 7); put(snowcap, 8.6);
  });
  for (const t of [trunk, leaf1, leaf2, snowcap]) scene.add(t);
}
// 가운데 학교 건물
{
  const g = new THREE.Group(); g.position.set(50, -0.4, 26); g.rotation.y = 0; scene.add(g);
  const body = new THREE.Mesh(new THREE.BoxGeometry(40, 16, 11), toon('#f1d6b0')); body.position.y = 8; g.add(body);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(42, 1.6, 13), toon('#ffffff')); roof.position.y = 16.8; g.add(roof);
  const tower = new THREE.Mesh(new THREE.BoxGeometry(8, 24, 9), toon('#e8c79c')); tower.position.set(0, 12, 0); g.add(tower);
  const clock = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.4, 20), toon('#ffffff')); clock.rotation.x = Math.PI / 2; clock.position.set(0, 19, 4.7); g.add(clock);
  const winMat = toon('#7fb6e6');
  for (let r = 0; r < 3; r++) for (let c = 0; c < 7; c++) { if (c === 3) continue; const w = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.6, 0.3), winMat); w.position.set(-16.5 + c * 5.5, 3.4 + r * 4.6, 5.6); g.add(w); }
}
// 눈사람 몇 개
{
  for (const [x, z] of [[100, 60], [-40, 80], [-30, -50], [170, 20], [-130, 120], [40, -70]]) {
    if (minTrackD2(x, z) < 16 * 16) continue;
    const g = new THREE.Group(); g.position.set(x, -0.4, z); g.rotation.y = rand(0, 6); scene.add(g);
    const a = new THREE.Mesh(new THREE.SphereGeometry(2, 14, 10), toon('#ffffff')); a.position.y = 1.8; g.add(a);
    const b = new THREE.Mesh(new THREE.SphereGeometry(1.4, 14, 10), toon('#ffffff')); b.position.y = 4.4; g.add(b);
    const n = new THREE.Mesh(new THREE.ConeGeometry(0.25, 1.2, 8), toon('#ff8a2a')); n.rotation.x = Math.PI / 2; n.position.set(0, 4.4, 1.6); g.add(n);
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.4, 12), toon('#24354a')); hat.position.y = 6.2; g.add(hat);
  }
}
const dotTex = canvasTex(32, 32, (g) => { const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.6, 'rgba(255,255,255,.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); });
// 눈 내리기
const snowPts = (() => {
  const n = 700, p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { p[i * 3] = rand(-60, 60); p[i * 3 + 1] = rand(0, 40); p[i * 3 + 2] = rand(-60, 60); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffffff', size: 0.45, map: dotTex, transparent: true, depthWrite: false }));
  scene.add(pts); return pts;
})();

// 선물 상자
const boxTex = canvasTex(128, 128, (g) => { g.fillStyle = '#ff8fb3'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#ffd34d'; g.fillRect(54, 0, 20, 128); g.fillRect(0, 54, 128, 20); g.fillStyle = '#fff'; g.font = 'bold 70px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeStyle = '#24354a'; g.lineWidth = 8; g.strokeText('?', 64, 68); g.fillText('?', 64, 68); });
const boxGeo = new THREE.BoxGeometry(1.8, 1.8, 1.8), boxMat = new THREE.MeshToonMaterial({ map: boxTex, gradientMap: grad, transparent: true, opacity: 0.92 });
const boxMeshes = [];
{
  for (const f of [0.1, 0.36, 0.6, 0.83]) for (const lat of [-6, -2, 2, 6]) {
    const a = atD(f * TRACK_LEN, lat), m = new THREE.Mesh(boxGeo, boxMat);
    m.position.set(a.x, a.y + 1.4, a.z); scene.add(m); boxMeshes.push(m);
  }
}
// 눈덩이 · 빙판 풀
const pjPool = [], icePool = [];
const pjGeo = new THREE.SphereGeometry(0.75, 14, 10), pjMat = toon('#ffffff');
const iceGeo = new THREE.CircleGeometry(2.1, 20), iceMat = new THREE.MeshBasicMaterial({ color: '#9fe3ff', transparent: true, opacity: 0.8 });
function pool(arr, n, make) { while (arr.length < n) { const m = make(); scene.add(m); arr.push(m); } arr.forEach((m, i) => m.visible = i < n); return arr; }

// ───────── 썰매 + 아이 (오리지널 캐릭터) ─────────
function addPart(g, geo, color, pos, rot, ink = true, scl) {
  const m = new THREE.Mesh(geo, toon(color)); m.position.set(...pos); if (rot) m.rotation.set(...rot); if (scl) m.scale.set(...scl); g.add(m);
  if (ink) { const o = new THREE.Mesh(geo, inkMat); o.position.copy(m.position); o.rotation.copy(m.rotation); o.scale.copy(m.scale).multiplyScalar(1.08); g.add(o); }
  return m;
}
function makeRacerMesh(colIdx, name) {
  const c = COLORS[colIdx], root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  // 썰매
  addPart(body, new THREE.BoxGeometry(1.5, 0.18, 2.6), '#c98a4b', [0, 0.45, 0]);
  addPart(body, new THREE.TorusGeometry(0.45, 0.12, 6, 10, Math.PI), '#c98a4b', [0, 0.85, 1.3], [0, Math.PI / 2, 0], false);
  for (const sx of [-0.6, 0.6]) {
    addPart(body, new THREE.BoxGeometry(0.12, 0.12, 2.8), '#e0453a', [sx, 0.12, 0], null, false);
    addPart(body, new THREE.TorusGeometry(0.32, 0.06, 6, 10, Math.PI), '#e0453a', [sx, 0.42, 1.38], [0, Math.PI / 2, 0], false);
    addPart(body, new THREE.BoxGeometry(0.1, 0.3, 0.1), '#e0453a', [sx, 0.28, 0.7], null, false);
    addPart(body, new THREE.BoxGeometry(0.1, 0.3, 0.1), '#e0453a', [sx, 0.28, -0.7], null, false);
  }
  // 아이: 패딩 몸통, 머리, 비니, 목도리
  const kid = new THREE.Group(); kid.position.set(0, 0.55, -0.25); body.add(kid);
  addPart(kid, new THREE.CapsuleGeometry(0.55, 0.4, 6, 12), c, [0, 0.75, 0]);
  for (const sx of [-1, 1]) {
    addPart(kid, new THREE.CapsuleGeometry(0.2, 0.55, 4, 8), c, [0.55 * sx, 0.7, 0.35], [1.2, 0, -0.3 * sx]);
    addPart(kid, new THREE.SphereGeometry(0.2, 10, 8), '#ffffff', [0.62 * sx, 0.55, 0.78], null, false);
    addPart(kid, new THREE.CapsuleGeometry(0.2, 0.6, 4, 8), '#3a4a63', [0.25 * sx, 0.3, 0.6], [Math.PI / 2, 0, 0]);
    addPart(kid, new THREE.SphereGeometry(0.24, 10, 8), '#5b3a29', [0.25 * sx, 0.3, 1.05], null, false, [1, 0.9, 1.3]);
  }
  addPart(kid, new THREE.TorusGeometry(0.42, 0.14, 8, 16), '#ffffff', [0, 1.35, 0], [Math.PI / 2, 0, 0], false);
  const head = addPart(kid, new THREE.SphereGeometry(0.62, 18, 14), '#ffe0c4', [0, 1.95, 0]);
  addPart(kid, new THREE.SphereGeometry(0.64, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), c, [0, 2.05, 0], [-0.15, 0, 0]);
  addPart(kid, new THREE.TorusGeometry(0.6, 0.12, 8, 18), '#ffffff', [0, 2.07, 0.02], [Math.PI / 2 - 0.15, 0, 0], false);
  addPart(kid, new THREE.SphereGeometry(0.22, 10, 8), '#ffffff', [0, 2.72, -0.08]);
  for (const sx of [-1, 1]) {
    addPart(kid, new THREE.SphereGeometry(0.075, 8, 6), '#24354a', [0.22 * sx, 1.95, 0.57], null, false, [0.8, 1.2, 0.5]);
    addPart(kid, new THREE.SphereGeometry(0.1, 8, 6), '#ff9aa2', [0.36 * sx, 1.8, 0.5], null, false, [1.2, 0.6, 0.4]);
  }
  root.userData = { body, kid, head };
  // 이름표
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(256, 64, (g, w, h) => { g.font = '36px Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = '#24354a'; g.strokeText(name, w / 2, h / 2); g.fillStyle = '#fff'; g.fillText(name, w / 2, h / 2); }), depthTest: false, transparent: true }));
  tag.scale.set(4, 1, 1); tag.position.set(0, 4.1, 0); root.add(tag); root.userData.tag = tag;
  // 부스터 불꽃
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.8, 8), new THREE.MeshBasicMaterial({ color: '#9fe3ff', transparent: true, opacity: 0.85 }));
  flame.rotation.x = -Math.PI / 2; flame.position.set(0, 0.5, -2.2); flame.visible = false; root.add(flame); root.userData.flame = flame;
  const core = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.2, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  core.position.set(0, -0.25, 0); flame.add(core);
  for (const sx of [-0.6, 0.6]) { const f2 = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.2, 8), new THREE.MeshBasicMaterial({ color: '#5ac8fa', transparent: true, opacity: 0.8 })); f2.position.set(sx, 0.2, -0.3); flame.add(f2); }
  scene.add(root);
  return root;
}
const racers = new Map(); // id → { mesh, x,z,y,h, tx,tz,ty,th, sp }
function syncRacers() {
  if (!snap) return;
  const seen = new Set();
  for (const p of snap.pl) {
    seen.add(p.i);
    let r = racers.get(p.i);
    if (!r || r.c !== p.c) { if (r) scene.remove(r.mesh); r = { mesh: makeRacerMesh(p.c, p.n), c: p.c, x: p.x, z: p.z, y: p.y, h: p.h }; racers.set(p.i, r); }
    r.p = p;
  }
  for (const [id, r] of racers) if (!seen.has(id)) { scene.remove(r.mesh); racers.delete(id); }
}

// ───────── 부스터 흔적 · 속도선 ─────────
const TR_N = 260, trPos = new Float32Array(TR_N * 3), trCol = new Float32Array(TR_N * 3), trLife = new Float32Array(TR_N), trVel = new Float32Array(TR_N * 3);
let trHead = 0;
const trGeo = new THREE.BufferGeometry();
trGeo.setAttribute('position', new THREE.BufferAttribute(trPos, 3)); trGeo.setAttribute('color', new THREE.BufferAttribute(trCol, 3));
const trail = new THREE.Points(trGeo, new THREE.PointsMaterial({ size: 0.7, map: dotTex, vertexColors: true, transparent: true, depthWrite: false }));
trail.frustumCulled = false; scene.add(trail);
for (let i = 0; i < TR_N; i++) trPos[i * 3 + 1] = -999;
function spawnTrail(m, h, n, soft) {
  for (let k = 0; k < n; k++) {
    const i = trHead; trHead = (trHead + 1) % TR_N;
    const bx = m.position.x - Math.sin(h) * 2.4, bz = m.position.z - Math.cos(h) * 2.4;
    trPos[i * 3] = bx + rand(-0.6, 0.6); trPos[i * 3 + 1] = m.position.y + (soft ? 0.2 : rand(0.3, 1.0)); trPos[i * 3 + 2] = bz + rand(-0.6, 0.6);
    trVel[i * 3] = rand(-1.5, 1.5); trVel[i * 3 + 1] = soft ? rand(0.5, 1.5) : rand(1, 3); trVel[i * 3 + 2] = rand(-1.5, 1.5);
    const c = soft ? [1, 1, 1] : (Math.random() < 0.5 ? [0.62, 0.89, 1] : [1, 1, 1]);
    trCol.set(c, i * 3); trLife[i] = soft ? 0.5 : 0.8;
  }
}
function updateTrail(dt) {
  for (let i = 0; i < TR_N; i++) {
    if (trLife[i] <= 0) { if (trPos[i * 3 + 1] > -900) trPos[i * 3 + 1] = -999; continue; }
    trLife[i] -= dt;
    trPos[i * 3] += trVel[i * 3] * dt; trPos[i * 3 + 1] += trVel[i * 3 + 1] * dt; trPos[i * 3 + 2] += trVel[i * 3 + 2] * dt;
  }
  trGeo.attributes.position.needsUpdate = true; trGeo.attributes.color.needsUpdate = true;
}
const sfxCv = $('speedfx'), sfxG = sfxCv.getContext('2d');
const streaks = Array.from({ length: 70 }, () => ({ a: rand(0, Math.PI * 2), r: rand(0.2, 1), v: rand(0.8, 1.6), l: rand(0.08, 0.2) }));
let fxOn = false;
function drawSpeedFx(dt, speed, boost) {
  const amt = Math.max(boost, clamp((speed - 22) / 14, 0, 0.35));
  document.body.classList.toggle('boosting', boost > 0.3);
  if (amt < 0.02) { if (fxOn) { sfxG.clearRect(0, 0, sfxCv.width, sfxCv.height); fxOn = false; } return; }
  fxOn = true;
  const w = sfxCv.width = Math.round(innerWidth / 2), h = sfxCv.height = Math.round(innerHeight / 2), cx = w / 2, cy = h * 0.45, R = Math.hypot(w, h) / 2;
  sfxG.clearRect(0, 0, w, h);
  sfxG.lineCap = 'round';
  for (const s of streaks) {
    s.r += s.v * dt * (1.2 + amt * 2.5); if (s.r > 1.1) { s.r = rand(0.25, 0.5); s.a = rand(0, Math.PI * 2); }
    const r0 = s.r * R, r1 = (s.r + s.l * (0.6 + amt)) * R;
    if (s.r < 0.35) continue;
    sfxG.strokeStyle = `rgba(255,255,255,${(0.25 + 0.55 * amt) * Math.min(1, (s.r - 0.35) * 3)})`;
    sfxG.lineWidth = 1 + amt * 2.5;
    sfxG.beginPath(); sfxG.moveTo(cx + Math.cos(s.a) * r0, cy + Math.sin(s.a) * r0); sfxG.lineTo(cx + Math.cos(s.a) * r1, cy + Math.sin(s.a) * r1); sfxG.stroke();
  }
}

// ───────── 루프 ─────────
let camSnap = true, boostAmt = 0, boostKick = 0, shake = 0, lastT = performance.now(), bumpCd = 0;
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
function frame() {
  const now = performance.now(), dt = Math.min((now - lastT) / 1000, 0.05); lastT = now;
  if (phase === 'race' && snap) {
    let inp = myInput();
    if (localFin) { // 골인 후엔 자동으로 달림
      const t = SAMP[(local.idx + 16) % N], want = Math.atan2(t.x - local.x, t.z - local.z);
      inp = { steer: clamp(-wrapA(want - local.h) * 2.5, -1, 1), gas: true, brake: false }; local.vmul = 0.8;
    }
    const before = local.bump || 0;
    stepRacer(local, inp, dt);
    // 다른 썰매와 부딪힘
    for (const [id, r] of racers) {
      if (id === me.id) continue;
      const dx = local.x - r.x, dz = local.z - r.z, d = Math.hypot(dx, dz);
      if (d < 2.2 && d > 0.01) { local.x += dx / d * (2.2 - d); local.z += dz / d * (2.2 - d); local.sp *= 0.97; if (bumpCd <= 0) { sfx('bump'); bumpCd = 0.4; } }
    }
    bumpCd -= dt;
    if (local.bump > 0) { local.bump -= dt; if (before <= 0) sfx('bump', 0.6); }
  }
  if (snap) {
    syncRacers();
    const age = Math.min((now - snapAt) / 1000, 0.25);
    for (const [id, r] of racers) {
      const p = r.p, mine = id === me.id && (phase === 'race');
      let tx, tz, ty, th, sp, spin = p.sn, boost = p.bo;
      if (mine) { tx = local.x; tz = local.z; ty = local.y; th = local.h; sp = local.sp; spin = local.spin > 0; boost = local.boostT > 0; }
      else { tx = p.x + Math.sin(p.h) * p.sp * age; tz = p.z + Math.cos(p.h) * p.sp * age; ty = p.y; th = p.h; sp = p.sp; }
      const k = mine || camSnap ? 1 : 1 - Math.exp(-14 * dt);
      r.x = lerp(r.x, tx, k); r.z = lerp(r.z, tz, k); r.y = lerp(r.y, ty, k); r.h += wrapA(th - r.h) * k; r.sp = sp;
      const m = r.mesh, ud = m.userData;
      m.position.set(r.x, r.y, r.z);
      const s = SAMP[nearestIdx(r.x, r.z, r.idxC ?? null)]; r.idxC = SAMP.indexOf(s);
      const slope = Math.atan(s.ty) * (Math.sin(r.h) * s.tx + Math.cos(r.h) * s.tz);
      m.rotation.set(0, 0, 0); m.rotation.order = 'YXZ'; m.rotation.y = r.h; m.rotation.x = -slope;
      r.spinA = spin ? (r.spinA || 0) + 13 * dt : 0;
      ud.body.rotation.y = r.spinA;
      ud.body.rotation.z = Math.sin(now / 90) * 0.02 * clamp(sp / 20, 0, 1);
      ud.kid.rotation.x = -0.1 - clamp(sp / 40, 0, 0.25);
      ud.flame.visible = !!boost; if (boost) { const f = 1 + Math.random() * 0.6; ud.flame.scale.set(0.85 * f, 1.35 * f, 0.85 * f); ud.flame.position.z = -2.0 - 0.5 * f; spawnTrail(m, r.h, 3); }
      else if (sp > 20 && Math.random() < 0.5) spawnTrail(m, r.h, 1, true);
      ud.tag.visible = id !== me.id;
    }
    // 선물상자 · 투사체 · 빙판
    boxMeshes.forEach((m, i) => { m.visible = snap.bx[i] === '1'; m.rotation.y = now / 600 + i; m.position.y = SAMP[0].y * 0 + m.position.y; });
    pool(pjPool, snap.pj.length, () => new THREE.Mesh(pjGeo, pjMat)).forEach((m, i) => { const q = snap.pj[i]; if (q) m.position.set(q.x, q.y + 1.2, q.z); });
    pool(icePool, snap.ic.length, () => { const m = new THREE.Mesh(iceGeo, iceMat); m.rotation.x = -Math.PI / 2; return m; }).forEach((m, i) => { const q = snap.ic[i]; if (q) m.position.set(q.x, q.y + 0.12, q.z); });
  }
  // 카메라
  const mr = racers.get(me.id);
  if (mr && (phase === 'race' || phase === 'count')) {
    const h = mr.h, fx = Math.sin(h), fz = Math.cos(h);
    const boost = local.boostT > 0;
    boostAmt = lerp(boostAmt, boost ? 1 : 0, 1 - Math.exp(-(boost ? 10 : 3) * dt));
    const back = 7.2 - boostAmt * 1.6;
    const want = new THREE.Vector3(mr.x - fx * back, mr.y + 3.4 - boostAmt * 0.7, mr.z - fz * back);
    const look = new THREE.Vector3(mr.x + fx * 5, mr.y + 1.3, mr.z + fz * 5);
    const k = camSnap ? 1 : 1 - Math.exp(-(7 + boostAmt * 8) * dt);
    camPos.lerp(want, k); camLook.lerp(look, k); camSnap = false;
    camera.position.copy(camPos);
    if (shake > 0) { shake -= dt; camera.position.x += rand(-0.3, 0.3); camera.position.y += rand(-0.2, 0.2); }
    if (boostAmt > 0.05) { camera.position.x += rand(-0.06, 0.06) * boostAmt; camera.position.y += rand(-0.05, 0.05) * boostAmt; }
    camera.lookAt(camLook);
    boostKick = Math.max(0, boostKick - dt * 2.5);
    const fov = (innerWidth < innerHeight ? 82 : 70) + boostAmt * 16 + boostKick * 8 + clamp(local.sp / MAXV, 0, 1) * 5;
    camera.fov = lerp(camera.fov, fov, 1 - Math.exp(-8 * dt)); camera.updateProjectionMatrix();
  } else {
    // 메뉴: 코스 위를 천천히 도는 카메라
    const t = now / 1000 * 0.05, s = SAMP[Math.floor((t * N) % N)];
    camera.position.set(s.x + 30, s.y + 26, s.z + 30); camera.lookAt(s.x, s.y, s.z);
  }
  // 눈은 카메라 주변에서
  const sp = snowPts.geometry.attributes.position, cx = camera.position.x, cz = camera.position.z, cy = camera.position.y;
  for (let i = 0; i < sp.count; i++) {
    let x = sp.getX(i), y = sp.getY(i) - 4 * dt, z = sp.getZ(i);
    if (x - cx > 50) x -= 100; else if (x - cx < -50) x += 100;
    if (z - cz > 50) z -= 100; else if (z - cz < -50) z += 100;
    if (y < cy - 15) y += 35; else if (y > cy + 20) y -= 35;
    sp.setXYZ(i, x, y, z);
  }
  sp.needsUpdate = true;
  updateTrail(dt);
  drawSpeedFx(dt, mr ? (phase === 'race' ? local.sp : 0) : 0, boostAmt);
  updateHUD(dt);
  renderer.render(scene, camera);
}
function loop() { frame(); requestAnimationFrame(loop); }
requestAnimationFrame(loop);

window.__race = { frame, get S() { return S; }, get snap() { return snap; }, local, SAMP, TRACK_LEN, hostStart, hostAddBot };
