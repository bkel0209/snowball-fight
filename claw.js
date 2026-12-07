// 인형뽑기 가게 — 기계 4대, 인형 24종 (모두 이 게임 오리지널 캐릭터)
import * as THREE from './vendor/three.module.min.js';

const $ = (id) => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ───────── 저장 (코인 · 도감) ─────────
const today = new Date().toISOString().slice(0, 10);
let coins = +(localStorage.getItem('nn-coins') ?? 15);
const col = JSON.parse(localStorage.getItem('nn-col') || '{}');
function saveCoins() { localStorage.setItem('nn-coins', coins); $('coins').textContent = coins; }
function saveCol() { localStorage.setItem('nn-col', JSON.stringify(col)); }
saveCoins();
let toastT = null;
function toast(msg, ms = 2200) { const t = $('toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), ms); }
if (localStorage.getItem('nn-day') !== today) {
  localStorage.setItem('nn-day', today); coins += 10; saveCoins();
  setTimeout(() => toast('오늘의 출석 코인 +10!'), 700);
}

// ───────── 인형 만들기 도구 ─────────
// 부품을 그룹에 붙인 뒤 bake()로 메쉬 1개 + 외곽선 1개로 합침 (크롬북 가볍게)
const DARK = '#24354a';
function mk(geo, c, parent, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1], ink = true) {
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: c }));
  m.position.set(...pos); m.rotation.set(...rot); m.scale.set(...(Array.isArray(scl) ? scl : [scl, scl, scl]));
  m.userData.ink = ink; parent.add(m); return m;
}
const S = (r, c, p, pos, scl, ink) => mk(new THREE.SphereGeometry(r, 18, 14), c, p, pos, [0, 0, 0], scl || 1, ink);
const B = (w, h, d, c, p, pos, rot, ink) => mk(new THREE.BoxGeometry(w, h, d), c, p, pos, rot || [0, 0, 0], 1, ink);
const CY = (rt, rb, h, c, p, pos, rot, ink) => mk(new THREE.CylinderGeometry(rt, rb, h, 18), c, p, pos, rot || [0, 0, 0], 1, ink);
const CO = (r, h, c, p, pos, rot, ink) => mk(new THREE.ConeGeometry(r, h, 14), c, p, pos, rot || [0, 0, 0], 1, ink);
const CA = (r, l, c, p, pos, rot, ink) => mk(new THREE.CapsuleGeometry(r, l, 6, 12), c, p, pos, rot || [0, 0, 0], 1, ink);
const TO = (r, t, c, p, pos, rot, arc, ink) => mk(new THREE.TorusGeometry(r, t, 8, 20, arc || Math.PI * 2), c, p, pos, rot || [0, 0, 0], 1, ink);
// 얼굴: 눈 2 + 하이라이트 + 입 + 볼 (z = 앞면 위치)
function face(p, y, z, s = 1, o = {}) {
  if (o.dot) { // 말랑 스타일: 작은 점 눈 + 큰 볼터치 + 작은 ω 입
    const ex = 0.24 * s * (o.wide || 1);
    for (const sx of [-1, 1]) {
      S(0.065 * s, o.eye || '#1d2633', p, [ex * sx, y, z], [0.8, 1.2, 0.5], false);
      S(0.018 * s, '#ffffff', p, [ex * sx + 0.02 * s, y + 0.03 * s, z + 0.03 * s], 1, false);
      S(0.12 * s, o.cheek || '#ffa3b5', p, [(ex + 0.17 * s) * sx, y - 0.12 * s, z - 0.04 * s], [1.3, 0.62, 0.3], false);
      if (o.mouth !== false) TO(0.035 * s, 0.013 * s, '#1d2633', p, [0.035 * s * sx, y - 0.13 * s, z + 0.01], [0, 0, Math.PI], Math.PI, false);
    }
    return;
  }
  const ex = 0.32 * s * (o.wide || 1);
  for (const sx of [-1, 1]) {
    S(0.11 * s, o.eye || DARK, p, [ex * sx, y, z], [0.85, 1.15, 0.5], false);
    S(0.035 * s, '#ffffff', p, [ex * sx + 0.04 * s, y + 0.05 * s, z + 0.05 * s], 1, false);
    if (!o.noCheek) S(0.1 * s, o.cheek || '#ff9aa2', p, [(ex + 0.2 * s) * sx, y - 0.16 * s, z - 0.03 * s], [1.2, 0.6, 0.35], false);
  }
  if (o.mouth !== false) TO(0.09 * s, 0.025 * s, DARK, p, [0, y - 0.17 * s, z + 0.02], [0, 0, Math.PI], Math.PI, false);
}
function bake(group) {
  group.updateMatrixWorld(true);
  const parts = [], inks = [];
  group.traverse((m) => {
    if (!m.isMesh) return;
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    const n = g.attributes.position.count, cArr = new Float32Array(n * 3), c = m.material.color;
    for (let i = 0; i < n; i++) { cArr[i * 3] = c.r; cArr[i * 3 + 1] = c.g; cArr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(cArr, 3));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    parts.push(g); if (m.userData.ink) inks.push(g);
  });
  return { geo: merge(parts), ink: inflate(merge(inks), 0.07) };
}
function merge(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) {
    const arr = new Float32Array(n * 3); let o = 0;
    for (const g of list) { arr.set(g.attributes[k].array, o); o += g.attributes[k].array.length; }
    out.setAttribute(k, new THREE.BufferAttribute(arr, 3));
  }
  out.computeBoundingSphere(); return out;
}
function inflate(g, w) {
  const p = g.attributes.position.array, nn = g.attributes.normal.array, q = new Float32Array(p.length);
  for (let i = 0; i < p.length; i++) q[i] = p[i] + nn[i] * w;
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(q, 3)); return o;
}

