/* =====================================================================
   Quality Control · Inspecciones
   Formatos (plantillas "Dimensional Inspection Report" por número de
   parte, con sus características/balloons y tolerancias) · Solicitudes
   (desde el Kiosk o capturadas por el equipo) · Registros (cuando una
   solicitud se atiende, con sus mediciones reales).
   ===================================================================== */
import * as db from "../db.js";
import { esc, uuid, today, fmtDate, fmtDateTime } from "../utils.js";
import { icon } from "../icons.js";
import { setHead, navigate, rerender } from "../router.js";
import { on, onChange, onInput, badge, userCell, empty, openForm, openDialog, confirmDialog, toast } from "../ui.js";
import { attachmentsSection, hooks } from "./attachments.js";
import { exportInspectionResult } from "../pdf-inspection.js";
import { exportInspectionExcel } from "../xlsx-inspection.js";
import { userOpts } from "./shared.js";

hooks.inspection_format = () => rerender();   // al adjuntar el dibujo/imagen del formato, refresca la pantalla
hooks.inspection_record = () => rerender();
const TOL_TYPES = { bilateral: "Bilateral", limits: "Límites (USL/LSL directos)", unilateral_pos: "Unilateral positivo", unilateral_neg: "Unilateral negativo" };
const SERVICE_TYPES = ["Primera pieza", "Dimensional completo", "Recurrente", "Layout", "Otro"];

// USL/LSL y lectura de medidas: en js/limits.js (los comparte la ficha pública pieza.html)
import { computeLimits, pieceCount, measAt } from "../limits.js";
export { computeLimits };

/* ============================= FORMATOS ============================= */
const formatRows = () => db.rows("inspection_formats").sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
const itemsOf = (formatId) => db.rows("inspection_format_items").filter((i) => i.format_id === formatId).sort((a, b) => a.position - b.position);

function newFormatForm() {
  openForm({
    eyebrow: "Formatos", title: "Nuevo formato de inspección", submitLabel: "Crear y continuar",
    fields: [
      { name: "part_number", label: "Número de parte", required: true },
      { name: "part_name", label: "Nombre de la parte", required: true },
      { name: "revision", label: "Revisión / Level" },
      { name: "description", label: "Descripción", type: "textarea", span2: true },
    ],
    onSubmit: async (v) => {
      const r = await db.insert("inspection_formats", { ...v, active: true });
      toast(`Formato ${r.code} creado · agrega las características`, "ok");
      navigate(`inspecciones/formato/${r.id}`);
    },
  });
}
function editFormatMeta(f) {
  openForm({
    eyebrow: f.code, title: "Editar formato", submitLabel: "Guardar",
    fields: [
      { name: "part_number", label: "Número de parte", required: true },
      { name: "part_name", label: "Nombre de la parte", required: true },
      { name: "revision", label: "Revisión / Level" },
      { name: "description", label: "Descripción", type: "textarea", span2: true },
      { name: "active", label: "Activo (disponible para Solicitudes)", type: "select", options: [["true", "Sí"], ["false", "No"]] },
    ],
    values: { ...f, active: String(f.active) },
    onSubmit: async (v) => { await db.update("inspection_formats", f.id, { ...v, active: v.active === "true" }); toast("Formato actualizado", "ok"); await rerender(); },
    onDelete: db.can.qcManage ? async () => { await db.remove("inspection_formats", f.id); navigate("inspecciones/formatos"); } : null,
  });
}

