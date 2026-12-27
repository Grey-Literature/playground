/* Packing Snow: hands on the snow. mount(canvas) wires pointers, tilt and the
   frame loop to a world and returns the controls. The toy page is one caller;
   a game or a card can be another. It never touches page chrome. */
(function (root) {
  'use strict';
  const P = root.PackingSnow, { clamp } = P;

  P.mount = function mount(canvas, opts = {}) {
    const renderer = new P.SnowRenderer(canvas, opts), audio = opts.audio === false ? null : new P.SnowAudio();
    const world = new P.SnowWorld(Object.assign({}, opts, { width: renderer.resize() }));
    // The world has to know where the lamp and fence are before hats can use them.
    const yard = () => { if (world.setYard) world.setYard(renderer.scene ? renderer.lamp : null); };
    yard();
    const hands = new Map(), listeners = {};
    let last = 0, acc = 0, dead = false, raf = 0, hover = null;
    const on = (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); return api; };
    const props = e => {
      if (e.type === 'lamphit') { if (e.speed > 650) { renderer.dark = !renderer.dark; world.after = { type: 'lamp', x: e.x, y: e.y, dark: renderer.dark }; } else renderer.flick = .9; }
      else if (e.type === 'crumble' && e.r < 20 && world.fence && e.y > world.fence - 8 && e.y < world.surface(e.x) - 12) renderer.splat(e.x, e.y, e.r);
    };
    const tell = e => {
      props(e); for (const fn of listeners[e.type] || []) fn(e, world); for (const fn of listeners['*'] || []) fn(e, world);
      if (world.after) { const next = world.after; world.after = null; tell(next); } };

    // Throwing uses the last ~80ms of movement, not the last event: a single
    // event is jittery and makes good throws feel random.
    const speedOf = t => {
      const now = t[t.length - 1]; let old = t.find(s => now.t - s.t < 80) || now;
      // On a slow frame every sample can be stale; reach back a little further.
      if (now.t - old.t < 12) old = t.find(s => now.t - s.t < 170) || now;
      const dt = (now.t - old.t) / 1000;
      return dt > .004 ? { x: (now.x - old.x) / dt, y: (now.y - old.y) / dt } : { x: 0, y: 0 };
    };
    // Browsers merge moves into one event per frame. Unpack them, or a quick
    // flick on a slow frame loses its speed.
    const note = (h, e) => {
      const all = e.type === 'pointermove' && e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const q of all.length ? all : [e]) { const p = renderer.toWorld(q.clientX, q.clientY); h.trail.push({ x: p.x, y: p.y, t: q.timeStamp }); }
      while (h.trail.length > 40) h.trail.shift();
      return renderer.toWorld(e.clientX, e.clientY);
    };

    const overLamp = (p, pad) => renderer.onLamp(p.x, p.y, pad) && !world.ballAt(p.x, p.y, 5) && p.y < world.surface(p.x);
    const overHole = p => !!world.hole && Math.abs(p.x - world.hole.x) < 36 && Math.abs(p.y - world.surface(p.x) - 25) < 45;
    const overLump = p => !!world.lump && Math.abs(p.x - world.lump.x) < 44 && p.y > world.surface(p.x) - 24;
    function lamp() {
      renderer.dark = !renderer.dark;
      world.emit('lamp', { x: renderer.lamp.x, y: renderer.lamp.y, dark: renderer.dark });
      for (const ev of world.events) tell(ev);
      if (audio) audio.hear(world);
      world.events.length = 0;
    }
    function down(e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      canvas.focus({ preventScroll: true, focusVisible: false });
      try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic pointers */ }
      const h = { trail: [], ball: null }, p = note(h, e);
      const done = () => { for (const ev of world.events) tell(ev); if (audio) audio.hear(world); world.events.length = 0; };
      if (world.antics && (h.hat = world.grabHat(p.x, p.y))) { hands.set(e.pointerId, h); canvas.style.cursor = 'grabbing'; done(); return; }
      if (overLamp(p, e.pointerType === 'mouse' ? 6 : 16)) { lamp(); return; }
      if (world.antics && !world.ballAt(p.x, p.y, 0) && world.poke(p.x, p.y)) { done(); return; }
      h.ball = world.grab(p.x, p.y, e.pointerType === 'mouse' ? 5 : 16);
      hands.set(e.pointerId, h);
      canvas.style.cursor = h.ball ? 'grabbing' : 'default';
      for (const ev of world.events) tell(ev);
      if (audio) audio.hear(world);
      world.events.length = 0;
    }
    function move(e) {
      let h = hands.get(e.pointerId);
      if (!h) { h = hover = hover || { trail: [] }; }
      const p = note(h, e), v = speedOf(h.trail);
      if (h.ball) world.drag(h.ball, p.x, p.y);
      if (h.hat) { h.hat.tx = p.x; h.hat.ty = p.y; canvas.style.cursor = 'grabbing'; }
      // A hand with a ball stirs less air, or carrying would undo itself.
      const k = h.ball || h.hat ? .3 : 1; world.gust(p.x, p.y, v.x * k, v.y * k);
      if (!h.ball && !h.hat && e.pointerType === 'mouse') canvas.style.cursor = overHole(p) || overLamp(p, 6) ? 'pointer' : overLump(p) ? 'help' : world.antics && world.hatAt(p.x, p.y) ? 'grab' : world.ballAt(p.x, p.y, 5) || p.y > world.surface(p.x) ? 'grab' : 'default';
    }
    function up(e, cancelled) {
      const h = hands.get(e.pointerId); if (!h) return;
      hands.delete(e.pointerId);
      if (h.hat) { if (!cancelled) note(h, e); const v = cancelled ? { x: 0, y: 0 } : speedOf(h.trail); world.releaseHat(h.hat, v.x, v.y); }
      if (h.ball && world.balls.includes(h.ball)) {
        if (!cancelled) note(h, e);
        const v = cancelled ? { x: 0, y: 0 } : speedOf(h.trail);
        world.release(h.ball, v.x, v.y);
        for (const ev of world.events) tell(ev);
        if (audio) audio.hear(world);
        world.events.length = 0;
      }
      canvas.style.cursor = 'default';
    }
    const upE = e => up(e, false), cancelE = e => up(e, true);
    if (opts.interactive !== false) {
      canvas.style.touchAction = 'none';
      canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move);
      canvas.addEventListener('pointerup', upE); canvas.addEventListener('pointercancel', cancelE);
    }
    const letGo = () => { for (const h of hands.values()) { if (h.ball) world.release(h.ball); if (h.hat) world.releaseHat(h.hat); } hands.clear(); };

    // ----- tilt and shake (phones) -----
    let tiltOn = false, shookAt = 0;
    const onTilt = e => {
      const turned = (root.screen.orientation && root.screen.orientation.angle) || 0;
      const raw = turned === 90 ? e.beta : turned === 270 ? -e.beta : e.gamma;
      const lean = clamp((raw || 0) / 42, -1, 1);
      world.tilt += ((Math.abs(lean) < .1 ? 0 : lean) - world.tilt) * .15; // dead zone: no hand is level
    };
    const onMotion = e => {
      const a = e.acceleration; if (!a || a.x === null) return;
      if (Math.hypot(a.x, a.y, a.z) > 15 && e.timeStamp - shookAt > 700) { shookAt = e.timeStamp; world.shake(.8); }
    };
    async function enableTilt() {
      // iPhones only hand over motion after a tap and a permission prompt.
      for (const E of [root.DeviceOrientationEvent, root.DeviceMotionEvent])
        if (E && E.requestPermission) { try { if (await E.requestPermission() !== 'granted') return false; } catch { return false; } }
      root.addEventListener('deviceorientation', onTilt); root.addEventListener('devicemotion', onMotion);
      return tiltOn = true;
    }
    function disableTilt() { root.removeEventListener('deviceorientation', onTilt); root.removeEventListener('devicemotion', onMotion); tiltOn = false; world.tilt = 0; }

    // ----- loop: physics at a fixed 120 Hz, drawing whenever the screen asks -----
    function advance(dt) {
      // Buttons and keys act between frames, and step() starts by clearing the
      // list, so pass on whatever they caused before it is lost.
      for (const e of world.events) tell(e); if (audio) audio.hear(world);
      world.events.length = 0;
      acc += dt;
      while (acc >= 1 / 120) { world.step(1 / 120); for (const e of world.events) tell(e); if (audio) audio.hear(world); acc -= 1 / 120; }
      world.events.length = 0;
    }
    function render() {
      const h = [...hands.values()].find(q => q.ball && world.balls.includes(q.ball)), v = h ? Math.hypot(h.ball.vx, h.ball.vy) : 0;
      renderer.draw(world, h && v < 420 ? { ball: h.ball, perch: world.perch(h.ball) } : null);
      // Letters that let go of the sky become the world's snow. The renderer
      // only hands them over; it never changes the world itself.
      if (renderer.fallen.length) world.addFlakes(renderer.fallen.splice(0));
      if (audio) audio.update(world);
    }
    function frame(now) {
      if (dead) return; raf = requestAnimationFrame(frame);
      if (document.hidden) return;
      const dt = last ? Math.min(.07, (now - last) / 1000) : 0; last = now; // long gaps pause, never fast-forward
      advance(dt); render();
    }
    const vis = () => { last = 0; acc = 0; letGo(); if (audio) document.hidden ? audio.suspend() : audio.resume(); };
    document.addEventListener('visibilitychange', vis); root.addEventListener('blur', letGo);
    const ro = new ResizeObserver(() => { world.resize(renderer.resize()); yard(); render(); }); ro.observe(canvas);
    raf = requestAnimationFrame(frame);

    const api = {
      world, renderer, audio, on, lamp, enableTilt, disableTilt, advance, render,
      get tiltOn() { return tiltOn; },
      stop() { dead = true; cancelAnimationFrame(raf); },
      destroy() {
        api.stop(); ro.disconnect(); disableTilt(); if (audio) { audio.mute(); audio.suspend(); }
        document.removeEventListener('visibilitychange', vis); root.removeEventListener('blur', letGo);
        canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move);
        canvas.removeEventListener('pointerup', upE); canvas.removeEventListener('pointercancel', cancelE);
      }
    };
    return api;
  };
})(window);
