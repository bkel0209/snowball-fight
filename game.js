'use strict';
/* 운동장 눈싸움 — 방장 브라우저가 게임을 계산하고(PeerJS/WebRTC), 나머지는 입력만 보냄 */

// ───────── 상수 ─────────
const W = 1280, H = 720;
const TOP = 96, LEFT = 30, RIGHT = W - 30, BOTTOM = H - 26; // 운동장 경계
const PR = 20;            // 플레이어 반지름
const BR = 8;             // 눈덩이 반지름
const SPEED = 250, DASH_SPEED = 720, DASH_TIME = 0.16, DASH_CD = 1.8;
const BALL_SPEED = 660, BALL_LIFE = 1.15, FIRE_CD = 0.33;
const MAX_HP = 3, MAX_AMMO = 5, AMMO_REGEN = 1.0;
const ROUND_TIME = 90, WIN_ROUNDS = 3, MAX_PLAYERS = 6;
const PEER_PREFIX = 'undongjang-nunssaum-v1-';
const COLORS = ['#ff5a5f', '#3d8be0', '#3cc46b', '#ffb51e', '#a66bf0', '#ff7fc0'];
const BOT_NAMES = ['눈사람', '펭귄', '북극곰', '고드름', '눈토끼', '썰매'];

// 맵 배치 3종 (눈벽 위치)
const LAYOUTS = [
  { name: '운동장', walls: [
    { x: 230, y: 210, w: 130, h: 46 }, { x: 920, y: 210, w: 130, h: 46 }, { x: 595, y: 175, w: 90, h: 46 },
    { x: 560, y: 380, w: 160, h: 46 }, { x: 230, y: 520, w: 130, h: 46 }, { x: 920, y: 520, w: 130, h: 46 },
    { x: 120, y: 360, w: 46, h: 90 }, { x: 1114, y: 360, w: 46, h: 90 }, { x: 595, y: 590, w: 90, h: 46 }] },
  { name: '미로', walls: [
    { x: 300, y: 140, w: 46, h: 160 }, { x: 934, y: 140, w: 46, h: 160 }, { x: 300, y: 480, w: 46, h: 160 }, { x: 934, y: 480, w: 46, h: 160 },
    { x: 440, y: 250, w: 120, h: 40 }, { x: 720, y: 250, w: 120, h: 40 }, { x: 440, y: 520, w: 120, h: 40 }, { x: 720, y: 520, w: 120, h: 40 },
    { x: 618, y: 370, w: 44, h: 70 }, { x: 140, y: 380, w: 100, h: 40 }, { x: 1040, y: 380, w: 100, h: 40 }] },
  { name: '광장', walls: [
    { x: 400, y: 290, w: 64, h: 64 }, { x: 816, y: 290, w: 64, h: 64 }, { x: 400, y: 430, w: 64, h: 64 }, { x: 816, y: 430, w: 64, h: 64 },
    { x: 610, y: 160, w: 60, h: 40 }, { x: 610, y: 600, w: 60, h: 40 }, { x: 200, y: 200, w: 40, h: 40 }, { x: 1040, y: 520, w: 40, h: 40 }] },
];
window.LAYOUTS = LAYOUTS;
let WALLS = LAYOUTS[0].walls;
const MODES = {
  surv: { name: '생존전', goal: '마지막까지 살아남기' },
  crown: { name: '왕관 뺏기', goal: '왕관을 20초 들고 있기 · 든 사람을 맞히면 떨어짐' },
  team: { name: '팀전', goal: '상대 팀을 전멸시키기 (팀원은 안 맞음)' },
  frenzy: { name: '아이템 폭주', goal: '아이템이 쏟아진다! 마지막까지 살아남기' },
};
const ITEMS = {
  triple: { n: '3갈래', c: '#3d8be0' }, big: { n: '왕눈덩이', c: '#6f8fb0' }, speed: { n: '신발', c: '#ffb51e' },
  shield: { n: '방패', c: '#3cc46b' }, heal: { n: '핫초코', c: '#a0522d' },
};
window.ITEMS = ITEMS;
const TEAM_COLORS = ['#ff5a5f', '#3d8be0'], TEAM_NAMES = ['빨강 팀', '파랑 팀'];
const CROWN_GOAL = 20;
const SPAWNS = [
  [90, 140], [1190, 640], [1190, 140], [90, 640], [640, 300], [640, 500],
];

// ───────── 도우미 ─────────
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
function lerpAngle(a, b, t) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * t; }
function circleRect(x, y, r, w) {
  const cx = clamp(x, w.x, w.x + w.w), cy = clamp(y, w.y, w.y + w.h);
  const dx = x - cx, dy = y - cy, d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return null;
  if (d2 === 0) { // 중심이 사각형 안: 가장 가까운 변으로 밀기
    const opts = [[x - w.x, -1, 0], [w.x + w.w - x, 1, 0], [y - w.y, 0, -1], [w.y + w.h - y, 0, 1]].sort((a, b) => a[0] - b[0]);
    return { nx: opts[0][1], ny: opts[0][2], push: opts[0][0] + r };
  }
  const d = Math.sqrt(d2);
  return { nx: dx / d, ny: dy / d, push: r - d };
}
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ───────── 상태 ─────────
const me = { name: '', color: 0, id: null };
let role = null;        // 'host' | 'client'
let peer = null, hostConn = null, roomCode = '';
let S = null;           // 방장 전용 게임 상태
let snapPrev = null, snapCur = null, snapT = 0; // 참가자 보간용
let lastEv = 0;
const conns = new Map();  // 방장: playerId -> conn
let nextId = 1;

// 입력
const keys = new Set();
const input = { mx: 0, my: 0, ang: 0, fireN: 0, dashN: 0 };
let mouseW = { x: W / 2, y: H / 2 }, hasMouse = false;
let touchMode = false, stickVec = { x: 0, y: 0 };
// 3D 카메라
let mode3d = false, camYaw = 0, camPitch = 0.12, firstPerson = localStorage.getItem('nn-fp') === '1', snapYaw = false, locked = false;
const SENS = 0.0026;
function toggleView() { firstPerson = !firstPerson; localStorage.setItem('nn-fp', firstPerson ? '1' : '0'); }

// ───────── 코인 (인형뽑기 가게에서 씀) ─────────
let coinsNow = +(localStorage.getItem('nn-coins') ?? 15);
function addCoins(n, why) {
  coinsNow = +(localStorage.getItem('nn-coins') ?? 15) + n;
  localStorage.setItem('nn-coins', coinsNow);
  if ($('coin-n')) $('coin-n').textContent = coinsNow;
  feed.push({ text: `+${n} 코인 · ${why}`, t: 3, coin: true });
}

// ───────── 화면 전환 ─────────
function show(id) {
  ['screen-title', 'screen-lobby', 'screen-result'].forEach((s) => $(s).classList.toggle('hidden', s !== id));
}
function hideScreens() { show(null); }

// ───────── 시작 화면 ─────────
(function initTitle() {
  me.name = localStorage.getItem('nn-name') || '';
  me.color = +(localStorage.getItem('nn-color') || Math.floor(Math.random() * 6));
  $('name').value = me.name;
  COLORS.forEach((c, i) => {
    const d = document.createElement('div');
    d.style.background = c;
    d.onclick = () => { me.color = i; drawColors(); };
    $('colors').appendChild(d);
  });
  function drawColors() { [...$('colors').children].forEach((d, i) => d.classList.toggle('on', i === me.color)); }
  drawColors();
  const qs = new URLSearchParams(location.search).get('room');
  if (qs) $('code').value = qs.toUpperCase().slice(0, 4);
  $('btn-create').onclick = () => { if (readName()) createRoom(); };
  $('btn-join').onclick = () => { if (readName()) joinRoom($('code').value.trim().toUpperCase()); };
  $('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-join').click(); });
  $('coin-n').textContent = coinsNow;
  $('btn-race').onclick = () => { const w = $('warp'); w.className = 'warp out'; setTimeout(() => location.href = 'race.html', 520); };
  $('btn-claw').onclick = () => { const w = $('warp'); w.className = 'warp out'; setTimeout(() => location.href = 'claw.html', 520); };
  setTimeout(() => $('warp').className = 'warp', 700);
  $('btn-leave').onclick = () => location.href = location.pathname;
  $('btn-copy').onclick = () => {
    const url = location.origin + location.pathname + '?room=' + roomCode;
    navigator.clipboard?.writeText(url).then(() => flash('lobby-msg', '링크 복사됨!', '#3cc46b'), () => flash('lobby-msg', url, '#3d8be0'));
  };
})();
function readName() {
  const n = $('name').value.trim().slice(0, 8);
  if (!n) { flash('title-msg', '닉네임을 입력해 줘'); $('name').focus(); return false; }
  me.name = n;
  localStorage.setItem('nn-name', n); localStorage.setItem('nn-color', me.color);
  return true;
}
function flash(id, text, color) { const el = $(id); el.textContent = text; el.style.color = color || ''; }
function busy(b) { $('btn-create').disabled = b; $('btn-join').disabled = b; }

// ───────── 방장 ─────────
function makeCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let s = ''; for (let i = 0; i < 4; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }

