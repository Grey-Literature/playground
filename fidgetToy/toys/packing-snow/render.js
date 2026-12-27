/* Packing Snow: how it looks. Reads a SnowWorld, never changes it.
   The idea: one porch light in a dark yard. The lamp gives white snow the
   contrast it needs, warm on the near side and blue in the shade, and it is
   why flakes glow near the lamp and vanish into the dark elsewhere. */
(function (root) {
  'use strict';
  const { H, COL, clamp } = root.PackingSnow;
  const SCARVES = ['#c8443c', '#2f8f7b', '#d99a2b', '#7a5bb0', '#3d7fc1'];
  const HATS = ['beanie', 'none', 'bucket', 'earmuffs', 'beanie'];
  // Faces: [eyes, brows, mouth]. Add a row and call world.feel(ball, 'name').
  const FACES = {
    happy: ['dot', '', 'smile'], content: ['half', '', 'smile'], deadpan: ['dot', '', 'flat'], cheery: ['dot', '', 'grin'], shy: ['dot', 'worried', 'tiny'],
    gasp: ['wide', 'up', 'oh'], glare: ['dot', 'angry', 'frown'], smug: ['half', 'one', 'smirk'], dizzy: ['x', '', 'wave'], delight: ['arc', '', 'grin'],
    proud: ['arc', 'up', 'smirk'], sad: ['dot', 'worried', 'frown'], worried: ['wide', 'worried', 'wave'], curious: ['wide', 'one', 'tiny'], cold: ['half', 'worried', 'wave'], awe: ['wide', '', 'tiny']
  };
  // What each snow looks like. ball: lit side to shadow. body: drift, top to
  // bottom. edge: the drift's rim. Colours fade across when the snow changes.
  const LOOKS = {
    packing: { ball: ['#f3f5fb', '#e4eaf6', '#a9bde0', '#6f8abb'], body: ['#b9cbe8', '#8fa8d0', '#58729f'], edge: '#c3d2ec', powder: '#eef3fc' },
    powder: { ball: ['#ffffff', '#f4f6fc', '#cdd8ee', '#97aad0'], body: ['#d9e3f5', '#b0c2e2', '#7890ba'], edge: '#e6eefb', powder: '#ffffff' },
    slush: { ball: ['#d3dfe6', '#a9bcc9', '#6f8a9e', '#3f5a72'], body: ['#8299aa', '#5a7488', '#2f465c'], edge: '#8fa6b5', powder: '#a8c4d6' },
    ice: { ball: ['#f2fdff', '#b9e6f7', '#63aeda', '#2c659f'], body: ['#a5dcf2', '#5ba3cf', '#28598f'], edge: '#b4e2f4', powder: '#d8f6ff' },
    static: { ball: ['#e2ffe6', '#a6dcb4', '#4c8a6c', '#1f4a42'], body: ['#3f9468', '#1d5247', '#0d2a2c'], edge: '#46f07a', powder: '#7dff9a' }
  };
  const NOISE = ['#00ff2a', '#fa540f', '#e9e6f2', '#00ff2a'];
  const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const css = c => `rgb(${c.map(Math.round)})`;
  const RESTING = ['happy', 'content', 'deadpan', 'cheery', 'shy', 'happy'];
  const COAL = '#1b1d24', CARROT = '#e8792c', TWIG = '#4a3528';

  class SnowRenderer {
    constructor(canvas, opts = {}) {
      this.canvas = canvas; this.g = canvas.getContext('2d');
      this.backdrop = opts.backdrop !== false; // a card may want just the snow
      this.speck = this.makeSpeckle();
      this.glowDown = this.makeFade('246,248,255'); this.shadeDown = this.makeFade('52,76,128');
      this.scarfTails = new Map();
      this.quiet = false;
      this.dark = false; this.night = 0; this.form = 0; this.clock = 0; this.held = 0; this.fallen = [];
      this.pal = null; this.paint = null; this.flick = 0; this.splats = []; // the lamp, and how far the dark has come
    }
    // Returns the world width that fits this canvas.
    resize() {
      const box = this.canvas.getBoundingClientRect(), dpr = Math.min(2, root.devicePixelRatio || 1);
      this.cssW = Math.max(1, box.width); this.cssH = Math.max(1, box.height);
      this.canvas.width = Math.round(this.cssW * dpr); this.canvas.height = Math.round(this.cssH * dpr);
      this.scale = this.cssH / H; this.k = this.scale * dpr;
      this.W = clamp(this.cssW / this.scale, 320, 2200);
      this.k = this.canvas.width / this.W; this.scale = this.cssW / this.W;
      this.top = H - this.canvas.height / this.k; // keep the ground on the floor
      this.lamp = { x: this.W * (this.W < 620 ? .84 : .83), y: 235 };
      this.scene = this.backdrop ? this.paintBackdrop(true) : null;
      this.unlit = this.backdrop ? this.paintBackdrop(false) : null; this.stars = null;
      return this.W;
    }
    toWorld(clientX, clientY) {
      const b = this.canvas.getBoundingClientRect();
      return { x: (clientX - b.left) / this.scale, y: this.top + (clientY - b.top) / this.scale };
    }
    // Snow texture, drawn once and reused on every ball and drift.
    makeSpeckle() {
      const c = document.createElement('canvas'); c.width = c.height = 160;
      const g = c.getContext('2d');
      for (let i = 0; i < 1500; i++) {
        g.fillStyle = Math.random() < .55 ? 'rgba(70,98,150,.13)' : 'rgba(255,255,255,.30)';
        const s = .5 + Math.random() * 1.3; g.fillRect(Math.random() * 160, Math.random() * 160, s, s);
      }
      return c;
    }

    // A strip that is solid at the top and gone at the bottom. The drift uses
    // one per column, so light sinks into the snow instead of outlining it.
    makeFade(rgb) {
      const c = document.createElement('canvas'); c.width = 4; c.height = 64;
      const g = c.getContext('2d'), f = g.createLinearGradient(0, 0, 0, 64);
      for (const [at, a] of [[0, 1], [.18, .72], [.45, .3], [.75, .07], [1, 0]]) f.addColorStop(at, `rgba(${rgb},${a})`);
      g.fillStyle = f; g.fillRect(0, 0, 4, 64); return c;
    }

    // The yard never changes, so it is painted once per resize.
    paintBackdrop(on) {
      const c = document.createElement('canvas'); c.width = this.canvas.width; c.height = this.canvas.height;
      const g = c.getContext('2d'), W = this.W, L = this.lamp;
      g.setTransform(this.k, 0, 0, this.k, 0, -this.top * this.k);
      let s = 91; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
      const sky = g.createLinearGradient(0, this.top, 0, H);
      sky.addColorStop(0, '#0c1424'); sky.addColorStop(.6, '#1b2b45'); sky.addColorStop(1, '#2c4263');
      g.fillStyle = sky; g.fillRect(0, this.top, W, H - this.top);
      // Two rows of spruce; the far row is nearly sky, for depth.
      for (const [base, tall, col, step] of [[600, 230, '#17263d', 74], [625, 330, '#101c2e', 128]]) {
        g.fillStyle = col;
        for (let x = -40; x < W + 60; x += step * (.6 + rnd() * .8)) {
          const h = tall * (.5 + rnd() * .55), w = h * .22;
          g.beginPath(); g.moveTo(x, base - h);
          for (let i = 1; i <= 6; i++) { const y = base - h + h * i / 6, q = w * i / 6; g.lineTo(x + q + 4, y); g.lineTo(x + q * .58, y - 5); }
          g.lineTo(x, base + 40);
          for (let i = 6; i >= 1; i--) { const y = base - h + h * i / 6, q = w * i / 6; g.lineTo(x - q * .58, y - 5); g.lineTo(x - q - 4, y); }
          g.closePath(); g.fill();
        }
      }
      // Lamp glow sits behind the fence so the pickets read as silhouettes.
      const glow = g.createRadialGradient(L.x, L.y, 4, L.x, L.y, 470);
      glow.addColorStop(0, 'rgba(255,206,128,.62)'); glow.addColorStop(.12, 'rgba(255,190,108,.27)');
      glow.addColorStop(.45, 'rgba(244,170,100,.09)'); glow.addColorStop(1, 'rgba(244,170,100,0)');
      if (on) { g.fillStyle = glow; g.fillRect(0, this.top, W, H - this.top); }
      g.fillStyle = '#0d1522';
      for (let x = -10; x < W + 20; x += 27) {
        const t = 512 + Math.sin(x * .05) * 3 + rnd() * 5;
        g.beginPath(); g.moveTo(x, H); g.lineTo(x, t + 9); g.lineTo(x + 8, t); g.lineTo(x + 16, t + 9); g.lineTo(x + 16, H); g.fill();
      }
      g.fillRect(0, 545, W, 8); g.fillRect(0, 602, W, 8);
      // Each picket keeps a lid of snow.
      g.fillStyle = 'rgba(170,190,220,.34)'; g.fillRect(0, 542, W, 3.5); g.fillRect(0, 599, W, 3.5);
      // The lamp post
      g.fillStyle = '#0a101a'; g.fillRect(L.x - 5, L.y + 26, 10, H); g.fillRect(L.x - 15, L.y + 24, 30, 6);
      g.fillStyle = on ? '#ffe9b8' : '#26334b'; g.beginPath(); g.moveTo(L.x - 11, L.y - 16); g.lineTo(L.x + 11, L.y - 16); g.lineTo(L.x + 14, L.y + 24); g.lineTo(L.x - 14, L.y + 24); g.fill();
      g.strokeStyle = '#0a101a'; g.lineWidth = 2.5; g.stroke(); g.beginPath(); g.moveTo(L.x, L.y - 16); g.lineTo(L.x, L.y + 24); g.stroke();
      g.fillStyle = '#0a101a'; g.beginPath(); g.moveTo(L.x - 21, L.y - 15); g.lineTo(L.x, L.y - 36); g.lineTo(L.x + 21, L.y - 15); g.fill();
      g.fillStyle = '#d7dfee'; g.beginPath(); g.moveTo(L.x - 22, L.y - 17); g.quadraticCurveTo(L.x - 8, L.y - 44, L.x, L.y - 43); g.quadraticCurveTo(L.x + 8, L.y - 44, L.x + 22, L.y - 17); g.quadraticCurveTo(L.x, L.y - 33, L.x - 22, L.y - 17); g.fill();
      return c;
    }

    // Lights Out, a small secret by Claude Opus 5.6. Click the lamp: the yard
    // goes dark, everybody looks up, and the flakes find their places. Throw
    // something through them and they scatter, then find their way back. After
    // half a minute they let go and come down as real snow.
    onLamp(x, y, pad = 6) {
      const L = this.lamp;
      return !!this.scene && Math.abs(x - L.x) < 22 + pad && y > L.y - 44 - pad && y < L.y + 30 + pad;
    }
    dusk(world) {
      const dt = clamp(world.time - this.clock, 0, .1); this.clock = world.time;
      const hats = world.lamp ? world.lamp.hats : [], want = this.dark ? 1 : hats.some(h => h.kind === 'bucket') ? .72 : 0;
      this.night = want > this.night ? Math.min(want, this.night + dt / 1.1) : Math.max(want, this.night - dt / .5);
      if (this.flick > 0) { this.flick -= dt; if (!this.quiet && !this.dark) this.night = clamp(want + (Math.sin(world.time * 47) * Math.sin(world.time * 31) > .1 ? .6 : 0), 0, 1); }
      this.form = clamp(this.form + (this.dark ? dt / 6 : -dt / 1.2), 0, 1);
      if (this.form <= 0) { this.stars = null; this.held = 0; return; }
      if (!this.stars) this.stars = this.chart(world);
      if (this.form >= 1) this.held += dt;
      const movers = world.balls.filter(b => Math.hypot(b.vx, b.vy) > 180);
      this.stars = this.stars.filter(s => {
        const t = clamp((this.form - s.wait) / .6, 0, 1), k = t * t * (3 - 2 * t), q = this.quiet ? 1 : k;
        const x = s.fx + (s.x - s.fx) * q + s.ox, y = s.fy + (s.y - s.fy) * q + s.oy;
        for (const b of movers) {
          const dx = x - b.x, dy = y - b.y, d = Math.hypot(dx, dy) || 1, reach = b.r + 16;
          if (d > reach) continue;
          const kick = 90 + Math.random() * 160; // some of the throw, some straight out of the way
          s.vx += b.vx * (.1 + Math.random() * .25) + dx / d * kick; s.vy += b.vy * (.1 + Math.random() * .25) + dy / d * kick;
          s.ox += dx / d * (reach - d); s.oy += dy / d * (reach - d);
        }
        const air = world.airAt(x, y);
        s.vx += (air.x * 1.2 - s.ox * 2.2 - s.vx * 1.9) * dt; s.vy += (air.y * 1.2 - s.oy * 2.2 - s.vy * 1.9) * dt;
        s.ox += s.vx * dt; s.oy += s.vy * dt;
        s.at = [x, y];
        if (this.held < 30 + s.fall) return true;
        this.fallen.push({ x, y, vx: s.vx, vy: s.vy, z: .5 + Math.random() * .7, star: s.r, area: 5 });
        return false;
      });
    }
    // Write the name off screen, then keep a dot wherever there is ink.
    chart(world) {
      const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), W = this.W, w = c.width = Math.ceil(W), h = c.height = 240;
      const lines = W < 700 ? ['Claude', 'Opus 5.6'] : ['Claude Opus 5.6'], font = px => `${px}px "Gill Sans","Gill Sans MT",Seravek,"Trebuchet MS",sans-serif`;
      g.font = font(100); const size = Math.min(104, 100 * W * .8 / Math.max(...lines.map(t => g.measureText(t).width)));
      g.font = font(size); g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach((t, i) => g.fillText(t, W / 2, 120 + (i - (lines.length - 1) / 2) * size * .95));
      const ink = g.getImageData(0, 0, w, h).data, out = [], up = this.top + (H - this.top) * .15 - 120, from = world.flakes, step = Math.max(3, size / 22);
      for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
        if (ink[((y | 0) * w + (x | 0)) * 4 + 3] < 130) continue;
        const f = from.length ? from[Math.floor(Math.random() * from.length)] : { x: Math.random() * W, y: Math.random() * H * .6 };
        out.push({ x: x + (Math.random() - .5) * step * .6, y: y + up + (Math.random() - .5) * step * .6, fx: f.x + (Math.random() - .5) * 60, fy: f.y + (Math.random() - .5) * 60, ox: 0, oy: 0, vx: 0, vy: 0, fall: Math.random() ** 1.5 * 9, wait: Math.random() * .4, r: step * (.2 + Math.random() * .16), step, up, p: Math.random() * 9 });
      }
      return out;
    }
    drawStars(world) {
      if (!this.stars) return;
      const g = this.g;
      for (const s of this.stars) {
        const t = clamp((this.form - s.wait) / .6, 0, 1), k = t * t * (3 - 2 * t), [x, y] = s.at || [s.fx, s.fy], sway = this.quiet ? 0 : Math.sin(world.time * .8 + s.p) * (1 - k) * 16;
        g.globalAlpha = Math.min(1, t * 4) * (.35 + .55 * k) * (this.quiet ? 1 : .85 + .15 * Math.sin(world.time * 1.6 + s.p * 5));
        this.mote(world, x + sway, y, s.r, s.p, k, s.step, s.up);
      }
      // Fallen letters keep their shine all the way down.
      for (const f of world.flakes) if (f.star) { g.globalAlpha = .85 * this.night; this.mote(world, f.x, f.y, f.star, f.p, 0, 5, 0); }
      g.globalAlpha = 1;
    }
    // One speck of the lettering, made of whatever is falling today. k is how far
    // it has settled into its letter, 0 to 1.
    mote(world, x, y, r, p, k, step, up) {
      const g = this.g, a = g.globalAlpha, t = this.quiet ? 0 : world.time, dot = (q, dx = 0, dy = 0) => { g.beginPath(); g.arc(x + dx, y + dy, q, 0, 7); g.fill(); };
      if (world.snow === 'powder') { // loose and hazy, never quite holding still
        x += Math.sin(t * .9 + p * 4) * 1.3; y += Math.cos(t * .7 + p * 6) * 1.1;
        g.fillStyle = '#ffffff'; g.globalAlpha = a * .13; dot(r * 3); g.globalAlpha = a * .22; dot(r * 1.9); g.globalAlpha = a * .75; dot(r * .8);
      } else if (world.snow === 'slush') { // the letters are melting
        const run = k * (p % 1.8 < .5 ? 4 + 9 * (.5 + .5 * Math.sin(t * .5 + p * 7)) : 1.5);
        g.fillStyle = '#a9c4d4'; dot(r * 1.1); g.beginPath(); g.moveTo(x - r * .8, y); g.quadraticCurveTo(x - r * .3, y + run * .6, x, y + run + r); g.quadraticCurveTo(x + r * .3, y + run * .6, x + r * .8, y); g.fill();
      } else if (world.snow === 'ice') { // splinters that catch the light in turn
        const c = Math.cos(p * 5), n = Math.sin(p * 5), l = r * 2.1, w = r * .75, glint = Math.max(0, Math.sin(t * 1.1 + x * .012 + p * .3)) ** 12;
        g.fillStyle = glint > .4 ? '#ffffff' : p % 1 < .5 ? '#8fdcfb' : '#d3f4ff'; g.globalAlpha = Math.min(1, a + glint * .4);
        g.beginPath(); g.moveTo(x + c * l, y + n * l); g.lineTo(x - n * w, y + c * w); g.lineTo(x - c * l, y - n * l); g.lineTo(x + n * w, y - c * w); g.fill();
      } else if (world.snow === 'static') { // pixels on a grid; a row slips now and then
        const s = step, row = Math.round((y - up) / s), slip = t && Math.sin(row * 37.1 + Math.floor(t * 5) * 9.7) > .965 ? s * 2 : 0;
        g.fillStyle = p % 1 < .08 ? '#fa540f' : p % 1 < .16 ? '#e9e6f2' : '#00ff2a'; g.globalAlpha = a * .9;
        g.fillRect(Math.round(x / s) * s + slip - s * .43, up + row * s - s * .43, s * .86, s * .86);
      } else { g.fillStyle = '#e8effc'; dot(r); }
      g.globalAlpha = a;
    }

    draw(world, hand) {
      const g = this.g, W = this.W;
      this.dusk(world); this.mixPaint(world);
      g.setTransform(1, 0, 0, 1, 0, 0);
      if (this.scene) g.drawImage(this.scene, 0, 0); else g.clearRect(0, 0, this.canvas.width, this.canvas.height);
      if (this.night > 0) { g.globalAlpha = this.night; g.drawImage(this.unlit, 0, 0); g.globalAlpha = 1; }
      g.setTransform(this.k, 0, 0, this.k, 0, -this.top * this.k);
      this.drawSplats(world); this.drawLampHats(world);
      this.drawFlakes(world, false);
      for (const h of world.hats || []) if (h.sit) this.drawLooseHat(h);
      const loose = world.balls.filter(b => !b.held && !this.heldStack(b));
      for (const b of loose) if (!b.on) this.drawStack(world, b);
      this.drawDrift(world); // in front of feet, so people stand in the snow
      this.drawHole(world); this.drawGrains(world);
      for (const h of world.hats || []) if (!h.sit && !h.held) this.drawLooseHat(h);
      if (hand && hand.perch) this.drawPerch(world, hand.ball, hand.perch);
      for (const b of world.balls) if (b.held) this.drawStack(world, b);
      this.drawPowder(world); this.drawFlakes(world, true); this.drawTint(world);
      for (const h of world.hats || []) if (h.held) this.drawLooseHat(h);
      if (this.night > 0) { // moonless: cool and dim everything, then the stars on top
        g.globalCompositeOperation = 'multiply'; g.globalAlpha = this.night; g.fillStyle = '#5d74a6'; g.fillRect(0, this.top, W, H - this.top);
        g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; this.drawStars(world);
      }
      if (world.snow === 'static') this.drawNoise(world);
      for (const id of this.scarfTails.keys()) if (!world.balls.some(b => b.id === id || (b.riders || []).some(q => q.stack.some(c => c.id === id)))) this.scarfTails.delete(id);
      void W;
    }
    heldStack(b) { while (b.on) b = b.on; return b.held; }

    // Ease every colour toward the current snow's, so a change washes over the yard.
    mixPaint(world) {
      const to = LOOKS[world.snow] || LOOKS.packing, dt = clamp(world.time - (this.paintClock || 0), 0, .1); this.paintClock = world.time; this.snow = world.snow; this.sag = world.sag || 0;
      const want = [...to.ball, ...to.body, to.edge, to.powder].map(rgb), k = this.pal ? Math.min(1, dt * 5) : 1;
      this.pal = want.map((c, i) => c.map((v, j) => this.pal ? this.pal[i][j] + (v - this.pal[i][j]) * k : v));
      const c = this.pal.map(css); this.paint = { ball: c.slice(0, 4), body: c.slice(4, 7), edge: c[7], powder: c[8] };
    }
    // Static: strips of the picture near a few people slip sideways, small and
    // brief, never the whole screen. Not at all with less motion on.
    drawNoise(world) {
      const g = this.g, k = this.k, W = this.W;
      g.save(); g.globalAlpha = .1; g.fillStyle = '#00140a'; for (let y = this.top; y < H; y += 5) g.fillRect(0, y, W, 2); g.restore();
      if (this.quiet) return;
      const beat = Math.floor(world.time * 9);
      for (const b of world.balls) {
        if (b.held || !(b.on || b.above)) continue;
        const roll = Math.sin(b.id * 91.7 + beat * 13.3); if (roll < (b.glitch > 0 ? -.2 : .93)) continue;
        const h = b.r * .5, y = b.y - b.r + (roll * 7 % 1 + 1) % 1 * b.r * 1.5, x = b.x - b.r * 1.5, w = b.r * 3, off = (roll > .97 ? -1 : 1) * b.r * .3;
        const sx = clamp(x, 0, W - 2), sw = Math.min(w, W - sx), sy = Math.max(this.top, y);
        g.drawImage(this.canvas, sx * k, (sy - this.top) * k, sw * k, h * k, sx + off, sy, sw, h);
        g.globalAlpha = .28; g.fillStyle = NOISE[b.id % 2]; g.fillRect(sx + off, sy, sw * .8, 2); g.globalAlpha = 1;
      }
    }
    drawFlakes(world, near) {
      const g = this.g, L = this.lamp;
      if (world.snow === 'static') { // pixels
        for (const f of world.flakes) {
          if ((f.z > .85) !== near) continue;
          const s = near ? 5 : 3; g.globalAlpha = near ? .8 : .45; g.fillStyle = f.star ? '#ffe6bd' : NOISE[Math.floor(f.p * 7) % 4]; g.fillRect(Math.round(f.x / s) * s, Math.round(f.y / s) * s, s, s);
        }
        g.globalAlpha = 1; return;
      }
      for (const f of world.flakes) {
        if ((f.z > .85) !== near) continue;
        const lit = Math.exp(-((f.x - L.x) ** 2 + (f.y - L.y) ** 2) / 70000) * (1 - this.night);
        g.globalAlpha = Math.min(1, (near ? .5 : .28) + lit * .7);
        g.fillStyle = lit > .3 ? '#ffe6bd' : '#c9d8f2';
        const r = f.z * 1.75, sx = clamp(f.vx * .004, -5, 5), sy = clamp((f.vy - 60) * .004, -5, 5);
        g.beginPath(); g.ellipse(f.x, f.y, r + Math.hypot(sx, sy), r, Math.atan2(sy, sx), 0, 7); g.fill();
      }
      g.globalAlpha = 1;
    }
    drawPowder(world) {
      const g = this.g;
      g.fillStyle = this.paint.powder;
      if (world.snow === 'static') { for (const p of world.powder) g.fillRect(Math.round(p.x / 4) * 4, Math.round(p.y / 4) * 4, 4, 4); return; }
      for (const p of world.powder) { g.globalAlpha = Math.min(1, .55 + p.r * .13); g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fill(); }
      g.globalAlpha = 1;
    }

    drawDrift(world) {
      const g = this.g, h = world.h, n = h.length, L = this.lamp, W = world.W;
      // Round the shape off a little: loose snow has no corners.
      const soft = [.2, .17, .12, .07, .04], skin = new Float32Array(n);
      for (let i = 0; i < n; i++) { let v = h[i] * soft[0]; for (let k = 1; k < 5; k++) v += (h[Math.max(0, i - k)] + h[Math.min(n - 1, i + k)]) * soft[k]; skin[i] = H - v; }
      // Something is moving under there. It is only a bulge in the drawing.
      if (world.lump) for (let i = 0; i < n; i++) { const d = (i * COL - world.lump.x) / 25; if (d * d < 9) skin[i] -= 17 * Math.exp(-d * d) * (1 + .12 * Math.sin(world.time * 9)); }
      if (world.snow === 'static') for (let i = 0; i < n; i += 4) { const y = Math.round(skin[i] / 8) * 8; for (let q = i; q < Math.min(n, i + 4); q++) skin[q] = y; }
      const at = i => skin[i], line = () => { g.beginPath(); for (let i = 0; i < n; i++) g.lineTo(i * COL, skin[i]); };
      const top = Math.min(...skin);
      // The very edge is half air. A few faint wide strokes blur it into the night.
      g.lineJoin = 'round'; g.strokeStyle = this.paint.edge; line();
      for (const [w, a] of [[11, .07], [7.5, .1], [4.5, .16], [2, .25]]) { g.globalAlpha = a; g.lineWidth = w; g.stroke(); }
      g.globalAlpha = 1;
      line(); g.lineTo(W, H + 4); g.lineTo(0, H + 4); g.closePath();
      const body = g.createLinearGradient(0, top, 0, H);
      [0, .35, 1].forEach((q, i) => body.addColorStop(q, this.paint.body[i]));
      g.fillStyle = body; g.fill();
      g.save(); g.clip();
      const pool = g.createRadialGradient(L.x, top + 10, 10, L.x, top + 10, Math.min(620, W * .75));
      pool.addColorStop(0, 'rgba(255,228,178,.95)'); pool.addColorStop(.3, 'rgba(255,218,170,.55)'); pool.addColorStop(1, 'rgba(255,210,160,0)');
      g.globalAlpha = 1 - this.night; g.fillStyle = pool; g.fillRect(0, top - 5, W, H - top + 10);
      g.globalAlpha = .8;
      for (let x = 0; x < W; x += 160) for (let y = Math.floor(top / 160) * 160; y < H; y += 160) g.drawImage(this.speck, x, y, 160, 160);
      g.globalAlpha = 1;
      // Light by slope: snow tipped toward the lamp glows, snow tipped away
      // falls into blue. Smooth from column to column, so nothing has an edge.
      // Drawn on whole screen pixels, or the strips would show their seams.
      const k = this.k, px = i => Math.round(i * COL * k), shade = this.shadows(world, skin), tips = new Float32Array(n);
      for (let i = 0; i < n; i++) tips[i] = (skin[Math.min(n - 1, i + 5)] - skin[Math.max(0, i - 5)]) / (COL * 10) * clamp((L.x - i * COL) / 90, -1, 1);
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
      for (let i = 0; i < n - 1; i++) {
        let tip = 0; for (let q = -6; q <= 6; q++) tip += tips[clamp(i + q, 0, n - 1)] / 13; // no sudden starts
        const y = Math.floor((Math.min(skin[i], skin[i + 1]) - 2 - this.top) * k), x = px(i), w = px(i + 1) - x, lit = 1 - this.night * .45;
        g.globalAlpha = clamp(.42 + tip * .55, .1, .85) * lit * (1 - shade.dark[i] * .75); g.drawImage(this.glowDown, x, y, w, 46 * k);
        if (tip < 0) { g.globalAlpha = Math.min(.5, tip * tip * 1.6 - tip * .25) * lit; g.drawImage(this.shadeDown, x, y, w, 95 * k); }
        if (shade.dark[i] > .01) { g.globalAlpha = shade.dark[i] * .62 * lit; g.drawImage(this.shadeDown, x, y, w, shade.deep[i] * k); }
      }
      g.restore(); g.globalAlpha = 1;
      g.restore();
      // A few glints that wink as time passes. Skipped under reduced motion.
      if (!this.quiet) for (let i = 7; i < n; i += 13) {
        const t = Math.sin(world.time * 1.3 + i * 12.9);
        if (t > .93) { g.fillStyle = `rgba(255,255,255,${(t - .93) * 13})`; g.fillRect(i * COL, at(i) + 6 + (i * 37 % 46), 2, 2); }
      }
    }

    // How dark each column is, and how far down it reaches. A shadow is fullest
    // at the feet and thins out away from the lamp, longer the further off
    // someone stands. Where two cross, the darker one wins; they never add up.
    shadows(world, skin) {
      const L = this.lamp, n = skin.length, dark = new Float32Array(n), deep = new Float32Array(n).fill(30), ease = t => t * t * (3 - 2 * t);
      for (const b of world.balls) {
        if (b.on || b.pop < .3) continue;
        const s = skin[clamp(Math.round(b.x / COL), 0, n - 1)], gap = Math.max(0, s - b.y - b.r), crown = world.topOf(b), top = crown.y - crown.r, tall = s - top - gap;
        if (gap > 150 || tall < 4) continue;
        const foot = Math.min(b.r, tall), run = clamp((b.x - L.x) * (s - top) / Math.max(60, top - L.y), -1.7 * tall, 1.7 * tall) * (1 - this.night);
        const left = foot * 1.15 + Math.max(0, -run), right = foot * 1.15 + Math.max(0, run);
        for (let i = Math.max(0, Math.ceil((b.x - left) / COL)); i < n && i * COL < b.x + right; i++) {
          const d = i * COL - b.x, v = ease(1 - Math.abs(d) / (d < 0 ? left : right)) ** .7 * (1 - gap / 150);
          if (v > dark[i]) { dark[i] = v; deep[i] = 26 + b.r * .7 * v; }
        }
      }
      return { dark, deep };
    }
    drawLooseHat(h) {
      const lift = h.kind === 'earmuffs' ? .35 : .85; // draw the hat where it is, not where a head would be
      this.g.save(); this.g.translate(h.x, h.y); this.g.rotate(h.angle); this.drawHat(h, 0, h.size * lift, h.size, 0); this.g.restore();
    }
    drawLampHats(world) { if (this.scene && world.lamp) world.lamp.hats.forEach((h, i) => this.drawHat(h, this.lamp.x, this.lamp.y - 15 - i * 13, 25, i * .09)); }
    // Whatever the lamp is wearing colours everything it lights.
    drawTint(world) {
      const hat = world.lamp && world.lamp.hats[0]; if (!hat || hat.kind === 'bucket' || this.night > .95) return;
      const g = this.g, L = this.lamp, col = SCARVES[hat.col], R = Math.max(560, this.W * .6), f = g.createRadialGradient(L.x, L.y, 12, L.x, L.y, R);
      f.addColorStop(0, col + 'e0'); f.addColorStop(.35, col + '80'); f.addColorStop(1, col + '00');
      g.save(); g.globalCompositeOperation = 'soft-light'; g.globalAlpha = 1 - this.night; g.fillStyle = f; g.fillRect(0, this.top, this.W, H - this.top);
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = .13 * (1 - this.night); g.fillRect(0, this.top, this.W, H - this.top); g.restore();
    }
    // Snowballs leave a mark on the fence that slides down and fades.
    splat(x, y, r) { this.splats.push({ x, y, r, t: 0, bits: Array.from({ length: 7 }, () => [(Math.random() - .5) * 2.6, (Math.random() - .5) * 2.2, .25 + Math.random() * .5]) }); if (this.splats.length > 24) this.splats.shift(); }
    drawSplats(world) {
      const g = this.g, dt = clamp(world.time - (this.splatClock || 0), 0, .1); this.splatClock = world.time; g.fillStyle = '#dbe5f6';
      for (const s of this.splats) {
        s.t += dt; g.globalAlpha = .85 * clamp(1 - s.t / 22, 0, 1); const y = s.y + s.t * s.t * .06;
        g.beginPath(); g.arc(s.x, y, s.r * .95, 0, 7); g.fill();
        for (const [dx, dy, k] of s.bits) { g.beginPath(); g.arc(s.x + dx * s.r, y + dy * s.r, s.r * k, 0, 7); g.fill(); }
      }
      this.splats = this.splats.filter(s => s.t < 22); g.globalAlpha = 1;
    }
    // People stuck to a rolling ball turn with it. The lamp is turned the other
    // way while they are drawn, so the light on them stays honest.
    drawRiders(world, B) {
      const g = this.g, L = this.lamp;
      for (const s of B.riders) {
        const a = B.angle - s.from, dx = L.x - B.x, dy = L.y - B.y, c = Math.cos(-a), n = Math.sin(-a);
        g.save(); g.translate(B.x, B.y); g.rotate(a); this.lamp = { x: dx * c - dy * n, y: dx * n + dy * c };
        this.drawStack(world, s.stack[0]); this.lamp = L; g.restore();
      }
    }
    drawIce(b) {
      const g = this.g, r = b.r; g.save(); g.translate(b.x, b.y); g.beginPath(); g.arc(0, 0, r * 1.01, 0, 7); g.clip(); g.globalAlpha = b.ice;
      const f = g.createLinearGradient(-r, -r, r, r); f.addColorStop(0, 'rgba(214,244,255,.75)'); f.addColorStop(.5, 'rgba(96,178,226,.62)'); f.addColorStop(1, 'rgba(38,92,160,.75)');
      g.fillStyle = f; g.fillRect(-r, -r, r * 2, r * 2); g.rotate(b.angle); g.strokeStyle = 'rgba(240,252,255,.6)'; g.lineWidth = 1.6;
      for (let i = 0; i < 6; i++) { const a = i * 1.05 + b.seed; g.beginPath(); g.moveTo(Math.cos(a) * r, Math.sin(a) * r); g.lineTo(Math.cos(a + .3) * r * .62, Math.sin(a + .3) * r * .62); g.lineTo(Math.cos(a - .1) * r * .3, Math.sin(a - .1) * r * .3); g.stroke(); }
      g.rotate(-b.angle); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = r * .07; g.lineCap = 'round'; g.beginPath(); g.arc(0, 0, r * .8, Math.PI * 1.15, Math.PI * 1.42); g.stroke(); g.restore();
    }
    // The way out. The light in there is not ours: it is the arcade's.
    drawHole(world) {
      const o = world.hole; if (!o) return;
      const g = this.g, k = this.ease(o.open) * Math.min(1, o.left), x = o.x, y = world.surface(x) + 60, t = world.time, buzz = this.quiet ? 1 : .8 + .2 * Math.sin(t * 13) * Math.sin(t * 7.3);
      if (k <= 0) return;
      g.save(); g.translate(x, y); g.scale(k, k);
      const spill = g.createRadialGradient(0, -14, 6, 0, -14, 92); spill.addColorStop(0, `rgba(0,255,42,${.4 * buzz})`); spill.addColorStop(.5, `rgba(250,84,15,${.16 * buzz})`); spill.addColorStop(1, 'rgba(250,84,15,0)');
      g.fillStyle = spill; g.fillRect(-92, -106, 184, 184);
      const arch = q => { g.beginPath(); g.moveTo(-29 * q, 6); g.lineTo(-29 * q, -18); g.arc(0, -18, 29 * q, Math.PI, 0); g.lineTo(29 * q, 6); g.closePath(); };
      arch(1.14); g.fillStyle = '#d5e1f4'; g.fill(); arch(1); g.fillStyle = '#0a0a0d'; g.fill(); g.clip();
      for (let i = 0; i < 4; i++) { const q = 1 - ((i + (this.quiet ? 0 : t * .7)) % 4) / 4; arch(q * .95); g.strokeStyle = i % 2 ? '#00ff2a' : '#fa540f'; g.globalAlpha = (1 - q * .6) * buzz; g.lineWidth = 2; g.stroke(); }
      g.restore();
    }
    // Snow skimming the drift: short streaks, longer when the wind is up.
    drawGrains(world) {
      const g = this.g, L = this.lamp; g.lineCap = 'round';
      for (const q of world.grains) {
        const lit = Math.exp(-((q.x - L.x) ** 2) / 90000) * (1 - this.night), len = clamp(q.v * .045, -16, 16);
        g.globalAlpha = Math.min(1, q.age * 5) * (.35 + q.z * .45); g.strokeStyle = lit > .3 ? '#fff0d2' : '#e4ecfa'; g.lineWidth = .9 + q.z * 1.2;
        g.beginPath(); g.moveTo(q.x - len, q.y + 1); g.lineTo(q.x, q.y); g.stroke();
      }
      g.globalAlpha = 1;
    }

    // Slightly lumpy, never a perfect circle: hands made these.
    lump(b, r) {
      const g = this.g; g.beginPath();
      for (let i = 0; i <= 44; i++) {
        const a = i / 44 * Math.PI * 2, q = r * (1 + .018 * Math.sin(a * 3 + b.seed) + .014 * Math.sin(a * 5 + b.seed * 2.3));
        g.lineTo(Math.cos(a) * q, Math.sin(a) * q);
      }
      g.closePath();
    }
    drawBall(b) {
      const g = this.g, L = this.lamp, r = b.r * this.ease(b.pop);
      if (r < 1) return;
      const d = Math.hypot(L.x - b.x, L.y - b.y) || 1, lx = (L.x - b.x) / d, ly = (L.y - b.y) / d, warm = clamp(1.25 - d / 900, .25, 1);
      g.save(); g.translate(b.x, b.y); g.save(); g.rotate(b.angle); this.lump(b, r); g.restore();
      const lit = g.createRadialGradient(lx * r * .5, ly * r * .5 - r * .12, r * .08, lx * r * .12, ly * r * .12, r * 1.16);
      const c = this.paint.ball;
      lit.addColorStop(0, warm > .55 && this.snow !== 'static' ? '#fff3da' : c[0]); lit.addColorStop(.42, c[1]); lit.addColorStop(.78, c[2]); lit.addColorStop(1, c[3]);
      if (this.snow === 'powder') {
        // No firm edge: the ball is painted a little small, then faded outward
        // in many faint steps of its own light, too fine to see one by one.
        const path = q => { g.save(); g.rotate(b.angle); this.lump(b, r * q); g.restore(); };
        g.fillStyle = g.strokeStyle = lit; path(.95); g.lineJoin = 'round';
        for (let i = 10; i > 0; i--) { g.globalAlpha = .03 + .035 * (10 - i); g.lineWidth = r * .022 * i; g.stroke(); }
        g.globalAlpha = 1;
      }
      g.fillStyle = lit; g.fill(); g.clip();
      g.save(); g.rotate(b.angle); g.globalAlpha = this.snow === 'ice' ? .25 : 1; g.drawImage(this.speck, -r * 1.05, -r * 1.05, r * 2.1, r * 2.1); g.restore();
      if (this.snow === 'ice' || this.snow === 'slush') { // a highlight on the lamp side, sharp or dull
        const a = Math.atan2(ly, lx), icy = this.snow === 'ice'; g.strokeStyle = icy ? 'rgba(255,255,255,.85)' : 'rgba(225,240,248,.35)'; g.lineWidth = r * (icy ? .075 : .13); g.lineCap = 'round'; g.beginPath(); g.arc(0, 0, r * .8, a - .42, a + .3); g.stroke();
      }
      g.restore();
    }
    ease(t) { if (t <= 0) return 0; if (t >= 1) return 1; const q = t - 1; return 1 + 2.4 * q * q * q + 1.4 * q * q; }

    drawStack(world, rootBall) {
      const s = world.stackOf(rootBall), top = s[s.length - 1];
      // Slush squashes everyone: wider, shorter, from the feet of each ball.
      const g = this.g, sag = world.sag || 0, squash = b => { g.save(); if (sag > .01) { const y = b.y + b.r * .8; g.translate(b.x, y); g.scale(1 + .13 * sag, 1 - .17 * sag); g.translate(-b.x, -y); } };
      for (let i = 0; i < s.length; i++) {
        const b = s[i];
        if (s.length > 1 && i === Math.max(0, s.length - 2)) this.drawArms(world, b, top);
        if (b.riders) this.drawRiders(world, b);
        squash(b); this.drawBall(b); g.restore(); if (b.ice) this.drawIce(b);
        if (s.length > 1 && i > 0 && i < s.length - 1 || s.length === 2 && i === 0) this.drawButtons(b, top.look);
      }
      if (s.length > 2) this.drawScarf(world, top, s[s.length - 2]);
      squash(top);
      if (top.face > .02) this.drawFace(world, top);
      const hats = world.antics ? top.hats : s.length > 2 && top.face > .5 && HATS[top.hat] !== 'none' ? [{ kind: HATS[top.hat], col: (top.scarf + 2) % 5 }] : [];
      if (top.pop >= 1) hats.forEach((h, i) => {
        const lean = i ? Math.sin(i * 2.1 + top.seed + world.time * .8) * .07 * i : 0, a = top.angle + lean, up = top.r * .5 * i;
        this.drawHat(h, top.x + Math.sin(a) * up, top.y - Math.cos(a) * up, top.r * (1 - i * .03), a);
      });
      if (top.cap > .06 && hats.length < 2) this.drawCap(top, hats.length ? hats[0].kind : 'none');
      g.restore();
    }
    drawArms(world, b, top) {
      if (b.pop < 1) return;
      const g = this.g, wave = Math.sin(world.time * 2 + b.seed) * .05, up = world.floating > 0 ? -.9 : top.wary || top.mood === 'delight' ? -.75 : top.mood === 'glare' ? .25 : -.28 - top.flinch * .5;
      g.strokeStyle = TWIG; g.lineCap = 'round';
      for (const side of [-1, 1]) {
        g.save(); g.translate(b.x + side * b.r * .82, b.y - b.r * .15); g.scale(side, 1); g.rotate(up + wave * side);
        const l = b.r * .95; g.lineWidth = Math.max(2, b.r * .085);
        g.beginPath(); g.moveTo(-4, 0); g.quadraticCurveTo(l * .5, l * .1, l, -l * .06); g.stroke();
        g.lineWidth *= .7; g.beginPath(); g.moveTo(l * .68, l * .02); g.lineTo(l * .95, -l * .34); g.moveTo(l * .74, l * .01); g.lineTo(l * 1.02, l * .2); g.stroke();
        g.restore();
      }
    }
    drawButtons(b, look) {
      if (b.pop < 1) return;
      const g = this.g; g.fillStyle = COAL;
      for (const k of [.02, .38]) { g.beginPath(); g.arc(b.x + look * b.r * .22, b.y + b.r * k, Math.max(1.6, b.r * .062), 0, 7); g.fill(); }
    }
    // Two verlet points per tail, so scarves answer wind and sudden moves.
    drawScarf(world, head, body) {
      if (head.pop < 1) return;
      const g = this.g, col = SCARVES[head.scarf], x = (head.x + body.x) / 2, y = head.y + head.r * .82, w = head.r * .92, t = head.r * .36;
      let tail = this.scarfTails.get(head.id);
      const ax = x + w * .42, ay = y + t * .2, seg = head.r * .52;
      if (!tail || Math.hypot(tail[0].x - ax, tail[0].y - ay) > 200) { tail = [1, 2].map(i => ({ x: ax, y: ay + seg * i, px: ax, py: ay + seg * i })); this.scarfTails.set(head.id, tail); }
      const air = world.airAt(x, y); let px = ax, py = ay;
      for (const p of tail) {
        const vx = (p.x - p.px) * .9, vy = (p.y - p.py) * .9; p.px = p.x; p.py = p.y;
        p.x += vx + air.x * .0035 + world.breeze * .0022 + (this.quiet ? 0 : Math.sin(world.time * 1.7 + head.seed) * .06) + world.tilt * .5; p.y += vy + .42;
        const dx = p.x - px, dy = p.y - py, d = Math.hypot(dx, dy) || 1; p.x = px + dx / d * seg; p.y = py + dy / d * seg; px = p.x; py = p.y;
      }
      g.lineCap = 'butt'; g.lineJoin = 'round'; g.strokeStyle = col; g.lineWidth = t * .95;
      g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(tail[0].x, tail[0].y, tail[1].x, tail[1].y); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,.2)'; g.setLineDash([t * .2, t * .3]); g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(tail[0].x, tail[0].y, tail[1].x, tail[1].y); g.stroke(); g.setLineDash([]);
      g.lineCap = 'round'; g.strokeStyle = col; g.lineWidth = t;
      g.beginPath(); g.moveTo(x - w * .78, y - t * .22); g.quadraticCurveTo(x, y + t * .75, x + w * .78, y - t * .22); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = t * .2;
      g.beginPath(); g.moveTo(x - w * .7, y - t * .35); g.quadraticCurveTo(x, y + t * .5, x + w * .7, y - t * .35); g.stroke();
    }
    // Which face: what is happening, then a grudge, then the dark, then habit.
    moodOf(b) {
      if (b.wary) return 'gasp';
      if (b.mood && FACES[b.mood]) return b.mood;
      if (b.flinch > .35) return 'gasp';
      if (b.wrong) return 'glare';
      if (this.sag > .45) return 'sad';
      if (this.snow === 'ice') return 'cold';
      if (this.night > .9) return 'awe';
      if (b.cap >= 1 && !b.hats.length) return 'cold';
      return RESTING[Math.floor(b.seed) % RESTING.length];
    }
    drawFace(world, b) {
      if (b.pop < 1) return;
      const g = this.g, r = b.r, q = this.ease(b.face), look = b.look, [eyes, brows, mouth] = FACES[this.moodOf(b)];
      const lift = this.dark ? .17 * this.night : 0, shiver = this.moodOf(b) === 'cold' && !this.quiet ? Math.sin(world.time * 38) * r * .012 : 0;
      g.save(); g.translate(b.x + shiver, b.y); g.rotate(b.angle); g.translate(0, -r * lift); g.scale(q, q);
      const cx = look * r * .3, blink = b.blink < 0, coal = (x, y, k = .045) => { g.beginPath(); g.arc(x, y, r * k, 0, 7); g.fill(); };
      g.fillStyle = g.strokeStyle = COAL; g.lineCap = g.lineJoin = 'round'; g.lineWidth = Math.max(1.3, r * .065);
      for (const s of [-1, 1]) {
        const x = cx + s * r * .3, y = -r * .2, w = r * .1;
        g.beginPath();
        if (eyes === 'x') { g.moveTo(x - w, y - w); g.lineTo(x + w, y + w); g.moveTo(x + w, y - w); g.lineTo(x - w, y + w); g.stroke(); }
        else if (eyes === 'arc') { g.arc(x, y + w * .6, w * 1.15, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
        else {
          const tall = blink ? .12 : eyes === 'wide' ? 1.45 : 1; g.ellipse(x, y, r * .085, r * .1 * tall, 0, 0, 7); g.fill();
          if (eyes === 'half' && !blink) { g.save(); g.lineWidth = r * .1; g.strokeStyle = '#dfe7f5'; g.beginPath(); g.moveTo(x - w * 1.1, y - w * .75); g.lineTo(x + w * 1.1, y - w * .75); g.stroke(); g.restore(); g.beginPath(); g.moveTo(x - w * 1.1, y - w * .15); g.lineTo(x + w * 1.1, y - w * .15); g.lineWidth = r * .04; g.stroke(); g.lineWidth = Math.max(1.3, r * .065); }
        }
        // Brows are twigs. Slant toward the nose is cross, away is worried.
        const slant = brows === 'angry' ? .11 : brows === 'worried' ? -.1 : 0, high = brows === 'one' ? (s > 0 ? .47 : 0) : brows ? (brows === 'angry' ? .37 : .43) : 0;
        if (high) { g.save(); g.strokeStyle = TWIG; g.beginPath(); g.moveTo(x - s * r * .13, -r * (high - slant)); g.lineTo(x + s * r * .14, -r * (high + slant * .7)); g.stroke(); g.restore(); }
      }
      const my = r * .46;
      if (mouth === 'smile') for (let i = -2; i <= 2; i++) coal(cx + i * r * .135, my - i * i * r * .028);
      else if (mouth === 'frown') for (let i = -2; i <= 2; i++) coal(cx + i * r * .125, my + r * .03 + i * i * r * .026);
      else if (mouth === 'flat') for (let i = -2; i <= 2; i++) coal(cx + i * r * .13, my);
      else if (mouth === 'smirk') for (let i = -2; i <= 2; i++) coal(cx + i * r * .125, my - Math.max(0, i + .5) ** 2 * r * .026);
      else if (mouth === 'wave') { g.beginPath(); for (let i = 0; i <= 12; i++) g.lineTo(cx + (i / 12 - .5) * r * .58, my + Math.sin(i * 1.57 + world.time * 3) * r * .05); g.stroke(); }
      else if (mouth === 'grin') { g.beginPath(); g.moveTo(cx - r * .27, my - r * .08); g.quadraticCurveTo(cx, my - r * .02, cx + r * .27, my - r * .08); g.quadraticCurveTo(cx + r * .2, my + r * .2, cx, my + r * .2); g.quadraticCurveTo(cx - r * .2, my + r * .2, cx - r * .27, my - r * .08); g.fill(); }
      else { g.beginPath(); g.ellipse(cx, my, r * (mouth === 'oh' ? .1 : .055), r * (mouth === 'oh' ? .14 : .06), 0, 0, 7); g.fill(); }
      const tip = look * r * .72, nx = cx + look * r * .05;
      g.fillStyle = CARROT; g.beginPath(); g.moveTo(nx - r * .02, -r * .03); g.lineTo(nx + tip + (look < 0 ? -1 : 1) * r * .12, r * .14); g.lineTo(nx, r * .23); g.quadraticCurveTo(nx - r * .13, r * .1, nx - r * .02, -r * .03); g.fill();
      g.restore();
    }
    // Hats are drawn as if on a head of radius r centred at x, y.
    drawHat(h, x, y, r, angle) {
      const kind = h.kind, g = this.g, col = SCARVES[h.col];
      g.save(); g.translate(x, y); g.rotate(angle + (kind === 'bucket' ? .16 : 0));
      if (kind === 'beanie') {
        g.fillStyle = col; g.beginPath(); g.moveTo(-r * .86, -r * .5); g.bezierCurveTo(-r * .8, -r * 1.5, r * .8, -r * 1.5, r * .86, -r * .5); g.quadraticCurveTo(0, -r * .82, -r * .86, -r * .5); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = r * .2; g.lineCap = 'round'; g.beginPath(); g.moveTo(-r * .84, -r * .53); g.quadraticCurveTo(0, -r * .86, r * .84, -r * .53); g.stroke();
        g.fillStyle = '#f2f5fb'; g.beginPath(); g.arc(0, -r * 1.3, r * .23, 0, 7); g.fill();
      } else if (kind === 'bucket') {
        g.fillStyle = '#8795a6'; g.beginPath(); g.moveTo(-r * .66, -r * .62); g.lineTo(-r * .47, -r * 1.5); g.lineTo(r * .47, -r * 1.5); g.lineTo(r * .66, -r * .62); g.quadraticCurveTo(0, -r * .84, -r * .66, -r * .62); g.fill();
        g.fillStyle = 'rgba(255,240,210,.5)'; g.beginPath(); g.moveTo(r * .3, -r * .72); g.lineTo(r * .24, -r * 1.48); g.lineTo(r * .39, -r * 1.48); g.lineTo(r * .52, -r * .67); g.fill();
        g.strokeStyle = '#5d6a7a'; g.lineWidth = r * .07; g.beginPath(); g.moveTo(-r * .66, -r * .62); g.quadraticCurveTo(0, -r * .84, r * .66, -r * .62); g.stroke();
      } else {
        g.strokeStyle = '#2b3444'; g.lineWidth = r * .1; g.beginPath(); g.arc(0, 0, r * 1.04, Math.PI * 1.06, Math.PI * 1.94); g.stroke();
        g.fillStyle = col; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * r * .98, -r * .06, r * .2, r * .31, 0, 0, 7); g.fill(); }
      }
      g.restore();
    }
    drawCap(b, hat) {
      const g = this.g, r = b.r, lift = hat === 'beanie' ? 1.45 : hat === 'bucket' ? 1.48 : .93, w = r * (hat === 'none' || hat === 'earmuffs' ? .72 : .4), t = r * .32 * b.cap;
      g.save(); g.translate(b.x, b.y); g.rotate(b.angle); g.fillStyle = '#f6f9ff';
      g.beginPath(); g.moveTo(-w, -r * lift + w * .28); g.quadraticCurveTo(0, -r * lift - t * 2.2, w, -r * lift + w * .28); g.quadraticCurveTo(0, -r * lift + w * .02, -w, -r * lift + w * .28); g.fill(); g.restore();
    }
    drawPerch(world, b, o) {
      const g = this.g; g.strokeStyle = 'rgba(255,226,170,.85)'; g.lineWidth = 2; g.setLineDash([5, 7]);
      g.beginPath(); g.arc(o.x, o.y - world.reach(o.r, b.r), b.r, 0, 7); g.stroke(); g.setLineDash([]);
    }
  }
  root.PackingSnow.SnowRenderer = SnowRenderer;
})(window);
