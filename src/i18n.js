/* W1R3D – Sprache (Deutsch/Englisch)
 * Startet in der Sprache des Browsers (deutsch → DE, sonst EN), Auswahl bleibt im Browser gespeichert.
 * Texte im HTML: data-en="…" (Text), data-en-title, data-en-ph (Platzhalter), data-en-aria.
 */
(function (root) {
  let lang = 'en';
  try {
    const saved = root.localStorage && localStorage.getItem('w1r3d-lang');
    if (saved === 'de' || saved === 'en') lang = saved;
    else if (root.navigator && /^de\b/i.test(navigator.language || '')) lang = 'de';
  } catch (e) { /* kein Speicher */ }
  if (typeof location !== 'undefined') { const m = /[?&]lang=(de|en)\b/.exec(location.search); if (m) lang = m[1]; }
  root.W1R3D_LANG = lang;

  function apply() {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = lang;
    if (lang !== 'en') return;
    document.querySelectorAll('[data-en]').forEach(el => { el.innerHTML = el.dataset.en; });
    document.querySelectorAll('[data-en-title]').forEach(el => { el.title = el.dataset.enTitle; });
    document.querySelectorAll('[data-en-ph]').forEach(el => { el.placeholder = el.dataset.enPh; });
    document.querySelectorAll('[data-en-aria]').forEach(el => { el.setAttribute('aria-label', el.dataset.enAria); });
    const md = document.querySelector('meta[name=description]'); if (md && md.dataset.en) md.content = md.dataset.en;
  }
  function setLang(l) { try { localStorage.setItem('w1r3d-lang', l); } catch (e) { /* egal */ } location.reload(); }
  root.W1R3D_I18N = { apply, setLang, get lang() { return lang; } };
  apply();
})(typeof window !== 'undefined' ? window : globalThis);