function createRoom(tries = 0) {
  busy(true); flash('title-msg', '방 만드는 중…', '#3d8be0');
  roomCode = makeCode();
  peer = new Peer(PEER_PREFIX + roomCode, { debug: 0 });
  peer.on('open', () => {
    role = 'host';
    S = newState();
    me.id = 'h';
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

function newState() {
  return { ph: 'lobby', tm: 0, rd: 0, win: null, players: new Map(), order: [], balls: [], ev: [], evId: 0, ballId: 0, items: [], itemId: 0, itemT: 0, md: 'surv', ly: 0, ring: null, crown: null };
}
function freeColor(pref) {
  const used = new Set([...S.players.values()].map((p) => p.color));
  if (!used.has(pref)) return pref;
  for (let i = 0; i < COLORS.length; i++) if (!used.has(i)) return i;
  return pref;
}
function addPlayer(id, name, color, bot) {
  const p = {
    id, name, color: freeColor(color), bot, x: -100, y: -100, kx: 0, ky: 0, hp: MAX_HP, alive: false, wins: 0, kills: 0,
    ammo: MAX_AMMO, ammoT: 0, fireCd: 0, dashT: 0, dashCd: 0, dx: 1, dy: 0, ang: 0, team: -1, pw: null, pwN: 0, spdT: 0, sh: false, shT: 0, stun: 0, ct: 0, ringT: 0,
    in: { mx: 0, my: 0, ang: 0, fireN: 0, dashN: 0 }, fireSeen: 0, dashSeen: 0, ai: { t: 0, side: 1, fireT: rand(0.4, 1) },
  };
  S.players.set(id, p); S.order.push(id);
  return p;
}
function removePlayer(id) {
  const p = S.players.get(id);
  if (!p) return;
  S.players.delete(id); S.order = S.order.filter((x) => x !== id);
  pushEv({ k: 'left', n: p.name });
  if (S.ph === 'lobby') renderLobby();
}

function onHostConnection(conn) {
  conn.on('data', (d) => {
    if (!d || typeof d !== 'object') return;
    if (d.t === 'hello') {
      if (S.players.size >= MAX_PLAYERS) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 300); return; }
      const id = 'p' + (nextId++);
      conn.pid = id; conns.set(id, conn);
      const p = addPlayer(id, String(d.name || '?').slice(0, 8), clamp(+d.color || 0, 0, 5), false);
      if (S.ph !== 'lobby') p.alive = false; // 진행 중이면 다음 라운드부터
      conn.send({ t: 'welcome', id, code: roomCode });
      pushEv({ k: 'join', n: p.name });
      renderLobby();
    } else if (d.t === 'in' && conn.pid) {
      const p = S.players.get(conn.pid);
      if (p) p.in = { mx: clamp(+d.mx || 0, -1, 1), my: clamp(+d.my || 0, -1, 1), ang: +d.ang || 0, fireN: +d.fireN || 0, dashN: +d.dashN || 0 };
    }
  });
  conn.on('close', () => { if (conn.pid) { conns.delete(conn.pid); removePlayer(conn.pid); } });
  conn.on('error', () => {});
}

function hostAddBot() {
  if (S.players.size >= MAX_PLAYERS) return;
  const used = new Set([...S.players.values()].map((p) => p.name));
  const name = BOT_NAMES.find((n) => !used.has(n + '봇')) || '봇';
  addPlayer('b' + (nextId++), name + '봇', Math.floor(Math.random() * 6), true);
  renderLobby();
}
function hostKick(id) {
  const c = conns.get(id);
  if (c) { c.send({ t: 'kicked' }); setTimeout(() => c.close(), 200); }
  removePlayer(id);
}

function pushEv(e) { e.id = ++S.evId; S.ev.push(e); if (S.ev.length > 40) S.ev.shift(); }

function startMatch() {
  for (const p of S.players.values()) { p.wins = 0; p.kills = 0; }
  S.rd = 0; S.lastMd = null; S.ly = -1;
  startRound();
}
function pickMode() {
  const n = S.players.size;
  if (S.rd === 1) return 'surv';
  const opts = ['surv', 'crown', 'frenzy'];
  if (n >= 4) opts.push('team', 'team');
  const ok = opts.filter((m) => m !== S.lastMd);
  return ok[Math.floor(Math.random() * ok.length)];
}
function wallHit(x, y, r) { for (const w of WALLS) if (circleRect(x, y, r, w)) return true; return false; }
function freeSpot(nearX, nearY, spread) {
  for (let i = 0; i < 60; i++) {
    const x = nearX !== undefined ? nearX + rand(-spread, spread) : rand(LEFT + 60, RIGHT - 60);
    const y = nearY !== undefined ? nearY + rand(-spread, spread) : rand(TOP + 60, BOTTOM - 60);
    if (x < LEFT + 40 || x > RIGHT - 40 || y < TOP + 40 || y > BOTTOM - 40) continue;
    if (wallHit(x, y, 30)) continue;
    if (S.ring && Math.hypot(x - S.ring.x, y - S.ring.y) > S.ring.r - 50) continue;
    let near = false;
    for (const p of S.players.values()) if (p.alive && Math.hypot(p.x - x, p.y - y) < 70) near = true;
    for (const it of S.items) if (Math.hypot(it.x - x, it.y - y) < 60) near = true;
    if (!near) return { x, y };
  }
  return null;
}
function startRound() {
  S.rd++; S.balls = []; S.win = null; S.items = []; S.itemT = 4;
  // 맵: 지난번과 다른 배치
  let ly = Math.floor(Math.random() * LAYOUTS.length);
  if (ly === S.ly) ly = (ly + 1) % LAYOUTS.length;
  S.ly = ly; WALLS = LAYOUTS[ly].walls;
  S.md = pickMode(); S.lastMd = S.md;
  S.ring = S.md === 'crown' ? null : { x: W / 2, y: (TOP + BOTTOM) / 2, r: 760 };
  S.crown = null;
  const sp = SPAWNS.slice().sort(() => Math.random() - 0.5);
  const ids = S.order.slice().sort(() => Math.random() - 0.5);
  let i = 0;
  for (const id of ids) {
    const p = S.players.get(id);
    const s = sp[i % sp.length];
    Object.assign(p, {
      x: s[0], y: s[1], kx: 0, ky: 0, hp: MAX_HP, alive: true, ammo: MAX_AMMO, ammoT: 0, fireCd: 0, dashT: 0, dashCd: 0,
      pw: null, pwN: 0, spdT: 0, sh: false, shT: 0, stun: 0, ct: 0, ringT: 0, team: S.md === 'team' ? i % 2 : -1,
    });
    p.fireSeen = p.in.fireN; p.dashSeen = p.in.dashN;
    p.ang = Math.atan2(H / 2 - p.y, W / 2 - p.x);
    i++;
  }
  if (S.md === 'crown') { const c = freeSpot(W / 2, (TOP + BOTTOM) / 2, 120) || { x: W / 2, y: 330 }; S.crown = { h: null, x: c.x, y: c.y }; }
  S.ph = 'count'; S.tm = 3.5;
  pushEv({ k: 'round', r: S.rd, md: S.md, ly });
}
function roundTime() { return S.md === 'crown' ? 60 : ROUND_TIME; }

function hostTick(dt) {
  if (S.ph === 'count') {
    S.tm -= dt;
    if (S.tm <= 0) { S.ph = 'play'; S.tm = roundTime(); pushEv({ k: 'go' }); }
  } else if (S.ph === 'play') {
    S.tm -= dt;
    // 눈보라 자기장: 30초 뒤부터 줄어듦
    if (S.ring) {
      const el = roundTime() - S.tm;
      const target = el < 30 ? 760 : Math.max(140, 760 - (el - 30) * 13);
      S.ring.r += (target - S.ring.r) * Math.min(1, dt * 2);
    }
    // 아이템
    S.itemT -= dt;
    const maxItems = S.md === 'frenzy' ? 7 : 3;
    if (S.itemT <= 0) {
      S.itemT = S.md === 'frenzy' ? rand(1, 2) : rand(6, 9);
      if (S.items.length < maxItems) {
        const s = freeSpot();
        if (s) {
          const kinds = ['triple', 'big', 'speed', 'shield', 'heal'];
          const k = S.md === 'crown' ? kinds.filter((x) => x !== 'heal')[Math.floor(Math.random() * 4)] : kinds[Math.floor(Math.random() * kinds.length)];
          S.items.push({ i: ++S.itemId, k, x: s.x, y: s.y });
          pushEv({ k: 'spawn', x: s.x, y: s.y });
        }
      }
    }
    for (const p of S.players.values()) if (p.alive) updatePlayer(p, dt);
    separatePlayers();
    updateBalls(dt);
    // 왕관
    if (S.crown) {
      const c = S.crown;
      if (c.h) {
        const h = S.players.get(c.h);
        if (!h || !h.alive) c.h = null;
        else {
          c.x = h.x; c.y = h.y; h.ct += dt;
          if (h.ct >= CROWN_GOAL) { endRound([h], h); return; }
        }
      } else {
        for (const p of S.players.values()) if (p.alive && p.stun <= 0 && Math.hypot(p.x - c.x, p.y - c.y) < PR + 20) { c.h = p.id; pushEv({ k: 'crown', x: c.x, y: c.y, o: p.id, n: p.name }); break; }
      }
    }
    const alive = [...S.players.values()].filter((p) => p.alive);
    if (S.md === 'team') {
      const teams = new Set(alive.map((p) => p.team));
      if (teams.size <= 1 || S.tm <= 0) endRound(alive);
    } else if (S.md === 'crown') {
      if (S.tm <= 0 || alive.length <= 1) endRound(alive);
    } else if (alive.length <= 1 || S.tm <= 0) endRound(alive);
  } else if (S.ph === 'rend') {
    S.tm -= dt;
    if (S.tm <= 0) {
      const ranked = [...S.players.values()].sort((a, b) => b.wins - a.wins || b.kills - a.kills);
      const champ = ranked[0] && ranked[0].wins >= WIN_ROUNDS ? ranked[0] : null;
      if (champ) { S.ph = 'over'; S.win = champ.id; pushEv({ k: 'over', w: champ.id }); }
      else if (S.players.size < 2) { S.ph = 'lobby'; renderLobby(); show('screen-lobby'); }
      else startRound();
    }
  }
}
function endRound(alive, forced) {
  const timeout = S.tm <= 0;
  let w = forced || null, team = -1;
  if (!w && S.md === 'team') {
    const teams = [0, 1].map((t) => alive.filter((p) => p.team === t));
    if (teams[0].length && !teams[1].length) team = 0;
    else if (teams[1].length && !teams[0].length) team = 1;
    else {
      const hp = teams.map((ps) => ps.reduce((s, p) => s + p.hp, 0));
      if (hp[0] !== hp[1]) team = hp[0] > hp[1] ? 0 : 1;
    }
    if (team >= 0) for (const p of S.players.values()) if (p.team === team) p.wins++;
  } else if (!w && S.md === 'crown') {
    const all = [...S.players.values()].sort((a, b) => b.ct - a.ct);
    if (all[0] && all[0].ct > 0 && (!all[1] || all[0].ct > all[1].ct)) w = all[0];
  } else if (!w) {
    if (alive.length === 1) w = alive[0];
    else if (alive.length > 1) {
      alive.sort((a, b) => b.hp - a.hp);
      if (alive[0].hp > alive[1].hp) w = alive[0];
    }
  }
  if (w) w.wins++;
  S.win = w ? w.id : null;
  S.ph = 'rend'; S.tm = 3.5; S.balls = [];
  pushEv({ k: 'rend', w: S.win, team, timeout });
}
function isEnemy(a, b) { return a !== b && (S.md !== 'team' || a.team !== b.team); }

function botThink(p, dt) {
  const ai = p.ai;
  const inp = { mx: 0, my: 0, ang: p.ang, fireN: p.in.fireN, dashN: p.in.dashN };
  let tgt = null, best = 1e9;
  for (const q of S.players.values()) {
    if (!q.alive || !isEnemy(p, q)) continue;
    let d = Math.hypot(q.x - p.x, q.y - p.y);
    if (S.crown && S.crown.h === q.id) d *= 0.4; // 왕관 든 사람 우선
    if (d < best) { best = d; tgt = q; }
  }
  ai.t -= dt;
  if (ai.t <= 0) { ai.t = rand(0.8, 2); ai.side = Math.random() < 0.5 ? -1 : 1; }
  let goal = null, flee = false;
  if (S.crown && !S.crown.h) goal = S.crown;
  if (S.crown && S.crown.h === p.id) flee = true;
  if (!goal && !flee) {
    let bi = null, bd = 230;
    for (const it of S.items) { const d = Math.hypot(it.x - p.x, it.y - p.y); if (d < bd) { bd = d; bi = it; } }
    if (bi) goal = bi;
  }
  if (S.ring && Math.hypot(p.x - S.ring.x, p.y - S.ring.y) > S.ring.r - 70) goal = S.ring;
  if (tgt) {
    const dx = tgt.x - p.x, dy = tgt.y - p.y, d = Math.hypot(dx, dy) || 1;
    const ux = dx / d, uy = dy / d;
    if (goal) {
      const gx = goal.x - p.x, gy = goal.y - p.y, gl = Math.hypot(gx, gy) || 1;
      inp.mx = gx / gl; inp.my = gy / gl;
    } else if (flee) {
      inp.mx = -ux - uy * ai.side * 0.6; inp.my = -uy + ux * ai.side * 0.6;
    } else {
      const want = d > 330 ? 1 : d < 200 ? -1 : 0;
      inp.mx = ux * want - uy * ai.side * 0.8;
      inp.my = uy * want + ux * ai.side * 0.8;
    }
    const t = d / BALL_SPEED;
    inp.ang = Math.atan2(dy + (tgt.lvy || 0) * t * 0.7, dx + (tgt.lvx || 0) * t * 0.7) + rand(-0.12, 0.12);
    ai.fireT -= dt;
    if (ai.fireT <= 0 && d < 560 && p.ammo > 0) { inp.fireN++; ai.fireT = rand(0.45, 1.1); }
  } else if (goal) {
    const gx = goal.x - p.x, gy = goal.y - p.y, gl = Math.hypot(gx, gy) || 1;
    inp.mx = gx / gl; inp.my = gy / gl;
  }
  if (p.x < LEFT + 60) inp.mx = 1; if (p.x > RIGHT - 60) inp.mx = -1;
  if (p.y < TOP + 60) inp.my = 1; if (p.y > BOTTOM - 60) inp.my = -1;
  for (const b of S.balls) {
    const o = S.players.get(b.o);
    if (o && !isEnemy(p, o)) continue;
    const bx = p.x - b.x, by = p.y - b.y, bd = Math.hypot(bx, by);
    if (bd < 120 && (bx * b.vx + by * b.vy) > 0 && p.dashCd <= 0 && Math.random() < 0.06) { inp.dashN++; inp.mx = -b.vy; inp.my = b.vx; break; }
  }
  return inp;
}

function spawnBall(p, ang, big) {
  const c = Math.cos(ang), s = Math.sin(ang), sp = big ? 520 : BALL_SPEED;
  S.balls.push({ i: ++S.ballId, o: p.id, x: p.x + c * (PR + 4), y: p.y + s * (PR + 4), vx: c * sp, vy: s * sp, life: big ? 1.5 : BALL_LIFE, r: big ? 18 : BR, big: big ? 1 : 0 });
}
function updatePlayer(p, dt) {
  if (p.id === me.id) p.in = { mx: input.mx, my: input.my, ang: input.ang, fireN: input.fireN, dashN: input.dashN };
  else if (p.bot) p.in = botThink(p, dt);
  const inp = p.in;
  p.ang = inp.ang;
  let mx = inp.mx, my = inp.my;
  const ml = Math.hypot(mx, my);
  if (ml > 1) { mx /= ml; my /= ml; }
  if (ml > 0.1) { p.dx = mx / Math.max(ml, 1e-6); p.dy = my / Math.max(ml, 1e-6); }
  if (p.stun > 0) { p.stun -= dt; mx = 0; my = 0; }

  p.fireCd -= dt; p.dashCd -= dt;
  if (p.spdT > 0) p.spdT -= dt;
  if (p.sh) { p.shT -= dt; if (p.shT <= 0) p.sh = false; }
  if (p.ammo < MAX_AMMO) { p.ammoT += dt; if (p.ammoT >= AMMO_REGEN) { p.ammo++; p.ammoT = 0; } } else p.ammoT = 0;

  // 자기장 밖이면 2초마다 1 피해
  if (S.ring && Math.hypot(p.x - S.ring.x, p.y - S.ring.y) > S.ring.r) {
    p.ringT += dt;
    if (p.ringT >= 2) { p.ringT = 0; damage(p, null, p.x, p.y); if (!p.alive) return; }
  } else p.ringT = Math.min(p.ringT, 1);

  if (inp.dashN !== p.dashSeen) {
    p.dashSeen = inp.dashN;
    if (p.dashCd <= 0 && p.stun <= 0) {
      p.dashT = DASH_TIME; p.dashCd = DASH_CD;
      if (ml < 0.1) { p.dx = Math.cos(p.ang); p.dy = Math.sin(p.ang); }
      pushEv({ k: 'dash', x: p.x, y: p.y });
    }
  }
  if (inp.fireN !== p.fireSeen) {
    p.fireSeen = inp.fireN;
    if (p.fireCd <= 0 && p.ammo > 0 && p.stun <= 0) {
      p.fireCd = FIRE_CD; p.ammo--;
      if (p.pw === 'triple') { for (const d of [-0.22, 0, 0.22]) spawnBall(p, p.ang + d, false); }
      else if (p.pw === 'big') { spawnBall(p, p.ang, true); p.fireCd = 0.5; }
      else spawnBall(p, p.ang, false);
      if (p.pw) { p.pwN--; if (p.pwN <= 0) p.pw = null; }
      pushEv({ k: 'throw', x: p.x, y: p.y, o: p.id });
    }
  }

  let vx, vy;
  const spd = SPEED * (p.spdT > 0 ? 1.5 : 1) * (S.crown && S.crown.h === p.id ? 0.88 : 1);
  if (p.dashT > 0) { p.dashT -= dt; vx = p.dx * DASH_SPEED; vy = p.dy * DASH_SPEED; }
  else { vx = mx * spd; vy = my * spd; }
  vx += p.kx; vy += p.ky;
  const decay = Math.exp(-9 * dt); p.kx *= decay; p.ky *= decay;
  const ox = p.x, oy = p.y;
  p.x += vx * dt; p.y += vy * dt;
  collideWorld(p);
  p.lvx = (p.x - ox) / dt; p.lvy = (p.y - oy) / dt;

  // 아이템 줍기
  for (let i = S.items.length - 1; i >= 0; i--) {
    const it = S.items[i];
    if (Math.hypot(it.x - p.x, it.y - p.y) > PR + 18) continue;
    S.items.splice(i, 1);
    if (it.k === 'triple') { p.pw = 'triple'; p.pwN = 4; }
    else if (it.k === 'big') { p.pw = 'big'; p.pwN = 3; }
    else if (it.k === 'speed') p.spdT = 6;
    else if (it.k === 'shield') { p.sh = true; p.shT = 10; }
    else if (it.k === 'heal') p.hp = Math.min(MAX_HP, p.hp + 1);
    pushEv({ k: 'pick', x: it.x, y: it.y, it: it.k, o: p.id, n: p.name });
  }
}
function collideWorld(p) {
  p.x = clamp(p.x, LEFT + PR, RIGHT - PR);
  p.y = clamp(p.y, TOP + PR, BOTTOM - PR);
  for (const w of WALLS) {
    const c = circleRect(p.x, p.y, PR, w);
    if (c) { p.x += c.nx * c.push; p.y += c.ny * c.push; }
  }
}
function separatePlayers() {
  const arr = [...S.players.values()].filter((p) => p.alive);
  for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
    const a = arr[i], b = arr[j];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d > 0 && d < PR * 2) {
      const push = (PR * 2 - d) / 2, nx = dx / d, ny = dy / d;
      a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
      collideWorld(a); collideWorld(b);
    }
  }
}
// 피해 처리 (attacker 없으면 자기장)
function damage(p, att, x, y) {
  p.hp--;
  pushEv({ k: 'hit', x, y, v: p.id, a: att ? att.id : null });
  if (p.hp <= 0) {
    p.alive = false;
    if (att) att.kills++;
    pushEv({ k: 'out', x: p.x, y: p.y, v: p.id, a: att ? att.id : null, vn: p.name, an: att ? att.name : '눈보라' });
  }
}
function updateBalls(dt) {
  const keep = [];
  outer: for (const b of S.balls) {
    b.life -= dt;
    const steps = 2;
    for (let s = 0; s < steps; s++) {
      b.x += b.vx * dt / steps; b.y += b.vy * dt / steps;
      if (b.x < LEFT || b.x > RIGHT || b.y < TOP - 30 || b.y > BOTTOM) { pushEv({ k: 'poof', x: clamp(b.x, LEFT, RIGHT), y: clamp(b.y, TOP, BOTTOM), big: b.big }); continue outer; }
      for (const w of WALLS) if (circleRect(b.x, b.y, b.r, w)) { pushEv({ k: 'poof', x: b.x, y: b.y, big: b.big }); continue outer; }
      const att = S.players.get(b.o);
      for (const p of S.players.values()) {
        if (!p.alive || p.id === b.o) continue;
        if (Math.hypot(p.x - b.x, p.y - b.y) >= PR + b.r) continue;
        if (att && !isEnemy(att, p)) continue; // 팀원은 통과
        const l = Math.hypot(b.vx, b.vy) || 1, kb = b.big ? 950 : 420;
        p.kx += b.vx / l * kb; p.ky += b.vy / l * kb;
        if (p.sh) { p.sh = false; pushEv({ k: 'block', x: b.x, y: b.y, v: p.id }); continue outer; }
        if (S.md === 'crown') {
          p.stun = b.big ? 0.9 : 0.4;
          pushEv({ k: 'hit', x: b.x, y: b.y, v: p.id, a: b.o });
          if (S.crown && S.crown.h === p.id) {
            S.crown.h = null;
            // 왕관이 맞은 방향으로 튕겨 나감
            const c = freeSpot(p.x + b.vx / l * 90, p.y + b.vy / l * 90, 40) || { x: p.x, y: p.y };
            S.crown.x = c.x; S.crown.y = c.y;
            pushEv({ k: 'drop', x: p.x, y: p.y, vn: p.name, an: att ? att.name : '?' });
          }
        } else damage(p, att, b.x, b.y);
        continue outer;
      }
    }
    if (b.life <= 0) { pushEv({ k: 'poof', x: b.x, y: b.y, big: b.big }); continue; }
    keep.push(b);
  }
  S.balls = keep;
}

