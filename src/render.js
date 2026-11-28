/* W1R3D – Geräte-Zeichnungen
 * Eigener, einheitlicher Look für alle Geräte – keine Nachbildung echter Produkte.
 * Was stimmt: echte Maße (cm), Gerätetyp (Keyboard mit echter Tastenzahl, Pads, Step-Reihe,
 * flaches Expander-Gehäuse), grober Grundton (hell/dunkel) und ein großes Namensschild.
 * Optik: matte Oberfläche, eine Lichtquelle oben links mit Spiegelung nur stellenweise,
 * Potis mit Rändelung und minimalen Unterschieden, Staub nur an Kanten und in Fugen.
 */
(function (root) {
  function rng(seedStr) {
    let h = 2166136261;
    for (let i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); }
    return () => { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function lum(h) { const n = parseInt(h.slice(1), 16); return (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; }
  const f = n => +n.toFixed(2);
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // Zwei neutrale Grundtöne + Akzent nur für LEDs/Displays
  const TONES = {
    dark: { body: 'g-body-dark', edge: '#0c0c0e', panelLine: 'rgba(255,255,255,0.07)', ink: '#e4e6e8', inkSoft: 'rgba(228,230,232,0.55)', knob: 'g-knob-dark', step: '#3b3d42', stepEdge: '#121316', dust: '#ffffff', plate: 'rgba(0,0,0,0.35)' },
    light: { body: 'g-body-light', edge: '#8d8d88', panelLine: 'rgba(0,0,0,0.12)', ink: '#1d1e20', inkSoft: 'rgba(29,30,32,0.55)', knob: 'g-knob-light', step: '#c3c4c0', stepEdge: '#8a8b87', dust: '#55544f', plate: 'rgba(255,255,255,0.45)' }
  };

  let defsHost = null;
  function setDefsHost(el) {
    defsHost = el;
    defsHost.insertAdjacentHTML('beforeend', `
      <linearGradient id="g-body-dark" x1="0" y1="0" x2="0.25" y2="1"><stop offset="0" stop-color="#3a3c41"/><stop offset="0.5" stop-color="#2a2b2f"/><stop offset="1" stop-color="#1e1f22"/></linearGradient>
      <linearGradient id="g-body-light" x1="0" y1="0" x2="0.25" y2="1"><stop offset="0" stop-color="#ecece8"/><stop offset="0.5" stop-color="#d8d8d3"/><stop offset="1" stop-color="#c2c2bd"/></linearGradient>
      <radialGradient id="g-light" cx="0.12" cy="0.05" r="0.9"><stop offset="0" stop-color="#fff" stop-opacity="0.16"/><stop offset="0.35" stop-color="#fff" stop-opacity="0.05"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
      <linearGradient id="g-front" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.35"/></linearGradient>
      <radialGradient id="g-knob-dark" cx="0.36" cy="0.3" r="0.8"><stop offset="0" stop-color="#5d5f64"/><stop offset="0.45" stop-color="#2c2d31"/><stop offset="1" stop-color="#101113"/></radialGradient>
      <radialGradient id="g-knob-light" cx="0.36" cy="0.3" r="0.8"><stop offset="0" stop-color="#ffffff"/><stop offset="0.5" stop-color="#dadad6"/><stop offset="1" stop-color="#9d9d99"/></radialGradient>
      <radialGradient id="g-spec" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff" stop-opacity="0.85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
      <linearGradient id="g-wkey" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfcdc7"/><stop offset="0.08" stop-color="#f6f5f1"/><stop offset="0.92" stop-color="#ecebe6"/><stop offset="1" stop-color="#d9d8d2"/></linearGradient>
      <linearGradient id="g-bkey" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c2c2e"/><stop offset="0.8" stop-color="#121213"/><stop offset="1" stop-color="#3a3a3d"/></linearGradient>
      <linearGradient id="g-lcd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#030b0d"/><stop offset="1" stop-color="#0a1e22"/></linearGradient>
      <linearGradient id="g-pad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#55575c"/><stop offset="1" stop-color="#3a3c40"/></linearGradient>
      <filter id="f-shadow" x="-8%" y="-8%" width="120%" height="125%"><feGaussianBlur in="SourceAlpha" stdDeviation="0.55"/><feOffset dx="0.25" dy="0.6"/><feComponentTransfer><feFuncA type="linear" slope="0.6"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <filter id="f-knob" x="-30%" y="-30%" width="170%" height="170%"><feGaussianBlur in="SourceAlpha" stdDeviation="0.14"/><feOffset dx="0.08" dy="0.18"/><feComponentTransfer><feFuncA type="linear" slope="0.7"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <linearGradient id="g-plug" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2a2d31"/><stop offset="0.3" stop-color="#8b9196"/><stop offset="0.45" stop-color="#d7dcdf"/><stop offset="0.6" stop-color="#6c7278"/><stop offset="1" stop-color="#202326"/></linearGradient>
      <linearGradient id="g-metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#cfd5d8"/><stop offset="0.5" stop-color="#7d8589"/><stop offset="1" stop-color="#3b4145"/></linearGradient>
      <radialGradient id="g-spot" cx="0.22" cy="0.12" r="1"><stop offset="0" stop-color="#9ff9ff" stop-opacity="0.10"/><stop offset="0.35" stop-color="#7ffbff" stop-opacity="0.035"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
      <radialGradient id="g-vignette" cx="0.5" cy="0.5" r="0.75"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.65"/></radialGradient>
      <linearGradient id="g-desk-edge" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a3134"/><stop offset="1" stop-color="#050607"/></linearGradient>
      <filter id="f-desk" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9 0.06" numOctaves="3" seed="3"/><feColorMatrix values="0 0 0 0 0.55  0 0 0 0 0.6  0 0 0 0 0.62  0 0 0 0.07 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>
      <filter id="f-devshadow" x="-15%" y="-15%" width="135%" height="140%"><feGaussianBlur in="SourceAlpha" stdDeviation="1.1"/><feOffset dx="0.7" dy="1.4"/><feComponentTransfer><feFuncA type="linear" slope="0.75"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <filter id="f-glow" x="-30%" y="-80%" width="160%" height="260%"><feGaussianBlur stdDeviation="0.35" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <filter id="f-grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="2.2" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0.09 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>`);
  }

  // Lichtquelle oben links: je näher ein Teil dran ist, desto stärker die Spiegelung
  const lightAt = (x, y, w, d) => Math.max(0, 1 - Math.hypot(x / (w * 1.1), y / (d * 1.6)));

  function knob(x, y, r, R, t, w, d) {
    const a = (-140 + R() * 280) * Math.PI / 180;
    const px = x + Math.sin(a) * r * 0.72, py = y - Math.cos(a) * r * 0.72;
    const L = lightAt(x, y, w, d);
    let s = `<g filter="url(#f-knob)"><circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 1.12)}" fill="${t === TONES.dark ? '#08090a' : '#8f8f8b'}"/>`;
    s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 1.06)}" fill="none" stroke="${t === TONES.dark ? '#3a3b40' : '#b9b9b5'}" stroke-width="${f(r * 0.16)}" stroke-dasharray="${f(r * 0.09)} ${f(r * 0.09)}"/>`;
    s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.9)}" fill="url(#${t.knob})"/></g>`;
    s += `<line x1="${f(x + (px - x) * 0.25)}" y1="${f(y + (py - y) * 0.25)}" x2="${f(px)}" y2="${f(py)}" stroke="${t === TONES.dark ? '#eceeee' : '#1a1a1a'}" stroke-width="${f(r * 0.13)}" stroke-linecap="round"/>`;
    if (L > 0.15 && R() > 0.25) s += `<ellipse cx="${f(x - r * 0.32)}" cy="${f(y - r * 0.36)}" rx="${f(r * 0.32)}" ry="${f(r * 0.18)}" transform="rotate(-35 ${f(x - r * 0.32)} ${f(y - r * 0.36)})" fill="url(#g-spec)" opacity="${f(Math.min(0.9, L * 1.1))}"/>`;
    return s;
  }

  function knobSection(x, y, w, h, R, t, W, D, rows, cols) {
    const r = Math.min(w / cols, h / rows) * 0.3 * (0.98 + R() * 0.04);
    let s = '';
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const cx = x + (j + 0.5) * w / cols + (R() - 0.5) * 0.04, cy = y + (i + 0.5) * h / rows + (R() - 0.5) * 0.04;
      s += knob(cx, cy, r * (0.97 + R() * 0.06), R, t, W, D);
    }
    return s;
  }

  // Panel in Sektionen teilen – wirkt aufgeräumt statt zufällig verteilt
  function knobPanel(x, y, w, h, R, t, W, D) {
    if (w < 3 || h < 2.4) return '';
    const pitch = Math.max(2.3, Math.min(3.6, h / Math.max(1, Math.round(h / 3.2))));
    const rows = Math.max(1, Math.round(h / pitch));
    const sections = Math.max(1, Math.min(6, Math.round(w / 9)));
    const gap = 0.6, sw = (w - gap * (sections - 1)) / sections;
    let s = '';
    for (let k = 0; k < sections; k++) {
      const sx = x + k * (sw + gap);
      const cols = Math.max(1, Math.round(sw / pitch));
      s += knobSection(sx, y, sw, h, R, t, W, D, rows, cols);
      if (k < sections - 1) s += `<line x1="${f(sx + sw + gap / 2)}" y1="${f(y + 0.3)}" x2="${f(sx + sw + gap / 2)}" y2="${f(y + h - 0.3)}" stroke="${t.panelLine}" stroke-width="0.06"/>`;
    }
    return s;
  }

  function keybed(x, y, w, h, keys) {
    const whites = Math.round(keys * 7 / 12) + (keys % 12 === 1 ? 0 : 1);
    const kw = w / whites;
    let s = `<rect x="${f(x - 0.25)}" y="${f(y - 0.35)}" width="${f(w + 0.5)}" height="${f(h + 0.45)}" rx="0.2" fill="#060607"/>`;
    for (let i = 0; i < whites; i++) s += `<rect x="${f(x + i * kw + 0.035)}" y="${f(y)}" width="${f(kw - 0.07)}" height="${f(h)}" rx="0.14" fill="url(#g-wkey)"/>`;
    // Spiegelung der Lampe nur auf ein paar Tasten links
    s += `<rect x="${f(x)}" y="${f(y + h * 0.08)}" width="${f(Math.min(w, kw * 6))}" height="${f(h * 0.18)}" fill="#fff" opacity="0.18"/>`;
    const pattern = [1, 1, 0, 1, 1, 1, 0];
    for (let i = 0; i < whites - 1; i++) {
      if (!pattern[i % 7]) continue;
      const bx = x + (i + 1) * kw - kw * 0.29;
      s += `<rect x="${f(bx)}" y="${f(y)}" width="${f(kw * 0.58)}" height="${f(h * 0.62)}" rx="0.1" fill="url(#g-bkey)"/>`;
      s += `<rect x="${f(bx + kw * 0.08)}" y="${f(y + h * 0.04)}" width="${f(kw * 0.12)}" height="${f(h * 0.5)}" fill="#fff" opacity="0.1"/>`;
    }
    return s;
  }

  function display(x, y, w, h, R) {
    let s = `<rect x="${f(x - 0.15)}" y="${f(y - 0.15)}" width="${f(w + 0.3)}" height="${f(h + 0.3)}" rx="0.35" fill="#000" opacity="0.55"/><rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="0.25" fill="url(#g-lcd)"/>`;
    const lines = Math.max(1, Math.min(4, Math.floor(h / 0.75)));
    for (let i = 0; i < lines; i++) s += `<rect x="${f(x + w * 0.08)}" y="${f(y + h * 0.2 + i * (h * 0.62 / lines))}" width="${f(w * (0.3 + R() * 0.45))}" height="${f(Math.min(0.22, h * 0.1))}" rx="0.05" fill="#7dd3fc" opacity="${f(0.45 + R() * 0.3)}"/>`;
    s += `<rect x="${f(x + w * 0.55)}" y="${f(y + h * 0.05)}" width="${f(w * 0.4)}" height="${f(h * 0.25)}" fill="#fff" opacity="0.05"/>`;
    return s;
  }

  function stepRow(x, y, w, n, R, t) {
    const bw = w / n, bh = Math.min(1.5, bw * 0.85);
    let s = '';
    for (let i = 0; i < n; i++) {
      const bx = x + i * bw + bw * 0.12, lit = R() > 0.7;
      s += `<rect x="${f(bx)}" y="${f(y)}" width="${f(bw * 0.76)}" height="${f(bh)}" rx="0.2" fill="${t.step}" stroke="${t.stepEdge}" stroke-width="0.06"/>`;
      s += `<rect x="${f(bx + bw * 0.06)}" y="${f(y + 0.08)}" width="${f(bw * 0.64)}" height="${f(bh * 0.25)}" rx="0.1" fill="#fff" opacity="0.08"/>`;
      s += `<circle cx="${f(x + i * bw + bw / 2)}" cy="${f(y - 0.38)}" r="0.13" fill="${lit ? '#fb923c' : '#000'}" opacity="${lit ? 0.95 : 0.35}"/>`;
    }
    return s;
  }

  function padGrid(x, y, size, n) {
    const p = size / n;
    let s = `<rect x="${f(x - 0.2)}" y="${f(y - 0.2)}" width="${f(size + 0.4)}" height="${f(size + 0.4)}" rx="0.4" fill="#000" opacity="0.35"/>`;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      s += `<rect x="${f(x + c * p + 0.1)}" y="${f(y + r * p + 0.1)}" width="${f(p - 0.2)}" height="${f(p - 0.2)}" rx="${f(p * 0.12)}" fill="url(#g-pad)"/>`;
    }
    return s;
  }

  function edgeDust(w, d, R, t) {
    // Staub nur an den Gehäusekanten und in der Fuge zum Keybed – nie über Knöpfen oder Panel
    let s = '';
    const n = Math.round((w + d) * 1.4);
    for (let i = 0; i < n; i++) {
      const side = Math.floor(R() * 4), u = R(), m = 0.15 + R() * 0.5;
      const x = side === 0 ? u * w : side === 1 ? w - m : side === 2 ? u * w : m;
      const y = side === 0 ? m : side === 1 ? u * d : side === 2 ? d - m : u * d;
      s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(0.025 + R() * 0.05)}" fill="${t.dust}" opacity="${f(0.12 + R() * 0.2)}"/>`;
    }
    return s;
  }

  function namePlate(dev, x, y, maxW, t) {
    const name = dev.name.toUpperCase();
    const fs = Math.max(0.75, Math.min(2.0, maxW / Math.max(4, name.length * 0.68)));
    const mk = Math.max(0.5, fs * 0.42);
    return `<g font-family="'Space Grotesk','Segoe UI',sans-serif"><text x="${f(x)}" y="${f(y - fs - 0.1)}" font-size="${f(mk)}" fill="${t.inkSoft}" letter-spacing="0.12">${esc(dev.maker.toUpperCase())}</text><text x="${f(x)}" y="${f(y)}" font-size="${f(fs)}" font-weight="700" fill="${t.ink}" letter-spacing="0.04">${esc(name)}</text></g>`;
  }

  function art(dev, opts) {
    const { w, d } = dev, R = rng(dev.id + '|' + w + 'x' + d);
    const t = lum(dev.color) > 0.55 ? TONES.light : TONES.dark;
    const fine = !opts || opts.fine !== false;
    let s = `<g filter="url(#${fine ? 'f-devshadow' : 'f-shadow'})"><rect x="0" y="0" width="${w}" height="${d}" rx="0.8" fill="url(#${t.body})" stroke="${t.edge}" stroke-width="0.1"/></g>`;
    if (fine) s += `<rect x="0" y="0" width="${w}" height="${d}" rx="0.8" fill="#888" filter="url(#f-grain)"/>`;
    // Kanten: oben Licht, unten Schatten (Gehäusehöhe)
    s += `<rect x="0.18" y="0.18" width="${f(w - 0.36)}" height="${f(d - 0.36)}" rx="0.65" fill="none" stroke="#fff" stroke-opacity="${t === TONES.light ? 0.55 : 0.09}" stroke-width="0.09"/>`;
    s += `<rect x="0" y="${f(d - Math.min(1.2, d * 0.08))}" width="${w}" height="${f(Math.min(1.2, d * 0.08))}" rx="0.6" fill="url(#g-front)"/>`;
    // Rückseiten-Leiste mit den Buchsen
    s += `<rect x="0.6" y="0.5" width="${f(w - 1.2)}" height="1.5" rx="0.35" fill="#000" opacity="${t === TONES.light ? 0.12 : 0.28}"/>`;

    const pad = Math.max(0.8, Math.min(1.4, w * 0.03));
    const top = 2.5;
    const plateH = Math.max(1.8, Math.min(3.4, d * 0.16));
    let ax = pad, ay = top, aw = w - 2 * pad, ah = d - top - pad;

    if (dev.type === 'monitor') {
      // Zwei Lautsprecher von oben: Gehäuse + Membranen
      const bw = (w - 3 * pad) / 2;
      for (let k = 0; k < 2; k++) {
        const bx = pad + k * (bw + pad), cx = bx + bw / 2, cy = d * 0.52, r = Math.min(bw, d) * 0.3;
        s += `<rect x="${f(bx)}" y="${f(top)}" width="${f(bw)}" height="${f(d - top - pad)}" rx="0.8" fill="#000" opacity="0.25"/>`;
        s += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r * 1.15)}" fill="#0b0b0c"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="url(#${t.knob})" opacity="0.8"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r * 0.35)}" fill="#111"/>`;
        s += `<ellipse cx="${f(cx - r * 0.35)}" cy="${f(cy - r * 0.4)}" rx="${f(r * 0.3)}" ry="${f(r * 0.15)}" fill="url(#g-spec)" opacity="${f(0.5 - k * 0.3)}"/>`;
        s += `<text x="${f(cx)}" y="${f(d - pad - 0.5)}" font-size="1.2" text-anchor="middle" fill="${t.inkSoft}" font-family="sans-serif">${k ? 'R' : 'L'}</text>`;
      }
      s += namePlate(dev, pad + 0.2, top + 2.2, w * 0.5, t);
    } else if (dev.type === 'mixer' || dev.type === 'interface') {
      // Kanalzüge: je Kanal eine Spalte mit Potis und Fader, rechts die Summe
      const chans = [...new Set(dev.ports.filter(p => p.dir === 'ain').map(p => p.chan))].filter(Boolean);
      const n = chans.length + 1, cw = aw / n, plate = 2.6;
      const fh = Math.max(3, (ah - plate) * 0.38), knobsH = ah - plate - fh - 1.2;
      for (let k = 0; k < n; k++) {
        const cx = ax + (k + 0.5) * cw, master = k === n - 1;
        const rows = Math.max(1, Math.min(4, Math.floor(knobsH / Math.max(1.8, cw * 0.95))));
        const r = Math.min(cw * 0.3, knobsH / rows * 0.3);
        for (let j = 0; j < rows; j++) s += knob(cx, ay + (j + 0.5) * knobsH / rows, r, R, t, w, d);
        const fy = ay + knobsH + 0.6;
        s += `<rect x="${f(cx - 0.12)}" y="${f(fy)}" width="0.24" height="${f(fh)}" rx="0.1" fill="#000" opacity="0.7"/>`;
        const pos = fy + fh * (0.25 + R() * 0.35);
        s += `<rect x="${f(cx - cw * 0.28)}" y="${f(pos - 0.45)}" width="${f(cw * 0.56)}" height="0.9" rx="0.15" fill="${master ? '#b91c1c' : t === TONES.dark ? '#d4d4d0' : '#2a2a2c'}"/><rect x="${f(cx - cw * 0.28)}" y="${f(pos - 0.06)}" width="${f(cw * 0.56)}" height="0.12" fill="#000" opacity="0.5"/>`;
        if (k < n - 1) s += `<line x1="${f(ax + (k + 1) * cw)}" y1="${f(ay + 0.2)}" x2="${f(ax + (k + 1) * cw)}" y2="${f(fy + fh)}" stroke="${t.panelLine}" stroke-width="0.05"/>`;
        s += `<text x="${f(cx)}" y="${f(fy + fh + 1.1)}" font-size="${f(Math.min(0.8, cw * 0.4))}" text-anchor="middle" fill="${t.inkSoft}" font-family="sans-serif">${master ? 'MAIN' : chans[k]}</text>`;
      }
      s += namePlate(dev, pad + 0.2, d - pad - 0.2, aw * 0.8, t);
    } else if (dev.router) {
      const n = dev.ports.length;
      for (let i = 0; i < n; i++) {
        const lx = pad + 0.8 + i * (aw - 1.6) / Math.max(1, n - 1);
        s += `<circle cx="${f(lx)}" cy="${f(d * 0.42)}" r="0.2" fill="${R() > 0.4 ? '#22d3ee' : '#0b2a30'}"/>`;
      }
      s += namePlate(dev, pad + 0.2, d - pad - 0.2, aw * 0.9, t);
    } else {
      // Namensschild vorne links (eigene Beschriftung, kein Logo)
      let plateW = Math.min(aw * 0.45, 26);
      if (dev.keys) {
        const kh = Math.min(d * 0.48, 14.5);
        const kbW = Math.min(aw, (Math.round(dev.keys * 7 / 12) + 1) * 2.3);
        const kx = w - pad - kbW, ky = d - pad - kh;
        s += keybed(kx, ky, kbW, kh, dev.keys);
        const free = kx - pad;
        if (free > 7) {
          s += `<rect x="${f(pad + 0.6)}" y="${f(ky + 1)}" width="1.7" height="${f(kh - 2.2)}" rx="0.8" fill="#0d0d0f"/><rect x="${f(pad + 3.1)}" y="${f(ky + 1)}" width="1.7" height="${f(kh - 2.2)}" rx="0.8" fill="#0d0d0f"/>`;
          s += `<rect x="${f(pad + 0.75)}" y="${f(ky + 1.4)}" width="0.35" height="${f(kh - 3)}" rx="0.15" fill="#fff" opacity="0.12"/>`;
        }
        ah = ky - top - 0.8;
        // Name auf der Leiste über dem Keybed
        s += namePlate(dev, pad + 0.2, ky - 0.45, Math.min(aw * 0.5, 30), t);
        ah -= plateH * 0.75;
        const dispW = aw > 40 && ah > 4 ? Math.min(10, aw * 0.16) : 0;
        if (dispW) s += display(ax + 0.3, ay + 0.4, dispW, Math.min(3.6, ah * 0.55), R);
        s += knobPanel(ax + (dispW ? dispW + 1.2 : 0), ay, aw - (dispW ? dispW + 1.2 : 0), ah, R, t, w, d);
      } else {
        // Vorne: Namensschild + je nach Gerätetyp Steps oder Pads
        s += namePlate(dev, pad + 0.2, d - pad - 0.2, plateW, t);
        const lay = dev.type === 'groove' && d >= 20 ? 'pads' : (['drum', 'seq', 'groove'].includes(dev.type) || (dev.type === 'ctrl' && !dev.keys)) ? 'steps' : 'panel';
        if (lay === 'pads') {
          const size = Math.min(ah - plateH - 0.6, aw * 0.5);
          s += padGrid(w - pad - size, d - pad - size, size, 4);
          const lw = aw - size - 1.2;
          const dh = Math.min(5, ah * 0.32);
          s += display(ax + 0.2, ay + 0.3, Math.min(lw - 0.4, 13), dh, R);
          s += knobPanel(ax, ay + dh + 1, lw, ah - dh - plateH - 1.6, R, t, w, d);
        } else if (lay === 'steps') {
          const stepY = d - pad - plateH - 2.1;
          s += stepRow(ax + 0.2, stepY, aw - 0.4, 16, R, t);
          const upper = stepY - 1 - ay;
          const dispW = aw > 18 ? Math.min(9, aw * 0.26) : 0;
          if (dispW) s += display(ax + 0.2, ay + 0.3, dispW, Math.min(3.4, upper * 0.6), R);
          s += knobPanel(ax + (dispW ? dispW + 1 : 0), ay, aw - (dispW ? dispW + 1 : 0), upper, R, t, w, d);
        } else {
          const upper = ah - plateH - 0.4;
          const dispW = aw > 26 ? Math.min(8, aw * 0.18) : 0;
          if (dispW) s += display(ax + 0.2, ay + 0.3, dispW, Math.min(3.2, upper * 0.55), R);
          s += knobPanel(ax + (dispW ? dispW + 1 : 0), ay, aw - (dispW ? dispW + 1 : 0), upper, R, t, w, d);
        }
      }
    }
    // Lichtquelle oben links – Schimmer nur in dieser Ecke
    s += `<rect x="0" y="0" width="${w}" height="${d}" rx="0.8" fill="url(#g-light)" pointer-events="none"/>`;
    if (fine) s += edgeDust(w, d, R, t);
    return s;
  }

  const cache = new Map();
  function deviceArt(dev, opts) {
    const key = dev.id + '|' + dev.w + 'x' + dev.d + '|' + (opts && opts.fine === false ? 'c' : 'f');
    if (!cache.has(key)) cache.set(key, art(dev, opts));
    return cache.get(key);
  }

  root.W1R3D_RENDER = { deviceArt, setDefsHost };
})(typeof window !== 'undefined' ? window : globalThis);
