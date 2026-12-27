/* Packing Snow: sound, all synthesized. Snow is mostly filtered noise: a
   crunch is many tiny grains, a splat is a thump plus a burst, wind is
   its own soft voice (buildWind). It listens to world.events, so new events only need a line. */
(function (root) {
  'use strict';
  const clamp = root.PackingSnow.clamp;
  class SnowAudio {
    constructor() { this.enabled = false; this.volume = .7; this.last = {}; this.voices = 0; }
    async start() {
      const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return false;
      if (!this.ctx) {
        const c = this.ctx = new AC(); this.master = c.createGain(); this.master.gain.value = 0;
        const squash = c.createDynamicsCompressor(); this.master.connect(squash).connect(c.destination);
        this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
        const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        this.buildWind(c);
      }
      this.enabled = true; await this.ctx.resume(); this.setVolume(this.volume); return true;
    }
    // Wind is not hiss. It is a low, wide rush that swells and dies away over
    // seconds, with a little air on top. Two layers of soft noise run the whole
    // time; update() leans on them slowly. Left and right differ, so it has width.
    buildWind(c) {
      const secs = 13, n = c.sampleRate * secs, seam = c.sampleRate, buf = this.windNoise = c.createBuffer(2, n, c.sampleRate); // long, so no loop to notice
      for (let ch = 0; ch < 2; ch++) {
        const raw = new Float32Array(n + seam), d = buf.getChannelData(ch); let a = 0, b = 0, e = 0;
        for (let i = 0; i < raw.length; i++) { // pink noise: equal weight per octave, like weather
          const w = Math.random() * 2 - 1; a = .99765 * a + w * .099046; b = .963 * b + w * .2965164; e = .57 * e + w * 1.0526913; raw[i] = (a + b + e + w * .1848) * .16;
        }
        for (let i = 0; i < n; i++) { const q = Math.min(1, i / seam); d[i] = raw[i] * Math.sqrt(q) + (q < 1 ? raw[n + i] * Math.sqrt(1 - q) : 0); } // blend the end into the start
      }
      const voice = (type, freq, q, rate) => {
        const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); src.buffer = buf; src.loop = true; src.playbackRate.value = rate;
        f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; src.connect(f).connect(g).connect(this.master); src.start(); return { f, g };
      };
      this.windBody = voice('lowpass', 260, .3, 1); this.windAir = voice('bandpass', 620, .5, .83);
      this.slideHiss = voice('lowpass', 1500, .3, 1.13); // snow sliding down a slope: not wind, so on its own
      this.gust = 0;
    }
    setVolume(v) { this.volume = v; if (this.ctx) this.master.gain.setTargetAtTime(this.enabled ? v : 0, this.ctx.currentTime, .06); }
    mute() { this.enabled = false; this.setVolume(this.volume); }
    ready(key, gap) { const t = this.ctx.currentTime; if (t - (this.last[key] || -9) < gap) return false; this.last[key] = t; return true; }
    grain(when, len, freq, level, pan, type = 'bandpass', q = 1.4) {
      if (this.voices > 40) return;
      const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
      s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q; p.pan.value = pan;
      g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(level, when + .004); g.gain.exponentialRampToValueAtTime(.0001, when + len);
      s.connect(f).connect(g).connect(p).connect(this.master); s.start(when, Math.random() * 1.6, len + .02);
      this.voices++; s.onended = () => { this.voices--; p.disconnect(); };
    }
    // Packing snow squeaks a little. Grains bunch up; bigger balls sit lower.
    crunch(level, pan, r = 20, n = 7) {
      const t = this.ctx.currentTime, pitch = clamp(2600 - r * 26, 900, 2600);
      for (let i = 0; i < n; i++) this.grain(t + i * .011 + Math.random() * .012, .018 + Math.random() * .03, pitch * (.7 + Math.random() * .7), level * (.4 + Math.random() * .6), pan, 'bandpass', 3);
    }
    thump(level, pan, r) {
      const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(), f = clamp(150 - r * 1.3, 58, 150);
      o.frequency.setValueAtTime(f * 1.5, t); o.frequency.exponentialRampToValueAtTime(f * .7, t + .11); p.pan.value = pan;
      g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(.0001, t + .2);
      o.connect(g).connect(p).connect(this.master); o.start(t); o.stop(t + .22); o.onended = () => p.disconnect();
    }
    // One soft note that slides from a to b. The antics speak mostly in these.
    tone(a, b, len, level, pan, wait = 0, type = 'sine') {
      if (this.voices > 40) return;
      const c = this.ctx, t = c.currentTime + wait, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner();
      o.type = type; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + len); p.pan.value = pan;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + len);
      o.connect(g).connect(p).connect(this.master); o.start(t); o.stop(t + len + .02); this.voices++; o.onended = () => { this.voices--; p.disconnect(); };
    }
    hear(world) {
      if (!this.enabled) return;
      for (const e of world.events) {
        const pan = clamp(((e.x || 0) / world.W - .5) * 1.4, -.8, .8), t = this.ctx.currentTime;
        // The other snows answer in their own voice, over or instead of the crunch.
        const snow = world.snow, soft = ['pack', 'pluck', 'stack', 'land'].includes(e.type) && this.ready('kind', .06);
        if (e.type === 'snow') { const a = { packing: 392, powder: 660, slush: 196, ice: 1175, static: 220 }[e.name]; this.tone(a, a * 1.5, .22, .12, 0, 0, e.name === 'static' ? 'square' : 'sine'); }
        else if (e.type === 'slump') this.tone(300, 90, .7, .13, pan);
        else if (e.type === 'bonk') { if (this.ready('bonk', .08)) this.tone(880, 860, .12, .1, pan); }
        else if (e.type === 'swap') { this.tone(440, 110, .08, .05, pan, 0, 'square'); this.tone(165, 660, .08, .05, pan, .09, 'square'); }
        else if (soft && snow === 'ice') this.tone(1300 + Math.random() * 900, 1250, .16, .07, pan);
        else if (soft && snow === 'slush') this.tone(190, 85, .13, .16, pan);
        else if (soft && snow === 'static') this.tone(180 + Math.random() * 300, 140, .05, .04, pan, 0, 'square');
        if (e.type === 'pack') this.crunch(.3, pan, 14, 9);
        else if (e.type === 'roll') { if (this.ready('roll', .085)) this.crunch(clamp(e.speed / 2600, .05, .24), pan, e.r, 4); }
        else if (e.type === 'stack') { if (this.ready('stack', .05)) { this.crunch(.32, pan, 34, 8); this.thump(.16, pan, 30); } }
        else if (e.type === 'pluck') this.crunch(.26, pan, e.r, 6);
        else if (e.type === 'land') { if (this.ready('land', .07)) { this.thump(clamp(e.speed / 1500, .06, .4), pan, e.r); this.crunch(.13, pan, e.r, 5); } }
        else if (e.type === 'throw') this.grain(t, .16, 900, .07, pan, 'bandpass', .8);
        else if (e.type === 'hit') { this.thump(.55, pan, 22); this.grain(t, .13, 1500, .5, pan, 'lowpass', .5); }
        else if (e.type === 'pat') this.grain(t, .09, 1200, .28, pan, 'lowpass', .5);
        else if (e.type === 'crumble') { if (this.ready('crumble', .03)) { this.grain(t, .12 + e.r * .006, 1900 - e.r * 14, .24 + e.r * .004, pan, 'lowpass', .5); this.crunch(.2, pan, e.r, 10); } }
        else if (e.type === 'hop') { if (this.ready('hop', .06)) this.tone(210 + (34 - e.r) * 5, 330 + (34 - e.r) * 6, .09, .09, pan); }
        else if (e.type === 'settle') this.tone(300, e.wrong ? 190 : 450, .16, .12, pan);
        else if (e.type === 'hat' || e.type === 'lamphat') this.tone(330 + 70 * (e.count || 1), 420 + 90 * (e.count || 1), .12, .11, pan);
        else if (e.type === 'lamphit') { this.tone(1250, 1180, .5, .12, pan); this.grain(t, .1, 1500, .35, pan, 'lowpass', .5); }
        else if (e.type === 'gather') { if (this.ready('gather', .05)) { this.crunch(.35, pan, 50, 12); this.tone(170, 110, .18, .14, pan); } }
        else if (e.type === 'freeze') for (let i = 0; i < 7; i++) this.tone(1500 + i * 210, 1550 + i * 230, .22, .05, pan, i * .07);
        else if (e.type === 'poof') { this.thump(.7, pan, 60); this.grain(t, 1.1, 800, .6, pan, 'lowpass', .5); }
        else if (e.type === 'float') this.tone(90, 420, 2.4, .1, 0);
        else if (e.type === 'unfloat') this.tone(420, 80, .5, .13, 0);
        else if (e.type === 'lump') this.grain(t, 1.6, 130, .5, pan, 'lowpass', .7);
        else if (e.type === 'hole') { this.thump(.4, pan, 40); for (let i = 0; i < 4; i++) this.tone([220, 330, 277, 440][i], [220, 330, 277, 440][i], .09, .05, pan, .25 + i * .1, 'square'); }
        else if (e.type === 'lamp') { this.grain(t, .025, 3200, .3, pan, 'bandpass', 2); this.grain(t + .05, .02, 2100, .18, pan, 'bandpass', 2); }
        else if (e.type === 'shake') this.grain(t, .8, 700, .32, 0, 'bandpass', .5);
      }
    }
    update(world) {
      if (!this.enabled) return;
      const t = this.ctx.currentTime, dt = clamp(t - (this.heard || t), 0, .1), T = world.time; this.heard = t;
      // The weather, breathing. The waves never line up, so it does not repeat.
      const breath = .62 + .22 * Math.sin(T * .31) + .16 * Math.sin(T * .73 + 1.7) + .1 * Math.sin(T * 1.37 + .6);
      const hand = clamp(Math.hypot(world.wind.vx, world.wind.vy) / 2600, 0, 1), want = clamp(Math.abs(world.breeze) / 260, 0, 1) * breath + hand * .55;
      // Air has weight: it takes a moment to get going and longer to settle.
      this.gust += (want - this.gust) * (1 - Math.exp(-dt / (want > this.gust ? .45 : 1.5)));
      const w = clamp(this.gust, 0, 1.2);
      this.windBody.g.gain.setTargetAtTime(w * .2, t, .15); this.windBody.f.frequency.setTargetAtTime(190 + w * 260, t, .25);
      this.windAir.g.gain.setTargetAtTime(w * w * .09, t, .2); this.windAir.f.frequency.setTargetAtTime(480 + w * 260, t, .35);
      this.slideHiss.g.gain.setTargetAtTime(clamp((world.sliding || 0) / 1500, 0, .12), t, .09);
    }
    suspend() { if (this.ctx) this.ctx.suspend(); }
    resume() { if (this.ctx && this.enabled) this.ctx.resume(); }
  }
  root.PackingSnow.SnowAudio = SnowAudio;
})(window);
