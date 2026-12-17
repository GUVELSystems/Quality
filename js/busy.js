/* =====================================================================
   "Se está ejecutando": que el portal nunca parezca congelado
   · Pantalla de inicio con el logo animado (al abrir y al iniciar sesión)
   · Barra de progreso arriba mientras haya peticiones al servidor
   · Botones con giro mientras su acción termina (data-action que devuelve una promesa)
   ===================================================================== */

const LOGO = "assets/guvel-logo.png";

/** Pantalla completa con el logo animado y un mensaje (reemplaza el contenido de #app o se pone encima) */
export const bootHTML = (text = "Iniciando GUVEL Quality") => `
  <div class="gq-boot" role="status" aria-live="polite">
    <div class="gq-boot-logo"><span class="gq-boot-ring"></span><span class="gq-boot-ring r2"></span><img src="${LOGO}" alt=""></div>
    <div class="gq-boot-brand">GUVEL <b>QUALITY</b></div>
    <div class="gq-boot-txt"><span class="gq-boot-msg">${text}</span><i class="gq-dots"><b></b><b></b><b></b></i></div>
    <div class="gq-boot-bar"><i></i></div>
  </div>`;

let overlay = null;
/** Cubre la pantalla con la animación (p. ej. mientras se inicia sesión) */
export function showBusy(text) {
  if (!overlay) { overlay = document.createElement("div"); overlay.className = "gq-busy-ov"; overlay.innerHTML = bootHTML(text); document.body.appendChild(overlay); requestAnimationFrame(() => overlay?.classList.add("on")); }
  else setBusyText(text);
}
export function setBusyText(text) {
  document.querySelectorAll(".gq-boot-msg").forEach((el) => { if (el.textContent !== text) { el.classList.remove("swap"); void el.offsetWidth; el.textContent = text; el.classList.add("swap"); } });
}
export function hideBusy() {
  const o = overlay; overlay = null;
  if (!o) return;
  o.classList.remove("on"); setTimeout(() => o.remove(), 260);
}

/* ---------- Barra superior: cualquier petición al servidor que tarde más de 250 ms ---------- */
let inflight = 0, showT = null, bar = null;
function barEl() {
  if (!bar) { bar = document.createElement("div"); bar.className = "gq-progress"; bar.setAttribute("aria-hidden", "true"); bar.innerHTML = "<i></i>"; document.body.appendChild(bar); }
  return bar;
}
export function busyStart() {
  inflight++;
  if (inflight === 1) { clearTimeout(showT); showT = setTimeout(() => { if (inflight > 0) { const b = barEl(); b.classList.remove("done"); b.classList.add("on"); document.documentElement.classList.add("gq-working"); } }, 250); }
}
export function busyEnd() {
  inflight = Math.max(0, inflight - 1);
  if (inflight === 0) {
    clearTimeout(showT);
    if (bar?.classList.contains("on")) { bar.classList.add("done"); setTimeout(() => { if (!inflight) bar.classList.remove("on", "done"); }, 320); }
    document.documentElement.classList.remove("gq-working");
  }
}
/** Envuelve una promesa para que se vea la barra mientras corre */
export function track(p) { busyStart(); return Promise.resolve(p).finally(busyEnd); }

// Todas las peticiones (Supabase, funciones de correo, archivos) pasan por fetch
if (!window.__gqFetchWrapped && window.fetch) {
  window.__gqFetchWrapped = true;
  const orig = window.fetch.bind(window);
  window.fetch = (...args) => {
    const url = String(args[0]?.url || args[0] || "");
    if (/^(data|blob):/.test(url) || /\/realtime\//.test(url)) return orig(...args);   // locales o en vivo: no cuentan
    busyStart();
    return orig(...args).finally(busyEnd);
  };
}

/** Marca un botón como ocupado mientras corre su acción (giro + deshabilitado), y lo libera al final */
export function busyButton(el, p) {
  if (!el || !p?.then) return p;
  let mine = false;
  const t = setTimeout(() => { if (document.querySelector(".overlay")) return;   // abrió un diálogo: no es "trabajo" todavía
    mine = true; el.classList.add("is-busy"); el.setAttribute("aria-busy", "true"); if ("disabled" in el) el.disabled = true; }, 120);
  return p.finally(() => { clearTimeout(t); if (!mine) return; el.classList.remove("is-busy"); el.removeAttribute("aria-busy"); if ("disabled" in el) el.disabled = false; });
}