function renderFormatosList(root) {
  const list = formatRows();
  root.innerHTML = `<div class="panel">
    <div class="toolbar"><span class="count">${list.length} formato(s)</span>${db.can.qcManage ? `<button class="btn primary" data-action="insp-fmt-new">${icon("plus")} Nuevo formato</button>` : ""}</div>
    ${list.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Código</th><th>Número de parte</th><th>Nombre</th><th>Revisión</th><th>Características</th><th>Estado</th></tr></thead><tbody>
      ${list.map((f) => `<tr data-action="insp-fmt-open" data-id="${f.id}"><td class="code">${esc(f.code)}</td><td class="mono">${esc(f.part_number)}</td><td>${esc(f.part_name)}</td><td>${esc(f.revision || "—")}</td><td>${itemsOf(f.id).length}</td><td><span class="badge" data-tone="${f.active ? "ok" : "neutral"}">${f.active ? "Activo" : "Inactivo"}</span></td></tr>`).join("")}
      </tbody></table></div>` : empty("Sin formatos", "Crea el primer Dimensional Inspection Report.", "form")}
  </div>`;
}

const ITEM_TYPES = { variable: "Variable", atributo: "Atributo" };
function itemRow(f, it, i, editable) {
  const dk = (k) => `insf:${it.id}:${k}`;
  const itemType = db.state.drafts?.[dk("item_type")] ?? it.item_type ?? "variable";
  const type = db.state.drafts?.[dk("tolerance_type")] ?? it.tolerance_type ?? "bilateral";
  const get = (k, d = "") => db.state.drafts?.[dk(k)] ?? it[k] ?? d;
  const dis = editable ? "" : "disabled";
  const typeSel = `<select class="select sm" data-change="insf-pick" data-key="${dk("item_type")}" data-item="${it.id}" ${dis}>${Object.entries(ITEM_TYPES).map(([k, l]) => `<option value="${k}" ${k === itemType ? "selected" : ""}>${l}</option>`).join("")}</select>`;
  const head = `<td><input class="input sm" data-input="insf" data-key="${dk("balloon_no")}" value="${esc(get("balloon_no"))}" ${dis} style="width:55px"></td>
    <td><input class="input sm" data-input="insf" data-key="${dk("description")}" value="${esc(get("description"))}" ${dis} style="min-width:150px"></td>
    <td>${typeSel}</td>`;
  const del = editable ? `<td><button type="button" class="btn sm ghost icon danger" data-action="insf-item-del" data-id="${it.id}">${icon("close")}</button></td>` : "";
  // Equipo con que se mide esta característica (vernier, micrómetro, CMM, gauge pasa/no pasa…)
  const gauge = `<td><input class="input sm" data-input="insf" data-key="${dk("gauge")}" value="${esc(get("gauge"))}" ${dis} list="insf-gauges" placeholder="Ej. Vernier digital" style="min-width:140px"></td>`;

  if (itemType === "atributo") {
    return `<tr data-item="${it.id}">${head}<td colspan="6" class="muted" style="font-size:12.5px">Se evalúa OK / NOK al capturar la medición — sin tolerancia numérica.</td>${gauge}${del}</tr>`;
  }
  const lim = computeLimits(type, get("nominal"), get("tol_plus"), get("tol_minus"), get("usl"), get("lsl"));
  const tolSel = `<select class="select sm" data-change="insf-pick" data-key="${dk("tolerance_type")}" data-item="${it.id}" ${dis}>${Object.entries(TOL_TYPES).map(([k, l]) => `<option value="${k}" ${k === type ? "selected" : ""}>${l}</option>`).join("")}</select>`;
  const num = (k, placeholder, w = 72) => `<input class="input sm" type="number" step="any" placeholder="${esc(placeholder)}" data-input="insf-live" data-item="${it.id}" data-key="${dk(k)}" value="${esc(get(k))}" ${dis} style="width:${w}px">`;
  const valorCell = type === "limits" ? "—" : type === "unilateral_pos" ? num("tol_plus", "Tol. +", 70) : type === "unilateral_neg" ? num("tol_minus", "Tol. −", 70) : num("tol_plus", "±", 60);
  const uslCell = type === "limits" ? num("usl", "USL", 72) : `<b class="mono" data-usl="${it.id}">${lim.usl ?? "—"}</b>`;
  const lslCell = type === "limits" ? num("lsl", "LSL", 72) : `<b class="mono" data-lsl="${it.id}">${lim.lsl ?? "—"}</b>`;
  return `<tr data-item="${it.id}">${head}
    <td>${tolSel}</td>
    <td>${type === "limits" ? "—" : num("nominal", "Nominal", 70)}</td>
    <td>${valorCell}</td>
    <td>${uslCell}</td>
    <td>${lslCell}</td>
    <td><input class="input sm" data-input="insf" data-key="${dk("unit")}" value="${esc(get("unit"))}" ${dis} style="width:50px" placeholder="mm"></td>
    ${gauge}
    ${del}
  </tr>`;
}

function renderFormatoDetail(root, id) {
  const f = db.get("inspection_formats", id);
  if (!f) { root.innerHTML = empty("No encontrado", "Este formato no existe.", "form"); return; }
  const editable = db.can.qcManage;
  const items = itemsOf(f.id);
  setHead({ eyebrow: `Formatos · ${esc(f.code)}`, title: f.part_number, subtitle: f.part_name,
    actions: `<a class="btn" href="#/inspecciones/formatos">${icon("chevL")} Formatos</a>${editable ? `<button class="btn" data-action="insp-fmt-edit" data-id="${f.id}">${icon("edit")} Editar</button>` : ""}` });
  // Solicitudes pendientes esperando este formato (típicamente un número de parte nuevo del Kiosko)
  const waiting = db.rows("inspection_requests").filter((q) => q.status === "pendiente" && q.format_id === f.id);
  const waitNote = waiting.length ? `<div class="note" style="border-left:4px solid var(--warn, #E8A23B)">
      ${waiting.map((q) => `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><div style="flex:1;min-width:220px"><b>${esc(q.code)}</b> espera este formato · ${esc(q.requester_name || "")}${q.comments ? `<div class="muted" style="white-space:pre-line;font-size:13px">${esc(q.comments)}</div>` : ""}</div>
        <span class="req-acts"><button class="btn sm primary" data-action="insp-req-attend" data-id="${q.id}" ${items.length ? "" : `disabled title="Primero agrega y guarda las características"`}>${icon("check2")} Atender solicitud</button>${cancelBtn(q)}</span></div>`).join("")}
      ${items.length ? "" : `<div class="muted" style="margin-top:6px;font-size:13px">Agrega las características (balloons), adjunta el dibujo y pulsa <b>Guardar características</b>; luego atiende la solicitud.</div>`}
    </div>` : "";
  root.innerHTML = `<div class="stack">${waitNote}
    <div class="panel" style="padding:16px">
      <div class="form-grid">
        <div class="field"><span>Número de parte</span><div class="done-text mono">${esc(f.part_number)}</div></div>
        <div class="field"><span>Descripción</span><div class="done-text">${esc(f.part_name)}${f.description ? " — " + esc(f.description) : ""}</div></div>
        <div class="field"><span>Revisión / Level</span><div class="done-text">${esc(f.revision || "—")}</div></div>
        <div class="field"><span>Estado</span><div class="done-text">${f.active ? "Activo" : "Inactivo"}</div></div>
      </div>
      <div class="form-grid" style="margin-top:14px">
        <div class="field span-2"><span>Dibujo baloneado (PDF)</span>${attachmentsSection("inspection_format", f.id, { ref: "drawing", title: "", canEdit: editable, compact: true, uploadLabel: "Adjuntar dibujo", showCamera: false })}</div>
        <div class="field span-2"><span>Vista isométrica (imagen)</span>${attachmentsSection("inspection_format", f.id, { ref: "iso", title: "", canEdit: editable, compact: true, uploadLabel: "Adjuntar imagen" })}</div>
      </div>
    </div>
    <div class="panel" style="padding:16px">
      <h3 style="margin-bottom:10px">Características (balloons)</h3>
      <div class="table-wrap"><table class="table insf-grid"><thead><tr>
        <th>No.</th><th>Descripción</th><th>Tipo</th><th>Tolerancia</th><th>Nominal</th><th>Valor</th><th>USL</th><th>LSL</th><th>Unidad</th><th>Equipo de medición</th>${editable ? "<th></th>" : ""}
      </tr></thead><tbody>${items.map((it, i) => itemRow(f, it, i, editable)).join("") || `<tr><td colspan="12" class="muted" style="padding:14px">Sin características todavía.</td></tr>`}</tbody></table></div>
      <datalist id="insf-gauges">${[...new Set(db.rows("inspection_format_items").map((x) => (x.gauge || "").trim()).filter(Boolean))].sort().map((g) => `<option value="${esc(g)}">`).join("")}</datalist>
      ${editable ? `<div class="toolbar" style="margin-top:10px">
        <button type="button" class="btn sm" data-action="insf-item-add" data-id="${f.id}">${icon("plus")} Agregar característica</button>
        <button type="button" class="btn sm primary" data-action="insf-save" data-id="${f.id}">${icon("check2")} Guardar características</button>
      </div>` : ""}
    </div>
  </div>`;
}

/* ============================ SOLICITUDES ============================ */
const activeFormats = () => formatRows().filter((f) => f.active !== false);
/** Solicitud de un número de parte nuevo (desde el Kiosko) que todavía no tiene formato */
const needsFormat = (r) => !r.format_id || !db.get("inspection_formats", r.format_id);
const normPN = (s) => String(s || "").toUpperCase().replace(/\s+/g, "");
/** «X» junto a Atender: cancelar la solicitud (Supervisor, Manager y Admin) */
const cancelBtn = (r) => (db.can.qcManage ? `<button type="button" class="btn sm ghost icon req-x" data-action="insp-req-cancel" data-id="${r.id}" title="Cancelar solicitud" aria-label="Cancelar solicitud ${esc(r.code)}">${icon("close")}</button>` : "");
const pendingRequests = () =>db.rows("inspection_requests").filter((r) => r.status === "pendiente").sort((a, b) => (a.created_at || "").localeCompare(b.created_at || ""));

function newRequestForm() {
  const opts = activeFormats().map((f) => [f.id, `${f.part_number} · ${f.part_name}`]);
  openForm({
    eyebrow: "Solicitudes", title: "Nueva solicitud de inspección", size: "wide", submitLabel: "Registrar",
    fields: [
      { name: "requester_name", label: "Solicitante — nombre", required: true },
      { name: "requester_email", label: "Solicitante — correo", type: "email", required: true },
      { name: "shift", label: "Turno" },
      { name: "quantity", label: "Cantidad", type: "number", min: 0 },
      { name: "lot_number", label: "No. de lote" },
      { name: "purchase_order", label: "Orden de compra" },
      { name: "format_id", label: "Número de parte", type: "select", required: true, options: opts.length ? opts : [["", "Sin formatos activos — crea uno en Formatos"]] },
      { name: "operation_no", label: "No. de operación" },
      { name: "service_type", label: "Servicio de inspección", type: "select", options: SERVICE_TYPES.map((s) => [s, s]) },
      { name: "comments", label: "Comentarios / Indicaciones", type: "textarea", span2: true },
    ],
    values: { shift: "", quantity: 1 },
    onSubmit: async (v) => {
      const fmt = db.get("inspection_formats", v.format_id);
      if (!fmt) { toast("Elige un número de parte con formato activo.", "danger"); throw new Error("sin formato"); }
      const r = await db.insert("inspection_requests", { ...v, part_number: fmt.part_number, part_name: fmt.part_name, status: "pendiente" });
      toast(`Solicitud ${r.code} registrada`, "ok"); await rerender();
    },
  });
}

function renderSolicitudes(root) {
  const list = pendingRequests();
  root.innerHTML = `<div class="panel">
    <div class="toolbar"><span class="count">${list.length} solicitud(es) pendiente(s)</span><button class="btn primary" data-action="insp-req-new">${icon("plus")} Nueva solicitud</button></div>
    ${list.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Folio</th><th>Solicitante</th><th>Número de parte</th><th>Lote</th><th>Cantidad</th><th>Servicio</th><th>Recibida</th><th></th></tr></thead><tbody>
      ${list.map((r) => { const nw = needsFormat(r); return `<tr><td class="code">${esc(r.code)}</td><td>${esc(r.requester_name)}<span class="sub">${esc(r.requester_email)}</span></td><td class="mono">${esc(r.part_number)}${nw ? ` <span class="badge" data-tone="warn">Nuevo N/P</span>` : ""}<span class="sub">${nw ? "Sin formato · se crea al atender" : esc(r.part_name)}</span></td><td>${esc(r.lot_number || "—")}</td><td>${r.quantity ?? "—"}</td><td>${esc(r.service_type || "—")}</td><td>${fmtDateTime(r.created_at)}</td><td><span class="req-acts"><button class="btn sm primary" data-action="insp-req-attend" data-id="${r.id}">${icon("check2")} Atender</button>${cancelBtn(r)}</span></td></tr>`; }).join("")}
      </tbody></table></div>` : empty("Sin solicitudes pendientes", "Las solicitudes nuevas del Kiosk o capturadas aquí aparecerán en esta lista.", "inspection")}
  </div>`;
}