// ───────── 인형 24종 (단위: 몸 반지름 ≈ 1) ─────────
const CREAM = '#fff6e8';
// 1. 말랑 친구들 — 동글동글 동물 친구
function animalBase(p, body, o = {}) {
  // 찹쌀떡처럼 낮고 넓은 몸 + 짧은 팔다리
  S(1, body, p, [0, 0.88, 0], [1.12, o.tall || 0.84, 0.98]);
  S(0.26, body, p, [-0.45, 0.12, 0.3], [1, 0.62, 1.15]); S(0.26, body, p, [0.45, 0.12, 0.3], [1, 0.62, 1.15]);
  S(0.2, body, p, [-0.95, 0.75, 0.35], [0.9, 1.1, 0.9]); S(0.2, body, p, [0.95, 0.75, 0.35], [0.9, 1.1, 0.9]);
  if (o.belly) S(0.62, o.belly, p, [0, 0.68, 0.5], [1, 0.9, 0.5], false);
  face(p, 1.02, 0.93, 1, Object.assign({ dot: true }, o.face || {}));
}
const MALLANG = [
  { id: 'ddeoknyang', name: '떡냥', rar: 0, desc: '쫀득한 찹쌀떡 고양이', build(p) {
    animalBase(p, '#fffaf2'); CO(0.3, 0.45, '#fffaf2', p, [-0.5, 1.85, 0], [0, 0, 0.35]); CO(0.3, 0.45, '#fffaf2', p, [0.5, 1.85, 0], [0, 0, -0.35]);
    CO(0.15, 0.22, '#ffb7c5', p, [-0.48, 1.85, 0.12], [0, 0, 0.35], false); CO(0.15, 0.22, '#ffb7c5', p, [0.48, 1.85, 0.12], [0, 0, -0.35], false);
    CA(0.13, 0.7, '#fffaf2', p, [0.85, 0.6, -0.6], [0.6, 0, -0.8]); S(0.06, '#ffb7c5', p, [0, 0.98, 0.98], 1, false);
  } },
  { id: 'kongbear', name: '콩곰', rar: 0, desc: '볶은 콩 냄새가 나는 곰', build(p) {
    animalBase(p, '#b07a4f', { belly: '#e9c79e' }); S(0.3, '#b07a4f', p, [-0.7, 1.7, 0]); S(0.3, '#b07a4f', p, [0.7, 1.7, 0]);
    S(0.15, '#e9c79e', p, [-0.7, 1.7, 0.2], [1, 1, 0.4], false); S(0.15, '#e9c79e', p, [0.7, 1.7, 0.2], [1, 1, 0.4], false);
    S(0.24, '#e9c79e', p, [0, 0.9, 0.9], [1.2, 0.8, 0.6], false); S(0.08, DARK, p, [0, 0.98, 1.07], 1, false);
  } },
  { id: 'chaptokki', name: '찹쌀토끼', rar: 0, desc: '귀가 너무 길어서 매일 묶음', build(p) {
    animalBase(p, '#ffffff'); CA(0.2, 1.0, '#ffffff', p, [-0.35, 2.3, -0.1], [0, 0, 0.18]); CA(0.2, 1.0, '#ffffff', p, [0.35, 2.3, -0.1], [0, 0, -0.18]);
    CA(0.1, 0.8, '#ffc6d3', p, [-0.35, 2.3, 0.08], [0, 0, 0.18], false); CA(0.1, 0.8, '#ffc6d3', p, [0.35, 2.3, 0.08], [0, 0, -0.18], false);
    S(0.25, '#ffffff', p, [0, 0.5, -0.95]);
  } },
  { id: 'gyuldaram', name: '귤다람', rar: 1, desc: '볼에 귤 두 개를 숨겨둠', build(p) {
    animalBase(p, '#ff9a3c', { belly: CREAM }); CO(0.22, 0.4, '#ff9a3c', p, [-0.5, 1.85, 0], [0, 0, 0.3]); CO(0.22, 0.4, '#ff9a3c', p, [0.5, 1.85, 0], [0, 0, -0.3]);
    S(0.55, '#ff9a3c', p, [0, 1.3, -1.0], [0.8, 1.5, 0.7]); S(0.4, CREAM, p, [0, 2.0, -0.85], [0.8, 0.8, 0.7], false);
    S(0.22, '#ffb347', p, [0, 1.95, 0.25], 1); B(0.05, 0.12, 0.05, '#3cc46b', p, [0, 2.2, 0.25], 0, false);
  } },
  { id: 'gureumyang', name: '구름양', rar: 1, desc: '비 오는 날엔 조금 무거워짐', build(p) {
    for (const [x, y, z] of [[0, 1.5, 0], [-0.7, 1.1, 0], [0.7, 1.1, 0], [-0.5, 0.5, 0.2], [0.5, 0.5, 0.2], [0, 0.6, -0.5], [-0.4, 1.7, -0.2], [0.4, 1.7, -0.2], [0, 1.0, -0.7]]) S(0.6, '#f4f7ff', p, [x, y, z]);
    S(0.55, '#5b4b5f', p, [0, 1.0, 0.55], [1, 1.05, 0.6]); face(p, 1.08, 0.88, 0.8, { dot: true, eye: '#ffffff' });
    CA(0.12, 0.3, '#5b4b5f', p, [-0.55, 1.2, 0.45], [0, 0, 1.2]); CA(0.12, 0.3, '#5b4b5f', p, [0.55, 1.2, 0.45], [0, 0, -1.2]);
  } },
  { id: 'jellybear', name: '무지개 젤리곰', rar: 2, desc: '전설의 말랑함. 빛을 받으면 반짝', build(p) {
    const cols = ['#ff5a5f', '#ffb51e', '#3cc46b', '#3d8be0', '#a66bf0'];
    S(1, '#ff8fb3', p, [0, 0.95, 0], [1.05, 0.95, 0.95]);
    cols.forEach((c, i) => TO(1.02 - Math.abs(i - 2) * 0.08, 0.06, c, p, [0, 0.55 + i * 0.2, 0], [Math.PI / 2, 0, 0], 0, false));
    S(0.3, '#ff8fb3', p, [-0.7, 1.75, 0]); S(0.3, '#ff8fb3', p, [0.7, 1.75, 0]);
    S(0.32, '#ff8fb3', p, [-0.55, 0.15, 0.25], [1, 0.7, 1.2]); S(0.32, '#ff8fb3', p, [0.55, 0.15, 0.25], [1, 0.7, 1.2]);
    face(p, 1.1, 0.9, 1, { dot: true }); CO(0.18, 0.3, '#ffd34d', p, [0, 2.05, 0]);
  } },
];
// 2. 블록 친구들 — 네모 블록 인형
function blockBase(p, shirt, pants, o = {}) {
  B(0.8, 0.8, 0.8, o.skin || '#ffd9b5', p, [0, 2.0, 0]);
  B(1.1, 1.0, 0.6, shirt, p, [0, 1.1, 0]);
  B(0.32, 0.9, 0.36, o.arm || shirt, p, [-0.72, 1.15, 0]); B(0.32, 0.9, 0.36, o.arm || shirt, p, [0.72, 1.15, 0]);
  B(0.48, 0.65, 0.5, pants, p, [-0.27, 0.32, 0]); B(0.48, 0.65, 0.5, pants, p, [0.27, 0.32, 0]);
  if (!o.noFace) {
    B(0.1, 0.16, 0.04, DARK, p, [-0.17, 2.05, 0.41], 0, false); B(0.1, 0.16, 0.04, DARK, p, [0.17, 2.05, 0.41], 0, false);
    B(0.28, 0.05, 0.04, DARK, p, [0, 1.85, 0.41], 0, false);
  }
}
const BLOCKS = [
  { id: 'blockkid', name: '블록 꼬마', rar: 0, desc: '첫날 받은 기본 옷 그대로', build(p) {
    blockBase(p, '#ff7a45', '#4a5a78'); B(0.86, 0.22, 0.86, '#5a3a24', p, [0, 2.42, -0.02]); B(0.3, 0.18, 0.04, CREAM, p, [0, 1.25, 0.31], 0, false);
  } },
  { id: 'blockcop', name: '블록 경찰', rar: 0, desc: '운동장 질서 담당', build(p) {
    blockBase(p, '#2f4b8a', '#24354a'); B(0.9, 0.2, 0.9, '#24354a', p, [0, 2.45, 0]); B(0.9, 0.06, 0.4, '#24354a', p, [0, 2.36, 0.4]);
    B(0.16, 0.16, 0.04, '#ffd34d', p, [0, 2.45, 0.46], 0, false); B(0.18, 0.2, 0.04, '#ffd34d', p, [-0.3, 1.35, 0.31], 0, false);
  } },
  { id: 'blockastro', name: '블록 우주인', rar: 0, desc: '헬멧 안이 늘 뿌옇다', build(p) {
    blockBase(p, '#f2f5fa', '#d9e1ec', { noFace: true }); B(0.95, 0.95, 0.95, '#f2f5fa', p, [0, 2.0, 0]); B(0.7, 0.5, 0.06, '#5bb6ff', p, [0, 2.02, 0.48], 0, false);
    B(0.7, 0.8, 0.3, '#c4ccd8', p, [0, 1.15, -0.45]); B(0.2, 0.15, 0.04, '#ff5a5f', p, [0.25, 1.35, 0.31], 0, false);
  } },
  { id: 'blockdino', name: '블록 공룡', rar: 1, desc: '공룡옷을 입은 건지 공룡인지', build(p) {
    blockBase(p, '#4fbf6a', '#3a9a52', { arm: '#4fbf6a' }); B(0.95, 0.95, 0.95, '#4fbf6a', p, [0, 2.05, -0.05]); B(0.62, 0.5, 0.06, '#ffd9b5', p, [0, 2.0, 0.44], 0, false);
    B(0.1, 0.16, 0.04, DARK, p, [-0.15, 2.05, 0.48], 0, false); B(0.1, 0.16, 0.04, DARK, p, [0.15, 2.05, 0.48], 0, false);
    for (let i = 0; i < 4; i++) CO(0.18, 0.32, '#ffd34d', p, [0, 2.6 - i * 0.45, -0.5 - (i > 0 ? 0.05 : 0)], [-(i > 0 ? 1.2 : 0.2), 0, 0]);
    B(0.4, 0.4, 0.8, '#4fbf6a', p, [0, 0.5, -0.65], [0.4, 0, 0]);
  } },
  { id: 'blockknight', name: '블록 기사', rar: 1, desc: '방패는 급식판으로 만들었다', build(p) {
    blockBase(p, '#b9c3d1', '#7d8796', { noFace: true }); B(0.95, 0.95, 0.95, '#b9c3d1', p, [0, 2.02, 0]); B(0.6, 0.1, 0.06, DARK, p, [0, 2.05, 0.48], 0, false);
    B(0.14, 0.5, 0.6, '#ff5a5f', p, [0, 2.7, -0.05]); B(0.12, 0.75, 0.6, '#3d8be0', p, [-0.95, 1.1, 0.15]); B(0.06, 1.3, 0.12, '#dfe6ef', p, [0.95, 1.4, 0.3]);
  } },
  { id: 'blockgold', name: '황금 블록', rar: 2, desc: '전설. 들면 생각보다 가볍다', build(p) {
    blockBase(p, '#ffc42e', '#e0a200', { skin: '#ffd84d', arm: '#ffc42e' }); B(0.9, 0.3, 0.9, '#ffe680', p, [0, 2.5, 0]);
    for (const x of [-0.3, 0, 0.3]) CO(0.1, 0.3, '#ffe680', p, [x, 2.8, 0]); B(0.25, 0.25, 0.05, '#ff5a5f', p, [0, 1.25, 0.31], [0, 0, Math.PI / 4], false);
  } },
];
// 3. 운동장 히어로즈 — 머리 큰 꼬마 영웅
function heroBase(p, coat, o = {}) {
  S(0.85, o.skin || '#ffd9b5', p, [0, 1.75, 0]);
  CA(0.55, 0.35, coat, p, [0, 0.75, 0]); S(0.24, coat, p, [-0.7, 0.85, 0.1]); S(0.24, coat, p, [0.7, 0.85, 0.1]);
  S(0.26, o.boot || '#4a5a78', p, [-0.3, 0.18, 0.1], [1, 0.75, 1.3]); S(0.26, o.boot || '#4a5a78', p, [0.3, 0.18, 0.1], [1, 0.75, 1.3]);
  if (!o.noFace) face(p, 1.72, 0.8, 0.85, o.face || {});
}
const HEROES = [
  { id: 'pitcher', name: '눈덩이 투수', rar: 0, desc: '하루에 눈덩이 300개를 던짐', build(p) {
    heroBase(p, '#3d8be0'); S(0.88, '#ff5a5f', p, [0, 1.95, -0.05], [1, 0.62, 1]); B(1.0, 0.08, 0.6, '#ff5a5f', p, [0, 2.05, 0.6], [-0.15, 0, 0]);
    S(0.3, '#ffffff', p, [0.85, 1.0, 0.35]);
  } },
  { id: 'shieldcap', name: '방패 반장', rar: 0, desc: '줄 서기를 지키는 반장', build(p) {
    heroBase(p, '#3cc46b'); CY(0.6, 0.6, 0.12, '#ffd34d', p, [-0.85, 0.95, 0.35], [Math.PI / 2, 0, 0.3]); CY(0.3, 0.3, 0.14, '#ff5a5f', p, [-0.87, 0.95, 0.42], [Math.PI / 2, 0, 0.3], false);
    B(1.3, 0.14, 0.2, '#24354a', p, [0, 2.15, 0.6], [0, 0, 0], false); S(0.86, '#5a3a24', p, [0, 2.05, -0.1], [1, 0.55, 1]);
  } },
  { id: 'rocketkid', name: '로켓 꼬마', rar: 0, desc: '등에 있는 건 사실 물통 두 개', build(p) {
    heroBase(p, '#ff9a3c'); CY(0.22, 0.22, 0.8, '#d9e1ec', p, [-0.3, 0.95, -0.6]); CY(0.22, 0.22, 0.8, '#d9e1ec', p, [0.3, 0.95, -0.6]);
    CO(0.22, 0.3, '#ff5a5f', p, [-0.3, 1.5, -0.6]); CO(0.22, 0.3, '#ff5a5f', p, [0.3, 1.5, -0.6]);
    TO(0.75, 0.1, '#24354a', p, [0, 2.15, 0.1], [0.25, 0, 0], 0, false); S(0.22, '#8fd3ff', p, [-0.3, 2.2, 0.75], [1, 1, 0.4], false); S(0.22, '#8fd3ff', p, [0.3, 2.2, 0.75], [1, 1, 0.4], false);
  } },
  { id: 'ninja', name: '복도 닌자', rar: 1, desc: '뛰지 않고 미끄러지듯 걷는다', build(p) {
    heroBase(p, '#2c2f3a', { face: { noCheek: true } }); S(0.9, '#2c2f3a', p, [0, 1.8, -0.05], [1, 1, 1]); B(1.2, 0.45, 0.2, '#ffd9b5', p, [0, 1.75, 0.78], 0, false);
    B(0.12, 0.16, 0.04, DARK, p, [-0.25, 1.75, 0.9], 0, false); B(0.12, 0.16, 0.04, DARK, p, [0.25, 1.75, 0.9], 0, false);
    TO(0.88, 0.1, '#ff5a5f', p, [0, 2.05, 0], [Math.PI / 2 - 0.15, 0, 0]); CA(0.08, 0.6, '#ff5a5f', p, [0.2, 2.0, -0.95], [1.1, 0.3, 0]);
  } },
  { id: 'wizard', name: '과학실 마법사', rar: 1, desc: '실험은 늘 무지개색으로 끝남', build(p) {
    heroBase(p, '#a66bf0'); CO(0.8, 1.4, '#7a4fd0', p, [0, 2.85, -0.1], [-0.15, 0, 0.1]); TO(0.85, 0.12, '#7a4fd0', p, [0, 2.2, 0], [Math.PI / 2, 0, 0]);
    S(0.12, '#ffd34d', p, [0.2, 3.0, 0.4], 1, false); CY(0.05, 0.05, 1.1, '#8a5a3a', p, [0.85, 1.2, 0.4], [0.3, 0, -0.2]); S(0.16, '#ffd34d', p, [0.98, 1.72, 0.55]);
  } },
  { id: 'dragonkid', name: '꼬마 드래곤', rar: 2, desc: '전설. 재채기하면 불꽃이 나온다', build(p) {
    heroBase(p, '#3cc46b', { boot: '#2e9a52' }); S(0.95, '#3cc46b', p, [0, 1.85, -0.1], [1, 0.9, 1]); B(1.15, 0.85, 0.1, '#ffd9b5', p, [0, 1.72, 0.78], 0, false);
    face(p, 1.72, 0.86, 0.85);
    CO(0.15, 0.45, '#ffd34d', p, [-0.45, 2.7, 0], [0, 0, 0.4]); CO(0.15, 0.45, '#ffd34d', p, [0.45, 2.7, 0], [0, 0, -0.4]);
    CO(0.5, 0.9, '#ff9a3c', p, [-0.6, 1.1, -0.6], [0.4, 0, 1.2]); CO(0.5, 0.9, '#ff9a3c', p, [0.6, 1.1, -0.6], [0.4, 0, -1.2]);
    CO(0.25, 0.9, '#3cc46b', p, [0, 0.4, -0.85], [-1.2, 0, 0]);
  } },
];
// 4. 분식 친구들 — 학교 앞 분식집 메뉴
const SNACKS = [
  { id: 'tteokbokki', name: '떡볶이', rar: 0, desc: '매운맛 2단계. 친구 사이 좋게', build(p) {
    for (const [x, z, r] of [[-0.5, 0, 0.3], [0.5, 0.05, -0.25], [0, -0.3, 0.1]]) CA(0.38, 0.9, '#ff4d3d', p, [x, 0.6 + (z < 0 ? 0.4 : 0), z], [Math.PI / 2, r, 0]);
    CA(0.45, 1.1, '#ff5a4a', p, [0, 0.95, 0.35], [0, 0, Math.PI / 2]); face(p, 1.0, 0.8, 0.8);
    S(0.12, '#3cc46b', p, [0.5, 1.45, 0.2], [1.6, 0.4, 0.8], false); S(0.12, '#ffffff', p, [-0.4, 1.4, 0.1], [1, 0.6, 1], false);
  } },
  { id: 'gimbap', name: '김밥', rar: 0, desc: '소풍날 아침에 제일 바쁨', build(p) {
    CY(0.95, 0.95, 1.2, '#20312a', p, [0, 0.95, 0], [Math.PI / 2, 0, 0]); CY(0.85, 0.85, 1.22, '#ffffff', p, [0, 0.95, 0], [Math.PI / 2, 0, 0], false);
    for (const [x, y, c] of [[0, 1.25, '#ffd34d'], [-0.3, 0.85, '#ff7a45'], [0.3, 0.85, '#3cc46b'], [0, 0.6, '#ff9aa2']]) B(0.26, 0.26, 1.24, c, p, [x, y, 0], 0, false);
    face(p, 0.95, 0.62, 0.7);
  } },
  { id: 'bungeoppang', name: '붕어빵', rar: 0, desc: '머리부터 먹어도 화 안 냄', build(p) {
    S(1, '#d98b3a', p, [0, 1.0, 0], [1.3, 0.85, 0.55]); CO(0.6, 0.8, '#d98b3a', p, [-1.45, 1.0, 0], [0, 0, Math.PI / 2], true);
    for (let i = 0; i < 3; i++) TO(0.35 - i * 0.05, 0.04, '#b36a22', p, [-0.35 + i * 0.3, 1.0, 0.5], [0, 0, 0], Math.PI, false);
    S(0.13, DARK, p, [0.85, 1.15, 0.45], [1, 1.2, 0.5], false); S(0.04, '#ffffff', p, [0.88, 1.2, 0.52], 1, false); S(0.1, '#ff9aa2', p, [0.85, 0.85, 0.48], [1.2, 0.6, 0.3], false);
    TO(0.08, 0.025, DARK, p, [1.1, 0.95, 0.42], [0, 0.3, Math.PI], Math.PI, false);
  } },
  { id: 'bananamilk', name: '바나나우유', rar: 1, desc: '빨대는 하나뿐이라 아껴 씀', build(p) {
    S(0.95, '#ffe066', p, [0, 0.95, 0], [1, 0.95, 1]); CY(0.4, 0.55, 0.6, '#ffe066', p, [0, 1.95, 0]); CY(0.42, 0.42, 0.1, '#ffffff', p, [0, 2.28, 0]);
    CY(0.06, 0.06, 0.9, '#ff7fc0', p, [0.15, 2.6, 0], [0, 0, -0.25]); B(0.9, 0.35, 0.06, '#3d8be0', p, [0, 1.2, 0.9], [-0.15, 0, 0], false); face(p, 0.85, 0.92, 0.8);
  } },
  { id: 'sotteok', name: '소떡소떡', rar: 1, desc: '소시지-떡-소시지-떡 순서 엄수', build(p) {
    CY(0.06, 0.06, 3.0, '#d9b98a', p, [0, 1.3, 0]);
    [0, 1, 2, 3].forEach((i) => { const sausage = i % 2 === 0; CA(sausage ? 0.36 : 0.32, 0.4, sausage ? '#c0533a' : '#fff3e0', p, [0, 0.35 + i * 0.55, 0], [0, 0, Math.PI / 2]); });
    face(p, 1.45, 0.38, 0.55); S(0.08, '#ff5a3d', p, [0.3, 2.15, 0.3], 1, false); S(0.08, '#ffd34d', p, [-0.3, 1.0, 0.3], 1, false);
  } },
  { id: 'goldbung', name: '황금 붕어빵', rar: 2, desc: '전설. 팥이 아니라 꿀이 들었다', build(p) {
    S(1, '#ffc42e', p, [0, 1.0, 0], [1.3, 0.85, 0.55]); CO(0.6, 0.8, '#ffc42e', p, [-1.45, 1.0, 0], [0, 0, Math.PI / 2]);
    for (let i = 0; i < 3; i++) TO(0.35 - i * 0.05, 0.04, '#e09a00', p, [-0.35 + i * 0.3, 1.0, 0.5], [0, 0, 0], Math.PI, false);
    S(0.13, DARK, p, [0.85, 1.15, 0.45], [1, 1.2, 0.5], false); S(0.04, '#ffffff', p, [0.88, 1.2, 0.52], 1, false);
    TO(0.08, 0.025, DARK, p, [1.1, 0.95, 0.42], [0, 0.3, Math.PI], Math.PI, false);
    for (const x of [-0.4, 0, 0.4]) CO(0.1, 0.3, '#ffe680', p, [x, 1.95, 0]);
  } },
];
const RAR = [{ n: '일반', c: '#8a9bb0', w: 10, grab: 1 }, { n: '레어', c: '#7a5af0', w: 4, grab: 0.8 }, { n: '전설', c: '#e0a200', w: 1, grab: 0.55 }];
const MACHINES = [
  { id: 'mallang', name: '말랑 친구들', sub: '동글동글 말랑한 동물 인형', color: '#ff8fb3', glow: 0xff8fb3, floor: '#ffe3ec', list: MALLANG },
  { id: 'block', name: '블록 친구들', sub: '네모네모 블록 인형', color: '#3d8be0', glow: 0x3d8be0, floor: '#dcecff', list: BLOCKS },
  { id: 'heroes', name: '운동장 히어로즈', sub: '머리 큰 꼬마 영웅 인형', color: '#ff9a3c', glow: 0xff9a3c, floor: '#ffeedd', list: HEROES },
  { id: 'snack', name: '분식 친구들', sub: '학교 앞 분식집 인형 (추천!)', color: '#3cc46b', glow: 0x3cc46b, floor: '#e3f7e8', list: SNACKS },
];

