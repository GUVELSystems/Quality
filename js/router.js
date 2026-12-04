/* Router por hash: #/<módulo>/<pestaña>/<parámetros…>
   Ej.: #/auditorias/plan/<id> · #/internas/hallazgos · #/issues/notificaciones/<id> */
import { esc } from "./utils.js";
import { icon } from "./icons.js";
import * as db from "./db.js";
import { planWs, auditWs, findingWs, WS_ICON } from "./scope.js";
import { withFocusPreserved } from "./ui.js";

/** Módulo: { id, label, tabs:[{ id, label, render(root, params), hidden?, activeAs?, count?() }], hideTabs? } */
const workspaces = new Map();
export const registerWs = (w) => workspaces.set(w.id, w);
export const getWs = (id) => workspaces.get(id);
export const allWs = () => [...workspaces.values()];

/** Módulos que solo tienen sentido para quien pertenece a una empresa (no para Soporte/Super Admin "puros") */
const MENU_COMPANY_WS = new Set(["dashboard", "auditorias", "internas", "issues", "riesgos", "oportunidades"]);

let cur = { ws: "dashboard", tab: "inicio", params: [] };
export const current = () => cur;
export const wsId = () => cur.ws;
/** Enlace dentro del módulo actual: H("hallazgos/ID") → #/auditorias/hallazgos/ID */
export const H = (path) => `#/${cur.ws}/${path}`;

export const navigate = (path) => { location.hash = "#/" + path; };
/** Reemplaza el hash sin disparar render (útil tras abrir un detalle) */
export const replaceHash = (path) => history.replaceState(null, "", "#/" + path);

// Varios oyentes después de cada render (el shell y la capa de diseño/Yume AI)
const afterFns = [];
const afterRender = () => afterFns.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
export const onAfterRender = (fn) => { afterFns.push(fn); };

export function setHead({ eyebrow, title, subtitle = "", actions = "" }) {
  const w = getWs(cur.ws), tab = w?.tabs.find((t) => t.id === cur.tab);
  const eb = eyebrow ?? (w?.label || "GUVEL Quality"), ico = tab?.icon || WS_ICON[cur.ws];
  document.getElementById("pageHead").innerHTML = `
    <div class="head-title">${ico ? `<span class="head-ico">${icon(ico)}</span>` : ""}<div><span class="eyebrow">${esc(eb)}</span><h1>${esc(title)}</h1>${subtitle ? `<p>${esc(subtitle)}</p>` : ""}</div></div>
    ${actions ? `<div class="head-actions">${actions}</div>` : ""}`;
  document.title = `${title} · GUVEL Quality`;
}

/** Enlaces antiguos (correos ya enviados, marcadores) → ruta nueva del módulo correcto */
function legacy(parts) {
  const [a, b, c] = parts;
  switch (a) {
    case "audits": {
      if (!b) return "auditorias/planes";
      if (b === "plan") { const p = db.get("audit_plans", c); return `${planWs(p)}/plan/${c}`; }
      const au = db.get("audits", b); return au ? `${auditWs(au)}/audit/${b}` : "auditorias/lista";
    }
    case "findings": { if (!b) return "auditorias/hallazgos"; const f = db.get("findings", b); return `${findingWs(f)}/hallazgos/${b}`; }
    case "actions": return "auditorias/acciones";
    case "notifications": return b ? `issues/notificaciones/${b}` : "issues/notificaciones";
    case "risks": return "riesgos";
    case "opportunities": return "oportunidades";
    case "clients": return "config/clientes";
    case "classifications": return "config/catalogos";
    case "users": return "config/usuarios";
    case "forms": return "auditorias/formatos";
    default: return null;
  }
}

let lastKey = null;
export async function rerender() { await renderRoute(false); }

export async function renderRoute(scroll = true) {
  if (scroll) document.querySelectorAll(".overlay").forEach((o) => o._close?.()); // navegar cierra paneles y diálogos abiertos
  let parts = location.hash.replace(/^#\/?/, "").split("?")[0].split("/").filter(Boolean);
  let aliased = false;
  if (parts[0] === "config" && parts[1] === "niveles") { parts[1] = "clasificaciones"; aliased = true; }   // los niveles ahora viven con las clasificaciones
  const to = parts.length ? legacy(parts) : null;
  if (to) { replaceHash(to); parts = to.split("/"); }
  // Quien no pertenece a ninguna empresa (personal puro de plataforma) aterriza en su propia pantalla, no
  // en el Dashboard — tanto al entrar con el hash vacío como si trae una ruta de una sesión anterior en
  // otro rol. Si además de Super Admin también es miembro de una empresa, entra como siempre.
  const noCompany = !db.state.profile?.company_id;
  if (noCompany && (!parts.length || MENU_COMPANY_WS.has(parts[0]))) {
    if (db.can.support) parts = ["soporte"];
    else if (db.can.superAdmin) parts = ["config", "portales"];
    if (parts.length) replaceHash(parts.join("/"));
  }
  if ((parts[0] === "calidad" || parts[0] === "inspecciones") && !db.can.qualityControl) { parts = ["dashboard"]; replaceHash(parts.join("/")); }
  if (db.can.viewerOnly && parts[0] !== "dashboard" && db.state.profile?.company_id) { parts = ["dashboard"]; replaceHash(parts.join("/")); }
  // Configuración no aparece en el menú de Auditor/Supervisor: tampoco se abre escribiendo la dirección
  if (parts[0] === "config" && db.can.auditorOnly) { parts = ["dashboard"]; replaceHash(parts.join("/")); }
  const w = getWs(parts[0]) || getWs("dashboard");
  const tab = w.tabs.find((t) => t.id === parts[1]) || w.tabs[0];
  const canonical = w.hideTabs ? parts[0] === w.id : parts[0] === w.id && parts[1] === tab.id;
  if (!canonical) replaceHash(w.hideTabs ? w.id : `${w.id}/${tab.id}`);
  else if (aliased) replaceHash(parts.join("/"));
  cur = { ws: w.id, tab: tab.id, params: !canonical ? [] : parts.slice(w.hideTabs ? 1 : 2) };
  const root = document.getElementById("view");
  const keepY = window.scrollY;
  await withFocusPreserved(async () => {
    try {
      root.innerHTML = "";
      await tab.render(root, cur.params);
    } catch (e) {
      console.error(e);
      setHead({ title: tab.label || w.label });
      root.innerHTML = `<div class="panel"><div class="empty">${icon("finding")}<strong>Algo salió mal</strong>${esc(e.message || e)}</div></div>`;
    }
  });
  // Transición sutil al cambiar de módulo/pestaña: se reinicia la animación aunque ya estuviera puesta
  root.classList.remove("view-enter"); void root.offsetWidth; root.classList.add("view-enter");
  const key = `${cur.ws}/${cur.tab}/${cur.params.join("/")}`;
  if (!scroll) window.scrollTo({ top: keepY });
  else if (lastKey !== key) window.scrollTo({ top: 0 });
  lastKey = key;
  afterRender();
}
