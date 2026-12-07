// 운동장 눈싸움 3D 렌더러 (Three.js). 게임 계산은 game.js의 2D 좌표(px) 그대로, 1유닛 = 20px.
import * as THREE from './vendor/three.module.min.js';

const SC = 1 / 20;
const W = 1280, H = 720, TOP = 96, LEFT = 30, RIGHT = W - 30, BOTTOM = H - 26;
const COLORS = ['#ff5a5f', '#3d8be0', '#3cc46b', '#ffb51e', '#a66bf0', '#ff7fc0'];
const TEAM_COLORS = ['#ff5a5f', '#3d8be0'];
const CX = (LEFT + RIGHT) / 2 * SC, CZ = (TOP + BOTTOM) / 2 * SC;

function tryInit() {
  if (new URLSearchParams(location.search).has('2d')) throw new Error('2d requested');
  const test = document.createElement('canvas');
  const gl = test.getContext('webgl2') || test.getContext('webgl');
  if (!gl) throw new Error('no webgl');

  const dpr = window.devicePixelRatio || 1;
  const renderer = new THREE.WebGLRenderer({ antialias: dpr <= 1, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(dpr, 1.25)); // 크롬북 보호
  renderer.domElement.id = 'game3d';
  document.body.insertBefore(renderer.domElement, document.body.firstChild);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#bcd9f2');
  scene.fog = new THREE.Fog('#d7e8f7', 45, 110);
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 200);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x9fb6cf, 1.6));
  const sun = new THREE.DirectionalLight(0xfff4e0, 1.6);
  sun.position.set(-20, 40, 25); scene.add(sun);

  const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
  const box = (w, h, d, mat) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);

  // ── 바닥 ──
  const gc = document.createElement('canvas'); gc.width = 1024; gc.height = 576;
  const g = gc.getContext('2d');
  g.fillStyle = '#eef5fc'; g.fillRect(0, 0, 1024, 576);
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.9)' : 'rgba(170,195,225,.35)';
    g.beginPath(); g.arc(Math.random() * 1024, Math.random() * 576, 0.8 + Math.random() * 2, 0, 7); g.fill();
  }
  const kx = 1024 / W, ky = 576 / H;
  g.strokeStyle = 'rgba(140,170,205,.55)'; g.lineWidth = 4; g.setLineDash([16, 12]);
  g.beginPath(); g.ellipse(W / 2 * kx, (TOP + BOTTOM) / 2 * ky, 470 * kx, 230 * ky, 0, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(W / 2 * kx, (TOP + 10) * ky); g.lineTo(W / 2 * kx, (BOTTOM - 10) * ky); g.stroke();
  const gtex = new THREE.CanvasTexture(gc); gtex.colorSpace = THREE.SRGBColorSpace; gtex.anisotropy = 4;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(W * SC, H * SC), new THREE.MeshLambertMaterial({ map: gtex }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(W / 2 * SC, 0, H / 2 * SC); scene.add(ground);
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), lam('#e6f0fa'));
  outer.rotation.x = -Math.PI / 2; outer.position.set(CX, -0.02, CZ); scene.add(outer);

  // ── 눈벽 ──
  const snowMat = lam('#ffffff'), snowShade = lam('#d4e4f4');
  const layoutGroups = window.LAYOUTS.map((L) => {
  const grp = new THREE.Group(); scene.add(grp);
  for (const w of L.walls) {
    const ww = w.w * SC, dd = w.h * SC, x = (w.x + w.w / 2) * SC, z = (w.y + w.h / 2) * SC;
    const b = box(ww, 1.5, dd, snowMat); b.position.set(x, 0.75, z); grp.add(b);
    const base = box(ww + 0.12, 0.35, dd + 0.12, snowShade); base.position.set(x, 0.17, z); grp.add(base);
    // 눈덩이 블록 줄무늬
    const n = Math.max(2, Math.round(Math.max(ww, dd) / 1.3));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - 0.5;
      const cap = box(ww > dd ? ww / n - 0.08 : ww + 0.1, 0.22, ww > dd ? dd + 0.1 : dd / n - 0.08, snowMat);
      cap.position.set(x + (ww > dd ? t * ww : 0), 1.6, z + (ww > dd ? 0 : t * dd)); grp.add(cap);
    }
  }
  grp.visible = false; return grp;
  });
  let curLy = -1;

  // ── 둘레 눈둑 ──
  const bank = (x, z, w, d) => { const b = box(w, 1.1, d, snowMat); b.position.set(x, 0.55, z); scene.add(b); };
  bank(LEFT * SC - 0.6, CZ, 1.2, (BOTTOM - TOP) * SC + 2.4);
  bank(RIGHT * SC + 0.6, CZ, 1.2, (BOTTOM - TOP) * SC + 2.4);
  bank(CX, BOTTOM * SC + 0.6, (RIGHT - LEFT) * SC + 2.4, 1.2);

  // ── 학교 건물 ──
  const fc = document.createElement('canvas'); fc.width = 1024; fc.height = 192;
  const f = fc.getContext('2d');
  f.fillStyle = '#c98b5e'; f.fillRect(0, 0, 1024, 192);
  for (let row = 0; row < 2; row++) for (let x = 14; x < 1010; x += 50) {
    if (row === 1 && x > 470 && x < 540) continue;
    f.fillStyle = '#ffe9a8'; f.fillRect(x, 22 + row * 86, 34, 50);
    f.strokeStyle = '#7b4e2f'; f.lineWidth = 4; f.strokeRect(x, 22 + row * 86, 34, 50);
    f.beginPath(); f.moveTo(x + 17, 22 + row * 86); f.lineTo(x + 17, 72 + row * 86); f.lineWidth = 2; f.stroke();
  }
  f.fillStyle = '#7b4e2f'; f.fillRect(482, 112, 60, 80); // 현관
  f.fillStyle = '#fff'; f.beginPath(); f.arc(512, 60, 26, 0, 7); f.fill();
  f.strokeStyle = '#24354a'; f.lineWidth = 5; f.stroke();
  f.beginPath(); f.moveTo(512, 60); f.lineTo(512, 42); f.moveTo(512, 60); f.lineTo(524, 66); f.stroke();
  const ftex = new THREE.CanvasTexture(fc); ftex.colorSpace = THREE.SRGBColorSpace;
  const bw = W * SC + 6, bh = 9, bd = 6;
  const wallMat = lam('#c98b5e');
  const school = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), [wallMat, wallMat, snowMat, wallMat, new THREE.MeshLambertMaterial({ map: ftex }), wallMat]);
  school.position.set(CX, bh / 2, TOP * SC - 1.6 - bd / 2); scene.add(school);
  const roof = box(bw + 0.6, 0.6, bd + 0.6, snowMat); roof.position.set(CX, bh + 0.3, school.position.z); scene.add(roof);

  // ── 나무 ──
  const trunkMat = lam('#7b4e2f'), leafMat = lam('#2f7d5b');
  const addTree = (x, z, s) => {
    const tr = box(0.5 * s, 1.4 * s, 0.5 * s, trunkMat); tr.position.set(x, 0.7 * s, z); scene.add(tr);
    for (let i = 0; i < 3; i++) {
      const c = new THREE.Mesh(new THREE.ConeGeometry((1.7 - i * 0.4) * s, 1.8 * s, 6), i === 2 ? snowMat : leafMat);
      c.position.set(x, (1.9 + i * 1.0) * s, z); scene.add(c);
    }
  };
  for (let i = 0; i < 9; i++) addTree(-3 - Math.random() * 6, 6 + i * 4 + Math.random() * 2, 0.9 + Math.random() * 0.5);
  for (let i = 0; i < 9; i++) addTree(W * SC + 3 + Math.random() * 6, 6 + i * 4 + Math.random() * 2, 0.9 + Math.random() * 0.5);
  for (let i = 0; i < 12; i++) addTree(2 + i * 5.5 + Math.random() * 2, H * SC + 3 + Math.random() * 5, 0.9 + Math.random() * 0.5);

  // ── 내리는 눈 ──
  const NF = 700, fpos = new Float32Array(NF * 3);
  for (let i = 0; i < NF; i++) { fpos[i * 3] = Math.random() * 90 - 13; fpos[i * 3 + 1] = Math.random() * 25; fpos[i * 3 + 2] = Math.random() * 60 - 10; }
  const fgeo = new THREE.BufferGeometry(); fgeo.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
  const flakes = new THREE.Points(fgeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.12 }));
  scene.add(flakes);

  // ── 캐릭터 ──
  const skinMat = lam('#ffd9b5'), pantsMat = lam('#3a4a63'), eyeMat = lam('#24354a'), shadowMat = new THREE.MeshBasicMaterial({ color: 0x3c5a78, transparent: true, opacity: 0.25, depthWrite: false });
  const shadowGeo = new THREE.CircleGeometry(0.75, 16);
  const actors = new Map();
  const colOf = (p) => (p.tm >= 0 ? TEAM_COLORS[p.tm] : COLORS[p.c]);
  const shieldGeo = new THREE.SphereGeometry(1.35, 16, 12);
  const starGeo = new THREE.OctahedronGeometry(0.16, 0), starMat = lam('#ffd34d');
  // ── 캐릭터: 둥글둥글한 눈싸움 꼬마 (툰 셰이딩 + 외곽선) ──
  const grad = new THREE.DataTexture(new Uint8Array([110, 190, 255]), 3, 1, THREE.RedFormat);
  grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
  const toonCache = new Map();
  const toon = (c) => { const k = c && c.isColor ? '#' + c.getHexString() : String(c); if (!toonCache.has(k)) toonCache.set(k, new THREE.MeshToonMaterial({ color: c, gradientMap: grad })); return toonCache.get(k); };
  const inkMat = new THREE.MeshBasicMaterial({ color: 0x24354a, side: THREE.BackSide });
  const G = {
    head: new THREE.SphereGeometry(0.5, 20, 16),
    body: new THREE.CapsuleGeometry(0.44, 0.42, 6, 16),
    quilt: new THREE.TorusGeometry(0.45, 0.045, 6, 24),
    leg: new THREE.CapsuleGeometry(0.16, 0.3, 4, 10),
    boot: new THREE.SphereGeometry(0.2, 12, 10),
    arm: new THREE.CapsuleGeometry(0.13, 0.38, 4, 10),
    mitt: new THREE.SphereGeometry(0.16, 12, 10),
    hat: new THREE.SphereGeometry(0.53, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    cuff: new THREE.TorusGeometry(0.5, 0.09, 8, 24),
    pom: new THREE.SphereGeometry(0.15, 12, 10),
    scarf: new THREE.TorusGeometry(0.3, 0.11, 8, 20),
    tail: new THREE.CapsuleGeometry(0.09, 0.32, 4, 8),
    eye: new THREE.SphereGeometry(0.075, 10, 8),
    shine: new THREE.SphereGeometry(0.025, 6, 6),
    cheek: new THREE.SphereGeometry(0.07, 10, 8),
    smile: new THREE.TorusGeometry(0.07, 0.018, 6, 12, Math.PI),
  };
  const ACCENT = { '#ff5a5f': '#ffd34d', '#3d8be0': '#ffd34d', '#3cc46b': '#ff5a5f', '#ffb51e': '#3d8be0', '#a66bf0': '#ffd34d', '#ff7fc0': '#3d8be0' };
  const creamM = toon('#fff6e8'), skinM = toon('#ffd9b5'), pantsM = toon('#34445e'), bootM = toon('#6b4430');
  const eyeM = new THREE.MeshBasicMaterial({ color: 0x24354a }), whiteM = new THREE.MeshBasicMaterial({ color: 0xffffff }), cheekM = new THREE.MeshBasicMaterial({ color: 0xff9aa2 });
  // 메쉬 + 외곽선(뒤집은 껍데기)
  function part(geo, mat, parent, ink = 0.045) {
    const m = new THREE.Mesh(geo, mat); parent.add(m);
    if (ink) { const o = new THREE.Mesh(geo, inkMat); o.scale.setScalar(1 + ink / 0.4); m.add(o); }
    return m;
  }
  function makeActor(p) {
    const hex = colOf(p);
    const coat = toon(hex), coatDark = toon(new THREE.Color(hex).multiplyScalar(0.8)), hatM = toon(new THREE.Color(hex).lerp(new THREE.Color('#ffffff'), 0.2));
    const acc = toon(ACCENT[hex] || '#ffd34d');
    const root = new THREE.Group(), model = new THREE.Group(), rig = new THREE.Group();
    root.add(model); model.add(rig);
    // 다리 + 장화
    const legL = new THREE.Group(), legR = new THREE.Group();
    for (const [lg, sx] of [[legL, -1], [legR, 1]]) {
      lg.position.set(0.19 * sx, 0.72, 0);
      const l = part(G.leg, pantsM, lg); l.position.y = -0.26;
      const bt = part(G.boot, bootM, lg); bt.position.set(0, -0.56, 0.06); bt.scale.set(1, 0.72, 1.3);
      rig.add(lg);
    }
    // 몸통 (패딩)
    const torso = new THREE.Group(); torso.position.y = 1.18; rig.add(torso);
    const bd = part(G.body, coat, torso); bd.scale.set(1, 1, 0.88);
    for (const y of [-0.2, 0.12]) { const q = new THREE.Mesh(G.quilt, coatDark); q.rotation.x = Math.PI / 2; q.position.y = y; q.scale.set(1.02, 0.9, 1); torso.add(q); }
    const zip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.7, 0.04), creamM); zip.position.set(0, 0, 0.4); torso.add(zip);
    // 목도리
    const scarf = part(G.scarf, acc, torso, 0.03); scarf.rotation.x = Math.PI / 2; scarf.position.y = 0.5;
    const tail = new THREE.Group(); tail.position.set(0.16, 0.45, 0.24); torso.add(tail);
    const tl = part(G.tail, acc, tail, 0.03); tl.position.y = -0.22;
    // 팔 + 벙어리장갑
    const armL = new THREE.Group(), armR = new THREE.Group();
    for (const [am, sx] of [[armL, -1], [armR, 1]]) {
      am.position.set(0.47 * sx, 1.52, 0);
      const ar = part(G.arm, coat, am); ar.position.y = -0.25;
      const mt = part(G.mitt, acc, am); mt.position.y = -0.55;
      rig.add(am);
    }
    const ball = part(G.pom, snowMat, armR, 0.03); ball.position.set(0, -0.72, 0.06); ball.scale.setScalar(1.4);
    // 머리
    const head = new THREE.Group(); head.position.y = 2.08; rig.add(head);
    part(G.head, skinM, head);
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(G.eye, eyeM); e.position.set(0.17 * sx, 0.02, 0.45); e.scale.set(0.9, 1.25, 0.6); head.add(e);
      const sh = new THREE.Mesh(G.shine, whiteM); sh.position.set(0.17 * sx + 0.025, 0.06, 0.5); head.add(sh);
      const ck = new THREE.Mesh(G.cheek, cheekM); ck.position.set(0.3 * sx, -0.12, 0.38); ck.scale.set(1.2, 0.7, 0.4); head.add(ck);
    }
    const sm = new THREE.Mesh(G.smile, eyeM); sm.position.set(0, -0.13, 0.47); sm.rotation.z = Math.PI; head.add(sm);
    // 비니
    const hat = part(G.hat, hatM, head); hat.position.y = 0.06; hat.scale.set(1, 1.05, 1);
    const cuff = part(G.cuff, creamM, head, 0.03); cuff.rotation.x = Math.PI / 2; cuff.position.y = 0.08;
    const pom = part(G.pom, creamM, head, 0.03); pom.position.y = 0.66;
    model.add(rig);
    const shadow = new THREE.Mesh(shadowGeo, shadowMat); shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02; root.add(shadow);
    // 이름표
    const lc = document.createElement('canvas'); lc.width = 256; lc.height = 96;
    const ltex = new THREE.CanvasTexture(lc); ltex.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: ltex, depthTest: false, transparent: true }));
    label.scale.set(2.4, 0.9, 1); label.position.y = 3.25; label.renderOrder = 10; root.add(label);
    const shield = new THREE.Mesh(shieldGeo, new THREE.MeshLambertMaterial({ color: 0x3cc46b, transparent: true, opacity: 0.28, depthWrite: false }));
    shield.position.y = 1.25; shield.scale.setScalar(1.08); shield.visible = false; root.add(shield);
    const stars = new THREE.Group(); for (let i = 0; i < 3; i++) { const st = new THREE.Mesh(starGeo, starMat); stars.add(st); } stars.position.y = 2.95; stars.visible = false; root.add(stars);
    scene.add(root);
    return { shield, stars, root, model, rig, torso, tail, legL, legR, armL, armR, head, pom, ball, label, lc, ltex, key: '', phase: 0, px: p.x, py: p.y, throwT: 0, fall: 0, c: colOf(p), hp: p.hp, hitT: 0, lean: 0, side: 0, lastA: p.a };
  }
  function drawLabel(a, p, isMe) {
    const key = p.n + '|' + p.hp + '|' + p.al + '|' + isMe;
    if (key === a.key) return; a.key = key;
    const g = a.lc.getContext('2d'); g.clearRect(0, 0, 256, 96);
    g.font = '40px Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 8; g.strokeStyle = '#ffffff'; g.strokeText(p.n, 128, 32);
    g.fillStyle = isMe ? '#3d8be0' : '#24354a'; g.fillText(p.n, 128, 32);
    if (p.al) for (let i = 0; i < 3; i++) {
      g.fillStyle = i < p.hp ? '#ff5a5f' : 'rgba(36,53,74,.25)';
      g.beginPath(); g.arc(98 + i * 30, 74, 11, 0, 7); g.fill();
      g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.stroke();
    }
    a.ltex.needsUpdate = true;
  }

  // ── 눈덩이 / 파티클 ──
  const ballGeo = new THREE.IcosahedronGeometry(0.34, 1);
  const balls = [];
  const ballShadowGeo = new THREE.CircleGeometry(0.3, 12);
  function getBall(i) {
    while (balls.length <= i) {
      const m = new THREE.Mesh(ballGeo, snowMat);
      const s = new THREE.Mesh(ballShadowGeo, shadowMat); s.rotation.x = -Math.PI / 2;
      scene.add(m, s); balls.push({ m, s });
    }
    return balls[i];
  }
  const partGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
  const parts = [];
  for (let i = 0; i < 160; i++) { const m = new THREE.Mesh(partGeo, snowMat); m.visible = false; scene.add(m); parts.push({ m, life: 0, vx: 0, vy: 0, vz: 0 }); }
  let pi = 0;
  function burst(x, y, n, sp, h = 1.4) {
    for (let i = 0; i < n; i++) {
      const p = parts[pi++ % parts.length], a = Math.random() * Math.PI * 2, s = (0.3 + Math.random() * 0.7) * sp * SC;
      p.m.position.set(x * SC, h, y * SC); p.vx = Math.cos(a) * s; p.vz = Math.sin(a) * s; p.vy = 2 + Math.random() * 4;
      p.life = 0.5 + Math.random() * 0.4; p.m.visible = true; p.m.scale.setScalar(0.6 + Math.random() * 0.8);
    }
  }

  // ── 1인칭 손 ──
  const fpHand = new THREE.Group();
  const fpArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.32, 4, 10), new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: grad })); fpArm.rotation.x = Math.PI / 2; fpArm.position.set(0, -0.03, 0.14);
  const fpMitt = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), new THREE.MeshToonMaterial({ color: 0xffd34d, gradientMap: grad })); fpMitt.position.set(0, -0.02, -0.06);
  const fpBall = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 1), snowMat); fpBall.position.set(0, 0.04, -0.1);
  fpHand.add(fpArm, fpMitt, fpBall); camera.add(fpHand); scene.add(camera);
  fpHand.position.set(0.34, -0.3, -0.75);
  let fpColor = -1, fpThrow = 0;

  // ── 왕관 ──
  const crown = new THREE.Group();
  const gold = lam('#ffc42e');
  const cb = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 10, 1, true), gold); cb.material.side = THREE.DoubleSide; crown.add(cb);
  for (let i = 0; i < 5; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.32, 5), gold); const an = i / 5 * Math.PI * 2; sp.position.set(Math.cos(an) * 0.38, 0.3, Math.sin(an) * 0.38); crown.add(sp); }
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), lam('#ff5a5f')); gem.position.set(0, 0, 0.43); crown.add(gem);
  crown.scale.setScalar(1.3); crown.visible = false; scene.add(crown);
  // ── 아이템 ──
  const itemMeshes = new Map();
  function makeItem(k) {
    const d = window.ITEMS[k];
    const grp = new THREE.Group();
    const bx = new THREE.Group();
    const cube = box(0.8, 0.8, 0.8, lam(d.c)); bx.add(cube);
    const rib1 = box(0.84, 0.84, 0.16, lam('#ffffff')), rib2 = box(0.16, 0.84, 0.84, lam('#ffffff')); bx.add(rib1, rib2);
    grp.add(bx); grp.userData.box = bx;
    const c = document.createElement('canvas'); c.width = 192; c.height = 64;
    const g2 = c.getContext('2d'); g2.font = '40px Jua, sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle';
    g2.lineWidth = 8; g2.strokeStyle = '#fff'; g2.strokeText(d.n, 96, 34); g2.fillStyle = d.c; g2.fillText(d.n, 96, 34);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, depthTest: false, transparent: true })); sp.scale.set(1.8, 0.6, 1); sp.position.y = 1.75; sp.renderOrder = 9;
    grp.add(sp);
    const sh = new THREE.Mesh(shadowGeo, shadowMat); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.02; sh.scale.setScalar(0.6); grp.add(sh);
    scene.add(grp); return grp;
  }
  // ── 눈보라 벽 ──
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xb8d0ee, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 7, 48, 1, true), ringMat); ring.position.y = 3.5; ring.visible = false;
  const ringWrap = new THREE.Group(); ringWrap.add(ring); scene.add(ringWrap);
  const ringLine = new THREE.Mesh(new THREE.RingGeometry(0.975, 1, 72), new THREE.MeshBasicMaterial({ color: 0xff5a5f, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide }));
  ringLine.rotation.x = -Math.PI / 2; ringLine.position.y = 0.06; ringWrap.add(ringLine);
  ring.position.y = 3.5;

  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%';
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize();

  let orbit = 0;
  function render(v, dt, t, o) {
    const seen = new Set();
    let mine = null, crownHeld = false;
    const ly = v && v.ly !== undefined ? v.ly : 0;
    if (ly !== curLy) { if (curLy >= 0) layoutGroups[curLy].visible = false; layoutGroups[ly].visible = true; curLy = ly; }
    if (v && v.ph !== 'lobby') {
      for (const p of v.pl) {
        if (p.x < 0) continue;
        seen.add(p.i);
        let a = actors.get(p.i);
        if (!a || a.c !== colOf(p)) { if (a) scene.remove(a.root); a = makeActor(p); actors.set(p.i, a); }
        const isMe = p.i === o.meId;
        if (isMe) mine = p;
        drawLabel(a, p, isMe);
        a.root.position.set(p.x * SC, 0, p.y * SC);
        const mvx = p.x - a.px, mvy = p.y - a.py;
        const sp = Math.hypot(mvx, mvy) / Math.max(dt, 1e-3);
        a.px = p.x; a.py = p.y;
        const moving = sp > 40 && p.al;
        a.phase += dt * (moving ? 12 : 0); if (!moving) a.phase *= 0.85;
        const sw = Math.sin(a.phase) * (moving ? 0.75 : 0);
        // 다리·팔 흔들기 (팔은 살짝 벌린 채로)
        a.legL.rotation.x = sw; a.legR.rotation.x = -sw;
        a.armL.rotation.x = -sw * 0.8; a.armL.rotation.z = -0.28;
        a.throwT = Math.max(0, a.throwT - dt);
        if (a.throwT > 0) { const k = 1 - a.throwT / 0.3; a.armR.rotation.x = k < 0.35 ? lerp(0, 0.9, k / 0.35) : lerp(0.9, -2.3, Math.min(1, (k - 0.35) / 0.3)); a.armR.rotation.z = 0.15; }
        else { a.armR.rotation.x = sw * 0.8 - 0.35; a.armR.rotation.z = 0.28; }
        a.ball.visible = p.am > 0 && (a.throwT <= 0 || a.throwT > 0.18);
        // 몸 기울기: 움직이는 방향으로 앞/옆
        const fa = Math.atan2(Math.cos(p.a), Math.sin(p.a));
        let fwd = 0, side = 0;
        if (moving) { const mx = mvx / (sp * dt), my = mvy / (sp * dt); fwd = mx * Math.cos(p.a) + my * Math.sin(p.a); side = -mx * Math.sin(p.a) + my * Math.cos(p.a); }
        const dashLean = p.ds ? 0.45 : 0;
        a.lean = lerp(a.lean, fwd * 0.16 + dashLean, Math.min(1, dt * 10));
        a.side = lerp(a.side, side * 0.12, Math.min(1, dt * 10));
        a.rig.rotation.x = a.lean; a.rig.rotation.z = -a.side;
        // 통통 튀기 + 숨쉬기
        const bob = moving ? Math.abs(Math.sin(a.phase)) * 0.09 : 0;
        const breathe = 1 + Math.sin(t * 2.4 + p.x) * 0.018;
        // 맞으면 찌그러졌다 돌아오기
        if (p.hp < a.hp) a.hitT = 0.3;
        a.hp = p.hp;
        a.hitT = Math.max(0, a.hitT - dt);
        const sq = a.hitT > 0 ? Math.sin(a.hitT / 0.3 * Math.PI) * 0.22 : 0;
        a.rig.scale.set(1 + sq * 0.6, breathe - sq, 1 + sq * 0.6);
        a.rig.position.y = bob;
        // 머리 살짝 흔들기 (기절이면 크게)
        a.head.rotation.z = p.st ? Math.sin(t * 10) * 0.25 : Math.sin(a.phase * 0.5) * (moving ? 0.06 : 0);
        a.pom.position.x = -a.side * 0.4; a.pom.position.z = -a.lean * 0.5 - bob * 0.5;
        // 목도리 꼬리 펄럭
        const turn = Math.atan2(Math.sin(p.a - a.lastA), Math.cos(p.a - a.lastA)); a.lastA = p.a;
        a.tail.rotation.x = -0.25 - Math.min(1, sp / 400) * 0.9 + Math.sin(t * 9) * (moving ? 0.15 : 0.03);
        a.tail.rotation.z = clampN(turn * 6, -0.6, 0.6);
        a.model.rotation.y = fa;
        a.fall = lerp(a.fall, p.al ? 0 : 1, Math.min(1, dt * 8));
        a.model.rotation.x = -a.fall * Math.PI / 2; a.model.position.y = a.fall * 0.45;
        a.label.visible = !(isMe && o.fp) && (p.al || a.fall < 0.9);
        a.model.visible = !(isMe && o.fp && p.al);
        a.shield.visible = !!p.sh && p.al && !(isMe && o.fp);
        a.stars.visible = !!p.st && p.al;
        if (a.stars.visible) a.stars.children.forEach((st, k) => { const an = t * 6 + k * 2.1; st.position.set(Math.cos(an) * 0.6, Math.sin(an * 2) * 0.1, Math.sin(an) * 0.6); });
        const hasCrown = v.cr && v.cr.h === p.i;
        if (hasCrown) { crown.position.set(p.x * SC, (isMe && o.fp) ? -10 : 2.75 + 0.1 * Math.sin(t * 4), p.y * SC); crown.rotation.y = t; crownHeld = true; }
      }
    }
    for (const [id, a] of actors) if (!seen.has(id)) { scene.remove(a.root); actors.delete(id); }
    // 왕관
    const showGame = v && v.ph !== 'lobby';
    if (showGame && v.cr && !v.cr.h) { crown.position.set(v.cr.x * SC, 0.9 + 0.2 * Math.sin(t * 3), v.cr.y * SC); crown.rotation.y = t; crown.visible = true; }
    else crown.visible = !!(showGame && v.cr && crownHeld);
    // 아이템
    const its = showGame ? (v.it || []) : [];
    const seenIt = new Set();
    for (const it of its) {
      seenIt.add(it.i);
      let m = itemMeshes.get(it.i);
      if (!m) { m = makeItem(it.k); itemMeshes.set(it.i, m); }
      m.position.set(it.x * SC, 0, it.y * SC);
      m.userData.box.rotation.y = t * 1.5; m.userData.box.position.y = 0.8 + 0.15 * Math.sin(t * 3 + it.i);
    }
    for (const [id, m] of itemMeshes) if (!seenIt.has(id)) { scene.remove(m); itemMeshes.delete(id); }
    // 눈보라 자기장
    if (showGame && v.rg && v.rg.r < 740) {
      ring.visible = true; ringWrap.position.set(v.rg.x * SC, 0, v.rg.y * SC); ringWrap.scale.set(v.rg.r * SC, 1, v.rg.r * SC);
      ringMat.opacity = 0.42 + 0.1 * Math.sin(t * 4);
    } else ring.visible = false;
    ringLine.visible = ring.visible;

    // 눈덩이
    const bl = v && v.ph !== 'lobby' ? v.bl : [];
    for (let i = 0; i < balls.length || i < bl.length; i++) {
      const b = getBall(i), d = bl[i];
      b.m.visible = b.s.visible = !!d;
      if (d) { b.m.scale.setScalar(d.g ? 2.2 : 1); b.m.position.set(d.x * SC, d.g ? 1.3 : 1.45, d.y * SC); b.s.position.set(d.x * SC, 0.03, d.y * SC); }
    }
    // 파티클
    for (const p of parts) {
      if (p.life <= 0) continue;
      p.life -= dt; p.vy -= 14 * dt;
      p.m.position.x += p.vx * dt; p.m.position.y = Math.max(0.08, p.m.position.y + p.vy * dt); p.m.position.z += p.vz * dt;
      if (p.life <= 0) p.m.visible = false;
    }
    // 눈 내리기
    const fp = fgeo.attributes.position.array;
    for (let i = 0; i < NF; i++) { fp[i * 3 + 1] -= dt * (1.5 + (i % 5) * 0.3); fp[i * 3] += Math.sin(t + i) * dt * 0.3; if (fp[i * 3 + 1] < 0) fp[i * 3 + 1] = 25; }
    fgeo.attributes.position.needsUpdate = true;

    // 카메라
    const fx = Math.cos(o.yaw), fz = Math.sin(o.yaw);
    fpHand.visible = false;
    if (mine && mine.al && (v.ph === 'play' || v.ph === 'count' || v.ph === 'rend')) {
      const x = mine.x * SC, z = mine.y * SC;
      if (o.fp) {
        camera.position.set(x, 1.95, z);
        camera.lookAt(x + fx * Math.cos(o.pitch), 1.95 - Math.sin(o.pitch), z + fz * Math.cos(o.pitch));
        fpHand.visible = true;
        const fc = colOf(mine); if (fpColor !== fc) { fpColor = fc; fpArm.material.color.set(fc); fpMitt.material.color.set(ACCENT[fc] || '#ffd34d'); }
        fpBall.visible = mine.am > 0 && fpThrow <= 0.1;
        fpThrow = Math.max(0, fpThrow - dt);
        fpHand.position.set(0.34, -0.3 + (fpThrow > 0 ? 0.2 * Math.sin(fpThrow / 0.25 * Math.PI) : 0), -0.75 - (fpThrow > 0 ? 0.25 * Math.sin(fpThrow / 0.25 * Math.PI) : 0));
      } else {
        const d = 6.2, p = o.pitch + 0.32, sh = 1.1; // 어깨 너머 시점
        const rx = -fz * sh, rz = fx * sh;
        camera.position.set(x - fx * d * Math.cos(p) + rx, 1.7 + d * Math.sin(p), z - fz * d * Math.cos(p) + rz);
        camera.lookAt(x + fx * 6 + rx, 1.7 - Math.sin(o.pitch) * 6, z + fz * 6 + rz);
      }
    } else if (v && (v.ph === 'play' || v.ph === 'count' || v.ph === 'rend')) {
      // 관전: 운동장 위에서 내려다보기
      camera.position.set(CX, 26, CZ + 17); camera.lookAt(CX, 0, CZ - 1);
    } else {
      orbit += dt * 0.08;
      camera.position.set(CX + Math.cos(orbit) * 34, 14, CZ + Math.sin(orbit) * 26); camera.lookAt(CX, 0, CZ);
    }
    if (o.shake > 0) { camera.position.x += (Math.random() - 0.5) * o.shake * 0.02; camera.position.y += (Math.random() - 0.5) * o.shake * 0.02; }
    renderer.render(scene, camera);
  }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function clampN(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function throwAnim(id, isMe) { const a = actors.get(id); if (a) a.throwT = 0.3; if (isMe) fpThrow = 0.25; }
  function setVisible(b) { renderer.domElement.style.display = b ? 'block' : 'none'; }
  return { render, burst, throwAnim, setVisible };
}

try {
  window.R3D = tryInit();
} catch (e) {
  console.warn('3D 사용 불가, 2D로 전환:', e);
  window.R3D_FAILED = true;
}