// ───────── 3D 장면 ─────────
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: (window.devicePixelRatio || 1) <= 1 });
} catch (e) {
  document.body.insertAdjacentHTML('beforeend', '<div class="screen"><div class="panel"><h2>3D가 안 켜져요</h2><p class="sub">이 기기에서는 인형뽑기를 할 수 없어요.</p><a href="index.html"><button class="big">운동장으로</button></a></div></div>');
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
renderer.domElement.id = 'claw3d';
document.body.insertBefore(renderer.domElement, document.body.firstChild);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#2a1d3d');
scene.fog = new THREE.Fog('#2a1d3d', 18, 40);
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
scene.add(new THREE.HemisphereLight(0xffffff, 0x6a4f8a, 1.5));
const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(3, 8, 6); scene.add(sun);
const grad = new THREE.DataTexture(new Uint8Array([120, 195, 255]), 3, 1, THREE.RedFormat);
grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
const toon = (c, extra = {}) => new THREE.MeshToonMaterial({ color: c, gradientMap: grad, ...extra });
const plushMat = toon(0xffffff, { vertexColors: true });
const legendMat = toon(0xffffff, { vertexColors: true, emissive: 0x553300 });
const inkMat = new THREE.MeshBasicMaterial({ color: 0x24354a, side: THREE.BackSide });

// 오락실 바닥 · 벽
{
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#3b2a57' : '#4a3670'; g.fillRect(x * 32, y * 32, 32, 32); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 6); t.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 30), new THREE.MeshLambertMaterial({ map: t }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(60, 14), new THREE.MeshLambertMaterial({ color: '#33224d' }));
  wall.position.set(0, 7, -3); scene.add(wall);
  for (const [y, col] of [[6.2, 0xff7fc0], [6.6, 0x5bd6ff]]) { const n = new THREE.Mesh(new THREE.BoxGeometry(40, 0.08, 0.08), new THREE.MeshBasicMaterial({ color: col })); n.position.set(0, y, -2.9); scene.add(n); }
  // 간판
  const sc = document.createElement('canvas'); sc.width = 512; sc.height = 128; const sg = sc.getContext('2d');
  sg.font = '78px Jua, sans-serif'; sg.textAlign = 'center'; sg.textBaseline = 'middle';
  sg.shadowColor = '#ff7fc0'; sg.shadowBlur = 24; sg.fillStyle = '#fff0fa'; sg.fillText('인형뽑기 가게', 256, 68);
  const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), new THREE.MeshBasicMaterial({ map: st, transparent: true }));
  sign.position.set(0, 7.6, -2.85); scene.add(sign);
  document.fonts?.ready.then(() => { sg.clearRect(0, 0, 512, 128); sg.fillText('인형뽑기 가게', 256, 68); st.needsUpdate = true; });
}

