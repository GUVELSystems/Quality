/* =====================================================================
   Quality Control · PDF de resultados de una inspección (Registro)
   ===================================================================== */
import { fmtDateTime } from "./utils.js";

const C = { navy: [15, 27, 45], cyan: [12, 192, 223], ink: [15, 27, 45], t2: [82, 100, 122], line: [221, 230, 238], ok: [27, 158, 119], stop: [232, 59, 59], white: [255, 255, 255] };
const PW = 595, PH = 842, M = 36;   // carta/A4 vertical, en puntos

function loadScript(src) {
  return new Promise((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("No se pudo cargar " + src)); document.head.append(s);
  });
}
async function lib() {
  if (!window.jspdf) { await loadScript("js/vendor/jspdf.umd.min.js"); await loadScript("js/vendor/jspdf.plugin.autotable.min.js"); }
  return window.jspdf;
}
async function pdfLib() {
  if (!window.PDFLib) await loadScript("js/vendor/pdf-lib.min.js");
  return window.PDFLib;
}

/** Descarga un Blob con su nombre (PDF unido con pdf-lib, Excel, etc.) */
export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function toBase64(bytes) {
  let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
/** Imagen (png/jpg/webp/gif) → data URL que jsPDF acepta, con sus medidas */
async function imageForPdf(bytes, mime) {
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("No se pudo leer la imagen del dibujo.")); i.src = url; });
    const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0);
    const jpeg = /jpe?g/.test(mime);
    return { data: c.toDataURL(jpeg ? "image/jpeg" : "image/png", 0.92), fmt: jpeg ? "JPEG" : "PNG", w: c.width, h: c.height };
  } finally { URL.revokeObjectURL(url); }
}

/* Hoja del dibujo: siempre horizontal (carta 792 × 612), con la misma franja del encabezado */
const LW = 792, LH = 612, BAR = 44;
const drawingTitle = (record) => [`Dibujo baloneado · ${record.part_number || ""}`, record.code || ""];

/** Dibujo en imagen: una hoja horizontal más dentro del mismo jsPDF */
async function addImageDrawingPage(doc, record, drawing) {
  const img = await imageForPdf(drawing.bytes, drawing.mime);
  doc.addPage("letter", "landscape");
  doc.setFillColor(...C.navy); doc.rect(0, 0, LW, BAR, "F");
  const [title, code] = drawingTitle(record);
  doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...C.white); doc.text(title, M, 28);
  doc.setFontSize(10); doc.setTextColor(...C.cyan); doc.text(code, LW - M, 28, { align: "right" });
  const aw = LW - 2 * M, ah = LH - BAR - 2 * M + 12, s = Math.min(aw / img.w, ah / img.h);
  const w = img.w * s, h = img.h * s;
  doc.addImage(img.data, img.fmt, M + (aw - w) / 2, BAR + M - 6 + (ah - h) / 2, w, h, undefined, "FAST");
}

/**
 * Los globos de un dibujo baloneado casi siempre son ANOTACIONES (marcas de Acrobat, Bluebeam, Foxit…):
 * no forman parte del contenido de la página, y al insertar la página como objeto se perderían.
 * Aquí se "aplanan": la apariencia de cada anotación visible se dibuja dentro del contenido de la página,
 * en su misma posición. Así los globos, nubes, flechas y textos marcados salen en el PDF.
 */
