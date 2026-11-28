/* W1R3D – Geräte-Datenbank
 *
 * Jede Zeile: [Hersteller, Name, Typ, Breite cm, Tiefe cm, Anschlüsse, Farbe, Optionen]
 *
 * Anschluss-Kürzel (durch Leerzeichen getrennt, "*n" = Anzahl):
 *   i   MIDI In (DIN)          o   MIDI Out (DIN)        t   MIDI Thru (DIN)
 *   ot  Out/Thru umschaltbar (DIN)
 *   ai ao at aot   dasselbe als 3,5-mm-TRS Typ A
 *   bi bo bt bot   dasselbe als 3,5-mm-TRS Typ B
 *   u   USB (Gerät, braucht einen USB-Host)
 *   h   USB-Host-Buchse (hier kann ein USB-MIDI-Gerät rein)
 *
 * Audio (Option au, sonst Standard je Typ):
 *   L R   Ausgang links/rechts, 6,3 mm unsymmetrisch     Lb Rb  dasselbe symmetrisch
 *   M     Mono-Ausgang 6,3 mm unsymm.   Mb  symmetrisch   M35  Mono 3,5 mm
 *   S35   Stereo-Ausgang 3,5 mm (ein Stecker für links + rechts)
 *   mi    Mono-Kanal-Eingang (6,3 mm, symmetrisch)        si  Stereo-Kanal (L + R)
 *   xi    Monitor-Eingang (symmetrisch, XLR/Klinke)
 *
 * Typen: synth (Desktop/Modul), keys (Keyboard-Synth), drum, groove (Groovebox/Sampler),
 *        seq (Sequencer), ctrl (Controller ohne Klang), hub, thru, merge, usbhub,
 *        mixer, interface (Audio-Interface), monitor (Lautsprecher)
 *
 * Optionen: c  Clock ('sr' senden+empfangen, 'r' nur empfangen, 's' nur senden, '-' keine)
 *           th 'soft' = Soft-Thru einstellbar (Out kann Eingang weiterleiten)
 *           seq true = eigener Sequencer/Arp (braucht Clock, um synchron zu laufen)
 *           nt true = sendet Noten   rx true = spielt empfangene Noten   ch = Standard-Empfangskanal
 *           tr = Anzahl Sende-Spuren   k = Tasten   q = Eigenheiten   ok = Anschlüsse geprüft
 *           md = Maße mit Herstellerangabe abgeglichen
 *           mc/mk/mt = Menüpfade für Kanal / Clock / Thru
 *
 * Maße sind ungefähre Werte. Alles ohne ok:1 ist noch nicht mit dem Handbuch abgeglichen.
 */
