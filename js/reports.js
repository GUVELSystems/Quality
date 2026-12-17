/* =====================================================================
   Reportes de Yume AI → HTML interactivo y presentable (sin Excel)
   · semanal  → cumplimiento semanal de auditorías (filtro por tipo)
   · auditor  → cumplimiento y resultado por auditor (filtro por tipo)
   · hallazgos → abiertos/cerrados por área, clasificación y etapa (filtro por módulo)
   · parte    → resultados y hallazgos por número de parte y línea (filtro por cliente)
   Cada filtro es una "variante" precalculada: el archivo HTML es autocontenido,
   se abre sin el portal y se puede compartir o guardar como PDF.
   Respeta la visibilidad del rol: Auditor/Supervisor solo ven lo suyo.
   ===================================================================== */
import * as db from "./db.js";
import { auditInfo, findingWs, WS_LABEL } from "./scope.js";
import { stageOf, isEightD, dLabel, STAGE_LABEL, STAGE_LABEL_INTERNAL, isInternal, overdueKind, classOf } from "./workflow.js";
import { auditStatus, completedLate } from "./modules/audits.js";
import { today, addDays, mondayOf, fmtDate, daysBetween } from "./utils.js";
import { inPeriod } from "./period.js";
import { AUDIT_STATUS } from "./constants.js";

// El reporte descargado se abre sin el portal: el logo viaja incrustado (data URL), no como ruta relativa
let LOGO = "";
fetch("assets/guvel-logo.png").then((r) => r.blob()).then((b) => new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); })).then((d) => { LOGO = d; }).catch(() => {});

const own = () => db.can.auditorOnly;
const me = () => db.state.profile?.id;
const auditsInScope = () => db.rows("audits").filter((a) => a.status !== "cancelada" && (!own() || a.assigned_to === me()));
const findingsInScope = () => db.rows("findings").filter((f) => !own() || f.owner_id === me() || f.created_by === me() || f.reviewer_id === me());
const planOf = (a) => db.get("audit_plans", a.plan_id);
const typeOf = (a) => planOf(a)?.audit_type || "—";
const person = (id) => db.get("profiles", id)?.full_name || "Sin asignar";
const pct = (a, b) => (b ? a / b : null);
const avg = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const fLabel = (f) => (isEightD(f) ? dLabel(f.status, f) : isInternal(f) ? STAGE_LABEL_INTERNAL[stageOf(f)] : STAGE_LABEL[stageOf(f)]) || f.status;
const areaOf = (f) => f.area || db.get("areas", f.area_id)?.name || "Sin área";
const due = (a) => a.status === "completada" || a.scheduled_date <= today();   // "ya debía hacerse"
const scoreOf = (a) => (a.status === "completada" && a.score != null && !isNaN(Number(a.score)) ? Number(a.score) / 100 : null);
const stTone = { completada: "ok", completada_tarde: "warn", vencida: "bad", en_proceso: "warn", programada: "info" };
const C = { cyan: "#0CC0DF", navy: "#0F1B2D", red: "#E83B3B", amber: "#E9A21F", green: "#1B9E77", grey: "#B7C5D3", lilac: "#7C5CFF" };
/** Periodo opcional de los reportes: opts.from / opts.to (AAAA-MM-DD) y opts.label */
const periodOf = (o) => (o?.from && o?.to ? { from: o.from, to: o.to, label: o.label || `${fmtDate(o.from)} – ${fmtDate(o.to)}` } : null);
const variantsBy = (items, keyFn, all = "Todos") => { const keys = [...new Set(items.map(keyFn))].filter(Boolean).sort(); return [[all, items], ...keys.map((k) => [k, items.filter((x) => keyFn(x) === k)])]; };

function auditTable(A) {
  return { title: "Detalle de auditorías", search: true, columns: [{ h: "Folio", k: "code", mono: true }, { h: "Fecha", k: "date" }, { h: "Tipo", k: "type" }, { h: "Auditor", k: "who" }, { h: "Parte", k: "part", mono: true }, { h: "Línea", k: "line" }, { h: "Turno", k: "shift" }, { h: "Estado", k: "st", badge: true }, { h: "Resultado", k: "score", fmt: "pct", num: true }],
    rows: A.slice().sort((x, y) => y.scheduled_date.localeCompare(x.scheduled_date)).map((a) => { const i = auditInfo(a), s = auditStatus(a); return { code: a.code, date: a.scheduled_date, type: typeOf(a), who: person(a.assigned_to), part: i.part_number || "—", line: i.line || "—", shift: i.shift ? "T" + i.shift : "—", st: [AUDIT_STATUS[s]?.[0] || s, stTone[s] || "info"], score: scoreOf(a) }; }) };
}

