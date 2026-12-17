/* =====================================================================
   Yume AI · asistente de GUVEL Quality (motor local, sin servicios externos)
   Identidad inmutable. Todo lo propio del portal vive en YUME_CONFIG y lee
   los datos y permisos REALES de la app (db, workflow, bandeja).
   ===================================================================== */
import * as db from "./db.js";
import { current, navigate, onAfterRender } from "./router.js";
import { findingWs, auditWs, WS_LABEL, auditInfo } from "./scope.js";
import { REPORTS, summary, openReport, downloadReport } from "./reports.js";
import { AUDIT_STATUS } from "./constants.js";
import { resolvePeriod, periodFromText, monthOptions, monthRange, currentMonth } from "./period.js";
import { stageOf, isInternal, isEightD, dLabel, STAGE_LABEL, STAGE_LABEL_INTERNAL, overdueKind, milestones, canAct, canVerify, canVerify8D, canRegister, canSetStrategy, canActD } from "./workflow.js";
import { inboxItems } from "./inbox.js";
import { auditStatus } from "./modules/audits.js";
import { ROLES } from "./constants.js";
import { esc, fmtDate, today, timeAgo } from "./utils.js";
import { icon } from "./icons.js";

const GIF = window.__GQA?.yume || "assets/yume-ai.gif";
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const motionOn = () => localStorage.getItem("gq-reduce-motion") !== "1" && !matchMedia("(prefers-reduced-motion: reduce)").matches;
const me = () => db.state.profile;
const first = () => (me()?.full_name || "").split(" ")[0];
const roleLabel = (r) => ROLES[r] || r;
const person = (id) => db.get("profiles", id)?.full_name || "Sin responsable";
const daysTo = (d) => (d ? Math.round((new Date(d + "T12:00:00") - new Date(today() + "T12:00:00")) / 864e5) : null);
const greet = () => { const h = new Date().getHours(); return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches"; };

/* ------------------------- Adaptadores al portal ------------------------- */
const fLabel = (f) => (isEightD(f) ? dLabel(f.status, f) : isInternal(f) ? STAGE_LABEL_INTERNAL[stageOf(f)] : STAGE_LABEL[stageOf(f)]) || f.status;
const ownOnly = () => db.can.auditorOnly;
const visibleF = () => (db.can.viewerOnly ? [] : db.rows("findings").filter((f) => !ownOnly() || f.owner_id === me().id || f.created_by === me().id || f.reviewer_id === me().id));
const visibleA = () => (db.can.viewerOnly ? [] : db.rows("audits").filter((a) => !ownOnly() || a.assigned_to === me().id));
const visibleN = () => (db.can.viewerOnly ? [] : db.rows("customer_notifications").filter((n) => !ownOnly() || n.owner_id === me().id));
/** Módulos y pestañas que el menú le muestra a este rol (misma fuente que la barra superior) */
const allowedRoutes = () => [...document.querySelectorAll("#wsMenu .ws-tile")].map((t) => t.getAttribute("href").replace(/^#\//, ""));
const canGo = (route) => { const ws = route.split("/")[0]; return allowedRoutes().some((r) => r === route || r.split("/")[0] === ws); };

const YUME_CONFIG = {
  portal: "GUVEL Quality",
  entity: { singular: "hallazgo", plural: "hallazgos" },
  user: me,
  records() {
    return [
      ...visibleF().map((f) => ({ k: "hallazgo", id: f.id, code: f.code, title: f.title, status: fLabel(f), owner: f.owner_id, due: f.due_date, raw: f, href: `${findingWs(f)}/hallazgos/${f.id}`, text: `${f.code} ${f.title} ${WS_LABEL[findingWs(f)]}` })),
      ...visibleA().map((a) => { const p = db.get("audit_plans", a.plan_id); return { k: "auditoría", id: a.id, code: a.code, title: p?.name || p?.audit_type || "Auditoría", status: auditStatus(a), owner: a.assigned_to, due: a.scheduled_date, raw: a, href: `${auditWs(a)}/audit/${a.id}`, text: `${a.code} ${p?.name || ""} ${p?.audit_type || ""}` }; }),
      ...visibleN().map((n) => ({ k: "notificación", id: n.id, code: n.code, title: n.subject, status: db.get("findings", n.finding_id)?.status === "cerrado" ? "cerrada" : "abierta", owner: n.owner_id, due: n.response_due, raw: n, href: `issues/notificaciones/${n.id}`, text: `${n.code} ${n.subject} ${n.part_number || ""}` })),
    ];
  },
  pending: () => inboxItems().filter((i) => i.kind !== "notice"),
  go: (route) => navigate(route),
  currentSection: () => current().ws,
  sections: [
    { id: "dashboard", route: "dashboard", match: /dashboard|inicio|panel principal|tablero/, blurb: "Es tu panorama: auditorías y hallazgos pendientes, KPIs y vencimientos.", chips: ["Dame un resumen", "Pendientes", "Cumplimiento semanal"] },
    { id: "auditorias", route: "auditorias/planes", match: /\bauditorias?\b(?! internas?)|planes?|\blpa\b/, blurb: "Planes LPA, Producto, Proceso y Sistema con su calendario, la ejecución de checklists, hallazgos, acciones y formatos.", chips: ["Cumplimiento semanal", "Reporte por parte y línea", "¿Cómo creo un plan?"] },
    { id: "internas", route: "internas/planes", match: /internas?/, blurb: "Auditorías internas por cláusula, con hallazgos de flujo 8D/4D (folio IF-).", chips: ["¿Qué es 8D?", "Hallazgos en verificación", "Pendientes"] },
    { id: "issues", route: "issues/notificaciones", match: /issues|findings|notificaciones|quejas?|cliente|scar/, blurb: "Notificaciones de calidad de clientes y los hallazgos que generan.", chips: ["¿Qué notificaciones están abiertas?", "¿Qué es SCAR?"] },
    { id: "riesgos", route: "riesgos", match: /riesgos?|matriz/, blurb: "Matriz 5×5 de probabilidad por impacto y mitigación.", chips: ["Dame un resumen"] },
    { id: "oportunidades", route: "oportunidades", match: /oportunidades|mejoras?/, blurb: "Ideas de mejora con beneficio, esfuerzo y responsable.", chips: ["Dame un resumen"] },
    { id: "calidad", route: "calidad", match: /quality control|control de calidad|\bqc\b/, blurb: "Tablero de Quality Control.", chips: ["¿Qué solicitudes de inspección hay?"] },
    { id: "inspecciones", route: "inspecciones", match: /inspecciones?|solicitudes/, blurb: "Formatos, solicitudes y registros de inspección.", chips: ["¿Qué solicitudes de inspección hay?"] },
    { id: "config", route: "config/clientes", match: /configuracion|usuarios|areas|procesos|catalogos|clasificaciones|normas|capa/, blurb: "Clientes, clasificaciones y niveles, áreas y procesos, normas, CAPA Files, catálogos, usuarios e historial.", chips: ["¿Qué permisos tiene cada rol?", "¿Qué permisos tengo?"] },
  ],
  roles: () => [
    ["admin", "Todo: registra y verifica hallazgos, administra usuarios y configuración."],
    ["manager", "Todo lo operativo, planes, catálogos y formatos; también Quality Control. No verifica ni reasigna."],
    ["supervisor", "Trabaja lo asignado como un auditor y gestiona Quality Control (formatos y solicitudes)."],
    ["auditor", "Solo ve y trabaja sus auditorías, hallazgos y notificaciones asignadas."],
    ["viewer", "Consulta: solo el Dashboard."],
  ],
  permissions: () => [
    ["Ver el Dashboard", true], ["Crear y trabajar lo asignado", db.can.write], ["Gestionar planes, catálogos y formatos", db.can.manage],
    ["Entrar a Quality Control", db.can.qualityControl], ["Gestionar formatos y solicitudes de QC", db.can.qcManage],
    ["Ver Configuración", !db.can.auditorOnly && !db.can.viewerOnly], ["Registrar, verificar y cerrar hallazgos", db.can.admin], ["Administrar usuarios", db.can.admin],
  ],
  glossary: {
    lpa: "Layered Process Audit: auditoría en capas, corta y frecuente, hecha por distintos niveles de la organización en piso.",
    ncm: "No conformidad mayor (auditoría interna). Su plazo se define en Clasificaciones y niveles.",
    "8d": "Ocho disciplinas para resolver un problema: equipo, descripción, contención, causa raíz, plan de acciones, implementación, prevención y cierre.",
    "4d": "Versión corta del 8D: equipo, descripción, causa raíz y acciones inmediatas con cierre.",
    scar: "Supplier Corrective Action Request: el cliente pide una acción correctiva formal.",
    capa: "Corrective And Preventive Action. En Configuración → CAPA Files están las plantillas 8D/4D.",
    iatf: "IATF 16949: norma de sistemas de gestión de calidad del sector automotriz.",
    ishikawa: "Diagrama causa-efecto (6M) para encontrar la causa raíz.",
  },
  howto: [
    [/como (creo|crear|hago|armo|genero).*(plan|calendario|auditorias?)/, "En <b>Auditorías → Planes</b> pulsa <b>Crear plan de auditoría</b>: eliges tipo (LPA, Producto, Proceso, Sistema), frecuencia (semanal, quincenal, mensual o personalizada) y fecha de inicio; el calendario se arma solo. Luego asignas por día (o con <b>Asignación rápida</b>) y pulsas <b>Terminar y Enviar</b>.", "auditorias/planes", "manage"],
    [/como (cierro|cerrar|se cierra).*(hallazgo)|proceso de cierre/, "El responsable acepta el hallazgo, registra sus acciones con evidencia y cierra acciones; entonces pasa a <b>Verificación</b>, donde un <b>Administrador</b> acepta (se cierra) o rechaza (vuelve a acciones). En internas el flujo es 8D/4D con revisión antes de verificar.", null, null],
    [/como (ejecuto|realizo|hago|lleno).*(auditoria|checklist)/, "Abre la auditoría asignada (desde Pendientes o <b>Auditorías → Auditorías</b>), responde cada pregunta Cumple / No cumple / N/A con evidencia y pulsa <b>Finalizar auditoría</b>: cada “No cumple” genera su hallazgo.", "auditorias/lista", null],
  ],
};
const C = YUME_CONFIG;

/* ------------------------- Avatar con ojos vivos ------------------------- */
const orb = () => `<span class="yume-orb"><span class="yume-face"><img src="${GIF}" alt="" draggable="false"><b class="eye l"><i></i></b><b class="eye r"><i></i></b></span></span>`;
export const Eyes = {
  mx: -1, my: -1, raf: 0, last: Date.now(),
  start() {
    document.addEventListener("pointermove", (e) => { this.mx = e.clientX; this.my = e.clientY; this.last = Date.now(); this.queue(); }, { passive: true });
    document.documentElement.addEventListener("pointerleave", () => { this.mx = -1; this.queue(); });
    window.addEventListener("blur", () => { this.mx = -1; this.queue(); });
    window.addEventListener("gq-motion", () => this.queue());
    const blink = () => { if (motionOn()) document.querySelectorAll(".yume-orb").forEach((o) => { o.classList.add("blink"); setTimeout(() => o.classList.remove("blink"), 140); }); setTimeout(blink, 2600 + Math.random() * 3600); };
    setTimeout(blink, 2000);
    setInterval(() => {
      if (!motionOn() || Date.now() - this.last < 6000) return;
      const a = Math.random() * Math.PI * 2;
      document.querySelectorAll(".yume-orb").forEach((o) => { const t = o.getBoundingClientRect().width * 0.055; o.style.setProperty("--ex", (Math.cos(a) * t).toFixed(2) + "px"); o.style.setProperty("--ey", (Math.sin(a) * t * .8).toFixed(2) + "px"); });
    }, 3500);
  },
  queue() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.apply(); }); },
  apply() {
    document.querySelectorAll(".yume-orb").forEach((o) => {
      if (!motionOn() || this.mx < 0) { ["--ex", "--ey", "--fx", "--fy"].forEach((v) => o.style.setProperty(v, "0px")); return; }
      const r = o.getBoundingClientRect(); if (!r.width) return;
      const dx = this.mx - (r.left + r.width / 2), dy = this.my - (r.top + r.height / 2), dist = Math.hypot(dx, dy) || 1, k = Math.min(1, dist / 220), t = r.width * 0.055;
      o.style.setProperty("--ex", (dx / dist * k * t).toFixed(2) + "px"); o.style.setProperty("--ey", (dy / dist * k * t * .8).toFixed(2) + "px");
      o.style.setProperty("--fx", (dx / dist * k * t * .35).toFixed(2) + "px"); o.style.setProperty("--fy", (dy / dist * k * t * .3).toFixed(2) + "px");
    });
  },
};

