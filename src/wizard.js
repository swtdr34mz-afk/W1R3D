/* W1R3D – Einsteiger-Assistent
 * Baut aus ein paar einfachen Antworten ein fertiges, verkabeltes Setup:
 * Master/Slave, Kanäle je Rolle (Drums, Bass …), MIDI-Verteilung, Audio zum Mixer, Aufstellung.
 * Reine Logik – läuft auch in Node (Tests).
 */
(function (root) {
  const tt = (de, en) => (root.W1R3D_LANG === 'en' ? en : de);
  const roles = () => [
    ['drums', 'Drums', 10], ['bass', 'Bass', 1], ['lead', tt('Lead/Melodie', 'Lead/melody'), 2], ['pads', tt('Flächen', 'Pads'), 3],
    ['chords', tt('Akkorde', 'Chords'), 4], ['fx', tt('Effekte/Sounds', 'FX/sounds'), 5], ['none', tt('egal', 'any'), 0]
  ];
  const ROLE_CH = Object.fromEntries(roles().map(r => [r[0], r[2]]));

  /** Gerät, das sich als Master am besten eignet */
  function suggestMaster(devs) {
    const score = d => !d.clock.send ? -1 : ({ seq: 50, groove: 40, drum: 30, ctrl: 20 }[d.type] || 10) + d.ports.filter(p => p.dir === 'out').length * 3 + (d.seq ? 5 : 0);
    let best = -1, bi = -1;
    devs.forEach((d, i) => { const s = score(d); if (s > best) { best = s; bi = i; } });
    return best >= 0 ? bi : -1;
  }

  const midiIn = d => d.ports.find(p => p.dir === 'in');
  const midiOut = d => d.ports.find(p => p.dir === 'out' && !p.sw) || d.ports.find(p => p.dir === 'out');
  const thruPort = d => d.ports.find(p => p.dir === 'thru') || d.ports.find(p => p.sw);
  const audioOuts = d => d.ports.filter(p => p.dir === 'aout');

  function buildSetup(ans, db, E) {
    const notes = [], suggested = [];
    const devs = ans.devices.map(id => db.BY_ID[id]).filter(Boolean);
    const items = devs.map((d, i) => ({ uid: 'g' + (i + 1), dev: d.id, x: 0, y: 0, s: null }));
    let n = items.length;
    const addItem = (id, why) => {
      const d = db.BY_ID[id];
      const it = { uid: 'g' + (++n), dev: id, x: 0, y: 0, s: null };
      items.push(it); devs.push(d);
      if (why) { suggested.push({ name: d.name, why }); it.suggested = true; }
      return it;
    };
    const cables = [];
    let kn = 0;
    const used = new Set();
    const connect = (a, pa, b, pb, extra) => {
      const da = db.BY_ID[a.dev], db_ = db.BY_ID[b.dev];
      const PA = da.ports.find(p => p.id === pa), PB = db_.ports.find(p => p.id === pb);
      if (!PA || !PB || used.has(a.uid + '|' + pa) && PA.ch !== 'ST' || used.has(b.uid + '|' + pb)) return false;
      const c = { id: 'k' + (++kn), from: { uid: a.uid, port: pa }, to: { uid: b.uid, port: pb }, ...E.defaultCable(PA, PB), ...(extra || {}) };
      if (PA.con === 'trs' && PB.con === 'trs' && PA.trs !== PB.trs) c.conv = true;
      cables.push(c); used.add(a.uid + '|' + pa); used.add(b.uid + '|' + pb);
      return true;
    };

    // ---------- Rollen & Master ----------
    let mi = ans.master != null && ans.master >= 0 ? ans.master : suggestMaster(devs);
    if (mi >= 0 && !devs[mi].clock.send) mi = suggestMaster(devs);
    items.forEach((it, i) => {
      const d = devs[i];
      it.s = E.defaultSettings(d, [], db);
      it.s.clock = i === mi ? 'master' : (d.clock.recv ? 'slave' : 'free');
      it.s.txCh = [];
    });
    if (mi < 0) notes.push(tt('Keins deiner Geräte kann MIDI-Clock senden – die Geräte laufen jeweils im eigenen Tempo.', 'None of your devices can send MIDI clock – each one runs at its own tempo.'));
    else notes.push(tt(`${devs[mi].name} ist dein Master: Dort drückst du auf Start, alle anderen laufen mit.`, `${devs[mi].name} is your master: press Start there and everything else follows.`));

    // Kanäle nach Rolle
    const taken = new Set();
    const roleOf = i => (ans.roles && ans.roles[i]) || 'none';
    items.forEach((it, i) => {
      const d = devs[i];
      if (!d.rx) return;
      let ch = ROLE_CH[roleOf(i)] || 0;
      if (!ch || taken.has(ch)) { ch = d.type === 'drum' && !taken.has(10) ? 10 : [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16].find(c => !taken.has(c)) || 16; }
      taken.add(ch); it.s.rxCh = ch;
    });
    // Wer spielt die Noten für Synths ohne eigenen Sequencer?
    // Noten brauchen: Synths ohne eigenen Sequencer – und alle mit zugewiesener Rolle (außer Drums mit eigenem Sequencer)
    const needsNotes = items.filter((it, i) => devs[i].rx && !devs[i].audioDev && (!devs[i].seq || (roleOf(i) !== 'none' && !(roleOf(i) === 'drums' && devs[i].seq))));
    let pi = ans.player != null && ans.player >= 0 ? ans.player : (mi >= 0 && devs[mi].notesOut ? mi : devs.findIndex(d => d.notesOut));
    if (pi >= 0 && !devs[pi].notesOut) pi = -1;
    if (needsNotes.length && pi >= 0) {
      items[pi].s.txCh = [...new Set(needsNotes.filter(it => it !== items[pi]).map(it => it.s.rxCh))].sort((a, b) => a - b);
      { const lst = needsNotes.filter(it => it !== items[pi]).map(it => `${db.BY_ID[it.dev].name} (${tt('Kanal', 'channel')} ${it.s.rxCh})`).join(', '); notes.push(tt(`${devs[pi].name} spielt die Noten für ${lst}.`, `${devs[pi].name} plays the notes for ${lst}.`)); }
    } else if (needsNotes.length) notes.push(tt('Kein Gerät kann Noten senden – die Synths ohne eigenen Sequencer spielst du direkt.', 'No device can send notes – play the synths without a sequencer directly.'));

    // ---------- MIDI verteilen ----------
    const master = mi >= 0 ? items[mi] : null;
    const player = pi >= 0 ? items[pi] : null;
    const receivers = items.filter((it, i) => it !== master && midiIn(devs[i]) && !devs[i].audioDev && !devs[i].router &&
      (it.s.clock === 'slave' || (devs[i].rx && !devs[i].seq && player && player !== it)));
    const usbOnly = items.filter((it, i) => it !== master && !midiIn(devs[i]) && devs[i].ports.some(p => p.dir === 'usb') && !devs[i].audioDev && !devs[i].router);
    let hub = null;
    const ownHub = ans.have && ans.have.hub && db.BY_ID[ans.have.hub];
    const canPass = it => { const d = db.BY_ID[it.dev]; return !!thruPort(d) || (d.softThru && !!midiOut(d)); };
    const deadEnds = receivers.filter(r => !canPass(r)).length;
    const needHub = receivers.length >= 3 || (player && master && player !== master) || deadEnds > 1;
    if (ownHub) hub = addItem(ans.have.hub);
    else if (needHub && master) { hub = addItem('generisch-midi-hub-4-4', receivers.length >= 3 ? tt(`Für ${receivers.length} Geräte braucht jedes sein eigenes MIDI-Kabel.`, `With ${receivers.length} devices each one needs its own MIDI cable.`) : deadEnds > 1 ? tt('Mehrere Geräte haben keinen MIDI-Thru und können nicht hintereinander hängen.', 'Several devices have no MIDI Thru and can\'t be daisy-chained.') : tt('Damit Takt vom Master und Noten vom Keyboard zusammenkommen.', 'So clock from the master and notes from the keyboard can merge.')); }
    if (hub) { hub.s = E.defaultSettings(db.BY_ID[hub.dev], [], db); }

    if (master) {
      const md = db.BY_ID[master.dev];
      const mOut = midiOut(md);
      if (!mOut) notes.push(tt(`${md.name} hat keinen MIDI-Out – Takt per USB reicht nur an Geräte mit USB-Host.`, `${md.name} has no MIDI Out – clock via USB only reaches devices with a USB host.`));
      if (hub) {
        const hd = db.BY_ID[hub.dev];
        const hubIns = hd.ports.filter(p => p.dir === 'in'), hubOuts = hd.ports.filter(p => p.dir === 'out' || p.dir === 'thru');
        if (mOut) connect(master, mOut.id, hub, hubIns[0].id);
        let oi = 0;
        const placed = [];
        for (const r of receivers) {
          if (oi >= hubOuts.length) break;
          if (connect(hub, hubOuts[oi].id, r, midiIn(db.BY_ID[r.dev]).id)) { placed.push({ r, out: hubOuts[oi].id }); oi++; }
        }
        // Restliche Geräte über Thru hinter die letzten hängen
        const rest = receivers.filter(r => !placed.some(p => p.r === r));
        let tail = placed.length ? placed[placed.length - 1].r : null;
        for (const r of rest) {
          const tp = tail && thruPort(db.BY_ID[tail.dev]);
          if (tp && connect(tail, tp.id, r, midiIn(db.BY_ID[r.dev]).id)) { if (tp.sw) tail.s.portMode[tp.id] = 'thru'; tail = r; }
          else notes.push(tt(`${db.BY_ID[r.dev].name} passt nicht mehr an den Hub – größerer Hub oder Thru-Box nötig.`, `${db.BY_ID[r.dev].name} doesn\'t fit on the hub any more – you need a bigger hub or a Thru box.`));
        }
        if (player && player !== master) {
          const pOut = midiOut(db.BY_ID[player.dev]);
          const playerSlot = placed.find(p => p.r === player);
          if (pOut && hubIns[1] && connect(player, pOut.id, hub, hubIns[1].id)) {
            // Noten vom Keyboard nicht zurück zum Keyboard schicken (sonst Schleife)
            if (playerSlot) {
              hub.s.matrix = {};
              for (const p of hd.ports.filter(p => p.dir === 'in' || p.dir === 'host')) hub.s.matrix[p.id] = hd.ports.filter(q => q.id !== p.id && (q.dir === 'out' || q.dir === 'host')).map(q => q.id);
              hub.s.matrix[hubIns[1].id] = hub.s.matrix[hubIns[1].id].filter(o => o !== playerSlot.out);
            }
          }
        }
      } else if (mOut) {
        // Kette: Master → Gerät 1 → (Thru) → Gerät 2 …
        const sorted = receivers.slice().sort((a, b) => !!thruPort(db.BY_ID[b.dev]) - !!thruPort(db.BY_ID[a.dev]));
        let prev = master, prevPort = mOut.id;
        for (const r of sorted) {
          if (!prev || !connect(prev, prevPort, r, midiIn(db.BY_ID[r.dev]).id)) { notes.push(tt(`${db.BY_ID[r.dev].name} bekommt keine Verbindung – dafür fehlt ein Thru. Ein MIDI-Hub löst das.`, `${db.BY_ID[r.dev].name} can\'t be connected – a Thru is missing. A MIDI hub solves that.`)); continue; }
          const rd = db.BY_ID[r.dev], tp = thruPort(rd);
          if (tp) { if (tp.sw) r.s.portMode[tp.id] = 'thru'; prev = r; prevPort = tp.id; }
          else if (rd.softThru && midiOut(rd)) { r.s.softThru = true; prev = r; prevPort = midiOut(rd).id; }
          else { prev = null; }
        }
      }
      // Geräte nur mit USB-MIDI am USB-Host des Masters
      const host = md.ports.find(p => p.dir === 'host');
      for (const u of usbOnly) {
        if (host && connect(u, db.BY_ID[u.dev].ports.find(p => p.dir === 'usb').id, master, host.id)) continue;
        notes.push(tt(`${db.BY_ID[u.dev].name} hat nur USB-MIDI – dafür brauchst du einen USB-Host (z. B. USB-MIDI-Host-Hub).`, `${db.BY_ID[u.dev].name} only has USB MIDI – you need a USB host for it (e.g. a USB MIDI host hub).`));
      }
    }

    // ---------- Audio ----------
    const makers = items.filter((it, i) => audioOuts(devs[i]).length && !devs[i].audioDev);
    let mixer = null;
    if (ans.have && ans.have.mixer && db.BY_ID[ans.have.mixer]) mixer = addItem(ans.have.mixer);
    else if (makers.length >= 2) {
      const stereo = makers.filter(it => audioOuts(db.BY_ID[it.dev]).some(p => p.ch !== 'M')).length;
      const mono = makers.length - stereo;
      const pick = ['generisch-mixer-4-kanale-4-mono', 'generisch-mixer-6-kanale-2-mono-2-stereo', 'generisch-mixer-10-kanale-2-mono-4-stereo', 'generisch-mixer-12-kanale-4-mono-4-stereo', 'generisch-mixer-16-kanale-8-mono-4-stereo']
        .map(id => db.BY_ID[id]).find(d => {
          const m = d.ports.filter(p => p.dir === 'ain' && !p.stereo).length, s = d.ports.filter(p => p.stereo).length / 2;
          return s >= stereo ? m + (s - stereo) >= mono : m - 2 * (stereo - s) >= mono;
        }) || db.BY_ID['generisch-mixer-16-kanale-8-mono-4-stereo'];
      mixer = addItem(pick.id, tt(`Damit du alle ${makers.length} Klangerzeuger gleichzeitig hörst.`, `So you can hear all ${makers.length} sound sources at once.`));
    }
    if (mixer) {
      mixer.s = E.defaultSettings(db.BY_ID[mixer.dev], [], db);
      const xd = db.BY_ID[mixer.dev];
      const freeMono = xd.ports.filter(p => p.dir === 'ain' && !p.stereo);
      const freeSt = [];
      for (const p of xd.ports.filter(p => p.stereo && p.ch === 'L')) freeSt.push([p, xd.ports.find(q => q.chan === p.chan && q.ch === 'R')]);
      const order = makers.slice().sort((a, b) => audioOuts(db.BY_ID[b.dev]).length - audioOuts(db.BY_ID[a.dev]).length);
      for (const m of order) {
        const outs = audioOuts(db.BY_ID[m.dev]);
        const L = outs.find(p => p.ch === 'L'), R = outs.find(p => p.ch === 'R'), ST = outs.find(p => p.ch === 'ST'), M = outs.find(p => p.ch === 'M');
        if ((L && R) || ST) {
          let slot = freeSt.shift();
          if (!slot && freeMono.length >= 2) slot = [freeMono.shift(), freeMono.shift()];
          if (!slot) { notes.push(tt(`Für ${db.BY_ID[m.dev].name} ist am Mixer kein Kanal mehr frei.`, `No mixer channel left for ${db.BY_ID[m.dev].name}.`)); continue; }
          if (ST) { connect(m, ST.id, mixer, slot[0].id, { jack: 'Y' }); used.delete(m.uid + '|' + ST.id); connect(m, ST.id, mixer, slot[1].id, { jack: 'Y' }); }
          else { connect(m, L.id, mixer, slot[0].id); connect(m, R.id, mixer, slot[1].id); }
        } else if (M) {
          const slot = freeMono.shift() || (freeSt.length ? freeSt.shift()[0] : null);
          if (!slot) { notes.push(tt(`Für ${db.BY_ID[m.dev].name} ist am Mixer kein Kanal mehr frei.`, `No mixer channel left for ${db.BY_ID[m.dev].name}.`)); continue; }
          connect(m, M.id, mixer, slot.id);
        }
      }
      if (ans.have && ans.have.monitors) {
        const mon = addItem('generisch-studiomonitore-paar');
        mon.s = E.defaultSettings(db.BY_ID[mon.dev], [], db);
        const mo = audioOuts(xd);
        connect(mixer, mo.find(p => p.ch === 'L').id, mon, 'xL');
        connect(mixer, mo.find(p => p.ch === 'R').id, mon, 'xR');
      } else notes.push(tt(`Kopfhörer oder Boxen kommen an den ${xd.name}.`, `Headphones or speakers go into the ${xd.name}.`));
    }

    // ---------- Aufstellung: hinten Verteiler/Mixer, Mitte Desktop-Geräte, vorne Keyboards + Master ----------
    const rows = [[], [], []];
    items.forEach(it => {
      const d = db.BY_ID[it.dev];
      if (d.audioDev || d.router) rows[0].push(it);
      else if (d.keys || it === master) rows[2].push(it);
      else rows[1].push(it);
    });
    const gap = 6;
    let y = 8, maxW = 0;
    for (const row of rows) {
      if (!row.length) continue;
      let x = 6, h = 0;
      for (const it of row) { const d = db.BY_ID[it.dev]; it.x = x; it.y = y; x += d.w + gap; h = Math.max(h, d.d); }
      maxW = Math.max(maxW, x);
      y += h + 14;
    }
    const table = { w: Math.max(120, Math.ceil(maxW / 10) * 10), d: Math.max(60, Math.ceil((y - 6) / 10) * 10) };

    const state = { name: tt('Mein Setup (Assistent)', 'My setup (wizard)'), table, items: items.map(({ suggested, ...it }) => it), cables, dims: {} };
    state.suggested = items.filter(it => it.suggested).map(it => it.uid);
    return { state, notes, suggested };
  }

  /** Was fehlt noch? Vergleicht die benötigten Kabel mit dem, was der Nutzer hat. */
  function shopping(cableList, have) {
    have = have || {};
    const need = { din: 0, trs: 0, usb: 0 };
    for (const c of cableList) {
      if (/^MIDI-Kabel 5-pol DIN|^MIDI cable 5-pin DIN/.test(c.label)) need.din += c.n;
      else if (/^3,5-mm-Klinkenkabel Stereo|^3.5 mm stereo jack cable/.test(c.label)) need.trs += c.n;
      else if (/^USB-Kabel|^USB cable/.test(c.label)) need.usb += c.n;
    }
    const out = [];
    if (need.din > (have.din || 0)) out.push(`${need.din - (have.din || 0)} × ${tt('MIDI-Kabel 5-pol DIN', 'MIDI cable 5-pin DIN')}`);
    if (need.trs > (have.trs || 0)) out.push(`${need.trs - (have.trs || 0)} × ${tt('3,5-mm-Klinkenkabel Stereo (TRS)', '3.5 mm stereo jack cable (TRS)')}`);
    if (need.usb > (have.usb || 0)) out.push(`${need.usb - (have.usb || 0)} × ${tt('USB-Kabel', 'USB cable')}`);
    for (const c of cableList) if (/^Adapter|^TRS-MIDI-Konverter|^TRS MIDI converter|^Y-Kabel|^Y cable|^Klinkenkabel|^Jack cable/.test(c.label)) out.push(`${c.n} × ${c.label}${c.len ? ` (${c.len >= 100 ? String(c.len / 100).replace('.', root.W1R3D_LANG === 'en' ? '.' : ',') + ' m' : c.len + ' cm'})` : ''}`);
    return out;
  }

  const api = { get ROLES() { return roles(); }, get ROLE_NAME() { return Object.fromEntries(roles().map(r => [r[0], r[1]])); }, suggestMaster, buildSetup, shopping };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.W1R3D_WIZARD = api;
})(typeof window !== 'undefined' ? window : globalThis);
