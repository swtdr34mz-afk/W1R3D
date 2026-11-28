/* W1R3D – Oberfläche: Bibliothek, Tisch, Verkabelung, Panel */
(function () {
  const DB = window.W1R3D_DEVICES, E = window.W1R3D_ENGINE, R = window.W1R3D_RENDER, W = window.W1R3D_WIZARD;
  const $ = s => document.querySelector(s);
  const NS = 'http://www.w3.org/2000/svg';
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const tt = (de, en) => (window.W1R3D_LANG === 'en' ? en : de);
  const STORE = 'w1r3d-setup-v1';

  // ---------- Zustand ----------
  let state = blank();
  let result = null;
  let sel = null; // {kind:'item'|'cable', id}
  let view = { x: -20, y: -30, s: 1 }; // s = Pixel pro cm-Faktor relativ
  let pendingPort = null;
  let playing = false;
  let showInfo = false;
  let layer = 'all'; // all | midi | audio
  let beginner = false;
  try { beginner = localStorage.getItem('w1r3d-beginner') === '1'; } catch (e) { /* egal */ }
  let shoppingNote = null;
  let tab = 'check';
  const history = [];
  let uidN = 1;

  function blank() { return { name: tt('Mein Setup', 'My setup'), table: { w: 160, d: 80 }, items: [], cables: [], dims: {} }; }
  // Geräte mit eigenen Maßen (falls der Nutzer nachgemessen hat)
  const PHOTOS_KEY = 'w1r3d-photos-v1';
  let photos = {};
  try { photos = JSON.parse(localStorage.getItem(PHOTOS_KEY) || '{}'); } catch (e) { photos = {}; }
  function savePhotos() { try { localStorage.setItem(PHOTOS_KEY, JSON.stringify(photos)); return true; } catch (e) { return false; } }
  function effDev(id) {
    const base = DB.BY_ID[id]; if (!base) return null;
    const o = state.dims && state.dims[id];
    return o ? { ...base, w: o.w, d: o.d, custom: true } : base;
  }
  function effDB() {
    if (!state.dims || !Object.keys(state.dims).length) return DB;
    const BY_ID = { ...DB.BY_ID };
    for (const id of Object.keys(state.dims)) if (BY_ID[id]) BY_ID[id] = effDev(id);
    return { ...DB, BY_ID };
  }
  const dev = it => effDev(it.dev);
  const role = it => E.roleOf(it, dev(it));
  const item = uid => state.items.find(i => i.uid === uid);
  function newUid(prefix) { let u; do { u = prefix + (uidN++); } while (state.items.some(i => i.uid === u) || state.cables.some(c => c.id === u)); return u; }

  function snapshot() { history.push(JSON.stringify(state)); if (history.length > 60) history.shift(); }
  function undo() { if (!history.length) return toast(tt('Nichts zum Rückgängig machen.', 'Nothing to undo.'), true); state = JSON.parse(history.pop()); sel = null; commit(false); }

  function save() { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* Speicher nicht verfügbar */ } }
  function load() {
    try {
      const h = location.hash.match(/s=([^&]+)/);
      if (h) return JSON.parse(decodeURIComponent(escape(atob(h[1]))));
    } catch (e) { /* ungültiger Link */ }
    try { const s = localStorage.getItem(STORE); if (s) return JSON.parse(s); } catch (e) { /* kein Speicher */ }
    return null;
  }
  function sanitize(s) {
    if (!s || !Array.isArray(s.items)) return blank();
    s.items = s.items.filter(i => DB.BY_ID[i.dev]);
    const ids = new Set(s.items.map(i => i.uid));
    const devOf = uid => DB.BY_ID[s.items.find(i => i.uid === uid).dev];
    s.cables = (s.cables || []).filter(c => ids.has(c.from.uid) && ids.has(c.to.uid)
      && devOf(c.from.uid).ports.some(p => p.id === c.from.port) && devOf(c.to.uid).ports.some(p => p.id === c.to.port));
    s.dims = s.dims || {};
    s.suggested = (s.suggested || []).filter(u => ids.has(u));
    s.table = s.table || { w: 160, d: 80 };
    return s;
  }

  function commit(withSnapshot = true) {
    result = E.analyze(state, effDB());
    save();
    renderBoard();
    renderPanel();
    renderTop();
    renderStatus();
  }

  // ---------- Toast ----------
  let toastT;
  function toast(msg, bad) {
    const t = $('#toast');
    t.textContent = msg; t.className = 'toast show' + (bad ? '' : ' ok');
    clearTimeout(toastT); toastT = setTimeout(() => t.className = 'toast', 3800);
  }

  // ---------- Bibliothek ----------
  let libFilter = 'all', libQuery = '';
  const FILTERS = [['all', tt('Alle', 'All')], ['synth', 'Synths'], ['keys', 'Keyboards'], ['drum', 'Drums'], ['groove', tt('Grooveboxen', 'Grooveboxes')], ['seq', tt('Sequencer', 'Sequencers')], ['ctrl', tt('Controller', 'Controllers')], ['route', tt('MIDI-Verteiler', 'MIDI routing')], ['audio', 'Mixer & Audio']];

  function portBadges(d) {
    const cnt = {};
    for (const p of d.ports.filter(p => !E.isAudio(p))) {
      const k = p.con === 'usb' ? (p.dir === 'host' ? 'USB-Host' : 'USB') : `${p.con === 'trs' ? 'TRS-' + p.trs + ' ' : ''}${p.label.replace(/ [A-H0-9]$/, '')}`;
      cnt[k] = (cnt[k] || { n: 0, c: p.con }); cnt[k].n++;
    }
    const ao = d.ports.filter(p => p.dir === 'aout'), ai = d.ports.filter(p => p.dir === 'ain');
    let aud = '';
    if (d.type === 'mixer' || d.type === 'interface') { const m = ai.filter(p => !p.stereo).length, st = ai.filter(p => p.stereo).length / 2; aud = `${m ? m + '× Mono' : ''}${m && st ? ' + ' : ''}${st ? st + '× Stereo' : ''} ${tt('Kanäle', 'channels')}`; }
    else if (d.type === 'monitor') aud = 'Eingang L/R';
    else if (ao.some(p => p.ch === 'ST')) aud = tt('Audio 3,5 mm Stereo', 'Audio 3.5 mm stereo');
    else if (ao.some(p => p.ch === 'L')) aud = `Audio L/R${ao[0].bal ? tt(' symm.', ' bal.') : ''}`;
    else if (ao.length) aud = `Audio Mono${ao[0].bal ? tt(' symm.', ' bal.') : ''}${ao[0].con === 'j35' ? tt(' 3,5 mm', ' 3.5 mm') : ''}`;
    return Object.entries(cnt).map(([k, v]) => `<span class="b ${v.c}">${v.n > 1 ? v.n + '× ' : ''}${esc(k)}</span>`).join('') + (aud ? `<span class="b aud">${esc(aud)}</span>` : '') + (d.checked ? '' : `<span class="b unk" title="${tt('Anschlüsse noch nicht mit dem Handbuch abgeglichen', 'Ports not yet checked against the manual')}">${tt('ungeprüft', 'unverified')}</span>`);
  }

  function thumb(d, fine) {
    const padX = 1.2, padY = 1.2;
    return `<svg viewBox="${-padX} ${-padY} ${d.w + padX * 2} ${d.d + padY * 2}" preserveAspectRatio="xMidYMid meet">${devVisual(d, fine)}</svg>`;
  }
  // Eigenes Foto (falls vorhanden) oder die Zeichnung
  function devVisual(d, fine) {
    const ph = photos[d.id];
    if (!ph) return R.deviceArt(d, { fine: !!fine });
    const rot = ph.rot || 0, cx = d.w / 2, cy = d.d / 2;
    const iw = rot % 180 ? d.d : d.w, ih = rot % 180 ? d.w : d.d;
    const clip = 'clip-' + d.id;
    return `<defs><clipPath id="${clip}"><rect width="${d.w}" height="${d.d}" rx="0.8"/></clipPath></defs><g filter="url(#f-shadow)"><rect width="${d.w}" height="${d.d}" rx="0.8" fill="#111"/></g><g clip-path="url(#${clip})"><image href="${ph.data}" x="${cx - iw / 2}" y="${cy - ih / 2}" width="${iw}" height="${ih}" preserveAspectRatio="xMidYMid slice" transform="rotate(${rot} ${cx} ${cy})"/></g><rect width="${d.w}" height="${d.d}" rx="0.8" fill="none" stroke="#000" stroke-opacity="0.5" stroke-width="0.12"/>`;
  }

  function renderLibChips() {
    $('#chips').innerHTML = FILTERS.map(([k, l]) => `<button class="chip ${libFilter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('');
  }

  let libObserver;
  function renderLib() {
    const q = libQuery.trim().toLowerCase();
    const list = DB.DEVICES.filter(d => {
      if (libFilter === 'route' ? !d.router : libFilter === 'audio' ? !d.audioDev : (libFilter !== 'all' && d.type !== libFilter)) return false;
      return !q || (d.maker + ' ' + d.name).toLowerCase().includes(q);
    });
    const groups = {};
    for (const d of list) (groups[d.maker] = groups[d.maker] || []).push(d);
    const makers = Object.keys(groups).sort((a, b) => (a === 'Generisch') - (b === 'Generisch') || a.localeCompare(b));
    let html = `<div class="muted" style="margin:4px">${list.length} ${tt('Geräte · antippen oder auf den Tisch ziehen', 'devices · tap or drag onto the table')}</div>`;
    for (const m of makers) {
      html += `<div class="lib-group">${esc(m)}</div>`;
      for (const d of groups[m]) {
        html += `<div class="lib-item" draggable="true" data-dev="${d.id}"><div class="th" data-th="${d.id}"></div><div><div class="nm">${esc(d.name)}</div><div class="mk">${esc(d.typeLabel)}</div><div class="badges">${portBadges(d)}</div></div></div>`;
      }
    }
    if (!list.length) html += tt('<div class="muted" style="margin:12px 4px">Nichts gefunden. Fehlt ein Gerät? Melde es im Discord, dann kommt es rein.</div>', '<div class="muted" style="margin:12px 4px">Nothing found. Missing a device? Report it on the Discord and it\'ll be added.</div>');
    $('#libList').innerHTML = html;
    // Vorschaubilder erst zeichnen, wenn sie sichtbar werden (schont das Handy)
    if (libObserver) libObserver.disconnect();
    libObserver = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) {
        const el = e.target; el.innerHTML = thumb(effDev(el.dataset.th), false); libObserver.unobserve(el);
      }
    }, { root: $('#libList'), rootMargin: '200px' });
    document.querySelectorAll('#libList .th').forEach(el => libObserver.observe(el));
  }

  function freeSpot(d) {
    const T = state.table;
    for (let y = 6; y < T.d + 200; y += 4) for (let x = 4; x + d.w <= Math.max(T.w, d.w + 8) - 2; x += 4) {
      const hit = state.items.some(it => { const o = dev(it); return x < it.x + o.w + 3 && x + d.w + 3 > it.x && y < it.y + o.d + 5 && y + d.d + 5 > it.y; });
      if (!hit) return { x, y };
    }
    return { x: 4, y: T.d + 10 };
  }

  function addDevice(id, at) {
    const d = effDev(id);
    snapshot();
    const pos = at ? { x: Math.round((at.x - d.w / 2) * 2) / 2, y: Math.round((at.y - d.d / 2) * 2) / 2 } : freeSpot(d);
    const it = { uid: newUid('g'), dev: id, x: pos.x, y: pos.y, s: E.defaultSettings(d, state.items, effDB()) };
    state.items.push(it);
    sel = { kind: 'item', id: it.uid };
    commit();
    if (isMobile()) closeSheets();
    toast(tt(`${d.name} liegt auf dem Tisch.`, `${d.name} is on the table.`) + (role(it) === 'master' ? tt(' Es ist jetzt der Master.', ' It\'s now the master.') : ''));
  }

  // ---------- Board ----------
  const board = () => $('#board');
  function applyView() {
    const b = board(), r = b.getBoundingClientRect();
    const scale = 5 * view.s; // px pro cm
    b.setAttribute('viewBox', `${view.x} ${view.y} ${r.width / scale} ${r.height / scale}`);
  }
  function fit() {
    const b = board().getBoundingClientRect();
    let minX = 0, minY = -10, maxX = state.table.w, maxY = state.table.d;
    for (const it of state.items) { const d = dev(it); minX = Math.min(minX, it.x); minY = Math.min(minY, it.y - 12); maxX = Math.max(maxX, it.x + d.w); maxY = Math.max(maxY, it.y + d.d); }
    const w = maxX - minX + 16, h = maxY - minY + 16;
    view.s = Math.max(0.15, Math.min(4, Math.min(b.width / w, b.height / h) / 5));
    const scale = 5 * view.s;
    view.x = minX - 8 - (b.width / scale - w) / 2; view.y = minY - 8 - (b.height / scale - h) / 2;
    applyView();
  }
  function toBoard(ev) {
    const b = board(), pt = b.createSVGPoint();
    pt.x = ev.clientX; pt.y = ev.clientY;
    return pt.matrixTransform(b.getScreenCTM().inverse());
  }

  const PLUG = 2.1; // Steckerlänge in cm
  function cablePath(a, b) {
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    const lift = 5 + dist * 0.22;
    const ay = a.y - PLUG, by = b.y - PLUG;
    return `M${a.x} ${ay} C${a.x} ${ay - lift}, ${b.x} ${by - lift}, ${b.x} ${by}`;
  }
  // Stecker von oben: Knickschutz + Steckerkörper mit Metallglanz und farbigem Ring
  function plug(pt, con) {
    const w = con === 'din' ? 1.35 : con === 'usb' ? 1.15 : con === 'audio' ? 1.05 : 0.8;
    const col = { din: '#00f6ff', trs: '#ff2bd6', usb: '#c9d3d6', audio: '#ff8a3d' }[con] || '#00f6ff';
    const x = pt.x - w / 2, y = pt.y - PLUG;
    return `<g pointer-events="none"><rect x="${x + 0.15}" y="${y + 0.35}" width="${w}" height="${PLUG}" rx="0.25" fill="#000" opacity="0.5"/><rect x="${pt.x - w * 0.3}" y="${y - 0.8}" width="${w * 0.6}" height="1" rx="0.25" fill="#1b1e21" stroke="#000" stroke-width="0.05"/><rect x="${x}" y="${y}" width="${w}" height="${PLUG - 0.25}" rx="0.22" fill="url(#g-plug)"/><rect x="${x}" y="${y + PLUG - 0.8}" width="${w}" height="0.26" fill="${col}"/><rect x="${x}" y="${y + PLUG - 0.8}" width="${w}" height="0.26" fill="${col}" opacity="0.6" filter="url(#f-glow)"/><rect x="${x + w * 0.18}" y="${y + 0.15}" width="${w * 0.14}" height="${PLUG - 0.6}" rx="0.06" fill="#fff" opacity="0.18"/></g>`;
  }
  function conOfCable(c) {
    const pf = dev(item(c.from.uid)).ports.find(p => p.id === c.from.port), pt = dev(item(c.to.uid)).ports.find(p => p.id === c.to.port);
    if (E.isAudio(pf)) return 'audio';
    if (pf.con === 'usb') return 'usb';
    if (pf.con === 'trs' || pt.con === 'trs') return 'trs';
    return 'din';
  }

  function issueMarks() {
    const err = new Set(), warn = new Set(), badCables = new Set(), warnCables = new Set();
    for (const i of result.issues) {
      if (i.level === 'red') { i.uids.forEach(u => err.add(u)); i.cables.forEach(c => badCables.add(c)); }
      if (i.level === 'yellow') { i.uids.forEach(u => warn.add(u)); i.cables.forEach(c => warnCables.add(c)); }
    }
    return { err, warn, badCables, warnCables };
  }

  function renderBoard() {
    const T = state.table;
    const marks = issueMarks();
    const used = new Set(state.cables.flatMap(c => [c.from.uid + '|' + c.from.port, c.to.uid + '|' + c.to.port]));
    // Tischplatte: matt, leichte Maserung, Lichtkegel oben links, Kante mit Tiefe
    let s = `<rect x="-0.6" y="-0.6" width="${T.w + 1.2}" height="${T.d + 2.4}" rx="1.6" fill="url(#g-desk-edge)"/>`;
    s += `<rect x="0" y="0" width="${T.w}" height="${T.d}" rx="1.2" fill="#0a0c0d"/>`;
    s += `<rect x="0" y="0" width="${T.w}" height="${T.d}" rx="1.2" fill="#888" filter="url(#f-desk)"/>`;
    s += `<rect x="0" y="0" width="${T.w}" height="${T.d}" rx="1.2" fill="url(#g-spot)"/>`;
    s += `<rect x="0" y="0" width="${T.w}" height="${T.d}" rx="1.2" fill="url(#g-vignette)"/>`;
    s += `<rect x="0.15" y="0.15" width="${T.w - 0.3}" height="${T.d - 0.3}" rx="1.1" fill="none" stroke="#00f6ff" stroke-opacity="0.08" stroke-width="0.12"/>`;
    // Messmarken wie am Oszilloskop: kleine Kreuze alle 10 cm statt Raster
    for (let x = 10; x < T.w; x += 10) for (let y = 10; y < T.d; y += 10) s += `<path d="M${x - 0.35} ${y}h0.7M${x} ${y - 0.35}v0.7" stroke="#1d4246" stroke-width="0.06" opacity="0.7"/>`;
    for (let x = 0; x <= T.w; x += 10) s += `<path d="M${x} ${T.d + 1.2}v${x % 50 ? 0.5 : 0.9}" stroke="#1d4246" stroke-width="0.08"/>`;
    s += `<text x="${T.w}" y="${T.d + 3.6}" text-anchor="end" font-size="1.15" fill="#3f6366" font-family="JetBrains Mono, monospace" letter-spacing="0.2">${tt('TISCH', 'TABLE')} ${T.w} × ${T.d} CM</text>`;

    // Geräte
    const clockHear = new Set(), dead = new Set();
    if (playing) {
      for (const it of state.items) {
        const r = role(it);
        if (r === 'master' || (r === 'slave' && result.hears.get(it.uid).some(h => h.kind === 'clock'))) clockHear.add(it.uid);
        else if (r === 'slave' && (dev(it).seq || dev(it).notesOut)) dead.add(it.uid);
      }
    }
    for (const it of state.items) {
      const d = dev(it);
      const cls = ['dev'];
      if (sel && sel.kind === 'item' && sel.id === it.uid) cls.push('sel');
      else if (marks.err.has(it.uid)) cls.push('err');
      else if (marks.warn.has(it.uid)) cls.push('warn');
      if (clockHear.has(it.uid)) cls.push('beat');
      if (dead.has(it.uid)) cls.push('dead');
      s += `<g class="${cls.join(' ')}" data-uid="${it.uid}" transform="translate(${it.x} ${it.y})">${devVisual(d, true)}<rect class="outline" x="-0.4" y="-0.4" width="${d.w + 0.8}" height="${d.d + 0.8}" rx="1.2"/>`;
      const r = role(it);
      if (!d.router && !d.audioDev && (d.clock.send || d.clock.recv)) {
        const txt = r === 'master' ? 'MASTER' : r === 'slave' ? 'SLAVE' : tt('FREI', 'FREE');
        s += `<g transform="translate(${d.w - 5} ${d.d + 1})" ${r === 'master' ? 'filter="url(#f-glow)"' : ''}><rect width="5" height="1.5" rx="0.1" fill="${r === 'master' ? '#00f6ff' : '#000'}" stroke="#00f6ff" stroke-opacity="${r === 'master' ? 1 : 0.45}" stroke-width="0.07"/><text x="2.5" y="1.06" font-size="0.82" text-anchor="middle" fill="${r === 'master' ? '#000' : '#9fe9ec'}" font-weight="700" font-family="JetBrains Mono, monospace" letter-spacing="0.12">${txt}</text></g>`;
      }
      if ((state.suggested || []).includes(it.uid)) s += `<rect x="-0.9" y="-0.9" width="${d.w + 1.8}" height="${d.d + 1.8}" rx="1.4" fill="none" stroke="#ffd36b" stroke-width="0.2" stroke-dasharray="1 0.6"/><g transform="translate(0 ${d.d + 1})"><rect width="6.6" height="1.5" rx="0.1" fill="#ffd36b"/><text x="3.3" y="1.06" font-size="0.82" text-anchor="middle" fill="#201a00" font-weight="700" font-family="JetBrains Mono, monospace" letter-spacing="0.1">${tt('VORSCHLAG', 'SUGGESTED')}</text></g>`;
      s += `</g>`;
    }
    // Kabel
    let plugs = '';
    for (const c of state.cables) {
      const F = item(c.from.uid), Tt = item(c.to.uid);
      const a = E.portPos(F, dev(F), c.from.port), b = E.portPos(Tt, dev(Tt), c.to.port);
      const p = cablePath(a, b), con = conOfCable(c);
      if (layer === 'midi' && con === 'audio' || layer === 'audio' && con !== 'audio') continue;
      const isSel = sel && sel.kind === 'cable' && sel.id === c.id;
      s += `<path class="cable shadow" d="${p}" transform="translate(0.35 0.7)"/>`;
      s += `<path class="cable body" d="${p}"/>`;
      s += `<path class="cable main ${con} ${c.jack === 'TS' && con === 'audio' ? 'ts' : ''} ${marks.badCables.has(c.id) ? 'broken' : marks.warnCables.has(c.id) ? 'warnc' : ''} ${isSel ? 'sel' : ''}" d="${p}"/>`;
      s += `<path class="cable shine" d="${p}"/>`;
      plugs += plug(a, con) + plug(b, con);
      if (playing && (result.carry[c.id] || []).includes('clock')) s += `<path class="cable flow" d="${p}"/>`;
      s += `<path class="cable hit" data-cable="${c.id}" d="${p}"><title>${esc(cableTitle(c))}</title></path>`;
    }
    s += plugs;
    // Buchsen
    for (const it of state.items) {
      const d = dev(it);
      const dense = d.w / (d.ports.length + 1) < 2.6;
      d.ports.forEach((p, pi) => {
        const au = E.isAudio(p);
        if (layer === 'midi' && au || layer === 'audio' && !au) return;
        const pos = E.portPos(it, d, p.id), k = it.uid + '|' + p.id;
        const ly = pos.y + 1.85 + (dense && pi % 2 ? 0.95 : 0);
        const cls = `port ${au ? 'audio' : p.con} ${used.has(k) ? 'used' : ''} ${pendingPort && pendingPort.uid === it.uid && pendingPort.port === p.id ? 'pending' : ''}`;
        const lbl = p.con === 'trs' ? `${p.label}·${p.trs}` : p.label;
        const lw = Math.max(1.6, lbl.length * 0.42 + 0.5);
        s += `<g class="${cls}" data-puid="${it.uid}" data-port="${p.id}"><circle class="hit" cx="${pos.x}" cy="${pos.y}" r="1.7"/>${socket(pos, p)}<rect class="lblbg" x="${pos.x - lw / 2}" y="${ly - 0.62}" width="${lw}" height="0.86" rx="0.12"/><text class="lbl" x="${pos.x}" y="${ly}" text-anchor="middle">${esc(lbl)}</text><title>${esc(d.name + ' · ' + p.label + ' (' + E.describeCon(p) + ')')}</title></g>`;
      });
    }
    s += `<path id="tempCable" class="temp-cable" d=""/>`;
    board().querySelector('#layer').innerHTML = s;
    $('#emptyHint').style.display = state.items.length ? 'none' : 'grid';
  }

  // Buchsen von oben: DIN mit Pins, Klinke mit Mutter, USB eckig – farbiger Ring zeigt die Art
  function socket(pos, p) {
    const { x, y } = pos;
    if (p.con === 'usb') return `<rect x="${x - 0.75}" y="${y - 0.45}" width="1.5" height="0.9" rx="0.15" fill="url(#g-metal)"/><rect x="${x - 0.55}" y="${y - 0.25}" width="1.1" height="0.5" rx="0.08" fill="#050607"/><rect class="glow" x="${x - 0.95}" y="${y - 0.65}" width="1.9" height="1.3" rx="0.25"/>`;
    if (p.con === 'din') {
      let pins = '';
      for (let k = 0; k < 5; k++) { const a = Math.PI * (0.15 + k * 0.175); pins += `<circle cx="${(x + Math.cos(a + Math.PI) * 0.38).toFixed(2)}" cy="${(y + Math.sin(a + Math.PI) * 0.38 * -1).toFixed(2)}" r="0.07" fill="#9aa3a7"/>`; }
      return `<circle cx="${x}" cy="${y}" r="0.88" fill="url(#g-metal)"/><circle cx="${x}" cy="${y}" r="0.68" fill="#050607"/>${pins}<circle class="glow" cx="${x}" cy="${y}" r="1.1"/>`;
    }
    const r = p.con === 'j35' || p.con === 'trs' ? 0.45 : 0.6;
    const nut = [0, 1, 2, 3, 4, 5].map(k => { const a = Math.PI / 3 * k + Math.PI / 6; return `${(x + Math.cos(a) * r * 1.6).toFixed(2)},${(y + Math.sin(a) * r * 1.6).toFixed(2)}`; }).join(' ');
    return `<polygon points="${nut}" fill="url(#g-metal)"/><circle cx="${x}" cy="${y}" r="${r}" fill="#050607"/><circle class="glow" cx="${x}" cy="${y}" r="${r * 1.95}"/>`;
  }

  function cableTitle(c) {
    const F = item(c.from.uid), T = item(c.to.uid);
    const pf = dev(F).ports.find(p => p.id === c.from.port), pt = dev(T).ports.find(p => p.id === c.to.port);
    const car = (result && result.carry[c.id]) || [];
    const what = { clock: 'Clock/Start/Stop', notes: tt('Noten', 'notes'), audio: 'Audio' };
    return `${dev(F).name} ${pf.label} → ${dev(T).name} ${pt.label}${car.length ? tt(' · trägt: ', ' · carries: ') + car.map(k => what[k]).join(', ') : tt(' · trägt nichts', ' · carries nothing')}`;
  }

  // ---------- Zeiger-Bedienung ----------
  let drag = null;
  const pointers = new Map();

  function onDown(ev) {
    board().setPointerCapture(ev.pointerId);
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pointers.size === 2) { drag = { kind: 'pinch', d0: pinchDist(), s0: view.s }; return; }
    const t = ev.target;
    const pt = toBoard(ev);
    const portEl = t.closest('[data-port]');
    const cabEl = t.closest('[data-cable]');
    const devEl = t.closest('[data-uid]');
    if (portEl) {
      const ref = { uid: portEl.dataset.puid, port: portEl.dataset.port };
      if (pendingPort && !(pendingPort.uid === ref.uid && pendingPort.port === ref.port)) { connect(pendingPort, ref); pendingPort = null; renderBoard(); return; }
      drag = { kind: 'cable', from: ref, start: pt, moved: false };
      return;
    }
    if (cabEl) { sel = { kind: 'cable', id: cabEl.dataset.cable }; pendingPort = null; tab = 'insp'; renderBoard(); renderPanel(); openPanelOnMobile(); return; }
    if (devEl) {
      const it = item(devEl.dataset.uid);
      sel = { kind: 'item', id: it.uid }; pendingPort = null;
      if (!isMobile()) tab = 'insp';
      drag ={ kind: 'move', uid: it.uid, dx: pt.x - it.x, dy: pt.y - it.y, moved: false, snap: false };
      renderBoard(); renderPanel();
      return;
    }
    if (pendingPort) { pendingPort = null; renderBoard(); }
    drag = { kind: 'pan', cx: ev.clientX, cy: ev.clientY, vx: view.x, vy: view.y, moved: false };
  }

  function pinchDist() { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); }

  function onMove(ev) {
    if (pointers.has(ev.pointerId)) pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (!drag) return;
    if (drag.kind === 'pinch') { if (pointers.size === 2) zoomAt(null, drag.s0 * pinchDist() / drag.d0); return; }
    const pt = toBoard(ev);
    if (drag.kind === 'move') {
      const it = item(drag.uid);
      if (!drag.moved) { snapshot(); drag.moved = true; }
      it.x = Math.round((pt.x - drag.dx) * 2) / 2; it.y = Math.round((pt.y - drag.dy) * 2) / 2;
      renderBoard();
    } else if (drag.kind === 'cable') {
      if (Math.hypot(pt.x - drag.start.x, pt.y - drag.start.y) > 0.8) drag.moved = true;
      const F = item(drag.from.uid);
      const a = E.portPos(F, dev(F), drag.from.port);
      board().querySelector('#tempCable').setAttribute('d', `M${a.x} ${a.y} C${a.x} ${a.y - 6}, ${pt.x} ${pt.y - 6}, ${pt.x} ${pt.y}`);
    } else if (drag.kind === 'pan') {
      const scale = 5 * view.s;
      if (Math.abs(ev.clientX - drag.cx) + Math.abs(ev.clientY - drag.cy) > 3) drag.moved = true;
      view.x = drag.vx - (ev.clientX - drag.cx) / scale; view.y = drag.vy - (ev.clientY - drag.cy) / scale;
      applyView();
    }
  }

  function onUp(ev) {
    pointers.delete(ev.pointerId);
    if (!drag) return;
    const d = drag; drag = null;
    if (d.kind === 'pinch') return;
    if (d.kind === 'move' && d.moved) commit();
    if (d.kind === 'cable') {
      board().querySelector('#tempCable').setAttribute('d', '');
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const portEl = el && el.closest && el.closest('[data-port]');
      if (portEl && !(portEl.dataset.puid === d.from.uid && portEl.dataset.port === d.from.port)) {
        connect(d.from, { uid: portEl.dataset.puid, port: portEl.dataset.port });
      } else if (!d.moved) {
        pendingPort = d.from; renderBoard();
        toast(tt('Buchse gewählt – jetzt die Ziel-Buchse antippen.', 'Port selected – now tap the target port.'));
      }
    }
    if (d.kind === 'pan' && !d.moved && sel) { sel = null; renderBoard(); renderPanel(); }
  }

  function zoomAt(ev, ns) {
    const b = board().getBoundingClientRect();
    const cx = ev ? ev.clientX - b.left : b.width / 2, cy = ev ? ev.clientY - b.top : b.height / 2;
    const s0 = 5 * view.s; ns = Math.max(0.15, Math.min(6, ns));
    const s1 = 5 * ns;
    view.x += cx / s0 - cx / s1; view.y += cy / s0 - cy / s1; view.s = ns;
    applyView();
  }

  function connect(a, b) {
    const A = item(a.uid), B = item(b.uid);
    const pa = dev(A).ports.find(p => p.id === a.port), pb = dev(B).ports.find(p => p.id === b.port);
    const r = E.canConnect(a, pa, b, pb);
    if (!r.ok) return toast(r.reason, true);
    const busyCount = x => state.cables.filter(c => (c.from.uid === x.uid && c.from.port === x.port) || (c.to.uid === x.uid && c.to.port === x.port)).length;
    // Stereo-3,5-mm-Ausgang darf zwei Kabel haben (Y-Kabel: links + rechts)
    const busy = [[a, pa], [b, pb]].map(([x, p]) => busyCount(x) >= (p.ch === 'ST' ? 2 : 1) ? x : null).find(Boolean);
    if (busy) return toast(tt('Diese Buchse ist schon belegt. Tipp das Kabel an und entferne es zuerst.', 'That port is already in use. Tap the cable and remove it first.'), true);
    snapshot();
    const pf = r.from === a ? pa : pb, pt = r.from === a ? pb : pa;
    const c = { id: newUid('k'), from: { uid: r.from.uid, port: r.from.port }, to: { uid: r.to.uid, port: r.to.port } };
    Object.assign(c, E.defaultCable(pf, pt));
    // Bewusst Typ A als Startwert, damit der Nutzer prüft, ob sein Adapter passt
    if (c.adapter) c.adapter = 'A';
    state.cables.push(c);
    sel = { kind: 'cable', id: c.id };
    commit();
    const reds = result.issues.filter(i => i.level === 'red' && i.cables.includes(c.id));
    if (reds.length) toast(reds[0].title + ': ' + reds[0].text, true);
    else toast(`${tt('Verbunden', 'Connected')}: ${dev(A).name} ↔ ${dev(B).name}`);
  }

  // ---------- Fixes ----------
  function applyFix(fx) {
    if (!fx) return;
    snapshot();
    if (fx.type === 'adapter') state.cables.find(c => c.id === fx.cable).adapter = fx.value;
    if (fx.type === 'cable') state.cables.find(c => c.id === fx.cable)[fx.key] = fx.value;
    if (fx.type === 'master') { history.pop(); return setMaster(fx.uid); }
    if (fx.type === 'set') {
      const it = item(fx.uid);
      if (fx.key === 'portMode') it.s.portMode[fx.port] = fx.value; else it.s[fx.key] = fx.value;
    }
    if (fx.type === 'matrix') {
      const it = item(fx.uid), d = dev(it);
      if (!it.s.matrix) it.s.matrix = fullMatrix(d);
      for (const i of fx.ins) if (!it.s.matrix[i].includes(fx.out)) it.s.matrix[i].push(fx.out);
    }
    commit();
    toast(tt('Erledigt: ', 'Done: ') + fx.label);
  }
  function fullMatrix(d) {
    const m = {};
    for (const p of d.ports.filter(p => p.dir === 'in' || p.dir === 'host')) m[p.id] = d.ports.filter(q => q.id !== p.id && (q.dir === 'out' || q.dir === 'host')).map(q => q.id);
    return m;
  }
  function setMaster(uid) {
    snapshot();
    for (const it of state.items) {
      const d = dev(it); delete it.s.clockSend;
      if (d.router || d.audioDev) continue;
      if (it.uid === uid && d.clock.send) it.s.clock = 'master';
      else if (role(it) === 'master' || !it.s.clock) it.s.clock = d.clock.recv ? 'slave' : 'free';
    }
    commit();
  }

  // ---------- Panel ----------
  function renderPanel() {
    const r = result.issues;
    const nr = r.filter(i => i.level === 'red').length, ny = r.filter(i => i.level === 'yellow').length, ng = r.filter(i => i.level === 'green').length;
    const nt = r.filter(i => i.level === 'tip' && (!i.quiet || beginner)).length;
    $('#tabs').innerHTML = [['check', `${tt('Prüfung', 'Check')}${nr ? `<span class="n r">${nr}</span>` : ny ? `<span class="n y">${ny}</span>` : ''}`], ['cables', tt('Kabel', 'Cables')], ['sheets', tt('Einstellungen', 'Settings')], ['insp', tt('Gerät', 'Device')]]
      .map(([k, l]) => `<button class="tab ${tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('');
    const mn = $('#mnavCheck'); if (mn) mn.innerHTML = tt('Prüfung', 'Check') + (nr ? `<span class="n">${nr}</span>` : '');
    let h = '';
    if (tab === 'check') {
      if (!state.items.length) h = tt('<p class="muted">Leg Geräte auf den Tisch und verkabel sie. Hier siehst du dann sofort, ob Clock, Start/Stop und Noten ankommen.</p>', '<p class="muted">Put devices on the table and cable them up. You\'ll see right here whether clock, start/stop and notes arrive.</p>');
      else {
        h += `<div class="summary"><div class="sum r"><b>${nr}</b><span>${tt('Fehler', 'Errors')}</span></div><div class="sum y"><b>${ny}</b><span>${tt('Hinweise', 'Warnings')}</span></div><div class="sum t"><b>${nt}</b><span>${tt('Tipps', 'Tips')}</span></div><div class="sum g"><b>${ng}</b><span>${tt('passt', 'OK')}</span></div></div>`;
        if (shoppingNote) h += `<div class="issue tip"><h4><span class="dot tip"></span>${tt('Dein Setup vom Assistenten', 'Your setup from the wizard')}</h4><p>${shoppingNote.notes.map(esc).join('<br>')}</p>${shoppingNote.suggested.length ? `<div class="tip"><b>${tt('Vorgeschlagen (gelb markiert):', 'Suggested (marked yellow):')}</b><br>${shoppingNote.suggested.map(x => `${esc(x.name)} – ${esc(x.why)}`).join('<br>')}</div>` : ''}${shoppingNote.buy.length ? `<div class="tip"><b>${tt('Das brauchst du noch:', 'You still need:')}</b><br>${shoppingNote.buy.map(esc).join('<br>')}</div>` : `<div class="tip">${tt('Kabel: Du hast alles, was du brauchst.', 'Cables: you have everything you need.')}</div>`}<div class="fix"><button class="btn small" id="closeNote"${tt('>Ausblenden<', '>Hide<')}/button></div></div>`;
        if (!nr && !ny && state.cables.length) h += `<div class="issue green"><h4><span class="dot green"></span>${tt('Setup sieht gut aus', 'Setup looks good')}</h4><p>${tt('Keine Fehler gefunden. Drück oben auf „▶ Start“, um den Signalweg zu sehen.', 'No errors found. Hit “▶ Start” at the top to see the signal flow.')}</p></div>`;
        const mc = result.masterCompare || [];
        if (mc.length >= 2) {
          const cur = state.items.find(it => role(it) === 'master');
          h += `<details class="mtest" ${beginner ? 'open' : ''}><summary>${tt('Master testen – welches Gerät gibt den Takt am besten vor?', 'Test master – which device is best at setting the tempo?')}</summary><table class="list"><tr><th>${tt('Als Master', 'As master')}</th>${tt('<th>Fehler</th>', '<th>Errors</th>')}${tt('<th>synchron</th>', '<th>in sync</th>')}<th></th></tr>${mc.map((m, k) => `<tr><td>${esc(m.name)}${k === 0 ? tt(' <span class="best">beste Wahl</span>', ' <span class="best">best choice</span>') : ''}</td><td class="${m.red ? 'bad' : 'good'}">${m.red}</td><td>${m.synced}</td><td>${cur && cur.uid === m.uid ? `<span class="muted">${tt('aktiv', 'active')}</span>` : `<button class="btn small" data-master="${m.uid}">${tt('Testen', 'Test')}</button>`}</td></tr>`).join('')}</table><div class="muted">${tt('„Testen“ stellt das Gerät als Master ein, alle anderen werden Slave. Mit ↶ kommst du zurück.', '“Test” makes the device the master and all others slaves. ↶ takes you back.')}</div></details>`;
        }
        r.forEach((i, k) => {
          if (i.level === 'info' && (!showInfo || i.quiet && !showInfo)) return;
          if (i.quiet && i.level === 'tip' && !beginner) return;
          const gl = beginner && i.topic && E.GLOSSARY[i.topic] ? `<details class="gloss">${tt('<summary>Was heißt das?</summary>', '<summary>What does that mean?</summary>')}${esc(E.GLOSSARY[i.topic])}</details>` : '';
          h += `<div class="issue ${i.level}" data-issue="${k}"><h4><span class="dot ${i.level}"></span>${i.level === 'tip' ? tt('Tipp: ', 'Tip: ') : ''}${esc(i.title)}</h4><p>${esc(i.text)}</p>${i.tip ? `<div class="tip">${esc(i.tip)}</div>` : ''}${gl}${i.fix ? `<div class="fix"><button class="btn small primary" data-fix="${k}">${esc(i.fix.label)}</button></div>` : ''}</div>`;
        });
        const ni = r.filter(i => i.level === 'info').length;
        h += `<label class="toggle-row"><input type="checkbox" id="showInfo" ${showInfo ? 'checked' : ''}> ${ni}${tt(' Infos anzeigen (z. B. ungeprüfte Gerätedaten)', ' show info (e.g. unverified device data)')}</label>`;
      }
    } else if (tab === 'cables') {
      const cl = result.cableList;
      if (!cl.length) h = tt('<p class="muted">Noch keine Kabel geplant.</p>', '<p class="muted">No cables planned yet.</p>');
      else {
        const row = c => `<tr><td class="n">${c.n}×</td><td>${esc(c.label)}</td><td>${c.len ? (c.len >= 100 ? (c.len / 100).toString().replace('.', tt(',', '.')) + ' m' : c.len + ' cm') : '–'}</td></tr>`;
        const midi = cl.filter(c => !c.audio), aud = cl.filter(c => c.audio);
        if (midi.length) h += `<h5 class="sub">MIDI</h5><table class="list"><tr><th>${tt('Anz.', 'Qty')}</th><th>${tt('Kabel / Adapter', 'Cable / adapter')}</th><th>${tt('Länge', 'Length')}</th></tr>` + midi.map(row).join('') + '</table>';
        if (aud.length) h += `<h5 class="sub">Audio</h5><table class="list"><tr><th>${tt('Anz.', 'Qty')}</th><th>${tt('Kabel', 'Cable')}</th><th>${tt('Länge', 'Length')}</th></tr>` + aud.map(row).join('') + '</table>';
        h += `<p class="muted">${tt('Längen sind aus den Abständen auf dem Tisch geschätzt, mit etwas Reserve, und auf übliche Kabellängen aufgerundet.', 'Lengths are estimated from the distances on the table, with some slack, and rounded up to common cable lengths.')}</p><div class="actions"><button class="btn" id="copyList">${tt('Einkaufsliste kopieren', 'Copy shopping list')}</button></div>`;
      }
    } else if (tab === 'sheets') {
      if (!state.items.length) h = tt('<p class="muted">Hier erscheint für jedes Gerät ein Einstellzettel.</p>', '<p class="muted">A settings sheet for every device appears here.</p>');
      for (const sh of result.sheets) {
        h += `<div class="sheet"><h4>${esc(sh.name)}${sh.checked ? '' : `<span class="unchecked">${tt('Daten ungeprüft', 'Data unverified')}</span>`}</h4><div class="mk">${esc(sh.maker)}</div>`;
        for (const l of sh.lines) h += l.k === tt('Achtung', 'Warning') ? `<div class="ln warn"><span class="v">⚠ ${esc(l.v)}</span></div>` : `<div class="ln"><span>${esc(l.k)}</span><span class="v">${esc(l.v)}</span>${l.m ? `<span class="m">${esc(l.m)}</span>` : ''}</div>`;
        if (!sh.lines.length) h += `<div class="muted">${tt('Nichts einzustellen.', 'Nothing to set.')}</div>`;
        h += '</div>';
      }
    } else if (tab === 'insp') h = inspector();
    $('#pane').innerHTML = h;
  }

  function sw(on, attrs) { return `<button class="sw ${on ? 'on' : ''}" ${attrs}></button>`; }

  function inspector() {
    if (!sel) return tt('<p class="muted">Tipp ein Gerät oder ein Kabel auf dem Tisch an, um es hier einzustellen.</p>', '<p class="muted">Tap a device or cable on the table to set it up here.</p>');
    if (sel.kind === 'cable') {
      const c = state.cables.find(x => x.id === sel.id); if (!c) return '';
      const F = item(c.from.uid), T = item(c.to.uid);
      const pf = dev(F).ports.find(p => p.id === c.from.port), pt = dev(T).ports.find(p => p.id === c.to.port);
      const car = result.carry[c.id] || [];
      let h = `<div class="insp">${tt('<h3>Kabel</h3>', '<h3>Cable</h3>')}<div class="mk">${esc(dev(F).name)} · ${esc(pf.label)} (${E.describeCon(pf)}) → ${esc(dev(T).name)} · ${esc(pt.label)} (${E.describeCon(pt)})</div>`;
      const what = { clock: 'Clock + Start/Stop', notes: tt('Noten', 'Notes'), audio: 'Audio' };
      h += `<div class="row">${tt('<label>Trägt</label>', '<label>Carries</label>')}<span>${car.length ? car.map(k => what[k]).join(', ') : `<span class="muted">${tt('nichts', 'nothing')}</span>`}</span></div>`;
      const opt = (key, val, list) => `<select data-cset="${key}">${list.map(([v, l]) => `<option value="${v}" ${String(val) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
      if (E.isAudio(pf)) {
        const list = pf.ch === 'ST' ? [['Y', tt('Y-Kabel (Stereo → 2 × Mono)', 'Y cable (stereo → 2 × mono)')], ['TS', tt('Normales Kabel (nur links)', 'Plain cable (left only)')]] : [['TS', tt('TS – Mono, unsymmetrisch', 'TS – mono, unbalanced')], ['TRS', tt('TRS – symmetrisch', 'TRS – balanced')]];
        h += `<div class="row"><label>${tt('Kabeltyp', 'Cable type')}</label>${opt('jack', c.jack || 'TS', list)}</div>`;
        h += `<div class="muted">${pf.bal ? 'Ausgang symmetrisch' : 'Ausgang unsymmetrisch'} · ${pt.bal ? 'Eingang symmetrisch' : 'Eingang unsymmetrisch'}. Symmetrisch (TRS) lohnt sich nur, wenn beide Seiten symmetrisch sind.</div>`;
      } else if (pf.con !== 'usb') {
        const trsF = pf.con === 'trs', trsT = pt.con === 'trs';
        if (trsF || trsT) h += `<div class="row"><label>${tt('Klinkenkabel', 'Jack cable')}</label>${opt('jack', c.jack || 'TRS', [['TRS', tt('TRS (Stereo, 3 Kontakte)', 'TRS (stereo, 3 contacts)')], ['TS', tt('TS (Mono, 2 Kontakte)', 'TS (mono, 2 contacts)')]])}</div>`;
        if (trsF !== trsT) h += `<div class="row"><label>Adapter TRS → DIN</label>${opt('adapter', c.adapter || 'A', [['A', tt('MIDI Typ A', 'MIDI Type A')], ['B', tt('MIDI Typ B', 'MIDI Type B')]])}</div><div class="muted">${tt('Die Buchse am Gerät ist Typ', 'The device port is Type')} ${(trsF ? pf : pt).trs}.</div>`;
        if (trsF && trsT) h += `<div class="row">${tt('<label>A↔B-Konverter dazwischen</label>', '<label>A↔B converter in between</label>')}${sw(!!c.conv, 'data-csw="conv"')}</div><div class="muted">${pf.trs === pt.trs ? tt(`Beide Seiten Typ ${pf.trs} – kein Konverter nötig.`, `Both sides Type ${pf.trs} – no converter needed.`) : tt(`Typ ${pf.trs} → Typ ${pt.trs}: Konverter nötig.`, `Type ${pf.trs} → Type ${pt.trs}: converter needed.`)}</div>`;
      }
      h += `<div class="actions"><button class="btn danger" id="delCable"${tt('>Kabel entfernen<', '>Remove cable<')}/button></div></div>`;
      return h;
    }
    const it = item(sel.id); if (!it) return '';
    const d = dev(it);
    let h = `<div class="insp"><h3>${esc(d.name)}${d.checked ? '' : `<span class="unchecked">${tt('Daten ungeprüft', 'Data unverified')}</span>`}</h3><div class="mk">${esc(d.maker)} · ${esc(d.typeLabel)} · ${tt('ca.', 'approx.')} ${d.w} × ${d.d} cm</div>`;
    h += `<div class="art">${thumb(d, true)}</div><div class="ports-list">${portBadges(d)}</div>`;
    const base = DB.BY_ID[d.id];
    h += `<div class="row" style="display:block">${tt('<label>Maße (Breite × Tiefe)</label>', '<label>Size (width × depth)</label>')}<div class="dims"><input type="number" step="0.1" min="3" data-dim="w" value="${d.w}"> × <input type="number" step="0.1" min="3" data-dim="d" value="${d.d}"> cm ${d.custom ? `<button class="btn small" id="resetDims">Original (${base.w} × ${base.d})</button>` : ''}</div><div class="muted">${d.custom ? tt('Von dir angepasst – gilt für alle Geräte dieses Modells in diesem Setup.', 'Adjusted by you – applies to every unit of this model in this setup.') : base.dimsChecked ? tt('Laut Herstellerangabe.', 'Per manufacturer specs.') : tt('Ungefähr – bitte nachmessen und hier eintragen, damit der Plan genau passt.', 'Approximate – please measure and enter it here so the plan fits exactly.')}</div></div>`;
    h += `<div class="row" style="display:block">${tt('<label>Eigenes Foto</label>', '<label>Your own photo</label>')}<div class="muted" style="margin:4px 0 8px">${tt('Fotografier dein Gerät gerade von oben. Es wird auf die echten Maße zugeschnitten und bleibt nur in diesem Browser.', 'Take a photo of your device straight from above. It gets cropped to the real size and stays in this browser only.')}</div><div class="actions" style="margin-top:0"><button class="btn small" id="photoBtn">${photos[d.id] ? tt('Foto ersetzen', 'Replace photo') : tt('Foto wählen', 'Choose photo')}</button>${photos[d.id] ? `<button class="btn small" id="photoRot">${tt('Drehen ↻', 'Rotate ↻')}</button><button class="btn small danger" id="photoDel">${tt('Foto entfernen', 'Remove photo')}</button>` : ''}</div></div>`;
    if (!d.router && !d.audioDev && (d.clock.send || d.clock.recv)) {
      const r = role(it);
      const b = (v, l, ok) => `<button class="seg ${r === v ? 'on' : ''}" data-role="${v}" ${ok ? '' : `disabled title="${tt('Kann dieses Gerät nicht', 'This device can\'t do that')}"`}>${l}</button>`;
      h += `<div class="row" style="display:block">${tt('<label>Takt-Rolle</label>', '<label>Clock role</label>')}<div class="segs">${b('master', 'Master', d.clock.send)}${b('slave', 'Slave', d.clock.recv)}${b('free', tt('Frei', 'Free'), true)}</div><div class="muted">${r === 'master' ? tt('Gibt den Takt vor – hier drückst du auf Start.', 'Sets the tempo – this is where you press Start.') : r === 'slave' ? tt('Folgt dem Takt und Start/Stop vom Master.', 'Follows the tempo and start/stop of the master.') : tt('Ignoriert den Takt und läuft im eigenen Tempo.', 'Ignores the clock and runs at its own tempo.')}${!d.clock.send ? tt(' Kann selbst keine Clock senden.', ' Can\'t send clock itself.') : ''}${!d.clock.recv ? tt(' Kann keine MIDI-Clock empfangen.', ' Can\'t receive MIDI clock.') : ''}</div></div>`;
    }
    if (d.rx) h += `<div class="row">${tt('<label>Empfangskanal</label>', '<label>Receive channel</label>')}<select data-set="rxCh">${Array.from({ length: 16 }, (_, k) => `<option ${it.s.rxCh === k + 1 ? 'selected' : ''}>${k + 1}</option>`).join('')}</select></div>`;
    if (d.notesOut) h += `<div class="row" style="display:block">${tt('<label>Sendet Noten auf Kanal</label>', '<label>Sends notes on channel</label>')}<div class="chs">${Array.from({ length: 16 }, (_, k) => `<button data-tx="${k + 1}" class="${it.s.txCh.includes(k + 1) ? 'on' : ''}">${k + 1}</button>`).join('')}</div></div>`;
    if (d.softThru) h += `<div class="row">${tt('<label>Soft-Thru (Out reicht Eingang weiter)</label>', '<label>Soft Thru (Out passes the input on)</label>')}${sw(it.s.softThru, 'data-set="softThru"')}</div>`;
    for (const p of d.ports.filter(p => p.sw)) h += `<div class="row"><label>${tt('Buchse', 'Port')} ${esc(p.label)} ${tt('als Thru', 'as Thru')}</label>${sw(it.s.portMode[p.id] === 'thru', `data-pm="${p.id}"`)}</div>`;
    if (d.keys) h += `<div class="row">${tt('<label>Local Control aus</label>', '<label>Local Control off</label>')}${sw(it.s.localOff, 'data-set="localOff"')}</div>`;
    if (d.type === 'hub') {
      const m = it.s.matrix || fullMatrix(d);
      const ins = d.ports.filter(p => p.dir === 'in' || p.dir === 'host'), outs = d.ports.filter(p => p.dir === 'out' || p.dir === 'host');
      h += `<div class="row" style="display:block">${tt('<label>Routing (Eingang → Ausgang)</label>', '<label>Routing (input → output)</label>')}<div style="overflow-x:auto"><table class="matrix"><tr><th></th>${outs.map(o => `<th>${esc(o.label.replace('Out ', 'O').replace('USB-Host ', 'H'))}</th>`).join('')}</tr>${ins.map(i => `<tr><th>${esc(i.label.replace('In ', 'I').replace('USB-Host ', 'H'))}</th>${outs.map(o => o.id === i.id ? '<td>·</td>' : `<td><input type="checkbox" data-mx="${i.id}|${o.id}" ${m[i.id].includes(o.id) ? 'checked' : ''}></td>`).join('')}</tr>`).join('')}</table></div></div>`;
    }
    if (d.quirks.length) h += `<div class="row" style="display:block">${tt('<label>Eigenheiten</label>', '<label>Quirks</label>')}<ul class="muted" style="margin:6px 0 0;padding-left:18px">${d.quirks.map(q => `<li>${esc(q)}</li>`).join('')}</ul></div>`;
    h += `<div class="actions"><button class="btn" id="dupItem"${tt('>Duplizieren<', '>Duplicate<')}/button><button class="btn danger" id="delItem"${tt('>Vom Tisch nehmen<', '>Remove from table<')}/button></div></div>`;
    return h;
  }

  function onPanelClick(ev) {
    const t = ev.target;
    if (t.dataset.tab) { tab = t.dataset.tab; renderPanel(); return; }
    const tb = t.closest('[data-tab]'); if (tb) { tab = tb.dataset.tab; renderPanel(); return; }
    if (t.dataset.fix !== undefined) { applyFix(result.issues[+t.dataset.fix].fix); return; }
    const iss = t.closest('[data-issue]');
    if (iss) { flash(result.issues[+iss.dataset.issue].uids); return; }
    if (t.id === 'showInfo') { showInfo = t.checked; renderPanel(); return; }
    if (t.id === 'closeNote') { shoppingNote = null; renderPanel(); return; }
    if (t.dataset.master) { setMaster(t.dataset.master); toast(tt('Neuer Master: ', 'New master: ') + dev(item(t.dataset.master)).name); return; }
    if (t.dataset.role && !t.disabled) {
      const it = item(sel.id);
      if (t.dataset.role === 'master') return setMaster(it.uid);
      snapshot(); it.s.clock = t.dataset.role; delete it.s.clockSend; commit(); return;
    }
    if (t.dataset.csw) { const c = state.cables.find(x => x.id === sel.id); snapshot(); c[t.dataset.csw] = !c[t.dataset.csw]; commit(); return; }
    if (t.id === 'copyList') {
      const txt = result.cableList.map(c => `${c.n}× ${c.label}${c.len ? ' – ' + (c.len >= 100 ? c.len / 100 + ' m' : c.len + ' cm') : ''}`).join('\n');
      copy(txt, tt('Einkaufsliste kopiert.', 'Shopping list copied.')); return;
    }
    if (t.id === 'delCable') { snapshot(); state.cables = state.cables.filter(c => c.id !== sel.id); sel = null; commit(); return; }
    if (t.id === 'delItem') { snapshot(); const u = sel.id; state.items = state.items.filter(i => i.uid !== u); state.cables = state.cables.filter(c => c.from.uid !== u && c.to.uid !== u); sel = null; commit(); return; }
    if (t.id === 'resetDims') { const it = item(sel.id); snapshot(); delete state.dims[it.dev]; commit(); return; }
    if (t.id === 'photoBtn') { $('#photoFile').click(); return; }
    if (t.id === 'photoRot') { const id = item(sel.id).dev; photos[id].rot = ((photos[id].rot || 0) + 90) % 360; savePhotos(); renderBoard(); renderPanel(); return; }
    if (t.id === 'photoDel') { delete photos[item(sel.id).dev]; savePhotos(); renderBoard(); renderPanel(); renderLib(); return; }
    if (t.id === 'dupItem') { const it = item(sel.id); addDevice(it.dev); return; }
    if (t.dataset.set && t.classList.contains('sw')) {
      const it = item(sel.id), k = t.dataset.set;
      snapshot(); it.s[k] = !it.s[k]; commit(); return;
    }
    if (t.dataset.pm) { const it = item(sel.id); snapshot(); it.s.portMode[t.dataset.pm] = it.s.portMode[t.dataset.pm] === 'thru' ? 'out' : 'thru'; commit(); return; }
    if (t.dataset.tx) {
      const it = item(sel.id), n = +t.dataset.tx; snapshot();
      it.s.txCh = it.s.txCh.includes(n) ? it.s.txCh.filter(x => x !== n) : [...it.s.txCh, n].sort((a, b) => a - b); commit(); return;
    }
    if (t.dataset.mx) {
      const it = item(sel.id), d = dev(it), [i, o] = t.dataset.mx.split('|'); snapshot();
      if (!it.s.matrix) it.s.matrix = fullMatrix(d);
      it.s.matrix[i] = t.checked ? [...it.s.matrix[i], o] : it.s.matrix[i].filter(x => x !== o); commit(); return;
    }
  }
  function onPanelChange(ev) {
    // Erst nach dem Event neu zeichnen – sonst stört das Ersetzen des Panels das Verlassen des Eingabefelds
    setTimeout(() => handlePanelChange(ev.target), 0);
  }
  function handlePanelChange(t) {
    if (t.dataset.dim) {
      const it = item(sel.id), d = dev(it), v = Math.max(3, Math.min(250, +t.value || 0));
      snapshot();
      state.dims = state.dims || {};
      state.dims[it.dev] = { w: t.dataset.dim === 'w' ? v : d.w, d: t.dataset.dim === 'd' ? v : d.d };
      commit(); return;
    }
    if (t.dataset.set === 'rxCh') { const it = item(sel.id); snapshot(); it.s.rxCh = +t.value; commit(); }
    if (t.dataset.cset) { const c = state.cables.find(x => x.id === sel.id); snapshot(); c[t.dataset.cset] = t.value; commit(); }
  }

  function flash(uids) {
    uids.forEach(u => { const g = board().querySelector(`[data-uid="${u}"]`); if (g) { g.classList.remove('flash'); void g.getBBox(); g.classList.add('flash'); } });
    if (isMobile()) closeSheets();
  }

  // ---------- Kopfzeile ----------
  function renderStatus() {
    const st = $('#status'); if (!st) return;
    const nr = result.issues.filter(i => i.level === 'red').length, ny = result.issues.filter(i => i.level === 'yellow').length;
    const m = state.items.find(it => role(it) === 'master' && !dev(it).router && !dev(it).audioDev);
    const midi = state.cables.filter(c => conOfCable(c) !== 'audio').length, aud = state.cables.length - midi;
    st.innerHTML = `<span class="lv"><i></i>${tt('Live-Plan', 'Live plan')}</span><span>${tt('Geräte', 'Devices')} <b>${state.items.length}</b></span><span>${tt('MIDI-Kabel', 'MIDI cables')} <b>${midi}</b></span><span>${tt('Audio-Kabel', 'Audio cables')} <b>${aud}</b></span><span>Master <b>${m ? esc(dev(m).name) : '–'}</b></span><span class="${nr ? 'bad' : 'ok'}">${tt('Fehler', 'Errors')} <b>${nr}</b></span><span>${tt('Hinweise', 'Warnings')} <b>${ny}</b></span>`;
  }

  function renderTop() {
    const senders = state.items.filter(it => dev(it).clock.send && !dev(it).router && !dev(it).audioDev);
    $('#beginner').checked = beginner;
    $('#beginner').checked = beginner;
    const cur = state.items.find(it => role(it) === 'master' && !dev(it).router && !dev(it).audioDev);
    $('#master').innerHTML = `<option value="">${tt('– keiner –', '– none –')}</option>` + senders.map(it => `<option value="${it.uid}" ${cur && cur.uid === it.uid ? 'selected' : ''}>${esc(dev(it).name)}</option>`).join('');
    $('#setupName').value = state.name || '';
    $('#tw').value = state.table.w; $('#td').value = state.table.d;
  }

  function copy(text, okMsg) {
    const done = () => toast(okMsg);
    try { navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, okMsg)); } catch (e) { fallbackCopy(text, okMsg); }
  }
  function fallbackCopy(text, okMsg) {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast(okMsg); } catch (e) { toast(tt('Kopieren ging nicht – bitte manuell markieren.', 'Copy failed – please select it manually.'), true); }
    ta.remove();
  }

  function shareLink() {
    const code = btoa(unescape(encodeURIComponent(JSON.stringify(state))));
    // Geteilte Links zeigen immer auf die GitHub-Pages-Version (läuft auch lokal aus der Datei)
    const base = location.hostname.endsWith('github.io') ? location.href.split('#')[0] : 'https://swtdr34mz-afk.github.io/W1R3D/';
    copy(base + '#s=' + code, tt('Link zum Setup kopiert.', 'Setup link copied.'));
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = (state.name || 'setup').replace(/[^\w\-]+/g, '_') + '.w1r3d.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function printOut() {
    const svg = board().cloneNode(true);
    svg.removeAttribute('id');
    let minX = 0, minY = -12, maxX = state.table.w, maxY = state.table.d + 4;
    for (const it of state.items) { const d = dev(it); minX = Math.min(minX, it.x); minY = Math.min(minY, it.y - 14); maxX = Math.max(maxX, it.x + d.w); maxY = Math.max(maxY, it.y + d.d + 3); }
    svg.setAttribute('viewBox', `${minX - 4} ${minY} ${maxX - minX + 8} ${maxY - minY + 4}`);
    svg.style.background = '#0b0f12';
    const cl = result.cableList.map(c => `<tr><td>${c.n}×</td><td>${esc(c.label)}</td><td>${c.len ? (c.len >= 100 ? c.len / 100 + ' m' : c.len + ' cm') : ''}</td></tr>`).join('');
    const sh = result.sheets.map(s => `<div class="p-sheet"><b>${esc(s.name)}</b> <small>${esc(s.maker)}</small><br>${s.lines.map(l => `${esc(l.k)}: <b>${esc(l.v)}</b>${l.m ? ` <small>(${esc(l.m)})</small>` : ''}`).join('<br>')}</div>`).join('');
    const iss = result.issues.filter(i => i.level === 'red' || i.level === 'yellow').map(i => `<tr><td>${i.level === 'red' ? tt('Fehler', 'Error') : tt('Hinweis', 'Warning')}</td><td><b>${esc(i.title)}</b> – ${esc(i.text)}</td></tr>`).join('');
    $('#printout').innerHTML = `<h1>${esc(state.name)} – W1R3D</h1><div>${new Date().toLocaleDateString(tt('de-DE', 'en-GB'))}</div><h2>${tt('Aufbau', 'Layout')}</h2>${svg.outerHTML}${iss ? `<h2>${tt('Offene Punkte', 'Open issues')}</h2><table>${iss}</table>` : ''}${tt('<h2>Kabelliste</h2>', '<h2>Cable list</h2>')}<table>${cl}</table>${tt('<h2>Einstellzettel</h2>', '<h2>Settings sheets</h2>')}${sh}`;
    try { window.print(); } catch (e) { toast(tt('Drucken ist hier nicht möglich – öffne die Seite im Browser.', 'Printing isn\'t possible here – open the page in your browser.'), true); }
  }

  // ---------- Beispiel ----------
  function example() {
    const s = blank(); s.name = tt('Beispiel: Digitakt-Setup', 'Example: Digitakt setup'); s.table = { w: 205, d: 92 };
    const put = (uid, id, x, y, ov) => { const d = DB.BY_ID[id]; const it = { uid, dev: id, x, y, s: E.defaultSettings(d, s.items, DB) }; Object.assign(it.s, ov || {}); s.items.push(it); };
    put('g1', 'elektron-digitakt-ii', 66, 46);
    put('g2', 'korg-minilogue-xd', 8, 44);
    put('g3', 'korg-volca-bass', 10, 16);
    put('g4', 'roland-tr-8s', 120, 46);
    put('g5', 'generisch-midi-hub-4-4', 70, 20);
    put('g6', 'behringer-model-d', 116, 14, { rxCh: 3 });
    put('g7', 'arturia-keystep', 64, 72, { clock: 'slave' });
    put('g8', 'generisch-mixer-10-kanale-2-mono-4-stereo', 170, 10);
    s.items.find(i => i.uid === 'g7').s.txCh = [2];
    s.items.find(i => i.uid === 'g1').s.txCh = [1, 2, 4];
    // Hub: Eingang 2 (KeyStep) nicht zurück an Ausgang 4 (KeyStep), sonst Schleife
    s.items.find(i => i.uid === 'g5').s.matrix = { i1: ['o1', 'o2', 'o3', 'o4', 'u'], i2: ['o1', 'o2', 'o3', 'u'], i3: ['o1', 'o2', 'o3', 'o4', 'u'], i4: ['o1', 'o2', 'o3', 'o4', 'u'] };
    s.cables = [
      { id: 'k1', from: { uid: 'g1', port: 'o' }, to: { uid: 'g5', port: 'i1' } },
      { id: 'k2', from: { uid: 'g5', port: 'o1' }, to: { uid: 'g2', port: 'i' } },
      { id: 'k3', from: { uid: 'g2', port: 'o' }, to: { uid: 'g3', port: 'i' } },
      { id: 'k4', from: { uid: 'g5', port: 'o2' }, to: { uid: 'g4', port: 'i' } },
      { id: 'k5', from: { uid: 'g5', port: 'o3' }, to: { uid: 'g6', port: 'i' } },
      { id: 'k6', from: { uid: 'g7', port: 'o' }, to: { uid: 'g5', port: 'i2' } },
      { id: 'k7', from: { uid: 'g5', port: 'o4' }, to: { uid: 'g7', port: 'i' } },
      // Audio zum Mixer (volca absichtlich mit normalem Kabel in einen Mono-Kanal)
      { id: 'a1', from: { uid: 'g3', port: 'S35' }, to: { uid: 'g8', port: 'c1' }, jack: 'TS' },
      { id: 'a2', from: { uid: 'g6', port: 'M' }, to: { uid: 'g8', port: 'c2' }, jack: 'TS' },
      { id: 'a3', from: { uid: 'g1', port: 'Lb' }, to: { uid: 'g8', port: 'c3L' }, jack: 'TS' },
      { id: 'a4', from: { uid: 'g1', port: 'Rb' }, to: { uid: 'g8', port: 'c3R' }, jack: 'TS' },
      { id: 'a5', from: { uid: 'g2', port: 'L' }, to: { uid: 'g8', port: 'c4L' }, jack: 'TS' },
      { id: 'a6', from: { uid: 'g2', port: 'R' }, to: { uid: 'g8', port: 'c4R' }, jack: 'TS' },
      { id: 'a7', from: { uid: 'g4', port: 'L' }, to: { uid: 'g8', port: 'c5L' }, jack: 'TS' },
      { id: 'a8', from: { uid: 'g4', port: 'R' }, to: { uid: 'g8', port: 'c5R' }, jack: 'TS' }
    ];
    return s;
  }


  // ---------- Einsteiger-Assistent ----------
  let wz = null;
  function openWizard() {
    wz = { step: 0, devices: state.items.filter(it => !dev(it).router && !dev(it).audioDev).map(it => it.dev), q: '', master: -1, roles: {}, player: -1, have: { hub: '', mixer: '', monitors: false, din: 0, trs: 0, usb: 0 } };
    $('#wiz').classList.add('open'); renderWizard();
  }
  function closeWizard() { $('#wiz').classList.remove('open'); wz = null; }
  function wzDevs() { return wz.devices.map(id => DB.BY_ID[id]); }
  function renderWizard() {
    const steps = ['Start', tt('Geräte', 'Devices'), tt('Takt', 'Clock'), tt('Wer spielt was?', 'Who plays what?'), tt('Was hast du?', 'What do you have?'), tt('Fertig', 'Done')];
    let h = `<div class="wz-steps">${steps.map((t, k) => `<span class="${k === wz.step ? 'on' : k < wz.step ? 'done' : ''}">${k + 1}. ${t}</span>`).join('')}</div><div class="wz-body">`;
    const devs = wzDevs();
    let canNext = true;
    if (wz.step === 0) {
      h += `${tt('<h2>Hi! Lass uns dein Setup zusammen bauen.</h2><p>Ich frage dich ein paar einfache Dinge: welche Geräte du hast, womit du auf Start drückst und wer Bass oder Drums spielt. Danach stelle ich alles auf den Tisch, verkabele es und sage dir genau, was du an jedem Gerät einstellen musst.</p><p class="muted">Dein aktuelles Setup wird ersetzt – mit ↶ kommst du jederzeit zurück.</p>', '<h2>Hi! Let\\\'s build your setup together.</h2><p>I\\\'ll ask a few simple things: which devices you have, where you press Start and who plays bass or drums. Then I\\\'ll put everything on the table, cable it up and tell you exactly what to set on each device.</p><p class="muted">Your current setup will be replaced – ↶ takes you back any time.</p>')}`;
    } else if (wz.step === 1) {
      h += `${tt('<h2>Welche Geräte hast du?</h2>', '<h2>Which devices do you have?</h2>')}<p class="muted">${tt('Tipp alles an, was mitspielen soll – Synths, Drum Machines, Grooveboxen, Keyboards, Controller. Mixer und MIDI-Hub kommen später.', 'Tap everything that should play along – synths, drum machines, grooveboxes, keyboards, controllers. Mixer and MIDI hub come later.')}</p>`;
      h += `<input class="search" id="wzSearch" placeholder="Suchen … z. B. volca, Digitakt, KeyStep" value="${esc(wz.q)}">`;
      const q = wz.q.trim().toLowerCase();
      const hits = DB.DEVICES.filter(d => !d.router && !d.audioDev && (!q || (d.maker + ' ' + d.name).toLowerCase().includes(q))).slice(0, q ? 40 : 18);
      h += `<div class="wz-hits">${hits.map(d => `<button class="wz-hit" data-wzadd="${d.id}"><b>${esc(d.name)}</b><span>${esc(d.maker)} · ${esc(d.typeLabel)}</span></button>`).join('')}</div>`;
      h += `<h3>${tt('Deine Geräte', 'Your devices')} (${devs.length})</h3><div class="wz-chips">${devs.map((d, k) => `<span class="wz-chip">${esc(d.name)}<button data-wzdel="${k}" aria-label="${tt('entfernen', 'remove')}">×</button></span>`).join('') || `<span class="muted">${tt('Noch nichts gewählt.', 'Nothing selected yet.')}</span>`}</div>`;
      canNext = devs.length > 0;
    } else if (wz.step === 2) {
      const sug = W.suggestMaster(devs);
      h += `${tt('<h2>Mit welchem Gerät willst du auf Start drücken?</h2>', '<h2>Which device do you want to press Start on?</h2>')}<p class="muted">${tt('Dieses Gerät wird dein <b>Master</b>: Es gibt den Takt vor, alle anderen laufen automatisch mit.', 'This device becomes your <b>master</b>: it sets the tempo and everything else follows automatically.')}</p><div class="wz-opts">`;
      devs.forEach((d, k) => { if (d.clock.send) h += `<label class="wz-opt"><input type="radio" name="wzm" value="${k}" ${wz.master === k ? 'checked' : ''}> <b>${esc(d.name)}</b>${k === sug ? ` <span class="best">${tt('mein Vorschlag', 'my pick')}</span>` : ''}</label>`; });
      h += `<label class="wz-opt"><input type="radio" name="wzm" value="-1" ${wz.master === -1 ? 'checked' : ''}>${tt(' Weiß ich nicht – nimm, was am besten passt', ' Not sure – pick whatever fits best')}${sug >= 0 ? ` (${esc(devs[sug].name)})` : ''}</label></div>`;
    } else if (wz.step === 3) {
      const rx = devs.map((d, k) => [d, k]).filter(([d]) => d.rx);
      h += `${tt('<h2>Welches Gerät spielt was?</h2>', '<h2>Which device plays what?</h2>')}<p class="muted">${tt('Danach verteile ich die MIDI-Kanäle – Drums bekommen z. B. Kanal 10, Bass Kanal 1.', 'Then I\\\'ll assign the MIDI channels – e.g. drums get channel 10, bass channel 1.')}</p>`;
      if (!rx.length) h += tt('<p>Keines deiner Geräte empfängt Noten von außen – da gibt es nichts zu verteilen.</p>', '<p>None of your devices receives notes from outside – nothing to assign.</p>');
      for (const [d, k] of rx) h += `<div class="row"><label>${esc(d.name)}</label><select data-wzrole="${k}">${W.ROLES.map(([v, l]) => `<option value="${v}" ${(wz.roles[k] || (d.type === 'drum' ? 'drums' : 'none')) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
      const players = devs.map((d, k) => [d, k]).filter(([d]) => d.notesOut);
      if (players.length) h += `<div class="row">${tt('<label>Womit spielst du die Noten für die Synths?</label>', '<label>What do you play the synth notes with?</label>')}<select id="wzPlayer">${tt('<option value="-1">automatisch</option>', '<option value="-1">automatic</option>')}${players.map(([d, k]) => `<option value="${k}" ${wz.player === k ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div>`;
    } else if (wz.step === 4) {
      const hubs = DB.DEVICES.filter(d => d.type === 'hub' || d.type === 'thru'), mixers = DB.DEVICES.filter(d => d.type === 'mixer' || d.type === 'interface');
      h += `${tt('<h2>Was hast du schon da?</h2>', '<h2>What do you already have?</h2>')}<p class="muted">${tt('Damit ich weiß, was ich einplanen kann – und was du noch kaufen müsstest.', 'So I know what I can plan with – and what you\\\'d still need to buy.')}</p>`;
      h += `<div class="row">${tt('<label>MIDI-Hub / Thru-Box</label>', '<label>MIDI hub / Thru box</label>')}<select id="wzHub"><option value="">${tt('habe keinen', 'none')}</option>${hubs.map(d => `<option value="${d.id}" ${wz.have.hub === d.id ? 'selected' : ''}>${esc(d.maker + ' ' + d.name)}</option>`).join('')}</select></div>`;
      h += `<div class="row">${tt('<label>Mixer / Audio-Interface</label>', '<label>Mixer / audio interface</label>')}<select id="wzMixer"><option value="">${tt('habe keinen', 'none')}</option>${mixers.map(d => `<option value="${d.id}" ${wz.have.mixer === d.id ? 'selected' : ''}>${esc(d.maker_de === 'Generisch' ? d.name : d.maker + ' ' + d.name)}</option>`).join('')}</select></div>`;
      h += `<div class="row">${tt('<label>Ich habe Lautsprecher/Studiomonitore</label>', '<label>I have speakers/studio monitors</label>')}<input type="checkbox" id="wzMon" ${wz.have.monitors ? 'checked' : ''}></div>`;
      h += `<div class="row">${tt('<label>MIDI-Kabel (5-pol DIN)</label>', '<label>MIDI cables (5-pin DIN)</label>')}<input type="number" min="0" class="wz-num" id="wzDin" value="${wz.have.din}"></div>`;
      h += `<div class="row">${tt('<label>3,5-mm-Stereo-Klinkenkabel (TRS)</label>', '<label>3.5 mm stereo jack cables (TRS)</label>')}<input type="number" min="0" class="wz-num" id="wzTrs" value="${wz.have.trs}"></div>`;
      h += `<div class="row">${tt('<label>USB-Kabel</label>', '<label>USB cables</label>')}<input type="number" min="0" class="wz-num" id="wzUsb" value="${wz.have.usb}"></div>`;
    } else if (wz.step === 5) {
      h += `${tt(`<h2>Alles klar!</h2><p>Ich stelle jetzt ${devs.length} Gerät${devs.length > 1 ? 'e' : ''} auf den Tisch, verkabele MIDI und Audio und stelle Master, Slaves und Kanäle ein. Was fehlt, schlage ich dir vor und markiere es gelb.</p><p class="muted">Danach findest du unter „Einstellungen“ für jedes Gerät, was du am echten Gerät einstellen musst.</p>`, `<h2>All set!</h2><p>I\'ll now put ${devs.length} device${devs.length > 1 ? 's' : ''} on the table, cable up MIDI and audio and set master, slaves and channels. Anything missing I\'ll suggest and mark yellow.</p><p class="muted">Afterwards, “Settings” shows what to set on each real device.</p>`)}`;
    }
    h += `</div><div class="wz-foot"><button class="btn ghost" id="wzClose"${tt('>Abbrechen<', '>Cancel<')}/button><div class="spacer"></div>${wz.step > 0 ? `<button class="btn" id="wzBack">${tt('Zurück', 'Back')}</button>` : ''}${wz.step < 5 ? `<button class="btn primary" id="wzNext" ${canNext ? '' : 'disabled'}${tt('>Weiter</button>', '>Next</button>')}` : `<button class="btn primary" id="wzBuild">${tt('Setup bauen', 'Build setup')}</button>`}</div>`;
    $('#wizBox').innerHTML = h;
    const sIn = $('#wzSearch'); if (sIn) { sIn.focus(); sIn.setSelectionRange(sIn.value.length, sIn.value.length); }
  }
  function wzCollect() {
    if (!wz) return;
    const m = document.querySelector('input[name="wzm"]:checked'); if (m) wz.master = +m.value;
    document.querySelectorAll('[data-wzrole]').forEach(sl => { wz.roles[sl.dataset.wzrole] = sl.value; });
    const pl = $('#wzPlayer'); if (pl) wz.player = +pl.value;
    if ($('#wzHub')) {
      wz.have.hub = $('#wzHub').value; wz.have.mixer = $('#wzMixer').value; wz.have.monitors = $('#wzMon').checked;
      wz.have.din = +$('#wzDin').value || 0; wz.have.trs = +$('#wzTrs').value || 0; wz.have.usb = +$('#wzUsb').value || 0;
    }
  }
  function wzBuild() {
    const devs = wzDevs();
    devs.forEach((d, k) => { if (d.rx && !wz.roles[k]) wz.roles[k] = d.type === 'drum' ? 'drums' : 'none'; });
    const out = W.buildSetup({ devices: wz.devices, master: wz.master, roles: wz.roles, player: wz.player, have: { ...wz.have, hub: wz.have.hub || null, mixer: wz.have.mixer || null } }, effDB(), E);
    snapshot();
    state = sanitize(out.state);
    uidN = state.items.length + state.cables.length + 1;
    sel = null; tab = 'check';
    commit();
    shoppingNote = { notes: out.notes, suggested: out.suggested, buy: W.shopping(result.cableList, wz.have) };
    closeWizard(); renderPanel(); fit();
    if (isMobile()) { $('#panel').classList.add('open'); }
    toast(tt('Setup gebaut – schau dir die Prüfung und die Einstellzettel an.', 'Setup built – have a look at the check and the settings sheets.'));
  }
  function onWizardClick(e) {
    const t = e.target.closest('button') || e.target;
    if (t.id === 'wzClose') return closeWizard();
    if (t.id === 'wzNext') { wzCollect(); wz.step++; return renderWizard(); }
    if (t.id === 'wzBack') { wzCollect(); wz.step--; return renderWizard(); }
    if (t.id === 'wzBuild') { wzCollect(); return wzBuild(); }
    if (t.dataset && t.dataset.wzadd) { wz.devices.push(t.dataset.wzadd); return renderWizard(); }
    if (t.dataset && t.dataset.wzdel !== undefined) { wz.devices.splice(+t.dataset.wzdel, 1); wz.roles = {}; return renderWizard(); }
  }

  // ---------- Mobil ----------
  const isMobile = () => window.matchMedia('(max-width: 900px)').matches;
  function closeSheets() { $('#lib').classList.remove('open'); $('#panel').classList.remove('open'); document.querySelectorAll('.mobile-nav button').forEach(b => b.classList.toggle('on', b.dataset.m === 'board')); }
  function openPanelOnMobile() { if (isMobile()) { $('#lib').classList.remove('open'); $('#panel').classList.add('open'); } }

  // ---------- Start ----------
  function init() {
    R.setDefsHost($('#defs'));
    const loaded = load();
    state = sanitize(loaded || example());
    uidN = state.items.length + state.cables.length + 1;
    renderLibChips(); renderLib();
    commit();
    requestAnimationFrame(fit);

    $('#chips').addEventListener('click', e => { const f = e.target.dataset.f; if (f) { libFilter = f; renderLibChips(); renderLib(); } });
    $('#search').addEventListener('input', e => { libQuery = e.target.value; renderLib(); });
    $('#libList').addEventListener('click', e => { const li = e.target.closest('[data-dev]'); if (li) addDevice(li.dataset.dev); });
    $('#libList').addEventListener('dragstart', e => { const li = e.target.closest('[data-dev]'); if (li) e.dataTransfer.setData('text/plain', li.dataset.dev); });
    const st = $('#stage');
    st.addEventListener('dragover', e => e.preventDefault());
    st.addEventListener('drop', e => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (DB.BY_ID[id]) addDevice(id, toBoard(e)); });

    const b = board();
    b.addEventListener('pointerdown', onDown);
    b.addEventListener('pointermove', onMove);
    b.addEventListener('pointerup', onUp);
    b.addEventListener('pointercancel', onUp);
    b.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e, view.s * (e.deltaY < 0 ? 1.12 : 1 / 1.12)); }, { passive: false });
    window.addEventListener('resize', applyView);

    $('#panel').addEventListener('click', onPanelClick);
    $('#panel').addEventListener('change', onPanelChange);
    $('#zin').onclick = () => zoomAt(null, view.s * 1.25);
    $('#zout').onclick = () => zoomAt(null, view.s / 1.25);
    $('#zfit').onclick = fit;
    $('#undo').onclick = undo;
    $('#play').onclick = () => {
      playing = !playing; $('#play').classList.toggle('on', playing); $('#play').textContent = playing ? 'Stop' : 'Start';
      renderBoard();
      if (playing) {
        const red = result.issues.find(i => i.title === tt('Keine Clock', 'No clock'));
        toast(red ? tt('Grün pulsiert = läuft mit. Rot blinkt = bekommt keinen Start.', 'Pulsing green = in sync. Blinking red = gets no start.') : tt('Alle Sequencer bekommen den Start. Grün pulsiert im Takt.', 'All sequencers get the start. Green pulses to the beat.'), !!red);
      }
    };
    $('#master').onchange = e => setMaster(e.target.value || null);
    $('#setupName').onchange = e => { state.name = e.target.value; save(); };
    $('#tw').onchange = e => { snapshot(); state.table.w = Math.max(30, +e.target.value || 160); commit(); };
    $('#td').onchange = e => { snapshot(); state.table.d = Math.max(20, +e.target.value || 80); commit(); };
    $('#menuBtn').onclick = e => { e.stopPropagation(); $('#menu').classList.toggle('open'); };
    document.addEventListener('click', () => $('#menu').classList.remove('open'));
    $('#menu').addEventListener('click', e => {
      const a = e.target.dataset.a; if (!a) return;
      if (a === 'new') { snapshot(); state = blank(); sel = null; commit(); fit(); }
      if (a === 'example') { snapshot(); state = example(); sel = null; commit(); fit(); }
      if (a === 'share') shareLink();
      if (a === 'export') exportJson();
      if (a === 'import') $('#file').click();
      if (a === 'print') printOut();
      if (a === 'wizard') openWizard();
    });
    $('#langBtn').onclick = () => { save(); window.W1R3D_I18N.setLang(window.W1R3D_LANG === 'en' ? 'de' : 'en'); };
    $('#photoFile').onchange = e => {
      const file = e.target.files[0]; e.target.value = '';
      if (!file || !sel || sel.kind !== 'item') return;
      const id = item(sel.id).dev;
      const img = new Image();
      img.onload = () => {
        // Verkleinern, damit es in den Browser-Speicher passt
        const max = 900, k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        photos[id] = { data: c.toDataURL('image/jpeg', 0.82), rot: 0 };
        URL.revokeObjectURL(img.src);
        if (!savePhotos()) toast(tt('Foto wird angezeigt, konnte aber nicht dauerhaft gespeichert werden (Speicher voll).', 'The photo is shown but couldn\'t be saved permanently (storage full).'), true);
        else toast(tt('Foto übernommen.', 'Photo added.'));
        renderBoard(); renderPanel(); renderLib();
      };
      img.onerror = () => toast(tt('Das Bild konnte nicht geladen werden.', 'The image couldn\'t be loaded.'), true);
      img.src = URL.createObjectURL(file);
    };
    $('#file').onchange = e => {
      const f = e.target.files[0]; if (!f) return;
      f.text().then(t => { snapshot(); state = sanitize(JSON.parse(t)); sel = null; commit(); fit(); toast(tt('Setup geladen.', 'Setup loaded.')); }).catch(() => toast(tt('Die Datei konnte nicht gelesen werden.', 'The file couldn\'t be read.'), true));
    };
    document.addEventListener('keydown', e => {
      if (e.target.matches('input, select, textarea')) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel) {
        e.preventDefault(); tab = 'insp'; renderPanel();
        const btn = $(sel.kind === 'item' ? '#delItem' : '#delCable'); if (btn) btn.click();
      }
      if (e.key === 'Escape' && wz) { closeWizard(); return; }
      if (e.key === 'Escape') { pendingPort = null; sel = null; renderBoard(); renderPanel(); }
    });
    document.querySelector('.mobile-nav').addEventListener('click', e => {
      const btn = e.target.closest('[data-m]'); if (!btn) return;
      const m = btn.dataset.m;
      document.querySelectorAll('.mobile-nav button').forEach(x => x.classList.toggle('on', x === btn));
      $('#lib').classList.toggle('open', m === 'lib');
      $('#panel').classList.toggle('open', ['check', 'cables', 'sheets', 'insp'].includes(m));
      if (m !== 'lib' && m !== 'board') { tab = m; renderPanel(); }
    });
    document.querySelectorAll('.sheet-close').forEach(b => b.onclick = closeSheets);
    $('#wizBox').addEventListener('click', onWizardClick);
    $('#wizBox').addEventListener('input', e => { if (e.target.id === 'wzSearch') { wz.q = e.target.value; renderWizard(); } });
    $('#wizBtn').onclick = openWizard;
    $('#beginner').onchange = e => {
      beginner = e.target.checked;
      try { localStorage.setItem('w1r3d-beginner', beginner ? '1' : '0'); } catch (err) { /* egal */ }
      renderPanel();
      if (beginner && !state.items.length) openWizard();
    };
    document.querySelector('.layer-tools').addEventListener('click', e => {
      const b = e.target.closest('[data-layer]'); if (!b) return;
      layer = b.dataset.layer;
      document.querySelectorAll('[data-layer]').forEach(x => x.classList.toggle('on', x === b));
      renderBoard();
    });
    if (beginner && !state.items.length) openWizard();
  }

  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();
