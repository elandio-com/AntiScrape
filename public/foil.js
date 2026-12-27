// AntiScrape: scratch-off foil and engraved line patterns.
// Copyright (C) 2026 Elandio. Licensed under the GNU AGPL v3 or later; see LICENSE.
//
// Decoration only. Nothing here hides data: a protected value is not in the page
// at all until /api/decrypt returns it.

// Scratch-off foil. Draws a silver coat over a .window element; a pointer rubs it away.
const ink = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

class Foil {
  // start: polyline in 0..1 coordinates, already rubbed off when the coat is fresh.
  constructor(box, { start = [], onClear = () => {}, live = true } = {}) {
    Object.assign(this, { box, start, onClear, live, state: 'coated', opened: true, run: 0, bits: [] });
    this.c = box.appendChild(Object.assign(document.createElement('canvas'), { ariaHidden: 'true' }));
    this.g = this.c.getContext('2d', { willReadFrequently: true });
    this.k = box.appendChild(Object.assign(document.createElement('canvas'), { className: 'crumbs', ariaHidden: 'true' }));
    this.probe = Object.assign(document.createElement('canvas'), { width: 48, height: 14 }).getContext('2d', { willReadFrequently: true });
    new ResizeObserver(() => this.fit()).observe(box);
    if (live) this.listen(); else this.c.style.pointerEvents = 'none';
  }

  fit() {
    const w = this.box.clientWidth, h = this.box.clientHeight;
    if (!w || (w === this.w && h === this.h)) return;
    const d = this.d = Math.min(devicePixelRatio || 1, 2);
    Object.assign(this, { w, h, r: Math.max(13, h * .12) });
    this.c.width = w * d; this.c.height = h * d; this.g.scale(d, d);
    this.k.width = w * d; this.k.height = (h + 140) * d;
    this.run++; this.laying = false;
    this.master = this.press();
    if (this.state === 'coated') { this.paint(1); if (this.opened) this.rub(this.start, 1); }
  }

  // The printed coat itself, made once per size: pearly foil with engraved waves.
  press() {
    const m = document.createElement('canvas'); m.width = this.c.width; m.height = this.c.height;
    const g = m.getContext('2d'), { w, h, d } = this; g.scale(d, d);
    const s = g.createLinearGradient(0, 0, w, h * 1.2);
    this.tones = ink('--foil').split(','); [0, .16, .32, .47, .6, .72, .85, 1].forEach((at, i) => s.addColorStop(at, this.tones[i]));
    g.fillStyle = s; g.fillRect(0, 0, w, h);
    const waves = (n, amp, f, col, lw) => {
      g.strokeStyle = col; g.lineWidth = lw;
      for (let j = 0; j < n; j++) {
        const p = j / n * Math.PI * 2; g.beginPath();
        for (let x = 0; x <= w + 4; x += 4) {
          const y = h / 2 + h * amp * Math.sin(x * f + p) * (.72 + .28 * Math.sin(x * f * .31 + p));
          x ? g.lineTo(x, y) : g.moveTo(x, y);
        }
        g.stroke();
      }
    };
    const f = 5.2 / Math.max(h, 90);
    waves(34, .52, f * .5, `rgba(${ink('--wave')},.24)`, .7);
    waves(26, .3, f, 'rgba(255,255,255,.75)', .8);
    waves(16, .13, f * 1.7, `rgba(${ink('--wave')},.36)`, .7);
    return m;
  }

  paint(part) {
    const { g, c, w, h } = this, x = c.width * part;
    g.globalCompositeOperation = 'source-over';
    if (x >= 1) g.drawImage(this.master, 0, 0, x, c.height, 0, 0, w * part, h);
  }

  // One rub: a solid core with ragged bristles either side.
  stroke(x0, y0, x1, y1, r = this.r) {
    const g = this.g, a = Math.atan2(y1 - y0, x1 - x0), nx = -Math.sin(a), ny = Math.cos(a);
    g.globalCompositeOperation = 'destination-out'; g.lineCap = 'round';
    const line = (o, lw) => { g.lineWidth = lw; g.beginPath(); g.moveTo(x0 + nx * o, y0 + ny * o); g.lineTo(x1 + nx * o, y1 + ny * o); g.stroke(); };
    line(0, r * 1.5);
    for (let i = 0; i < 7; i++) line((Math.random() * 2 - 1) * r * 1.08, 1 + Math.random() * r * .24);
  }

  // Rub along a 0..1 polyline up to `part` of its length, continuing from `from`.
  rub(path, part, from = 0, r) {
    if (path.length < 2) return;
    const p = path.map(([x, y]) => [x * this.w, y * this.h]);
    const len = p.slice(1).map((q, i) => Math.hypot(q[0] - p[i][0], q[1] - p[i][1]));
    const all = len.reduce((a, b) => a + b, 0), A = from * all, B = part * all;
    let at = 0;
    len.forEach((l, i) => {
      const s = Math.max(A, at), e = Math.min(B, at + l);
      if (e > s) {
        const f = t => [0, 1].map(j => p[i][j] + (p[i + 1][j] - p[i][j]) * (t - at) / l);
        const [x0, y0] = f(s), [x1, y1] = f(e);
        this.stroke(x0, y0, x1, y1, r); if (from || part < 1) this.shed(x1, y1, 2);
      }
      at += l;
    });
  }

  tween(ms, step) {
    const id = ++this.run;
    if (calm) { step(1, 0); return Promise.resolve(); }
    return new Promise(done => {
      let t0, was = 0;
      const tick = t => {
        if (id !== this.run) return;
        t0 ??= t; const p = Math.min(1, (t - t0) / ms), e = p < .5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2;
        step(e, was); was = e; p < 1 ? requestAnimationFrame(tick) : done();
      };
      requestAnimationFrame(tick);
    });
  }

