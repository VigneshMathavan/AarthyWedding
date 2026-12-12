/* The opening, drawn in real 3D with Three.js: the invitation letter.
   A tall ivory envelope with gold-foil trim and a gold-foil lining, closed with a red wax seal.
   On open, the flap lifts (the seal rides on it, whole), the card slides up out of the pocket, the envelope falls
   away below, and the camera rises with the card until it covers the page's invitation card pixel for pixel,
   so the page takes over with no visible cut.

   This file announces itself (window event "opening3d") when the scene is ready. If WebGL is missing or anything
   fails, it announces null and script.js simply fades to the card. */

import * as THREE from 'three';
import { RoomEnvironment } from './assets/vendor/RoomEnvironment.js';

const announce = api => {
  window.__opening3d = api;
  window.dispatchEvent(new CustomEvent('opening3d', { detail: api }));
};

const COLOR = { emerald: '#0e3b37', paper: '#fffdf8', line: '#e4d7bd', cream: '#e6d6b4', foil: '#b8913f' };
const easeOut = t => 1 - Math.pow(1 - t, 3);
const easeInOut = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = v => Math.min(1, Math.max(0, v));
const seg = (t, a, b) => clamp01((t - a) / (b - a));
const lerp = (a, b, t) => a + (b - a) * t;
const OPEN_LEN = 4.8; // seconds from tap to landing

start().catch(err => {
  console.warn('3D opening unavailable, using the flat opening:', err);
  announce(null);
});

