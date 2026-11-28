# W1R3D – DAWless Setup Planner

Plane dein DAWless-Setup, bevor du ein einziges Kabel steckst:
Synths auf den Tisch ziehen, verkabeln – und W1R3D sagt dir, ob Clock, Start/Stop und Noten wirklich ankommen und was du an jedem Gerät einstellen musst.

Teil von **SWTD AUDIO** · Partner-Tool zu BR41NROD.

## Was es kann

- **Geräte-Bibliothek** mit 181 Synths, Drum Machines, Grooveboxen, Sequencern, Controllern und MIDI-Verteilern – alle selbst gezeichnet (keine Herstellerfotos, keine Logos)
- **Tisch** in echter Größe (cm) – Geräte frei verschieben, Tischgröße einstellbar
- **Verkabelung** per Ziehen von Buchse zu Buchse (DIN, TRS Typ A/B, USB, USB-Host)
- **Prüfung mit Ampel**: fehlende Clock, zwei Taktgeber, MIDI-Schleifen, falsche Kanäle, falscher TRS-Adapter, USB ohne Host, zu lange Thru-Ketten – jeweils mit Erklärung und oft mit Ein-Klick-Lösung
- **Master / Slave / Frei** pro Gerät – und „Master testen“: welches Gerät gibt den Takt am besten vor?
- **MIDI-Kabeltypen**: TRS Typ A/B, A↔B-Konverter, TS vs. TRS
- **Audio**: Ausgänge aller Geräte, Mixer, Audio-Interfaces, Studiomonitore; TS/TRS, symmetrisch/unsymmetrisch, Y-Kabel, Stereo-Paare
- **Tipps** für effizientere Verkabelung
- **Einsteiger-Modus mit Assistent**: Geräte wählen, Start-Gerät, wer spielt Bass/Drums …, vorhandene Kabel → fertiges Setup samt Einkaufsliste
- **▶ Start**: zeigt animiert, wohin Takt und Start/Stop fließen
- **Kabelliste** als Einkaufsliste mit geschätzten Längen
- **Einstellzettel** pro Gerät (Kanal, Clock, Thru, Local Control, Menüpfad)
- Speichern im Browser, als Datei, als Link teilen, Drucken/PDF

## Bedienen

Einfach `index.html` öffnen – fertig. Kein Server, keine Installation.

## Entwickeln

```
src/devices.js   Geräte-Datenbank (eine Zeile pro Gerät, Kürzel-Erklärung oben in der Datei)
src/engine.js    Prüf-Engine (reine Logik, läuft auch in Node)
src/wizard.js    Einsteiger-Assistent (baut aus Antworten ein Setup)
src/render.js    Geräte-Zeichnungen
src/app.js       Oberfläche
src/style.css    Look (Schwarz/Cyan)
build.js         baut alles zu einer einzigen index.html
```

```
node test/engine.test.js   # Engine testen
node build.js              # index.html neu bauen
```

## Gerätedaten

Geräte ohne `ok: 1` sind als **„ungeprüft“** markiert: Ihre Anschlüsse stammen aus dem Gedächtnis und sind noch nicht mit dem Handbuch abgeglichen. Korrekturen und fehlende Geräte bitte im Discord melden.

Gerätenamen werden nur verwendet, um die Geräte zu bezeichnen. W1R3D steht mit keinem Hersteller in Verbindung.
