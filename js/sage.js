/* =====================================================================
   Capa "Sage-Style" sobre GUVEL Quality (solo comportamiento de la interfaz)
   · Barra de módulos visible en la parte superior (se arma con los mismos
     mosaicos y permisos que ya calcula main.js para el menú desplegable)
   · Ajustes: Reduce motion y "Probar como" (solo modo demo)
   · Transiciones: skeleton al cambiar de módulo, título con blur, tema con cross-fade
   · Despedida al cerrar sesión
   ===================================================================== */
import * as db from "./db.js";
import { current } from "./router.js";
import { onAfterRender } from "./router.js";
import { icon } from "./icons.js";
import { on, confirmDialog, toast } from "./ui.js";
import { ROLES } from "./constants.js";
import { esc } from "./utils.js";

const LS_RM = "gq-reduce-motion";
export const motionOn = () => localStorage.getItem(LS_RM) !== "1" && !matchMedia("(prefers-reduced-motion: reduce)").matches;
const applyMotion = () => document.documentElement.classList.toggle("rm", !motionOn());
applyMotion();

/* ------------------------- Cursor: punto neón azul ------------------------- */
const LS_NEON = "gq-neon-cursor";
const neonOn = () => localStorage.getItem(LS_NEON) !== "0" && matchMedia("(pointer: fine)").matches;
const Neon = {
  el: null,
  start() {
    if (this.el) return;
    this.el = Object.assign(document.createElement("div"), { id: "neonCursor", className: "hide" });
    this.el.setAttribute("aria-hidden", "true");
    document.body.appendChild(this.el);
    const HOT = 'a, button, select, summary, label, [role="button"], [data-action], .ws-tile, .slot, input[type="checkbox"], input[type="radio"], tr[data-action]';
    document.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      this.el.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
      this.el.classList.remove("hide");
      this.el.classList.toggle("hover", !!e.target.closest?.(HOT));
    }, { passive: true });
    document.addEventListener("pointerdown", () => this.el.classList.add("down"));
    document.addEventListener("pointerup", () => this.el.classList.remove("down"));
    document.documentElement.addEventListener("pointerleave", () => this.el.classList.add("hide"));
    window.addEventListener("blur", () => this.el.classList.add("hide"));
  },
  apply() { document.documentElement.classList.toggle("neon", neonOn()); if (neonOn()) this.start(); },
};
Neon.apply();

/* ------------------------- Barra de módulos ------------------------- */
let lastWs = null;
function buildModBar() {
  const top = document.querySelector(".topbar"), menu = document.getElementById("wsMenu");
  if (!top || !menu) return;
  let bar = document.getElementById("modBar");
  if (!bar) { bar = document.createElement("nav"); bar.id = "modBar"; bar.setAttribute("aria-label", "Módulos"); top.querySelector(".brand").after(bar); }
  // Los mosaicos del menú ya respetan el rol (visibleMenu / configMenu de main.js): se reutilizan tal cual
  const groups = []; let cur = null;
  [...menu.children].forEach((el) => {
    if (el.classList.contains("menu-sep")) { cur = { label: el.textContent.trim(), tiles: [] }; groups.push(cur); }
    else if (cur) cur.tiles.push(...el.querySelectorAll(".ws-tile"));
  });
  const c = current();
  bar.innerHTML = groups.map((g, i) => {
    const isCfg = /config/i.test(g.label);
    const tiles = isCfg ? g.tiles.slice(0, 1) : g.tiles;   // Configuración: un solo icono; sus pestañas salen abajo
    return (i ? '<span class="mod-sep"></span>' : "") + tiles.map((t) => {
      const base = t.getAttribute("aria-label");
      const label = isCfg ? "Configuración" : /control/i.test(g.label) ? `Quality Control · ${base}` : base;
      const active = isCfg ? c.ws === "config" : t.classList.contains("active");
      return `<a href="${t.getAttribute("href")}" class="ws-tile ${active ? "active" : ""}" aria-label="${esc(label)}">${isCfg ? icon("tag") : t.querySelector("svg").outerHTML}</a>`;
    }).join("");
  }).join("");
  top.classList.toggle("no-tabs", !document.getElementById("navTabs")?.children.length);
}

/* ------------------------- Transiciones ------------------------- */
function afterRender() {
  buildModBar();
  const c = current(), view = document.getElementById("view"), head = document.getElementById("pageHead");
  if (!view) return;
  const changedWs = lastWs !== null && lastWs !== c.ws; lastWs = c.ws;
  if (head && motionOn()) { head.classList.remove("head-in"); void head.offsetWidth; head.classList.add("head-in"); }
  if (changedWs && motionOn()) {
    view.classList.add("skel");
    setTimeout(() => { view.classList.remove("skel"); view.classList.remove("view-enter"); void view.offsetWidth; view.classList.add("view-enter"); }, 300);
  }
  const s = document.getElementById("gsearch");
  if (s && !s.dataset.sage) {
    s.dataset.sage = "1"; s.placeholder = "Search or ask Yume AI...";
    s.insertAdjacentHTML("afterend", `<kbd>${/mac/i.test(navigator.platform) ? "⌘K" : "Ctrl K"}</kbd>`);
  }
  const chip = document.querySelector(".user-chip");
  if (chip && !chip.dataset.sage) { chip.dataset.sage = "1"; chip.setAttribute("role", "button"); chip.tabIndex = 0; chip.title = "Ajustes"; chip.addEventListener("click", openSettings); }
}
// Los imports se evalúan antes que el cuerpo de main.js: se registra en el siguiente turno para correr
// DESPUÉS de renderNav (que llena el menú) y para que nuestro "logout" reemplace al original.
setTimeout(() => { onAfterRender(afterRender); afterRender(); on("logout", logout); }, 0);

