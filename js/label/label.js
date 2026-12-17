/* =====================================================================
   Etiquetas del Kiosko: diseño, dibujo e impresión
   · El diseño (tamaño, elementos, impresora) se guarda EN ESTE EQUIPO
     (localStorage), porque cada tableta tiene su propia impresora.
   · Se dibuja en un canvas a la resolución real de la impresora (8 puntos/mm
     a 203 dpi) y se convierte a blanco y negro puro: lo que ves es lo que sale.
   · Tres formas de imprimir:
       system  → impresora instalada en el sistema (diálogo de impresión;
                 silenciosa si Chrome se abre con --kiosk-printing)
       ble     → Bluetooth directo (Web Bluetooth) con TSPL o ESC/POS
       serial  → Bluetooth clásico emparejado como puerto COM (Web Serial)
   ===================================================================== */
import { makeQr } from "./qrcode.js";
import { code128Widths } from "./code128.js";
import { pieceLink, DEFAULT_PIECE_FIELDS } from "./link.js";

const LS = "gq-kiosk-label-v1";
export const FIELDS = {
  code: "Folio", part_number: "Número de parte", part_name: "Descripción", lot_number: "Lote", quantity: "Cantidad", operation_no: "Operación",
  service_type: "Servicio", shift: "Turno", purchase_order: "Orden de compra", requester_name: "Solicitante", date: "Fecha", datetime: "Fecha y hora", company: "Empresa", custom: "Texto libre",
};
export const PRESETS = [[40, 30], [50, 30], [50, 25], [60, 40], [70, 50], [100, 50]];
export const SAMPLE = { code: "SOL-2026-0001", part_number: "AN-4471", part_name: "Carcasa de aluminio inyectada", lot_number: "L-9912", quantity: 25, operation_no: "OP-30", service_type: "Primera pieza", shift: "1", purchase_order: "OC-55120", requester_name: "Rosa Méndez", created_at: new Date().toISOString(), company: "GUVEL" };

let seq = 0; const uid = () => `e${Date.now().toString(36)}${(seq++).toString(36)}`;
/** Diseño por defecto para 40 × 30 mm */
export function defaultElements() {
  return [
    { id: uid(), type: "field", field: "part_number", x: 1, y: 0.8, w: 38, h: 5, size: 12, bold: true, align: "left" },
    { id: uid(), type: "qr", x: 0.6, y: 6.2, w: 17.6, h: 17.6 },
    { id: uid(), type: "field", field: "part_name", x: 19, y: 6.6, w: 20.2, h: 6.2, size: 6.5, bold: false, align: "left" },
    { id: uid(), type: "field", field: "code", x: 19, y: 13.2, w: 20.2, h: 3.2, size: 7, bold: true, align: "left", prefix: "" },
    { id: uid(), type: "field", field: "lot_number", x: 19, y: 16.6, w: 20.2, h: 2.8, size: 6, bold: false, align: "left", prefix: "Lote " },
    { id: uid(), type: "field", field: "datetime", x: 19, y: 19.6, w: 20.2, h: 2.8, size: 6, bold: false, align: "left", prefix: "" },
    { id: uid(), type: "barcode", field: "part_number", x: 1, y: 24.4, w: 38, h: 5, showText: false },
  ];
}
export function defaultSettings() {
  return {
    size: { w: 40, h: 30, dpi: 203, gap: 2 },
    printer: { mode: "system", lang: "tspl", name: "", deviceId: "", density: 8, copies: 1, autoPrint: true, invert: false, baud: 9600, autoReconnect: true, serialInfo: null },
    publicUrl: "https://quality.guvelsystems.com/pieza.html",
    pieceFields: DEFAULT_PIECE_FIELDS.slice(),
    pin: "1234",
    services: DEFAULT_SERVICES.slice(),
    elements: defaultElements(),
  };
}
/** Servicios de inspección que el Kiosko ofrece (se cambian en el engrane ⚙ → Servicios) */
export const DEFAULT_SERVICES = ["Primera pieza", "Dimensional completo", "Recurrente", "Layout", "Otro"];
export function loadSettings() {
  try { const s = JSON.parse(localStorage.getItem(LS) || "null"); if (s?.elements) return { ...defaultSettings(), ...s, size: { ...defaultSettings().size, ...s.size }, printer: { ...defaultSettings().printer, ...s.printer } }; } catch { /* sin datos */ }
  return defaultSettings();
}
export const saveSettings = (s) => localStorage.setItem(LS, JSON.stringify(s));
export const newElement = (type, s) => {
  const W = s.size.w, H = s.size.h, side = Math.min(W, H) * 0.55;
  if (type === "qr") return { id: uid(), type, x: 1, y: 1, w: side, h: side };
  if (type === "barcode") return { id: uid(), type, field: "part_number", x: 1, y: H - 7, w: W - 2, h: 6, showText: true };
  if (type === "line") return { id: uid(), type, x: 1, y: H / 2, w: W - 2, h: 0.3 };
  if (type === "box") return { id: uid(), type, x: 0.5, y: 0.5, w: W - 1, h: H - 1, stroke: 0.3 };
  if (type === "text") return { id: uid(), type: "field", field: "custom", text: "Texto", x: 1, y: 1, w: W - 2, h: 4, size: 8, bold: true, align: "left" };
  return { id: uid(), type: "field", field: "part_number", x: 1, y: 1, w: W - 2, h: 4, size: 8, bold: false, align: "left" };
};

