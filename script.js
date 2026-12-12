(() => {
  'use strict';
  document.documentElement.classList.add('js');

  const W = Object.assign({
    groomParents: '', brideParents: '', blessingLine: '', mapsUrl: '', music: '', monogram: ''
  }, window.WEDDING || {});

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // All times are India Standard Time.
  const EVENTS = [
    { name: 'Engagement', at: '2027-02-11T16:00:00+05:30', end: '2027-02-11T18:00:00+05:30', label: '4:00 PM' },
    { name: 'Reception', at: '2027-02-11T18:30:00+05:30', end: '2027-02-11T22:00:00+05:30', label: '6:30 PM' },
    { name: 'Muhurtham', at: '2027-02-12T05:00:00+05:30', end: '2027-02-12T06:30:00+05:30', label: '5:00 AM' }
  ].map(e => ({ ...e, t: new Date(e.at).getTime(), te: new Date(e.end).getTime() }));
  const VENUE = 'Mohana Arangham, 3rd Floor, Mohana Mahal, Kelambakkam, Chennai';

  /* ───────── Details from the config ───────── */
  function applyConfig() {
    const line = $('#blessing-line');
    if (W.blessingLine) line.textContent = W.blessingLine; else line.hidden = true;
    for (const [who, text] of [['groom', W.groomParents], ['bride', W.brideParents]]) {
      if (!text) continue;
      $(`[data-of="${who}"]`).hidden = false;
      const p = $(`#${who}-parents`); p.textContent = text; p.hidden = false;
    }
    const maps = W.mapsUrl || 'https://www.google.com/maps/search/?api=1&query=Mohana+Mahal+Kelambakkam+Chennai';
    $$('[data-maps]').forEach(a => { a.href = maps; });
    // A missing photo hides its frame rather than showing a broken image.
    $$('.couple-photo img').forEach(img => img.addEventListener('error', () => img.closest('figure').hidden = true));
  }

  /* The monogram appears only once its file exists; until then the seal shows the initials as text. */
  function loadMonogram() {
    if (!W.monogram) return;
    const probe = new Image();
    probe.onload = () => {
      document.documentElement.style.setProperty('--mono-url', `url("${W.monogram}")`);
      $$('[data-mono]').forEach(m => { m.hidden = false; });
      $$('.mono-slot').forEach(s => { s.hidden = false; });
    };
    probe.src = W.monogram;
  }

  /* ───────── Music: the button appears only when a track actually plays ───────── */
  const audio = new Audio();
  audio.loop = true; audio.preload = 'none'; audio.volume = .55;
  const musicBtn = $('#music');
  function setupMusic() {
    if (!W.music) return;
    audio.src = W.music;
    audio.addEventListener('error', () => { musicBtn.hidden = true; });
    const state = on => { musicBtn.setAttribute('aria-pressed', String(on)); musicBtn.setAttribute('aria-label', on ? 'Pause music' : 'Play music'); };
    audio.addEventListener('playing', () => { musicBtn.hidden = false; state(true); });
    audio.addEventListener('pause', () => state(false));
    musicBtn.addEventListener('click', () => audio.paused ? audio.play().catch(() => {}) : audio.pause());
    document.addEventListener('visibilitychange', () => { if (document.hidden) audio.pause(); });
  }

  /* ───────── Opening: envelope, title sequence, then the card ─────────
     One camera move from tap to card. Timings here match the delays in style.css. */
  function showCard(still) {
    const p = $('#portal');
    if (still) p.classList.add('still');
    p.classList.add('in');
  }
  let finished = false;
  function finish() {
    if (finished) return; finished = true;
    document.documentElement.classList.remove('locked');
    showCard();
    showerPetals();
    // once the text has inked in, the card can be tilted like a card held in the hand
    setTimeout(() => { const p = $('#portal'); p.classList.remove('handoff'); p.classList.add('tilt'); }, 1700);
  }

  // Desktop only: the card leans toward the pointer and its gold-leaf frame catches the light.
  function setupTilt() {
    if (reduceMotion || !matchMedia('(pointer: fine)').matches) return;
    const p = $('#portal'), hero = $('#top');
    hero.addEventListener('pointermove', e => {
      if (!p.classList.contains('tilt')) return;
      const r = hero.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - .5, ny = (e.clientY - r.top) / r.height - .5;
      p.style.setProperty('--ry', `${(nx * 10).toFixed(2)}deg`);
      p.style.setProperty('--rx', `${(-ny * 7).toFixed(2)}deg`);
      p.style.setProperty('--sx', `${(50 + nx * 70).toFixed(1)}%`);
    });
    hero.addEventListener('pointerleave', () => {
      p.style.setProperty('--rx', '0deg'); p.style.setProperty('--ry', '0deg'); p.style.setProperty('--sx', '50%');
    });
  }

  // The 3D letter (opening3d.js) announces itself when ready, or announces null if this device cannot draw it.
  const letterReady = new Promise(resolve => {
    if (window.__opening3d !== undefined) return resolve(window.__opening3d);
    addEventListener('opening3d', e => resolve(e.detail), { once: true });
    setTimeout(() => resolve(null), 7000);
  });

  // The text arrives once the fonts are in (or after 1.2 s at most), so nothing swaps mid-motion.
  function arrive() {
    const go = () => $('#splash')?.classList.add('arrive');
    if (reduceMotion || !document.fonts) return go();
    Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1200))]).then(go);
  }

  async function openInvitation() {
    const splash = $('#splash');
    if (!splash || splash.classList.contains('open')) return;
    splash.classList.add('open');
    if (W.music) audio.play().catch(() => {});
    if (reduceMotion) { splash.remove(); finish(); return; }

    const letter = await letterReady;
    if (!letter) {
      // no 3D on this device: the opening screen fades and the card comes up
      splash.classList.add('gone');
      setTimeout(() => splash.remove(), 600);
      finish();
      return;
    }

    scrollTo(0, 0);
    splash.classList.add('film');
    const skip = $('#skip-open');
    skip.addEventListener('click', () => letter.skip());
    skip.focus({ preventScroll: true });
    const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); letter.skip(); } };
    document.addEventListener('keydown', onKey);

    // the camera lands where the page's card sits (offsets ignore the card's not-yet-run entrance transform)
    const p = $('#portal'), hero = $('#top').getBoundingClientRect();
    await letter.open({ x: hero.left + p.offsetLeft, y: hero.top + p.offsetTop, w: p.offsetWidth, h: p.offsetHeight });

    document.removeEventListener('keydown', onKey);
    // the real card takes over from the 3D one in the same place, then its text inks in
    p.classList.add('still', 'handoff', 'in');
    splash.classList.add('landing');
    finish();
    requestAnimationFrame(() => splash.classList.add('gone'));
    setTimeout(() => { splash.remove(); letter.dispose(); }, 700);
  }

  // ?skip goes straight to the card (useful when previewing edits).
  function skipIntro() {
    $('#splash')?.remove();
    finish();
  }

  /* A single shower of rose and jasmine petals as the card appears, like flowers showered in blessing. */
  function showerPetals() {
    if (reduceMotion) return;
    const box = $('#petals');
    const colours = ['#c2554d', '#a8322d', '#f6efe2', '#efe4cf', '#d9675e'];
    const n = innerWidth > 900 ? 34 : 22;
    for (let i = 0; i < n; i++) {
      const p = document.createElement('i');
      const s = 8 + Math.random() * 8;
      p.style.cssText = `left:${(Math.random() * 100).toFixed(1)}%;width:${s.toFixed(1)}px;height:${(s * 1.3).toFixed(1)}px;` +
        `background:${colours[i % colours.length]};--t:${(2.8 + Math.random() * 1.6).toFixed(2)}s;--delay:${(Math.random() * 1.2).toFixed(2)}s;` +
        `--dx:${((Math.random() - .5) * 120).toFixed(0)}px;--rot:${(200 + Math.random() * 300).toFixed(0)}deg`;
      box.append(p);
    }
    setTimeout(() => box.replaceChildren(), 5200);
  }

  /* ───────── Countdown to the next event ───────── */
  function tick() {
    const now = Date.now();
    const next = EVENTS.find(e => e.t > now);
    if (!next) {
      $('#countdown').hidden = true;
      $('#cd-note').textContent = EVENTS.at(-1).te > now ? 'The muhurtham is happening now' : 'Thank you for celebrating with us';
      return;
    }
    const s = Math.floor((next.t - now) / 1000);
    const pad = n => String(n).padStart(2, '0');
    const parts = { d: [Math.floor(s / 86400), 0], h: [Math.floor(s % 86400 / 3600), 24], m: [Math.floor(s % 3600 / 60), 60], s: [s % 60, 60] };
    for (const [k, [v, max]] of Object.entries(parts)) {
      const el = $(`#cd-${k}`), txt = pad(v);
      if (el.textContent !== txt) {
        el.textContent = txt;
        el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick');
      }
      // days draw a full ring; hours, minutes and seconds show how much of their cycle is left
      el.parentElement.style.setProperty('--p', max ? (v / max).toFixed(4) : 1);
    }
    $('#cd-note').textContent = `until the ${next.name} at ${next.label}`;
    setTimeout(tick, 1000 - (now % 1000));
  }

  /* ───────── Add to calendar: one file with all three events ───────── */
  function downloadIcs() {
    const msg = $('#ics-msg');
    try {
      const z = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
      const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Bharanidharan & Aarthy//Wedding//EN', 'CALSCALE:GREGORIAN'];
      EVENTS.forEach((e, i) => lines.push('BEGIN:VEVENT', `UID:ba-wedding-${i}@invite`, `DTSTAMP:${z(Date.now())}`,
        `DTSTART:${z(e.t)}`, `DTEND:${z(e.te)}`, `SUMMARY:${e.name}, Bharanidharan & Aarthy`, `LOCATION:${VENUE.replace(/,/g, '\\,')}`, 'END:VEVENT'));
      lines.push('END:VCALENDAR');
      const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: 'Bharanidharan-Aarthy-wedding.ics' });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      msg.textContent = 'Saved. Open the file to add the engagement, reception and muhurtham.';
    } catch {
      msg.textContent = 'Your browser blocked the download. The dates are 11 Feb 4:00 PM, 11 Feb 6:30 PM and 12 Feb 5:00 AM.';
    }
  }

  /* ───────── Map: a loading line until the map arrives, and a fallback if it never does ───────── */
  function setupMap() {
    const frame = $('#map'), box = frame.parentElement, state = $('#map-state');
    frame.addEventListener('load', () => box.classList.add('ready'));
    // The map loads lazily, so the wait only starts once the guest has scrolled to it.
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      seen.disconnect();
      setTimeout(() => {
        if (!box.classList.contains('ready')) state.textContent = 'The map could not load here. Use Get directions to open it in Google Maps.';
      }, 12000);
    });
    seen.observe(box);
  }

  /* ───────── Boot ───────── */
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  applyConfig(); loadMonogram(); setupMusic(); setupMap(); setupTilt(); tick();
  $('#open').addEventListener('click', openInvitation);
  $('#ics').addEventListener('click', downloadIcs);
  if (/[?&]skip\b/.test(location.search)) skipIntro();
  else if (/[?&]open\b/.test(location.search)) { arrive(); openInvitation(); }
  else arrive();

  // Blocks that arrive together come in one after another; once in, they follow the scroll depth quickly.
  const io = new IntersectionObserver(entries => {
    let i = 0;
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const d = Math.min(i++ * 0.12, 0.48);
      e.target.style.setProperty('--d', `${d}s`);
      e.target.classList.add('in');
      setTimeout(() => e.target.classList.add('settled'), 1200 + d * 1000);
      io.unobserve(e.target);
    }
  }, { threshold: .12, rootMargin: '0px 0px -6% 0px' });
  $$('.reveal').forEach(el => io.observe(el));

  /* ───────── The page in 3D ─────────
     Scroll: each block lies flat in the middle band of the screen and tips back toward the edges (--p, --ap).
     Pointer or phone tilt: key objects turn toward it (--rax, --ray, --ang on the root). */
  function setupDepth() {
    if (reduceMotion) return;
    const root = document.documentElement.style;
    const blocks = $$('.reveal');
    const heroEl = $('#top');
    const lamps = $$('.hero,.venue,.foot');
    let queued = false;
    const update = () => {
      queued = false;
      const vh = innerHeight;
      // read everything first, then write, so the browser lays out once per frame
      const rects = blocks.map(b => b.getBoundingClientRect());
      const hr = heroEl.getBoundingClientRect();
      const lr = lamps.map(l => l.getBoundingClientRect());
      // each lamp drifts against the scroll, so the light sits behind the surface rather than on it
      lr.forEach((r, i) => {
        if (r.bottom < 0 || r.top > vh) return;
        const s = ((r.top + r.height / 2) - vh / 2) / vh;
        lamps[i].style.setProperty('--s', Math.max(-1, Math.min(1, s)).toFixed(3));
      });
      rects.forEach((r, i) => {
        if (r.bottom < -vh * .5 || r.top > vh * 1.5) return;
        const c = ((r.top + r.height / 2) - vh / 2) / (vh / 2);       // -1 top edge, 0 middle, 1 bottom edge
        const out = Math.sign(c) * Math.max(0, Math.abs(c) - .3) / .7; // flat in the reading band
        const p = Math.max(-1, Math.min(1, out));
        blocks[i].style.setProperty('--p', p.toFixed(3));
        blocks[i].style.setProperty('--ap', Math.abs(p).toFixed(3));
      });
      root.setProperty('--hero-q', Math.max(0, Math.min(1, -hr.top / hr.height)).toFixed(3));
    };
    const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', queue);
    update();

    // objects turn toward the pointer (desktop) or with the phone's tilt (Android; iOS needs a permission prompt, so it is left out)
    const turn = (x, y) => {
      const ang = Math.min(1, Math.hypot(x, y)) * 9;
      if (ang < .05) { root.setProperty('--ang', '0deg'); return; }
      root.setProperty('--rax', (-y).toFixed(3));
      root.setProperty('--ray', x.toFixed(3));
      root.setProperty('--ang', `${ang.toFixed(2)}deg`);
    };
    if (matchMedia('(pointer: fine)').matches) {
      addEventListener('pointermove', e => turn((e.clientX / innerWidth - .5) * 2, (e.clientY / innerHeight - .5) * 2), { passive: true });
      document.addEventListener('pointerleave', () => turn(0, 0));
    } else if ('DeviceOrientationEvent' in window && typeof DeviceOrientationEvent.requestPermission !== 'function') {
      let base = null;
      addEventListener('deviceorientation', e => {
        if (e.gamma == null) return;
        if (!base) base = { b: e.beta, g: e.gamma };
        turn(Math.max(-1, Math.min(1, (e.gamma - base.g) / 25)), Math.max(-1, Math.min(1, (e.beta - base.b) / 25)));
      });
    }
  }
  setupDepth();
})();