function makeSnap() {
  return {
    t: 'snap', ph: S.ph, tm: Math.max(0, S.tm), rd: S.rd, win: S.win, md: S.md || 'surv', ly: Math.max(0, S.ly || 0),
    rg: S.ring ? { x: S.ring.x, y: S.ring.y, r: Math.round(S.ring.r) } : null,
    cr: S.crown ? { h: S.crown.h, x: Math.round(S.crown.x), y: Math.round(S.crown.y) } : null,
    it: (S.items || []).map((it) => ({ i: it.i, k: it.k, x: Math.round(it.x), y: Math.round(it.y) })),
    pl: S.order.map((id) => {
      const p = S.players.get(id);
      return {
        i: p.id, n: p.name, c: p.color, b: p.bot ? 1 : 0, x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, hp: p.hp, al: p.alive ? 1 : 0,
        a: Math.round(p.ang * 100) / 100, am: p.ammo, dc: Math.max(0, p.dashCd), ds: p.dashT > 0 ? 1 : 0, w: p.wins, k: p.kills,
        tm: p.team === undefined ? -1 : p.team, pw: p.pw || null, pn: p.pwN || 0, sp: p.spdT > 0 ? 1 : 0, sh: p.sh ? 1 : 0, st: p.stun > 0 ? 1 : 0, ct: Math.round((p.ct || 0) * 10) / 10,
      };
    }),
    bl: S.balls.map((b) => ({ i: b.i, x: Math.round(b.x), y: Math.round(b.y), vx: Math.round(b.vx), vy: Math.round(b.vy), g: b.big })),
    ev: S.ev.slice(-20),
  };
}