/* ------------------------------ Valores ------------------------------ */
/** Fecha corta para etiqueta: 01/12/26 15:30 (cabe en 20 mm a 6 pt) */
const fmtDate = (iso, time) => { const d = iso ? new Date(iso) : new Date(), p = (n) => String(n).padStart(2, "0"); return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)}` + (time ? ` ${p(d.getHours())}:${p(d.getMinutes())}` : ""); };
export function fieldValue(el, data) {
  const f = el.field;
  const v = f === "custom" ? el.text || "" : f === "date" ? fmtDate(data.created_at) : f === "datetime" ? fmtDate(data.created_at, true) : f === "shift" && data.shift ? `Turno ${data.shift}` : f === "quantity" && data.quantity != null && data.quantity !== "" ? `${data.quantity} pzs` : data[f] ?? "";
  return v === "" ? "" : `${el.prefix || ""}${v}`;
}
export const qrContent = (s, data) => pieceLink(s.publicUrl, data, s.pieceFields);

/* ------------------------------ Dibujo ------------------------------ */
const PT_MM = 0.3528;
function wrap(ctx, text, maxW) {
  const words = String(text).split(/\s+/), lines = []; let cur = "";
  for (const w of words) { const t = cur ? cur + " " + w : w; if (ctx.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; } }
  if (cur) lines.push(cur);
  return lines;
}
/** Dibuja la etiqueta en blanco y negro. Devuelve { canvas, warnings } */
export function renderLabel(s, data, { dpmm } = {}) {
  const k = dpmm || s.size.dpi / 25.4, W = Math.round(s.size.w * k), H = Math.round(s.size.h * k), warnings = [];
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H); ctx.fillStyle = "#000"; ctx.strokeStyle = "#000"; ctx.textBaseline = "top";
  for (const el of s.elements) {
    const x = Math.round(el.x * k), y = Math.round(el.y * k), w = Math.max(1, Math.round(el.w * k)), h = Math.max(1, Math.round(el.h * k));
    try {
      if (el.type === "qr") {
        const qr = makeQr(qrContent(s, data), "M"), n = qr.size + 4, mod = Math.floor(Math.min(w, h) / n);
        if (mod < 2) warnings.push(`El QR es muy pequeño (${mod} punto por módulo): hazlo más grande para que se lea con el celular.`);
        const m = Math.max(1, mod), side = m * n, ox = x + Math.floor((w - side) / 2), oy = y + Math.floor((h - side) / 2);
        for (let yy = 0; yy < qr.size; yy++) for (let xx = 0; xx < qr.size; xx++) if (qr.get(xx, yy)) ctx.fillRect(ox + (xx + 2) * m, oy + (yy + 2) * m, m, m);
      } else if (el.type === "barcode") {
        const val = el.field === "custom" ? el.text || "" : String(data[el.field] ?? "");
        if (!val) continue;
        const widths = code128Widths(val), total = widths.reduce((a, b) => a + b, 0) + 20, mod = Math.floor(w / total);
        if (mod < 2) warnings.push(`El código de barras de «${val}» queda muy angosto (${Math.max(mod, 1)} punto por módulo): usa un campo más corto o una etiqueta más ancha.`);
        const m = Math.max(1, mod), textH = el.showText ? Math.round(2.2 * k) : 0, barH = Math.max(1, h - textH), ox = x + Math.floor((w - (total - 20) * m) / 2);
        let cx = ox; widths.forEach((wd, i) => { if (i % 2 === 0) ctx.fillRect(cx, y, wd * m, barH); cx += wd * m; });
        if (el.showText) { ctx.font = `600 ${Math.round(6 * PT_MM * k)}px Manrope, Arial, sans-serif`; ctx.textAlign = "center"; ctx.fillText(val, x + w / 2, y + barH + Math.round(0.3 * k)); ctx.textAlign = "left"; }
      } else if (el.type === "line") {
        ctx.fillRect(x, y, w, Math.max(1, Math.round((el.h || 0.3) * k)));
      } else if (el.type === "box") {
        const t = Math.max(1, Math.round((el.stroke || 0.3) * k)); ctx.fillRect(x, y, w, t); ctx.fillRect(x, y + h - t, w, t); ctx.fillRect(x, y, t, h); ctx.fillRect(x + w - t, y, t, h);
      } else {
        const text = fieldValue(el, data); if (!text) continue;
        const px = Math.max(6, Math.round((el.size || 8) * PT_MM * k));
        ctx.font = `${el.bold ? 800 : 500} ${px}px Manrope, Arial, sans-serif`;
        const lines = wrap(ctx, text, w), lh = Math.round(px * 1.12), maxL = Math.max(1, Math.floor(h / lh));
        if (lines.length > maxL) warnings.push(`«${FIELDS[el.field] || "Texto"}» no cabe completo: agranda el cuadro o baja el tamaño de letra.`);
        ctx.textAlign = el.align === "center" ? "center" : el.align === "right" ? "right" : "left";
        const ax = el.align === "center" ? x + w / 2 : el.align === "right" ? x + w : x;
        ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
        lines.slice(0, maxL).forEach((ln, i) => ctx.fillText(ln, ax, y + i * lh));
        ctx.restore(); ctx.textAlign = "left";
      }
    } catch (err) { warnings.push(err.message); }
  }
  // Blanco y negro puro (la impresora térmica no imprime grises)
  const img = ctx.getImageData(0, 0, W, H), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const v = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11 < 150 ? 0 : 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  ctx.putImageData(img, 0, 0);
  return { canvas: cv, warnings: [...new Set(warnings)] };
}

/* ------------------------------ Comandos de impresora ------------------------------ */
function raster(canvas, blackIsOne) {
  const W = canvas.width, H = canvas.height, bpr = Math.ceil(W / 8), out = new Uint8Array(bpr * H), d = canvas.getContext("2d").getImageData(0, 0, W, H).data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const black = d[(y * W + x) * 4] < 128;
    if (black === blackIsOne) out[y * bpr + (x >> 3)] |= 0x80 >> (x & 7);
  }
  if (!blackIsOne) for (let y = 0; y < H; y++) for (let x = W; x < bpr * 8; x++) out[y * bpr + (x >> 3)] |= 0x80 >> (x & 7);   // relleno blanco
  return { bpr, H, out };
}
const ascii = (s) => new TextEncoder().encode(s);
const concat = (parts) => { const n = parts.reduce((t, p) => t + p.length, 0), o = new Uint8Array(n); let i = 0; parts.forEach((p) => { o.set(p, i); i += p.length; }); return o; };
/** TSPL (Xprinter, TSC, HPRT, iDPRT…): en BITMAP, el bit 0 = punto negro */
export function tsplBytes(s, canvas) {
  const p = s.printer, { bpr, H, out } = raster(canvas, !!p.invert);
  return concat([ascii(`SIZE ${s.size.w} mm,${s.size.h} mm\r\nGAP ${s.size.gap ?? 2} mm,0 mm\r\nDIRECTION 1\r\nDENSITY ${p.density ?? 8}\r\nCLS\r\nBITMAP 0,0,${bpr},${H},0,`), out, ascii(`\r\nPRINT ${Math.max(1, p.copies || 1)},1\r\n`)]);
}
/** ESC/POS (raster GS v 0): el bit 1 = punto negro */
export function escposBytes(s, canvas) {
  const p = s.printer, { bpr, H, out } = raster(canvas, !p.invert), copies = Math.max(1, p.copies || 1), one = [];
  for (let c = 0; c < copies; c++) one.push(new Uint8Array([0x1d, 0x76, 0x30, 0x00, bpr & 0xff, bpr >> 8, H & 0xff, H >> 8]), out, new Uint8Array([0x1d, 0x0c]));
  return concat([new Uint8Array([0x1b, 0x40]), ...one]);
}

/* ------------------------------ Transporte ------------------------------ */
const BLE_SERVICES = ["000018f0-0000-1000-8000-00805f9b34fb", "0000ffe0-0000-1000-8000-00805f9b34fb", "0000ff00-0000-1000-8000-00805f9b34fb", "0000fff0-0000-1000-8000-00805f9b34fb", "0000ae30-0000-1000-8000-00805f9b34fb", "49535343-fe7d-4ae5-8fa9-9fafd205e455", "e7810a71-73ae-499d-8c15-faa9aef0c3f2"];
let bleChar = null, serialPort = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const support = () => ({ ble: !!navigator.bluetooth, serial: !!navigator.serial });

/* ---------- Impresora predeterminada: reconexión automática ----------
   El navegador exige un toque la PRIMERA vez que se elige una impresora. Después, el Kiosko
   la recuerda (Impresora predeterminada) y, si se apaga, se duerme o se aleja, la vuelve a
   buscar sola: al abrir el Kiosko, al volver a la pestaña, cada vez que se desconecta y justo
   antes de imprimir. Solo si el navegador "olvidó" el permiso hay que tocar «Conectar». */
const listeners = new Set();
let printerState = "idle";          // idle | connecting | ready | lost | none
export const printerStatus = () => printerState;
export const onPrinterStatus = (fn) => { listeners.add(fn); fn(printerState); return () => listeners.delete(fn); };
const setState = (st) => { if (st !== printerState) { printerState = st; listeners.forEach((fn) => { try { fn(st); } catch { /* ui */ } }); } };

async function bleConnect(device) {
  const server = device.gatt.connected ? device.gatt : await device.gatt.connect();
  for (const svc of await server.getPrimaryServices()) {
    for (const ch of await svc.getCharacteristics()) if (ch.properties.writeWithoutResponse || ch.properties.write) { bleChar = ch; watchBle(device); return ch; }
  }
  throw new Error("La impresora no expone una característica de escritura por Bluetooth.");
}
/** La impresora predeterminada (Bluetooth) que el navegador ya autorizó en este equipo */
async function knownBle(s) {
  if (!navigator.bluetooth?.getDevices) return null;
  const list = await navigator.bluetooth.getDevices();
  return list.find((d) => d.id === s.printer.deviceId) || (s.printer.name ? list.find((d) => d.name === s.printer.name) : null) || null;
}
/** Espera a que la impresora "anuncie" que está encendida (si el navegador lo permite) */
async function waitAdvert(device, ms) {
  if (!device.watchAdvertisements) return sleep(Math.min(ms, 1500));
  const ac = new AbortController();
  try {
    await Promise.race([
      new Promise((res) => { device.addEventListener("advertisementreceived", res, { once: true }); device.watchAdvertisements({ signal: ac.signal }).catch(res); }),
      sleep(ms),
    ]);
  } finally { ac.abort(); }
}
/** Conecta a la predeterminada, con reintentos (las impresoras tardan en despertar) */
async function connectBle(s, { tries = 3 } = {}) {
  if (bleChar?.service?.device?.gatt?.connected) { setState("ready"); return bleChar; }
  const dev = await knownBle(s);
  if (!dev) { setState("none"); throw Object.assign(new Error("El navegador ya no tiene permiso para la impresora predeterminada. Toca «Conectar impresora»."), { needsPick: true }); }
  setState("connecting");
  let last;
  for (let i = 0; i < tries; i++) {
    try { const ch = await bleConnect(dev); setState("ready"); return ch; }
    catch (e) { last = e; bleChar = null; await waitAdvert(dev, 1200 + i * 1500); }
  }
  setState("lost");
  throw new Error(`No se pudo conectar con «${s.printer.name || "la impresora"}». Verifica que esté encendida y cerca. (${last?.message || "sin respuesta"})`);
}
const watched = new WeakSet();
let retryTimer = null, autoS = null;
function watchBle(device) {
  if (watched.has(device)) return; watched.add(device);
  device.addEventListener("gattserverdisconnected", () => { bleChar = null; setState("lost"); scheduleRetry(2000); });
}
function scheduleRetry(ms) {
  clearTimeout(retryTimer);
  if (!autoS?.printer?.autoReconnect || autoS.printer.mode === "system") return;
  retryTimer = setTimeout(async () => {
    if (document.hidden) return scheduleRetry(5000);
    try { await ensurePrinter(autoS, { tries: 1 }); }
    catch (e) { if (!e.needsPick) scheduleRetry(Math.min(30000, ms * 2)); }
  }, ms);
}
async function getSerial(s) {
  if (serialPort && (serialPort.readable || serialPort.writable || serialPort.connected !== false)) return serialPort;
  const ports = (await navigator.serial?.getPorts?.()) || [];
  const info = s.printer.serialInfo;
  serialPort = (info ? ports.find((p) => { const i = p.getInfo?.() || {}; return i.usbVendorId === info.usbVendorId && i.usbProductId === info.usbProductId; }) : null) || ports[0] || null;
  if (!serialPort) { setState("none"); throw Object.assign(new Error("No hay puerto de impresora autorizado. Toca «Conectar impresora»."), { needsPick: true }); }
  return serialPort;
}
let serialWired = false;
function wireSerial() {
  if (serialWired || !navigator.serial) return; serialWired = true;
  navigator.serial.addEventListener("disconnect", (e) => { if (!serialPort || e.target === serialPort) { serialPort = null; setState("lost"); } });
  navigator.serial.addEventListener("connect", () => { if (autoS) ensurePrinter(autoS, { tries: 1 }).catch(() => {}); });
}
/** Deja lista la impresora predeterminada (sin pedir nada al usuario si ya hay permiso) */
export async function ensurePrinter(s, { tries = 3 } = {}) {
  if (s.printer.mode === "system") { setState("ready"); return; }
  if (s.printer.mode === "ble") { await connectBle(s, { tries }); return; }
  const port = await getSerial(s);
  if (!port.writable) {
    let last;
    for (let i = 0; i < tries; i++) { try { await port.open({ baudRate: Number(s.printer.baud) || 9600 }); break; } catch (e) { last = e; if (/already open/i.test(e.message)) break; await sleep(800 * (i + 1)); } }
    if (!port.writable) { setState("lost"); throw new Error("No se pudo abrir el puerto de la impresora. " + (last?.message || "")); }
  }
  setState("ready");
}
/** Al abrir el Kiosko: conecta sola a la predeterminada y la mantiene conectada */
export function startAutoConnect(s) {
  autoS = s;
  if (s.printer.mode === "system" || !s.printer.name) { setState(s.printer.mode === "system" ? "ready" : "none"); return; }
  wireSerial();
  ensurePrinter(s, { tries: 2 }).catch((e) => { if (!e.needsPick) scheduleRetry(4000); });
  if (!startAutoConnect.wired) {
    startAutoConnect.wired = true;
    document.addEventListener("visibilitychange", () => { if (!document.hidden && autoS && printerState !== "ready") ensurePrinter(autoS, { tries: 1 }).catch(() => {}); });
  }
}
/** Elegir impresora (requiere un toque del usuario: lo exige el navegador).
 *  sameOnly: vuelve a autorizar SOLO la predeterminada (el selector muestra únicamente esa). */
export async function pickPrinter(s, { sameOnly = false } = {}) {
  if (s.printer.mode === "ble") {
    if (!navigator.bluetooth) throw new Error("Este navegador no tiene Bluetooth web. Usa Chrome o Edge en Android, Windows o macOS.");
    const opts = sameOnly && s.printer.name ? { filters: [{ name: s.printer.name }], optionalServices: BLE_SERVICES } : { acceptAllDevices: true, optionalServices: BLE_SERVICES };
    const dev = await navigator.bluetooth.requestDevice(opts);
    setState("connecting");
    await bleConnect(dev);
    s.printer.name = dev.name || "Impresora Bluetooth"; s.printer.deviceId = dev.id; setState("ready"); return s.printer.name;
  }
  if (s.printer.mode === "serial") {
    if (!navigator.serial) throw new Error("Este navegador no permite puertos serie. Usa Chrome o Edge en una computadora.");
    const info = s.printer.serialInfo;
    serialPort = await navigator.serial.requestPort(sameOnly && info?.usbVendorId ? { filters: [{ usbVendorId: info.usbVendorId, usbProductId: info.usbProductId }] } : {});
    const i = serialPort.getInfo?.() || {};
    s.printer.serialInfo = i.usbVendorId ? { usbVendorId: i.usbVendorId, usbProductId: i.usbProductId } : null;
    s.printer.name = "Puerto serie / Bluetooth emparejado"; wireSerial(); return s.printer.name;
  }
  s.printer.name = "Impresora del sistema"; setState("ready"); return s.printer.name;
}
async function writeBle(ch, bytes) {
  const size = 180, noResp = ch.properties.writeWithoutResponse;
  for (let i = 0; i < bytes.length; i += size) { const part = bytes.slice(i, i + size); noResp && ch.writeValueWithoutResponse ? await ch.writeValueWithoutResponse(part) : await ch.writeValue(part); await sleep(noResp ? 12 : 2); }
}
async function sendBytes(s, bytes) {
  if (s.printer.mode === "ble") {
    let ch = await connectBle(s);
    try { await writeBle(ch, bytes); }
    catch { bleChar = null; ch = await connectBle(s, { tries: 2 }); await writeBle(ch, bytes); }   // se cayó a medio envío: reconecta y repite una vez
    return;
  }
  await ensurePrinter(s);
  const port = await getSerial(s);
  const w = port.writable.getWriter(); try { await w.write(bytes); } finally { w.releaseLock(); }
}/** Impresión con el diálogo del sistema: una página del tamaño exacto de la etiqueta */
function systemPrint(s, canvas) {
  return new Promise((resolve) => {
    const f = document.createElement("iframe"); f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    const url = canvas.toDataURL("image/png"), copies = Math.max(1, s.printer.copies || 1);
    f.srcdoc = `<!doctype html><html><head><style>@page{size:${s.size.w}mm ${s.size.h}mm;margin:0}html,body{margin:0;padding:0}img{display:block;width:${s.size.w}mm;height:${s.size.h}mm;image-rendering:pixelated;page-break-after:always}</style></head><body>${Array.from({ length: copies }, () => `<img src="${url}">`).join("")}</body></html>`;
    f.onload = () => { setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } finally { setTimeout(() => { f.remove(); resolve(); }, 1500); } }, 150); };
    document.body.appendChild(f);
  });
}
/** Imprime la etiqueta de una solicitud. Devuelve { warnings } */
export async function printLabel(s, data) {
  const { canvas, warnings } = renderLabel(s, data);
  if (s.printer.mode === "system") await systemPrint(s, canvas);
  else await sendBytes(s, s.printer.lang === "escpos" ? escposBytes(s, canvas) : tsplBytes(s, canvas));
  return { warnings };
}