export const REPORTS = {
  semanal: {
    title: "Cumplimiento semanal de auditorías",
    build(opts = {}) {
      const R = periodOf(opts);
      const end = mondayOf(R ? R.to : today());
      const weeks = R ? Math.min(53, Math.round(daysBetween(mondayOf(R.from), end) / 7) + 1) : Math.min(26, Math.max(1, +opts.weeks || 8));
      const starts = Array.from({ length: weeks }, (_, i) => addDays(end, -7 * (weeks - 1 - i)));
      const lo = R ? R.from : starts[0], hi = R ? R.to : addDays(end, 6);
      const inRange = auditsInScope().filter((a) => a.scheduled_date >= lo && a.scheduled_date <= hi);
      const variant = (A) => {
        const wk = starts.map((w) => { const l = A.filter((a) => a.scheduled_date >= w && a.scheduled_date <= addDays(w, 6)), comp = l.filter((a) => a.status === "completada").length, venc = l.filter((a) => auditStatus(a) === "vencida").length, tarde = l.filter(completedLate).length;
          return { w, label: fmtDate(w).replace(/ \d{4}$/, ""), prog: l.length, comp, tarde, venc, pend: l.length - comp - venc, pct: pct(comp, l.filter(due).length) }; });
        const comp = A.filter((a) => a.status === "completada").length, base = A.filter(due).length, sc = A.map(scoreOf).filter((x) => x != null);
        return {
          kpis: [{ label: "Cumplimiento", value: pct(comp, base), fmt: "pct", tone: pct(comp, base) >= .9 ? "ok" : pct(comp, base) >= .7 ? "warn" : "bad", hint: `${comp} de ${base} que ya debían hacerse` }, { label: "Programadas", value: A.length, hint: `${weeks} semanas` }, { label: "Vencidas", value: A.filter((a) => auditStatus(a) === "vencida").length, tone: "bad", hint: "Sin completar a tiempo" }, { label: "Resultado promedio", value: avg(sc), fmt: "pct", hint: `${sc.length} auditorías calificadas` }],
          charts: [{ type: "bars", title: "Auditorías por semana", wide: true, stacked: true, labels: wk.map((x) => x.label), series: [{ name: "Completadas", values: wk.map((x) => x.comp), color: C.cyan }, { name: "Pendientes", values: wk.map((x) => x.pend), color: C.grey }, { name: "Vencidas", values: wk.map((x) => x.venc), color: C.red }, { name: "% Cumplimiento", values: wk.map((x) => x.pct), color: C.navy, line: true }] }],
          tables: [{ title: "Resumen semanal", columns: [{ h: "Semana", k: "w" }, { h: "Programadas", k: "prog", num: true }, { h: "Completadas", k: "comp", num: true }, { h: "Con retraso", k: "tarde", num: true }, { h: "Pendientes", k: "pend", num: true }, { h: "Vencidas", k: "venc", num: true }, { h: "% Cumplimiento", k: "pct", fmt: "pct", num: true, bar: true }], rows: wk.map((x) => ({ ...x, w: `${fmtDate(x.w)} – ${fmtDate(addDays(x.w, 6))}` })) }, auditTable(A)],
        };
      };
      return { subtitle: R ? `${R.label} · ${weeks} semana${weeks === 1 ? "" : "s"}` : `Últimas ${weeks} semanas · ${fmtDate(starts[0])} – ${fmtDate(addDays(end, 6))}`, filterLabel: "Tipo de auditoría", note: "% de cumplimiento = auditorías completadas ÷ las que ya debían hacerse (fecha programada vencida o completadas).", variants: variantsBy(inRange, typeOf).map(([k, A]) => [k, variant(A)]) };
    },
  },
  auditor: {
    title: "Cumplimiento por auditor",
    build(opts = {}) {
      const R = periodOf(opts);
      const all = auditsInScope().filter((a) => (R ? inPeriod(a.scheduled_date, R) : a.scheduled_date <= addDays(today(), 30)));
      const variant = (A) => {
        const by = new Map(); A.forEach((a) => by.set(a.assigned_to || "", [...(by.get(a.assigned_to || "") || []), a]));
        const rows = [...by.entries()].map(([id, l]) => { const c = l.filter((a) => a.status === "completada").length, sc = l.map(scoreOf).filter((x) => x != null);
          return { who: person(id), n: l.length, comp: c, tarde: l.filter(completedLate).length, venc: l.filter((a) => auditStatus(a) === "vencida").length, pct: pct(c, l.filter(due).length), score: avg(sc) }; }).sort((x, y) => (y.pct ?? -1) - (x.pct ?? -1));
        const c = A.filter((a) => a.status === "completada").length, b = A.filter(due).length;
        return {
          kpis: [{ label: "Cumplimiento global", value: pct(c, b), fmt: "pct", tone: pct(c, b) >= .9 ? "ok" : pct(c, b) >= .7 ? "warn" : "bad" }, { label: "Auditores", value: rows.length }, { label: "Auditorías", value: A.length }, { label: "Vencidas", value: A.filter((a) => auditStatus(a) === "vencida").length, tone: "bad" }],
          charts: [{ type: "hbars", title: "% de cumplimiento", fmt: "pct", labels: rows.map((r) => r.who), values: rows.map((r) => r.pct), color: C.cyan }, { type: "hbars", title: "Resultado promedio", fmt: "pct", labels: rows.map((r) => r.who), values: rows.map((r) => r.score), color: C.lilac }],
          tables: [{ title: "Por auditor", columns: [{ h: "Auditor", k: "who" }, { h: "Asignadas", k: "n", num: true }, { h: "Completadas", k: "comp", num: true }, { h: "Con retraso", k: "tarde", num: true }, { h: "Vencidas", k: "venc", num: true }, { h: "% Cumplimiento", k: "pct", fmt: "pct", num: true, bar: true }, { h: "Resultado promedio", k: "score", fmt: "pct", num: true }], rows }, auditTable(A)],
        };
      };
      return { subtitle: R ? `Auditorías programadas en ${R.label}` : "Auditorías programadas hasta los próximos 30 días", filterLabel: "Tipo de auditoría", note: "Resultado promedio = calificación de las auditorías completadas.", variants: variantsBy(all, typeOf).map(([k, A]) => [k, variant(A)]) };
    },
  },
  hallazgos: {
    title: "Hallazgos por área y clasificación",
    build(opts = {}) {
      const R = periodOf(opts);
      const all = findingsInScope().filter((f) => inPeriod(f.created_at, R));
      const variant = (F) => {
        const open = F.filter((f) => f.status !== "cerrado"), late = F.filter((f) => overdueKind(f));
        const areas = [...new Set(F.map(areaOf))].sort((a, b) => F.filter((f) => areaOf(f) === b && f.status !== "cerrado").length - F.filter((f) => areaOf(f) === a && f.status !== "cerrado").length);
        const group = (key) => { const m = new Map(); open.forEach((f) => m.set(key(f), (m.get(key(f)) || 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1]); };
        const byClass = group((f) => classOf(f)?.code || "Sin clasificación"), byStage = group(fLabel);
        const palette = [C.cyan, C.navy, C.lilac, C.amber, C.green, C.red, C.grey, "#5ED8EE"];
        return {
          kpis: [{ label: "Abiertos", value: open.length }, { label: "Plazo vencido", value: late.length, tone: "bad" }, { label: "Cerrados", value: pct(F.length - open.length, F.length), fmt: "pct", tone: "ok", hint: `${F.length - open.length} de ${F.length}` }, { label: "En verificación", value: F.filter((f) => stageOf(f) === "verificacion").length, tone: "warn" }],
          charts: [
            { type: "bars", title: "Por área", stacked: true, wide: true, labels: areas, series: [{ name: "Abiertos", values: areas.map((a) => open.filter((f) => areaOf(f) === a).length), color: C.cyan }, { name: "Plazo vencido", values: areas.map((a) => late.filter((f) => areaOf(f) === a).length), color: C.red, overlay: true }, { name: "Cerrados", values: areas.map((a) => F.filter((f) => areaOf(f) === a && f.status === "cerrado").length), color: C.grey }] },
            { type: "donut", title: "Abiertos por clasificación", labels: byClass.map((x) => x[0]), values: byClass.map((x) => x[1]), colors: palette },
            { type: "donut", title: "Abiertos por etapa", labels: byStage.map((x) => x[0]), values: byStage.map((x) => x[1]), colors: palette.slice().reverse() },
          ],
          tables: [{ title: "Detalle de hallazgos", search: true, columns: [{ h: "Folio", k: "code", mono: true }, { h: "Hallazgo", k: "title", wide: true }, { h: "Módulo", k: "mod" }, { h: "Etapa", k: "stage" }, { h: "Clasif.", k: "cls" }, { h: "Área", k: "area" }, { h: "Responsable", k: "who" }, { h: "Fecha límite", k: "due" }, { h: "Estado", k: "st", badge: true }],
            rows: F.map((f) => ({ code: f.code, title: f.title, mod: WS_LABEL[findingWs(f)] || "", stage: fLabel(f), cls: classOf(f)?.code || "—", area: areaOf(f), who: person(f.owner_id), due: f.due_date || "—", st: f.status === "cerrado" ? ["Cerrado", "ok"] : overdueKind(f) ? ["Vencido", "bad"] : ["En tiempo", "info"] })) }],
        };
      };
      return { subtitle: R ? `Registrados en ${R.label} · corte al ${fmtDate(today())}` : `Corte al ${fmtDate(today())}`, filterLabel: "Módulo", note: "“Plazo vencido” = el reloj de cierre de acciones o de verificación ya se pasó.", variants: variantsBy(all, (f) => WS_LABEL[findingWs(f)]).map(([k, F]) => [k, variant(F)]) };
    },
  },
  parte: {
    title: "Resultados por número de parte y línea",
    build(opts = {}) {
      const R = periodOf(opts);
      const all = auditsInScope().filter((a) => (auditInfo(a).part_number || auditInfo(a).line) && inPeriod(a.scheduled_date, R)), F = findingsInScope();
      const variant = (A) => {
        const m = new Map();
        A.forEach((a) => { const i = auditInfo(a), k = `${i.part_number || "—"}|${i.line || "—"}`; const g = m.get(k) || { part: i.part_number || "—", product: i.product_name || "", line: i.line || "—", client: i.client?.name || "—", list: [] }; g.list.push(a); m.set(k, g); });
        const rows = [...m.values()].map((g) => { const c = g.list.filter((a) => a.status === "completada").length, ids = new Set(g.list.map((a) => a.id)), fs = F.filter((f) => ids.has(f.audit_id));
          return { part: g.part, product: g.product, line: g.line, client: g.client, n: g.list.length, comp: c, score: avg(g.list.map(scoreOf).filter((x) => x != null)), fnd: fs.length, open: fs.filter((f) => f.status !== "cerrado").length }; }).sort((x, y) => y.open - x.open || y.n - x.n);
        return {
          kpis: [{ label: "Partes / líneas", value: rows.length }, { label: "Auditorías", value: A.length }, { label: "Resultado promedio", value: avg(A.map(scoreOf).filter((x) => x != null)), fmt: "pct" }, { label: "Hallazgos abiertos", value: rows.reduce((s, r) => s + r.open, 0), tone: "bad" }],
          charts: [{ type: "hbars", title: "Resultado promedio por parte", fmt: "pct", labels: rows.map((r) => `${r.part} · ${r.line}`), values: rows.map((r) => r.score), color: C.cyan }, { type: "hbars", title: "Hallazgos abiertos por parte", labels: rows.map((r) => `${r.part} · ${r.line}`), values: rows.map((r) => r.open), color: C.red }],
          tables: [{ title: "Por número de parte y línea", search: true, columns: [{ h: "Número de parte", k: "part", mono: true }, { h: "Producto", k: "product" }, { h: "Línea / celda", k: "line" }, { h: "Cliente", k: "client" }, { h: "Auditorías", k: "n", num: true }, { h: "Completadas", k: "comp", num: true }, { h: "Resultado promedio", k: "score", fmt: "pct", num: true, bar: true }, { h: "Hallazgos", k: "fnd", num: true }, { h: "Abiertos", k: "open", num: true }], rows }, auditTable(A)],
        };
      };
      return { subtitle: R ? `Auditorías programadas en ${R.label} · datos de producto del formato` : "Datos de producto heredados del formato de cada auditoría", filterLabel: "Cliente", note: "El número de parte, producto, línea y cliente vienen del formato asignado a cada auditoría.", variants: variantsBy(all, (a) => auditInfo(a).client?.name).map(([k, A]) => [k, variant(A)]) };
    },
  },
};

/** Resumen corto para el mini dashboard dentro del chat de Yume */
export function summary(id, opts) {
  const d = REPORTS[id].build(opts), v = d.variants[0][1], ch = v.charts[0];
  const series = ch.type === "bars" ? ch.labels.map((l, i) => ({ label: l, value: ch.series.filter((s) => !s.line && !s.overlay).reduce((t, s) => t + (s.values[i] || 0), 0) })) : ch.labels.map((l, i) => ({ label: l, value: ch.values[i] }));
  const max = Math.max(1, ...series.map((s) => s.value || 0));
  return { kpis: v.kpis.slice(0, 3), series: series.map((s) => ({ ...s, h: ch.fmt === "pct" ? s.value : (s.value || 0) / max })), fmt: ch.fmt, note: ch.title };
}

/* ------------------------------ Documento HTML ------------------------------ */
export function reportHTML(id, opts) {
  const rep = REPORTS[id], d = rep.build(opts), p = db.state.profile;
  const meta = { title: rep.title, subtitle: d.subtitle, note: d.note, filterLabel: d.filterLabel, by: p?.full_name || "", role: own() ? "Incluye solo lo asignado a quien lo generó" : "", at: new Date().toLocaleString("es-MX", { dateStyle: "long", timeStyle: "short" }), logo: window.__GQA?.logo || LOGO };
  const data = JSON.stringify({ meta, variants: d.variants }).replace(/</g, "\\u003c");
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${meta.title} · GUVEL Quality System</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@700&family=Manrope:wght@400;500;600;700;800&display=swap">
<style>${REPORT_CSS}</style></head><body>
<header class="hero"><div class="wrap"><div class="brand"><img src="${meta.logo}" alt=""><svg viewBox="0 0 120 44" class="mark"><text x="0" y="26" textLength="120" lengthAdjust="spacing" class="m1">GUVEL</text><text x="1" y="41" textLength="118" lengthAdjust="spacing" class="m2">QUALITY SYSTEM</text></svg></div>
<div class="hero-t"><span class="eyebrow">Reporte</span><h1></h1><p class="sub"></p></div><div class="hero-m"><span id="by"></span><span id="at"></span><button id="print" type="button">Guardar como PDF</button></div></div></header>
<main class="wrap"><nav class="filters" aria-label="Filtro"></nav><section class="kpis"></section><section class="charts"></section><section class="tables"></section><p class="note"></p>
<footer>GUVEL Quality System · Reporte generado por Yume AI · Los datos corresponden al momento en que se generó.</footer></main>
<div id="tip" role="tooltip"></div>
<script>const REPORT = ${data};
${REPORT_JS}</script></body></html>`;
}
export function openReport(id, opts) {
  const url = URL.createObjectURL(new Blob([reportHTML(id, opts)], { type: "text/html" }));
  const w = window.open(url, "_blank");   // con "noopener" el navegador devuelve null y no sabríamos si se abrió
  if (w) w.opener = null;
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return !!w;
}
export function downloadReport(id, opts) {
  const url = URL.createObjectURL(new Blob([reportHTML(id, opts)], { type: "text/html" })), a = document.createElement("a");
  a.href = url; a.download = `GUVEL Quality · ${REPORTS[id].title} · ${today()}.html`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const REPORT_CSS = `
:root{--bg:#EAF2F8;--card:#fff;--ink:#0F1B2D;--t2:#52647A;--t3:#7A8A9C;--line:#DDE6EE;--cyan:#0CC0DF;--navy:#0F1B2D;--ok:#1B9E77;--bad:#E83B3B;--warn:#C98400}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14.5px/1.5 Manrope,system-ui,Segoe UI,Arial,sans-serif;-webkit-font-smoothing:antialiased}
.wrap{max-width:1180px;margin:0 auto;padding:0 24px}
.hero{background:radial-gradient(1200px 300px at 85% -20%,rgba(12,192,223,.35),transparent),linear-gradient(135deg,#0F1B2D,#16243A);color:#EAF2F8;padding:28px 0 64px}
.hero .wrap{display:grid;grid-template-columns:auto 1fr auto;gap:28px;align-items:center}
.brand{display:flex;align-items:center;gap:12px}.brand img{width:52px;height:52px;border-radius:14px}.mark{width:124px;height:46px;overflow:visible}
.m1{font-family:Cinzel,Georgia,serif;font-weight:700;font-size:28px;fill:#fff}.m2{font-weight:600;font-size:8.6px;fill:#5ED8EE}
.eyebrow{font-size:11.5px;letter-spacing:.14em;text-transform:uppercase;color:#5ED8EE;font-weight:700}
h1{margin:4px 0 2px;font-size:28px;font-weight:700;letter-spacing:-.01em}.sub{margin:0;color:#A9BACB}
.hero-m{display:grid;gap:4px;justify-items:end;color:#A9BACB;font-size:12.5px}
#print{margin-top:6px;border:0;border-radius:99px;padding:9px 18px;background:#0CC0DF;color:#0F1B2D;font:700 13px Manrope,sans-serif;cursor:pointer}
main{margin-top:-40px}
.filters{display:flex;flex-wrap:wrap;gap:6px;align-items:center;background:var(--card);border-radius:18px;padding:10px 12px;box-shadow:0 8px 24px rgba(15,27,45,.08)}
.filters b{font-size:12px;color:var(--t3);text-transform:uppercase;letter-spacing:.08em;margin:0 8px 0 4px}
.chip{border:0;border-radius:99px;padding:7px 14px;background:#F4F8FB;color:var(--ink);font:600 13px Manrope,sans-serif;cursor:pointer;transition:background .2s,color .2s}
.chip:hover{background:#E4ECF3}.chip.on{background:var(--navy);color:#fff}
.kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin:16px 0}
.kpi{background:var(--card);border-radius:20px;padding:18px 20px;box-shadow:0 1px 2px rgba(15,27,45,.04),0 8px 24px rgba(15,27,45,.05);animation:in .5s both}
.kpi span{font-size:12.5px;color:var(--t2);font-weight:600}.kpi strong{display:block;font-size:32px;font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums;margin-top:4px}
.kpi small{color:var(--t3);font-size:12px}.kpi.ok strong{color:var(--ok)}.kpi.bad strong{color:var(--bad)}.kpi.warn strong{color:var(--warn)}
.charts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.card{background:var(--card);border-radius:20px;padding:18px 20px;box-shadow:0 1px 2px rgba(15,27,45,.04),0 8px 24px rgba(15,27,45,.05);min-width:0;animation:in .5s both}
.card.wide{grid-column:1/-1}.card h2{margin:0 0 10px;font-size:15px;font-weight:700}
.legend{display:flex;flex-wrap:wrap;gap:12px;margin:0 0 6px;font-size:12px;color:var(--t2)}.legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}
svg.chart{width:100%;height:auto;display:block;overflow:visible}svg text{font-family:Manrope,sans-serif}
.col:hover rect,.hb:hover rect,.sl:hover{filter:brightness(1.08)}.col .hit,.hb .hit{fill:transparent}
.donut{display:flex;gap:18px;align-items:center;flex-wrap:wrap}.donut ul{list-style:none;margin:0;padding:0;display:grid;gap:6px;font-size:13px;flex:1;min-width:150px}
.donut li{display:flex;gap:8px;align-items:center}.donut li i{width:10px;height:10px;border-radius:50%}.donut li b{margin-left:auto;font-variant-numeric:tabular-nums}
.tables{display:grid;gap:14px;margin-top:14px}
.tbar{display:flex;gap:10px;align-items:center;margin-bottom:8px;flex-wrap:wrap}.tbar h2{margin:0;flex:1}
.tbar input{border:0;border-radius:12px;background:#F4F8FB;padding:9px 12px;font:500 13.5px Manrope,sans-serif;min-width:220px;outline:none}.tbar input:focus{box-shadow:0 0 0 2px var(--cyan)}
.tbar small{color:var(--t3)}
.tw{overflow:auto;max-height:520px}table{width:100%;border-collapse:collapse;font-size:13.5px}
th{position:sticky;top:0;background:var(--card);text-align:left;font-size:12px;color:var(--t3);font-weight:700;padding:8px 10px;border-bottom:1px solid var(--line);cursor:pointer;white-space:nowrap;user-select:none}
th:hover{color:var(--ink)}th.asc::after{content:" ▲"}th.desc::after{content:" ▼"}
td{padding:9px 10px;border-bottom:1px solid var(--line);vertical-align:middle}tr:hover td{background:#F4F8FB}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}td.mono{font-weight:700;color:#067A8E;white-space:nowrap}
.b{display:inline-block;padding:2px 10px;border-radius:99px;font-size:11.5px;font-weight:700}.b.ok{background:#DCF2EA;color:var(--ok)}.b.bad{background:#FCE6E6;color:var(--bad)}.b.warn{background:#FBF0D6;color:var(--warn)}.b.info{background:#DDF4F9;color:#067A8E}
.pb{display:inline-flex;align-items:center;gap:8px;justify-content:flex-end}.pb i{display:inline-block;width:70px;height:6px;border-radius:99px;background:#E4ECF3;overflow:hidden}.pb i b{display:block;height:100%;background:var(--cyan);border-radius:99px}
.note{color:var(--t2);font-size:12.5px;margin:18px 4px 0}footer{color:var(--t3);font-size:12px;margin:10px 4px 40px}
#tip{position:fixed;z-index:9;pointer-events:none;background:#0F1B2D;color:#fff;border-radius:12px;padding:8px 12px;font-size:12.5px;box-shadow:0 10px 28px rgba(15,27,45,.3);opacity:0;transition:opacity .12s;max-width:260px}
#tip b{display:block;margin-bottom:2px}#tip.on{opacity:1}
.empty{color:var(--t3);padding:24px;text-align:center}
@keyframes in{from{opacity:0;transform:translateY(8px)}}
@media (max-width:860px){.hero .wrap{grid-template-columns:1fr}.hero-m{justify-items:start}.kpis{grid-template-columns:repeat(2,1fr)}.charts{grid-template-columns:1fr}}
@media print{body{background:#fff}.hero{padding:18px 0 24px;-webkit-print-color-adjust:exact;print-color-adjust:exact}#print,.filters,.tbar input{display:none}main{margin-top:12px}
.card,.kpi{box-shadow:none;border:1px solid var(--line);break-inside:avoid}.tw{max-height:none;overflow:visible}*{animation:none!important}@page{size:A4;margin:12mm}}`;

/* Script del documento (sin "</script>" ni dependencias): filtros, gráficas SVG con detalle al pasar el cursor, tablas ordenables y con búsqueda */
const REPORT_JS = `
(function(){
const $=(s,r=document)=>r.querySelector(s),esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,f)=>v==null||v===''?'—':f==='pct'?Math.round(v*100)+'%':typeof v==='number'?v.toLocaleString('es-MX'):v;
const M=REPORT.meta;$('h1').textContent=M.title;$('.sub').textContent=M.subtitle||'';$('#by').textContent=M.by?('Generado por '+M.by):'';$('#at').textContent=M.at+(M.role?' · '+M.role:'');$('.note').textContent=M.note||'';
document.title=M.title+' · GUVEL Quality System';$('#print').onclick=()=>print();
const tip=$('#tip');const showTip=(e,h)=>{tip.innerHTML=h;tip.classList.add('on');const x=Math.min(innerWidth-tip.offsetWidth-10,e.clientX+14),y=Math.max(10,e.clientY-tip.offsetHeight-12);tip.style.left=x+'px';tip.style.top=y+'px'};const hideTip=()=>tip.classList.remove('on');
function bars(c){const W=760,H=280,pl=34,pr=c.series.some(s=>s.line)?40:10,pt=12,pb=46,n=c.labels.length,cw=(W-pl-pr)/Math.max(1,n);
 const stack=c.series.filter(s=>!s.line&&!s.overlay),tot=c.labels.map((_,i)=>stack.reduce((t,s)=>t+(s.values[i]||0),0)),max=Math.max(1,...tot);const Y=v=>H-pb-(v/max)*(H-pt-pb);
 let g='';for(let k=0;k<=4;k++){const v=Math.round(max*k/4),y=Y(v);g+='<line x1="'+pl+'" x2="'+(W-pr)+'" y1="'+y+'" y2="'+y+'" stroke="#E4ECF3"/><text x="'+(pl-8)+'" y="'+(y+4)+'" font-size="11" fill="#7A8A9C" text-anchor="end">'+v+'</text>'}
 c.labels.forEach((l,i)=>{let acc=0,x=pl+i*cw+cw*.18,bw=cw*.64;let r='<g class="col" data-i="'+i+'">';stack.forEach(s=>{const v=s.values[i]||0;if(!v)return;const y0=Y(acc),y1=Y(acc+v);r+='<rect x="'+x+'" y="'+y1+'" width="'+bw+'" height="'+Math.max(0,y0-y1)+'" rx="5" fill="'+s.color+'"/>';acc+=v});
  c.series.filter(s=>s.overlay).forEach(s=>{const v=s.values[i]||0;if(!v)return;r+='<rect x="'+(x+bw*.3)+'" y="'+Y(v)+'" width="'+bw*.4+'" height="'+(H-pb-Y(v))+'" rx="4" fill="'+s.color+'"/>'});
  r+='<rect class="hit" x="'+(pl+i*cw)+'" y="'+pt+'" width="'+cw+'" height="'+(H-pt-pb)+'"/><text x="'+(pl+i*cw+cw/2)+'" y="'+(H-pb+18)+'" font-size="11" fill="#52647A" text-anchor="middle">'+esc(String(l).slice(0,14))+'</text></g>';g+=r});
 c.series.filter(s=>s.line).forEach(s=>{const P=s.values.map((v,i)=>v==null?null:[pl+i*cw+cw/2,H-pb-v*(H-pt-pb)]);let d='';P.forEach((p,i)=>{if(!p)return;d+=(d&&P[i-1]?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1)});
  g+='<path d="'+d+'" fill="none" stroke="'+s.color+'" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>'+P.map(p=>p?'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="4" fill="#fff" stroke="'+s.color+'" stroke-width="2.5"/>':'').join('');
  for(let k=0;k<=4;k++){const y=H-pb-(k/4)*(H-pt-pb);g+='<text x="'+(W-pr+8)+'" y="'+(y+4)+'" font-size="11" fill="#7A8A9C">'+(k*25)+'%</text>'}});
 const el=document.createElement('div');el.innerHTML='<div class="legend">'+c.series.map(s=>'<span><i style="background:'+s.color+'"></i>'+esc(s.name)+'</span>').join('')+'</div><svg class="chart" viewBox="0 0 '+W+' '+H+'">'+g+'</svg>';
 el.querySelectorAll('.col').forEach(n=>{const i=+n.dataset.i;n.onmousemove=e=>showTip(e,'<b>'+esc(c.labels[i])+'</b>'+c.series.map(s=>'<i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:'+s.color+';margin-right:6px"></i>'+esc(s.name)+': <b style="display:inline">'+fmt(s.values[i],s.line?'pct':'')+'</b>').join('<br>'));n.onmouseleave=hideTip});return el}
function hbars(c){const rows=c.labels.map((l,i)=>[l,c.values[i]]);if(!rows.length)return emptyEl();const max=c.fmt==='pct'?1:Math.max(1,...rows.map(r=>r[1]||0)),W=760,rh=30,H=rows.length*rh+6,lw=210;let g='';
 rows.forEach(([l,v],i)=>{const y=i*rh+4,w=v==null?0:(v/max)*(W-lw-60);g+='<g class="hb" data-i="'+i+'"><rect class="hit" x="0" y="'+y+'" width="'+W+'" height="'+rh+'"/><text x="'+(lw-10)+'" y="'+(y+18)+'" font-size="12" fill="#0F1B2D" text-anchor="end">'+esc(String(l).slice(0,30))+'</text><rect x="'+lw+'" y="'+(y+5)+'" width="'+(W-lw-60)+'" height="16" rx="8" fill="#F1F5F9"/><rect x="'+lw+'" y="'+(y+5)+'" width="'+Math.max(0,w)+'" height="16" rx="8" fill="'+c.color+'"/><text x="'+(lw+Math.max(0,w)+8)+'" y="'+(y+18)+'" font-size="12" font-weight="700" fill="#0F1B2D">'+fmt(v,c.fmt)+'</text></g>'});
 const el=document.createElement('div');el.innerHTML='<svg class="chart" viewBox="0 0 '+W+' '+H+'">'+g+'</svg>';el.querySelectorAll('.hb').forEach(n=>{const r=rows[+n.dataset.i];n.onmousemove=e=>showTip(e,'<b>'+esc(r[0])+'</b>'+esc(c.title)+': '+fmt(r[1],c.fmt));n.onmouseleave=hideTip});return el}
function donut(c){const tot=c.values.reduce((a,b)=>a+b,0);if(!tot)return emptyEl();const R=70,r=44,cx=90,cy=90;let a0=-Math.PI/2,g='';
 c.values.forEach((v,i)=>{const a1=a0+v/tot*Math.PI*2,lg=a1-a0>Math.PI?1:0,p=(a,rr)=>[cx+rr*Math.cos(a),cy+rr*Math.sin(a)];const[x0,y0]=p(a0,R),[x1,y1]=p(a1,R),[x2,y2]=p(a1,r),[x3,y3]=p(a0,r);
  g+=v===tot?'<circle class="sl" data-i="'+i+'" cx="'+cx+'" cy="'+cy+'" r="'+(R+r)/2+'" fill="none" stroke="'+c.colors[i%c.colors.length]+'" stroke-width="'+(R-r)+'"/>':'<path class="sl" data-i="'+i+'" d="M'+x0+','+y0+'A'+R+','+R+' 0 '+lg+' 1 '+x1+','+y1+'L'+x2+','+y2+'A'+r+','+r+' 0 '+lg+' 0 '+x3+','+y3+'Z" fill="'+c.colors[i%c.colors.length]+'"/>';a0=a1});
 const el=document.createElement('div');el.className='donut';el.innerHTML='<svg width="180" height="180" viewBox="0 0 180 180">'+g+'<text x="90" y="88" text-anchor="middle" font-size="26" font-weight="800" fill="#0F1B2D">'+tot+'</text><text x="90" y="106" text-anchor="middle" font-size="11" fill="#7A8A9C">total</text></svg><ul>'+c.labels.map((l,i)=>'<li><i style="background:'+c.colors[i%c.colors.length]+'"></i>'+esc(l)+'<b>'+c.values[i]+' · '+Math.round(c.values[i]/tot*100)+'%</b></li>').join('')+'</ul>';
 el.querySelectorAll('.sl').forEach(n=>{const i=+n.dataset.i;n.onmousemove=e=>showTip(e,'<b>'+esc(c.labels[i])+'</b>'+c.values[i]+' ('+Math.round(c.values[i]/tot*100)+'%)');n.onmouseleave=hideTip});return el}
const emptyEl=()=>{const d=document.createElement('div');d.className='empty';d.textContent='Sin datos para este filtro.';return d};
function table(t){const card=document.createElement('div');card.className='card';let q='',sk=null,dir=1;
 card.innerHTML='<div class="tbar"><h2>'+esc(t.title)+'</h2>'+(t.search?'<input type="search" placeholder="Buscar…" aria-label="Buscar en la tabla">':'')+'<small></small></div><div class="tw"><table><thead><tr>'+t.columns.map((c,i)=>'<th data-i="'+i+'" class="'+(c.num?'num':'')+'">'+esc(c.h)+'</th>').join('')+'</tr></thead><tbody></tbody></table></div>';
 const cell=(c,r)=>{const v=r[c.k];if(c.badge)return'<td><span class="b '+v[1]+'">'+esc(v[0])+'</span></td>';if(c.bar&&c.fmt==='pct')return'<td class="num"><span class="pb">'+fmt(v,'pct')+'<i><b style="width:'+(v==null?0:Math.round(v*100))+'%"></b></i></span></td>';return'<td class="'+(c.num?'num':'')+(c.mono?' mono':'')+'">'+esc(fmt(v,c.fmt))+'</td>'};
 const val=(r,c)=>{const v=r[c.k];return c.badge?v[0]:v==null?-Infinity:v};
 const paint=()=>{let rows=t.rows.filter(r=>!q||Object.values(r).join(' ').toLowerCase().includes(q));if(sk!=null){const c=t.columns[sk];rows=rows.slice().sort((a,b)=>{const x=val(a,c),y=val(b,c);return(x>y?1:x<y?-1:0)*dir})}
  card.querySelector('tbody').innerHTML=rows.length?rows.map(r=>'<tr>'+t.columns.map(c=>cell(c,r)).join('')+'</tr>').join(''):'<tr><td colspan="'+t.columns.length+'" class="empty">Nada coincide.</td></tr>';card.querySelector('small').textContent=rows.length+' de '+t.rows.length};
 card.querySelectorAll('th').forEach(th=>th.onclick=()=>{const i=+th.dataset.i;dir=sk===i?-dir:1;sk=i;card.querySelectorAll('th').forEach(x=>x.classList.remove('asc','desc'));th.classList.add(dir>0?'asc':'desc');paint()});
 const inp=card.querySelector('input');if(inp)inp.oninput=()=>{q=inp.value.trim().toLowerCase();paint()};paint();return card}
function render(key){const v=REPORT.variants.find(x=>x[0]===key)[1];
 $('.kpis').innerHTML=v.kpis.map((k,i)=>'<div class="kpi '+(k.tone&&k.value?k.tone:'')+'" style="animation-delay:'+i*50+'ms"><span>'+esc(k.label)+'</span><strong>'+fmt(k.value,k.fmt)+'</strong>'+(k.hint?'<small>'+esc(k.hint)+'</small>':'')+'</div>').join('');
 const ch=$('.charts');ch.innerHTML='';v.charts.forEach((c,i)=>{const card=document.createElement('div');card.className='card'+(c.wide?' wide':'');card.style.animationDelay=(i*60+120)+'ms';card.innerHTML='<h2>'+esc(c.title)+'</h2>';card.appendChild(c.type==='bars'?(c.labels.length?bars(c):emptyEl()):c.type==='hbars'?hbars(c):donut(c));ch.appendChild(card)});
 const tb=$('.tables');tb.innerHTML='';v.tables.forEach(t=>tb.appendChild(table(t)));
 document.querySelectorAll('.chip').forEach(b=>b.classList.toggle('on',b.dataset.k===key))}
$('.filters').innerHTML=REPORT.variants.length>1?'<b>'+esc(M.filterLabel)+'</b>'+REPORT.variants.map(x=>'<button class="chip" type="button" data-k="'+esc(x[0])+'">'+esc(x[0])+'</button>').join(''):'';
if(REPORT.variants.length<2)$('.filters').style.display='none';
$('.filters').onclick=e=>{const b=e.target.closest('.chip');if(b)render(b.dataset.k)};
render(REPORT.variants[0][0]);
})();`;
