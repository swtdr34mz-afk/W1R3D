const assert = require('assert');
const db = require('../src/devices.js');
const E = require('../src/engine.js');

function mk(items) {
  const st = { items: [], cables: [] };
  for (const [uid, dev, x, y, s] of items) {
    const d = db.BY_ID[dev]; assert(d, 'fehlt: ' + dev);
    st.items.push({ uid, dev, x, y, s: { ...E.defaultSettings(d, st.items, db), ...(s || {}) } });
  }
  return st;
}
let n = 0;
const cab = (st, a, ap, b, bp, adapter) => st.cables.push({ id: 'c' + (++n), from: { uid: a, port: ap }, to: { uid: b, port: bp }, adapter });
const has = (r, title) => r.issues.some(i => i.title === title);

console.log('Geräte:', db.DEVICES.length, '| geprüft:', db.DEVICES.filter(d => d.checked).length);
assert.strictEqual(new Set(db.DEVICES.map(d => d.id)).size, db.DEVICES.length, 'doppelte IDs');

// 1) Digitakt -> Minilogue (Out->In), Minilogue Out -> Volca: Volca bekommt keine Clock (Minilogue hat kein Thru)
let st = mk([['dt', 'elektron-digitakt-ii', 0, 0], ['ml', 'korg-minilogue-xd', 30, 0], ['vb', 'korg-volca-bass', 90, 0]]);
cab(st, 'dt', 'o', 'ml', 'i'); cab(st, 'ml', 'o', 'vb', 'i');
let r = E.analyze(st, db);
assert.strictEqual(st.items[0].s.clock, 'master', 'Digitakt sollte Master sein');
assert(has(r, 'Keine Clock'), 'Volca ohne Clock erwartet');
console.log(' 1:', r.issues.filter(i => i.level === 'red').map(i => i.text)[0]);

// 2) über Thru vom Digitakt: Volca bekommt nichts, weil Thru nur Eingang weiterreicht
st = mk([['dt', 'elektron-digitakt-ii', 0, 0], ['vb', 'korg-volca-bass', 90, 0]]);
cab(st, 'dt', 't', 'vb', 'i');
r = E.analyze(st, db);
console.log(' 2:', r.issues.find(i => i.title === 'Keine Clock').text);

// 3) Hub verteilt korrekt -> grün
st = mk([['dt', 'elektron-digitakt-ii', 0, 0], ['hub', 'generisch-midi-hub-4-4', 30, 0], ['vb', 'korg-volca-bass', 60, 0], ['tr', 'roland-tr-8s', 90, 0]]);
cab(st, 'dt', 'o', 'hub', 'i1'); cab(st, 'hub', 'o1', 'vb', 'i'); cab(st, 'hub', 'o2', 'tr', 'i');
r = E.analyze(st, db);
assert(!r.issues.some(i => i.level === 'red'), JSON.stringify(r.issues.filter(i => i.level === 'red')));
assert(has(r, 'Clock kommt an'));
console.log(' 3:', r.issues.find(i => i.title === 'Clock kommt an').text);

// 4) Zwei Taktgeber
st.items.find(i => i.uid === 'tr').s.clock = 'master'; cab(st, 'tr', 'o', 'hub', 'i2');
r = E.analyze(st, db);
assert(has(r, 'Mehrere Master'));
console.log(' 4:', r.issues.filter(i => i.level === 'red').map(i => i.title).join(', '));

// 5) TRS-Adapter falsch + Fix
st = mk([['ct', 'arturia-microfreak', 0, 0], ['vb', 'korg-volca-bass', 40, 0]]);
cab(st, 'ct', 'ao', 'vb', 'i', 'B');
r = E.analyze(st, db);
assert(has(r, 'Falscher TRS-Adapter'));
st.cables[0].adapter = 'A'; r = E.analyze(st, db);
assert(!has(r, 'Falscher TRS-Adapter') && has(r, 'Clock kommt an'));
console.log(' 5: Adapter-Fix ok');

// 6) USB ohne Host
st = mk([['dt', 'elektron-digitakt-ii', 0, 0], ['tr', 'roland-tr-8s', 40, 0]]);
cab(st, 'dt', 'u', 'tr', 'u');
r = E.analyze(st, db); assert(has(r, 'USB ohne Host')); console.log(' 6: USB ohne Host erkannt');

// 7) USB-Host-Hub
st = mk([['dt', 'elektron-digitakt-ii', 0, 0], ['uh', 'generisch-usb-midi-host-hub-4-usb', 30, 0], ['tr', 'roland-tr-8s', 60, 0]]);
cab(st, 'dt', 'u', 'uh', 'h1'); cab(st, 'tr', 'u', 'uh', 'h2');
r = E.analyze(st, db); assert(has(r, 'Clock kommt an'), JSON.stringify(r.issues)); console.log(' 7: USB-Host-Hub ok');

