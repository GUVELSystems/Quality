/* =====================================================================
   Periodo de análisis (Dashboard y reportes de Yume AI)
   p = { mode: "all" | "month" | "range", month: "AAAA-MM", from: "AAAA-MM-DD", to: "AAAA-MM-DD" }
   resolvePeriod(p) → { from, to, label } o null (= todo el historial)
   ===================================================================== */
import { today, isoDate, fmtDate, MONTHS_LONG } from "./utils.js";

const pad = (n) => String(n).padStart(2, "0");
const MONTH_RE = /^\d{4}-\d{2}$/, DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const monthRange = (key) => {
  const [y, m] = key.split("-").map(Number);
  return { from: `${key}-01`, to: `${key}-${pad(new Date(y, m, 0).getDate())}`, label: `${MONTHS_LONG[m - 1]} ${y}` };
};
export const currentMonth = () => today().slice(0, 7);
export const shiftMonth = (key, n) => { const [y, m] = key.split("-").map(Number), d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };

export function resolvePeriod(p) {
  if (!p || p.mode === "all") return null;
  if (p.mode === "month" && MONTH_RE.test(p.month || "")) return monthRange(p.month);
  if (p.mode === "range" && DATE_RE.test(p.from || "") && DATE_RE.test(p.to || "")) {
    const [from, to] = p.from <= p.to ? [p.from, p.to] : [p.to, p.from];
    return { from, to, label: `${fmtDate(from)} – ${fmtDate(to)}` };
  }
  return null;
}

/** Fecha local (AAAA-MM-DD) de una fecha simple o de una marca de tiempo ISO */
export const dayOf = (v) => (!v ? "" : String(v).length <= 10 ? String(v) : isoDate(new Date(v)));
/** ¿La fecha cae dentro del periodo? Sin periodo, todo cuenta */
export const inPeriod = (v, r) => !r || (!!v && dayOf(v) >= r.from && dayOf(v) <= r.to);

/** Los últimos n meses (el actual primero) para el selector */
export const monthOptions = (n = 12) => Array.from({ length: n }, (_, i) => { const k = shiftMonth(currentMonth(), -i); return [k, monthRange(k).label]; });

/** Lista de meses (AAAA-MM) que cubre un rango, máx. 12 (los últimos) */
export function monthsIn(r) {
  const out = []; let k = r.from.slice(0, 7);
  while (k <= r.to.slice(0, 7) && out.length < 60) { out.push(k); k = shiftMonth(k, 1); }
  return out.slice(-12);
}

/**
 * Barra de filtro: Periodo [Todo | mes… | Rango] + desde/hasta cuando es rango.
 * action: nombre del data-change que recibe los cambios (data-key = mode | month | from | to).
 */
export function periodBar(p, action, { allLabel = "Todo el historial" } = {}) {
  const sel = p.mode === "month" ? p.month : p.mode;
  const opts = [["all", allLabel], ...monthOptions(), ["range", "Rango de fechas…"]];
  return `<div class="period-bar" role="group" aria-label="Periodo">
    <label class="period-l" for="${action}-sel">Periodo</label>
    <select class="select" id="${action}-sel" data-change="${action}" data-key="sel">${opts.map(([v, l]) => `<option value="${v}" ${v === sel ? "selected" : ""}>${l}</option>`).join("")}</select>
    ${p.mode === "range" ? `<label class="period-d">Desde <input class="input" type="date" value="${p.from || ""}" max="${p.to || ""}" data-change="${action}" data-key="from"></label>
    <label class="period-d">Hasta <input class="input" type="date" value="${p.to || ""}" min="${p.from || ""}" data-change="${action}" data-key="to"></label>` : ""}
  </div>`;
}

/** Aplica el cambio de un control de periodBar sobre p (lo modifica y lo devuelve) */
export function applyPeriodChange(p, key, value) {
  if (key === "sel") {
    if (value === "all") p.mode = "all";
    else if (value === "range") { p.mode = "range"; const m = monthRange(currentMonth()); p.from = p.from || m.from; p.to = p.to || today(); }
    else if (MONTH_RE.test(value)) { p.mode = "month"; p.month = value; }
  } else if (key === "from" || key === "to") { if (DATE_RE.test(value)) p[key] = value; }
  return p;
}

/** Lee un periodo escrito en lenguaje natural (texto ya normalizado: minúsculas y sin acentos) */
const MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export function periodFromText(nq) {
  const iso = nq.match(/(\d{4}-\d{2}-\d{2})\s*(?:al|a|hasta|-)\s*(\d{4}-\d{2}-\d{2})/);
  if (iso) return { mode: "range", from: iso[1], to: iso[2] };
  const dmy = nq.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\s*(?:al|a|hasta|-)\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (dmy) return { mode: "range", from: `${dmy[3]}-${pad(dmy[2])}-${pad(dmy[1])}`, to: `${dmy[6]}-${pad(dmy[5])}-${pad(dmy[4])}` };
  if (/este mes|mes actual/.test(nq)) return { mode: "month", month: currentMonth() };
  if (/mes pasado|mes anterior/.test(nq)) return { mode: "month", month: shiftMonth(currentMonth(), -1) };
  const i = MES.findIndex((m) => new RegExp(`\\b${m}\\b`).test(nq));
  if (i >= 0) {
    const y = +(nq.match(/\b(20\d{2})\b/) || [])[1] || (() => { const c = currentMonth(), k = `${c.slice(0, 4)}-${pad(i + 1)}`; return k > c ? +c.slice(0, 4) - 1 : +c.slice(0, 4); })();
    return { mode: "month", month: `${y}-${pad(i + 1)}` };
  }
  return null;
}
