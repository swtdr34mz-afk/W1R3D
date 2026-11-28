/* W1R3D – Prüf-Engine
 * Schickt virtuelle MIDI-Nachrichten (Clock/Transport und Noten) und Audio-Signale durch das
 * geplante Setup und erklärt in Klartext, was ankommt, was nicht und warum – plus Tipps.
 * Reine Logik ohne Browser – läuft auch in Node (Tests).
 */
(function (root) {
  // Sprache: root.W1R3D_LANG = 'en' oder 'de'
  const tt = (de, en) => (root.W1R3D_LANG === 'en' ? en : de);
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
  const roleLabel = () => ({ master: 'Master', slave: 'Slave', free: tt('Frei', 'Free') });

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
    if (p.con === 'trs') return tt(`3,5-mm-TRS Typ ${p.trs}`, `3.5 mm TRS Type ${p.trs}`);
    if (p.con === 'j63') return tt(`6,3-mm-Klinke${p.bal ? ', symmetrisch' : ''}`, `1/4" jack${p.bal ? ', balanced' : ''}`);
    if (p.con === 'j35') return tt(`3,5-mm-Klinke${p.ch === 'ST' ? ' Stereo' : ''}`, `3.5 mm jack${p.ch === 'ST' ? ' stereo' : ''}`);
    if (p.con === 'xlr') return tt('XLR/Klinke kombiniert, symmetrisch', 'XLR/jack combo, balanced');
    return p.dir === 'host' ? 'USB-Host' : 'USB';
  }

  /** Darf man diese zwei Buchsen verbinden? Liefert Richtung (from/to) oder einen Grund. */
  function canConnect(a, pa, b, pb) {
    if (a.uid === b.uid) return { ok: false, reason: tt('Ein Gerät kann nicht mit sich selbst verbunden werden.', 'A device can\'t be connected to itself.') };
    if (isAudio(pa) !== isAudio(pb)) return { ok: false, reason: tt('Audio und MIDI passen nicht zusammen. Audio-Ausgänge gehen in Mixer-, Interface- oder Lautsprecher-Eingänge.', 'Audio and MIDI don\'t mix. Audio outputs go into mixer, interface or speaker inputs.') };
    if (isAudio(pa)) {
      if (pa.dir === 'aout' && pb.dir === 'ain') return { ok: true, from: a, to: b };
      if (pb.dir === 'aout' && pa.dir === 'ain') return { ok: true, from: b, to: a };
      return { ok: false, reason: pa.dir === 'aout' ? tt('Ausgang an Ausgang geht nicht. Ein Audio-Kabel führt vom Ausgang in einen Eingang.', 'Output to output won\'t work. An audio cable always runs from an output into an input.') : tt('Eingang an Eingang geht nicht. Ein Audio-Kabel führt vom Ausgang in einen Eingang.', 'Input to input won\'t work. An audio cable always runs from an output into an input.') };
    }
    const usbA = pa.con === 'usb', usbB = pb.con === 'usb';
    if (usbA !== usbB) return { ok: false, reason: tt('USB passt nicht in eine MIDI-Buchse. Dafür brauchst du einen USB-Host-Adapter (z. B. Kenton MIDI USB Host).', 'USB doesn\'t fit a MIDI port. You\'d need a USB host adapter (e.g. Kenton MIDI USB Host).') };
    if (usbA) {
      if (pa.dir === 'host' && pb.dir === 'usb') return { ok: true, from: b, to: a };
      return { ok: true, from: a, to: b };
    }
    const src = d => d === 'out' || d === 'thru';
    if (src(pa.dir) && pb.dir === 'in') return { ok: true, from: a, to: b };
    if (src(pb.dir) && pa.dir === 'in') return { ok: true, from: b, to: a };
    if (pa.dir === 'in' && pb.dir === 'in') return { ok: false, reason: tt('In an In geht nicht. Ein Kabel führt immer von einem Out (oder Thru) zu einem In.', 'In to In won\'t work. A cable always runs from an Out (or Thru) to an In.') };
    return { ok: false, reason: tt('Out an Out geht nicht. Ein Kabel führt immer von einem Out (oder Thru) zu einem In.', 'Out to Out won\'t work. A cable always runs from an Out (or Thru) to an In.') };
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
            add('red', tt('USB ohne Host', 'USB without a host'), tt(`${name(c.from.uid)} und ${name(c.to.uid)} sind direkt per USB verbunden. Bei USB braucht eine Seite einen „Host“ – beide Geräte sind aber nur USB-Geräte. So fließt kein MIDI.`, `${name(c.from.uid)} and ${name(c.to.uid)} are connected directly via USB. With USB one side has to be a “host” – but both are plain USB devices. No MIDI will flow.`), { uids: [c.from.uid, c.to.uid], cables: [c.id], tip: tt('Lösung: einen USB-MIDI-Host-Hub dazwischen setzen oder DIN-MIDI-Kabel nehmen.', 'Fix: put a USB MIDI host hub in between or use DIN MIDI cables.'), topic: 'usb' });
          } else if (pf.dir === 'host' && pt.dir === 'host') {
            works = false;
            add('red', tt('Host an Host', 'Host to host'), tt(`Zwei USB-Host-Buchsen (${name(c.from.uid)}, ${name(c.to.uid)}) können nicht direkt miteinander reden.`, `Two USB host ports (${name(c.from.uid)}, ${name(c.to.uid)}) can\'t talk to each other directly.`), { uids: [c.from.uid, c.to.uid], cables: [c.id], topic: 'usb' });
          }
        } else {
          if (trsEnds.length && c.jack === 'TS') {
            works = false;
            add('red', tt('Mono-Klinkenkabel für MIDI', 'Mono jack cable for MIDI'), tt(`Zwischen ${name(c.from.uid)} und ${name(c.to.uid)} ist ein TS-Kabel (Mono, 2 Kontakte) eingeplant. MIDI über Klinke braucht 3 Kontakte – also ein TRS-Kabel (Stereo).`, `There\'s a TS cable (mono, 2 contacts) between ${name(c.from.uid)} and ${name(c.to.uid)}. MIDI over jack needs 3 contacts – a TRS (stereo) cable.`), { uids: [c.from.uid, c.to.uid], cables: [c.id], fix: { type: 'cable', cable: c.id, key: 'jack', value: 'TRS', label: tt('TRS-Kabel nehmen', 'Use a TRS cable') }, topic: 'trs' });
          }
          if (trsEnds.length === 2) {
            if (pf.trs !== pt.trs && !c.conv) {
              works = false;
              add('red', tt('TRS-Typ passt nicht', 'TRS type mismatch'), tt(`${name(c.from.uid)} nutzt TRS Typ ${pf.trs}, ${name(c.to.uid)} Typ ${pt.trs}. Ein normales Klinkenkabel verbindet hier die falschen Kontakte.`, `${name(c.from.uid)} uses TRS Type ${pf.trs}, ${name(c.to.uid)} uses Type ${pt.trs}. A plain jack cable connects the wrong contacts here.`), { uids: [c.from.uid, c.to.uid], cables: [c.id], fix: { type: 'cable', cable: c.id, key: 'conv', value: true, label: tt('A↔B-Konverter einplanen', 'Add an A↔B converter') }, tip: tt('Alternativ: beide Seiten mit dem passenden Adapter auf DIN umsetzen und ein DIN-Kabel dazwischen.', 'Alternative: convert both sides to DIN with the matching adapters and use a DIN cable in between.'), topic: 'trs' });
            } else if (pf.trs === pt.trs && c.conv) {
              works = false;
              add('red', tt('Konverter unnötig', 'Converter not needed'), tt(`Beide Seiten nutzen TRS Typ ${pf.trs}. Mit einem A↔B-Konverter dazwischen werden die Kontakte vertauscht und es kommt nichts an.`, `Both sides use TRS Type ${pf.trs}. An A↔B converter swaps the contacts and nothing gets through.`), { uids: [c.from.uid, c.to.uid], cables: [c.id], fix: { type: 'cable', cable: c.id, key: 'conv', value: false, label: tt('Konverter weglassen', 'Remove the converter') }, topic: 'trs' });
            }
          } else if (trsEnds.length === 1) {
            const tp = trsEnds[0], tu = pf.con === 'trs' ? c.from.uid : c.to.uid;
            const adapter = c.adapter || 'A';
            if (adapter !== tp.trs) {
              works = false;
              add('red', tt('Falscher TRS-Adapter', 'Wrong TRS adapter'), tt(`${name(tu)} braucht einen Adapter TRS Typ ${tp.trs}, eingeplant ist Typ ${adapter}. Mit falschem Adapter kommt nichts an.`, `${name(tu)} needs a TRS Type ${tp.trs} adapter, but Type ${adapter} is planned. With the wrong adapter nothing gets through.`), { uids: [tu], cables: [c.id], fix: { type: 'cable', cable: c.id, key: 'adapter', value: tp.trs, label: tt(`Adapter Typ ${tp.trs} nehmen`, `Use a Type ${tp.trs} adapter`) }, topic: 'trs' });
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
      const what = kind === 'clock' ? tt('die Clock', 'clock') : tt('Noten', 'notes');
      const { dev } = items.get(uid);
      const inPorts = dev.ports.filter(p => p.dir === 'in' || p.dir === 'usb');
      if (!inPorts.length) return { text: tt(`${dev.name} hat keinen MIDI-Eingang.`, `${dev.name} has no MIDI input.`) };
      const incoming = [];
      for (const p of inPorts) for (const c of byPort.get(uid + '|' + p.id) || []) {
        const other = c.from.uid === uid ? c.to : c.from;
        incoming.push({ c, up: other.uid, upPort: portOf(other.uid, other.port) });
      }
      if (!incoming.length) return { text: tt(`An ${dev.name} steckt noch kein Kabel in einem MIDI-Eingang.`, `Nothing is plugged into a MIDI input on ${dev.name} yet.`) };
      for (const { c, up, upPort } of incoming) {
        const U = items.get(up);
        if (!cableState.get(c.id).works) return { text: tt(`Das Kabel von ${U.dev.name} zu ${dev.name} funktioniert so nicht (siehe Kabel-Fehler).`, `The cable from ${U.dev.name} to ${dev.name} won\'t work like this (see cable errors).`) };
        if (!hasKind(up, kind)) continue;
        const isOrigin = (kind === 'clock' && role(up) === 'master') || (kind === 'notes' && U.dev.notesOut && U.it.s.txCh.length);
        if (U.dev.router && U.dev.type === 'hub') {
          const ins = [...new Set(hears.get(up).filter(h => h.kind === kind).map(h => h.via))];
          return { text: tt(`Im ${U.dev.name} ist der Weg von ${ins.map(i => portOf(up, i).label).join(', ')} nach ${upPort.label} nicht freigeschaltet.`, `In the ${U.dev.name} the route from ${ins.map(i => portOf(up, i).label).join(', ')} to ${upPort.label} isn\'t enabled.`), fix: { type: 'matrix', uid: up, ins, out: upPort.id, label: tt('Weg im Hub freischalten', 'Enable the route in the hub') } };
        }
        if (upPort.dir === 'thru' && isOrigin && !hears.get(up).some(h => h.kind === kind)) {
          return { text: tt(`${dev.name} hängt an der Thru-Buchse von ${U.dev.name}. Thru reicht nur weiter, was dort ankommt. Die eigenen Signale von ${U.dev.name} kommen aus dem Out.`, `${dev.name} is connected to the Thru port of ${U.dev.name}. Thru only passes on what comes in. ${U.dev.name}\'s own signals come out of its Out.`), tip: tt(`Kabel an ${U.dev.name} vom Thru in den Out umstecken.`, `On ${U.dev.name}, move the cable from Thru to Out.`) };
        }
        if (upPort.sw && U.it.s.portMode[upPort.id] !== 'thru' && !isOrigin) {
          return { text: tt(`Die Buchse „${upPort.label}“ am ${U.dev.name} steht auf Out und reicht nichts weiter.`, `The “${upPort.label}” port on ${U.dev.name} is set to Out and doesn\'t pass anything on.`), fix: { type: 'set', uid: up, key: 'portMode', port: upPort.id, value: 'thru', label: tt('Buchse auf Thru stellen', 'Switch the port to Thru') } };
        }
        if (upPort.dir === 'out' && !isOrigin) {
          if (U.dev.softThru && !U.it.s.softThru) return { text: tt(`${dev.name} hängt am Out von ${U.dev.name}. Der Out reicht erst weiter, wenn dort Soft-Thru an ist.`, `${dev.name} is connected to the Out of ${U.dev.name}. The Out only passes things on when Soft Thru is on.`), fix: { type: 'set', uid: up, key: 'softThru', value: true, label: tt(`Soft-Thru an ${U.dev.name} einschalten`, `Turn on Soft Thru on ${U.dev.name}`) } };
          if (U.dev.ports.some(p => p.dir === 'thru')) return { text: tt(`${dev.name} hängt am Out von ${U.dev.name}. Der Out sendet nur, was ${U.dev.name} selbst erzeugt.`, `${dev.name} is connected to the Out of ${U.dev.name}. The Out only sends what ${U.dev.name} itself generates.`), tip: tt(`Kabel in die Thru-Buchse von ${U.dev.name} umstecken.`, `Move the cable to the Thru port of ${U.dev.name}.`) };
          return { text: tt(`${U.dev.name} hat keinen Thru und kann ${what} nicht weiterreichen.`, `${U.dev.name} has no Thru and can\'t pass on ${what}.`), tip: tt('Lösung: eine Thru-Box oder einen MIDI-Hub einplanen.', 'Fix: add a Thru box or a MIDI hub.') };
        }
        const viaUsb = hears.get(up).filter(h => h.kind === kind).every(h => portOf(up, h.via).con === 'usb');
        if (upPort.dir === 'thru' && viaUsb) return { text: tt(`${U.dev.name} bekommt ${what} nur per USB. Die Thru-Buchse reicht aber nur weiter, was am DIN-In ankommt.`, `${U.dev.name} only gets ${what} via USB. But the Thru port only passes on what arrives at the DIN In.`) };
      }
      const ups = incoming.map(x => items.get(x.up).dev.name);
      return { text: tt(`Das Gerät davor (${[...new Set(ups)].join(', ')}) bekommt selbst keine ${kind === 'clock' ? 'Clock' : tt('Noten', 'notes')}. Prüf zuerst dort.`, `The device before it (${[...new Set(ups)].join(', ')}) doesn\'t get any ${kind === 'clock' ? 'clock' : 'notes'} itself. Check there first.`) };
    }

    // ---------- MIDI-Regeln ----------
    const seqDevices = state.items.filter(it => items.get(it.uid).dev.seq);
    if (!masters.length && seqDevices.length >= 2) {
      add('yellow', tt('Kein Master', 'No master'), tt(`Du hast ${seqDevices.length} Geräte mit eigenem Sequencer, aber keins ist Master. Sie laufen nicht synchron.`, `You have ${seqDevices.length} devices with their own sequencer, but none is the master. They won\'t run in sync.`), { uids: seqDevices.map(i => i.uid), tip: tt('Wähle oben einen Master oder nutz „Master testen“.', 'Pick a master at the top or use “Test master”.'), topic: 'clock' });
    }
    if (masters.length > 1) {
      add('red', tt('Mehrere Master', 'Several masters'), tt(`${masters.map(name).join(' und ')} sind alle als Master eingestellt. Es darf nur einen Taktgeber geben.`, `${masters.map(name).join(' and ')} are all set to master. There can only be one clock source.`), { uids: masters, topic: 'clock', tip: tt('Bei allen außer einem Gerät die Rolle auf Slave oder Frei stellen.', 'Set every device except one to Slave or Free.') });
    }
    for (const it of state.items) {
      const { dev } = items.get(it.uid);
      if (dev.router || dev.audioDev) continue;
      const r = role(it.uid);
      const from = clockFrom(it.uid);
      if (r === 'master' && from.length) {
        add('red', tt('Master bekommt fremde Clock', 'Master receives a foreign clock'), tt(`${dev.name} ist Master, bekommt aber zusätzlich Clock von ${from.map(name).join(', ')}. Wenn dort „Clock empfangen“ an ist, springt das Tempo.`, `${dev.name} is the master but also receives clock from ${from.map(name).join(', ')}. If “receive clock” is on there, the tempo will jump.`), { uids: [it.uid, ...from], topic: 'clock', tip: tt(`Am ${dev.name} „Clock empfangen“ ausschalten oder die andere Clock nicht dorthin leiten.`, `Turn off “receive clock” on ${dev.name} or don\'t route the other clock there.`) });
      } else if (r === 'slave' && from.length > 1) {
        add('red', tt('Clock von mehreren Seiten', 'Clock from several sources'), tt(`${dev.name} bekommt Clock von ${from.map(name).join(' und ')} gleichzeitig.`, `${dev.name} receives clock from ${from.map(name).join(' and ')} at the same time.`), { uids: [it.uid, ...from], topic: 'clock' });
      }
      if (r === 'slave' && masters.length && !from.length && (dev.seq || dev.notesOut)) {
        const e = explain(it.uid, 'clock');
        add('red', tt('Keine Clock', 'No clock'), tt(`${dev.name} soll dem Takt folgen (Slave), bekommt aber keine Clock und keinen Start/Stop. ${e.text}`, `${dev.name} should follow the tempo (slave) but gets no clock and no start/stop. ${e.text}`), { uids: [it.uid], fix: e.fix, tip: e.tip, topic: 'clock' });
      }
      if (r === 'free' && dev.seq && masters.length) {
        if (!dev.clock.recv) add('info', tt('Kein MIDI-Clock-Eingang', 'No MIDI clock input'), tt(`${dev.name} kann laut Datenbank keine MIDI-Clock empfangen. Es läuft im eigenen Tempo (oder über eine Sync-Buchse).`, `According to the database ${dev.name} can\'t receive MIDI clock. It runs at its own tempo (or via a sync jack).`), { uids: [it.uid] });
        else add('info', tt('Läuft frei', 'Running free'), tt(`${dev.name} ist auf „Frei“ gestellt und läuft im eigenen Tempo – nicht synchron zu ${masters.map(name).join(', ')}.`, `${dev.name} is set to “Free” and runs at its own tempo – not in sync with ${masters.map(name).join(', ')}.`), { uids: [it.uid], fix: { type: 'set', uid: it.uid, key: 'clock', value: 'slave', label: tt('Als Slave mitlaufen lassen', 'Let it follow as slave') } });
      }
      if (dev.rx && !dev.seq && !dev.keys) {
        const nh = notesHeard(it.uid);
        const chans = [...new Set(nh.flatMap(h => h.ch))].sort((a, b) => a - b);
        if (chans.includes(it.s.rxCh)) {
          const srcs = [...new Set(nh.filter(h => h.ch.includes(it.s.rxCh)).map(h => h.origin))];
          add('green', tt('Noten kommen an', 'Notes arrive'), tt(`${dev.name} spielt Noten von ${srcs.map(name).join(', ')} auf Kanal ${it.s.rxCh}.`, `${dev.name} plays notes from ${srcs.map(name).join(', ')} on channel ${it.s.rxCh}.`), { uids: [it.uid] });
        } else if (chans.length) {
          add('yellow', tt('Falscher Kanal', 'Wrong channel'), tt(`${dev.name} hört auf Kanal ${it.s.rxCh}, ankommen tun aber Kanal ${chans.join(', ')}.`, `${dev.name} listens on channel ${it.s.rxCh}, but notes arrive on channel ${chans.join(', ')}.`), { uids: [it.uid], fix: { type: 'set', uid: it.uid, key: 'rxCh', value: chans[0], label: tt(`Empfangskanal auf ${chans[0]} stellen`, `Set receive channel to ${chans[0]}`) }, topic: 'channel' });
        } else {
          const e = explain(it.uid, 'notes');
          add('yellow', tt('Keine Noten', 'No notes'), tt(`${dev.name} bekommt keine Noten und bleibt stumm. ${e.text}`, `${dev.name} gets no notes and stays silent. ${e.text}`), { uids: [it.uid], fix: e.fix, tip: e.tip, topic: 'channel' });
        }
      }
      const deep = hears.get(it.uid).find(h => h.hops >= 3);
      if (deep) add('yellow', tt('Lange Thru-Kette', 'Long Thru chain'), tt(`Zu ${dev.name} gehen die Signale durch ${deep.hops} Geräte hintereinander. Das Timing kann wackeln.`, `Signals to ${dev.name} pass through ${deep.hops} devices in a row. Timing may get sloppy.`), { uids: [it.uid], tip: tt('Stabiler: Thru-Box oder MIDI-Hub, damit jedes Gerät sein eigenes Kabel bekommt.', 'More stable: a Thru box or MIDI hub so every device gets its own cable.'), topic: 'thru' });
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
      add('yellow', tt('Gleicher Kanal', 'Same channel'), tt(`${[...set].map(name).join(' und ')} hören beide auf Kanal ${ch} von ${name(origin)} und spielen dieselben Noten. Gewollt (Layer)? Sonst einen Kanal ändern.`, `${[...set].map(name).join(' and ')} both listen on channel ${ch} from ${name(origin)} and play the same notes. Layer on purpose? Otherwise change a channel.`), { uids: [...set], topic: 'channel' });
    }

    const loopSeen = new Set();
    for (const l of loops) {
      if (loopSeen.has(l.origin)) continue;
      loopSeen.add(l.origin);
      const { it, dev } = items.get(l.origin);
      const extra = dev.keys && l.kind === 'notes' ? tt(' Bei Keyboards hilft oft: Local Control aus.', ' On keyboards, Local Control off often fixes it.') : '';
      add('red', tt('MIDI-Schleife', 'MIDI loop'), tt(`Was ${dev.name} sendet, kommt über ${l.path.length} Kabel wieder bei ihm an. Das gibt doppelte Noten, hängende Töne oder Tempo-Chaos.${extra}`, `What ${dev.name} sends comes back to it over ${l.path.length} cables. Expect doubled notes, hanging notes or tempo chaos.${extra}`), { uids: [l.origin], cables: l.path, fix: dev.keys ? { type: 'set', uid: it.uid, key: 'localOff', value: true, label: tt('Local Control aus', 'Local Control off') } : undefined, tip: tt('Sonst: Soft-Thru am Sequencer aus oder ein Kabel der Runde entfernen.', 'Otherwise: turn off Soft Thru on the sequencer or remove one cable of the loop.'), topic: 'loop' });
    }

    for (const s of masters) {
      const reached = state.items.filter(it => clockFrom(it.uid).includes(s) && !items.get(it.uid).dev.router && role(it.uid) === 'slave').map(it => it.uid);
      if (reached.length) add('green', tt('Clock kommt an', 'Clock arrives'), tt(`Takt und Start/Stop von ${name(s)} (Master) erreichen: ${reached.map(name).join(', ')}.`, `Tempo and start/stop from ${name(s)} (master) reach: ${reached.map(name).join(', ')}.`), { uids: [s, ...reached] });
    }

    const audio = analyzeAudio(state, items, audioCables, byPort, portOf, name, add);
    tips(state, items, midiCables, portOf, add, hears);

    for (const it of state.items) {
      const { dev } = items.get(it.uid);
      const connected = state.cables.some(c => c.from.uid === it.uid || c.to.uid === it.uid);
      if (!connected) add('info', tt('Nicht verkabelt', 'Not connected'), tt(`${name(it.uid)} hat noch kein Kabel.`, `${name(it.uid)} has no cable yet.`), { uids: [it.uid] });
      if (!dev.checked && !dev.audioDev) add('info', tt('Daten ungeprüft', 'Unverified data'), tt(`Die Anschlüsse von ${dev.name} sind noch nicht mit dem Handbuch abgeglichen.`, `The ports of ${dev.name} haven\'t been checked against the manual yet.`), { uids: [it.uid], quiet: true });
    }

    const res = { hears, audible: audio.audible, cableList: cableList(state, db, items), sheets: sheets(state, db, items, hears, role), masters };
    if (!opts.noCompare) {
      res.masterCompare = compareMasters(state, db);
      const cur = res.masterCompare.find(m => masters.length === 1 && m.uid === masters[0]);
      const best = res.masterCompare[0];
      if (best && cur && best.uid !== cur.uid && best.red < cur.red) {
        add('tip', tt('Besserer Master möglich', 'Better master available'), tt(`Mit ${best.name} als Master hättest du ${cur.red - best.red} Fehler weniger (${best.red} statt ${cur.red}).`, `With ${best.name} as master you\'d have ${cur.red - best.red} fewer errors (${best.red} instead of ${cur.red}).`), { uids: [best.uid], fix: { type: 'master', uid: best.uid, label: tt(`${best.name} als Master nehmen`, `Make ${best.name} the master`) }, topic: 'clock' });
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
        if (jack !== 'Y') add('yellow', tt('Nur ein Kanal', 'Only one channel'), tt(`${F} hat einen Stereo-Ausgang (3,5 mm). Mit einem normalen Kabel in einen Mono-Eingang kommt nur der linke Kanal an.`, `${F} has a stereo output (3.5 mm). With a plain cable into a mono input only the left channel arrives.`), { uids: [c.from.uid], cables: [c.id], fix: { type: 'cable', cable: c.id, key: 'jack', value: 'Y', label: tt('Y-Kabel nehmen', 'Use a Y cable') }, topic: 'audio' });
        else if (n === 1) add('tip', tt('Y-Kabel: zweites Ende frei', 'Y cable: second end free'), tt(`Das Y-Kabel von ${F} hat zwei Stecker (links und rechts). Leg den zweiten Stecker auf einen weiteren Eingang am ${T}, sonst hörst du nur links.`, `The Y cable from ${F} has two plugs (left and right). Put the second plug into another input on the ${T}, otherwise you only hear the left side.`), { uids: [c.from.uid], cables: [c.id], topic: 'audio' });
      } else if (pf.bal && pt.bal && jack === 'TS') {
        add('yellow', tt('Unsymmetrisch verkabelt', 'Unbalanced connection'), tt(`${F} → ${T}: Beide Seiten sind symmetrisch, das TS-Kabel macht die Verbindung aber unsymmetrisch. Geht, fängt auf langen Wegen aber Brummen und Rauschen ein.`, `${F} → ${T}: both sides are balanced, but the TS cable makes the connection unbalanced. Works, but picks up hum and noise over long runs.`), { uids: [c.from.uid, c.to.uid], cables: [c.id], fix: { type: 'cable', cable: c.id, key: 'jack', value: 'TRS', label: tt('TRS-Kabel (symmetrisch) nehmen', 'Use a TRS (balanced) cable') }, topic: 'balanced' });
      } else if (!pf.bal && jack === 'TRS') {
        add('info', tt('TRS am unsymmetrischen Ausgang', 'TRS on an unbalanced output'), tt(`${F} hat einen unsymmetrischen Ausgang. Das TRS-Kabel funktioniert, bringt hier aber keinen Vorteil.`, `${F} has an unbalanced output. The TRS cable works but brings no benefit here.`), { uids: [c.from.uid], cables: [c.id], topic: 'balanced' });
      }
      if ((pf.ch === 'L' || pf.ch === 'R') && pt.stereo && pt.ch !== pf.ch) {
        add('yellow', tt('Links und rechts vertauscht', 'Left and right swapped'), tt(`${F} ${pf.label} steckt im ${pt.ch === 'L' ? 'linken' : 'rechten'} Eingang von ${T}. Das Stereobild ist dadurch gespiegelt.`, `${F} ${pf.label} goes into the ${pt.ch === 'L' ? 'left' : 'right'} input of ${T}. The stereo image is mirrored.`), { uids: [c.from.uid, c.to.uid], cables: [c.id], topic: 'audio' });
      }
    }
    for (const it of state.items) {
      const { dev } = items.get(it.uid);
      const L = dev.ports.find(p => p.dir === 'aout' && p.ch === 'L'), R = dev.ports.find(p => p.dir === 'aout' && p.ch === 'R');
      if (!L || !R || dev.type === 'monitor') continue;
      const hasL = (byPort.get(it.uid + '|' + L.id) || []).length, hasR = (byPort.get(it.uid + '|' + R.id) || []).length;
      if (hasL && !hasR) add('tip', tt('Nur links verkabelt', 'Only left connected'), tt(`${dev.name} hat Stereo-Ausgänge, verkabelt ist nur links. Das ist dann Mono – für Effekte wie Stereo-Delay oder Chorus auch rechts anschließen.`, `${dev.name} has stereo outputs but only the left one is connected. That\'s mono – connect the right one too for stereo delay, chorus etc.`), { uids: [it.uid], topic: 'audio' });
      if (hasR && !hasL) add('yellow', tt('Nur rechts verkabelt', 'Only right connected'), tt(`Bei ${dev.name} ist nur der rechte Ausgang verkabelt. Viele Geräte geben mono nur über links (L/Mono) aus.`, `Only the right output of ${dev.name} is connected. Many devices only output mono on the left (L/Mono).`), { uids: [it.uid], topic: 'audio' });
      const cL = (byPort.get(it.uid + '|' + L.id) || [])[0], cR = (byPort.get(it.uid + '|' + R.id) || [])[0];
      if (cL && cR) {
        const pL = portOf(cL.to.uid, cL.to.port), pR = portOf(cR.to.uid, cR.to.port);
        if (cL.to.uid === cR.to.uid && pL.chan && pR.chan && !pL.stereo && !pR.stereo && Math.abs(pL.chan - pR.chan) !== 1) add('tip', tt('Stereo-Paar auseinander', 'Stereo pair split up'), tt(`${dev.name} L und R liegen auf Kanal ${pL.chan} und ${pR.chan}. Nebeneinander (und hart links/rechts gepannt) ist es übersichtlicher.`, `${dev.name} L and R are on channels ${pL.chan} and ${pR.chan}. Next to each other (panned hard left/right) is easier to read.`), { uids: [it.uid], topic: 'audio' });
        if (cL.to.uid === cR.to.uid && !pL.stereo && items.get(cL.to.uid).dev.ports.some(p => p.stereo && !(byPort.get(cL.to.uid + '|' + p.id) || []).length)) add('tip', tt('Stereo-Kanal frei', 'Stereo channel free'), tt(`${dev.name} belegt zwei Mono-Kanäle, obwohl am ${items.get(cL.to.uid).dev.name} noch ein Stereo-Kanal frei ist. Mono-Kanäle lieber für Mono-Geräte freihalten.`, `${dev.name} uses two mono channels although a stereo channel is still free on the ${items.get(cL.to.uid).dev.name}. Keep mono channels for mono devices.`), { uids: [it.uid], topic: 'audio' });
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
      if (silent.length) add('yellow', tt('Nicht zu hören', 'Can\'t be heard'), tt(`${silent.map(it => items.get(it.uid).dev.name).join(', ')} ${silent.length > 1 ? 'sind' : 'ist'} nicht mit Mixer/Interface${sinks.length ? ' und Lautsprechern' : ''} verbunden.`, `${silent.map(it => items.get(it.uid).dev.name).join(', ')} ${silent.length > 1 ? 'are' : 'is'} not connected to the mixer/interface${sinks.length ? ' and speakers' : ''}.`), { uids: silent.map(it => it.uid), topic: 'audio' });
      else if (soundMakers.length) add('green', tt('Alles zu hören', 'Everything can be heard'), tt(`Alle ${soundMakers.length} Klangerzeuger kommen am ${sinks.length ? 'Lautsprecher' : 'Mixer/Interface'} an.`, `All ${soundMakers.length} sound sources reach the ${sinks.length ? 'speakers' : 'mixer/interface'}.`), { uids: soundMakers.map(it => it.uid) });
      if (sinks.length) for (const b of busses) if (!(outEdges.get(b) || []).length) add('yellow', tt('Mixer ohne Ausgang', 'Mixer without output'), tt(`${name(b)} ist nicht mit den Lautsprechern verbunden.`, `${name(b)} isn\'t connected to the speakers.`), { uids: [b], topic: 'audio' });
    } else if (soundMakers.length >= 2) {
      add('tip', tt('Kein Mixer', 'No mixer'), tt(`Du hast ${soundMakers.length} Klangerzeuger, aber noch keinen Mixer und kein Audio-Interface. Ohne hörst du immer nur ein Gerät gleichzeitig.`, `You have ${soundMakers.length} sound sources but no mixer or audio interface yet. Without one you can only hear one device at a time.`), { uids: soundMakers.map(it => it.uid), topic: 'audio' });
    }
    return { audible };
  }

  // ---------- Tipps ----------
  function tips(state, items, midiCables, portOf, add, hears) {
    const players = state.items.filter(it => { const d = items.get(it.uid).dev; return !d.router && !d.audioDev; });
    const hasRouter = state.items.some(it => ['hub', 'thru'].includes(items.get(it.uid).dev.type));
    const chained = players.filter(it => hears.get(it.uid).some(h => h.hops >= 1));
    if (!hasRouter && players.length >= 4 && chained.length >= 2) {
      add('tip', tt('MIDI-Hub lohnt sich', 'A MIDI hub pays off'), tt(`${players.length} Geräte hängen hintereinander. Mit einer Thru-Box oder einem MIDI-Hub bekommt jedes Gerät sein eigenes Kabel – stabiler und leichter zu durchschauen.`, `${players.length} devices are chained in a row. With a Thru box or MIDI hub every device gets its own cable – more stable and easier to follow.`), { uids: chained.map(it => it.uid), topic: 'thru' });
    }
    for (const c of midiCables) {
      const pf = portOf(c.from.uid, c.from.port), pt = portOf(c.to.uid, c.to.port);
      const F = items.get(c.from.uid), T = items.get(c.to.uid);
      const a = portPos(F.it, F.dev, c.from.port), b = portPos(T.it, T.dev, c.to.port);
      if (Math.hypot(a.x - b.x, a.y - b.y) > 220) add('tip', tt('Langes Kabel', 'Long cable'), tt(`Zwischen ${F.dev.name} und ${T.dev.name} braucht es über 3 m Kabel. Rück die Geräte näher zusammen, dann reichen kürzere Kabel.`, `You need more than 3 m of cable between ${F.dev.name} and ${T.dev.name}. Move the devices closer and shorter cables will do.`), { uids: [c.from.uid, c.to.uid], cables: [c.id] });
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
      const size = p => p.con === 'j35' ? tt('3,5 mm', '3.5 mm') : tt('6,3 mm', '1/4"');
      const sizes = size(pf) === size(pt) ? size(pf) : `${size(pf)} → ${size(pt)}`;
      if (c.jack === 'Y') return { label: tt(`Y-Kabel ${size(pf)} Stereo → 2 × 6,3 mm Mono`, `Y cable ${size(pf)} stereo → 2 × 1/4" mono`), y: true };
      return { label: tt(`Klinkenkabel ${sizes}, ${c.jack === 'TRS' ? 'TRS (symmetrisch)' : 'TS (Mono, unsymmetrisch)'}`, `Jack cable ${sizes}, ${c.jack === 'TRS' ? 'TRS (balanced)' : 'TS (mono, unbalanced)'}`) };
    }
    if (pf.con === 'usb') return { label: tt('USB-Kabel (Stecker je nach Gerät: USB-A/-B/-C)', 'USB cable (plugs depend on the device: USB-A/-B/-C)') };
    if (pf.con === 'din' && pt.con === 'din') return { label: tt('MIDI-Kabel 5-pol DIN', 'MIDI cable 5-pin DIN') };
    if (pf.con === 'trs' && pt.con === 'trs') return { label: c.jack === 'TS' ? tt('3,5-mm-Klinkenkabel Mono (TS) – ungeeignet für MIDI', '3.5 mm mono jack cable (TS) – not suitable for MIDI') : tt('3,5-mm-Klinkenkabel Stereo (TRS)', '3.5 mm stereo jack cable (TRS)'), conv: !!c.conv };
    return { label: tt('MIDI-Kabel 5-pol DIN', 'MIDI cable 5-pin DIN'), adapter: c.adapter || 'A' };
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
    if (extra.A) list.push({ label: tt('Adapter 3,5-mm-TRS Typ A auf DIN-Buchse', 'Adapter 3.5 mm TRS Type A to DIN socket'), len: null, n: extra.A });
    if (extra.B) list.push({ label: tt('Adapter 3,5-mm-TRS Typ B auf DIN-Buchse', 'Adapter 3.5 mm TRS Type B to DIN socket'), len: null, n: extra.B });
    if (extra.conv) list.push({ label: tt('TRS-MIDI-Konverter Typ A ↔ Typ B', 'TRS MIDI converter Type A ↔ Type B'), len: null, n: extra.conv });
    return list;
  }

  // ---------- Einstellzettel ----------
  function sheets(state, db, items, hears, role) {
    const out = [];
    for (const it of state.items) {
      const { dev } = items.get(it.uid);
      const lines = [];
      const gen = tt('Global-/System-Menü › MIDI (Handbuch prüfen)', 'Global/System menu › MIDI (check the manual)');
      if (dev.audioDev) {
        for (const p of dev.ports.filter(p => p.dir === 'ain')) {
          const c = state.cables.find(c => c.to.uid === it.uid && c.to.port === p.id);
          if (c && items.get(c.from.uid)) lines.push({ k: p.label, v: items.get(c.from.uid).dev.name });
        }
        if (!lines.length) lines.push({ k: tt('Hinweis', 'Note'), v: tt('Noch nichts angeschlossen.', 'Nothing connected yet.') });
      } else if (dev.router) {
        if (dev.type === 'hub') {
          for (const p of dev.ports.filter(p => p.dir === 'in' || p.dir === 'host')) {
            const outs = it.s.matrix && it.s.matrix[p.id] ? it.s.matrix[p.id] : dev.ports.filter(q => q.id !== p.id && (q.dir === 'out' || q.dir === 'host')).map(q => q.id);
            const used = state.cables.some(c => (c.to.uid === it.uid && c.to.port === p.id) || (c.from.uid === it.uid && c.from.port === p.id));
            if (used) lines.push({ k: tt(`Routing ${p.label}`, `Routing ${p.label}`), v: outs.length ? '→ ' + outs.map(o => dev.ports.find(q => q.id === o).label).join(', ') : 'nirgendwohin' });
          }
        }
        lines.push({ k: tt('Hinweis', 'Note'), v: dev.type === 'hub' ? tt('Routing wird am Hub selbst bzw. in seiner Editor-Software eingestellt.', 'Routing is set on the hub itself or in its editor software.') : tt('Keine Einstellungen nötig.', 'No settings needed.') });
      } else {
        const r = role(it.uid);
        const getsClock = hears.get(it.uid).some(h => h.kind === 'clock');
        if (dev.clock.send || dev.clock.recv) lines.push({ k: tt('Rolle', 'Role'), v: r === 'master' ? tt('MASTER (Taktgeber)', 'MASTER (clock source)') : r === 'slave' ? tt('SLAVE (folgt dem Takt)', 'SLAVE (follows the tempo)') : tt('FREI (eigenes Tempo)', 'FREE (own tempo)') });
        if (dev.clock.send) lines.push({ k: tt('Clock senden', 'Send clock'), v: r === 'master' ? tt('AN', 'ON') : tt('AUS', 'OFF'), m: dev.menu.clock || gen });
        if (dev.clock.recv) lines.push({ k: tt('Clock + Start/Stop empfangen', 'Receive clock + start/stop'), v: r === 'slave' ? tt('AN (Sync: extern/MIDI)', 'ON (sync: external/MIDI)') : tt('AUS (intern)', 'OFF (internal)'), m: dev.menu.clock || gen });
        if (r === 'slave' && !getsClock && (dev.seq || dev.notesOut)) lines.push({ k: tt('Achtung', 'Warning'), v: tt('Bekommt im Plan noch keine Clock – siehe Prüfung.', 'Gets no clock in the plan yet – see Check.') });
        if (dev.rx) lines.push({ k: tt('Empfangskanal', 'Receive channel'), v: String(it.s.rxCh), m: dev.menu.ch || gen });
        if (dev.notesOut && it.s.txCh.length) lines.push({ k: tt('Sendet auf Kanal', 'Sends on channel'), v: it.s.txCh.join(', '), m: dev.menu.ch || gen });
        if (dev.softThru) lines.push({ k: tt('Soft-Thru', 'Soft Thru'), v: it.s.softThru ? tt('AN', 'ON') : tt('AUS', 'OFF'), m: dev.menu.thru || gen });
        for (const p of dev.ports.filter(p => p.sw)) lines.push({ k: tt(`Buchse ${p.label}`, `Port ${p.label}`), v: it.s.portMode[p.id] === 'thru' ? 'Thru' : 'Out', m: dev.menu.thru || tt('Schalter/Menü am Gerät', 'Switch/menu on the device') });
        if (dev.keys && it.s.localOff) lines.push({ k: 'Local Control', v: tt('AUS', 'OFF'), m: gen });
      }
      for (const q of dev.quirks) lines.push({ k: tt('Achtung', 'Warning'), v: q });
      out.push({ uid: it.uid, name: dev.name, maker: dev.maker, checked: dev.checked, lines });
    }
    return out;
  }

  // Kurze Erklärungen für den Einsteiger-Modus
  const glossary = () => ({
    clock: tt('MIDI-Clock ist der gemeinsame Takt. Ein Gerät gibt ihn vor (Master), die anderen folgen (Slave). Mit der Clock kommen auch Start und Stop. „Frei“ heißt: das Gerät ignoriert den Takt.', 'MIDI clock is the shared tempo. One device sets it (master), the others follow (slave). Start and stop come with the clock. “Free” means the device ignores the clock.'),
    channel: tt('MIDI hat 16 Kanäle – wie Funkkanäle. Ein Synth spielt nur die Noten auf dem Kanal, auf den er eingestellt ist.', 'MIDI has 16 channels – like radio channels. A synth only plays the notes on the channel it\'s set to.'),
    thru: tt('Thru gibt genau das weiter, was am In ankommt. Out sendet nur, was das Gerät selbst erzeugt. Soft-Thru heißt: der Out reicht den Eingang zusätzlich weiter.', 'Thru passes on exactly what arrives at the In. Out only sends what the device itself generates. Soft Thru means the Out also passes the input on.'),
    trs: tt('Viele kleine Geräte haben MIDI auf 3,5-mm-Klinke (TRS, 3 Kontakte). Es gibt zwei Normen, Typ A und Typ B – Adapter oder Kabel müssen dazu passen. Ein Mono-Kabel (TS) geht für MIDI nicht.', 'Many small devices have MIDI on a 3.5 mm jack (TRS, 3 contacts). There are two standards, Type A and Type B – adapters or cables have to match. A mono cable (TS) won\'t work for MIDI.'),
    usb: tt('Bei USB braucht eine Seite einen „Host“ (Computer, USB-Host-Hub oder Gerät mit Host-Buchse). Zwei normale USB-Geräte direkt verbunden reden nicht miteinander.', 'With USB one side needs to be a “host” (computer, USB host hub or a device with a host port). Two plain USB devices connected directly don\'t talk to each other.'),
    loop: tt('Eine MIDI-Schleife entsteht, wenn Signale im Kreis laufen und beim Absender wieder ankommen – dann doppeln sich Noten.', 'A MIDI loop happens when signals run in a circle and come back to the sender – then notes double up.'),
    audio: tt('Audio-Kabel bringen den Klang zum Mixer oder Interface. Stereo-Geräte brauchen zwei Kabel (L und R) oder ein Y-Kabel.', 'Audio cables bring the sound to the mixer or interface. Stereo devices need two cables (L and R) or a Y cable.'),
    balanced: tt('Symmetrisch (TRS/XLR) schützt das Signal vor Brummen. Das klappt nur, wenn Ausgang und Eingang beide symmetrisch sind – sonst reicht ein normales Mono-Kabel (TS).', 'Balanced (TRS/XLR) protects the signal from hum. That only works when output and input are both balanced – otherwise a plain mono cable (TS) is fine.')
  });

  const api = { analyze, canConnect, defaultSettings, defaultCable, portPos, describeCon, compareMasters, roleOf, canMaster, canSlave, isAudio, get ROLE_LABEL() { return roleLabel(); }, get GLOSSARY() { return glossary(); }, tt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.W1R3D_ENGINE = api;
})(typeof window !== 'undefined' ? window : globalThis);