(function (root) {
  const ELEKTRON = {
    c: 'sr', mc: 'SETTINGS › MIDI CONFIG › CHANNELS', mk: 'SETTINGS › MIDI CONFIG › SYNC',
    mt: 'SETTINGS › MIDI CONFIG › PORT CONFIG', ok: 1
  };
  const VOLCA = { c: 'r', seq: true, rx: true, q: ['Nur MIDI In – muss am Ende einer Kette stehen.', 'MIDI-Kanal wird beim Einschalten eingestellt (siehe Handbuch).'], ok: 1 };
  const BOUTIQUE = { c: 'sr', seq: true };

  const RAW = [
    // ---------- Elektron ----------
    ['Elektron', 'Digitakt II', 'groove', 21.5, 17.6, 'i o t u', '#3b3c40', { ...ELEKTRON, tr: 16, md: 1, au: 'Lb Rb' }],
    ['Elektron', 'Digitakt', 'groove', 21.5, 17.6, 'i o t u', '#2f3034', { ...ELEKTRON, tr: 8, md: 1, au: 'Lb Rb' }],
    ['Elektron', 'Digitone II', 'groove', 21.5, 17.6, 'i o t u', '#34363c', { ...ELEKTRON, tr: 16, md: 1, au: 'Lb Rb' }],
    ['Elektron', 'Digitone', 'groove', 21.5, 17.6, 'i o t u', '#2c2e33', { ...ELEKTRON, tr: 8, md: 1, au: 'Lb Rb' }],
    ['Elektron', 'Syntakt', 'groove', 21.5, 17.6, 'i o t u', '#3a3a3a', { ...ELEKTRON, tr: 12, md: 1, au: 'Lb Rb' }],
    ['Elektron', 'Analog Four MKII', 'groove', 38.5, 22.5, 'i o t u', '#2a2b2e', { ...ELEKTRON, tr: 4, au: 'Lb Rb' }],
    ['Elektron', 'Analog Rytm MKII', 'groove', 38.5, 22.5, 'i o t u', '#2a2b2e', { ...ELEKTRON, tr: 1, md: 1, au: 'Lb Rb' }],
    ['Elektron', 'Octatrack MKII', 'groove', 38.5, 22.5, 'i o t u', '#25262a', { ...ELEKTRON, tr: 8, au: 'Lb Rb' }],
    ['Elektron', 'Tonverk', 'groove', 34, 18, 'i o t u', '#3d3e42', { ...ELEKTRON, tr: 8, ok: 0, au: 'Lb Rb' }],
    ['Elektron', 'Model:Samples', 'groove', 26, 18, 'ai ao u', '#d8d8d4', { c: 'sr', tr: 6 }],
    ['Elektron', 'Model:Cycles', 'groove', 26, 18, 'ai ao u', '#d8d8d4', { c: 'sr', tr: 6 }],

    // ---------- Korg ----------
    ['Korg', 'minilogue xd', 'keys', 50, 30, 'i o u', '#2b2b2d', { k: 37, mc: 'GLOBAL EDIT › MIDI Ch', mk: 'GLOBAL EDIT › Clock Source', q: ['Kein MIDI Thru – leitet nichts weiter.'], ok: 1 }],
    ['Korg', 'minilogue xd module', 'synth', 50, 17.9, 'i o u', '#2b2b2d', { seq: true, ok: 1, md: 1 }],
    ['Korg', 'monologue', 'keys', 35, 27, 'i o u', '#3a3a40', { k: 25, seq: true, au: 'M' }],
    ['Korg', 'prologue 8', 'keys', 79, 34, 'i o u', '#3b3b3e', { k: 49 }],
    ['Korg', 'prologue 16', 'keys', 97, 34, 'i o u', '#3b3b3e', { k: 61 }],
    ['Korg', 'opsix mkII', 'keys', 57, 34, 'i o u', '#2c2c30', { k: 37, seq: true }],
    ['Korg', 'opsix module', 'synth', 40, 25, 'i o u', '#2c2c30', { seq: true }],
    ['Korg', 'wavestate mkII', 'keys', 57, 34, 'i o u', '#2c2c30', { k: 37, seq: true }],
    ['Korg', 'wavestate module', 'synth', 40, 25, 'i o u', '#2c2c30', { seq: true }],
    ['Korg', 'modwave mkII', 'keys', 57, 34, 'i o u', '#2c2c30', { k: 37, seq: true }],
    ['Korg', 'modwave module', 'synth', 40, 25, 'i o u', '#2c2c30', { seq: true }],
    ['Korg', 'multi/poly', 'keys', 66, 35, 'i o u', '#2a2a2a', { k: 37, seq: true }],
    ['Korg', 'multi/poly module', 'synth', 45, 26, 'i o u', '#2a2a2a', { seq: true }],
    ['Korg', 'microKORG 2', 'keys', 53, 24, 'i o u', '#2b2b2b', { k: 37, seq: true }],
    ['Korg', 'MS-20 mini', 'keys', 49, 28, 'i', '#2a2a2a', { k: 37, c: '-', nt: false, au: 'M' }],
    ['Korg', 'KingKORG NEO', 'keys', 57, 32, 'i o u', '#2c2c30', { k: 37 }],
    ['Korg', 'Nautilus 61', 'keys', 102, 35, 'i o t u', '#2a2a2a', { k: 61, seq: true }],
    ['Korg', 'drumlogue', 'drum', 34, 23, 'i o u', '#303034', { c: 'sr' }],
    ['Korg', 'NTS-1 digital kit mkII', 'synth', 13, 9, 'ai ao u', '#d0d0d0', { seq: true, au: 'S35' }],
    ['Korg', 'SQ-64', 'seq', 34, 15, 'i o u', '#2b2b2b', { tr: 4 }],
    ['Korg', 'volca keys', 'synth', 19.3, 11.5, 'i', '#c9c9c4', { ...VOLCA, md: 1, au: 'S35' }],
    ['Korg', 'volca bass', 'synth', 19.3, 11.5, 'i', '#c9c9c4', { ...VOLCA, md: 1, au: 'S35' }],
    ['Korg', 'volca beats', 'drum', 19.3, 11.5, 'i', '#c9c9c4', { ...VOLCA, ch: 10, md: 1, au: 'S35' }],
    ['Korg', 'volca fm2', 'synth', 19.3, 11.5, 'i', '#c9c9c4', { ...VOLCA, md: 1, au: 'S35' }],
    ['Korg', 'volca sample2', 'drum', 19.3, 11.5, 'i u', '#c9c9c4', { ...VOLCA, ok: 0, ch: 10, md: 1, au: 'S35' }],
    ['Korg', 'volca drum', 'drum', 19.3, 11.5, 'i', '#c9c9c4', { ...VOLCA, ch: 10, md: 1, au: 'S35' }],
    ['Korg', 'volca modular', 'synth', 19.3, 11.5, 'i', '#c9c9c4', { ...VOLCA, md: 1, au: 'S35' }],
    ['Korg', 'volca nubass', 'synth', 19.3, 11.5, 'i', '#c9c9c4', { ...VOLCA, md: 1, au: 'S35' }],
    ['Korg', 'volca kick', 'drum', 19.3, 11.5, 'i', '#c9c9c4', { ...VOLCA, ch: 10, md: 1, au: 'S35' }],

    // ---------- Roland ----------
    ['Roland', 'TR-8S', 'drum', 40.9, 26.3, 'i o u', '#1e1e1f', { c: 'sr', th: 'soft', ch: 10, ok: 1, md: 1 }],
    ['Roland', 'TR-6S', 'drum', 27, 17, 'ai ao u', '#1e1e1f', { c: 'sr', ch: 10 }],
    ['Roland', 'TR-1000', 'drum', 60, 30, 'i o t u', '#2a2a2a', { c: 'sr', ch: 10 }],
    ['Roland', 'MC-707', 'groove', 43, 27, 'i o u', '#1d1d1e', { c: 'sr', th: 'soft', tr: 8 }],
    ['Roland', 'MC-101', 'groove', 19, 13, 'ai ao u', '#1d1d1e', { c: 'sr', tr: 4 }],
    ['Roland', 'SP-404MKII', 'groove', 18, 27, 'u', '#2a2a2a', { c: 'sr' }],
    ['Roland', 'S-1', 'synth', 30, 13, 'ai ao u', '#d4d4d0', { ...BOUTIQUE, au: 'S35' }],
    ['Roland', 'T-8', 'drum', 18.8, 10.6, 'ai ao u', '#d4d4d0', { ...BOUTIQUE, ch: 10, md: 1, au: 'S35' }],
    ['Roland', 'J-6', 'synth', 18.8, 10.6, 'ai ao u', '#d4d4d0', { ...BOUTIQUE, md: 1, au: 'S35' }],
    ['Roland', 'JU-06A', 'synth', 30, 13, 'i o u', '#2a2a2a', { ...BOUTIQUE, au: 'S35' }],
    ['Roland', 'JX-08', 'synth', 30, 13, 'i o u', '#2a2a2a', { ...BOUTIQUE, au: 'S35' }],
    ['Roland', 'SH-01A', 'synth', 30, 13, 'i o u', '#2a2a2a', { ...BOUTIQUE, au: 'S35' }],
    ['Roland', 'JD-08', 'synth', 30, 13, 'i o u', '#2a2a2a', { ...BOUTIQUE, au: 'S35' }],
    ['Roland', 'SH-4d', 'synth', 42, 26, 'i o u', '#262628', { seq: true }],
    ['Roland', 'GAIA 2', 'keys', 98, 31, 'i o u', '#262628', { k: 37 }],
    ['Roland', 'JUNO-X', 'keys', 101, 35, 'i o u', '#2a2a2a', { k: 61 }],
    ['Roland', 'JUPITER-X', 'keys', 120, 41, 'i o u', '#2a2a2a', { k: 61 }],
    ['Roland', 'JUPITER-Xm', 'keys', 79, 30, 'i o u', '#2a2a2a', { k: 37 }],
    ['Roland', 'FANTOM-06', 'keys', 101, 30, 'i o u', '#262628', { k: 61, seq: true }],
    ['Roland', 'System-8', 'keys', 101, 37, 'i o u', '#1d1d1e', { k: 49 }],

    // ---------- Behringer ----------
    ['Behringer', 'TD-3', 'synth', 32, 19, 'i ot u', '#b9b9b5', { c: 'sr', seq: true, ok: 1, au: 'M' }],
    ['Behringer', 'TD-3-MO', 'synth', 32, 19, 'i ot u', '#b9b9b5', { c: 'sr', seq: true, au: 'M' }],
    ['Behringer', 'RD-6', 'drum', 32, 19, 'i ot u', '#b9b9b5', { c: 'sr', ch: 10, au: 'M' }],
    ['Behringer', 'RD-8 MKII', 'drum', 50, 26, 'i o t u', '#2a2a2a', { c: 'sr', ch: 10 }],
    ['Behringer', 'RD-9', 'drum', 50, 26, 'i o t u', '#9a9a96', { c: 'sr', ch: 10 }],
    ['Behringer', 'LM Drum', 'drum', 46, 26, 'i o t u', '#2a2a2a', { c: 'sr', ch: 10 }],
    ['Behringer', 'Crave', 'synth', 42, 13.6, 'i u', '#1f1f21', { c: 'sr', seq: true, ok: 1, au: 'M' }],
    ['Behringer', 'Model D', 'synth', 42, 13.6, 'i t u', '#1f1f21', { c: '-', ok: 1, q: ['Kein MIDI Out – nur In und Thru.'], au: 'M' }],
    ['Behringer', 'Poly D', 'keys', 75, 36, 'i o t u', '#2a2a2a', { k: 37, seq: true }],
    ['Behringer', 'Pro-1', 'synth', 42, 13.6, 'i t u', '#1f1f21', { seq: true, au: 'M' }],
    ['Behringer', 'Pro-800', 'synth', 42, 13.6, 'i o t u', '#1f1f21', { seq: true }],
    ['Behringer', 'Pro-16', 'keys', 90, 36, 'i o t u', '#2a2a2a', { k: 61, seq: true }],
    ['Behringer', 'Neutron', 'synth', 42, 13.6, 'i t u', '#1f1f21', { au: 'M' }],
    ['Behringer', 'K-2 MKII', 'synth', 42, 13.6, 'i t u', '#1f1f21', { au: 'M' }],
    ['Behringer', 'MS-1 MKII', 'keys', 57, 30, 'i o u', '#2a2a2a', { k: 32, seq: true, au: 'M' }],
    ['Behringer', 'MS-5', 'synth', 42, 13.6, 'i t u', '#1f1f21', { au: 'M' }],
    ['Behringer', '2600', 'synth', 80, 34, 'i t u', '#2a2a2a', {}],
    ['Behringer', 'Odyssey', 'keys', 66, 33, 'i o t u', '#2a2a2a', { k: 37, seq: true, au: 'M' }],
    ['Behringer', 'DeepMind 12', 'keys', 100, 38, 'i o t u', '#2a2a2a', { k: 49, seq: true }],
    ['Behringer', 'UB-Xa', 'keys', 100, 40, 'i o t u', '#2a2a2a', { k: 61 }],
    ['Behringer', 'MonoPoly', 'keys', 75, 36, 'i o t u', '#2a2a2a', { k: 37 }],
    ['Behringer', 'Wasp Deluxe', 'synth', 42, 13.6, 'i t u', '#e8e3d0', { au: 'M' }],
    ['Behringer', 'Spice', 'synth', 42, 13.6, 'i t u', '#1f1f21', { seq: true, au: 'M' }],
    ['Behringer', 'Edge', 'drum', 42, 13.6, 'i t u', '#1f1f21', { c: 'sr', seq: true }],
    ['Behringer', 'Grind', 'synth', 42, 13.6, 'i t u', '#1f1f21', { seq: true }],
    ['Behringer', 'Proton', 'synth', 42, 13.6, 'i t u', '#1f1f21', {}],
    ['Behringer', 'Toro', 'synth', 42, 13.6, 'i t u', '#1f1f21', { au: 'M' }],
    ['Behringer', 'JT-4000 Micro', 'synth', 20, 12, 'i u', '#2a2a2a', { au: 'S35' }],
    ['Behringer', 'Swing', 'ctrl', 48, 14, 'i o u', '#2a2a2a', { c: 'sr', seq: true, k: 32, tr: 1 }],

    // ---------- Arturia ----------
    ['Arturia', 'MicroFreak', 'keys', 31.1, 23.3, 'ai ao u', '#f2f2ee', { k: 25, seq: true, md: 1, au: 'Mb' }],
    ['Arturia', 'MiniFreak', 'keys', 59, 26, 'ai ao u', '#2a2a2a', { k: 37, seq: true }],
    ['Arturia', 'MiniBrute 2', 'keys', 64, 35, 'i o u', '#2a2a2a', { k: 25, seq: true, au: 'M' }],
    ['Arturia', 'MiniBrute 2S', 'synth', 64, 30, 'i o u', '#2a2a2a', { seq: true, au: 'M' }],
    ['Arturia', 'MicroBrute', 'keys', 46, 24, 'i u', '#2a2a2a', { k: 25, seq: true, au: 'M' }],
    ['Arturia', 'PolyBrute 12', 'keys', 100, 40, 'i o t u', '#2a2a2a', { k: 61, seq: true }],
    ['Arturia', 'DrumBrute Impact', 'drum', 40, 21, 'i o u', '#2a2a2a', { c: 'sr', ch: 10 }],
    ['Arturia', 'KeyStep', 'ctrl', 48.5, 14, 'i o u', '#e9e9e5', { c: 'sr', seq: true, th: 'soft', k: 32, tr: 1 }],
    ['Arturia', 'KeyStep 37', 'ctrl', 55, 14.7, 'i o u', '#2a2a2a', { c: 'sr', seq: true, k: 37, tr: 1, md: 1 }],
    ['Arturia', 'KeyStep 37 mk2', 'ctrl', 54.7, 14.8, 'i o u', '#2a2a2a', { c: 'sr', seq: true, k: 37, tr: 1, md: 1, ok: 1 }],
    ['Arturia', 'KeyStep mk2', 'ctrl', 48.5, 14, 'i o u', '#2a2a2a', { c: 'sr', seq: true, k: 32, tr: 1 }],
    ['Arturia', 'KeyStep Pro', 'ctrl', 77, 28, 'i o ot u', '#2a2a2a', { c: 'sr', seq: true, k: 37, tr: 4 }],
    ['Arturia', 'BeatStep Pro', 'seq', 41.5, 16.3, 'ai ao u', '#2a2a2a', { c: 'sr', th: 'soft', tr: 3 }],
    ['Arturia', 'MiniLab 3', 'ctrl', 35, 21, 'u', '#2a2a2a', { c: '-', k: 25 }],

    // ---------- Novation ----------
    ['Novation', 'Circuit Tracks', 'groove', 24, 21, 'i o t u', '#1d1d1e', { c: 'sr', tr: 4, ok: 1, md: 1 }],
    ['Novation', 'Circuit Rhythm', 'groove', 24, 18, 'ai aot u', '#1d1d1e', { c: 'sr', tr: 1 }],
    ['Novation', 'Bass Station II', 'keys', 45.7, 27.3, 'i o u', '#2a2a2a', { k: 25, seq: true, ok: 1, md: 1, au: 'M' }],
    ['Novation', 'Peak', 'synth', 46, 26, 'i o t u', '#2a2a2a', { seq: true }],
    ['Novation', 'Summit', 'keys', 91, 37, 'i o t u', '#2a2a2a', { k: 61, seq: true }],
    ['Novation', 'Launchpad Pro mk3', 'ctrl', 28, 26, 'ai ao at u', '#1d1d1e', { c: 'sr', seq: true, tr: 4 }],
    ['Novation', 'SL MkIII 49', 'ctrl', 82, 33, 'i o ot u', '#1d1d1e', { c: 'sr', seq: true, k: 49, tr: 8 }],
    ['Novation', 'Launchkey 37 MK4', 'ctrl', 56, 25, 'ao u', '#1d1d1e', { c: 's', seq: true, k: 37, tr: 1 }],

    // ---------- Sequential / Oberheim ----------
    ['Sequential', 'Take 5', 'keys', 69, 30, 'i o t u', '#2a2a2a', { k: 44, seq: true, ok: 1 }],
    ['Sequential', 'Prophet-5 Rev4', 'keys', 95, 38, 'i o t u', '#5a3a26', { k: 61, ok: 1 }],
    ['Sequential', 'Prophet-6', 'keys', 95, 38, 'i o t u', '#2a2a2a', { k: 49, seq: true, ok: 1 }],
    ['Sequential', 'Prophet Rev2', 'keys', 85, 34, 'i o t u', '#2a2a2a', { k: 61, seq: true, ok: 1 }],
    ['Sequential', 'Trigon-6', 'keys', 95, 38, 'i o t u', '#2a2a2a', { k: 49, seq: true }],
    ['Sequential', 'Pro 3', 'keys', 66, 33, 'i o t u', '#2a2a2a', { k: 37, seq: true }],
    ['Sequential', 'Fourm', 'keys', 49, 24, 'i o u', '#2a2a2a', { k: 37, seq: true }],
    ['Sequential', 'Teo-5', 'keys', 74, 32, 'i o t u', '#2a2a2a', { k: 44, seq: true }],
    ['Oberheim', 'OB-6', 'keys', 95, 38, 'i o t u', '#2a2a2a', { k: 49, seq: true, ok: 1 }],
    ['Oberheim', 'OB-X8', 'keys', 105, 40, 'i o t u', '#2a2a2a', { k: 61 }],

    // ---------- Moog ----------
    ['Moog', 'Grandmother', 'keys', 63, 36, 'i o t u', '#e9e4d6', { k: 32, seq: true, ok: 1, au: 'M' }],
    ['Moog', 'Matriarch', 'keys', 87, 37, 'i o t u', '#e9e4d6', { k: 49, seq: true, ok: 1 }],
    ['Moog', 'Muse', 'keys', 95, 38, 'i o t u', '#2a2a2a', { k: 61, seq: true }],
    ['Moog', 'Subsequent 37', 'keys', 67.9, 37.5, 'i o t u', '#2a2a2a', { k: 37, seq: true, ok: 1, md: 1, au: 'M' }],
    ['Moog', 'Subsequent 25', 'keys', 54, 33, 'i o u', '#2a2a2a', { k: 25, au: 'M' }],
    ['Moog', 'Messenger', 'keys', 54, 30, 'i o u', '#2a2a2a', { k: 32, seq: true, au: 'M' }],
    ['Moog', 'Mother-32', 'synth', 32, 13, 'i', '#2a2a2a', { seq: true, c: 'r', au: 'M' }],
    ['Moog', 'Labyrinth', 'synth', 32, 13, 'ai', '#2a2a2a', { seq: true, c: 'r' }],

    // ---------- ASM ----------
    ['ASM', 'Hydrasynth Desktop', 'synth', 44, 22.3, 'i o t u', '#1f1f21', { seq: true, ok: 1, md: 1 }],
    ['ASM', 'Hydrasynth Explorer', 'keys', 54, 23, 'ai ao u', '#1f1f21', { k: 37, seq: true }],
    ['ASM', 'Hydrasynth Keyboard', 'keys', 85, 34, 'i o t u', '#1f1f21', { k: 49, seq: true }],
    ['ASM', 'Hydrasynth Deluxe', 'keys', 101, 36, 'i o t u', '#1f1f21', { k: 61, seq: true }],

    // ---------- Waldorf / Nord / Yamaha ----------
    ['Waldorf', 'Blofeld Desktop', 'synth', 30, 18, 'i o u', '#d8d8d4', { seq: true }],
    ['Waldorf', 'Iridium Core', 'synth', 45, 27, 'i o t u', '#2a2a2a', { seq: true }],
    ['Waldorf', 'Iridium Keyboard', 'keys', 90, 40, 'i o t u', '#2a2a2a', { k: 49, seq: true }],
    ['Waldorf', 'M', 'synth', 60, 30, 'i o t u', '#2a2a2a', { seq: true }],
    ['Nord', 'Lead A1', 'keys', 90, 30, 'i o u', '#b8282a', { k: 49, seq: true }],
    ['Nord', 'Lead 4', 'keys', 92, 30, 'i o u', '#b8282a', { k: 49, seq: true }],
    ['Nord', 'Wave 2', 'keys', 92, 30, 'i o u', '#b8282a', { k: 61, seq: true }],
    ['Nord', 'Drum 3P', 'drum', 37, 28, 'i o u', '#b8282a', { c: 'sr', ch: 10 }],
    ['Yamaha', 'MODX6+', 'keys', 102, 30, 'i o u', '#2a2a2a', { k: 61, seq: true }],
    ['Yamaha', 'MONTAGE M6', 'keys', 105, 40, 'i o t u', '#2a2a2a', { k: 61, seq: true }],
    ['Yamaha', 'SEQTRAK', 'groove', 39, 9, 'ao u', '#e8e8e4', { c: 'sr', tr: 11 }],

    // ---------- Kleinere Hersteller ----------
    ['Dreadbox', 'Nymphes', 'synth', 32, 14, 'ai u', '#2a2a2a', {}],
    ['Dreadbox', 'Typhon', 'synth', 17, 12, 'ai ao u', '#2a2a2a', { seq: true, au: 'M35' }],
    ['Black Corporation', "Deckard's Dream MKII", 'synth', 48, 26, 'i o t u', '#2a2a2a', {}],
    ['Erica Synths', 'Perkons HD-01', 'drum', 46, 28, 'i o t u', '#2a2a2a', { c: 'sr', ch: 10 }],
    ['Erica Synths', 'Bassline DB-01', 'synth', 30, 19, 'i o t u', '#2a2a2a', { c: 'sr', seq: true, au: 'M' }],
    ['Erica Synths', 'LXR-02', 'drum', 40, 21, 'i o u', '#2a2a2a', { c: 'sr', ch: 10 }],
    ['Erica Synths', 'Syntrx II', 'synth', 46, 28, 'i o u', '#2a2a2a', { seq: true }],
    ['Modal', 'Argon8', 'keys', 75, 31, 'i o t u', '#2a2a2a', { k: 37, seq: true }],
    ['Modal', 'Cobalt8', 'keys', 75, 31, 'i o t u', '#2a2a2a', { k: 37, seq: true }],
    ['UDO', 'Super 6', 'keys', 100, 40, 'i o t u', '#2a2a2a', { k: 49, seq: true }],
    ['Groove Synthesis', '3rd Wave', 'keys', 105, 45, 'i o t u', '#2a2a2a', { k: 61, seq: true }],
    ['Make Noise', '0-Coast', 'synth', 25, 13, 'ai', '#2a2a2a', { c: 'r', seq: true, au: 'M35' }],
    ['1010music', 'blackbox', 'groove', 18, 13, 'ai ao u', '#1d1d1e', { c: 'sr', tr: 4 }],
    ['Teenage Engineering', 'OP-1 field', 'groove', 29, 10, 'u h', '#d8d8d4', { c: 'sr', tr: 4, au: 'S35' }],
    ['Teenage Engineering', 'OP-XY', 'groove', 29, 10, 'ai ao u h', '#d8d8d4', { c: 'sr', tr: 8, au: 'S35' }],
    ['Teenage Engineering', 'EP-133 K.O. II', 'groove', 24, 19, 'ai ao u', '#d8d8d4', { c: 'sr', tr: 4, au: 'S35' }],
    ['Polyend', 'Tracker+', 'groove', 22, 15, 'ai ao u', '#1d1d1e', { c: 'sr', tr: 8, au: 'S35' }],
    ['Polyend', 'Play+', 'groove', 33, 22, 'ai ao u', '#1d1d1e', { c: 'sr', tr: 16 }],
    ['Polyend', 'Synth', 'synth', 33, 22, 'ai ao u', '#1d1d1e', { seq: true }],
    ['Akai', 'MPC One+', 'groove', 27.2, 27.2, 'i o u h', '#2a2a2a', { c: 'sr', th: 'soft', tr: 8, md: 1 }],
    ['Akai', 'MPC Live III', 'groove', 41, 26, 'i o u h', '#2a2a2a', { c: 'sr', th: 'soft', tr: 8 }],
    ['Akai', 'MPC XL', 'groove', 48.8, 54.3, 'i*2 o*4 u h', '#2a2a2a', { c: 'sr', th: 'soft', tr: 8, md: 1 }],
    ['Akai', 'MPC Key 37', 'groove', 60, 30, 'ai ao u h', '#2a2a2a', { c: 'sr', th: 'soft', k: 37, tr: 8 }],
    ['Squarp', 'Hapax', 'seq', 44, 20, 'i*2 o*4 u h', '#e8e8e4', { c: 'sr', th: 'soft', tr: 8 }],
    ['Squarp', 'Pyramid MK3', 'seq', 34, 18, 'i*2 o*2 u h', '#2a2a2a', { c: 'sr', th: 'soft', tr: 8 }],
    ['Torso Electronics', 'T-1', 'seq', 26, 18, 'ai ao*2 u', '#2a2a2a', { c: 'sr', tr: 16 }],
    ['OXI Instruments', 'OXI One MKII', 'seq', 30, 13, 'ai ao*2 u h', '#1d1d1e', { c: 'sr', tr: 8 }],
    ['Sonicware', 'Liven XFM', 'synth', 30, 18, 'ai ao u', '#d8d8d4', { c: 'sr', seq: true }],

    // ---------- MIDI-Verteiler ----------
    ['Conductive Labs', 'MRCC', 'hub', 34, 12, 'i*4 o*4 h*3 u', '#1d1d1e', { c: '-', q: ['Routing-Matrix: welcher Eingang auf welchen Ausgang geht, wird am Gerät eingestellt.'] }],
    ['Conductive Labs', 'MRCC 880', 'hub', 22, 9, 'i*8 o*8', '#1d1d1e', { c: '-' }],
    ['iConnectivity', 'mioXM', 'hub', 22, 12, 'i*4 o*4 h u', '#2a2a2a', { c: '-' }],
    ['Blokas', 'Midihub', 'hub', 11, 9, 'i*4 o*4 u', '#e8e8e4', { c: '-' }],
    ['Kenton', 'Thru-5', 'thru', 12, 7, 'i t*5', '#2a2a2a', { c: '-' }],
    ['Kenton', 'MIDI USB Host mk3', 'usbhub', 10, 6, 'h i o', '#2a2a2a', { c: '-' }],
    ['Generisch', 'MIDI-Hub 4 × 4', 'hub', 20, 10, 'i*4 o*4 u', '#333338', { c: '-' }],
    ['Generisch', 'MIDI-Thru-Box 1 → 4', 'thru', 12, 7, 'i t*4', '#333338', { c: '-' }],
    ['Generisch', 'MIDI-Merger 2 → 1', 'merge', 10, 7, 'i*2 o', '#333338', { c: '-' }],
    ['Generisch', 'USB-MIDI-Host-Hub (4 × USB)', 'usbhub', 14, 8, 'h*4 i o', '#333338', { c: '-' }],

    // ---------- Audio: Mixer, Interfaces, Lautsprecher ----------
    ['Generisch', 'Mixer 4 Kanäle (4 × Mono)', 'mixer', 20, 24, '', '#333338', { au: 'mi*4 Lb Rb' }],
    ['Generisch', 'Mixer 6 Kanäle (2 × Mono, 2 × Stereo)', 'mixer', 24, 28, '', '#333338', { au: 'mi*2 si*2 Lb Rb' }],
    ['Generisch', 'Mixer 10 Kanäle (2 × Mono, 4 × Stereo)', 'mixer', 30, 32, '', '#333338', { au: 'mi*2 si*4 Lb Rb' }],
    ['Generisch', 'Mixer 12 Kanäle (4 × Mono, 4 × Stereo)', 'mixer', 33, 36, '', '#333338', { au: 'mi*4 si*4 Lb Rb' }],
    ['Generisch', 'Mixer 16 Kanäle (8 × Mono, 4 × Stereo)', 'mixer', 40, 40, '', '#333338', { au: 'mi*8 si*4 Lb Rb' }],
    ['Behringer', 'Xenyx 1202', 'mixer', 34, 30, '', '#5a5d63', { au: 'mi*4 si*4 Lb Rb' }],
    ['Yamaha', 'MG10XU', 'mixer', 24, 30, '', '#2a2a2a', { au: 'mi*4 si*3 Lb Rb' }],
    ['Generisch', 'Audio-Interface 2 In / 2 Out', 'interface', 18, 10, 'u', '#333338', { au: 'mi*2 Lb Rb' }],
    ['Generisch', 'Audio-Interface 4 In / 4 Out', 'interface', 24, 15, 'u', '#333338', { au: 'mi*4 Lb Rb' }],
    ['Generisch', 'Audio-Interface 8 In / 8 Out', 'interface', 48, 20, 'u', '#333338', { au: 'mi*8 Lb Rb' }],
    ['Generisch', 'Studiomonitore (Paar)', 'monitor', 44, 26, '', '#25262a', { au: 'xi*2' }],
    ['Generisch', 'Kopfhörer am Mixer', 'monitor', 20, 18, '', '#25262a', { au: 'xi*2' }],
  ];

  const en = () => root.W1R3D_LANG === 'en';
  const TYPE_LABEL_EN = {
    synth: 'Synth (desktop/module)', keys: 'Keyboard synth', drum: 'Drum machine', groove: 'Groovebox/sampler',
    seq: 'Sequencer', ctrl: 'Controller', hub: 'MIDI hub', thru: 'Thru box', merge: 'MIDI merger', usbhub: 'USB host hub',
    mixer: 'Mixer', interface: 'Audio interface', monitor: 'Speakers/headphones'
  };
  const NAME_EN = {
    'Generisch': 'Generic',
    'MIDI-Hub 4 × 4': 'MIDI hub 4 × 4', 'MIDI-Thru-Box 1 → 4': 'MIDI Thru box 1 → 4', 'MIDI-Merger 2 → 1': 'MIDI merger 2 → 1',
    'USB-MIDI-Host-Hub (4 × USB)': 'USB MIDI host hub (4 × USB)',
    'Studiomonitore (Paar)': 'Studio monitors (pair)', 'Kopfhörer am Mixer': 'Headphones on the mixer'
  };
  const nameEn = n => NAME_EN[n] || n.replace(/^Mixer (\d+) Kanäle/, 'Mixer $1 channels').replace(/^Audio-Interface/, 'Audio interface');
  const QUIRK_EN = {
    'Routing-Matrix: welcher Eingang auf welchen Ausgang geht, wird am Gerät eingestellt.': 'Routing matrix: which input goes to which output is set on the device.',
    'Nur MIDI In – muss am Ende einer Kette stehen.': 'MIDI In only – has to sit at the end of a chain.',
    'MIDI-Kanal wird beim Einschalten eingestellt (siehe Handbuch).': 'The MIDI channel is set at power-on (see the manual).',
    'Kein MIDI Thru – leitet nichts weiter.': 'No MIDI Thru – passes nothing on.',
    'Kein MIDI Out – nur In und Thru.': 'No MIDI Out – only In and Thru.'
  };
  const TYPE_LABEL = {
    synth: 'Synth (Desktop/Modul)', keys: 'Keyboard-Synth', drum: 'Drum Machine', groove: 'Groovebox/Sampler',
    seq: 'Sequencer', ctrl: 'Controller', hub: 'MIDI-Hub', thru: 'Thru-Box', merge: 'MIDI-Merger', usbhub: 'USB-Host-Hub',
    mixer: 'Mixer', interface: 'Audio-Interface', monitor: 'Lautsprecher/Kopfhörer'
  };

  const TYPE_DEFAULTS = {
    synth: { c: 'r', seq: false, nt: false, rx: true },
    keys: { c: 'sr', seq: false, nt: true, rx: true, tr: 1 },
    drum: { c: 'sr', seq: true, nt: false, rx: true, ch: 10 },
    groove: { c: 'sr', seq: true, nt: true, rx: false, tr: 8 },
    seq: { c: 'sr', seq: true, nt: true, rx: false, tr: 4 },
    ctrl: { c: 'sr', seq: false, nt: true, rx: false, tr: 1 },
    hub: { c: '-', router: true }, thru: { c: '-', router: true },
    merge: { c: '-', router: true }, usbhub: { c: '-', router: true },
    mixer: { c: '-', audio: true }, interface: { c: '-', audio: true }, monitor: { c: '-', audio: true }
  };

  const PORT_TOKENS = {
    i: { dir: 'in', con: 'din', label: 'In' }, o: { dir: 'out', con: 'din', label: 'Out' },
    t: { dir: 'thru', con: 'din', label: 'Thru' }, ot: { dir: 'out', con: 'din', label: 'Out/Thru', sw: true },
    ai: { dir: 'in', con: 'trs', trs: 'A', label: 'In' }, ao: { dir: 'out', con: 'trs', trs: 'A', label: 'Out' },
    at: { dir: 'thru', con: 'trs', trs: 'A', label: 'Thru' }, aot: { dir: 'out', con: 'trs', trs: 'A', label: 'Out/Thru', sw: true },
    bi: { dir: 'in', con: 'trs', trs: 'B', label: 'In' }, bo: { dir: 'out', con: 'trs', trs: 'B', label: 'Out' },
    bt: { dir: 'thru', con: 'trs', trs: 'B', label: 'Thru' }, bot: { dir: 'out', con: 'trs', trs: 'B', label: 'Out/Thru', sw: true },
    u: { dir: 'usb', con: 'usb', label: 'USB' }, h: { dir: 'host', con: 'usb', label: 'USB-Host' },
    // Audio
    L: { dir: 'aout', con: 'j63', ch: 'L', bal: false, label: 'L' }, R: { dir: 'aout', con: 'j63', ch: 'R', bal: false, label: 'R' },
    Lb: { dir: 'aout', con: 'j63', ch: 'L', bal: true, label: 'L' }, Rb: { dir: 'aout', con: 'j63', ch: 'R', bal: true, label: 'R' },
    M: { dir: 'aout', con: 'j63', ch: 'M', bal: false, label: 'Out' }, Mb: { dir: 'aout', con: 'j63', ch: 'M', bal: true, label: 'Out' },
    M35: { dir: 'aout', con: 'j35', ch: 'M', bal: false, label: 'Out' }, S35: { dir: 'aout', con: 'j35', ch: 'ST', bal: false, label: 'Out ST' }
  };
  const AUDIO_DEFAULT = { synth: 'L R', keys: 'L R', drum: 'L R', groove: 'L R' };
  const LETTERS = 'ABCDEFGH';

  function parsePorts(spec) {
    const ports = [];
    let ch = 0;
    spec.split(/\s+/).filter(Boolean).forEach(tok => {
      const [name, countStr] = tok.split('*');
      if (name === 'mi' || name === 'si' || name === 'xi') {
        const n = countStr ? parseInt(countStr, 10) : 1;
        for (let k = 0; k < n; k++) {
          if (name === 'xi') { ports.push({ id: 'x' + (k ? 'R' : 'L'), dir: 'ain', con: 'xlr', ch: k ? 'R' : 'L', bal: true, label: k ? 'In R' : 'In L' }); continue; }
          ch++;
          if (name === 'mi') ports.push({ id: 'c' + ch, dir: 'ain', con: 'j63', ch: 'M', bal: true, label: 'Ch' + ch, chan: ch });
          else {
            ports.push({ id: 'c' + ch + 'L', dir: 'ain', con: 'j63', ch: 'L', bal: false, label: 'Ch' + ch + ' L', chan: ch, stereo: true });
            ports.push({ id: 'c' + ch + 'R', dir: 'ain', con: 'j63', ch: 'R', bal: false, label: 'Ch' + ch + ' R', chan: ch, stereo: true });
          }
        }
        return;
      }
      const base = PORT_TOKENS[name];
      if (!base) throw new Error('Unbekanntes Port-Kürzel: ' + tok);
      const n = countStr ? parseInt(countStr, 10) : 1;
      for (let k = 0; k < n; k++) {
        const label = n > 1 ? `${base.label} ${base.dir === 'host' ? k + 1 : LETTERS[k]}` : base.label;
        ports.push({ ...base, id: `${name}${n > 1 ? k + 1 : ''}`, label });
      }
    });
    return ports;
  }

  function slug(s) {
    return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  const DEVICES = RAW.map(([maker, name, type, w, d, ports, color, opt]) => {
    const def = TYPE_DEFAULTS[type];
    const o = { ...def, ...opt };
    const au = o.au !== undefined ? o.au : (AUDIO_DEFAULT[type] || '');
    ports = (ports + ' ' + au).trim();
    const c = o.c || '-';
    return {
      id: slug(maker + ' ' + name), maker_de: maker, name_de: name, type,
      w, d, color, ports: parsePorts(ports),
      clock: { send: c.includes('s'), recv: c.includes('r') },
      softThru: o.th === 'soft', seq: !!o.seq, notesOut: !!o.nt, rx: !!o.rx, ch: o.ch || 1,
      tracks: o.tr || 1, keys: o.k || 0, router: !!def.router, audioDev: !!def.audio,
      quirks_de: o.q || [], checked: !!o.ok, dimsChecked: !!o.md,
      menu: { ch: o.mc || null, clock: o.mk || null, thru: o.mt || null },
      get maker() { return en() ? (NAME_EN[this.maker_de] || this.maker_de) : this.maker_de; },
      get name() { return en() ? nameEn(this.name_de) : this.name_de; },
      get typeLabel() { return (en() ? TYPE_LABEL_EN : TYPE_LABEL)[this.type]; },
      get quirks() { return en() ? this.quirks_de.map(q => QUIRK_EN[q] || q) : this.quirks_de; }
    };
  });

  const BY_ID = Object.fromEntries(DEVICES.map(d => [d.id, d]));
  const api = { DEVICES, BY_ID, get TYPE_LABEL() { return en() ? TYPE_LABEL_EN : TYPE_LABEL; }, parsePorts };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.W1R3D_DEVICES = api;
})(typeof window !== 'undefined' ? window : globalThis);
