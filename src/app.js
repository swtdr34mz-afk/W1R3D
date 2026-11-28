/* W1R3D – Oberfläche: Bibliothek, Tisch, Verkabelung, Panel */
(function () {
  const DB = window.W1R3D_DEVICES, E = window.W1R3D_ENGINE, R = window.W1R3D_RENDER;
  const $ = s => document.querySelector(s);
  const NS = 'http://www.w3.org/2000/svg';
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const STORE = 'w1r3d-setup-v1';

  // ---------- Zustand ----------
  let state = blank();
  let result = null;
  let sel = null; // {kind:'item'|'cable', id}
  let view = { x: -20, y: -30, s: 1 }; // s = Pixel pro cm-Faktor relativ
  let pendingPort = null;
  let playing = false;
  let showInfo = false;
  let tab = 'check';
  const history = [];
  let uidN = 1;

  function blank() { return { name: 'Mein Setup', table: { w: 160, d: 80 }, items: [], cables: [], dims: {} }; }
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
  const item = uid => state.items.find(i => i.uid === uid);
  function newUid(prefix) { let u; do { u = prefix + (uidN++); } while (state.items.some(i => i.uid === u) || state.cables.some(c => c.id === u)); return u; }

  function snapshot() { history.push(JSON.stringify(state)); if (history.length > 60) history.shift(); }
  function undo() { if (!history.length) return toast('Nichts zum Rückgängig machen.', true); state = JSON.parse(history.pop()); sel = null; commit(false); }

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
    s.table = s.table || { w: 160, d: 80 };
    return s;
  }

  function commit(withSnapshot = true) {
    result = E.analyze(state, effDB());
    save();
    renderBoard();
    renderPanel();
    renderTop();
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
  const FILTERS = [['all', 'Alle'], ['synth', 'Synths'], ['keys', 'Keyboards'], ['drum', 'Drums'], ['groove', 'Grooveboxen'], ['seq', 'Sequencer'], ['ctrl', 'Controller'], ['route', 'MIDI-Verteiler']];

  function portBadges(d) {
    const cnt = {};
    for (const p of d.ports) {
      const k = p.con === 'usb' ? (p.dir === 'host' ? 'USB-Host' : 'USB') : `${p.con === 'trs' ? 'TRS-' + p.trs + ' ' : ''}${p.label.replace(/ [A-H0-9]$/, '')}`;
      cnt[k] = (cnt[k] || { n: 0, c: p.con }); cnt[k].n++;
    }
    return Object.entries(cnt).map(([k, v]) => `<span class="b ${v.c}">${v.n > 1 ? v.n + '× ' : ''}${esc(k)}</span>`).join('') + (d.checked ? '' : '<span class="b unk" title="Anschlüsse noch nicht mit dem Handbuch abgeglichen">ungeprüft</span>');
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
      if (libFilter === 'route' ? !d.router : (libFilter !== 'all' && d.type !== libFilter)) return false;
      return !q || (d.maker + ' ' + d.name).toLowerCase().includes(q);
    });
    const groups = {};
    for (const d of list) (groups[d.maker] = groups[d.maker] || []).push(d);
    const makers = Object.keys(groups).sort((a, b) => (a === 'Generisch') - (b === 'Generisch') || a.localeCompare(b));
    let html = `<div class="muted" style="margin:4px">${list.length} Geräte · antippen oder auf den Tisch ziehen</div>`;
    for (const m of makers) {
      html += `<div class="lib-group">${esc(m)}</div>`;
      for (const d of groups[m]) {
        html += `<div class="lib-item" draggable="true" data-dev="${d.id}"><div class="th" data-th="${d.id}"></div><div><div class="nm">${esc(d.name)}</div><div class="mk">${esc(d.typeLabel)}</div><div class="badges">${portBadges(d)}</div></div></div>`;
      }
    }
    if (!list.length) html += '<div class="muted" style="margin:12px 4px">Nichts gefunden. Fehlt ein Gerät? Melde es im Discord, dann kommt es rein.</div>';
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
    toast(`${d.name} liegt auf dem Tisch.${it.s.clockSend ? ' Es ist jetzt der Taktgeber.' : ''}`);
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

  function cablePath(a, b) {
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    const lift = 5 + dist * 0.22;
    return `M${a.x} ${a.y} C${a.x} ${a.y - lift}, ${b.x} ${b.y - lift}, ${b.x} ${b.y}`;
  }
  function conOfCable(c) {
    const pf = dev(item(c.from.uid)).ports.find(p => p.id === c.from.port), pt = dev(item(c.to.uid)).ports.find(p => p.id === c.to.port);
    if (pf.con === 'usb') return 'usb';
    if (pf.con === 'trs' || pt.con === 'trs') return 'trs';
    return 'din';
  }

  function issueMarks() {
    const err = new Set(), warn = new Set(), badCables = new Set();
    for (const i of result.issues) {
      if (i.level === 'red') { i.uids.forEach(u => err.add(u)); i.cables.forEach(c => badCables.add(c)); }
      if (i.level === 'yellow') i.uids.forEach(u => warn.add(u));
    }
    return { err, warn, badCables };
  }

  function renderBoard() {
    const T = state.table;
    const marks = issueMarks();
    const used = new Set(state.cables.flatMap(c => [c.from.uid + '|' + c.from.port, c.to.uid + '|' + c.to.port]));
    let s = `<rect class="table-surface" x="0" y="0" width="${T.w}" height="${T.d}" rx="1.2"/>`;
    for (let x = 10; x < T.w; x += 10) s += `<line x1="${x}" y1="0" x2="${x}" y2="${T.d}" stroke="#16212a" stroke-width="0.08"/>`;
    for (let y = 10; y < T.d; y += 10) s += `<line x1="0" y1="${y}" x2="${T.w}" y2="${y}" stroke="#16212a" stroke-width="0.08"/>`;
    s += `<text x="0.5" y="${T.d + 2.4}" font-size="1.5" fill="#3b4d5a" font-family="monospace">Tisch ${T.w} × ${T.d} cm</text>`;

    // Geräte
    const clockHear = new Set(), dead = new Set();
    if (playing) {
      for (const it of state.items) {
        if (result.hears.get(it.uid).some(h => h.kind === 'clock') || (it.s.clockSend && dev(it).clock.send)) clockHear.add(it.uid);
        else if (dev(it).seq && dev(it).clock.recv) dead.add(it.uid);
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
      if (it.s.clockSend && d.clock.send) s += `<g transform="translate(${d.w - 4.2} ${d.d + 0.9})"><rect width="4.2" height="1.6" rx="0.4" fill="#22d3ee"/><text x="2.1" y="1.15" font-size="0.95" text-anchor="middle" fill="#001014" font-weight="700" font-family="sans-serif">MASTER</text></g>`;
      s += `</g>`;
    }
    // Kabel
    for (const c of state.cables) {
      const F = item(c.from.uid), Tt = item(c.to.uid);
      const a = E.portPos(F, dev(F), c.from.port), b = E.portPos(Tt, dev(Tt), c.to.port);
      const p = cablePath(a, b), con = conOfCable(c);
      const isSel = sel && sel.kind === 'cable' && sel.id === c.id;
      s += `<path class="cable shadow" d="${p}" transform="translate(0.15 0.3)"/>`;
      s += `<path class="cable main ${con} ${marks.badCables.has(c.id) ? 'broken' : ''} ${isSel ? 'sel' : ''}" d="${p}"/>`;
      if (playing && (result.carry[c.id] || []).includes('clock')) s += `<path class="cable flow" d="${p}"/>`;
      s += `<path class="cable hit" data-cable="${c.id}" d="${p}"><title>${esc(cableTitle(c))}</title></path>`;
    }
    // Buchsen
    for (const it of state.items) {
      const d = dev(it);
      const dense = d.w / (d.ports.length + 1) < 2.6;
      d.ports.forEach((p, pi) => {
        const pos = E.portPos(it, d, p.id), k = it.uid + '|' + p.id;
        const ly = pos.y - 1.35 - (dense && pi % 2 ? 1.0 : 0);
        const cls = `port ${p.con} ${used.has(k) ? 'used' : ''} ${pendingPort && pendingPort.uid === it.uid && pendingPort.port === p.id ? 'pending' : ''}`;
        const lbl = p.con === 'trs' ? `${p.label}·${p.trs}` : p.label;
        s += `<g class="${cls}" data-puid="${it.uid}" data-port="${p.id}"><circle class="hit" cx="${pos.x}" cy="${pos.y}" r="1.6"/><circle class="ring" cx="${pos.x}" cy="${pos.y}" r="0.95"/><circle class="jack" cx="${pos.x}" cy="${pos.y}" r="0.62"/><text x="${pos.x}" y="${ly}" text-anchor="middle">${esc(lbl)}</text><title>${esc(d.name + ' · ' + p.label + ' (' + E.describeCon(p) + ')')}</title></g>`;
      });
    }
    s += `<path id="tempCable" class="temp-cable" d=""/>`;
    board().querySelector('#layer').innerHTML = s;
    $('#emptyHint').style.display = state.items.length ? 'none' : 'grid';
  }

  function cableTitle(c) {
    const F = item(c.from.uid), T = item(c.to.uid);
    const pf = dev(F).ports.find(p => p.id === c.from.port), pt = dev(T).ports.find(p => p.id === c.to.port);
    const car = (result && result.carry[c.id]) || [];
    return `${dev(F).name} ${pf.label} → ${dev(T).name} ${pt.label}${car.length ? ' · trägt: ' + car.map(k => k === 'clock' ? 'Clock/Start/Stop' : 'Noten').join(', ') : ' · trägt nichts'}`;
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
      board().querySelector('#tempCable').setAttribute('d', cablePath(a, pt));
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
        toast('Buchse gewählt – jetzt die Ziel-Buchse antippen.');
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
    const busy = [a, b].find(x => state.cables.some(c => (c.from.uid === x.uid && c.from.port === x.port) || (c.to.uid === x.uid && c.to.port === x.port)));
    if (busy) return toast('Diese Buchse ist schon belegt. Tipp das Kabel an und entferne es zuerst.', true);
    snapshot();
    const pf = r.from === a ? pa : pb, pt = r.from === a ? pb : pa;
    const c = { id: newUid('k'), from: { uid: r.from.uid, port: r.from.port }, to: { uid: r.to.uid, port: r.to.port } };
    if ((pf.con === 'trs') !== (pt.con === 'trs') && pf.con !== 'usb') c.adapter = 'A';
    state.cables.push(c);
    sel = { kind: 'cable', id: c.id };
    commit();
    const reds = result.issues.filter(i => i.level === 'red' && i.cables.includes(c.id));
    if (reds.length) toast(reds[0].title + ': ' + reds[0].text, true);
    else toast(`Verbunden: ${dev(A).name} ↔ ${dev(B).name}`);
  }

  // ---------- Fixes ----------
  function applyFix(fx) {
    if (!fx) return;
    snapshot();
    if (fx.type === 'adapter') state.cables.find(c => c.id === fx.cable).adapter = fx.value;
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
    toast('Erledigt: ' + fx.label);
  }
  function fullMatrix(d) {
    const m = {};
    for (const p of d.ports.filter(p => p.dir === 'in' || p.dir === 'host')) m[p.id] = d.ports.filter(q => q.id !== p.id && (q.dir === 'out' || q.dir === 'host')).map(q => q.id);
    return m;
  }
  function setMaster(uid) {
    snapshot();
    for (const it of state.items) it.s.clockSend = it.uid === uid && dev(it).clock.send;
    commit();
  }

  // ---------- Panel ----------
  function renderPanel() {
    const r = result.issues;
    const nr = r.filter(i => i.level === 'red').length, ny = r.filter(i => i.level === 'yellow').length, ng = r.filter(i => i.level === 'green').length;
    $('#tabs').innerHTML = [['check', `Prüfung${nr ? `<span class="n r">${nr}</span>` : ny ? `<span class="n y">${ny}</span>` : ''}`], ['cables', 'Kabel'], ['sheets', 'Einstellungen'], ['insp', 'Gerät']]
      .map(([k, l]) => `<button class="tab ${tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('');
    const mn = $('#mnavCheck'); if (mn) mn.innerHTML = 'Prüfung' + (nr ? `<span class="n">${nr}</span>` : '');
    let h = '';
    if (tab === 'check') {
      if (!state.items.length) h = '<p class="muted">Leg Geräte auf den Tisch und verkabel sie. Hier siehst du dann sofort, ob Clock, Start/Stop und Noten ankommen.</p>';
      else {
        h += `<div class="summary"><div class="sum r"><b>${nr}</b><span>Fehler</span></div><div class="sum y"><b>${ny}</b><span>Hinweise</span></div><div class="sum g"><b>${ng}</b><span>passt</span></div></div>`;
        if (!nr && !ny && state.cables.length) h += '<div class="issue green"><h4><span class="dot green"></span>Setup sieht gut aus</h4><p>Keine Fehler gefunden. Drück oben auf „▶ Start“, um den Signalweg zu sehen.</p></div>';
        r.forEach((i, k) => {
          if (i.level === 'info' && (!showInfo || i.quiet && !showInfo)) return;
          h += `<div class="issue ${i.level}" data-issue="${k}"><h4><span class="dot ${i.level}"></span>${esc(i.title)}</h4><p>${esc(i.text)}</p>${i.tip ? `<div class="tip">${esc(i.tip)}</div>` : ''}${i.fix ? `<div class="fix"><button class="btn small primary" data-fix="${k}">${esc(i.fix.label)}</button></div>` : ''}</div>`;
        });
        const ni = r.filter(i => i.level === 'info').length;
        h += `<label class="toggle-row"><input type="checkbox" id="showInfo" ${showInfo ? 'checked' : ''}> ${ni} Infos anzeigen (z. B. ungeprüfte Gerätedaten)</label>`;
      }
    } else if (tab === 'cables') {
      const cl = result.cableList;
      if (!cl.length) h = '<p class="muted">Noch keine Kabel geplant.</p>';
      else {
        h += '<table class="list"><tr><th>Anz.</th><th>Kabel / Adapter</th><th>Länge</th></tr>' + cl.map(c => `<tr><td class="n">${c.n}×</td><td>${esc(c.label)}</td><td>${c.len ? (c.len >= 100 ? (c.len / 100).toString().replace('.', ',') + ' m' : c.len + ' cm') : '–'}</td></tr>`).join('') + '</table>';
        h += '<p class="muted">Längen sind aus den Abständen auf dem Tisch geschätzt, mit etwas Reserve, und auf übliche Kabellängen aufgerundet.</p><div class="actions"><button class="btn" id="copyList">Einkaufsliste kopieren</button></div>';
      }
    } else if (tab === 'sheets') {
      if (!state.items.length) h = '<p class="muted">Hier erscheint für jedes Gerät ein Einstellzettel.</p>';
      for (const sh of result.sheets) {
        h += `<div class="sheet"><h4>${esc(sh.name)}${sh.checked ? '' : '<span class="unchecked">Daten ungeprüft</span>'}</h4><div class="mk">${esc(sh.maker)}</div>`;
        for (const l of sh.lines) h += l.k === 'Achtung' ? `<div class="ln warn"><span class="v">⚠ ${esc(l.v)}</span></div>` : `<div class="ln"><span>${esc(l.k)}</span><span class="v">${esc(l.v)}</span>${l.m ? `<span class="m">${esc(l.m)}</span>` : ''}</div>`;
        if (!sh.lines.length) h += '<div class="muted">Nichts einzustellen.</div>';
        h += '</div>';
      }
    } else if (tab === 'insp') h = inspector();
    $('#pane').innerHTML = h;
  }

  function sw(on, attrs) { return `<button class="sw ${on ? 'on' : ''}" ${attrs}></button>`; }

  function inspector() {
    if (!sel) return '<p class="muted">Tipp ein Gerät oder ein Kabel auf dem Tisch an, um es hier einzustellen.</p>';
    if (sel.kind === 'cable') {
      const c = state.cables.find(x => x.id === sel.id); if (!c) return '';
      const F = item(c.from.uid), T = item(c.to.uid);
      const pf = dev(F).ports.find(p => p.id === c.from.port), pt = dev(T).ports.find(p => p.id === c.to.port);
      const car = result.carry[c.id] || [];
      let h = `<div class="insp"><h3>Kabel</h3><div class="mk">${esc(dev(F).name)} · ${esc(pf.label)} (${E.describeCon(pf)}) → ${esc(dev(T).name)} · ${esc(pt.label)} (${E.describeCon(pt)})</div>`;
      h += `<div class="row"><label>Trägt</label><span>${car.length ? car.map(k => k === 'clock' ? 'Clock + Start/Stop' : 'Noten').join(', ') : '<span class="muted">nichts</span>'}</span></div>`;
      if (c.adapter) h += `<div class="row"><label>TRS-Adapter</label><select data-cset="adapter"><option ${c.adapter === 'A' ? 'selected' : ''}>A</option><option ${c.adapter === 'B' ? 'selected' : ''}>B</option></select></div>`;
      h += `<div class="actions"><button class="btn danger" id="delCable">Kabel entfernen</button></div></div>`;
      return h;
    }
    const it = item(sel.id); if (!it) return '';
    const d = dev(it);
    let h = `<div class="insp"><h3>${esc(d.name)}${d.checked ? '' : '<span class="unchecked">Daten ungeprüft</span>'}</h3><div class="mk">${esc(d.maker)} · ${esc(d.typeLabel)} · ca. ${d.w} × ${d.d} cm</div>`;
    h += `<div class="art">${thumb(d, true)}</div><div class="ports-list">${portBadges(d)}</div>`;
    const base = DB.BY_ID[d.id];
    h += `<div class="row" style="display:block"><label>Maße (Breite × Tiefe)</label><div class="dims"><input type="number" step="0.1" min="3" data-dim="w" value="${d.w}"> × <input type="number" step="0.1" min="3" data-dim="d" value="${d.d}"> cm ${d.custom ? `<button class="btn small" id="resetDims">Original (${base.w} × ${base.d})</button>` : ''}</div><div class="muted">${d.custom ? 'Von dir angepasst – gilt für alle Geräte dieses Modells in diesem Setup.' : base.dimsChecked ? 'Laut Herstellerangabe.' : 'Ungefähr – bitte nachmessen und hier eintragen, damit der Plan genau passt.'}</div></div>`;
    h += `<div class="row" style="display:block"><label>Eigenes Foto</label><div class="muted" style="margin:4px 0 8px">Fotografier dein Gerät gerade von oben. Es wird auf die echten Maße zugeschnitten und bleibt nur in diesem Browser.</div><div class="actions" style="margin-top:0"><button class="btn small" id="photoBtn">${photos[d.id] ? 'Foto ersetzen' : 'Foto wählen'}</button>${photos[d.id] ? '<button class="btn small" id="photoRot">Drehen ↻</button><button class="btn small danger" id="photoDel">Foto entfernen</button>' : ''}</div></div>`;
    if (d.clock.send) h += `<div class="row"><label>Taktgeber (sendet Clock)</label>${sw(it.s.clockSend, 'data-set="clockSend"')}</div>`;
    if (d.rx) h += `<div class="row"><label>Empfangskanal</label><select data-set="rxCh">${Array.from({ length: 16 }, (_, k) => `<option ${it.s.rxCh === k + 1 ? 'selected' : ''}>${k + 1}</option>`).join('')}</select></div>`;
    if (d.notesOut) h += `<div class="row" style="display:block"><label>Sendet Noten auf Kanal</label><div class="chs">${Array.from({ length: 16 }, (_, k) => `<button data-tx="${k + 1}" class="${it.s.txCh.includes(k + 1) ? 'on' : ''}">${k + 1}</button>`).join('')}</div></div>`;
    if (d.softThru) h += `<div class="row"><label>Soft-Thru (Out reicht Eingang weiter)</label>${sw(it.s.softThru, 'data-set="softThru"')}</div>`;
    for (const p of d.ports.filter(p => p.sw)) h += `<div class="row"><label>Buchse ${esc(p.label)} als Thru</label>${sw(it.s.portMode[p.id] === 'thru', `data-pm="${p.id}"`)}</div>`;
    if (d.keys) h += `<div class="row"><label>Local Control aus</label>${sw(it.s.localOff, 'data-set="localOff"')}</div>`;
    if (d.type === 'hub') {
      const m = it.s.matrix || fullMatrix(d);
      const ins = d.ports.filter(p => p.dir === 'in' || p.dir === 'host'), outs = d.ports.filter(p => p.dir === 'out' || p.dir === 'host');
      h += `<div class="row" style="display:block"><label>Routing (Eingang → Ausgang)</label><div style="overflow-x:auto"><table class="matrix"><tr><th></th>${outs.map(o => `<th>${esc(o.label.replace('Out ', 'O').replace('USB-Host ', 'H'))}</th>`).join('')}</tr>${ins.map(i => `<tr><th>${esc(i.label.replace('In ', 'I').replace('USB-Host ', 'H'))}</th>${outs.map(o => o.id === i.id ? '<td>·</td>' : `<td><input type="checkbox" data-mx="${i.id}|${o.id}" ${m[i.id].includes(o.id) ? 'checked' : ''}></td>`).join('')}</tr>`).join('')}</table></div></div>`;
    }
    if (d.quirks.length) h += `<div class="row" style="display:block"><label>Eigenheiten</label><ul class="muted" style="margin:6px 0 0;padding-left:18px">${d.quirks.map(q => `<li>${esc(q)}</li>`).join('')}</ul></div>`;
    h += `<div class="actions"><button class="btn" id="dupItem">Duplizieren</button><button class="btn danger" id="delItem">Vom Tisch nehmen</button></div></div>`;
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
    if (t.id === 'copyList') {
      const txt = result.cableList.map(c => `${c.n}× ${c.label}${c.len ? ' – ' + (c.len >= 100 ? c.len / 100 + ' m' : c.len + ' cm') : ''}`).join('\n');
      copy(txt, 'Einkaufsliste kopiert.'); return;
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
      if (k === 'clockSend') { if (!it.s.clockSend) return setMaster(it.uid); snapshot(); it.s.clockSend = false; commit(); return; }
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
    if (t.dataset.cset === 'adapter') { const c = state.cables.find(x => x.id === sel.id); snapshot(); c.adapter = t.value; commit(); }
  }

  function flash(uids) {
    uids.forEach(u => { const g = board().querySelector(`[data-uid="${u}"]`); if (g) { g.classList.remove('flash'); void g.getBBox(); g.classList.add('flash'); } });
    if (isMobile()) closeSheets();
  }

  // ---------- Kopfzeile ----------
  function renderTop() {
    const senders = state.items.filter(it => dev(it).clock.send);
    const cur = state.items.find(it => it.s.clockSend && dev(it).clock.send);
    $('#master').innerHTML = `<option value="">– keiner –</option>` + senders.map(it => `<option value="${it.uid}" ${cur && cur.uid === it.uid ? 'selected' : ''}>${esc(dev(it).name)}</option>`).join('');
    $('#setupName').value = state.name || '';
    $('#tw').value = state.table.w; $('#td').value = state.table.d;
  }

  function copy(text, okMsg) {
    const done = () => toast(okMsg);
    try { navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, okMsg)); } catch (e) { fallbackCopy(text, okMsg); }
  }
  function fallbackCopy(text, okMsg) {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast(okMsg); } catch (e) { toast('Kopieren ging nicht – bitte manuell markieren.', true); }
    ta.remove();
  }

  function shareLink() {
    const code = btoa(unescape(encodeURIComponent(JSON.stringify(state))));
    // Geteilte Links zeigen immer auf die GitHub-Pages-Version (läuft auch lokal aus der Datei)
    const base = location.hostname.endsWith('github.io') ? location.href.split('#')[0] : 'https://swtdr34mz-afk.github.io/W1R3D/';
    copy(base + '#s=' + code, 'Link zum Setup kopiert.');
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
    const iss = result.issues.filter(i => i.level === 'red' || i.level === 'yellow').map(i => `<tr><td>${i.level === 'red' ? 'Fehler' : 'Hinweis'}</td><td><b>${esc(i.title)}</b> – ${esc(i.text)}</td></tr>`).join('');
    $('#printout').innerHTML = `<h1>${esc(state.name)} – W1R3D</h1><div>${new Date().toLocaleDateString('de-DE')}</div><h2>Aufbau</h2>${svg.outerHTML}${iss ? `<h2>Offene Punkte</h2><table>${iss}</table>` : ''}<h2>Kabelliste</h2><table>${cl}</table><h2>Einstellzettel</h2>${sh}`;
    try { window.print(); } catch (e) { toast('Drucken ist hier nicht möglich – öffne die Seite im Browser.', true); }
  }

  // ---------- Beispiel ----------
  function example() {
    const s = blank(); s.name = 'Beispiel: Digitakt-Setup'; s.table = { w: 170, d: 90 };
    const put = (uid, id, x, y, ov) => { const d = DB.BY_ID[id]; const it = { uid, dev: id, x, y, s: E.defaultSettings(d, s.items, DB) }; Object.assign(it.s, ov || {}); s.items.push(it); };
    put('g1', 'elektron-digitakt-ii', 66, 46);
    put('g2', 'korg-minilogue-xd', 8, 44);
    put('g3', 'korg-volca-bass', 10, 16);
    put('g4', 'roland-tr-8s', 120, 46);
    put('g5', 'generisch-midi-hub-4-4', 70, 20);
    put('g6', 'behringer-model-d', 116, 14, { rxCh: 3 });
    put('g7', 'arturia-keystep', 64, 72, { clockSend: false });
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
      { id: 'k7', from: { uid: 'g5', port: 'o4' }, to: { uid: 'g7', port: 'i' } }
    ];
    return s;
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
      playing = !playing; $('#play').classList.toggle('on', playing); $('#play').textContent = playing ? '■ Stop' : '▶ Start';
      renderBoard();
      if (playing) {
        const red = result.issues.find(i => i.title === 'Keine Clock');
        toast(red ? 'Grün pulsiert = läuft mit. Rot blinkt = bekommt keinen Start.' : 'Alle Sequencer bekommen den Start. Grün pulsiert im Takt.', !!red);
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
    });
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
        if (!savePhotos()) toast('Foto wird angezeigt, konnte aber nicht dauerhaft gespeichert werden (Speicher voll).', true);
        else toast('Foto übernommen.');
        renderBoard(); renderPanel(); renderLib();
      };
      img.onerror = () => toast('Das Bild konnte nicht geladen werden.', true);
      img.src = URL.createObjectURL(file);
    };
    $('#file').onchange = e => {
      const f = e.target.files[0]; if (!f) return;
      f.text().then(t => { snapshot(); state = sanitize(JSON.parse(t)); sel = null; commit(); fit(); toast('Setup geladen.'); }).catch(() => toast('Die Datei konnte nicht gelesen werden.', true));
    };
    document.addEventListener('keydown', e => {
      if (e.target.matches('input, select, textarea')) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel) {
        e.preventDefault(); tab = 'insp'; renderPanel();
        const btn = $(sel.kind === 'item' ? '#delItem' : '#delCable'); if (btn) btn.click();
      }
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
  }

  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();
