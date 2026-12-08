/* =====================================================================
   Quality Control · Excel (.xlsx) de resultados de una inspección (Registro)
   Mismo contenido que el PDF (sin el dibujo): datos de la solicitud,
   tabla de mediciones con colores CUMPLE / NO CUMPLE y resultado general.
   El .xlsx se arma a mano (XML de Office Open) y se comprime con JSZip.
   ===================================================================== */
import { fmtDateTime } from "./utils.js";
import { downloadBlob } from "./pdf-inspection.js";

function loadScript(src) {
  return new Promise((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("No se pudo cargar " + src)); document.head.append(s);
  });
}
async function zipLib() { if (!window.JSZip) await loadScript("js/vendor/jszip.min.js"); return window.JSZip; }

const X = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "");
const colName = (i) => { let s = ""; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };

/* Estilos (índices de cellXfs) */
const S = { base: 0, bold: 1, head: 2, cell: 3, ok: 4, nok: 5, title: 6, label: 7, attrOk: 8, attrNok: 9, resOk: 10, resNok: 11, sub: 12, num: 13, numOk: 14, numNok: 15, warn: 16 };
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="8">
<font><sz val="10"/><name val="Calibri"/></font>
<font><b/><sz val="10"/><name val="Calibri"/></font>
<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
<font><b/><sz val="15"/><color rgb="FF0F1B2D"/><name val="Calibri"/></font>
<font><b/><sz val="8"/><color rgb="FF52647A"/><name val="Calibri"/></font>
<font><b/><sz val="12"/><color rgb="FF1B9E77"/><name val="Calibri"/></font>
<font><b/><sz val="12"/><color rgb="FFE83B3B"/><name val="Calibri"/></font>
<font><sz val="9"/><color rgb="FF52647A"/><name val="Calibri"/></font>
</fonts>
<fills count="7">
<fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF0F1B2D"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFD2F0E3"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFAD2D2"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF1B9E77"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE83B3B"/></patternFill></fill>
</fills>
<borders count="2"><border/><border><left style="thin"><color rgb="FFDDE6EE"/></left><right style="thin"><color rgb="FFDDE6EE"/></right><top style="thin"><color rgb="FFDDE6EE"/></top><bottom style="thin"><color rgb="FFDDE6EE"/></bottom></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="17">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="6" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="7" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="7" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** Hoja simple: rows = [[{v, s}|valor, ...], ...]. Números como número, el resto como texto. */
function sheetXml(rows, { widths = [], merges = [], heights = {} } = {}) {
  const cols = widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
  const data = rows.map((row, r) => {
    const ht = heights[r] ? ` ht="${heights[r]}" customHeight="1"` : "";
    const cells = (row || []).map((c, ci) => {
      if (c == null || c === "") return "";
      const cell = typeof c === "object" ? c : { v: c }; if (cell.v == null || cell.v === "") return cell.s ? `<c r="${colName(ci)}${r + 1}" s="${cell.s}"/>` : "";
      const ref = `${colName(ci)}${r + 1}`, s = cell.s ? ` s="${cell.s}"` : "";
      if (typeof cell.v === "number" && Number.isFinite(cell.v)) return `<c r="${ref}"${s}><v>${cell.v}</v></c>`;
      return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${X(cell.v)}</t></is></c>`;
    }).join("");
    return `<row r="${r + 1}"${ht}>${cells}</row>`;
  }).join("");
  const mc = merges.length ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>${cols}<sheetData>${data}</sheetData>${mc}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}

async function buildXlsx(sheetName, xml) {
  const JSZip = await zipLib(), z = new JSZip();
  const name = X(sheetName.replace(/[\\/?*[\]:]/g, "-").slice(0, 31) || "Registro");
  z.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`);
  z.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  z.file("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  z.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  z.file("xl/styles.xml", STYLES);
  z.file("xl/worksheets/sheet1.xml", xml);
  return z.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", compression: "DEFLATE" });
}

const numOr = (v) => (v == null || v === "" ? "—" : Number.isFinite(Number(v)) ? Number(v) : String(v));

/** Mismos parámetros que exportInspectionResult (sin dibujo). Descarga el .xlsx; con download:false devuelve el Blob. */
export async function exportInspectionExcel(record, { formatCode, request, items, pieces, measAt, computeLimits, sentByName, download = true }) {
  const nCols = 7 + pieces, last = colName(nCols - 1);
  const rows = [], merges = [], heights = {};
  rows.push([{ v: "GUVEL QUALITY · Resultado de inspección dimensional", s: S.title }]); merges.push(`A1:${last}1`); heights[0] = 24;
  rows.push([{ v: `${record.code} · ${record.part_number || ""} — ${record.part_name || ""}`, s: S.bold }]); merges.push(`A2:${last}2`);
  rows.push([]);
  const reqDate = request?.created_at ? new Date(request.created_at) : null;
  const info = [
    ["FECHA DE SOLICITUD", reqDate ? reqDate.toLocaleDateString("es-MX") : "—"], ["HORA DE SOLICITUD", reqDate ? reqDate.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" }) : "—"], ["REALIZÓ", sentByName || "—"],
    ["FORMATO", formatCode || "—"], ["LOTE", record.lot_number || "—"], ["CANTIDAD", record.quantity ?? "—"],
    ["SOLICITANTE", request?.requester_name || "—"], ["CORREO", request?.requester_email || "—"], ["SERVICIO", request?.service_type || "—"],
    ["TURNO", request?.shift || "—"], ["ORDEN DE COMPRA", request?.purchase_order || "—"], ["NO. DE OPERACIÓN", request?.operation_no || "—"],
    ["TEMPERATURA (°C)", record.temperature == null || record.temperature === "" ? "—" : Number(record.temperature)],
    ["HUMEDAD RELATIVA (%)", record.humidity == null || record.humidity === "" ? "—" : Number(record.humidity)], ["", ""],
  ];
  // 3 pares por renglón: etiqueta arriba, valor abajo (como en el PDF), en las columnas B, D y F
  for (let i = 0; i < info.length; i += 3) {
    const lab = [], val = [];
    info.slice(i, i + 3).forEach(([k, v], j) => { lab[1 + j * 2] = { v: k, s: S.label }; val[1 + j * 2] = { v: typeof v === "number" ? v : String(v), s: S.base }; });
    rows.push(lab, val);
  }
  rows.push([]);

  const head = ["No.", "Descripción", "Tipo", "LSL", "Nominal", "USL", "Equipo de medición", ...Array.from({ length: pieces }, (_, p) => `Pieza ${p + 1}`)];
  rows.push(head.map((h) => ({ v: h, s: S.head }))); heights[rows.length - 1] = 20;
  let ok = 0, nok = 0;
  for (const it of items) {
    const attr = it.item_type === "atributo";
    const lim = attr ? {} : computeLimits(it.tolerance_type, it.nominal, it.tol_plus, it.tol_minus, it.usl, it.lsl);
    const row = [
      { v: numOr(it.balloon_no), s: S.num }, { v: it.description || "", s: S.cell }, { v: attr ? "Atributo" : "Variable", s: S.num },
      { v: attr ? "—" : numOr(lim.lsl), s: S.num }, { v: attr ? "—" : numOr(it.nominal), s: S.num }, { v: attr ? "—" : numOr(lim.usl), s: S.num },
      { v: it.gauge || "—", s: S.cell },
    ];
    for (let p = 0; p < pieces; p++) {
      const m = measAt(record, it.id, p);
      if (m.value == null) { row.push({ v: "—", s: S.num }); continue; }
      const good = m.result === "cumple"; good ? ok++ : nok++;
      row.push(attr ? { v: good ? "OK" : "NOK", s: good ? S.attrOk : S.attrNok } : { v: numOr(m.value), s: good ? S.numOk : S.numNok });
    }
    rows.push(row);
  }
  rows.push([]);
  const pct = ok + nok ? Math.round((ok / (ok + nok)) * 1000) / 10 : null;
  const verdict = nok === 0 && ok > 0 ? "CUMPLE" : nok > 0 ? "NO CUMPLE" : "SIN RESULTADO";
  rows.push([{ v: "Resultado general", s: S.bold }, { v: verdict, s: nok === 0 && ok > 0 ? S.resOk : S.resNok }]);
  if (pct != null) rows.push([{ v: "% OK", s: S.bold }, { v: `${pct}%`, s: S.base }, { v: `${ok} OK / ${nok} NOK`, s: S.sub }]);
  rows.push([{ v: `Confirmado ${fmtDateTime(record.sent_at || new Date().toISOString())}`, s: S.sub }]);
  const log = Array.isArray(record.edit_log) ? record.edit_log : [];
  for (const e of log) {
    rows.push([{ v: `Corregido ${fmtDateTime(e.at)}${e.by_name ? ` por ${e.by_name}` : ""}${e.reason ? ` · Motivo: ${e.reason}` : ""}`, s: S.warn }]);
    merges.push(`A${rows.length}:${last}${rows.length}`);
  }

  const widths = [8, 38, 10, 11, 11, 11, 20, ...Array.from({ length: pieces }, () => 11)];
  const blob = await buildXlsx(record.code || "Registro", sheetXml(rows, { widths, merges, heights }));
  if (download) { downloadBlob(blob, `${record.code}_${record.part_number}.xlsx`); return null; }
  return blob;
}