// 방장 타이머: 백그라운드 탭에서도 멈추지 않게 Worker로 틱
let lastTick = 0, sendAcc = 0, prevPh = 'lobby';
function startHostTicker() {
  const src = 'setInterval(()=>postMessage(0),16)';
  const wk = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  lastTick = performance.now();
  wk.onmessage = () => {
    const now = performance.now();
    let dt = (now - lastTick) / 1000; lastTick = now;
    dt = Math.min(dt, 0.1);
    // 큰 dt는 쪼개서 계산
    const n = Math.ceil(dt / 0.02);
    for (let i = 0; i < n; i++) hostTick(dt / n);
    sendAcc += dt;
    if (sendAcc >= 1 / 30) {
      sendAcc = 0;
      const snap = makeSnap();
      for (const c of conns.values()) if (c.open) { try { c.send(snap); } catch (e) {} }
    }
    if (S.ph !== prevPh) { onPhaseChange(S.ph, prevPh); prevPh = S.ph; }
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
    hostConn.on('open', () => {
      opened = true; clearTimeout(timer);
      hostConn.send({ t: 'hello', name: me.name, color: me.color });
    });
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
  if (d.t === 'welcome') {
    role = 'client'; me.id = d.id;
    $('room-code').textContent = roomCode;
    history.replaceState(null, '', '?room=' + roomCode);
    show('screen-lobby');
  } else if (d.t === 'full') {
    busy(false); flash('title-msg', '방이 꽉 찼어 (최대 6명)');
  } else if (d.t === 'kicked') {
    role = null; alert('방에서 내보내졌어.'); location.href = location.pathname;
  } else if (d.t === 'snap') {
    const prevPhase = snapCur ? snapCur.ph : 'lobby';
    snapPrev = snapCur; snapCur = d; snapT = performance.now();
    if (!snapPrev) lastEv = d.ev.length ? d.ev[d.ev.length - 1].id : 0; // 들어오기 전 이벤트는 무시
    if (d.ph === 'lobby') renderLobby();
    if (d.ph !== prevPhase) onPhaseChange(d.ph, prevPhase);
  }
}

// 입력 전송 (참가자)
setInterval(() => {
  if (role === 'client' && hostConn && hostConn.open) hostConn.send({ t: 'in', mx: input.mx, my: input.my, ang: Math.round(input.ang * 100) / 100, fireN: input.fireN, dashN: input.dashN });
}, 33);

// ───────── 공통: 대기실/결과 UI ─────────
function lobbyPlayers() {
  if (role === 'host') return S.order.map((id) => { const p = S.players.get(id); return { i: p.id, n: p.name, c: p.color, b: p.bot }; });
  return snapCur ? snapCur.pl : [];
}
function renderLobby() {
  const list = lobbyPlayers();
  const ul = $('lobby-list');
  let html = '';
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const p = list[i];
    if (!p) { html += '<li class="empty">빈 자리</li>'; continue; }
    let tag = '';
    if (p.i === 'h') tag = '<span class="tag">방장</span>';
    else if (role === 'host') tag = `<button class="kick" data-id="${esc(p.i)}">${p.b ? '빼기' : '내보내기'}</button>`;
    else if (p.b) tag = '<span class="tag">봇</span>';
    if (p.i === me.id && p.i !== 'h') tag = '<span class="tag">나</span>';
    html += `<li><span class="dot" style="background:${COLORS[p.c]}"></span>${esc(p.n)}${tag}</li>`;
  }
  ul.innerHTML = html;
  ul.querySelectorAll('.kick').forEach((b) => b.onclick = () => hostKick(b.dataset.id));
  const isHost = role === 'host';
  $('host-tools').classList.toggle('hidden', !isHost);
  if (isHost) {
    $('btn-start').disabled = list.length < 2;
    $('btn-bot').disabled = list.length >= MAX_PLAYERS;
    flash('lobby-msg', list.length < 2 ? '친구한테 방 코드를 알려주거나 봇을 추가해 봐' : '', '#6a7d92');
  } else flash('lobby-msg', '방장이 시작하길 기다리는 중…', '#6a7d92');
}
$('btn-bot').onclick = () => hostAddBot();
$('btn-start').onclick = () => { if (S.players.size >= 2) startMatch(); };
$('btn-again').onclick = () => {
  if (role === 'host') { S.ph = 'lobby'; S.balls = []; for (const p of S.players.values()) p.alive = false; }
};

function onPhaseChange(ph, prev) {
  if (ph === 'lobby') { show('screen-lobby'); renderLobby(); }
  else if (ph === 'over') { setTimeout(showResult, 1200); }
  else if (ph === 'count' && prev !== 'play') hideScreens();
  if (ph === 'count') snapYaw = true;
  if (ph === 'count' || ph === 'play') { hideScreens(); $('touch').classList.toggle('hidden', !touchMode); }
  else { $('touch').classList.add('hidden'); if (ph !== 'rend' && document.pointerLockElement) document.exitPointerLock(); }
}
function showResult() {
  const v = view();
  if (!v || v.ph !== 'over') return;
  const pl = v.pl.slice().sort((a, b) => b.w - a.w || b.k - a.k);
  const champ = pl[0];
  $('result-title').innerHTML = `<span style="color:${COLORS[champ.c]}">${esc(champ.n)}</span> 우승!`;
  $('result-list').innerHTML = pl.map((p, i) => `<li><span>${i + 1}</span><span class="dot" style="background:${COLORS[p.c]}"></span>${esc(p.n)}<span class="num">승 ${p.w} · 아웃시킴 ${p.k}</span></li>`).join('');
  $('btn-again').classList.toggle('hidden', role !== 'host');
  flash('result-msg', role === 'host' ? '' : '방장이 대기실로 돌아가면 같이 이동해', '#6a7d92');
  show('screen-result');
  sfx('win');
}

