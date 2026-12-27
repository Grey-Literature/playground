/* Packing Snow: the toy page. Buttons, hints and saved preferences only. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  // Storage can be blocked (private windows, file://), so never depend on it.
  const prefs = {
    get(k, f) { try { return localStorage.getItem('packing-snow-' + k) ?? f; } catch { return f; } },
    set(k, v) { try { localStorage.setItem('packing-snow-' + k, v); } catch { /* fine */ } }
  };
  const num = (k, f) => { const v = Number(prefs.get(k, f)); return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : f; };
  const toy = window.PackingSnow.mount($('yard'), { snowfall: num('snowfall', 50) / 100 });
  const { world, renderer, audio } = toy;
  if (world.setSnow) world.setSnow(prefs.get('snow', 'packing') === 'static' && prefs.get('static', '') !== '1' ? 'packing' : prefs.get('snow', 'packing'));
  window.packingSnow = toy; // poke at it from the console

  $('snowfall').value = world.snowfall * 100;
  audio.volume = num('volume', 70) / 100; $('volume').value = audio.volume * 100;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  renderer.quiet = $('gentle').checked = still;

  // Hints follow what you just did, and each shows only the first time.
  const seen = new Set(); let hintTimer = 0;
  const idle = 'Press on the snow to pack a handful.';
  function hint(key, text) {
    if (seen.has(key)) return; seen.add(key);
    $('hint').textContent = text; clearTimeout(hintTimer); hintTimer = setTimeout(() => { $('hint').textContent = idle; }, 7000);
  }
  toy.on('pack', () => hint('pack', 'Roll it along the drift to grow it. Flick to throw.'))
    .on('roll', e => { if (e.r > 30) hint('big', 'That’s a good one. Set a smaller ball on top.'); })
    .on('stack', e => { if (e.height > 1 && world.time > 2) hint('stack', 'Packed. Stack two or more and somebody wakes up.'); })
    .on('hit', e => hint('hit', e.tier === 0 ? 'Right out from under them.' : 'Shorter, but fine.'))
    .on('topple', () => hint('topple', 'Slide them slowly. They don’t like being rushed.'))
    .on('lamp', e => { if (e.dark) hint('lamp', 'Lights out. Look up.'); })
    .on('hatgrab', () => hint('hatgrab', 'Everything likes a hat. Everything.'))
    .on('settle', e => { if (e.wrong) hint('settle', 'Close enough.'); })
    .on('gather', () => hint('gather', 'Oh, they stick.'))
    .on('freeze', () => hint('freeze', 'That’s not good.'))
    .on('float', () => hint('float', 'You shook it too hard.'))
    .on('hole', () => hint('hole', 'That wasn’t there before.'))
    .on('tunnel', leave)
    .on('retire', () => hint('retire', 'Full yard. The oldest one goes back to snow.'))
    .on('pluck', () => hint('pluck', 'Any ball comes out. The rest settles.'));

  // Kinds of snow: the button goes round them, 1 to 5 jump straight there.
  const MENU = ['packing', 'powder', 'slush', 'ice', 'static'];
  const SAYS = {
    powder: 'Powder. Don’t stare at them.', slush: 'Slush. Give it a minute.',
    ice: 'Ice. Give someone a nudge.', static: 'Static. It followed you back.'
  };
  let been = false, found = prefs.get('static', '') === '1';
  function label() { $('snow-label').textContent = world.snow[0].toUpperCase() + world.snow.slice(1); }
  function pick(name) {
    if (name === 'static' && !found) { hint('five', 'There’s something on 5. It isn’t from this yard.'); return; }
    if (world.setSnow(name)) { prefs.set('snow', name); label(); if (SAYS[name]) hint('snow-' + name, SAYS[name]); }
  }
  $('snow').addEventListener('click', () => { const on = found ? MENU : MENU.slice(0, 4); pick(on[(on.indexOf(world.snow) + 1) % on.length]); });
  addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !/^[1-5]$/.test(e.key)) return;
    pick(MENU[e.key - 1]);
  });
  label();
  // Easter egg: go down the tunnel to Misfire Arcade, come back, and some of the
  // arcade comes with you. Static, by Claude Opus 5.6 (claude-opus-5-6).
  function comeBack() {
    if (found || !(been || prefs.get('tunnel', '') === '1')) return;
    found = true; prefs.set('static', '1'); pick('static');
    console.log('%cSTATIC%c You tracked arcade snow into the yard. It stays on 5.\nBuilt by Claude Opus 5.6.', 'background:#0a0a0d;color:#00ff2a;padding:2px 8px;font-weight:bold', '');
  }

  // The tunnel comes out in the arcade.
  function leave() { been = true; prefs.set('tunnel', '1'); document.body.classList.add('leaving'); setTimeout(() => { location.href = '../../games/games-index.html'; }, still ? 60 : 650); }
  addEventListener('pageshow', () => { document.body.classList.remove('leaving'); comeBack(); }); // Back button lands on a lit yard

  $('sound').addEventListener('click', async () => {
    let ok = false;
    if (audio.enabled) audio.mute(); else ok = await audio.start().catch(() => false);
    $('sound').setAttribute('aria-pressed', String(ok)); $('sound-label').textContent = ok ? 'Sound on' : 'Sound off';
  });
  $('volume').addEventListener('input', e => { audio.setVolume(e.target.value / 100); prefs.set('volume', e.target.value); });
  $('snowfall').addEventListener('input', e => { world.snowfall = e.target.value / 100; prefs.set('snowfall', e.target.value); });
  $('gentle').addEventListener('change', e => { renderer.quiet = e.target.checked; });

  function addPerson() {
    const tiers = Math.random() < .3 ? 2 : 3;
    world.makeRoom(tiers); // first, so the gap it leaves can be used
    // Aim for the emptiest stretch of yard so new people do not land on old ones.
    let best = world.W / 2, room = -1;
    for (let x = 70; x < world.W - 60; x += 20) {
      const d = Math.min(...world.balls.map(b => Math.abs(b.x - x) - b.r), 400) + Math.random() * 12;
      if (d > room) { room = d; best = x; }
    }
    world.addPerson(best, 30 + Math.random() * 22, tiers);
  }
  $('person').addEventListener('click', addPerson);
  $('shake').addEventListener('click', () => world.shake(1));

  // Offer tilt only where there is something to tilt.
  if (matchMedia('(pointer: coarse)').matches && 'DeviceOrientationEvent' in window) {
    $('tilt').hidden = false;
    $('tilt').addEventListener('click', async () => {
      const ok = toy.tiltOn ? (toy.disableTilt(), false) : await toy.enableTilt();
      $('tilt').setAttribute('aria-pressed', String(ok));
      if (ok) hint('tilt', 'Tip the phone and the yard slides. Shake it for a snow globe.');
    });
  }
  // Without a pointer: arrows are wind, N adds a person, S shakes, T throws.
  $('yard').addEventListener('keydown', e => {
    const side = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (side) { e.preventDefault(); world.gust(world.W * (.5 - side * .15), 430, side * 1500, -160); return; }
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'n') addPerson(); else if (k === 'l') toy.lamp(); else if (e.key === 'Enter' && world.hole) leave(); else if (k === 's') world.shake(1);
    else if (k === 't') {
      const heads = world.balls.filter(b => b.on), b = heads[Math.floor(Math.random() * heads.length)]; if (!b) return;
      const from = b.x > world.W / 2 ? 1 : -1, x = b.x - from * 330, t = .33, s = world.addBall(x, b.y - 20, 13);
      s.vx = (b.x - x) / t; s.vy = 20 / t - 1100 * t / 2;
    }
  });

  function notes(open) { $('field-notes').hidden = !open; $('about-toggle').setAttribute('aria-expanded', String(open)); (open ? $('close-notes') : $('about-toggle')).focus(); }
  $('about-toggle').addEventListener('click', () => notes($('field-notes').hidden));
  $('close-notes').addEventListener('click', () => notes(false));
  $('field-notes').addEventListener('keydown', e => { if (e.key === 'Escape') notes(false); });
})();
