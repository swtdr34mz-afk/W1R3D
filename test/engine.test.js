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
assert(st.items[0].s.clockSend, 'Digitakt sollte Master sein');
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
st.items.find(i => i.uid === 'tr').s.clockSend = true; cab(st, 'tr', 'o', 'hub', 'i2');
r = E.analyze(st, db);
assert(has(r, 'Zwei Taktgeber') || has(r, 'Clock von mehreren Seiten'));
console.log(' 4:', r.issues.filter(i => i.level === 'red').map(i => i.title).join(', '));

// 5) TRS-Adapter falsch + Fix
st = mk([['ct', 'novation-circuit-tracks', 0, 0], ['vb', 'korg-volca-bass', 40, 0]]);
cab(st, 'ct', 'aot', 'vb', 'i', 'B');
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
cab(st, 'bsp', 'o', 'md', 'i');
r = E.analyze(st, db); const f = r.issues.find(i => i.title === 'Falscher Kanal'); assert(f && f.fix.value === 1);
console.log(' 9:', f.text);

// 10) Soft-Thru-Fix am TR-8S
st = mk([['dt', 'elektron-digitakt-ii', 0, 0], ['tr', 'roland-tr-8s', 30, 0], ['vb', 'korg-volca-bass', 80, 0]]);
cab(st, 'dt', 'o', 'tr', 'i'); cab(st, 'tr', 'o', 'vb', 'i');
r = E.analyze(st, db); let k = r.issues.find(i => i.title === 'Keine Clock'); assert(k.fix && k.fix.key === 'softThru');
st.items[1].s.softThru = true; r = E.analyze(st, db); assert(!has(r, 'Keine Clock'));
console.log('10: Soft-Thru-Fix ok | Kabelliste:', JSON.stringify(r.cableList));

console.log('Alle Tests grün.');