// 기계 내부 좌표 (기계 그룹 기준)
const FLOOR_Y = 1.45, TOP_Y = 4.05, IX = 1.25, IZ = 0.95;
const CHUTE = { x0: -IX, x1: -0.55, z0: 0.3, z1: IZ, cx: -0.92, cz: 0.62 };
const GAP = 4.2;
const baked = new Map();
function plushMesh(mi, pi) {
  const key = mi + ':' + pi;
  if (!baked.has(key)) { const g = new THREE.Group(); MACHINES[mi].list[pi].build(g); baked.set(key, bake(g)); }
  const b = baked.get(key);
  const grp = new THREE.Group();
  grp.add(new THREE.Mesh(b.geo, MACHINES[mi].list[pi].rar === 2 ? legendMat : plushMat), new THREE.Mesh(b.ink, inkMat));
  return grp;
}

function makeSignTex(text, color) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
  const draw = () => {
    g.clearRect(0, 0, 512, 128); g.fillStyle = color; g.fillRect(0, 0, 512, 128);
    g.fillStyle = 'rgba(255,255,255,.25)'; for (let x = 0; x < 512; x += 28) { g.beginPath(); g.arc(x + 14, 10, 6, 0, 7); g.fill(); g.beginPath(); g.arc(x + 14, 118, 6, 0, 7); g.fill(); }
    g.font = '64px Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 10; g.strokeStyle = '#24354a'; g.strokeText(text, 256, 66); g.fillStyle = '#fff'; g.fillText(text, 256, 66);
  };
  draw(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  document.fonts?.ready.then(() => { draw(); t.needsUpdate = true; });
  return t;
}

