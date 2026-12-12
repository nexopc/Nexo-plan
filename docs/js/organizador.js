/* NEXO PLAN 2 — Organizador automático (P2). Corre solo, sin IA y sin pedir permiso; deja ↩ Deshacer.
   Reglas (acordadas con Cristóbal el 12 dic 2026):
   1. No toca: colegio, dormir, rutina, ejercicio, bloques 🔒, bloques ya empezados o ya marcados.
   2. La agenda manda: una cita 🔒 recorta el bloque que se le cruza.
   3. Proyecto pausado (p. ej. NEXO PC) → sus bloques quedan Libres.
   4. Cada área necesita = suma de minutos de sus tareas (importancia × urgencia). Si no le cabe:
      a) toma minutos de áreas que hoy no tienen tareas, sin bajar de sus horas seguras de la semana;
      b) usa ratos Libres solo para tareas 🔴 (puntaje ≥ 20).
   5. Un bloque sin tareas se queda igual (solo cede tiempo si otra área lo necesita).
   6. Lo que no cupo (lo de menor puntaje) pasa a mañana y se avisa.
   7. Sábado y domingo: si a un área le faltan horas seguras de la semana, se compensan en ratos Libres.
   Cuándo corre: 10 min antes de levantarte (clases 4:50 · vacaciones 8:50), al cambiar tareas o la agenda,
   cada 5 min mientras la app está abierta, y desde las 21:00 arma también el día siguiente. */
