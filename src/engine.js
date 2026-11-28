/* W1R3D – Prüf-Engine
 * Schickt virtuelle MIDI-Nachrichten (Clock/Transport und Noten) und Audio-Signale durch das
 * geplante Setup und erklärt in Klartext, was ankommt, was nicht und warum – plus Tipps.
 * Reine Logik ohne Browser – läuft auch in Node (Tests).
 */
(function (root) {
  const STD_LENGTHS = [30, 50, 100, 150, 200, 300, 500, 1000];
  const isAudio = p => p.dir === 'aout' || p.dir === 'ain';

  function portPos(item, dev, portId) {
    const i = dev.ports.findIndex(p => p.id === portId);
    const n = dev.ports.length;
    return { x: item.x + dev.w * (i + 1) / (n + 1), y: item.y };
  }

  // ---------- Takt-Rollen ----------
  const canMaster = dev => dev.clock.send;
  const canSlave = dev => dev.clock.recv;
  function roleOf(it, dev) {
    let r = it.s.clock;
    if (!r) r = it.s.clockSend ? 'master' : (dev.clock.recv ? 'slave' : 'free');
    if (r === 'master' && !canMaster(dev)) r = canSlave(dev) ? 'slave' : 'free';
    if (r === 'slave' && !canSlave(dev)) r = 'free';
    return r;
  }
  const ROLE_LABEL = { master: 'Master', slave: 'Slave', free: 'Frei' };

  function defaultSettings(dev, existingItems, db) {
    const hasMaster = existingItems.some(it => db.BY_ID[it.dev] && roleOf(it, db.BY_ID[it.dev]) === 'master');
    const s = {
      clock: dev.clock.recv ? 'slave' : 'free',
      rxCh: dev.ch || 1,
      txCh: dev.notesOut ? Array.from({ length: Math.min(dev.tracks || 1, 16) }, (_, k) => k + 1) : [],
      softThru: false, portMode: {}, localOff: false, matrix: null
    };
    if (!hasMaster && dev.seq && dev.clock.send) s.clock = 'master';
    return s;
  }

  function describeCon(p) {
    if (p.con === 'din') return 'DIN';
    if (p.con === 'trs') return `3,5-mm-TRS Typ ${p.trs}`;
    if (p.con === 'j63') return `6,3-mm-Klinke${p.bal ? ', symmetrisch' : ''}`;
    if (p.con === 'j35') return `3,5-mm-Klinke${p.ch === 'ST' ? ' Stereo' : ''}`;
    if (p.con === 'xlr') return 'XLR/Klinke kombiniert, symmetrisch';
    return p.dir === 'host' ? 'USB-Host' : 'USB';
  }

  /** Darf man diese zwei Buchsen verbinden? Liefert Richtung (from/to) oder einen Grund. */
  function canConnect(a, pa, b, pb) {
    if (a.uid === b.uid) return { ok: false, reason: 'Ein Gerät kann nicht mit sich selbst verbunden werden.' };
    if (isAudio(pa) !== isAudio(pb)) return { ok: false, reason: 'Audio und MIDI passen nicht zusammen. Audio-Ausgänge gehen in Mixer-, Interface- oder Lautsprecher-Eingänge.' };
    if (isAudio(pa)) {
      if (pa.dir === 'aout' && pb.dir === 'ain') return { ok: true, from: a, to: b };
      if (pb.dir === 'aout' && pa.dir === 'ain') return { ok: true, from: b, to: a };
      return { ok: false, reason: pa.dir === 'aout' ? 'Ausgang an Ausgang geht nicht. Ein Audio-Kabel führt vom Ausgang in einen Eingang.' : 'Eingang an Eingang geht nicht. Ein Audio-Kabel führt vom Ausgang in einen Eingang.' };
    }
    const usbA = pa.con === 'usb', usbB = pb.con === 'usb';
    if (usbA !== usbB) return { ok: false, reason: 'USB passt nicht in eine MIDI-Buchse. Dafür brauchst du einen USB-Host-Adapter (z. B. Kenton MIDI USB Host).' };
    if (usbA) {
      if (pa.dir === 'host' && pb.dir === 'usb') return { ok: true, from: b, to: a };
      return { ok: true, from: a, to: b };
    }
    const src = d => d === 'out' || d === 'thru';
    if (src(pa.dir) && pb.dir === 'in') return { ok: true, from: a, to: b };
    if (src(pb.dir) && pa.dir === 'in') return { ok: true, from: b, to: a };
    if (pa.dir === 'in' && pb.dir === 'in') return { ok: false, reason: 'In an In geht nicht. Ein Kabel führt immer von einem Out (oder Thru) zu einem In.' };
    return { ok: false, reason: 'Out an Out geht nicht. Ein Kabel führt immer von einem Out (oder Thru) zu einem In.' };
  }

  /** Standard-Kabeltyp beim Verbinden (das, was man meistens richtig nimmt) */
  function defaultCable(pf, pt) {
    const c = {};
    if (isAudio(pf)) {
      c.jack = pf.ch === 'ST' ? 'Y' : (pf.bal && pt.bal ? 'TRS' : 'TS');
      return c;
    }
    if (pf.con === 'trs' || pt.con === 'trs') c.jack = 'TRS';
    if ((pf.con === 'trs') !== (pt.con === 'trs') && pf.con !== 'usb') c.adapter = (pf.con === 'trs' ? pf : pt).trs;
    return c;
  }

  function analyze(state, db, opts) {
    opts = opts || {};
    const items = new Map(state.items.map(it => [it.uid, { it, dev: db.BY_ID[it.dev] }]));
    const name = uid => items.get(uid) ? items.get(uid).dev.name : '?';
    const portOf = (uid, pid) => items.get(uid).dev.ports.find(p => p.id === pid);
    const role = uid => roleOf(items.get(uid).it, items.get(uid).dev);
    const issues = [];
    const add = (level, title, text, extra = {}) => issues.push({ level, title, text, uids: [], cables: [], ...extra });

    // ---------- Kabel prüfen ----------
    const cableState = new Map();
    const byPort = new Map();
    const midiCables = [], audioCables = [];
    for (const c of state.cables) {
      if (!items.has(c.from.uid) || !items.has(c.to.uid)) continue;
      const pf = portOf(c.from.uid, c.from.port), pt = portOf(c.to.uid, c.to.port);
      if (!pf || !pt) continue;
      let works = true;
      if (isAudio(pf)) audioCables.push(c);
      else {
        midiCables.push(c);
        const trsEnds = [pf, pt].filter(p => p.con === 'trs');
        if (pf.con === 'usb') {
          if (pf.dir === 'usb' && pt.dir === 'usb') {
            works = false;
            add('red', 'USB ohne Host', `${name(c.from.uid)} und ${name(c.to.uid)} sind direkt per USB verbunden. Bei USB braucht eine Seite einen „Host“ – beide Geräte sind aber nur USB-Geräte. So fließt kein MIDI.`, { uids: [c.from.uid, c.to.uid], cables: [c.id], tip: 'Lösung: einen USB-MIDI-Host-Hub dazwischen setzen oder DIN-MIDI-Kabel nehmen.', topic: 'usb' });
          } else if (pf.dir === 'host' && pt.dir === 'host') {
            works = false;
            add('red', 'Host an Host', `Zwei USB-Host-Buchsen (${name(c.from.uid)}, ${name(c.to.uid)}) können nicht direkt miteinander reden.`, { uids: [c.from.uid, c.to.uid], cables: [c.id], topic: 'usb' });
          }
        } else {
          if (trsEnds.length && c.jack === 'TS') {
            works = false;
            add('red', 'Mono-Klinkenkabel für MIDI', `Zwischen ${name(c.from.uid)} und ${name(c.to.uid)} ist ein TS-Kabel (Mono, 2 Kontakte) eingeplant. MIDI über Klinke braucht 3 Kontakte – also ein TRS-Kabel (Stereo).`, { uids: [c.from.uid, c.to.uid], cables: [c.id], fix: { type: 'cable', cable: c.id, key: 'jack', value: 'TRS', label: 'TRS-Kabel nehmen' }, topic: 'trs' });
          }
          if (trsEnds.length === 2) {
            if (pf.trs !== pt.trs && !c.conv) {
              works = false;
              add('red', 'TRS-Typ passt nicht', `${name(c.from.uid)} nutzt TRS Typ ${pf.trs}, ${name(c.to.uid)} Typ ${pt.trs}. Ein normales Klinkenkabel verbindet hier die falschen Kontakte.`, { uids: [c.from.uid, c.to.uid], cables: [c.id], fix: { type: 'cable', cable: c.id, key: 'conv', value: true, label: 'A↔B-Konverter einplanen' }, tip: 'Alternativ: beide Seiten mit dem passenden Adapter auf DIN umsetzen und ein DIN-Kabel dazwischen.', topic: 'trs' });
            } else if (pf.trs === pt.trs && c.conv) {
              works = false;
              add('red', 'Konverter unnötig', `Beide Seiten nutzen TRS Typ ${pf.trs}. Mit einem A↔B-Konverter dazwischen werden die Kontakte vertauscht und es kommt nichts an.`, { uids: [c.from.uid, c.to.uid], cables: [c.id], fix: { type: 'cable', cable: c.id, key: 'conv', value: false, label: 'Konverter weglassen' }, topic: 'trs' });
            }
          } else if (trsEnds.length === 1) {
            const tp = trsEnds[0], tu = pf.con === 'trs' ? c.from.uid : c.to.uid;
            const adapter = c.adapter || 'A';
            if (adapter !== tp.trs) {
              works = false;
              add('red', 'Falscher TRS-Adapter', `${name(tu)} braucht einen Adapter TRS Typ ${tp.trs}, eingeplant ist Typ ${adapter}. Mit falschem Adapter kommt nichts an.`, { uids: [tu], cables: [c.id], fix: { type: 'cable', cable: c.id, key: 'adapter', value: tp.trs, label: `Adapter Typ ${tp.trs} nehmen` }, topic: 'trs' });
            }
          }
        }
      }
      cableState.set(c.id, { works });
      for (const end of [c.from, c.to]) {
        const k = end.uid + '|' + end.port;
        if (!byPort.has(k)) byPort.set(k, []);
        byPort.get(k).push(c);
      }
    }

    // ---------- MIDI verschicken ----------
    const hears = new Map(state.items.map(it => [it.uid, []]));
    const carries = new Map();
    const loops = [];

    function travel(uid, portId, msg) {
      for (const c of byPort.get(uid + '|' + portId) || []) {
        if (!cableState.get(c.id).works) continue;
        const isFrom = c.from.uid === uid && c.from.port === portId;
        const p = portOf(uid, portId);
        if (!isFrom && p.con !== 'usb') continue;
        const other = isFrom ? c.to : c.from;
        if (!carries.has(c.id)) carries.set(c.id, new Set());
        carries.get(c.id).add(msg.kind);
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
      if (inP.dir === 'in') for (const p of dev.ports) if (p.dir === 'thru' || (p.sw && it.s.portMode[p.id] === 'thru')) travel(uid, p.id, hop);
      if (dev.softThru && it.s.softThru) for (const p of dev.ports) if (p.dir === 'out' && !(p.sw && it.s.portMode[p.id] === 'thru')) travel(uid, p.id, hop);
    }
    const sendPorts = uid => {
      const { it, dev } = items.get(uid);
      return dev.ports.filter(p => (p.dir === 'out' && !(p.sw && it.s.portMode[p.id] === 'thru')) || p.dir === 'usb' || p.dir === 'host');
    };

    const masters = state.items.filter(it => !items.get(it.uid).dev.router && !items.get(it.uid).dev.audioDev && role(it.uid) === 'master').map(it => it.uid);
    for (const it of state.items) {
      const dev = items.get(it.uid).dev;
      if (dev.router || dev.audioDev) continue;
      if (role(it.uid) === 'master') for (const p of sendPorts(it.uid)) travel(it.uid, p.id, { kind: 'clock', origin: it.uid, ch: null, path: [], hops: 0, visited: [it.uid] });
      if (dev.notesOut && it.s.txCh.length) for (const p of sendPorts(it.uid)) travel(it.uid, p.id, { kind: 'notes', origin: it.uid, ch: it.s.txCh, path: [], hops: 0, visited: [it.uid] });
    }

    const clockFrom = uid => [...new Set(hears.get(uid).filter(h => h.kind === 'clock').map(h => h.origin))];
    const notesHeard = uid => hears.get(uid).filter(h => h.kind === 'notes');
    const hasKind = (uid, kind) => {
      const { it, dev } = items.get(uid);
      if (kind === 'clock' && role(uid) === 'master') return true;
      if (kind === 'notes' && dev.notesOut && it.s.txCh.length) return true;
      return hears.get(uid).some(h => h.kind === kind);
    };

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
        const isOrigin = (kind === 'clock' && role(up) === 'master') || (kind === 'notes' && U.dev.notesOut && U.it.s.txCh.length);
        if (U.dev.router && U.dev.type === 'hub') {
          const ins = [...new Set(hears.get(up).filter(h => h.kind === kind).map(h => h.via))];
          return { text: `Im ${U.dev.name} ist der Weg von ${ins.map(i => portOf(up, i).label).join(', ')} nach ${upPort.label} nicht freigeschaltet.`, fix: { type: 'matrix', uid: up, ins, out: upPort.id, label: 'Weg im Hub freischalten' } };
        }
        if (upPort.dir === 'thru' && isOrigin && !hears.get(up).some(h => h.kind === kind)) {
          return { text: `${dev.name} hängt an der Thru-Buchse von ${U.dev.name}. Thru reicht nur weiter, was dort ankommt. Die eigenen Signale von ${U.dev.name} kommen aus dem Out.`, tip: `Kabel an ${U.dev.name} vom Thru in den Out umstecken.` };
        }
        if (upPort.sw && U.it.s.portMode[upPort.id] !== 'thru' && !isOrigin) {
          return { text: `Die Buchse „${upPort.label}“ am ${U.dev.name} steht auf Out und reicht nichts weiter.`, fix: { type: 'set', uid: up, key: 'portMode', port: upPort.id, value: 'thru', label: 'Buchse auf Thru stellen' } };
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

    // ---------- MIDI-Regeln ----------
    const seqDevices = state.items.filter(it => items.get(it.uid).dev.seq);
    if (!masters.length && seqDevices.length >= 2) {
      add('yellow', 'Kein Master', `Du hast ${seqDevices.length} Geräte mit eigenem Sequencer, aber keins ist Master. Sie laufen nicht synchron.`, { uids: seqDevices.map(i => i.uid), tip: 'Wähle oben einen Master oder nutz „Master testen“.', topic: 'clock' });
    }
    if (masters.length > 1) {
      add('red', 'Mehrere Master', `${masters.map(name).join(' und ')} sind alle als Master eingestellt. Es darf nur einen Taktgeber geben.`, { uids: masters, topic: 'clock', tip: 'Bei allen außer einem Gerät die Rolle auf Slave oder Frei stellen.' });
    }
    for (const it of state.items) {
      const { dev } = items.get(it.uid);
      if (dev.router || dev.audioDev) continue;
      const r = role(it.uid);
      const from = clockFrom(it.uid);
      if (r === 'master' && from.length) {
        add('red', 'Master bekommt fremde Clock', `${dev.name} ist Master, bekommt aber zusätzlich Clock von ${from.map(name).join(', ')}. Wenn dort „Clock empfangen“ an ist, springt das Tempo.`, { uids: [it.uid, ...from], topic: 'clock', tip: `Am ${dev.name} „Clock empfangen“ ausschalten oder die andere Clock nicht dorthin leiten.` });
      } else if (r === 'slave' && from.length > 1) {
        add('red', 'Clock von mehreren Seiten', `${dev.name} bekommt Clock von ${from.map(name).join(' und ')} gleichzeitig.`, { uids: [it.uid, ...from], topic: 'clock' });
      }
      if (r === 'slave' && masters.length && !from.length && (dev.seq || dev.notesOut)) {
        const e = explain(it.uid, 'clock');
        add('red', 'Keine Clock', `${dev.name} soll dem Takt folgen (Slave), bekommt aber keine Clock und keinen Start/Stop. ${e.text}`, { uids: [it.uid], fix: e.fix, tip: e.tip, topic: 'clock' });
      }
      if (r === 'free' && dev.seq && masters.length) {
        if (!dev.clock.recv) add('info', 'Kein MIDI-Clock-Eingang', `${dev.name} kann laut Datenbank keine MIDI-Clock empfangen. Es läuft im eigenen Tempo (oder über eine Sync-Buchse).`, { uids: [it.uid] });
        else add('info', 'Läuft frei', `${dev.name} ist auf „Frei“ gestellt und läuft im eigenen Tempo – nicht synchron zu ${masters.map(name).join(', ')}.`, { uids: [it.uid], fix: { type: 'set', uid: it.uid, key: 'clock', value: 'slave', label: 'Als Slave mitlaufen lassen' } });
      }
      if (dev.rx && !dev.seq && !dev.keys) {
        const nh = notesHeard(it.uid);
        const chans = [...new Set(nh.flatMap(h => h.ch))].sort((a, b) => a - b);
        if (chans.includes(it.s.rxCh)) {
          const srcs = [...new Set(nh.filter(h => h.ch.includes(it.s.rxCh)).map(h => h.origin))];
          add('green', 'Noten kommen an', `${dev.name} spielt Noten von ${srcs.map(name).join(', ')} auf Kanal ${it.s.rxCh}.`, { uids: [it.uid] });
        } else if (chans.length) {
          add('yellow', 'Falscher Kanal', `${dev.name} hört auf Kanal ${it.s.rxCh}, ankommen tun aber Kanal ${chans.join(', ')}.`, { uids: [it.uid], fix: { type: 'set', uid: it.uid, key: 'rxCh', value: chans[0], label: `Empfangskanal auf ${chans[0]} stellen` }, topic: 'channel' });
        } else {
          const e = explain(it.uid, 'notes');
          add('yellow', 'Keine Noten', `${dev.name} bekommt keine Noten und bleibt stumm. ${e.text}`, { uids: [it.uid], fix: e.fix, tip: e.tip, topic: 'channel' });
        }
      }
      const deep = hears.get(it.uid).find(h => h.hops >= 3);
      if (deep) add('yellow', 'Lange Thru-Kette', `Zu ${dev.name} gehen die Signale durch ${deep.hops} Geräte hintereinander. Das Timing kann wackeln.`, { uids: [it.uid], tip: 'Stabiler: Thru-Box oder MIDI-Hub, damit jedes Gerät sein eigenes Kabel bekommt.', topic: 'thru' });
    }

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
      add('yellow', 'Gleicher Kanal', `${[...set].map(name).join(' und ')} hören beide auf Kanal ${ch} von ${name(origin)} und spielen dieselben Noten. Gewollt (Layer)? Sonst einen Kanal ändern.`, { uids: [...set], topic: 'channel' });
    }

    const loopSeen = new Set();
    for (const l of loops) {
      if (loopSeen.has(l.origin)) continue;
      loopSeen.add(l.origin);
      const { it, dev } = items.get(l.origin);
      const extra = dev.keys && l.kind === 'notes' ? ' Bei Keyboards hilft oft: Local Control aus.' : '';
      add('red', 'MIDI-Schleife', `Was ${dev.name} sendet, kommt über ${l.path.length} Kabel wieder bei ihm an. Das gibt doppelte Noten, hängende Töne oder Tempo-Chaos.${extra}`, { uids: [l.origin], cables: l.path, fix: dev.keys ? { type: 'set', uid: it.uid, key: 'localOff', value: true, label: 'Local Control aus' } : undefined, tip: 'Sonst: Soft-Thru am Sequencer aus oder ein Kabel der Runde entfernen.', topic: 'loop' });
    }

    for (const s of masters) {
      const reached = state.items.filter(it => clockFrom(it.uid).includes(s) && !items.get(it.uid).dev.router && role(it.uid) === 'slave').map(it => it.uid);
      if (reached.length) add('green', 'Clock kommt an', `Takt und Start/Stop von ${name(s)} (Master) erreichen: ${reached.map(name).join(', ')}.`, { uids: [s, ...reached] });
    }

    const audio = analyzeAudio(state, items, audioCables, byPort, portOf, name, add);
    tips(state, items, midiCables, portOf, add, hears);

    for (const it of state.items) {
      const { dev } = items.get(it.uid);
      const connected = state.cables.some(c => c.from.uid === it.uid || c.to.uid === it.uid);
      if (!connected) add('info', 'Nicht verkabelt', `${name(it.uid)} hat noch kein Kabel.`, { uids: [it.uid] });
      if (!dev.checked && !dev.audioDev) add('info', 'Daten ungeprüft', `Die Anschlüsse von ${dev.name} sind noch nicht mit dem Handbuch abgeglichen.`, { uids: [it.uid], quiet: true });
    }

    const res = { hears, audible: audio.audible, cableList: cableList(state, db, items), sheets: sheets(state, db, items, hears, role), masters };
    if (!opts.noCompare) {
      res.masterCompare = compareMasters(state, db);
      const cur = res.masterCompare.find(m => masters.length === 1 && m.uid === masters[0]);
      const best = res.masterCompare[0];
      if (best && cur && best.uid !== cur.uid && best.red < cur.red) {
        add('tip', 'Besserer Master möglich', `Mit ${best.name} als Master hättest du ${cur.red - best.red} Fehler weniger (${best.red} statt ${cur.red}).`, { uids: [best.uid], fix: { type: 'master', uid: best.uid, label: `${best.name} als Master nehmen` }, topic: 'clock' });
      }
    }
    const order = { red: 0, yellow: 1, tip: 2, info: 3, green: 4 };
    issues.sort((a, b) => order[a.level] - order[b.level]);
    const carry = {};
    for (const [id, set] of carries) carry[id] = [...set];
    for (const c of audioCables) carry[c.id] = ['audio'];
    res.issues = issues; res.carry = carry;
    return res;
  }

  // ---------- Audio-Prüfung ----------
  function analyzeAudio(state, items, audioCables, byPort, portOf, name, add) {
    const sinks = state.items.filter(it => items.get(it.uid).dev.type === 'monitor').map(it => it.uid);
    const busses = state.items.filter(it => ['mixer', 'interface'].includes(items.get(it.uid).dev.type)).map(it => it.uid);
    const outEdges = new Map();
    for (const c of audioCables) {
      if (!outEdges.has(c.from.uid)) outEdges.set(c.from.uid, []);
      outEdges.get(c.from.uid).push(c);
      const pf = portOf(c.from.uid, c.from.port), pt = portOf(c.to.uid, c.to.port);
      const jack = c.jack || 'TS';
      const F = name(c.from.uid), T = name(c.to.uid);
      if (pf.ch === 'ST') {
        const n = (byPort.get(c.from.uid + '|' + c.from.port) || []).length;
        if (jack !== 'Y') add('yellow', 'Nur ein Kanal', `${F} hat einen Stereo-Ausgang (3,5 mm). Mit einem normalen Kabel in einen Mono-Eingang kommt nur der linke Kanal an.`, { uids: [c.from.uid], cables: [c.id], fix: { type: 'cable', cable: c.id, key: 'jack', value: 'Y', label: 'Y-Kabel nehmen' }, topic: 'audio' });
        else if (n === 1) add('tip', 'Y-Kabel: zweites Ende frei', `Das Y-Kabel von ${F} hat zwei Stecker (links und rechts). Leg den zweiten Stecker auf einen weiteren Eingang am ${T}, sonst hörst du nur links.`, { uids: [c.from.uid], cables: [c.id], topic: 'audio' });
      } else if (pf.bal && pt.bal && jack === 'TS') {
        add('yellow', 'Unsymmetrisch verkabelt', `${F} → ${T}: Beide Seiten sind symmetrisch, das TS-Kabel macht die Verbindung aber unsymmetrisch. Geht, fängt auf langen Wegen aber Brummen und Rauschen ein.`, { uids: [c.from.uid, c.to.uid], cables: [c.id], fix: { type: 'cable', cable: c.id, key: 'jack', value: 'TRS', label: 'TRS-Kabel (symmetrisch) nehmen' }, topic: 'balanced' });
      } else if (!pf.bal && jack === 'TRS') {
        add('info', 'TRS am unsymmetrischen Ausgang', `${F} hat einen unsymmetrischen Ausgang. Das TRS-Kabel funktioniert, bringt hier aber keinen Vorteil.`, { uids: [c.from.uid], cables: [c.id], topic: 'balanced' });
      }
      if ((pf.ch === 'L' || pf.ch === 'R') && pt.stereo && pt.ch !== pf.ch) {
        add('yellow', 'Links und rechts vertauscht', `${F} ${pf.label} steckt im ${pt.ch === 'L' ? 'linken' : 'rechten'} Eingang von ${T}. Das Stereobild ist dadurch gespiegelt.`, { uids: [c.from.uid, c.to.uid], cables: [c.id], topic: 'audio' });
      }
    }
    for (const it of state.items) {
      const { dev } = items.get(it.uid);
      const L = dev.ports.find(p => p.dir === 'aout' && p.ch === 'L'), R = dev.ports.find(p => p.dir === 'aout' && p.ch === 'R');
      if (!L || !R || dev.type === 'monitor') continue;
      const hasL = (byPort.get(it.uid + '|' + L.id) || []).length, hasR = (byPort.get(it.uid + '|' + R.id) || []).length;
      if (hasL && !hasR) add('tip', 'Nur links verkabelt', `${dev.name} hat Stereo-Ausgänge, verkabelt ist nur links. Das ist dann Mono – für Effekte wie Stereo-Delay oder Chorus auch rechts anschließen.`, { uids: [it.uid], topic: 'audio' });
      if (hasR && !hasL) add('yellow', 'Nur rechts verkabelt', `Bei ${dev.name} ist nur der rechte Ausgang verkabelt. Viele Geräte geben mono nur über links (L/Mono) aus.`, { uids: [it.uid], topic: 'audio' });
      const cL = (byPort.get(it.uid + '|' + L.id) || [])[0], cR = (byPort.get(it.uid + '|' + R.id) || [])[0];
      if (cL && cR) {
        const pL = portOf(cL.to.uid, cL.to.port), pR = portOf(cR.to.uid, cR.to.port);
        if (cL.to.uid === cR.to.uid && pL.chan && pR.chan && !pL.stereo && !pR.stereo && Math.abs(pL.chan - pR.chan) !== 1) add('tip', 'Stereo-Paar auseinander', `${dev.name} L und R liegen auf Kanal ${pL.chan} und ${pR.chan}. Nebeneinander (und hart links/rechts gepannt) ist es übersichtlicher.`, { uids: [it.uid], topic: 'audio' });
        if (cL.to.uid === cR.to.uid && !pL.stereo && items.get(cL.to.uid).dev.ports.some(p => p.stereo && !(byPort.get(cL.to.uid + '|' + p.id) || []).length)) add('tip', 'Stereo-Kanal frei', `${dev.name} belegt zwei Mono-Kanäle, obwohl am ${items.get(cL.to.uid).dev.name} noch ein Stereo-Kanal frei ist. Mono-Kanäle lieber für Mono-Geräte freihalten.`, { uids: [it.uid], topic: 'audio' });
      }
    }
    const reach = (uid, seen = new Set()) => {
      if (seen.has(uid)) return false; seen.add(uid);
      const t = items.get(uid).dev.type;
      if (t === 'monitor') return true;
      if ((t === 'mixer' || t === 'interface') && !sinks.length) return true;
      return (outEdges.get(uid) || []).some(c => reach(c.to.uid, seen));
    };
    const audible = {};
    const soundMakers = state.items.filter(it => !items.get(it.uid).dev.audioDev && items.get(it.uid).dev.ports.some(p => p.dir === 'aout'));
    for (const it of soundMakers) audible[it.uid] = reach(it.uid);
    if (busses.length || sinks.length) {
      const silent = soundMakers.filter(it => !audible[it.uid]);
      if (silent.length) add('yellow', 'Nicht zu hören', `${silent.map(it => items.get(it.uid).dev.name).join(', ')} ${silent.length > 1 ? 'sind' : 'ist'} nicht mit Mixer/Interface${sinks.length ? ' und Lautsprechern' : ''} verbunden.`, { uids: silent.map(it => it.uid), topic: 'audio' });
      else if (soundMakers.length) add('green', 'Alles zu hören', `Alle ${soundMakers.length} Klangerzeuger kommen am ${sinks.length ? 'Lautsprecher' : 'Mixer/Interface'} an.`, { uids: soundMakers.map(it => it.uid) });
      if (sinks.length) for (const b of busses) if (!(outEdges.get(b) || []).length) add('yellow', 'Mixer ohne Ausgang', `${name(b)} ist nicht mit den Lautsprechern verbunden.`, { uids: [b], topic: 'audio' });
    } else if (soundMakers.length >= 2) {
      add('tip', 'Kein Mixer', `Du hast ${soundMakers.length} Klangerzeuger, aber noch keinen Mixer und kein Audio-Interface. Ohne hörst du immer nur ein Gerät gleichzeitig.`, { uids: soundMakers.map(it => it.uid), topic: 'audio' });
    }
    return { audible };
  }

  // ---------- Tipps ----------
  function tips(state, items, midiCables, portOf, add, hears) {
    const players = state.items.filter(it => { const d = items.get(it.uid).dev; return !d.router && !d.audioDev; });
    const hasRouter = state.items.some(it => ['hub', 'thru'].includes(items.get(it.uid).dev.type));
    const chained = players.filter(it => hears.get(it.uid).some(h => h.hops >= 1));
    if (!hasRouter && players.length >= 4 && chained.length >= 2) {
      add('tip', 'MIDI-Hub lohnt sich', `${players.length} Geräte hängen hintereinander. Mit einer Thru-Box oder einem MIDI-Hub bekommt jedes Gerät sein eigenes Kabel – stabiler und leichter zu durchschauen.`, { uids: chained.map(it => it.uid), topic: 'thru' });
    }
    for (const c of midiCables) {
      const pf = portOf(c.from.uid, c.from.port), pt = portOf(c.to.uid, c.to.port);
      const F = items.get(c.from.uid), T = items.get(c.to.uid);
      const a = portPos(F.it, F.dev, c.from.port), b = portPos(T.it, T.dev, c.to.port);
      if (Math.hypot(a.x - b.x, a.y - b.y) > 220) add('tip', 'Langes Kabel', `Zwischen ${F.dev.name} und ${T.dev.name} braucht es über 3 m Kabel. Rück die Geräte näher zusammen, dann reichen kürzere Kabel.`, { uids: [c.from.uid, c.to.uid], cables: [c.id] });
    }
  }

  // ---------- Master testen ----------
  function compareMasters(state, db) {
    const cands = state.items.filter(it => { const d = db.BY_ID[it.dev]; return d && !d.router && !d.audioDev && d.clock.send; });
    const out = [];
    for (const cand of cands) {
      const s2 = JSON.parse(JSON.stringify(state));
      for (const it of s2.items) {
        const d = db.BY_ID[it.dev]; if (!d || d.router || d.audioDev) continue;
        it.s.clock = it.uid === cand.uid ? 'master' : (d.clock.recv ? 'slave' : 'free');
        delete it.s.clockSend;
      }
      const r = analyze(s2, db, { noCompare: true });
      out.push({
        uid: cand.uid, name: db.BY_ID[cand.dev].name,
        red: r.issues.filter(i => i.level === 'red').length,
        yellow: r.issues.filter(i => i.level === 'yellow').length,
        synced: s2.items.filter(it => r.hears.get(it.uid).some(h => h.kind === 'clock' && h.origin === cand.uid)).length
      });
    }
    out.sort((a, b) => a.red - b.red || b.synced - a.synced || a.yellow - b.yellow);
    return out;
  }

  // ---------- Kabelliste ----------
  function cableKind(pf, pt, c) {
    if (isAudio(pf)) {
      const size = p => p.con === 'j35' ? '3,5 mm' : '6,3 mm';
      const sizes = size(pf) === size(pt) ? size(pf) : `${size(pf)} → ${size(pt)}`;
      if (c.jack === 'Y') return { label: `Y-Kabel ${size(pf)} Stereo → 2 × 6,3 mm Mono`, y: true };
      return { label: `Klinkenkabel ${sizes}, ${c.jack === 'TRS' ? 'TRS (symmetrisch)' : 'TS (Mono, unsymmetrisch)'}` };
    }
    if (pf.con === 'usb') return { label: 'USB-Kabel (Stecker je nach Gerät: USB-A/-B/-C)' };
    if (pf.con === 'din' && pt.con === 'din') return { label: 'MIDI-Kabel 5-pol DIN' };
    if (pf.con === 'trs' && pt.con === 'trs') return { label: c.jack === 'TS' ? '3,5-mm-Klinkenkabel Mono (TS) – ungeeignet für MIDI' : '3,5-mm-Klinkenkabel Stereo (TRS)', conv: !!c.conv };
    return { label: 'MIDI-Kabel 5-pol DIN', adapter: c.adapter || 'A' };
  }
  function cableList(state, db, items) {
    const rows = new Map();
    const extra = { A: 0, B: 0, conv: 0 };
    const ySeen = new Set();
    for (const c of state.cables) {
      const F = items.get(c.from.uid), T = items.get(c.to.uid);
      if (!F || !T) continue;
      const pf = F.dev.ports.find(p => p.id === c.from.port), pt = T.dev.ports.find(p => p.id === c.to.port);
      if (!pf || !pt) continue;
      const kind = cableKind(pf, pt, c);
      if (kind.y) { const k = c.from.uid + '|' + c.from.port; if (ySeen.has(k)) continue; ySeen.add(k); }
      if (kind.adapter) extra[kind.adapter]++;
      if (kind.conv) extra.conv++;
      const a = portPos(F.it, F.dev, c.from.port), b = portPos(T.it, T.dev, c.to.port);
      const dist = Math.hypot(a.x - b.x, a.y - b.y) * 1.25 + 20;
      const len = STD_LENGTHS.find(l => l >= dist) || 1000;
      const k = kind.label + '|' + len;
      rows.set(k, { label: kind.label, len, n: (rows.get(k)?.n || 0) + 1, audio: isAudio(pf) });
    }
    const list = [...rows.values()].sort((a, b) => a.audio - b.audio || a.label.localeCompare(b.label) || a.len - b.len);
    if (extra.A) list.push({ label: 'Adapter 3,5-mm-TRS Typ A auf DIN-Buchse', len: null, n: extra.A });
    if (extra.B) list.push({ label: 'Adapter 3,5-mm-TRS Typ B auf DIN-Buchse', len: null, n: extra.B });
    if (extra.conv) list.push({ label: 'TRS-MIDI-Konverter Typ A ↔ Typ B', len: null, n: extra.conv });
    return list;
  }

  // ---------- Einstellzettel ----------
  function sheets(state, db, items, hears, role) {
    const out = [];
    for (const it of state.items) {
      const { dev } = items.get(it.uid);
      const lines = [];
      const gen = 'Global-/System-Menü › MIDI (Handbuch prüfen)';
      if (dev.audioDev) {
        for (const p of dev.ports.filter(p => p.dir === 'ain')) {
          const c = state.cables.find(c => c.to.uid === it.uid && c.to.port === p.id);
          if (c && items.get(c.from.uid)) lines.push({ k: p.label, v: items.get(c.from.uid).dev.name });
        }
        if (!lines.length) lines.push({ k: 'Hinweis', v: 'Noch nichts angeschlossen.' });
      } else if (dev.router) {
        if (dev.type === 'hub') {
          for (const p of dev.ports.filter(p => p.dir === 'in' || p.dir === 'host')) {
            const outs = it.s.matrix && it.s.matrix[p.id] ? it.s.matrix[p.id] : dev.ports.filter(q => q.id !== p.id && (q.dir === 'out' || q.dir === 'host')).map(q => q.id);
            const used = state.cables.some(c => (c.to.uid === it.uid && c.to.port === p.id) || (c.from.uid === it.uid && c.from.port === p.id));
            if (used) lines.push({ k: `Routing ${p.label}`, v: outs.length ? '→ ' + outs.map(o => dev.ports.find(q => q.id === o).label).join(', ') : 'nirgendwohin' });
          }
        }
        lines.push({ k: 'Hinweis', v: dev.type === 'hub' ? 'Routing wird am Hub selbst bzw. in seiner Editor-Software eingestellt.' : 'Keine Einstellungen nötig.' });
      } else {
        const r = role(it.uid);
        const getsClock = hears.get(it.uid).some(h => h.kind === 'clock');
        if (dev.clock.send || dev.clock.recv) lines.push({ k: 'Rolle', v: r === 'master' ? 'MASTER (Taktgeber)' : r === 'slave' ? 'SLAVE (folgt dem Takt)' : 'FREI (eigenes Tempo)' });
        if (dev.clock.send) lines.push({ k: 'Clock senden', v: r === 'master' ? 'AN' : 'AUS', m: dev.menu.clock || gen });
        if (dev.clock.recv) lines.push({ k: 'Clock + Start/Stop empfangen', v: r === 'slave' ? 'AN (Sync: extern/MIDI)' : 'AUS (intern)', m: dev.menu.clock || gen });
        if (r === 'slave' && !getsClock && (dev.seq || dev.notesOut)) lines.push({ k: 'Achtung', v: 'Bekommt im Plan noch keine Clock – siehe Prüfung.' });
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

  // Kurze Erklärungen für den Einsteiger-Modus
  const GLOSSARY = {
    clock: 'MIDI-Clock ist der gemeinsame Takt. Ein Gerät gibt ihn vor (Master), die anderen folgen (Slave). Mit der Clock kommen auch Start und Stop. „Frei“ heißt: das Gerät ignoriert den Takt.',
    channel: 'MIDI hat 16 Kanäle – wie Funkkanäle. Ein Synth spielt nur die Noten auf dem Kanal, auf den er eingestellt ist.',
    thru: 'Thru gibt genau das weiter, was am In ankommt. Out sendet nur, was das Gerät selbst erzeugt. Soft-Thru heißt: der Out reicht den Eingang zusätzlich weiter.',
    trs: 'Viele kleine Geräte haben MIDI auf 3,5-mm-Klinke (TRS, 3 Kontakte). Es gibt zwei Normen, Typ A und Typ B – Adapter oder Kabel müssen dazu passen. Ein Mono-Kabel (TS) geht für MIDI nicht.',
    usb: 'Bei USB braucht eine Seite einen „Host“ (Computer, USB-Host-Hub oder Gerät mit Host-Buchse). Zwei normale USB-Geräte direkt verbunden reden nicht miteinander.',
    loop: 'Eine MIDI-Schleife entsteht, wenn Signale im Kreis laufen und beim Absender wieder ankommen – dann doppeln sich Noten.',
    audio: 'Audio-Kabel bringen den Klang zum Mixer oder Interface. Stereo-Geräte brauchen zwei Kabel (L und R) oder ein Y-Kabel.',
    balanced: 'Symmetrisch (TRS/XLR) schützt das Signal vor Brummen. Das klappt nur, wenn Ausgang und Eingang beide symmetrisch sind – sonst reicht ein normales Mono-Kabel (TS).'
  };

  const api = { analyze, canConnect, defaultSettings, defaultCable, portPos, describeCon, compareMasters, roleOf, canMaster, canSlave, ROLE_LABEL, GLOSSARY, isAudio };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.W1R3D_ENGINE = api;
})(typeof window !== 'undefined' ? window : globalThis);
