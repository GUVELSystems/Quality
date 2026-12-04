/* =====================================================================
   Enlace de la ficha pública de una pieza (lo que lleva el QR de la etiqueta)
   Los datos viajan DENTRO del enlace (después de "#"), así quien escanea
   el QR ve la ficha sin iniciar sesión ni consultar la base de datos.
   Formato compacto para que el QR quede pequeño y fácil de leer:
     <url base>#1.<base64url( campos separados por "\u001f" )>
   Ojo: todo lo que se pone aquí lo puede leer cualquiera que tenga la
   etiqueta en la mano; no incluir correos ni datos sensibles.
   ===================================================================== */
export const PIECE_FIELDS = [
  ["code", "Folio de la solicitud"], ["part_number", "Número de parte"], ["part_name", "Descripción"], ["lot_number", "Lote"],
  ["quantity", "Cantidad"], ["operation_no", "Operación"], ["service_type", "Servicio de inspección"], ["shift", "Turno"],
  ["purchase_order", "Orden de compra"], ["requester_name", "Solicitante"], ["created_at", "Fecha y hora"], ["company", "Empresa"],
];
export const DEFAULT_PIECE_FIELDS = ["code", "part_number", "part_name", "lot_number", "quantity", "operation_no", "service_type", "shift", "created_at", "company"];
const SEP = "\u001f", VERSION = "1";

const b64url = (str) => { const bytes = new TextEncoder().encode(str); let bin = ""; bytes.forEach((b) => (bin += String.fromCharCode(b))); return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64url = (s) => { const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/")); return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))); };

/** Fecha corta para el QR: AAAAMMDDhhmm */
const packDate = (iso) => { if (!iso) return ""; const d = new Date(iso); const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}`; };
const unpackDate = (s) => (/^\d{12}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}` : s);

/** data: { code, part_number, … }  ·  fields: qué campos incluir (en este orden) */
export function pieceLink(baseUrl, data, fields = DEFAULT_PIECE_FIELDS) {
  const keys = PIECE_FIELDS.map(([k]) => k).filter((k) => fields.includes(k));
  const mask = PIECE_FIELDS.reduce((m, [k], i) => (keys.includes(k) ? m | (1 << i) : m), 0);
  const values = keys.map((k) => (k === "created_at" ? packDate(data[k]) : String(data[k] ?? "").trim()));
  return `${(baseUrl || "").split("#")[0]}#${VERSION}.${b64url([mask.toString(36), ...values].join(SEP))}`;
}

/** Lee el "#…" de la ficha y devuelve { campo: valor } o null si no es válido */
export function readPieceHash(hash = location.hash) {
  const m = /^#?(\d)\.([A-Za-z0-9_-]+)$/.exec(hash || "");
  if (!m || m[1] !== VERSION) return null;
  try {
    const [maskStr, ...values] = unb64url(m[2]).split(SEP), mask = parseInt(maskStr, 36), out = {};
    let i = 0;
    PIECE_FIELDS.forEach(([k], bit) => { if (mask & (1 << bit)) { const v = values[i++] ?? ""; out[k] = k === "created_at" ? unpackDate(v) : v; } });
    return out;
  } catch { return null; }
}
