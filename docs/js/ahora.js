/* NEXO PLAN 2 — "Ahora": el bloque actual con TODAS sus tareas (importancia × urgencia) y botones de colores.
   - Cada tarea va al bloque de su área: proyecto propio con área → esa área; proyectos de siempre → su categoría;
     sin proyecto → bloque "Tareas del colegio / Tareas". Las misiones de Negocios y Studio → Agencia o Video de cliente.
   - La urgencia sube sola cuando se acerca la fecha límite (≤3 días → 4, ≤1 día → 5).
   - Botones: ✓ Hecha (verde) · ⏭ Después (azul) · ✕ No pude (rojo) · ⏱ Cronómetro (morado) · 📝 Nota (cian) · ↗ App (color de la app).
   - Deslizar una tarea → hecha · ← después. */
(function () {
  'use strict';
  const X = window.NP; const $ = X.$, esc = X.esc;
  const APPS = { negocios: ['NEXO Negocios', '#ff8a1f'], studio: ['NEXO Studio', '#ff4f9a'], aprende: ['NEXO Aprende', '#ffc23d'], finanzas: ['NEXO Finanzas', '#1ce783'] };
  const APP_BY_CAT = { cliente: 'studio', video: 'studio', agencia: 'negocios', trabajo: 'negocios', ingles: 'aprende', tareas: 'aprende', colegio: 'aprende' };
  const MISION_CATS = ['agencia', 'cliente', 'trabajo'];
  let sel = null; // tarea elegida en la tarjeta (por defecto, la primera)

  const B = () => (window.PR ? PR.store() : null);
  const st = () => { const S = X.S; S.later = S.later || {}; S.crono = S.crono || null; return S; };
  const dayLeft = (due) => { if (!due) return 99; const d = X.parseIso(String(due).slice(0, 10)); return Math.round((d - X.today()) / X.DAY); };
  function urgOf(t) { const u = Number(t.urg) || 3; const k = dayLeft(t.due); return k <= 1 ? 5 : k <= 3 ? Math.max(u, 4) : u; }
  const scoreOf = (t) => (Number(t.imp) || 3) * urgOf(t);
  const band = (s) => (s >= 20 ? '#ff5252' : s >= 12 ? '#ffab00' : s >= 6 ? '#ffd54f' : '#6a7390');

  // ¿a qué área (categoría de bloque) pertenece una tarea?
  function areaOf(t) {
    if (t.area) return t.area;
    if (!t.project) return 'tareas';
    if (X.P[t.project]) return t.project; // proyectos de siempre: su id
    const p = B() && B().get('proyectos', t.project);
    return (p && p.area) || 'tareas';
  }
  // ¿el bloque de categoría `cat` recibe tareas del área `a`?
  function fits(cat, a) {
    if (cat === a) return true;
    const c = window.CATS[cat]; if (!c) return false;
    if (c.project && c.project === a) return true; // p. ej. bloque Inglés ← proyecto Hábitos, Video de cliente ← Edición de video
    return cat === 'tareas' && a === 'tareas';
  }
  function activeProj(t) {
    if (!t.project) return true;
    if (X.P[t.project]) return !X.isPaused || !X.isPaused(t.project);
    const p = B() && B().get('proyectos', t.project); return !p || (p.status || 'activo') === 'activo';
  }
  // todas las tareas de un bloque, ordenadas por puntaje
  function tasksOf(b, d) {
    const S = st(); const di = X.iso(d); const key = di + '|' + b.id; const st0 = B(); if (!st0) return [];
    const out = (id) => S.later[id] === key || S.later[id] === di + '|*'; // ⏭ después en este bloque · 📦 no cupo hoy
    const libre = b.cat === 'libre'; // rato libre: tareas cortas (≤ 30 min) de cualquier área
    let L = st0.list('tareas').filter((t) => !t.done && activeProj(t) && !out(t.id) && (libre ? (Number(t.minutes) || 30) <= 30 : fits(b.cat, areaOf(t))))
      .map((t) => { const a = areaOf(t); return { id: t.id, kind: 'task', title: t.title, imp: Number(t.imp) || 3, urg: urgOf(t), s: scoreOf(t), min: t.minutes || 30, app: t.app || APP_BY_CAT[libre ? a : b.cat] || '', notes: t.notes || '' }; });
    if (libre) return L.sort((a, c) => c.s - a.s).slice(0, 3);
    if (MISION_CATS.includes(b.cat)) {
      st0.list('misiones').filter((m) => !m.done && (m.date || '').slice(0, 10) === di && !out(m.id))
        .forEach((m) => L.push({ id: m.id, kind: 'mision', title: m.title, imp: 4, urg: 4, s: 16, min: m.minutes || 15, app: m.app || 'negocios', notes: '' }));
    }
    return L.sort((a, c) => c.s - a.s);
  }

  function html(d, b) {
    const L = tasksOf(b, d); const S = st();
    if (!L.length && b.cat === 'libre') return '';
    if (!L.length) return '<div class="ah"><p class="ah-empty">Sin tareas en este bloque. Trabaja en ' + esc(window.CATS[b.cat].n) + ' a tu ritmo.</p></div>';
    if (!sel || !L.find((x) => x.id === sel)) sel = L[0].id;
    const cur = L.find((x) => x.id === sel); const app = APPS[cur.app];
    const cr = S.crono && S.crono.id === cur.id ? Math.floor((Date.now() - S.crono.t0) / 60000) : null;
    let h = '<div class="ah">' + (b.cat === 'libre' ? '<p class="ah-k">Rato libre · si quieres, adelanta algo corto</p>' : '');
    h += L.map((x) => '<div class="ah-r ' + (x.id === sel ? 'on' : '') + '" data-ahs="' + esc(x.id) + '"><span class="ah-s" style="background:' + band(x.s) + '">' + x.s + '</span><div class="ah-b"><div class="ah-t">' + esc(x.title) + '</div>' +
      (x.id === sel ? '<div class="ah-h">' + x.imp + ' × ' + x.urg + ' · ' + x.min + ' min' + (x.kind === 'mision' ? ' · misión' : '') + (x.notes ? ' · 📝' : '') + '</div>' : '') + '</div></div>').join('');
    h += '<div class="ah-acts">' +
      '<button class="pill p-ok" data-aha="ok">✓ Hecha</button>' +
      '<button class="pill p-later" data-aha="later">⏭ Después</button>' +
      '<button class="pill p-no" data-aha="no">✕ No pude</button>' +
      '<button class="pill p-time" data-aha="time">⏱ ' + (cr != null ? cr + ' min' : 'Tiempo') + '</button>' +
      '<button class="pill p-note" data-aha="note">📝 Nota</button>' +
      (app ? '<button class="pill" style="--pc:' + app[1] + '" data-aha="app">↗ ' + esc(app[0].replace('NEXO ', '')) + '</button>' : '<button class="pill p-mute" disabled>↗ App</button>') +
      '</div><p class="ah-tip">Desliza una tarea → hecha · ← después</p></div>';
    return h;
  }

  function find(d, b, id) { return tasksOf(b, d).find((x) => x.id === id) || null; }
  function logTime(x) {
    const S = st(); if (!S.crono || S.crono.id !== x.id) return;
    const m = Math.max(1, Math.round((Date.now() - S.crono.t0) / 60000)); S.crono = null;
    try { B().add('timeLogs', { minutes: m, date: X.iso(new Date()), label: x.title, kind: x.app === 'aprende' ? 'estudio' : 'trabajo', task: x.id }); } catch (e) {}
  }
  function done(d, b, x) {
    logTime(x);
    if (x.kind === 'mision') B().update('misiones', x.id, { done: true, doneAt: new Date().toISOString() });
    else B().update('tareas', x.id, { done: true, doneAt: new Date().toISOString() });
    if (navigator.vibrate) navigator.vibrate(30);
    sel = null; X.save(); X.toast('✓ ¡Hecha! ' + (tasksOf(b, d).length ? 'Sigue la próxima.' : 'Bloque limpio.'));
  }
  function later(d, b, x, why) {
    const S = st(); S.later[x.id] = X.iso(d) + '|' + b.id; // sale de este bloque; vuelve en el próximo de su área
    if (why && x.kind === 'task') { const t = B().get('tareas', x.id); B().update('tareas', x.id, { skips: ((t && t.skips) || 0) + 1, lastSkip: why }); }
    const dest = b.cat === 'libre' ? 'Queda para el bloque de su área.' : 'Pasa al próximo bloque de ' + window.CATS[b.cat].n + '.';
    sel = null; X.save(); X.toast(why ? 'Anotado: ' + why + '. ' + dest : '⏭ ' + dest, 3000);
  }
  function noPude(d, b, x) {
    X.openSheet('<div class="det"><h2>¿Qué pasó con “' + esc(x.title) + '”?</h2><div class="mwhy">' + X.MOTIVOS_NO.map((m) => '<button data-ahw="' + esc(m) + '">' + esc(m) + '</button>').join('') + '</div><button class="btn alt sm" data-ahc="1">Cancelar</button></div>');
    $('#sheet').onclick = (e) => { const w = e.target.closest('[data-ahw]'); if (w) { X.closeSheet(); later(d, b, x, w.dataset.ahw); X.render(); return; } if (e.target.closest('[data-ahc]')) X.closeSheet(); };
  }
  function note(x) {
    if (x.kind !== 'task') { X.toast('Las misiones se editan en su app'); return; }
    X.openSheet('<div class="det"><h2>📝 Nota</h2><p class="muted">' + esc(x.title) + '</p><textarea id="ahN" rows="4" placeholder="Lo que no quieres olvidar…">' + esc(x.notes) + '</textarea><button class="btn cy" data-ahn="1">Guardar</button></div>');
    $('#sheet').onclick = (e) => { if (e.target.closest('[data-ahn]')) { B().update('tareas', x.id, { notes: $('#ahN').value.trim() }); X.closeSheet(); X.toast('✓ Nota guardada'); X.render(); } };
  }
  function openApp(x) {
    const u = location.hostname.endsWith('github.io') ? '/nexo-apps/apps/' + x.app + '/' : 'https://nexopc.github.io/nexo-apps/apps/' + x.app + '/';
    if (window.NexoNative && NexoNative.openUrl) NexoNative.openUrl(new URL(u, 'https://nexopc.github.io').href); else location.href = u;
  }

  // devuelve true si atendió el clic
  function click(e, d, b) {
    if (!b) return false;
    const r = e.target.closest('[data-ahs]'); if (r && !e.target.closest('[data-aha]')) { sel = r.dataset.ahs; X.renderHoy(); return true; }
    const a = e.target.closest('[data-aha]'); if (!a) return false;
    const x = find(d, b, sel); if (!x) return true;
    const k = a.dataset.aha; const S = st();
    if (k === 'ok') done(d, b, x);
    else if (k === 'later') later(d, b, x);
    else if (k === 'no') { noPude(d, b, x); return true; }
    else if (k === 'time') { if (S.crono && S.crono.id === x.id) { logTime(x); X.toast('⏱ Tiempo guardado'); } else { S.crono = { id: x.id, t0: Date.now() }; X.toast('⏱ Corriendo. Toca otra vez para parar.'); } X.save(); }
    else if (k === 'note') { note(x); return true; }
    else if (k === 'app') { openApp(x); return true; }
    X.renderHoy(); return true;
  }

  // deslizar: → hecha · ← después
  let sx = 0, sy = 0, sid = null;
  document.addEventListener('touchstart', (e) => { const r = e.target.closest('[data-ahs]'); sid = r ? r.dataset.ahs : null; if (sid) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!sid || !window.AH || !AH._ctx) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) < 70 || Math.abs(dy) > 40) return;
    const [d, b] = AH._ctx; const x = find(d, b, sid); if (!x) return;
    if (dx > 0) done(d, b, x); else later(d, b, x);
    sid = null; X.renderHoy();
  }, { passive: true });

  // cuántas tareas tiene cada bloque (para la lista del día)
  const countOf = (b, d) => (window.CATS[b.cat] && window.CATS[b.cat].check ? tasksOf(b, d).length : 0);
  window.AH = { html, click, tasksOf, countOf, areaOf, scoreOf, _ctx: null };
})();