// 8) Schleife: KeyStep Out -> Prophet In, Prophet Thru -> KeyStep In
st = mk([['ks', 'arturia-keystep', 0, 0], ['p6', 'sequential-prophet-6', 60, 0]]);
cab(st, 'ks', 'o', 'p6', 'i'); cab(st, 'p6', 't', 'ks', 'i');
r = E.analyze(st, db); assert(has(r, 'MIDI-Schleife')); console.log(' 8: Schleife erkannt');

// 9) Kanal: Synth-Modul auf Kanal 5, Sequencer sendet 1-4 -> falscher Kanal + Fix
st = mk([['bsp', 'arturia-beatstep-pro', 0, 0], ['md', 'behringer-model-d', 50, 0, { rxCh: 5 }]]);
cab(st, 'bsp', 'ao', 'md', 'i', 'A');
r = E.analyze(st, db); const f = r.issues.find(i => i.title === 'Falscher Kanal'); assert(f && f.fix.value === 1);
console.log(' 9:', f.text);

// 10) Soft-Thru-Fix am TR-8S
st = mk([['dt', 'elektron-digitakt-ii', 0, 0], ['tr', 'roland-tr-8s', 30, 0], ['vb', 'korg-volca-bass', 80, 0]]);
cab(st, 'dt', 'o', 'tr', 'i'); cab(st, 'tr', 'o', 'vb', 'i');
r = E.analyze(st, db); let k = r.issues.find(i => i.title === 'Keine Clock'); assert(k.fix && k.fix.key === 'softThru');
st.items[1].s.softThru = true; r = E.analyze(st, db); assert(!has(r, 'Keine Clock'));
console.log('10: Soft-Thru-Fix ok | Kabelliste:', JSON.stringify(r.cableList));

// 11) TS-Kabel für TRS-MIDI -> rot, TRS -> ok
st = mk([['mf', 'arturia-microfreak', 0, 0], ['vb', 'korg-volca-bass', 40, 0]]);
cab(st, 'mf', 'ao', 'vb', 'i', 'A'); st.cables[0].jack = 'TS';
r = E.analyze(st, db); assert(has(r, 'Mono-Klinkenkabel für MIDI'));
st.cables[0].jack = 'TRS'; r = E.analyze(st, db); assert(!has(r, 'Mono-Klinkenkabel für MIDI'));
console.log('11: TS/TRS bei MIDI ok');

// 12) TRS A an TRS B: ohne Konverter rot, mit Konverter ok
st = mk([['mf', 'arturia-microfreak', 0, 0], ['x', 'korg-volca-bass', 40, 0]]);
db.BY_ID['korg-volca-bass'].ports.unshift({ id: 'bi', dir: 'in', con: 'trs', trs: 'B', label: 'In' });
cab(st, 'mf', 'ao', 'x', 'bi'); st.cables[0].jack = 'TRS';
r = E.analyze(st, db); assert(has(r, 'TRS-Typ passt nicht'));
st.cables[0].conv = true; r = E.analyze(st, db); assert(!has(r, 'TRS-Typ passt nicht'));
db.BY_ID['korg-volca-bass'].ports.shift();
console.log('12: A↔B-Konverter ok');

// 13) Rollen: Slave ohne Clock rot, Frei nur Info; Master-Vergleich findet den besseren Master
st = mk([['ks', 'arturia-keystep', 0, 0], ['dt', 'elektron-digitakt-ii', 60, 0], ['vb', 'korg-volca-bass', 90, 0]]);
st.items[0].s.clock = 'master'; st.items[1].s.clock = 'slave';
cab(st, 'dt', 'o', 'vb', 'i'); cab(st, 'dt', 't', 'ks', 'i');
r = E.analyze(st, db);
assert(has(r, 'Keine Clock'));
const best = r.masterCompare[0];
assert.strictEqual(best.uid, 'dt', 'Digitakt wäre der bessere Master: ' + JSON.stringify(r.masterCompare));
assert(has(r, 'Besserer Master möglich'));
st.items[1].s.clock = 'free'; r = E.analyze(st, db); assert(has(r, 'Läuft frei'));
console.log('13: Rollen + Master-Vergleich ok ->', r.masterCompare.map(m => m.name + ':' + m.red).join(', '));