// ───────── 입력 ─────────
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  keys.add(e.code);
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) input.dashN++; }
  if ((e.code === 'KeyK' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) input.dashN++;
  if (e.code === 'KeyV' && !e.repeat) toggleView();
  // 키보드로 던지기 (터치패드는 타자 치는 중 탭이 막혀서)
  if ((e.code === 'KeyJ' || e.code === 'KeyF' || e.code === 'Enter') && !e.repeat) { keyFire = true; keyAimT = 0.4; }
  if (e.code.startsWith('Arrow') && inGame()) e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
let keyFire = false, keyAimT = 0;
const cv = $('game'), ctx = cv.getContext('2d');
// 두 손가락 스와이프(휠)로 시점 돌리기
cv.addEventListener('wheel', (e) => {
  if (!mode3d || !inGame()) return;
  e.preventDefault();
  const k = e.deltaMode === 1 ? 16 : 1;
  camYaw += e.deltaX * k * 0.0045;
  camPitch = clamp(camPitch + e.deltaY * k * 0.003, -0.6, 0.7);
}, { passive: false });
let view_ = { s: 1, ox: 0, oy: 0 };
function toWorld(cx, cy) { return { x: (cx - view_.ox) / view_.s, y: (cy - view_.oy) / view_.s }; }
function inGame() { const v = view(); return v && (v.ph === 'play' || v.ph === 'count' || v.ph === 'rend'); }
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === cv; });
document.addEventListener('mousemove', (e) => {
  if (mode3d) { if (locked) { camYaw += e.movementX * SENS; camPitch = clamp(camPitch + e.movementY * SENS, -0.6, 0.7); } return; }
  if (e.target === cv) { mouseW = toWorld(e.clientX, e.clientY); hasMouse = true; }
});
cv.addEventListener('mousedown', (e) => {
  hasMouse = true;
  if (mode3d && !locked) { if (inGame()) cv.requestPointerLock?.(); return; }
  if (!mode3d) mouseW = toWorld(e.clientX, e.clientY);
  if (e.button === 0) input.fireN++; else if (e.button === 2) input.dashN++;
});
cv.addEventListener('contextmenu', (e) => e.preventDefault());
let holdFire = false;
cv.addEventListener('mousedown', (e) => { if (e.button === 0 && (!mode3d || locked)) holdFire = true; });
window.addEventListener('mouseup', () => holdFire = false);

// 터치
window.addEventListener('touchstart', () => { if (!touchMode) { touchMode = true; const v = view(); if (v && (v.ph === 'play' || v.ph === 'count')) $('touch').classList.remove('hidden'); } }, { passive: true });
(function initStick() {
  const stick = $('stick'), knob = $('knob');
  let tid = null;
  function upd(t) {
    const r = stick.getBoundingClientRect();
    let x = t.clientX - (r.left + r.width / 2), y = t.clientY - (r.top + r.height / 2);
    const l = Math.hypot(x, y), m = r.width / 2;
    if (l > m) { x = x / l * m; y = y / l * m; }
    stickVec = { x: x / m, y: y / m };
    knob.style.transform = `translate(${x}px,${y}px)`;
  }
  stick.addEventListener('touchstart', (e) => { e.preventDefault(); const t = e.changedTouches[0]; tid = t.identifier; upd(t); }, { passive: false });
  stick.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === tid) upd(t); }, { passive: false });
  const end = (e) => { for (const t of e.changedTouches) if (t.identifier === tid) { tid = null; stickVec = { x: 0, y: 0 }; knob.style.transform = ''; } };
  stick.addEventListener('touchend', end); stick.addEventListener('touchcancel', end);
  $('t-fire').addEventListener('touchstart', (e) => { e.preventDefault(); input.fireN++; }, { passive: false });
  $('t-dash').addEventListener('touchstart', (e) => { e.preventDefault(); input.dashN++; }, { passive: false });
  $('t-view').addEventListener('touchstart', (e) => { e.preventDefault(); toggleView(); }, { passive: false });
  // 화면 드래그로 시점 돌리기 (3D)
  let lookId = null, lx = 0, ly = 0;
  cv.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; } }, { passive: true });
  cv.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) if (t.identifier === lookId) {
      if (mode3d) { camYaw += (t.clientX - lx) * 0.006; camPitch = clamp(camPitch + (t.clientY - ly) * 0.004, -0.6, 0.7); }
      lx = t.clientX; ly = t.clientY;
    }
  }, { passive: true });
  const lend = (e) => { for (const t of e.changedTouches) if (t.identifier === lookId) lookId = null; };
  cv.addEventListener('touchend', lend); cv.addEventListener('touchcancel', lend);
})();

let autoFireT = 0;
function updateInput(dt) {
  let mx = 0, my = 0;
  // 3D에서 ←→ / Q·E 는 방향 돌리기, 2D에서 ←→ 는 이동
  const turn = (keys.has('ArrowRight') || keys.has('KeyE') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyQ') ? 1 : 0);
  if (mode3d && turn) camYaw += turn * 2.6 * dt;
  if (keys.has('KeyA') || (!mode3d && keys.has('ArrowLeft'))) mx--;
  if (keys.has('KeyD') || (!mode3d && keys.has('ArrowRight'))) mx++;
  if (keys.has('KeyW') || keys.has('ArrowUp')) my--;
  if (keys.has('KeyS') || keys.has('ArrowDown')) my++;
  if (Math.abs(stickVec.x) + Math.abs(stickVec.y) > 0.15) { mx = stickVec.x; my = stickVec.y; }
  const l = Math.hypot(mx, my); if (l > 1) { mx /= l; my /= l; }
  const v = view(); const mine = v && v.pl.find((p) => p.i === me.id);
  if (mode3d) {
    // 카메라 기준 이동: 앞(W) = 바라보는 방향
    if (snapYaw && mine && mine.al) { camYaw = mine.a; snapYaw = false; }
    const fx = Math.cos(camYaw), fz = Math.sin(camYaw);
    input.mx = fx * -my + -fz * mx; input.my = fz * -my + fx * mx;
    input.ang = camYaw;
    // 터치·키보드 던지기: 화면 가운데 근처 상대에게 살짝 자동 조준
    keyAimT = Math.max(0, keyAimT - dt);
    if (((touchMode && !hasMouse) || keyAimT > 0 || !locked) && mine) {
      let best = keyAimT > 0 || !locked ? 0.4 : 0.3, tg = null;
      for (const p of v.pl) {
        if (p.i === me.id || !p.al || (p.tm >= 0 && p.tm === mine.tm)) continue;
        let d = Math.atan2(p.y - mine.y, p.x - mine.x) - camYaw;
        while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
        if (Math.abs(d) < best) { best = Math.abs(d); tg = p; }
      }
      if (tg) input.ang = Math.atan2(tg.y - mine.y, tg.x - mine.x);
    }
  } else {
  input.mx = mx; input.my = my;
  if (mine) {
    keyAimT = Math.max(0, keyAimT - dt);
    if ((touchMode && !hasMouse) || keyAimT > 0) {
      // 자동 조준: 가장 가까운 상대
      let best = 1e9, tg = null;
      for (const p of v.pl) { if (p.i === me.id || !p.al || (p.tm >= 0 && p.tm === mine.tm)) continue; const d = Math.hypot(p.x - mine.x, p.y - mine.y); if (d < best) { best = d; tg = p; } }
      if (tg) input.ang = Math.atan2(tg.y - mine.y, tg.x - mine.x);
      else if (l > 0.1) input.ang = Math.atan2(my, mx);
    } else input.ang = Math.atan2(mouseW.y - mine.y, mouseW.x - mine.x);
  }
  }
  if (keyFire) { keyFire = false; input.fireN++; autoFireT = FIRE_CD + 0.02; }
  const keyHold = keys.has('KeyJ') || keys.has('KeyF');
  if (keyHold) keyAimT = Math.max(keyAimT, 0.1);
  // 누르고 있으면 연사
  if (holdFire || keyHold) { autoFireT -= dt; if (autoFireT <= 0) { autoFireT = FIRE_CD + 0.02; input.fireN++; } } else autoFireT = FIRE_CD;
}

// ───────── 보기(렌더용 상태) ─────────
function view() {
  if (role === 'host') return makeSnap();
  if (!snapCur) return null;
  if (!snapPrev || snapPrev.ph !== snapCur.ph) return snapCur;
  const t = clamp((performance.now() - snapT) / 33, 0, 1);
  const prevMap = new Map(snapPrev.pl.map((p) => [p.i, p]));
  const pl = snapCur.pl.map((p) => {
    const q = prevMap.get(p.i);
    if (!q || Math.hypot(p.x - q.x, p.y - q.y) > 120) return p;
    return Object.assign({}, p, { x: lerp(q.x, p.x, t), y: lerp(q.y, p.y, t), a: p.i === me.id ? input.ang : lerpAngle(q.a, p.a, t) });
  });
  const dtx = (performance.now() - snapT) / 1000;
  const bl = snapCur.bl.map((b) => ({ ...b, x: b.x + b.vx * Math.min(dtx, 0.1), y: b.y + b.vy * Math.min(dtx, 0.1) }));
  return Object.assign({}, snapCur, { pl, bl });
}

// ───────── 소리 ─────────
let actx = null;
function sfx(kind) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
    o.connect(g); g.connect(actx.destination);
    const set = { pick: [600, 1200, 0.15, 'triangle', 0.12], block: [900, 400, 0.12, 'square', 0.08], throw: [520, 300, 0.07, 'triangle', 0.08], hit: [220, 90, 0.14, 'square', 0.12], poof: [300, 200, 0.05, 'sine', 0.05], out: [400, 60, 0.45, 'sawtooth', 0.12], go: [660, 990, 0.25, 'triangle', 0.15], tick: [880, 880, 0.08, 'sine', 0.1], win: [523, 1046, 0.6, 'triangle', 0.15], dash: [200, 500, 0.1, 'sine', 0.06] }[kind];
    if (!set) return;
    o.type = set[3]; o.frequency.setValueAtTime(set[0], t); o.frequency.exponentialRampToValueAtTime(set[1], t + set[2]);
    g.gain.setValueAtTime(set[4], t); g.gain.exponentialRampToValueAtTime(0.001, t + set[2]);
    o.start(t); o.stop(t + set[2] + 0.02);
  } catch (e) {}
}
window.addEventListener('pointerdown', () => { if (actx && actx.state === 'suspended') actx.resume(); });

