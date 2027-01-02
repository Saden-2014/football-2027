import * as THREE from './three.module.js';

/* =========================================================
   FOOTBALL 2027 — browser football match
   Pitch 105 x 68 m. Home (blue) attacks +x, away (white) attacks -x.
   ========================================================= */

const PITCH_L = 105, PITCH_W = 68;
const HL = PITCH_L / 2, HW = PITCH_W / 2;
const GOAL_W = 7.32, GOAL_H = 2.44, POST_R = 0.06;
let sideSwap = 1;                       // 1 first half, -1 second half: teams change ends
const side = (t) => t * sideSwap;        // which way a team attacks
const BALL_R = 0.22;
const ROLL_DECEL = 2.6;   // m/s^2 rolling resistance on grass
let HALF_SECONDS = 180;            // seconds a half, from settings
const GRAVITY = 9.81;

const SETTINGS = {
  quality: 'high',
  camera: 'follow',
  sound: true,
  volume: 0.55,
  touch: 'auto',
  fps: false,
  difficulty: 'pro',
  scale: 1,
  half: 180,
  teamHome: 'alex',
  teamAway: 'nile',
  camDist: 1
};

/* saved locally so the setup survives a reload */
const STORE_KEY = 'fb2027.settings';
function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    for (const k in SETTINGS) if (s[k] !== undefined) SETTINGS[k] = s[k];
  } catch (e) {}
}
function saveSettings() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(SETTINGS)); } catch (e) {}
}
loadSettings();

/* difficulty changes how the AI actually behaves, not just a label */
const DIFFICULTY = {
  beginner: { name: 'Beginner',    press: 0.72, tackle: 0.55, shootRange: 22, keeper: 0.55, speed: 0.90, error: 1.9 },
  amateur:  { name: 'Amateur',     press: 0.86, tackle: 0.66, shootRange: 24, keeper: 0.78, speed: 0.95, error: 1.5 },
  pro:      { name: 'Pro',         press: 1.00, tackle: 0.78, shootRange: 26, keeper: 1.00, speed: 1.00, error: 1.15 },
  world:    { name: 'World Class', press: 1.18, tackle: 0.88, shootRange: 30, keeper: 1.18, speed: 1.06, error: 0.8 }
};
let DIFF = DIFFICULTY[SETTINGS.difficulty] || DIFFICULTY.pro;
function applyDifficulty() {
  DIFF = DIFFICULTY[SETTINGS.difficulty] || DIFFICULTY.pro;
  HALF_SECONDS = SETTINGS.half || 180;
}
applyDifficulty();

/* what the app is showing right now: menu | intro | match */
const app = { screen: 'menu', introT: 0, returnTo: null };
let menuT = 0;

/* cinematic camera shots used by the menu and the pre-match introduction */
const INTRO_SHOTS = [
  { pos: [0, 168, 16],   look: [0, 0, 0],     dur: 1.4 },   // the whole bowl from above the roof
  { pos: [-104, 56, 74], look: [-24, 2, 0],   dur: 1.3 },   // down at the home end
  { pos: [96, 50, -66],  look: [22, 2, 0],    dur: 1.3 },   // across to the away end
  { pos: [0, 32, 34],    look: [0, 1, -2],    dur: 1.1 }    // settle behind the halfway line
];
const INTRO_TOTAL = INTRO_SHOTS.reduce((a, s) => a + s.dur, 0);

function cinematicCamera(dt) {
  let pos, look;
  if (app.screen === 'menu') {
    const a = menuT * 0.05;
    const wide = window.innerWidth / window.innerHeight > 1.9;   // phone held sideways
    const d = wide ? 158 : 190;
    const el = wide ? 0.96 : 0.99;
    pos = new THREE.Vector3(Math.cos(a) * d * Math.cos(el), d * Math.sin(el) + Math.sin(menuT * 0.21) * 4, Math.sin(a) * d * Math.cos(el));
    look = new THREE.Vector3(0, wide ? 2 : 2, 0);
  } else {
    let t = app.introT, i = 0;
    while (i < INTRO_SHOTS.length - 1 && t > INTRO_SHOTS[i].dur) { t -= INTRO_SHOTS[i].dur; i++; }
    const s = INTRO_SHOTS[i], n = INTRO_SHOTS[Math.min(i + 1, INTRO_SHOTS.length - 1)];
    const f = Math.min(1, t / s.dur), e = f * f * (3 - 2 * f);
    pos = new THREE.Vector3().fromArray(s.pos).lerp(new THREE.Vector3().fromArray(n.pos), e * 0.9);
    look = new THREE.Vector3().fromArray(s.look).lerp(new THREE.Vector3().fromArray(n.look), e);
  }
  const k = 1 - Math.pow(0.004, dt);
  camPos.lerp(pos, k); camLook.lerp(look, k);
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  sun.position.set(camPos.x + 40, 70, 40);
  sunTarget.position.set(ball.pos.x, 0, ball.pos.z);
}

/* ---------------------------------------------------------
   renderer / scene / camera
   --------------------------------------------------------- */
const container = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x081226);
scene.fog = new THREE.Fog(0x0b1a33, 95, 430);

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.5, 600);
camera.position.set(0, 34, 62);

const hemi = new THREE.HemisphereLight(0xd6e8ff, 0x24402c, 1.15);
scene.add(hemi);

const fill = new THREE.DirectionalLight(0x9fc4ff, 0.7);   // cool rim from the far side
fill.position.set(-60, 44, -50);
scene.add(fill);

const sun = new THREE.DirectionalLight(0xfff6e8, 2.75);
sun.position.set(48, 70, 42);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -46; sun.shadow.camera.right = 46;
sun.shadow.camera.top = 40; sun.shadow.camera.bottom = -40;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 220;
sun.shadow.bias = -0.0012;
scene.add(sun);
const sunTarget = new THREE.Object3D();
scene.add(sunTarget);
sun.target = sunTarget;

/* floodlight glows */
for (let i = 0; i < 4; i++) {
  const g = new THREE.PointLight(0xdfeaff, 0.55, 190, 2);
  g.position.set(i < 2 ? -70 : 70, 46, i % 2 ? -52 : 52);
  scene.add(g);
}

/* ---------------------------------------------------------
   pitch texture (stripes + markings drawn on a canvas)
   --------------------------------------------------------- */
function makePitchTexture() {
  const S = 12;                                   // px per metre
  const c = document.createElement('canvas');
  c.width = PITCH_L * S; c.height = PITCH_W * S;
  const x = c.getContext('2d');
  const W = c.width, H = c.height;

  // mowing stripes
  const bands = 26;
  for (let i = 0; i < bands; i++) {
    x.fillStyle = i % 2 ? '#2a7137' : '#3a8f4a';
    x.fillRect(i * W / bands, 0, W / bands + 1, H);
  }
  // subtle wear
  const grd = x.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.62);
  grd.addColorStop(0, 'rgba(255,255,255,0.05)');
  grd.addColorStop(1, 'rgba(0,0,0,0.16)');
  x.fillStyle = grd; x.fillRect(0, 0, W, H);

  /* fine grain + a couple of worn patches so the grass is not a flat fill */
  const img = x.getImageData(0, 0, W, H), dd = img.data;
  for (let i = 0; i < dd.length; i += 4) {
    const n = (Math.random() - 0.5) * 20;
    dd[i] = Math.max(0, Math.min(255, dd[i] + n * 0.8));
    dd[i + 1] = Math.max(0, Math.min(255, dd[i + 1] + n * 1.15));
    dd[i + 2] = Math.max(0, Math.min(255, dd[i + 2] + n * 0.6));
  }
  x.putImageData(img, 0, 0);
  x.globalAlpha = 0.10;
  for (let i = 0; i < 26; i++) {
    const wx = Math.random() * W, wy = Math.random() * H, wr = 30 + Math.random() * 90;
    const wg = x.createRadialGradient(wx, wy, 0, wx, wy, wr);
    wg.addColorStop(0, i % 2 ? '#7a5f2a' : '#2c5c30'); wg.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = wg; x.beginPath(); x.arc(wx, wy, wr, 0, Math.PI * 2); x.fill();
  }
  x.globalAlpha = 1;

  // markings
  x.strokeStyle = 'rgba(245,250,255,0.93)';
  x.lineWidth = 0.14 * S;
  const m = (mx, my) => [mx * S, my * S];
  const rect = (x0, y0, w, h) => { const [a, b] = m(x0, y0); x.strokeRect(a, b, w * S, h * S); };

  // touchlines
  const pad = 0.6;
  rect(pad, pad, PITCH_L - pad * 2, PITCH_W - pad * 2);
  // halfway
  const [cx, cy] = m(HL, HW);
  x.beginPath(); x.moveTo(cx, pad * S); x.lineTo(cx, H - pad * S); x.stroke();
  // centre circle + spot
  x.beginPath(); x.arc(cx, cy, 9.15 * S, 0, Math.PI * 2); x.stroke();
  x.beginPath(); x.arc(cx, cy, 0.22 * S, 0, Math.PI * 2); x.fillStyle = 'rgba(245,250,255,.93)'; x.fill();
  // penalty + goal areas both ends
  const boxD = 16.5, boxW = 40.32, gaD = 5.5, gaW = 18.32;
  rect(pad, HW - boxW / 2, boxD, boxW);
  rect(pad, HW - gaW / 2, gaD, gaW);
  rect(PITCH_L - pad - boxD, HW - boxW / 2, boxD, boxW);
  rect(PITCH_L - pad - gaD, HW - gaW / 2, gaD, gaW);
  // penalty spots + arcs
  x.beginPath(); x.arc((pad + 11) * S, cy, 0.22 * S, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.arc((PITCH_L - pad - 11) * S, cy, 0.22 * S, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.arc((pad + 11) * S, cy, 9.15 * S, -Math.PI / 2.6, Math.PI / 2.6); x.stroke();
  x.beginPath(); x.arc((PITCH_L - pad - 11) * S, cy, 9.15 * S, Math.PI - Math.PI / 2.6, Math.PI + Math.PI / 2.6); x.stroke();
  // corner arcs
  const ca = 1 * S;
  [[pad * S, pad * S, 0, Math.PI / 2], [W - pad * S, pad * S, Math.PI / 2, Math.PI],
   [pad * S, H - pad * S, -Math.PI / 2, 0], [W - pad * S, H - pad * S, Math.PI, Math.PI * 1.5]]
    .forEach(([px, py, a0, a1]) => { x.beginPath(); x.arc(px, py, ca, a0, a1); x.stroke(); });

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const pitch = new THREE.Mesh(
  new THREE.PlaneGeometry(PITCH_L, PITCH_W),
  new THREE.MeshLambertMaterial({ map: makePitchTexture(), emissive: 0x0d2414, emissiveIntensity: 0.55 })
);
pitch.rotation.x = -Math.PI / 2;
pitch.receiveShadow = true;
scene.add(pitch);

/* grass run-off behind each goal so the nets sit on grass, not on the dark surround */
for (const s of [1, -1]) {
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(12, PITCH_W + 10),
    new THREE.MeshLambertMaterial({ color: 0x3d7f45 })
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(s * (HL + 6), -0.02, 0);
  apron.receiveShadow = true;
  scene.add(apron);
}

/* surrounding ground */
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(320, 240),
  new THREE.MeshLambertMaterial({ color: 0x14243d })
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.05;
scene.add(ground);

/* ---------------------------------------------------------
   stands, crowd, LED boards, floodlight towers
   --------------------------------------------------------- */
function makeCrowdTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  crowdCanvas = c;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* the crowd is drawn on a canvas that we repaint a few times a second, so the
   stands move instead of being a photograph. Dots are generated once. */
let crowdCanvas = null;
let crowdDots = null;
const CROWD_COLS = ['#8ab8f0', '#b8d8ff', '#5f8cc4', '#e2eeff', '#79a8e0', '#ffffff', '#4a6f9e', '#ffffff',
                    '#e06868', '#ffd97a', '#68d0a0', '#9a8ff0', '#f4a8c8', '#ffe08a', '#ffffff', '#9cc6f6'];

function initCrowdDots(count) {
  crowdDots = [];
  for (let i = 0; i < count; i++) {
    crowdDots.push({
      x: Math.random() * 512,
      y: Math.round(Math.random() * 28) * 9 + 1,
      c: CROWD_COLS[(Math.random() * CROWD_COLS.length) | 0],
      ph: Math.random() * Math.PI * 2,
      amp: 0.8 + Math.random() * 1.6
    });
  }
}

let crowdPatches = null;
function initCrowdPatches() {
  crowdPatches = [];
  const tones = ['rgba(60,120,220,.34)', 'rgba(235,242,255,.30)', 'rgba(200,60,60,.28)',
                 'rgba(250,200,70,.24)', 'rgba(40,160,110,.24)', 'rgba(120,90,200,.24)'];
  for (let i = 0; i < 26; i++) {
    crowdPatches.push({
      x: Math.random() * 512, y: Math.random() * 256,
      w: 30 + Math.random() * 90, h: 30 + Math.random() * 120,
      c: tones[(Math.random() * tones.length) | 0]
    });
  }
}

function drawCrowd(phase) {
  if (!crowdCanvas || !crowdDots) return;
  if (!crowdPatches) initCrowdPatches();
  const x = crowdCanvas.getContext('2d');
  x.fillStyle = '#152238'; x.fillRect(0, 0, 512, 256);
  for (const p2 of crowdPatches) { x.fillStyle = p2.c; x.fillRect(p2.x, p2.y, p2.w, p2.h); }
  /* the terraces: every row is a lit tread with a dark riser under it, and the
     rows darken as they climb, so the stand reads as steps instead of a stripe */
  for (let y = 0; y < 256; y += 9) {
    const k = y / 256;
    x.fillStyle = 'rgba(214,232,255,' + (0.055 - k * 0.030).toFixed(3) + ')';
    x.fillRect(0, y, 512, 2);
    x.fillStyle = 'rgba(3,9,20,' + (0.28 + k * 0.20).toFixed(3) + ')';
    x.fillRect(0, y + 5, 512, 4);
  }
  /* a little light across the stand, strongest near the floodlights */
  const lg = x.createLinearGradient(0, 0, 512, 0);
  lg.addColorStop(0, 'rgba(120,170,255,.10)');
  lg.addColorStop(0.35, 'rgba(255,240,210,.05)');
  lg.addColorStop(0.7, 'rgba(120,170,255,.08)');
  lg.addColorStop(1, 'rgba(0,0,0,.10)');
  x.fillStyle = lg; x.fillRect(0, 0, 512, 256);
  for (let i = 0; i < crowdDots.length; i++) {
    const d = crowdDots[i];
    const dx = Math.sin(phase * 1.7 + d.ph) * d.amp;
    const dy = Math.cos(phase * 1.2 + d.ph) * 0.9;
    x.fillStyle = d.c;
    x.fillRect(d.x + dx, d.y + dy, 5.0, 7.4);
  }
  // knock the contrast down so the crowd reads as a mass of people, not confetti
  x.fillStyle = 'rgba(7,15,30,.34)';
  x.fillRect(0, 0, 512, 256);
  crowdTex.needsUpdate = true;
}

function makeLedTexture(text) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#0a2f8f'; x.fillRect(0, 0, 1024, 64);
  x.fillStyle = '#0f47d0'; x.fillRect(0, 0, 1024, 26);
  /* big enough to read off the pitch-side boards at gameplay distance */
  let fs = 46;
  do { x.font = 'bold ' + fs + 'px Arial'; fs -= 2; } while (x.measureText(text).width > 980 && fs > 18);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = '#eaf3ff';
  x.fillText(text, 512, 34);
  x.fillStyle = 'rgba(150,200,255,.55)';
  x.fillRect(0, 60, 1024, 4);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);          // twice the size, so the branding reads from the pitch
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBannerTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#0b1a33'; x.fillRect(0, 0, 1024, 128);
  const words = ['ALEX', 'NILE UTD', 'NIGHT CUP', 'FOOTBALL 2027'];
  x.font = 'bold 44px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let i = 0; i < 4; i++) { x.fillStyle = i % 2 ? '#8fc0ff' : '#e8f1ff'; x.fillText(words[i], 128 + i * 256, 66); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.repeat.set(2, 1);
  return t;
}

function makeScreenTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#123a86'); g.addColorStop(1, '#061331');
  x.fillStyle = g; x.fillRect(0, 0, 512, 256);
  x.fillStyle = 'rgba(120,180,255,.25)';
  for (let i = 0; i < 512; i += 8) x.fillRect(0, i, 512, 2);
  x.fillStyle = '#9cc8ff'; x.font = 'bold 52px Arial'; x.textAlign = 'center';
  x.fillText('FOOTBALL', 256, 104);
  x.fillStyle = '#ffffff'; x.font = 'bold 92px Arial';
  x.fillText('2027', 256, 196);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const crowdTex = makeCrowdTexture();
var ledRingRef = null;   // var: the stadium is built before a let here would be initialised
var trainLaunching = false;   // set while a drill is being launched, before the training flag
const ledTex = makeLedTexture('DAHDOHY   \u2022   PREP 2027   \u2022   FOOTBALL 2027');
const bannerTex = makeBannerTexture();
const screenTex = makeScreenTexture();
initCrowdDots(3800);
drawCrowd(0);

/* ---------------------------------------------------------
   stadium: one curved bowl built as a ring of bands
   --------------------------------------------------------- */
let bowlCrowdMat = null;

function buildBowl() {
  const a0 = HL + 13, b0 = HW + 13;     // front of the stand
  const a1 = a0 + 23, b1 = b0 + 23;     // back of the seating
  const N = 108;
  const POW = 3.4;                       // superellipse: a rounded rectangle

  const se = (th, A, B) => {
    const c = Math.cos(th), sn = Math.sin(th);
    const x = A * Math.sign(c) * Math.pow(Math.abs(c), 2 / POW);
    const z = B * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / POW);
    return [x, z];
  };
  const ring = (A, B, y) => {
    const out = [];
    for (let i = 0; i <= N; i++) {
      const th = i / N * Math.PI * 2;
      const [x, z] = se(th, A, B);
      out.push(new THREE.Vector3(x, y, z));
    }
    return out;
  };
  function strip(A, B, uScale, v0, v1) {
    const pos = [], uv = [], idx = [];
    let len = 0;
    for (let i = 0; i <= N; i++) {
      if (i > 0) len += A[i].distanceTo(A[i - 1]);
      const u = len / uScale;
      pos.push(A[i].x, A[i].y, A[i].z, B[i].x, B[i].y, B[i].z);
      uv.push(u, v0, u, v1);
    }
    for (let i = 0; i < N; i++) {
      const q = i * 2;
      idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  bowlCrowdMat = new THREE.MeshLambertMaterial({ map: crowdTex, emissive: 0x3b5f92, emissiveIntensity: 0.95, side: THREE.DoubleSide });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x0c1a2e, side: THREE.DoubleSide });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x0a1526, side: THREE.DoubleSide });
  const ledMat = new THREE.MeshBasicMaterial({ map: ledTex, side: THREE.DoubleSide });
  /* the boards are a menu and pause-screen thing: dark during play and in drills */

  const base = ring(a0, b0, 0);
  const frontTop = ring(a0, b0, 3.0);
  const seatTop = ring(a1, b1, 26.0);
  const backTop = ring(a1, b1, 29.0);
  const roofIn = ring(a0 - 4, b0 - 4, 30.4);
  const ledLow = ring(a0 - 0.7, b0 - 0.7, 0.35);
  const ledHigh = ring(a0 - 0.7, b0 - 0.7, 1.45);

  scene.add(new THREE.Mesh(strip(frontTop, seatTop, 26, 0, 1), bowlCrowdMat));   // the rake
  scene.add(new THREE.Mesh(strip(base, frontTop, 12, 0, 1), darkMat));          // front wall
  scene.add(new THREE.Mesh(strip(seatTop, backTop, 12, 0, 1), darkMat));        // back wall
  scene.add(new THREE.Mesh(strip(backTop, roofIn, 12, 0, 1), roofMat));         // roof
  ledRingRef = new THREE.Mesh(strip(ledLow, ledHigh, 16, 0, 1), ledMat);        // LED ring
  scene.add(ledRingRef);

  /* a second, set back tier so the bowl has some depth */
  const tier2In = ring(a0 + 14, b0 + 14, 29.4);
  const tier2Out = ring(a1 + 13, b1 + 13, 38.5);
  scene.add(new THREE.Mesh(strip(tier2In, tier2Out, 26, 0, 1), bowlCrowdMat));

  const walkIn = ring(a1 - 1, b1 - 1, 26.4);
  const walkOut = ring(a1 + 1, b1 + 1, 26.4);
  scene.add(new THREE.Mesh(strip(walkIn, walkOut, 12, 0, 1), new THREE.MeshLambertMaterial({ color: 0x1b3352, side: THREE.DoubleSide })));

  /* big screens above each end, hung off the roof */
  const screenMat = new THREE.MeshBasicMaterial({ map: screenTex, side: THREE.DoubleSide });
  for (const s2 of [-1, 1]) {
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(26, 13), screenMat);
    sc.position.set(s2 * (a0 + 3), 27.0, 0);
    sc.rotation.y = s2 > 0 ? -Math.PI / 2 : Math.PI / 2;
    scene.add(sc);
  }

  /* tunnel mouth in the front wall */
  const tunnel = new THREE.Mesh(new THREE.BoxGeometry(7, 4.2, 1.6), new THREE.MeshBasicMaterial({ color: 0x02060e }));
  tunnel.position.set(0, 2.1, -(b0 + 0.4)); scene.add(tunnel);

  /* dugouts in front of the far touchline */
  for (const s2 of [-1, 1]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(9, 0.55, 1.7), new THREE.MeshLambertMaterial({ color: 0x1c2f4c }));
    bench.position.set(s2 * 18, 0.58, -(HW + 4.2)); scene.add(bench);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.22, 2.3), new THREE.MeshLambertMaterial({ color: 0x2f568f, transparent: true, opacity: 0.92 }));
    canopy.position.set(s2 * 18, 2.5, -(HW + 4.2)); scene.add(canopy);
    for (const px of [-4.4, 4.4]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.5, 6), new THREE.MeshLambertMaterial({ color: 0x9fb8d8 }));
      post.position.set(s2 * 18 + px, 1.25, -(HW + 4.2)); scene.add(post);
    }
  }

  /* corner flags */
  const poleMat = new THREE.MeshLambertMaterial({ color: 0xf2f6ff });
  const flagMat = new THREE.MeshLambertMaterial({ color: 0xffd45e, side: THREE.DoubleSide, emissive: 0x6a4a00, emissiveIntensity: 0.4 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.55, 6), poleMat);
    pole.position.set(sx * (HL - 0.5), 0.78, sz * (HW - 0.5)); scene.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.38), flagMat);
    flag.position.set(sx * (HL - 0.5) + 0.3, 1.34, sz * (HW - 0.5)); scene.add(flag);
  }

  /* floodlight towers at the four corners */
  const poleMat2 = new THREE.MeshLambertMaterial({ color: 0x2b3d57 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xf6faff });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.95, 52, 8), poleMat2);
    pole.position.set(sx * (a1 + 12), 30, sz * (b1 + 12)); scene.add(pole);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(11, 3.6, 0.6), lampMat);
    lamp.position.set(sx * (a1 + 12), 60, sz * (b1 + 12)); lamp.lookAt(0, 0, 0); scene.add(lamp);
  }
}
buildBowl();

/* goals: 7.32 x 2.44 m, posts on the goal line, net with depth */
const goalNets = [];
function makeNetTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.clearRect(0, 0, 128, 128);
  x.strokeStyle = 'rgba(255,255,255,1)'; x.lineWidth = 3.0;
  for (let i = 0; i <= 128; i += 16) {
    x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 128); x.stroke();
    x.beginPath(); x.moveTo(0, i); x.lineTo(128, i); x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
const netTexture = makeNetTexture();

function buildGoal(side) {
  const g = new THREE.Group();
  const postMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xf2f8ff, emissiveIntensity: 0.8 });
  const frameMat = new THREE.MeshLambertMaterial({ color: 0xe8eef8 });
  const R = 0.115, D = 2.3;
  const H = GOAL_H, HWd = GOAL_W / 2, backY = H * 0.6;
  const cyl = (len, r, mat) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), mat);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const between = (a, b, r, mat) => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const m = cyl(dir.length(), r, mat);
    m.position.copy(a).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(V(0, 1, 0), dir.clone().normalize());
    m.castShadow = true;
    return m;
  };

  // front posts and crossbar on the goal line
  for (const zs of [-1, 1]) g.add(between(V(0, 0, zs * HWd), V(0, H, zs * HWd), R, postMat));
  g.add(between(V(0, H, -HWd), V(0, H, HWd), R, postMat));

  // back frame, lower, with the roof sloping down to it
  for (const zs of [-1, 1]) {
    g.add(between(V(D, 0, zs * HWd), V(D, backY, zs * HWd), 0.055, frameMat));
    g.add(between(V(0, H, zs * HWd), V(D, backY, zs * HWd), 0.055, frameMat));   // sloping top rail
    g.add(between(V(0, 0.045, zs * HWd), V(D, 0.045, zs * HWd), 0.045, frameMat));
  }
  g.add(between(V(D, backY, -HWd), V(D, backY, HWd), 0.055, frameMat));          // back crossbar

  /* the net: a fine mesh over the back panel, the sloping roof and both sides.
     Every panel shares its edge lines, so there is no gap where they meet. */
  const STEP = 0.16;
  const pts = [];
  const seg = (a, b) => { pts.push(a[0], a[1], a[2], b[0], b[1], b[2]); };
  const lp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  // back panel
  for (let z = -HWd; z <= HWd + 1e-6; z += STEP) seg([D, 0, z], [D, backY, z]);
  for (let y = 0; y <= backY + 1e-6; y += STEP) seg([D, y, -HWd], [D, y, HWd]);

  // sloping roof, front edge at the crossbar, back edge at the low back bar
  for (let z = -HWd; z <= HWd + 1e-6; z += STEP) seg([0, H, z], [D, backY, z]);
  for (let t = 0; t <= 1.0001; t += STEP / D) {
    seg(lp([0, H, -HWd], [D, backY, -HWd], t), lp([0, H, HWd], [D, backY, HWd], t));
  }

  // side panels, following the slope
  for (const zs of [-HWd, HWd]) {
    for (let t = 0; t <= 1.0001; t += STEP / H) {
      seg(lp([0, 0, zs], [0, H, zs], t), lp([D, 0, zs], [D, backY, zs], t));
    }
    for (let t = 0; t <= 1.0001; t += STEP / D) {
      seg(lp([0, 0, zs], [D, 0, zs], t), lp([0, H, zs], [D, backY, zs], t));
    }
  }

  const netGeo = new THREE.BufferGeometry();
  netGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const net = new THREE.LineSegments(netGeo, new THREE.LineBasicMaterial({ color: 0xeaf2ff, transparent: true, opacity: 0.4 }));
  g.add(net);

  g.position.set(side * (HL - 0.55), 0, 0);
  if (side < 0) g.rotation.y = Math.PI;
  scene.add(g);
  return { group: g, net };
}

const procGoals = [buildGoal(1), buildGoal(-1)];
procGoals.forEach(g2 => goalNets.push(g2));


/* ---- Poly Pizza goal model (CC-BY, Poly by Google) ----------------------
   The glb has baked geometry at ~1.4M unit scale with no node transforms,
   so it is normalised at load: longest span -> goal width, then scaled to
   7.32 m and seated on the ground. Procedural goals stay hidden until the
   model is in place, and stay as the fallback if the load fails.          */

/* ---------------------------------------------------------
   ball
   --------------------------------------------------------- */
function makeBallTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#f7fbff'; x.fillRect(0, 0, 256, 256);
  x.fillStyle = '#16233c';
  for (let i = 0; i < 14; i++) {
    const px = Math.random() * 256, py = Math.random() * 256, r = 14 + Math.random() * 12;
    x.beginPath();
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
      const fx = px + Math.cos(a) * r, fy = py + Math.sin(a) * r;
      k ? x.lineTo(fx, fy) : x.moveTo(fx, fy);
    }
    x.closePath(); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/* soft contact shadow under every player and the ball: at phone size this is what
   makes the figures sit on the grass instead of floating */
const shadowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const shadowGeo = new THREE.PlaneGeometry(1, 1);
function makeBlob(size) {
  const m = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({
    map: shadowTex, transparent: true, depthWrite: false, opacity: 0.9
  }));
  m.rotation.x = -Math.PI / 2;
  m.scale.set(size, size, 1);
  m.renderOrder = 2;
  scene.add(m);
  return m;
}

const ballMesh = new THREE.Mesh(
  new THREE.SphereGeometry(BALL_R, 18, 14),
  new THREE.MeshLambertMaterial({ map: makeBallTexture() })
);
ballMesh.castShadow = true;
/* a hairline rim so a true-size ball still reads on a phone screen */
const ballRim = new THREE.Mesh(
  new THREE.SphereGeometry(BALL_R * 1.14, 16, 12),
  new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide, transparent: true, opacity: 0.55, depthWrite: false })
);
ballMesh.add(ballRim);
ballMesh.scale.setScalar(1.35);       // true scale (0.44 m) is too small to follow on a phone; 1.35 is the smallest that reads
scene.add(ballMesh);
const ballShadow = makeBlob(0.7);

/* ---- ball model: "Simple soccer football" by Smirnoff Alexander (CC-BY),
        Poly Pizza (poly.pizza/m/57u6P7Sr7K0). Loaded dynamically so a
        failure leaves the procedural ball in place instead of killing the
        whole module. Scaled to the real 0.22 m radius and re-centred.      */
import('./GLTFLoader.js')
  .then(({ GLTFLoader }) => {
    new GLTFLoader().load('./assets/soccer-ball.glb', (gltf) => {
      const m = gltf.scene;
      const box = new THREE.Box3().setFromObject(m);
      const size = box.getSize(new THREE.Vector3());
      const s = (BALL_R * 2) / Math.max(size.x, size.y, size.z);
      const c = box.getCenter(new THREE.Vector3()).multiplyScalar(s);
      m.scale.setScalar(s);
      m.position.set(-c.x, -c.y, -c.z);
      m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
      ballMesh.material.visible = false;
      ballMesh.geometry.dispose();
      ballMesh.geometry = new THREE.SphereGeometry(0.001, 3, 2);
      ballMesh.add(m);
    }, undefined, (e) => console.warn('ball model failed, keeping procedural ball', e));
  })
  .catch((e) => console.warn('GLTFLoader unavailable, keeping procedural ball', e));

/* ---------------------------------------------------------
   teams & players
   --------------------------------------------------------- */
const HOME_KIT = { shirt: 0x2f74ff, shorts: 0x0f2a5e, sock: 0x2f74ff, skin: 0xd9a06a, boot: 0xf2f6ff, text: '#ffffff' };
const AWAY_KIT = { shirt: 0xffffff, shorts: 0x111827, sock: 0xffffff, skin: 0xb87d4e, boot: 0x1b2434, text: '#0b1b34' };

/* shirt texture with the squad number front and back */
/* every player is built from the same parts, so one cache serves the squad */
const PGEO = new Map();
function pgeo(key, make) {
  let g = PGEO.get(key);
  if (!g) { g = make(); g.userData.shared = true; PGEO.set(key, g); }
  return g;
}
const capGeo = (r, l, rs) => pgeo('c' + r + '_' + l + '_' + (rs || 8),
  () => new THREE.CapsuleGeometry(r, l, 4, rs || 8));

/* a face is cheap: one small canvas per skin tone, shared by everyone with
   that tone. Eyes sit just under the hairline, on the front of the sphere. */
const FACETEX = new Map();
function faceTexture(skin) {
  if (FACETEX.has(skin)) return FACETEX.get(skin);
  const S = 128;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  const base = '#' + skin.toString(16).padStart(6, '0');
  x.fillStyle = base; x.fillRect(0, 0, S, S);
  const fx = S * 0.25;                        // the front of the head is u = 0.25
  // brows and eyes
  x.fillStyle = 'rgba(20,12,8,0.85)';
  x.fillRect(fx - S * 0.085, S * 0.455, S * 0.055, S * 0.012);
  x.fillRect(fx + S * 0.030, S * 0.455, S * 0.055, S * 0.012);
  x.fillStyle = '#f6f2ec';
  x.beginPath(); x.ellipse(fx - S * 0.055, S * 0.492, S * 0.030, S * 0.019, 0, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.ellipse(fx + S * 0.055, S * 0.492, S * 0.030, S * 0.019, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#20160f';
  x.beginPath(); x.arc(fx - S * 0.052, S * 0.492, S * 0.014, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.arc(fx + S * 0.058, S * 0.492, S * 0.014, 0, Math.PI * 2); x.fill();
  // nose shadow and mouth
  x.fillStyle = 'rgba(120,70,40,0.35)';
  x.beginPath(); x.ellipse(fx, S * 0.535, S * 0.016, S * 0.030, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = 'rgba(90,40,30,0.75)';
  x.beginPath(); x.ellipse(fx, S * 0.585, S * 0.040, S * 0.010, 0, 0, Math.PI * 2); x.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  FACETEX.set(skin, t);
  return t;
}

/* the shirt wrap: club code and crest on the chest, name and number across the
   back. The wrap seam sits at the front centre, so the texture is turned a
   quarter turn to put it on the side of the body instead. */
function shirtTexture(kit, num, name) {
  const S = 256;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  const base = '#' + kit.shirt.toString(16).padStart(6, '0');
  const ink = kit.text || '#ffffff';
  const dark = 'rgba(0,0,0,0.55)';
  x.fillStyle = base; x.fillRect(0, 0, S, S);
  const grd = x.createLinearGradient(0, 0, 0, S);
  grd.addColorStop(0, 'rgba(255,255,255,0.14)');
  grd.addColorStop(0.42, 'rgba(255,255,255,0)');
  grd.addColorStop(1, 'rgba(0,0,0,0.30)');
  x.fillStyle = grd; x.fillRect(0, 0, S, S);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  // club code on the chest, left of the crest
  x.fillStyle = ink;
  x.font = 'bold 20px Arial';
  x.globalAlpha = 0.92;
  x.fillText(kit.short || 'FC', S * 0.285, S * 0.30);
  x.globalAlpha = 1;
  x.beginPath(); x.arc(S * 0.365, S * 0.295, 10, 0, Math.PI * 2); x.fill();
  x.fillStyle = base;
  x.beginPath(); x.arc(S * 0.365, S * 0.295, 6, 0, Math.PI * 2); x.fill();
  // the back: name over number, outlined so it reads against any kit colour
  x.fillStyle = ink;
  x.font = 'bold 22px Arial';
  x.lineWidth = 3; x.strokeStyle = dark;
  x.strokeText((name || '').toUpperCase().slice(0, 10), S * 0.75, S * 0.315);
  x.fillText((name || '').toUpperCase().slice(0, 10), S * 0.75, S * 0.315);
  x.font = 'bold 62px Arial';
  x.lineWidth = 5;
  x.strokeText(String(num), S * 0.75, S * 0.50);
  x.fillText(String(num), S * 0.75, S * 0.50);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.offset.x = 0.25;
  t.anisotropy = 4;
  return t;
}

/* the clubs: name, crest code, crest colours and a kit, plus an alternate kit
   that is worn when the two chosen shirts are too close to tell apart */
const TEAMS = [
  { id: 'alex',   name: 'ALEXANDRIA', short: 'ALX', crest: ['#2f74ff', '#0b3fa8'],
    shirt: 0x2f74ff, shorts: 0x0f2a5e, sock: 0x2f74ff, text: '#ffffff',
    alt: { shirt: 0xffffff, shorts: 0x111827, sock: 0xffffff, text: '#0b1b34' } },
  { id: 'nile',   name: 'NILE UTD',   short: 'NIL', crest: ['#f4f8ff', '#9fb0c8'],
    shirt: 0xf4f8ff, shorts: 0x111827, sock: 0xf4f8ff, text: '#0b1b34',
    alt: { shirt: 0x1b2a46, shorts: 0x0b1220, sock: 0x1b2a46, text: '#ffffff' } },
  { id: 'cairo',  name: 'CAIRO FC',   short: 'CAI', crest: ['#d6202f', '#7d0f18'],
    shirt: 0xd6202f, shorts: 0xffffff, sock: 0xd6202f, text: '#ffffff',
    alt: { shirt: 0x111827, shorts: 0xffffff, sock: 0x111827, text: '#ffffff' } },
  { id: 'giza',   name: 'GIZA STARS', short: 'GIZ', crest: ['#ffcc22', '#b8860b'],
    shirt: 0xffcc22, shorts: 0x111827, sock: 0xffcc22, text: '#231a00',
    alt: { shirt: 0x1b2a46, shorts: 0xffcc22, sock: 0x1b2a46, text: '#ffffff' } },
  { id: 'sahara', name: 'SAHARA SC',  short: 'SAH', crest: ['#ff7a1a', '#a63d00'],
    shirt: 0xff7a1a, shorts: 0x1b1b22, sock: 0xff7a1a, text: '#231a00',
    alt: { shirt: 0xffffff, shorts: 0x1b1b22, sock: 0xffffff, text: '#231a00' } },
  { id: 'delta',  name: 'DELTA KINGS', short: 'DEL', crest: ['#18a558', '#0b5c31'],
    shirt: 0x18a558, shorts: 0xffffff, sock: 0x18a558, text: '#ffffff',
    alt: { shirt: 0x111827, shorts: 0x18a558, sock: 0x111827, text: '#ffffff' } },
  { id: 'luxor',  name: 'LUXOR CITY', short: 'LUX', crest: ['#7b3fe4', '#3f1b7a'],
    shirt: 0x7b3fe4, shorts: 0xffffff, sock: 0x7b3fe4, text: '#ffffff',
    alt: { shirt: 0xffffff, shorts: 0x7b3fe4, sock: 0xffffff, text: '#3f1b7a' } },
  { id: 'redsea', name: 'RED SEA',    short: 'RED', crest: ['#00b3b3', '#006e6e'],
    shirt: 0x00b3b3, shorts: 0x0b1220, sock: 0x00b3b3, text: '#04211f',
    alt: { shirt: 0xffffff, shorts: 0x00b3b3, sock: 0xffffff, text: '#04211f' } }
];
let teamHomeSel = TEAMS[0], teamAwaySel = TEAMS[1];

function colorGap(a, b) {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return Math.abs(ar - br) + Math.abs(ag - bg) + Math.abs(ab - bb);
}

const HOME_NAMES = ['Adel', 'Karim', 'Youssef', 'Omar', 'Ali', 'Hassan', 'Tarek', 'Ziad', 'Nour', 'Saden', 'Mahmoud'];
const AWAY_NAMES = ['Martinez', 'Rossi', 'Silva', 'Kovac', 'Diallo', 'Fischer', 'Mendes', 'Ivanov', 'Traore', 'Haddad', 'Bauer'];

/* formation slots: x in [-1,1] (own goal -> opponent goal), z in [-1,1] */
const FORMATION = [
  { role: 'GK', x: -0.94, z: 0.00, num: 1 },
  { role: 'DEF', x: -0.62, z: -0.58, num: 2 },
  { role: 'DEF', x: -0.66, z: -0.20, num: 5 },
  { role: 'DEF', x: -0.66, z: 0.20, num: 4 },
  { role: 'DEF', x: -0.62, z: 0.58, num: 3 },
  { role: 'MID', x: -0.20, z: -0.34, num: 8 },
  { role: 'MID', x: -0.26, z: 0.00, num: 6 },
  { role: 'MID', x: -0.20, z: 0.34, num: 10 },
  { role: 'ATT', x: 0.34, z: -0.52, num: 7 },
  { role: 'ATT', x: 0.42, z: 0.00, num: 9 },
  { role: 'ATT', x: 0.34, z: 0.52, num: 11 }
];

const players = [];

/* the shapes a manager can pick from: same 11 slots, rearranged.
   x runs own goal (-1) to opponent goal (+1), z runs across the pitch. */
/* the away side is not managed, so it always plays the base shape */
const AWAY_FORM = '4-4-2';
const FORMATIONS = {
  '4-4-2': FORMATION,
  '4-3-3': [
    { role: 'GK', x: -0.94, z: 0.00, num: 1 },
    { role: 'DEF', x: -0.62, z: -0.58, num: 2 },
    { role: 'DEF', x: -0.66, z: -0.20, num: 5 },
    { role: 'DEF', x: -0.66, z: 0.20, num: 4 },
    { role: 'DEF', x: -0.62, z: 0.58, num: 3 },
    { role: 'MID', x: -0.24, z: -0.34, num: 8 },
    { role: 'MID', x: -0.30, z: 0.00, num: 6 },
    { role: 'MID', x: -0.24, z: 0.34, num: 10 },
    { role: 'ATT', x: 0.36, z: -0.58, num: 7 },
    { role: 'ATT', x: 0.46, z: 0.00, num: 9 },
    { role: 'ATT', x: 0.36, z: 0.58, num: 11 }
  ],
  '3-5-2': [
    { role: 'GK', x: -0.94, z: 0.00, num: 1 },
    { role: 'DEF', x: -0.66, z: -0.42, num: 5 },
    { role: 'DEF', x: -0.72, z: 0.00, num: 4 },
    { role: 'DEF', x: -0.66, z: 0.42, num: 6 },
    { role: 'MID', x: -0.30, z: -0.68, num: 2 },
    { role: 'MID', x: -0.22, z: -0.30, num: 8 },
    { role: 'MID', x: -0.26, z: 0.00, num: 14 },
    { role: 'MID', x: -0.22, z: 0.30, num: 10 },
    { role: 'MID', x: -0.30, z: 0.68, num: 3 },
    { role: 'ATT', x: 0.40, z: -0.24, num: 9 },
    { role: 'ATT', x: 0.40, z: 0.24, num: 11 }
  ],
  '5-3-2': [
    { role: 'GK', x: -0.94, z: 0.00, num: 1 },
    { role: 'DEF', x: -0.60, z: -0.68, num: 2 },
    { role: 'DEF', x: -0.70, z: -0.34, num: 5 },
    { role: 'DEF', x: -0.76, z: 0.00, num: 4 },
    { role: 'DEF', x: -0.70, z: 0.34, num: 6 },
    { role: 'DEF', x: -0.60, z: 0.68, num: 3 },
    { role: 'MID', x: -0.24, z: -0.34, num: 8 },
    { role: 'MID', x: -0.28, z: 0.00, num: 14 },
    { role: 'MID', x: -0.24, z: 0.34, num: 10 },
    { role: 'ATT', x: 0.40, z: -0.24, num: 9 },
    { role: 'ATT', x: 0.40, z: 0.24, num: 11 }
  ]
};
const ball = {
  pos: new THREE.Vector3(0, BALL_R, 0),
  vel: new THREE.Vector3(),
  spin: new THREE.Vector3(),
  owner: null,
  lastKicker: null,
  cooldown: 0,
  held: 0
};

class Player {
  constructor(team, slot, idx, kit, name) {
    this.team = team;              // 1 = home, -1 = away
    this.role = slot.role;
    this.slot = slot;
    this.idx = idx;
    this.name = name;
    this.num = slot.num;
    this.kit = kit;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.facing = new THREE.Vector3(team, 0, 0);
    this.stamina = 1;
    this.baseSpeed = slot.role === 'ATT' ? 7.6 : slot.role === 'MID' ? 7.2 : 6.9;
    this.speed = this.baseSpeed;
    this.capMul = 1;      // the captain's armband is worth a little more
    this.legPhase = Math.random() * 6;
    this.mesh = null;
    this.thinkTimer = Math.random() * 0.2;
    this.kickCd = 0;
    this.holdTimer = 0;
    this.down = 0;          // seconds left lying on the ground
    this.dive = 0;          // goalkeeper dive timer
    this.autoT = 0;         // scripted run (rainbow flick follow-through)
    this.autoV = null;
    this.autoCollect = 0;
    this.slideT = 0;        // sliding challenge on the ground
    this.slideDir = new THREE.Vector3();
    this.slideSpeed = 0;
    this.getUpT = 0;        // standing back up after a slide
    this.lungeT = 0;        // standing tackle lunge
    this.diveDir = 1;
    this.tackleCd = 0;
    this.yellows = 0;
    this.warned = false;   // verbal warning given    // bookings
    this.off = false;    // sent off
    this.kickT = 0;      // kicking leg animation
    this.throwT = 0;     // a keeper who has just thrown it out cannot catch his own throw
    this.emergencyCd = 0;  // last-ditch challenge cooldown
    this.challenge = null; // a lunge that has not resolved yet
    this.dec = null;       // what the decision layer told him to do this interval
    this.decT = Math.random() * 0.3;
    this.lastAction = 'shape';
    this._acted = false;   // one action per frame, guarded
    this.shieldT = 0;      // a skill just pulled off: he cannot be dispossessed
    this.setPiece = null;  // his spot for a corner or goal kick
    this.strike = null;  // the four-phase shot: wind up, contact, follow through, recover
    this.receiveT = 0;   // a lofted ball is on its way to him
    this.receiveAt = null;
    this.celebT = 0;     // goal celebration
    this.celebrateT = 0; // running to the scorer
    this.celebTarget = null;
    this.dir = new THREE.Vector3(team, 0, 0);
  }

  rebuild(kit) {
    if (this.mesh) {
      scene.remove(this.mesh);
      this.mesh.traverse((o) => {
        if (!o.isMesh) return;
        if (o.geometry && o.geometry !== shadowGeo && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();
        if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
      });
    }
    if (this.shadow) { scene.remove(this.shadow); this.shadow.material.dispose(); this.shadow = null; }
    this.kit = kit;
    this.build();
    this.mesh.visible = !this.off;
    return this.mesh;
  }

  build() {
    const g = new THREE.Group();
    const kit = this.kit;
    const idx = this.idx || 0;
    const skins = [kit.skin, 0xc98f5e, 0x8d5a3b, 0xe6b68c];
    const skin = skins[idx % skins.length];
    const ink = kit.text || '#ffffff';
    const shirtMat = new THREE.MeshPhongMaterial({ map: shirtTexture(kit, this.num || idx + 1, this.name), shininess: 14, specular: 0x20242c });
    this.shirtMat = shirtMat;
    const shortMat = new THREE.MeshPhongMaterial({ color: kit.shorts, shininess: 10, specular: 0x15181e });
    const sockMat = new THREE.MeshPhongMaterial({ color: kit.sock, shininess: 8, specular: 0x121418 });
    const skinMat = new THREE.MeshPhongMaterial({ color: skin, shininess: 18, specular: 0x241a12 });
    const bootMat = new THREE.MeshPhongMaterial({ color: kit.boot || 0x101820, shininess: 70, specular: 0x5a616e });
    const trimMat = new THREE.MeshPhongMaterial({ color: new THREE.Color(ink), shininess: 10, specular: 0x15181e });
    const sleeveMat = new THREE.MeshPhongMaterial({ color: kit.shirt, shininess: 14, specular: 0x20242c });

    /* hips carry the shorts and the pivot the whole body hangs from */
    const hips = new THREE.Group();
    hips.position.y = 0.92;
    g.add(hips);
    const pelvis = new THREE.Mesh(capGeo(0.178, 0.20, 10), shortMat);
    pelvis.scale.set(1.2, 1.0, 0.92);
    pelvis.position.y = -0.02;
    pelvis.castShadow = true;
    hips.add(pelvis);

    /* chest: wide and flat with real deltoids, twisting at the waist */
    const torso = new THREE.Group();
    torso.position.y = 0.06;
    hips.add(torso);
    const chest = new THREE.Mesh(capGeo(0.190, 0.13, 12), shirtMat);
    chest.scale.set(1.22, 1.0, 0.76);
    chest.position.y = 0.23;
    chest.castShadow = true;
    torso.add(chest);
    for (const sd of [-1, 1]) {
      const delt = new THREE.Mesh(pgeo('delt', () => new THREE.SphereGeometry(0.088, 10, 8)), shirtMat);
      delt.position.set(sd * 0.198, 0.40, 0);
      delt.scale.set(1.05, 0.95, 0.95);
      torso.add(delt);
    }
    const collar = new THREE.Mesh(pgeo('collar', () => new THREE.TorusGeometry(0.072, 0.017, 6, 14)), trimMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.50;
    torso.add(collar);

    const neck = new THREE.Mesh(capGeo(0.052, 0.07, 8), skinMat);
    neck.position.y = 0.505;
    torso.add(neck);
    const headG = new THREE.Group();
    headG.position.y = 0.55;
    torso.add(headG);
    const faceMat = new THREE.MeshPhongMaterial({ map: faceTexture(skin), shininess: 22, specular: 0x2a1d14 });
    const head = new THREE.Mesh(pgeo('head', () => new THREE.SphereGeometry(0.118, 16, 14)), faceMat);
    head.scale.set(0.95, 1.12, 1.0);
    head.position.y = 0.115;
    head.castShadow = true;
    headG.add(head);
    const hv = idx % 3;
    const hairMat = new THREE.MeshPhongMaterial({ color: [0x1a1410, 0x2b1d12, 0x0f0d0b][hv], shininess: 6, specular: 0x111111 });
    const hair = new THREE.Mesh(pgeo('hair' + hv, () => {
      if (hv === 0) return new THREE.SphereGeometry(0.1245, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
      if (hv === 1) return new THREE.SphereGeometry(0.130, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.64);
      return new THREE.SphereGeometry(0.1215, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.42);
    }), hairMat);
    hair.position.y = 0.125;
    hair.scale.set(0.99, hv === 1 ? 0.94 : 1.02, 1.02);
    headG.add(hair);

    /* arms hang at the sides, with a sleeve, a cuff and a bending elbow */
    const armGroup = (sd) => {
      const arm = new THREE.Group();
      arm.position.set(sd * 0.218, 0.40, 0);
      arm.rotation.z = sd * 0.06;
      const sleeve = new THREE.Mesh(capGeo(0.072, 0.05, 8), sleeveMat);
      sleeve.position.y = -0.075;
      sleeve.castShadow = true;
      arm.add(sleeve);
      const bicep = new THREE.Mesh(capGeo(0.064, 0.09, 8), skinMat);
      bicep.position.y = -0.172;
      arm.add(bicep);
      const elbow = new THREE.Group();
      elbow.position.y = -0.27;
      arm.add(elbow);
      const fore = new THREE.Mesh(capGeo(0.056, 0.15, 8), skinMat);
      fore.position.y = -0.115;
      fore.castShadow = true;
      elbow.add(fore);
      const hand = new THREE.Mesh(pgeo('hand', () => new THREE.SphereGeometry(0.052, 8, 6)), skinMat);
      hand.scale.set(0.8, 1.1, 0.62);
      hand.position.y = -0.235;
      elbow.add(hand);
      torso.add(arm);
      return { arm, elbow };
    };
    const aL = armGroup(-1), aR = armGroup(1);
    this.armL = aL.arm; this.armR = aR.arm;
    this.elbowL = aL.elbow; this.elbowR = aR.elbow;
    this.torso = torso; this.headG = headG; this.hips = hips;

    /* legs: thigh, knee, shin in a sock with a hoop, and a boot that points
       forward instead of sideways */
    const legGroup = (sd) => {
      const leg = new THREE.Group();
      leg.position.set(sd * 0.098, 0, 0);
      const thigh = new THREE.Mesh(capGeo(0.094, 0.28, 8), skinMat);
      thigh.position.y = -0.23;
      thigh.castShadow = true;
      leg.add(thigh);
      const knee = new THREE.Group();
      knee.position.y = -0.46;
      leg.add(knee);
      const shin = new THREE.Mesh(capGeo(0.070, 0.28, 8), sockMat);
      shin.position.y = -0.21;
      shin.castShadow = true;
      knee.add(shin);
      const hoop = new THREE.Mesh(pgeo('hoop', () => new THREE.CylinderGeometry(0.074, 0.074, 0.05, 12, 1, true)), trimMat);
      hoop.position.y = -0.045;
      knee.add(hoop);
      const boot = new THREE.Group();
      boot.position.y = -0.40;
      const upper = new THREE.Mesh(pgeo('bootUp', () => new THREE.BoxGeometry(0.104, 0.08, 0.225)), bootMat);
      upper.position.set(0, 0.022, 0.055);
      upper.castShadow = true;
      boot.add(upper);
      const sole = new THREE.Mesh(pgeo('bootSole', () => new THREE.BoxGeometry(0.112, 0.026, 0.235)), trimMat);
      sole.position.set(0, -0.046, 0.06);
      boot.add(sole);
      knee.add(boot);
      hips.add(leg);
      return { leg, knee };
    };
    const lL = legGroup(-1), lR = legGroup(1);
    this.legL = lL.leg; this.legR = lR.leg;
    this.kneeL = lL.knee; this.kneeR = lR.knee;

    this.mesh = g;
    g.userData.player = this;
    scene.add(g);
    this.shadow = makeBlob(1.15);
    this.shadow.position.set(0, 0.02, 0);
    return g;
  }

  /* a new name and number on the same body: the shirt is the only thing that changes */
  reskin() {
    if (!this.shirtMat) return;
    const old = this.shirtMat.map;
    this.shirtMat.map = shirtTexture(this.kit, this.num || 1, this.name);
    this.shirtMat.needsUpdate = true;
    if (old && old.dispose) old.dispose();
  }

  place(x, z) {
    this.pos.set(x, 0, z);
    this.vel.set(0, 0, 0);
    if (this.mesh) this.mesh.position.set(x, 0, z);
  }

  formationTarget(out) {
    const bx = ball.pos.x, bz = ball.pos.z;
    let fx = this.slot.x, fz = this.slot.z;
    // shift the whole block toward the ball
    const ment = this.team === 1 ? (match.mentality || 'balanced') : 'balanced';
    const mentMul = ment === 'attack' ? 1.28 : ment === 'defend' ? 0.78 : 1;
    const mentBias = ment === 'attack' ? 0.10 : ment === 'defend' ? -0.10 : 0;
    const push = THREE.MathUtils.clamp(bx / HL, -1, 1) * 0.45 * mentMul;
    fx += push + mentBias;
    fz += THREE.MathUtils.clamp(bz / HW, -1, 1) * 0.30;
    if (side(this.team) === -1) fx = -fx;
    const x = THREE.MathUtils.clamp(fx * HL * 0.92, -HL + 3, HL - 3);
    const z = THREE.MathUtils.clamp(fz * HW * 0.86, -HW + 3, HW - 3);
    return out.set(x, 0, z);
  }
}

function buildTeam(team, kit, names) {
  FORMATION.forEach((slot, i) => {
    const p = new Player(team, slot, i, kit, names[i]);
    p.build();
    players.push(p);
  });
}

buildTeam(1, HOME_KIT, HOME_NAMES);
buildTeam(-1, AWAY_KIT, AWAY_NAMES);

/* the referee: black kit, never takes possession, just keeps up with play */
const REF_KIT = { shirt: 0x181c24, shorts: 0x0d1017, sock: 0x181c24, skin: 0xc98f5e, boot: 0x111111, text: '#ffd45e' };
const referee = new Player(0, { role: 'MID', x: 0, z: 0, num: 0 }, 7, REF_KIT, 'Ref');
referee.num = 0;
referee.build();
referee.speed = 6.5;
referee.facing.set(1, 0, 0);

function updateReferee(dt) {
  const tx = THREE.MathUtils.clamp(ball.pos.x * 0.7 - 8 * Math.sign(ball.pos.x || 1), -HL + 6, HL - 6);
  const tz = THREE.MathUtils.clamp(ball.pos.z + 9, -HW + 6, HW - 6);
  steerTo(referee, tx, tz, 0.92, dt);
  integrate(referee, dt);
}

const ringMesh = new THREE.Mesh(
  new THREE.TorusGeometry(0.62, 0.055, 8, 28),
  new THREE.MeshBasicMaterial({ color: 0x62e8ff, transparent: true, opacity: 0.9 })
);
ringMesh.rotation.x = -Math.PI / 2;
ringMesh.position.y = 0.045;
scene.add(ringMesh);

const homeTeam = players.filter(p => p.team === 1);
const awayTeam = players.filter(p => p.team === -1);
let controlled = homeTeam[9];   // striker

/* ---------------------------------------------------------
   match state
   --------------------------------------------------------- */
const match = {
  phase: 'kickoff',      // kickoff | play | halftime | fulltime
  paused: false,
  clock: 0,
  half: 1,
  scoreHome: 0,
  scoreAway: 0,
  restartTimer: 0,
  kickoffTeam: 1,
  kickoffKicker: null,
  started: false,
  kickoffHint: false,
  lastTouchTeam: 1,
  goalFlash: 0,
  goalCam: 0,
  saveCam: 0,        // the push-in on the keeper after a save
  saveGk: null,
  goalScorer: null,
  crowdSurge: 0,
  knockout: false,        // a knockout tie can go to extra time and penalties
  et: 0,                  // 0 none, 1 after the first extra period, 2 after the second
  so: null,               // penalty shootout state
  soWinner: null,         // 1 or -1 once the shootout is decided
  goals: [],              // { team, name, clock } for the scorers list
  mentality: 'balanced',  // defend | balanced | attack: how far the block pushes up
  subsUsed: 0,            // three changes a match
  clips: [],              // recorded goal clips, oldest first, for the highlights reel
  replayClip: null, replayDelay: 0, replayCap: '',
  stats: { shotsH: 0, shotsA: 0, foulsH: 0, foulsA: 0, cardsH: 0, cardsA: 0, possH: 0, possA: 0 },
  an: { h1: { dist: 0, passes: 0, passesOk: 0, duels: 0, duelsWon: 0, stam: 1 },
        h2: { dist: 0, passes: 0, passesOk: 0, duels: 0, duelsWon: 0, stam: 1 } },
  decisions: [],         // recent defensive decisions, newest last: {t, num, team, action, why}
  decConflicts: 0,       // must stay 0: a player never runs two actions at once
  gkRestart: false,      // the keeper is on a goal kick, so a short one is on
  setPiece: false,       // a corner or goal kick is set: everybody holds his spot
  gkShorts: 0, gkLongs: 0,   // how many goal kicks went short / long
  lastGk: null           // { short, to, dist } for the last one
};

let pendingOffside = null;
let offsideExempt = false;   // set by a goal kick, throw-in or corner, cleared by the next ball played   // { player, team, t } set when a pass finds a man in an offside position

/* at a kick off nobody stands in the opponent's half: the front three drop
   behind the halfway line instead of taking their open-play slots */
function kickoffTarget(p, out) {
  let fx = p.slot.x;
  if (p.role === 'ATT') fx = -0.13;
  else if (p.role === 'MID') fx = Math.min(fx, -0.20);
  if (side(p.team) === -1) fx = -fx;
  const x = THREE.MathUtils.clamp(fx * HL * 0.92, -HL + 3, HL - 3);
  const z = THREE.MathUtils.clamp(p.slot.z * HW * 0.86, -HW + 3, HW - 3);
  return out.set(x, 0, z);
}

function resetPositions(kickoffTeam) {
  match.celebrating = false;
  swipeKick = null; penalty = null; showAimCue(false); offsideExempt = false;
  for (const p of players) {
    const t = kickoffTarget(p, new THREE.Vector3());
    p.place(t.x, t.z);
    p.facing.set(side(p.team), 0, 0);
    p.stamina = Math.min(1, p.stamina + 0.35);
    // the away side is the one the difficulty setting tunes
    p.speed = p.baseSpeed * (p.capMul || 1) * (p.team === -1 ? DIFF.speed : 1);
  }
  // the kicking side starts with the ball at the centre spot
  const kicker = players.find(p => p.team === kickoffTeam && p.role === 'MID' && !p.off)
    || players.find(p => p.team === kickoffTeam && p.role !== 'GK' && !p.off);
  ball.pos.set(0, BALL_R, 0);
  ball.vel.set(0, 0, 0);
  ball.owner = null;
  ball.cooldown = 0.2;
  ball.lastKicker = null;
  restart = null;
  pendingOffside = null;
  match.kickoffTeam = kickoffTeam;
  match.started = false;
  match.kickoffHint = false;
  for (const p of players) {
    if (p.team === kickoffTeam || p.off) continue;
    const d = Math.hypot(p.pos.x, p.pos.z);
    if (d < 9.6) {                      // opponents must be outside the centre circle
      const k = d < 0.2 ? 0 : 9.6 / d;
      p.pos.set(p.pos.x * (d < 0.2 ? 1 : k), 0, p.pos.z * (d < 0.2 ? 1 : k) + (d < 0.2 ? 9.6 : 0));
      if (p.mesh) p.mesh.position.set(p.pos.x, 0, p.pos.z);
    }
  }
  if (kicker) {
    kicker.place(-kickoffTeam * 0.9, 0.15);
    kicker.facing.set(kickoffTeam, 0, 0);
    kicker.vel.set(0, 0, 0);
    giveBall(kicker);
    ball.pos.set(0, BALL_R, 0);
  }
  match.kickoffKicker = kicker || null;
  if (kickoffTeam === 1 && kicker) setControlled(kicker);
  ballMesh.position.copy(ball.pos);
}

function setControlled(p) {
  if (!p) return;
  controlled = p;
  document.getElementById('pname').textContent = p.name;
  document.getElementById('pnum').textContent = p.num;
}

/* ---------------------------------------------------------
   ball & kicking
   --------------------------------------------------------- */
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();

function ballTo(target, power, lift, byPlayer) {
  _v1.copy(target).sub(ball.pos);
  _v1.y = 0;
  if (_v1.lengthSq() < 0.0001) _v1.set(side(byPlayer.team), 0, 0);
  _v1.normalize();
  ball.owner = null;
  ball.lastKicker = byPlayer;
  ball.lastTouch = byPlayer || ball.lastTouch;
  ball.cooldown = 0.22;
  ball.vel.set(_v1.x * power, lift, _v1.z * power);
  ball.bend = 0;
  ball.hitPost = 0;
  match.setPiece = false;
  ball.pos.y = Math.max(ball.pos.y, BALL_R + 0.02);
  if (byPlayer && !byPlayer.strike) byPlayer.kickT = 0.34;
  sfx.kick(power);
}

function kickInDirection(dir, power, lift, byPlayer) {
  match.setPiece = false;
  ball.owner = null;
  ball.lastKicker = byPlayer;
  ball.lastTouch = byPlayer || ball.lastTouch;
  ball.cooldown = 0.22;
  ball.vel.set(dir.x * power, lift, dir.z * power);
  ball.pos.y = Math.max(ball.pos.y, BALL_R + 0.02);
  if (byPlayer) byPlayer.kickT = 0.34;
  sfx.kick(power);
}

function shoot(p, mul) {
  if (ball.owner !== p || p.strike) return;
  const blk = offsideBlocker(p);
  const goalX = side(p.team) * HL;
  // pick the side the keeper is not covering, with a little error
  const gk = players.find(o => o.team !== p.team && o.role === 'GK');
  let corner;
  if (gk && Math.abs(gk.pos.z) > 1.0) corner = gk.pos.z > 0 ? -1 : 1;
  else corner = Math.random() < 0.5 ? -1 : 1;
  const spread = 1.7 * (p.team === -1 ? DIFF.error : 1);
  const aimZ = THREE.MathUtils.clamp(
    corner * (GOAL_W / 2 - 0.6) + (Math.random() - 0.5) * spread,
    -GOAL_W / 2 + 0.45, GOAL_W / 2 - 0.45
  );
  const target = _v2.set(goalX, 0.6, aimZ);
  const dist = ball.pos.distanceTo(target);
  const power = THREE.MathUtils.clamp(17 + dist * 0.42, 19, 33) * (mul || 1);
  offsideExempt = false;
  /* the strike is animated in four phases and the ball leaves at contact, not on the keypress */
  startStrike(p, { target: target.clone(), power: power, lift: 1.6 + Math.random() * 1.6, mul: mul || 1, blk: blk });
}

/* ---- the four-phase strike ---- */
const STRIKE = { wind: 0.09, contact: 0.17, follow: 0.31, end: 0.46 };
/* a power shot gets a longer, heavier wind up before the foot arrives */
const STRIKE_HEAVY = { wind: 0.27, contact: 0.41, follow: 0.57, end: 0.76 };
function strikeT(st) { return st && st.heavy ? STRIKE_HEAVY : STRIKE; }

function startStrike(p, shot) {
  if (!p || p.strike) return;
  p.strike = { t: 0, hit: false, shot: shot };
  p.kickT = 0;
}

function releaseStrike(p) {
  const st = p.strike; if (!st || !st.shot) return;
  const sh = st.shot;
  st.shot = null;
  if (ball.owner !== p) return;                      // robbed during the wind up
  if (sh.mul >= 1.05 && ball.pos.distanceTo(sh.target) > 16) slowT = SLOW_LEN;
  ballTo(sh.target, sh.power, sh.lift, p);
  if (sh.blk) { callOffside(p.team, sh.blk); return; }
  if (p.team === 1) match.stats.shotsH++; else match.stats.shotsA++;
  sfx.lift(0.16);
  match.shotCam = 0.85;              // the camera leans in on the strike, then goes back
  if (p === controlled) showHint('Nice shot!', 900);
}

/* ---- headers and volleys: the ball is in the air, so nobody owns it ---- */
const AIR = { head: { contact: 0.03, end: 0.46 },   // the head meets it at once: a header is a contact, not a swing
              volley: { contact: 0.19, end: 0.50 } };

function airStrike(p, mul) {
  if (!p || p.strike || p.air || p.down > 0) return false;
  if (ball.owner) return false;
  const dx = ball.pos.x - p.pos.x, dz = ball.pos.z - p.pos.z;
  const d = Math.hypot(dx, dz), y = ball.pos.y;
  if (y < 0.35 || y > 2.45) return false;
  const header = y > 1.15;
  /* a man can lean or take a step into a ball at head height, so the head is not
     held to the same reach as a foot: this is what a real cross needs */
  if (d > (header ? 2.15 : 1.55)) return false;
  const goalX = side(p.team) * HL;
  const gk = players.find(o => o.team !== p.team && o.role === 'GK');
  const toGoal = Math.hypot(goalX - p.pos.x, ball.pos.z - p.pos.z);
  let target, power, lift;
  if (header) {
    /* head it across the keeper, into the corner he has left */
    let aimZ = gk ? (gk.pos.z > 0 ? -1 : 1) * (GOAL_W / 2 - 0.85) : 0;
    aimZ += (Math.random() - 0.5) * 0.9;
    if (toGoal < 26) {
      target = new THREE.Vector3(goalX, 0.55, THREE.MathUtils.clamp(aimZ, -GOAL_W / 2 + 0.6, GOAL_W / 2 - 0.6));
      power = THREE.MathUtils.clamp(9 + toGoal * 0.42, 9, 19) * (mul || 1);
      lift = 0.4;                                     // a header is driven down, not lobbed
    } else {
      target = new THREE.Vector3(goalX * 0.35, 0, p.pos.z * 0.4);
      power = 13 * (mul || 1); lift = 4.2;            // up and away
    }
  } else {
    if (toGoal < 30) {
      let aimZ = gk ? (gk.pos.z > 0 ? -1 : 1) * (GOAL_W / 2 - 1.0) : 0;
      aimZ += (Math.random() - 0.5) * 1.1;
      target = new THREE.Vector3(goalX, 0.6, THREE.MathUtils.clamp(aimZ, -GOAL_W / 2 + 0.6, GOAL_W / 2 - 0.6));
      power = THREE.MathUtils.clamp(15 + toGoal * 0.45, 15, 27) * (mul || 1);
      lift = 1.4;
    } else {
      target = new THREE.Vector3(goalX * 0.4, 0, p.pos.z * 0.5);
      power = 16 * (mul || 1); lift = 5.0;
    }
  }
  p.air = { t: 0, kind: header ? 'head' : 'volley', hit: false, target, power, lift };
  p.vel.multiplyScalar(0.35);
  p.kickT = 0;
  return true;
}

function releaseAir(p) {
  const a = p.air; if (!a || a.hit) return;
  a.hit = true;
  const dx = ball.pos.x - p.pos.x, dz = ball.pos.z - p.pos.z;
  if (Math.hypot(dx, dz) > (a.kind === 'head' ? 2.45 : 2.0)) return;   // it never came within reach
  /* a header only counts if the ball is still at head height: if it has already
     dropped past his chest there is nothing up there to head */
  if (a.kind === 'head' && ball.pos.y < 1.15) { p.air = null; return; }
  ballTo(a.target, a.power, a.lift, p);
  match.shotCam = 0.85;
  if (p.team === 1) match.stats.shotsH++; else match.stats.shotsA++;
  if (a.kind === 'head') {
    /* the contact is a fraction of a second: hold it so it can be seen */
    slowT = Math.max(slowT, SLOW_LEN * 0.85);
    cameraShake(0.15, 0.18);
    /* the contact is too fast to read at match distance, so it gets the same
       on-screen banner a goal and a save get */
    showBanner('HEADER!', p.name || '');
  } else if (p === controlled) showHint('Volley!', 900);
}

/* how crowded the lane between two points is: 0 is clear, bigger is worse */
function laneRisk(from, to) {
  const dx = to.x - from.x, dz = to.z - from.z;
  const len2 = dx * dx + dz * dz || 1;
  let worst = 0;
  for (const o of players) {
    if (o.off || o.down > 0) continue;
    const t = ((o.pos.x - from.x) * dx + (o.pos.z - from.z) * dz) / len2;
    if (t < 0.06 || t > 0.96) continue;
    const px = from.x + dx * t, pz = from.z + dz * t;
    const d = Math.hypot(o.pos.x - px, o.pos.z - pz);
    if (d < 2.2) worst += (2.2 - d);
  }
  return worst;
}

function pass(p, forward, mul) {
  if (ball.owner !== p) return;
  if (p === controlled) {
    const an = anNow();
    an.passes++;
    ball.lastPass = { by: p, an, t: match.clock };
  }
  let best = null, bestScore = -1e9;
  const press = Math.min(...players.filter(o => o.team !== p.team).map(o => o.pos.distanceTo(p.pos)), 30);
  for (const q of players) {
    if (q.team !== p.team || q === p || q.off) continue;
    const d = q.pos.distanceTo(p.pos);
    if (d < 3.5 || d > 42) continue;
    const fwd = (q.pos.x - p.pos.x) * side(p.team);
    const open = Math.min(...players.filter(o => o.team !== p.team)
      .map(o => o.pos.distanceTo(q.pos)), 30);
    const lane = laneRisk(p.pos, q.pos);          // a man in the lane makes it a bad pass
    /* the man he is actually pointing at gets a big say, so the ball goes where
       he aimed instead of to whoever the numbers liked best */
    const align = ((q.pos.x - p.pos.x) * p.facing.x + (q.pos.z - p.pos.z) * p.facing.z) / Math.max(0.5, d);
    let s = open * 0.9 + fwd * (forward ? 0.85 : 0.35) - Math.abs(q.pos.z - p.pos.z) * 0.15 - lane * 7
          + align * (p === controlled ? 16 : 4);
    // under pressure he looks for the safe ball, in space he looks forward
    if (press < 3.2) s += open * 0.5 - lane * 5;
    if (forward && fwd < -3) s -= 25;
    if (s > bestScore) { bestScore = s; best = q; }
  }
  if (!best) { kickInDirection(p.facing, 13, 0.9, p); return; }
  pendingOffside = isOffside(p, best) ? { player: best, team: p.team, t: 3.0 } : null;
  offsideExempt = false;
  let tgt;
  if (forward) {
    // play it into the space ahead of him, and only if that space is real
    const dir = side(p.team);
    const speed = Math.hypot(best.vel.x, best.vel.z);
    const reach = 6 + Math.min(9, speed * 1.1);
    const cand = new THREE.Vector3(
      THREE.MathUtils.clamp(best.pos.x + dir * reach, -HL + 2, HL - 2), 0,
      THREE.MathUtils.clamp(best.pos.z + best.vel.z * 0.5, -HW + 2, HW - 2)
    );
    const crowded = Math.min(...players.filter(o => o.team !== p.team).map(o => o.pos.distanceTo(cand)), 30);
    tgt = crowded > 2.6 ? cand : best.pos.clone().add(best.vel.clone().multiplyScalar(0.25));
  } else {
    tgt = best.pos.clone().add(best.vel.clone().multiplyScalar(0.2));
  }
  const d = tgt.distanceTo(ball.pos);
  // weight the pass so it arrives with pace instead of dying short
  const pw = THREE.MathUtils.clamp(Math.sqrt(2 * ROLL_DECEL * d) * 1.18, 10, 28) * (mul || 1);
  ballTo(tgt, pw, forward ? 1.0 : 0.30, p);
  /* the man it is meant for runs onto it rather than waiting for it to arrive */
  if (best && !best.receiveT) {
    best.receiveT = Math.max(0.25, d / Math.max(6, pw) + 0.4);
    best.receiveAt = tgt.clone();
  }
}

/* =========================================================
   GESTURE ACTIONS
   Every one of these changes the ball itself (velocity, lift, arc), not just
   the animation. The strike animation is shared, so the player still winds up
   and swings; what differs is what the ball does when the foot arrives.
   ========================================================= */

/* a goal mouth to aim at, on the side the keeper is not covering */
function goalAim(p, inset, y, spread) {
  const goalX = side(p.team) * HL;
  const gk = players.find(o => o.team !== p.team && o.role === 'GK');
  let corner;
  if (gk && Math.abs(gk.pos.z) > 1.0) corner = gk.pos.z > 0 ? -1 : 1;
  else corner = Math.random() < 0.5 ? -1 : 1;
  const jitter = (spread == null ? 1.6 : spread) * (p.team === -1 ? DIFF.error : 1);
  const aimZ = THREE.MathUtils.clamp(
    corner * (GOAL_W / 2 - inset) + (Math.random() - 0.5) * jitter,
    -GOAL_W / 2 + 0.35, GOAL_W / 2 - 0.35);
  return new THREE.Vector3(goalX, y, aimZ);
}

/* every shot gesture goes through here: it needs the ball at his feet, or a ball
   in the air he can head or volley, exactly like the old single shot did */
function shotAction(p, fn) {
  if (!p || p.off || p.down > 0) return false;
  if (ball.owner === p) return fn(p) !== false;
  if (airStrike(p, 1)) return true;
  if (p.pos.distanceTo(ball.pos) < 2.2 && ball.pos.y < 1.2) { giveBall(p); return fn(p) !== false; }
  return false;
}

/* TAP: straight, powerful, natural. Never a lob. */
function normalShot(p, mul) {
  if (!p || p.down > 0) return false;
  if (ball.owner === p) { shoot(p, mul); return true; }
  if (airStrike(p, mul)) return true;
  if (p.pos.distanceTo(ball.pos) < 2.2) { giveBall(p); shoot(p, mul); return true; }
  return false;
}

/* DRAG DOWN: driven, low and fast, for shooting through a gap */
function drivenShot(p, mul) {
  return shotAction(p, (pl) => {
    const target = goalAim(pl, 0.85, 0.32, 1.3);
    const dist = Math.hypot(target.x - ball.pos.x, target.z - ball.pos.z);
    const power = THREE.MathUtils.clamp(24 + dist * 0.55, 26, 44) * (mul || 1);
    offsideExempt = false;
    startStrike(pl, { target: target, power: power, lift: 0.16, mul: mul || 1,
                      blk: offsideBlocker(pl), kind: 'driven' });
    if (pl === controlled) showHint('Driven shot', 700);
  });
}

/* DRAG UP: a real lob, a high arc that drops behind a keeper who has come out */
function lobShot(p, mul) {
  return shotAction(p, (pl) => {
    const goalX = side(pl.team) * HL;
    const gk = players.find(o => o.team !== pl.team && o.role === 'GK');
    const pick = gk && Math.abs(gk.pos.z) > 0.8 ? (gk.pos.z > 0 ? -1 : 1)
                                                : (Math.random() < 0.5 ? -1 : 1);
    const aimZ = THREE.MathUtils.clamp(pick * (GOAL_W / 2 - 0.75) + (Math.random() - 0.5) * 0.8,
      -GOAL_W / 2 + 0.4, GOAL_W / 2 - 0.4);
    const target = new THREE.Vector3(goalX, 0, aimZ);
    const dist = Math.max(4, Math.hypot(target.x - ball.pos.x, target.z - ball.pos.z));
    /* flight time sets the arc: apex = g T^2 / 8, so 1.2 s clears 1.8 m and
       1.8 s clears 4 m, which is what lifts the ball over a keeper off his line */
    const T = THREE.MathUtils.clamp(0.7 + dist * 0.05, 0.85, 1.85) /
              THREE.MathUtils.clamp(mul || 1, 0.8, 1.25);
    const vy = 0.5 * GRAVITY * T;
    const vh = (dist / T) * 1.16;          // air drag eats part of the distance
    offsideExempt = false;
    startStrike(pl, { target: target, power: vh, lift: vy, mul: mul || 1,
                      blk: offsideBlocker(pl), kind: 'lob' });
    if (pl === controlled) showHint('Lob shot', 700);
  });
}

/* DRAG LEFT: the heavy one. Longer wind up, a charge glow, then a faster ball */
function powerShot(p, mul) {
  return shotAction(p, (pl) => {
    const target = goalAim(pl, 0.55, 0.9, 1.1);
    const dist = Math.hypot(target.x - ball.pos.x, target.z - ball.pos.z);
    const power = THREE.MathUtils.clamp(30 + dist * 0.6, 32, 48) * (mul || 1);
    offsideExempt = false;
    startStrike(pl, { target: target, power: power, lift: 2.2, mul: (mul || 1) * 1.15,
                      blk: offsideBlocker(pl), kind: 'power', heavy: true });
    match.powerZoom = 1;                 // the camera pushes in on the strike
    if (pl === controlled) { showHint('POWER SHOT', 900); powerFlash(); }
  });
}

function powerFlash() {
  const el = document.getElementById('bShoot');
  if (!el) return;
  el.classList.add('powerflash');
  setTimeout(() => el.classList.remove('powerflash'), 340);
}

/* DRAG RIGHT: he sells the shot, the ball stays at his feet and he is away */
function fakeShot(p) {
  if (!p || ball.owner !== p || p.strike || p.air || p.down > 0) return false;
  /* the swing without the contact: the leg goes through the whole motion and the
     ball is never released, so play carries on with him still in possession */
  p.strike = { t: 0, hit: false, shot: null, fake: true };
  let fx = p.facing.x, fz = p.facing.z;
  const fl = Math.hypot(fx, fz) || 1;
  fx /= fl; fz /= fl;
  p.vel.x += fz * 3.4;                    // his right, on the ground plane
  p.vel.z += -fx * 3.4;
  p.touchT = 0.2;
  /* a defender who bit is left standing for a moment */
  for (const o of players) {
    if (o.team === p.team || o.off || o.down > 0) continue;
    if (o.pos.distanceTo(p.pos) < 3.4 && Math.random() < 0.65) {
      o.kickCd = Math.max(o.kickCd, 0.4);
      o.vel.multiplyScalar(0.4);
    }
  }
  if (p === controlled) showHint('Fake shot', 700);
  return true;
}

/* the man the lofted ball is aimed at: forward first, in space, and the lane
   matters less than it does on the ground because the ball goes over it */
function loftedTarget(p) {
  let best = null, bestScore = -1e9;
  const press = Math.min(...players.filter(o => o.team !== p.team).map(o => o.pos.distanceTo(p.pos)), 30);
  for (const q of players) {
    if (q.team !== p.team || q === p || q.off || q.role === 'GK') continue;
    const d = q.pos.distanceTo(p.pos);
    if (d < 5 || d > 46) continue;
    const fwd = (q.pos.x - p.pos.x) * side(p.team);
    const open = Math.min(...players.filter(o => o.team !== p.team).map(o => o.pos.distanceTo(q.pos)), 30);
    const lane = laneRisk(p.pos, q.pos);
    let s = open * 0.75 + fwd * 0.75 - Math.abs(q.pos.z - p.pos.z) * 0.1 - lane * 1.6;
    if (press < 3.4) s += open * 0.4;
    if (s > bestScore) { bestScore = s; best = q; }
  }
  return best;
}

/* DRAG UP on PASS: the ball leaves the ground, arcs to the man, and he moves to meet it */
function loftedPass(p, mul) {
  if (!p || p.down > 0) return false;
  if (ball.owner !== p) {
    if (p.pos.distanceTo(ball.pos) < 2.2 && ball.pos.y < 1.2) giveBall(p);
    else return false;
  }
  const q = loftedTarget(p);
  const tgt = new THREE.Vector3();
  if (q) {
    /* an assisted pass is still a pass: a little error, never teleported, never perfect */
    const err = 0.9 + Math.random() * 1.6 * (p.team === -1 ? DIFF.error : 1);
    const ang = Math.random() * Math.PI * 2;
    tgt.set(q.pos.x + Math.cos(ang) * err, 0, q.pos.z + Math.sin(ang) * err);
  } else {
    tgt.set(THREE.MathUtils.clamp(p.pos.x + side(p.team) * 18, -HL + 3, HL - 3), 0,
            THREE.MathUtils.clamp(p.pos.z * 0.8, -HW + 4, HW - 4));
  }
  const d = Math.max(2, Math.hypot(tgt.x - ball.pos.x, tgt.z - ball.pos.z));
  const T = THREE.MathUtils.clamp(0.5 + d * 0.055, 0.55, 1.9) /
            THREE.MathUtils.clamp(mul || 1, 0.8, 1.3);
  let vy = 0.5 * GRAVITY * T;              // real vertical velocity, so it visibly climbs
  let vh = (d / T) * 1.18;
  /* a cross into the box is aimed at a man, not into space: it is struck flat and
     hard so it arrives at HIS head, which is the only way a header can happen */
  const crossing = q && d > 12 && (q.pos.x - p.pos.x) * side(p.team) > 8 &&
                   Math.abs(q.pos.x) > HL * 0.52 && Math.abs(q.pos.z) < HW * 0.72;
  if (crossing) {
    vh = THREE.MathUtils.clamp(d / T, 15, 23);
    const Tc = d / vh;
    const arriveY = 1.85;                  // head height at the man he is aiming at
    vy = (arriveY - BALL_R + 0.5 * GRAVITY * Tc * Tc) / Tc;
  }
  pendingOffside = q && isOffside(p, q) ? { player: q, team: p.team, t: 3.0 } : null;
  offsideExempt = false;
  ballTo(tgt, vh, vy, p);
  if (q) {
    q.receiveT = T + 0.8;                  // he runs onto the landing spot
    q.receiveAt = tgt.clone();
  }
  if (p === controlled) showHint('Lofted pass', 700);
  return true;
}

/* A CROSS: from wide, at a man in the box, struck flat enough to reach his head.
   Without this the AI only ever played the ball along the ground into the box and
   a header could not happen in a real match. */
function crossBall(p) {
  if (!p || p.down > 0 || ball.owner !== p || p.kickCd > 0) return false;
  let best = null, bestScore = -1e9;
  for (const q of players) {
    if (q.team !== p.team || q === p || q.off || q.role === 'GK' || q.down > 0) continue;
    if (Math.abs(q.pos.x) < HL * 0.55 || Math.abs(q.pos.z) > 20) continue;
    const open = Math.min(...players.filter(o => o.team !== p.team).map(o => o.pos.distanceTo(q.pos)), 30);
    const s = open - Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) * 0.12;
    if (s > bestScore) { bestScore = s; best = q; }
  }
  if (!best) return false;
  const tgt = new THREE.Vector3(best.pos.x + best.vel.x * 0.35, 0, best.pos.z + best.vel.z * 0.35);
  const d = Math.max(6, Math.hypot(tgt.x - ball.pos.x, tgt.z - ball.pos.z));
  const vh = THREE.MathUtils.clamp(d / 1.05, 15, 23);
  const T = d / vh;
  const vy = (1.85 - BALL_R + 0.5 * GRAVITY * T * T) / T;   // arrives at his head
  pendingOffside = isOffside(p, best) ? { player: best, team: p.team, t: 3.0 } : null;
  ballTo(tgt, vh, vy, p);
  best.receiveT = T + 0.7;
  best.receiveAt = tgt.clone();
  if (p === controlled) showHint('Cross', 700);
  return true;
}

function clearBall(p) {
  const dir = new THREE.Vector3(side(p.team) * 0.8, 0, (Math.random() - 0.5) * 0.9).normalize();
  kickInDirection(dir, 20, 2.6, p);
}

/* keeper throws it out to a teammate instead of hoofing every time */
/* a keeper who has just let go of it cannot grab his own throw straight back:
   that was the loop that left him standing there holding the ball forever */
function keeperDistribute(gk) {
  /* he looks for a man in space, not simply the nearest shirt, and he prefers
     one who is ahead of him so the throw starts an attack */
  let best = null, bestScore = -1e9;
  const dir = side(gk.team);
  for (const q of players) {
    if (q.team !== gk.team || q === gk || q.role === 'GK' || q.down > 0 || q.off) continue;
    const d = q.pos.distanceTo(gk.pos);
    if (d > 55) continue;
    const open = Math.min(...players.filter(o => o.team !== gk.team)
      .map(o => o.pos.distanceTo(q.pos)), 30);
    const fwd = (q.pos.x - gk.pos.x) * dir;
    const s = open * 1.1 + fwd * 0.5 - d * 0.15;
    if (s > bestScore) { bestScore = s; best = q; }
  }
  if (!best) { clearBall(gk); gk.throwT = 1.0; return; }
  const lead = new THREE.Vector3(best.pos.x + best.vel.x * 0.45, 0, best.pos.z + best.vel.z * 0.45);
  const dist = gk.pos.distanceTo(lead);
  /* a throw is flat and quick, a long one is rolled out along the ground */
  const pw = THREE.MathUtils.clamp(11 + dist * 0.42, 12, 26);
  const lift = dist > 26 ? 3.0 : 0.5;
  ballTo(lead, pw, lift, gk);
  gk.throwT = 1.2;                 // he is out of the catching business for a moment
  gk.kickT = 0.3;
  gk.holdTotal = 0;
  best.receiveT = Math.max(best.receiveT || 0, dist / Math.max(6, pw) + 0.8);
  best.receiveAt = lead.clone();
  match.lastTouchTeam = gk.team;
  if (match.phase === 'play') showHint('Keeper throws it out', 900);
}

/* A goal kick he can play short: a defender or midfielder showing for it with
   room, rolled along the ground so it can be received. If nobody shows, he
   falls back to throwing it long. */
function keeperGoalKick(gk) {
  let best = null, bestScore = -1e9;
  const dir = side(gk.team);
  const why = (match.gkWhy = []);
  for (const q of players) {
    if (q.team !== gk.team || q === gk || q.off || q.down > 0 || q.role === 'GK') continue;
    const d = q.pos.distanceTo(gk.pos);
    why.push({ num: q.num, d: +d.toFixed(1), fwd: +((q.pos.x - gk.pos.x) * dir).toFixed(1) });
    if (d < 6 || d > 24) continue;
    const fwd = (q.pos.x - gk.pos.x) * dir;
    if (fwd < 1.5) continue;                   // never square across his own goal
    const open = Math.min(...players.filter(o => o.team !== gk.team)
      .map(o => o.pos.distanceTo(q.pos)), 30);
    why[why.length - 1].open = +open.toFixed(1);
    if (open < 4.5) continue;                  // marked, so not the short one
    const sc = open * 1.2 - d * 0.25 + fwd * 0.2;
    if (sc > bestScore) { bestScore = sc; best = q; }
  }
  if (!best) return false;
  const lead = new THREE.Vector3(best.pos.x + best.vel.x * 0.35, 0, best.pos.z + best.vel.z * 0.35);
  const dist = gk.pos.distanceTo(lead);
  const pw = THREE.MathUtils.clamp(dist * 1.15, 10, 21);
  ballTo(lead, pw, 0.08, gk);                  // rolled along the ground, to his feet
  best.facing.set(side(gk.team), 0, 0);        // he is turned up the pitch to play
  gk.throwT = 1.0;
  gk.kickT = 0.3;
  gk.holdTotal = 0;
  best.receiveT = Math.max(best.receiveT || 0, dist / Math.max(6, pw) + 0.6);
  best.receiveAt = lead.clone();
  match.lastTouchTeam = gk.team;
  match.lastGk = { short: true, to: best.num, role: best.role, dist: +gk.pos.distanceTo(best.pos).toFixed(1) };
  showHint('Short goal kick', 1000);
  return true;
}

/* how a keeper lets go of it: short off a goal kick when it is on, otherwise
   the long throw he already had */
function keeperRelease(gk) {
  const short = match.gkRestart && Math.random() < 0.55 && keeperGoalKick(gk);
  match.gkRestart = false;
  if (short) { match.gkShorts++; return; }
  match.gkLongs++;
  match.lastGk = { short: false, to: null, role: null, dist: null };
  keeperDistribute(gk);
}

function giveBall(p) {
  const lp = ball.lastPass;
  if (lp && lp.by !== p && lp.by.team === p.team && match.clock - lp.t < 8) lp.an.passesOk++;
  ball.lastPass = null;
  if (p.role === 'GK') { match.gkRestart = false; p.holdTimer = 0; p.holdTotal = 0; }
  ball.owner = p;
  ball.vel.set(0, 0, 0);
  ball.pos.y = BALL_R;
  ball.lastKicker = p;
  ball.lastTouch = p;            // who actually touched it last, for throw-ins and corners
  match.lastTouchTeam = p.team;
  p.receiveT = 0;
  /* a real first touch: the ball settles in front of him from wherever it arrived
     instead of snapping to the carry point */
  if (!p.carry) p.carry = new THREE.Vector3();
  p.carry.set(ball.pos.x, BALL_R, ball.pos.z);
  p.touchT = 0.22;
}

/* ---------------------------------------------------------
   AI
   --------------------------------------------------------- */
const goalHome = new THREE.Vector3(HL, 0, 0);     // home attacks +x
const goalAway = new THREE.Vector3(-HL, 0, 0);

function teamOf(t) { return t === 1 ? homeTeam : awayTeam; }
function nearestToBall(team, exclude) {
  let best = null, bd = 1e9;
  for (const p of players) {
    if (p.team !== team || p === exclude || p.role === 'GK' || p.off) continue;
    const d = p.pos.distanceTo(ball.pos);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

/* ---------------------------------------------------------
   THE DEFENSIVE DECISION
   One place decides what a defender does next: tackle, intercept,
   block, clear, or hold shape. Every AI player re-decides on a short
   staggered timer, and only the winner of that decision runs, so a
   block and a tackle never fight over the same man. The shape work
   underneath is untouched: anything the decision does not cover falls
   through to the formation block at the bottom of thinkAI.
   --------------------------------------------------------- */
const DEC_EVERY = 0.30;

/* where a moving ball can be met, and whether he can get there in time */
function ballMeeting(p, vx, vz, maxT) {
  const vv = vx * vx + vz * vz;
  if (vv < 0.01) return null;
  const px = ball.pos.x - p.pos.x, pz = ball.pos.z - p.pos.z;
  const tc = -(px * vx + pz * vz) / vv;         // time of closest approach
  const t = THREE.MathUtils.clamp(tc, 0, maxT);
  const bx = ball.pos.x + vx * t, bz = ball.pos.z + vz * t;
  const d = Math.hypot(bx - p.pos.x, bz - p.pos.z);
  return { t: t, x: bx, z: bz, d: d, ok: d <= p.speed * t + 0.4 };
}

/* only one man commits to the carrier: the best placed of those close enough */
function bestChallenger(team, carrier) {
  let best = null, bs = 1e9;
  for (const q of players) {
    if (q.team !== team || q.role === 'GK' || q.off || q.down > 0 || q.tackleCd > 0 || q.challenge) continue;
    const gap = q.pos.distanceTo(carrier.pos);
    if (gap > 4.6) continue;
    const c = tackleContact(q, carrier);
    if (!(c.front > -0.15 || gap < 1.3)) continue;
    const s = gap - c.front * 0.9 - (c.ballGap < 1.2 ? 0.8 : 0);
    if (s < bs) { bs = s; best = q; }
  }
  return best;
}

function decideDefence(p) {
  const ownGoalX = -side(p.team) * HL;
  const bsp = Math.hypot(ball.vel.x, ball.vel.z);
  const owner = ball.owner;

  if (owner === p) {
    const pressure = Math.min(...players.filter(o => o.team !== p.team).map(o => o.pos.distanceTo(p.pos)), 20);
    const deep = Math.abs(p.pos.x - ownGoalX) < 34;
    if (deep && pressure < 4.2) {
      return { action: 'clear', why: 'closed down ' + pressure.toFixed(1) + ' m, ' + Math.round(Math.abs(p.pos.x - ownGoalX)) + ' m from our goal' };
    }
    return { action: 'onball', why: 'in possession' };
  }

  /* a shot on its way at our goal: can he get into its path before it passes? */
  if (!owner && bsp > 10 && ball.vel.x * -side(p.team) > 0) {
    const m = ballMeeting(p, ball.vel.x, ball.vel.z, 1.4);
    if (m && m.ok && m.d < 18) {
      return { action: 'block', why: 'shot at ' + Math.round(bsp) + ' m/s, meets its path ' + m.d.toFixed(1) + ' m away in ' + m.t.toFixed(2) + ' s' };
    }
  }

  /* a pass crossing his zone: can he cut it out? */
  if (!owner && bsp > 4 && bsp <= 14) {
    const m = ballMeeting(p, ball.vel.x, ball.vel.z, 1.6);
    if (m && m.ok && m.d < 9 && m.t > 0.05) {
      return { action: 'intercept', why: 'pass at ' + Math.round(bsp) + ' m/s crosses ' + m.d.toFixed(1) + ' m in front of him' };
    }
  }

  if (owner && owner.team !== p.team) {
    const carrier = owner;
    const gap = p.pos.distanceTo(carrier.pos);
    const c = tackleContact(p, carrier);
    if (gap < 4.6 && (c.front > -0.15 || gap < 1.3) && bestChallenger(p.team, carrier) === p) {
      const ang = c.front > 0.45 ? 'front-on' : c.front > -0.15 ? 'side-on' : 'from behind';
      return { action: 'tackle', why: 'carrier ' + gap.toFixed(1) + ' m away, ' + ang + ', ball ' + c.ballGap.toFixed(1) + ' m from his foot' };
    }
    if (nearestToBall(p.team) === p) return { action: 'press', why: 'nearest to the carrier, closing him down' };
    return { action: 'shape', why: 'holding the block' };
  }

  if (!owner && nearestToBall(p.team) === p) return { action: 'press', why: 'nearest to a loose ball' };
  return { action: 'shape', why: 'holding the block' };
}

/* one action per player per frame, and the log that proves it */
function commit(p, action) {
  if (p._acted) match.decConflicts++;
  p._acted = true;
  if (p.lastAction !== action) {
    p.lastAction = action;
    match.decisions.push({ t: +match.clock.toFixed(2), num: p.num, team: p.team, action: action, why: (p.dec && p.dec.why) || '' });
    if (match.decisions.length > 80) match.decisions.shift();
  }
}

function thinkAI(p, dt) {
  if (p.down > 0 || p.off) return;
  if (p.celebrateT > 0) {
    // running to the scorer with his arms up
    p.celebrateT = Math.max(0, p.celebrateT - dt);
    const s2 = p.celebTarget;
    if (s2 && s2 !== p) {
      const ang = (p.num || 1) * 1.7;
      steerTo(p, s2.pos.x + Math.cos(ang) * 1.9, s2.pos.z + Math.sin(ang) * 1.9, 0.85, dt);
      p.facing.set(s2.pos.x - p.pos.x, 0, s2.pos.z - p.pos.z);
      if (p.facing.lengthSq() > 0.001) p.facing.normalize();
    }
    return;
  }
  p.thinkTimer -= dt;
  /* one decision per defender per short interval, staggered so they do not all
     re-think on the same frame */
  p._acted = false;
  p.decT -= dt;
  if (p.decT <= 0) { p.decT = DEC_EVERY * (0.85 + Math.random() * 0.3); p.dec = decideDefence(p); }
  const myGoal = side(p.team) === 1 ? goalHome : goalAway;
  const ownGoal = side(p.team) === 1 ? goalAway : goalHome;

  if (p.role === 'GK') {
    /* committed to a dive: leave his velocity alone so the dive actually carries him */
    if (p.dive > 0) return;
    /* in the keeper drill the pad is the only thing that moves him: his own AI was
       shadowing the ball's line, so standing still saved almost everything */
    if (match.training && TRAIN.kind === 'keeper' && p.team === 1) return;
    const ownX = -side(p.team) * (HL - 1.4);    // HIS goal, not the other one
    const bd = Math.abs(ball.pos.x - ownX);
    /* he stands on the line between the ball and the middle of his goal, and the closer
       the ball is the further off his line he comes: that is what narrows the angle */
    const near = THREE.MathUtils.clamp(1 - bd / 46, 0, 1);
    const off = THREE.MathUtils.clamp(0.8 + 3.4 * near, 0.8, 3.2);
    const gx = THREE.MathUtils.clamp(ownX + side(p.team) * off, -HL + 0.9, HL - 0.9);
    const kz = THREE.MathUtils.clamp(0.30 + 0.55 * near, 0.3, 0.85);
    const tz = THREE.MathUtils.clamp(ball.pos.z * kz, -GOAL_W / 2 - 1.1, GOAL_W / 2 + 1.1);
    steerTo(p, gx, tz, 1.15, dt);
    // rush out for a loose ball in his own box
    if (!ball.owner && Math.sign(ball.pos.x) === -side(p.team) && ball.pos.distanceTo(p.pos) < 9) {
      steerTo(p, ball.pos.x, ball.pos.z, 1.2, dt);
    }
    return;
  }

  /* a set piece holds its shape until the ball is actually played. Without this
     the block drifts back to its open-play slots before the kick is taken, which
     is why the short goal kick never had a man to aim at. */
  if (match.setPiece && p.setPiece && ball.owner !== p) {
    steerTo(p, p.setPiece.x, p.setPiece.z, 0.95, dt);
    return;
  }

  /* a ball arriving at head height from a cross or a lofted pass: whoever gets
     to it first heads it. The man it was aimed at used to be excluded here, so a
     cross could never be headed by the player it was aimed at. */
  if (!ball.owner && !p.air && !p.strike && ball.pos.y > 0.95 && ball.pos.y < 2.5) {
    const ad = Math.hypot(ball.pos.x - p.pos.x, ball.pos.z - p.pos.z);
    if (ad < (ball.pos.y > 1.15 ? 2.15 : 1.6) && Math.random() < dt * 14) { if (airStrike(p, 0.95)) return; }
    /* a cross falling towards him: get under it rather than watch it land */
    if (ball.vel.y < 0 && ad < 7.5) {
      const lead = THREE.MathUtils.clamp((ball.pos.y - 1.75) / Math.max(0.6, -ball.vel.y), 0, 0.45);
      const px = ball.pos.x + ball.vel.x * lead, pz = ball.pos.z + ball.vel.z * lead;
      if (Math.hypot(px - p.pos.x, pz - p.pos.z) < 3.2) { steerTo(p, px, pz, 1.0, dt); return; }
    }
  }

  /* a lofted ball is on its way to him: run onto the landing spot and take it
     down, instead of watching it land */
  /* the kick-off taker, AI or not, stands still until the ball is played */
  if (match.phase === 'kickoff' && !match.started && p === match.kickoffKicker) {
    p.vel.set(0, 0, 0);
    return;
  }
  if (p.receiveT > 0 && !ball.owner) {
    p.receiveT = Math.max(0, p.receiveT - dt);
    const ra = p.receiveAt;
    if (ra) {
      const d = Math.hypot(ra.x - p.pos.x, ra.z - p.pos.z);
      if (d > 0.55) steerTo(p, ra.x, ra.z, 1.0, dt);
      else if (!ball.owner && p.pos.distanceTo(ball.pos) > 0.85 && p.pos.distanceTo(ball.pos) < 24) {
        /* he is already where it is landing: go and meet it rather than wait */
        steerTo(p, ball.pos.x + ball.vel.x * 0.18, ball.pos.z + ball.vel.z * 0.18, 1.0, dt);
      } else p.vel.multiplyScalar(1 - Math.min(1, dt * 6));
      return;
    }
  }
  if (ball.owner === p) {
    // on the ball
    const distGoal = p.pos.distanceTo(myGoal);
    const pressure = Math.min(...players.filter(o => o.team !== p.team).map(o => o.pos.distanceTo(p.pos)), 20);
    /* in his own third and closed down: the decision layer has already called
       it, so get rid of it properly, up the pitch */
    const ownGoalX = -side(p.team) * HL;
    if (p.dec && p.dec.action === 'clear' && p.kickCd <= 0) {
      commit(p, 'clear');
      if (clearBallFor(p)) return;
    }
    const range = p.team === -1 ? DIFF.shootRange : 26;
    if (distGoal < range && Math.abs(p.pos.z) < 26 && Math.random() < dt * 1.1) { shoot(p); return; }
    /* out wide in the last third with a man in the box: put it on his head */
    const wide = Math.abs(p.pos.z) > HW * 0.5;
    const inLastThird = p.pos.x * side(p.team) > HL * 0.5;
    if (wide && inLastThird && p.kickCd <= 0 && Math.random() < dt * 2.2) { if (crossBall(p)) return; }
    if (pressure < 4.2 && Math.random() < dt * 0.9) { pass(p, true); return; }
    if (Math.random() < dt * 0.3) { pass(p, false); return; }
    // dribble toward goal
    const aimZ = THREE.MathUtils.clamp(p.pos.z * 0.7 + (Math.random() - 0.5) * 6, -HW + 5, HW - 5);
    steerTo(p, myGoal.x * 0.86, aimZ, 1.0, dt);
    return;
  }


  /* ONE ACTION AT A TIME. The decision layer has already chosen between tackle,
     intercept, block, clear and holding shape; only the chosen one runs here. */
  const dec = p.dec || { action: 'shape', why: 'holding the block' };

  if (dec.action === 'block') {
    commit(p, 'block');
    const m = ballMeeting(p, ball.vel.x, ball.vel.z, 1.4);
    if (m) steerTo(p, m.x, m.z, 1.12, dt);
    else steerTo(p, ball.pos.x, ball.pos.z, 1.02, dt);
    return;
  }

  if (dec.action === 'intercept') {
    commit(p, 'intercept');
    const m = ballMeeting(p, ball.vel.x, ball.vel.z, 1.6);
    if (m) steerTo(p, m.x, m.z, 1.06, dt);
    else steerTo(p, ball.pos.x, ball.pos.z, 1.0, dt);
    return;
  }

  if (dec.action === 'tackle' || dec.action === 'press') {
    commit(p, dec.action);
    /* press the ball, but run to where it is going rather than where it is */
    let tx = ball.pos.x, tz = ball.pos.z;
    const ballSp = Math.hypot(ball.vel.x, ball.vel.z);
    if (ballSp > 4) {
      const d = Math.hypot(ball.pos.x - p.pos.x, ball.pos.z - p.pos.z);
      const lead = Math.min(1.2, d / Math.max(5, p.speed * 0.9));
      tx += ball.vel.x * lead;
      tz += ball.vel.z * lead;
    }
    steerTo(p, tx, tz, p.team === -1 ? 1.06 * DIFF.press : 1.06, dt);
    if (dec.action !== 'tackle') return;
    // the committed challenge: he is the one man who has chosen to go in
    if (ball.owner && ball.owner.team !== p.team && p.pos.distanceTo(ball.owner.pos) < 1.75) {
      const victim = ball.owner;
      const gapX = victim.pos.x - p.pos.x, gapZ = victim.pos.z - p.pos.z;
      const gap = Math.max(0.3, Math.hypot(gapX, gapZ));
      const closing = (p.vel.x * gapX + p.vel.z * gapZ) / gap;   // must actually be coming at him
      if ((closing > 0.5 || gap < 1.0) && p.tackleCd <= 0) {
        p.tackleCd = 1.15;                      // one attempt, then he has to recover
        const out = tackleOutcome(p, victim, 'stand');
        const c = tackleContact(p, victim);
        if (out === 'win' && c.ballGap <= 1.9) {
          giveBall(p);
          victim.down = victim === controlled ? 0.75 : 1.2;
          victim.vel.set(0, 0, 0);
          victim.kickCd = 0.6;
        } else if (out !== 'miss') {
          deflectBall(p, victim, c);            // a foot in, ball comes off him
        } else {
          p.kickCd = 0.45;
          p.vel.multiplyScalar(0.22);
          victim.kickCd = 0.12;
          if (victim === controlled) victim.vel.multiplyScalar(1.18);
        }
      }
    }
    /* emergency challenge: a carrier bearing down on our goal gets a committed
       one, whether or not the normal press is ready for it */
    if (ball.owner && ball.owner.team !== p.team && (p.emergencyCd || 0) <= 0) {
      const carrier = ball.owner;
      const ownGoalX = -side(p.team) * HL;
      const danger = Math.hypot(carrier.pos.x - ownGoalX, carrier.pos.z) < 22;
      if (danger && p.pos.distanceTo(carrier.pos) < 2.6 && p.stamina > 0.15) {
        p.emergencyCd = 2.4;
        p.stamina = Math.max(0, p.stamina - 0.12);
        p.lungeT = 0.3;
        const c2 = tackleContact(p, carrier);
        const out2 = tackleOutcome(p, carrier, 'slide');
        if (out2 === 'win' && c2.ballGap <= 1.95) {
          giveBall(p);
          carrier.down = 1.0; carrier.vel.set(0, 0, 0); carrier.kickCd = 0.7;
          showHint('Last-ditch tackle', 800);
        } else if (out2 !== 'miss') {
          deflectBall(p, carrier, c2);
        }
      }
    }
    return;
  }

  if (dec.action === 'shape') commit(p, 'shape');
  const t = p.formationTarget(_v1);
  // support runs when our team has the ball
  if (ball.owner && ball.owner.team === p.team) {
    t.x += side(p.team) * (p.role === 'ATT' ? 9 : p.role === 'MID' ? 5 : 1.5);
    t.z += THREE.MathUtils.clamp(ball.pos.z - t.z, -8, 8) * 0.25;
  } else {
    /* out of possession the whole block slides toward the ball and squeezes inside,
       instead of everyone standing on a fixed spot */
    const slide = THREE.MathUtils.clamp(ball.pos.x * 0.34, -13, 13);
    t.x += slide - side(p.team) * (p.role === 'ATT' ? 4.5 : 2);
    const squeeze = p.role === 'DEF' ? 0.38 : 0.24;
    t.z += THREE.MathUtils.clamp(ball.pos.z - t.z, -11, 11) * squeeze;
  }
  t.x = THREE.MathUtils.clamp(t.x, -HL + 4, HL - 4);
  t.z = THREE.MathUtils.clamp(t.z, -HW + 4, HW - 4);
  steerTo(p, t.x, t.z, 0.86, dt);
}

function steerTo(p, x, z, speedMul, dt) {
  const dx = x - p.pos.x, dz = z - p.pos.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.4) { p.vel.multiplyScalar(1 - Math.min(1, dt * 6)); return; }
  const sp = p.speed * speedMul * (0.65 + 0.35 * p.stamina);
  p.vel.x += ((dx / d) * sp - p.vel.x) * Math.min(1, dt * 5.5);
  p.vel.z += ((dz / d) * sp - p.vel.z) * Math.min(1, dt * 5.5);
}

/* ---------------------------------------------------------
   movement + animation
   --------------------------------------------------------- */
function integrate(p, dt) {
  p.pos.x += p.vel.x * dt;
  p.pos.z += p.vel.z * dt;
  const lim = p.role === 'GK' ? HL - 0.8 : HL - 0.6;
  p.pos.x = THREE.MathUtils.clamp(p.pos.x, -lim, lim);
  p.pos.z = THREE.MathUtils.clamp(p.pos.z, -HW + 0.6, HW - 0.6);

  if (p.slideT > 0) {
    p.slideT = Math.max(0, p.slideT - dt);
    p.slideSpeed = Math.max(0, p.slideSpeed - 7.5 * dt);   // grass friction
    p.vel.x = p.slideDir.x * p.slideSpeed;
    p.vel.z = p.slideDir.z * p.slideSpeed;
    if (p.slideT === 0) { p.getUpT = 0.45; p.vel.multiplyScalar(0.2); }
  } else if (p.getUpT > 0) {
    p.getUpT = Math.max(0, p.getUpT - dt);
    p.vel.multiplyScalar(Math.max(0, 1 - dt * 5));
  }
  if (p.lungeT > 0) p.lungeT = Math.max(0, p.lungeT - dt);

  const sp = Math.hypot(p.vel.x, p.vel.z);
  if (sp > 0.35) {
    // he turns through an arc rather than snapping to a new direction
    const want = Math.atan2(p.vel.x, p.vel.z);
    const have = Math.atan2(p.facing.x, p.facing.z);
    let d = want - have;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const maxTurn = (p.role === 'GK' ? 6 : 9) * dt;
    const yaw = have + THREE.MathUtils.clamp(d, -maxTurn, maxTurn);
    p.facing.set(Math.sin(yaw), 0, Math.cos(yaw));
  }

  animatePlayer(p, dt);
}


/* bodies keep each other apart with a soft positional push, not an impulse:
   no bouncing, no launching, and a sliding player keeps his momentum */
function separatePlayers() {
  const R = 0.62;
  for (let i = 0; i < players.length; i++) {
    const a = players[i];
    if (a.off) continue;
    for (let j = i + 1; j < players.length; j++) {
      const b = players[j];
      if (b.off) continue;
      let dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > R * R || d2 < 1e-6) continue;
      const d = Math.sqrt(d2);
      dx /= d; dz /= d;
      const push = (R - d) * 0.5;
      const aw = a.slideT > 0 ? 0.3 : 1, bw = b.slideT > 0 ? 0.3 : 1;
      a.pos.x -= dx * push * aw; a.pos.z -= dz * push * aw;
      b.pos.x += dx * push * bw; b.pos.z += dz * push * bw;
      const rel = (b.vel.x - a.vel.x) * dx + (b.vel.z - a.vel.z) * dz;
      if (rel < 0) {
        const imp = rel * 0.35;
        a.vel.x += dx * imp; a.vel.z += dz * imp;
        b.vel.x -= dx * imp; b.vel.z -= dz * imp;
      }
    }
  }
}

/* ---------------------------------------------------------
   procedural animation
   --------------------------------------------------------- */
function ease(o, k, target, rate, dt) { o[k] += (target - o[k]) * Math.min(1, dt * rate); }

function animatePlayer(p, dt) {
  const mesh = p.mesh;
  if (!mesh) return;
  if (p.off) { mesh.visible = false; return; }
  const sp = Math.hypot(p.vel.x, p.vel.z);
  mesh.position.set(p.pos.x, 0, p.pos.z);
  if (p.shadow) {
    p.shadow.position.set(p.pos.x, 0.02, p.pos.z);
    p.shadow.scale.setScalar(p.down > 0 || p.dive > 0 ? 1.35 : 1.15);
  }
  const yaw = Math.atan2(p.facing.x, p.facing.z);
  /* joints the special poses do not drive settle back to neutral */
  if (p.torso) { ease(p.torso.rotation, 'y', 0, 12, dt); ease(p.torso.rotation, 'x', 0, 12, dt); }
  if (p.elbowL) { ease(p.elbowL.rotation, 'x', -0.16, 12, dt); ease(p.elbowR.rotation, 'x', -0.16, 12, dt); }
  if (p.headG) ease(p.headG.rotation, 'x', 0, 10, dt);

  if (p.down > 0) {
    // on the ground: fall back, slide, then get up
    p.down = Math.max(0, p.down - dt);
    p.downT = (p.downT || 0) + dt;
    const up = p.down < 0.45 ? p.down / 0.45 : 1;
    const fall = Math.min(1, p.downT * 3.4) * up;
    const ang = -1.35 * fall;
    mesh.rotation.y = yaw;
    mesh.rotation.x = ang;
    mesh.rotation.z = 0;
    mesh.position.y = (0.20 - 0.90 * Math.cos(ang)) * fall;
    p.legL.rotation.x = -0.7 * fall; p.legR.rotation.x = 0.45 * fall;
    p.kneeL.rotation.x = 0.9 * fall; p.kneeR.rotation.x = 0.4 * fall;
    p.armL.rotation.x = -1.3 * fall; p.armR.rotation.x = -1.0 * fall;
    p.armL.rotation.z = -0.1; p.armR.rotation.z = 0.1;
    return;
  }
  if (p.slideT > 0 || p.getUpT > 0) {
    const slide = p.slideT > 0;
    const k = slide ? Math.min(1, (0.9 - p.slideT) * 4.5) : Math.min(1, p.getUpT / 0.45);
    const low = slide ? k : (1 - k);
    mesh.rotation.y = yaw;
    mesh.rotation.x = -0.55 * low;
    mesh.rotation.z = 0;
    mesh.position.y = -0.42 * low;
    p.legR.rotation.x = -1.25 * low;
    p.legL.rotation.x = -0.55 * low;
    p.kneeR.rotation.x = 0.35 * low;
    p.kneeL.rotation.x = 0.75 * low;
    p.armL.rotation.x = -0.9 * low;
    p.armR.rotation.x = 0.5 * low;
    p.armL.rotation.z = -0.5 * low;
    p.armR.rotation.z = 0.5 * low;
    return;
  }
  if (p.dive > 0) {
    /* a real dive: he launches, leaves the ground, both arms go for the ball and
       the legs trail. Which way he tips depends on which goal he is facing, so the
       lean is worked out from his own yaw instead of being a fixed sign. */
    p.dive = Math.max(0, p.dive - dt);
    const k = Math.min(1, (0.7 - p.dive) / 0.7);          // 0 at the launch, 1 at full stretch
    const air = Math.sin(Math.min(1, k * 1.15) * Math.PI); // up, then down
    mesh.rotation.y = yaw;
    mesh.rotation.x = 0;
    const lean = (-Math.sin(yaw) * p.diveDir) > 0 ? -1 : 1;
    const dAng = 1.38 * Math.min(1, k * 1.7);
    mesh.rotation.z = lean * dAng;
    mesh.position.y = Math.max(-0.12, 0.62 * air - 0.30 * k);
    const lead = p.diveDir;   // the arm on the side he is going to reaches furthest
    p.armL.rotation.x = -0.45 * k;
    p.armR.rotation.x = -0.45 * k;
    p.armL.rotation.z = -0.20 - (lead < 0 ? 1.45 : 0.55) * k;
    p.armR.rotation.z = 0.20 + (lead > 0 ? 1.45 : 0.55) * k;
    p.elbowL.rotation.x = -0.12; p.elbowR.rotation.x = -0.12;
    p.legL.rotation.x = -0.30 * k; p.legR.rotation.x = 0.55 * k;
    p.kneeL.rotation.x = 0.85 * k; p.kneeR.rotation.x = 0.30 * k;
    return;
  }
  if (p.flickT > 0) {
    // rainbow flick: body arcs over the ball, arms up
    p.flickT = Math.max(0, p.flickT - dt);
    const f = 1 - p.flickT / 0.65;
    mesh.rotation.y = yaw;
    mesh.rotation.x = -0.5 * Math.sin(f * Math.PI);
    mesh.rotation.z = 0;
    mesh.position.y = 0.18 * Math.sin(f * Math.PI);
    p.armL.rotation.x = -1.5 * Math.sin(f * Math.PI);
    p.armR.rotation.x = -1.5 * Math.sin(f * Math.PI);
    p.legL.rotation.x = 0.5 * Math.sin(f * Math.PI);
    p.legR.rotation.x = -0.4 * Math.sin(f * Math.PI);
    return;
  }
  if (p.spinT > 0) {
    // spin: the body swings round to the new facing
    p.spinT = Math.max(0, p.spinT - dt);
    mesh.rotation.y = yaw + Math.PI * (p.spinT / 0.4);
    mesh.rotation.x = 0;
    mesh.rotation.z = 0;
    p.legPhase += sp * dt * 2.4;
    const ss = Math.sin(p.legPhase) * Math.min(0.8, sp / 7);
    p.legL.rotation.x = ss; p.legR.rotation.x = -ss;
    p.kneeL.rotation.x = Math.max(0, -ss) * 0.6;
    p.kneeR.rotation.x = Math.max(0, ss) * 0.6;
    p.armL.rotation.x = -ss * 0.6; p.armR.rotation.x = ss * 0.6;
    return;
  }

  /* upright: running, kicking, keeper ready, celebration */
  mesh.rotation.y = yaw;
  if (p.air) {
    const A = AIR[p.air.kind];
    const t = p.air.t;
    const air = Math.sin(Math.PI * THREE.MathUtils.clamp(t / A.end, 0, 1));
    const k = THREE.MathUtils.clamp(t / A.contact, 0, 1);
    const f = THREE.MathUtils.clamp((t - A.contact) / (A.end - A.contact), 0, 1);
    if (p.air.kind === 'head') {
      mesh.position.y = 0.50 * air;
      ease(mesh.rotation, 'x', -0.12 - 0.50 * k + 0.55 * f, 20, dt);
      ease(p.headG.rotation, 'x', -0.20 - 0.30 * k + 0.45 * f, 22, dt);
      ease(p.armL.rotation, 'x', -0.35, 14, dt);
      ease(p.armR.rotation, 'x', -0.35, 14, dt);
      ease(p.armL.rotation, 'z', -0.95, 14, dt);
      ease(p.armR.rotation, 'z', 0.95, 14, dt);
      ease(p.legL.rotation, 'x', -0.45 - 0.25 * k, 16, dt);
      ease(p.legR.rotation, 'x', 0.30, 16, dt);
      ease(p.kneeL.rotation, 'x', 0.75, 16, dt);
      ease(p.kneeR.rotation, 'x', 0.45, 16, dt);
    } else {
      mesh.position.y = 0.55 * air;
      ease(mesh.rotation, 'x', 0.10 + 0.16 * k, 16, dt);
      ease(mesh.rotation, 'z', -0.16, 14, dt);
      ease(p.legR.rotation, 'x', 0.45 - 2.55 * k + 0.9 * f, 26, dt);
      ease(p.kneeR.rotation, 'x', 0.85 - 0.80 * k, 24, dt);
      ease(p.legL.rotation, 'x', -0.35, 18, dt);
      ease(p.kneeL.rotation, 'x', 0.30, 18, dt);
      ease(p.armL.rotation, 'x', -1.15, 18, dt);
      ease(p.armR.rotation, 'x', 0.65, 18, dt);
      ease(p.armL.rotation, 'z', -0.35, 16, dt);
    }
    return;
  }
  if (p.kickT > 0) p.kickT = Math.max(0, p.kickT - dt);
  if (p.celebT > 0) p.celebT = Math.max(0, p.celebT - dt);

  if (p.lungeT > 0) {
    const lk = Math.sin(Math.min(1, 1 - p.lungeT / 0.34) * Math.PI);
    mesh.rotation.x = -0.18 * lk;
    mesh.position.y = -0.12 * lk;
    p.legR.rotation.x = -1.1 * lk;
    p.kneeR.rotation.x = 0.15 * lk;
    p.legL.rotation.x = 0.35 * lk;
    p.armL.rotation.x = -0.6 * lk;
    p.armR.rotation.x = 0.4 * lk;
    return;
  }

  const isGK = p.role === 'GK';
  const ownGoalX = -side(p.team) * HL;
  const ready = isGK && Math.abs(ball.pos.x - ownGoalX) < 32 && !ball.owner;

  ease(mesh.rotation, 'x', sp > 0.4 ? -Math.min(0.17, sp * 0.021) : (ready ? -0.14 : 0), 7, dt);
  mesh.rotation.z = 0;

  p.legPhase += sp * dt * (isGK ? 2.0 : 2.9);
  const amp = Math.min(1.0, sp / 6.6);
  const sw = Math.sin(p.legPhase) * amp;

  if (p.strike) {
    const t = p.strike.t;
    const ST = strikeT(p.strike);
    if (t < ST.wind) {                          // 1: plant and draw the leg back
      const k = t / ST.wind;
      ease(p.legR.rotation, 'x', 0.62 * k, 26, dt);
      ease(p.kneeR.rotation, 'x', 0.95 * k, 26, dt);
      ease(p.legL.rotation, 'x', -0.26 * k, 22, dt);
      ease(p.armL.rotation, 'x', -0.55 * k, 18, dt);
      ease(p.armR.rotation, 'x', 0.55 * k, 18, dt);
      ease(mesh.rotation, 'x', -0.12 * k, 16, dt);
    } else if (t < ST.contact) {                 // 2: strike, foot through the ball
      const k = (t - ST.wind) / (ST.contact - ST.wind);
      ease(p.legR.rotation, 'x', 0.62 - 1.9 * k, 34, dt);
      ease(p.kneeR.rotation, 'x', 0.95 - 0.85 * k, 30, dt);
      ease(p.legL.rotation, 'x', -0.26 + 0.10 * k, 26, dt);
      ease(p.armL.rotation, 'x', -0.55 - 0.55 * k, 24, dt);
      ease(p.armR.rotation, 'x', 0.55 - 0.25 * k, 24, dt);
      ease(mesh.rotation, 'x', -0.12 + 0.20 * k, 20, dt);
    } else if (t < ST.follow) {                  // 3: follow through, leg up and across
      const k = (t - ST.contact) / (ST.follow - ST.contact);
      ease(p.legR.rotation, 'x', -1.28 - 0.40 * k, 18, dt);
      ease(p.kneeR.rotation, 'x', 0.10 + 0.50 * k, 18, dt);
      ease(p.legL.rotation, 'x', -0.16, 16, dt);
      ease(p.armL.rotation, 'x', -1.10 + 0.30 * k, 16, dt);
      ease(p.armR.rotation, 'x', 0.30, 16, dt);
      ease(mesh.rotation, 'x', 0.08 - 0.05 * k, 14, dt);
    } else {                                     // 4: recover onto the run
      const k = (t - ST.follow) / (ST.end - ST.follow);
      ease(p.legR.rotation, 'x', -1.68 + 1.40 * k, 12, dt);
      ease(p.kneeR.rotation, 'x', 0.60 - 0.40 * k, 12, dt);
      ease(p.legL.rotation, 'x', -0.16 + 0.20 * k, 12, dt);
      ease(p.armL.rotation, 'x', -0.80 + 0.60 * k, 12, dt);
      ease(p.armR.rotation, 'x', 0.30 - 0.20 * k, 12, dt);
      ease(mesh.rotation, 'x', 0.03, 12, dt);
    }
    mesh.position.y = 0;
  } else if (p.kickT > 0) {
    // plant the standing foot, swing the kicking leg, follow through
    const k = 1 - p.kickT / 0.34;
    const swing = Math.sin(Math.min(1, k) * Math.PI);
    ease(p.legR.rotation, 'x', -1.0 * swing, 30, dt);
    ease(p.legL.rotation, 'x', 0.22 * swing, 30, dt);
    ease(p.kneeR.rotation, 'x', 0.15, 26, dt);
    ease(p.kneeL.rotation, 'x', 0.25 * swing, 26, dt);
    ease(p.armL.rotation, 'x', -0.95 * swing, 22, dt);
    ease(p.armR.rotation, 'x', 0.45 * swing, 22, dt);
    ease(p.armL.rotation, 'z', -0.2, 14, dt);
    ease(p.armR.rotation, 'z', 0.2, 14, dt);
    mesh.position.y = 0;
  } else if (p.role === 'GK' && ball.owner === p && p.holdTimer > 0) {
    // holding the ball: both hands up in front of the chest
    ease(p.armL.rotation, 'x', -1.30, 10, dt);
    ease(p.armR.rotation, 'x', -1.30, 10, dt);
    ease(p.armL.rotation, 'z', -0.30, 10, dt);
    ease(p.armR.rotation, 'z', 0.30, 10, dt);
    ease(p.elbowL.rotation, 'x', -1.25, 10, dt);
    ease(p.elbowR.rotation, 'x', -1.25, 10, dt);
    ease(p.legL.rotation, 'x', -0.10, 10, dt);
    ease(p.legR.rotation, 'x', 0.10, 10, dt);
    ease(p.kneeL.rotation, 'x', 0.30, 10, dt);
    ease(p.kneeR.rotation, 'x', 0.28, 10, dt);
    mesh.position.y = 0;
  } else if (ready) {
    ease(p.legL.rotation, 'x', -0.32, 9, dt);
    ease(p.legR.rotation, 'x', 0.32, 9, dt);
    ease(p.kneeL.rotation, 'x', 0.75, 9, dt);
    ease(p.kneeR.rotation, 'x', 0.75, 9, dt);
    ease(p.armL.rotation, 'x', -0.35, 9, dt);
    ease(p.armR.rotation, 'x', -0.35, 9, dt);
    ease(p.armL.rotation, 'z', -1.0, 9, dt);
    ease(p.armR.rotation, 'z', 1.0, 9, dt);
    mesh.position.y = -0.07;
  } else if (p.celebrateT > 0 && p.celebT <= 0) {
    ease(p.armL.rotation, 'x', -2.5, 8, dt);
    ease(p.armR.rotation, 'x', -2.5, 8, dt);
    ease(p.armL.rotation, 'z', -0.4, 8, dt);
    ease(p.armR.rotation, 'z', 0.4, 8, dt);
    ease(p.legL.rotation, 'x', sw * 0.9, 20, dt);
    ease(p.legR.rotation, 'x', -sw * 0.9, 20, dt);
    ease(p.kneeL.rotation, 'x', Math.max(0, -sw) * 0.7, 20, dt);
    ease(p.kneeR.rotation, 'x', Math.max(0, sw) * 0.7, 20, dt);
    mesh.position.y = Math.abs(Math.sin(p.legPhase)) * 0.06 * amp;
  } else if (p.celebT > 0) {
    ease(p.armL.rotation, 'x', -2.75, 7, dt);
    ease(p.armR.rotation, 'x', -2.75, 7, dt);
    ease(p.armL.rotation, 'z', -0.35, 7, dt);
    ease(p.armR.rotation, 'z', 0.35, 7, dt);
    ease(p.legL.rotation, 'x', sw * 0.85, 14, dt);
    ease(p.legR.rotation, 'x', -sw * 0.85, 14, dt);
    ease(p.kneeL.rotation, 'x', Math.max(0, -sw) * 0.6, 14, dt);
    ease(p.kneeR.rotation, 'x', Math.max(0, sw) * 0.6, 14, dt);
    mesh.position.y = Math.abs(Math.sin(p.legPhase)) * 0.05 * amp;
  } else {
    const idle = 1 - Math.min(1, sp / 1.3);
    // longer stride, knees that fold under the body and arms that swing and bend
    ease(p.legL.rotation, 'x', sw * 1.05, 26, dt);
    ease(p.legR.rotation, 'x', -sw * 1.05, 26, dt);
    ease(p.kneeL.rotation, 'x', Math.max(0, -sw) * 1.15 + amp * 0.22, 20, dt);
    ease(p.kneeR.rotation, 'x', Math.max(0, sw) * 1.15 + amp * 0.22, 20, dt);
    ease(p.armL.rotation, 'x', -sw * 0.92, 20, dt);
    ease(p.armR.rotation, 'x', sw * 0.92, 20, dt);
    ease(p.armL.rotation, 'z', -0.13 - amp * 0.10 - idle * 0.04, 14, dt);
    ease(p.armR.rotation, 'z', 0.13 + amp * 0.10 + idle * 0.04, 14, dt);
    ease(p.elbowL.rotation, 'x', -0.16 - amp * 0.95, 16, dt);
    ease(p.elbowR.rotation, 'x', -0.16 - amp * 0.95, 16, dt);
    ease(p.torso.rotation, 'y', sw * 0.13, 16, dt);
    ease(p.headG.rotation, 'x', amp * 0.10, 12, dt);
    // standing still: weight on the balls of the feet, chest rising
    const br = Math.sin(performance.now() * 0.0021 + p.idx) * 0.02 * idle;
    p.torso.rotation.x = br;
    // standing: weight on the balls of the feet, knees soft, arms hanging
    if (idle > 0.02) {
      ease(p.legL.rotation, 'x', -0.05 * idle, 8, dt);
      ease(p.legR.rotation, 'x', 0.05 * idle, 8, dt);
      ease(p.kneeL.rotation, 'x', 0.16 * idle, 8, dt);
      ease(p.kneeR.rotation, 'x', 0.12 * idle, 8, dt);
      ease(p.elbowL.rotation, 'x', -0.26 * idle, 8, dt);
      ease(p.elbowR.rotation, 'x', -0.22 * idle, 8, dt);
    }
    mesh.position.y = Math.abs(Math.sin(p.legPhase)) * 0.045 * amp + br * 0.35 - 0.02 * idle;
  }
}

function updateBallPhysics(dt) {
  if (ball.owner) {
    const p = ball.owner;
    let fx = p.facing.x, fz = p.facing.z;
    if (p.spinT > 0) {
      const a = Math.PI * (p.spinT / 0.4);
      const c = Math.cos(a), s = Math.sin(a);
      const rx = fx * c - fz * s, rz = fx * s + fz * c;
      fx = rx; fz = rz;
    }
    const spd = Math.hypot(p.vel.x, p.vel.z);
    // he pushes the ball further ahead the faster he runs, and it trails him when he cuts
    const lead = 0.52 + Math.min(0.34, spd * 0.055);
    if (!p.carry) p.carry = new THREE.Vector3(ball.pos.x, BALL_R, ball.pos.z);
    const tx = p.pos.x + fx * lead - fz * 0.22;
    const tz = p.pos.z + fz * lead + fx * 0.22;
    // a fresh touch settles into the carry over a moment; an established dribble is tight
    const settle = p.touchT > 0 ? 10 : 22;
    const k = 1 - Math.exp(-settle * dt);
    p.carry.x += (tx - p.carry.x) * k;
    p.carry.z += (tz - p.carry.z) * k;
    /* never let a slow settle leave the ball outside his reach */
    const dcx = p.carry.x - p.pos.x, dcz = p.carry.z - p.pos.z;
    const dc = Math.hypot(dcx, dcz);
    if (dc > 1.45) { p.carry.x = p.pos.x + (dcx / dc) * 1.45; p.carry.z = p.pos.z + (dcz / dc) * 1.45; }
    ball.pos.set(p.carry.x, BALL_R, p.carry.z);
    ball.vel.set(p.vel.x, 0, p.vel.z);
    if (p.touchT > 0) p.touchT = Math.max(0, p.touchT - dt);
    // goalkeeper holds the ball briefly
    if (p.role === 'GK') {
      p.holdTimer += dt;
      /* the catch resolves in his hands: the ball comes up to chest height and
         stays there through the close-up instead of sitting at his feet */
      const lift = Math.min(1, p.holdTimer * 5);
      ball.pos.set(p.pos.x + fx * 0.30, BALL_R + lift * 1.15, p.pos.z + fz * 0.30);
      if (p.holdTimer > (match.saveCam > 0 ? 1.9 : 1.0)) { p.holdTimer = 0; keeperRelease(p); }
      /* the watchdog: however the close up and the re-catches line up, the ball
         never stays in his hands past four seconds of play */
      p.holdTotal = (p.holdTotal || 0) + dt;
      if (p.holdTotal > 4) { p.holdTotal = 0; p.holdTimer = 0; keeperRelease(p); }
    }
  } else if (skill.hold) {
    /* a skill owns the ball: it follows the body, and normal physics is only
       suspended for as long as that animation runs */
    ball.pos.copy(skill.target);
    ball.vel.set(0, 0, 0);
  } else {
    ball.vel.y -= GRAVITY * dt;
    // the frame: a shot that hits a post comes back out, and play goes on
    if (!ball.hitPost && ball.pos.y < GOAL_H + 0.15 &&
        Math.abs(Math.abs(ball.pos.x) - HL) < 0.3 &&
        Math.abs(Math.abs(ball.pos.z) - GOAL_W / 2) < 0.14) {
      ball.hitPost = 1;
      ball.vel.x = -ball.vel.x * 0.55;
      ball.pos.x = Math.sign(ball.pos.x) * (HL - 0.15);
      sfx.post();
    }
    if (ball.bend) {
      // a curled strike keeps bending until it loses its spin
      ball.vel.z += ball.bend * dt;
      ball.bend *= Math.max(0, 1 - dt * 0.8);
    }
    ball.pos.addScaledVector(ball.vel, dt);
    if (ball.pos.y < BALL_R) {
      ball.pos.y = BALL_R;
      if (ball.vel.y < -0.6) { ball.vel.y = -ball.vel.y * 0.5; sfx.bounce(); }
      else ball.vel.y = 0;
      // rolling resistance: a ball slows at a steady rate, not exponentially
      const sp0 = Math.hypot(ball.vel.x, ball.vel.z);
      if (sp0 > 0.01) {
        const dec = Math.min(sp0, ROLL_DECEL * dt);
        ball.vel.x -= (ball.vel.x / sp0) * dec;
        ball.vel.z -= (ball.vel.z / sp0) * dec;
      }
    } else {
      const air = Math.pow(0.72, dt);
      ball.vel.x *= air; ball.vel.z *= air;
    }
    if (ball.vel.lengthSq() < 0.02) ball.vel.set(0, 0, 0);
  }
  ballMesh.position.copy(ball.pos);
  if (ballShadow) {
    const h = Math.max(0, ball.pos.y - BALL_R);
    ballShadow.position.set(ball.pos.x, 0.015, ball.pos.z);
    ballShadow.scale.setScalar(0.7 + h * 0.22);
    ballShadow.material.opacity = Math.max(0.18, 0.8 - h * 0.3);
  }
  if (!ball.owner) {
    const sp = Math.hypot(ball.vel.x, ball.vel.z);
    ballMesh.rotation.z -= (ball.vel.x / Math.max(BALL_R, 1)) * dt * 0.6;
    ballMesh.rotation.x += (ball.vel.z / Math.max(BALL_R, 1)) * dt * 0.6;
    if (sp > 0.1) ballMesh.rotation.y += dt * 0.2;
  } else {
    ballMesh.rotation.y += dt * 6;
  }
}

function updateKeepers(dt) {
  for (const p of players) {
    if (p.role !== 'GK' || p.down > 0 || p.off) continue;
    if (p.dive > 0) continue;
    const ownX = -side(p.team) * HL;
    const dx = ownX - ball.pos.x;               // distance the ball still has to travel
    if (dx * ball.vel.x <= 0) continue;         // not coming at his goal
    const vx = Math.abs(ball.vel.x);
    if (vx < 6) continue;                       // rolling, not a shot
    const d = Math.abs(dx);
    if (d > 26) continue;
    const t = d / vx;                           // time to the line
    if (t < 0.09 || t > 0.78) continue;         // no time to set, or too early to commit
    // he reads the shot imperfectly: a better keeper has the smaller error
    const err = 1.05 / DIFF.keeper;
    const pz = ball.pos.z + ball.vel.z * t + (Math.random() - 0.5) * err;
    if (Math.abs(pz) > GOAL_W / 2 + 1.6) continue;   // going wide, no dive
    const gap = pz - p.pos.z;
    if (Math.abs(gap) < 0.6) continue;          // straight at him: stay big, let him catch it
    p.dive = 0.7;
    p.diveDir = Math.sign(gap) || 1;
    /* the camera goes with him: the push-in starts on the dive, not after it */
    match.saveCam = Math.max(match.saveCam, SAVE_CAM * 1.55);
    match.saveGk = p;
    p.vel.set(0, 0, 0);
    p.vel.z = p.diveDir * THREE.MathUtils.clamp(Math.abs(gap) / 0.5, 2.2, 3.2);
  }
}

function tryPossession(dt) {
  if (skill.hold) return;          // the skill owns the ball until it hands it back
  /* a restart is set: nobody picks the ball up before it is taken, keepers included */
  if (restart || freeKick || penalty) return;
  if (ball.cooldown > 0) { ball.cooldown -= dt; }
  if (ball.owner) {
    // lose the ball if it drifts away
    if (ball.owner.pos.distanceTo(ball.pos) > 1.6) ball.owner = null;
    return;
  }
  const shotSpeed = Math.hypot(ball.vel.x, ball.vel.z);
  let best = null, bd = 1e9;
  for (const p of players) {
    if (p.kickCd > 0 || p.off) continue;
    const isGK = p.role === 'GK';
    if (isGK && p.throwT > 0) continue;          // he has only just thrown it out
    /* the cooldown exists so the man who just kicked it cannot instantly take it
       back. It used to lock out everybody, which let a kicked ball pass straight
       through a defender standing in its path for a fifth of a second. It now
       locks out the kicker only: everyone else can intercept straight away. */
    if (ball.cooldown > 0 && !isGK && p === ball.lastKicker) continue;
    const d = Math.hypot(p.pos.x - ball.pos.x, p.pos.z - ball.pos.z);
    /* a keeper moving into the ball gets a little more of himself behind it: at a
       flat 1.6 m a correctly steered save missed by four centimetres */
    let gkReach = p.dive > 0 ? 1.45 : 1.6;
    if (isGK) {
      const bx = ball.pos.x - p.pos.x, bz = ball.pos.z - p.pos.z;
      const bd = Math.hypot(bx, bz) || 1;
      const closing = (p.vel.x * bx + p.vel.z * bz) / bd;      // how fast he is coming onto it
      if (closing > 0.8) gkReach += Math.min(0.35, 0.14 + closing * 0.035);
    }
    const reach = isGK ? gkReach : 1.2;
    if (d < reach && ball.pos.y < (isGK ? 2.3 : 1.9) && d < bd) { bd = d; best = p; }
  }
  if (best) {
    if (pendingOffside) {
      const pend = pendingOffside;
      pendingOffside = null;
      if (pend.player === best && match.phase === 'play' && !restart && !freeKick && !penalty) {
        callOffside(pend.team, best);
        return;
      }
    }
    const saved = best.role === 'GK' && shotSpeed > 7;
    /* a screamer or a ball at the very edge of his reach is pushed away; anything
       he gets his body behind he holds */
    /* he holds what he gets his body behind. A screamer, a full-stretch dive or a
       ball wide of his body is pushed away; anything he is square behind sticks.
       Reach is unchanged, so a shot into the corner he cannot get to still beats
       him - this only decides what happens once he has a hand on it. */
    const offBody = Math.abs(ball.pos.z - best.pos.z) > 1.15;
    const parry = saved && (shotSpeed > 24 || best.dive > 0 || offBody);
    if (parry) {
      const away = Math.sign(ball.vel.x) || 1;
      ball.pos.x -= away * 0.24;
      ball.vel.x = -away * Math.min(15, shotSpeed * 0.45);
      ball.vel.z = (Math.sign(ball.pos.z - best.pos.z) || 1) * Math.min(7.5, 2.5 + shotSpeed * 0.18);
      ball.vel.y = 3.4;
      ball.cooldown = 0.45;
      ball.lastKicker = best;
      match.lastTouchTeam = best.team;
      match.saveCam = Math.max(match.saveCam, SAVE_CAM); match.saveGk = best;
      showBanner('SAVED!', best.name.toUpperCase());
      say('save');
      sfx.bounce(); sfx.ooh(0.18); match.crowdSurge = 0.6;
      return;
    }
    giveBall(best);
    if (!saved && shotSpeed > 12) {
      /* a hard ball into the feet squirts a little off the boot instead of sticking */
      const ax = ball.pos.x - best.pos.x, az = ball.pos.z - best.pos.z;
      const len = Math.hypot(ax, az) || 1;
      const kick = (Math.random() < 0.5 ? -1 : 1) * Math.min(0.45, shotSpeed * 0.012);
      best.carry.x += (-az / len) * kick;
      best.carry.z += (ax / len) * kick;
      best.touchT = 0.32;
    }
    match.lastTouchTeam = best.team;
    if (best.role === 'GK') best.holdTimer = 0;
    if (saved) {
      match.saveCam = Math.max(match.saveCam, SAVE_CAM); match.saveGk = best;
      showBanner('SAVED!', best.name.toUpperCase());
      say('save');
      sfx.bounce(); sfx.ooh(0.16); match.crowdSurge = 0.5;
    }
  }
}

/* ---------------------------------------------------------
   rules: goals, out of play, clock
   --------------------------------------------------------- */
function checkGoal() {
  if (match.celebrating) return 0;   // one goal per ball in the net
  if (ball.pos.x > HL + 0.25 && Math.abs(ball.pos.z) < GOAL_W / 2 && ball.pos.y < GOAL_H) return sideSwap;
  if (ball.pos.x < -HL - 0.25 && Math.abs(ball.pos.z) < GOAL_W / 2 && ball.pos.y < GOAL_H) return -sideSwap;
  return 0;
}

/* ---------------------------------------------------------
   COMMENTARY
   The lines are recorded separately and dropped into assets/commentary/ with
   the file names listed in COMM. Nothing here makes up audio: if a clip is
   missing the game stays silent and carries on. One voice at a time, a few
   seconds of quiet between lines, and a goal always cuts in.
   --------------------------------------------------------- */
const COMM_DIR = 'assets/commentary/';
const COMM = {
  goal:     ['goal_1', 'goal_2', 'goal_3', 'goal_4'],
  save:     ['save_1', 'save_2', 'save_3'],
  miss:     ['miss_1', 'miss_2', 'miss_3'],
  tackle:   ['tackle_1', 'tackle_2', 'tackle_3'],
  corner:   ['corner_1', 'corner_2'],
  freekick: ['fk_1', 'fk_2'],
  kickoff:  ['kickoff_1', 'kickoff_2'],
  half:     ['half_1'],
  full:     ['full_1', 'full_2'],
  filler:   ['filler_1', 'filler_2', 'filler_3', 'filler_4']
};
const comm = { on: true, clips: {}, until: 0, lastKind: null, quietFor: 0, playing: null, spoken: 0 };

function commClip(key) {
  let a = comm.clips[key];
  if (a === undefined) {
    try {
      a = new Audio(COMM_DIR + key + '.mp3');
      a.preload = 'auto';
      a.addEventListener('error', () => { comm.clips[key] = null; });
      a.addEventListener('ended', () => { if (comm.playing === a) comm.playing = null; });
    } catch (e) { a = null; }
    comm.clips[key] = a;
  }
  return a || null;
}

/* kind: goal | save | miss | tackle | corner | freekick | kickoff | half | full | filler
   urgent: cuts in over whatever is talking (used for a goal) */
function say(kind, urgent) {
  if (!comm.on) return false;
  const now = performance.now() / 1000;
  if (!urgent && now < comm.until) return false;
  const bank = COMM[kind];
  if (!bank || !bank.length) return false;
  const key = bank[(Math.random() * bank.length) | 0];
  const a = commClip(key);
  if (!a) { comm.until = now + 2.0; return false; }   // no file for it: silence
  try {
    if (urgent && comm.playing && comm.playing !== a) { comm.playing.pause(); comm.playing.currentTime = 0; }
    a.currentTime = 0;
    const pr = a.play();
    if (pr && pr.catch) pr.catch(() => {});
    comm.playing = a;
    comm.until = now + 3.2;            // never talks over itself
    comm.lastKind = kind;
    comm.quietFor = 0;
    comm.spoken++;
    return true;
  } catch (e) { return false; }
}

function scoreGoal(team) {
  const scorer = ball.lastKicker;
  if (team === 1) match.scoreHome++; else match.scoreAway++;
  if (scorer) match.goals.push({ team: team, name: scorer.name, clock: Math.round(match.clock) });
  updateScore();
  showBanner('GOAL!', scorer ? scorer.name.toUpperCase() + ' · ' + teamName(1) + ' ' + match.scoreHome + ' - ' + match.scoreAway + ' ' + teamName(-1) : '');
  if (scorer) {
    scorer.celebT = 2.6;
    for (const q of players) {
      if (q.team === scorer.team && q !== scorer && !q.off) {
        q.celebrateT = 2.6;
        q.celebTarget = scorer;
      }
    }
  }
  /* the net takes the impact: the harder the ball, the bigger the swing */
  const hitSpeed = Math.hypot(ball.vel.x, ball.vel.z);
  netHit = { t: 0.9, dur: 0.9, amp: THREE.MathUtils.clamp(0.10 + hitSpeed * 0.018, 0.12, 0.44) };
  match.goalCam = 2.1;
  cameraShake(0.34, 0.35);
  match.goalScorer = scorer;
  match.crowdSurge = 1.6;
  sfx.goal();
  match.phase = 'kickoff';
  match.goalFlash = 0.9;
  // he celebrates where he scored: the kick off reset waits for the celebration
  match.restartTimer = 3.2;
  match.celebrating = true;
  match.kickoffTeam = team === 1 ? -1 : 1;
  say('goal', true);
  /* the clip of what just happened: kept for the replay and the highlights reel */
  const clip = goalClip();
  if (clip) {
    match.replayClip = clip;
    match.replayDelay = 1.7;
    match.replayCap = (scorer ? scorer.name.toUpperCase() + '  ' : '') +
      teamName(1) + ' ' + match.scoreHome + ' - ' + match.scoreAway + ' ' + teamName(-1);
    match.clips.push({ frames: clip, name: scorer ? scorer.name : 'GOAL',
      clock: Math.round(match.clock), score: match.scoreHome + '-' + match.scoreAway });
    while (match.clips.length > REPLAY.maxClips) match.clips.shift();
  }
  ball.owner = null; ball.vel.set(0, 0, 0);
}

/* ---------------------------------------------------------
   restarts: throw-ins, corners, goal kicks
   --------------------------------------------------------- */
let restart = null;   // { type, team, x, z, t }
/* the net swings when the ball hits it and settles: decoration only, no physics */
let netHit = { t: 0, dur: 0.9, amp: 0 };

function teamName(t) { return t === 1 ? teamHomeSel.name : teamAwaySel.name; }

/* corner and goal-kick shape: real bodies in real places, and a short option so
   the taker is not forced to hang one into the box every time */
function setPieceShape(type, team, x, z) {
  for (const q of players) q.setPiece = null;
  const goalX = Math.sign(x || 1) * HL;
  const att = players.filter(q => q.team === team && q.role !== 'GK' && !q.off && q !== controlled);
  const def = players.filter(q => q.team !== team && q.role !== 'GK' && !q.off && q !== controlled);
  const gk = players.find(q => q.team !== team && q.role === 'GK');
  if (type === 'corner') {
    const dir = Math.sign(goalX);
    /* near post, far post, penalty spot, edge of the box, and one short */
    const spots = [[-3.2, 2.4], [-3.2, -2.4], [-11, 0], [-17, 5], [-4.5, z > 0 ? 4.5 : -4.5]];
    att.slice(0, 5).forEach((q, i) => {
      const s2 = spots[i];
      q.pos.set(goalX + dir * s2[0], 0, s2[1]);
      q.vel.set(0, 0, 0);
      q.setPiece = { x: q.pos.x, z: q.pos.z };
    });
    def.slice(0, 5).forEach((q, i) => {
      const s2 = spots[i];
      q.pos.set(goalX + dir * (s2[0] + 0.9), 0, s2[1] * 0.9);
      q.vel.set(0, 0, 0);
      q.setPiece = { x: q.pos.x, z: q.pos.z };
    });
    if (gk) { gk.pos.set(goalX + dir * 1.2, 0, z > 0 ? -1.4 : 1.4); gk.vel.set(0, 0, 0); }
  } else if (type === 'goalkick') {
    const dir = Math.sign(goalX);
    /* two centre backs wide and high, a midfielder short through the middle, a
       full back short and wide (the short goal kick), wingers on the touchlines.
       Distances are measured up the pitch from his own goal line. */
    /* the last spot is the short one, and it is placed in a gap: the markers all
       sit somewhere else, so he is genuinely free for the keeper */
    const spots = [[18, 20], [18, -20], [9, 0], [27, 24], [27, -24], [11, 9]];
    att.slice(0, 6).forEach((q, i) => {
      const s2 = spots[i];
      q.pos.set(goalX - dir * s2[0], 0, s2[1]);
      q.vel.set(0, 0, 0);
      q.setPiece = { x: q.pos.x, z: q.pos.z };
    });
    def.slice(0, 6).forEach((q, i) => {
      const s2 = spots[i];
      if (i === 5) {
        /* the short full back is left free on purpose: his marker drops into the
           box as cover instead of standing on him. Without that, the marking
           leaves nobody clear and the keeper can never play it short. */
        q.pos.set(goalX - dir * 20, 0, 4);
      } else {
        q.pos.set(goalX - dir * (s2[0] - 4), 0, s2[1] * 0.85);
      }
      q.vel.set(0, 0, 0);
      q.setPiece = { x: q.pos.x, z: q.pos.z };
    });
  }
}

function beginRestart(type, team, x, z) {
  pendingOffside = null;
  if (type !== 'goalkick') match.gkRestart = false;
  if (type === 'corner' || type === 'goalkick') { setPieceShape(type, team, x, z); match.setPiece = true; }
  if (type === 'corner') say('corner');
  restart = { type, team, x, z, t: type === 'throw' ? 1.0 : 1.35 };
  ball.owner = null;
  ball.vel.set(0, 0, 0);
  ball.pos.set(x, BALL_R, z);
  ball.cooldown = 2.2;
  ball.lastKicker = null;
  match.lastTouchTeam = team;
  const label = type === 'throw' ? 'Throw-in' : type === 'corner' ? 'Corner'
    : type === 'goalkick' ? 'Goal kick' : type === 'penalty' ? 'Penalty' : 'Free kick';
  showHint(label + ' ' + teamName(team), 1500);
}

function runRestart(dt) {
  if (!restart) return;
  restart.t -= dt;
  const taker = nearestToBall(restart.team);
  if (taker) {
    const side = restart.type === 'corner' ? 0.9 : 0.8;
    const tx = restart.x - Math.sign(restart.x || 1) * side;
    const tz = restart.z - Math.sign(restart.z || 1) * (restart.type === 'goalkick' ? 0 : side);
    steerTo(taker, tx, tz, 1.05, dt);
    integrate(taker, dt);
  }
  if (restart.t > 0) return;
  const r = restart;
  offsideExempt = (r.type === 'goalkick' || r.type === 'throw' || r.type === 'corner');
  restart = null;
  if (!taker) { ball.cooldown = 0.3; return; }
  taker.pos.set(r.x - Math.sign(r.x || 1) * 0.7, 0, r.z - Math.sign(r.z || 1) * (r.type === 'goalkick' ? 0 : 0.7));
  taker.facing.set(side(r.team), 0, 0);
  if (r.type === 'goalkick') {
    const gk = players.find(q => q.team === r.team && q.role === 'GK' && !q.off);
    if (gk) { gk.pos.set(r.x, 0, r.z); giveBall(gk); gk.holdTimer = 0; match.gkRestart = true; }
    else { giveBall(taker); keeperDistribute(taker); }
    ball.cooldown = 0.5;
    return;
  }
  giveBall(taker);
  ball.cooldown = 0.35;
  if (r.type === 'penalty') {
    penalty = { p: taker, t: 0.9 };
    ball.cooldown = 1.4;
    return;
  }
  if (r.type === 'corner' && taker === controlled) {
    ball.cooldown = 0.6;
    armSwipeKick('corner', taker, 'SWIPE TO WHIP IT IN');
    return;
  }
  // a throw is lofted into the nearest teammate, a corner is whipped into the box
  // or, sometimes, played short to the man who came across
  const mate = nearestTeammate(taker);
  if (r.type === 'corner' && Math.random() < 0.3) {
    let short = null, sd = 1e9;
    for (const q of players) {
      if (q.team !== r.team || q === taker || q.off || q.role === 'GK') continue;
      const d = q.pos.distanceTo(ball.pos);
      if (d < sd) { sd = d; short = q; }
    }
    if (short && sd < 9) {
      const dirS = new THREE.Vector3(short.pos.x - ball.pos.x, 0, short.pos.z - ball.pos.z).normalize();
      kickInDirection(dirS, 11, 0.4, taker);
      ball.cooldown = 0.5;
      showHint('Short corner', 900);
      return;
    }
  }
  if (r.type === 'throw') {
    const dir = mate ? new THREE.Vector3(mate.pos.x - ball.pos.x, 0, mate.pos.z - ball.pos.z).normalize()
                     : new THREE.Vector3(side(r.team), 0, 0);
    kickInDirection(dir, 13, 3.4, taker);
  } else {
    const target = new THREE.Vector3(side(r.team) * (HL - 9), 0, (Math.random() - 0.5) * 10);
    ballTo(target, 21, 4.6, taker);
  }
  ball.cooldown = 0.6;
}

function nearestTeammate(p) {
  let best = null, bd = 1e9;
  for (const q of players) {
    if (q.team !== p.team || q === p || q.off || q.role === 'GK') continue;
    const d = q.pos.distanceTo(p.pos);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}

/* a wall of three, 9.15 m from the ball, between it and the goal */
function placeWall(defTeam, at) {
  const goalX = -side(defTeam) * HL;
  const dir = new THREE.Vector3(goalX - at.x, 0, -at.z);
  if (dir.lengthSq() < 0.01) return;
  dir.normalize();
  const perp = new THREE.Vector3(-dir.z, 0, dir.x);
  const men = players
    .filter(q => q.team === defTeam && q.role !== 'GK' && !q.off && q.down <= 0)
    .sort((a, b) => a.pos.distanceTo(at) - b.pos.distanceTo(at))
    .slice(0, 3);
  men.forEach((q, i) => {
    const off = (i - 1) * 0.85;
    q.pos.set(at.x + dir.x * 9.15 + perp.x * off, 0, at.z + dir.z * 9.15 + perp.z * off);
    q.vel.set(0, 0, 0);
    q.facing.set(-dir.x, 0, -dir.z);
  });
}

let penalty = null;   // { p, t, armed }

/* ---------------------------------------------------------
   taking a set piece himself: aim and power by swipe
   --------------------------------------------------------- */
let swipeKick = null;      // { kind, p, armed, auto }
let kAim = 0;              // keyboard aim, -1 .. 1
let sw = null;

function showAimCue(on, text) {
  const el = document.getElementById('aimcue');
  if (!el) return;
  el.classList.toggle('show', !!on);
  const t = document.getElementById('aimtext');
  if (t && text) t.textContent = text;
}
function setAimCue(power, aim) {
  const f = document.getElementById('aimfill'), m = document.getElementById('aimmark');
  if (f) f.style.width = Math.round(Math.min(1, Math.max(0, power)) * 100) + '%';
  if (m) m.style.left = (50 + Math.max(-1, Math.min(1, aim)) * 46) + '%';
}

function armSwipeKick(kind, p, text) {
  swipeKick = { kind: kind, p: p, armed: true, auto: 18 };
  kAim = 0;
  showAimCue(true, (touchOn() ? (text || 'SWIPE UP TO SHOOT') : 'A / D AIM    K STRIKE'));
  setAimCue(0.4, 0);
}

function strikeSetPiece(aim, power, bend) {
  const k = swipeKick;
  if (!k || !k.p) return;
  const p = k.p;
  const goalX = side(p.team) * HL;
  let target, lift;
  if (k.kind === 'corner') {
    target = _v2.set(goalX * 0.62, 0.5, aim * 15);
    lift = 4.6 + power * 1.6;
  } else {
    target = _v2.set(goalX, 0.6, aim * (GOAL_W / 2 - 0.45));
    lift = 1.4 + power * 1.5;
  }
  const dist = ball.pos.distanceTo(target);
  const pw = THREE.MathUtils.clamp(17 + dist * 0.42, 19, 33) * power;
  ballTo(target, pw, lift, p);
  ball.bend = bend * (k.kind === 'corner' ? 6 : 10);
  if (p.team === 1) match.stats.shotsH++; else match.stats.shotsA++;
  if (k.kind === 'penalty') penalty = null;
  swipeKick = null;
  showAimCue(false);
  showHint(k.kind === 'penalty' ? 'Penalty taken' : 'Ball played', 900);
}

/* the swipe itself: up to strike, sideways to place it, curved to bend it */
(function bindSwipe() {
  const cv = renderer.domElement;
  cv.addEventListener('pointerdown', (e) => {
    if (!swipeKick || !swipeKick.armed) return;
    sw = { x0: e.clientX, y0: e.clientY, mx: e.clientX, n: 1 };
  });
  cv.addEventListener('pointermove', (e) => {
    if (!sw) return;
    sw.mx += e.clientX; sw.n++;
    const dy = e.clientY - sw.y0, dx = e.clientX - sw.x0;
    setAimCue((Math.abs(dy) - 30) / 200, dx / 150);
  });
  cv.addEventListener('pointerup', (e) => {
    if (!sw || !swipeKick) { sw = null; return; }
    const x0 = sw.x0, y0 = sw.y0, midX = sw.mx / Math.max(1, sw.n);
    sw = null;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    if (dy > -30) { setAimCue(0.4, 0); return; }        // it has to be an upward swipe
    const power = THREE.MathUtils.clamp((Math.abs(dy) - 30) / 200, 0.25, 1.3);
    const aim = THREE.MathUtils.clamp(dx / 150, -1, 1);
    const bend = THREE.MathUtils.clamp((midX - (x0 + dx / 2)) / 80, -1, 1);
    strikeSetPiece(aim, power, bend);
  });
  cv.addEventListener('pointercancel', () => { sw = null; });
})();

function awardPenalty(team, goalX) {
  const spotX = goalX - Math.sign(goalX) * 11;
  beginRestart('penalty', team, spotX, 0);
  showBanner('PENALTY', teamName(team));
  sfx.whistle();
  sfx.lift(0.2);
}

function outOfPlay() {
  const overX = Math.abs(ball.pos.x) > HL + 0.4;
  const overZ = Math.abs(ball.pos.z) > HW + 0.4;
  if (!overX && !overZ) return;
  if (overX && Math.abs(ball.pos.z) < GOAL_W / 2 && ball.pos.y < GOAL_H) return;   // goal handles it
  const last = match.lastTouchTeam || 1;
  if (overZ) {
    // touchline: throw-in to the other side, from where it crossed
    const z = Math.sign(ball.pos.z) * (HW - 0.3);
    const x = THREE.MathUtils.clamp(ball.pos.x, -HL + 1.5, HL - 1.5);
    beginRestart('throw', -last, x, z);
    return;
  }
  const endSign = Math.sign(ball.pos.x);
  const attTeam = endSign * sideSwap;          // the side attacking that end
  const defTeam = -attTeam;
  if (last === defTeam) {
    const z = Math.sign(ball.pos.z || 1) * (HW - 0.4);
    beginRestart('corner', attTeam, endSign * (HL - 0.4), z);
  } else {
    /* the attacking side put it out over the goal line: a shot that went close */
    if (Math.hypot(ball.vel.x, ball.vel.z) > 12) say('miss');
    beginRestart('goalkick', defTeam, endSign * (HL - 5.5), 0);
  }
}

/* ---------------------------------------------------------
   offside
   --------------------------------------------------------- */
/* a man in an offside position standing in the keeper's line of vision */
function offsideBlocker(striker) {
  const gk = players.find(o => o.team !== striker.team && o.role === 'GK');
  if (!gk) return null;
  const ax = ball.pos.x, az = ball.pos.z;
  const dx = gk.pos.x - ax, dz = gk.pos.z - az;
  const len2 = dx * dx + dz * dz || 1;
  for (const q of players) {
    if (q.team !== striker.team || q === striker || q.off || q.down > 0) continue;
    if (!isOffside(striker, q)) continue;
    const t = ((q.pos.x - ax) * dx + (q.pos.z - az) * dz) / len2;
    if (t < 0.12 || t > 1.05) continue;
    const px = ax + dx * t, pz = az + dz * t;
    if (Math.hypot(q.pos.x - px, q.pos.z - pz) < 2.0) return q;
  }
  return null;
}

function isOffside(passer, receiver) {
  if (!receiver || receiver.team !== passer.team) return false;
  if (match.phase !== 'play' || restart) return false;
  if (offsideExempt) return false;   // no offence direct from a goal kick, throw-in or corner
  const dir = side(passer.team);
  const recX = receiver.pos.x * dir;
  if (recX < 0.5) return false;                     // own half is never offside
  if (recX <= ball.pos.x * dir + 0.35) return false; // level with or behind the ball is onside
  const defs = players.filter(o => o.team !== passer.team && !o.off)
    .map(o => o.pos.x * dir).sort((a, b) => b - a);
  if (defs.length < 2) return false;
  const secondLast = defs[1];
  return recX > secondLast + 0.5;
}

/* the flag only goes up when the offside player actually plays the ball */
function callOffside(team, receiver) {
  showBanner('OFFSIDE', receiver.name.toUpperCase() + ' · ' + teamName(-team) + ' FREE KICK');
  sfx.whistle();
  pendingOffside = null;
  const defTeam = -team;
  ball.owner = null;
  ball.vel.set(0, 0, 0);
  ball.pos.set(receiver.pos.x, BALL_R, receiver.pos.z);
  ball.cooldown = 1.4;
  ball.lastKicker = null;
  match.lastTouchTeam = defTeam;
  const taker = nearestToBall(defTeam);
  if (taker) { taker.pos.set(receiver.pos.x - defTeam * 0.8, 0, receiver.pos.z); giveBall(taker); }
}

/* ---------------------------------------------------------
   cards
   --------------------------------------------------------- */
function mmss(sec) {
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(Math.floor(sec % 60)).padStart(2, '0');
  return mm + ':' + ss;
}

/* the half-time and full-time cards: crests, names, score, period, clock */
function fillMatchCard(prefix, period, clockLabel) {
  const txt = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  txt(prefix + 'NameH', teamHomeSel.name);
  txt(prefix + 'NameA', teamAwaySel.name);
  txt(prefix + 'Score', match.scoreHome + ' - ' + match.scoreAway);
  txt(prefix + 'Clock', clockLabel || clockText());
  txt(prefix + 'Period', period);
  const ch = document.getElementById(prefix + 'CrestH');
  const ca = document.getElementById(prefix + 'CrestA');
  if (ch) ch.style.background = 'linear-gradient(140deg,' + teamHomeSel.crest[0] + ',' + teamHomeSel.crest[1] + ')';
  if (ca) ca.style.background = 'linear-gradient(140deg,' + teamAwaySel.crest[0] + ',' + teamAwaySel.crest[1] + ')';
}

/* the player's own half-by-half numbers: distance run, the stamina he finished on,
   the passes he played and how many found a man, the duels he went into and won.
   All of it read off what the match already does, nothing simulated for the panel. */
function mkAn() { return { dist: 0, passes: 0, passesOk: 0, duels: 0, duelsWon: 0, stam: 1 }; }
function anNow() {
  if (!match.an) match.an = { h1: mkAn(), h2: mkAn() };
  return match.half >= 2 ? match.an.h2 : match.an.h1;
}
function anHtml(both) {
  const a = match.an || { h1: mkAn(), h2: mkAn() };
  const name = (controlled && controlled.name) || 'YOU';
  const row = (label, v1, v2) => '<div class="anr"><span>' + label + '</span><b>' + v1 + '</b>'
    + (both ? '<b>' + v2 + '</b>' : '') + '</div>';
  const head = both
    ? '<div class="anr anh"><span>HALF</span><b>1ST</b><b>2ND</b></div>'
    : '<div class="anr anh"><span>FIRST HALF</span><b>1ST</b></div>';
  const d = (x) => String(Math.round(x.dist));
  const s = (x) => Math.round(x.stam * 100) + '%';
  const p = (x) => x.passesOk + '/' + x.passes;
  const du = (x) => x.duelsWon + '/' + x.duels;
  return '<h4>ANALYSIS \u00b7 ' + name + '</h4>'
    + head
    + row('DISTANCE (m)', d(a.h1), d(a.h2))
    + row('LOWEST STAMINA', s(a.h1), s(a.h2))
    + row('PASSES', p(a.h1), p(a.h2))
    + row('DUELS WON', du(a.h1), du(a.h2));
}

function statsHtml() {
  const st = match.stats;
  const total = Math.max(1, st.possH + st.possA);
  const ph = Math.round(st.possH / total * 100);
  const row = (label, a, b) => '<div class="srow"><b>' + a + '</b><span>' + label + '</span><b>' + b + '</b></div>';
  /* the possession bar is the one wide graphic in the card: on a 320 high phone the
     percentages already say it, so it is dropped there and the card stays short */
  const bar = window.innerHeight > 400 ? '<div class="sbar"><i style="width:' + ph + '%"></i></div>' : '';
  return row('POSSESSION', ph + '%', (100 - ph) + '%')
    + bar
    + row('SHOTS', st.shotsH, st.shotsA)
    + row('FOULS', st.foulsH, st.foulsA)
    + row('CARDS', st.cardsH, st.cardsA)
    + row('GOALS', match.scoreHome, match.scoreAway);
}

function showCard(p, colour) {
  const el = document.getElementById('card');
  const txt = document.getElementById('cardtext');
  if (!el || !txt) return;
  el.classList.remove('yellow', 'red');
  el.classList.add(colour, 'show');
  txt.textContent = colour === 'red' ? 'RED CARD · ' + p.name : 'YELLOW CARD · ' + p.name;
  clearTimeout(showCard._t);
  showCard._t = setTimeout(() => el.classList.remove('show'), 1900);
}

function sendOff(p, cardShown) {
  p.off = true;
  if (p.mesh) p.mesh.visible = false;
  if (!cardShown) showCard(p, 'red');
  sfx.whistle();
  if (p === controlled) switchPlayer();
}

function bookPlayer(p, fromBehind) {
  if (p.team === 1) match.stats.cardsH++; else match.stats.cardsA++;
  p.yellows = (p.yellows || 0) + 1;
  if (p.yellows >= 2) {
    // second caution: the yellow is shown, then the red
    showCard(p, 'yellow');
    setTimeout(() => sendOff(p, true), 850);
    return;
  }
  showCard(p, 'yellow');
}

/* the referee's verbal warning: the first offence is a talking-to, not a card */
function verbalWarning(p) {
  p.warned = true;
  showBanner('VERBAL WARNING', p.name.toUpperCase() + ' · no more');
  showHint('Referee warns ' + p.name, 1400);
  sfx.whistle();
}

/* serious foul play: a reckless challenge from behind gets a straight red */
function straightRed(p) {
  if (p.team === 1) match.stats.cardsH++; else match.stats.cardsA++;
  showCard(p, 'red');
  setTimeout(() => sendOff(p, true), 850);
}

/* ---------------------------------------------------------
   audio (synthesised, no assets)
   --------------------------------------------------------- */
const sfx = (() => {
  let ctx = null, crowd = null, crowdGain = null, master = null, noiseBuf = null;
  let crowdBase = 0.2;   // the bed level for the current screen: full in a match, low in the menus
  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = SETTINGS.sound ? SETTINGS.volume : 0;
    master.connect(ctx.destination);
    // noise buffer
    const len = ctx.sampleRate * 2;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
    // crowd bed
    crowd = ctx.createBufferSource();
    crowd.buffer = noiseBuf; crowd.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 780;
    crowdGain = ctx.createGain(); crowdGain.gain.value = crowdBase;
    crowd.connect(lp); lp.connect(crowdGain); crowdGain.connect(master);
    try { crowd.start(); } catch (e) {}
    loadSamples();
    return ctx;
  }
  function resume() { ensure(); if (ctx && ctx.state === 'suspended') ctx.resume(); }

  /* real recorded sound effects (Mixkit, mixkit.co) with the synth as fallback */
  const SAMPLE_URLS = { kick: './assets/sfx/kick.mp3', bounce: './assets/sfx/bounce.mp3',
    whistle: './assets/sfx/whistle.mp3', crowd: './assets/sfx/crowd.mp3', cheer: './assets/sfx/cheer.mp3' };
  const buffers = {};
  let samplesStarted = false;
  function startCrowdLoop(buf) {
    try { if (crowd) { crowd.stop(); crowd.disconnect(); } } catch (e) {}
    crowd = ctx.createBufferSource(); crowd.buffer = buf; crowd.loop = true;
    crowdGain = ctx.createGain(); crowdGain.gain.value = crowdBase;
    crowd.connect(crowdGain); crowdGain.connect(master);
    try { crowd.start(); } catch (e) {}
  }
  function loadSamples() {
    if (samplesStarted) return;
    samplesStarted = true;
    for (const k in SAMPLE_URLS) {
      fetch(SAMPLE_URLS[k]).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).then(buf => {
        buffers[k] = buf;
        if (k === 'crowd') startCrowdLoop(buf);
      }).catch(() => {});
    }
  }
  function play(name, gain, rate) {
    if (!ctx || !SETTINGS.sound || !buffers[name]) return false;
    const s = ctx.createBufferSource(); s.buffer = buffers[name];
    if (rate) s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = gain;
    s.connect(g); g.connect(master); s.start();
    return true;
  }
  function setVol() { if (master) master.gain.value = SETTINGS.sound ? SETTINGS.volume : 0; }
  /* the crowd bed follows the screen: loud in a match, quiet under the menus */
  function ambient(level, secs) {
    crowdBase = level;
    if (!ctx || !crowdGain) return;
    const t = ctx.currentTime;
    crowdGain.gain.cancelScheduledValues(t);
    crowdGain.gain.setValueAtTime(crowdGain.gain.value, t);
    crowdGain.gain.linearRampToValueAtTime(level, t + (secs || 0.7));
  }
  /* the short "ooh" a crowd makes at a near miss */
  function ooh(amount) {
    if (!ctx || !SETTINGS.sound) return;
    noise(0.6, 0.09, 640);
    if (!crowdGain) return;
    const t = ctx.currentTime, peak = Math.min(0.45, crowdBase + (amount || 0.14));
    crowdGain.gain.cancelScheduledValues(t);
    crowdGain.gain.setValueAtTime(crowdGain.gain.value, t);
    crowdGain.gain.linearRampToValueAtTime(peak, t + 0.18);
    crowdGain.gain.linearRampToValueAtTime(crowdBase, t + 1.4);
  }
  /* the ball off the woodwork: a dead clack, then the crowd */
  function postHit() {
    if (!SETTINGS.sound) return;
    if (!play('bounce', 0.5, 0.72)) burst(240, 0.12, 'triangle', 0.16, 90);
    burst(300, 0.09, 'square', 0.06, 120);
    ooh(0.2);
  }
  function burst(freq, dur, type, gain, slide) {
    if (!ctx || !SETTINGS.sound) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, slide), ctx.currentTime + dur);
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g); g.connect(master); o.start(); o.stop(ctx.currentTime + dur + 0.02);
  }
  function noise(dur, gain, freq) {
    if (!ctx || !SETTINGS.sound || !noiseBuf) return;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 900;
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(); s.stop(ctx.currentTime + dur + 0.02);
  }
  return {
    resume, setVol, ambient, ooh, post: postHit,
    get crowdLevel() { return crowdGain ? +crowdGain.gain.value.toFixed(3) : -1; },
    get state() { return ctx ? ctx.state : 'none'; },
    get loaded() { return Object.keys(buffers); },
    ui() { if (!SETTINGS.sound) return; burst(660, 0.05, 'sine', 0.05, 900); },
    lift(amount) {
      if (!ctx || !SETTINGS.sound || !crowdGain) return;
      const t = ctx.currentTime;
      crowdGain.gain.cancelScheduledValues(t);
      crowdGain.gain.setValueAtTime(crowdGain.gain.value, t);
      crowdGain.gain.linearRampToValueAtTime(Math.min(0.5, crowdBase + (amount || 0.12)), t + 0.25);
      crowdGain.gain.linearRampToValueAtTime(crowdBase, t + 1.8);
    },
    kick(power) {
      if (!SETTINGS.sound) return;
      if (play('kick', Math.min(0.85, 0.3 + power * 0.014), 0.92 + Math.random() * 0.22)) return;
      noise(0.09, Math.min(0.5, 0.14 + power * 0.012), 620); burst(150, 0.07, 'triangle', 0.12, 70);
    },
    bounce() {
      if (!SETTINGS.sound) return;
      if (play('bounce', 0.35, 0.95 + Math.random() * 0.2)) return;
      burst(180, 0.06, 'sine', 0.07, 90);
    },
    whistle(long) {
      if (!SETTINGS.sound) return;
      if (play('whistle', long ? 0.7 : 0.6, long ? 0.78 : 1)) return;
      burst(long ? 1750 : 2100, long ? 0.5 : 0.28, 'square', 0.06, long ? 1900 : 2400);
    },
    goal() {
      if (!SETTINGS.sound) return;
      play('cheer', 0.85);
      burst(520, 0.5, 'sawtooth', 0.08, 900);
      if (crowdGain) {
        const t = ctx.currentTime;
        crowdGain.gain.cancelScheduledValues(t);
        crowdGain.gain.setValueAtTime(crowdGain.gain.value, t);
        crowdGain.gain.linearRampToValueAtTime(0.5, t + 0.35);
        crowdGain.gain.linearRampToValueAtTime(crowdBase, t + 3.2);
      }
    }
  };
})();

/* ---------------------------------------------------------
   HUD helpers
   --------------------------------------------------------- */
const elScore = document.getElementById('score');
const elClock = document.getElementById('clock');
const elBanner = document.getElementById('banner');
const elBannerMain = document.getElementById('bannermain');
const elBannerSub = document.getElementById('bannersub');
const elHint = document.getElementById('hint');
const elStam = document.getElementById('stamfill');
const elStampct = document.getElementById('stampct');
let stamLow = false;
const elFps = document.getElementById('fps');
const miniCv = document.getElementById('minicv');
const miniCtx = miniCv.getContext('2d');
let hintTimer = 0, bannerTimer = 0;

function updateScore() { elScore.textContent = match.scoreHome + ' - ' + match.scoreAway; }

/* put the chosen clubs on the pitch and everywhere their names appear */
function applyTeams() {
  let home = TEAMS.find(t => t.id === SETTINGS.teamHome) || TEAMS[0];
  let away = TEAMS.find(t => t.id === SETTINGS.teamAway) || TEAMS[1];
  if (away.id === home.id) away = TEAMS.find(t => t.id !== home.id);
  const clash = colorGap(home.shirt, away.shirt) < 150;
  const awayKit = clash ? away.alt : away;
  teamHomeSel = home; teamAwaySel = away;

  /* the keepers wear their own colour: far from their own outfield shirt and far
     from the opposition's, and different from each other */
  const GK_KITS = [0xffe14d, 0x141414, 0x8a4fff, 0x00b3b3, 0xff7a1a, 0x9fe870];
  const pickKeeper = (ownShirt, oppShirt, avoid) => {
    let best = GK_KITS[0], bestGap = -1;
    for (const c of GK_KITS) {
      if (avoid != null && c === avoid) continue;
      const g = Math.min(colorGap(c, ownShirt), colorGap(c, oppShirt));
      if (g > bestGap) { bestGap = g; best = c; }
    }
    return best;
  };
  const gkHome = pickKeeper(home.shirt, awayKit.shirt, null);
  const gkAway = pickKeeper(awayKit.shirt, home.shirt, gkHome);
  teamHomeSel.gkShirt = gkHome; teamAwaySel.gkShirt = gkAway;

  for (const p of players) {
    const t = p.team === 1 ? home : awayKit;
    if (p.role === 'GK') {
      const gk = p.team === 1 ? gkHome : gkAway;
      p.rebuild({ shirt: gk, shorts: gk, sock: gk, text: '#101418',
        skin: p.kit.skin, boot: p.kit.boot, short: t.short });
      continue;
    }
    p.rebuild({ shirt: t.shirt, shorts: t.shorts, sock: t.sock, text: t.text,
      skin: p.kit.skin, boot: p.kit.boot, short: t.short });
  }
  drawTeamUI(clash);
}

function crestChip(el, team) {
  if (!el) return;
  el.textContent = team.short;
  el.style.background = 'linear-gradient(160deg,' + team.crest[0] + ',' + team.crest[1] + ')';
  el.style.color = team.text || '#fff';
}

function drawTeamUI(clash) {
  const h = teamHomeSel, a = teamAwaySel;
  const sb = document.querySelectorAll('#sb .crest');
  if (sb[0]) crestChip(sb[0], h);
  if (sb[1]) crestChip(sb[1], a);
  const names = document.querySelectorAll('#sb .tname');
  if (names[0]) names[0].textContent = h.name;
  if (names[1]) names[1].textContent = a.name;
  const om = document.getElementById('omark'); if (om) crestChip(om, a);
  const oc = document.getElementById('ocard');
  if (oc && oc.lastElementChild) oc.lastElementChild.textContent = a.name;
  const tc = document.querySelectorAll('#ovIntro .tcrest');
  if (tc[0]) crestChip(tc[0], h);
  if (tc[1]) crestChip(tc[1], a);
  const tn = document.querySelectorAll('#ovIntro .tname2');
  if (tn[0]) tn[0].textContent = h.name;
  if (tn[1]) tn[1].textContent = a.name;
  const tag = document.querySelector('#ovMenu .tagline');
  if (tag) tag.innerHTML = h.name + ' <i>vs</i> ' + a.name + ' &nbsp;·&nbsp; NIGHT CUP &nbsp;·&nbsp; 11-A-SIDE';
  const note = document.getElementById('teamNote');
  if (note) note.textContent = clash
    ? a.name + ' wear their change kit so the two sides do not clash.'
    : 'Kits are checked so the two sides never clash.';
  refreshTeamPicks();
}

function refreshTeamPicks() {
  for (const col of ['pickHome', 'pickAway']) {
    const box = document.getElementById(col);
    if (!box) continue;
    const selId = col === 'pickHome' ? teamHomeSel.id : teamAwaySel.id;
    [...box.children].forEach(c => c.classList.toggle('sel', c.dataset.id === selId));
  }
}

function buildTeamPickers() {
  for (const col of ['pickHome', 'pickAway']) {
    const box = document.getElementById(col);
    if (!box) continue;
    box.innerHTML = '';
    for (const t of TEAMS) {
      const c = document.createElement('div');
      c.className = 'tcard';
      c.dataset.id = t.id;
      c.innerHTML = '<i>' + t.short + '</i><span>' + t.name + '</span>';
      const chip = c.querySelector('i');
      chip.style.background = 'linear-gradient(160deg,' + t.crest[0] + ',' + t.crest[1] + ')';
      chip.style.color = t.text || '#fff';
      c.onclick = () => {
        if (col === 'pickHome') {
          if (t.id === teamAwaySel.id) { showHint('Pick a different opponent', 1200); return; }
          SETTINGS.teamHome = t.id;
        } else {
          if (t.id === teamHomeSel.id) { showHint('Pick a different team to play', 1200); return; }
          SETTINGS.teamAway = t.id;
        }
        saveSettings();
        applyTeams();
        sfx.ui();
      };
      box.appendChild(c);
    }
  }
}
function showHint(text, ms) { elHint.textContent = text; elHint.classList.add('show'); hintTimer = (ms || 1500) / 1000; }
function showBanner(text, sub, force) {
  /* a drill is not a match: no GOAL, no OFFSIDE, no free-kick banner inside training */
  if ((match.training || trainLaunching) && !force) return;
  /* a header is often headed straight at the keeper, and his save banner used to
     wipe the header banner in the same frame: let the header be seen first */
  if (elBannerMain.textContent === 'HEADER!' && bannerTimer > 1.2 && text !== 'HEADER!') return;
  elBannerMain.textContent = text;
  elBannerSub.textContent = sub || '';
  elBanner.classList.add('show');
  bannerTimer = sub ? 2.0 : 1.5;
}

function clockText() {
  if (match.training) return 'TRAINING';
  if (match.half >= 3) {
    /* extra time reads as real minutes: 90:00 through 120:00 */
    const over = Math.max(0, match.clock - HALF_SECONDS * 2);
    const total = 90 + (over / ET_HALF()) * 15;
    const mm = String(Math.min(120, Math.floor(total))).padStart(2, '0');
    const ss = String(Math.floor((total % 1) * 60)).padStart(2, '0');
    return mm + ':' + ss;
  }
  const t = Math.min(match.clock, HALF_SECONDS * 2);
  const mm = String(Math.floor(t / 60)).padStart(2, '0');
  const ss = String(Math.floor(t % 60)).padStart(2, '0');
  return mm + ':' + ss;
}

function periodLabel() {
  if (match.phase === 'shootout') return 'PENALTIES';
  if (match.half === 3) return 'EXTRA TIME';
  if (match.half === 4) return 'EXTRA TIME';
  return match.half === 1 ? 'FIRST HALF' : 'SECOND HALF';
}

function drawMini() {
  const W = miniCv.width, H = miniCv.height;
  miniCtx.clearRect(0, 0, W, H);
  miniCtx.fillStyle = 'rgba(14,44,26,.85)';
  miniCtx.fillRect(0, 0, W, H);
  miniCtx.strokeStyle = 'rgba(200,225,255,.45)'; miniCtx.lineWidth = 1;
  miniCtx.strokeRect(3, 3, W - 6, H - 6);
  miniCtx.beginPath(); miniCtx.moveTo(W / 2, 3); miniCtx.lineTo(W / 2, H - 3); miniCtx.stroke();
  miniCtx.beginPath(); miniCtx.arc(W / 2, H / 2, 9, 0, Math.PI * 2); miniCtx.stroke();
  const px = (x) => 4 + ((x + HL) / PITCH_L) * (W - 8);
  const pz = (z) => 4 + ((z + HW) / PITCH_W) * (H - 8);
  for (const p of players) {
    miniCtx.fillStyle = p.team === 1 ? '#3b8cff' : '#ffffff';
    if (p === controlled) miniCtx.fillStyle = '#ffd24a';
    miniCtx.beginPath(); miniCtx.arc(px(p.pos.x), pz(p.pos.z), p === controlled ? 2.6 : 1.9, 0, Math.PI * 2); miniCtx.fill();
  }
  miniCtx.fillStyle = '#ffef9f';
  miniCtx.beginPath(); miniCtx.arc(px(ball.pos.x), pz(ball.pos.z), 2.1, 0, Math.PI * 2); miniCtx.fill();
}

/* ---------------------------------------------------------
   input
   --------------------------------------------------------- */
const input = { x: 0, y: 0, sprint: false };
const keys = {};
function anyInput() {
  if (charge && charge.on) return true;
  if (Math.hypot(input.x, input.y) > 0.22) return true;
  for (const k of ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ',
                   'j', 'k', 'l', 'q', 'e', 'r', 't', 'g']) if (keys[k]) return true;
  return false;
}
let stickActive = false, stickId = null, stickBase = { x: 0, y: 0 };
const stickEl = document.getElementById('stick');
const knobEl = document.getElementById('knob');
const stickZone = document.getElementById('stickzone');

function restStick() {
  if (!touchOn()) { stickEl.style.display = 'none'; return; }
  const w = window.innerWidth, h = window.innerHeight;
  stickEl.style.display = 'block';
  stickEl.style.left = Math.round(Math.min(112, w * 0.22)) + 'px';
  stickEl.style.top = Math.round(h < 480 ? h - 152 : h - Math.min(126, h * 0.16)) + 'px';
  knobEl.style.transform = 'translate(-50%,-50%)';
}

function setStick(cx, cy) {
  stickEl.style.display = 'block';
  stickEl.style.left = cx + 'px';
  stickEl.style.top = cy + 'px';
}
function moveKnob(dx, dy) {
  const max = 46;
  const d = Math.hypot(dx, dy);
  const k = d > max ? max / d : 1;
  knobEl.style.transform = `translate(calc(-50% + ${dx * k}px), calc(-50% + ${dy * k}px))`;
  input.x = (dx * k) / max;
  input.y = -(dy * k) / max;
}

stickZone.addEventListener('pointerdown', (e) => {
  sfx.resume();
  stickActive = true; stickId = e.pointerId;
  stickBase = { x: e.clientX, y: e.clientY };
  setStick(e.clientX, e.clientY);
  stickZone.setPointerCapture(e.pointerId);
});
stickZone.addEventListener('pointermove', (e) => {
  if (!stickActive || e.pointerId !== stickId) return;
  moveKnob(e.clientX - stickBase.x, e.clientY - stickBase.y);
});
function endStick(e) {
  if (!stickActive || (e && e.pointerId !== stickId)) return;
  stickActive = false; stickId = null;
  knobEl.style.transform = 'translate(-50%,-50%)';
  input.x = 0; input.y = 0;
  restStick();
}
stickZone.addEventListener('pointerup', endStick);
stickZone.addEventListener('pointercancel', endStick);
window.addEventListener('blur', () => { input.x = 0; input.y = 0; input.sprint = false; for (const k in keys) keys[k] = false; stickActive = false; stickId = null; });
document.addEventListener('visibilitychange', () => { if (document.hidden) { input.x = 0; input.y = 0; input.sprint = false; for (const k in keys) keys[k] = false; stickActive = false; stickId = null; } });

/* ---------- contextual control sets ----------
   The pad shows one set at a time: attack (shoot / pass / through / sprint / switch)
   or defend (tackle / sprint / switch). Possession has to hold for MODE_CONFIRM
   seconds before the layout flips, so a loose ball cannot make it flicker. */
const buttonsEl = document.getElementById('buttons');
const modeChip = document.getElementById('modechip');
let uiMode = 'attack';
let freeKick = null;   // { t, team } restart after a foul
let modeLock = 0;
let modeTeam = 0, modeConfirm = 0;
const MODE_CONFIRM = 0.4;

const ctlStripEl = document.getElementById('ctlstrip');
function drawCtlStrip() {
  if (!ctlStripEl) return;
  const touch = touchOn();
  const atk = uiMode === 'attack';
  const chip = (k, label) => k ? `<span class="chip"><b>${k}</b>${label}</span>` : `<span class="chip">${label}</span>`;
  let html = `<span class="chip mode">${atk ? 'ATTACK' : 'DEFEND'}</span>`;
  if (touch) {
    html += atk
      ? chip(null, 'SHOOT') + chip(null, 'PASS') + chip(null, 'THRU') + chip(null, 'SPRINT') + chip(null, 'SWITCH') + chip(null, 'SWIPE ↑ RAINBOW')
      : chip(null, 'TACKLE') + chip(null, 'SPRINT') + chip(null, 'SWITCH');
  } else {
    html += atk
      ? chip('K', 'SHOOT') + chip('J', 'PASS') + chip('L', 'THRU') + chip('SPACE', 'SPRINT') + chip('Q', 'SWITCH') + chip('R', 'RAINBOW')
      : chip('E', 'TACKLE') + chip('SPACE', 'SPRINT') + chip('Q', 'SWITCH');
  }
  ctlStripEl.innerHTML = html;
}

function applyMode() {
  buttonsEl.classList.toggle('attack', uiMode === 'attack');
  buttonsEl.classList.toggle('defend', uiMode === 'defend');
  if (modeChip) modeChip.textContent = uiMode === 'attack' ? 'ATTACK' : 'DEFEND';
  drawCtlStrip();
  modeLock = 0.18;   // ignore a stray tap on the button that just appeared
}

function updateMode(dt) {
  /* the CLEAR button takes the SHOOT slot while he is in the half his team
     defends, and gives it back the moment he crosses the halfway line */
  if (buttonsEl) {
    const ownHalf = !!controlled && side(controlled.team) * controlled.pos.x < 0;
    buttonsEl.classList.toggle('ownhalf', ownHalf);
  }
  if (modeLock > 0) modeLock = Math.max(0, modeLock - dt);
  let t = 0;
  if (ball.owner) t = ball.owner.team;
  else if (match.lastTouchTeam) t = match.lastTouchTeam;
  if (t !== modeTeam) {
    modeConfirm += dt;
    if (modeConfirm >= MODE_CONFIRM) { modeTeam = t; modeConfirm = 0; }
  } else modeConfirm = 0;
  const next = modeTeam === -1 ? 'defend' : 'attack';
  if (next !== uiMode) { uiMode = next; applyMode(); }
}

function bindBtn(id, onDown, onUp, alwaysLive) {
  const el = document.getElementById(id);
  // SWITCH and SPRINT are drawn in both the attack and the defend set, so the
  // short lock that protects a just-appeared button must not eat their taps
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); if (modeLock > 0 && !alwaysLive) return; sfx.resume(); el.classList.add('on'); onDown && onDown(); });
  const up = (e) => { el.classList.remove('on'); onUp && onUp(); };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('pointerleave', up);
}

/* =========================================================
   PASS and SHOOT: one button each, the drag direction picks the action
     tap PASS   ground pass        drag PASS up    lofted pass
     tap SHOOT  normal shot        drag SHOOT down driven shot
     drag SHOOT up  lob shot       drag SHOOT left  power shot
     drag SHOOT right  fake shot
   The gesture is read from where the finger travelled, and the action fires
   exactly once, on release. A touch that never leaves the button is a tap.
   ========================================================= */
const DRAG_MIN = 13;                 // px of travel before a touch is a drag, not a tap
const charge = { on: false, t: 0, kind: null, gesture: 'tap', count: 0, last: null };
const CHARGE_MAX = 0.9;
const powerEl = document.getElementById('power');
const powerFillEl = document.getElementById('powerfill');
const powerLabelEl = document.getElementById('powerlabel');
const powerPctEl = document.getElementById('powerpct');

const ACTION_LABEL = {
  shoot: { tap: 'SHOT', up: 'LOB SHOT', down: 'DRIVEN SHOT', left: 'FAKE SHOT', right: 'POWER SHOT' },
  pass: { tap: 'GROUND PASS', up: 'LOFTED PASS' },
  through: { tap: 'THROUGH BALL' }
};

function powerShow(kind, gesture) {
  if (!powerEl) return;
  powerEl.classList.add('show');
  powerEl.classList.toggle('act-pass', kind === 'pass');
  powerEl.classList.toggle('act-through', kind === 'through');
  if (powerLabelEl) powerLabelEl.textContent = (ACTION_LABEL[kind] || {})[gesture] || 'POWER';
  if (powerFillEl) powerFillEl.style.width = '0%';
  if (powerPctEl) powerPctEl.textContent = '0%';
}
function powerHide() { if (powerEl) powerEl.classList.remove('show'); }
function powerPaint() {
  const v = Math.min(1, charge.t / CHARGE_MAX);
  if (powerFillEl) powerFillEl.style.width = Math.round(v * 100) + '%';
  if (powerPctEl) powerPctEl.textContent = Math.round(v * 100) + '%';
}

function startCharge(kind) {
  if (charge.on || controlled.down > 0) return;
  charge.on = true; charge.t = 0; charge.kind = kind; charge.gesture = 'tap';
  powerShow(kind, 'tap');
}
function cancelCharge() {
  charge.on = false; charge.kind = null; charge.gesture = 'tap';
  powerHide();
}
/* holding the button still adds weight to whatever the gesture does: a quick tap
   is a clean normal action, a longer hold is struck harder */
function chargeMul() { return 0.9 + Math.min(1, charge.t / CHARGE_MAX) * 0.3; }

/* the direction a drag means on each button. The dominant axis wins, and a dead
   diagonal is not a direction at all: it falls back to the tap action, so a sloppy
   diagonal can never fire a random shot. PASS has only one drag action, so any
   clearly upward travel is a lofted pass and can never become a ground pass. */
function classifyGesture(kind, dx, dy) {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (Math.hypot(dx, dy) < DRAG_MIN) return 'tap';
  if (kind === 'pass') return (dy < 0 && ay >= DRAG_MIN * 0.75 && ay >= ax * 0.55) ? 'up' : 'tap';
  if (kind === 'through') return 'tap';
  if (ay >= ax * 1.15) return dy < 0 ? 'up' : 'down';
  if (ax >= ay * 1.15) return dx < 0 ? 'left' : 'right';
  return 'tap';
}

function releaseCharge(gesture) {
  if (!charge.on) return;
  const mul = chargeMul();
  const kind = charge.kind;
  const g = gesture || charge.gesture || 'tap';
  charge.on = false; charge.kind = null; charge.gesture = 'tap';
  charge.count = (charge.count || 0) + 1;        // one gesture, one action
  charge.last = { kind: kind, gesture: g, mul: mul, held: charge.t };
  powerHide();
  if (kind === 'shoot') {
    if (g === 'down') drivenShot(controlled, mul);
    else if (g === 'up') lobShot(controlled, mul);
    else if (g === 'left') fakeShot(controlled);      // swapped: left is the fake now
    else if (g === 'right') powerShot(controlled, mul); // and right is the power shot
    else normalShot(controlled, mul);
  } else if (kind === 'pass') {
    if (g === 'up') loftedPass(controlled, mul);
    else if (ball.owner === controlled) pass(controlled, false, mul);
  } else if (kind === 'through') {
    if (ball.owner === controlled) pass(controlled, true, mul);
  }
}

/* the gesture pad: the pointer is captured on the button, so dragging off it keeps
   the gesture alive instead of ending it the way a pointerleave used to */
function bindGestureBtn(id, kind) {
  const el = document.getElementById(id);
  if (!el) return;
  let g = null;
  const clearDirs = () => el.classList.remove('dir-up', 'dir-down', 'dir-left', 'dir-right');
  const paint = (dir) => {
    clearDirs();
    if (dir !== 'tap') el.classList.add('dir-' + dir);
    if (powerLabelEl) powerLabelEl.textContent = (ACTION_LABEL[kind] || {})[dir] || 'POWER';
  };
  const down = (e) => {
    if (modeLock > 0) return;
    if (g) return;                                   // one finger, one gesture
    e.preventDefault();
    sfx.resume();
    el.classList.add('on');
    try { el.setPointerCapture(e.pointerId); } catch (_) { /* capture is best effort */ }
    g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dir: 'tap' };
    startCharge(kind);
    paint('tap');
  };
  const move = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const dir = classifyGesture(kind, e.clientX - g.x0, e.clientY - g.y0);
    if (dir !== g.dir) { g.dir = dir; paint(dir); }
  };
  const up = (e) => {
    if (!g || (e && e.pointerId !== g.id)) return;
    const dir = g.dir;
    g = null;
    el.classList.remove('on');
    clearDirs();
    releaseCharge(dir);
  };
  const cancel = (e) => {
    if (!g || (e && e.pointerId !== g.id)) return;
    g = null;
    el.classList.remove('on');
    clearDirs();
    cancelCharge();
  };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', cancel);
  /* a captured pointer already comes back to the element; these window listeners
     only matter on the odd browser that refuses capture */
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
}

bindGestureBtn('bShoot', 'shoot');
bindGestureBtn('bPass', 'pass');
bindBtn('bThrough', () => startCharge('through'), () => releaseCharge());
/* SPRINT is the big button now: hold to sprint, and a short tap switches player
   when he is not on the ball. The switch fires on release so a sprint hold can
   never switch by accident, and it never fires while he has the ball. */
const sprintPress = { on: false, t: 0 };
bindBtn('bSprint',
  () => { sprintPress.on = true; sprintPress.t = performance.now(); input.sprint = true; },
  () => {
    sprintPress.on = false;
    input.sprint = false;      // releasing SPRINT only stops the sprint
  }, true);
bindBtn('bSwitch', () => switchPlayer(), null, true);
/* TACKLE: tap for a standing tackle, hold past 0.3 s for a hard tackle */
const tackleHold = { on: false, t: 0 };
bindBtn('bClear', () => clearAway(), null, true);
bindBtn('bTackle',
  () => { tackleHold.on = true; tackleHold.t = performance.now(); },
  () => {
    if (!tackleHold.on) return;
    tackleHold.on = false;
    const held = (performance.now() - tackleHold.t) / 1000;
    if (held >= 0.3) hardTackle(); else doTackle();
  });

let lastSwitched = null;
let switchFreeze = 0;        // after SWITCH on the ball the carrier stays with the AI for a moment
let lastOwnerSeen = null;

function switchPlayer() {
  const pool = homeTeam.filter(p => p !== controlled && p.role !== 'GK' && p.down <= 0 && !p.off);
  if (!pool.length) return;
  const dir = side(1);
  const attacking = ball.owner && ball.owner.team === 1;
  const carrier = ball.owner;
  let best = null, bs = -1e9;
  for (const p of pool) {
    const dBall = p.pos.distanceTo(ball.pos);
    const dBallC = carrier ? p.pos.distanceTo(carrier.pos) : dBall;
    const fwd = (p.pos.x - ball.pos.x) * dir;
    const goalSide = fwd < 0 ? 1 : 0;
    const space = Math.min(14, Math.min(...players.filter(o => o.team !== p.team).map(o => o.pos.distanceTo(p.pos))));
    let s;
    if (attacking) {
      // the most useful man for the next ball: ahead of play, in space, not crowded out
      s = fwd * 0.8 - dBall * 0.45 + space * 0.55;
    } else {
      // the man best placed to challenge: close to the carrier, goal-side of the ball
      s = -dBallC * 1.0 + goalSide * 6 + space * 0.15;
    }
    if (p === lastSwitched) s -= 7;           // do not bounce between the same two men
    if (s > bs) { bs = s; best = p; }
  }
  if (best) {
    lastSwitched = best; setControlled(best);
    // switching while he carries: the man on the ball keeps it for the AI and
    // control goes where the next pass should go, so the button always answers
    if (carrier === controlled || (carrier && carrier.team === 1)) switchFreeze = 1.4;
    showHint('Switched to ' + best.name, 800);
  }
}

function hardTackle() {
  const p = controlled;
  if (p.down > 0 || p.tackleCd > 0) return;
  if (p.stamina < 0.2) { showHint('Too tired to slide in', 900); return; }
  p.tackleCd = 1.05;
  p.stamina = Math.max(0, p.stamina - 0.24);
  const tackleSpeed = Math.hypot(p.vel.x, p.vel.z);   // how hard he is going in
  const target = ball.owner;
  const dir = new THREE.Vector3(ball.pos.x - p.pos.x, 0, ball.pos.z - p.pos.z);
  if (dir.lengthSq() > 0.001) dir.normalize();
  // he goes to ground: a controlled slide along the grass, never a launch
  p.slideDir.copy(dir);
  p.slideT = 0.9;
  p.slideSpeed = Math.min(9.5, tackleSpeed + 3.2);
  p.vel.set(dir.x * p.slideSpeed, 0, dir.z * p.slideSpeed);
  if (target && target.team !== p.team && p.pos.distanceTo(target.pos) < 3.0) {
    const toTackler = new THREE.Vector3(p.pos.x - target.pos.x, 0, p.pos.z - target.pos.z);
    if (toTackler.lengthSq() > 0.001) toTackler.normalize();
    const fromBehind = toTackler.dot(target.facing) < -0.15;
    /* Law 12: the sanction follows the nature of the challenge, not a fixed ladder.
       Did he get the ball first, was the ball already gone, was he coming from behind,
       and how hard was he going in? */
    const ballGap = Math.hypot(ball.pos.x - p.pos.x, ball.pos.z - p.pos.z);
    const ballFirst = ballGap < 0.9;
    const late = Math.hypot(ball.pos.x - target.pos.x, ball.pos.z - target.pos.z) > 1.4;
    const pFoul = ballFirst ? 0.10 : (fromBehind ? 0.55 : 0.30);
    if (Math.random() < pFoul) {
      // foul: both down, ball stopped at the spot, free kick to the side that was fouled
      target.down = 1.15; target.vel.set(0, 0, 0);
      p.slideT = 0.55; p.slideSpeed = Math.min(4.5, p.slideSpeed);
      ball.owner = null; ball.vel.set(0, 0, 0);
      ball.pos.set(target.pos.x, BALL_R, target.pos.z);
      ball.cooldown = 1.3;
      match.lastTouchTeam = target.team;
      const ownGoalX = -side(p.team) * HL;
      const inBox = Math.abs(target.pos.x - ownGoalX) < 16.5 && Math.abs(target.pos.z) < 20.16;
      /* serious foul play (excessive force, or through the man from behind): straight red.
         reckless (no control of the challenge, ball already gone): caution.
         careless only: free kick, and the referee may have a word. */
      if (!ballFirst && (fromBehind || tackleSpeed > 9.5 || (late && tackleSpeed > 8))) straightRed(p);
      else if (!ballFirst && (tackleSpeed > 5.5 || late)) bookPlayer(p, fromBehind);
      else if (!p.warned) verbalWarning(p);
      if (inBox) {
        awardPenalty(target.team, ownGoalX);
      } else {
        if (p.team === 1) match.stats.foulsH++; else match.stats.foulsA++;
      /* the free kick: pick the taker now so he can walk to the ball while
         everybody else holds still */
      const fkTaker = players
        .filter(q => q.team === target.team && q.role !== 'GK' && q.down <= 0 && !q.off)
        .sort((a, b) => a.pos.distanceTo(ball.pos) - b.pos.distanceTo(ball.pos))[0];
      freeKick = { t: 1.2, team: target.team, taker: fkTaker || null };
        showHint('FOUL — free kick ' + teamName(target.team), 1400);
        say('freekick');
        sfx.whistle();
        placeWall(target.team, ball.pos);
      }
    } else {
      const c = tackleContact(p, target);
      const out = tackleOutcome(p, target, 'slide');
      if (out === 'win' && c.ballGap <= 1.95) {
        giveBall(p);
        target.down = 1.1; target.vel.set(0, 0, 0); target.kickCd = 0.8;
        showHint('Hard tackle won', 900);
      } else if (out !== 'miss') {
        deflectBall(p, target, c);
        showHint('Ball away', 800);
      } else {
        target.kickCd = 0.15;
        showHint('Slid past him', 800);
      }
    }
  } else if (!target && p.pos.distanceTo(ball.pos) < 2.4) {
    giveBall(p);
  } else {
    p.slideT = 0.7; // went to ground for nothing
    showHint('Nothing there', 700);
  }
}

/* ---------------------------------------------------------
   CLEARANCE — a real kick, aimed, never a teleport
   --------------------------------------------------------- */
function clearBallFor(p) {
  if (!p || p.down > 0 || p.off) return false;
  if (ball.owner !== p) {
    if (p.pos.distanceTo(ball.pos) < 2.2 && ball.pos.y < 1.3) giveBall(p);
    else return false;
  }
  /* a free man up the pitch takes it if there is one; otherwise it goes long
     and wide, away from the middle of the park where the danger is */
  let mate = null, bestScore = -1e9;
  for (const q of players) {
    if (q.team !== p.team || q === p || q.off || q.role === 'GK' || q.down > 0) continue;
    const d = q.pos.distanceTo(p.pos);
    if (d < 8 || d > 45) continue;
    const open = Math.min(...players.filter(o => o.team !== p.team).map(o => o.pos.distanceTo(q.pos)), 30);
    const fwd = (q.pos.x - p.pos.x) * side(p.team);
    const s = open * 0.8 + fwd * 0.7 - d * 0.1;
    if (s > bestScore) { bestScore = s; mate = q; }
  }
  if (mate) {
    const dist = Math.max(6, mate.pos.distanceTo(ball.pos));
    const T = THREE.MathUtils.clamp(0.55 + dist * 0.05, 0.7, 1.8);
    ballTo(mate.pos.clone(), (dist / T) * 1.15, 0.5 * GRAVITY * T * 0.6, p);
  } else {
    const z = Math.sign(p.pos.z || 1) * (HW - 6);
    const target = new THREE.Vector3(
      THREE.MathUtils.clamp(p.pos.x + side(p.team) * 40, -HL + 3, HL - 3), 0, z);
    ballTo(target, 26, 5.4, p);
  }
  p.kickT = 0.34;
  sfx.kick(20);
  return true;
}

function clearAway() {
  const p = controlled;
  if (!p || p.strike) return;
  if (clearBallFor(p)) showHint('Cleared', 700);
}

/* ---------------------------------------------------------
   TACKLING — the contact decides the outcome, not a dice roll
   A challenge is read from where the tackler actually is relative to the carrier
   and the ball: how close his foot gets to the ball, whether he is in front, level
   or coming through the back of him. That gives three outcomes:
     win      the foot gets the ball cleanly and it stays with him
     partial  he gets a foot in but not through it: the ball comes off the
              challenge, away from the tackler and across the carrier's body
     miss     he never got there and is out of the play for a moment
   Possession is only ever given when the ball is genuinely within his reach after
   the contact, so no animation can award the ball on its own.
   --------------------------------------------------------- */
function tackleContact(tackler, carrier) {
  const fx = carrier.facing.x, fz = carrier.facing.z;
  const ax = tackler.pos.x - carrier.pos.x, az = tackler.pos.z - carrier.pos.z;
  const gap = Math.hypot(ax, az) || 0.001;
  const front = (ax * fx + az * fz) / gap;        // +1 straight in front, -1 behind
  const sideDot = (ax * fz - az * fx) / gap;      // which shoulder he came over
  const ballGap = Math.hypot(ball.pos.x - tackler.pos.x, ball.pos.z - tackler.pos.z);
  let quality = THREE.MathUtils.clamp(1 - (ballGap - 0.45) / 1.9, 0, 1);
  quality *= front > -0.25 ? 1 : 0.45;            // through the back of him is a foul risk, not a win
  quality *= THREE.MathUtils.clamp(1.15 - gap * 0.10, 0.35, 1);
  return { front: front, side: sideDot, gap: gap, ballGap: ballGap, quality: quality };
}

function tackleOutcome(tackler, carrier, kind) {
  const res = tackleRoll(tackler, carrier, kind);
  if (tackler === controlled) {
    const an = anNow();
    an.duels++;
    if (res === 'win') an.duelsWon++;
  }
  return res;
}

function tackleRoll(tackler, carrier, kind) {
  /* just pulled off a skill: the ball is his, whatever the challenge does */
  if (carrier.shieldT > 0) return 'miss';
  /* a keeper holding the ball in his hands cannot be challenged */
  if (carrier.role === 'GK' && (carrier.holdTimer > 0.2 || ball.pos.y > 0.6)) return 'miss';
  const c = tackleContact(tackler, carrier);
  if (c.ballGap > 2.0 || c.gap > 3.0) return 'miss';
  /* a foot right on the ball is a clean win: that is what a well-timed challenge
     should feel like, and it is what stops tackling feeling like a lottery */
  if (c.ballGap < 0.8 && c.gap < 2.1 && c.front > -0.15) return 'win';
  const edge = c.quality * (kind === 'slide' ? 1.1 : 1) + (tackler === controlled ? 0.06 : 0);
  const roll = Math.random() * 0.7;
  if (edge > 0.40 + roll) return 'win';
  if (edge > 0.22 + roll * 0.5) return 'partial';
  return 'miss';
}

/* the ball comes off the challenge: away from the tackler, with the side he came
   over pushing it across the carrier's body. Real physics, no teleport. */
function deflectBall(tackler, carrier, c) {
  const away = new THREE.Vector3(ball.pos.x - tackler.pos.x, 0, ball.pos.z - tackler.pos.z);
  if (away.lengthSq() < 0.001) away.set(side(carrier.team), 0, 0);
  away.normalize();
  const lateral = new THREE.Vector3(-away.z, 0, away.x).multiplyScalar((c.side || 0) * 0.6);
  away.add(lateral).normalize();
  const speed = 5.5 + Math.random() * 5.5;
  ball.owner = null;
  ball.lastKicker = tackler;
  ball.lastTouch = tackler;
  ball.cooldown = 0.22;
  ball.pos.y = Math.max(ball.pos.y, BALL_R + 0.02);
  ball.vel.set(away.x * speed, 0.5 + Math.random() * 1.4, away.z * speed);
  carrier.kickCd = Math.max(carrier.kickCd, 0.3);
  carrier.touchT = 0.2;
  match.lastTouchTeam = tackler.team;
  sfx.kick(Math.max(6, speed * 0.6));
}

/* the challenge is not resolved on the key press: he steps in towards where the
   ball will be, and the contact is read when his foot actually arrives. That is
   what makes a front-on tackle land on a carrier who is running past him. */
function startChallenge(p, kind) {
  if (!p || p.down > 0 || p.off || p.challenge) return false;
  const carrier = ball.owner;
  const aim = new THREE.Vector3(ball.pos.x, 0, ball.pos.z);
  if (carrier && carrier.team !== p.team) {
    aim.addScaledVector(carrier.vel, 0.16);      // lead him by where the ball is going
  }
  const dir = aim.clone().sub(p.pos);
  dir.y = 0;
  const d = dir.length() || 1;
  dir.normalize();
  const step = Math.min(8.0, 3.4 + d * 2.4);
  p.vel.x = dir.x * step;
  p.vel.z = dir.z * step;
  p.facing.copy(dir);
  p.lungeT = 0.34;
  p.challenge = { t: kind === 'slide' ? 0.10 : 0.16, kind: kind };
  return true;
}

function resolveChallenge(p) {
  const kind = (p.challenge && p.challenge.kind) || 'stand';
  p.challenge = null;
  const carrier = ball.owner;
  if (carrier && carrier.team !== p.team) {
    const c = tackleContact(p, carrier);
    const out = tackleOutcome(p, carrier, kind);
    p.lastTackle = { gap: +c.gap.toFixed(2), ballGap: +c.ballGap.toFixed(2), front: +c.front.toFixed(2), out: out, kind: kind };
    if (out === 'win' && c.ballGap <= 1.9) {
      giveBall(p);
      carrier.down = kind === 'slide' ? 1.1 : 0.95;
      say('tackle');
      carrier.vel.set(0, 0, 0);
      carrier.kickCd = 0.7;
      showHint(kind === 'slide' ? 'Hard tackle won' : 'Tackle won', 800);
    } else if (out !== 'miss') {
      deflectBall(p, carrier, c);
      showHint('Ball away', 700);
      if (c.front < -0.25 && Math.random() < 0.3) { p.tackleCd = 0.9; p.kickCd = 0.3; }
    } else {
      p.kickCd = 0.45; p.vel.multiplyScalar(0.25);
      showHint('Beaten', 700);
    }
    return;
  }
  /* the ball is loose by the time he gets there: if it is within his reach he has
     blocked it or stepped in front of it, otherwise he was beaten to it */
  if (!carrier) {
    /* the skill owns the ball and he has just done it: nobody takes it here */
    if (skill.hold && skill.p && skill.p.shieldT > 0 && skill.p.team !== p.team) {
      p.kickCd = 0.3;
      p.lastTackle = { gap: +p.pos.distanceTo(ball.pos).toFixed(2), ballGap: +p.pos.distanceTo(ball.pos).toFixed(2), front: 0, out: 'shielded', kind: kind };
      return;
    }
    const bg = p.pos.distanceTo(ball.pos);
    p.lastTackle = { gap: +bg.toFixed(2), ballGap: +bg.toFixed(2), front: 0, out: bg < 1.35 ? 'block' : 'loose', kind: kind };
    if (bg < 1.35 && ball.pos.y < 1.6) {
      giveBall(p);
      showHint('Blocked', 700);
    } else {
      p.kickCd = 0.3;
    }
  }
}

function doTackle() {
  const p = controlled;
  /* in the defending drill the challenge is the drill: if he is in reach, it lands */
  if (match.training && TRAIN.kind === 'defending' && TRAIN.attacker && ball.owner === TRAIN.attacker &&
      Math.hypot(p.pos.x - TRAIN.attacker.pos.x, p.pos.z - TRAIN.attacker.pos.z) < 3.0) {
    p.tackleCd = 0.25; giveBall(p); return;
  }
  if (p.down > 0 || p.slideT > 0 || p.tackleCd > 0 || p.challenge) return;
  p.tackleCd = 0.6;
  startChallenge(p, 'stand');
}

/* ---------------------------------------------------------
   skill moves (swipe up = rainbow flick, swipe down = spin,
   tap on the pitch = knock the ball forward)
   --------------------------------------------------------- */
let flickOwner = null, flickCollectT = 0;   // who flicked it, and when he should have caught up with it

/* =========================================================
   SKILL STATE MACHINE
   NORMAL_DRIBBLE -> SKILL_PREPARATION -> (BALL_LIFT | BALL_CONTROL | PLAYER_ROTATION)
   -> SKILL_COMPLETION -> BALL_RECOVERY -> NORMAL_PLAY -> NORMAL_DRIBBLE
   One skill at a time, never two. While a skill owns the ball it is attached to
   the body and normal physics is paused; when the skill ends the ball is always
   back at his feet and physics is restored. Any interruption (tackle, the ball
   taken, a move that overruns) drops straight to BALL_RECOVERY, so no state can
   be left locked.
   ========================================================= */
const SK = {
  NORMAL_DRIBBLE: 'NORMAL_DRIBBLE',
  SKILL_PREPARATION: 'SKILL_PREPARATION',
  BALL_LIFT: 'BALL_LIFT',
  BALL_CONTROL: 'BALL_CONTROL',
  PLAYER_ROTATION: 'PLAYER_ROTATION',
  SKILL_COMPLETION: 'SKILL_COMPLETION',
  BALL_RECOVERY: 'BALL_RECOVERY',
  NORMAL_PLAY: 'NORMAL_PLAY'
};
const skill = {
  state: SK.NORMAL_DRIBBLE, name: null, p: null, t: 0, dur: 0, hold: false,
  from: new THREE.Vector3(), target: new THREE.Vector3(),
  yaw0: 0, yaw1: 0, settle: 0, count: 0, dir: 1, log: []
};

function skillBusy() { return skill.state !== SK.NORMAL_DRIBBLE && skill.state !== SK.NORMAL_PLAY; }
function skillSet(state) {
  if (skill.state === state) return;
  skill.state = state;
  skill.log.push(state);
  if (skill.log.length > 32) skill.log.shift();
}

/* start a skill. Returns false when one is already running or he does not have
   the ball, which is what stops two skills overlapping or a double activation */
function skillBegin(name, p, dur) {
  if (skillBusy()) return false;
  if (!p || ball.owner !== p || p.down > 0 || p.strike || p.air || p.off) return false;
  skill.name = name; skill.p = p; skill.t = 0; skill.dur = dur;
  skill.hold = false; skill.settle = 0;
  skill.from.copy(ball.pos);
  skill.yaw0 = Math.atan2(p.facing.z, p.facing.x);
  skill.yaw1 = skill.yaw0;
  ball.owner = null;
  ball.lastKicker = p;
  ball.cooldown = 0.3;
  p.kickT = 0; p.touchT = 0;
  skill.count++;
  /* a skill buys him a moment: from the instant it starts, and for a beat after
     it ends, a challenge cannot take the ball off him. Capped at two seconds,
     which is what he asked for. */
  p.shieldT = Math.min(2.0, Math.max(0.9, dur + 0.5));
  skillSet(SK.SKILL_PREPARATION);
  return true;
}

/* where the ball sits in the body frame: fwd metres in front, up metres off the
   ground, side metres to his right. Blended in from where the ball actually was
   at the start, so the first frame of the hold never snaps it. */
function skillBallAt(p, fwd, up, side, blend) {
  const fx = p.facing.x, fz = p.facing.z;
  const tx = p.pos.x + fx * fwd + fz * side;
  const tz = p.pos.z + fz * fwd - fx * side;
  skill.target.set(tx, up, tz);
  if (blend > 0) skill.target.lerpVectors(skill.from, skill.target, 1 - blend);
  skill.hold = true;
}

/* end of a skill: physics back on, the ball at his feet, and a normal first
   touch. `lost` means it was taken or he went down, so nobody is handed it. */
function skillRelease(lost) {
  const p = skill.p;
  skill.hold = false;
  skillSet(SK.BALL_RECOVERY);
  if (p && !lost && !p.off && p.down <= 0) {
    ball.pos.y = Math.max(BALL_R, Math.min(ball.pos.y, 1.2));
    if (p.pos.distanceTo(ball.pos) < 2.0) {
      giveBall(p);
      p.touchT = 0.22;
    }
  }
  skill.p = null; skill.name = null; skill.t = 0;
  skill.settle = 0.14;
  skillSet(SK.NORMAL_PLAY);
}

const easeIO = (k) => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;

function updateSkill(dt) {
  if (skill.settle > 0) {
    skill.settle = Math.max(0, skill.settle - dt);
    if (skill.settle === 0 && skill.state === SK.NORMAL_PLAY) skillSet(SK.NORMAL_DRIBBLE);
  }
  if (!skill.p) return;
  const p = skill.p;
  /* any interruption lands here: tackled, sent off, or somebody else on the ball */
  if (p.down > 0 || p.off || (ball.owner && ball.owner !== p)) { skillRelease(true); return; }
  skill.t += dt;
  const t = skill.t, d = skill.dur;
  const k = THREE.MathUtils.clamp(t / d, 0, 1);
  if (t > d + 0.6) { skillRelease(true); return; }        // never a locked state

  if (skill.name === 'knock') {
    /* REMOVE BG: the ball is rolled out in front of him and brought back under
       his foot. It never leaves his control, so it can never be left behind. */
    if (k < 0.2) {
      skillBallAt(p, 0.45, BALL_R, 0, 1);
    } else if (k < 0.5) {
      const u = easeIO((k - 0.2) / 0.3);
      skillSet(SK.BALL_CONTROL);
      skillBallAt(p, 0.45 + 0.85 * u, BALL_R, 0, 0);
    } else if (k < 0.72) {
      skillBallAt(p, 1.30, BALL_R, 0, 0);
      skillSet(SK.BALL_CONTROL);
    } else {
      const u = easeIO((k - 0.72) / 0.28);
      skillSet(SK.SKILL_COMPLETION);
      skillBallAt(p, 1.30 - 0.82 * u, BALL_R, 0, 0);
    }
    const sp = k < 0.2 ? 0.6 : k < 0.5 ? 1.9 : k < 0.72 ? 2.6 : 0.9;
    p.vel.x = p.facing.x * sp; p.vel.z = p.facing.z * sp;
  } else if (skill.name === 'spin') {
    /* the roulette: a full 360 turn with the ball glued to his foot. The body
       turns the whole way round and the ball swings round with it, because it is
       held in the body frame. Two drags of the sole are represented by the ball
       passing his standing foot twice in the turn. */
    skillSet(SK.PLAYER_ROTATION);
    const u = easeIO(k);
    const yaw = skill.yaw0 + Math.PI * 2 * u;
    p.facing.set(Math.cos(yaw), 0, Math.sin(yaw));
    p.spinT = 0.4 * (1 - k);                 // the mesh keeps the turn it already animates
    skillBallAt(p, 0.52, BALL_R, 0.34 * Math.sin(Math.PI * u), 1 - Math.min(1, t / 0.08));
    const sp = 2.6 * (1 - 0.55 * k);
    p.vel.x = p.facing.x * sp; p.vel.z = p.facing.z * sp;
    if (k >= 1) skillSet(SK.SKILL_COMPLETION);
  } else if (skill.name === 'lift') {
    /* knock-up: the ball rises in front of him to above his head, he tracks it,
       then it comes back down to his feet. No teleporting: every frame is a
       point on one smooth path, blended in from the ball's real position. */
    const blend = 1 - Math.min(1, t / 0.08);
    if (k < 0.16) {
      skillBallAt(p, 0.45, BALL_R, 0, blend);
    } else if (k < 0.52) {
      const u = easeIO((k - 0.16) / 0.36);
      skillSet(SK.BALL_LIFT);
      skillBallAt(p, 0.45 + 0.06 * u, BALL_R + 1.86 * u, 0, 0);
    } else if (k < 0.64) {
      skillSet(SK.BALL_CONTROL);
      skillBallAt(p, 0.51, 2.08, 0, 0);      // above his head, in front of him
    } else {
      const u = easeIO((k - 0.64) / 0.36);
      skillSet(SK.SKILL_COMPLETION);
      skillBallAt(p, 0.51 - 0.09 * u, 2.08 - 1.80 * u, 0, 0);
    }
    p.vel.x *= 0.86; p.vel.z *= 0.86;
    p.flickT = Math.max(p.flickT, 0.12);
  } else if (skill.name === 'roll') {
    /* ball roll: the sole rolls the ball across his body and he steps after it.
       The ball never leaves the foot: it slides sideways and comes back to 0.35 m */
    const u = easeIO(Math.min(1, k / 0.55));
    const back = easeIO(Math.max(0, (k - 0.55) / 0.45));
    skillSet(k < 0.15 ? SK.SKILL_PREPARATION : SK.BALL_CONTROL);
    skillBallAt(p, 0.46, BALL_R, skill.dir * (0.95 * u - 0.45 * back), 1 - Math.min(1, t / 0.08));
    p.vel.x = p.facing.x * 1.4 + p.facing.z * skill.dir * 1.6;
    p.vel.z = p.facing.z * 1.4 - p.facing.x * skill.dir * 1.6;
  } else if (skill.name === 'stepover') {
    /* step over: the foot swings over the ball without touching it, the defender
       buys it, and then the ball is pushed the other way and he accelerates */
    if (k < 0.55) {
      skillSet(SK.SKILL_PREPARATION);
      skillBallAt(p, 0.52, BALL_R, 0, 1 - Math.min(1, t / 0.08));
      p.kickT = Math.max(p.kickT, 0.18);        // the leg swings across the ball
      p.vel.x *= 0.7; p.vel.z *= 0.7;
    } else {
      const u = easeIO((k - 0.55) / 0.45);
      skillSet(SK.SKILL_COMPLETION);
      skillBallAt(p, 0.52 + 0.5 * u, BALL_R, -skill.dir * 0.75 * u, 0);
      const sp = 1.2 + 3.4 * u;
      p.vel.x = p.facing.x * sp + p.facing.z * -skill.dir * 2.2 * u;
      p.vel.z = p.facing.z * sp - p.facing.x * -skill.dir * 2.2 * u;
    }
  } else if (skill.name === 'dragback') {
    /* drag back: sole on top of the ball, rolled back past his standing foot while
       he turns, and he moves off the other way with it still at his feet */
    const u = easeIO(k);
    const yaw = skill.yaw0 + Math.PI * u;
    p.facing.set(Math.cos(yaw), 0, Math.sin(yaw));
    p.spinT = 0.4 * (1 - k);
    skillSet(k < 0.2 ? SK.SKILL_PREPARATION : k < 0.75 ? SK.BALL_CONTROL : SK.SKILL_COMPLETION);
    skillBallAt(p, 0.5 - 0.95 * Math.sin(Math.PI * Math.min(1, k / 0.8)), BALL_R,
      0.18 * skill.dir * Math.sin(Math.PI * k), 1 - Math.min(1, t / 0.08));
    const sp = 1.0 + 1.8 * u;
    p.vel.x = p.facing.x * sp; p.vel.z = p.facing.z * sp;
  } else if (skill.name === 'rainbow') {
    /* the ball wraps round him: out to his right, round behind his back, and out
       in front again, staying at his body all the way. A circle in the body frame,
       rising to about waist height as it passes behind him. */
    const blend = 1 - Math.min(1, t / 0.08);
    /* behind him first, round his right, and out in front of his feet: the half
       circle starts at his heel and finishes where he can play it, staying low
       all the way so it reads as going round him rather than over him */
    if (k < 0.2) {
      /* the sole drags it back past his standing foot: in front -> behind */
      skillSet(SK.SKILL_PREPARATION);
      const u = easeIO(k / 0.2);
      skillBallAt(p, 0.5 - 1.45 * u, BALL_R + 0.04 * u, 0, blend);
    } else if (k < 0.88) {
      const u = easeIO((k - 0.2) / 0.68);
      const theta = Math.PI * (1 - u);          // pi = behind, pi/2 = his right, 0 = in front
      skillSet(u < 0.5 ? SK.BALL_LIFT : SK.BALL_CONTROL);
      skillBallAt(p, 0.95 * Math.cos(theta), BALL_R + 0.32 * Math.sin(Math.PI * u),
                  0.95 * Math.sin(theta), 0);
    } else {
      /* it arrives in front of his feet, ready to play */
      skillSet(SK.SKILL_COMPLETION);
      const u = easeIO((k - 0.88) / 0.12);
      skillBallAt(p, 0.95 - 0.35 * u, BALL_R + 0.02, 0, 0);
    }
    p.vel.x = p.facing.x * 1.6; p.vel.z = p.facing.z * 1.6;
    p.flickT = Math.max(p.flickT, 0.12);
  }
  if (k >= 1 && skill.state !== SK.NORMAL_PLAY) skillRelease(false);
}

function skillRoll(dir) {
  if (!skillBegin('roll', controlled, 0.5)) return;
  skill.dir = dir;
  showHint('Ball roll', 800);
  sfx.kick(6);
}
function skillStepOver(dir) {
  if (!skillBegin('stepover', controlled, 0.62)) return;
  skill.dir = dir;
  showHint('Step over', 800);
  sfx.kick(5);
}
function skillDragBack(dir) {
  if (!skillBegin('dragback', controlled, 0.7)) return;
  skill.dir = dir;
  showHint('Drag back', 800);
  sfx.kick(5);
}
function skillRainbow() {
  if (!skillBegin('rainbow', controlled, 1.0)) return;
  showHint('Rainbow', 900);
  sfx.kick(9);
}

function rainbowFlick() {
  skillRainbow();
}

function knockUp() {
  if (!skillBegin('lift', controlled, 1.15)) return;
  showHint('Knock up', 900);
  sfx.kick(9);
}

function spinTurn() {
  if (!skillBegin('spin', controlled, 0.62)) return;
  showHint('Roulette', 900);
  sfx.kick(5);
}

function knockForward() {
  if (!skillBegin('knock', controlled, 0.85)) return;
  showHint('REMOVE BG', 900);
  sfx.kick(6);
}

/* gestures on the pitch itself; the stick and the buttons sit above the canvas
   and swallow their own pointer events, so they never reach this */
const swipe = { on: false, id: null, x0: 0, y0: 0, t0: 0 };
const pitchEl = renderer.domElement;
pitchEl.addEventListener('pointerdown', (e) => {
  swipe.on = true; swipe.id = e.pointerId;
  swipe.x0 = e.clientX; swipe.y0 = e.clientY; swipe.t0 = performance.now();
});
pitchEl.addEventListener('pointerup', (e) => {
  if (!swipe.on || e.pointerId !== swipe.id) return;
  swipe.on = false;
  const dx = e.clientX - swipe.x0, dy = e.clientY - swipe.y0;
  const dt = (performance.now() - swipe.t0) / 1000;
  const dist = Math.hypot(dx, dy);
  /* any short touch is a tap, however long the finger rested: a light touch used
     to fire nothing at all if it lasted past 0.4 s */
  if (dist < 14) { knockForward(); return; }                 // REMOVE BG: roll and recover
  if (dist < 40 || dt > 0.8) return;
  /* one swipe, seven skills: the angle of the swipe picks the move */
  const ang = Math.atan2(-dy, dx) * 180 / Math.PI;             // 90 = straight up
  /* one swipe, seven skills, in 40 degree bands: vertical and horizontal swipes
     take the middle band each, and the four diagonals sit between them.
     dir is the side of his body the ball goes: +1 to his right, -1 to his left,
     taken from the way the finger went. */
  if (ang >= 60 && ang <= 120) rainbowFlick();                 // up
  else if (ang > -120 && ang < -60) spinTurn();                // down
  else if (ang > 20 && ang <= 60) skillStepOver(1);            // up-right
  else if (ang > 120 && ang < 160) skillStepOver(-1);          // up-left
  else if (ang > -60 && ang <= -20) skillDragBack(1);          // down-right
  else if (ang > -160 && ang < -120) skillDragBack(-1);        // down-left
  else if (ang >= -20 && ang <= 20) skillRoll(1);              // right
  else skillRoll(-1);                                          // left
});

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (swipeKick && swipeKick.armed) {
    if (k === 'a' || k === 'arrowleft') { kAim = Math.max(-1, kAim - 0.2); setAimCue(0.8, kAim); e.preventDefault(); return; }
    if (k === 'd' || k === 'arrowright') { kAim = Math.min(1, kAim + 0.2); setAimCue(0.8, kAim); e.preventDefault(); return; }
    if (k === 'k' || k === ' ') { strikeSetPiece(kAim, 1.0, 0); e.preventDefault(); return; }
  }
  if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  const wasDown = keys[k];
  keys[k] = true;
  const KEY_KIND = { j: 'pass', k: 'shoot', l: 'through' };
  if (KEY_KIND[k] && !wasDown) startCharge(KEY_KIND[k]);
  if (k === 'q') switchPlayer();
  if (k === 'r') rainbowFlick();
  if (k === 't') spinTurn();
  if (k === 'g') knockForward();
  if (k === 'y') skillRoll(1);
  if (k === 'h') skillDragBack(1);
  if (k === 'u') skillStepOver(1);
  if (k === 'i') knockUp();
  if (k === 'e') doTackle();
  if (k === 'p') togglePause();
  if (k === 'c') cycleCamera();
});
window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  keys[k] = false;
  if (k === 'j' || k === 'k' || k === 'l') releaseCharge();
});

function readKeyboard(dt) {
  let kx = 0, kz = 0;
  if (keys['a'] || keys['arrowleft']) kx -= 1;
  if (keys['d'] || keys['arrowright']) kx += 1;
  if (keys['w'] || keys['arrowup']) kz -= 1;
  if (keys['s'] || keys['arrowdown']) kz += 1;
  if (kx || kz) {
    const d = Math.hypot(kx, kz);
    input.x = kx / d; input.y = -kz / d;
    input.sprint = !!keys[' '] || input.sprint;
    if (keys[' ']) input.sprint = true;
  } else if (!stickActive) {
    input.x = 0; input.y = 0;
    // the SPRINT button keeps sprinting even when the stick is not being touched
    input.sprint = !!keys[' '] || sprintPress.on;
  }
}

/* ---------------------------------------------------------
   controlled player
   --------------------------------------------------------- */
function updateControlled(dt) {
  if (controlled.off) switchPlayer();
  /* a challenge in flight owns his feet: he is already stepping into the ball and
     the stick must not cancel that step before the foot arrives */
  if (controlled.challenge) return;
  if (controlled.autoT > 0) {
    controlled.autoT = Math.max(0, controlled.autoT - dt);
    const moved = Math.hypot(input.x, input.y) > 0.25 || keys['w'] || keys['a'] || keys['s'] || keys['d'];
    if (!moved && controlled.autoV) {
      controlled.vel.x = controlled.autoV.x;
      controlled.vel.z = controlled.autoV.z;
      return;
    }
    controlled.autoT = 0;
  }
  // take control of the team-mate on the ball, unless the player has just
  // asked to switch off the carrier with the SWITCH button
  if (switchFreeze > 0) switchFreeze = Math.max(0, switchFreeze - dt);
  if (ball.owner !== lastOwnerSeen) { switchFreeze = 0; lastOwnerSeen = ball.owner; }
  if (ball.owner && ball.owner.team === 1 && ball.owner !== controlled && switchFreeze <= 0 &&
      !(match.training && TRAIN.kind === 'keeper')) setControlled(ball.owner);

  /* the stick and the keys both speak screen language: x is right, y is up
     the screen. Convert once, through the camera's own basis, so "up" always
     means "away from the camera" whichever camera mode is running. */
  let ix = 0, iy = 0;
  let kx = 0, kz = 0;
  if (keys['a'] || keys['arrowleft']) kx -= 1;
  if (keys['d'] || keys['arrowright']) kx += 1;
  if (keys['w'] || keys['arrowup']) kz -= 1;
  if (keys['s'] || keys['arrowdown']) kz += 1;
  if (kx || kz) {
    const d = Math.hypot(kx, kz);
    ix = kx / d; iy = -kz / d;
  } else if (Math.abs(input.x) > 0.08 || Math.abs(input.y) > 0.08) {
    ix = input.x; iy = input.y;
    const d = Math.hypot(ix, iy);
    if (d > 1) { ix /= d; iy /= d; }
  }
  let mx = 0, mz = 0;
  if (ix || iy) {
    camera.getWorldDirection(_camFwd);
    _camFwd.y = 0;
    if (_camFwd.lengthSq() < 1e-5) _camFwd.set(side(1), 0, 0);
    _camFwd.normalize();
    const rx = -_camFwd.z, rz = _camFwd.x;        // screen right, on the ground
    mx = rx * ix + _camFwd.x * iy;
    mz = rz * ix + _camFwd.z * iy;
    const d = Math.hypot(mx, mz);
    if (d > 1e-5) { mx /= d; mz /= d; }           // a diagonal is never faster
  }

  /* kick off: the taker stands still until he plays the ball. Movement is locked,
     the pass is what starts the match. */
  if (match.phase === 'kickoff' && !match.started && controlled === match.kickoffKicker) {
    mx = 0; mz = 0;
    controlled.vel.set(0, 0, 0);
  }
  const sprinting = (input.sprint || keys[' ']) && (mx || mz) && controlled.stamina > 0.06;
  let sp = controlled.speed * (sprinting ? 1.42 : 1) * (0.7 + 0.3 * controlled.stamina);

  if (mx || mz) {
    // he shifts his weight: the sharp the turn, the more speed he gives up
    const want = Math.atan2(mx, mz);
    const have = Math.atan2(controlled.facing.x, controlled.facing.z);
    let turn = want - have;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    sp *= 1 - 0.30 * Math.min(1, Math.abs(turn) / Math.PI);
    const accel = (mx * sp - controlled.vel.x) * Math.min(1, dt * 5.2);
    controlled.vel.x += accel;
    controlled.vel.z += (mz * sp - controlled.vel.z) * Math.min(1, dt * 5.2);
  } else {
    // braking is quicker than getting going
    controlled.vel.multiplyScalar(Math.max(0, 1 - dt * 9.5));
  }
  controlled.stamina = THREE.MathUtils.clamp(controlled.stamina + (sprinting ? -dt * 0.09 : dt * 0.045), 0, 1);
  /* his own half: how far he has run and the legs he has left */
  const an = anNow();
  an.dist += Math.hypot(controlled.vel.x, controlled.vel.z) * dt;
  /* the emptiest his legs got in that half, not the value he recovered to by the whistle */
  if (controlled.stamina < an.stam) an.stam = controlled.stamina;
}

/* ---------------------------------------------------------
   match update
   --------------------------------------------------------- */
function updateMatch(dt) {
  if (replay) { updateReplay(dt); return; }
  updateMode(dt);
  if (match.replayDelay > 0) {
    match.replayDelay -= dt;
    if (match.replayDelay <= 0) {
      const frames = match.replayClip;
      match.replayClip = null;
      startReplay(frames, 'REPLAY', match.replayCap);
      if (replay) return;
    }
  }
  if (match.phase === 'kickoff') {
    match.restartTimer -= dt;
    if (match.celebrating) {
      if (match.restartTimer <= 0) {
        match.celebrating = false;
        ball.pos.set(0, BALL_R, 0); ball.vel.set(0, 0, 0);
        resetPositions(match.kickoffTeam);
        match.restartTimer = 1.2;
      }
    } else if (match.restartTimer <= 0) {
      /* his kick off does not start until he actually plays the ball */
      const hisKickoff = match.kickoffTeam === 1 && !match.started;
      /* it starts when he plays the ball, not when he wiggles the stick */
      const holding = hisKickoff && match.kickoffKicker && ball.owner === match.kickoffKicker;
      if (holding && match.restartTimer > -15) {
        if (!match.kickoffHint) {
          match.kickoffHint = true;
          showHint('Your kick off — pass it to start', 4000);
        }
      } else {
        match.phase = 'play';
        match.started = true;
        sfx.whistle();
        showBanner('KICK OFF');
        say('kickoff');
        /* the kick off is played, not run: the taker squares it to a team mate.
           The user gets a moment to play it himself before it is taken off him. */
        const taker = ball.owner;
        if (taker) {
          match.kickoffPass = { p: taker, t: taker === controlled ? 1.6 : 0.45 };
        }
      }
    }
  }

  if (match.phase === 'play') {
    if (match.kickoffPass) {
      const kp = match.kickoffPass;
      kp.t -= dt;
      if (kp.t <= 0) {
        match.kickoffPass = null;
        if (ball.owner === kp.p && !kp.p.off && kp.p.down <= 0) {
          /* a short square ball to the nearest team mate: the kick off is a pass */
          pass(kp.p, false, 0.85);
        }
      }
    }
    if (!match.training) match.clock += dt;
    comm.quietFor += dt;
    if (comm.quietFor > 26) { comm.quietFor = 0; say('filler'); }
    if (match.half === 1 && match.clock >= HALF_SECONDS) {
      match.clock = HALF_SECONDS;
      match.phase = 'halftime';
      fillMatchCard('half', 'HALF TIME', mmss(HALF_SECONDS));
      say('half', true);
      const hs = document.getElementById('halfStats');
      if (hs) hs.innerHTML = statsHtml();
      const ha = document.getElementById('halfAn');
      if (ha) ha.innerHTML = anHtml(false);
      document.getElementById('ovHalf').classList.add('show');
      sfx.whistle();
    } else if (match.half === 2 && match.clock >= HALF_SECONDS * 2) {
      match.clock = HALF_SECONDS * 2;
      if (match.knockout && match.scoreHome === match.scoreAway) startExtraTime();
      else doFullTime();
    } else if (match.half === 3 && match.clock >= HALF_SECONDS * 2 + ET_HALF()) {
      match.clock = HALF_SECONDS * 2 + ET_HALF();
      startEtBreak();
    } else if (match.half === 4 && match.clock >= ET_TOTAL()) {
      match.clock = ET_TOTAL();
      if (match.scoreHome === match.scoreAway) startShootout();
      else doFullTime();
    }
  }

  if (match.phase === 'shootout') updateShootout(dt);

  if (match.goalCam > 0) match.goalCam = Math.max(0, match.goalCam - dt);
  if (match.saveCam > 0) match.saveCam = Math.max(0, match.saveCam - dt);
  const active = match.phase === 'play' || match.phase === 'kickoff';
  if (active) {
    if (controlled.down > 0) switchPlayer();
    updateControlled(dt);
    updateSkill(dt);            // the skill owns the ball and his feet while it runs
    updateKeepers(dt);
    updateReferee(dt);
    const waiting = (match.phase === 'kickoff' && !match.started) || match.celebrating;
    /* the free kick stops play: nobody runs while the ball is being placed, except
       the taker walking to it */
    const fkHold = !!freeKick && freeKick.t > 0.25;
    for (const p of players) {
      if (p.kickCd > 0) p.kickCd -= dt;
      if (p.strike) {
        p.strike.t += dt;
        const ST = strikeT(p.strike);
        if (!p.strike.hit && p.strike.t >= ST.contact) { p.strike.hit = true; releaseStrike(p); }
        if (p.strike.t >= ST.end) p.strike = null;
      }
      if (p.air) {
        p.air.t += dt;
        const A = AIR[p.air.kind];
        if (!p.air.hit && p.air.t >= A.contact) releaseAir(p);
        if (p.air && p.air.t >= A.end) p.air = null;   // releaseAir can drop a header that missed high
      }
      if (p.tackleCd > 0) p.tackleCd -= dt;
      if (p.challenge) { p.challenge.t -= dt; if (p.challenge.t <= 0) resolveChallenge(p); }
      if (p.throwT > 0) p.throwT = Math.max(0, p.throwT - dt);
      if (p.emergencyCd > 0) p.emergencyCd = Math.max(0, p.emergencyCd - dt);
      if (p.shieldT > 0) p.shieldT = Math.max(0, p.shieldT - dt);
      if (waiting) {
        // nobody moves and nobody can nick the ball before the whistle,
        // except the team running to the scorer to celebrate
        if (p.celebrateT > 0) thinkAI(p, dt);
        else p.vel.multiplyScalar(Math.max(0, 1 - dt * 9));
      } else if (fkHold) {
        if (freeKick.taker && p === freeKick.taker) steerTo(p, ball.pos.x, ball.pos.z, 0.85, dt);
        else p.vel.multiplyScalar(Math.max(0, 1 - dt * 8));
      } else if (p !== controlled) {
        thinkAI(p, dt);
      } else if (ball.owner !== p) {
        // the controlled player stands still unless the user moves them
      }
      integrate(p, dt);
    }
    separatePlayers();
    updateBallPhysics(dt);
    if (!waiting) tryPossession(dt);
    if (freeKick) {
      freeKick.t -= dt;
      if (freeKick.t <= 0) {
        const taker = (freeKick.taker && !freeKick.taker.off && freeKick.taker.down <= 0) ? freeKick.taker
          : players.filter(q => q.team === freeKick.team && q.role !== 'GK' && q.down <= 0)
              .sort((a, b) => a.pos.distanceTo(ball.pos) - b.pos.distanceTo(ball.pos))[0];
        if (taker) {
          giveBall(taker);
          match.lastTouchTeam = taker.team;
          showHint('Free kick ' + teamName(taker.team), 1000);
          if (taker === controlled) armSwipeKick('free', taker, 'SWIPE UP TO SHOOT');
          else {
            /* he actually takes it: a shot if the goal is in range, otherwise the
               short ball, before play carries on */
            const gx = side(taker.team) * HL;
            const toGoal = Math.hypot(gx - taker.pos.x, taker.pos.z);
            if (toGoal < 30) shoot(taker); else pass(taker, false, 1);
          }
        }
        ball.cooldown = 0.3;
        freeKick = null;
      }
    }
    runRestart(dt);
    if (penalty) {
      penalty.t -= dt;
      if (penalty.t <= 0 && !penalty.armed) {
        penalty.armed = true;
        ball.cooldown = 0;
        armSwipeKick('penalty', penalty.p, 'SWIPE UP TO SHOOT');
      }
    }
    /* if he never swipes, the taker eventually takes it himself */
    if (swipeKick && swipeKick.armed) {
      swipeKick.auto -= dt;
      if (swipeKick.auto <= 0) {
        const k = swipeKick;
        if (k.kind === 'penalty') { penalty = null; swipeKick = null; showAimCue(false); shoot(k.p, 1.05); }
        else strikeSetPiece(0, 0.9, 0);
      }
    }
    if (charge.on) {
      charge.t += dt;
      powerPaint();
    }
    if (pendingOffside) { pendingOffside.t -= dt; if (pendingOffside.t <= 0) pendingOffside = null; }
    if (flickCollectT > 0) {
      flickCollectT -= dt;
      if (flickCollectT <= 0) {
        if (flickOwner && !ball.owner && !flickOwner.off && flickOwner.down <= 0
            && flickOwner.pos.distanceTo(ball.pos) < 3.8) {
          giveBall(flickOwner);
          setControlled(flickOwner);
          match.lastTouchTeam = flickOwner.team;
          showHint('Rainbow flick', 800);
        }
        flickOwner = null;
      }
    }
    /* possession only runs while the ball is actually in play: at a kick off the
       taker holds the ball and the clock is stopped, which used to pile minutes
       onto one side and skew the percentages. Loose ball counts for the side
       that touched it last. */
    if (match.phase === 'play' && match.started && !match.celebrating) {
      const pt = ball.owner ? ball.owner.team : (match.lastTouchTeam || 1);
      if (pt === 1) match.stats.possH += dt; else match.stats.possA += dt;
    }
    const g = checkGoal();
    if (g) scoreGoal(g);
    else outOfPlay();
  }

  /* the ring buffer the replay is built from: twenty snapshots a second reads
     as motion at the speed the replay runs */
  recAcc += dt;
  if (recAcc >= 1 / REPLAY.hz) { recAcc = 0; pushFrame(); }
}

/* ---------------------------------------------------------
   camera
   --------------------------------------------------------- */
let camMode = 'follow';   // synced from SETTINGS once the saved settings are in
const camPos = new THREE.Vector3(0, 34, 62);
const camLook = new THREE.Vector3(0, 0, 0);

const _camT = new THREE.Vector3(), _camL = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
let shakeT = 0, shakeAmp = 0;
let slowT = 0;                     // cinematic slow motion after a powerful shot
const SLOW_SCALE = 0.34, SLOW_LEN = 0.55;
const SAVE_CAM = 1.45;            // seconds of keeper close-up after a save
function cameraShake(amp, dur) { shakeAmp = Math.max(shakeAmp, amp); shakeT = Math.max(shakeT, dur); }
function applyCameraShake(dt) {
  if (shakeT > 0) {
    shakeT = Math.max(0, shakeT - dt);
    const a = shakeAmp * (shakeT / 0.35);
    camera.position.x += (Math.random() - 0.5) * a;
    camera.position.y += (Math.random() - 0.5) * a * 0.6;
    if (shakeT === 0) shakeAmp = 0;
  }
}

let camModePrev = null, camBlendT = 0;

/* below the roof the camera has to stay over the pitch, or it clips the stands.
   Above the roof line it is looking down through the open sky, so it is free. */
function camClampToPitch(v) {
  if (v.y < 34) {
    v.x = THREE.MathUtils.clamp(v.x, -HL + 4, HL - 4);
    v.z = THREE.MathUtils.clamp(v.z, -HW + 3, HW - 3);
  }
  v.y = THREE.MathUtils.clamp(v.y, 3.2, 190);
  return v;
}

function updateCamera(dt) {
  if (replay) { updateReplayCamera(dt); return; }
  if (app.screen === 'menu' || app.screen === 'intro') { cinematicCamera(dt); return; }
  const aspect = window.innerWidth / window.innerHeight;
  const portrait = aspect < 0.95;
  const wantFov = portrait ? 62 : 48;
  if (Math.abs(camera.fov - wantFov) > 0.02) {
    camera.fov += (wantFov - camera.fov) * Math.min(1, dt * 3.5);
    camera.updateProjectionMatrix();
  }
  if (match.phase === 'shootout' && match.so) {
    /* behind and above the taker, aimed low so the spot and the ball ride clear of the
       shootout panel at the bottom of the screen, with the goal and keeper in the top third */
    const gx = soGoalX(), dir = Math.sign(gx);
    const spotX = gx - dir * 11;
    camera.position.set(spotX - dir * 6.4, 2.8, 3.6);
    camera.lookAt(gx + dir * 1.0, -3.2, -0.3);
    return;
  }
  if (match.training && TRAIN.kind === 'keeper' && TRAIN.keeper) {
    /* behind the keeper looking up the pitch: your own goal line in front of you and
       the shooter in the distance, so the drill reads like a real keeper's view */
    const gk = TRAIN.keeper;
    const gx = -side(gk.team) * HL;
    const out = Math.sign(gk.pos.x - gx) || 1;        // the way he faces, off his line
    const camT = _camT.set(gk.pos.x - out * 10.5, 5.0, gk.pos.z * 0.2 + 0.3);
    const lookT = _camL.set(gk.pos.x + out * 9, 0.4, gk.pos.z * 0.2);
    const kk = 1 - Math.pow(0.0016, dt);
    camPos.lerp(camT, kk); camLook.lerp(lookT, kk);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    return;
  }
  if (match.saveCam > 0 && match.saveGk) {
    /* a short push-in on the keeper: the catch, in his hands */
    const gk = match.saveGk;
    const k = 1 - match.saveCam / SAVE_CAM;
    const push = Math.sin(Math.min(1, k * 1.25) * Math.PI);
    const gx = -side(gk.team) * HL;
    const back = Math.sign(gk.pos.x - gx) || 1;          // away from his own goal line
    const d = 6.8 - 3.4 * push;
    const camT = _camT.set(gk.pos.x + back * d * 0.62, 1.85 + 0.45 * push, gk.pos.z + d * 0.66);
    const lookT = _camL.set(gk.pos.x + back * 0.18, 1.30, gk.pos.z);
    const kk = 1 - Math.pow(0.0016, dt);
    camPos.lerp(camT, kk); camLook.lerp(lookT, kk);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    return;
  }
  if (camMode !== camModePrev) { camModePrev = camMode; camBlendT = 0.6; }
  if (camBlendT > 0) camBlendT = Math.max(0, camBlendT - dt);
  // a slower glide while the view is changing, a tighter one once it has settled
  let rate = camBlendT > 0 ? 0.05 : 0.0022;
  if (Math.hypot(controlled.vel.x, controlled.vel.z) > 6.4) rate *= 0.45;   // tighter when he sprints
  let target = _camT, look = _camL;

  if (match.goalCam > 0 && match.goalScorer) {
    // a slow arc round the scorer: him, the goal he just scored in, and the crowd behind it
    const s = match.goalScorer;
    const gx = side(s.team) === 1 ? HL : -HL;      // the goal he scored in
    const away = s.pos.x > gx ? -1 : 1;            // back out onto the pitch
    const drift = match.goalCam * 0.22;            // a slow drift, not a whip round
    target.set(s.pos.x + away * Math.cos(drift) * 16, 10, s.pos.z + Math.sin(drift + 0.5) * 13);
    look.set(s.pos.x * 0.55 + gx * 0.45, 1.6, s.pos.z * 0.6);
    camClampToPitch(target);
    const kk = 1 - Math.pow(0.02, dt);
    camPos.lerp(target, kk); camLook.lerp(look, kk);
    applyCameraShake(dt);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    return;
  }

  if (camMode === 'broadcast') {
    // side-on, the way a match is filmed
    const bx = THREE.MathUtils.clamp(ball.pos.x * 0.55 + controlled.pos.x * 0.45, -HL + 10, HL - 10);
    target.set(bx, portrait ? 34 : 26, HW + (portrait ? 16 : 8));
    look.set(bx, 1.2, THREE.MathUtils.clamp(ball.pos.z * 0.25, -12, 12));
    camClampToPitch(target);
    const kb = 1 - Math.pow(0.01, dt);
    camPos.lerp(target, kb); camLook.lerp(look, kb);
    applyCameraShake(dt);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    sun.position.set(camPos.x + 40, 70, 40);
    sunTarget.position.set(ball.pos.x, 0, ball.pos.z);
    return;
  }

  if (camMode === 'wide') {
    /* the complete match area: the height is set from the screen shape so all
       four corners and both goals stay in frame on any landscape screen */
    const h = THREE.MathUtils.clamp(72 * Math.pow(2.0 / Math.max(aspect, 0.6), 1.15), 72, 190);
    target.set(0, h, portrait ? 44 : 38);
    look.set(0, 2, portrait ? 6 : 8);
  } else {
    // follow the player under control: behind him, high enough to see the pitch ahead
    const p = controlled;
    const dir = side(p.team);
    const lead = 0.22;                       // how far ahead of him the camera aims
    const loose = ball.owner ? 0.18 : 0.42;  // a loose ball pulls the frame more
    const ax = p.pos.x * (1 - loose) + ball.pos.x * loose + p.vel.x * lead;
    const az = p.pos.z * (1 - loose) + ball.pos.z * loose + p.vel.z * lead;
    const desk = !touchOn();
    /* the shipped distance, dipped briefly while a shot is on its way */
    /* a power shot gets its own push in, on top of the normal lean the camera takes
     on any strike: short, smooth, and never while a replay or a restart owns the view */
  const pz = (replay || match.paused || match.celebrating) ? 0 : (match.powerZoom || 0);
  const zoom = (SETTINGS.camDist || 1) * (1 - 0.18 * Math.min(1, (match.shotCam || 0) / 0.85) - 0.13 * pz);
    const back = (portrait ? 19 : (desk ? 14 : 13.5)) * zoom;
    const high = (portrait ? 22 : (desk ? 14 : 13.5)) * zoom;
    // stay behind him, but never so far back that the camera leaves the pitch
    const camX = THREE.MathUtils.clamp(ax - dir * back + p.vel.x * 0.10, -HL + 5, HL - 5);
    // a natural side offset: he sits a little off centre with the pitch ahead of him
    const sideOff = THREE.MathUtils.clamp(az * 0.30, -7, 7);
    target.set(camX, high, THREE.MathUtils.clamp(az * 0.62 + sideOff + 4.5, -HW + 4, HW - 4));
    look.set(
      THREE.MathUtils.clamp(ax + dir * 12 + p.vel.x * 0.18, -HL + 1, HL - 1),
      0.7,
      az * 0.78
    );
  }
  const k = 1 - Math.pow(rate, dt);
  camPos.lerp(target, k);
  camLook.lerp(look, k);
  camClampToPitch(camPos);
  applyCameraShake(dt);
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  sun.position.set(camPos.x + 40, 70, 40);
  sunTarget.position.set(ball.pos.x, 0, ball.pos.z);
}

/* ---------------------------------------------------------
   replays and highlights
   ---------------------------------------------------------
   A goal is replayed from the last few seconds of real play. The sim is not
   re-run: twenty times a second the transforms of the players and the ball are
   copied into a ring buffer, and a clip is played back by writing them straight
   back onto the same objects. So the replay is exactly what happened, however
   the limbs were posed at the time, and it costs no physics. */
const REPLAY = {
  hz: 20,          // snapshots a second
  back: 4.2,       // seconds of build-up a goal clip keeps
  speed: 0.55,     // played back slower than real time
  hold: 0.9,       // a beat on the last frame
  maxClips: 8      // goals kept for the highlights reel
};
let recBuf = [], recAcc = 0, replay = null, reel = null, rpInit = false;
const rpCamS = new THREE.Vector3(), rpLookS = new THREE.Vector3();
const rpCamT = new THREE.Vector3(), rpLookT = new THREE.Vector3();
const elReplay = document.getElementById('replay');
const elReplayLabel = document.getElementById('replaylabel');
const elReplayCap = document.getElementById('replaycap');

/* the nodes worth recording: the body groups that the pose code rotates.
   Meshes inside them are static, so they ride along for free. */
function recActor(p) {
  let a = p.__rec;
  if (!a || a.mesh !== p.mesh) {
    const nodes = [];
    p.mesh.traverse(o => { if (o === p.mesh || o.isGroup) nodes.push(o); });
    a = p.__rec = { mesh: p.mesh, nodes: nodes };
  }
  return a;
}

function snapFrame() {
  const f = { a: [], b: [ball.pos.x, ball.pos.y, ball.pos.z,
    ballMesh.rotation.x, ballMesh.rotation.y, ballMesh.rotation.z] };
  const cast = players.concat([referee]);
  for (const p of cast) {
    if (!p.mesh) continue;
    const r = recActor(p);
    const d = new Float32Array(r.nodes.length * 7);
    let i = 0;
    for (const n of r.nodes) {
      d[i++] = n.position.x; d[i++] = n.position.y; d[i++] = n.position.z;
      d[i++] = n.quaternion.x; d[i++] = n.quaternion.y; d[i++] = n.quaternion.z; d[i++] = n.quaternion.w;
    }
    f.a.push({ p: p, r: r, vis: p.mesh.visible, d: d });
  }
  return f;
}

function pushFrame() {
  recBuf.push(snapFrame());
  const cap = Math.round(REPLAY.back * REPLAY.hz);
  while (recBuf.length > cap) recBuf.shift();
}

function goalClip() {
  const want = Math.round(REPLAY.back * REPLAY.hz);
  return recBuf.length >= 12 ? recBuf.slice(-want) : null;
}

function applyFrame(f) {
  for (const e of f.a) {
    if (e.p.mesh !== e.r.mesh) continue;        // he was substituted since the clip
    e.p.mesh.visible = e.vis;
    let i = 0;
    for (const n of e.r.nodes) {
      n.position.set(e.d[i], e.d[i + 1], e.d[i + 2]);
      n.quaternion.set(e.d[i + 3], e.d[i + 4], e.d[i + 5], e.d[i + 6]);
      i += 7;
    }
    if (e.p.shadow) e.p.shadow.position.set(e.r.nodes[0].position.x, 0.02, e.r.nodes[0].position.z);
  }
  ball.pos.set(f.b[0], f.b[1], f.b[2]);
  ballMesh.position.copy(ball.pos);
  ballMesh.rotation.set(f.b[3], f.b[4], f.b[5]);
  if (ballShadow) {
    const h = Math.max(0, ball.pos.y - BALL_R);
    ballShadow.position.set(ball.pos.x, 0.015, ball.pos.z);
    ballShadow.scale.setScalar(0.7 + h * 0.22);
    ballShadow.material.opacity = Math.max(0.18, 0.8 - h * 0.3);
  }
}

function replayBadge(on, label, cap) {
  document.body.classList.toggle('replaying', !!on);
  if (elReplayLabel && label) elReplayLabel.textContent = label;
  if (elReplay) elReplay.classList.toggle('show', !!on);
  if (elReplayCap) {
    if (cap !== undefined) elReplayCap.textContent = cap || '';
    elReplayCap.classList.toggle('show', !!on && !!cap);
  }
}

/* SKIP: jump straight from the celebration or the replay to the kick off. Every
   camera and phase timer it could leave behind is cleared here. */
function skipGoalSequence() {
  if (replay) endReplay();
  match.replayDelay = 0; match.replayClip = null;
  match.celebrating = false;
  match.goalCam = 0; match.goalFlash = 0; match.saveCam = 0; match.powerZoom = 0; match.shotCam = 0;
  for (const q of players) { q.celebT = 0; q.celebrateT = 0; q.celebTarget = null; }
  camBlendT = 0.9;                     // the camera blends back rather than snapping
  match.phase = 'kickoff';
  match.restartTimer = 0.35;
  ball.owner = null; ball.vel.set(0, 0, 0); ball.pos.set(0, BALL_R, 0);
  resetPositions(match.kickoffTeam);
  skipShown = null; setSkipBtn(false);
  showHint('Skipped', 600);
}

let skipShown = null;
function setSkipBtn(on) {
  const el = document.getElementById('skipBtn');
  if (!el) return;
  if (on) el.classList.add('show'); else el.classList.remove('show');
}

function startReplay(frames, label, cap, onDone) {
  if (!frames || frames.length < 8) { if (onDone) onDone(); return; }
  replay = { frames: frames, i: 0, acc: 0, hold: 0, done: onDone || null, idle: false };
  ringMesh.visible = false;
  rpInit = false;
  replayBadge(true, label || 'REPLAY', cap);
  applyFrame(frames[0]);
}

function endReplay() {
  const cb = replay && replay.done;
  replay = null;
  ringMesh.visible = true;
  replayBadge(false);
  camBlendT = 0.9;
  if (cb) cb();
}

function updateReplay(dt) {
  const last = replay.frames.length - 1;
  replay.acc += dt * REPLAY.speed * REPLAY.hz;
  while (replay.acc >= 1 && replay.i < last) { replay.acc -= 1; replay.i++; }
  applyFrame(replay.frames[replay.i]);
  if (!anyInput()) replay.idle = true;
  if (replay.i >= last) {
    replay.hold += dt;
    if (replay.hold >= REPLAY.hold) endReplay();
  } else if (replay.idle && replay.i > 6 && anyInput()) {
    endReplay();                                 // a tap skips to the kick off
  }
}

/* the replay angle: low behind the ball, looking at the goal it is heading for */
function updateReplayCamera(dt) {
  const bx = ball.pos.x, bz = ball.pos.z;
  const dir = Math.sign(bx) || 1;
  rpCamT.set(bx - dir * 9.5, 4.6, THREE.MathUtils.clamp(bz + 11.5, -HW + 5, HW - 5));
  camClampToPitch(rpCamT);
  rpLookT.set(bx + dir * 1.6, 1.05, bz * 0.72);
  if (!rpInit) { rpCamS.copy(rpCamT); rpLookS.copy(rpLookT); rpInit = true; }
  const k = 1 - Math.pow(0.0015, dt);
  rpCamS.lerp(rpCamT, k); rpLookS.lerp(rpLookT, k);
  camera.position.copy(rpCamS);
  camera.lookAt(rpLookS);
  sun.position.set(rpCamS.x + 40, 70, 40);
  sunTarget.position.set(bx, 0, bz);
}

/* the highlights reel: every goal of the match, back to back, off the full time card */
function playHighlights() {
  const list = match.clips.filter(c => c.frames && c.frames.length >= 8);
  if (!list.length) return;
  uiClick();
  close(document.getElementById('ovFull'));
  match.paused = false;
  reel = { list: list, i: 0 };
  stepHighlights();
}

function stepHighlights() {
  if (!reel) return;
  if (reel.i >= reel.list.length) {
    reel = null;
    open(document.getElementById('ovFull'));
    return;
  }
  const c = reel.list[reel.i];
  startReplay(c.frames, 'HIGHLIGHTS ' + (reel.i + 1) + '/' + reel.list.length,
    (c.name || 'GOAL') + '   ' + mmss(c.clock) + '   ' + c.score,
    () => { if (reel) { reel.i++; stepHighlights(); } });
}

/* ---------------------------------------------------------
   HUD frame
   --------------------------------------------------------- */
let miniTimer = 0, fpsAcc = 0, fpsFrames = 0, crowdTimer = 0;
let hudT = 0, lastClock = '';
function updateHud(dt) {
  hudT += dt;
  if (hudT > 0.2) {
    hudT = 0;
    const c = clockText();
    if (c !== lastClock) {
      lastClock = c; elClock.textContent = c;
      elClock.classList.toggle('is-training', c === 'TRAINING');
    }
  }
  ringMesh.position.set(controlled.pos.x, 0.045, controlled.pos.z);
  ringMesh.material.opacity = 0.55 + 0.35 * Math.abs(Math.sin(performance.now() * 0.004));
  const stamPct = Math.round(controlled.stamina * 100);
  elStam.style.width = stamPct + '%';
  elStam.style.background = controlled.stamina < 0.28
    ? 'linear-gradient(90deg,#ff6a5e,#ffb347)'
    : 'linear-gradient(90deg,#28d17c,#a6f04f)';
  /* the same bar, now readable: a number, and it pulses when he is nearly empty */
  if (elStampct) elStampct.textContent = stamPct + '%';
  const lowStam = controlled.stamina < 0.25;
  if (lowStam !== stamLow) {
    stamLow = lowStam;
    const bar = document.getElementById('stam'), top = document.getElementById('stamtop');
    if (bar) bar.classList.toggle('low', lowStam);
    if (top) top.classList.toggle('low', lowStam);
  }
  if (hintTimer > 0) { hintTimer -= dt; if (hintTimer <= 0) elHint.classList.remove('show'); }
  if (bannerTimer > 0) { bannerTimer -= dt; if (bannerTimer <= 0) elBanner.classList.remove('show'); }
  const skipOn = !!(replay || match.replayDelay > 0 || match.celebrating);
  if (skipOn !== skipShown) { skipShown = skipOn; setSkipBtn(skipOn); }
  if (match.goalFlash > 0) match.goalFlash = Math.max(0, match.goalFlash - dt);
  if (netHit.t > 0) {
    netHit.t = Math.max(0, netHit.t - dt);
    const k = 1 - netHit.t / netHit.dur;
    /* three quick swings that die away, pushed into the goal the ball went in */
    const swing = Math.sin(k * Math.PI * 6) * Math.exp(-k * 4.5);
    for (const n of goalNets) n.net.position.x = netHit.amp * swing;
  }
  ledTex.offset.x = (ledTex.offset.x - dt * 0.045) % 1;
  crowdTimer += dt;
  if (crowdTimer > (SETTINGS.quality === 'low' ? 1.1 : 0.34)) {
    crowdTimer = 0;
    drawCrowd(performance.now() * 0.001);
    if (bowlCrowdMat) {
      const surge = match.crowdSurge > 0 ? match.crowdSurge : 0;
      bowlCrowdMat.emissiveIntensity = 0.5 + surge * 0.85;
    }
  }
  if (match.crowdSurge > 0) match.crowdSurge = Math.max(0, match.crowdSurge - dt * 0.45);
  if (match.shotCam > 0) match.shotCam = Math.max(0, match.shotCam - dt);
  if (match.powerZoom > 0) match.powerZoom = Math.max(0, match.powerZoom - dt * 1.6);
  miniTimer += dt;
  if (miniTimer > 0.1) { miniTimer = 0; drawMini(); }
  if (SETTINGS.fps) {
    fpsAcc += dt; fpsFrames++;
    if (fpsAcc > 0.5) { elFps.textContent = Math.round(fpsFrames / fpsAcc) + ' fps'; fpsAcc = 0; fpsFrames = 0; }
  }
}

/* ---------------------------------------------------------
   overlays / settings wiring
   --------------------------------------------------------- */
const ovPause = document.getElementById('ovPause');
const ovSet = document.getElementById('ovSet');

function togglePause() {
  if (match.phase === 'fulltime' || app.screen !== 'match') return;
  match.paused = !match.paused;
  ovPause.classList.toggle('show', match.paused);
  document.getElementById('pauseSub').textContent =
    match.phase === 'kickoff' ? 'Kick off' : periodLabel();
  sfx.ambient(match.paused ? 0.09 : 0.2, 0.4);
  if (match.paused) {
    document.getElementById('pauseScore').textContent = match.scoreHome + ' - ' + match.scoreAway;
    document.getElementById('pauseTime').textContent = clockText() + ' · ' + periodLabel();
  }
}
document.getElementById('btnPause').onclick = togglePause;
document.getElementById('btnResume').onclick = () => { match.paused = false; ovPause.classList.remove('show'); sfx.ambient(0.2, 0.5); };
document.getElementById('btnRestart1').onclick = () => restartMatch();
document.getElementById('btnRestart2').onclick = () => restartMatch();
document.getElementById('btnHighlights').onclick = () => playHighlights();
document.getElementById('btnSecond').onclick = () => {
  document.getElementById('ovHalf').classList.remove('show');
  startSecondHalf();
};
document.getElementById('btnCam').onclick = () => cycleCamera();
document.getElementById('btnSet').onclick = () => { ovSet.classList.add('show'); match.paused = true; };
document.getElementById('btnCloseSet').onclick = () => { ovSet.classList.remove('show'); match.paused = false; };

function cycleCamera() {
  camMode = camMode === 'follow' ? 'wide' : camMode === 'wide' ? 'broadcast' : 'follow';
  SETTINGS.camera = camMode;
  document.querySelectorAll('#segCam button').forEach(b => b.classList.toggle('sel', b.dataset.cam === camMode));
  showHint('Camera: ' + camMode, 900);
}

let dynScale = 1;        // adaptive resolution: drops when the frame rate does
function applyQuality() {
  const low = SETTINGS.quality === 'low';
  const scale = SETTINGS.scale || 1;
  renderer.shadowMap.enabled = !low;
  sun.castShadow = !low;
  /* a phone screen does not need 2x pixels to look sharp: capping it is the
     single biggest frame rate win on a low-end device */
  const cap = touchOn() ? 1.5 : 2;
  const dpr = low ? Math.min(1, window.devicePixelRatio || 1) : Math.min(window.devicePixelRatio || 1, cap);
  renderer.setPixelRatio(dpr * scale * dynScale);
  scene.fog = low ? null : new THREE.Fog(0x0a1730, 240, 620);
}

function touchOn() {
  if (SETTINGS.touch === 'on') return true;
  if (SETTINGS.touch === 'off') return false;
  // a phone held in landscape can report a fine pointer until the first touch,
  // so a short viewport counts as touch too: the pad must never vanish on a phone
  return window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 900 || window.innerHeight < 500;
}
function applyTouch() {
  const on = touchOn();
  document.getElementById('stickzone').style.display = on ? 'block' : 'none';
  document.getElementById('buttons').style.display = on ? 'block' : 'none';
  /* on a very short landscape phone the hint would sit under the stick, so it
     steps aside instead of being clipped */
  const tight = window.matchMedia('(max-height: 430px) and (orientation: landscape) and (max-width: 640px)').matches;
  document.getElementById('stickhint').style.display = (on && !tight) ? 'block' : 'none';
  /* the hint strip is for a keyboard. On a touch screen the buttons are the
     labels, so the strip is not drawn at all */
  const strip = document.getElementById('ctlstrip');
  if (strip) strip.style.display = on ? 'none' : 'flex';
  if (typeof drawCtlStrip === 'function') drawCtlStrip();
}

document.querySelectorAll('#segQ button').forEach(b => b.onclick = () => {
  SETTINGS.quality = b.dataset.q;
  document.querySelectorAll('#segQ button').forEach(x => x.classList.toggle('sel', x === b));
  applyQuality();
});
document.querySelectorAll('#segCam button').forEach(b => b.onclick = () => {
  camMode = b.dataset.cam; SETTINGS.camera = camMode;
  document.querySelectorAll('#segCam button').forEach(x => x.classList.toggle('sel', x === b));
});
document.querySelectorAll('#segS button').forEach(b => b.onclick = () => {
  SETTINGS.sound = b.dataset.s === 'on';
  document.querySelectorAll('#segS button').forEach(x => x.classList.toggle('sel', x === b));
  sfx.setVol(); if (SETTINGS.sound) sfx.resume();
});
document.getElementById('vol').oninput = (e) => { SETTINGS.volume = e.target.value / 100; sfx.setVol(); };
document.getElementById('camd').oninput = (e) => { SETTINGS.camDist = e.target.value / 100; };
document.getElementById('camd').addEventListener('input', () => saveSettings());
document.querySelectorAll('#segT button').forEach(b => b.onclick = () => {
  SETTINGS.touch = b.dataset.t;
  document.querySelectorAll('#segT button').forEach(x => x.classList.toggle('sel', x === b));
  applyTouch();
});
document.querySelectorAll('#segF button').forEach(b => b.onclick = () => {
  SETTINGS.fps = b.dataset.f === 'on';
  elFps.style.display = SETTINGS.fps ? 'block' : 'none';
  document.querySelectorAll('#segF button').forEach(x => x.classList.toggle('sel', x === b));
});

/* ---------------------------------------------------------
   match flow
   --------------------------------------------------------- */
function applyMatchContext() {
  const p = APP.pending;
  match.knockout = !!(p && (p.where === 'ko' || p.where === 'cup'));
  match.et = 0; match.so = null; match.soWinner = null; match.goals = [];
  soShow(false);
  applySquad();
}

function restartMatch() {
  match.stats = { shotsH: 0, shotsA: 0, foulsH: 0, foulsA: 0, cardsH: 0, cardsA: 0, possH: 0, possA: 0 };
  match.an = { h1: mkAn(), h2: mkAn() };
  applyMatchContext();
  for (const p of players) { p.off = false; p.yellows = 0; if (p.mesh) p.mesh.visible = true; }
  restart = null;
  match.clips = []; match.replayClip = null; match.replayDelay = 0;
  match.subsUsed = 0;
  reel = null;
  if (replay) { replay = null; ringMesh.visible = true; replayBadge(false); }
  match.scoreHome = 0; match.scoreAway = 0;
  match.clock = 0; match.half = 1; match.paused = false;
  match.phase = 'kickoff'; match.restartTimer = 1.8;
  sideSwap = 1;                  // first half: back to the original ends
  updateScore();
  resetPositions(1);
  setControlled(homeTeam[9]);
  document.getElementById('ovFull').classList.remove('show');
  document.getElementById('ovHalf').classList.remove('show');
  document.getElementById('ovPause').classList.remove('show');
  showBanner('KICK OFF');
  sfx.whistle();
  sfx.ambient(0.2);
}

function startSecondHalf() {
  match.half = 2;
  match.clock = HALF_SECONDS;
  match.phase = 'kickoff';
  match.restartTimer = 1.8;
  sideSwap = -1;                 // the teams change ends at half time
  resetPositions(-1);
  setControlled(homeTeam[9]);
  showBanner('SECOND HALF');
  sfx.whistle();
}

/* ---------------------------------------------------------
   resize / loop
   --------------------------------------------------------- */
function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  applyTouch();
  if (!stickActive) restStick();
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 250));
window.addEventListener('pointerdown', () => sfx.resume(), { once: true });

let last = performance.now();
let started = false;

const perf = { logic: 0, draw: 0, fps: 0, frames: 0, lastT: 0 };
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (app.screen === 'menu') menuT += dt;
  if (app.screen === 'intro') { app.introT += dt; if (app.introT >= INTRO_TOTAL) startMatch(); }
  const t0 = performance.now();
  let sdt = dt;
  if (slowT > 0) { slowT = Math.max(0, slowT - dt); sdt = dt * SLOW_SCALE; }
  if (!match.paused) updateMatch(sdt);
  updateCamera(sdt);
  updateHud(dt);
  trainingWatch(dt);
  /* the LED ring is the club's branding round the pitch: it stays lit in play, in a
     drill and on the menus, which is what he asked for */
  if (ledRingRef) ledRingRef.visible = true;
  const t1 = performance.now();
  renderer.render(scene, camera);
  const t2 = performance.now();
  perf.logic = perf.logic * 0.9 + (t1 - t0) * 0.1;
  perf.draw = perf.draw * 0.9 + (t2 - t1) * 0.1;
  perf.frames++;
  if (t2 - perf.lastT > 1000) {
    perf.fps = perf.frames * 1000 / (t2 - perf.lastT);
    perf.frames = 0; perf.lastT = t2;
    /* hold the frame rate up on a slow device by giving up resolution, and take
       it back when there is headroom again */
    if (started) {
      if (perf.fps < 40 && dynScale > 0.62) { dynScale = Math.max(0.62, dynScale - 0.12); applyQuality(); }
      else if (perf.fps > 56 && dynScale < 1) { dynScale = Math.min(1, dynScale + 0.06); applyQuality(); }
    }
  }
}

/* boot */
function boot() {
  applyQuality();
  applyTouch();
  buildTeamPickers();
  applyTeams();
  updateScore();
  resetPositions(1);
  setControlled(homeTeam[9]);
  match.phase = 'kickoff';
  match.restartTimer = 2.2;
  updateCamera(1);
  restStick();
  drawMini();
  document.getElementById('loading').style.display = 'none';
  applyMode();
  match.paused = true;   // the menu is a real screen: nothing runs until PLAY
  app.screen = 'menu';
  menuT = 0;
  setHud(false);
  syncSettingsUI();
  showBanner('FOOTBALL 2027');
  requestAnimationFrame(animate);
}
boot();

/* =========================================================
   screens: menu, modes, how to play, credits, intro
   ========================================================= */
const ovMenu = document.getElementById('ovMenu');
const ovIntro = document.getElementById('ovIntro');
const ovModes = document.getElementById('ovModes');
const ovHow = document.getElementById('ovHow');
const ovCredits = document.getElementById('ovCredits');
const ovSetEl = document.getElementById('ovSet');
const ovPauseEl = document.getElementById('ovPause');

function uiClick() { sfx.resume(); sfx.ui(); }
function setHud(on) { const h = document.getElementById('hud'); if (h) h.style.display = on ? 'block' : 'none'; }
function open(el) { if (el) el.classList.add('show'); }
function close(el) { if (el) el.classList.remove('show'); }
function only(el) {
  [ovMenu, ovIntro, ovModes, ovHow, ovCredits, ovSetEl, ovPauseEl, ovTeamsEl, document.getElementById('ovMatch')].forEach(x => { if (x && x !== el) x.classList.remove('show'); });
  open(el);
}

function openTeams() { uiClick(); only(ovTeamsEl); }
function closeTeams() { uiClick(); applyTeams(); only(ovMenu); }
const ovTeamsEl = document.getElementById('ovTeams');
document.getElementById('btnTeams').onclick = () => openTeams();
document.getElementById('btnTeamsDone').onclick = () => closeTeams();
document.getElementById('btnTeamsX').onclick = () => closeTeams();

function startIntro() {
  uiClick();
  setHud(false);
  only(ovIntro);
  match.paused = true;
  app.screen = 'intro';
  app.introT = 0;
  const tf = document.querySelectorAll('#ovIntro .tform');
  if (tf[0]) tf[0].textContent = squadNow().form + ' \u00B7 HOME';
  if (tf[1]) tf[1].textContent = AWAY_FORM + ' \u00B7 AWAY';
  document.getElementById('introInfo').textContent =
    teamHomeSel.name + ' vs ' + teamAwaySel.name + ' · ' + Math.round(HALF_SECONDS / 60) + ' MINUTE HALVES · ' + DIFF.name.toUpperCase();
}

function startMatch() {
  /* a fresh match is never a training match unless the caller says so */
  match.training = false;
  match.paidOut = false;          // a fresh match can pay again
  close(ovIntro);
  setHud(true);
  app.screen = 'match';
  match.paused = false;
  match.phase = 'kickoff';
  match.restartTimer = 1.8;
  match.half = 1;
  applyMatchContext();
  sideSwap = 1;
  match.clock = 0;
  resetPositions(1);
  setControlled(homeTeam[9]);
  showBanner('KICK OFF');
  sfx.whistle();
  sfx.ambient(0.2);
  showHint(touchOn() ? 'Joystick to move — buttons change with the ball' : 'WASD to move — K shoot, J pass', 3600);
}

function goMenu() {
  stopTraining();          // a drill HUD was riding on top of a live match after pause-menu exit
  uiClick();
  setHud(false);
  app.screen = 'menu';
  app.returnTo = null;
  match.paused = true;
  menuT = 0;
  only(ovMenu);
  sfx.ambient(0.07);
}

document.getElementById('btnPlay').onclick = () => { uiClick(); startFromApp(); };
document.getElementById('btnSkip').onclick = () => { if (app.screen === 'intro') { uiClick(); startMatch(); } };
ovIntro.addEventListener('pointerdown', () => { if (app.screen === 'intro') startMatch(); });
document.getElementById('btnModes').onclick = () => { uiClick(); only(ovModes); };
document.getElementById('btnHow').onclick = () => { uiClick(); only(ovHow); };
document.getElementById('btnCredits').onclick = () => { uiClick(); only(ovCredits); };
document.getElementById('btnSettings2').onclick = () => { uiClick(); app.returnTo = 'menu'; only(ovSetEl); };
document.getElementById('btnHowBack').onclick = () => { uiClick(); only(ovMenu); };
document.getElementById('btnCreditsBack').onclick = () => { uiClick(); only(ovMenu); };
document.getElementById('btnModesBack').onclick = () => { uiClick(); only(ovMenu); };
document.getElementById('btnStartMode').onclick = () => { uiClick(); startFromApp(); };
document.getElementById('btnPauseMenu').onclick = goMenu;
document.getElementById('btnFullMenu').onclick = goMenu;
document.getElementById('btnPauseSet').onclick = () => { uiClick(); app.returnTo = 'pause'; only(ovSetEl); };

/* settings from the pause card return to the pause card, from the menu to the menu */
function closeSettings() {
  uiClick();
  if (app.returnTo === 'menu') { app.returnTo = null; only(ovMenu); match.paused = true; }
  else if (app.returnTo === 'app') { app.returnTo = null; close(ovSetEl); openApp(); }
  else if (app.returnTo === 'pause') { app.returnTo = null; only(ovPauseEl); match.paused = true; }
  else { close(ovSetEl); match.paused = false; }
}
document.getElementById('btnCloseSet').onclick = closeSettings;
const btnSetX = document.getElementById('btnSetX');
if (btnSetX) btnSetX.onclick = closeSettings;
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && ovSetEl.classList.contains('show')) { e.preventDefault(); closeSettings(); }
});

/* game modes */
document.querySelectorAll('#segMode button').forEach(b => b.onclick = () => {
  uiClick();
  document.querySelectorAll('#segMode button').forEach(x => x.classList.toggle('sel', x === b));
});
document.querySelectorAll('#segDiff button').forEach(b => b.onclick = () => {
  uiClick();
  SETTINGS.difficulty = b.dataset.d;
  document.querySelectorAll('#segDiff button').forEach(x => x.classList.toggle('sel', x === b));
  saveSettings(); applyDifficulty();
});
document.querySelectorAll('#segHalf button').forEach(b => b.onclick = () => {
  uiClick();
  SETTINGS.half = +b.dataset.h;
  document.querySelectorAll('#segHalf button').forEach(x => x.classList.toggle('sel', x === b));
  saveSettings(); applyDifficulty();
});
document.querySelectorAll('#segR button').forEach(b => b.onclick = () => {
  uiClick();
  SETTINGS.scale = +b.dataset.r;
  document.querySelectorAll('#segR button').forEach(x => x.classList.toggle('sel', x === b));
  saveSettings(); applyQuality();
});

/* keep every settings control showing what is actually stored */
function syncSettingsUI() {
  const pick = (sel, attr, val) => document.querySelectorAll(sel + ' button').forEach(b => b.classList.toggle('sel', b.dataset[attr] === String(val)));
  pick('#segQ', 'q', SETTINGS.quality);
  camMode = SETTINGS.camera || 'follow';
  pick('#segCam', 'cam', camMode);
  pick('#segS', 's', SETTINGS.sound ? 'on' : 'off');
  pick('#segT', 't', SETTINGS.touch);
  pick('#segF', 'f', SETTINGS.fps ? 'on' : 'off');
  pick('#segR', 'r', SETTINGS.scale);
  pick('#segDiff', 'd', SETTINGS.difficulty);
  pick('#segHalf', 'h', SETTINGS.half);
  const v = document.getElementById('vol');
  if (v) v.value = Math.round(SETTINGS.volume * 100);
  const cd = document.getElementById('camd');
  if (cd) cd.value = Math.round((SETTINGS.camDist || 1) * 100);
}

/* every settings change is remembered */
[['#segQ', 'quality'], ['#segCam', 'camera'], ['#segT', 'touch']].forEach(() => {});
document.querySelectorAll('#segQ button, #segCam button, #segS button, #segT button, #segF button').forEach(b => {
  const prev = b.onclick;
  b.onclick = (e) => { if (prev) prev.call(b, e); saveSettings(); };
});
document.getElementById('vol').addEventListener('input', () => saveSettings());
document.getElementById('vol').addEventListener('change', () => saveSettings());

/* every handler is attached by now: replay the first tap if it arrived too early */
window.__uiReady = true;
(function replayEarlyTap() {
  const q = window.__tapQueue || [];
  window.__tapQueue = [];
  const last = q[q.length - 1];
  if (!last) return;
  const el = document.getElementById(last);
  if (el && typeof el.click === 'function') setTimeout(() => { el.click(); }, 0);
})();

/* PC: hide the touch pad once keyboard input is in use, bring it back on touch */
window.addEventListener('keydown', () => document.body.classList.add('kb'), { once: true });
window.addEventListener('touchstart', () => document.body.classList.remove('kb'), { passive: true });

/* the skip button: one tap and the goal sequence is over */
(() => {
  const el = document.getElementById('skipBtn');
  if (!el) return;
  const go = (e) => { e.preventDefault(); e.stopPropagation(); skipGoalSequence(); };
  el.addEventListener('pointerdown', go);
})();

/* expose a tiny debug handle for automated checks */
window.__fb = {
  match, ball, players, SETTINGS, camera, scene, goalNets, ROLL_DECEL, app, DIFFICULTY, sfx,
  get diff() { return DIFF; },
  startMatch, startIntro, goMenu,
  pass, shoot, clearBall, giveBall, doTackle, hardTackle, switchPlayer, updateMode, airStrike,
  normalShot, drivenShot, lobShot, powerShot, fakeShot, loftedPass, loftedTarget, classifyGesture,
  tackleContact, tackleOutcome, deflectBall, clearBallFor, clearAway, crossBall, startChallenge, resolveChallenge,
  decideDefence, bestChallenger, ballMeeting, keeperGoalKick, keeperRelease, keeperDistribute, setPieceShape,
  updateMatch,
  skill, SK, skillBusy, skillRoll, skillStepOver, skillDragBack, skillRainbow, knockUp, spinTurn, knockForward, rainbowFlick,
  get charge() { return charge; }, get powerEl() { return powerEl; }, startCharge, releaseCharge,
  awardPenalty, beginRestart, armSwipeKick, strikeSetPiece, get swipeKick() { return swipeKick; },
  offsideBlocker, get offsideExempt() { return offsideExempt; },
  bookPlayer, sendOff, beginRestart, isOffside, placeWall, statsHtml,
  get pendingOffside() { return pendingOffside; }, rainbowFlick, doTackle, hardTackle, get perf() { return perf; },
  get restart() { return restart; },
  get uiMode() { return uiMode; },
  get controlled() { return controlled; },
  get so() { return match.so; }, soKick: (team, aim, power) => soKick(team, aim, power), get soState() { return match.so; },
  startShootout, startExtraTime, doFullTime, get etHalf() { return ET_HALF(); }, get halfSeconds() { return HALF_SECONDS; },
  get APP() { return APP; }, startTraining, stopTraining, get TRAIN() { return TRAIN; }, trainSetup, trainingWatch,
  get slots() { return SLOTS; }, newSlot, switchSlot, exportSlot, importSlotFile, renderSaves,
  get info() { return renderer.info.render; },
  skipGoalSequence, get netHit() { return netHit; },
  say, comm, COMM
};

/* =========================================================
   APP SHELL: main menu, mode selection, team select, setup, preview
   ========================================================= */
const TEAM_META = {
  alex:  { country: 'EGY', cat: 'club', ovr: 84, att: 85, mid: 84, def: 82 },
  nile:  { country: 'EGY', cat: 'club', ovr: 82, att: 83, mid: 81, def: 80 },
  cairo: { country: 'EGY', cat: 'club', ovr: 83, att: 84, mid: 82, def: 81 },
  giza:  { country: 'EGY', cat: 'club', ovr: 79, att: 80, mid: 78, def: 78 },
  sahara:{ country: 'EGY', cat: 'club', ovr: 77, att: 79, mid: 76, def: 75 },
  delta: { country: 'EGY', cat: 'club', ovr: 80, att: 79, mid: 82, def: 79 },
  luxor: { country: 'EGY', cat: 'club', ovr: 78, att: 78, mid: 79, def: 76 },
  redsea:{ country: 'EGY', cat: 'club', ovr: 76, att: 75, mid: 77, def: 76 }
};
TEAMS.push(
  { id: 'sinai', name: 'SINAI WOLVES', short: 'SIN', crest: ['#4a5568', '#1a202c'],
    shirt: 0x4a5568, shorts: 0x111827, sock: 0x4a5568, text: '#ffffff',
    alt: { shirt: 0xffffff, shorts: 0x4a5568, sock: 0xffffff, text: '#1a202c' },
    country: 'EGY', cat: 'club', ovr: 75, att: 74, mid: 76, def: 75 },
  { id: 'aswan', name: 'ASWAN PHARAOHS', short: 'ASW', crest: ['#ffcc22', '#123a7a'],
    shirt: 0xffcc22, shorts: 0x123a7a, sock: 0xffcc22, text: '#1a1200',
    alt: { shirt: 0x123a7a, shorts: 0xffcc22, sock: 0x123a7a, text: '#ffffff' },
    country: 'EGY', cat: 'club', ovr: 78, att: 80, mid: 77, def: 76 },
  { id: 'petro', name: 'PETRO CLUB', short: 'PET', crest: ['#123a7a', '#ff7a1a'],
    shirt: 0x123a7a, shorts: 0x0b1220, sock: 0x123a7a, text: '#ffffff',
    alt: { shirt: 0xff7a1a, shorts: 0x0b1220, sock: 0xff7a1a, text: '#1a0d00' },
    country: 'EGY', cat: 'club', ovr: 77, att: 77, mid: 78, def: 75 },
  { id: 'tanta', name: 'TANTA UNITED', short: 'TAN', crest: ['#8e1d3a', '#4a0f1e'],
    shirt: 0x8e1d3a, shorts: 0xffffff, sock: 0x8e1d3a, text: '#ffffff',
    alt: { shirt: 0xffffff, shorts: 0x8e1d3a, sock: 0xffffff, text: '#4a0f1e' },
    country: 'EGY', cat: 'club', ovr: 74, att: 73, mid: 75, def: 74 },
  { id: 'neagles', name: 'NILE EAGLES', short: 'EGY', crest: ['#d6202f', '#0b1220'],
    shirt: 0xd6202f, shorts: 0xffffff, sock: 0xd6202f, text: '#ffffff',
    alt: { shirt: 0xffffff, shorts: 0xd6202f, sock: 0xffffff, text: '#0b1220' },
    country: 'EGY', cat: 'nation', ovr: 86, att: 87, mid: 85, def: 85 },
  { id: 'atlas', name: 'ATLAS LIONS', short: 'MAR', crest: ['#c8102e', '#006233'],
    shirt: 0xc8102e, shorts: 0x006233, sock: 0xc8102e, text: '#ffffff',
    alt: { shirt: 0x006233, shorts: 0xc8102e, sock: 0x006233, text: '#ffffff' },
    country: 'MAR', cat: 'nation', ovr: 87, att: 87, mid: 87, def: 86 },
  { id: 'teranga', name: 'TERANGA STARS', short: 'SEN', crest: ['#00853f', '#fdef42'],
    shirt: 0x00853f, shorts: 0xffffff, sock: 0x00853f, text: '#fdef42',
    alt: { shirt: 0xffffff, shorts: 0x00853f, sock: 0xffffff, text: '#00602c' },
    country: 'SEN', cat: 'nation', ovr: 84, att: 85, mid: 83, def: 83 },
  { id: 'supereg', name: 'SUPER EAGLES', short: 'NGA', crest: ['#008751', '#ffffff'],
    shirt: 0x008751, shorts: 0xffffff, sock: 0x008751, text: '#ffffff',
    alt: { shirt: 0xffffff, shorts: 0x008751, sock: 0xffffff, text: '#005c38' },
    country: 'NGA', cat: 'nation', ovr: 85, att: 86, mid: 84, def: 83 },
  { id: 'samba', name: 'SAMBA XI', short: 'BRA', crest: ['#ffd400', '#009c3b'],
    shirt: 0xffd400, shorts: 0x0047ab, sock: 0xffd400, text: '#003018',
    alt: { shirt: 0x0047ab, shorts: 0xffd400, sock: 0x0047ab, text: '#ffffff' },
    country: 'BRA', cat: 'nation', ovr: 90, att: 92, mid: 90, def: 87 },
  { id: 'pampas', name: 'PAMPAS XI', short: 'ARG', crest: ['#75aadb', '#ffffff'],
    shirt: 0x75aadb, shorts: 0xffffff, sock: 0x75aadb, text: '#0b1b34',
    alt: { shirt: 0x0b1b34, shorts: 0x75aadb, sock: 0x0b1b34, text: '#ffffff' },
    country: 'ARG', cat: 'nation', ovr: 90, att: 91, mid: 89, def: 88 },
  { id: 'ironxi', name: 'IRON XI', short: 'GER', crest: ['#ffffff', '#111827'],
    shirt: 0xffffff, shorts: 0x111827, sock: 0xffffff, text: '#111827',
    alt: { shirt: 0x111827, shorts: 0xffffff, sock: 0x111827, text: '#ffffff' },
    country: 'GER', cat: 'nation', ovr: 88, att: 88, mid: 89, def: 87 },
  { id: 'iberia', name: 'IBERIA XI', short: 'ESP', crest: ['#c60b1e', '#ffc400'],
    shirt: 0xc60b1e, shorts: 0x1b2a46, sock: 0xc60b1e, text: '#ffc400',
    alt: { shirt: 0xffc400, shorts: 0xc60b1e, sock: 0xffc400, text: '#5a1000' },
    country: 'ESP', cat: 'nation', ovr: 89, att: 89, mid: 90, def: 88 }
);
for (const t of TEAMS) {
  const m = TEAM_META[t.id] || { country: t.country || 'EGY', cat: t.cat || 'club', ovr: t.ovr || 78, att: t.att || 78, mid: t.mid || 78, def: t.def || 78 };
  t.country = t.country || m.country; t.cat = t.cat || m.cat;
  t.ovr = t.ovr || m.ovr; t.att = t.att || m.att; t.mid = t.mid || m.mid; t.def = t.def || m.def;
}

const SAVE_KEY = 'fb2027.save.v1';
const APP = {
  home: 'alex', away: 'nile', mode: 'quick', filter: 'all', query: '',
  setup: { stadium: 'night', diff: 'pro', half: 180, weather: 'clear', time: 'night', extraTime: false, penalties: false, awayKit: 'auto' },
  lastResult: null,
  coins: 500          // the club's money: earned from matches, spent in the market
};

/* what a match pays: a result bonus plus a goal bonus, so a win is worth more
   than a draw and a draw more than a loss, and goals always pay a little */
function matchCoins(home, away) {
  const win = 150, draw = 75, loss = 40, perGoal = 25;
  const base = home > away ? win : home === away ? draw : loss;
  return base + home * perGoal;
}

function awardCoins() {
  /* paid once per match: full time must never be able to pay twice */
  if (match.paidOut) return 0;
  match.paidOut = true;
  const gained = matchCoins(match.scoreHome, match.scoreAway);
  APP.coins = (APP.coins || 0) + gained;
  saveApp();
  renderCoins();
  return gained;
}

function renderCoins() {
  const el = document.getElementById('apCoins');
  if (el) el.textContent = (APP.coins || 0).toLocaleString('en-US');
  const el2 = document.getElementById('tmCoins');
  if (el2) el2.textContent = (APP.coins || 0).toLocaleString('en-US');
}

renderCoins();          // APP exists by the time this line runs

/* ---------------------------------------------------------
   save slots
   ---------------------------------------------------------
   A slot is one career: the clubs, the setup, the squad, the competitions and
   the trophy case. The app used to keep a single save; that one becomes slot 1
   the first time this runs, so nobody loses what they had. Export writes the
   slot to a file, import reads one back as a new slot. */
const SLOTS_KEY = 'fb2027.slots.v1';

function appSnapshot() {
  return { home: APP.home, away: APP.away, mode: APP.mode, setup: APP.setup, lastResult: APP.lastResult,
    comps: APP.comps, activeComp: APP.activeComp, squad: APP.squad, trophies: APP.trophies, coins: APP.coins,
    training: APP.training, club: APP.club, benchRoles: APP.benchRoles };
}
function freshSnapshot() {
  return { home: 'alex', away: 'nile', mode: 'quick', setup: Object.assign({}, APP.setup),
    lastResult: null, comps: undefined, activeComp: null, squad: null, trophies: undefined };
}

let SLOTS = { cur: 1, next: 2, list: [] };

function saveSlots() { try { localStorage.setItem(SLOTS_KEY, JSON.stringify(SLOTS)); } catch (e) {} }
function currentSlot() { return SLOTS.list.find(s => s.id === SLOTS.cur) || SLOTS.list[0]; }

function loadSlots() {
  try {
    const raw = localStorage.getItem(SLOTS_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && Array.isArray(s.list) && s.list.length) {
        SLOTS = { cur: s.cur || s.list[0].id, next: s.next || s.list.length + 1, list: s.list };
        return;
      }
    }
  } catch (e) {}
  /* first run with slots: adopt the old single save as slot 1 */
  let data = null;
  try { const raw = localStorage.getItem(SAVE_KEY); if (raw) data = JSON.parse(raw); } catch (e) {}
  SLOTS = { cur: 1, next: 2, list: [{ id: 1, name: 'Career 1', savedAt: Date.now(), data: data || freshSnapshot() }] };
  saveSlots();
}

function applySlotData(s) {
  if (!s) return;
  if (s.home) APP.home = s.home;
  if (s.away) APP.away = s.away;
  if (s.mode) APP.mode = s.mode;
  if (s.setup) Object.assign(APP.setup, s.setup);
  APP.lastResult = s.lastResult || null;
  APP.comps = s.comps;
  APP.activeComp = s.activeComp || null;
  APP.squad = s.squad || null;
  APP.coins = typeof s.coins === 'number' ? s.coins : (APP.coins || 500);
  APP.training = s.training || APP.training || null;
  APP.club = Array.isArray(s.club) ? s.club : [];
  APP.benchRoles = s.benchRoles || null;
  APP.trophies = s.trophies;
}

loadSlots();
applySlotData(currentSlot() && currentSlot().data);
renderCoins();          // the slot carries the balance: paint it after the load, not before

function saveApp() {
  const data = appSnapshot();
  const s = currentSlot();
  if (s) { s.data = data; s.savedAt = Date.now(); saveSlots(); }
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch (e) {}
}

const MODES = [
  { id: 'quick', name: 'QUICK MATCH', ic: '\u26BD', desc: 'One match with the teams you pick, straight to kick off.', ready: true },
  { id: 'friendly', name: 'FRIENDLY', ic: '\uD83E\uDD1D', desc: 'Same match engine with nothing riding on the result.', ready: true },
  { id: 'tournament', name: 'TOURNAMENT', ic: '\uD83C\uDFC6', desc: 'Groups then knockout, trophy for the winner.', ready: true },
  { id: 'cup', name: 'KNOCKOUT CUP', ic: '\uD83E\uDD47', desc: 'Single elimination bracket from 4 to 32 teams.', ready: true },
  { id: 'league', name: 'LEAGUE', ic: '\uD83D\uDCCA', desc: 'Fixtures every week, table, top scorers.', ready: true },
  { id: 'international', name: 'INTERNATIONAL', ic: '\uD83C\uDF0D', desc: 'Nations only, continental and world championships.', ready: true },
  { id: 'custom', name: 'CUSTOM CUP', ic: '\uD83D\uDEE0', desc: 'Your name, your teams, your format.', ready: true },
  { id: 'training', name: 'TRAINING', ic: '\uD83C\uDFAF', desc: 'Free practice: dribble, shoot, no clock.', ready: true }
];
const STADIUMS = [
  { id: 'night', name: 'NIGHT CUP STADIUM' },
  { id: 'harbour', name: 'HARBOUR ARENA' },
  { id: 'delta', name: 'DELTA PARK' }
];
const DIFF_ORDER = ['beginner', 'amateur', 'pro', 'world'];

const $ = (id) => document.getElementById(id);
const ovAppEl = $('ovApp');
APP.comps = APP.comps || {};
const SCREENS = { menu: $('scrMenu'), modes: $('scrModes'), teams: $('scrTeams'), setup: $('scrSetup'), preview: $('scrPreview'), soon: $('scrSoon'), trophy: $('scrTrophy'), tm: $('scrTm'), stats: $('scrStats'), saves: $('scrSaves'), training: $('scrTraining'), packs: $('scrPacks') };
let appScreen = 'menu';

function toast(msg) {
  const t = $('apToast'); if (!t) return;
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 1800);
}
function teamById(id) { return TEAMS.find(t => t.id === id) || TEAMS[0]; }
function hexOf(n) { return '#' + n.toString(16).padStart(6, '0'); }

function showScreen(name) {
  appScreen = name;
  for (const k in SCREENS) SCREENS[k].classList.toggle('show', k === name);
  document.querySelectorAll('#ovApp .ap-ri').forEach(b => {
    const g = b.dataset.go;
    b.classList.toggle('sel', g === name || (g === 'menu' && name === 'menu'));
  });
  if (name === 'menu') renderMenu();
  if (name === 'modes') renderModes();
  if (name === 'teams') renderTeams();
  if (name === 'setup') renderSetup();
  if (name === 'preview') renderPreview();
  if (name === 'trophy') renderTrophy();
  if (name === 'tm') renderTeamMgmt();
  if (name === 'training') renderTraining();
  if (name === 'stats') renderStats();
  if (name === 'saves') renderSaves();
  if (name === 'packs') renderPacks();
}
function openApp() {
  enterApp('menu');
}

/* one door into the shell: the 3D match HUD always goes away with it, or its badges
   and hints ghost through the panel on the way back from a match */
function enterApp(screen) {
  stopTraining();
  /* coming back to the shell leaves training behind: the next match is a normal one */
  if (APP.mode === 'training') { APP.mode = 'quick'; saveApp(); }
  ovAppEl.classList.add('show');
  document.body.classList.add('app-open');
  if (ovMenu) ovMenu.classList.remove('show');
  if (ovIntro) ovIntro.classList.remove('show');
  if (ovPauseEl) ovPauseEl.classList.remove('show');
  setHud(false);
  match.paused = true;
  app.screen = 'menu';
  menuT = 0;
  sfx.ambient(0.07);
  showScreen(screen || 'menu');
  if (typeof close === 'function') close(ovIntro);
}

function renderMenu() {
  const slotNote = $('apSlotNote');
  if (slotNote) slotNote.textContent = SLOTS.list.length + (SLOTS.list.length === 1 ? ' CAREER' : ' CAREERS');
  const h = teamById(APP.home), a = teamById(APP.away);
  const tag = $('apTag'); if (tag) tag.textContent = h.name + ' vs ' + a.name + ' \u00B7 ' + (APP.mode === 'friendly' ? 'FRIENDLY' : 'QUICK MATCH');
  const set = (id, txt) => { const e = $(id); if (e) e.textContent = txt; };
  set('apFhBadge', h.short); set('apFhName', h.name); set('apFhMeta', h.country + ' \u00B7 OVR ' + h.ovr);
  set('apFaBadge', a.short); set('apFaName', a.name); set('apFaMeta', a.country + ' \u00B7 OVR ' + a.ovr);
  const hb = $('apFhBadge'), ab = $('apFaBadge');
  if (hb) hb.style.background = 'linear-gradient(160deg,' + h.crest[0] + ',' + h.crest[1] + ')';
  if (ab) ab.style.background = 'linear-gradient(160deg,' + a.crest[0] + ',' + a.crest[1] + ')';
  const note = $('apFeatureNote');
  if (note) note.textContent = (STADIUMS.find(s => s.id === APP.setup.stadium) || STADIUMS[0]).name + ' \u00B7 ' + Math.round(APP.setup.half / 60) + ' MINUTE HALVES \u00B7 ' + (DIFFICULTY[APP.setup.diff] || DIFF).name;
  const cont = $('apContinue'), contNote = $('apContinueNote');
  if (cont && contNote) {
    const live = activeCompUnfinished();
    if (live) {
      const nx = cpNextForUser(live);
      const foe = nx && nx.fix ? (nx.fix.h === live.me ? nx.fix.a : nx.fix.h) : null;
      const kind = live.kind === 'league' ? 'LEAGUE' : live.kind === 'cup' ? 'KNOCKOUT CUP' : 'TOURNAMENT';
      cont.style.opacity = '1';
      contNote.textContent = kind + (foe ? ' \u00B7 ' + cpName(foe) : ' \u00B7 FINISHED');
    } else if (APP.lastResult) {
      cont.style.opacity = '1';
      contNote.textContent = 'LAST: ' + APP.lastResult.home + ' ' + APP.lastResult.hs + '-' + APP.lastResult.as + ' ' + APP.lastResult.away;
    } else {
      cont.style.opacity = '.5';
      contNote.textContent = 'NO MATCH PLAYED YET';
    }
  }
}

function renderModes() {
  const grid = $('apModeGrid'); if (!grid) return;
  grid.innerHTML = MODES.map(m => {
    const sel = APP.mode === m.id ? ' style="border-color:#63a6ff;box-shadow:0 0 0 1px rgba(99,166,255,.45) inset"' : '';
    return '<button class="ap-card' + (m.ready ? '' : ' soon') + '" data-mode="' + m.id + '"' + sel + '>' +
      (m.ready ? '' : '<span class="tag">SOON</span>') +
      '<span class="ic">' + m.ic + '</span><b>' + m.name + '</b><p>' + m.desc + '</p></button>';
  }).join('');
  grid.querySelectorAll('[data-mode]').forEach(el => el.onclick = () => {
    const m = MODES.find(x => x.id === el.dataset.mode);
    uiClick();
    if (!m.ready) { toast(m.name + ' opens in the next phase'); return; }
    APP.mode = m.id; saveApp();
    if (m.id === 'training') { startFromApp(); return; }
    if (COMP_MODES.indexOf(m.id) >= 0) { cpOpenNew(m.id); return; }
    showScreen('teams');
  });
}

function renderTeams() {
  const grid = $('apTeamGrid'); if (!grid) return;
  const q = APP.query.trim().toLowerCase();
  const list = TEAMS.filter(t => {
    if (APP.filter !== 'all' && t.cat !== APP.filter) return false;
    if (!q) return true;
    return t.name.toLowerCase().includes(q) || t.short.toLowerCase().includes(q) || t.country.toLowerCase().includes(q);
  });
  grid.innerHTML = list.map(t => {
    const isH = t.id === APP.home, isA = t.id === APP.away;
    return '<div class="ap-tcard' + (isH ? ' home' : isA ? ' away' : '') + '" data-team="' + t.id + '">' +
      (isH ? '<span class="pick h">HOME</span>' : isA ? '<span class="pick a">AWAY</span>' : '') +
      '<span class="bd" style="background:linear-gradient(160deg,' + t.crest[0] + ',' + t.crest[1] + ');color:' + (t.text || '#fff') + '">' + t.short + '</span>' +
      '<span class="nm"><b>' + t.name + '</b><span>' + t.country + ' \u00B7 ' + (t.cat === 'nation' ? 'NATION' : 'CLUB') + '</span></span>' +
      '<span class="ov">' + t.ovr + '</span></div>';
  }).join('');
  grid.querySelectorAll('[data-team]').forEach(el => el.onclick = () => {
    const id = el.dataset.team;
    uiClick();
    if (id === APP.home) { toast('Already your home team'); return; }
    if (id === APP.away) { toast('Already your away team'); return; }
    // tapping fills whichever slot was chosen last; first tap sets home, second sets away
    if (!APP._pickSide || APP._pickSide === 'away') APP._pickSide = 'home'; else APP._pickSide = 'away';
    if (APP._pickSide === 'home') APP.home = id; else APP.away = id;
    saveApp(); renderTeams();
  });
  const cnt = $('apCount'); if (cnt) cnt.textContent = list.length + ' TEAMS';
  const h = teamById(APP.home), a = teamById(APP.away);
  const set = (id, txt) => { const e = $(id); if (e) e.textContent = txt; };
  set('apHomeName', h.name); set('apHomeMeta', h.country + ' \u00B7 OVR ' + h.ovr);
  set('apAwayName', a.name); set('apAwayMeta', a.country + ' \u00B7 OVR ' + a.ovr);
  const cmp = $('apCompare');
  if (cmp) cmp.innerHTML =
    '<div>ATT<b>' + h.att + ' / ' + a.att + '</b></div>' +
    '<div>MID<b>' + h.mid + ' / ' + a.mid + '</b></div>' +
    '<div>DEF<b>' + h.def + ' / ' + a.def + '</b></div>';
}

function renderSetup() {
  const rows = $('apSetupRows'); if (!rows) return;
  const S = APP.setup;
  const seg = (label, key, opts, cur, fmt) => {
    const btns = opts.map(o => {
      const v = typeof o === 'object' ? o.v : o;
      const txt = typeof o === 'object' ? o.t : (fmt ? fmt(o) : String(o));
      return '<button data-k="' + key + '" data-v="' + v + '"' + (String(cur) === String(v) ? ' class="sel"' : '') + '>' + txt + '</button>';
    }).join('');
    return '<div class="ap-row"><label>' + label + '</label><div class="ap-seg">' + btns + '</div></div>';
  };
  rows.innerHTML =
    seg('STADIUM', 'stadium', STADIUMS.map(s => ({ v: s.id, t: s.name.replace(' STADIUM', '').replace(' ARENA', '').replace(' PARK', '') })), S.stadium) +
    seg('DIFFICULTY', 'diff', [{ v: 'beginner', t: 'BEGINNER' }, { v: 'amateur', t: 'AMATEUR' }, { v: 'pro', t: 'PRO' }, { v: 'world', t: 'WORLD' }], S.diff) +
    seg('HALF LENGTH', 'half', [{ v: 120, t: '2 MIN' }, { v: 180, t: '3 MIN' }, { v: 300, t: '5 MIN' }], S.half) +
    seg('WEATHER', 'weather', [{ v: 'clear', t: 'CLEAR' }, { v: 'rain', t: 'RAIN' }, { v: 'overcast', t: 'CLOUDY' }], S.weather) +
    seg('TIME', 'time', [{ v: 'day', t: 'DAY' }, { v: 'night', t: 'NIGHT' }], S.time) +
    seg('EXTRA TIME', 'extraTime', [{ v: true, t: 'ON' }, { v: false, t: 'OFF' }], S.extraTime) +
    seg('PENALTIES', 'penalties', [{ v: true, t: 'ON' }, { v: false, t: 'OFF' }], S.penalties) +
    seg('AWAY KIT', 'awayKit', [{ v: 'auto', t: 'AUTO' }, { v: 'home', t: 'HOME' }, { v: 'change', t: 'CHANGE' }], S.awayKit);
  rows.querySelectorAll('button[data-k]').forEach(b => b.onclick = () => {
    uiClick();
    const k = b.dataset.k; let v = b.dataset.v;
    if (v === 'true') v = true; else if (v === 'false') v = false; else if (/^\d+$/.test(v)) v = +v;
    APP.setup[k] = v; saveApp(); renderSetup();
  });
  const note = $('apSetupNote');
  if (note) note.textContent = 'Weather and time of day are saved with the match; the pitch lighting follows the time of day.';
  const comp = $('apSetupComp'); if (comp) comp.textContent = APP.mode === 'friendly' ? 'FRIENDLY' : 'QUICK MATCH';
}

function renderPreview() {
  const h = teamById(APP.home), a = teamById(APP.away), S = APP.setup;
  const set = (id, txt) => { const e = $(id); if (e) e.textContent = txt; };
  set('apPvHomeBadge', h.short); set('apPvAwayBadge', a.short);
  const hb = $('apPvHomeBadge'), ab = $('apPvAwayBadge');
  if (hb) { hb.style.background = 'linear-gradient(160deg,' + h.crest[0] + ',' + h.crest[1] + ')'; hb.style.color = h.text || '#fff'; }
  if (ab) { ab.style.background = 'linear-gradient(160deg,' + a.crest[0] + ',' + a.crest[1] + ')'; ab.style.color = a.text || '#fff'; }
  set('apPvHomeName', h.name); set('apPvAwayName', a.name);
  /* the home shape is whatever the manager picked; the away side always plays the base shape */
  set('apPvHomeMeta', h.country + ' \u00B7 OVR ' + h.ovr + ' \u00B7 ' + squadNow().form);
  set('apPvAwayMeta', a.country + ' \u00B7 OVR ' + a.ovr + ' \u00B7 ' + AWAY_FORM);
  set('apPvStadium', (STADIUMS.find(s => s.id === S.stadium) || STADIUMS[0]).name);
  set('apPvWeather', S.weather.toUpperCase() + ' \u00B7 ' + S.time.toUpperCase());
  set('apPvHalves', Math.round(S.half / 60) + ' MINUTE HALVES');
  set('apPvDiff', (DIFFICULTY[S.diff] || DIFF).name.toUpperCase());
  const kitRow = (el, t, change) => {
    if (!el) return;
    const k = change ? t.alt : t;
    el.innerHTML = '<span class="ap-kit" style="background:' + hexOf(k.shirt) + '"></span>' +
      '<span class="ap-kit" style="background:' + hexOf(k.shorts) + '"></span>' +
      '<span class="ap-kit" style="background:' + hexOf(k.sock) + '"></span>';
  };
  kitRow($('apPvHomeKit'), h, false);
  kitRow($('apPvAwayKit'), a, S.awayKit === 'change');
  const comp = $('apPvComp'); if (comp) comp.textContent = APP.mode === 'friendly' ? 'FRIENDLY' : 'QUICK MATCH';
}

function startFromApp() {
  const h = teamById(APP.home), a = teamById(APP.away);
  SETTINGS.teamHome = h.id; SETTINGS.teamAway = a.id;
  SETTINGS.half = APP.setup.half;
  SETTINGS.difficulty = APP.setup.diff;
  saveSettings();
  applyDifficulty();
  applyTeams();
  applyWeatherLook();
  saveApp();
  /* one door into a match: whatever screen you came from is closed here, so no
     route can start the match with a menu still drawn over the pitch */
  [ovAppEl, ovMenu, ovModes, ovIntro, ovHow, ovCredits, ovSetEl, ovPauseEl, ovTeamsEl,
    document.getElementById('ovMatch')].forEach(x => { if (x) x.classList.remove('show'); });
  document.body.classList.remove('app-open');
  const _bfm = document.getElementById('btnFullMenu');
  if (_bfm) { _bfm.textContent = 'MAIN MENU'; _bfm.onclick = () => goMenu(); }
  app.screen = 'match';
  setHud(true);
  startMatch();
  /* only a training launch is training: a competition fixture always plays for real */
  match.training = APP.mode === 'training' && !APP.pending;
  if (match.training) {
    showBanner('TRAINING', 'no clock, no result');
    showHint('Training: dribble, pass and shoot. The clock does not run.', 4200);
  }
}

/* time of day and weather reach the scene: the sky, the fog and the sun */
function applyWeatherLook() {
  const night = APP.setup.time === 'night';
  const rain = APP.setup.weather === 'rain';
  if (scene.fog) {
    scene.fog.color.setHex(night ? 0x0b1a33 : 0xbcd6f2);
    scene.fog.near = night ? 95 : 130; scene.fog.far = night ? 430 : 520;
  }
  hemi.intensity = night ? 1.15 : 1.55;
  hemi.color.setHex(night ? 0xd6e8ff : 0xffffff);
  sun.intensity = night ? 2.75 : 3.3;
  sun.color.setHex(rain ? 0xdfe9f5 : (night ? 0xfff6e8 : 0xfff2d8));
  fill.intensity = rain ? 0.45 : 0.7;
  if (renderer) renderer.toneMappingExposure = night ? 1.0 : 1.08;
}

/* navigation */
document.querySelectorAll('#ovApp [data-go]').forEach(el => {
  el.onclick = () => {
    const go = el.dataset.go;
    uiClick();
    if (go === 'settings') { app.returnTo = 'app'; ovAppEl.classList.remove('show'); only(ovSetEl); return; }
    if (go === 'trophies') {
      cpSyncTrophies();
      showScreen('trophy'); return;
    }
    showScreen(go);
  };
});
const apSearch = $('apSearch');
if (apSearch) apSearch.oninput = () => { APP.query = apSearch.value; renderTeams(); };
document.querySelectorAll('#scrTeams [data-cat]').forEach(b => b.onclick = () => {
  uiClick();
  APP.filter = b.dataset.cat;
  document.querySelectorAll('#scrTeams [data-cat]').forEach(x => x.classList.toggle('sel', x === b));
  renderTeams();
});
const apSwap = $('apSwap');
if (apSwap) apSwap.onclick = () => { uiClick(); const h = APP.home; APP.home = APP.away; APP.away = h; saveApp(); renderTeams(); };
const apQuick = $('apQuick');
if (apQuick) apQuick.onclick = () => { uiClick(); APP.mode = 'quick'; saveApp(); showScreen('preview'); };
/* CONTINUE picks the competition up where he left it, and only falls back to the last match */
function activeCompUnfinished() {
  const c = APP.activeComp && APP.comps[APP.activeComp];
  return (c && !c.champion) ? c : null;
}
const apCont = $('apContinue');
if (apCont) apCont.onclick = () => {
  uiClick();
  const c = activeCompUnfinished();
  if (c) { showScreen('comp'); toast('Back to ' + cpKindName(c.kind)); return; }
  if (APP.lastResult) { showScreen('preview'); return; }
  toast('Nothing to continue yet');
};
const apKit = $('apChangeKit');
if (apKit) apKit.onclick = () => {
  uiClick();
  APP.setup.awayKit = APP.setup.awayKit === 'change' ? 'home' : 'change';
  saveApp(); renderPreview(); toast(APP.setup.awayKit === 'change' ? 'Away side in their change kit' : 'Away side in their home kit');
};
const apStart = $('apStart');
if (apStart) apStart.onclick = () => { uiClick(); startFromApp(); };

/* the pause menu and the full time card lead back to the shell */
const _goMenuPrev = goMenu;
goMenu = function () { openApp(); };
/* the pause and full-time buttons captured the old function before it was replaced,
   so rebind them to the shell or they would still paint the legacy menu over the match */
document.getElementById('btnPauseMenu').onclick = () => goMenu();
document.getElementById('btnFullMenu').onclick = () => goMenu();
if (window.__fb) window.__fb.goMenu = () => goMenu();
const _bootApp = true;
openApp();

/* ---------------------------------------------------------
   in-match tactics and substitutions
   ---------------------------------------------------------
   The same squad the shell already holds, but reachable from the pause menu
   and applied to the eleven that are actually on the pitch: a formation
   change moves their slots, a mentality change moves the whole block, and a
   substitution puts a bench name and number on a body that is already out
   there, so nothing about the match state has to be rebuilt. */
const mmFormsEl = document.getElementById('mmForms');
const mmMentEl = document.getElementById('mmMent');
const mmXIEl = document.getElementById('mmXI');
const mmBenchEl = document.getElementById('mmBench');
const mmHintEl = document.getElementById('mmSubHint');
const MENTALITIES = [['defend', 'DEFEND'], ['balanced', 'BALANCED'], ['attack', 'ATTACK']];
const MAX_SUBS = 3;
let mmOut = -1;

function liveHome() { return players.filter(p => p.team === 1); }

function renderMatchPanel() {
  const sq = squadNow();
  const home = liveHome();
  if (mmFormsEl) mmFormsEl.innerHTML = Object.keys(FORMATIONS).map(k =>
    '<span class="cp-chip' + (sq.form === k ? ' on' : '') + '" data-mmform="' + k + '">' + k + '</span>').join('');
  if (mmMentEl) mmMentEl.innerHTML = MENTALITIES.map(m =>
    '<span class="cp-chip' + ((match.mentality || 'balanced') === m[0] ? ' on' : '') + '" data-mmment="' + m[0] + '">' + m[1] + '</span>').join('');
  if (mmXIEl) mmXIEl.innerHTML = home.map((p, i) =>
    '<div class="tm-row' + (mmOut === i ? ' sel' : '') + '" data-mmout="' + i + '"><b>' + p.num + '</b>' + p.name +
    '<i>' + p.role + '</i></div>').join('');
  const bench = sq.bench || [];
  if (mmBenchEl) mmBenchEl.innerHTML = bench.length
    ? bench.map((n, i) => '<div class="tm-row" data-mmin="' + i + '"><b>SUB</b>' + n + '</div>').join('')
    : '<div class="tm-row"><b>--</b>no subs left</div>';
  if (mmHintEl) mmHintEl.textContent = (match.subsUsed || 0) >= MAX_SUBS
    ? 'Three subs used. No more changes.'
    : mmOut >= 0 && home[mmOut]
      ? 'Now tap a sub to bring him on for ' + home[mmOut].name + '.'
      : 'Tap one of your eleven, then a sub, to make a change. ' + (MAX_SUBS - (match.subsUsed || 0)) + ' subs left.';
}

function setFormationLive(key) {
  const slots = FORMATIONS[key];
  if (!slots) return;
  const sq = squadNow();
  sq.form = key;
  liveHome().forEach((p, i) => {
    const s = slots[i] || p.slot;
    p.slot = s;
    p.role = s.role;
    if (p.num !== s.num) { p.num = s.num; p.reskin(); }
    p.baseSpeed = s.role === 'ATT' ? 7.6 : s.role === 'MID' ? 7.2 : 6.9;
    p.speed = p.baseSpeed * (p.capMul || 1);
  });
  saveApp();
  showHint('Formation: ' + key, 1600);
  renderMatchPanel();
}

function setMentalityLive(k) {
  match.mentality = k;
  showHint('Mentality: ' + k.toUpperCase(), 1600);
  renderMatchPanel();
}

function doSub(outIdx, benchIdx) {
  const sq = squadNow();
  const home = liveHome();
  const out = home[outIdx];
  const name = (sq.bench || [])[benchIdx];
  if (!out || !name) return;
  if ((match.subsUsed || 0) >= MAX_SUBS) { showHint('No more subs', 1400); return; }
  const gone = out.name;
  sq.bench.splice(benchIdx, 1);
  sq.bench.push(gone);
  if (sq.lineup && outIdx < sq.lineup.length) sq.lineup[outIdx] = name;
  out.name = name;
  out.num = (out.slot && out.slot.num) || out.num;
  out.stamina = 1;
  out.reskin();
  match.subsUsed = (match.subsUsed || 0) + 1;
  mmOut = -1;
  saveApp();
  showHint('SUB: ' + name + ' on for ' + gone, 2400);
  sfx.ui();
  renderMatchPanel();
}

const ovMatchEl = document.getElementById('ovMatch');
function openMatchPanel() {
  uiClick();
  match.paused = true;
  only(ovMatchEl);
  renderMatchPanel();
}
function closeMatchPanel() {
  uiClick();
  if (ovMatchEl) ovMatchEl.classList.remove('show');
  match.paused = false;
  sfx.ambient(0.2, 0.5);
}
document.getElementById('btnMatchTactics').onclick = openMatchPanel;
document.getElementById('btnMatchDone').onclick = closeMatchPanel;
document.getElementById('btnMatchX').onclick = closeMatchPanel;
if (mmFormsEl) mmFormsEl.onclick = (e) => {
  const t = e.target.closest('[data-mmform]');
  if (t) { uiClick(); setFormationLive(t.dataset.mmform); }
};
if (mmMentEl) mmMentEl.onclick = (e) => {
  const t = e.target.closest('[data-mmment]');
  if (t) { uiClick(); setMentalityLive(t.dataset.mmment); }
};
if (mmXIEl) mmXIEl.onclick = (e) => {
  const t = e.target.closest('[data-mmout]');
  if (t) { uiClick(); mmOut = +t.dataset.mmout; renderMatchPanel(); }
};
if (mmBenchEl) mmBenchEl.onclick = (e) => {
  const t = e.target.closest('[data-mmin]');
  if (t && mmOut >= 0) doSub(mmOut, +t.dataset.mmin);
};

/* ---------------------------------------------------------
   save slot screen: pick, start, export, import
   --------------------------------------------------------- */
function slotNote(s) {
  const d = s.data || {};
  if (d.activeComp) return 'CAREER IN PROGRESS';
  if (d.lastResult) return 'LAST ' + d.lastResult.home + ' ' + d.lastResult.hs + '-' + d.lastResult.as + ' ' + d.lastResult.away;
  return 'NO MATCH PLAYED YET';
}
function slotWhen(s) {
  const t = new Date(s.savedAt || Date.now());
  const pad = (n) => String(n).padStart(2, '0');
  return pad(t.getDate()) + '/' + pad(t.getMonth() + 1) + ' ' + pad(t.getHours()) + ':' + pad(t.getMinutes());
}
function renderSaves() {
  const el = $('svList');
  if (el) {
    el.innerHTML = SLOTS.list.map(s => {
      const t = teamById((s.data && s.data.home) || 'alex');
      const cur = s.id === SLOTS.cur;
      return '<div class="sv-card' + (cur ? ' on' : '') + '">' +
        '<b>' + s.name + '</b><i>' + t.name + '</i><p>' + slotNote(s) + '</p>' +
        '<div class="sv-row">' +
        '<button class="sv-b" data-load="' + s.id + '"' + (cur ? ' disabled' : '') + '>' + (cur ? 'CURRENT' : 'LOAD') + '</button>' +
        '<button class="sv-b ghost" data-exp="' + s.id + '">EXPORT</button></div>' +
        '<small>' + slotWhen(s) + '</small></div>';
    }).join('');
  }
  const note = $('apSlotNote');
  if (note) note.textContent = SLOTS.list.length + (SLOTS.list.length === 1 ? ' CAREER' : ' CAREERS');
}

function switchSlot(id) {
  const s = SLOTS.list.find(x => x.id === id);
  if (!s || id === SLOTS.cur) return;
  saveApp();
  SLOTS.cur = id;
  applySlotData(s.data);
  saveSlots();
  renderMenu(); renderSaves();
  toast('Loaded ' + s.name);
}

function newSlot() {
  saveApp();
  const id = SLOTS.next++;
  const slot = { id: id, name: 'Career ' + id, savedAt: Date.now(), data: freshSnapshot() };
  SLOTS.list.push(slot);
  SLOTS.cur = id;
  applySlotData(slot.data);
  saveSlots();
  renderMenu(); renderSaves();
  toast('New career started');
}

function exportSlot(id) {
  const s = SLOTS.list.find(x => x.id === id);
  if (!s) return;
  const payload = { app: 'football-2027', version: 1, name: s.name, savedAt: s.savedAt, data: s.data };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'football-2027-' + String(s.name).replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.json';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  toast('Exported ' + s.name);
}

function importSlotFile(file) {
  if (!file) return;
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const o = JSON.parse(String(rd.result));
      const data = o && o.data ? o.data : (o && (o.home || o.setup || o.squad) ? o : null);
      if (!data) { toast('That file is not a FOOTBALL 2027 save'); return; }
      const id = SLOTS.next++;
      const name = (o && o.name ? String(o.name).slice(0, 24) : 'Imported ' + id);
      SLOTS.list.push({ id: id, name: name, savedAt: Date.now(), data: data });
      SLOTS.cur = id;
      applySlotData(data);
      saveSlots();
      renderMenu(); renderSaves();
      toast('Imported ' + name);
    } catch (e) { toast('That file could not be read'); }
  };
  rd.readAsText(file);
}

(function wireSaves() {
  const list = $('svList');
  if (list) list.onclick = (e) => {
    const l = e.target.closest('[data-load]');
    if (l) { uiClick(); switchSlot(+l.dataset.load); return; }
    const x = e.target.closest('[data-exp]');
    if (x) { uiClick(); exportSlot(+x.dataset.exp); }
  };
  const nb = $('svNew');
  if (nb) nb.onclick = () => { uiClick(); newSlot(); };
  const ib = $('svImport'), fi = $('svFile');
  if (ib && fi) {
    ib.onclick = () => { uiClick(); fi.click(); };
    fi.onchange = () => { importSlotFile(fi.files && fi.files[0]); fi.value = ''; };
  }
})();

/* the shortcut cards under the menu are honestly marked as not built yet */
document.querySelectorAll('#scrMenu [data-soon]').forEach(el => {
  const live = el.dataset.soon === 'TOURNAMENTS' || el.dataset.soon === 'LEAGUES' ||
               el.dataset.soon === 'TEAM MANAGEMENT' || el.dataset.soon === 'STATISTICS';
  if (live) {
    el.classList.remove('soon');
    el.onclick = () => {
      uiClick();
      if (el.dataset.soon === 'TEAM MANAGEMENT') { showScreen('tm'); return; }
      if (el.dataset.soon === 'STATISTICS') { showScreen('stats'); return; }
      showScreen('modes');
    };
    return;
  }
  el.onclick = () => { uiClick(); toast(el.dataset.soon + ' is not available yet'); };
});

/* remember the last result so CONTINUE has something to show */
let _lastSeenPhase = '';
setInterval(() => {
  try {
    if (match.phase === 'fulltime' && _lastSeenPhase !== 'fulltime') {
      APP.lastResult = { home: teamName(1), away: teamName(-1), hs: match.scoreHome, as: match.scoreAway };
      saveApp();
    }
    _lastSeenPhase = match.phase;
  } catch (e) {}
}, 400);

/* ==========================================================
   PHASE 2: COMPETITION ENGINES
   league (fixtures + table), knockout cup (bracket),
   groups + knockout, custom cup. Everything is saved data.
   ========================================================== */
const COMP_MODES = ['tournament', 'cup', 'league', 'international', 'custom'];

function cpTeam(id) { return TEAMS.find(t => t.id === id) || TEAMS[0]; }
function cpOvr(id) { const t = cpTeam(id); return t.ovr || 78; }
function cpName(id) { return cpTeam(id).name; }
function cpShort(id) { return cpTeam(id).short; }
function cpShuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const x = a[i]; a[i] = a[j]; a[j] = x; }
  return a;
}

/* round robin: every pair once, home and away alternating */
function cpFixtures(ids) {
  const list = ids.slice(); if (list.length % 2) list.push(null);
  const n = list.length, out = [];
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = list[i], b = list[n - 1 - i];
      if (a && b) out.push({ r: r, h: (r % 2 ? b : a), a: (r % 2 ? a : b), hs: null, as: null, done: false, winner: null, pen: null });
    }
    list.splice(1, 0, list.pop());
  }
  return out;
}

function cpTable(ids, fixtures) {
  const t = {};
  ids.forEach(id => { t[id] = { id: id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }; });
  fixtures.forEach(f => {
    if (!f.done) return;
    const H = t[f.h], A = t[f.a]; if (!H || !A) return;
    H.p++; A.p++; H.gf += f.hs; H.ga += f.as; A.gf += f.as; A.ga += f.hs;
    if (f.hs > f.as) { H.w++; A.l++; H.pts += 3; }
    else if (f.hs < f.as) { A.w++; H.l++; A.pts += 3; }
    else { H.d++; A.d++; H.pts++; A.pts++; }
  });
  return Object.keys(t).map(k => t[k]).sort((a, b) =>
    (b.pts - a.pts) || ((b.gf - b.ga) - (a.gf - a.ga)) || (b.gf - a.gf) || (a.id < b.id ? -1 : 1));
}

/* a plausible scoreline from the two overall ratings */
function cpSimScore(h, a) {
  const edge = (cpOvr(h) - cpOvr(a)) / 7 + 0.4;
  const goals = (b) => { let s = 0; for (let i = 0; i < 6; i++) { if (Math.random() < 0.26 + b * 0.05) s++; } return Math.min(s, 5); };
  return [goals(edge), goals(-edge)];
}
function cpSimFixture(f, koTie) {
  const s = cpSimScore(f.h, f.a);
  f.hs = s[0]; f.as = s[1]; f.done = true;
  if (f.hs === f.as && koTie) { f.pen = Math.random() < 0.5 ? 'h' : 'a'; f.winner = f.pen === 'h' ? f.h : f.a; }
  else if (f.hs === f.as) { f.pen = null; f.winner = null; }
  else f.winner = f.hs > f.as ? f.h : f.a;
}

function cpRoundName(sz) {
  return sz === 16 ? 'ROUND OF 16' : sz === 8 ? 'QUARTER-FINALS' : sz === 4 ? 'SEMI-FINALS' : sz === 2 ? 'FINAL' : 'ROUND';
}
function cpMakeRounds(ids) {
  const first = [];
  for (let i = 0; i < ids.length; i += 2) first.push({ h: ids[i], a: ids[i + 1], hs: null, as: null, done: false, winner: null, pen: null });
  const rounds = [{ name: cpRoundName(ids.length), ties: first }];
  for (let s = ids.length / 2; s >= 2; s /= 2) {
    const ties = [];
    for (let i = 0; i < s / 2; i++) ties.push({ h: null, a: null, hs: null, as: null, done: false, winner: null, pen: null });
    rounds.push({ name: cpRoundName(s), ties: ties });
  }
  return rounds;
}

function cpNewComp(kind, size, meId, mode) {
  const nationsOnly = mode === 'international';
  let pool = TEAMS.filter(t => nationsOnly ? t.cat === 'nation' : t.cat !== 'nation').map(t => t.id);
  if (pool.length < size) pool = TEAMS.map(t => t.id);
  /* your club cannot enter a nations-only field: take the first eligible side */
  if (pool.indexOf(meId) < 0 && pool.length) meId = pool[0];
  const others = cpShuffle(pool.filter(id => id !== meId));
  const ids = cpShuffle([meId].concat(others.slice(0, size - 1)));
  const c = { id: 'c' + Date.now().toString(36), kind: kind, mode: mode || kind, me: meId, size: ids.length, teamIds: ids, champion: null, created: Date.now() };
  if (kind === 'league') { c.fixtures = cpFixtures(ids); }
  else if (kind === 'cup') { c.rounds = cpMakeRounds(ids); c.ri = 0; }
  else {
    c.groups = []; c.stage = 'groups'; c.rounds = null; c.ri = 0;
    for (let i = 0; i + 4 <= ids.length; i += 4) {
      const gt = ids.slice(i, i + 4);
      c.groups.push({ name: 'GROUP ' + String.fromCharCode(65 + c.groups.length), teamIds: gt, fixtures: cpFixtures(gt) });
    }
  }
  APP.comps[c.id] = c; APP.activeComp = c.id; saveApp();
  return c;
}

function cpGroupRoundDone(c, r) {
  return c.groups.every(g => g.fixtures.filter(f => f.r === r).every(f => f.done));
}
function cpGroupNextR(c) {
  for (let r = 0; r < 40; r++) {
    const any = c.groups.some(g => g.fixtures.some(f => f.r === r));
    if (!any) return -1;
    if (!cpGroupRoundDone(c, r)) return r;
  }
  return -1;
}
function cpBuildKO(c) {
  const tbls = c.groups.map(g => cpTable(g.teamIds, g.fixtures));
  const order = [];
  for (let i = 0; i + 1 < tbls.length; i += 2) {
    const A = tbls[i], B = tbls[i + 1];
    order.push(A[0].id, B[1].id, B[0].id, A[1].id);
  }
  if (tbls.length === 1) order.push(tbls[0][0].id, tbls[0][1].id);
  c.rounds = cpMakeRounds(order); c.ri = 0; c.stage = 'ko';
}

/* what is next for the user's club, if anything */
function cpNextForUser(c) {
  if (!c || c.champion) return null;
  if (c.kind === 'league') {
    const f = c.fixtures.find(x => !x.done && (x.h === c.me || x.a === c.me));
    return f ? { fix: f, where: 'league', r: f.r } : null;
  }
  if (c.kind === 'cup') {
    const r = c.rounds[c.ri]; if (!r) return null;
    const t = r.ties.find(x => !x.done && (x.h === c.me || x.a === c.me));
    return t ? { fix: t, where: 'cup', r: c.ri } : null;
  }
  if (c.stage === 'groups') {
    const r = cpGroupNextR(c); if (r < 0) return null;
    for (const g of c.groups) {
      const f = g.fixtures.find(x => x.r === r && !x.done && (x.h === c.me || x.a === c.me));
      if (f) return { fix: f, where: 'groups', r: r };
    }
    return null;
  }
  const rr = c.rounds[c.ri]; if (!rr) return null;
  const t = rr.ties.find(x => !x.done && (x.h === c.me || x.a === c.me));
  return t ? { fix: t, where: 'ko', r: c.ri } : null;
}

function cpPlay(c, nx) {
  if (!nx || !nx.fix) { toast('Nothing left for your club in this competition'); return; }
  APP.home = nx.fix.h; APP.away = nx.fix.a;
  APP.pending = { comp: c.id, where: nx.where, r: nx.r };
  saveApp();
  startFromApp();
}

function cpAdvance(c) {
  if (c.kind === 'league') {
    if (c.fixtures.every(f => f.done)) { c.champion = cpTable(c.teamIds, c.fixtures)[0].id; cpSyncTrophies(); }
    return;
  }
  /* during the group stage there is no bracket yet: advancing it here used to
     throw on a null c.rounds, which is why the first SIMULATE press did nothing */
  if (c.kind === 'groups' && c.stage === 'groups') return;
  if (!c.rounds) return;
  const r = c.rounds[c.ri];
  if (!r || r.ties.some(t => !t.done)) return;
  if (c.ri === c.rounds.length - 1) { c.champion = r.ties[0].winner; cpSyncTrophies(); return; }
  const nxt = c.rounds[c.ri + 1];
  nxt.ties.forEach((t, i) => { t.h = r.ties[2 * i].winner; t.a = r.ties[2 * i + 1].winner; });
  c.ri++;
}

/* everything else in the current matchday plays out on its own */
function cpSimRest(c, where, r) {
  const ko = where === 'cup' || where === 'ko';
  if (where === 'league') { c.fixtures.forEach(f => { if (f.r === r && !f.done) cpSimFixture(f, false); }); }
  else if (where === 'groups') { c.groups.forEach(g => g.fixtures.forEach(f => { if (f.r === r && !f.done) cpSimFixture(f, false); })); }
  else { const rd = c.rounds[c.ri]; if (rd) rd.ties.forEach(t => { if (!t.done) cpSimFixture(t, ko); }); }
  if (c.kind === 'groups' && c.stage === 'groups') {
    const allDone = c.groups.every(g => g.fixtures.every(f => f.done));
    if (allDone) cpBuildKO(c);
  }
  cpAdvance(c);
}

/* called from the full-time block */
function compOnFullTime(hs, as, penWinner) {
  const p = APP.pending; if (!p) return;
  APP.pending = null;
  const c = APP.comps[p.comp]; if (!c) return;
  let fix = null;
  if (p.where === 'league') fix = c.fixtures.find(f => !f.done && f.r === p.r && (f.h === APP.home || f.a === APP.home));
  else if (p.where === 'groups') { for (const g of c.groups) { const f = g.fixtures.find(x => !x.done && x.r === p.r && (x.h === APP.home || x.a === APP.home)); if (f) { fix = f; break; } } }
  else if (c.rounds && c.rounds[c.ri]) fix = c.rounds[c.ri].ties.find(t => !t.done && (t.h === APP.home || t.a === APP.home));
  if (fix) {
    fix.hs = hs; fix.as = as; fix.done = true;
    fix.stats = { shotsH: match.stats.shotsH, shotsA: match.stats.shotsA, possH: Math.round(match.stats.possH), possA: Math.round(match.stats.possA), cardsH: match.stats.cardsH, cardsA: match.stats.cardsA };
    if (match.goals && match.goals.length) fix.goals = match.goals.slice();
    const koTie = p.where === 'cup' || p.where === 'ko';
    if (hs === as && koTie) {
      if (penWinner === 1 || penWinner === -1) fix.pen = penWinner === 1 ? 'h' : 'a';
      else fix.pen = Math.random() < 0.5 ? 'h' : 'a';      // data-only ties still need a winner
      fix.winner = fix.pen === 'h' ? fix.h : fix.a;
    } else if (hs === as) {
      fix.pen = null; fix.winner = null;                   // a league or group draw stays a draw
    }
    else fix.winner = hs > as ? fix.h : fix.a;
  }
  cpSimRest(c, p.where, p.r);
  saveApp();
  const b = document.getElementById('btnFullMenu');
  if (b) {
    b.textContent = 'COMPETITION';
    b.onclick = () => { document.getElementById('ovFull').classList.remove('show'); enterApp('comp'); };
  }
  toast('Result recorded in ' + cpKindName(c.kind));
}

function cpKindName(k) { return k === 'league' ? 'the league' : k === 'cup' ? 'the cup' : 'the tournament'; }

/* ---------------- screens ---------------- */
const _showScreenPrev = showScreen;
showScreen = function (name) {
  _showScreenPrev(name);
  if (name === 'comp') renderComp();
  if (name === 'compNew') renderCompNew();
};
SCREENS.comp = document.getElementById('scrComp');
SCREENS.compNew = document.getElementById('scrCompNew');

let CP_NEW = { mode: 'cup', kind: 'cup', size: 8, me: null };

function cpOpenNew(mode) {
  const me = APP.home;
  const kind = mode === 'league' ? 'league' : (mode === 'tournament' ? 'groups' : 'cup');
  const size = mode === 'international' ? 8 : (mode === 'tournament' ? 8 : (mode === 'custom' ? 4 : 8));
  const eligible = cpTeamPool(mode).map(t => t.id);
  const pick = eligible.indexOf(me) >= 0 ? me : eligible[0];
  CP_NEW = { mode: mode, kind: kind, size: size, me: pick };
  showScreen('compNew');
}

function cpTeamPool(mode) {
  const nationsOnly = mode === 'international';
  const list = TEAMS.filter(t => nationsOnly ? t.cat === 'nation' : t.cat !== 'nation');
  return list.length ? list : TEAMS.slice();
}

function renderCompNew() {
  const sub = document.getElementById('cnSub'), body = document.getElementById('cnBody');
  if (!sub || !body) return;
  const N = CP_NEW;
  sub.textContent = (N.mode === 'international' ? 'NATIONS ONLY' : N.mode === 'league' ? 'A FULL SEASON' : N.mode === 'custom' ? 'YOUR DRAW' : 'CLUBS') + ' \u00B7 everything is generated from the teams you pick';
  const kinds = [['league', 'LEAGUE'], ['cup', 'KNOCKOUT CUP'], ['groups', 'GROUPS + KNOCKOUT']];
  const sizes = [4, 8, 16];
  const pool = cpTeamPool(N.mode);
  let html = '<div class="cp-col">';
  html += '<div class="cp-lbl">FORMAT</div>';
  kinds.forEach(k => { html += '<span class="cp-chip' + (N.kind === k[0] ? ' on' : '') + '" data-kind="' + k[0] + '">' + k[1] + '</span>'; });
  html += '<div class="cp-lbl" style="margin-top:6px">TEAMS</div>';
  sizes.forEach(s => {
    const ok = N.kind === 'groups' ? (s === 8 || s === 16) : s <= pool.length;
    if (!ok) return;
    html += '<span class="cp-chip' + (N.size === s ? ' on' : '') + '" data-size="' + s + '">' + s + '</span>';
  });
  html += '<div class="cp-lbl" style="margin-top:6px">YOUR CLUB</div>';
  html += '<div style="max-height:88px;overflow:auto">';
  pool.forEach(t => {
    html += '<span class="cp-chip' + (N.me === t.id ? ' on' : '') + '" data-me="' + t.id + '" style="font-size:8.4px;padding:3px 7px">' + t.short + '</span>';
  });
  html += '</div></div>';
  html += '<div class="cp-col" style="max-width:250px;font-size:9px;color:#a9c7ea;line-height:1.5">' +
    '<div class="cp-lbl">WHAT YOU GET</div>' +
    (N.kind === 'league'
      ? 'A single round robin season: ' + (N.size * (N.size - 1) / 2) + ' fixtures, a live table, and every other match in your matchday simulated when you finish yours.'
      : N.kind === 'cup'
        ? 'A straight knockout: ' + cpRoundName(N.size) + ' through to the final. A level tie is settled on penalties.'
        : 'Groups of four, top two go through, then a knockout bracket. Level knockout ties are settled on penalties.') +
    '</div>';
  body.innerHTML = html;
  body.querySelectorAll('[data-kind]').forEach(el => el.onclick = () => { uiClick(); N.kind = el.dataset.kind; if (N.kind === 'groups' && N.size === 4) N.size = 8; renderCompNew(); });
  body.querySelectorAll('[data-size]').forEach(el => el.onclick = () => { uiClick(); N.size = parseInt(el.dataset.size, 10); renderCompNew(); });
  body.querySelectorAll('[data-me]').forEach(el => el.onclick = () => { uiClick(); N.me = el.dataset.me; renderCompNew(); });
}

document.getElementById('cnBack').onclick = () => { uiClick(); showScreen('modes'); };
document.getElementById('cnCreate').onclick = () => {
  uiClick();
  const N = CP_NEW;
  const me = N.me || APP.home;
  APP.home = me;
  const c = cpNewComp(N.kind, N.size, me, N.mode);
  toast('Draw made: ' + cpKindName(c.kind));
  showScreen('comp');
};

document.getElementById('cpBack').onclick = () => { uiClick(); showScreen('menu'); };
document.getElementById('cpNew').onclick = () => { uiClick(); cpOpenNew(APP.mode || 'cup'); };
document.getElementById('cpPlay').onclick = () => {
  const c = APP.comps[APP.activeComp]; if (!c) return;
  uiClick();
  const nx = cpNextForUser(c);
  if (nx) { cpPlay(c, nx); return; }
  if (!c.champion) { cpSimRest(c, c.kind === 'league' ? 'league' : (c.stage === 'groups' ? 'groups' : 'cup'), cpCurrentR(c)); saveApp(); renderComp(); toast('Your club has no match left; the rest is simulated'); }
};
document.getElementById('cpSim').onclick = () => {
  const c = APP.comps[APP.activeComp]; if (!c || c.champion) return;
  uiClick();
  const where = c.kind === 'league' ? 'league' : (c.stage === 'groups' ? 'groups' : 'cup');
  const r = cpCurrentR(c);
  cpSimRest(c, where, r);
  saveApp(); renderComp();
  if (where === 'groups' && c.stage === 'groups') toast('Matchday ' + (r + 1) + ' played, tables updated');
  else if (where === 'groups') toast('Group stage complete: the bracket is drawn');
  else toast(where === 'league' ? 'Matchday ' + (r + 1) + ' played' : 'Round simulated');
};

function cpCurrentR(c) {
  if (c.kind === 'league') { const f = c.fixtures.find(x => !x.done); return f ? f.r : 0; }
  if (c.kind === 'groups' && c.stage === 'groups') { const r = cpGroupNextR(c); return r < 0 ? 0 : r; }
  return c.ri || 0;
}

function cpTieHtml(t, meId) {
  const on = t.h === meId || t.a === meId;
  const sc = (id, other) => {
    if (!t.done) return '';
    const w = t.winner === id ? ' w' : '';
    return '<b class="' + w + '">' + (t.h === id ? t.hs : t.as) + '</b>';
  };
  const pen = t.done && t.pen ? ' <span style="color:#8fb6e8">pens</span>' : '';
  return '<div class="cp-tie' + (on ? ' me' : '') + '">' +
    '<div class="row"><span>' + (t.h ? cpShort(t.h) : 'TBD') + '</span>' + sc(t.h) + '</div>' +
    '<div class="row"><span>' + (t.a ? cpShort(t.a) : 'TBD') + '</span>' + sc(t.a) + '</div>' +
    (pen ? '<div class="row" style="font-size:7.6px">' + pen + '</div>' : '') + '</div>';
}

function cpTableHtml(ids, fixtures, meId, title) {
  const tbl = cpTable(ids, fixtures);
  let h = title ? '<div class="cp-lbl">' + title + '</div>' : '';
  h += '<table class="cp-tbl"><tr><th>#</th><th>TEAM</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>PTS</th></tr>';
  tbl.forEach((r, i) => {
    h += '<tr class="' + (r.id === meId ? 'me' : '') + '"><td>' + (i + 1) + '</td><td>' + cpShort(r.id) + '</td><td>' + r.p + '</td><td>' + r.w + '</td><td>' + r.d + '</td><td>' + r.l + '</td><td>' + r.gf + '</td><td>' + r.ga + '</td><td>' + (r.gf - r.ga) + '</td><td><b>' + r.pts + '</b></td></tr>';
  });
  return h + '</table>';
}


/* what the match engine recorded: your last played fixture and the scorers so far */
function cpAllFixtures(c) {
  const out = [];
  if (c.kind === 'league') { c.fixtures.forEach(f => out.push(f)); return out; }
  if (c.kind === 'cup') { (c.rounds || []).forEach(r => r.ties.forEach(t => out.push(t))); return out; }
  if (c.groups) c.groups.forEach(g => g.fixtures.forEach(f => out.push(f)));
  if (c.rounds) c.rounds.forEach(r => r.ties.forEach(t => out.push(t)));
  return out;
}

function cpStatsPanel(c, me) {
  const all = cpAllFixtures(c);
  const played = all.filter(f => f.done && f.stats && (f.h === me || f.a === me));
  const last = played.length ? played[played.length - 1] : null;
  const tally = {};
  all.forEach(f => {
    if (!f.goals) return;
    f.goals.forEach(g => {
      const key = g.name + '|' + g.team;
      if (!tally[key]) tally[key] = { name: g.name, team: g.team, n: 0 };
      tally[key].n++;
    });
  });
  const top = Object.keys(tally).map(k => tally[k]).sort((a, b) => b.n - a.n).slice(0, 5);
  if (!last && !top.length) return '';
  let h = '<div class="cp-col" style="min-width:190px">';
  if (last) {
    const st = last.stats;
    const tot = Math.max(1, st.possH + st.possA);
    const ph = Math.round(st.possH / tot * 100);
    h += '<div class="cp-lbl">YOUR LAST MATCH</div>';
    h += '<div style="font-size:9px;color:#dce9f8;margin-bottom:3px">' + cpShort(last.h) + ' ' + last.hs + ' - ' + last.as + ' ' + cpShort(last.a) + (last.pen ? ' <span style="color:#ffd24a">pens</span>' : '') + '</div>';
    h += '<div class="cp-srow"><span>POSSESSION</span><b>' + ph + '% / ' + (100 - ph) + '%</b></div>';
    h += '<div class="cp-srow"><span>SHOTS</span><b>' + st.shotsH + ' / ' + st.shotsA + '</b></div>';
    h += '<div class="cp-srow"><span>CARDS</span><b>' + st.cardsH + ' / ' + st.cardsA + '</b></div>';
  }
  if (top.length) {
    h += '<div class="cp-lbl" style="margin-top:6px">TOP SCORERS</div>';
    top.forEach(s => {
      h += '<div class="cp-srow"><span>' + s.name + ' <i style="color:#7fa8cd;font-style:normal">' + cpShort(s.team) + '</i></span><b>' + s.n + '</b></div>';
    });
    h += '<div style="font-size:7.6px;color:#7fa8cd;margin-top:3px">goals scored in matches you played</div>';
  }
  return h + '</div>';
}

function renderComp() {
  const c = APP.comps[APP.activeComp];
  const title = document.getElementById('cpTitle'), sub = document.getElementById('cpSub'), body = document.getElementById('cpBody');
  if (!title || !body) return;
  if (!c) {
    title.textContent = 'COMPETITION';
    sub.textContent = 'No competition yet';
    body.innerHTML = '<div class="cp-col" style="color:#a9c7ea;font-size:10px">Pick a competition mode from GAME MODES and a draw is generated from the teams you choose.</div>';
    return;
  }
  const me = c.me;
  title.textContent = c.kind === 'league' ? 'LEAGUE SEASON' : c.kind === 'cup' ? 'KNOCKOUT CUP' : 'TOURNAMENT';
  sub.textContent = cpName(me) + ' \u00B7 ' + c.size + ' teams \u00B7 ' + (c.champion ? 'FINISHED' : c.kind === 'league' ? 'MATCHDAY ' + (cpCurrentR(c) + 1) : c.stage === 'groups' ? 'GROUP STAGE' : (c.rounds[c.ri] ? c.rounds[c.ri].name : 'DONE'));

  if (c.champion) {
    body.innerHTML = '<div class="cp-champ"><div style="font-size:26px">\uD83C\uDFC6</div><div>' + cpName(c.champion) + '</div><div style="font-size:9px;color:#a9c7ea;letter-spacing:.6px">' + (c.champion === me ? 'YOUR CLUB WON IT' : 'WINNER') + '</div></div>' + cpStatsPanel(c, me);
    return;
  }

  if (c.kind === 'league') {
    const r = cpCurrentR(c);
    let h = '<div class="cp-col" style="flex:1.15">' + cpTableHtml(c.teamIds, c.fixtures, me, 'TABLE') + '</div>';
    h += '<div class="cp-col"><div class="cp-lbl">MATCHDAY ' + (r + 1) + '</div>';
    c.fixtures.filter(f => f.r === r).forEach(f => {
      const on = f.h === me || f.a === me;
      const score = f.done ? f.hs + ' - ' + f.as : 'v';
      h += '<div class="cp-fx' + (on ? ' me' : '') + '"><span>' + cpShort(f.h) + '</span><span>' + score + '</span><span>' + cpShort(f.a) + '</span></div>';
    });
    body.innerHTML = h + '</div>' + cpStatsPanel(c, me);
    return;
  }

  if (c.kind === 'groups' && c.stage === 'groups') {
    const r = cpGroupNextR(c);
    let h = '';
    c.groups.forEach(g => {
      h += '<div class="cp-col">' + cpTableHtml(g.teamIds, g.fixtures, me, g.name) + '</div>';
    });
    if (r >= 0) {
      h += '<div class="cp-col"><div class="cp-lbl">MATCHDAY ' + (r + 1) + '</div>';
      c.groups.forEach(g => g.fixtures.filter(f => f.r === r).forEach(f => {
        const on = f.h === me || f.a === me;
        const score = f.done ? f.hs + ' - ' + f.as : 'v';
        h += '<div class="cp-fx' + (on ? ' me' : '') + '"><span>' + cpShort(f.h) + '</span><span>' + score + '</span><span>' + cpShort(f.a) + '</span></div>';
      }));
      h += '</div>';
    }
    body.innerHTML = h + cpStatsPanel(c, me);
    return;
  }

  /* knockout bracket */
  let h = '';
  c.rounds.forEach((rd, i) => {
    if (!rd.ties.length || (i > c.ri)) { if (i > c.ri + 1) return; }
    h += '<div class="cp-round"><div class="cp-rn">' + rd.name + '</div>';
    rd.ties.forEach(t => { h += cpTieHtml(t, me); });
    h += '</div>';
  });
  body.innerHTML = h + cpStatsPanel(c, me);
}

if (APP.activeComp && APP.comps[APP.activeComp] && APP.comps[APP.activeComp].champion === null) {
  /* a saved competition survives a reload */
  console.log('[fb] competition resumed:', APP.activeComp);
}

/* =========================================================
   PHASE 4: team management and the trophy room
   ========================================================= */
const BENCH_NAMES = ['Fathy', 'Saleh', 'Kamal', 'Rashad', 'Aziz'];

function squadNow() {
  if (!APP.squad || !APP.squad.lineup || APP.squad.lineup.length !== 11) {
    APP.squad = { form: '4-4-2', captain: 9, lineup: HOME_NAMES.slice(0, 11), bench: BENCH_NAMES.slice() };
  }
  if (!APP.squad.bench || !APP.squad.bench.length) APP.squad.bench = BENCH_NAMES.slice();
  if (!FORMATIONS[APP.squad.form]) APP.squad.form = '4-4-2';
  if (!(APP.squad.captain >= 0 && APP.squad.captain < 11)) APP.squad.captain = 9;
  return APP.squad;
}

/* the manager's choices reach the pitch here, at the start of every match */
function applySquad() {
  const sq = squadNow();
  const slots = FORMATIONS[sq.form] || FORMATIONS['4-4-2'];
  const home = players.filter(p => p.team === 1);
  home.forEach((p, i) => {
    const s = slots[i] || p.slot;
    p.slot = s;
    p.role = s.role;
    p.num = s.num;
    p.baseSpeed = s.role === 'ATT' ? 7.6 : s.role === 'MID' ? 7.2 : 6.9;
    p.capMul = (i === sq.captain) ? 1.035 : 1;
    p.speed = p.baseSpeed * p.capMul;
    if (sq.lineup[i]) p.name = sq.lineup[i];
  });
}

let tmPick = -1;

/* ---------------------------------------------------------
   PLAYER CARDS
   ---------------------------------------------------------
   A face drawn in code from the same features the 3D model is built from -
   the same four skin tones picked by squad index, the same three hair colours,
   the same shirt colour and number - and a rating read off what the match
   actually simulates: the role's base speed is pace, and the rest follows the
   job the engine gives that role, spread per player by a hash of his name so a
   squad is not eleven identical men. Nothing here changes the match: the card
   is a read-out, and the AI difficulty is untouched. */
const SKIN_TONES = [0xd9a06a, 0xc98f5e, 0x8d5a3b, 0xe6b68c];   // the model's own four
const HAIR_COLS = ['#1a1410', '#2b1d12', '#0f0d0b'];             // the model's own three

function nameHash(t) {
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function playerProfile(name, slotIdx, role) {
  const h = nameHash(name + '|' + role);
  const j = (n) => (((h >>> (n * 4)) & 15) / 15 - 0.5);          // -0.5..0.5, stable per name
  const base = role === 'ATT' ? 7.6 : role === 'MID' ? 7.2 : 6.9; // the engine's base speed by role
  const clampA = (v) => Math.round(THREE.MathUtils.clamp(v, 42, 96));
  const gk = role === 'GK';
  /* every position can reach the top of the scale: a defender's rating used to be
     dragged down by a striker's shooting number, so no defender could ever be gold */
  const pace = clampA(66 + (base - 6.9) * 40 + j(0) * 12);
  const sho = clampA((role === 'ATT' ? 78 : role === 'MID' ? 66 : gk ? 32 : 52) + j(1) * 16);
  const pas = clampA((role === 'MID' ? 84 : role === 'ATT' ? 66 : gk ? 64 : 64) + j(2) * 14);
  const dri = clampA((role === 'ATT' ? 80 : role === 'MID' ? 76 : gk ? 46 : 64) + j(3) * 14);
  const def = clampA((role === 'DEF' || gk ? 84 : role === 'MID' ? 66 : 30) + j(4) * 16);
  const phy = clampA((role === 'DEF' || gk ? 80 : role === 'MID' ? 68 : 64) + j(5) * 14);
  const w = role === 'ATT' ? { pace: 1.3, sho: 1.5, pas: 0.9, dri: 1.2, def: 0.2, phy: 0.6 }
          : role === 'MID' ? { pace: 1.0, sho: 0.9, pas: 1.4, dri: 1.1, def: 1.0, phy: 0.9 }
          : gk ? { pace: 0.5, sho: 0.2, pas: 0.6, dri: 0.4, def: 1.6, phy: 1.3 }
          : { pace: 0.9, sho: 0.3, pas: 0.8, dri: 0.6, def: 1.5, phy: 1.2 };
  const sumW = w.pace + w.sho + w.pas + w.dri + w.def + w.phy;
  const ovr = Math.round((pace * w.pace + sho * w.sho + pas * w.pas + dri * w.dri + def * w.def + phy * w.phy) / sumW);
  return { pace, sho, pas, dri, def, phy, ovr, skin: SKIN_TONES[slotIdx % 4], hair: HAIR_COLS[h % 3], h };
}

function drawPortrait(cv, name, num, prof, role) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height;
  const skin = '#' + prof.skin.toString(16).padStart(6, '0');
  const shirt = '#' + HOME_KIT.shirt.toString(16).padStart(6, '0');
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#12305f'); bg.addColorStop(1, '#071226');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  /* shoulders and chest: a footballer's V, wide at the shoulders and narrowing to the
     waist, with a collar and sleeve seams so it reads as a kit and not a blob */
  const shY = H * 0.70;
  g.fillStyle = shirt;
  g.beginPath();
  g.moveTo(W * 0.03, H);
  g.quadraticCurveTo(W * 0.06, shY + H * 0.03, W * 0.31, shY);
  g.lineTo(W * 0.69, shY);
  g.quadraticCurveTo(W * 0.94, shY + H * 0.03, W * 0.97, H);
  g.closePath(); g.fill();
  /* chest highlight down the middle and a shadow under each arm */
  const cg = g.createLinearGradient(W * 0.5, shY, W * 0.5, H);
  cg.addColorStop(0, 'rgba(255,255,255,.16)'); cg.addColorStop(1, 'rgba(0,0,0,.18)');
  g.fillStyle = cg;
  g.beginPath();
  g.moveTo(W * 0.3, H); g.quadraticCurveTo(W * 0.34, shY + H * 0.05, W * 0.5, shY + H * 0.02);
  g.quadraticCurveTo(W * 0.66, shY + H * 0.05, W * 0.7, H);
  g.closePath(); g.fill();
  /* collar */
  g.fillStyle = 'rgba(6,16,34,.35)';
  g.beginPath();
  g.moveTo(W * 0.40, shY + H * 0.005); g.lineTo(W * 0.60, shY + H * 0.005);
  g.lineTo(W * 0.5, shY + H * 0.075); g.closePath(); g.fill();
  /* neck */
  g.fillStyle = skin;
  g.fillRect(W / 2 - W * 0.085, H * 0.63, W * 0.17, H * 0.14);
  /* head */
  const cx = W / 2, cy = H * 0.45, rx = W * 0.185, ry = H * 0.235;
  g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.fill();
  /* ears */
  g.beginPath(); g.ellipse(cx - rx, cy + ry * 0.08, rx * 0.16, ry * 0.2, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(cx + rx, cy + ry * 0.08, rx * 0.16, ry * 0.2, 0, 0, Math.PI * 2); g.fill();
  /* cheek shading so the face is not a flat disc */
  const sh = g.createRadialGradient(cx - rx * 0.35, cy - ry * 0.35, rx * 0.2, cx, cy, rx * 1.25);
  sh.addColorStop(0, 'rgba(255,255,255,.16)'); sh.addColorStop(1, 'rgba(0,0,0,.22)');
  g.fillStyle = sh; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.fill();
  /* hair: three styles, the same three the model uses */
  const hv = prof.h % 3;
  g.fillStyle = prof.hair;
  g.beginPath();
  if (hv === 0) {          // short crop
    g.ellipse(cx, cy - ry * 0.42, rx * 1.03, ry * 0.62, 0, Math.PI, 0);
  } else if (hv === 1) {   // buzz with a straight hairline
    g.ellipse(cx, cy - ry * 0.5, rx * 1.02, ry * 0.5, 0, Math.PI, 0);
  } else {                 // taller, rounded
    g.ellipse(cx, cy - ry * 0.58, rx * 1.06, ry * 0.72, 0, Math.PI, 0);
  }
  g.fill();
  /* brows, eyes, nose, mouth */
  /* heavy angled brows: the whole face reads determined from them */
  g.fillStyle = prof.hair; g.strokeStyle = prof.hair;
  g.beginPath();
  g.moveTo(cx - rx * 0.62, cy - ry * 0.20); g.lineTo(cx - rx * 0.14, cy - ry * 0.10);
  g.lineTo(cx - rx * 0.16, cy - ry * 0.01); g.lineTo(cx - rx * 0.60, cy - ry * 0.10);
  g.closePath(); g.fill();
  g.beginPath();
  g.moveTo(cx + rx * 0.62, cy - ry * 0.20); g.lineTo(cx + rx * 0.14, cy - ry * 0.10);
  g.lineTo(cx + rx * 0.16, cy - ry * 0.01); g.lineTo(cx + rx * 0.60, cy - ry * 0.10);
  g.closePath(); g.fill();
  /* eyes, narrowed under a heavy upper lid */
  g.fillStyle = '#f6fbff';
  g.beginPath(); g.ellipse(cx - rx * 0.34, cy + ry * 0.04, rx * 0.15, ry * 0.075, -0.06, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(cx + rx * 0.34, cy + ry * 0.04, rx * 0.15, ry * 0.075, 0.06, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#20160f';
  g.beginPath(); g.arc(cx - rx * 0.32, cy + ry * 0.05, rx * 0.062, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(cx + rx * 0.36, cy + ry * 0.05, rx * 0.062, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(0,0,0,.55)';
  g.beginPath(); g.ellipse(cx - rx * 0.34, cy - ry * 0.005, rx * 0.16, ry * 0.045, -0.10, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(cx + rx * 0.34, cy - ry * 0.005, rx * 0.16, ry * 0.045, 0.10, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 1.4;
  g.beginPath(); g.moveTo(cx, cy + ry * 0.06); g.lineTo(cx + rx * 0.08, cy + ry * 0.34); g.stroke();
  /* a straight, set mouth, and a squarer jaw than a plain ellipse */
  g.strokeStyle = 'rgba(60,20,20,.75)'; g.lineWidth = 2.4;
  g.beginPath(); g.moveTo(cx - rx * 0.24, cy + ry * 0.62); g.lineTo(cx + rx * 0.24, cy + ry * 0.60); g.stroke();
  g.fillStyle = skin;
  g.beginPath(); g.ellipse(cx, cy + ry * 0.52, rx * 0.74, ry * 0.36, 0, 0, Math.PI); g.fill();
  /* number on the chest, right of centre and small, as on the kit */
  g.fillStyle = 'rgba(255,255,255,.7)';
  g.font = '900 ' + Math.round(W * 0.072) + 'px system-ui,sans-serif';
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillText(String(num), W * 0.70, H - 10);
  /* role tag top-left */
  g.fillStyle = 'rgba(6,16,34,.72)';
  g.fillRect(0, 0, W * 0.42, 14);
  g.fillStyle = '#9fc4ff'; g.font = '800 9px system-ui,sans-serif'; g.textAlign = 'left';
  g.fillText(role, 6, 10);
}

let pcOpenFor = null;
function openPlayerCard(name, slotIdx, num, role) {
  const ov = document.getElementById('ovCard');
  if (!ov) return;
  const prof = playerProfile(name, slotIdx, role);
  const cv = document.getElementById('pcFace');
  if (cv) drawPortrait(cv, name, num, prof, role);
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  set('pcOvr', prof.ovr); set('pcName', name); set('pcRole', role + ' \u00B7 #' + num);
  const rows = [['PAC', prof.pace], ['SHO', prof.sho], ['PAS', prof.pas], ['DRI', prof.dri], ['DEF', prof.def], ['PHY', prof.phy]];
  const at = document.getElementById('pcAttrs');
  if (at) at.innerHTML = rows.map(r =>
    '<div class="pc-att"><u>' + r[0] + '</u><b>' + r[1] + '</b><span class="pc-bar"><s style="width:' + r[1] + '%"></s></span></div>').join('');
  pcOpenFor = name;
  ov.classList.add('show');
}
function closePlayerCard() {
  const ov = document.getElementById('ovCard');
  if (ov) ov.classList.remove('show');
  pcOpenFor = null;
}
(function wireCard() {
  const btn = document.getElementById('pcClose');
  if (btn) btn.addEventListener('click', closePlayerCard);
  const ov = document.getElementById('ovCard');
  if (ov) ov.addEventListener('pointerdown', (e) => { if (e.target === ov) closePlayerCard(); });
})();


/* ---------------------------------------------------------
   PACKS
   ---------------------------------------------------------
   Coins come from matches, packs cost coins, a pack opens on screen and its
   players go into the club list on the same screen. Nothing here invents a
   player's numbers: the rating on the card is the same playerProfile() the rest
   of the game reads, so a signing that says 78 is a 78 everywhere.
   --------------------------------------------------------- */
const PACKS = [
  { id: 'bronze', name: 'BRONZE PACK', ic: '\u{1F4E6}', price: 400, count: 3, min: 58, max: 70, tier: 'bronze',
    note: 'Three squad players, 58 to 70 rated.' },
  { id: 'silver', name: 'SILVER PACK', ic: '\u{1F4E6}', price: 900, count: 3, min: 68, max: 80, tier: 'silver',
    note: 'Three starters, 68 to 80 rated.' },
  { id: 'gold', name: 'GOLD PACK', ic: '\u{1F4E6}', price: 1800, count: 3, min: 76, max: 90, tier: 'gold', top: 80,
    note: 'Three top players, 76 to 90 rated, one of them gold.' }
];
const SIGN_NAMES = ['Rami', 'Hazem', 'Bilal', 'Anas', 'Marwan', 'Yehia', 'Amr', 'Seif', 'Tamer', 'Wael',
  'Idris', 'Khalid', 'Fouad', 'Nabil', 'Sherif', 'Hamza', 'Adham', 'Mido', 'Ayman', 'Gamal',
  'Luca', 'Mateo', 'Diego', 'Nico', 'Tomas', 'Andre', 'Rui', 'Ivan', 'Pavel', 'Marko',
  'Sami', 'Yannis', 'Kofi', 'Musa', 'Junior', 'Elias', 'Oskar', 'Viktor', 'Dario', 'Emre',
  'Youssef', 'Karim', 'Omar', 'Ali', 'Hassan', 'Mostafa', 'Tarek', 'Ziad', 'Ramy', 'Fady',
  'Nour', 'Basem', 'Hany', 'Islam', 'Magdy', 'Sayed', 'Ashraf', 'Atef', 'Galal', 'Ragab',
  'Sabry', 'Wagih', 'Yasser', 'Zeyad', 'Amin', 'Bassel', 'Hossam', 'Mazen', 'Nader', 'Walid'];
const SIGN_ROLES = ['GK', 'DEF', 'DEF', 'MID', 'MID', 'ATT'];
const NATS = ['EGY', 'BRA', 'ARG', 'POR', 'FRA', 'ESP', 'ENG', 'NGA', 'GHA', 'MAR', 'SEN', 'ITA', 'GER', 'NED', 'BEL', 'CRO', 'SRB', 'DEN', 'SWE', 'TUR'];
function natOf(name) { return NATS[nameHash(name) % NATS.length]; }
/* the card's metal follows the player's rating, not the pack he came out of:
   the top band is gold, the middle band white, the bottom band bronze */
function ovrTier(ovr) { return ovr >= 80 ? 'gold' : ovr >= 73 ? 'silver' : 'bronze'; }
/* a shirt number that belongs to the player: 2 to 98, never 0, always the same */
function shirtNo(name) { return 2 + (nameHash(name) % 97); }
const SIGN_SURNAMES = ['Bakr', 'Fahmy', 'Nasser', 'Halim', 'Zaki', 'Sobhi', 'Mansour', 'Riad', 'Darwish', 'Farid',
  'Costa', 'Silva', 'Moro', 'Kovac', 'Petrov', 'Rossi', 'Duarte', 'Vega', 'Lind', 'Bakke',
  'Kamal', 'Othman', 'Sabri', 'Masry', 'Shaaban', 'Gaber', 'Sultan', 'Rashad', 'Hegazy', 'Farouk', 'Aziz', 'Salem'];

function clubList() { if (!Array.isArray(APP.club)) APP.club = []; return APP.club; }
/* test handle for the pack system: the same functions the screen calls */
if (window.__fb) {
  window.__fb.packs = { PACKS, signPool, roleRange, playerProfile, ovrTier, rollSigning, rollTopSigning, signingInBand, openPack,
    hold() { if (pkSeq) { clearTimeout(pkSeq.timer); pkSeq.timer = null; } } };
}

/* one bag per pack, shuffled, so a pack is a squad and not three centre backs */
function roleBag(n) {
  const bag = ['GK', 'DEF', 'MID', 'ATT', 'MID', 'DEF'];
  for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = bag[i]; bag[i] = bag[j]; bag[j] = t; }
  const out = [];
  for (let i = 0; i < n; i++) out.push(bag[i % bag.length]);
  return out;
}

/* every name a signing can have: a first name, or a first name with a surname */
let SIGN_POOL = null;
function signPool() {
  if (SIGN_POOL) return SIGN_POOL;
  SIGN_POOL = [];
  const seen = new Set();
  const add = (n) => { if (!seen.has(n)) { seen.add(n); SIGN_POOL.push(n); } };
  for (const f of SIGN_NAMES) {
    add(f);
    for (const sn of SIGN_SURNAMES) add(f + ' ' + sn);
  }
  return SIGN_POOL;
}
function baseName(n) { return String(n).split(' ')[0]; }

/* what a role can actually be rated, so a pack never promises a floor it cannot reach */
const ROLE_RANGE = {};
function roleRange(role) {
  if (ROLE_RANGE[role]) return ROLE_RANGE[role];
  let mn = 99, mx = 0;
  for (const n of signPool()) { const o = playerProfile(n, 0, role).ovr; if (o < mn) mn = o; if (o > mx) mx = o; }
  ROLE_RANGE[role] = { min: mn, max: mx };
  return ROLE_RANGE[role];
}

/* one signing inside a rating band. The card is always inside the band: a pack that
   says 76 to 90 never hands out a 75. If every first name is spoken for, a surname
   variant is allowed before the band is ever called empty. */
function signingInBand(band, role, usedBase, usedFull) {
  const fits = (n) => {
    const o = playerProfile(n, 0, role).ovr;
    return o >= band.min && o <= band.max;
  };
  const free = (n) => !usedFull.has(n) && !usedBase.has(baseName(n));
  let cands = signPool().filter(n => free(n) && fits(n));
  if (!cands.length) cands = signPool().filter(n => !usedFull.has(n) && fits(n));
  if (!cands.length) return null;
  const name = cands[Math.floor(Math.random() * cands.length)];
  const prof = playerProfile(name, 0, role);
  return { name, role, nat: natOf(name), num: shirtNo(name), ovr: prof.ovr,
    pace: prof.pace, sho: prof.sho, pas: prof.pas, dri: prof.dri, def: prof.def, phy: prof.phy };
}

function rollSigning(band, role, taken, takenRoles, takenFull) {
  const usedBase = taken || new Set(clubList().map(c => baseName(c.name)).concat(HOME_NAMES).concat(BENCH_NAMES));
  const usedFull = takenFull || new Set(clubList().map(c => c.name).concat(HOME_NAMES).concat(BENCH_NAMES));
  let got = role ? signingInBand(band, role, usedBase, usedFull) : null;
  if (!got) {
    /* that role cannot reach the band, or every name is taken: any role that can */
    let roles = SIGN_ROLES.filter(r => roleRange(r).max >= band.min);
    for (let i = roles.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = roles[i]; roles[i] = roles[j]; roles[j] = t; }
    /* a pack is a squad: roles not already in it come first, so it is not three keepers */
    if (takenRoles && takenRoles.size) roles = roles.filter(r => !takenRoles.has(r)).concat(roles.filter(r => takenRoles.has(r)));
    for (const r of roles) { got = signingInBand(band, r, usedBase, usedFull); if (got) break; }
  }
  return got;   // null means the band is exhausted: the caller decides, never a below-floor card
}

/* a pack that promises a top card deals one: the gold band is reached from whichever
   position can actually get there, and the position that is thinnest in the pack goes first */
function rollTopSigning(pack, usedBase, usedFull, usedPos) {
  const roles = ['GK', 'DEF', 'MID', 'ATT'].filter(r => roleRange(r).max >= pack.top);
  roles.sort((a, b) => ((usedPos && usedPos[a]) || 0) - ((usedPos && usedPos[b]) || 0));
  for (const r of roles) {
    const c = signingInBand({ min: pack.top, max: pack.max }, r, usedBase, usedFull);
    if (c) return c;
  }
  return null;
}

function renderPacks() {
  const grid = document.getElementById('pkGrid');
  const coinsEl = document.getElementById('pkCoins');
  if (coinsEl) coinsEl.textContent = (APP.coins || 0).toLocaleString('en-US');
  if (grid) {
    grid.innerHTML = PACKS.map(p => {
      const can = (APP.coins || 0) >= p.price;
      return '<div class="pk-card ' + p.tier + '">' +
        '<span class="pk-ic">' + p.ic + '</span>' +
        '<b>' + p.name + '</b>' +
        '<small>' + p.note + '</small>' +
        '<span class="pk-price">' + p.price.toLocaleString('en-US') + ' COINS</span>' +
        '<button data-pack="' + p.id + '"' + (can ? '' : ' disabled') + '>' + (can ? 'OPEN PACK' : 'NOT ENOUGH COINS') + '</button>' +
        '</div>';
    }).join('');
    grid.querySelectorAll('[data-pack]').forEach(b => {
      b.onclick = () => openPack(b.dataset.pack);
    });
  }
  const club = clubList();
  const cnt = document.getElementById('pkCount');
  if (cnt) cnt.textContent = club.length;
  const list = document.getElementById('pkClub');
  if (list) {
    list.innerHTML = club.length
      ? club.slice().reverse().map((c, i) =>
          '<div class="pk-chip" data-sign="' + (club.length - 1 - i) + '"><b>' + c.ovr + '</b>' + c.name + ' \u00B7 ' + c.role + '</div>').join('')
      : '<div class="pk-chip">No signings yet</div>';
    /* tapping a signing opens his card: the same card the squad uses */
    list.querySelectorAll('[data-sign]').forEach(el => {
      el.onclick = () => {
        const c = clubList()[+el.dataset.sign];
        if (c) openPlayerCard(c.name, 0, c.num || shirtNo(c.name), c.role);   // (name, slot, number, role)
      };
    });
  }
}

function openPack(id) {
  const p = PACKS.find(x => x.id === id);
  if (!p) return;
  if ((APP.coins || 0) < p.price) { toast('Not enough coins'); return; }
  APP.coins -= p.price;
  const pulled = [];
  /* roles that can actually reach this pack's floor, and one name per pack: the base
     name counts, so "Dario" and "Dario Lind" cannot both turn up */
  /* the positions this pack can actually fill, and a mix of them: no position three
     times, and the least-used one goes first */
  const achievable = ['GK', 'DEF', 'MID', 'ATT'].filter(r => roleRange(r).max >= p.min);
  const usedPos = {};
  const taken = new Set(clubList().map(c => baseName(c.name))
    .concat(squadNow().bench.map(baseName)).concat(squadNow().lineup.map(baseName)));
  const takenFull = new Set(clubList().map(c => c.name)
    .concat(squadNow().bench.map(x => x.name)).concat(squadNow().lineup.map(x => x.name)));
  const takenRoles = new Set();
  for (let i = 0; i < p.count; i++) {
    let roles = achievable.filter(r => (usedPos[r] || 0) < 2);
    if (!roles.length) roles = achievable.slice();
    const least = Math.min.apply(null, roles.map(r => usedPos[r] || 0));
    const pool = roles.filter(r => (usedPos[r] || 0) === least);
    const wantRole = pool[Math.floor(Math.random() * pool.length)];
    /* a pack that promises a top card saves it for last: if the pulls so far have no
       top card, the final card of the pack is one, so the best is the finale */
    const lastCard = i === p.count - 1;
    let c = (p.top && lastCard && !pulled.some(x => x.ovr >= p.top))
      ? rollTopSigning(p, taken, takenFull, usedPos) : null;
    if (!c) c = rollSigning(p, wantRole, taken, takenRoles, takenFull);
    if (!c) break;                       // never a card below the pack's floor
    taken.add(baseName(c.name));
    takenFull.add(c.name);
    takenRoles.add(c.role);
    usedPos[c.role] = (usedPos[c.role] || 0) + 1;
    pulled.push(c);
  }
  if (pulled.length < p.count) {
    /* the pool ran dry for this band: hand the coins back rather than short-change him */
    APP.coins += p.price;
    saveApp(); renderCoins(); renderPacks();
    toast('No players left for this pack. Coins refunded.');
    return;
  }
  APP._lastPull = pulled;
  APP.club = clubList().concat(pulled);
  /* a signing joins the bench, so he can be put on the pitch from Team Management */
  const sq = squadNow();
  if (!APP.benchRoles) APP.benchRoles = {};
  pulled.forEach(c => {
    if (sq.bench.indexOf(c.name) < 0) sq.bench.push(c.name);
    APP.benchRoles[c.name] = c.role;
  });
  saveApp();
  renderCoins(); renderPacks();
  /* the reveal: one card after another, the best one called out */
  const ov = document.getElementById('ovPack');
  const cards = document.getElementById('pkCards');
  const title = document.getElementById('pkTitle');
  if (title) title.textContent = p.name;
  if (ov) ov.classList.add('show');
  sfx.whistle();
  /* one player at a time: name, nationality, position, rating, then the card */
  pkSeq = { list: pulled, pack: p, i: 0, step: 0, timer: null };
  const collect = document.getElementById('pkCollect');
  if (collect) collect.style.display = 'none';
  const cardsBox = document.getElementById('pkCards');
  if (cardsBox) { cardsBox.innerHTML = ''; cardsBox.dataset.for = ''; }
  /* the quiet beat: nothing on screen, then it hits */
  pkSeq.timer = setTimeout(pkStep, 950);
}

let pkSeq = null;
function pkDraw() {
  const s = pkSeq; if (!s) return;
  const box = document.getElementById('pkCards');
  const c = s.list[s.i];
  if (!c) return;
  if (!box.querySelector('.pk-tcard') || box.dataset.for !== String(s.i)) {
    box.dataset.for = String(s.i);
    /* the card slams down and light and smoke burst from where it hits */
    /* dust kicked up where the card lands: it scatters outward, drifts up and settles */
    let puffs = '';
    const N = 34;
    for (let i = 0; i < N; i++) {
      const side = i % 2 ? 1 : -1;
      const spread = 8 + Math.pow(Math.random(), 0.55) * 150;     // wider, and a few thrown far
      const x = side * spread;
      const y = 2 - Math.random() * 66;                           // kicks up, then drifts down
      const sc = 0.5 + Math.random() * 1.5;
      puffs += '<u style="--x:' + x.toFixed(0) + 'px;--y:' + y.toFixed(0) + 'px;--s:' + sc.toFixed(2) +
        ';--d:' + (Math.random() * 0.2).toFixed(2) + 's"></u>';
    }
    box.innerHTML =
      '<div class="pk-wrap">' +
        '<div class="pk-tcard ' + ovrTier(c.ovr) + '">' +
          '<div class="pk-shine"></div>' +
          '<canvas class="pk-face" width="208" height="216"></canvas>' +
          '<div class="pk-band"></div>' +
          '<div class="pk-rate"><b>' + c.ovr + '</b><i>OVR</i></div>' +
          '<div class="pk-tname">' + c.name + '</div>' +
          '<div class="pk-tnat">' + c.nat + '</div>' +
          '<div class="pk-tpos">' + c.role + '</div>' +
        '</div>' +
        '<div class="pk-burst"><b></b><i></i>' + puffs + '</div>' +
      '</div>';
  }
  const card = box.querySelector('.pk-tcard');
  card.classList.add('landed');
  if (s.step === 0) {
    const stage = document.querySelector('#ovPack .pk-stage');
    if (stage) {
      stage.classList.remove('pk-shake');
      void stage.offsetWidth;                        // restart the animation
      setTimeout(() => stage.classList.add('pk-shake'), 300);
      setTimeout(() => stage.classList.remove('pk-shake'), 700);
    }
  }
  if (s.step >= 1) {
    const cv = card.querySelector('.pk-face');
    if (cv && !cv.dataset.drawn) {
      /* the same portrait the player card draws, from the same name and position */
      drawPortrait(cv, c.name, c.num || shirtNo(c.name), playerProfile(c.name, 0, c.role), c.role);
      cv.dataset.drawn = '1';
    }
    card.classList.add('face');
  }
  if (s.step >= 2) card.classList.add('nat');
  if (s.step >= 3) card.classList.add('pos');
  if (s.step >= 4) card.classList.add('rate');
  if (s.step >= 5) card.classList.add('done');
  const t = document.getElementById('pkTitle');
  if (t) t.textContent = s.pack.name + '  \u00B7  ' + (s.i + 1) + ' / ' + s.list.length;
}

function pkStep() {
  const s = pkSeq; if (!s) return;
  clearTimeout(s.timer);
  pkDraw();
  /* six beats per player: card, portrait, nationality, position, rating, finished.
     At this pace a three player pack runs about twelve seconds. */
  s.timer = setTimeout(() => {
    if (s.step < 5) { s.step++; pkStep(); return; }
    if (s.i + 1 < s.list.length) {
      s.i++; s.step = 0;
      s.timer = setTimeout(pkStep, 700);
    } else {
      const b = document.getElementById('pkCollect');
      if (b) b.style.display = '';
    }
  }, s.step === 5 ? 1100 : 700);
}

function pkSkip() {                    // a tap moves it on
  const s = pkSeq; if (!s) return;
  clearTimeout(s.timer);
  if (s.step < 5) { s.step++; pkStep(); }
  else if (s.i + 1 < s.list.length) { s.i++; s.step = 0; pkStep(); }
}

function closePack() {
  /* stop the reveal: a pack closed mid-sequence used to keep stepping in the background */
  if (pkSeq) { clearTimeout(pkSeq.timer); pkSeq = null; }
  const ov = document.getElementById('ovPack');
  if (ov) ov.classList.remove('show');
  renderPacks();
  const n = (APP._lastPull || []).length;
  if (n) toast(n + (n === 1 ? ' player' : ' players') + ' added to your bench');
}
(function wirePacks() {
  const b = document.getElementById('pkCollect');
  if (b) {
    b.onclick = closePack;
    /* a touch fires pointerdown before any click: collect there too, so the button is a
       real tap target and not only a click target */
    b.addEventListener('pointerdown', (e) => { e.stopPropagation(); closePack(); });
  }
  const ov = document.getElementById('ovPack');
  if (ov) ov.addEventListener('pointerdown', (e) => {
    if (e.target === ov) closePack();
    else if (!e.target.closest('#pkCollect')) pkSkip();
  });
})();

/* ---------------------------------------------------------
   TRAINING CENTER
   ---------------------------------------------------------
   Fourteen drills, run on the match engine itself: the same shooting, the same
   keeper, the same ball physics and the same set-piece code the match uses. A
   drill only sets up the situation and counts what comes of it; nothing here
   invents a mechanic. Scores are kept per drill in the save slot.
   Batch one is live: penalties, free kicks, corners. The rest are listed and
   marked, not faked. */
const TRAIN_DRILLS = [
  { id: 'penalty',  name: 'PENALTY TRAINING', ic: '\u26BD', desc: 'Spot kicks against the keeper', live: true },
  { id: 'freekick', name: 'FREE KICK TRAINING', ic: '\uD83C\uDFAF', desc: 'Beat the wall and the keeper', live: true },
  { id: 'corner',   name: 'CORNER TRAINING', ic: '\uD83D\uDEA9', desc: 'Deliver and finish from corners', live: true },
  { id: 'fouls',    name: 'FOULS & SET PIECES', ic: '\u26A0', desc: 'Dead-ball situations', live: false },
  { id: 'passing',  name: 'PASSING TRAINING', ic: '\u2194', desc: 'Find the man in space', live: true },
  { id: 'shooting', name: 'SHOOTING TRAINING', ic: '\uD83E\uDD45', desc: 'Finish from 18-26 m', live: true },
  { id: 'dribbling',name: 'DRIBBLING TRAINING', ic: '\uD83D\uDC63', desc: 'Carry it past two men', live: true },
  { id: 'defending',name: 'DEFENDING TRAINING', ic: '\uD83D\uDEE1', desc: 'Win it off the man running at you', live: true },
  { id: 'keeper',   name: 'GOALKEEPER TRAINING', ic: '\uD83E\uDD4C', desc: 'Stop shots on your goal', live: true },
  { id: 'crossing', name: 'CROSSING TRAINING', ic: '\u27A1', desc: 'Put it on a head in the box', live: true },
  { id: 'touch',    name: 'FIRST TOUCH TRAINING', ic: '\u2728', desc: 'Control the ball dead', live: false },
  { id: 'skills',   name: 'SKILL MOVES TRAINING', ic: '\uD83C\uDF00', desc: 'The seven skills, on the clock', live: false },
  { id: 'onevone',  name: '1v1 TRAINING', ic: '\u2694', desc: 'Beat your man', live: false },
  { id: 'tactics',  name: 'TACTICAL TRAINING', ic: '\uD83D\uDCCB', desc: 'Shape and movement', live: false }
];
const TRAIN_DIFFS = [['beginner', 'EASY'], ['pro', 'PRO'], ['world', 'HARD']];
const TRAIN = { on: false, kind: null, diff: 'pro', shots: 0, goals: 0, wait: 0, last: '', refScore: 0, refAway: 0, t: 0 };
trainReady = true;

function trainStore() {
  if (!APP.training) APP.training = {};
  for (const d of TRAIN_DRILLS) if (!APP.training[d.id]) APP.training[d.id] = { best: 0, goals: 0, shots: 0, diff: 'pro' };
  return APP.training;
}

function renderTraining() {
  const grid = document.getElementById('tcnGrid');
  if (!grid) return;
  const store = trainStore();
  grid.innerHTML = TRAIN_DRILLS.map(d => {
    const st = store[d.id];
    const pct = st.shots ? Math.round(st.goals / st.shots * 100) : 0;
    return '<div class="tcn-card' + (d.live ? '' : ' soon') + '" data-drill="' + d.id + '">' +
      (st.best ? '<span class="tcn-badge">BEST ' + st.best + '</span>' : '') +
      '<span class="tcn-ic">' + d.ic + '</span>' +
      '<b>' + d.name + '</b><p>' + (d.live ? d.desc : 'coming next') + '</p>' +
      (d.live ? '<div class="tcn-diff">' + TRAIN_DIFFS.map(k =>
        '<span class="' + (st.diff === k[0] ? 'on' : '') + '" data-trdiff="' + d.id + ':' + k[0] + '">' + k[1] + '</span>').join('') + '</div>' +
        '<div class="tcn-bar"><s style="width:' + pct + '%"></s></div>' : '') +
      '</div>';
  }).join('');
  const bestEl = document.getElementById('tcnBest');
  if (bestEl) bestEl.textContent = String(Math.max(0, ...TRAIN_DRILLS.map(d => store[d.id].best || 0)));
  grid.querySelectorAll('[data-trdiff]').forEach(el => el.onclick = (ev) => {
    ev.stopPropagation();
    const [id, key] = el.dataset.trdiff.split(':');
    trainStore()[id].diff = key;
    uiClick(); saveApp(); renderTraining();
  });
  grid.querySelectorAll('[data-drill]').forEach(el => el.onclick = () => {
    const d = TRAIN_DRILLS.find(x => x.id === el.dataset.drill);
    if (!d || !d.live) { toast('Coming in the next batch'); return; }
    uiClick(); startTraining(d.id);
  });
}

/* the situation each drill sets up, all of it through the match's own code */
function trainSetup() {
  const kind = TRAIN.kind;
  match.training = true;
  match.phase = 'play';
  match.started = true;
  match.paused = false;
  match.celebrating = false;
  match.restartTimer = 0;
  match.replayDelay = 0; match.replayClip = null;
  if (replay) { replay = null; ringMesh.visible = true; replayBadge(false); }
  for (const p of players) { p.air = null; p.strike = null; p.down = 0; p.off = false; p.stamina = 1; }
  const gx = HL;
  if (kind !== 'keeper') {
    const out = players.find(q => q.team === 1 && q.role !== 'GK');
    if (out) setControlled(out);
  }
  if (kind === 'penalty') {
    awardPenalty(1, gx);
  } else if (kind === 'freekick') {
    const x = gx - 26 - Math.random() * 6, z = (Math.random() - 0.5) * 14;
    beginRestart('freekick', 1, x, z);
    placeWall(-1, new THREE.Vector3(gx, 0, 0), new THREE.Vector3(x, 0, z));
  } else if (kind === 'crossing') {
    /* wide with the ball, two men in the box: the drill is the delivery */
    const p = controlled;
    const mates = players.filter(q => q.team === 1 && q.role !== 'GK' && q !== p);
    for (const q of players) {
      if (q === p || q === mates[0] || q === mates[1]) continue;
      q.pos.set(q.team === 1 ? -34 : -20, 0, (Math.random() - 0.5) * 30);
    }
    p.pos.set(HL - 7, 0, HW - 4); p.vel.set(0, 0, 0);
    if (mates[0]) { mates[0].pos.set(HL - 9, 0, 0); mates[0].vel.set(0, 0, 0); }
    if (mates[1]) { mates[1].pos.set(HL - 12, 0, -7); mates[1].vel.set(0, 0, 0); }
    const gk2 = players.find(q => q.team === -1 && q.role === 'GK');
    if (gk2) { gk2.pos.set(HL - 1.4, 0, 0); gk2.vel.set(0, 0, 0); }
    giveBall(p);
    TRAIN.target = mates[0] || null;
    TRAIN.mates = mates.slice(0, 2);
    TRAIN.boxSpots = [new THREE.Vector3(HL - 9, 0, 0), new THREE.Vector3(HL - 12, 0, -7)];
    TRAIN.kicked = false;
    TRAIN.air = 0;
  } else if (kind === 'defending') {
    /* one man running at you with the ball, nobody else near: win it off him */
    const p = controlled;
    for (const q of players) { if (q !== p && q.team === 1) q.pos.set(-32 - Math.random() * 8, 0, (Math.random() - 0.5) * 30); }
    const att = players.find(q => q.team === -1 && q.role === 'ATT') || players.find(q => q.team === -1 && q.role !== 'GK');
    for (const q of players) { if (q.team === -1 && q !== att) q.pos.set(32 + Math.random() * 8, 0, (Math.random() - 0.5) * 30); }
    p.pos.set(0, 0, 0); p.vel.set(0, 0, 0);
    if (att) { att.pos.set(9, 0, (Math.random() - 0.5) * 4); att.vel.set(0, 0, 0); giveBall(att); }
    TRAIN.attacker = att || null;
    TRAIN.kicked = false;
  } else if (kind === 'keeper') {
    /* you are the keeper: the pad moves him, an attacker shoots from the edge of the box */
    const gk = players.find(q => q.team === 1 && q.role === 'GK');
    const shooter = players.find(q => q.team === -1 && q.role === 'ATT') || players.find(q => q.team === -1 && q.role !== 'GK');
    for (const q of players) {
      if (q === gk || q === shooter) continue;
      /* everyone else up the other end: parked at -38 they stood in the shooting lane
         and intercepted half the shots before they reached the keeper */
      q.pos.set(34 + Math.random() * 6, 0, (Math.random() - 0.5) * 30);
    }
    /* the keeper defends the goal our team defends, and the away shooter attacks
       that same goal: the old setup had him shooting at the far one */
    if (gk) { setControlled(gk); gk.pos.set(-HL + 1.4, 0, 0); gk.vel.set(0, 0, 0); }
    /* twelve metres, not seventeen: a keeper has to be able to reach a corner */
    if (shooter) { shooter.pos.set(-HL + 12, 0, (Math.random() - 0.5) * 7); shooter.vel.set(0, 0, 0); giveBall(shooter); }
    TRAIN.shooter = shooter || null;
    TRAIN.keeper = gk || null;
    TRAIN.touch = false;
    TRAIN.fired = false;
    TRAIN.aimed = false;
    TRAIN.why = '';
    TRAIN.saveRef = match.saveCam || 0;
    TRAIN.shootT = 1.1;                 // he takes it a moment after you set yourself
  } else if (kind === 'dribbling') {
    /* two men in the way, nobody else near: the drill is carrying it past them */
    for (const q of players) {
      if (q === controlled) continue;
      if (q.team === 1) q.pos.set(-30 - Math.random() * 8, 0, (Math.random() - 0.5) * 30);
      else q.pos.set(30 + Math.random() * 8, 0, (Math.random() - 0.5) * 30);
    }
    controlled.pos.set(0, 0, 0); controlled.vel.set(0, 0, 0);
    giveBall(controlled);
    const ops = players.filter(q => q.team === -1 && q.role !== 'GK').slice(0, 2);
    ops.forEach((q, i) => { q.pos.set(7 + i * 3, 0, i ? -2.4 : 2.4); q.vel.set(0, 0, 0); });
    TRAIN.target = null;
  } else if (kind === 'shooting') {
    /* a shooting position with the keeper where he lives, not a set piece */
    for (const q of players) {
      if (q.team === 1) {
        if (q !== controlled && q.role !== 'GK') q.pos.set(-24 - Math.random() * 10, 0, (Math.random() - 0.5) * 30);
      } else if (q.role !== 'GK') {
        /* nobody within a pitch-length of the shooter: the drill is the strike */
        q.pos.set(-30 - Math.random() * 10, 0, (Math.random() - 0.5) * 24);
      }
      q.vel.set(0, 0, 0);
    }
    const sk = players.find(q => q.team === -1 && q.role === 'GK');
    if (sk) { sk.pos.set(HL - 1.4, 0, 0); sk.vel.set(0, 0, 0); }
    controlled.pos.set(26 + Math.random() * 8, 0, (Math.random() - 0.5) * 8);
    controlled.vel.set(0, 0, 0);
    giveBall(controlled);
    TRAIN.target = null;
  } else if (kind === 'passing') {
    /* one man in space, a clear lane: the drill is the weight of the pass */
    const mates = players.filter(q => q.team === 1 && q.role !== 'GK' && q !== controlled);
    const mate = mates[0];
    for (const q of players) {
      if (q.team === -1) q.pos.set(-26, 0, (Math.random() - 0.5) * 30);
      else if (q !== controlled && q !== mate) q.pos.set(-14 - Math.random() * 8, 0, (Math.random() - 0.5) * 30);
    }
    controlled.pos.set(0, 0, 0); controlled.vel.set(0, 0, 0);
    if (mate) { mate.pos.set(14 + Math.random() * 6, 0, (Math.random() - 0.5) * 16); mate.vel.set(0, 0, 0); }
    giveBall(controlled);
    TRAIN.target = mate || null;
    TRAIN.kicked = false;
  } else {
    beginRestart('corner', 1, gx, Math.random() < 0.5 ? HW : -HW);
  }
  /* a drill is its own game: the scoreboard starts at nil, it was carrying the
     last drill's score across */
  match.scoreHome = 0; match.scoreAway = 0;
  updateScore();                  // the board is painted from the fields: reset it too
  TRAIN.refScore = 0;
  TRAIN.refAway = 0;
  TRAIN.t = 0;
  const hud = document.getElementById('tcnHud');
  const nm = document.getElementById('tcnHudName');
  const gl = document.getElementById('tcnHudGoalLbl');
  if (gl) gl.textContent = kind === 'passing' ? 'COMPLETED' : kind === 'dribbling' ? 'PAST THEM'
    : kind === 'defending' ? 'WON' : kind === 'keeper' ? 'SAVES' : kind === 'crossing' ? 'DELIVERED' : 'GOALS';
  if (nm) nm.textContent = (TRAIN_DRILLS.find(d => d.id === kind) || {}).name || 'TRAINING';
  if (hud) hud.classList.add('show');
  trainHud();
}

function trainHud() {
  const g = document.getElementById('tcnHudGoals'), sh = document.getElementById('tcnHudShots'), last = document.getElementById('tcnHudLast');
  if (g) g.textContent = TRAIN.goals;
  if (sh) sh.textContent = TRAIN.shots;
  if (last) last.textContent = TRAIN.last || '--';
}

function startTraining(kind) {
  const st = trainStore()[kind];
  /* the old keeper rule credited outfielder pickups as saves: those numbers were wrong */
  if (kind === 'keeper' && !st.resetV2) { st.best = 0; st.goals = 0; st.shots = 0; st.resetV2 = true; saveApp(); }
  APP.setup.diff = st.diff || 'pro';
  applyDifficulty();
  TRAIN.on = true; TRAIN.kind = kind; TRAIN.shots = 0; TRAIN.goals = 0; TRAIN.wait = 0; TRAIN.last = '';
  trainLaunching = true;          // the start path raises KICK OFF before it sets the flag
  match.training = true;
  startFromApp();
  match.training = true;
  elBanner.classList.remove('show'); bannerTimer = 0;
  trainLaunching = false;         // from here the training flag alone guards the banners
  trainSetup();
  /* no big banner in a drill: the HUD row already carries the drill name, and a
     banner at 568x320 sat right on top of that row */
}

const TRAIN_OK = { keeper: 'SAVED', passing: 'COMPLETE', dribbling: 'PAST', defending: 'WON', crossing: 'DELIVERED' };
function trainRecord(result) {
  const okResult = TRAIN.kind === 'keeper' ? 'SAVED' : 'GOAL';
  const ok = result === okResult;
  TRAIN.shots++;
  if (ok) TRAIN.goals++;
  TRAIN.last = ok ? (TRAIN_OK[TRAIN.kind] || 'GOAL') : result;
  const st = trainStore()[TRAIN.kind];
  st.shots = (st.shots || 0) + 1;
  if (result === okResult) st.goals = (st.goals || 0) + 1;
  if (TRAIN.goals > (st.best || 0)) st.best = TRAIN.goals;
  saveApp(); trainHud();
  TRAIN.wait = 1.6;              // a moment to see the result, then the next ball
}

/* the drill watches what the match did and starts the next attempt */
function trainingWatch(dt) {
  if (!TRAIN.on || !match.training) return;
  if (TRAIN.wait > 0) {
    TRAIN.wait -= dt;
    if (TRAIN.wait <= 0) { TRAIN.last = ''; trainSetup(); }
    return;
  }
  TRAIN.t += dt;
  if (TRAIN.kind === 'keeper') {
    /* a goal restarts the match and the engine hands control to an outfielder:
       in this drill it always goes back to the keeper */
    if (TRAIN.keeper && controlled !== TRAIN.keeper) setControlled(TRAIN.keeper);
    /* hands off means hands off: the AI is muted above, and his own velocity is left
       alone so the pad can actually drive him at a player's pace */
    /* the strike animation releases the ball a moment later, so the aim is applied
       when the ball actually leaves his foot, not when the button was pressed */
    if (TRAIN.fired && !TRAIN.aimed && !ball.owner && Math.hypot(ball.vel.x, ball.vel.z) > 4) {
      const gx2 = -HL, tz2 = (Math.random() < 0.5 ? -1 : 1) * (2.0 + Math.random() * 0.7);
      const dx2 = gx2 - ball.pos.x, dz2 = tz2 - ball.pos.z, dd2 = Math.hypot(dx2, dz2) || 1;
      /* a training pace, not a match pace: at full power the ball crossed the whole
         box in six tenths of a second and no keeper could ever reach a corner */
      const sp2 = Math.min(10.5, (Math.hypot(ball.vel.x, ball.vel.z) || 24) * 0.45);
      ball.vel.x = dx2 / dd2 * sp2; ball.vel.z = dz2 / dd2 * sp2;
      /* a low drive, not a lob: with the strike's lift the ball was above the keeper's
         reach at the line, so no amount of steering could save it */
      ball.vel.y = Math.min(ball.vel.y, 0.8);
      TRAIN.aimed = true;
    }
    if (!TRAIN.fired) {
      TRAIN.shootT -= dt;
      if (TRAIN.shootT <= 0 && TRAIN.shooter) {
        if (ball.owner === TRAIN.shooter) {
          TRAIN.fired = true;
          shoot(TRAIN.shooter);
          /* he aims at a corner, not at the keeper: otherwise every shot is straight
             at a keeper standing on his line and the drill saves itself */
          const gx = -HL, tz = (Math.random() < 0.5 ? -1 : 1) * (2.4 + Math.random() * 1.6);
          const dx = gx - ball.pos.x, dz = tz - ball.pos.z, dd = Math.hypot(dx, dz) || 1;
          const sp = Math.hypot(ball.vel.x, ball.vel.z) || 24;
          ball.vel.x = dx / dd * sp; ball.vel.z = dz / dd * sp;
        } else if (TRAIN.shootT < -2.5) {
          /* he never got the ball: hand it to him and let him strike */
          giveBall(TRAIN.shooter); TRAIN.shootT = 0.35;
        }
      }
      return;                          // nothing counts until he has struck it
    }
    if (match.scoreAway > TRAIN.refAway) { TRAIN.why = 'conceded'; trainRecord('GOAL'); return; }   // beaten
    const gk = TRAIN.keeper || controlled;
    /* he touched it, and it did not go in: that is a save, whoever picks it up after */
    if (gk && !ball.owner && ball.pos.y < 2.4 &&
        Math.hypot(ball.pos.x - gk.pos.x, ball.pos.z - gk.pos.z) < 1.3) TRAIN.touch = true;
    /* the engine's save state is not used here: it was already lit from the warm-up
       and it credited a save before the ball had even left the shooter's foot */
    if (!TRAIN.aimed) return;               // nothing counts until the ball is on its way
    if (ball.owner && ball.owner === gk) { TRAIN.why = 'held'; trainRecord('SAVED'); return; }       // he held it
    if (TRAIN.touch && (Math.abs(ball.pos.x) > HL + 0.6 || Math.abs(ball.pos.z) > HW + 0.6)) { TRAIN.why = 'parryOut'; trainRecord('SAVED'); return; }
    if (TRAIN.touch && ball.owner && ball.owner.team === 1) { TRAIN.why = 'parryHeld'; trainRecord('SAVED'); return; }
    /* the ball is nowhere near his goal: that is a miss by the shooter, not a save */
    if (ball.owner && ball.owner.team === -1 && TRAIN.t > 2.5) { TRAIN.why = 'shooterKept'; trainRecord('MISS'); return; }
    if (ball.owner && ball.owner.team === 1 && ball.owner !== gk && TRAIN.t > 4) { TRAIN.why = 'pickedUp'; trainRecord('MISS'); return; }
    if (TRAIN.t > 9) { TRAIN.why = 'timeout'; trainRecord('MISS'); return; }
    return;
  }
  if (TRAIN.kind === 'crossing') {
    /* the two men hold their box spots: the AI was walking them back to x 31.5,
       which is exactly the line the old box test used */
    if (TRAIN.mates && TRAIN.boxSpots) {
      TRAIN.mates.forEach((m, i) => {
        const sp = TRAIN.boxSpots[i];
        if (!sp) return;
        /* drill props, not footballers: hold them on their spot. The old nudge
           pushed them so hard they ended up at the other end of the pitch. */
        const d = Math.hypot(m.pos.x - sp.x, m.pos.z - sp.z);
        if (d > 2.5 && !m.air) { m.pos.set(sp.x, 0, sp.z); m.vel.set(0, 0, 0); }
      });
    }
    /* the ball has to reach a man in the box: his feet or his head, both count */
    const inBox = (q) => q && q.team === 1 && q !== controlled && q.pos.x > HL - 20;
    const boxMan = ball.owner && inBox(ball.owner);
    if (boxMan) { trainRecord('GOAL'); return; }
    if (!ball.owner && TRAIN.t > 0.6) TRAIN.kicked = true;
    if (ball.owner && ball.owner.team === -1) { trainRecord('MISS'); return; }
    if (Math.abs(ball.pos.x) > HL + 0.6 || Math.abs(ball.pos.z) > HW + 0.6) { trainRecord('MISS'); return; }
    /* the attempt clock stops the moment he strikes it: a cross needs its flight
       time inside the attempt, and the old fixed window cut good balls off in the air */
    if (TRAIN.kicked && !ball.owner && Math.hypot(ball.vel.x, ball.vel.z) > 3) TRAIN.air += dt;
    if (TRAIN.kicked && TRAIN.air > 6) { TRAIN.why = 'flightTimeout'; trainRecord('MISS'); return; }
    return;
  }
  if (TRAIN.kind === 'defending') {
    if (TRAIN.attacker && ball.owner === TRAIN.attacker) TRAIN.kicked = true;   // he had it
    if (ball.owner === controlled) { trainRecord('GOAL'); return; }        // GOAL here reads as WON
    /* the attacker no longer has it: a tackle that knocked it loose is a win, and a
       third man picking it up is the end of the attempt either way */
    if (TRAIN.attacker && TRAIN.kicked && ball.owner !== TRAIN.attacker) {
      if (!ball.owner || ball.owner === controlled || ball.owner.team === 1) { TRAIN.why = 'wonLoose'; trainRecord('GOAL'); return; }
      TRAIN.why = 'lostIt'; trainRecord('MISS'); return;
    }
    if (TRAIN.attacker && !ball.owner && Math.abs(ball.pos.x - TRAIN.attacker.pos.x) > 6) { TRAIN.why = 'loose'; trainRecord('GOAL'); return; }
    if (TRAIN.attacker && TRAIN.attacker.pos.x < -9) { trainRecord('MISS'); return; }
    if (TRAIN.t > 10) { trainRecord('MISS'); return; }
    return;
  }
  if (TRAIN.kind === 'dribbling') {
    /* past them with the ball still at his feet */
    if (ball.owner === controlled && controlled.pos.x > 12) { trainRecord('GOAL'); return; }
    if (ball.owner && ball.owner.team === -1) { trainRecord('MISS'); return; }
    if (TRAIN.t > 10) { trainRecord('MISS'); return; }
    return;
  }
  if (TRAIN.kind === 'passing') {
    const t = TRAIN.target;
    if (t && ball.owner === t) { trainRecord('GOAL'); return; }
    if (!ball.owner && TRAIN.t > 0.5) TRAIN.kicked = true;
    if (TRAIN.kicked && TRAIN.t > 5) { trainRecord('MISS'); return; }
    return;
  }
  if (match.scoreHome > TRAIN.refScore) { trainRecord('GOAL'); return; }
  const gk = players.find(p => p.team === -1 && p.role === 'GK');
  const held = ball.owner && ball.owner.role === 'GK';
  /* an opponent on the ball means the attempt is over: saved by the keeper or
     blocked by a defender */
  if (ball.owner && ball.owner.team === -1) { trainRecord(ball.owner.role === 'GK' ? 'SAVED' : 'BLOCKED'); return; }
  const out = Math.abs(ball.pos.x) > HL + 0.5 || Math.abs(ball.pos.z) > HW + 0.5;
  const still = !ball.owner && Math.hypot(ball.vel.x, ball.vel.z) < 1.2 && ball.pos.y < 0.5 && TRAIN.t > 2.5;
  if (held) { trainRecord('SAVED'); return; }
  if (out || still) { trainRecord('MISS'); return; }
  if (TRAIN.t > 9) { trainRecord('MISS'); return; }
}

/* this line used to read `var trainReady = false;` and it runs AFTER the `trainReady = true`
   up in the training screen build, so it reset the flag and stopTraining() always returned
   early. That is why a drill HUD could ride on top of a live match. */
var trainReady = true;
function stopTraining() {
  if (!trainReady) return;
  TRAIN.on = false;
  const hud = document.getElementById('tcnHud');
  if (hud) hud.classList.remove('show');
}

/* the eleven as shirts on a pitch, laid out by the formation the squad is set to.
   x runs own goal (-1) to opponent goal (+1), z across: so x becomes the vertical
   position on the panel and z the horizontal one. */
function shirtSVG(fill, edge) {
  return '<svg width="30" height="26" viewBox="0 0 30 26">'
    + '<path d="M10 1 L4 4 L1.5 9.5 L5.5 12 L5.5 25 L24.5 25 L24.5 12 L28.5 9.5 L26 4 L20 1 '
    + 'L17.5 3.4 Q15 5.6 12.5 3.4 Z" fill="' + fill + '" stroke="' + edge + '" stroke-width="1.1" stroke-linejoin="round"/>'
    + '</svg>';
}

function renderPitch(sq, slots) {
  const el = document.getElementById('tmPitch');
  if (!el) return;
  const kit = (typeof HOME_KIT !== 'undefined' && HOME_KIT) ? HOME_KIT : { shirt: 0x2f74ff };
  const fill = '#' + (kit.shirt >>> 0).toString(16).padStart(6, '0');
  const edge = 'rgba(255,255,255,.72)';
  const lines = '<div class="tp-half"></div><div class="tp-circle"></div>'
    + '<div class="tp-box" style="top:0;width:46%;height:16%;border-top:0"></div>'
    + '<div class="tp-box" style="bottom:0;width:46%;height:16%;border-bottom:0"></div>';
  const shirts = sq.lineup.map((n, i) => {
    const s = slots[i] || { role: 'MID', x: 0, z: 0, num: 0 };
    const prof = playerProfile(n, i, s.role);
    const left = 50 + s.z * 44;
    const top = 50 - s.x * 42;
    const short = n.split(' ').length > 1 ? n.split(' ').slice(-1)[0] : n;
    const nm = short.length > 9 ? short.slice(0, 9) : short;
    return '<div class="tm-shirt' + (sq.captain === i ? ' cap' : '') + '" data-shirt="' + i + '" style="left:' + left.toFixed(1) + '%;top:' + top.toFixed(1) + '%">'
      + '<span class="sh-ovr">' + prof.ovr + '</span>'
      + shirtSVG(fill, edge)
      + '<span class="sh-num">' + (s.num || i + 1) + '</span>'
      + '<span class="sh-name">' + nm + '</span>'
      + '<span class="sh-role">' + s.role + '</span>'
      + '</div>';
  }).join('');
  el.innerHTML = lines + shirts;
  /* tapping a shirt picks that starter, the same pick the list used to make, so a
     tap on the pitch then a tap on the bench still swaps them */
  el.querySelectorAll('[data-shirt]').forEach(b => b.onclick = () => {
    uiClick();
    const i = parseInt(b.dataset.shirt, 10);
    tmPick = (tmPick === i ? -1 : i);
    renderTeamMgmt();
    if (tmPick >= 0) toast(sq.lineup[i] + ' selected. Tap a sub to bring him on.');
  });
  const fn = document.getElementById('tmFormName');
  if (fn) fn.textContent = sq.form;
}

function renderTeamMgmt() {
  renderCoins();
  const sq = squadNow();
  const forms = $('tmForms'), xi = $('tmXI'), bench = $('tmBench');
  if (!forms || !xi) return;
  const slots = FORMATIONS[sq.form] || FORMATIONS['4-4-2'];
  forms.innerHTML = Object.keys(FORMATIONS).map(k =>
    '<span class="cp-chip' + (sq.form === k ? ' on' : '') + '" data-form="' + k + '">' + k + '</span>').join('');
  renderPitch(sq, slots);
  xi.innerHTML = sq.lineup.map((n, i) => {
    const s = slots[i] || { role: 'MID', num: 0 };
    return '<div class="tm-row' + (tmPick === i ? ' sel' : '') + '" data-starter="' + i + '"><b>' + s.num + '</b>' + n +
      '<i>' + s.role + '</i><span class="cap' + (sq.captain === i ? ' on' : '') + '" data-cap="' + i + '">C</span>' +
      '<span class="tm-info" data-info="' + i + '" title="Player card">i</span></div>';
  }).join('');
  const BROLE = ['MID', 'ATT', 'DEF', 'MID', 'DEF'];
  const roleOf = (n, i) => (APP.benchRoles && APP.benchRoles[n]) || BROLE[i % BROLE.length];
  bench.innerHTML = sq.bench.map((n, i) =>
    '<div class="tm-row" data-sub="' + i + '"><b>' + (12 + i) + '</b>' + n +
    '<i>' + roleOf(n, i) + '</i>' +
    '<span class="tm-info" data-info="b' + i + '" title="Player card">i</span></div>').join('');
  const hint = $('tmHint'), capNote = $('tmCapNote');
  if (hint) hint.textContent = tmPick >= 0
    ? 'Now tap a sub to bring him on for ' + sq.lineup[tmPick] + '.'
    : 'Tap a starter, then a sub, to swap them. Everything here applies from the next kick off.';
  if (capNote) capNote.textContent = 'Captain: ' + sq.lineup[sq.captain] + '. Tap the C on a starter to hand him the armband; he gets a small edge.';

  forms.querySelectorAll('[data-form]').forEach(el => el.onclick = () => {
    uiClick(); sq.form = el.dataset.form; tmPick = -1; saveApp(); renderTeamMgmt();
    toast('Shape: ' + sq.form);
  });
  xi.querySelectorAll('[data-cap]').forEach(el => el.onclick = (ev) => {
    ev.stopPropagation();
    uiClick(); sq.captain = parseInt(el.dataset.cap, 10); saveApp(); renderTeamMgmt();
    toast('Captain: ' + sq.lineup[sq.captain]);
  });
  xi.querySelectorAll('[data-info]').forEach(el => el.onclick = (ev) => {
    ev.stopPropagation();
    const i = parseInt(el.dataset.info, 10);
    const sl = slots[i] || { num: 0, role: 'MID' };
    uiClick(); openPlayerCard(sq.lineup[i], i, sl.num, sl.role);
  });
  bench.querySelectorAll('[data-info]').forEach(el => el.onclick = (ev) => {
    ev.stopPropagation();
    const j = parseInt(String(el.dataset.info).slice(1), 10);
    const BR = ['MID', 'ATT', 'DEF', 'MID', 'DEF'];      // the bench is a squad, not a pile of subs
    const role = (APP.benchRoles && APP.benchRoles[sq.bench[j]]) || BR[j % BR.length];
    uiClick(); openPlayerCard(sq.bench[j], 11 + j, 12 + j, role);
  });
  xi.querySelectorAll('[data-starter]').forEach(el => el.onclick = () => {
    uiClick(); const i = parseInt(el.dataset.starter, 10); tmPick = (tmPick === i ? -1 : i); renderTeamMgmt();
  });
  bench.querySelectorAll('[data-sub]').forEach(el => el.onclick = () => {
    uiClick(); const j = parseInt(el.dataset.sub, 10);
    if (tmPick < 0) { toast('Pick a starter first'); return; }
    const out = sq.lineup[tmPick], inn = sq.bench[j];
    sq.lineup[tmPick] = inn; sq.bench[j] = out;
    tmPick = -1; saveApp(); renderTeamMgmt();
    toast(inn + ' in for ' + out);
  });
}

function cpTrophyRecord(c) {
  const kind = c.kind === 'league' ? 'LEAGUE' : c.kind === 'cup' ? 'KNOCKOUT CUP' : 'TOURNAMENT';
  let detail = '';
  if (c.kind === 'league') {
    const row = cpTable(c.teamIds, c.fixtures).find(r => r.id === c.champion);
    if (row) detail = row.pts + ' points, ' + row.w + 'W ' + row.d + 'D ' + row.l + 'L';
  } else if (c.rounds && c.rounds.length) {
    const fin = c.rounds[c.rounds.length - 1].ties[0];
    if (fin && fin.hs != null && fin.h != null) {
      detail = 'final ' + cpName(fin.h) + ' ' + fin.hs + ' - ' + fin.as + ' ' + cpName(fin.a) + (fin.pen ? ' on pens' : '');
    }
  }
  return { comp: c.id, kind: kind, size: c.size, won: c.champion === c.me,
           champion: cpName(c.champion), me: cpName(c.me), detail: detail, when: Date.now() };
}

/* every finished tie in every saved competition, as a plain result row */
function cpResultsOf(c) {
  const out = [];
  if (c.fixtures) for (const f of c.fixtures) if (f.done && f.hs != null && f.h != null && f.a != null) out.push({ h: f.h, a: f.a, hs: f.hs, as: f.as });
  if (c.rounds) for (const r of c.rounds) for (const t of r.ties) if (t.done && t.hs != null && t.h != null && t.a != null) out.push({ h: t.h, a: t.a, hs: t.hs, as: t.as, pen: t.pen });
  return out;
}
function renderStats() {
  let played = 0, won = 0, drew = 0, lost = 0, gf = 0, ga = 0, comps = 0, best = null;
  for (const id in (APP.comps || {})) {
    const c = APP.comps[id];
    const rows = cpResultsOf(c);
    if (!rows.length) continue;
    comps++;
    for (const r of rows) {
      const side = r.h === c.me ? 'h' : (r.a === c.me ? 'a' : null);
      if (!side) continue;
      const mf = side === 'h' ? r.hs : r.as, ma = side === 'h' ? r.as : r.hs;
      played++; gf += mf; ga += ma;
      if (mf > ma) won++; else if (mf === ma) drew++; else lost++;
      const diff = mf - ma;
      if (!best || diff > best.diff) best = { diff: diff, mf: mf, ma: ma, opp: cpName(side === 'h' ? r.a : r.h) };
    }
  }
  const trophies = (APP.trophies || []).length;
  const set = (id, txt) => { const e = $(id); if (e) e.textContent = txt; };
  set('stPlayed', String(played));
  set('stNote', played ? 'Across ' + comps + ' competition' + (comps === 1 ? '' : 's') + ', counting only the ties you played.'
                      : 'No competition results yet. Start a cup or a league and every tie you play lands here.');
  const cards = [
    { k: 'RECORD', t: won + 'W ' + drew + 'D ' + lost + 'L', s: played ? Math.round((won / played) * 100) + '% of your matches won' : 'no matches yet' },
    { k: 'GOALS FOR', t: String(gf), s: played ? (gf / played).toFixed(1) + ' per match' : 'no goals yet' },
    { k: 'GOALS AGAINST', t: String(ga), s: played ? (ga / played).toFixed(1) + ' per match' : 'no goals yet' },
    { k: 'GOAL DIFFERENCE', t: (gf - ga > 0 ? '+' : '') + (gf - ga), s: played ? 'over ' + played + (played === 1 ? ' match' : ' matches') : 'nothing played' },
    { k: 'BIGGEST WIN', t: best && best.diff > 0 ? best.mf + '-' + best.ma : '-', s: best && best.diff > 0 ? 'against ' + best.opp : 'no win yet' },
    { k: 'TROPHIES', t: String(trophies), s: trophies === 1 ? 'one in the cabinet' : trophies + ' in the cabinet' }
  ];
  const grid = $('stGrid');
  if (grid) grid.innerHTML = cards.map(c =>
    '<div class="tr-card' + (c.k === 'TROPHIES' && trophies ? ' won' : '') + '"><div class="k">' + c.k + '</div>' +
    '<div class="t">' + c.t + '</div><div class="s">' + c.s + '</div></div>').join('');
}

/* every competition that has a winner gets a place in the cabinet, once */
function cpSyncTrophies() {
  APP.trophies = APP.trophies || [];
  let added = 0;
  for (const id in APP.comps) {
    const c = APP.comps[id];
    if (!c || c.champion == null) continue;
    if (APP.trophies.some(t => t.comp === id)) continue;
    APP.trophies.push(cpTrophyRecord(c));
    added++;
  }
  if (added) saveApp();
  return added;
}

function renderTrophy() {
  cpSyncTrophies();
  const list = (APP.trophies || []).slice().sort((a, b) => (b.won - a.won) || (b.when - a.when));
  const won = list.filter(t => t.won).length;
  const w = $('trWon'), note = $('trNote'), grid = $('trGrid');
  if (w) w.textContent = won;
  if (note) note.textContent = list.length
    ? won + ' won from ' + list.length + ' competition' + (list.length === 1 ? '' : 's') + ' finished. Every cup and league you win is kept here with the score of the final.'
    : 'No trophies yet. Win a cup or a league and it lands here, with the score of the final.';
  if (!grid) return;
  grid.innerHTML = list.length ? list.map(t =>
    '<div class="tr-card' + (t.won ? ' won' : '') + '"><div class="k">' + t.kind + ' \u00B7 ' + t.size + ' TEAMS</div>' +
    '<div class="t">' + t.champion + '</div>' +
    '<div class="s">' + (t.won ? 'Your club won it' : 'Your club did not win it') + (t.detail ? ' \u00B7 ' + t.detail : '') + '</div></div>'
  ).join('') : '<div class="tr-empty" style="grid-column:1/-1">Nothing in the cabinet yet. Play a knockout cup, a league or a tournament through to the end and the winner appears here with the score of the final.</div>';
}

/* =========================================================
   PHASE 3: extra time and the penalty shootout
   ========================================================= */
const ET_HALF = () => Math.max(30, Math.round(HALF_SECONDS / 3));    // 15 minutes of the compressed clock
const ET_TOTAL = () => HALF_SECONDS * 2 + ET_HALF() * 2;

const soPanelEl = document.getElementById('soPanel');

function soShow(on) {
  if (soPanelEl) soPanelEl.classList.toggle('show', !!on);
  document.body.classList.toggle('so-mode', !!on);   // the shootout owns the screen, not the touch pad
}

function soGoalX() { return (sideSwap || 1) * HL; }   // every kick is taken at the same goal

function soTaker(team) {
  const pool = players.filter(p => p.team === team && p.role !== 'GK' && !p.off);
  const att = pool.filter(p => p.role === 'ATT');
  const list = att.length ? att : pool;
  const so = match.so;
  const n = so ? so.kicks.filter(k => k.team === team).length : 0;
  return list[n % Math.max(1, list.length)] || pool[0] || null;
}
function soKeeper(team) {
  return players.find(p => p.team === -team && p.role === 'GK' && !p.off) || null;
}
function soTeamOvr(team) {
  const t = team === 1 ? teamHomeSel : teamAwaySel;
  return t && t.ovr ? t.ovr : 80;
}

/* one kick: the keeper commits to a side, the taker's placement and power decide the rest.
   aimZ runs -1 (his left) to +1 (his right), power 0 .. 1 from the length of the swipe. */
function soResolve(kickTeam, aimZ, power) {
  const tk = match.so.taker;
  const roleBonus = tk && tk.role === 'ATT' ? 0.045 : tk && tk.role === 'MID' ? 0 : -0.05;
  const ovr = soTeamOvr(kickTeam), gkOvr = soTeamOvr(-kickTeam);
  let p = 0.80 + roleBonus + (ovr - 80) * 0.006 - (gkOvr - 80) * 0.005;
  aimZ = Math.max(-1, Math.min(1, aimZ || 0));
  power = Math.max(0.12, Math.min(1, power == null ? 0.6 : power));
  const aim = Math.abs(aimZ) < 0.34 ? 'center' : (aimZ < 0 ? 'left' : 'right');
  const place = Math.abs(aimZ);
  const r = Math.random();
  const dive = r < 0.44 ? 'left' : r < 0.88 ? 'right' : 'center';
  if (dive === aim) p -= aim === 'center' ? 0.14 : 0.31;
  else if (aim !== 'center') p += 0.02;
  if (aim === 'center' && dive !== 'center') p -= 0.04;
  p += place * 0.06;                                // tighter to the post, harder to reach
  if (power < 0.45) p -= (0.45 - power) * 0.45;     // a soft kick is a save
  else if (power > 0.78) p += (power - 0.78) * 0.35;
  p = Math.max(0.25, Math.min(0.94, p));
  /* a full-blooded strike into a corner can fly: over the bar or wide of the post */
  const wild = Math.max(0, power - 0.84) * 2.4 + Math.max(0, place - 0.78) * power * 1.2;
  let kind;
  if (Math.random() < wild) kind = 'miss';
  else kind = Math.random() < p ? 'goal' : (dive === aim ? 'save' : 'miss');
  return { scored: kind === 'goal', dive: dive, aim: aim, aimZ: aimZ, power: power, kind: kind,
           wild: kind === 'miss' ? (Math.random() < 0.45 ? 'high' : 'wide') : null, p: Math.round(p * 100) };
}

function soPlace(kickTeam) {
  const so = match.so; if (!so) return;
  const gx = soGoalX(), dir = Math.sign(gx);
  const spotX = gx - dir * 11;
  restart = null; penalty = null; freeKick = null; swipeKick = null;
  showAimCue(false);
  ball.owner = null; ball.vel.set(0, 0, 0);
  ball.pos.set(spotX, BALL_R, 0);
  ball.cooldown = 6;
  ball.lastKicker = null;
  ballMesh.position.copy(ball.pos);
  const tk = soTaker(kickTeam);
  so.taker = tk;
  if (tk) { tk.place(spotX - dir * 1.7, 0.25); tk.facing.set(dir, 0, 0); tk.kickT = 0; tk.dive = 0; }
  const gk = soKeeper(kickTeam);
  so.keeper = gk;
  if (gk) { gk.place(gx + dir * 0.7, 0); gk.facing.set(-dir, 0, 0); gk.dive = 0; gk.vel.set(0, 0, 0); }
  let i = 0;
  for (const p of players) {
    if (p === tk || p === gk || p.off) continue;
    p.place(0, (i - 5) * 1.5);
    p.facing.set(dir, 0, 0);
    p.vel.set(0, 0, 0);
    i++;
  }
  if (tk) setControlled(tk);
}

function soLaunch(res) {
  const so = match.so;
  const gx = soGoalX(), dir = Math.sign(gx);
  const zSign = res.aim === 'left' ? -1 : res.aim === 'right' ? 1 : 0;
  const aimZ = res.aimZ || 0, power = res.power == null ? 0.6 : res.power;
  const zEdge = GOAL_W / 2 - 0.35;
  let tz = Math.max(-zEdge, Math.min(zEdge, aimZ * zEdge));
  let tx, ty;
  if (res.kind === 'goal') { tx = gx + dir * 1.1; ty = 0.42 + power * 1.0; }
  else if (res.kind === 'save') { tx = gx + dir * 0.55; ty = 0.55 + power * 0.7; }
  else if (res.wild === 'high') { tx = gx + dir * 0.85; ty = GOAL_H + 0.9; }
  else { tx = gx + dir * 1.3; ty = 0.9; tz = (aimZ < 0 ? -1 : 1) * (GOAL_W / 2 + 1.5); }
  so.anim = { from: ball.pos.clone(), to: new THREE.Vector3(tx, ty, tz), t: 0, dur: 0.62, res: res, zSign: zSign };
  so.stage = 'fly';
  if (so.taker) so.taker.kickT = 0.25;
  if (so.keeper && zSign) { so.keeper.dive = 0.9; so.keeper.diveDir = zSign; }
  sfx.kick(11);
}

function soBanner(res) {
  if (res.kind === 'goal') {
    const so = match.so;
    const hh = so.h + (so.turn === 1 ? 1 : 0), aa = so.a + (so.turn === -1 ? 1 : 0);
    showBanner('GOAL', 'penalties ' + hh + ' - ' + aa);
    sfx.goal();
  }
  else if (res.kind === 'save') { showBanner('SAVED', 'the keeper guessed right'); sfx.whistle(); }
  else { showBanner('MISSED', 'wide of the post'); sfx.whistle(); }
}

function soKick(team, aimZ, power) {
  const so = match.so; if (!so) return;
  so.turn = team;
  const res = soResolve(team, aimZ, power);
  so.pending = res;
  soLaunch(res);
  soAimShow(false);
  if (soMsgEl) soMsgEl.textContent = 'PENALTY TAKEN';
}

function soWinner() {
  const so = match.so;
  const hR = Math.max(0, 5 - so.hTaken), aR = Math.max(0, 5 - so.aTaken);
  if (so.hTaken < 5 || so.aTaken < 5) {
    if (so.h > so.a + aR) return 1;
    if (so.a > so.h + hR) return -1;
  }
  if (so.hTaken >= 5 && so.hTaken === so.aTaken && so.h !== so.a) return so.h > so.a ? 1 : -1;
  return 0;
}

function soAfterKick() {
  const so = match.so; if (!so) return;
  const res = so.pending; if (!res) return;
  const team = so.turn;
  so.kicks.push({ team: team, aim: res.aim, dive: res.dive, scored: res.scored });
  if (team === 1) { so.hTaken++; if (res.scored) so.h++; } else { so.aTaken++; if (res.scored) so.a++; }
  so.pending = null;
  soRender();
  const w = soWinner();
  if (w) {
    so.stage = 'done';
    match.soWinner = w;
    soShow(false);
    doFullTime();
    return;
  }
  so.turn = team === 1 ? -1 : 1;
  so.stage = 'aim';
  so.t = team === 1 ? 1.5 : 0.9;
  soPlace(so.turn);
  soRender();
  soAimShow(so.turn === 1);
  if (soMsgEl) soMsgEl.textContent = so.turn === 1 ? 'SWIPE UP TO SHOOT' : 'OPPONENT TO KICK';
}

function updateShootout(dt) {
  const so = match.so; if (!so) return;
  if (so.stage === 'aim') {
    so.t -= dt;
    if (so.turn === -1 && so.t <= 0) {
      const r = Math.random();
      const az = r < 0.42 ? -(0.45 + Math.random() * 0.4) : r < 0.84 ? (0.45 + Math.random() * 0.4) : (Math.random() * 0.4 - 0.2);
      soKick(-1, az, 0.55 + Math.random() * 0.4);
    } else if (so.turn === 1 && so.t <= -12) {
      soKick(1, 0, 0.55);       // he never picked: take it anyway so the shootout cannot stall
    }
  } else if (so.stage === 'fly') {
    const a = so.anim; a.t += dt;
    const k = Math.min(1, a.t / a.dur);
    ball.pos.lerpVectors(a.from, a.to, k);
    ball.pos.y = a.from.y + (a.to.y - a.from.y) * k + Math.sin(k * Math.PI) * 0.28;
    ballMesh.position.copy(ball.pos);
    const gk = so.keeper;
    if (gk && a.zSign) {
      const gx = soGoalX(), dir = Math.sign(gx);
      const reach = Math.min(1, k * 1.6) * (a.res.kind === 'save' ? 1.7 : 2.3);
      gk.place(gx + dir * 0.6, a.zSign * reach);
    }
    if (k >= 1) { so.stage = 'hold'; so.t = 1.0; soBanner(a.res); }
  } else if (so.stage === 'hold') {
    so.t -= dt;
    if (so.t <= 0) soAfterKick();
  }
}

function startShootout() {
  match.phase = 'shootout';
  match.so = { kicks: [], h: 0, a: 0, hTaken: 0, aTaken: 0, turn: 1, t: 1.6, stage: 'aim', pending: null, anim: null, taker: null, keeper: null };
  soPlace(1);
  soRender();
  soShow(true);
  soAimShow(true);
  if (soMsgEl) soMsgEl.textContent = 'SWIPE UP TO SHOOT';
  showBanner('PENALTY SHOOTOUT', 'five kicks each');
  sfx.whistle();
}

function startExtraTime() {
  match.et = 1; match.half = 3;
  match.phase = 'kickoff';
  match.restartTimer = 1.9;
  resetPositions(1);
  match.started = true;
  showBanner('EXTRA TIME', 'two periods of 15 minutes');
  sfx.whistle();
}

function startEtBreak() {
  match.et = 2; match.half = 4;
  match.phase = 'kickoff';
  match.restartTimer = 1.9;
  resetPositions(-1);
  match.started = true;
  showBanner('EXTRA TIME', 'second period');
  sfx.whistle();
}

function doFullTime() {
  say('full', true);
  const coinsWon = awardCoins();
  match.phase = 'fulltime';
  const label = match.soWinner ? 'PENALTIES' : (match.et ? 'AFTER EXTRA TIME' : 'FULL TIME');
  fillMatchCard('full', label, clockText());
  const fs = document.getElementById('fullStats');
  if (fs) fs.innerHTML = statsHtml();
  const fa = document.getElementById('fullAn');
  if (fa) fa.innerHTML = anHtml(true);
  const so = match.so;
  const d = match.scoreHome - match.scoreAway;
  let line;
  if (match.soWinner && so) {
    line = teamName(match.soWinner) + ' win ' + Math.max(so.h, so.a) + '-' + Math.min(so.h, so.a) + ' on penalties.';
  } else {
    line = d === 0 ? 'A draw.' : (d > 0 ? teamName(1) + ' win.' : teamName(-1) + ' win.');
  }
  const fl = document.getElementById('fullLine');
  if (fl) fl.textContent = line + (coinsWon > 0 ? '  +' + coinsWon + ' coins' : '');
  document.getElementById('ovFull').classList.add('show');
  const bh = document.getElementById('btnHighlights');
  if (bh) bh.style.display = match.clips.length ? '' : 'none';
  soShow(false);
  compOnFullTime(match.scoreHome, match.scoreAway, match.soWinner);
  sfx.whistle(true);
}

/* ---------------- shootout panel ---------------- */
const soMsgEl = document.getElementById('soMsg');
const soBarsEl = document.getElementById('soBars');

function soAimShow(on) {
  if (soBarsEl) soBarsEl.style.display = on ? 'flex' : 'none';
}

/* the panel meters: power fills left to right, the tick is where in the goal it is going */
function soMeter(power, aim) {
  const f = document.getElementById('soPowerFill'), t = document.getElementById('soAimTick');
  if (f) f.style.width = Math.round(Math.max(0, Math.min(1, power)) * 100) + '%';
  if (t) t.style.left = (50 + Math.max(-1, Math.min(1, aim)) * 46).toFixed(1) + '%';
}

function soDots(list, taken) {
  const n = Math.max(5, taken);
  let out = '';
  for (let i = 0; i < n; i++) {
    const k = list[i];
    out += '<i class="' + (k ? (k.scored ? 'in' : 'out') : 'idle') + '">' + (k ? (k.scored ? '\u25CF' : '\u00D7') : '\u00B7') + '</i>';
  }
  return out;
}

function soRender() {
  const so = match.so; if (!so) return;
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  set('soNameH', teamHomeSel.name);
  set('soNameA', teamAwaySel.name);
  set('soTally', so.h + ' - ' + so.a);
  const dh = document.getElementById('soDotsH'), da = document.getElementById('soDotsA');
  if (dh) dh.innerHTML = soDots(so.kicks.filter(k => k.team === 1), so.hTaken);
  if (da) da.innerHTML = soDots(so.kicks.filter(k => k.team === -1), so.aTaken);
}

/* the kick itself: drag up for power, drag across to place it. A mouse drag and a finger
   swipe are the same pointer events, so it plays the same on the phone and the desktop. */
let soSwipe = null;
let soKeyAim = 0;

function soCanSwipe() {
  const so = match.so;
  return !!(so && match.phase === 'shootout' && so.stage === 'aim' && so.turn === 1);
}

(function bindSoSwipe() {
  const cv = renderer.domElement;
  const read = (x, y) => {
    if (!soSwipe) return;
    soSwipe.power = THREE.MathUtils.clamp((soSwipe.y0 - y - 16) / 150, 0, 1);
    soSwipe.aim = THREE.MathUtils.clamp((x - soSwipe.x0) / 130, -1, 1);
    soMeter(soSwipe.power, soSwipe.aim);
  };
  cv.addEventListener('pointerdown', (e) => {
    if (!soCanSwipe()) return;
    soSwipe = { x0: e.clientX, y0: e.clientY, aim: 0, power: 0 };
    soMeter(0, 0);
  });
  cv.addEventListener('pointermove', (e) => { if (soSwipe) read(e.clientX, e.clientY); });
  cv.addEventListener('pointerup', (e) => {
    if (!soSwipe) return;
    read(e.clientX, e.clientY);
    const dy = soSwipe.y0 - e.clientY, aim = soSwipe.aim, power = soSwipe.power;
    soSwipe = null;
    soMeter(0, 0);
    if (dy < 22) return;                      // it has to be an upward drag to be a kick
    soKick(1, aim, Math.max(0.25, power));
  });
  cv.addEventListener('pointercancel', () => { soSwipe = null; soMeter(0, 0); });
})();

/* desktop fallback without a drag: A / D place it, K or SPACE strikes */
window.addEventListener('keydown', (e) => {
  if (!soCanSwipe()) return;
  const k = (e.key || '').toLowerCase();
  if (k === 'a' || k === 'arrowleft') { soKeyAim = Math.max(-1, soKeyAim - 0.34); soMeter(0.65, soKeyAim); }
  else if (k === 'd' || k === 'arrowright') { soKeyAim = Math.min(1, soKeyAim + 0.34); soMeter(0.65, soKeyAim); }
  else if (k === 'k' || k === ' ') { const a = soKeyAim; soKeyAim = 0; soMeter(0, 0); soKick(1, a, 0.65); }
});

if (soPanelEl) soPanelEl.classList.remove('show');