function flattenAnnotations(PDFLib, src) {
  const { PDFName, PDFDict, PDFArray, PDFStream, PDFNumber, pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject } = PDFLib;
  let n = 0;
  const num = (o) => (o instanceof PDFNumber ? o.asNumber() : Number(o?.asNumber?.() ?? o?.value?.() ?? 0));
  const arr = (a) => (a instanceof PDFArray ? a.asArray().map((x) => num(src.context.lookup(x))) : null);
  for (const page of src.getPages()) {
    const annots = page.node.Annots(); if (!annots) continue;
    for (let i = 0; i < annots.size(); i++) {
      const ref = annots.get(i), a = src.context.lookup(ref, PDFDict); if (!a) continue;
      const sub = a.get(PDFName.of("Subtype"))?.toString();
      if (sub === "/Popup" || sub === "/Link") continue;           // notas emergentes y enlaces no se imprimen
      const flags = num(a.get(PDFName.of("F")) ?? 0);
      if (flags & 2 || flags & 32) continue;                       // oculta / NoView
      const ap = a.lookup(PDFName.of("AP")); if (!(ap instanceof PDFDict)) continue;
      let nRef = ap.get(PDFName.of("N")), nObj = src.context.lookup(nRef);
      if (nObj instanceof PDFDict && !(nObj instanceof PDFStream)) {  // varios estados (casillas): el actual /AS
        const as = a.get(PDFName.of("AS")); nRef = as ? nObj.get(as) : null; nObj = nRef ? src.context.lookup(nRef) : null;
      }
      if (!(nObj instanceof PDFStream)) continue;
      const rect = arr(a.lookup(PDFName.of("Rect"))); if (!rect) continue;
      const bbox = arr(nObj.dict.lookup(PDFName.of("BBox"))) || [0, 0, 1, 1];
      const m = arr(nObj.dict.lookup(PDFName.of("Matrix"))) || [1, 0, 0, 1, 0, 0];
      // caja de la apariencia ya transformada por su /Matrix → se ajusta al /Rect de la anotación (algoritmo de la norma PDF 12.5.5)
      const pts = [[bbox[0], bbox[1]], [bbox[2], bbox[1]], [bbox[0], bbox[3]], [bbox[2], bbox[3]]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
      const bx1 = Math.min(...pts.map((p) => p[0])), bx2 = Math.max(...pts.map((p) => p[0])), by1 = Math.min(...pts.map((p) => p[1])), by2 = Math.max(...pts.map((p) => p[1]));
      const [x1, y1, x2, y2] = [Math.min(rect[0], rect[2]), Math.min(rect[1], rect[3]), Math.max(rect[0], rect[2]), Math.max(rect[1], rect[3])];
      if (bx2 - bx1 <= 0 || by2 - by1 <= 0) continue;
      const sx = (x2 - x1) / (bx2 - bx1), sy = (y2 - y1) / (by2 - by1);
      const name = page.node.newXObject("GqAnnot", nRef instanceof PDFLib.PDFRef ? nRef : src.context.register(nObj));
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(sx, 0, 0, sy, x1 - bx1 * sx, y1 - by1 * sy), drawObject(name), popGraphicsState());
      n++;
    }
  }
  return n;
}

/** Dibujo en PDF: cada página del dibujo se agrega como hoja horizontal, en vector (sin perder nitidez) */
async function appendPdfDrawing(mainBytes, record, drawing) {
  const PDFLibNs = await pdfLib(), { PDFDocument, StandardFonts, rgb, degrees } = PDFLibNs;
  const out = await PDFDocument.load(mainBytes);
  const src = await PDFDocument.load(drawing.bytes, { ignoreEncryption: true });
  try { flattenAnnotations(PDFLibNs, src); } catch (e) { console.warn("No se pudieron aplanar las anotaciones del dibujo:", e); }
  const pages = src.getPages(), emb = await out.embedPdf(src, pages.map((_, i) => i));
  const bold = await out.embedFont(StandardFonts.HelveticaBold);
  const col = (c) => rgb(c[0] / 255, c[1] / 255, c[2] / 255);
  const [title, code] = drawingTitle(record);
  const clean = (t) => t.normalize("NFC").replace(/[^\x20-\x7E -ÿ]/g, "?");   // Helvetica estándar: solo Latin-1
  emb.forEach((e, i) => {
    const pg = out.addPage([LW, LH]);
    pg.drawRectangle({ x: 0, y: LH - BAR, width: LW, height: BAR, color: col(C.navy) });
    const t = clean(title + (emb.length > 1 ? ` (${i + 1}/${emb.length})` : ""));
    pg.drawText(t, { x: M, y: LH - 28, size: 12, font: bold, color: col(C.white) });
    const ct = clean(code); pg.drawText(ct, { x: LW - M - bold.widthOfTextAtSize(ct, 10), y: LH - 28, size: 10, font: bold, color: col(C.cyan) });
    const rot = ((pages[i].getRotation().angle % 360) + 360) % 360, side = rot === 90 || rot === 270;
    const aw = LW - 2 * M, ah = LH - BAR - 2 * M + 12;
    const dw = side ? e.height : e.width, dh = side ? e.width : e.height, s = Math.min(aw / dw, ah / dh);
    const W = e.width * s, H = e.height * s, x0 = M + (aw - dw * s) / 2, y0 = M - 6 + (ah - dh * s) / 2;
    // /Rotate de la página original: se aplica al dibujarla para que se vea como en el visor
    if (rot === 90) pg.drawPage(e, { x: x0, y: y0 + W, width: W, height: H, rotate: degrees(-90) });
    else if (rot === 180) pg.drawPage(e, { x: x0 + W, y: y0 + H, width: W, height: H, rotate: degrees(180) });
    else if (rot === 270) pg.drawPage(e, { x: x0 + H, y: y0, width: W, height: H, rotate: degrees(90) });
    else pg.drawPage(e, { x: x0, y: y0, width: W, height: H });
  });
  return out.save();
}

