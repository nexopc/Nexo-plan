/* NEXO PLAN 2 — Bandeja 🔔 (P3) y avisos con la app cerrada (P4, Web Push).
   - Los avisos del día (inicio y fin de bloque, cierre, tareas del colegio, “Tu día está listo”) los calcula la app
     y los sube a Supabase (tabla `avisos`); el servidor (función `push`, cada minuto) los manda a todos tus
     dispositivos activados: iPhone/iPad instalados en inicio (iOS 16.4+), Android, Mac y PC.
   - Los que piden respuesta (“¿Lo hiciste?”) se repiten máx. 2 veces (a los 10 y 20 min) si no abres la app.
   - Silencio: 10 pm – 5 am y durante el colegio.
   - Todo lo que ya pasó queda en la bandeja 🔔 (la misma que leen Harvey y el Hub).
   - Sin sesión de Google o sin internet: la bandeja funciona igual en este dispositivo. */
(function () {
  'use strict';
  const X = window.NP; const $ = X.$, esc = X.esc;
  const N = window.NexoNative || null;
  const LK = 'nexoplan.avisos';
  const FN = 'https://tfdxuqvsqdrvbgujooya.supabase.co/functions/v1/push';
  const DAYS = 7, KEEP = 7 * X.DAY, MAX = 150;
  let L; try { L = JSON.parse(localStorage.getItem(LK) || '{}'); } catch (e) { L = {}; }
  L.plan = Array.isArray(L.plan) ? L.plan : []; L.inbox = Array.isArray(L.inbox) ? L.inbox : []; L.read = L.read || {};
  const keep = () => { try { localStorage.setItem(LK, JSON.stringify(L)); } catch (e) {} };
  const nube = () => window.NEXO_NUBE || null;
  const logged = () => !!(nube() && nube().user && nube().user());

  // ---------- Plan de avisos → bandeja local + servidor ----------
  const idOf = (it) => 'p' + X.hash((it.title || '') + '|' + it.t);
  function quiet(t) {
    const d = new Date(t); const m = d.getHours() * 60 + d.getMinutes();
    if (m >= 22 * 60 || m < 5 * 60) return true; // 10 pm – 5 am
    const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    return X.blocksOf(day).some((b) => b.cat === 'colegio' && !X.pausa(b, day) && X.mins(b.s) <= m && m < X.mins(b.e)); // en clase
  }
  function settle() { // lo que ya pasó del plan entra a la bandeja
    const now = Date.now(); let moved = 0;
    L.plan = L.plan.filter((a) => { if (a.at > now) return true; if (now - a.at < KEEP && !L.inbox.some((x) => x.id === a.id)) { L.inbox.push(a); moved++; } return false; });
    L.inbox = L.inbox.filter((a) => now - a.at < KEEP).sort((a, b) => b.at - a.at).slice(0, MAX);
    if (moved) keep();
    return moved;
  }
  let lastSent = '', upT = 0;
  function plan(items) {
    const now = Date.now(); const until = now + DAYS * X.DAY;
    const P = [];
    items.forEach((it) => {
      if (!it.t || it.t <= now || it.t > until || (it.tipo !== 'dia' && quiet(it.t))) return; // “Tu día está listo” sí suena a las 4:50
      P.push({ id: idOf(it), at: it.t, titulo: String(it.title || '').slice(0, 200), cuerpo: String(it.body || '').slice(0, 1000), tipo: it.tipo || (it.acts ? 'marcar' : 'bloque'), max_reps: it.acts ? 2 : 0 });
    });
    const seen = {}; L.plan = P.filter((a) => (seen[a.id] ? false : (seen[a.id] = true))).sort((a, b) => a.at - b.at).slice(0, 600);
    settle(); keep(); upload();
  }
  function upload() {
    clearTimeout(upT);
    upT = setTimeout(async () => {
      if (N || !logged()) return;
      const sig = JSON.stringify(L.plan.map((a) => [a.id, a.at, a.titulo, a.cuerpo]));
      if (sig === lastSent) return;
      try {
        const c = await nube().client(); const now = Date.now();
        const { error } = await c.rpc('avisos_reemplazar', { desde: new Date(now + 60000).toISOString(), hasta: new Date(now + DAYS * X.DAY + X.DAY).toISOString(),
          items: L.plan.filter((a) => a.at > now + 60000).map((a) => ({ id: a.id, at: new Date(a.at).toISOString(), titulo: a.titulo, cuerpo: a.cuerpo, tipo: a.tipo, app: 'plan', url: './', max_reps: a.max_reps })) });
        if (error) throw error;
        lastSent = sig;
      } catch (e) { console.warn('avisos', e.message || e); }
    }, 3000);
  }

  // ---------- Bandeja ----------
  let remote = []; let pulling = false;
  async function pull() {
    if (N || !logged() || pulling) return; pulling = true;
    try {
      const c = await nube().client(); const now = Date.now();
      const { data, error } = await c.from('avisos').select('id,at,titulo,cuerpo,tipo,app,leido').lte('at', new Date(now).toISOString()).gte('at', new Date(now - KEEP).toISOString()).order('at', { ascending: false }).limit(MAX);
      if (error) throw error;
      remote = (data || []).map((r) => ({ id: r.id, at: new Date(r.at).getTime(), titulo: r.titulo, cuerpo: r.cuerpo, tipo: r.tipo, app: r.app, leido: r.leido }));
      remote.forEach((r) => { if (r.leido) L.read[r.id] = 1; }); keep();
      // abriste la app: deja de repetir los avisos que ya pasaron
      await c.from('avisos').update({ respondido: true }).eq('respondido', false).lte('at', new Date(now).toISOString()).gte('at', new Date(now - X.DAY).toISOString());
      refreshBell();
    } catch (e) { console.warn('bandeja', e.message || e); } finally { pulling = false; }
  }
  function all() {
    settle(); const m = {};
    L.inbox.concat(remote).forEach((a) => { if (!m[a.id] || a.app !== 'plan') m[a.id] = Object.assign({}, m[a.id] || {}, a); });
    return Object.keys(m).map((k) => m[k]).sort((a, b) => b.at - a.at);
  }
  const unread = () => all().filter((a) => !L.read[a.id] && !a.leido).length;
  function bell() { const n = unread(); return '<button class="bell" data-bell="1" aria-label="Avisos' + (n ? ', ' + n + ' sin leer' : '') + '">🔔' + (n ? '<b>' + (n > 9 ? '9+' : n) + '</b>' : '') + '</button>'; }
  function refreshBell() { const b = document.querySelector('#topRight .bell'); if (b) b.outerHTML = bell(); }
  async function markRead(ids) {
    ids.forEach((id) => { L.read[id] = 1; }); keep(); refreshBell();
    if (N || !logged() || !ids.length) return;
    try { const c = await nube().client(); await c.from('avisos').update({ leido: true, respondido: true }).in('id', ids.slice(0, 200)); } catch (e) {}
  }
  const APPC = { plan: '#00e5ff', harvey: '#b388ff', negocios: '#ff8a1f', studio: '#ff4f9a', aprende: '#ffc23d', finanzas: '#1ce783', hub: '#00e5ff' };
  function open() {
    const A = all(); const t0 = X.today().getTime();
    const grp = (a) => (a.at >= t0 ? 'Hoy' : a.at >= t0 - X.DAY ? 'Ayer' : 'Antes');
    let h = '<div class="det"><h2>🔔 Avisos</h2>';
    if (!A.length) h += '<p class="muted">Aún no hay avisos. Aquí quedan todos: los de tus bloques, los de Harvey y lo que el organizador cambie.</p>';
    else {
      h += '<button class="pill p-ok bx-all" data-bxall="1">✓ Marcar todo como leído</button>';
      let g = '';
      A.slice(0, 80).forEach((a) => {
        if (grp(a) !== g) { g = grp(a); h += '<div class="bx-g">' + g + '</div>'; }
        const r = L.read[a.id] || a.leido;
        h += '<div class="bx ' + (r ? 'r' : '') + '" style="--c:' + (APPC[a.app] || '#00e5ff') + '" data-bx="' + esc(a.id) + '"><div class="bx-t">' + esc(a.titulo) + '</div>' + (a.cuerpo ? '<div class="bx-b">' + esc(a.cuerpo).replace(/\n/g, '<br>') + '</div>' : '') + '<div class="bx-h">' + X.h12(X.hhmmOf(a.at)) + (a.app && a.app !== 'plan' ? ' · ' + esc(a.app) : '') + '</div></div>';
      });
    }
    h += '</div>';
    X.openSheet(h);
    $('#sheet').onclick = (e) => {
      if (e.target.closest('[data-bxall]')) { markRead(A.map((a) => a.id)); open(); return; }
      const x = e.target.closest('[data-bx]'); if (x) { markRead([x.dataset.bx]); x.classList.add('r'); }
    };
  }
  // un aviso al instante (organizador, Harvey…): queda en la bandeja de todos tus dispositivos, sin sonar
  async function add(o) {
    const a = { id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), at: Date.now(), titulo: String(o.titulo || '').slice(0, 200), cuerpo: String(o.cuerpo || '').slice(0, 1000), tipo: o.tipo || 'info', app: 'plan' };
    L.inbox.unshift(a); keep(); refreshBell();
    if (N || !logged()) return;
    try { const c = await nube().client(); await c.from('avisos').insert({ id: a.id, at: new Date(a.at).toISOString(), titulo: a.titulo, cuerpo: a.cuerpo, tipo: a.tipo, app: 'plan', enviado_at: new Date().toISOString(), respondido: true }); } catch (e) {}
  }

  // ---------- Activar avisos en ESTE dispositivo (Web Push) ----------
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const b64 = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, (ch) => ch.charCodeAt(0)); };
  const devName = () => { const u = navigator.userAgent; return (/iPad/.test(u) || (isIOS && !/iPhone/.test(u)) ? 'iPad' : /iPhone/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'PC Windows' : 'Navegador') + ' · ' + (/Edg\//.test(u) ? 'Edge' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : ''); };
  async function vapidKey() {
    const k = localStorage.getItem('nexoplan.vapid'); if (k) return k;
    const r = await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: nube().KEY }, body: JSON.stringify({ accion: 'vapid' }) });
    const j = await r.json(); if (!j.key) throw new Error(j.error || 'sin clave'); localStorage.setItem('nexoplan.vapid', j.key); return j.key;
  }
  async function currentSub() { if (!canPush()) return null; const reg = await navigator.serviceWorker.getRegistration(); return reg ? reg.pushManager.getSubscription() : null; }
  async function saveSub(sub) {
    const j = sub.toJSON(); const c = await nube().client();
    const { error } = await c.from('push_subs').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, device: devName() }, { onConflict: 'endpoint' });
    if (error) throw error;
  }
  async function activate() {
    if (!canPush()) { X.toast(isIOS ? 'Primero instálala: Safari → Compartir → Agregar a inicio' : 'Este navegador no recibe avisos'); return; }
    if (!logged()) { X.toast('Primero entra con Google (abajo, en Red NEXO)'); return; }
    const p = await Notification.requestPermission();
    if (p !== 'granted') { X.toast('Sin permiso no puedo avisarte. Actívalo en los ajustes del navegador.', 4000); X.render(); return; }
    try {
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(await vapidKey()) });
      await saveSub(sub); lastSent = ''; upload();
      X.toast('✅ Listo: este dispositivo recibe tus avisos', 3500);
    } catch (e) { console.warn(e); X.toast('No se pudo activar: ' + (e.message || e), 4500); }
    X.render();
  }
  async function test() {
    try {
      const t = await nube().token(); if (!t) { X.toast('Entra con Google primero'); return; }
      const r = await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: nube().KEY, Authorization: 'Bearer ' + t }, body: JSON.stringify({ accion: 'probar' }) });
      const j = await r.json(); const D = j.dispositivos || [];
      X.toast(D.length ? '📨 Enviado a ' + D.filter((x) => x.ok).length + ' de ' + D.length + ' dispositivo(s). Debe llegar en segundos.' : (j.error || 'No tienes dispositivos activados'), 4500);
    } catch (e) { X.toast('Sin conexión con el servidor de avisos'); }
  }
  async function deactivate() {
    try { const s = await currentSub(); if (s) { const ep = s.endpoint; await s.unsubscribe(); if (logged()) { const c = await nube().client(); await c.from('push_subs').delete().eq('endpoint', ep); } } X.toast('Avisos apagados en este dispositivo'); } catch (e) {}
    X.render();
  }
  let subState = null; // null = revisando · true/false
  function yoHtml() {
    let h = '<div class="sec">🔔 Avisos en este dispositivo</div><div class="card" id="avCard">';
    const perm = 'Notification' in window ? Notification.permission : 'no';
    if (isIOS && !standalone()) h += '<p><b>En iPhone/iPad los avisos llegan solo con la app instalada.</b></p><div class="step"><b>1</b><span>Abre <b>nexopc.github.io/Nexo-plan</b> en <b>Safari</b>.</span></div><div class="step"><b>2</b><span>Toca <b>Compartir</b> → <b>Agregar a inicio</b>.</span></div><div class="step"><b>3</b><span>Ábrela desde el ícono y vuelve aquí a <b>Activar avisos</b>. (Necesita iOS 16.4 o más.)</span></div>';
    else if (!canPush()) h += '<p class="muted">Este navegador no puede recibir avisos con la app cerrada. Usa Chrome, Edge o Safari actualizados. La bandeja 🔔 sí funciona.</p>';
    else if (!logged()) h += '<p class="muted">Para que te lleguen avisos con la app cerrada, primero <b>entra con Google</b> (abajo, en Red NEXO). Así el servidor sabe a qué dispositivos mandarlos.</p>';
    else if (perm === 'denied') h += '<p><b>Bloqueaste los avisos.</b></p><p class="muted">' + (isIOS ? 'Ajustes del iPhone → Notificaciones → NEXO PLAN → Permitir.' : 'Toca el candado junto a la dirección → Notificaciones → Permitir, y recarga.') + '</p>';
    else if (subState === true) h += '<div class="set-row"><span>✅ <b>Este dispositivo recibe avisos</b><br><span class="muted">' + esc(devName()) + ' · repite máx. 2 veces · silencio 10 pm–5 am y en clase</span></span></div><div class="row2"><button class="btn cy sm" data-avt="1">📨 Probar aviso</button><button class="btn alt sm" data-avoff="1">Apagar aquí</button></div>';
    else h += '<p class="muted">Te aviso al empezar cada bloque, te pregunto al terminar, “Tu día está listo” 10 min antes de levantarte y el cierre del día. Activa cada dispositivo una vez (iPhone, iPad, Android, PC, Mac).</p><button class="btn sm" data-avon="1">🔔 Activar avisos aquí</button>';
    const nx = L.plan.find((a) => a.at > Date.now());
    h += '<p class="muted" style="margin-top:8px">Próximo aviso: ' + (nx ? esc(nx.titulo) + ' · ' + X.fmtWhen(nx.at) : '—') + '</p></div>';
    if (subState === null && canPush()) currentSub().then((s) => { subState = !!s; if (s && logged()) saveSub(s).catch(() => {}); if (X.tab === 'yo') X.render(); }).catch(() => { subState = false; });
    return h;
  }
  X.hooks.yoClick.push((e) => {
    if (e.target.closest('[data-avon]')) { activate().then(() => { subState = null; }); return true; }
    if (e.target.closest('[data-avt]')) { test(); return true; }
    if (e.target.closest('[data-avoff]')) { deactivate().then(() => { subState = null; X.render(); }); return true; }
    return false;
  });

  // ---------- Conexiones ----------
  document.getElementById('topRight').addEventListener('click', (e) => { if (e.target.closest('[data-bell]')) open(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (settle()) refreshBell(); pull(); } });
  setInterval(() => { if (settle()) refreshBell(); }, 60000);
  // al tocar un aviso del sistema se abre la app con ?aviso=…
  X.hooks.boot.push(() => {
    const m = /[?&]aviso=([^&#]+)/.exec(location.search);
    if (m) { markRead([decodeURIComponent(m[1])]); history.replaceState(null, '', location.pathname + location.hash); }
    if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (ev) => { if (ev.data && ev.data.aviso) { markRead([ev.data.aviso]); pull(); } });
  });
  function onUser() { lastSent = ''; upload(); pull(); subState = null; }
  window.AV = { plan, bell, open, add, markRead, onUser, pull, unread, all, yoHtml, _L: () => L };
})();