// ───────── 이펙트 ─────────
const parts = [], feed = [];
let shake = 0, banner = null;
function burst(x, y, n, col, sp) {
  if (mode3d) { window.R3D.burst(x, y, n, sp); return; }
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = rand(sp * 0.3, sp);
    parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.3, 0.6), max: 0.6, r: rand(2, 5), col });
  }
}
let lastCount = -1;
function processEvents(v) {
  if (!v.ev) return;
  for (const e of v.ev) {
    if (e.id <= lastEv) continue;
    lastEv = e.id;
    if (e.k === 'throw') { sfx('throw'); if (mode3d && e.o) window.R3D.throwAnim(e.o, e.o === me.id); }
    else if (e.k === 'poof') { burst(e.x, e.y, 6, '#ffffff', 90); sfx('poof'); }
    else if (e.k === 'hit') { burst(e.x, e.y, 14, '#ffffff', 200); sfx('hit'); if (e.v === me.id) shake = 10; }
    else if (e.k === 'dash') { burst(e.x, e.y, 8, '#dfeeff', 120); sfx('dash'); }
    else if (e.k === 'out') {
      burst(e.x, e.y, 30, '#ffffff', 260); sfx('out'); if (e.v === me.id) shake = 16;
      feed.push({ text: `${e.an} ➜ ${e.vn} 아웃!`, t: 4 });
      if (e.a === me.id && e.v !== me.id) addCoins(1, '아웃시킴');
    } else if (e.k === 'join') feed.push({ text: `${e.n} 들어옴`, t: 3 });
    else if (e.k === 'left') feed.push({ text: `${e.n} 나감`, t: 3 });
    else if (e.k === 'round') { banner = null; }
    else if (e.k === 'spawn') { burst(e.x, e.y, 8, '#ffe9a8', 80); }
    else if (e.k === 'pick') { burst(e.x, e.y, 12, ITEMS[e.it].c, 150); sfx('pick'); if (e.o === me.id) banner = { text: ITEMS[e.it].n + '!', t: 0.9, col: ITEMS[e.it].c }; }
    else if (e.k === 'block') { burst(e.x, e.y, 14, '#3cc46b', 180); sfx('block'); }
    else if (e.k === 'crown') { burst(e.x, e.y, 16, '#ffc42e', 180); sfx('pick'); feed.push({ text: `${e.n} 왕관 획득!`, t: 3 }); }
    else if (e.k === 'drop') { burst(e.x, e.y, 20, '#ffc42e', 220); sfx('out'); feed.push({ text: `${e.an} ➜ ${e.vn} 왕관 뺏음!`, t: 3.5 }); }
    else if (e.k === 'go') { banner = { text: '시작!', t: 0.8 }; sfx('go'); }
    else if (e.k === 'rend') {
      const w = v.pl.find((p) => p.i === e.w);
      const myP = v.pl.find((p) => p.i === me.id);
      if (myP) { const iWon = e.w === me.id || (e.team >= 0 && myP.tm === e.team); addCoins(iWon ? 3 : 1, iWon ? '라운드 승리' : '라운드 참가'); }
      if (e.team >= 0) banner = { text: `${TEAM_NAMES[e.team]} 승리!`, t: 3, col: TEAM_COLORS[e.team] };
      else banner = { text: w ? `${w.n} 라운드 승리!` : (e.timeout ? '시간 끝! 무승부' : '무승부'), t: 3, col: w ? COLORS[w.c] : '#24354a' };
    }
    if (feed.length > 5) feed.shift();
  }
}

// ───────── 그리기 ─────────
let bgCanvas = null;
function buildBg() {
  bgCanvas = document.createElement('canvas'); bgCanvas.width = W; bgCanvas.height = H;
  const g = bgCanvas.getContext('2d');
  // 눈 덮인 운동장
  const grd = g.createLinearGradient(0, TOP, 0, H);
  grd.addColorStop(0, '#e8f2fb'); grd.addColorStop(1, '#d6e6f5');
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
  // 눈 결
  for (let i = 0; i < 900; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.8)' : 'rgba(180,205,230,.35)';
    g.beginPath(); g.arc(Math.random() * W, TOP + Math.random() * (H - TOP), rand(1, 3), 0, 7); g.fill();
  }
  // 운동장 라인 (트랙 흔적)
  g.strokeStyle = 'rgba(150,180,210,.45)'; g.lineWidth = 4; g.setLineDash([18, 14]);
  g.beginPath(); g.ellipse(W / 2, (TOP + BOTTOM) / 2, 470, 230, 0, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(W / 2, TOP + 10); g.lineTo(W / 2, BOTTOM - 10); g.stroke();
  g.setLineDash([]);
  // 학교 건물
  g.fillStyle = '#c98b5e'; g.fillRect(0, 0, W, TOP - 14);
  g.fillStyle = '#a86e45'; g.fillRect(0, TOP - 22, W, 8);
  for (let x = 30; x < W - 40; x += 92) {
    g.fillStyle = '#ffe9a8'; g.fillRect(x, 16, 62, 40);
    g.strokeStyle = '#7b4e2f'; g.lineWidth = 4; g.strokeRect(x, 16, 62, 40);
    g.beginPath(); g.moveTo(x + 31, 16); g.lineTo(x + 31, 56); g.moveTo(x, 36); g.lineTo(x + 62, 36); g.lineWidth = 3; g.stroke();
  }
  // 지붕 눈
  g.fillStyle = '#ffffff';
  for (let x = -10; x < W + 20; x += 34) { g.beginPath(); g.arc(x, 4, 18, 0, Math.PI); g.fill(); }
  g.fillRect(0, 0, W, 6);
  // 처마 밑 그림자 + 눈 둑
  g.fillStyle = 'rgba(80,110,140,.18)'; g.fillRect(0, TOP - 14, W, 14);
  g.fillStyle = '#ffffff';
  for (let x = -10; x < W + 20; x += 40) { g.beginPath(); g.arc(x, TOP - 12, 20, Math.PI, 0); g.fill(); }
  // 시계
  g.fillStyle = '#fff'; g.beginPath(); g.arc(W / 2, 40, 22, 0, 7); g.fill();
  g.strokeStyle = '#24354a'; g.lineWidth = 4; g.stroke();
  g.beginPath(); g.moveTo(W / 2, 40); g.lineTo(W / 2, 26); g.moveTo(W / 2, 40); g.lineTo(W / 2 + 10, 44); g.lineWidth = 3; g.stroke();
  // 옆/아래 눈 둑
  g.fillStyle = '#f7fbff';
  for (let y = TOP; y < H + 20; y += 36) { g.beginPath(); g.arc(8, y, 24, 0, 7); g.fill(); g.beginPath(); g.arc(W - 8, y, 24, 0, 7); g.fill(); }
  for (let x = 0; x < W + 20; x += 40) { g.beginPath(); g.arc(x, H + 2, 26, 0, 7); g.fill(); }
  // 눈벽
  for (const w of WALLS) {
    g.fillStyle = 'rgba(70,100,135,.22)'; roundRect(g, w.x + 4, w.y + 10, w.w, w.h, 14); g.fill();
    g.fillStyle = '#ffffff'; roundRect(g, w.x, w.y, w.w, w.h, 14); g.fill();
    g.fillStyle = '#dbe9f6'; roundRect(g, w.x, w.y + w.h * 0.55, w.w, w.h * 0.45, 12); g.fill();
    g.strokeStyle = '#8fb0cf'; g.lineWidth = 3; roundRect(g, w.x, w.y, w.w, w.h, 14); g.stroke();
    // 벽돌 모양 눈덩이 줄
    g.strokeStyle = 'rgba(143,176,207,.6)'; g.lineWidth = 2;
    for (let x = w.x + 22; x < w.x + w.w - 10; x += 26) { g.beginPath(); g.moveTo(x, w.y + 6); g.lineTo(x, w.y + w.h - 6); g.stroke(); }
  }
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * f), 0, 255), gg = clamp(Math.round(((n >> 8) & 255) * f), 0, 255), b = clamp(Math.round((n & 255) * f), 0, 255);
  return `rgb(${r},${gg},${b})`;
}

const flakes = Array.from({ length: 70 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: rand(20, 60), r: rand(1, 3) }));

