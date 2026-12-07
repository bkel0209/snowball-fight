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
  function makeActor(p) {
    const col = new THREE.Color(colOf(p));
    const body = lam(col), hat = lam(col.clone().lerp(new THREE.Color('#ffffff'), 0.25));
    const root = new THREE.Group(), model = new THREE.Group(); root.add(model);
    const legL = new THREE.Group(), legR = new THREE.Group();
    const lg = () => { const m = box(0.38, 0.8, 0.4, pantsMat); m.position.y = -0.4; return m; };
    legL.add(lg()); legR.add(lg()); legL.position.set(-0.22, 0.8, 0); legR.position.set(0.22, 0.8, 0);
    const torso = box(0.95, 0.9, 0.55, body); torso.position.y = 1.25;
    const zip = box(0.06, 0.8, 0.02, hat); zip.position.set(0, 1.25, 0.28);
    const armL = new THREE.Group(), armR = new THREE.Group();
    const am = () => { const m = box(0.3, 0.85, 0.32, body); m.position.y = -0.38; const h = box(0.26, 0.18, 0.28, skinMat); h.position.y = -0.86; const gg = new THREE.Group(); gg.add(m, h); return gg; };
    armL.add(am()); armR.add(am()); armL.position.set(-0.64, 1.66, 0); armR.position.set(0.64, 1.66, 0);
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), snowMat); ball.position.y = -1.02; armR.add(ball);
    const head = new THREE.Group(); head.position.y = 2.02;
    const hb = box(0.62, 0.6, 0.6, skinMat);
    const e1 = box(0.09, 0.12, 0.02, eyeMat), e2 = e1.clone(); e1.position.set(-0.14, 0.04, 0.31); e2.position.set(0.14, 0.04, 0.31);
    const mouth = box(0.18, 0.04, 0.02, eyeMat); mouth.position.set(0, -0.14, 0.31);
    const beanie = box(0.68, 0.26, 0.68, hat); beanie.position.y = 0.36;
    const brim = box(0.7, 0.1, 0.7, body); brim.position.y = 0.24;
    const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 1), snowMat); pom.position.y = 0.56;
    head.add(hb, e1, e2, mouth, beanie, brim, pom);
    model.add(legL, legR, torso, zip, armL, armR, head);
    const shadow = new THREE.Mesh(shadowGeo, shadowMat); shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02; root.add(shadow);
    // 이름표
    const lc = document.createElement('canvas'); lc.width = 256; lc.height = 96;
    const ltex = new THREE.CanvasTexture(lc); ltex.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: ltex, depthTest: false, transparent: true }));
    label.scale.set(2.4, 0.9, 1); label.position.y = 3.05; label.renderOrder = 10; root.add(label);
    const shield = new THREE.Mesh(shieldGeo, new THREE.MeshLambertMaterial({ color: 0x3cc46b, transparent: true, opacity: 0.28, depthWrite: false }));
    shield.position.y = 1.2; shield.visible = false; root.add(shield);
    const stars = new THREE.Group(); for (let i = 0; i < 3; i++) { const st = new THREE.Mesh(starGeo, starMat); stars.add(st); } stars.position.y = 2.75; stars.visible = false; root.add(stars);
    scene.add(root);
    return { shield, stars, root, model, legL, legR, armL, armR, head, ball, label, lc, ltex, key: '', phase: 0, px: p.x, py: p.y, throwT: 0, fall: 0, c: colOf(p) };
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
  const fpArm = box(0.1, 0.1, 0.4, lam('#ffffff')); fpArm.position.set(0, -0.02, 0.12);
  const fpBall = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 1), snowMat); fpBall.position.set(0, 0.04, -0.1);
  fpHand.add(fpArm, fpBall); camera.add(fpHand); scene.add(camera);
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
        a.model.rotation.y = Math.atan2(Math.cos(p.a), Math.sin(p.a));
        const sp = Math.hypot(p.x - a.px, p.y - a.py) / Math.max(dt, 1e-3);
        a.px = p.x; a.py = p.y;
        const moving = sp > 40 && p.al;
        a.phase += dt * (moving ? 11 : 0); if (!moving) a.phase *= 0.85;
        const sw = Math.sin(a.phase) * (moving ? 0.7 : 0);
        a.legL.rotation.x = sw; a.legR.rotation.x = -sw; a.armL.rotation.x = -sw * 0.8;
        a.throwT = Math.max(0, a.throwT - dt);
        a.armR.rotation.x = a.throwT > 0 ? -Math.PI * 0.9 * Math.sin((a.throwT / 0.25) * Math.PI) : sw * 0.8 - 0.25;
        a.ball.visible = p.am > 0 && a.throwT <= 0.12;
        a.fall = lerp(a.fall, p.al ? 0 : 1, Math.min(1, dt * 8));
        a.model.rotation.x = -a.fall * Math.PI / 2; a.model.position.y = a.fall * 0.3;
        a.model.position.y += p.ds ? 0.15 : 0;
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
        if (fpColor !== mine.c) { fpColor = mine.c; fpArm.material.color.set(COLORS[mine.c]); }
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
  function throwAnim(id, isMe) { const a = actors.get(id); if (a) a.throwT = 0.25; if (isMe) fpThrow = 0.25; }
  function setVisible(b) { renderer.domElement.style.display = b ? 'block' : 'none'; }
  return { render, burst, throwAnim, setVisible };
}

try {
  window.R3D = tryInit();
} catch (e) {
  console.warn('3D 사용 불가, 2D로 전환:', e);
  window.R3D_FAILED = true;
}