// 14) Audio: Digitakt symmetrisch mit TS -> gelb; volca Stereo-3,5 in Mono ohne Y -> gelb; nicht zu hören
st = mk([['dt', 'elektron-digitakt-ii', 0, 0], ['vb', 'korg-volca-bass', 30, 0], ['mx', 'generisch-mixer-4-kanale-4-mono', 60, 0], ['mon', 'generisch-studiomonitore-paar', 100, 0], ['md', 'behringer-model-d', 0, 40]]);
cab(st, 'dt', 'Lb', 'mx', 'c1'); st.cables.at(-1).jack = 'TS';
cab(st, 'dt', 'Rb', 'mx', 'c2'); st.cables.at(-1).jack = 'TRS';
cab(st, 'vb', 'S35', 'mx', 'c3'); st.cables.at(-1).jack = 'TS';
cab(st, 'mx', 'Lb', 'mon', 'xL'); st.cables.at(-1).jack = 'TRS';
cab(st, 'mx', 'Rb', 'mon', 'xR'); st.cables.at(-1).jack = 'TRS';
r = E.analyze(st, db);
assert(has(r, 'Unsymmetrisch verkabelt')); assert(has(r, 'Nur ein Kanal')); assert(has(r, 'Nicht zu hören'));
assert(r.audible.dt && r.audible.vb && !r.audible.md);
console.log('14: Audio-Prüfung ok | Kabelliste:', r.cableList.map(c => c.n + '× ' + c.label).join(' / '));

// 15) canConnect: Audio an MIDI verboten
const A = db.BY_ID['elektron-digitakt-ii'];
assert(!E.canConnect({ uid: 'a' }, A.ports.find(p => p.id === 'Lb'), { uid: 'b' }, A.ports.find(p => p.id === 'i')).ok);
console.log('15: Audio/MIDI getrennt ok');

console.log('Alle Tests grün.');

// 16) Einsteiger-Assistent: Digitakt + minilogue + volca bass + TR-8S + KeyStep -> fehlerfreies Setup
const W = require('../src/wizard.js');
const ids = ['elektron-digitakt-ii', 'korg-minilogue-xd-module', 'korg-volca-bass', 'roland-tr-8s', 'arturia-keystep'];
const out = W.buildSetup({ devices: ids, master: -1, roles: { 1: 'pads', 2: 'bass', 3: 'drums' }, player: 4, have: { hub: null, mixer: null, monitors: true, din: 2 } }, db, E);
r = E.analyze(out.state, db);
const reds = r.issues.filter(i => i.level === 'red');
assert(!reds.length, 'Assistent-Setup hat Fehler: ' + reds.map(i => i.title + ': ' + i.text).join(' | '));
console.log('16: Assistent ok | Master:', out.state.items.find(i => i.s.clock === 'master').dev, '| Vorschläge:', out.suggested.map(s => s.name).join(', '));
console.log('    Gelb:', r.issues.filter(i => i.level === 'yellow').map(i => i.title + ' – ' + i.text).join(' | ') || 'keine');
console.log('    Einkauf:', W.shopping(r.cableList, { din: 2 }).join(' / '));
console.log('    Notizen:', out.notes.join(' '));

// 17) Ohne Hub: zwei Geräte in Kette
const out2 = W.buildSetup({ devices: ['elektron-digitakt-ii', 'korg-volca-bass', 'korg-volca-beats'], master: 0, roles: { 1: 'bass', 2: 'drums' }, have: {} }, db, E);
r = E.analyze(out2.state, db);
assert(!r.issues.some(i => i.level === 'red'), r.issues.filter(i => i.level === 'red').map(i => i.text).join(' | '));
console.log('17: Assistent klein ok | Vorschläge:', out2.suggested.map(s => s.name + ' (' + s.why + ')').join(', '));
console.log('Assistent-Tests grün.');

// 18) Englisch: gleiche Prüfung, englische Texte, keine deutschen Reste
globalThis.W1R3D_LANG = 'en';
{
  const st = mk([['a', 'elektron-digitakt-ii', 0, 0, { clock: 'master' }], ['b', 'korg-volca-bass', 60, 0, { clock: 'slave' }]]);
  let r = E.analyze(st, db);
  assert(has(r, 'No clock'), r.issues.map(i => i.title).join(', '));
  const out = W.buildSetup({ devices: ['elektron-digitakt-ii', 'korg-volca-bass', 'korg-volca-beats', 'korg-minilogue-xd-module'], master: 0, roles: { 1: 'bass', 2: 'drums', 3: 'lead' }, have: {} }, db, E);
  r = E.analyze(out.state, db);
  const all = [...r.issues.flatMap(i => [i.title, i.text, i.tip || '', i.fix ? i.fix.label : '']), ...r.cableList.map(c => c.label), ...r.sheets.flatMap(s => s.lines.flatMap(l => [l.k, l.v])), ...out.notes, ...out.suggested.map(s => s.name + ' ' + s.why), ...Object.values(E.GLOSSARY), ...W.ROLES.map(x => x[1]), ...db.DEVICES.map(d => d.name + d.typeLabel + d.quirks.join(''))].join('\n');
  const bad = all.split('\n').filter(l => /[äöüß]|\b(und|nicht|kein|Kabel|Kanal|Gerät|Geräte)\b/.test(l));
  assert(!bad.length, 'Deutsche Reste: ' + bad.slice(0, 5).join(' | '));
  console.log('18: Englisch ok |', out.notes[0]);
}
globalThis.W1R3D_LANG = 'de';