const machines = MACHINES.map((M, mi) => {
  const g = new THREE.Group(); g.position.x = (mi - 1.5) * GAP; scene.add(g);
  const body = toon(M.color), dark = toon(new THREE.Color(M.color).multiplyScalar(0.7)), metal = toon('#dfe6ef');
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
  add(new THREE.BoxGeometry(2.9, 1.4, 2.3), body, 0, 0.7, 0);
  add(new THREE.BoxGeometry(2.95, 0.12, 2.35), dark, 0, 1.4, 0);
  // 조작판
  const panel = add(new THREE.BoxGeometry(2.6, 0.25, 0.6), dark, 0, 1.25, 1.35); panel.rotation.x = 0.25;
  add(new THREE.CylinderGeometry(0.04, 0.04, 0.3, 8), metal, 0.6, 1.5, 1.38);
  add(new THREE.SphereGeometry(0.11, 12, 10), toon('#ff5a5f'), 0.6, 1.66, 1.38);
  add(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 16), toon('#ffd34d'), -0.2, 1.42, 1.42);
  // 꺼내는 구멍
  add(new THREE.BoxGeometry(0.8, 0.55, 0.06), toon('#1d1530'), -0.9, 0.55, 1.16);
  // 기둥 + 유리
  for (const [x, z] of [[-1.4, -1.1], [1.4, -1.1], [-1.4, 1.1], [1.4, 1.1]]) add(new THREE.BoxGeometry(0.1, 2.7, 0.1), metal, x, 2.75, z);
  const glass = add(new THREE.BoxGeometry(2.8, 2.65, 2.2), new THREE.MeshBasicMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.12, depthWrite: false }), 0, 2.75, 0);
  glass.renderOrder = 5;
  add(new THREE.BoxGeometry(2.6, 0.04, 2.0), toon(M.floor), 0, FLOOR_Y - 0.02, 0);
  // 꺼내는 칸 칸막이
  const div = add(new THREE.BoxGeometry(0.04, 0.5, 0.66), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }), CHUTE.x1, FLOOR_Y + 0.25, (CHUTE.z0 + CHUTE.z1) / 2);
  const div2 = add(new THREE.BoxGeometry(0.7, 0.5, 0.04), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }), (CHUTE.x0 + CHUTE.x1) / 2, FLOOR_Y + 0.25, CHUTE.z0);
  add(new THREE.BoxGeometry(0.66, 0.02, 0.6), toon('#1d1530'), CHUTE.cx, FLOOR_Y + 0.005, CHUTE.cz);
  // 지붕 + 간판
  add(new THREE.BoxGeometry(3.0, 0.5, 2.4), body, 0, 4.35, 0);
  const sign = add(new THREE.PlaneGeometry(2.8, 0.7), new THREE.MeshBasicMaterial({ map: makeSignTex(M.name, M.color) }), 0, 4.95, 1.0);
  add(new THREE.BoxGeometry(2.9, 0.8, 0.12), dark, 0, 4.95, 0.93);
  // 레일
  add(new THREE.BoxGeometry(2.6, 0.05, 0.05), metal, 0, TOP_Y + 0.05, -0.95); add(new THREE.BoxGeometry(2.6, 0.05, 0.05), metal, 0, TOP_Y + 0.05, 0.95);
  const bridge = add(new THREE.BoxGeometry(0.08, 0.06, 2.0), metal, 0, TOP_Y + 0.02, 0);
  // 집게
  const claw = new THREE.Group(); g.add(claw);
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1, 6), toon('#5a6a80')); g.add(cable);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.22, 14), metal); claw.add(hub);
  const prongs = [];
  for (let i = 0; i < 3; i++) {
    const piv = new THREE.Group(); piv.rotation.y = i * Math.PI * 2 / 3; claw.add(piv);
    const arm = new THREE.Group(); arm.position.set(0.12, -0.08, 0); piv.add(arm);
    const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.36, 0.06), metal); s1.position.set(0.05, -0.17, 0); s1.rotation.z = 0.35; arm.add(s1);
    const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.06), metal); s2.position.set(0.07, -0.42, 0); s2.rotation.z = -0.35; arm.add(s2);
    prongs.push(arm);
  }
  // 집게 아래 조준 표시
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.18, 24), new THREE.MeshBasicMaterial({ color: 0xff3d5a, transparent: true, opacity: 0.85, depthWrite: false }));
  marker.rotation.x = -Math.PI / 2; g.add(marker);
  const spot = new THREE.PointLight(M.glow, 0, 6); spot.position.set(0, 3.6, 0.5); g.add(spot);
  return { M, mi, g, claw, cable, bridge, prongs, marker, spot, sign, plushes: [], cx: -0.92, cz: 0.62, cy: TOP_Y - 0.25, close: 0, fails: 0 };
});