(function () {
  'use strict';
  const X = window.NP; const $ = X.$, esc = X.esc;
  const FIXED = ['colegio', 'dormir', 'ejercicio', 'rutina', 'ocupado', 'trabajo'];
  const isArea = (cat) => !!(window.CATS[cat] && CATS[cat].check && !FIXED.includes(cat));
  const AREAS = () => Object.keys(CATS).filter(isArea);
  const hm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const r15 = (m) => Math.ceil(m / 15) * 15;
  const hrs = (m) => { const h = Math.round(m / 6) / 10; return (h % 1 ? h.toFixed(1) : String(h)).replace('.', ',') + ' h'; };
  const nm = (cat) => CATS[cat].n.replace(' de marketing', '').replace('Tareas del colegio', 'Tareas');

  // ---------- Ajustes (se sincronizan con el resto de NEXO PLAN) ----------
  function cfg() {
    const S = X.S; S.org2 = S.org2 || {}; const c = S.org2;
    if (c.on == null) c.on = true;
    c.wake = c.wake || { clases: '05:00', vac: '09:00' };
    c.areas = c.areas || {};
    AREAS().forEach((a) => { if (!c.areas[a]) { const p = Math.round(baseWeek(a) * 2) / 2; c.areas[a] = { seg: Math.round(p) / 2, esp: p }; } });
    S.org = S.org || {}; return c;
  }
  // horas por semana del horario base (para los valores iniciales de seguras / esperadas)
  function baseWeek(a) {
    const mon = X.addDays(X.today(), 1 - X.dow(X.today())); let m = 0;
    for (let k = 0; k < 7; k++) { const d = X.addDays(mon, k); X.blocksOf(d).forEach((b) => { if (b.cat === a && !X.pausa(b, d)) m += X.mins(b.e) - X.mins(b.s); }); }
    return m / 60;
  }
  const wakeOf = (d) => cfg().wake[X.modoOn(X.iso(d)) === 'vacaciones' ? 'vac' : 'clases'];
  const armAt = (d) => X.atTime(d, wakeOf(d)) - 10 * 60000; // 10 min antes de levantarte
  const paused = (cat) => CATS[cat].project === cat && X.isPaused && X.isPaused(cat);

  // minutos de un área en la semana de d: plan total, hechos y lo que falta por delante
  // gave: lo que ya pasó sin marcar cuenta como hecho (solo ✕ No pude resta) — para compensar sin comerse tus ratos libres
  function weekStats(a, d, gave) {
    const mon = X.addDays(d, 1 - X.dow(d)); const nowT = Date.now(); let plan = 0, done = 0, ahead = 0;
    for (let k = 0; k < 7; k++) {
      const dd = X.addDays(mon, k); const di = X.iso(dd);
      X.blocksOf(dd).forEach((b) => {
        if (b.cat !== a || X.pausa(b, dd)) return; const len = X.mins(b.e) - X.mins(b.s); plan += len;
        const st = X.blockState(di, b.id); if (st === 'ok') done += len; else if (st === 'half') done += len / 2;
        else if (X.atTime(dd, b.s) > nowT) ahead += len;
        else if (gave && st !== 'no') done += len;
      });
    }
    return { plan, done, ahead };
  }

  // tareas de un área (sin las que el organizador ya mandó a mañana)
  // cada tarea cuenta para UNA sola área (p. ej. una tarea de Edición no suma también a Video de cliente)
  const canon = (a) => (isArea(a) ? a : AREAS().find((c) => CATS[c].project === a) || 'tareas');
  function areaTasks(cat, d) {
    if (!window.AH || !window.PR) return [];
    const B = PR.store();
    return AH.tasksOf({ cat, id: '*' }, d).filter((x) => (x.kind === 'mision' ? (x.app === 'studio' ? 'cliente' : 'agencia') === cat : canon(AH.areaOf(B.get('tareas', x.id) || {})) === cat));
  }
  const same = (A, B) => A.length === B.length && A.every((a, i) => a.s === B[i].s && a.e === B[i].e && a.cat === B[i].cat && a.title === B[i].title);
  const strip = (b) => { const o = { s: b.s, e: b.e, cat: b.cat, title: b.title }; if (b.fijo) o.fijo = true; if (b.was) o.was = b.was; return o; };

  // ---------- El cálculo de un día ----------
  function compute(d) {
    const S = X.S; const c = cfg(); const di = X.iso(d); const isT = di === X.iso(X.today());
    const now = isT ? X.nowMin() + 5 : (di < X.iso(X.today()) ? 24 * 60 : -1);
    const rec = S.org[di];
    const cur = X.blocksOf(d).map(strip);
    const base = rec && rec.out && same(cur, rec.out) ? rec.base : cur;
    // lo que el organizador mandó a mañana la vez pasada vuelve a contar
    const prevLeft = (rec && rec.left) || []; const later = S.later || {};
    const saved = {}; prevLeft.forEach((id) => { if (later[id] === di + '|*') { saved[id] = later[id]; delete later[id]; } });
    let L = base.map((b) => ({ s: X.mins(b.s), e: X.mins(b.e), cat: b.cat, title: b.title, fijo: b.fijo, was: b.was, id: X.dow(d) + '-' + b.s }));
    const msgs = []; const isClass = (b) => /\bclases?\b/i.test(b.title || ''); // “Inglés (clase)”: es una clase de verdad, no se mueve
    const locked = (b) => b.fijo || X.isFijo(b) || isClass(b) || !isArea(b.cat) || b.s < now || !!X.blockState(di, b.id) || !!X.pausa({ cat: b.cat }, d);
    const loss = {}; const lose = (a, m, why) => { const o = loss[a] = loss[a] || { m: 0, why: new Set() }; o.m += m; o.why.add(why); };
    const flexible = (b) => !locked(b);

    // 1) proyecto pausado → Libre
    L.forEach((b) => { if (flexible(b) && paused(b.cat)) { msgs.push(nm(b.cat) + ' está pausado: ' + X.h12(hm(b.s)) + ' queda libre'); b.cat = 'libre'; b.title = 'Libre'; } });

    // 2) la agenda manda: las citas recortan los bloques flexibles y los Libres
    const citas = (S.agenda || []).filter((x) => x.kind === 'cita' && !x.done && X.iso(new Date(x.start)) === di)
      .map((x) => ({ s: X.mins(X.hhmmOf(x.start)), e: Math.min(24 * 60, X.mins(X.hhmmOf(x.end || x.start + 3600000)) || 24 * 60), t: x.title }));
    citas.forEach((ci) => {
      const out = [];
      L.forEach((b) => {
        if ((!flexible(b) && b.cat !== 'libre') || b.s < now || b.e <= ci.s || b.s >= ci.e) { out.push(b); return; }
        const lost = Math.min(b.e, ci.e) - Math.max(b.s, ci.s);
        if (b.s < ci.s && ci.s - b.s >= 15) out.push(Object.assign({}, b, { e: ci.s }));
        if (b.e > ci.e && b.e - ci.e >= 15) out.push(Object.assign({}, b, { s: ci.e, id: X.dow(d) + '-' + hm(ci.e) }));
        if (b.cat !== 'libre') lose(b.cat, lost, 'por tu cita “' + ci.t + '”');
      });
      L = out.sort((a, b) => a.s - b.s);
    });

    // 3) cuánto necesita y cuánto tiene cada área hoy
    const cap = (a) => L.filter((b) => b.cat === a && b.e > now && !X.pausa(b, d)).reduce((s, b) => s + b.e - Math.max(b.s, now), 0);
    const T = {}; const need = {}; const urg = {};
    AREAS().forEach((a) => { if (paused(a)) return; T[a] = areaTasks(a, d); need[a] = T[a].reduce((s, t) => s + (Number(t.min) || 30), 0); urg[a] = T[a].filter((t) => t.s >= 20).reduce((s, t) => s + (Number(t.min) || 30), 0); });
    const W = {}; Object.keys(T).forEach((a) => { W[a] = weekStats(a, d); });
    const floorLeft = (a) => Math.max(0, W[a].plan - (c.areas[a] ? c.areas[a].seg : 0) * 60); // cuánto puede ceder esta semana

    // mueve `take` minutos del bloque donante al área `a` (pegado a un bloque de `a` si se puede)
    function give(donor, a, take, why) {
      const i = L.indexOf(donor);
      const prev = L[i - 1], next = L[i + 1];
      const tag = nm(a) + (why === 'urg' ? ' · tarea 🔴' : '');
      if (take >= donor.e - donor.s) { donor.cat = a; donor.title = tag; return; }
      if (next && next.cat === a && next.s === donor.e && flexible(next)) { donor.e -= take; next.s -= take; return; }
      if (prev && prev.cat === a && prev.e === donor.s && flexible(prev)) { donor.s += take; prev.e += take; return; }
      const nb = { s: donor.e - take, e: donor.e, cat: a, title: tag }; donor.e -= take; L.splice(i + 1, 0, nb);
    }
    const MAX_GROW = 120; // un área gana máx. 2 h al día; lo demás pasa a mañana (no te desarmo el día)
    const order = Object.keys(T).filter((a) => need[a] > cap(a)).sort((x, y) => urg[y] - urg[x] || need[y] - need[x]);
    order.forEach((a) => {
      const has = L.some((b) => b.cat === a && !X.pausa(b, d));
      let deficit = Math.min(MAX_GROW, r15((has ? need[a] : urg[a]) - cap(a))); if (deficit <= 0) return; let got = 0; // sin bloque hoy: solo lo 🔴 gana tiempo
      const blocksA = () => L.filter((b) => b.cat === a);
      const dist = (b) => Math.min.apply(null, blocksA().map((x) => Math.min(Math.abs(x.s - b.e), Math.abs(b.s - x.e))).concat([9999]));
      // a) áreas sin necesidad hoy (con sobrante), sin bajar de sus horas seguras
      const donors = L.filter((b) => flexible(b) && b.cat !== a && T[b.cat] && cap(b.cat) > need[b.cat]).sort((x, y) => dist(x) - dist(y) || y.s - x.s);
      for (const b of donors) {
        if (deficit <= 0) break;
        const spare = Math.min(cap(b.cat) - need[b.cat], floorLeft(b.cat), b.e - Math.max(b.s, now));
        const take = Math.min(deficit, Math.floor(spare / 15) * 15); if (take < 15) continue;
        const from = b.cat; give(b, a, take, 'need'); W[from].plan -= take; deficit -= take; got += take;
        lose(from, take, need[from] ? 'le sobra tiempo hoy' : 'hoy no tiene tareas');
      }
      // b) ratos Libres, solo para tareas 🔴
      let ud = Math.min(deficit, r15(urg[a] - (cap(a))));
      if (ud > 0) {
        const libres = L.filter((b) => b.cat === 'libre' && b.s >= now && b.e - b.s >= 15).sort((x, y) => dist(x) - dist(y) || x.s - y.s);
        for (const b of libres) {
          if (ud <= 0) break; const take = Math.min(ud, Math.floor((b.e - b.s) / 15) * 15); if (take < 15) continue;
          give(b, a, take, 'urg'); ud -= take; deficit -= take; got += take;
        }
      }
      if (got) { const top = T[a].find((t) => t.s >= 20) || T[a][0]; msgs.push(nm(a) + ' +' + got + ' min' + (top ? ': “' + top.title + '” es ' + (top.s >= 20 ? '🔴' : 'prioridad ' + top.s) : '')); }
    });

    // 4) fin de semana: compensar horas seguras que faltan, en ratos Libres
    if (X.dow(d) >= 6) {
      const G = {}; Object.keys(T).forEach((a) => { G[a] = weekStats(a, d, true); });
      const missOf = (a) => (c.areas[a] ? c.areas[a].seg : 0) * 60 - G[a].done - G[a].ahead;
      Object.keys(T).sort((x, y) => missOf(y) - missOf(x)).forEach((a) => { W[a] = G[a];
        const seg = (c.areas[a] ? c.areas[a].seg : 0) * 60; let miss = Math.floor((seg - W[a].done - W[a].ahead) / 15) * 15; if (miss < 15) return; let got = 0;
        L.filter((b) => b.cat === 'libre' && b.s >= now && b.e - b.s >= 30).forEach((b) => {
          if (miss < 15 || b.cat !== 'libre') return; const take = Math.min(miss, Math.floor((b.e - b.s) / 15) * 15); if (take < 15) return;
          give(b, a, take, 'need'); miss -= take; got += take; W[a].ahead += take;
        });
        if (got) msgs.push(nm(a) + ' +' + got + ' min para completar tus horas seguras de la semana');
      });
    }

    Object.keys(loss).forEach((a) => { msgs.push(nm(a) + ' −' + loss[a].m + ' min (' + Array.from(loss[a].why).join(', ') + ')'); });
    // 5) unir bloques iguales seguidos y quitar los muy cortos
    L.sort((a, b) => a.s - b.s);
    const M = []; L.forEach((b) => { const p = M[M.length - 1]; if (p && p.cat === b.cat && p.e === b.s && flexible(p) && flexible(b) && b.cat !== 'libre') { p.e = b.e; return; } if (b.e - b.s >= 5) M.push(b); });

    // 6) lo que no cupo → mañana (lo de menor puntaje)
    const left = [];
    if (isT || di > X.iso(X.today())) Object.keys(T).forEach((a) => {
      let room = M.filter((b) => b.cat === a && b.e > now).reduce((s, b) => s + b.e - Math.max(b.s, now), 0) + 15; // 15 min de tolerancia: los tiempos son estimados
      if (!M.some((b) => b.cat === a && !X.pausa(b, d))) return; // sin bloque hoy: espera su día (o un rato libre)
      T[a].forEach((t) => { const m = Number(t.min) || 30; if (room >= m) room -= m; else if (t.kind === 'task') left.push({ id: t.id, title: t.title, s: t.s, a }); });
    });
    Object.keys(saved).forEach((id) => { later[id] = saved[id]; }); // se restaura; apply() decide
    const out = M.map((b) => strip({ s: hm(b.s), e: hm(b.e), cat: b.cat, title: b.title, fijo: b.fijo, was: b.was }));
    const sig = JSON.stringify([out, left.map((x) => x.id)]);
    const rank = (m) => (/ \+\d/.test(m) ? 0 : / −\d/.test(m) ? 1 : 2);
    return { di, base, cur, out, msgs: Array.from(new Set(msgs)).sort((x, y) => rank(x) - rank(y)), left, sig, prevLeft };
  }

  // ---------- Aplicar (con deshacer) ----------
  let busy = false;
  function run(d, opt) {
    opt = opt || {}; const c = cfg(); if (!c.on && !opt.force) return null;
    if (!window.AH || !window.PR) return null;
    if (busy) return null; busy = true;
    try {
      const S = X.S; const di = X.iso(d); const rec = S.org[di];
      const R = compute(d);
      if (rec && rec.undone && !opt.force && rec.sig === R.sig) return null; // lo deshiciste: no lo repito si nada cambió
      if (rec && !opt.force && rec.sig === R.sig && same(R.cur, R.out)) return rec; // ya está así
      const changed = !same(R.cur, R.out);
      if (changed || (rec && JSON.stringify(rec.left || []) !== JSON.stringify(R.left.map((x) => x.id)))) S.orgUndo = { di, dayEdit: S.dayEdit[di] ? JSON.parse(JSON.stringify(S.dayEdit[di])) : null, later: JSON.parse(JSON.stringify(S.later || {})), rec: rec ? JSON.parse(JSON.stringify(rec)) : null };
      S.later = S.later || {};
      R.prevLeft.forEach((id) => { if (S.later[id] === di + '|*') delete S.later[id]; });
      R.left.forEach((x) => { S.later[x.id] = di + '|*'; });
      const baseEdit = rec && rec.out && same(R.cur, rec.out) ? !!rec.baseEdit : !!S.dayEdit[di];
      if (same(R.base, R.out)) { if (!baseEdit) delete S.dayEdit[di]; else S.dayEdit[di] = R.out; }
      else S.dayEdit[di] = R.out;
      const first = !rec || rec.day !== di;
      S.org[di] = { day: di, at: Date.now(), base: R.base, baseEdit, out: R.out, msgs: changed || !rec ? R.msgs : (rec.msgs || []), left: R.left.map((x) => x.id), leftT: R.left.map((x) => x.title), sig: R.sig };
      // limpia días viejos
      Object.keys(S.org).forEach((k) => { if (k < X.iso(X.addDays(X.today(), -7))) delete S.org[k]; });
      X.save(); X.scheduleNotifs();
      if (changed && !first && !opt.quiet && di === X.iso(X.today())) {
        const txt = R.msgs.slice(0, 2).join(' · ') || 'ajusté tus bloques';
        X.toast('⚡ Reorganicé tu día: ' + txt, 4500);
        if (window.AV) AV.add({ titulo: '⚡ Reorganicé tu día', cuerpo: R.msgs.join('\n') || txt, tipo: 'organizador' });
      }
      if (R.left.length && !opt.quiet && (first || (rec && JSON.stringify(rec.left) !== JSON.stringify(R.left.map((x) => x.id)))) && window.AV)
        AV.add({ titulo: '📦 No cupo ' + (di === X.iso(X.today()) ? 'hoy' : X.fmtShort(d)) + ': pasa a mañana', cuerpo: R.left.map((x) => x.title + ' (' + x.s + ')').join(', '), tipo: 'organizador' });
      return S.org[di];
    } catch (e) { console.error('organizador', e); return null; } finally { busy = false; }
  }
  function undo() {
    const S = X.S; const u = S.orgUndo; if (!u) { X.toast('No hay nada que deshacer'); return; }
    if (u.dayEdit) S.dayEdit[u.di] = u.dayEdit; else delete S.dayEdit[u.di];
    S.later = u.later || {};
    const cur = X.blocksOf(X.parseIso(u.di)).map(strip);
    const R = compute(X.parseIso(u.di));
    S.org[u.di] = Object.assign({}, u.rec || {}, { day: u.di, undone: true, sig: R.sig, out: cur, base: cur, baseEdit: !!S.dayEdit[u.di], msgs: [], left: [], leftT: [] });
    S.orgUndo = null; X.save(); X.scheduleNotifs(); X.render(); X.toast('↩ Listo: tu día quedó como estaba');
  }

  // ---------- Cuándo corre ----------
  let tmr = 0;
  function tick(reason) {
    clearTimeout(tmr);
    tmr = setTimeout(() => {
      const c = cfg(); if (!c.on) return;
      const t = X.today(); const nowT = Date.now(); let any = false;
      if (nowT >= armAt(t) && !X.tripOf(X.iso(t))) { const r = run(t, { quiet: reason === 'boot' }); any = any || !!r; }
      if (X.nowMin() >= 21 * 60) { const m = X.addDays(t, 1); if (!X.tripOf(X.iso(m))) run(m, { quiet: true }); }
      if (any) refreshWhenFree(0);
    }, reason === 'boot' ? 700 : 2500);
  }
  // vuelve a pintar Mi día en cuanto no haya una ventana abierta encima (máx. 2 min esperando)
  function refreshWhenFree(n) {
    if (X.tab !== 'hoy' || X.hoyView !== 'dia') return;
    if ($('#sheet').classList.contains('hidden') && $('#page').classList.contains('hidden')) { X.renderHoy(); return; }
    if (n < 120) setTimeout(() => refreshWhenFree(n + 1), 1000);
  }
  X.hooks.boot.push(() => {
    cfg();
    tick('boot');
    if (window.PR && PR.ready) PR.ready.then(() => { try { PR.store().subscribe('*', (col) => { if (['tareas', 'proyectos', 'misiones'].includes(col)) tick('tareas'); }); } catch (e) {} tick('boot'); });
    setInterval(() => tick('reloj'), 5 * 60000);
  });
  X.hooks.changed.push(() => tick('cambio'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick('volver'); });

  // aviso "Tu día está listo" 10 min antes de levantarte (lo manda el servidor aunque la app esté cerrada)
  X.hooks.notif.push((push, now, t0) => {
    if (!cfg().on) return;
    for (let k = 0; k < 7; k++) {
      const d = X.addDays(t0, k); if (X.tripOf(X.iso(d))) continue;
      const first = X.blocksOf(d).find((b) => isArea(b.cat) && !X.pausa(b, d) && X.atTime(d, b.s) > armAt(d));
      push(armAt(d), '', '☀️ Tu día está listo', (first ? 'Primero: ' + first.title + ' a las ' + X.h12(first.s) + '. ' : '') + 'Abre NEXO PLAN: ya acomodé tus bloques según tus tareas.', { tipo: 'dia' });
    }
  });

  // ---------- Tarjeta en Mi día ----------
  function hoyHtml(d) {
    const di = X.iso(d); if (di < X.iso(X.today())) return '';
    const c = cfg(); const rec = X.S.org[di];
    if (!c.on) return '<div class="org off"><span>⚡ Organizador apagado</span><button class="pill p-time" data-orgr="1">⚡ Organizar ahora</button></div>';
    let h = '<div class="org">';
    if (rec && rec.msgs && rec.msgs.length && !rec.undone) {
      h += '<div class="org-h">⚡ Acomodé tu día <span>· ' + X.h12(X.hhmmOf(rec.at)) + '</span></div><ul class="org-m">' + rec.msgs.slice(0, 5).map((m) => '<li>' + esc(m) + '</li>').join('') + '</ul>';
    } else if (rec && rec.undone) h += '<div class="org-h">↩ Dejé tu día como estaba</div>';
    else if (rec) h += '<div class="org-h">⚡ Tu día ya está en orden <span>· revisé ' + X.h12(X.hhmmOf(rec.at)) + '</span></div>';
    else h += '<div class="org-h">⚡ Armo este día ' + (di === X.iso(X.today()) ? 'a las ' + X.h12(X.hhmmOf(armAt(d))) : 'mañana a las ' + X.h12(X.hhmmOf(armAt(d)))) + '</div>';
    if (rec && rec.leftT && rec.leftT.length) h += '<div class="org-l">📦 No cupo, pasa a mañana: ' + rec.leftT.slice(0, 4).map(esc).join(', ') + (rec.leftT.length > 4 ? '…' : '') + '</div>';
    h += '<div class="org-a">' + (X.S.orgUndo && X.S.orgUndo.di === di ? '<button class="pill p-later" data-orgu="1">↩ Deshacer</button>' : '') + '<button class="pill p-time" data-orgr="1">⚡ Reorganizar</button></div></div>';
    return h;
  }
  function hoyClick(e, d) {
    if (e.target.closest('[data-orgu]')) { undo(); return true; }
    if (e.target.closest('[data-orgr]')) {
      const di = X.iso(d); if (X.S.org[di]) delete X.S.org[di].undone;
      const r = run(d, { force: true, quiet: true }); X.render();
      X.toast(r && r.msgs && r.msgs.length ? '⚡ ' + r.msgs[0] : '⚡ Revisado: tu día ya está en orden', 3500); return true;
    }
    return false;
  }

  // ---------- Yo › Organizador y áreas ----------
  const step = (v, k) => Math.max(0, Math.round((v + k) * 2) / 2);
  X.hooks.yo.push(() => {
    const c = cfg(); const t = X.today();
    let h = '<div class="sec">⚡ Organizador y áreas</div><div class="card">';
    h += '<div class="set-row"><span><b>Organizar mi día solo</b><br><span class="muted">Ajusta tus bloques según tus tareas, con ↩ deshacer</span></span><button class="sw ' + (c.on ? 'on' : '') + '" data-orgon="1"></button></div>';
    [['clases', '🏫 Me levanto (clases)'], ['vac', '🏖️ Me levanto (vacaciones)']].forEach(([k, l]) => {
      h += '<div class="set-row"><span>' + l + '<br><span class="muted">armo el día a las ' + X.h12(hm(X.mins(c.wake[k]) - 10)) + '</span></span><span class="stp"><button class="pm m" data-wk2="' + k + '|-15">−</button><b>' + X.h12(c.wake[k]) + '</b><button class="pm p" data-wk2="' + k + '|15">+</button></span></div>';
    });
    h += '<p class="muted" style="margin:10px 0 6px"><b>Horas seguras</b>: lo mínimo de la semana; nunca te las quito. <b>Esperadas</b>: lo ideal. Barra = hechas esta semana.</p>';
    AREAS().forEach((a) => {
      const ar = c.areas[a] || { seg: 0, esp: 0 }; const w = weekStats(a, t); const col = CATS[a].color;
      if (paused(a)) { h += '<div class="ar-row" style="--c:' + col + '"><div class="ar-n">' + esc(nm(a)) + ' <span class="muted">⏸ pausado</span></div></div>'; return; }
      const pct = ar.esp ? Math.min(100, Math.round(w.done / 60 / ar.esp * 100)) : 0; const segP = ar.esp ? Math.min(100, ar.seg / ar.esp * 100) : 0;
      h += '<div class="ar-row" style="--c:' + col + '"><div class="ar-n">' + esc(nm(a)) + ' <span class="muted">· hechas ' + hrs(w.done) + ' de ' + hrs(w.plan) + ' en el horario</span></div>' +
        '<div class="ar-bar"><i style="width:' + pct + '%"></i><em style="left:' + segP + '%"></em></div>' +
        '<div class="ar-c"><span>Seguras</span><span class="stp"><button class="pm m" data-ar="' + a + '|seg|-0.5">−</button><b>' + String(ar.seg).replace('.', ',') + ' h</b><button class="pm p" data-ar="' + a + '|seg|0.5">+</button></span>' +
        '<span>Esperadas</span><span class="stp"><button class="pm m" data-ar="' + a + '|esp|-0.5">−</button><b>' + String(ar.esp).replace('.', ',') + ' h</b><button class="pm p" data-ar="' + a + '|esp|0.5">+</button></span></div></div>';
    });
    h += '<div class="row2"><button class="btn cy sm" data-orgnow="1">⚡ Organizar hoy ahora</button></div></div>';
    return h;
  });
  X.hooks.yoClick.push((e) => {
    const c = cfg();
    if (e.target.closest('[data-orgon]')) { c.on = !c.on; X.save(); X.render(); X.toast(c.on ? '⚡ Organizador encendido' : 'Organizador apagado: tu horario queda fijo'); if (c.on) tick('cambio'); return true; }
    const w = e.target.closest('[data-wk2]'); if (w) { const [k, v] = w.dataset.wk2.split('|'); const m = Math.min(12 * 60, Math.max(3 * 60, X.mins(c.wake[k]) + Number(v))); c.wake[k] = hm(m); X.save(); X.scheduleNotifs(); X.render(); return true; }
    const a = e.target.closest('[data-ar]'); if (a) {
      const [ar, f, v] = a.dataset.ar.split('|'); const o = c.areas[ar] = c.areas[ar] || { seg: 0, esp: 0 };
      o[f] = Math.min(60, step(o[f], Number(v))); if (o.seg > o.esp) { if (f === 'seg') o.esp = o.seg; else o.seg = o.esp; }
      X.save(); X.render(); return true;
    }
    if (e.target.closest('[data-orgnow]')) { const di = X.iso(X.today()); if (X.S.org[di]) delete X.S.org[di].undone; const r = run(X.today(), { force: true, quiet: true }); X.setTab('hoy'); X.toast(r && r.msgs && r.msgs.length ? '⚡ ' + r.msgs[0] : '⚡ Tu día ya está en orden', 3500); return true; }
    return false;
  });

  window.ORG = { run, undo, compute, hoyHtml, hoyClick, cfg, weekStats, armAt, AREAS };
})();
