'use strict';

const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const assert = require('node:assert/strict');

const elements = new Map();
const winListeners = {};
const docListeners = {};
let nextFrame = null;
let nowMs = 1000;

const gradient = { addColorStop() {} };
const drawing = new Proxy(
  {
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient
  },
  {
    get(target, prop) {
      return target[prop] ?? (() => {});
    },
    set(target, prop, val) {
      target[prop] = val;
      return true;
    }
  }
);

function makeElement(id) {
  if (elements.has(id)) return elements.get(id);
  const el = {
    id,
    tagName: id.includes('select') ? 'SELECT' : 'DIV',
    className: '',
    children: [],
    handlers: {},
    dataset: {},
    style: {},
    hidden: id === 'plaque' || id === 'field-notes',
    value: '75',
    checked: false,
    textContent: '',
    attrs: {},
    captured: new Set(),
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      remove(c) { this._set.delete(c); },
      toggle(c, force) {
        const next = typeof force === 'boolean' ? force : !this._set.has(c);
        if (next) this._set.add(c);
        else this._set.delete(c);
        return next;
      },
      contains(c) { return this._set.has(c); }
    },
    appendChild(child) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    },
    set innerHTML(v) {
      if (v === '') this.children = [];
    },
    addEventListener(name, fn) {
      this.handlers[name] = fn;
    },
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    getAttribute(k) {
      return this.attrs[k];
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 720 }),
    getContext: () => drawing,
    focus() {},
    click() {
      this.emit('click');
    },
    closest(selector) {
      if (selector === '.organ-key' && String(this.className).includes('organ-key')) return this;
      return null;
    },
    setPointerCapture(id) { this.captured.add(id); },
    emit(type, ev = {}) {
      this.handlers[type]?.({
        target: this,
        preventDefault() {},
        ...ev
      });
    }
  };
  elements.set(id, el);
  return el;
}

let hoveredKeyIndex = 0;

const context = {
  console,
  Math,
  setTimeout: (fn) => { fn(); return 1; },
  clearTimeout: () => {},
  performance: { now: () => nowMs },
  window: null,
  document: {
    hidden: false,
    getElementById: (id) => makeElement(id),
    createElement: (tag) => {
      const e = makeElement('dyn_' + Math.random());
      e.tagName = tag.toUpperCase();
      return e;
    },
    elementFromPoint: () => {
      const keybed = makeElement('keybed');
      return keybed.children[hoveredKeyIndex] || null;
    },
    addEventListener: (k, fn) => { docListeners[k] = fn; }
  },
  matchMedia: () => ({ matches: false }),
  requestAnimationFrame: (fn) => { nextFrame = fn; }
};

context.window = {
  devicePixelRatio: 1,
  addEventListener: (k, fn) => { winListeners[k] = fn; },
  matchMedia: context.matchMedia,
  Stalacpipe: {}
};

vm.createContext(context);
for (const file of ['physics.js', 'audio.js', 'render.js', 'main.js']) {
  const code = fs.readFileSync(path.join(__dirname, file), 'utf8');
  vm.runInContext(code, context, { filename: file });
}

const app = context.window.stalacpipeApp;
const canvas = makeElement('cavern');
const keybed = makeElement('keybed');

function stepFrames(count = 1) {
  for (let i = 0; i < count; i++) {
    nowMs += 1000 / 60;
    nextFrame(nowMs);
  }
}

// 1. Verify 37 organ keys built in keybed (22 white, 15 black)
assert.equal(keybed.children.length, 37, 'Keybed must render 37 keys');
const whiteKeys = keybed.children.filter((k) => k.className.includes('white-key'));
const blackKeys = keybed.children.filter((k) => k.className.includes('black-key'));
assert.equal(whiteKeys.length, 22, 'Must have 22 white keys (C3..C6)');
assert.equal(blackKeys.length, 15, 'Must have 15 black keys');

// 2. Verify keybed pointer glissando
hoveredKeyIndex = 12; // C4
keybed.emit('pointerdown', { pointerId: 1, clientX: 400, clientY: 650 });
hoveredKeyIndex = 16; // E4
keybed.emit('pointermove', { pointerId: 1, clientX: 480, clientY: 650 });
keybed.emit('pointerup', { pointerId: 1 });
stepFrames(15);
assert.ok(app.world.state.stalactites[12].energy > 0, 'C4 stalactite should glow after keybed press');
assert.ok(app.world.state.stalactites[16].energy > 0, 'E4 stalactite should glow after glissando move');

// 3. Verify direct cavern ceiling sweep
const targetStalactite = app.world.state.stalactites[24]; // C5
canvas.emit('pointerdown', {
  pointerId: 2,
  clientX: targetStalactite.xNorm * 1200,
  clientY: (targetStalactite.baseYNorm + 0.05) * 720
});
stepFrames(15);
assert.ok(targetStalactite.energy > 0, 'C5 stalactite should trigger from direct cavern pointer strike');
winListeners.pointerup();

// 4. Verify computer keyboard play & schematics toggle
winListeners.keydown({ code: 'KeyZ', target: { tagName: 'DIV' }, preventDefault() {} });
winListeners.keyup({ code: 'KeyZ' });
stepFrames(15);
assert.ok(app.world.state.stalactites[0].energy > 0, 'C3 should trigger from KeyZ');

winListeners.keydown({ code: 'KeyW', shiftKey: true, target: { tagName: 'DIV' }, preventDefault() {} });
assert.equal(app.world.state.showSchematics, true, 'Shift+W should toggle schematics view');

// 5. Verify hidden-tab pause prevents simulation backlog
context.document.hidden = true;
docListeners.visibilitychange();
const frozenTime = app.world.state.time;
stepFrames(60);
assert.equal(app.world.state.time, frozenTime, 'Simulation time must pause while tab is hidden');
context.document.hidden = false;
docListeners.visibilitychange();
stepFrames(2);
assert.ok(app.world.state.time - frozenTime < 0.05, 'No backlog jump on tab restore');

// 6. Verify 38th Unmapped Formation 3-step grindstone easter egg via canvas pointer
const u = app.world.state.unmapped;
assert.equal(makeElement('plaque').hidden, true, 'Plaque starts hidden');
for (let hit = 1; hit <= 3; hit++) {
  nowMs += 300; // advance past 220ms debounce
  canvas.emit('pointerdown', {
    pointerId: 3,
    clientX: u.xNorm * 1200,
    clientY: (u.tipYNorm - 0.05) * 720
  });
  winListeners.pointerup();
}
assert.equal(u.tuned, true, '38th formation must be tuned after 3 rubs');
assert.equal(makeElement('plaque').hidden, false, 'Surveyor plaque must be revealed after 3rd rub');

console.log('PASS: 37-key console DOM, keybed glissando, cavern ceiling sweep, keyboard mapping, schematics toggle, hidden-tab pause, and 38th formation plaque reveal.');
