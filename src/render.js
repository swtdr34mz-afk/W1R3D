/* W1R3D – Geräte-Zeichnungen
 * Jedes Gerät wird selbst gezeichnet (keine Herstellerfotos, keine Logos):
 * Draufsicht mit Gehäuse, Potis, Tasten, Pads, Display – dazu Staub, leichte Fingerabdrücke
 * und Potis, die nie ganz gleich aussehen. Einheit: Zentimeter.
 */
(function (root) {
  function rng(seedStr) {
    let h = 2166136261;
    for (let i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); }
    return () => { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function hex2rgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function rgb2hex(r, g, b) { return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join(''); }
  function shade(h, f) { const [r, g, b] = hex2rgb(h); return f >= 0 ? rgb2hex(r + (255 - r) * f, g + (255 - g) * f, b + (255 - b) * f) : rgb2hex(r * (1 + f), g * (1 + f), b * (1 + f)); }
  function lum(h) { const [r, g, b] = hex2rgb(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; }
  const f = n => +n.toFixed(2);
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const ACCENTS = ['#f97316', '#22d3ee', '#ef4444', '#facc15', '#a3e635', '#e879f9', '#f4f4f5'];
  const defsDone = new Set();
  let defsHost = null;

  function ensureDefs(dev) {
    const id = dev.id;
    if (defsDone.has(id) || !defsHost) return;
    defsDone.add(id);
    const c = dev.color;
    defsHost.insertAdjacentHTML('beforeend',
      `<linearGradient id="bd-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(c, 0.16)}"/><stop offset="0.55" stop-color="${c}"/><stop offset="1" stop-color="${shade(c, -0.28)}"/></linearGradient>`);
  }

  function setDefsHost(el) {
    defsHost = el;
    defsHost.insertAdjacentHTML('beforeend', `
      <radialGradient id="knob-cap" cx="0.38" cy="0.32" r="0.75"><stop offset="0" stop-color="#5a5a5f"/><stop offset="0.6" stop-color="#26262a"/><stop offset="1" stop-color="#0e0e10"/></radialGradient>
      <radialGradient id="knob-cap-light" cx="0.38" cy="0.32" r="0.75"><stop offset="0" stop-color="#ffffff"/><stop offset="0.6" stop-color="#d6d6d2"/><stop offset="1" stop-color="#9c9c98"/></radialGradient>
      <radialGradient id="smudge" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff" stop-opacity="0.09"/><stop offset="0.7" stop-color="#fff" stop-opacity="0.03"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
      <linearGradient id="wkey" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dedcd6"/><stop offset="0.12" stop-color="#f7f6f2"/><stop offset="1" stop-color="#ebe9e3"/></linearGradient>
      <linearGradient id="bkey" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3a3c"/><stop offset="0.85" stop-color="#121213"/><stop offset="1" stop-color="#2a2a2c"/></linearGradient>
      <linearGradient id="lcd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05161a"/><stop offset="1" stop-color="#0b2a30"/></linearGradient>
      <filter id="soft-shadow" x="-10%" y="-10%" width="130%" height="140%"><feGaussianBlur in="SourceAlpha" stdDeviation="0.5"/><feOffset dy="0.45"/><feComponentTransfer><feFuncA type="linear" slope="0.55"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>`);
  }

  function knob(x, y, r, R, light, accent) {
    const a = (-135 + R() * 270) * Math.PI / 180;
    const px = x + Math.sin(a) * r * 0.78, py = y - Math.cos(a) * r * 0.78;
    const ring = `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 1.18)}" fill="#000" opacity="0.28"/>`;
    const cap = accent
      ? `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${accent}"/><circle cx="${f(x - r * 0.25)}" cy="${f(y - r * 0.3)}" r="${f(r * 0.55)}" fill="#fff" opacity="0.22"/>`
      : `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="url(#${light ? 'knob-cap-light' : 'knob-cap'})"/>`;
    const ptr = `<line x1="${f(x)}" y1="${f(y)}" x2="${f(px)}" y2="${f(py)}" stroke="${accent || light ? '#111' : '#f1f1ef'}" stroke-width="${f(r * 0.16)}" stroke-linecap="round"/>`;
    return ring + cap + ptr;
  }

  function keybed(x, y, w, h, keys) {
    const whites = Math.round(keys * 7 / 12) + (keys % 12 === 1 ? 0 : 1);
    const kw = w / whites;
    let s = `<rect x="${f(x - 0.15)}" y="${f(y - 0.15)}" width="${f(w + 0.3)}" height="${f(h + 0.3)}" fill="#08080a"/>`;
    for (let i = 0; i < whites; i++) s += `<rect x="${f(x + i * kw + 0.04)}" y="${f(y)}" width="${f(kw - 0.08)}" height="${f(h)}" rx="0.12" fill="url(#wkey)"/>`;
    const pattern = [1, 1, 0, 1, 1, 1, 0]; // schwarze Taste nach C D (nicht E) F G A (nicht H)
    for (let i = 0; i < whites - 1; i++) {
      if (!pattern[i % 7]) continue;
      s += `<rect x="${f(x + (i + 1) * kw - kw * 0.3)}" y="${f(y)}" width="${f(kw * 0.6)}" height="${f(h * 0.62)}" rx="0.1" fill="url(#bkey)"/>`;
    }
    return s;
  }

  function display(x, y, w, h, R) {
    let s = `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="0.3" fill="url(#lcd)" stroke="#000" stroke-width="0.15"/>`;
    const lines = Math.max(1, Math.floor(h / 0.9));
    for (let i = 0; i < lines; i++) {
      const lw = w * (0.35 + R() * 0.5);
      s += `<rect x="${f(x + w * 0.08)}" y="${f(y + h * 0.22 + i * (h * 0.6 / lines))}" width="${f(lw)}" height="${f(Math.min(0.28, h * 0.12))}" fill="#5eead4" opacity="${f(0.45 + R() * 0.4)}"/>`;
    }
    return s;
  }

  function dust(w, d, R, light) {
    let s = '';
    const n = Math.round(w * d / 9);
    for (let i = 0; i < n; i++) {
      s += `<circle cx="${f(R() * w)}" cy="${f(R() * d)}" r="${f(0.03 + R() * 0.07)}" fill="${light ? '#6b6b66' : '#fff'}" opacity="${f(0.07 + R() * 0.16)}"/>`;
    }
    for (let i = 0; i < 2 + Math.floor(R() * 3); i++) {
      const cx = R() * w, cy = R() * d, rx = 0.8 + R() * 1.8;
      s += `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(rx * (0.6 + R() * 0.3))}" transform="rotate(${f(R() * 180)} ${f(cx)} ${f(cy)})" fill="url(#smudge)" opacity="${light ? 0.5 : 1}"/>`;
    }
    for (let i = 0; i < 1 + Math.floor(R() * 2); i++) {
      const x1 = R() * w, y1 = R() * d, l = 1 + R() * 3, a = R() * Math.PI;
      s += `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x1 + Math.cos(a) * l)}" y2="${f(y1 + Math.sin(a) * l)}" stroke="${light ? '#000' : '#fff'}" stroke-width="0.04" opacity="0.12"/>`;
    }
    return s;
  }

  function knobGrid(x, y, w, h, R, light, maxCols) {
    if (w < 3 || h < 2.6) return '';
    const pitch = Math.max(2.6, Math.min(4.2, Math.sqrt(w * h / 24)));
    const cols = Math.min(maxCols || 99, Math.max(1, Math.floor(w / pitch)));
    const rows = Math.max(1, Math.floor(h / pitch));
    const accent = ACCENTS[Math.floor(R() * ACCENTS.length)];
    let s = '';
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const big = r === 0 && c === cols - 1 && R() > 0.4;
      const rad = pitch * (big ? 0.36 : 0.26 + R() * 0.07);
      const cx = x + (c + 0.5) * w / cols + (R() - 0.5) * 0.12;
      const cy = y + (r + 0.5) * h / rows + (R() - 0.5) * 0.12;
      s += knob(cx, cy, rad, R, light, R() > 0.86 ? accent : null);
    }
    return s;
  }

  function steps(x, y, w, n, R, light) {
    const bw = w / n;
    let s = '';
    for (let i = 0; i < n; i++) {
      const lit = R() > 0.72;
      s += `<rect x="${f(x + i * bw + bw * 0.12)}" y="${f(y)}" width="${f(bw * 0.76)}" height="${f(Math.min(1.4, bw * 0.9))}" rx="0.18" fill="${light ? '#cfcfca' : '#3a3a3e'}" stroke="#000" stroke-opacity="0.35" stroke-width="0.06"/>`;
      if (lit) s += `<circle cx="${f(x + i * bw + bw / 2)}" cy="${f(y - 0.35)}" r="0.14" fill="#f97316"/>`;
      else s += `<circle cx="${f(x + i * bw + bw / 2)}" cy="${f(y - 0.35)}" r="0.12" fill="#000" opacity="0.4"/>`;
    }
    return s;
  }

  function pads(x, y, w, h, R) {
    const n = 4, pw = Math.min(w, h) / n;
    let s = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const hot = R() > 0.85;
      s += `<rect x="${f(x + c * pw + 0.12)}" y="${f(y + r * pw + 0.12)}" width="${f(pw - 0.24)}" height="${f(pw - 0.24)}" rx="0.35" fill="${hot ? '#22d3ee' : '#4a4a50'}" opacity="${hot ? 0.85 : 1}" stroke="#000" stroke-opacity="0.4" stroke-width="0.08"/>`;
    }
    return s;
  }

  function art(dev) {
    ensureDefs(dev);
    const { w, d } = dev, R = rng(dev.id);
    const light = lum(dev.color) > 0.55;
    const ink = light ? '#1c1c1e' : '#d9d9d6';
    let s = `<g filter="url(#soft-shadow)"><rect x="0" y="0" width="${w}" height="${d}" rx="0.9" fill="url(#bd-${dev.id})" stroke="${shade(dev.color, -0.5)}" stroke-width="0.12"/></g>`;
    s += `<rect x="0.35" y="0.35" width="${f(w - 0.7)}" height="${f(d - 0.7)}" rx="0.6" fill="none" stroke="#fff" stroke-opacity="${light ? 0.5 : 0.07}" stroke-width="0.1"/>`;
    // Rückseiten-Leiste (dort sitzen die Buchsen)
    s += `<rect x="0.5" y="0.45" width="${f(w - 1)}" height="1.6" rx="0.3" fill="#000" opacity="0.18"/>`;
    const pad = 1, top = 2.6;
    let areaY = top, areaH = d - top - pad, areaX = pad, areaW = w - 2 * pad;

    if (dev.router) {
      // Kleine Box: LED-Reihe + Statusdisplay
      const n = dev.ports.length;
      for (let i = 0; i < n; i++) {
        s += `<circle cx="${f(pad + 0.6 + i * (areaW - 1.2) / Math.max(1, n - 1))}" cy="${f(d * 0.58)}" r="0.22" fill="${R() > 0.5 ? '#22d3ee' : '#0f3a40'}"/>`;
      }
      if (w > 14) s += display(w - 7, d * 0.25 + 0.6, 5.5, 1.8, R);
    } else {
      if (dev.keys) {
        const kh = Math.min(d * 0.5, 13.5);
        const kbW = Math.min(areaW, (Math.round(dev.keys * 7 / 12) + 1) * 2.25);
        s += keybed(w - pad - kbW, d - pad - kh, kbW, kh, dev.keys);
        if (w - kbW > 9) s += `<rect x="${pad + 0.6}" y="${f(d - pad - kh + 1)}" width="1.6" height="${f(kh - 2)}" rx="0.7" fill="#111"/><rect x="${pad + 3}" y="${f(d - pad - kh + 1)}" width="1.6" height="${f(kh - 2)}" rx="0.7" fill="#111"/>`;
        areaH = d - kh - top - pad - 0.6;
      }
      const isStepper = ['groove', 'drum', 'seq'].includes(dev.type) || (dev.seq && !dev.keys && dev.type === 'synth' && w > 25);
      const padsLayout = dev.type === 'groove' && d >= 24 && w <= 45;
      if (padsLayout) {
        const ps = Math.min(areaH - 1, w * 0.55);
        s += pads(w - pad - ps, d - pad - ps, ps, ps, R);
        s += display(pad + 0.5, areaY + 0.4, Math.min(areaW - ps - 1.5, 12), Math.min(5, areaH * 0.3), R);
        s += knobGrid(pad, areaY + areaH * 0.42, areaW - ps - 1, areaH * 0.55, R, light, 4);
      } else {
        if (isStepper && areaH > 5) {
          const n = w > 30 ? 16 : 16;
          s += steps(pad + 0.4, d - pad - 1.7, areaW - 0.8, n, R, light);
          areaH -= 2.6;
        }
        const dispW = Math.min(areaW * 0.3, 9);
        if (areaW > 12 && areaH > 3 && (dev.type !== 'synth' || R() > 0.4)) {
          s += display(pad + 0.4, areaY + 0.3, dispW, Math.min(3.4, areaH * 0.45), R);
          s += knobGrid(pad + dispW + 1, areaY, areaW - dispW - 1, areaH, R, light);
        } else {
          s += knobGrid(areaX, areaY, areaW, areaH, R, light);
        }
      }
    }
    s += dust(w, d, R, light);
    // Eigenes Namensschild (kein Hersteller-Logo)
    const fs = Math.max(0.7, Math.min(1.15, w / 22));
    s += `<text x="${f(w - 0.9)}" y="${f(top + 0.1)}" font-size="${f(fs)}" text-anchor="end" fill="${ink}" opacity="0.72" font-family="'Space Grotesk','Segoe UI',sans-serif" letter-spacing="0.08">${esc(dev.name.toUpperCase())}</text>`;
    return s;
  }

  const cache = new Map();
  function deviceArt(dev) {
    if (!cache.has(dev.id)) cache.set(dev.id, art(dev));
    else ensureDefs(dev);
    return cache.get(dev.id);
  }

  root.W1R3D_RENDER = { deviceArt, setDefsHost, shade };
})(typeof window !== 'undefined' ? window : globalThis);