// 인형 쌓기
function restY(m, x, z, r, self) {
  let y = FLOOR_Y + r * 0.85;
  for (const q of m.plushes) {
    if (q === self || q.state !== 'rest') continue;
    const d = Math.hypot(q.x - x, q.z - z), rr = (q.r + r) * 0.8;
    if (d < rr) y = Math.max(y, q.y + Math.sqrt(rr * rr - d * d) * 0.9);
  }
  return y;
}
function pickType(M) {
  const tot = M.list.reduce((s, p) => s + RAR[p.rar].w, 0);
  let r = Math.random() * tot;
  for (let i = 0; i < M.list.length; i++) { r -= RAR[M.list[i].rar].w; if (r <= 0) return i; }
  return 0;
}
function addPlush(m, pi, x, z) {
  const r = 0.3;
  const mesh = plushMesh(m.mi, pi); mesh.scale.setScalar(0.27);
  const p = { pi, mesh, x, z, y: 0, r, ry: rand(-0.6, 0.6) + (Math.random() < 0.2 ? Math.PI : 0), tilt: rand(-0.25, 0.25), state: 'rest', vy: 0 };
  p.y = restY(m, x, z, r, p);
  m.g.add(mesh); m.plushes.push(p); return p;
}
function freeSpotIn(m, minD) {
  for (let i = 0; i < 80; i++) {
    const x = rand(-IX + 0.28, IX - 0.28), z = rand(-IZ + 0.28, IZ - 0.28);
    if (x < CHUTE.x1 + 0.32 && z > CHUTE.z0 - 0.32) continue;
    if (m.plushes.every((p) => Math.hypot(p.x - x, p.z - z) > minD)) return [x, z];
  }
  return null;
}
function fillMachine(m, n) {
  // 바닥에 한 층 고르게, 그 위에 몇 개만 살짝 얹기
  let s;
  while (m.plushes.length < n - 3 && (s = freeSpotIn(m, 0.5))) addPlush(m, pickType(m.M), s[0], s[1]);
  while (m.plushes.length < n && (s = freeSpotIn(m, 0.22))) addPlush(m, pickType(m.M), s[0], s[1]);
  // 전설은 기계마다 가끔 하나 (안쪽 깊숙이)
  if (!m.plushes.some((p) => m.M.list[p.pi].rar === 2) && Math.random() < 0.6) {
    const li = m.M.list.findIndex((p) => p.rar === 2);
    addPlush(m, li, rand(0.3, IX - 0.35), rand(-IZ + 0.3, -0.1));
  }
  settle(m, true);
}
function settle(m, instant) {
  const rest = m.plushes.filter((p) => p.state === 'rest').sort((a, b) => a.y - b.y);
  for (const p of rest) { p.state = 'tmp'; }
  for (const p of rest) { const y = restY(m, p.x, p.z, p.r, p); p.state = 'rest'; p.ty = y; if (instant) p.y = y; }
}
machines.forEach((m) => fillMachine(m, 13));

// ───────── 상태 ─────────
let sel = 0, mode = 'select', modeT = 0, timeLeft = 0, held = null, slipAt = 0, carrySlip = false;
const keys = new Set(), padDirs = new Set();
let dropReq = false;
const camPos = new THREE.Vector3(0, 4, 12), camLook = new THREE.Vector3(0, 2.5, 0);

function updateSelectUI() {
  const M = MACHINES[sel];
  $('m-name').textContent = M.name; $('m-name').style.color = M.color;
  $('m-sub').textContent = M.sub;
  const got = M.list.filter((p) => col[M.id + ':' + p.id]).length;
  $('m-prog').textContent = `도감 ${got}/${M.list.length}`;
  $('btn-play').disabled = coins < 1;
  $('btn-play').textContent = coins < 1 ? '코인이 없어요 (눈싸움에서 모으기)' : '뽑기 시작 · 1코인';
}
function setMode(m) {
  mode = m; modeT = 0;
  $('select-ui').classList.toggle('hidden', m !== 'select');
  $('play-ui').classList.toggle('hidden', m === 'select' || m === 'prize');
}
function startPlay() {
  if (coins < 1) { toast('코인이 부족해요! 운동장에서 눈싸움하면 모여요'); return; }
  coins--; saveCoins();
  const m = machines[sel]; m.won = false; m.cx = CHUTE.cx; m.cz = CHUTE.cz; m.cy = TOP_Y - 0.25; m.close = 0; held = null;
  timeLeft = 20; setMode('aim'); sfx('coin');
}
function drop() { if (mode === 'aim') { setMode('down'); sfx('drop'); } }

