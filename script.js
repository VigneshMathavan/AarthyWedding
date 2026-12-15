(() => {
  'use strict';
  const root = document.documentElement;
  root.classList.add('js');

  const W = Object.assign({
    groomParents: '', brideParents: '', mapsUrl: '', mapPin: '', music: '', monogram: '',
    dressCode: '', parking: '', stay: '', contacts: [], liveUrl: ''
  }, window.WEDDING || {});

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // All times are India Standard Time.
  const EVENTS = [
    { name: 'Engagement', file: 'engagement', at: '2027-02-11T16:00:00+05:30', end: '2027-02-11T18:00:00+05:30', label: '4:00 PM' },
    { name: 'Reception', file: 'reception', at: '2027-02-11T18:30:00+05:30', end: '2027-02-11T22:00:00+05:30', label: '6:30 PM' },
    { name: 'Muhurtham', file: 'muhurtham', at: '2027-02-12T05:00:00+05:30', end: '2027-02-12T06:30:00+05:30', label: '5:00 AM' }
  ].map(e => ({ ...e, t: new Date(e.at).getTime(), te: new Date(e.end).getTime() }));
  const VENUE = 'Mohana Arangham, 3rd Floor, Mohana Mahal, Kelambakkam, Chennai';

  // Lines the script writes itself (they change with the clock or with what the guest does).
  const SAY = {
    until: e => `until the ${e.name} at ${e.label}`,
    now: 'The muhurtham is happening now', after: 'Thank you for celebrating with us',
    saved3: 'Saved. Open the file to add the engagement, reception and muhurtham.',
    saved1: e => `Saved. Open the file to add the ${e.name.toLowerCase()} to your calendar.`,
    blocked: 'Your browser blocked the download. The dates are 11 Feb 4:00 PM, 11 Feb 6:30 PM and 12 Feb 5:00 AM.',
    mapShow: 'Show the map', mapHide: 'Hide the map',
    mapFail: 'The map could not load here. Use Get directions to open it in Google Maps.',
    dear: n => `Dear ${n},`
  };
  const say = (key, arg) => { const v = SAY[key]; return typeof v === 'function' ? v(arg) : v; };

  /* A link made for one guest carries their name after the # (it never reaches the server):
     …/#to=Mr+and+Mrs+Kumar greets them by name on the opening screen. */
  function guestName() {
    const pick = src => new URLSearchParams(src).get('to') || '';
    return (pick(location.hash.replace(/^#/, '')) || pick(location.search))
      .replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  }
  function greet(name) {
    if (!name) return;
    const g = $('#guest');
    g.textContent = say('dear', name);
    g.hidden = false;
  }

  /* ───────── Details from the config ───────── */
  function applyConfig() {
    for (const [who, text] of [['groom', W.groomParents], ['bride', W.brideParents]]) {
      if (!text) continue;
      $(`[data-of="${who}"]`).hidden = false;
      const p = $(`#${who}-parents`); p.textContent = text; p.hidden = false;
    }
    const maps = W.mapsUrl || 'https://www.google.com/maps/search/?api=1&query=Mohana+Mahal+Kelambakkam+Chennai';
    $$('[data-maps]').forEach(a => { a.href = maps; });
    // A missing photo hides its frame rather than showing a broken image.
    $$('.couple-photo img').forEach(img => img.addEventListener('error', () => img.closest('figure').hidden = true));

    // Notes for guests: a row for each one the family has filled in, and no block at all if there are none.
    let any = false;
    const row = (key, fill) => { const r = $(`[data-row="${key}"]`); fill($('dd', r)); r.hidden = false; any = true; };
    for (const key of ['dressCode', 'parking', 'stay']) if (W[key]) row(key, dd => { dd.textContent = W[key]; });
    // One line per family: who to ask for, then each number as its own call link.
    const people = (Array.isArray(W.contacts) ? W.contacts : []).filter(c => c && (c.name || (c.phones || []).length));
    if (people.length) row('contact', dd => {
      for (const c of people) {
        const who = Object.assign(document.createElement('span'), { className: 'ct-who', textContent: [c.side, c.name].filter(Boolean).join(': ') });
        const nums = Object.assign(document.createElement('span'), { className: 'ct-nums' });
        for (const n of c.phones || []) nums.append(Object.assign(document.createElement('a'), { className: 'tel', href: 'tel:' + String(n).replace(/[^\d+]/g, ''), textContent: n }));
        const line = Object.assign(document.createElement('span'), { className: 'ct' });
        line.append(who, nums);
        dd.append(line);
      }
    });
    $('#guests').hidden = !any;

    if (/^https?:\/\//i.test(W.liveUrl)) { const a = $('#live'); a.href = W.liveUrl; a.hidden = false; }
  }

  /* The monogram appears only once its file exists; until then the seal shows the initials as text. */
  function loadMonogram() {
    if (!W.monogram) return;
    const probe = new Image();
    probe.onload = () => {
      root.style.setProperty('--mono-url', `url("${W.monogram}")`);
      $$('[data-mono]').forEach(m => { m.hidden = false; });
      $$('.mono-slot').forEach(s => { s.hidden = false; });
    };
    probe.src = W.monogram;
  }

  /* ───────── Music: the button appears only when a track actually plays ───────── */
  const audio = new Audio();
  // The track itself is mastered quiet (about 25 dB under a normal song, with a soft fade at each end), so it plays at
  // full volume here: an iPhone ignores audio.volume, and this way every phone hears the same gentle level.
  audio.loop = true; audio.preload = 'none'; audio.volume = 1;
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

  /* ───────── Opening: the envelope, then the card ─────────
     One camera move from tap to card. Timings here match the delays in style.css. */
  function showCard(still) {
    const p = $('#portal');
    if (still) p.classList.add('still');
    p.classList.add('in');
  }
  let finished = false;
  function finish() {
    if (finished) return; finished = true;
    root.classList.remove('locked', 'film');
    showCard();
    showerPetals();
    if (!reduceMotion) $('#petal-btn').hidden = false;
    setTimeout(() => $('#portal').classList.remove('handoff'), 1700);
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
    root.classList.add('film');
    const skip = $('#skip-open');
    skip.addEventListener('click', () => letter.skip());
    skip.focus({ preventScroll: true });
    const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); letter.skip(); } };
    document.addEventListener('keydown', onKey);

    // the camera lands where the page's card sits (offsets ignore the card's not-yet-run entrance transform)
    const p = $('#portal'), hero = $('#top').getBoundingClientRect();
    const printed = await letter.open({ x: hero.left + p.offsetLeft, y: hero.top + p.offsetTop, w: p.offsetWidth, h: p.offsetHeight });

    document.removeEventListener('keydown', onKey);
    // the real card takes over from the 3D one in the same place. The 3D card already carries the print,
    // so the page card appears whole; if the print could not be drawn, its text inks in instead.
    p.classList.add('still', 'handoff', 'in');
    if (printed) p.classList.add('printed');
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
    const n = innerWidth > 900 ? 34 : 22, mine = [];
    for (let i = 0; i < n; i++) {
      const p = document.createElement('i');
      const s = 8 + Math.random() * 8;
      p.style.cssText = `left:${(Math.random() * 100).toFixed(1)}%;width:${s.toFixed(1)}px;height:${(s * 1.3).toFixed(1)}px;` +
        `background:${colours[i % colours.length]};--t:${(2.8 + Math.random() * 1.6).toFixed(2)}s;--delay:${(Math.random() * 1.2).toFixed(2)}s;` +
        `--dx:${((Math.random() - .5) * 120).toFixed(0)}px;--rot:${(200 + Math.random() * 300).toFixed(0)}deg`;
      box.append(p); mine.push(p);
    }
    setTimeout(() => mine.forEach(p => p.remove()), 5200);
  }
  // the petals can be asked for again from the corner button (not offered when motion is reduced: there would be none)
  let lastShower = 0;
  $('#petal-btn').addEventListener('click', () => {
    if (Date.now() - lastShower < 900) return;
    lastShower = Date.now();
    showerPetals();
  });

  /* ───────── Countdown to the next event ───────── */
  function note() {
    const now = Date.now(), next = EVENTS.find(e => e.t > now);
    $('#cd-note').textContent = next ? say('until', next) : say(EVENTS.at(-1).te > now ? 'now' : 'after');
  }
  let roll = 0, tickTimer = 0;
  const ROLL_MS = 1500;
  // The first time the countdown comes into view, the numbers run up from zero to where the clock really stands.
  function rollUp() {
    if (reduceMotion || roll) return;
    roll = performance.now();
    tick();
  }
  function tick() {
    clearTimeout(tickTimer);
    const now = Date.now();
    const since = roll ? performance.now() - roll : ROLL_MS;
    const rolling = since < ROLL_MS, ease = rolling ? 1 - Math.pow(1 - since / ROLL_MS, 3) : 1;
    const next = EVENTS.find(e => e.t > now);
    note();
    if (!next) { $('#countdown').hidden = true; return; }
    const s = Math.floor((next.t - now) / 1000);
    const pad = n => String(n).padStart(2, '0');
    const parts = { d: [Math.floor(s / 86400), 0], h: [Math.floor(s % 86400 / 3600), 24], m: [Math.floor(s % 3600 / 60), 60], s: [s % 60, 60] };
    for (const [k, [v, max]] of Object.entries(parts)) {
      const el = $(`#cd-${k}`), txt = pad(rolling ? Math.round(v * ease) : v);
      if (el.textContent !== txt) {
        el.textContent = txt;
        if (!rolling) { el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick'); }
      }
      // days draw a full ring; hours, minutes and seconds show how much of their cycle is left
      el.parentElement.style.setProperty('--p', max ? (v / max).toFixed(4) : 1);
    }
    tickTimer = setTimeout(tick, rolling ? 40 : 1000 - (now % 1000));
  }

  /* ───────── Add to calendar: one file per event, or one file with all three ───────── */
  function saveIcs(list, filename, msg, done) {
    try {
      const z = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
      const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Bharanidharan & Aarthy//Wedding//EN', 'CALSCALE:GREGORIAN'];
      list.forEach(e => lines.push('BEGIN:VEVENT', `UID:ba-wedding-${EVENTS.indexOf(e)}@invite`, `DTSTAMP:${z(Date.now())}`,
        `DTSTART:${z(e.t)}`, `DTEND:${z(e.te)}`, `SUMMARY:${e.name}\\, Bharanidharan & Aarthy`, `LOCATION:${VENUE.replace(/,/g, '\\,')}`, 'END:VEVENT'));
      lines.push('END:VCALENDAR');
      const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: filename });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      msg.textContent = done;
    } catch {
      msg.textContent = say('blocked');
    }
  }
  function setupCalendar() {
    $('#ics').addEventListener('click', () => saveIcs(EVENTS, 'Bharanidharan-Aarthy-wedding.ics', $('#ics-msg'), say('saved3')));
    $$('[data-ics]').forEach(b => b.addEventListener('click', () => {
      const e = EVENTS[+b.dataset.ics];
      saveIcs([e], `${e.file}-Bharanidharan-Aarthy.ics`, $('#cal-msg'), say('saved1', e));
    }));
  }

  /* ───────── Map: loaded only when the guest asks for it, inside the location panel ───────── */
  function setupMap() {
    const btn = $('#map-show'), box = $('#map-box'), state = $('#map-state');
    let frame = null, failed = false;
    const label = () => {
      btn.textContent = say(btn.getAttribute('aria-expanded') === 'true' ? 'mapHide' : 'mapShow');
      if (failed) state.textContent = say('mapFail');
    };
    btn.addEventListener('click', () => {
      const open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(open));
      box.hidden = !open;
      label();
      if (!open || frame) return;
      frame = Object.assign(document.createElement('iframe'), {
        title: 'Map of Mohana Mahal, Kelambakkam', referrerPolicy: 'no-referrer-when-downgrade',
        // The exact pin when the config has one; otherwise a search by name.
        src: 'https://www.google.com/maps?q=' + (/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(W.mapPin) ? W.mapPin + '&z=16' : 'Mohana+Mahal,+Kelambakkam,+Chennai&z=15') + '&output=embed'
      });
      frame.addEventListener('load', () => box.classList.add('ready'));
      box.append(frame);
      setTimeout(() => { if (!box.classList.contains('ready')) { failed = true; label(); } }, 12000);
    });
  }

  /* Headings arrive a word at a time: each word is wrapped so it can rise out of its own line (style.css, "words").
     The words stay ordinary text, in order, so they read and copy as before. */
  function splitWords() {
    if (reduceMotion) return;
    for (const el of $$('.words')) {
      const words = el.textContent.trim().split(/\s+/);
      el.replaceChildren();
      words.forEach((word, i) => {
        const inner = Object.assign(document.createElement('i'), { textContent: word });
        const w = Object.assign(document.createElement('span'), { className: 'w' });
        w.style.setProperty('--i', i);
        w.append(inner);
        el.append(w, i < words.length - 1 ? ' ' : '');
      });
    }
  }

  /* ───────── Boot ───────── */
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  applyConfig(); loadMonogram(); setupMusic(); setupMap(); setupCalendar(); splitWords(); greet(guestName());
  tick();
  $('#open').addEventListener('click', openInvitation);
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
      if (e.target.id === 'countdown') rollUp();
      setTimeout(() => e.target.classList.add('settled'), 1200 + d * 1000);
      io.unobserve(e.target);
    }
  }, { threshold: .12, rootMargin: '0px 0px -6% 0px' });
  $$('.reveal').forEach(el => io.observe(el));

  /* ───────── The page in 3D ─────────
     Everything here follows the scroll, nothing follows the pointer:
     each block lies flat in the middle band of the screen and tips back toward the edges (--p, --ap). */
  function setupDepth() {
    if (reduceMotion) return;
    const style = root.style;
    const blocks = $$('.reveal');
    const heroEl = $('#top');
    let queued = false;
    const update = () => {
      queued = false;
      const vh = innerHeight;
      // read everything first, then write, so the browser lays out once per frame
      const rects = blocks.map(b => b.getBoundingClientRect());
      const hr = heroEl.getBoundingClientRect();
      rects.forEach((r, i) => {
        if (r.bottom < -vh * .5 || r.top > vh * 1.5) return;
        const c = ((r.top + r.height / 2) - vh / 2) / (vh / 2);       // -1 top edge, 0 middle, 1 bottom edge
        const out = Math.sign(c) * Math.max(0, Math.abs(c) - .3) / .7; // flat in the reading band
        const p = Math.max(-1, Math.min(1, out));
        blocks[i].style.setProperty('--p', p.toFixed(3));
        blocks[i].style.setProperty('--ap', Math.abs(p).toFixed(3));
      });
      style.setProperty('--hero-q', Math.max(0, Math.min(1, -hr.top / hr.height)).toFixed(3));
    };
    const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', queue);
    update();

  }
  setupDepth();
})();