  // Fresh coat, then rub the opening strokes in front of the visitor.
  async open() { this.fit(); this.opened = true; this.paint(1); await this.tween(1100, (e, was) => this.rub(this.start, e, was)); }

  async coat() {
    this.state = 'coated'; this.opened = false; this.box.classList.remove('clear');
    // Not scratchable until fully on: a half-laid coat already looks mostly rubbed away.
    this.laying = true;
    await this.tween(650, e => { this.paint(e); if (e === 1) this.laying = false; });
  }

  async clear() {
    if (this.state === 'clear') return;
    this.state = 'clear'; this.box.classList.add('clear');
    const path = []; for (let i = 0; i <= 9; i++) path.push([i / 9 + (i % 2 ? .04 : -.04), i % 2 ? 1.05 : -.05]);
    await this.tween(750, (e, was) => this.rub(path, e, was, Math.max(this.w / 12, this.r)));
    this.g.globalCompositeOperation = 'source-over'; this.g.clearRect(0, 0, this.w, this.h);
    this.onClear();
  }

  off() { this.run++; this.laying = false; this.state = 'clear'; this.box.classList.add('clear'); this.g.clearRect(0, 0, this.w, this.h); }

  gone() {
    const p = this.probe; p.clearRect(0, 0, 48, 14); p.drawImage(this.c, 0, 0, 48, 14);
    const a = p.getImageData(0, 0, 48, 14).data; let n = 0;
    for (let i = 3; i < a.length; i += 4) if (a[i] < 110) n++;
    return n / (48 * 14);
  }

  listen() {
    let last = null, seen = 0;
    const at = e => { const b = this.c.getBoundingClientRect(); return [(e.clientX - b.left) * this.w / b.width, (e.clientY - b.top) * this.h / b.height]; };
    const move = e => {
      if (this.state !== 'coated' || this.laying) { last = null; return; }
      const q = at(e);
      if (last) {
        this.stroke(...last, ...q); this.shed(...q, 2);
        if (e.timeStamp - seen > 180) { seen = e.timeStamp; if (this.gone() > .62) this.clear(); }
      }
      last = q;
    };
    this.c.addEventListener('pointermove', move);
    this.c.addEventListener('pointerdown', e => { last = at(e); move(e); });
    for (const n of ['pointerleave', 'pointercancel', 'pointerup']) this.c.addEventListener(n, () => { last = null; });
  }

  // Foil crumbs that drop off the card.
  shed(x, y, n) {
    if (calm) return;
    while (n--) this.bits.push({ x, y, vx: (Math.random() - .5) * 3, vy: -Math.random() * 2, s: 2 + Math.random() * 5, a: Math.random() * 6, c: this.tones[Math.random() < .5 ? 7 : 5] });
    if (!this.falling) { this.falling = true; requestAnimationFrame(() => this.fall()); }
  }
  fall() {
    const g = this.k.getContext('2d'), H = this.h + 140;
    g.setTransform(this.d, 0, 0, this.d, 0, 0); g.clearRect(0, 0, this.w, H);
    this.bits = this.bits.filter(b => {
      b.vy += .32; b.x += b.vx; b.y += b.vy; b.a += .1;
      g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); g.restore();
      return b.y < H;
    });
    this.falling = this.bits.length > 0;
    if (this.falling) requestAnimationFrame(() => this.fall());
  }
}

// Guilloche: the woven line rosettes engraved on banknotes. bands: [radius, amplitude, petals, lines]
function rosette(c, bands, hues, width = .8) {
  const size = c.clientWidth, d = Math.min(devicePixelRatio || 1, 2), g = c.getContext('2d', { willReadFrequently: true });
  if (!size || c.width === Math.floor(size * d)) return;
  c.width = c.height = size * d; g.scale(d, d); g.translate(size / 2, size / 2);
  const col = g.createConicGradient(.6, 0, 0); hues.forEach((h, i) => col.addColorStop(i / (hues.length - 1), h));
  g.lineWidth = width;
  for (const [b, a, n, lines] of bands) for (let i = 0; i < lines; i++) {
    const p = i / lines * Math.PI * 2; g.beginPath();
    for (let k = 0; k <= 540; k++) {
      const t = k / 540 * Math.PI * 2, r = size / 2 * (b + a * Math.sin(n * t + p) * (.8 + .2 * Math.cos(n / 2 * t)));
      k ? g.lineTo(r * Math.cos(t), r * Math.sin(t)) : g.moveTo(r * Math.cos(t), r * Math.sin(t));
    }
    g.stroke();
  }
  // Tint all the lines in one pass; stroking each with the gradient is far slower.
  g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(-size / 2, -size / 2, size, size);
}
// Two rosettes turning against each other; the moire between them is the ornament.
function ornaments() {
  const h = ink('--hues').split(',');
  document.querySelectorAll('.rose').forEach(r => {
    if (!r.querySelector('canvas')) r.prepend(document.createElement('canvas'), document.createElement('canvas'));
    rosette(r.children[0], [[.84, .14, 18, 20], [.55, .15, 12, 18], [.26, .13, 6, 14]], h);
    rosette(r.children[1], [[.7, .17, 16, 16], [.4, .13, 10, 14]], h);
  });
}

// Size a line of type so it fills its window without spilling.
function fitType(el, max = 200) {
  const box = el.parentElement; el.style.fontSize = '50px';
  el.style.fontSize = Math.max(14, Math.min(max, box.clientHeight * .5, 50 * box.clientWidth * .88 / el.offsetWidth)) + 'px';
}