// ───────── 입력 ─────────
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (mode === 'select') {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') { sel = (sel + 3) % 4; updateSelectUI(); }
    if (e.code === 'ArrowRight' || e.code === 'KeyD') { sel = (sel + 1) % 4; updateSelectUI(); }
    if ((e.code === 'Enter' || e.code === 'Space') && $('dex').classList.contains('hidden') && $('prize').classList.contains('hidden')) startPlay();
  } else if (e.code === 'Space' || e.code === 'KeyJ' || e.code === 'Enter') { e.preventDefault(); drop(); }
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
$('prev').onclick = () => { sel = (sel + 3) % 4; updateSelectUI(); };
$('next').onclick = () => { sel = (sel + 1) % 4; updateSelectUI(); };
$('btn-play').onclick = startPlay;
$('btn-drop').addEventListener('pointerdown', (e) => { e.preventDefault(); drop(); });
$('btn-quit').onclick = () => { if (mode === 'aim') setMode('select'); };
document.querySelectorAll('.pad').forEach((b) => {
  const d = b.dataset.d;
  const on = (e) => { e.preventDefault(); padDirs.add(d); b.classList.add('on'); };
  const off = () => { padDirs.delete(d); b.classList.remove('on'); };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
});
$('btn-home').onclick = () => warpTo('index.html');
$('pz-again').onclick = () => { $('prize').classList.add('hidden'); setMode('select'); startPlay(); };
$('pz-close').onclick = () => { $('prize').classList.add('hidden'); setMode('select'); updateSelectUI(); };
$('btn-dex').onclick = () => openDex(sel);
$('dex-close').onclick = () => $('dex').classList.add('hidden');
function warpTo(url) { const w = $('warp'); w.className = 'warp out'; sfx('warp'); setTimeout(() => location.href = url, 520); }

// ───────── 썸네일 (도감·획득 화면) ─────────
const thumbR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
thumbR.setSize(220, 220);
const thumbS = new THREE.Scene(); thumbS.add(new THREE.HemisphereLight(0xffffff, 0x8899bb, 1.7)); const tl = new THREE.DirectionalLight(0xffffff, 1.3); tl.position.set(2, 3, 4); thumbS.add(tl);
const thumbC = new THREE.PerspectiveCamera(35, 1, 0.1, 50);
const thumbs = new Map();
function thumb(mi, pi) {
  const k = mi + ':' + pi; if (thumbs.has(k)) return thumbs.get(k);
  const m = plushMesh(mi, pi); m.rotation.y = -0.3; thumbS.add(m);
  const box = new THREE.Box3().setFromObject(m), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3()).length();
  thumbC.position.set(c.x, c.y + sz * 0.06, c.z + sz * 1.5); thumbC.lookAt(c);
  thumbR.render(thumbS, thumbC); const url = thumbR.domElement.toDataURL(); thumbS.remove(m);
  thumbs.set(k, url); return url;
}
let dexTab = 0;
function openDex(mi) {
  dexTab = mi;
  $('dex-tabs').innerHTML = MACHINES.map((M, i) => `<button data-i="${i}" class="${i === dexTab ? 'on' : ''}">${M.name}</button>`).join('');
  $('dex-tabs').querySelectorAll('button').forEach((b) => b.onclick = () => openDex(+b.dataset.i));
  const M = MACHINES[dexTab];
  $('dex-grid').innerHTML = M.list.map((p, i) => {
    const n = col[M.id + ':' + p.id] || 0;
    return `<div class="dex-card ${n ? '' : 'no'}"><span class="dc">${n ? '×' + n : ''}</span><img src="${thumb(dexTab, i)}" alt=""><div class="dn">${n ? p.name : '???'}</div><div class="dr" style="color:${RAR[p.rar].c}">${RAR[p.rar].n}</div></div>`;
  }).join('');
  const total = MACHINES.reduce((s, M2) => s + M2.list.length, 0), got = MACHINES.reduce((s, M2) => s + M2.list.filter((p) => col[M2.id + ':' + p.id]).length, 0);
  $('dex-prog').textContent = `전체 ${got} / ${total} 모음`;
  $('dex').classList.remove('hidden');
}
function showPrize(m, p) {
  const P = m.M.list[p.pi], key = m.M.id + ':' + P.id, first = !col[key];
  col[key] = (col[key] || 0) + 1; saveCol();
  $('pz-rar').textContent = RAR[P.rar].n; $('pz-rar').style.background = RAR[P.rar].c;
  $('pz-img').src = thumb(m.mi, p.pi); $('pz-name').textContent = P.name;
  $('pz-desc').textContent = (first ? '새로운 인형! ' : '') + P.desc;
  $('pz-again').disabled = coins < 1;
  $('toast').classList.add('hidden');
  $('prize').classList.remove('hidden'); setMode('prize');
  sfx(P.rar === 2 ? 'legend' : 'win');
}

// ───────── 소리 ─────────
let actx = null;
function sfx(k) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const notes = { coin: [[988, 0.06], [1319, 0.12]], drop: [[440, 0.12]], grab: [[300, 0.08]], fail: [[392, 0.15], [330, 0.25]], win: [[523, 0.1], [659, 0.1], [784, 0.2]], legend: [[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.35]], warp: [[300, 0.06], [600, 0.06], [1200, 0.15]], move: [[180, 0.03]] }[k];
    let t = actx.currentTime;
    for (const [f, d] of notes) {
      const o = actx.createOscillator(), g = actx.createGain(); o.type = 'triangle'; o.frequency.value = f;
      o.connect(g); g.connect(actx.destination); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.start(t); o.stop(t + d + 0.02); t += d * 0.8;
    }
  } catch (e) {}
}

