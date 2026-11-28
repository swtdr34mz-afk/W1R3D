/* W1R3D – Prüf-Engine
 * Schickt virtuelle MIDI-Nachrichten (Clock/Transport und Noten) durch das geplante Setup
 * und erklärt in Klartext, was ankommt, was nicht und warum.
 * Reine Logik ohne Browser – läuft auch in Node (Tests).
 */
(function (root) {
  const STD_LENGTHS = [30, 50, 100, 150, 200, 300, 500, 1000];

  function portPos(item, dev, portId) {
    const i = dev.ports.findIndex(p => p.id === portId);
    const n = dev.ports.length;
    return { x: item.x + dev.w * (i + 1) / (n + 1), y: item.y };
  }

  function defaultSettings(dev, existingItems, db) {
    const hasMaster = existingItems.some(it => it.s.clockSend);
    const s = {
      clockSend: false,
      rxCh: dev.ch || 1,
      txCh: dev.notesOut ? Array.from({ length: Math.min(dev.tracks || 1, 16) }, (_, k) => k + 1) : [],
      softThru: false, portMode: {}, localOff: false, matrix: null
    };
    // Erstes Gerät mit eigenem Sequencer und Clock-Ausgang wird automatisch Taktgeber
    if (!hasMaster && dev.seq && dev.clock.send) s.clockSend = true;
    return s;
  }

  function describeCon(p) {
    if (p.con === 'din') return 'DIN';
    if (p.con === 'trs') return `TRS Typ ${p.trs}`;
    return p.dir === 'host' ? 'USB-Host' : 'USB';
  }

  /** Darf man diese zwei Buchsen verbinden? Liefert Richtung (from/to) oder einen Grund. */
  function canConnect(a, pa, b, pb) {
    if (a.uid === b.uid) return { ok: false, reason: 'Ein Gerät kann nicht mit sich selbst verbunden werden.' };
    const usbA = pa.con === 'usb', usbB = pb.con === 'usb';
    if (usbA !== usbB) return { ok: false, reason: 'USB passt nicht in eine MIDI-Buchse. Dafür brauchst du einen USB-Host-Adapter (z. B. Kenton MIDI USB Host).' };
    if (usbA) {
      // Host-Seite wird "to", damit die Richtung eindeutig gespeichert ist
      if (pa.dir === 'host' && pb.dir === 'usb') return { ok: true, from: b, to: a };
      return { ok: true, from: a, to: b };
    }
    const src = d => d === 'out' || d === 'thru';
    if (src(pa.dir) && pb.dir === 'in') return { ok: true, from: a, to: b };
    if (src(pb.dir) && pa.dir === 'in') return { ok: true, from: b, to: a };
    if (pa.dir === 'in' && pb.dir === 'in') return { ok: false, reason: 'In an In geht nicht. Ein Kabel führt immer von einem Out (oder Thru) zu einem In.' };
    return { ok: false, reason: 'Out an Out geht nicht. Ein Kabel führt immer von einem Out (oder Thru) zu einem In.' };
  }

  function analyze(state, db) {
    const items = new Map(state.items.map(it => [it.uid, { it, dev: db.BY_ID[it.dev] }]));
    const name = uid => items.get(uid) ? items.get(uid).dev.name : '?';
    const portOf = (uid, pid) => items.get(uid).dev.ports.find(p => p.id === pid);
    const issues = [];
    const add = (level, title, text, extra = {}) => issues.push({ level, title, text, uids: [], cables: [], ...extra });

    // ---------- Kabel prüfen ----------
    const cableState = new Map(); // id -> { works, why }
    const byPort = new Map(); // "uid|port" -> [cable]
    for (const c of state.cables) {
      if (!items.has(c.from.uid) || !items.has(c.to.uid)) continue;
      const pf = portOf(c.from.uid, c.from.port), pt = portOf(c.to.uid, c.to.port);
      if (!pf || !pt) continue;
      let works = true;
      if (pf.con === 'usb') {
        if (pf.dir === 'usb' && pt.dir === 'usb') {
          works = false;
          add('red', 'USB ohne Host', `${name(c.from.uid)} und ${name(c.to.uid)} sind direkt per USB verbunden. Bei USB braucht eine Seite einen „Host“ – beide Geräte sind aber nur USB-Geräte. So fließt kein MIDI.`, { uids: [c.from.uid, c.to.uid], cables: [c.id], tip: 'Lösung: einen USB-MIDI-Host-Hub dazwischen setzen oder DIN-MIDI-Kabel nehmen.' });
        } else if (pf.dir === 'host' && pt.dir === 'host') {
          works = false;
          add('red', 'Host an Host', `Zwei USB-Host-Buchsen (${name(c.from.uid)}, ${name(c.to.uid)}) können nicht direkt miteinander reden.`, { uids: [c.from.uid, c.to.uid], cables: [c.id] });
        }
      } else if (pf.con === 'trs' && pt.con === 'trs') {
        if (pf.trs !== pt.trs) {
          works = false;
          add('red', 'TRS-Typ passt nicht', `${name(c.from.uid)} nutzt TRS Typ ${pf.trs}, ${name(c.to.uid)} Typ ${pt.trs}. Ein normales Klinkenkabel verbindet hier die falschen Kontakte.`, { uids: [c.from.uid, c.to.uid], cables: [c.id], tip: `Lösung: beide Seiten mit dem passenden Adapter auf DIN umsetzen (Typ ${pf.trs} und Typ ${pt.trs}) und ein DIN-Kabel dazwischen.` });
        }
      } else if (pf.con === 'trs' || pt.con === 'trs') {
        const tp = pf.con === 'trs' ? pf : pt, tu = pf.con === 'trs' ? c.from.uid : c.to.uid;
        const adapter = c.adapter || 'A';
        if (adapter !== tp.trs) {
          works = false;
          add('red', 'Falscher TRS-Adapter', `${name(tu)} braucht einen Adapter TRS Typ ${tp.trs}, eingeplant ist Typ ${adapter}. Mit falschem Adapter kommt nichts an.`, { uids: [tu], cables: [c.id], fix: { type: 'adapter', cable: c.id, value: tp.trs, label: `Adapter Typ ${tp.trs} nehmen` } });
        }
      }
      cableState.set(c.id, { works });
      for (const end of [c.from, c.to]) {
        const k = end.uid + '|' + end.port;
        if (!byPort.has(k)) byPort.set(k, []);
        byPort.get(k).push(c);
      }
    }

    // ---------- Nachrichten verschicken ----------
    const hears = new Map(state.items.map(it => [it.uid, []]));
    const carries = new Map(); // cableId -> Set of "Clock" / "Noten Kanal x"
    const loops = [];

    function travel(uid, portId, msg) {
      const cables = byPort.get(uid + '|' + portId) || [];
      for (const c of cables) {
        if (!cableState.get(c.id).works) continue;
        const isFrom = c.from.uid === uid && c.from.port === portId;
        const p = portOf(uid, portId);
        if (!isFrom && p.con !== 'usb') continue; // MIDI fließt nur vom Out zum In
        const other = isFrom ? c.to : c.from;
        if (!carries.has(c.id)) carries.set(c.id, new Set());
        carries.get(c.id).add(msg.kind === 'clock' ? 'clock' : 'notes');
        arrive(other.uid, other.port, { ...msg, path: [...msg.path, c.id] });
      }
    }

    function arrive(uid, portId, msg) {
      if (uid === msg.origin) { loops.push({ origin: msg.origin, kind: msg.kind, path: msg.path }); return; }
      if (msg.visited.includes(uid)) return;
      hears.get(uid).push({ kind: msg.kind, origin: msg.origin, ch: msg.ch, via: portId, path: msg.path, hops: msg.hops });
      const next = { ...msg, visited: [...msg.visited, uid] };
      const { it, dev } = items.get(uid);
      const inP = portOf(uid, portId);
      if (dev.router) {
        const outs = dev.ports.filter(p => p.id !== portId && (p.dir === 'out' || p.dir === 'thru' || p.dir === 'host'));
        for (const p of outs) {
          if (dev.type === 'hub' && it.s.matrix && it.s.matrix[portId] && !it.s.matrix[portId].includes(p.id)) continue;
          travel(uid, p.id, next);
        }
        return;
      }
      const hop = { ...next, hops: msg.hops + 1 };
      if (inP.dir === 'in') {
        for (const p of dev.ports) {
          if (p.dir === 'thru' || (p.sw && it.s.portMode[p.id] === 'thru')) travel(uid, p.id, hop);
        }
      }
      if (dev.softThru && it.s.softThru) {
        for (const p of dev.ports) if (p.dir === 'out' && !(p.sw && it.s.portMode[p.id] === 'thru')) travel(uid, p.id, hop);
      }
    }

    function sendPorts(uid) {
      const { it, dev } = items.get(uid);
      return dev.ports.filter(p => (p.dir === 'out' && !(p.sw && it.s.portMode[p.id] === 'thru')) || p.dir === 'usb' || p.dir === 'host');
    }

    const senders = state.items.filter(it => items.get(it.uid).dev.clock.send && it.s.clockSend).map(it => it.uid);
    for (const it of state.items) {
      const dev = items.get(it.uid).dev;
      if (dev.router) continue;
      if (dev.clock.send && it.s.clockSend) {
        for (const p of sendPorts(it.uid)) travel(it.uid, p.id, { kind: 'clock', origin: it.uid, ch: null, path: [], hops: 0, visited: [it.uid] });
      }
      if (dev.notesOut && it.s.txCh.length) {
        for (const p of sendPorts(it.uid)) travel(it.uid, p.id, { kind: 'notes', origin: it.uid, ch: it.s.txCh, path: [], hops: 0, visited: [it.uid] });
      }
    }

    const clockFrom = uid => [...new Set(hears.get(uid).filter(h => h.kind === 'clock').map(h => h.origin))];
    const notesHeard = uid => hears.get(uid).filter(h => h.kind === 'notes');
    const hasKind = (uid, kind) => {
      const { it, dev } = items.get(uid);
      if (kind === 'clock' && dev.clock.send && it.s.clockSend) return true;
      if (kind === 'notes' && dev.notesOut && it.s.txCh.length) return true;
      return hears.get(uid).some(h => h.kind === kind);
    };

    // ---------- Erklären, warum etwas nicht ankommt ----------
    function explain(uid, kind) {
      const what = kind === 'clock' ? 'die Clock' : 'Noten';
      const { dev } = items.get(uid);
      const inPorts = dev.ports.filter(p => p.dir === 'in' || p.dir === 'usb');
      if (!inPorts.length) return { text: `${dev.name} hat keinen MIDI-Eingang.` };
      const incoming = [];
      for (const p of inPorts) for (const c of byPort.get(uid + '|' + p.id) || []) {
        const other = c.from.uid === uid ? c.to : c.from;
        incoming.push({ c, up: other.uid, upPort: portOf(other.uid, other.port) });
      }
      if (!incoming.length) return { text: `An ${dev.name} steckt noch kein Kabel in einem MIDI-Eingang.` };
      for (const { c, up, upPort } of incoming) {
        const U = items.get(up);
        if (!cableState.get(c.id).works) return { text: `Das Kabel von ${U.dev.name} zu ${dev.name} funktioniert so nicht (siehe Kabel-Fehler).` };
        if (!hasKind(up, kind)) continue;
        const isOrigin = (kind === 'clock' && U.dev.clock.send && U.it.s.clockSend) || (kind === 'notes' && U.dev.notesOut && U.it.s.txCh.length);
        if (U.dev.router && U.dev.type === 'hub') {
          const ins = [...new Set(hears.get(up).filter(h => h.kind === kind).map(h => h.via))];
          return { text: `Im ${U.dev.name} ist der Weg von ${ins.map(i => portOf(up, i).label).join(', ')} nach ${upPort.label} nicht freigeschaltet.`, fix: { type: 'matrix', uid: up, ins, out: upPort.id, label: 'Weg im Hub freischalten' } };
        }
        if (upPort.dir === 'thru' && isOrigin && !hears.get(up).some(h => h.kind === kind)) {
          return { text: `${dev.name} hängt an der Thru-Buchse von ${U.dev.name}. Thru reicht nur weiter, was dort ankommt. Die eigenen Signale von ${U.dev.name} kommen aus dem Out.`, tip: `Kabel an ${U.dev.name} vom Thru in den Out umstecken.` };
        }
        if (upPort.sw && U.it.s.portMode[upPort.id] !== 'thru' && !isOrigin) {
          return { text: `Die Buchse „${upPort.label}“ am ${U.dev.name} steht auf Out und reicht nichts weiter.`, fix: { type: 'set', uid: up, key: 'portMode', port: upPort.id, value: 'thru', label: `Buchse auf Thru stellen` } };
        }
        if (upPort.dir === 'out' && !isOrigin) {
          if (U.dev.softThru && !U.it.s.softThru) return { text: `${dev.name} hängt am Out von ${U.dev.name}. Der Out reicht erst weiter, wenn dort Soft-Thru an ist.`, fix: { type: 'set', uid: up, key: 'softThru', value: true, label: `Soft-Thru an ${U.dev.name} einschalten` } };
          if (U.dev.ports.some(p => p.dir === 'thru')) return { text: `${dev.name} hängt am Out von ${U.dev.name}. Der Out sendet nur, was ${U.dev.name} selbst erzeugt.`, tip: `Kabel in die Thru-Buchse von ${U.dev.name} umstecken.` };
          return { text: `${U.dev.name} hat keinen Thru und kann ${what} nicht weiterreichen.`, tip: 'Lösung: eine Thru-Box oder einen MIDI-Hub einplanen.' };
        }
        const viaUsb = hears.get(up).filter(h => h.kind === kind).every(h => portOf(up, h.via).con === 'usb');
        if (upPort.dir === 'thru' && viaUsb) return { text: `${U.dev.name} bekommt ${what} nur per USB. Die Thru-Buchse reicht aber nur weiter, was am DIN-In ankommt.` };
      }
      const ups = incoming.map(x => items.get(x.up).dev.name);
      return { text: `Das Gerät davor (${[...new Set(ups)].join(', ')}) bekommt selbst keine ${kind === 'clock' ? 'Clock' : 'Noten'}. Prüf zuerst dort.` };
    }

    // ---------- Regeln ----------
    const seqDevices = state.items.filter(it => items.get(it.uid).dev.seq);
    if (!senders.length && seqDevices.length >= 2) {
      add('yellow', 'Kein Taktgeber', `Du hast ${seqDevices.length} Geräte mit eigenem Sequencer, aber keins sendet Clock. Sie laufen nicht synchron.`, { uids: seqDevices.map(i => i.uid), tip: 'Wähle oben einen Taktgeber.' });
    }

    for (const it of state.items) {
      const { dev } = items.get(it.uid);
      if (dev.router) continue;
      const from = clockFrom(it.uid);
      const isSender = dev.clock.send && it.s.clockSend;
      if (isSender && from.length) {
        add('red', 'Zwei Taktgeber', `${dev.name} sendet selbst Clock und bekommt gleichzeitig Clock von ${from.map(name).join(', ')}. Das Tempo springt oder es stolpert.`, { uids: [it.uid, ...from], fix: { type: 'set', uid: it.uid, key: 'clockSend', value: false, label: `Clock-Senden an ${dev.name} aus` } });
      } else if (from.length > 1) {
        add('red', 'Clock von mehreren Seiten', `${dev.name} bekommt Clock von ${from.map(name).join(' und ')} gleichzeitig.`, { uids: [it.uid, ...from], tip: 'Nur ein Gerät darf Clock senden. Bei den anderen „Clock senden“ ausschalten.' });
      }
      if (dev.seq && !isSender && senders.length) {
        if (!dev.clock.recv) {
          add('info', 'Kein MIDI-Clock-Eingang', `${dev.name} kann laut Datenbank keine MIDI-Clock empfangen. Es läuft im eigenen Tempo (oder über eine Sync-Buchse).`, { uids: [it.uid] });
        } else if (!from.length) {
          const e = explain(it.uid, 'clock');
          add('red', 'Keine Clock', `${dev.name} bekommt keine Clock und keinen Start/Stop – der Sequencer läuft nicht mit. ${e.text}`, { uids: [it.uid], fix: e.fix, tip: e.tip });
        }
      }
      // Noten für Klangerzeuger ohne eigenen Sequencer
      if (dev.rx && !dev.seq && !dev.keys) {
        const nh = notesHeard(it.uid);
        const chans = [...new Set(nh.flatMap(h => h.ch))].sort((a, b) => a - b);
        if (chans.includes(it.s.rxCh)) {
          const srcs = [...new Set(nh.filter(h => h.ch.includes(it.s.rxCh)).map(h => h.origin))];
          add('green', 'Noten kommen an', `${dev.name} spielt Noten von ${srcs.map(name).join(', ')} auf Kanal ${it.s.rxCh}.`, { uids: [it.uid] });
        } else if (chans.length) {
          add('yellow', 'Falscher Kanal', `${dev.name} hört auf Kanal ${it.s.rxCh}, ankommen tun aber Kanal ${chans.join(', ')}.`, { uids: [it.uid], fix: { type: 'set', uid: it.uid, key: 'rxCh', value: chans[0], label: `Empfangskanal auf ${chans[0]} stellen` } });
        } else {
          const e = explain(it.uid, 'notes');
          add('yellow', 'Keine Noten', `${dev.name} bekommt keine Noten und bleibt stumm. ${e.text}`, { uids: [it.uid], fix: e.fix, tip: e.tip });
        }
      }
      const deep = hears.get(it.uid).find(h => h.hops >= 3);
      if (deep) add('yellow', 'Lange Thru-Kette', `Zu ${dev.name} gehen die Signale durch ${deep.hops} Geräte hintereinander. Das Timing kann wackeln.`, { uids: [it.uid], tip: 'Stabiler: Thru-Box oder MIDI-Hub, damit jedes Gerät sein eigenes Kabel bekommt.' });
    }

    // Kanal-Konflikte: zwei Klangerzeuger spielen dieselben Noten
    const listeners = new Map();
    for (const it of state.items) {
      const { dev } = items.get(it.uid);
      if (!dev.rx) continue;
      for (const h of notesHeard(it.uid)) if (h.ch.includes(it.s.rxCh)) {
        const k = h.origin + '|' + it.s.rxCh;
        if (!listeners.has(k)) listeners.set(k, new Set());
        listeners.get(k).add(it.uid);
      }
    }
    for (const [k, set] of listeners) if (set.size > 1) {
      const [origin, ch] = k.split('|');
      add('yellow', 'Gleicher Kanal', `${[...set].map(name).join(' und ')} hören beide auf Kanal ${ch} von ${name(origin)} und spielen dieselben Noten. Gewollt (Layer)? Sonst einen Kanal ändern.`, { uids: [...set] });
    }

    // Schleifen
    const loopSeen = new Set();
    for (const l of loops) {
      if (loopSeen.has(l.origin)) continue;
      loopSeen.add(l.origin);
      const { it, dev } = items.get(l.origin);
      const extra = dev.keys && l.kind === 'notes' ? ' Bei Keyboards hilft oft: Local Control aus.' : '';
      add('red', 'MIDI-Schleife', `Was ${dev.name} sendet, kommt über ${l.path.length} Kabel wieder bei ihm an. Das gibt doppelte Noten, hängende Töne oder Tempo-Chaos.${extra}`, { uids: [l.origin], cables: l.path, fix: dev.keys ? { type: 'set', uid: it.uid, key: 'localOff', value: true, label: 'Local Control aus' } : undefined, tip: 'Sonst: Soft-Thru am Sequencer aus oder ein Kabel der Runde entfernen.' });
    }

    // Grüne Zusammenfassung Clock
    for (const s of senders) {
      const reached = state.items.filter(it => clockFrom(it.uid).includes(s) && !items.get(it.uid).dev.router).map(it => it.uid);
      if (reached.length) add('green', 'Clock kommt an', `Takt und Start/Stop von ${name(s)} erreichen: ${reached.map(name).join(', ')}.`, { uids: [s, ...reached] });
    }

    for (const it of state.items) {
      const connected = state.cables.some(c => c.from.uid === it.uid || c.to.uid === it.uid);
      if (!connected) add('info', 'Nicht verkabelt', `${name(it.uid)} hat noch kein MIDI-Kabel.`, { uids: [it.uid] });
      const { dev } = items.get(it.uid);
      if (!dev.checked) add('info', 'Daten ungeprüft', `Die Anschlüsse von ${dev.name} sind noch nicht mit dem Handbuch abgeglichen.`, { uids: [it.uid], quiet: true });
    }

    const order = { red: 0, yellow: 1, info: 2, green: 3 };
    issues.sort((a, b) => order[a.level] - order[b.level]);

    // Pro Kabel: was fließt
    const carry = {};
    for (const [id, set] of carries) carry[id] = [...set];

    return { issues, hears, carry, cableList: cableList(state, db, items), sheets: sheets(state, db, items, hears, senders), senders };
  }

  function cableKind(pf, pt, adapter) {
    if (pf.con === 'usb') return { key: 'usb', label: 'USB-Kabel (Stecker je nach Gerät: USB-A/-B/-C)' };
    if (pf.con === 'din' && pt.con === 'din') return { key: 'din', label: 'MIDI-Kabel 5-pol DIN' };
    if (pf.con === 'trs' && pt.con === 'trs') return { key: 'trs', label: '3,5-mm-Klinkenkabel Stereo (TRS)' };
    return { key: 'din', label: 'MIDI-Kabel 5-pol DIN', adapter: adapter || 'A' };
  }

  function cableList(state, db, items) {
    const rows = new Map();
    const adapters = { A: 0, B: 0 };
    for (const c of state.cables) {
      const F = items.get(c.from.uid), T = items.get(c.to.uid);
      if (!F || !T) continue;
      const pf = F.dev.ports.find(p => p.id === c.from.port), pt = T.dev.ports.find(p => p.id === c.to.port);
      if (!pf || !pt) continue;
      const kind = cableKind(pf, pt, c.adapter);
      if (kind.adapter) adapters[kind.adapter]++;
      const a = portPos(F.it, F.dev, c.from.port), b = portPos(T.it, T.dev, c.to.port);
      const dist = Math.hypot(a.x - b.x, a.y - b.y) * 1.25 + 20;
      const len = STD_LENGTHS.find(l => l >= dist) || 1000;
      const k = kind.label + '|' + len;
      rows.set(k, { label: kind.label, len, n: (rows.get(k)?.n || 0) + 1 });
    }
    const list = [...rows.values()].sort((a, b) => a.label.localeCompare(b.label) || a.len - b.len);
    if (adapters.A) list.push({ label: 'Adapter 3,5-mm-TRS Typ A auf DIN-Buchse', len: null, n: adapters.A });
    if (adapters.B) list.push({ label: 'Adapter 3,5-mm-TRS Typ B auf DIN-Buchse', len: null, n: adapters.B });
    return list;
  }

  function sheets(state, db, items, hears, senders) {
    const out = [];
    for (const it of state.items) {
      const { dev } = items.get(it.uid);
      const lines = [];
      const gen = 'Global-/System-Menü › MIDI (Handbuch prüfen)';
      if (dev.router) {
        if (dev.type === 'hub') {
          const ins = dev.ports.filter(p => p.dir === 'in' || p.dir === 'host');
          for (const p of ins) {
            const outs = it.s.matrix && it.s.matrix[p.id] ? it.s.matrix[p.id] : dev.ports.filter(q => q.id !== p.id && (q.dir === 'out' || q.dir === 'host')).map(q => q.id);
            const used = (state.cables.some(c => (c.to.uid === it.uid && c.to.port === p.id) || (c.from.uid === it.uid && c.from.port === p.id)));
            if (used) lines.push({ k: `Routing ${p.label}`, v: outs.length ? '→ ' + outs.map(o => dev.ports.find(q => q.id === o).label).join(', ') : 'nirgendwohin' });
          }
        }
        lines.push({ k: 'Hinweis', v: dev.type === 'hub' ? 'Routing wird am Hub selbst bzw. in seiner Editor-Software eingestellt.' : 'Keine Einstellungen nötig.' });
      } else {
        const isSender = dev.clock.send && it.s.clockSend;
        const getsClock = hears.get(it.uid).some(h => h.kind === 'clock');
        if (isSender) lines.push({ k: 'Rolle', v: 'Taktgeber (Master)' });
        else if (getsClock) lines.push({ k: 'Rolle', v: 'folgt dem Takt (Slave)' });
        if (dev.clock.send) lines.push({ k: 'Clock senden', v: isSender ? 'AN' : 'AUS', m: dev.menu.clock || gen });
        if (dev.clock.recv && getsClock) lines.push({ k: 'Clock + Start/Stop empfangen', v: 'AN', m: dev.menu.clock || gen });
        if (dev.rx) lines.push({ k: 'Empfangskanal', v: String(it.s.rxCh), m: dev.menu.ch || gen });
        if (dev.notesOut && it.s.txCh.length) lines.push({ k: 'Sendet auf Kanal', v: it.s.txCh.join(', '), m: dev.menu.ch || gen });
        if (dev.softThru) lines.push({ k: 'Soft-Thru', v: it.s.softThru ? 'AN' : 'AUS', m: dev.menu.thru || gen });
        for (const p of dev.ports.filter(p => p.sw)) lines.push({ k: `Buchse ${p.label}`, v: it.s.portMode[p.id] === 'thru' ? 'Thru' : 'Out', m: dev.menu.thru || 'Schalter/Menü am Gerät' });
        if (dev.keys && it.s.localOff) lines.push({ k: 'Local Control', v: 'AUS', m: gen });
      }
      for (const q of dev.quirks) lines.push({ k: 'Achtung', v: q });
      out.push({ uid: it.uid, name: dev.name, maker: dev.maker, checked: dev.checked, lines });
    }
    return out;
  }

  const api = { analyze, canConnect, defaultSettings, portPos, describeCon };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.W1R3D_ENGINE = api;
})(typeof window !== 'undefined' ? window : globalThis);