/* ------------------------- Lenguaje ------------------------- */
const STOP = new Set(("de la el los las un una unos unas que quien quienes cual cuales cuantos cuantas en es y o por para con del al me mi mis dime dame muestrame ensename hay esta este ese esa eso lo le se su sus como donde cuando son ser fue estan estado status "
  + "hallazgo hallazgos auditoria auditorias notificacion notificaciones folio registro ficha ver abrir abre muestra lista sobre acerca quiero necesito puedes puedo favor tengo tiene tienen "
  + "responsable verifica verificar cierra cerrar aceptar acepta vence vencimiento fecha limite plazo origen viene sigue siguiente falta pasa").split(" "));
const lev = (a, b) => { const m = a.length, n = b.length; if (Math.abs(m - n) > 2) return 9; const d = Array.from({ length: m + 1 }, (_, i) => [i]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; };
const pick = (a) => a[Math.floor(Math.random() * a.length)];

/* ------------------------- Tareas que Yume NO hace (y en cambio guía) ------------------------- */
// Una auditoría, un cierre o una medición valen porque los hace una persona que vio el proceso:
// Yume nunca los llena por nadie; explica cómo y lleva al lugar exacto.
const TOPIC_RE = [   // el orden importa: "plan de acciones del 8D" es 8D, "plan de auditoría" es plan
  ["8d", /\b(8d|4d|ocho disciplinas)\b/],
  ["inspeccion", /inspeccion|mediciones|\bmedir\b|\bmide(me|la|lo)?\b|\bmidas\b|registro dimensional/],
  ["notificacion", /notificacion|\bquejas?\b|\bscar\b|al cliente/],
  ["hallazgo", /hallazgo|accion(es)? correctivas?|no conformidad/],
  ["plan", /\bplan(es)?\b|\bcalendario\b/],
  ["auditoria", /auditori|\baudit(a|ar|ame|ala|alo|es)\b|checklist|cuestionario|\blpa\b/],
];
const DO_RE = [
  /\b(realiza|haz|llena|contesta|responde|completa|ejecuta|termina|finaliza|cierra|aprueba|resuelve|captura|mide|inspecciona|audita|firma|envia|registra|verifica|evalua|califica)(me|la|lo|mela|melo)?\b/,
  /\b(hagas|haces|harias|hicieras|realices|realizas|llenes|llenas|contestes|completes|termines|finalices|cierres|apruebes|resuelvas|captures|midas|ejecutes|firmes|envies|respondas|registres|verifiques|califiques)\b/,
  /\b(puedes|podrias|pudieras|quiero que|necesito que|me ayudas a)\b.*\b(hacer|realizar|llenar|contestar|completar|terminar|finalizar|cerrar|capturar|medir|ejecutar|firmar|enviar|responder|resolver|aprobar|verificar|registrar|calificar)(la|lo|me|mela|melo)?\b/,
  /\bpor mi\b/,
];
const HOW_RE = /\b(como|pasos|guia|guiame|ensename|explicame|ayudame|ayuda con|que hago|que debo|que tengo que|tips|consejos|recomendaciones|por donde empiezo)\b/;
const PRONOUN_RE = /\b(hacerla|hacerlo|la hago|lo hago|hacer eso|se hace|llenarla|llenarlo|la lleno|lo lleno|realizarla|realizarlo|la realizo|lo realizo|empiezo|empezar|iniciarla|la inicio|cerrarlo|lo cierro|contestarla|la contesto)\b/;
const CANT = {
  auditoria: "una auditoría la realiza una persona en piso, viendo el proceso y juntando evidencia real. Si yo contestara el checklist, el resultado no valdría (ni para ti ni para el cliente).",
  plan: "no creo ni modifico planes de auditoría; eso lo hace un Manager o Administrador desde el portal.",
  hallazgo: "cerrar un hallazgo requiere acciones reales con su evidencia, y además lo verifica un Administrador. No registro, cierro ni apruebo nada en nombre de nadie.",
  "8d": "un 8D lo arma el equipo con los datos del problema; yo no estuve ahí 😅 y no lleno disciplinas por nadie.",
  inspeccion: "no puedo medir piezas ni capturar resultados; las mediciones las registra quien inspecciona, con su equipo de medición.",
  notificacion: "no respondo a clientes ni registro acciones en tu nombre.",
};
const AUDIT_TIPS = {
  LPA: "<b>LPA</b>: es corta y en el momento. Verifica que lo que dice el estándar se esté haciendo <i>ahora</i> en la estación (no cómo debería ser). Pregunta al operador y observa.",
  Producto: "<b>Producto</b>: toma la pieza y compárala contra el dibujo y la especificación; anota valor medido y equipo en las dimensiones.",
  Proceso: "<b>Proceso</b>: revisa parámetros contra la hoja de proceso, instrucciones de trabajo a la vista, registros llenos y equipos calibrados.",
  Sistema: "<b>Sistema</b>: pide la evidencia documental de cada requisito (procedimientos, registros, indicadores) y entrevista a los responsables.",
  internas: "<b>Interna</b>: audita por cláusula de la norma; cada no conformidad queda como hallazgo IF- con flujo 8D/4D.",
};

/* ------------------------- Yume ------------------------- */
export const Yume = {
  el: null, started: false, ctx: { rec: null },
  build() {
    if (this.el) return;
    const fab = document.createElement("button"); fab.className = "yume"; fab.id = "yume"; fab.setAttribute("aria-label", "Ask Yume AI"); fab.innerHTML = orb() + "<span>Ask Yume AI</span>"; fab.onclick = () => this.toggle();
    const p = document.createElement("section"); p.className = "yume-panel"; p.hidden = true; p.setAttribute("aria-label", "Yume AI");
    p.innerHTML = `<div class="yume-top">${orb()}<div><b>Yume AI</b><small class="yst">En línea · lista para ayudarte</small></div><button class="x" aria-label="Cerrar">${icon("close")}</button></div>
      <div class="yume-body"></div><form class="yume-ask"><input placeholder="Pregúntale algo a Yume AI…" autocomplete="off" aria-label="Mensaje para Yume AI"><button aria-label="Enviar">${icon("send")}</button></form>`;
    document.body.append(p, fab); this.el = p;
    p.querySelector(".x").onclick = () => this.toggle(false);
    p.querySelector("form").onsubmit = (e) => { e.preventDefault(); const i = p.querySelector(".yume-ask input"), q = i.value.trim(); if (q) { this.ask(q); i.value = ""; } };
    p.addEventListener("click", (e) => {
      const c = e.target.closest("[data-q]"); if (c) return this.ask(c.dataset.q);
      const x = e.target.closest("[data-rep]");
      if (x) {
        let opts = { weeks: +x.dataset.weeks || 8 };
        try { opts = { ...opts, ...JSON.parse(x.dataset.opts || "{}") }; } catch { /* opciones por defecto */ }
        try {
          if (x.dataset.act === "open") { if (!openReport(x.dataset.rep, opts)) { downloadReport(x.dataset.rep, opts); x.textContent = "✓ Descargado (el navegador bloqueó la ventana)"; } }
          else { downloadReport(x.dataset.rep, opts); x.textContent = "✓ Descargado"; }
        } catch (err) { console.error(err); x.textContent = "No se pudo generar el reporte"; }
        return;
      }
      const g = e.target.closest("[data-go]"); if (g) { e.preventDefault(); if (g.dataset.rec) this.ctx.rec = g.dataset.rec; this.toggle(false); C.go(g.dataset.go); }
    });
    /* Periodo del mini dashboard: al cambiarlo se recalcula ahí mismo */
    p.addEventListener("change", (e) => {
      const box = e.target.closest(".ydash"); if (!box || !e.target.closest(".yper")) return;
      const id = box.dataset.rid, sel = box.querySelector(".yper select").value;
      let per = { mode: "all" };
      if (/^\d{4}-\d{2}$/.test(sel)) per = { mode: "month", month: sel };
      else if (sel === "range") { const m = monthRange(currentMonth()); per = { mode: "range", from: box.querySelector(".yper-from")?.value || m.from, to: box.querySelector(".yper-to")?.value || today() }; }
      const r = resolvePeriod(per), base = { weeks: +box.dataset.weeks || 8 };
      try { box.outerHTML = this.dashHTML(id, r ? { ...base, ...r, mode: per.mode, month: per.month } : base); } catch (err) { console.error(err); }
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !p.hidden && !document.querySelector(".overlay")) this.toggle(false); });
    Eyes.start();
  },
  sectionChips() { return (C.sections.find((s) => s.id === C.currentSection()) || {}).chips || ["Hola", "¿Qué puedes hacer?", "Pendientes"]; },
  insights() {
    const P = C.pending(), F = visibleF(), late = F.filter((f) => overdueKind(f)), ver = F.filter((f) => stageOf(f) === "verificacion");
    if (db.can.viewerOnly) { const all = db.rows("findings"); return [["dashboard", `${all.filter((f) => f.status !== "cerrado").length} hallazgos abiertos en la planta`, "Lo ves todo en el Dashboard."], ["dashboard", `${all.filter((f) => overdueKind(f)).length} con plazo vencido`, "Calidad les da seguimiento."], ["dashboard", "Tu rol es Consulta", "Para trabajar hallazgos pide otro rol a un Administrador."]]; }
    return [
      P.length ? [P[0].href, `${P.length} pendiente${P.length > 1 ? "s" : ""} en tu bandeja`, `Lo más urgente: ${P[0].title}.`] : ["dashboard", "Sin pendientes", "Ya atendiste todo lo asignado. Buen trabajo."],
      late.length ? [`${findingWs(late[0])}/hallazgos/${late[0].id}`, `${late.length} hallazgo${late.length > 1 ? "s" : ""} con plazo vencido`, `Por ejemplo ${late[0].code}.`] : ["dashboard", "Nada vencido", "Todo dentro de su plazo 🎉"],
      [ver.length ? `${findingWs(ver[0])}/hallazgos/${ver[0].id}` : "dashboard", `${ver.length} en verificación`, db.can.admin ? "Solo un Administrador (tú) los acepta o rechaza." : "Los verifica un Administrador."],
    ];
  },
  render() {
    const ins = this.insights();
    this.el.querySelector(".yume-body").innerHTML = `<div class="ymsg bot">¡Hola, ${esc(first())}! Soy Yume AI 🐾 Te cuento lo que veo hoy; pasa el cursor sobre las tarjetas para abrirlas.</div>
      <div class="fan">${ins.map((i, n) => `<button class="ins" data-c="${n}" data-go="${esc(i[0])}"><b>${esc(i[1])}</b><span>${esc(i[2])}</span></button>`).join("")}</div>
      <div class="chips-q yc"></div><div class="ylog" style="display:grid;gap:10px"></div>`;
    this.chips(this.sectionChips(), this.el.querySelector(".yc")); this.started = true; Eyes.queue();
  },
  chips(list, host) { host.innerHTML = list.map((t) => `<button type="button" data-q="${esc(t)}">${esc(t)}</button>`).join(""); },
  say(html, mine, chips) {
    const log = this.el.querySelector(".ylog"), body = this.el.querySelector(".yume-body");
    log.insertAdjacentHTML("beforeend", `<div class="ymsg ${mine ? "me" : "bot"}">${html}</div>${chips?.length ? '<div class="chips-q"></div>' : ""}`);
    if (chips?.length) this.chips(chips, log.lastElementChild);
    body.scrollTop = body.scrollHeight;
  },
  talk(on) { document.getElementById("yume").classList.toggle("talking", on); this.el.classList.toggle("talking", on); this.el.querySelector(".yst").textContent = on ? "Pensando…" : "En línea · lista para ayudarte"; },
  ask(q) {
    if (!this.started) this.render();
    this.say(esc(q), true);
    const log = this.el.querySelector(".ylog"), t = document.createElement("div"); t.className = "typing"; t.innerHTML = "<i></i><i></i><i></i>"; log.appendChild(t);
    this.talk(true);
    let r; try { r = this.reply(q); } catch (err) { console.error(err); r = { html: "Uy, algo me hizo tropezar 🐾 ¿Me lo preguntas de otra forma?", chips: ["¿Qué puedes hacer?"] }; }
    const done = () => { t.remove(); this.say(r.html, false, r.chips); this.talk(false); r.after?.(); };
    motionOn() ? setTimeout(done, 600 + Math.min(r.html.length * 5, 800)) : done();
    return r;
  },
  open(q) { this.toggle(true); if (q) setTimeout(() => this.ask(q), 120); },
  toggle(force) {
    const show = typeof force === "boolean" ? force : this.el.hidden;
    if (show && !this.started) this.render();
    this.el.hidden = !show; if (show) setTimeout(() => this.el.querySelector(".yume-ask input").focus(), 60);
    Eyes.queue();
  },
  /** ¿Me piden HACER una tarea (no puedo) o CÓMO hacerla (guía)? Sigue el tema de la conversación ("¿y cómo puedo hacerla?") */
  taskIntent(nq) {
    if (/^(quien|quienes|cuando|cuantos?|cuantas|cuales?|donde|que|a quien|por que)\b/.test(nq) && !HOW_RE.test(nq)) return null;   // preguntas de datos: las contesta el resto
    const topic = (TOPIC_RE.find(([, re]) => re.test(nq)) || [])[0];
    const how = HOW_RE.test(nq), doIt = !how && DO_RE.some((re) => re.test(nq));
    if (topic && doIt) return { mode: "do", topic };
    if (topic && how) return { mode: "how", topic };
    if (!topic && (how || doIt) && PRONOUN_RE.test(nq)) return this.ctx.topic ? { mode: doIt ? "do" : "how", topic: this.ctx.topic } : { ask: true };
    return null;
  },

  /** Guía paso a paso con los datos reales del usuario (lo que tiene asignado) y enlaces al lugar exacto */
  guide(topic, nq, link) {
    const role = roleLabel(me().role), uid = me().id, recs = C.records();
    const rec = (id) => recs.find((r) => r.id === id);
    const named = this.find(nq).recs;   // si mencionó un folio, la guía es sobre ese
    const lock = (txt) => `<br>🔒 Con tu rol (${esc(role)}) ${txt}`;
    const go = (route, label) => (route && canGo(route) ? `<br><a data-go="${esc(route)}">${label}</a>` : "");

    if (topic === "auditoria") {
      if (db.can.viewerOnly) return { html: `Las auditorías las ejecuta la persona asignada.${lock("no ejecutas auditorías; un Administrador puede cambiar tu rol.")}`, chips: ["¿Qué es LPA?"] };
      const mine = visibleA().filter((a) => a.assigned_to === uid && ["programada", "en_proceso", "vencida"].includes(auditStatus(a))).sort((a, b) => String(a.scheduled_date).localeCompare(String(b.scheduled_date)));
      const target = named.find((r) => r.k === "auditoría") || (mine[0] && rec(mine[0].id));
      const plan = target && db.get("audit_plans", target.raw.plan_id), type = target && (auditWs(target.raw) === "internas" ? "internas" : plan?.audit_type);
      const tip = AUDIT_TIPS[type] || "";
      const steps = `<b>Cómo hacer tu auditoría</b><br>1. Ábrela desde <b>Pendientes</b> o en <b>Auditorías → Auditorías</b> (filtro «Mías»).<br>2. Ve a piso: la ficha te dice parte, línea, proceso y turno.<br>3. Responde cada pregunta <b>Cumple / No cumple / N/A</b>. En <b>No cumple</b> el comentario es obligatorio; agrega foto o evidencia. En dimensiones captura el valor medido.<br>4. Usa <b>Guardar avance</b> si te interrumpen.<br>5. Al terminar, <b>Finalizar auditoría</b>: se calcula el resultado y cada No cumple genera su hallazgo.`;
      const list = mine.length ? `<br><br>Tienes <b>${mine.length}</b> por hacer: ${mine.slice(0, 3).map((a) => { const r = rec(a.id); return r ? `${link(r)} <small>(${fmtDate(a.scheduled_date)}${auditStatus(a) === "vencida" ? " · <b>vencida</b>" : ""})</small>` : ""; }).filter(Boolean).join(", ")}${mine.length > 3 ? "…" : ""}` : `<br><br>Ahora no tienes auditorías asignadas pendientes 🎉`;
      const focus = target && !mine.some((a) => a.id === target.id) ? `<br><br>Sobre ${link(target)}: está <b>${esc(String(AUDIT_STATUS[auditStatus(target.raw)]?.[0] || auditStatus(target.raw)).toLowerCase())}</b>${target.raw.assigned_to !== uid ? ` y la tiene asignada <b>${esc(person(target.raw.assigned_to))}</b>` : ""}.` : "";
      return { html: steps + (tip ? `<br><br>💡 ${tip}` : "") + list + focus, chips: [target ? `Abre el ${target.code}` : "Pendientes", "¿Qué evidencia pongo?", "¿Qué pasa si algo no cumple?"], rec: target };
    }

    if (topic === "plan") {
      const txt = C.howto[0][1];
      return { html: txt + (db.can.manage ? go("auditorias/planes", "Ir a Planes") : lock("no creas planes; lo hace un Manager o Administrador.")), chips: ["¿Cómo hago mi auditoría?"] };
    }

    if (topic === "hallazgo" || topic === "8d") {
      if (db.can.viewerOnly) return { html: `Los hallazgos los trabaja su responsable.${lock("solo ves cifras en el Dashboard.")}`, chips: ["Dame un resumen"] };
      const open = visibleF().filter((f) => f.owner_id === uid && f.status !== "cerrado" && (topic === "8d" ? isEightD(f) : true));
      const target = named.find((r) => r.k === "hallazgo") || (open[0] && rec(open[0].id));
      const eight = topic === "8d" || (target && isEightD(target.raw));
      const steps = eight
        ? `<b>Cómo trabajar un 8D</b> (en internas, folio IF-)<br><b>D1</b> Arma el equipo · <b>D2</b> Describe el problema con datos (qué, dónde, cuándo, cuántos) · <b>D3</b> Contención inmediata · <b>D4</b> Causa raíz (Ishikawa 6M, 5 porqués) · <b>D5</b> Acciones correctivas · <b>D6</b> Implementa y comprueba que funcionan · <b>D7</b> Evita que se repita (AMEF, plan de control, instrucciones) · <b>D8</b> Cierre y reconocimiento al equipo.<br>El <b>4D</b> es la versión corta. Cada etapa se envía desde la ficha y la plantilla está en Configuración → CAPA Files. Un Administrador verifica al final.`
        : `<b>Cómo cerrar un hallazgo</b><br>1. <b>Acéptalo</b> (o trasládalo si no te corresponde).<br>2. Registra tus <b>acciones</b>: qué harás, responsable y fecha.<br>3. Al completar cada acción, adjunta la <b>evidencia</b> (foto, registro, documento) y ciérrala.<br>4. Con todas cerradas pasa a <b>Verificación</b>: un Administrador lo acepta (se cierra) o lo rechaza (vuelve a acciones).`;
      const list = open.length ? `<br><br>Tienes <b>${open.length}</b> a tu cargo: ${open.slice(0, 3).map((f) => { const r = rec(f.id); return r ? `${link(r)} <small>(${esc(r.status)})</small>` : ""; }).filter(Boolean).join(", ")}${open.length > 3 ? "…" : ""}` : "<br><br>No tienes hallazgos abiertos a tu cargo 🎉";
      return { html: steps + list, chips: [target ? `¿Qué sigue con el ${target.code}?` : "Pendientes", "¿Qué evidencia pongo?", eight ? "¿Qué es Ishikawa?" : "¿Quién lo verifica?"], rec: target };
    }

    if (topic === "inspeccion") {
      if (!db.can.qualityControl) return { html: `Las inspecciones dimensionales las hace Quality Control.${lock("no entras a Quality Control.")}`, chips: ["¿Qué permisos tengo?"] };
      const pend = db.rows("inspection_requests").filter((r) => r.status === "pendiente");
      return { html: `<b>Cómo atender una inspección</b><br>1. En <b>Inspecciones → Solicitudes</b> pulsa <b>Atender</b>.<br>2. Captura la <b>temperatura</b> y la <b>humedad</b> con las que mides.<br>3. Mide cada característica con el <b>equipo de medición</b> que indica el formato: valor en las variables, OK / NO OK en los atributos.<br>4. <b>Guardar</b> si vas a medio camino.<br>5. <b>Confirmar y enviar</b>: se genera el PDF (con el dibujo) y se manda a quien la pidió.${pend.length ? `<br><br>Hay <b>${pend.length}</b> solicitud${pend.length === 1 ? "" : "es"} pendiente${pend.length === 1 ? "" : "s"}: ${pend.slice(0, 3).map((r) => `${esc(r.code)}${r.part_number ? " · " + esc(r.part_number) : ""}`).join(", ")}` : "<br><br>No hay solicitudes pendientes 🎉"}${go("inspecciones", "Ir a Inspecciones")}`, chips: ["¿Qué solicitudes de inspección hay?"] };
    }

    // notificacion
    if (db.can.viewerOnly) return { html: `Las notificaciones de cliente las atiende su responsable.${lock("solo ves el Dashboard.")}`, chips: ["Dame un resumen"] };
    const mineN = visibleN().filter((n) => n.owner_id === uid && db.get("findings", n.finding_id)?.status !== "cerrado");
    return { html: `<b>Cómo atender una notificación de cliente</b><br>1. Ábrela en <b>Issues → Notificaciones</b> y revisa qué pide el cliente y la <b>fecha de respuesta</b>.<br>2. Asegura la <b>contención</b> (material sospechoso en planta, tránsito y cliente).<br>3. Trabaja el <b>hallazgo</b> que genera: causa raíz, acciones y evidencia.<br>4. La respuesta formal al cliente la da el responsable con esa evidencia.${mineN.length ? `<br><br>Tienes <b>${mineN.length}</b> abierta${mineN.length === 1 ? "" : "s"}: ${mineN.slice(0, 3).map((n) => { const r = rec(n.id); return r ? link(r) : ""; }).filter(Boolean).join(", ")}` : ""}${go("issues/notificaciones", "Ir a Notificaciones")}`, chips: ["¿Qué es SCAR?", "¿Cómo cierro un hallazgo?"] };
  },

  find(nq) {
    const recs = C.records();
    const m = nq.match(/\b(hal|if|aud|ncl|acc|plan)[- ]?(?:(20\d\d)[- ]?)?0*(\d{1,4})\b/);
    if (m) {
      const same = (code) => { const p = String(code || "").toLowerCase().split("-"); return p[0] === m[1] && +p[p.length - 1] === +m[3]; };
      const hit = recs.filter((r) => same(r.code)); if (hit.length) return { recs: hit };
      if ([...db.rows("findings"), ...db.rows("audits"), ...db.rows("customer_notifications")].some((r) => same(r.code))) return { recs: [], hidden: true };
    }
    const toks = nq.split(" ").filter((w) => w.length >= 3 && !STOP.has(w));
    if (!toks.length) return { recs: [] };
    const scored = recs.map((r) => { const hay = norm(r.text).split(/[^a-z0-9]+/); let s = 0; toks.forEach((w) => { if (hay.some((h) => h === w || (w.length >= 4 && h.startsWith(w)) || (w.length >= 5 && lev(w, h) <= 1))) s++; }); return { r, s }; })
      .filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
    if (!scored.length || scored[0].s < Math.max(2, Math.ceil(toks.length / 2))) return { recs: [] };
    return { recs: scored.filter((x) => x.s === scored[0].s).slice(0, 5).map((x) => x.r) };
  },

  reply(q) {
    const u = me(), role = roleLabel(u.role);
    const nq = norm(q).replace(/[¿?¡!.,;:()"]/g, " ").replace(/\s+/g, " ").trim();
    const has = (re) => re.test(nq);
    const link = (r) => `<a data-go="${esc(r.href)}" data-rec="${esc(r.id)}">${esc(r.code)}</a>`;
    const R = (html, chips, rec, after) => { if (rec) this.ctx.rec = rec.id; return { html, chips: chips || [], after }; };
    const own = ownOnly() ? " (de lo asignado a ti)" : "";

    /* 1 · Charla, ayuda y vocabulario */
    if (has(/^(hola|holi|hey|buenas|buenos dias|buenas tardes|buenas noches|que onda|que tal|hello|hi|saludos)\b/)) return R(pick([`¡Hola, ${esc(first())}! 🐶 ${greet()}. ¿En qué te ayudo hoy?`, `¡Hola! Qué gusto verte, ${esc(first())}. ¿Revisamos tus pendientes?`, `${greet()}, ${esc(first())} ✨ ¿Qué necesitas?`]), this.sectionChips());
    if (has(/como estas|como te va|todo bien/)) return R("¡Muy bien, gracias por preguntar! Cuidando tus plazos 🐾 ¿Y tú, qué tal el turno?", ["Dame un resumen"]);
    if (has(/gracias|genial|perfecto|excelente|buen trabajo/)) return R(pick(["¡Con gusto! Para eso estoy 🐾", `De nada, ${esc(first())}. Aquí sigo.`]), ["¿Qué puedes hacer?"]);
    if (has(/adios|hasta luego|nos vemos|bye/)) return R(`¡Hasta pronto, ${esc(first())}! Yo me quedo vigilando los plazos 🐶`);
    if (has(/quien eres|como te llamas|tu nombre|que eres/)) return R("Soy <b>Yume AI</b>, la asistente de GUVEL Quality. Conozco tus auditorías, hallazgos, notificaciones de cliente y pendientes, y quién puede hacer qué. Funciono aquí mismo, con los datos de este portal.", ["¿Qué puedes hacer?"]);
    if (has(/chiste|algo gracioso/)) return R("¿Por qué el auditor LPA nunca se pierde? Porque siempre va por capas 😅");
    if (has(/que hora|que dia es|que fecha/)) return R("Hoy es " + new Date().toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + ".");

    /* 1b · "Hazlo por mí" (no puedo) y "¿cómo lo hago?" (te guío) */
    const task = this.taskIntent(nq);
    if (task) {
      if (task.ask) return R("Claro, te guío 🐾 ¿Con qué quieres ayuda?", ["¿Cómo hago mi auditoría?", "¿Cómo cierro un hallazgo?", "¿Cómo hago un 8D?", "¿Cómo atiendo una inspección?"]);
      this.ctx.topic = task.topic;
      const g = this.guide(task.topic, nq, link);
      const head = task.mode === "do" ? `${pick(["Eso no lo puedo hacer yo 🐾", "Ahí no puedo hacerlo por ti 🙈", "Uy, eso no está en mis manos (literal, no tengo 🐾)"])}: ${CANT[task.topic]}<br>Lo que sí puedo es <b>guiarte</b> para que lo hagas rápido y bien:<br>` : "";
      return R(head + g.html, g.chips, g.rec);
    }
    if (has(/evidencia/) && has(/\b(que|como|cual|cuales|pongo|subo|adjunto|sirve|vale|necesito|tipo)\b/)) return R("Buena evidencia es la que otra persona puede revisar sin haber estado ahí:<br>• <b>Foto</b> de lo que viste (la pieza, la estación, la etiqueta, el registro), con el problema a la vista<br>• <b>Documento o registro</b>: hoja de proceso, instrucción de trabajo, check de arranque, registro de inspección<br>• <b>Dato</b>: el valor medido y con qué equipo<br>Y en cada <b>No cumple</b> escribe qué encontraste: el comentario es obligatorio aunque adjuntes foto.", ["¿Qué pasa si algo no cumple?", "¿Cómo hago mi auditoría?"]);
    if (has(/no cumple|no ok|fuera de tolerancia/) && has(/que pasa|que sucede|que hago|genera|se crea|despues/)) return R("Al <b>Finalizar auditoría</b>, cada punto en <b>No cumple</b> (o NO OK / fuera de tolerancia) genera su <b>hallazgo</b> automáticamente, con su responsable y su plazo en días hábiles según la clasificación. Ese hallazgo sigue su flujo: aceptar, acciones con evidencia y verificación por un Administrador.<br>Antes de finalizar puedes <b>Guardar avance</b> las veces que quieras; después de finalizar ya no se editan las respuestas.", ["¿Cómo cierro un hallazgo?", "¿Qué evidencia pongo?"]);
    if (has(/que puedes|ayuda|para que sirves|que sabes/)) return db.can.viewerOnly
      ? R(`Con tu rol (${role}) puedo darte un <b>resumen</b> de la planta, explicarte <b>términos</b> (LPA, 8D, SCAR…) y decirte qué <b>permisos</b> tienes.`, ["Dame un resumen", "¿Qué permisos tengo?"])
      : R("Puedo ayudarte con:<br>• <b>Un folio</b>: estado, responsable, plazo y qué sigue; con un <b>AUD-</b> te doy parte, producto, línea, proceso y turno<br>• <b>Reportes interactivos</b> (para presentar o guardar en PDF): cumplimiento semanal, por auditor, hallazgos y por parte/línea<br>• Tus <b>pendientes</b> (los mismos de tu bandeja) y un <b>resumen</b><br>• <b>Cifras</b>: hallazgos abiertos, vencidos, en verificación; auditorías vencidas<br>• <b>Cómo hacer</b> algo: crear un plan, ejecutar una auditoría, cerrar un hallazgo<br>• <b>Permisos</b> por rol y <b>llevarte</b> a cualquier módulo<br><small>Lo que no hago: ejecutar auditorías, cerrar o aprobar hallazgos, llenar 8D, medir piezas ni responder a clientes. Eso lo hace una persona con evidencia real, pero te guío paso a paso.</small>", ["Cumplimiento semanal", "Pendientes", "¿Cómo hago mi auditoría?"]);
    const g = nq.match(/(?:que es|que significa|que quiere decir)\s+(?:un |una |el |la )?([a-z0-9]+)/);
    if (g && C.glossary[g[1]]) return R(`<b>${esc(g[1].toUpperCase())}</b>: ${esc(C.glossary[g[1]])}`);
    const how = C.howto.find(([re]) => re.test(nq));
    if (how) { const [, txt, route, cap] = how; const blocked = cap && !db.can[cap]; return R(txt + (blocked ? `<br>🔒 Con tu rol (${role}) no puedes hacerlo; lo hace un Manager o Administrador.` : route && canGo(route) ? `<br><a data-go="${route}">Ir ahí</a>` : ""), []); }

    /* 2 · Folio o registro mencionado */
    const found = this.find(nq);
    if (found.hidden) return R(`Ese folio existe, pero ${db.can.viewerOnly ? `tu rol (${role}) solo ve el Dashboard` : "no está asignado a ti"} 🔒.`, ["Pendientes"]);
    if (found.recs.length === 1) return this.about(found.recs[0], nq, { has, link, R });
    if (found.recs.length > 1) return R(`Encontré varios:<br>${found.recs.map((r) => `${link(r)} · ${esc(r.title)}`).join("<br>")}<br>¿De cuál hablamos?`, found.recs.slice(0, 3).map((r) => r.code));

    /* 3 · Navegación */
    if (has(/\b(llevame|ir a|ve a|vamos a|abre|abrir|quiero ver|muestrame|navega)\b/)) {
      const s = has(/internas?/) ? C.sections.find((x) => x.id === "internas") : C.sections.find((x) => x.match.test(nq));
      if (s) {
        if (!canGo(s.route)) return R(`Tu rol (${role}) no tiene acceso a <b>${esc(WS_LABEL[s.id] || s.id)}</b> 🔒. Un Administrador puede cambiar tu rol.`, ["¿Qué permisos tengo?"]);
        return R(`Listo, te llevo a <b>${esc(WS_LABEL[s.id] || "Configuración")}</b> ✨`, [], null, () => C.go(s.route));
      }
    }
    if (has(/donde estoy|que es esta pantalla|que veo aqui/)) { const s = C.sections.find((x) => x.id === C.currentSection()); return R(`Estás en <b>${esc(WS_LABEL[C.currentSection()] || "GUVEL Quality")}</b>. ${esc(s?.blurb || "")}`, this.sectionChips()); }

    /* 3b · Reportes / dashboards exportables a Excel */
    if (has(/reporte|dashboard|tablero|excel|exporta|cumplimiento/)) {
      if (db.can.viewerOnly) return R(`Con tu rol (${role}) no puedes generar reportes 🔒. Un Administrador puede darte acceso.`, ["Dame un resumen"]);
      const id = has(/\bauditor(es)?\b/) ? "auditor" : has(/parte|linea|producto/) ? "parte" : has(/hallazgo/) ? "hallazgos" : has(/cumplimiento|semanal|semana/) ? "semanal" : null;
      if (!id) return R("¿Qué reporte armo? Te muestro el resumen aquí y lo abres como reporte interactivo 📊", ["Cumplimiento semanal", "Cumplimiento por auditor", "Reporte de hallazgos", "Reporte por parte y línea"]);
      const weeks = Math.min(26, Math.max(1, +(nq.match(/(\d+)\s*semanas?/) || [])[1] || 8));
      const per = periodFromText(nq), pr = resolvePeriod(per);
      return R(this.dashHTML(id, pr ? { weeks, ...pr, mode: per.mode, month: per.month } : { weeks }) + (own ? `<br><small>Incluye solo lo asignado a ti.</small>` : ""), Object.entries({ semanal: "Cumplimiento semanal", auditor: "Cumplimiento por auditor", hallazgos: "Reporte de hallazgos", parte: "Reporte por parte y línea" }).filter(([k]) => k !== id).map(([, v]) => v).slice(0, 2));
    }

    /* 4 · Cifras, pendientes y resumen */
    if (has(/pendient|que me toca|por hacer|mi bandeja/)) {
      if (db.can.viewerOnly) return R(`Con tu rol (${role}) no tienes tareas asignadas 🐾`, ["Dame un resumen"]);
      const P = C.pending(); if (!P.length) return R("No tienes nada pendiente. ¡Buen trabajo! 🎉", ["Dame un resumen"]);
      return R(`Tienes <b>${P.length}</b> en tu bandeja:<br>${P.slice(0, 5).map((i) => `• <a data-go="${esc(i.href)}">${esc(i.title)}</a>${i.tone === "danger" ? " · <b>urgente</b>" : ""}`).join("<br>")}${P.length > 5 ? `<br>… y ${P.length - 5} más (campana 🔔).` : ""}`, ["Dame un resumen"]);
    }
    if (has(/auditorias?/) && has(/cuant|cuales|vencid|programad|complet|pendiente/)) {
      const A = visibleA(), st = has(/con retraso|tarde|atrasad/) && has(/complet|hech|realiz/) ? "completada_tarde" : has(/vencid/) ? "vencida" : has(/programad/) ? "programada" : has(/complet/) ? "completada" : has(/en proceso/) ? "en_proceso" : null;
      const l = st ? A.filter((a) => auditStatus(a) === st) : A;
      return R(`Hay <b>${l.length}</b> auditoría${l.length === 1 ? "" : "s"}${st ? " " + (st === "completada_tarde" ? (l.length === 1 ? "completada con retraso" : "completadas con retraso") : st.replace("_", " ") + (l.length === 1 ? "" : "s")) : ""}${own}.${l.length && l.length <= 5 ? "<br>" + l.map((a) => { const r = C.records().find((x) => x.id === a.id); return `${link(r)} · ${esc(r.title)} · ${fmtDate(a.scheduled_date)}`; }).join("<br>") : ""}`, ["Pendientes"]);
    }
    if (has(/notificacion|quejas?|scar|clientes?/) && has(/cuant|cuales|abiertas?|vencen/)) {
      const N = C.records().filter((r) => r.k === "notificación" && r.status === "abierta");
      return R(N.length ? `Hay <b>${N.length}</b> notificaciones de cliente abiertas${own}:<br>${N.slice(0, 5).map((r) => `${link(r)} · ${esc(r.title)}${r.due ? ` · responder ${daysTo(r.due) < 0 ? `<b>vencido hace ${-daysTo(r.due)} d</b>` : "antes del " + fmtDate(r.due)}` : ""}`).join("<br>")}` : "No hay notificaciones de cliente abiertas en tu alcance 🎉");
    }
    if (has(/inspeccion|solicitud/)) {
      if (!db.can.qualityControl) return R(`Las inspecciones son de Quality Control y tu rol (${role}) no entra ahí 🔒.`, ["¿Qué permisos tengo?"]);
      const S = db.rows("inspection_requests"), pend = S.filter((r) => r.status === "pendiente");
      return R(`Hay <b>${S.length}</b> solicitudes de inspección; <b>${pend.length}</b> pendientes.${pend.length ? "<br>" + pend.slice(0, 5).map((r) => `• ${esc(r.code)} · ${esc(r.part_number || "")}`).join("<br>") : ""}<br><a data-go="inspecciones">Ir a Inspecciones</a>`);
    }
    const wantF = has(/hallazgo|abiert|vencid|verificacion|cerrad|aceptar/) && has(/cuant|cuales|lista|hay|dame|muestra|hallazgos/);
    if (wantF) {
      if (db.can.viewerOnly) { const all = db.rows("findings"); return R(`En la planta hay <b>${all.filter((f) => f.status !== "cerrado").length}</b> hallazgos abiertos y <b>${all.filter((f) => overdueKind(f)).length}</b> con plazo vencido. Con tu rol (${role}) ves las cifras, pero no puedes abrir cada registro 🔒.`); }
      let l = visibleF(), what = "hallazgos";
      const mod = has(/internas?/) ? "internas" : has(/issues|cliente/) ? "issues" : null; if (mod) l = l.filter((f) => findingWs(f) === mod);
      if (has(/vencid|atrasad/)) { l = l.filter((f) => overdueKind(f)); what += " con plazo vencido"; }
      else if (has(/verificacion/)) { l = l.filter((f) => stageOf(f) === "verificacion"); what += " en verificación"; }
      else if (has(/cerrad/)) { l = l.filter((f) => f.status === "cerrado"); what += " cerrados"; }
      else if (has(/aceptar/)) { l = l.filter((f) => ["abierto", "registro"].includes(stageOf(f))); what += " por aceptar"; }
      else { l = l.filter((f) => f.status !== "cerrado"); what += " abiertos"; }
      const recs = l.map((f) => C.records().find((r) => r.id === f.id)).filter(Boolean);
      return R(`Hay <b>${l.length}</b> ${what}${mod ? " de " + WS_LABEL[mod] : ""}${own}.${recs.length && recs.length <= 6 ? "<br>" + recs.map((r) => `${link(r)} · ${esc(r.title)} <small>(${esc(r.status)})</small>`).join("<br>") : ""}`, recs.length ? [`¿Qué sigue con el ${recs[0].code}?`, "Pendientes"] : ["Dame un resumen"]);
    }
    if (has(/resumen|panorama|como va todo|estado general|novedades/)) {
      const F = db.can.viewerOnly ? db.rows("findings") : visibleF(), open = F.filter((f) => f.status !== "cerrado"), late = F.filter((f) => overdueKind(f)), ver = F.filter((f) => stageOf(f) === "verificacion");
      const aLate = (db.can.viewerOnly ? db.rows("audits") : visibleA()).filter((a) => auditStatus(a) === "vencida").length, P = db.can.viewerOnly ? [] : C.pending();
      return R(`Resumen de hoy, ${esc(first())}${own}:<br>• <b>${open.length}</b> hallazgos abiertos, <b>${late.length}</b> con plazo vencido, ${ver.length} en verificación<br>• ${aLate} auditoría${aLate === 1 ? "" : "s"} vencida${aLate === 1 ? "" : "s"}${db.can.viewerOnly ? "" : `<br>• <b>${P.length}</b> pendiente${P.length === 1 ? "" : "s"} en tu bandeja`}`, [late.length ? "Hallazgos vencidos" : "Pendientes", "¿Qué pasó últimamente?"]);
    }
    if (has(/ultimos cambios|que paso|actividad|ultimamente|reciente/)) {
      const ev = db.rows("activity_log").slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 4);
      return R(ev.length ? "Lo más reciente:<br>" + ev.map((e) => `• <b>${esc(person(e.user_id))}</b> ${esc(e.action || "")} ${esc(e.table_name || e.entity || "")} <small>(${esc(timeAgo(e.created_at))})</small>`).join("<br>") : "Todavía no hay actividad registrada aquí.", ["Dame un resumen"]);
    }

    /* 5 · Permisos y personas */
    if (has(/permiso|\bpuedo\b|roles?\b|que puede\b|acceso/)) {
      if (has(/cada rol|roles|que puede (un|el|cada)/) && !has(/\bmis\b|\btengo\b/)) return R(C.roles().map(([r, s]) => `• <b>${esc(roleLabel(r))}</b>: ${esc(s)}`).join("<br>"), ["¿Qué permisos tengo?"]);
      return R(`Eres <b>${esc(role)}</b>:<br>${C.permissions().map(([l, ok]) => `${ok ? "✅" : "🔒"} ${esc(l)}`).join("<br>")}`, ["¿Qué permisos tiene cada rol?"]);
    }
    const who = db.rows("profiles").find((x) => norm(x.full_name).split(" ").some((w) => w.length >= 4 && nq.split(" ").includes(w)));
    if (who && has(/quien es|que hace|rol de|puesto|de quien/)) return R(`<b>${esc(who.full_name)}</b>${who.area ? " · " + esc(who.area) : ""}. Rol: ${esc(roleLabel(who.role))}.`);

    /* 6 · Seguimiento con contexto */
    const ctx = this.ctx.rec && C.records().find((r) => r.id === this.ctx.rec);
    if (ctx && has(/\b(lo|ese|este|esa|su|y)\b|responsable|verifica|vence|sigue|estado|plazo/)) return this.about(ctx, nq, { has, link, R });

    /* 7 · No entendí */
    const words = nq.split(" ").filter((w) => w.length >= 4 && !STOP.has(w)); let best = null;
    C.records().forEach((r) => norm(r.title).split(/[^a-z0-9]+/).forEach((hw) => words.forEach((w) => { const s = lev(w, hw); if (hw.length >= 4 && s <= 1 && (!best || s < best.s)) best = { r, s }; })));
    if (best) return R(`No estoy segura… ¿te refieres a ${link(best.r)} · ${esc(best.r.title)}?`, [best.r.code]);
    return R("Mmm, de eso no sé todavía 🐾 Prueba con un folio (“HAL-0001”), o pregúntame por “pendientes”, “hallazgos vencidos”, “dame un resumen” o “¿cómo creo un plan?”.", ["¿Qué puedes hacer?", "Dame un resumen"]);
  },

  /** Mini dashboard dentro del chat + botones para abrir/descargar el reporte HTML interactivo */
  dashHTML(id, opts) {
    const rep = REPORTS[id], d = summary(id, opts);
    const fmt = (v, kind) => (v == null ? "—" : kind === "pct" ? Math.round(v * 100) + "%" : String(v));
    const bars = d.series.length ? `<div class="ybars">${d.series.slice(0, 10).map((s) => { const h = s.h == null ? 0 : Math.max(4, Math.round(s.h * 100)); return `<div title="${esc(s.label)} · ${fmt(s.value, d.fmt)}"><i style="height:${h}%"${s.h == null ? ' class="na"' : ""}></i><span>${esc(String(s.label).slice(0, 9))}</span></div>`; }).join("")}</div>` : "<small>Sin datos para graficar todavía.</small>";
    const sel = opts?.mode === "month" ? opts.month : opts?.mode === "range" ? "range" : "all";
    const per = `<div class="yper"><select aria-label="Periodo del reporte">${[["all", id === "semanal" ? `Últimas ${opts?.weeks || 8} semanas` : id === "auditor" ? "Hasta 30 días adelante" : "Todo el historial"], ...monthOptions(), ["range", "Rango de fechas…"]].map(([v, l]) => `<option value="${v}" ${v === sel ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>${sel === "range" ? `<span><input type="date" class="yper-from" value="${esc(opts.from)}" aria-label="Desde"><input type="date" class="yper-to" value="${esc(opts.to)}" aria-label="Hasta"></span>` : ""}</div>`;
    const dopts = esc(JSON.stringify(opts?.from ? { from: opts.from, to: opts.to, label: opts.label } : {}));
    return `<div class="ydash" data-rid="${id}" data-weeks="${opts?.weeks || 8}"><b>${esc(rep.title)}</b>${per}<div class="ykpis">${d.kpis.map((k) => `<div class="${k.tone === "bad" && k.value ? "bad" : ""}"><strong>${fmt(k.value, k.fmt)}</strong><span>${esc(k.label)}</span></div>`).join("")}</div>${bars}<small>${esc(d.note)}</small>
      <div class="ydl-row"><button type="button" class="ydl" data-rep="${id}" data-act="open" data-weeks="${opts?.weeks || 8}" data-opts="${dopts}">📊 Abrir reporte</button><button type="button" class="ydl ghost" data-rep="${id}" data-act="save" data-weeks="${opts?.weeks || 8}" data-opts="${dopts}">⬇ Descargar</button></div></div>`;
  },

  /** Ficha de una auditoría: lo que se pregunta en piso (parte, producto, línea, proceso, turno…) */
  auditCard(r, link) {
    const a = r.raw, i = auditInfo(a), p = db.get("audit_plans", a.plan_id), fs = db.rows("findings").filter((f) => f.audit_id === a.id && C.records().some((x) => x.id === f.id));
    const row = (l, v) => (v ? `<br>${l}: <b>${esc(v)}</b>` : "");
    return `${link(r)} · ${esc(p?.name || p?.audit_type || "Auditoría")} <small>(${esc(p?.audit_type || "")}${a.level ? " · Nivel " + a.level : ""})</small>`
      + row("Número de parte", i.part_number) + row("Producto", i.product_name) + row("Línea / celda", i.line) + row("Cliente", i.client?.name)
      + row("Proceso", i.proc ? `${i.proc.code} · ${i.proc.name}` : i.area?.name) + row("Formato", i.form ? `${i.form.code} · ${i.form.name}` : "") + row("Turno", i.shift ? `Turno ${i.shift}` : "")
      + `<br>Auditor: <b>${esc(person(a.assigned_to))}</b> · ${fmtDate(a.scheduled_date)} · <b>${esc(String(AUDIT_STATUS[auditStatus(a)]?.[0] || auditStatus(a)).toLowerCase())}</b>${a.score != null ? ` · resultado <b>${Number(a.score).toFixed(0)}%</b>` : ""}`
      + (fs.length ? `<br>Hallazgos generados: ${fs.map((f) => link(C.records().find((x) => x.id === f.id))).join(", ")}` : "");
  },

  about(r, nq, { has, link, R }) {
    const f = r.k === "hallazgo" ? r.raw : null;
    this.ctx.topic = r.k === "auditoría" ? "auditoria" : r.k === "notificación" ? "notificacion" : f && isEightD(f) ? "8d" : "hallazgo";   // para "¿y cómo lo hago?"
    const next =[`¿Quién lo verifica?`, `¿Qué sigue con el ${r.code}?`];
    if (has(/abre|abrir|ficha|muestra|ver el|ver la/)) return R(`Abriendo ${link(r)} 📄`, [], r, () => C.go(r.href));
    if (r.k === "auditoría" && !has(/responsable|quien lo/)) return R(this.auditCard(r, link), [`Abre el ${r.code}`, "Reporte por parte y línea"], r);
    if (f && has(/verifica|cierra|valida|aprueba/)) { const admins = db.rows("profiles").filter((p) => p.role === "admin" && p.active && p.company_id === me().company_id).map((p) => `<b>${esc(p.full_name)}</b>`); return R(`${admins.join(", ") || "Un Administrador"} (Administrador) verifica y cierra ${link(r)}.${db.can.admin ? " O sea, tú 😉" : ""}`, [`¿Qué sigue con el ${r.code}?`], r); }
    if (has(/responsable|dueno|asignad|quien lo/)) return R(`<b>${esc(person(r.owner))}</b> es responsable de ${link(r)}.`, next, r);
    if (f && has(/sigue|siguiente|falta|que hago|paso|puedo/)) {
      const st = stageOf(f);
      const mayAct = isEightD(f) ? (canRegister(f) || canSetStrategy(f) || canActD(f) || canVerify8D(f)) : (canAct(f) || canVerify(f));
      const txt = f.status === "cerrado" ? "Nada: ya está cerrado 🎉"
        : st === "verificacion" ? "Un Administrador acepta (se cierra) o rechaza (vuelve a acciones)."
        : st === "abierto" ? `${esc(person(f.owner_id))} debe aceptarlo (o trasladarlo) y planear sus acciones.`
        : f.status === "registro" ? "Un Administrador debe registrarlo." : f.status === "detalles" ? "Un Administrador define la estrategia (8D o 4D)."
        : `${esc(person(f.owner_id))} trabaja la etapa <b>${esc(r.status)}</b> y la envía al siguiente paso.`;
      return R(`${link(r)} está en <b>${esc(r.status)}</b>. Sigue: ${txt}<br>${f.status === "cerrado" ? "" : mayAct ? "✅ Tú puedes hacer ese paso desde la ficha." : "🔒 Con tu rol o asignación, ese paso no te toca."}`, [`Abre el ${r.code}`], r);
    }
    if (f || has(/vence|fecha|plazo|limite|cuando/)) {
      const m = f ? milestones(f).m1 : null, d = daysTo(r.due);
      const plazo = f ? m.text : r.due ? `${r.k === "auditoría" ? "programada para el" : "vence el"} ${fmtDate(r.due)}${d != null ? ` (${d < 0 ? `hace ${-d} días` : d === 0 ? "hoy" : `en ${d} días`})` : ""}` : "sin fecha";
      if (has(/vence|fecha|plazo|limite|cuando/)) return R(`${link(r)} · ${esc(plazo)}.`, next, r);
      return R(`${link(r)} · ${esc(r.title)}<br>Estado: <b>${esc(r.status)}</b> · ${esc(WS_LABEL[findingWs(f)] || "")}<br>Responsable: <b>${esc(person(r.owner))}</b> · ${esc(plazo)}${overdueKind(f) ? " ⚠️" : ""}`, next.concat([`Abre el ${r.code}`]), r);
    }
    return R(`${link(r)} · ${esc(r.title)}<br>${esc(r.k[0].toUpperCase() + r.k.slice(1))} · <b>${esc(String(r.status).replace("_", " "))}</b><br>Responsable: <b>${esc(person(r.owner))}</b>${r.due ? " · " + fmtDate(r.due) : ""}`, [`Abre el ${r.code}`], r);
  },
};

/* ------------------------- Conexión con el portal ------------------------- */
function wire() {
  if (!document.querySelector(".topbar")) return;
  Yume.build();
  // Botón de chat en la barra superior
  const bell = document.querySelector(".bell-wrap");
  if (bell && !document.querySelector(".yume-chat")) bell.insertAdjacentHTML("beforebegin", `<button class="top-btn yume-chat" type="button" title="Pregúntale a Yume AI" aria-label="Abrir Yume AI"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg></button>`);
  // Buscador global: último resultado "Preguntar a Yume AI"
  const box = document.getElementById("sresults"), input = document.getElementById("gsearch");
  if (box && !box.dataset.yume) {
    box.dataset.yume = "1";
    new MutationObserver(() => {
      const pop = box.querySelector(".sr-pop"), q = input.value.trim();
      if (!pop || !q || pop.querySelector(".ask-yume")) return;
      pop.insertAdjacentHTML("beforeend", `<a href="#" class="ask-yume" data-yask="${esc(q)}">✨<span>Preguntar a Yume AI: «${esc(q)}»</span></a>`);
    }).observe(box, { childList: true, subtree: true });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" && input.value.trim()) { e.preventDefault(); const q = input.value.trim(); box.innerHTML = ""; input.value = ""; Yume.open(q); } });
  }
  if (Yume.started && !Yume.el.hidden) return;
  Yume.started = false;   // el abanico se recalcula con los datos y la sección actuales
}
document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-yask]"); if (a) { e.preventDefault(); document.getElementById("sresults").innerHTML = ""; document.getElementById("gsearch").value = ""; Yume.open(a.dataset.yask); return; }
  if (e.target.closest(".yume-chat")) Yume.toggle();
});
onAfterRender(wire);
setTimeout(wire, 0);   // por si el primer render ocurrió antes (en modo demo arranca en microtareas)
window.GQYume = { Yume, YUME_CONFIG, Eyes };   // para pruebas desde la consola