/* ============================= REGISTROS ============================= */
function renderRegistros(root) {
  // Registros dimensionales + solicitudes canceladas (quedan como CANCELADA, con su motivo)
  const cancelled = db.rows("inspection_requests").filter((q) => q.status === "cancelada").map((q) => ({ ...q, _cancel: true, created_at: q.cancelled_at || q.updated_at || q.created_at }));
  const list = [...db.rows("inspection_records"), ...cancelled].sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
  const recs = list.length - cancelled.length;
  root.innerHTML = `<div class="panel">
    <div class="toolbar"><span class="count">${recs} registro(s)${cancelled.length ? ` · ${cancelled.length} cancelada(s)` : ""}</span></div>
    ${list.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Folio</th><th>Número de parte</th><th>Lote</th><th>Inspector</th><th>Resultado</th><th>Fecha</th></tr></thead><tbody>
      ${list.map((r) => r._cancel ? `<tr data-action="insp-req-cancel-view" data-id="${r.id}" class="row-cancel"><td class="code">${esc(r.code)}</td><td class="mono">${esc(r.part_number)}<span class="sub">${esc(r.part_name || "")}</span></td><td>${esc(r.lot_number || "—")}</td><td>${userCell(db.get("profiles", r.cancelled_by))}</td><td><span class="badge" data-tone="neutral">Cancelada</span><span class="sub" title="${esc(r.cancel_reason || "")}">${esc((r.cancel_reason || "").slice(0, 60))}${(r.cancel_reason || "").length > 60 ? "…" : ""}</span></td><td>${fmtDateTime(r.created_at)}</td></tr>` : `<tr data-action="insp-rec-open" data-id="${r.id}"><td class="code">${esc(r.code)}</td><td class="mono">${esc(r.part_number)}<span class="sub">${esc(r.part_name)}</span></td><td>${esc(r.lot_number || "—")}</td><td>${userCell(db.get("profiles", r.inspector_id))}</td><td>${r.overall_result ? `<span class="badge" data-tone="${r.overall_result === "cumple" ? "ok" : "danger"}">${r.overall_result === "cumple" ? "Cumple" : "No cumple"}</span>` : '<span class="muted">Pendiente</span>'}</td><td>${fmtDateTime(r.created_at)}</td></tr>`).join("")}
      </tbody></table></div>` : empty("Sin registros", "Al atender una solicitud, su registro dimensional aparecerá aquí.", "list")}
  </div>`;
}

/** Mediciones por pieza: measurements[item_id] es un arreglo, uno por cada pieza solicitada */
function resultsSummary(r, items) {
  let ok = 0, nok = 0;
  for (const it of items) for (let p = 0; p < pieceCount(r); p++) { const m = measAt(r, it.id, p); if (m.value == null) continue; m.result === "cumple" ? ok++ : nok++; }
  return { ok, nok, total: ok + nok, pct: ok + nok ? Math.round((ok / (ok + nok)) * 1000) / 10 : null };
}
function donutSVG(ok, nok) {
  const total = ok + nok || 1, okFrac = ok / total, circ = 2 * Math.PI * 42;
  return `<svg viewBox="0 0 110 110" width="110" height="110">
    <circle cx="55" cy="55" r="42" fill="none" stroke="var(--stop)" stroke-width="14"/>
    <circle cx="55" cy="55" r="42" fill="none" stroke="var(--flow)" stroke-width="14" stroke-dasharray="${circ * okFrac} ${circ}" transform="rotate(-90 55 55)"/>
    <text x="55" y="51" text-anchor="middle" font-size="18" font-weight="700" fill="var(--ink)">${ok + nok ? Math.round(okFrac * 100) : 0}%</text>
    <text x="55" y="66" text-anchor="middle" font-size="10" fill="var(--text-2)">OK</text>
  </svg>`;
}
function filePreview(entity, id, ref, emptyLabel) {
  const list = db.rows("attachments").filter((a) => a.entity === entity && a.entity_id === id && (a.ref || null) === ref);
  if (!list.length) return `<p class="muted" style="margin:0;font-size:13px">${esc(emptyLabel)}</p>`;
  const a = list[list.length - 1];
  if ((a.mime_type || "").startsWith("image/")) return `<a data-att="${a.id}" target="_blank" rel="noopener"><img src="" alt="${esc(a.file_name)}" style="max-width:100%;max-height:200px;display:block;margin:0 auto"></a>`;
  if (a.mime_type === "application/pdf") return `<div class="insp-pdf-viewer"><iframe data-att="${a.id}" title="${esc(a.file_name)}"></iframe></div><a class="btn sm" data-att="${a.id}" target="_blank" rel="noopener" style="margin-top:8px">${icon("form")} Abrir en otra pestaña</a>`;
  return `<a class="btn sm" data-att="${a.id}" target="_blank" rel="noopener" download="${esc(a.file_name)}">${icon("form")} ${esc(a.file_name)}</a>`;
}
/* ---- Captura de mediciones: lo escrito sin guardar vive en drafts, por registro, y manda sobre lo guardado ---- */
const mKey = (recId, itemId, p) => `meas:${recId}:${itemId}:${p}`;
/** Valor y resultado de un texto capturado (número o ok/nok) contra los límites de la característica */
function evalRaw(it, raw) {
  if (it.item_type === "atributo") return { value: raw, result: raw === "ok" ? "cumple" : "no_cumple" };
  const v = Number(raw), lim = computeLimits(it.tolerance_type, it.nominal, it.tol_plus, it.tol_minus, it.usl, it.lsl);
  return { value: v, result: (lim.lsl == null || v >= lim.lsl) && (lim.usl == null || v <= lim.usl) ? "cumple" : "no_cumple" };
}
/** Lo que se ve en la celda: el borrador si existe; si no, lo guardado */
function cellState(r, it, p) {
  const raw = db.state.drafts[mKey(r.id, it.id, p)];
  if (raw === undefined) return measAt(r, it.id, p);
  if (raw === "") return { value: null };
  return { ...evalRaw(it, raw), value: raw };
}
const clearMeasDrafts = (recId) => { for (const k of Object.keys(db.state.drafts)) if (k.startsWith(`meas:${recId}:`)) delete db.state.drafts[k]; };
/** Registro enviado que un administrador está corrigiendo (solo uno a la vez) */
let correcting = null;

function renderRegistroDetail(root, id) {
  const r = db.get("inspection_records", id);
  if (!r) { root.innerHTML = empty("No encontrado", "", "list"); return; }
  if (correcting && correcting !== r.id) { clearMeasDrafts(correcting); correcting = null; }
  const fmt = db.get("inspection_formats", r.format_id), items = itemsOf(r.format_id), req = r.request_id ? db.get("inspection_requests", r.request_id) : null;
  const pieces = pieceCount(r), sent = r.status === "enviado", sum = resultsSummary(r, items);
  const editing = sent && correcting === r.id && db.can.admin, locked = sent && !editing;
  const log = Array.isArray(r.edit_log) ? r.edit_log : [];
  setHead({ eyebrow: `Registros · ${esc(r.code)}`, title: r.part_number, subtitle: r.part_name,
    actions: `<a class="btn" href="#/inspecciones/registros">${icon("chevL")} Salir</a>${sent ? `<span class="badge" data-tone="ok">Enviado ${fmtDateTime(r.sent_at)}</span>` : ""}${log.length || r.edited_at ? `<span class="badge" data-tone="warn">Corregido ${fmtDateTime(log[log.length - 1]?.at || r.edited_at)}</span>` : ""}${sent && db.can.admin && !editing ? `<button type="button" class="btn" data-action="insp-rec-edit" data-id="${r.id}">${icon("edit")} Editar registro</button>` : ""}` });
  const dl = (k, v) => `<div class="insp-dl-item"><dt>${esc(k)}</dt><dd>${v}</dd></div>`;
  const envVal = (k) => db.state.drafts[`env:${r.id}:${k}`] ?? r[k] ?? "";
  const envMissing = envVal("temperature") === "" || envVal("humidity") === "";
  root.innerHTML = `<div class="insp-rec-grid">
    <div class="insp-rec-col-main">
      <div class="panel" style="padding:14px 16px${!locked && envMissing ? ";box-shadow:0 0 0 2px var(--watch) inset" : ""}">
        <h3 class="insp-h3">Condiciones de medición</h3>
        <div style="display:flex;gap:14px;flex-wrap:wrap;align-items:flex-end">
          <label class="field" style="min-width:150px"><span>Temperatura (°C) <b style="color:var(--stop)">*</b></span><input class="input" type="number" step="0.1" data-input="insr-env" data-key="env:${r.id}:temperature" value="${esc(envVal("temperature"))}" ${locked ? "disabled" : ""} placeholder="Ej. 20.5" style="width:150px"></label>
          <label class="field" style="min-width:150px"><span>Humedad relativa (%) <b style="color:var(--stop)">*</b></span><input class="input" type="number" step="0.1" min="0" max="100" data-input="insr-env" data-key="env:${r.id}:humidity" value="${esc(envVal("humidity"))}" ${locked ? "disabled" : ""} placeholder="Ej. 45" style="width:150px"></label>
          ${!locked && envMissing ? `<p class="muted" style="margin:0 0 10px;font-size:12.5px">Registra la temperatura y la humedad del área de medición. Se piden antes de confirmar.</p>` : ""}
        </div>
      </div>
      <div class="panel" style="padding:14px 16px">
        <h3 class="insp-h3">Detalles de la solicitud</h3>
        <dl class="insp-dl">
          ${dl("Solicitante", `${esc(req?.requester_name || "—")} <span class="muted">${esc(req?.requester_email || "")}</span>`)}
          ${dl("Turno", esc(req?.shift || "—"))}
          ${dl("Lote", esc(r.lot_number || "—"))}
          ${dl("Orden de compra", esc(req?.purchase_order || "—"))}
          ${dl("No. de operación", esc(req?.operation_no || "—"))}
          ${dl("Servicio de inspección", esc(req?.service_type || "—"))}
          ${req?.comments ? dl("Comentarios", esc(req.comments)) : ""}
        </dl>
      </div>
      ${db.rows("attachments").some((a) => a.entity === "inspection_record" && a.entity_id === r.id && a.ref === "envio") ? `<div class="panel" style="padding:14px 16px">${attachmentsSection("inspection_record", r.id, { ref: "envio", title: "Archivos adicionales enviados", canEdit: false })}</div>` : ""}
      <div class="panel insp-rec-meas" style="padding:14px 16px">
        <h3 class="insp-h3">Mediciones${pieces > 1 ? ` <small class="muted">(${pieces} piezas solicitadas)</small>` : ""}</h3>
        ${editing ? `<div class="note" style="margin-bottom:12px"><b>Modo corrección (administrador).</b> Corrige las mediciones que se capturaron mal y da clic en <b>Guardar corrección</b>. Se pedirá el motivo y quedará registrado quién y cuándo lo corrigió.</div>` : ""}
        <div class="table-wrap"><table class="table"><thead><tr><th>No.</th><th>Descripción</th><th>LSL</th><th>Nominal</th><th>USL</th><th>Equipo</th>${Array.from({ length: pieces }, (_, p) => `<th>Pieza ${p + 1}</th>`).join("")}</tr></thead><tbody>
        ${items.map((it) => {
          const isAttr = it.item_type === "atributo";
          const lim = isAttr ? {} : computeLimits(it.tolerance_type, it.nominal, it.tol_plus, it.tol_minus, it.usl, it.lsl);
          return `<tr><td>${esc(it.balloon_no)}</td><td>${esc(it.description)}</td><td class="mono">${isAttr ? "—" : lim.lsl ?? "—"}</td><td class="mono">${isAttr ? "—" : it.nominal ?? "—"}</td><td class="mono">${isAttr ? "—" : lim.usl ?? "—"}</td><td class="muted" style="font-size:12.5px">${esc(it.gauge || "—")}</td>
            ${Array.from({ length: pieces }, (_, p) => {
              const m = cellState(r, it, p), key = mKey(r.id, it.id, p);
              const tone = m.value == null ? "" : m.result === "cumple" ? "insp-cell-ok" : "insp-cell-bad";
              if (isAttr) return `<td class="${tone}"><select class="select sm" data-change="insr-attr" data-key="${key}" ${locked ? "disabled" : ""} style="width:76px"><option value="">—</option><option value="ok" ${m.value === "ok" ? "selected" : ""}>OK</option><option value="nok" ${m.value === "nok" ? "selected" : ""}>NOK</option></select></td>`;
              return `<td class="${tone}"><input class="input sm" type="number" step="any" data-input="insr" data-key="${key}" value="${esc(m.value ?? "")}" ${locked ? "disabled" : ""} style="width:76px"></td>`;
            }).join("")}
          </tr>`; }).join("")}
        </tbody></table></div>
        ${!sent ? `<div class="toolbar" style="margin-top:12px">
          <button type="button" class="btn" data-action="insp-rec-save" data-id="${r.id}">${icon("check2")} Guardar mediciones</button>
          <button type="button" class="btn primary" data-action="insp-rec-confirm" data-id="${r.id}">${icon("send")} Confirmar y enviar</button>
        </div>` : ""}
        ${editing ? `<div class="toolbar" style="margin-top:12px">
          <button type="button" class="btn" data-action="insp-rec-edit-cancel" data-id="${r.id}">Cancelar</button>
          <button type="button" class="btn primary" data-action="insp-rec-correct" data-id="${r.id}">${icon("check2")} Guardar corrección</button>
        </div>` : ""}
        ${log.length ? `<div style="margin-top:14px"><h4 class="insp-h4">Historial de correcciones</h4><ul class="muted" style="margin:6px 0 0;padding-left:18px;font-size:12.5px">${log.slice().reverse().map((e) => `<li><b>${fmtDateTime(e.at)}</b> · ${esc(e.by_name || "Administrador")} · ${esc(e.reason || "")}${e.changes?.length ? ` <span>(${e.changes.map((c) => `${esc(c.item)}${c.piece > 1 || pieces > 1 ? ` P${c.piece}` : ""}: ${esc(c.from ?? "—")} → ${esc(c.to ?? "—")}`).join(", ")})</span>` : ""}</li>`).join("")}</ul></div>` : ""}
      </div>
    </div>
    <div class="insp-rec-col-side">
      <div class="panel insp-rec-top2">
        <div><h4 class="insp-h4">Número de parte</h4><p class="mono" style="font-size:16px;margin:4px 0 0;font-weight:700">${esc(r.part_number)}</p><p class="muted" style="margin:2px 0 0;font-size:13px">${esc(r.part_name)}</p></div>
        <div><h4 class="insp-h4">Imagen vista isométrica</h4>${filePreview("inspection_format", r.format_id, "iso", "Sin imagen.")}</div>
      </div>
      <div class="panel insp-rec-drawing" style="padding:14px 16px"><h4 class="insp-h4">Dibujo baloneado</h4>${filePreview("inspection_format", r.format_id, "drawing", "Sin dibujo en el formato.")}</div>
      <div class="panel" style="padding:14px 16px"><h4 class="insp-h4">Resultados</h4>
        ${sum.total ? `<div class="insp-donut">${donutSVG(sum.ok, sum.nok)}<div class="insp-donut-legend"><div><span class="dot" data-tone="info"></span>OK <b>${sum.ok}</b></div><div><span class="dot" data-tone="danger"></span>NOK <b>${sum.nok}</b></div></div></div><div style="display:flex;gap:8px;margin-top:10px"><button type="button" class="btn sm" style="flex:1" data-action="insp-rec-pdf" data-id="${r.id}">${icon("download")} PDF</button><button type="button" class="btn sm" style="flex:1" data-action="insp-rec-xlsx" data-id="${r.id}">${icon("download")} Excel</button></div>` : '<p class="muted" style="margin:0;font-size:13px">Captura mediciones para ver el resultado.</p>'}
      </div>
    </div>
  </div>`;
}

/* ============================ Workspace export ============================ */
/* ===================== Control de calidad: Dashboard de Quality Control ===================== */
const DF = { tab: "inspecciones", from: addDays(today(), -21), to: today(), op: "", result: "", trendChar: "" };
function addDays(d, n) { const dt = new Date(d); dt.setDate(dt.getDate() + n); return dt.toISOString().slice(0, 10); }

/** Cada fila es UN registro completo (folio) — no una por característica, para no generar un historial
 *  enorme con piezas de muchas características */
function allFolioRows() {
  const rows = [];
  for (const rec of db.rows("inspection_records")) {
    const req = rec.request_id ? db.get("inspection_requests", rec.request_id) : null;
    const items = itemsOf(rec.format_id);
    let ok = 0, nok = 0;
    for (const it of items) for (let p = 0; p < pieceCount(rec); p++) { const m = measAt(rec, it.id, p); if (m.value == null) continue; m.result === "cumple" ? ok++ : nok++; }
    rows.push({ rec, req, ok, nok, total: ok + nok });
  }
  return rows.sort((a, b) => (b.rec.sent_at || b.rec.created_at || "").localeCompare(a.rec.sent_at || a.rec.created_at || ""));
}
function filteredFolioRows() {
  return allFolioRows().filter((x) => {
    const d = (x.rec.sent_at || x.rec.created_at || "").slice(0, 10);
    if (DF.from && d < DF.from) return false;
    if (DF.to && d > DF.to) return false;
    if (DF.op && (x.req?.operation_no || "") !== DF.op) return false;
    if (DF.result && x.rec.overall_result !== DF.result) return false;
    return true;
  });
}
/** "2h 15m", "1d 4h"… — cuánto tardó entre que se solicitó y se cerró */
function cycleTimeText(reqAt, closedAt) {
  if (!reqAt || !closedAt) return "—";
  const ms = new Date(closedAt) - new Date(reqAt); if (ms < 0) return "—";
  const h = Math.floor(ms / 3.6e6), m = Math.round((ms % 3.6e6) / 60000);
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}
const dateTimeShort = (iso) => iso ? `${fmtDate(iso.slice(0, 10))} · ${new Date(iso).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}` : "—";

/** Cada fila es UNA medición ya capturada (una característica, de una pieza, de un registro) — se usa
 *  solo para Rechazadas y Tendencias, donde sí hace falta ver cada característica por separado */
function allMeasurementRows() {
  const rows = [];
  for (const rec of db.rows("inspection_records")) {
    const items = itemsOf(rec.format_id), req = rec.request_id ? db.get("inspection_requests", rec.request_id) : null;
    for (const it of items) {
      for (let p = 0; p < pieceCount(rec); p++) {
        const m = measAt(rec, it.id, p);
        if (m.value == null) continue;
        rows.push({ rec, req, it, piece: p, m });
      }
    }
  }
  return rows.sort((a, b) => (b.rec.sent_at || b.rec.created_at || "").localeCompare(a.rec.sent_at || a.rec.created_at || ""));
}
function filteredRows() {
  return allMeasurementRows().filter((x) => {
    const d = (x.rec.sent_at || x.rec.created_at || "").slice(0, 10);
    if (DF.from && d < DF.from) return false;
    if (DF.to && d > DF.to) return false;
    if (DF.op && (x.req?.operation_no || "") !== DF.op) return false;
    if (DF.result && x.m.result !== DF.result) return false;
    return true;
  });
}
const allOperations = () => [...new Set(db.rows("inspection_requests").map((r) => r.operation_no).filter(Boolean))];
const allCharacteristics = () => [...new Set(db.rows("inspection_format_items").map((i) => i.description).filter(Boolean))];

function trendSVG(points, lsl, nominal, usl) {
  const W = 560, H = 190, padL = 42, padR = 14, padT = 14, padB = 24;
  const vals = points.map((p) => p.value).concat([lsl, usl].filter((v) => v != null));
  const lo = Math.min(...vals), hi = Math.max(...vals), span = (hi - lo) || 1;
  const y = (v) => padT + (H - padT - padB) * (1 - (v - lo + span * 0.1) / (span * 1.2));
  const x = (i) => padL + (points.length > 1 ? (i * (W - padL - padR)) / (points.length - 1) : 0);
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const band = usl != null && lsl != null ? `<rect x="${padL}" y="${y(usl).toFixed(1)}" width="${W - padL - padR}" height="${(y(lsl) - y(usl)).toFixed(1)}" fill="var(--flow-soft)"/>` : "";
  const refLine = (v, label, dash) => v == null ? "" : `<line x1="${padL}" x2="${W - padR}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="var(--text-3)" stroke-dasharray="${dash}" stroke-width="1"/><text x="${W - padR}" y="${(y(v) - 3).toFixed(1)}" font-size="9" fill="var(--text-2)" text-anchor="end">${esc(label)} ${v}</text>`;
  const dots = points.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="3.5" fill="${p.ok ? "var(--flow)" : "var(--stop)"}"/>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}">${band}${refLine(usl, "USL", "3,2")}${refLine(nominal, "NOM", "1,2")}${refLine(lsl, "LSL", "3,2")}
    <path d="${line}" fill="none" stroke="var(--flow)" stroke-width="1.5"/>${dots}</svg>`;
}

function renderCalidadDashboard(root) {
  setHead({ title: "Control de calidad", subtitle: "Registro y seguimiento de inspecciones en proceso, con trazabilidad completa.",
    actions: `<button class="btn primary" data-action="insp-req-new">${icon("plus")} Nueva inspección</button>` });
  const pend = pendingRequests(), nokRows = allMeasurementRows().filter((x) => x.m.result === "no_cumple");

  root.innerHTML = `<div class="type-tabs" role="tablist">
    ${[["inspecciones", "Inspecciones"], ["liberar", "Por liberar"], ["rechazadas", "Rechazadas"], ["tendencias", "Tendencias"]].map(([id, l]) => `<button type="button" class="type-tab ${DF.tab === id ? "active" : ""}" data-action="calidad-tab" data-tab="${id}">${esc(l)}${id === "liberar" && pend.length ? ` <span class="badge" data-tone="warn">${pend.length}</span>` : ""}${id === "rechazadas" && nokRows.length ? ` <span class="badge" data-tone="danger">${nokRows.length}</span>` : ""}</button>`).join("")}
  </div><div id="cal-sub" style="margin-top:14px"></div>`;
  const sec = document.getElementById("cal-sub");

  if (DF.tab === "liberar") { renderSolicitudes(sec); return; }

  if (DF.tab === "rechazadas") {
    sec.innerHTML = `<div class="panel"><div class="table-wrap"><table class="table"><thead><tr><th>Folio</th><th>Fecha</th><th>Pieza</th><th>Característica</th><th>Medición</th><th>Resultado</th><th>Responsable</th></tr></thead><tbody>
      ${nokRows.length ? nokRows.map((x) => `<tr data-action="insp-rec-open" data-id="${x.rec.id}"><td class="code">${esc(x.rec.code)}</td><td>${fmtDate((x.rec.sent_at || x.rec.created_at || "").slice(0, 10))}</td><td class="mono">${esc(x.rec.part_number)}</td><td>${esc(x.it.description)}</td><td class="mono">${x.m.value}</td><td><span class="badge" data-tone="danger">NOK</span></td><td>${userCell(db.get("profiles", x.rec.inspector_id))}</td></tr>`).join("") : `<tr><td colspan="7">${empty("Sin rechazos", "Ninguna medición fuera de especificación todavía.", "inspection")}</td></tr>`}
      </tbody></table></div></div>`;
    return;
  }

  if (DF.tab === "tendencias") {
    const chars = allCharacteristics();
    if (!DF.trendChar && chars.length) DF.trendChar = chars[0];
    const charRows = allMeasurementRows().filter((x) => x.it.description === DF.trendChar && x.rec.sent_at).reverse().slice(-30);
    const ok = charRows.filter((x) => x.m.result === "cumple").length, nok = charRows.length - ok;
    const it0 = charRows[0]?.it;
    const points = charRows.map((x) => ({ value: x.m.value, ok: x.m.result === "cumple" }));
    const lim = it0 ? computeLimits(it0.tolerance_type, it0.nominal, it0.tol_plus, it0.tol_minus, it0.usl, it0.lsl) : {};
    sec.innerHTML = `<div class="insp-trend-grid">
      <div class="panel" style="padding:14px 16px">
        <div class="toolbar" style="margin-bottom:8px"><h3 class="insp-h3" style="margin:0">Tendencia de resultados</h3>
          <select class="select sm" data-change="calidad-trendchar" style="margin-left:auto">${chars.map((c) => `<option value="${esc(c)}" ${c === DF.trendChar ? "selected" : ""}>Característica: ${esc(c)}</option>`).join("") || "<option>Sin características capturadas</option>"}</select>
        </div>
        ${points.length ? trendSVG(points, lim.lsl, it0.nominal, lim.usl) : '<p class="muted">Sin mediciones para esta característica todavía.</p>'}
      </div>
      <div class="panel" style="padding:14px 16px"><h4 class="insp-h4">Resultados</h4>
        ${points.length ? `<div class="insp-donut">${donutSVG(ok, nok)}<div class="insp-donut-legend"><div><span class="dot" data-tone="info"></span>OK <b>${ok}</b></div><div><span class="dot" data-tone="danger"></span>NOK <b>${nok}</b></div></div></div><p class="muted" style="margin-top:10px;font-size:12.5px">Total inspecciones <b>${points.length}</b></p>` : '<p class="muted" style="margin:0;font-size:13px">Sin datos todavía.</p>'}
      </div>
    </div>`;
    return;
  }

  // Inspecciones (por defecto) — una fila por folio, no por característica
  const folioRows = filteredFolioRows();
  const closedCycle = folioRows.filter((x) => x.req?.created_at && x.rec.sent_at).map((x) => new Date(x.rec.sent_at) - new Date(x.req.created_at));
  const avgCycle = closedCycle.length ? cycleTimeText(0, closedCycle.reduce((a, b) => a + b, 0) / closedCycle.length) : null;
  sec.innerHTML = `<div class="stack">
    ${avgCycle ? `<div class="kpi-strip"><div class="kpi" data-tone="info"><label>Tiempo promedio de cierre</label><strong>${avgCycle}</strong><small>De solicitud a cierre, en este rango</small></div></div>` : ""}
    <div class="panel">
      <div class="toolbar">
        <input type="date" class="input" data-change="calidad-from" value="${DF.from}" style="width:150px">
        <span class="muted">—</span>
        <input type="date" class="input" data-change="calidad-to" value="${DF.to}" style="width:150px">
        <select class="select" data-change="calidad-op"><option value="">Todas las operaciones</option>${allOperations().map((o) => `<option value="${esc(o)}" ${DF.op === o ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>
        <select class="select" data-change="calidad-result"><option value="">Todos los resultados</option><option value="cumple" ${DF.result === "cumple" ? "selected" : ""}>OK</option><option value="no_cumple" ${DF.result === "no_cumple" ? "selected" : ""}>NOK</option></select>
        <span class="count">${folioRows.length} inspección(es)</span>
      </div>
      ${folioRows.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Folio</th><th>Pieza / Orden</th><th>Operación</th><th>Solicitada</th><th>Cerrada</th><th>Tiempo</th><th>Resultado</th><th>Responsable</th></tr></thead><tbody>
        ${folioRows.slice(0, 200).map((x) => `<tr data-action="insp-rec-open" data-id="${x.rec.id}"><td class="code">${esc(x.rec.code)}</td><td class="mono">${esc(x.rec.part_number)}<span class="sub">${esc(x.req?.purchase_order || x.rec.lot_number || "")}</span></td><td>${esc(x.req?.operation_no || "—")}</td><td class="mono">${dateTimeShort(x.req?.created_at)}</td><td class="mono">${x.rec.sent_at ? dateTimeShort(x.rec.sent_at) : '<span class="muted">Sin cerrar</span>'}</td><td class="mono">${cycleTimeText(x.req?.created_at, x.rec.sent_at)}</td><td>${x.total ? `<span class="badge" data-tone="${x.rec.overall_result === "cumple" ? "ok" : "danger"}">${x.rec.overall_result === "cumple" ? "OK" : "NOK"}</span> <small class="muted">${x.ok}/${x.total}</small>` : '<span class="muted">Pendiente</span>'}</td><td>${userCell(db.get("profiles", x.rec.inspector_id))}</td></tr>`).join("")}
        </tbody></table></div>` : empty("Sin inspecciones en este rango", "Ajusta los filtros o crea una nueva inspección.", "inspection")}
    </div>
  </div>`;
}
on("calidad-tab", (el) => { DF.tab = el.dataset.tab; renderCalidadDashboard(document.getElementById("view") || document.body); });
onChange("calidad-from", (el) => { DF.from = el.value; renderCalidadDashboard(document.getElementById("view")); });
onChange("calidad-to", (el) => { DF.to = el.value; renderCalidadDashboard(document.getElementById("view")); });
onChange("calidad-op", (el) => { DF.op = el.value; renderCalidadDashboard(document.getElementById("view")); });
onChange("calidad-result", (el) => { DF.result = el.value; renderCalidadDashboard(document.getElementById("view")); });
onChange("calidad-trendchar", (el) => { DF.trendChar = el.value; renderCalidadDashboard(document.getElementById("view")); });

export default {
  id: "inspecciones",
  renderDashboard(root) { renderCalidadDashboard(root); },
  renderInspecciones(root, params) {
    const sub = params?.[0] || "solicitudes";
    const isDetail = (sub === "formato" || sub === "registro") && params[1];
    if (!isDetail) {
      // El Kiosko es la pantalla pública (sin iniciar sesión) donde Producción levanta sus solicitudes
      const kioskUrl = `kiosk.html${db.rows("companies").find((c) => c.id === db.state.profile?.company_id)?.slug ? "?empresa=" + db.rows("companies").find((c) => c.id === db.state.profile.company_id).slug : ""}`;
      setHead({ title: "Inspecciones", subtitle: "Solicitudes, registros y formatos de inspección dimensional.", actions: `<a class="btn" href="${kioskUrl}" target="_blank" rel="noopener">${icon("monitor")} Abrir Kiosko de solicitudes</a>` });
      root.innerHTML = `<div class="type-tabs" role="tablist">
        ${[["solicitudes", "Solicitudes"], ["registros", "Registros"], ["formatos", "Formatos"]].map(([id, l]) => `<a href="#/inspecciones/${id}" class="type-tab ${sub === id ? "active" : ""}">${esc(l)}</a>`).join("")}
      </div><div id="insp-sub" style="margin-top:14px"></div>`;
    } else {
      root.innerHTML = `<div id="insp-sub"></div>`;   // en el detalle no hay pestañas: solo el "Salir" que pone el propio detalle
    }
    const sec = document.getElementById("insp-sub");
    if (sub === "solicitudes") renderSolicitudes(sec);
    else if (sub === "registros") renderRegistros(sec);
    else if (sub === "formatos") renderFormatosList(sec);
    else if (sub === "formato" && params[1]) renderFormatoDetail(sec, params[1]);
    else if (sub === "registro" && params[1]) renderRegistroDetail(sec, params[1]);
    else renderSolicitudes(sec);
  },
};

/* ------------------------------- Acciones -------------------------------- */
on("insp-fmt-new", () => newFormatForm());
on("insp-fmt-open", (el) => navigate(`inspecciones/formato/${el.dataset.id}`));
on("insp-fmt-edit", (el) => editFormatMeta(db.get("inspection_formats", el.dataset.id)));

db.state.drafts ??= {};
onInput("insf", (el) => { db.state.drafts[el.dataset.key] = el.value; });
/** Nominal / tolerancia: al escribir, el USL y LSL de esa misma fila se recalculan de una vez — sin
 *  tener que guardar y sin perder el foco del campo (no se vuelve a dibujar toda la pantalla) */
onInput("insf-live", (el) => {
  db.state.drafts[el.dataset.key] = el.value;
  const itemId = el.dataset.item, it = db.get("inspection_format_items", itemId); if (!it) return;
  const dk = (k) => db.state.drafts[`insf:${itemId}:${k}`] ?? it[k] ?? "";
  const type = dk("tolerance_type");
  const lim = computeLimits(type, dk("nominal"), dk("tol_plus"), dk("tol_minus"), dk("usl"), dk("lsl"));
  const uslEl = document.querySelector(`[data-usl="${itemId}"]`), lslEl = document.querySelector(`[data-lsl="${itemId}"]`);
  if (uslEl) uslEl.textContent = lim.usl ?? "—";
  if (lslEl) lslEl.textContent = lim.lsl ?? "—";
});
onChange("insf-pick", (el) => { db.state.drafts[el.dataset.key] = el.value; rerender(); });
on("insf-item-add", async (el) => {
  try {
    await db.insert("inspection_format_items", { format_id: el.dataset.id, position: itemsOf(el.dataset.id).length + 1, balloon_no: String(itemsOf(el.dataset.id).length + 1), description: "", tolerance_type: "bilateral" });
    await rerender();
  } catch (e) { toast(e.message || "No se pudo agregar la característica.", "danger"); }
});
on("insf-item-del", async (el) => {
  if (!(await confirmDialog({ title: "Quitar característica", message: "¿Quitar esta característica del formato?", confirmLabel: "Quitar", danger: true }))) return;
  await db.remove("inspection_format_items", el.dataset.id); toast("Característica quitada", "ok"); await rerender();
});
on("insf-save", async (el) => {
  const items = itemsOf(el.dataset.id);
  for (const it of items) {
    const dk = (k) => db.state.drafts[`insf:${it.id}:${k}`];
    const itemType = dk("item_type") ?? it.item_type ?? "variable";
    const patch = { balloon_no: dk("balloon_no") ?? it.balloon_no, description: dk("description") ?? it.description, item_type: itemType, gauge: ((dk("gauge") ?? it.gauge) || "").trim() || null };
    if (itemType === "atributo") {
      patch.tolerance_type = null; patch.nominal = null; patch.tol_plus = null; patch.tol_minus = null; patch.usl = null; patch.lsl = null; patch.unit = null;
    } else {
      const type = dk("tolerance_type") ?? it.tolerance_type ?? "bilateral";
      patch.tolerance_type = type; patch.nominal = dk("nominal") ?? it.nominal;
      patch.tol_plus = dk("tol_plus") ?? it.tol_plus;
      patch.tol_minus = type === "bilateral" ? patch.tol_plus : (dk("tol_minus") ?? it.tol_minus);   // bilateral: el mismo valor "±" para ambos lados
      const lim = computeLimits(type, patch.nominal, patch.tol_plus, patch.tol_minus, dk("usl") ?? it.usl, dk("lsl") ?? it.lsl);
      patch.usl = lim.usl; patch.lsl = lim.lsl; patch.unit = dk("unit") ?? it.unit;
    }
    await db.update("inspection_format_items", it.id, patch);
  }
  for (const k of Object.keys(db.state.drafts)) if (k.startsWith("insf:")) delete db.state.drafts[k];
  toast("Características guardadas", "ok"); await rerender();
});

on("insp-req-new", () => newRequestForm());
/** Atender: primero se registran las condiciones ambientales del área de medición */
/** Número de parte nuevo: 1) confirmar sus datos, 2) se crea el formato y se liga la solicitud, 3) se completa el formato */
function confirmNewPart(r) {
  if (!db.can.qcManage) { toast("Solo un Supervisor, Manager o Administrador puede crear el formato de un número de parte nuevo.", "danger"); return; }
  const asked = r.comments ? `<div style="margin-top:6px;white-space:pre-line"><b>Lo que pidió:</b> ${esc(r.comments)}</div>` : "";
  openForm({
    eyebrow: `${r.code} · Número de parte nuevo`, title: "Confirmar número de parte", submitLabel: "Confirmar y crear formato",
    intro: `<div class="note" style="margin-bottom:14px">Esta solicitud llegó del Kiosko con un número de parte que <b>no tiene formato</b>. Confirma o corrige sus datos; después se crea el formato para que agregues sus características y el dibujo, y luego lo atiendes.<div style="margin-top:6px">Solicitó: <b>${esc(r.requester_name || "—")}</b>${r.requester_email ? ` · ${esc(r.requester_email)}` : ""}</div>${asked}</div>`,
    fields: [
      { name: "part_number", label: "Número de parte", required: true },
      { name: "part_name", label: "Nombre de la parte", required: true },
      { name: "revision", label: "Revisión / Level" },
      { name: "description", label: "Descripción", type: "textarea", span2: true },
    ],
    values: { part_number: r.part_number || "", part_name: r.part_name || "", revision: "", description: "" },
    onSubmit: async (v) => {
      const pn = (v.part_number || "").trim(), name = (v.part_name || "").trim();
      if (!pn || !name) { toast("Número y nombre de la parte son obligatorios.", "danger"); return false; }
      // Si mientras tanto alguien ya creó el formato de ese número (y revisión), se usa ese en lugar de duplicarlo
      const same = formatRows().find((f) => normPN(f.part_number) === normPN(pn) && normPN(f.revision) === normPN(v.revision));
      let fmt = same;
      if (same) {
        if (!(await confirmDialog({ title: "Ese formato ya existe", message: `${same.code} ya es el formato de ${same.part_number}${same.revision ? " rev. " + same.revision : ""}. ¿Ligar la solicitud a ese formato en lugar de crear otro?`, confirmLabel: "Usar el existente" }))) return false;
        if (same.active === false) await db.update("inspection_formats", same.id, { active: true });
      } else {
        fmt = await db.insert("inspection_formats", { part_number: pn, part_name: name, revision: (v.revision || "").trim() || null, description: (v.description || "").trim() || null, active: true });
      }
      await db.update("inspection_requests", r.id, { format_id: fmt.id, part_number: fmt.part_number, part_name: fmt.part_name });
      toast(same ? `Solicitud ligada al formato ${fmt.code}` : `Formato ${fmt.code} creado · agrega las características y el dibujo`, "ok");
      navigate(`inspecciones/formato/${fmt.id}`);
    },
  });
}

on("insp-req-attend", (el) => {
  const r = db.get("inspection_requests", el.dataset.id);
  if (needsFormat(r)) return confirmNewPart(r);
  // El formato existe pero está vacío (p. ej. recién creado para un número de parte nuevo): primero se completa
  if (!itemsOf(r.format_id).length) {
    const f = db.get("inspection_formats", r.format_id);
    toast(`El formato ${f.code} todavía no tiene características. Agrégalas y guarda; después atiende la solicitud.`, "warn");
    return navigate(`inspecciones/formato/${f.id}`);
  }
  openForm({
    eyebrow: `${r.code} · ${r.part_number}`, title: "Condiciones de medición", submitLabel: "Atender solicitud",
    intro: `<div class="note" style="margin-bottom:14px">Registra la temperatura y la humedad del área donde se hará la medición. Quedan en el registro, en el PDF y en el Excel.</div>`,
    fields: [
      { name: "temperature", label: "Temperatura (°C)", type: "number", required: true, step: "0.1", placeholder: "Ej. 20.5" },
      { name: "humidity", label: "Humedad relativa (%)", type: "number", required: true, step: "0.1", min: 0, max: 100, placeholder: "Ej. 45" },
    ],
    onSubmit: async (v) => {
      const env = { temperature: v.temperature ?? null, humidity: v.humidity ?? null };
      const err = envProblem(env); if (err) { toast(err, "danger"); return false; }   // false: el diálogo sigue abierto
      const rec = await db.insert("inspection_records", { request_id: r.id, format_id: r.format_id, part_number: r.part_number, part_name: r.part_name, lot_number: r.lot_number, quantity: r.quantity, inspector_id: db.state.profile.id, ...env });
      await db.update("inspection_requests", r.id, { status: "atendida", record_id: rec.id });
      toast(`Solicitud atendida · registro ${rec.code} creado`, "ok");
      navigate(`inspecciones/registro/${rec.id}`);
    },
  });
});
/* ---- Cancelar una solicitud: pide el motivo y queda en Registros como CANCELADA ---- */
on("insp-req-cancel", (el) => {
  if (!db.can.qcManage) return toast("Tu rol no puede cancelar solicitudes.", "danger");
  const r = db.get("inspection_requests", el.dataset.id);
  if (!r || r.status !== "pendiente") return toast("Esta solicitud ya no está pendiente.", "warn");
  openForm({
    eyebrow: `${r.code} · ${r.part_number}`, title: "Cancelar solicitud", submitLabel: "Cancelar solicitud",
    intro: `<div class="note" data-tone="warn" style="margin-bottom:14px">La solicitud de <b>${esc(r.requester_name || "—")}</b>${r.lot_number ? ` (lote ${esc(r.lot_number)})` : ""} saldrá de la fila y quedará en <b>Registros</b> como <b>CANCELADA</b>, con el motivo que escribas.${r.comments ? `<div class="muted" style="white-space:pre-line;margin-top:6px;font-size:13px">${esc(r.comments)}</div>` : ""}</div>`,
    fields: [{ name: "reason", label: "Motivo de la cancelación", type: "textarea", required: true, span2: true, placeholder: "Ej. Solicitud duplicada · la pieza ya se liberó · número de parte equivocado" }],
    onSubmit: async (v) => {
      const reason = (v.reason || "").trim();
      if (reason.length < 3) throw new Error("Escribe el motivo de la cancelación.");
      const fresh = db.get("inspection_requests", r.id);
      if (fresh?.status !== "pendiente") throw new Error("Alguien ya atendió o canceló esta solicitud.");
      await db.update("inspection_requests", r.id, { status: "cancelada", cancel_reason: reason, cancelled_at: new Date().toISOString(), cancelled_by: db.state.profile.id });
      toast(`Solicitud ${r.code} cancelada`, "ok"); await rerender();
    },
  });
});
on("insp-req-cancel-view", (el) => {
  const r = db.get("inspection_requests", el.dataset.id); if (!r) return;
  const row = (k, v) => `<div class="insp-dl-item"><dt>${esc(k)}</dt><dd>${v}</dd></div>`;
  openDialog({
    eyebrow: `${r.code} · ${r.part_number}`, title: "Solicitud cancelada",
    body: `<dl class="insp-dl">${row("Estado", `<span class="badge" data-tone="neutral">Cancelada</span>`)}${row("Motivo", `<span style="white-space:pre-line">${esc(r.cancel_reason || "—")}</span>`)}${row("Canceló", esc(db.profileName(r.cancelled_by)))}${row("Fecha", fmtDateTime(r.cancelled_at))}
      ${row("Solicitante", `${esc(r.requester_name || "—")} <span class="muted">${esc(r.requester_email || "")}</span>`)}${row("Lote", esc(r.lot_number || "—"))}${row("Recibida", fmtDateTime(r.created_at))}${r.comments ? row("Comentarios", `<span style="white-space:pre-line">${esc(r.comments)}</span>`) : ""}</dl>`,
    footer: `<button class="btn" data-close>Cerrar</button>`,
  });
});on("insp-rec-open", (el) => navigate(`inspecciones/registro/${el.dataset.id}`));
/** Mientras se escribe, colorea la celda de una vez (antes de Guardar/Confirmar) — sin esperar nada */
/** Colorea la celda al momento (sin volver a dibujar la pantalla, para no perder lo demás que se capturó) */
function paintLiveCell(el) {
  const td = el.closest("td"); if (!td) return;
  td.classList.remove("insp-cell-ok", "insp-cell-bad");
  const [, , itemId] = el.dataset.key.split(":"), v = el.value;
  if (v === "") return;
  const it = db.get("inspection_format_items", itemId); if (!it) return;
  td.classList.add(evalRaw(it, v).result === "cumple" ? "insp-cell-ok" : "insp-cell-bad");
}
onInput("insr", (el) => { db.state.drafts[el.dataset.key] = el.value; paintLiveCell(el); });
onInput("insr-env", (el) => { db.state.drafts[el.dataset.key] = el.value; });
/** Temperatura y humedad: lo escrito en pantalla o lo guardado. Número o null. */
function collectEnv(r) {
  const num = (k) => { const raw = db.state.drafts[`env:${r.id}:${k}`] ?? r[k]; return raw === "" || raw == null || !Number.isFinite(Number(raw)) ? null : Number(raw); };
  return { temperature: num("temperature"), humidity: num("humidity") };
}
const envProblem = (env) => env.temperature == null || env.humidity == null ? "Registra la temperatura y la humedad de la medición."
  : env.humidity < 0 || env.humidity > 100 ? "La humedad debe estar entre 0 y 100 %." : env.temperature < -20 || env.temperature > 60 ? "Revisa la temperatura: parece fuera de rango (°C)." : "";
const clearEnvDrafts = (recId) => { for (const k of Object.keys(db.state.drafts)) if (k.startsWith(`env:${recId}:`)) delete db.state.drafts[k]; };
onChange("insr-attr", (el) => { db.state.drafts[el.dataset.key] = el.value; paintLiveCell(el); });
/** Junta lo capturado en pantalla (meas:registro:item:pieza) en measurements[item][pieza] = {value, result}.
 *  El resultado general se calcula con TODAS las mediciones (guardadas + nuevas), no solo con las nuevas. */
function collectMeasurements(r) {
  const items = itemsOf(r.format_id), measurements = JSON.parse(JSON.stringify(r.measurements || {}));
  for (const it of items) {
    for (let p = 0; p < pieceCount(r); p++) {
      const raw = db.state.drafts[mKey(r.id, it.id, p)]; if (raw === undefined) continue;
      measurements[it.id] ??= [];
      measurements[it.id][p] = raw === "" ? null : evalRaw(it, raw);
    }
  }
  const draft = { ...r, measurements };
  let allOk = true, any = false;
  for (const it of items) for (let p = 0; p < pieceCount(r); p++) { const m = measAt(draft, it.id, p); if (m.value == null) continue; any = true; if (m.result !== "cumple") allOk = false; }
  return { measurements, allOk, any };
}
on("insp-rec-save", async (el) => {
  const r = db.get("inspection_records", el.dataset.id), { measurements, allOk, any } = collectMeasurements(r);
  await db.update("inspection_records", r.id, { measurements, overall_result: any ? (allOk ? "cumple" : "no_cumple") : null, ...collectEnv(r) });
  clearMeasDrafts(r.id); clearEnvDrafts(r.id);
  toast("Mediciones guardadas", "ok"); await rerender();
});
/** Último dibujo baloneado del formato, en bytes, para la hoja horizontal del PDF */
async function drawingOf(formatId) {
  const list = db.rows("attachments").filter((a) => a.entity === "inspection_format" && a.entity_id === formatId && a.ref === "drawing");
  const a = list[list.length - 1]; if (!a) return null;
  const res = await fetch(await db.attachmentUrl(a));
  if (!res.ok) throw new Error(`No se pudo descargar el dibujo (${res.status}).`);
  return { bytes: await res.arrayBuffer(), mime: a.mime_type || res.headers.get("content-type") || "", name: a.file_name };
}
/** Todo lo que el PDF y el Excel necesitan de un registro */
function exportOpts(r) {
  const fmt = db.get("inspection_formats", r.format_id), req = r.request_id ? db.get("inspection_requests", r.request_id) : null;
  return { formatCode: fmt?.code, request: req, items: itemsOf(r.format_id), pieces: pieceCount(r), measAt, computeLimits, sentByName: db.profileName(r.sent_by) };
}
async function resultPdf(r, download) {
  let drawing = null;
  try { drawing = await drawingOf(r.format_id); } catch (e) { toast(`${e.message} El PDF sale sin el dibujo.`, "warn"); }
  return exportInspectionResult(r, { ...exportOpts(r), drawing, download, onWarn: (m) => toast(m, "warn") });
}
on("insp-rec-pdf", async (el) => {
  const r = db.get("inspection_records", el.dataset.id);
  try { await resultPdf(r, true); } catch (e) { toast(e.message || "No se pudo generar el PDF.", "danger"); }
});
on("insp-rec-xlsx", async (el) => {
  const r = db.get("inspection_records", el.dataset.id);
  try { await exportInspectionExcel(r, exportOpts(r)); } catch (e) { toast(e.message || "No se pudo generar el Excel.", "danger"); }
});

/* ---- Corrección de un registro ya enviado: solo administrador, con motivo e historial ---- */
on("insp-rec-edit", (el) => { if (!db.can.admin) return; correcting = el.dataset.id; clearMeasDrafts(correcting); rerender(); });
on("insp-rec-edit-cancel", (el) => { clearMeasDrafts(el.dataset.id); clearEnvDrafts(el.dataset.id); correcting = null; rerender(); });
on("insp-rec-correct", (el) => {
  if (!db.can.admin) return toast("Solo un administrador puede corregir un registro enviado.", "danger");
  const r = db.get("inspection_records", el.dataset.id), items = itemsOf(r.format_id);
  const { measurements, allOk, any } = collectMeasurements(r);
  const show = (m) => (m?.value == null ? null : m.value === "ok" ? "OK" : m.value === "nok" ? "NOK" : String(m.value));
  const changes = [];
  for (const it of items) for (let p = 0; p < pieceCount(r); p++) {
    const before = show(measAt(r, it.id, p)), after = show(measAt({ ...r, measurements }, it.id, p));
    if (before !== after) changes.push({ item: it.balloon_no ? `#${it.balloon_no}` : it.description, piece: p + 1, from: before, to: after });
  }
  const env = collectEnv(r), envErr = envProblem(env);
  if (envErr) return toast(envErr, "danger");
  for (const [k, label] of [["temperature", "Temperatura °C"], ["humidity", "Humedad %"]]) {
    const before = r[k] == null || r[k] === "" ? null : String(Number(r[k])), after = env[k] == null ? null : String(env[k]);
    if (before !== after) changes.push({ item: label, piece: 1, from: before, to: after });
  }
  if (!changes.length) return toast("No hay cambios en las mediciones.", "warn");
  const newResult = any ? (allOk ? "cumple" : "no_cumple") : null;
  const resultTxt = (v) => (v === "cumple" ? "CUMPLE" : v === "no_cumple" ? "NO CUMPLE" : "sin resultado");
  const to = db.get("inspection_requests", r.request_id)?.requester_email;
  openForm({
    eyebrow: r.code, title: "Guardar corrección", submitLabel: "Guardar corrección",
    intro: `<div class="note" style="margin-bottom:14px">Se corregirán <b>${changes.length}</b> medición(es).${newResult !== r.overall_result ? ` El resultado general cambia de <b>${resultTxt(r.overall_result)}</b> a <b>${resultTxt(newResult)}</b>.` : ""} La corrección queda en el historial del registro.</div>`,
    fields: [
      { name: "reason", label: "Motivo de la corrección", type: "textarea", required: true, span2: true, placeholder: "Ej. Se capturó 25.54 en lugar de 25.45 en la característica 3" },
      { name: "resend", label: "¿Reenviar el resultado corregido por correo?", type: "select", required: true, default: "si", span2: true, options: [["si", `Sí, reenviar a ${to || "el solicitante"}${(r.cc_emails || []).length ? " y destinatarios" : ""}`], ["no", "No, solo guardar"]] },
    ],
    onSubmit: async (v) => {
      const entry = { at: new Date().toISOString(), by: db.state.profile.id, by_name: db.state.profile.full_name || "", reason: (v.reason || "").trim(), changes, result_before: r.overall_result || null, result_after: newResult };
      const log = [...(Array.isArray(r.edit_log) ? r.edit_log : []), entry];
      await db.update("inspection_records", r.id, { measurements, overall_result: newResult, edited_at: entry.at, edited_by: entry.by, edit_log: log, ...env });
      clearMeasDrafts(r.id); clearEnvDrafts(r.id); correcting = null;
      if (v.resend === "si") {
        const fixed = db.get("inspection_records", r.id);
        let pdfBase64 = null;
        try { pdfBase64 = await resultPdf(fixed, false); } catch { /* sin PDF, igual se manda el aviso */ }
        try { await db.sendInspectionResult(r.id, fixed.cc_emails || [], pdfBase64); }
        catch (e) { toast("Corrección guardada, pero el correo no se pudo enviar: " + e.message, "danger"); await rerender(); return; }
        toast("Corrección guardada y reenviada", "ok");
      } else toast("Corrección guardada", "ok");
      await rerender();
    },
  });
});
on("insp-rec-confirm", (el) => {
  const r = db.get("inspection_records", el.dataset.id);
  const env = collectEnv(r), envErr = envProblem(env);
  if (envErr) { toast(envErr, "danger"); document.querySelector('[data-input="insr-env"]')?.focus(); return; }
  const extra = [];   // archivos adicionales que viajan en el correo y quedan guardados en el registro
  const dlg = openForm({
    eyebrow: r.code, title: "Añadir destinatario", submitLabel: "Confirmar y enviar", size: "wide",
    fields: [{ name: "cc", label: "Destinatarios adicionales (separados por coma)", span2: true, placeholder: "calidad@empresa.com, supervisor@empresa.com" }],
    intro: `<div class="note" style="margin-bottom:14px">Se enviará un solo correo con el resultado a <b>${esc(db.get("inspection_requests", r.request_id)?.requester_email || "el solicitante")}</b>, junto con los destinatarios que agregues aquí.</div>`,
    onSubmit: async (v) => {
      const cc = (v.cc || "").split(",").map((s) => s.trim()).filter(Boolean);
      const bad = cc.find((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
      if (bad) throw new Error(`"${bad}" no parece un correo válido.`);
      const total = extra.reduce((s, f) => s + f.size, 0);
      if (total > EXTRA_MAX) throw new Error(`Los archivos adicionales suman ${(total / 1048576).toFixed(1)} MB; el máximo por correo es ${EXTRA_MAX / 1048576} MB.`);
      const { measurements, allOk, any } = collectMeasurements(r);
      await db.update("inspection_records", r.id, { measurements, overall_result: any ? (allOk ? "cumple" : "no_cumple") : r.overall_result, status: "enviado", sent_at: new Date().toISOString(), sent_by: db.state.profile.id, cc_emails: cc, ...env });
      clearMeasDrafts(r.id); clearEnvDrafts(r.id);
      // Archivos adicionales: se resguardan en el registro (Evidencias) y viajan en el mismo correo
      const failed = [];
      for (const file of extra) {
        try { await db.addAttachment({ entity: "inspection_record", entity_id: r.id, ref: "envio", file }); }
        catch (e) { failed.push(`${file.name}: ${e.message}`); }
      }
      if (failed.length) toast(`No se pudo guardar en el registro: ${failed.join(" · ")}`, "danger");
      let files = [];
      try { files = await Promise.all(extra.map(async (f) => ({ filename: f.name, content: await fileBase64(f) }))); } catch { /* se envía sin ellos */ }
      const sent = db.get("inspection_records", r.id);
      let pdfBase64 = null;
      try { pdfBase64 = await resultPdf(sent, false); }   // resultados + hoja horizontal con el dibujo
      catch { /* si el PDF falla, igual se manda el correo sin adjunto */ }
      try { await db.sendInspectionResult(r.id, cc, pdfBase64, files); } catch (e) { toast("El registro se cerró, pero el correo no se pudo enviar: " + e.message, "danger"); await rerender(); return; }
      toast(extra.length ? `Registro confirmado y enviado con ${extra.length} archivo(s) adicional(es)` : "Registro confirmado y enviado", "ok"); await rerender();
    },
  });
  /* «+ Adjuntar archivo»: lista local; nada se sube hasta confirmar */
  const box = document.createElement("div");
  box.className = "send-att";
  dlg.el.querySelector("form").after(box);
  const paint = () => {
    box.innerHTML = `<div class="send-att-head"><span>Archivos adicionales <small class="muted">(opcional)</small></span>
      <label class="btn sm">${icon("plus")} Adjuntar archivo<input type="file" multiple class="sr-file-input" accept="${db.ATTACH_ACCEPT}"></label></div>
      ${extra.length ? `<ul class="send-att-list">${extra.map((f, i) => `<li>${icon("form")}<span><b>${esc(f.name)}</b><small>${f.size >= 1048576 ? (f.size / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(f.size / 1024)) + " KB"}</small></span><button type="button" class="att-x" data-i="${i}" aria-label="Quitar ${esc(f.name)}">${icon("close")}</button></li>`).join("")}</ul>`
        : `<small class="muted">Se envían en el mismo correo y quedan guardados en el registro. Imágenes, PDF, Office, TXT o CSV · máx. ${EXTRA_MAX / 1048576} MB en total.</small>`}`;
  };
  box.addEventListener("change", (e) => {
    const inp = e.target.closest('input[type="file"]'); if (!inp) return;
    for (const f of inp.files) {
      if (!EXTRA_OK.test(f.name)) { toast(`${f.name}: tipo de archivo no permitido.`, "danger"); continue; }
      if (!extra.some((x) => x.name === f.name && x.size === f.size)) extra.push(f);
    }
    const total = extra.reduce((s, f) => s + f.size, 0);
    if (total > EXTRA_MAX) toast(`Los archivos suman ${(total / 1048576).toFixed(1)} MB; el máximo es ${EXTRA_MAX / 1048576} MB. Quita alguno.`, "danger");
    paint();
  });
  box.addEventListener("click", (e) => { const x = e.target.closest("[data-i]"); if (x) { extra.splice(+x.dataset.i, 1); paint(); } });
  paint();
});
const EXTRA_MAX = 10 * 1024 * 1024;
const EXTRA_OK = /\.(jpe?g|png|webp|gif|pdf|docx?|xlsx?|pptx?|txt|csv)$/i;
const fileBase64 = (f) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1] || ""); fr.onerror = rej; fr.readAsDataURL(f); });
