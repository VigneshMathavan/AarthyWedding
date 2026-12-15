/* The opening, drawn in real 3D with Three.js: the invitation letter.
   An ivory envelope with gold-foil trim, lined in arakku-red silk with a zari edge, closed with a red wax seal.
   It arrives turning in from one side and a light crosses the foil once; then it waits, still, for the tap.
   On open, the flap lifts (the seal rides on it, whole) and shows the silk, the card slides up out of the pocket
   already printed with the monogram and the names, the envelope falls away below, and the camera rises with the
   card until it covers the page's invitation card pixel for pixel, so the page takes over with no visible cut.

   This file announces itself (window event "opening3d") when the scene is ready. If WebGL is missing or anything
   fails, it announces null and script.js simply fades to the card. */

import * as THREE from 'three';
import { RoomEnvironment } from './assets/vendor/RoomEnvironment.js';

const announce = api => {
  window.__opening3d = api;
  window.dispatchEvent(new CustomEvent('opening3d', { detail: api }));
};

const COLOR = { paper: '#fffdf8', line: '#e4d7bd', cream: '#e6d6b4', foil: '#b8913f' };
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

  const [, mono, templeImg, vgImg] = await Promise.all([fontsReady(), loadImage((window.WEDDING || {}).monogram), loadImage('assets/temple.png'), loadImage('assets/vinayagar.png')]);
  // the scene is lit to sit on the page's own deep colour, whatever that is
  const css = getComputedStyle(document.documentElement), NIGHT_SH = css.getPropertyValue('--night-sh').trim() || '1,9,6', NIGHT_DEEP = css.getPropertyValue('--night-deep').trim() || '#03140e';

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  const anis = renderer.capabilities.getMaxAnisotropy();

  /* ───────── Measurements (scene units) ───────── */
  const CW = 1.9;                           // the card's width; its height follows the page card (see buildCard)
  // a classic invitation envelope, only a little taller than it is wide; the tall card sits inside it a size
  // smaller and grows to full size as it comes out towards the camera
  const EW = CW + .5, EH = EW * 1.12;
  let CH = 0, CARD_S0 = 1;
  const FD = EW * .42;                      // flap depth
  const VD = FD - .16;                      // the pocket's V cut, always hidden under the closed flap

  /* ───────── Materials ───────── */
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

  // a soft shadow under the envelope so it lifts off the silk
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(EW * 1.6, EH * 1.35),
    new THREE.MeshBasicMaterial({ map: tex(radial(256, `rgba(${NIGHT_SH},1)`, `rgba(${NIGHT_SH},0)`)), transparent: true, opacity: .5, depthWrite: false, toneMapped: false }));
  shadow.position.set(.08, EH / 2 - .18, -.35);
  env.add(shadow);
  // inside of the back panel: the silk lining, seen in the V of the pocket when the flap lifts
  const silk = drawSilk();
  const silkLook = { roughness: 1, metalness: 1, bumpScale: .35, sheen: 1, sheenColor: new THREE.Color('#ff9d86'), sheenRoughness: .38 };
  const back = new THREE.Mesh(new THREE.PlaneGeometry(EW, EH), new THREE.MeshPhysicalMaterial({
    ...silkLook, map: tex(silk.plain.color), roughnessMap: tex(silk.plain.rm, null, null, false), metalnessMap: tex(silk.plain.rm, null, null, false),
    bumpMap: tex(silk.plain.bump, null, null, false)
  }));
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
  const flapMap = (c, srgb) => tex(c, [1 / EW, 1 / FD], [.5, 1], srgb);
  const flapFace = drawFlap(), flapRM = flapMap(flapFace.rm, false);
  const flapFront = new THREE.Mesh(flapGeo, new THREE.MeshPhysicalMaterial({
    map: flapMap(flapFace.color, true), roughnessMap: flapRM, metalnessMap: flapRM, roughness: 1, metalness: 1,
    bumpMap: flapMap(flapFace.bump, false), bumpScale: .6,
    sheen: .35, sheenColor: new THREE.Color('#fff3d6'), sheenRoughness: .6
  }));
  const liningRM = flapMap(silk.flap.rm, false);
  const flapLining = new THREE.Mesh(flapGeo, new THREE.MeshPhysicalMaterial({
    ...silkLook, map: flapMap(silk.flap.color, true), roughnessMap: liningRM, metalnessMap: liningRM,
    bumpMap: flapMap(silk.flap.bump, false), side: THREE.BackSide
  }));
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

  /* ───────── The card (the letter) ─────────
     Built once so the first frame is warm, and again at the tap: by then the page card has its final height
     (monogram loaded, language chosen), and the print is copied from it word for word. */
  const CARD_Y0 = .07, CARD_Z0 = .015;
  const card = new THREE.Group();
  card.position.set(0, CARD_Y0, CARD_Z0);
  pack.add(card);
  let cardLit = null, cardFlat = null, printed = false;
  function buildCard() {
    const cssW = portal.offsetWidth || 430, cssH = portal.offsetHeight || 720;
    CH = CW / (cssW / cssH);                // the page card's exact proportions
    CARD_S0 = Math.min((EH - .22) / CH, (EW - .24) / CW);
    const shape = new THREE.Shape();
    const r = CW / 2, br = .02, x0 = -CW / 2, x1 = CW / 2, cy = CH - r;
    shape.moveTo(x0, br); shape.lineTo(x0, cy); shape.absarc(0, cy, r, Math.PI, 0, true);
    shape.lineTo(x1, br); shape.quadraticCurveTo(x1, 0, x1 - br, 0);
    shape.lineTo(x0 + br, 0); shape.quadraticCurveTo(x0, 0, x0, br);
    const geo = new THREE.ShapeGeometry(shape, 64);
    const drawn = drawCard(cssW, cssH);
    printed = drawn.printed;
    const map = tex(drawn.canvas, [1 / CW, 1 / CH], [.5, 0]);
    if (cardLit) {
      card.remove(cardLit, cardFlat);
      cardLit.geometry.dispose(); cardLit.material.map.dispose(); cardLit.material.dispose(); cardFlat.material.dispose();
    }
    cardLit = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: .85 }));
    // an unlit copy fades in as the camera lands, so the card ends on the page card's exact paper colour
    cardFlat = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, toneMapped: false, transparent: true, opacity: 0, depthWrite: false }));
    cardFlat.position.z = .001;
    card.add(cardLit, cardFlat);
    card.scale.setScalar(CARD_S0);
  }
  buildCard();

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
  scene.add(new THREE.HemisphereLight('#fff1d6', NIGHT_DEEP, .55));
  const key = new THREE.DirectionalLight('#ffe6bf', 0); key.position.set(-3, 5, 6); scene.add(key);
  const rim = new THREE.DirectionalLight('#d9efe6', 0); rim.position.set(4, 3, -3); scene.add(rim);
  const sweep = new THREE.PointLight('#fff2d8', 0, 0, 2); scene.add(sweep);   // one pass across the seal and foil, then it follows the hand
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
    // the envelope sits in the band between the names above and the "tap to open" line below: a little over
    // half the screen at most, smaller when the heading is taller (a personal greeting, a short phone)
    const head = splash.querySelector('.who-wrap'), tap = splash.querySelector('.tap');
    const top = (head ? head.getBoundingClientRect().bottom : h * .26) + 22, bot = (tap ? tap.getBoundingClientRect().top : h * .9) - 22;
    const share = Math.min(.56, Math.max(.3, (bot - top) / h));
    const d = Math.max(EH / share / (2 * tanHalf()), (EW + .4) / .9 / (2 * tanHalf() * camera.aspect));
    // in that band it keeps closer to the names than to the tap line, so the heading and the letter read as one group.
    // Looking a little above the envelope's middle is what lowers it on the screen.
    const envPx = EH * h / (2 * d * tanHalf()), mid = top + envPx / 2 + Math.max(0, bot - top - envPx) * .36;
    lookAt.y = EH / 2 + (mid - h / 2) * (2 * d * tanHalf() / h);
    rest.set(0, lookAt.y, d);
    from.set(-1.2, lookAt.y + .8, d * 1.5);
  }
  layout();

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
      // it arrives turning in from one side and comes to rest facing the guest
      pack.rotation.x = lerp(-.45, 0, a);
      pack.rotation.y = lerp(-.6, 0, a);
      key.intensity = KEY * easeOut(seg(t, .2, 2));
      rim.intensity = RIM * easeOut(seg(t, .4, 2.2));
      // one light crosses the foil as it settles, then goes out
      const s = seg(t, 1.6, 3.6);
      sweep.position.set(lerp(-3, 3, easeInOut(s)), EH * .62, 1.8);
      sweep.intensity = s < 1 ? 16 * Math.sin(Math.PI * s) : 0;
      camera.position.lerpVectors(from, rest, a);
      camera.lookAt(lookAt);
      if (t < 3.7) more = true; else mode = 'idle';
    }

    if (mode === 'open') {
      const o = task, u = (now - o.start) / 1000;
      pack.position.y = lerp(o.py0, 0, seg(u, 0, .5));
      pack.rotation.x = lerp(o.pr0, 0, seg(u, 0, .5));
      pack.rotation.y = lerp(o.pry0, 0, easeInOut(seg(u, 0, .7)));
      key.intensity = lerp(o.k0, KEY, seg(u, 0, .6));
      rim.intensity = lerp(o.r0, RIM, seg(u, 0, .6));
      sweep.intensity = lerp(o.sw0, 0, seg(u, 0, .4));
      // 1. the flap lifts and folds back, showing its silk lining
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
      if (u >= OPEN_LEN) { mode = 'done'; o.resolve(printed); }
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
      if (mode === 'open' || mode === 'done') return Promise.resolve(false);
      // the page card has its final size and text now: copy it onto the letter
      try { buildCard(); } catch (err) { console.warn('The letter could not be printed:', err); }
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
          py0: pack.position.y, pr0: pack.rotation.x, pry0: pack.rotation.y, k0: key.intensity, r0: rim.intensity, sw0: sweep.intensity,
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
        const m = o.material; (Array.isArray(m) ? m : m ? [m] : []).forEach(x => { x.map?.dispose(); x.bumpMap?.dispose(); x.roughnessMap?.dispose(); x.dispose(); });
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
  // Colour, roughness (G) + metalness (B) and emboss height, like the pocket, so the rule is real foil in the light.
  function drawFlap() {
    const k = 400, w = Math.round(EW * k), h = Math.round(FD * k);
    const X = x => (x + EW / 2) * k, Y = y => -y * k;    // flap space: y runs 0 (hinge) to -FD (tip)
    const make = (paper, foil) => {
      const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
      const g = c.getContext('2d');
      g.fillStyle = paper; g.fillRect(0, 0, w, h);
      g.strokeStyle = foil; g.lineWidth = 4; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(X(-EW / 2 + .12), Y(-.04)); g.lineTo(X(0), Y(-FD + .1)); g.lineTo(X(EW / 2 - .12), Y(-.04)); g.stroke();
      return c;
    };
    return { color: make(COLOR.cream, '#d2a75b'), rm: make('rgb(0,199,0)', 'rgb(0,72,255)'), bump: make('#000', '#fff') };
  }

  // The lining: arakku-red wedding silk. Fine threads catch the light along the weave, and the flap's edge
  // carries a zari band (one broad gold line between two fine ones), as on the border of a silk saree.
  // No motif is woven in: the richness is the cloth itself.
  function drawSilk() {
    const k = 400;
    const weave = (g, w, h, mode) => {
      if (mode === 'color') {
        const grd = g.createLinearGradient(0, 0, w, h);
        grd.addColorStop(0, '#641318'); grd.addColorStop(.5, '#84212a'); grd.addColorStop(1, '#5c1116');
        g.fillStyle = grd;
      } else g.fillStyle = mode === 'rm' ? 'rgb(0,138,0)' : '#555';
      g.fillRect(0, 0, w, h);
      // weft threads, each a little different, so the sheen breaks up like cloth and not like plastic
      for (let y = 0; y < h; y += 2) {
        const a = Math.random();
        g.fillStyle = mode === 'color' ? `rgba(255,190,160,${(a * .07).toFixed(3)})` : mode === 'rm' ? `rgba(0,${a > .5 ? 96 : 176},0,.22)` : `rgba(255,255,255,${(a * .5).toFixed(3)})`;
        g.fillRect(0, y, w, 1);
      }
      for (let x = 0; x < w; x += 3) {
        g.fillStyle = mode === 'color' ? `rgba(40,0,6,${(Math.random() * .1).toFixed(3)})` : mode === 'rm' ? 'rgba(0,0,0,0)' : `rgba(0,0,0,${(Math.random() * .25).toFixed(3)})`;
        g.fillRect(x, 0, 1, h);
      }
    };
    const zari = { color: '#d9b266', rm: 'rgb(0,80,255)', bump: '#fff' };
    const flapOne = mode => {
      const w = Math.round(EW * k), h = Math.round(FD * k);
      const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
      const g = c.getContext('2d');
      weave(g, w, h, mode);
      // the V of the flap, drawn again a little further in for each line of the band
      const W2 = EW / 2, len = Math.hypot(W2, FD);
      const vee = (inset, width) => {
        const dx = inset * len / FD, dy = inset * len / W2;
        g.strokeStyle = zari[mode]; g.lineWidth = width * k; g.lineJoin = 'miter';
        g.beginPath(); g.moveTo((-W2 + dx + W2) * k, 0); g.lineTo(W2 * k, (FD - dy) * k); g.lineTo((W2 - dx + W2) * k, 0); g.stroke();
      };
      vee(.085, .008); vee(.125, .034); vee(.165, .008);
      return c;
    };
    const plainOne = mode => {
      const c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 });
      weave(c.getContext('2d'), 512, 512, mode);
      return c;
    };
    return {
      flap: { color: flapOne('color'), rm: flapOne('rm'), bump: flapOne('bump') },
      plain: { color: plainOne('color'), rm: plainOne('rm'), bump: plainOne('bump') }
    };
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

  // The card: ivory paper with the same gold-leaf and hairline frames as the page card, and the page card's own
  // print copied onto it: every word is drawn where the page has it, in the page's own type and colour, so the
  // letter comes out of the envelope already printed and the page can take over without the text arriving late.
  function drawCard(cssW, cssH) {
    const s = Math.min(3, Math.max(2, Math.ceil(window.devicePixelRatio || 1))), w = Math.round(cssW * s), h = Math.round(cssH * s);
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const g = c.getContext('2d');
    g.fillStyle = COLOR.paper; g.fillRect(0, 0, w, h);
    const archPath = inset => {
      const x0 = inset, x1 = w - inset, y0 = inset, y1 = h - inset, r = (x1 - x0) / 2, br = 3 * s;
      g.beginPath();
      g.moveTo(x0, y1 - br); g.lineTo(x0, y0 + r); g.arc(w / 2, y0 + r, r, Math.PI, 0); g.lineTo(x1, y1 - br);
      g.quadraticCurveTo(x1, y1, x1 - br, y1); g.lineTo(x0 + br, y1); g.quadraticCurveTo(x0, y1, x0, y1 - br); g.closePath();
    };
    const LEAF = [[0, '#8a6a32'], [.35, '#d9bc7e'], [.5, '#f4e4bd'], [.65, '#c9a55f'], [1, '#8a6a32']];
    const leaf = g.createLinearGradient(0, 0, w, h * .6);
    LEAF.forEach(([o, col]) => leaf.addColorStop(o, col));
    archPath(8.75 * s); g.strokeStyle = leaf; g.lineWidth = 1.5 * s; g.stroke();
    archPath(14.5 * s); g.strokeStyle = COLOR.line; g.lineWidth = 1 * s; g.stroke();
    let printed = false;
    try { printed = print(g, s); } catch (err) { console.warn('The letter is going out blank:', err); }
    return { canvas: c, printed };
  }

  function print(g, s) {
    const pr = portal.getBoundingClientRect();
    if (!pr.width || !pr.height) return false;
    const PX = x => (x - pr.left) * s, PY = y => (y - pr.top) * s;
    let words = 0;

    // hairlines (the rules either side of the date)
    for (const el of portal.querySelectorAll('*')) {
      const cs = getComputedStyle(el), bt = parseFloat(cs.borderTopWidth) || 0, bb = parseFloat(cs.borderBottomWidth) || 0;
      if (!bt && !bb) continue;
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      if (bt && cs.borderTopStyle !== 'none') { g.fillStyle = cs.borderTopColor; g.fillRect(PX(r.left), PY(r.top), r.width * s, bt * s); }
      if (bb && cs.borderBottomStyle !== 'none') { g.fillStyle = cs.borderBottomColor; g.fillRect(PX(r.left), PY(r.bottom - bb), r.width * s, bb * s); }
    }

    // the monogram, in the same gold leaf as the page
    const slot = portal.querySelector('.mono');
    if (mono && slot && slot.getClientRects().length) {
      const r = slot.getBoundingClientRect(), mw = Math.round(r.width * s), mh = Math.round(r.height * s);
      if (mw && mh) {
        const t = Object.assign(document.createElement('canvas'), { width: mw, height: mh }), tg = t.getContext('2d');
        const f = Math.min(mw / mono.naturalWidth, mh / mono.naturalHeight), iw = mono.naturalWidth * f, ih = mono.naturalHeight * f;
        tg.drawImage(mono, (mw - iw) / 2, (mh - ih) / 2, iw, ih);
        tg.globalCompositeOperation = 'source-in';
        const grd = tg.createLinearGradient(0, mh * .2, mw, mh * .8);
        [[0, '#8a6a32'], [.35, '#d9bc7e'], [.5, '#f4e4bd'], [.65, '#c9a55f'], [1, '#8a6a32']].forEach(([o, col]) => grd.addColorStop(o, col));
        tg.fillStyle = grd; tg.fillRect(0, 0, mw, mh);
        g.drawImage(t, PX(r.left), PY(r.top));
      }
    }

    // Vinayagar at the head of the card: the family's mark, in the same gold leaf as on the page
    const vg = portal.querySelector('.vinayagar');
    if (vgImg && vg && vg.getClientRects().length) {
      const r = vg.getBoundingClientRect(), vw = Math.round(r.width * s), vh = Math.round(r.height * s);
      if (vw && vh) {
        const t = Object.assign(document.createElement('canvas'), { width: vw, height: vh }), tg = t.getContext('2d');
        const f = Math.min(vw / vgImg.naturalWidth, vh / vgImg.naturalHeight), iw = vgImg.naturalWidth * f, ih = vgImg.naturalHeight * f;
        tg.drawImage(vgImg, (vw - iw) / 2, (vh - ih) / 2, iw, ih);
        tg.globalCompositeOperation = 'source-in';
        const grd = tg.createLinearGradient(0, vh * .2, vw, vh * .8);
        [[0, '#8a6a32'], [.35, '#d9bc7e'], [.5, '#f4e4bd'], [.65, '#c9a55f'], [1, '#8a6a32']].forEach(([o, col]) => grd.addColorStop(o, col));
        tg.fillStyle = grd; tg.fillRect(0, 0, vw, vh);
        g.drawImage(t, PX(r.left), PY(r.top));
      }
    }

    // the words: each one measured on the page and set in the same place
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    const walker = document.createTreeWalker(portal, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n; (n = walker.nextNode());) {
      const el = n.parentElement;
      if (!n.data.trim() || !el.getClientRects().length) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden') continue;
      g.font = `${cs.fontStyle} ${cs.fontWeight} ${parseFloat(cs.fontSize) * s}px ${cs.fontFamily}`;
      g.fillStyle = cs.color;
      if ('letterSpacing' in g) g.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : `${parseFloat(cs.letterSpacing) * s}px`;
      const upper = cs.textTransform === 'uppercase';
      const re = /\S+/g;
      for (let m; (m = re.exec(n.data));) {
        range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length);
        const r = range.getClientRects()[0];
        if (!r || !r.width) continue;
        const word = upper ? m[0].toUpperCase() : m[0];
        const met = g.measureText(word);
        const asc = met.fontBoundingBoxAscent ?? met.actualBoundingBoxAscent, desc = met.fontBoundingBoxDescent ?? met.actualBoundingBoxDescent;
        // the measured box is the type's own ascent + descent; the baseline sits between them
        g.fillText(word, PX(r.left), PY(r.top) + (r.height * s - (asc + desc)) / 2 + asc);
        words++;
      }
    }
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    return words > 0;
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