// Cross-fade del tema (el cambio en sí lo hace main.js)
document.addEventListener("click", (e) => {
  if (e.target.closest('[data-action="theme"]') && motionOn()) { const r = document.documentElement; r.classList.add("theming"); setTimeout(() => r.classList.remove("theming"), 320); }
}, true);
// ⌘K / Ctrl+K: buscar o preguntar a Yume
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { const s = document.getElementById("gsearch"); if (s) { e.preventDefault(); s.focus(); s.select(); } }
});

/* ------------------------- Ajustes ------------------------- */
function openSettings(e) {
  e?.stopPropagation();
  document.querySelector(".gq-pop")?.remove();
  const p = db.state.profile, r = document.querySelector(".user-chip").getBoundingClientRect();
  const pop = document.createElement("div"); pop.className = "gq-pop"; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", "Ajustes");
  pop.style.top = r.bottom + 10 + "px"; pop.style.right = Math.max(10, innerWidth - r.right) + "px";
  const people = db.rows("profiles").filter((x) => x.active && x.company_id);
  pop.innerHTML = `<h4>${esc(p.full_name)}</h4><p class="sub">${esc(ROLES[p.role] || p.role)}${db.state.demo ? " · modo demo local" : ""}</p>
    <div class="gq-row"><div class="t"><b>Cursor neón</b><span>Punto azul luminoso en lugar de la flecha del mouse.</span></div><button class="gq-tgl ${neonOn() ? "on" : ""}" data-gq="neon" role="switch" aria-checked="${neonOn()}" aria-label="Cursor neón"></button></div>
    <div class="gq-row"><div class="t"><b>Reduce motion</b><span>Vuelve instantáneas las transiciones y deja quieta a Yume AI.</span></div><button class="gq-tgl ${motionOn() ? "" : "on"}" data-gq="rm" role="switch" aria-checked="${!motionOn()}" aria-label="Reduce motion"></button></div>
    ${db.state.demo ? `<div class="gq-row" style="display:block"><div class="t"><b>Probar como</b><span>Entra con otro usuario de ejemplo para revisar lo que ve y puede hacer cada rol.</span></div>
      <select class="select" data-gq="as">${people.map((x) => `<option value="${x.id}" ${x.id === p.id ? "selected" : ""}>${esc(x.full_name)} · ${esc(ROLES[x.role] || x.role)}</option>`).join("")}</select></div>` : ""}`;
  document.body.appendChild(pop);
  pop.addEventListener("click", (ev) => {
    const n = ev.target.closest('[data-gq="neon"]');
    if (n) { localStorage.setItem(LS_NEON, neonOn() ? "0" : "1"); Neon.apply(); n.classList.toggle("on", neonOn()); n.setAttribute("aria-checked", String(neonOn())); return; }
    const t = ev.target.closest('[data-gq="rm"]'); if (!t) return;
    localStorage.setItem(LS_RM, motionOn() ? "1" : "0"); applyMotion(); t.classList.toggle("on", !motionOn()); t.setAttribute("aria-checked", String(!motionOn()));
    window.dispatchEvent(new Event("gq-motion"));
  });
  pop.querySelector('[data-gq="as"]')?.addEventListener("change", (ev) => {
    try { const k = "guvel_quality_demo_v2", d = JSON.parse(localStorage.getItem(k)); d.currentUser = ev.target.value; localStorage.setItem(k, JSON.stringify(d)); location.hash = "#/dashboard"; location.reload(); }
    catch { toast("No se pudo cambiar de usuario", "danger"); }
  });
  setTimeout(() => document.addEventListener("click", function close(ev) { if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener("click", close); } }), 0);
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape") document.querySelector(".gq-pop")?.remove(); });

/* ------------------------- Cerrar sesión ------------------------- */
async function logout() {
  const ok = await confirmDialog({ title: "¿Cerrar sesión?", message: "Tu trabajo ya está guardado. Puedes volver cuando quieras.", confirmLabel: "Cerrar sesión" });
  if (!ok) return;
  const first = (db.state.profile?.full_name || "").split(" ")[0];
  await db.signOut().catch(() => {});
  const bye = document.createElement("div"); bye.className = "gq-bye";
  bye.innerHTML = `<div><img src="${window.__GQA?.logo || "assets/guvel-logo.png"}" alt=""><h2>Hasta pronto${first ? ", " + esc(first) : ""}</h2><p>${db.state.demo ? "Tus datos se quedan en este dispositivo. " : "Cerraste sesión de forma segura. "}Yume AI te estará esperando aquí cuando vuelvas 🐾</p><button class="btn primary" type="button">Volver a entrar</button></div>`;
  document.body.appendChild(bye);
  bye.querySelector("button").onclick = () => { location.hash = ""; location.reload(); };
}