async function start() {
  const canvas = document.getElementById('stage');
  const splash = document.getElementById('splash');
  const portal = document.getElementById('portal');
  if (!canvas || !splash || !portal) return announce(null);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return announce(null);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  // transparent: the page's own lit velvet shows behind the letter, so the hand-off to the page has no colour jump
  renderer.setClearColor(0x000000, 0);

  const [, mono, templeImg] = await Promise.all([fontsReady(), loadImage((window.WEDDING || {}).monogram), loadImage('assets/temple.png')]);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  const anis = renderer.capabilities.getMaxAnisotropy();

  /* ───────── Measurements (scene units) ───────── */
  const cardAspect = (portal.offsetWidth / portal.offsetHeight) || 0.6;
  const CW = 1.9, CH = CW / cardAspect;     // the card has the page card's exact proportions
  // a classic invitation envelope, only a little taller than it is wide; the tall card sits inside it a size
  // smaller and grows to full size as it comes out towards the camera
  const EW = CW + .5, EH = EW * 1.12;
  const CARD_S0 = Math.min((EH - .22) / CH, (EW - .24) / CW);
  const FD = EW * .42;                      // flap depth
  const VD = FD - .16;                      // the pocket's V cut, always hidden under the closed flap

  /* ───────── Materials ───────── */
  const goldFoil = new THREE.MeshPhysicalMaterial({ color: '#d2a75b', metalness: 1, roughness: .3, clearcoat: .4, clearcoatRoughness: .2, side: THREE.DoubleSide });
  // the pocket's face: colour, a roughness/metal map (so the gold foil is real metal in the light) and a raised emboss
  const face = drawPaper();
  const pocketMap = (c, srgb) => tex(c, [1 / EW, 1 / EH], [.5, 0], srgb);
  const faceRM = pocketMap(face.rm, false);
  const paper = new THREE.MeshPhysicalMaterial({
    map: pocketMap(face.color, true), roughnessMap: faceRM, metalnessMap: faceRM, roughness: 1, metalness: 1,
    bumpMap: pocketMap(face.bump, false), bumpScale: .6,
    sheen: .35, sheenColor: new THREE.Color('#fff3d6'), sheenRoughness: .6
  });

  /* ───────── The envelope ───────── */
  const pack = new THREE.Group();          // envelope + card: rises into frame on arrival
  const env = new THREE.Group();           // envelope only: falls away when the card comes out
  pack.add(env); scene.add(pack);

  // inside of the back panel: gold-foil lining, seen when the flap lifts
  // a soft shadow under the envelope so it lifts off the emerald
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(EW * 1.6, EH * 1.35),
    new THREE.MeshBasicMaterial({ map: tex(radial(256, 'rgba(2,14,13,1)', 'rgba(2,14,13,0)')), transparent: true, opacity: .5, depthWrite: false, toneMapped: false }));
  shadow.position.set(.08, EH / 2 - .18, -.35);
  env.add(shadow);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(EW, EH), goldFoil);
  back.position.set(0, EH / 2, 0);
  const backPaper = new THREE.Mesh(new THREE.PlaneGeometry(EW, EH), new THREE.MeshPhysicalMaterial({ color: COLOR.cream, roughness: .8, side: THREE.BackSide }));
  backPaper.position.copy(back.position).add(new THREE.Vector3(0, 0, -.002));
  env.add(back, backPaper);

  // front pocket, with the V cut at the top
  const pocketShape = new THREE.Shape();
  pocketShape.moveTo(-EW / 2, 0); pocketShape.lineTo(EW / 2, 0); pocketShape.lineTo(EW / 2, EH);
  pocketShape.lineTo(0, EH - VD); pocketShape.lineTo(-EW / 2, EH); pocketShape.lineTo(-EW / 2, 0);
  const pocket = new THREE.Mesh(new THREE.ShapeGeometry(pocketShape), paper);
  pocket.position.z = .03;
  env.add(pocket);

  // flap: hinged at the top edge, cream outside and gold-foil lining inside
  const flapShape = new THREE.Shape();
  flapShape.moveTo(-EW / 2, 0); flapShape.lineTo(EW / 2, 0);
  flapShape.lineTo(.09, -FD + .07); flapShape.quadraticCurveTo(0, -FD - .01, -.09, -FD + .07);
  flapShape.lineTo(-EW / 2, 0);
  const flapGeo = new THREE.ShapeGeometry(flapShape, 12);
  const flapTex = tex(drawFlap(), [1 / EW, 1 / FD], [.5, 1]);
  const flapFront = new THREE.Mesh(flapGeo, new THREE.MeshPhysicalMaterial({ map: flapTex, roughness: .78, sheen: .35, sheenColor: new THREE.Color('#fff3d6'), sheenRoughness: .6 }));
  const flapLining = new THREE.Mesh(flapGeo, new THREE.MeshPhysicalMaterial({ color: '#d2a75b', metalness: 1, roughness: .3, clearcoat: .4, side: THREE.BackSide }));
  const flap = new THREE.Group();
  flap.position.set(0, EH, .045);           // lies flat over the pocket when closed
  const FLAP_CLOSED = 0;
  flap.rotation.x = FLAP_CLOSED;
  // once the flap has folded back past upright it is drawn first and stops hiding things,
  // so the rising card always passes in front of it
  const flapMats = [flapFront.material, flapLining.material];
  flap.add(flapFront, flapLining);
  env.add(flap);

  // the wax seal, on the flap's tip: it lifts with the flap and stays whole
  const sealTop = drawSeal(mono);
  const wax = new THREE.MeshPhysicalMaterial({ color: '#a8322d', roughness: .42, clearcoat: .7, clearcoatRoughness: .25 });
  const waxFace = new THREE.MeshPhysicalMaterial({
    map: tex(sealTop.color), bumpMap: tex(sealTop.bump, null, null, false), bumpScale: 6,
    roughness: .38, clearcoat: .75, clearcoatRoughness: .22
  });
  const seal = new THREE.Mesh(new THREE.CylinderGeometry(.25, .265, .055, 72), [wax, waxFace, wax]);
  seal.rotation.x = Math.PI / 2;
  seal.position.set(0, -FD + .3, .03);
  flap.add(seal);

  /* ───────── The card (the letter) ───────── */
  const cardShape = new THREE.Shape();
  {
    const r = CW / 2, br = .02, x0 = -CW / 2, x1 = CW / 2, cy = CH - r;
    cardShape.moveTo(x0, br); cardShape.lineTo(x0, cy); cardShape.absarc(0, cy, r, Math.PI, 0, true);
    cardShape.lineTo(x1, br); cardShape.quadraticCurveTo(x1, 0, x1 - br, 0);
    cardShape.lineTo(x0 + br, 0); cardShape.quadraticCurveTo(x0, 0, x0, br);
  }
  const cardGeo = new THREE.ShapeGeometry(cardShape, 64);
  const cardTex = tex(drawCard(portal.offsetWidth, portal.offsetHeight), [1 / CW, 1 / CH], [.5, 0]);
  const card = new THREE.Group();
  const cardLit = new THREE.Mesh(cardGeo, new THREE.MeshStandardMaterial({ map: cardTex, roughness: .85 }));
  // an unlit copy fades in as the camera lands, so the card ends on the page card's exact paper colour
  const cardFlat = new THREE.Mesh(cardGeo, new THREE.MeshBasicMaterial({ map: cardTex, toneMapped: false, transparent: true, opacity: 0, depthWrite: false }));
  cardFlat.position.z = .001;
  card.add(cardLit, cardFlat);
  const CARD_Y0 = .07, CARD_Z0 = .015;
  card.position.set(0, CARD_Y0, CARD_Z0);
  card.scale.setScalar(CARD_S0);
  pack.add(card);

  /* ───────── Gold dust lifted by the card as it comes out ───────── */
  const N = 140, dustPos = new Float32Array(N * 3), dustVel = new Float32Array(N * 3), dustHome = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    dustHome.set([(Math.random() - .5) * EW, EH - .3 + Math.random() * .5, .05 + Math.random() * .3], i * 3);
    dustVel.set([(Math.random() - .5) * .35, .25 + Math.random() * .6, .1 + Math.random() * .5], i * 3);
  }
  dustPos.set(dustHome);
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    size: .04, map: tex(radial(64, 'rgba(255,236,190,1)', 'rgba(255,236,190,0)')),
    color: '#f6dca6', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
  }));
  pack.add(dust);

  /* ───────── Light ───────── */
  scene.add(new THREE.HemisphereLight('#fff1d6', '#06201e', .55));
  const key = new THREE.DirectionalLight('#ffe6bf', 0); key.position.set(-3, 5, 6); scene.add(key);
  const rim = new THREE.DirectionalLight('#cfe9df', 0); rim.position.set(4, 3, -3); scene.add(rim);
  const sweep = new THREE.PointLight('#fff2d8', 0, 0, 2); scene.add(sweep);   // one pass across the seal and foil
  const KEY = 1.9, RIM = .9;

  /* ───────── Camera ───────── */
  const camera = new THREE.PerspectiveCamera(36, 1, .05, 80);
  const tanHalf = () => Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const lookAt = new THREE.Vector3(0, EH / 2 + .15, 0);
  const rest = new THREE.Vector3(), from = new THREE.Vector3();
  function layout() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    // the envelope takes a little over half the screen height, clear of the names above
    const d = Math.max(EH / .56 / (2 * tanHalf()), (EW + .4) / .9 / (2 * tanHalf() * camera.aspect));
    rest.set(0, lookAt.y, d);
    from.set(-1.2, lookAt.y + .8, d * 1.5);
  }
  layout();

  /* ───────── Pointer: the scene leans with the guest's hand (only while it moves) ───────── */
  const lean = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', e => {
    lean.tx = (e.clientX / innerWidth - .5) * 2;
    lean.ty = (e.clientY / innerHeight - .5) * 2;
    kick();
  }, { passive: true });
  addEventListener('resize', () => { if (mode !== 'open') { layout(); kick(); } });

  /* ───────── Timeline ───────── */
  let mode = 'arrive', t0 = performance.now(), running = false, last = t0, task = null;

  function frameLoop(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    let more = false;

    if (mode === 'arrive' || mode === 'idle') {
      const t = (now - t0) / 1000;
      const a = easeOut(seg(t, 0, 3));
      pack.position.y = lerp(-1.4, 0, a);
      pack.rotation.x = lerp(-.45, 0, a);
      key.intensity = KEY * easeOut(seg(t, .2, 2));
      rim.intensity = RIM * easeOut(seg(t, .4, 2.2));
      const s = seg(t, 1.6, 3.6);
      sweep.position.set(lerp(-3, 3, easeInOut(s)), EH * .62, 1.8);
      sweep.intensity = 16 * Math.sin(Math.PI * s);
      lean.x += (lean.tx - lean.x) * Math.min(1, dt * 4);
      lean.y += (lean.ty - lean.y) * Math.min(1, dt * 4);
      camera.position.lerpVectors(from, rest, a);
      camera.position.x += lean.x * .3 * a;
      camera.position.y += -lean.y * .18 * a;
      camera.lookAt(lookAt);
      if (t < 3.7) more = true;
      else { mode = 'idle'; more = Math.abs(lean.tx - lean.x) + Math.abs(lean.ty - lean.y) > .002; }
    }

    if (mode === 'open') {
      const o = task, u = (now - o.start) / 1000;
      pack.position.y = lerp(o.py0, 0, seg(u, 0, .5));
      pack.rotation.x = lerp(o.pr0, 0, seg(u, 0, .5));
      key.intensity = lerp(o.k0, KEY, seg(u, 0, .6));
      rim.intensity = lerp(o.r0, RIM, seg(u, 0, .6));
      sweep.intensity = 0;
      // 1. the flap lifts and folds back, showing its gold lining
      flap.rotation.x = lerp(FLAP_CLOSED, THREE.MathUtils.degToRad(-188), easeInOut(seg(u, .1, 1.2)));
      const folded = flap.rotation.x < -Math.PI / 2;
      if (folded !== o.folded) {
        o.folded = folded;
        flapMats.forEach(m => { m.depthWrite = !folded; });
        [flapFront, flapLining].forEach(m => { m.renderOrder = folded ? -1 : 0; });
        seal.visible = !folded;   // it now faces away, behind the lining
      }
      shadow.material.opacity = .5 * (1 - seg(u, 2.4, 3.6));
      // 2. the card slides halfway out, 3. then all the way, coming forward as the envelope falls away
      const e1 = easeInOut(seg(u, 1, 2.6)), e2 = easeInOut(seg(u, 2.4, OPEN_LEN));
      card.position.y = CARD_Y0 + (o.yMid - CARD_Y0) * e1 + (o.yEnd - o.yMid) * e2;
      card.position.z = lerp(CARD_Z0, o.zEnd, e2);
      card.scale.setScalar(lerp(CARD_S0, 1, easeInOut(seg(u, 1.6, OPEN_LEN - 1.1))));
      env.position.y = -(EH + 3) * Math.pow(e2, 1.4);
      env.position.z = -1.4 * e2;
      env.rotation.x = .3 * e2;
      cardFlat.material.opacity = seg(u, OPEN_LEN - 1.1, OPEN_LEN - .15);
      // dust rises off the card as it leaves the pocket
      dust.material.opacity = .8 * seg(u, 1.1, 1.6) * (1 - seg(u, 2.8, 3.8));
      if (u > 1.1) { for (let i = 0; i < N * 3; i++) dustPos[i] += dustVel[i] * dt; dustGeo.attributes.position.needsUpdate = true; }
      // the camera rises with the card and settles square on it
      const c = easeInOut(seg(u, 1.4, OPEN_LEN));
      camera.position.lerpVectors(o.cam0, o.camEnd, c);
      o.look.lerpVectors(o.look0, o.look1, c);
      camera.lookAt(o.look);
      if (u >= OPEN_LEN) { mode = 'done'; o.resolve(); }
      else more = true;
    }

    renderer.render(scene, camera);
    if (more) requestAnimationFrame(frameLoop); else running = false;
  }
  function kick() {
    if (running || mode === 'done') return;
    running = true; last = performance.now();
    requestAnimationFrame(frameLoop);
  }

  splash.classList.add('lit');
  kick();

  announce({
    // rect: where the page's card sits on screen, in CSS pixels
    open(rect) {
      if (mode === 'open' || mode === 'done') return Promise.resolve();
      return new Promise(resolve => {
        const w = canvas.clientWidth, h = canvas.clientHeight;
        const yEnd = CARD_Y0 + CH * 1.18, zEnd = .9;
        const dist = CH * h / (rect.h * 2 * tanHalf());
        const perPx = (2 * dist * tanHalf()) / h;
        const cardCenterY = yEnd + CH / 2;
        const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
        const camEnd = new THREE.Vector3(-(cx - w / 2) * perPx, cardCenterY + (cy - h / 2) * perPx, zEnd + dist);
        dustPos.set(dustHome);
        task = {
          start: performance.now(), resolve, yMid: CARD_Y0 + EH * .62, yEnd, zEnd,
          py0: pack.position.y, pr0: pack.rotation.x, k0: key.intensity, r0: rim.intensity,
          cam0: camera.position.clone(), camEnd,
          look0: lookAt.clone(), look1: new THREE.Vector3(camEnd.x, camEnd.y, zEnd), look: new THREE.Vector3()
        };
        mode = 'open';
        kick();
      });
    },
    skip() {
      if (mode !== 'open') return;
      task.start = performance.now() - OPEN_LEN * 1000;   // jump to the landing frame
      kick();
    },
    dispose() {
      mode = 'done';
      scene.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        const m = o.material; (Array.isArray(m) ? m : m ? [m] : []).forEach(x => { x.map?.dispose(); x.bumpMap?.dispose(); x.dispose(); });
      });
      pmrem.dispose(); renderer.dispose(); renderer.forceContextLoss();
    }
  });

  /* ───────── Drawn textures ───────── */

  function tex(canvasEl, repeat, offset, srgb = true) {
    const t = new THREE.CanvasTexture(canvasEl);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = anis;
    if (repeat) t.repeat.set(...repeat);
    if (offset) t.offset.set(...offset);
    return t;
  }

  // The pocket: cream paper with fine gold-foil rules, and the couple's temple below the flap.
  // Drawn three times from one recipe: colour, roughness (G) + metalness (B), and emboss height.
  function drawPaper() {
    const k = 400, w = Math.round(EW * k), h = Math.round(EH * k);
    const X = x => (x + EW / 2) * k, Y = y => (EH - y) * k;
    const PAL = {
      color: { paper: COLOR.cream, foil: '#d2a75b' },
      rm:    { paper: 'rgb(0,199,0)', foil: 'rgb(0,72,255)' },
      bump:  { paper: '#000', foil: '#fff' }
    };
    const make = mode => {
      const p = PAL[mode];
      const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
      const g = c.getContext('2d');
      g.fillStyle = p.paper; g.fillRect(0, 0, w, h);
      g.strokeStyle = p.foil; g.lineJoin = 'round'; g.lineCap = 'round';
      g.lineWidth = 5; g.beginPath(); g.moveTo(X(-EW / 2), Y(EH - .012)); g.lineTo(X(0), Y(EH - VD - .012)); g.lineTo(X(EW / 2), Y(EH - .012)); g.stroke();
      g.lineWidth = 2; g.strokeRect(.07 * k, .07 * k, w - .14 * k, h - .14 * k);
      temple(g, p.foil);
      return c;
    };
    return { color: make('color'), rm: make('rm'), bump: make('bump') };

    // The couple's temple sketch (gopuram, mandapam and kodimaram), stamped in gold foil below the flap.
    // It is real metal in the 3D light and pressed slightly into the paper, like foil-stamped stationery.
    function temple(g, foil) {
      if (!templeImg) return;
      // as large as the space between the inner rule and the seal allows, centred in it
      const lo = .12, hi = EH - FD - .02, maxW = EW - .2, maxH = hi - lo;
      const ar = templeImg.naturalWidth / templeImg.naturalHeight;
      let tw = maxW, th = tw / ar;
      if (th > maxH) { th = maxH; tw = th * ar; }
      const bottom = lo + (maxH - th) * .42;
      const pw = Math.round(tw * k), ph = Math.round(th * k);
      const t = Object.assign(document.createElement('canvas'), { width: pw, height: ph });
      const tg = t.getContext('2d');
      tg.drawImage(templeImg, 0, 0, pw, ph);
      tg.globalCompositeOperation = 'source-in';      // keep the drawing's lines, in the foil colour
      tg.fillStyle = foil; tg.fillRect(0, 0, pw, ph);
      g.drawImage(t, X(-tw / 2), Y(bottom + th));
    }
  }

  // The flap's outside: cream, with a gold-foil rule just inside its edge.
  function drawFlap() {
    const k = 400, w = Math.round(EW * k), h = Math.round(FD * k);
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const g = c.getContext('2d');
    g.fillStyle = COLOR.cream; g.fillRect(0, 0, w, h);
    const X = x => (x + EW / 2) * k, Y = y => -y * k;    // flap space: y runs 0 (hinge) to -FD (tip)
    g.strokeStyle = COLOR.foil; g.lineWidth = 4;
    g.beginPath(); g.moveTo(X(-EW / 2 + .12), Y(-.04)); g.lineTo(X(0), Y(-FD + .1)); g.lineTo(X(EW / 2 - .12), Y(-.04)); g.stroke();
    return c;
  }

  // The seal's face: the couple's monogram if its file exists, otherwise B & A, raised in the wax.
  function drawSeal(img) {
    const s = 512;
    const make = (bg, ink) => {
      const c = Object.assign(document.createElement('canvas'), { width: s, height: s });
      const g = c.getContext('2d');
      g.fillStyle = bg; g.fillRect(0, 0, s, s);
      // the cylinder's cap is seen from above; turn the drawing so it reads upright from the front
      g.translate(s / 2, s / 2); g.rotate(-Math.PI / 2); g.translate(-s / 2, -s / 2);
      g.strokeStyle = ink; g.lineWidth = 10; g.beginPath(); g.arc(s / 2, s / 2, s * .4, 0, Math.PI * 2); g.stroke();
      if (img) {
        const t = Object.assign(document.createElement('canvas'), { width: s, height: s }), tg = t.getContext('2d');
        const m = s * .62, r = Math.min(m / img.width, m / img.height);
        tg.drawImage(img, (s - img.width * r) / 2, (s - img.height * r) / 2, img.width * r, img.height * r);
        tg.globalCompositeOperation = 'source-in'; tg.fillStyle = ink; tg.fillRect(0, 0, s, s);
        g.drawImage(t, 0, 0);
      } else {
        g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = `400 ${s * .26}px "Playfair Display", Georgia, serif`;
        g.fillText('B', s * .32, s * .52); g.fillText('A', s * .68, s * .52);
        g.font = `400 ${s * .2}px "Pinyon Script", "Playfair Display", cursive`;
        g.fillText('&', s * .5, s * .56);
      }
      return c;
    };
    return { color: make('#a8322d', '#d9675e'), bump: make('#000', '#fff') };
  }

  // The card: ivory paper with the same gold-leaf and hairline frames as the page card.
  function drawCard(cssW, cssH) {
    const s = 2, w = Math.round(cssW * s), h = Math.round(cssH * s);
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const g = c.getContext('2d');
    g.fillStyle = COLOR.paper; g.fillRect(0, 0, w, h);
    const archPath = inset => {
      const x0 = inset, x1 = w - inset, y0 = inset, y1 = h - inset, r = (x1 - x0) / 2, br = 3 * s;
      g.beginPath();
      g.moveTo(x0, y1 - br); g.lineTo(x0, y0 + r); g.arc(w / 2, y0 + r, r, Math.PI, 0); g.lineTo(x1, y1 - br);
      g.quadraticCurveTo(x1, y1, x1 - br, y1); g.lineTo(x0 + br, y1); g.quadraticCurveTo(x0, y1, x0, y1 - br); g.closePath();
    };
    const leaf = g.createLinearGradient(0, 0, w, h * .6);
    [[0, '#8a6a32'], [.35, '#d9bc7e'], [.5, '#f4e4bd'], [.65, '#c9a55f'], [1, '#8a6a32']].forEach(([o, col]) => leaf.addColorStop(o, col));
    archPath(8.75 * s); g.strokeStyle = leaf; g.lineWidth = 1.5 * s; g.stroke();
    archPath(14.5 * s); g.strokeStyle = COLOR.line; g.lineWidth = 1 * s; g.stroke();
    return c;
  }

  function radial(size, inner, outer) {
    const c = Object.assign(document.createElement('canvas'), { width: size, height: size });
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grd.addColorStop(0, inner); grd.addColorStop(1, outer);
    g.fillStyle = grd; g.fillRect(0, 0, size, size);
    return c;
  }
}

async function fontsReady() {
  if (!document.fonts) return;
  await Promise.race([
    Promise.all([document.fonts.load('400 100px "Playfair Display"'), document.fonts.load('400 100px "Pinyon Script"')]),
    new Promise(r => setTimeout(r, 2500))
  ]);
}

// Resolves to the image, or null if it is missing (the monogram is optional).
function loadImage(src) {
  return new Promise(resolve => {
    if (!src) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    setTimeout(() => resolve(null), 2500);
    img.src = src;
  });
}