function pcol(p) { return p.tm >= 0 ? TEAM_COLORS[p.tm] : COLORS[p.c]; }
function drawPlayer(g, p, isMe, t, v) {
  const col = pcol(p);
  if (!p.al) { // 아웃: 눈더미
    g.globalAlpha = 0.85;
    g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(p.x, p.y + 6, 26, 14, 0, 0, 7); g.fill();
    g.strokeStyle = '#a9c3dc'; g.lineWidth = 2; g.stroke();
    g.fillStyle = col; g.beginPath(); g.arc(p.x - 6, p.y - 2, 8, Math.PI, 0); g.fill();
    g.globalAlpha = 1;
    return;
  }
  // 그림자
  g.fillStyle = 'rgba(60,90,120,.25)'; g.beginPath(); g.ellipse(p.x + 3, p.y + PR - 2, PR, 8, 0, 0, 7); g.fill();
  if (isMe) { g.strokeStyle = 'rgba(61,139,224,.55)'; g.lineWidth = 4; g.beginPath(); g.arc(p.x, p.y + 2, PR + 9 + Math.sin(t * 5) * 2, 0, 7); g.stroke(); }
  // 팔 + 눈덩이
  const c = Math.cos(p.a), s = Math.sin(p.a);
  const hx = p.x + c * (PR + 6), hy = p.y + s * (PR + 6);
  g.strokeStyle = shade(col, 0.75); g.lineWidth = 9; g.lineCap = 'round';
  g.beginPath(); g.moveTo(p.x + c * 8, p.y + s * 8); g.lineTo(hx, hy); g.stroke();
  if (p.am > 0) { g.fillStyle = '#fff'; g.beginPath(); g.arc(hx, hy, 6, 0, 7); g.fill(); g.strokeStyle = '#9fbcd8'; g.lineWidth = 2; g.stroke(); }
  // 몸 (패딩)
  g.fillStyle = col; g.beginPath(); g.arc(p.x, p.y, PR, 0, 7); g.fill();
  g.strokeStyle = '#24354a'; g.lineWidth = 3; g.stroke();
  g.strokeStyle = shade(col, 0.8); g.lineWidth = 2;
  g.beginPath(); g.arc(p.x, p.y, PR - 7, 0.3, Math.PI - 0.3); g.stroke();
  // 얼굴
  g.fillStyle = '#ffe0c2'; g.beginPath(); g.arc(p.x + c * 4, p.y + s * 4 - 2, 11, 0, 7); g.fill();
  g.strokeStyle = '#24354a'; g.lineWidth = 2; g.stroke();
  // 눈
  const ex = -s * 4, ey = c * 4;
  g.fillStyle = '#24354a';
  g.beginPath(); g.arc(p.x + c * 9 + ex, p.y + s * 9 - 2 + ey, 1.8, 0, 7); g.fill();
  g.beginPath(); g.arc(p.x + c * 9 - ex, p.y + s * 9 - 2 - ey, 1.8, 0, 7); g.fill();
  // 비니
  g.fillStyle = shade(col, 1.25); g.beginPath(); g.arc(p.x - c * 3, p.y - s * 3 - 4, 9, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(p.x - c * 9, p.y - s * 9 - 6, 4.5, 0, 7); g.fill();
  if (p.ds) { g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 3; for (let i = 1; i <= 3; i++) { g.beginPath(); g.moveTo(p.x - c * (PR + i * 8) - s * 10, p.y - s * (PR + i * 8) + c * 10); g.lineTo(p.x - c * (PR + i * 8) + s * 10, p.y - s * (PR + i * 8) - c * 10); g.stroke(); } }
  if (p.sh) { g.strokeStyle = 'rgba(60,196,107,.8)'; g.lineWidth = 4; g.beginPath(); g.arc(p.x, p.y, PR + 6, 0, 7); g.stroke(); }
  if (p.st) { g.fillStyle = '#ffd34d'; for (let i = 0; i < 3; i++) star(g, p.x + Math.cos(t * 6 + i * 2.1) * 16, p.y - PR - 30 + Math.sin(t * 6 + i * 2.1) * 4, 5); }
  if (v && v.cr && v.cr.h === p.i) drawCrown(g, p.x, p.y - PR - 44, 1);
  // 이름 + 체력
  g.font = '17px Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom';
  g.lineWidth = 4; g.strokeStyle = '#fff'; g.strokeText(p.n, p.x, p.y - PR - 12);
  g.fillStyle = '#24354a'; g.fillText(p.n, p.x, p.y - PR - 12);
  for (let i = 0; i < MAX_HP; i++) {
    g.fillStyle = i < p.hp ? '#ff5a5f' : 'rgba(36,53,74,.2)';
    g.beginPath(); g.arc(p.x - 12 + i * 12, p.y - PR - 6, 4, 0, 7); g.fill();
  }
}

function drawItem(g, it, t) {
  const d = ITEMS[it.k], y = it.y + Math.sin(t * 3 + it.i) * 4;
  g.fillStyle = 'rgba(60,90,120,.25)'; g.beginPath(); g.ellipse(it.x, it.y + 16, 14, 5, 0, 0, 7); g.fill();
  g.fillStyle = d.c; roundRect(g, it.x - 15, y - 15, 30, 30, 8); g.fill();
  g.strokeStyle = '#24354a'; g.lineWidth = 3; g.stroke();
  g.font = '13px Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom';
  g.lineWidth = 3; g.strokeStyle = '#fff'; g.strokeText(d.n, it.x, y - 18); g.fillStyle = '#24354a'; g.fillText(d.n, it.x, y - 18);
}
function drawCrown(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.fillStyle = '#ffc42e'; g.strokeStyle = '#24354a'; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(-14, 8); g.lineTo(-14, -6); g.lineTo(-7, 1); g.lineTo(0, -10); g.lineTo(7, 1); g.lineTo(14, -6); g.lineTo(14, 8); g.closePath(); g.fill(); g.stroke();
  g.restore();
}
function heart(g, x, y, s, on) {
  g.fillStyle = on ? '#ff5a5f' : 'rgba(255,255,255,.35)';
  g.beginPath(); g.moveTo(x, y + s * 0.35);
  g.bezierCurveTo(x, y, x - s * 0.5, y, x - s * 0.5, y + s * 0.35);
  g.bezierCurveTo(x - s * 0.5, y + s * 0.65, x, y + s * 0.8, x, y + s);
  g.bezierCurveTo(x, y + s * 0.8, x + s * 0.5, y + s * 0.65, x + s * 0.5, y + s * 0.35);
  g.bezierCurveTo(x + s * 0.5, y, x, y, x, y + s * 0.35); g.fill();
  g.strokeStyle = '#24354a'; g.lineWidth = 2.5; g.stroke();
}

function drawHUD(g, v, t, hw = W, top = TOP) {
  const playing = v.ph === 'play' || v.ph === 'count' || v.ph === 'rend';
  if (!playing) return;
  // 타이머 / 라운드
  g.fillStyle = 'rgba(36,53,74,.85)'; roundRect(g, hw / 2 - 92, top + 6, 184, 40, 14); g.fill();
  g.fillStyle = v.ph === 'play' && v.tm < 10 ? '#ffd34d' : '#fff'; g.font = '24px Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const tm = v.ph === 'play' ? Math.ceil(v.tm) : (v.md === 'crown' ? 60 : ROUND_TIME);
  g.fillText(`라운드 ${v.rd} · ${Math.floor(tm / 60)}:${String(tm % 60).padStart(2, '0')}`, hw / 2, top + 27);
  const md = MODES[v.md] || MODES.surv;
  g.font = '17px Jua, sans-serif';
  const mt = `${md.name} — ${md.goal}`, mw = g.measureText(mt).width + 24;
  g.fillStyle = 'rgba(255,255,255,.85)'; roundRect(g, hw / 2 - mw / 2, top + 50, mw, 26, 10); g.fill();
  g.fillStyle = '#24354a'; g.fillText(mt, hw / 2, top + 63);
  if (v.rg && v.rg.r < 740 && v.ph === 'play') {
    const mine0 = v.pl.find((p) => p.i === me.id);
    if (mine0 && mine0.al && Math.hypot(mine0.x - v.rg.x, mine0.y - v.rg.y) > v.rg.r) {
      g.fillStyle = 'rgba(217,83,79,.9)'; roundRect(g, hw / 2 - 150, top + 82, 300, 30, 10); g.fill();
      g.fillStyle = '#fff'; g.fillText('눈보라 밖! 안으로 들어가', hw / 2, top + 97);
    }
  }
  // 점수판
  let y = top + 12;
  g.textAlign = 'left';
  for (const p of v.pl) {
    g.globalAlpha = p.al || v.ph !== 'play' ? 1 : 0.5;
    g.fillStyle = 'rgba(255,255,255,.88)'; roundRect(g, 12, y, 170, 28, 10); g.fill();
    g.fillStyle = pcol(p); g.beginPath(); g.arc(28, y + 14, 8, 0, 7); g.fill();
    g.strokeStyle = '#24354a'; g.lineWidth = 2; g.stroke();
    g.fillStyle = '#24354a'; g.font = '17px Jua, sans-serif'; g.fillText(p.n + (p.i === me.id ? ' (나)' : ''), 42, y + 15);
    for (let i = 0; i < WIN_ROUNDS; i++) { g.fillStyle = i < p.w ? '#ffb51e' : 'rgba(36,53,74,.18)'; star(g, 132 + i * 16, y + 14, 7); }
    if (v.md === 'crown') {
      g.fillStyle = 'rgba(255,255,255,.88)'; roundRect(g, 186, y, 58, 28, 10); g.fill();
      g.fillStyle = v.cr && v.cr.h === p.i ? '#e0a200' : '#24354a'; g.fillText(Math.floor(p.ct) + '/' + CROWN_GOAL, 194, y + 15);
    }
    g.globalAlpha = 1;
    y += 32;
  }
  // 킬 피드
  g.textAlign = 'right'; g.font = '18px Jua, sans-serif';
  feed.forEach((f, i) => {
    g.globalAlpha = clamp(f.t, 0, 1);
    const w = g.measureText(f.text).width + 20;
    g.fillStyle = 'rgba(36,53,74,.8)'; roundRect(g, hw - 14 - w, top + 12 + i * 32, w, 28, 10); g.fill();
    g.fillStyle = '#fff'; g.fillText(f.text, hw - 24, top + 27 + i * 32);
  });
  g.globalAlpha = 1;
  // 내 상태
  const mine = v.pl.find((p) => p.i === me.id);
  if (mine) {
    const bx = hw / 2, by = H - 64;
    g.fillStyle = 'rgba(36,53,74,.82)'; roundRect(g, bx - 190, by, 380, 50, 16); g.fill();
    if (mine.al) {
      for (let i = 0; i < MAX_HP; i++) heart(g, bx - 160 + i * 32, by + 12, 26, i < mine.hp);
      for (let i = 0; i < MAX_AMMO; i++) {
        g.fillStyle = i < mine.am ? '#fff' : 'rgba(255,255,255,.2)';
        g.beginPath(); g.arc(bx - 34 + i * 22, by + 25, 8, 0, 7); g.fill();
      }
      const dcf = clamp(1 - mine.dc / DASH_CD, 0, 1);
      g.fillStyle = 'rgba(255,255,255,.2)'; roundRect(g, bx + 86, by + 15, 86, 20, 8); g.fill();
      g.fillStyle = dcf >= 1 ? '#ffd34d' : '#8fb0cf'; roundRect(g, bx + 86, by + 15, 86 * dcf, 20, 8); g.fill();
      g.fillStyle = '#24354a'; g.font = '15px Jua, sans-serif'; g.textAlign = 'center'; g.fillText('대시', bx + 129, by + 26);
      const tags = [];
      if (mine.pw) tags.push([ITEMS[mine.pw].n + ' ×' + mine.pn, ITEMS[mine.pw].c]);
      if (mine.sp) tags.push(['신발', ITEMS.speed.c]);
      if (mine.sh) tags.push(['방패', ITEMS.shield.c]);
      if (mine.tm >= 0) tags.unshift([TEAM_NAMES[mine.tm], TEAM_COLORS[mine.tm]]);
      let tx = bx - 190;
      g.font = '16px Jua, sans-serif'; g.textAlign = 'left';
      for (const [txt, c] of tags) {
        const w = g.measureText(txt).width + 18;
        g.fillStyle = c; roundRect(g, tx, by - 34, w, 28, 10); g.fill();
        g.strokeStyle = '#24354a'; g.lineWidth = 2; g.stroke();
        g.fillStyle = '#fff'; g.fillText(txt, tx + 9, by - 20); tx += w + 6;
      }
    } else {
      g.fillStyle = '#fff'; g.font = '22px Jua, sans-serif'; g.textAlign = 'center'; g.fillText('아웃! 다음 라운드를 기다려', bx, by + 26);
    }
  }
  if (mode3d && mine && mine.al && (v.ph === 'play' || v.ph === 'count')) {
    const cx = hw / 2, cy = H / 2;
    g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(cx - 12, cy); g.lineTo(cx - 4, cy); g.moveTo(cx + 4, cy); g.lineTo(cx + 12, cy); g.moveTo(cx, cy - 12); g.lineTo(cx, cy - 4); g.moveTo(cx, cy + 4); g.lineTo(cx, cy + 12); g.stroke();
    g.fillStyle = 'rgba(36,53,74,.6)'; g.font = '15px Jua, sans-serif'; g.textAlign = 'right'; g.textBaseline = 'bottom';
    if (!touchMode) g.fillText('V: ' + (firstPerson ? '3인칭으로' : '1인칭으로'), hw - 14, H - 10);
    if (!locked && !touchMode) {
      g.fillStyle = 'rgba(36,53,74,.85)'; roundRect(g, hw / 2 - 290, H / 2 + 40, 580, 70, 14); g.fill();
      g.fillStyle = '#fff'; g.font = '22px Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('클릭하면 마우스·터치패드로 시점 조작', hw / 2, H / 2 + 60);
      g.font = '17px Jua, sans-serif'; g.fillStyle = '#ffd34d';
      g.fillText('키보드만: ←→ 돌기 · J 던지기 · K 대시 · 두 손가락 스와이프로도 돌기', hw / 2, H / 2 + 89);
    }
  }
  // 카운트다운 / 배너
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (v.ph === 'count') {
    const n = Math.ceil(v.tm);
    if (n !== lastCount) { lastCount = n; sfx('tick'); }
    const f = v.tm - Math.floor(v.tm);
    g.font = `${110 + f * 40}px Jua, sans-serif`;
    g.lineWidth = 10; g.strokeStyle = '#24354a'; g.strokeText(n, hw / 2, H / 2);
    g.fillStyle = '#fff'; g.fillText(n, hw / 2, H / 2);
  } else lastCount = -1;
  if (v.ph === 'count') {
    const md = MODES[v.md] || MODES.surv;
    g.font = '52px Jua, sans-serif'; g.lineWidth = 9; g.strokeStyle = '#24354a'; g.strokeText(md.name, hw / 2, H / 2 - 120);
    g.fillStyle = '#ffd34d'; g.fillText(md.name, hw / 2, H / 2 - 120);
    g.font = '26px Jua, sans-serif'; g.lineWidth = 7; g.strokeText(md.goal, hw / 2, H / 2 + 90); g.fillStyle = '#fff'; g.fillText(md.goal, hw / 2, H / 2 + 90);
  }
  if (banner && banner.t > 0 && v.ph !== 'count') {
    g.globalAlpha = clamp(banner.t * 2, 0, 1);
    g.font = '64px Jua, sans-serif'; g.lineWidth = 10; g.strokeStyle = '#24354a'; g.strokeText(banner.text, hw / 2, H / 2 - 40);
    g.fillStyle = banner.col || '#fff'; g.fillText(banner.text, hw / 2, H / 2 - 40);
    if (banner.sub) { g.font = '28px Jua, sans-serif'; g.lineWidth = 7; g.strokeText(banner.sub, hw / 2, H / 2 + 14); g.fillStyle = '#fff'; g.fillText(banner.sub, hw / 2, H / 2 + 14); }
    g.globalAlpha = 1;
  }
}
function star(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fill();
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.floor(innerWidth * dpr); cv.height = Math.floor(innerHeight * dpr);
  const s = Math.min(innerWidth / W, innerHeight / H);
  view_ = { s, ox: (innerWidth - W * s) / 2, oy: (innerHeight - H * s) / 2, dpr };
}
window.addEventListener('resize', resize); resize();

let lastFrame = performance.now(), bootT = performance.now(), curLy = 0;
function frame(now) {
  const dt = Math.min((now - lastFrame) / 1000, 0.05); lastFrame = now;
  if (!mode3d && window.R3D && !window.R3D_OFF) { mode3d = true; cv.style.background = 'transparent'; }
  const ready = mode3d || window.R3D_FAILED || now - bootT > 4000;
  updateInput(dt);
  const v = view();
  const t = now / 1000;
  const g = ctx;
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (v) processEvents(v);
  if (v && v.ly !== undefined && v.ly !== curLy) { curLy = v.ly; WALLS = LAYOUTS[curLy].walls; bgCanvas = null; }
  shake = Math.max(0, shake - dt * 60);
  if (mode3d) {
    g.clearRect(0, 0, cv.width, cv.height);
    window.R3D.render(v, dt, t, { yaw: camYaw, pitch: camPitch, fp: firstPerson, meId: me.id, shake });
    // HUD: 높이 기준으로 맞추고 가로는 화면 전체
    const s = innerHeight / H, k = s * view_.dpr;
    g.setTransform(k, 0, 0, k, 0, 0);
    if (v) drawHUD(g, v, t, innerWidth / s, 0);
  } else if (ready) render2D(g, v, dt, t);
  for (const f of feed) f.t -= dt;
  while (feed.length && feed[0].t <= 0) feed.shift();
  if (banner) banner.t -= dt;
  requestAnimationFrame(frame);
}
function render2D(g, v, dt, t) {
  if (!bgCanvas) buildBg();
  g.fillStyle = '#1d2b3a'; g.fillRect(0, 0, cv.width, cv.height);
  const sx = shake > 0 ? rand(-shake, shake) : 0, sy = shake > 0 ? rand(-shake, shake) : 0;
  const k = view_.s * view_.dpr;
  g.setTransform(k, 0, 0, k, (view_.ox + sx) * view_.dpr, (view_.oy + sy) * view_.dpr);
  g.drawImage(bgCanvas, 0, 0);
  if (v && v.ph !== 'lobby') {
    const pl = v.pl.filter((p) => p.x > 0).sort((a, b) => (a.al - b.al) || (a.y - b.y));
    for (const p of pl) drawPlayer(g, p, p.i === me.id, t, v);
    for (const it of v.it || []) drawItem(g, it, t);
    if (v.cr && !v.cr.h) drawCrown(g, v.cr.x, v.cr.y - 10 + Math.sin(t * 3) * 4, 1.3);
    if (v.rg && v.rg.r < 740) {
      g.save(); g.beginPath(); g.rect(0, 0, W, H); g.arc(v.rg.x, v.rg.y, v.rg.r, 0, Math.PI * 2, true);
      g.fillStyle = 'rgba(120,150,190,.35)'; g.fill('evenodd');
      g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 5; g.setLineDash([14, 10]);
      g.beginPath(); g.arc(v.rg.x, v.rg.y, v.rg.r, 0, Math.PI * 2); g.stroke(); g.restore();
    }
    for (const b of v.bl) {
      g.fillStyle = 'rgba(60,90,120,.25)'; g.beginPath(); g.ellipse(b.x + 3, b.y + 12, BR, 4, 0, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(b.x, b.y, b.g ? 18 : BR, 0, 7); g.fill();
      g.strokeStyle = '#7f9fbf'; g.lineWidth = 2; g.stroke();
    }
  }
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life -= dt;
    if (p.life <= 0) { parts.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92;
    g.globalAlpha = clamp(p.life / 0.4, 0, 1);
    g.fillStyle = p.col; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fill();
    g.strokeStyle = 'rgba(127,159,191,.6)'; g.lineWidth = 1; g.stroke();
  }
  g.globalAlpha = 1;
  g.fillStyle = 'rgba(255,255,255,.85)';
  for (const f of flakes) {
    f.y += f.s * dt; f.x += Math.sin(t + f.s) * 10 * dt;
    if (f.y > H) { f.y = -5; f.x = Math.random() * W; }
    g.beginPath(); g.arc(f.x, f.y, f.r, 0, 7); g.fill();
  }
  if (v) drawHUD(g, v, t);
}
requestAnimationFrame(frame);