// ───────── 집게 로직 ─────────
function surfaceAt(m, x, z, skip) {
  let y = FLOOR_Y;
  for (const p of m.plushes) { if (p === skip || p.state !== 'rest') continue; const d = Math.hypot(p.x - x, p.z - z); if (d < p.r * 0.95) y = Math.max(y, p.y + Math.sqrt(p.r * p.r - d * d) * 0.95); }
  return y;
}
function tryGrab(m) {
  let best = null, bd = 1e9;
  const tip = m.cy - 0.62;
  for (const p of m.plushes) {
    if (p.state !== 'rest') continue;
    const d = Math.hypot(p.x - m.cx, p.z - m.cz);
    if (d < 0.42 && p.y + p.r > tip - 0.15 && d < bd) { bd = d; best = p; }
  }
  if (!best) return null;
  const P = m.M.list[best.pi];
  const chance = clamp((0.88 - bd * 1.9) * RAR[P.rar].grab + m.fails * 0.06, 0.05, 0.92);
  return Math.random() < chance ? best : null;
}
function stepClaw(m, dt) {
  modeT += dt;
  const sp = 1.15;
  if (mode === 'aim') {
    timeLeft -= dt;
    const tEl = $('timer'); tEl.textContent = Math.max(0, Math.ceil(timeLeft)); tEl.classList.toggle('warn', timeLeft < 5);
    let dx = 0, dz = 0;
    if (keys.has('ArrowLeft') || keys.has('KeyA') || padDirs.has('left')) dx--;
    if (keys.has('ArrowRight') || keys.has('KeyD') || padDirs.has('right')) dx++;
    if (keys.has('ArrowUp') || keys.has('KeyW') || padDirs.has('up')) dz--;
    if (keys.has('ArrowDown') || keys.has('KeyS') || padDirs.has('down')) dz++;
    m.cx = clamp(m.cx + dx * sp * dt, -IX + 0.2, IX - 0.2); m.cz = clamp(m.cz + dz * sp * dt, -IZ + 0.2, IZ - 0.2);
    if (timeLeft <= 0) drop();
  } else if (mode === 'down') {
    const target = Math.max(surfaceAt(m, m.cx, m.cz) + 0.45, FLOOR_Y + 0.62);
    m.cy -= 1.5 * dt;
    if (m.cy <= target) { m.cy = target; setMode('close'); }
  } else if (mode === 'close') {
    m.close = Math.min(1, modeT / 0.5);
    if (modeT >= 0.6) {
      held = tryGrab(m);
      if (held) { held.state = 'held'; settle(m); sfx('grab'); slipAt = TOP_Y - rand(0.3, 1.2); carrySlip = false; }
      setMode('up');
    }
  } else if (mode === 'up') {
    m.cy = Math.min(TOP_Y - 0.25, m.cy + 1.2 * dt);
    if (held && m.cy >= slipAt && !held.slipChecked) {
      held.slipChecked = true;
      const P = m.M.list[held.pi], keep = P.rar === 2 ? 0.5 : P.rar === 1 ? 0.64 : 0.76;
      if (Math.random() > keep + m.fails * 0.03) { releaseHeld(m); sfx('fail'); }
    }
    if (m.cy >= TOP_Y - 0.25) setMode('carry');
  } else if (mode === 'carry') {
    const dx = CHUTE.cx - m.cx, dz = CHUTE.cz - m.cz, d = Math.hypot(dx, dz);
    const st = Math.min(d, 1.0 * dt);
    if (d > 0.001) { m.cx += dx / d * st; m.cz += dz / d * st; }
    if (held && !carrySlip && d < 0.9) { carrySlip = true; if (Math.random() < 0.08) { releaseHeld(m); sfx('fail'); } }
    if (d < 0.01) setMode('open');
  } else if (mode === 'open') {
    m.close = Math.max(0, 1 - modeT / 0.35);
    if (held) releaseHeld(m);
    // 떨어지는 인형이 없으면 결과 확인 (획득이면 showPrize가 이미 화면을 바꿈)
    if (modeT > 0.5 && !m.plushes.some((p) => p.state === 'fall')) {
      if (!m.won) { m.fails++; toast(m.fails >= 3 ? '아깝다! 기계가 조금 느슨해졌어' : '아깝다!'); setMode('select'); updateSelectUI(); }
    }
  }
}
function releaseHeld(m) {
  const p = held; held = null; if (!p) return;
  p.state = 'fall'; p.vy = 0; p.slipChecked = false;
}
function stepPlushes(m, dt) {
  for (const p of m.plushes) {
    if (p.state === 'held') {
      p.x = m.cx; p.z = m.cz; p.y = m.cy - 0.62 - p.r * 0.5;
    } else if (p.state === 'fall') {
      p.vy -= 9 * dt; p.y += p.vy * dt;
      const inChute = p.x < CHUTE.x1 && p.z > CHUTE.z0;
      if (inChute) {
        if (p.y < FLOOR_Y - 0.6) {
          m.g.remove(p.mesh); m.plushes.splice(m.plushes.indexOf(p), 1);
          m.fails = 0; m.won = true; showPrize(m, p);
          if (m.plushes.length < 9) fillMachine(m, 13);
          return;
        }
      } else {
        const ground = restY(m, p.x, p.z, p.r, p);
        if (p.y <= ground) { p.y = ground; p.state = 'rest'; p.ry += rand(-1, 1); p.tilt = rand(-0.4, 0.4); }
      }
    } else if (p.ty !== undefined) {
      p.y = lerp(p.y, p.ty, Math.min(1, dt * 6));
    }
    p.mesh.position.set(p.x, p.y - p.r * 0.85, p.z);
    p.mesh.rotation.set(p.state === 'held' ? 0.1 : p.tilt * 0.5, p.ry, p.state === 'held' ? 0 : p.tilt);
  }
}

// ───────── 루프 ─────────
function resize() { renderer.setSize(innerWidth, innerHeight, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
updateSelectUI();
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; const t = now / 1000;
  const m = machines[sel];
  if (mode !== 'select' && mode !== 'prize') stepClaw(m, dt);
  for (const mm of machines) {
    stepPlushes(mm, dt);
    const active = mm === m && mode !== 'select';
    const cx = active ? mm.cx : CHUTE.cx, cz = active ? mm.cz : CHUTE.cz, cy = active ? mm.cy : TOP_Y - 0.25, cl = active ? mm.close : 0;
    mm.claw.position.set(cx, cy, cz);
    mm.bridge.position.x = cx;
    mm.cable.position.set(cx, (cy + TOP_Y) / 2 + 0.05, cz); mm.cable.scale.y = Math.max(0.01, TOP_Y - cy + 0.1);
    mm.prongs.forEach((a) => a.rotation.z = lerp(0.35, -0.25, cl));
    mm.marker.visible = active && (mode === 'aim' || mode === 'down');
    mm.marker.position.set(cx, surfaceAt(mm, cx, cz) + 0.03, cz);
    mm.spot.intensity = lerp(mm.spot.intensity, mm === m ? 3 : 0.6, dt * 4);
    mm.sign.position.y = 4.95 + (mm === m && mode === 'select' ? Math.sin(t * 4) * 0.04 : 0);
  }
  legendMat.emissive.setHSL((t * 0.15) % 1, 0.8, 0.12 + 0.06 * Math.sin(t * 5));
  // 카메라
  const mx = m.g.position.x;
  if (mode === 'select' || mode === 'prize') { camPos.set(mx * 0.75, 4.2, 9.5); camLook.set(mx * 0.9, 2.6, 0); }
  else { const far = innerWidth / innerHeight < 1 ? 2.2 : 0; camPos.set(mx + 0.15, 4.6 + far * 0.3, 5.9 + far); camLook.set(mx, 2.55, -0.1); }
  camera.position.lerp(camPos, Math.min(1, dt * 4));
  if (!camera.userData.look) camera.userData.look = camLook.clone();
  camera.userData.look.lerp(camLook, Math.min(1, dt * 4)); camera.lookAt(camera.userData.look);
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
setTimeout(() => $('warp').className = 'warp', 700);
window.__claw = { machines, setMode, get mode() { return mode; }, startPlay, drop, stepClaw, loop };