/**
 * drawing (opcional): { bytes: ArrayBuffer, mime, name } — el dibujo baloneado del formato. Va en una hoja
 * horizontal aparte, después de los resultados. Si no se puede leer, el PDF sale sin él y se avisa con onWarn.
 */
export async function exportInspectionResult(record, { formatCode, request, items, pieces, measAt, computeLimits, sentByName, download = true, drawing = null, onWarn = null }) {
  const { jsPDF } = await lib();
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const ink = (c) => doc.setTextColor(...c); const fill = (c) => doc.setFillColor(...c);
  doc.setFont("helvetica", "bold"); fill(C.navy); doc.rect(0, 0, PW, 56, "F");
  ink(C.white); doc.setFontSize(14); doc.text("GUVEL QUALITY", M, 34);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); ink(C.cyan); doc.text("Resultado de inspección dimensional", M, 48);
  doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.text(record.code, PW - M, 34, { align: "right" });

  let y = 80;
  doc.setFont("helvetica", "bold"); doc.setFontSize(13); ink(C.ink); doc.text(`${record.part_number} — ${record.part_name}`, M, y); y += 20;

  const kv = (pairs) => {
    const w = (PW - 2 * M) / pairs.length;
    pairs.forEach(([k, v], i) => {
      const x = M + i * w;
      doc.setFont("helvetica", "bold"); doc.setFontSize(7.5); ink(C.t2); doc.text(k, x, y);
      doc.setFont("helvetica", "normal"); doc.setFontSize(9); ink(C.ink); doc.text(String(v || "—"), x, y + 12, { maxWidth: w - 8 });
    });
    y += 30;
  };
  const reqDate = request?.created_at ? new Date(request.created_at) : null;
  kv([["FECHA DE SOLICITUD", reqDate ? reqDate.toLocaleDateString("es-MX") : "—"], ["HORA DE SOLICITUD", reqDate ? reqDate.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" }) : "—"], ["REALIZÓ", sentByName || "—"]]);
  kv([["FORMATO", formatCode], ["LOTE", record.lot_number], ["CANTIDAD", record.quantity]]);
  kv([["SOLICITANTE", request?.requester_name], ["CORREO", request?.requester_email], ["SERVICIO", request?.service_type]]);
  kv([["TURNO", request?.shift], ["ORDEN DE COMPRA", request?.purchase_order], ["NO. DE OPERACIÓN", request?.operation_no]]);
  const envTxt = (v, u) => (v == null || v === "" ? "—" : `${v} ${u}`);
  kv([["TEMPERATURA", envTxt(record.temperature, "°C")], ["HUMEDAD RELATIVA", envTxt(record.humidity, "%")], ["", ""]]);

  const FIX = 6;   // columnas fijas antes de las piezas: No., Descripción, LSL, Nominal, USL, Equipo
  const head = ["No.", "Descripción", "LSL", "Nominal", "USL", "Equipo", ...Array.from({ length: pieces }, (_, p) => `Pieza ${p + 1}`)];
  const body = items.map((it) => {
    if (it.item_type === "atributo") return [it.balloon_no, it.description, "—", "—", "—", it.gauge || "—", ...Array.from({ length: pieces }, (_, p) => { const m = measAt(record, it.id, p); return m.result === "cumple" ? "OK" : m.result === "no_cumple" ? "NOK" : "—"; })];
    const lim = computeLimits(it.tolerance_type, it.nominal, it.tol_plus, it.tol_minus, it.usl, it.lsl);
    return [it.balloon_no, it.description, lim.lsl ?? "—", it.nominal ?? "—", lim.usl ?? "—", it.gauge || "—", ...Array.from({ length: pieces }, (_, p) => { const m = measAt(record, it.id, p); return m.value ?? "—"; })];
  });
  doc.autoTable({
    startY: y, head: [head], body, theme: "grid", margin: { left: M, right: M },
    headStyles: { fillColor: C.navy, textColor: C.white, fontSize: 8 }, styles: { fontSize: 8.5, cellPadding: 4 },
    columnStyles: { 5: { fontSize: 7.5, textColor: C.t2 } },
    didParseCell: (d) => {
      if (d.section !== "body" || d.column.index < FIX) return;
      const it = items[d.row.index], p = d.column.index - FIX, m = measAt(record, it.id, p);
      if (m.value == null) return;
      if (it.item_type === "atributo") { d.cell.styles.fillColor = m.result === "cumple" ? C.ok : C.stop; d.cell.styles.textColor = C.white; return; }
      d.cell.styles.fillColor = m.result === "cumple" ? [210, 240, 227] : [250, 210, 210];
    },
  });
  y = doc.lastAutoTable.finalY + 24;

  let ok = 0, nok = 0;
  for (const it of items) for (let p = 0; p < pieces; p++) { const m = measAt(record, it.id, p); if (m.value == null) continue; m.result === "cumple" ? ok++ : nok++; }
  const pct = ok + nok ? Math.round((ok / (ok + nok)) * 1000) / 10 : null;
  doc.setFont("helvetica", "bold"); doc.setFontSize(11); ink(C.ink); doc.text("Resultado general:", M, y);
  ink(nok === 0 ? C.ok : C.stop); doc.text(nok === 0 && ok > 0 ? "CUMPLE" : nok > 0 ? "NO CUMPLE" : "SIN RESULTADO", M + 120, y);
  if (pct != null) { ink(C.t2); doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.text(`${pct}% OK  ·  ${ok} OK / ${nok} NOK`, M + 220, y); }
  y += 24;
  doc.setFont("helvetica", "normal"); doc.setFontSize(8); ink(C.t2);
  doc.text(`Confirmado ${fmtDateTime(record.sent_at || new Date().toISOString())}`, M, y);
  const fix = Array.isArray(record.edit_log) && record.edit_log.length ? record.edit_log[record.edit_log.length - 1] : null;
  if (fix || record.edited_at) {
    y += 12; ink(C.stop);
    const txt = `Corregido ${fmtDateTime(fix?.at || record.edited_at)}${fix?.by_name ? ` por ${fix.by_name}` : ""}${fix?.reason ? ` · Motivo: ${fix.reason}` : ""}`;
    doc.text(txt, M, y, { maxWidth: PW - 2 * M });
  }

  // Dibujo baloneado: hoja horizontal aparte, al final del mismo PDF
  const fileName = `${record.code}_${record.part_number}.pdf`;
  let bytes = null;
  if (drawing?.bytes) {
    try {
      if (/^image\//.test(drawing.mime || "")) await addImageDrawingPage(doc, record, drawing);
      else if (/pdf/.test(drawing.mime || "") || /\.pdf$/i.test(drawing.name || "")) bytes = await appendPdfDrawing(doc.output("arraybuffer"), record, drawing);
      else onWarn?.("El dibujo del formato no es PDF ni imagen; el PDF sale sin él.");
    } catch (e) { console.warn("Dibujo no agregado:", e); bytes = null; onWarn?.("No se pudo agregar el dibujo al PDF; salió solo con los resultados."); }
  }
  if (!bytes) {
    if (download) { doc.save(fileName); return null; }
    return doc.output("datauristring").split(",")[1];   // base64 puro, sin el prefijo "data:application/pdf;..."
  }
  if (download) { downloadBlob(new Blob([bytes], { type: "application/pdf" }), fileName); return null; }
  return toBase64(bytes);
}
