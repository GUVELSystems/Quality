/* =====================================================================
   Módulos ("portales dentro del portal") y reglas de separación de datos
   · auditorias → LPA, Producto, Proceso, Sistema
   · internas   → solo auditorías de tipo Interna
   · issues     → notificaciones de calidad de clientes
   Los hallazgos llevan la columna `module` y las acciones heredan la de su hallazgo.
   ===================================================================== */
import * as db from "./db.js";
import { overdueKind } from "./workflow.js";

export const WS_LABEL = {
  dashboard: "Dashboard", auditorias: "Auditorías", internas: "Auditorías Internas", issues: "Findings",
  riesgos: "Riesgos", oportunidades: "Oportunidades", config: "Configuración", calidad: "Dashboard", inspecciones: "Inspecciones",
};
export const WS_ICON = { dashboard: "dashboard", auditorias: "audit", internas: "internal", issues: "finding", riesgos: "risk", oportunidades: "opportunity", config: "tag", soporte: "lock", calidad: "dashboard", inspecciones: "inspection" };
/** Las tres secciones del menú principal */
export const MENU_SECTIONS = [
  ["Quality Assurance", ["dashboard", "auditorias", "internas", "issues", "riesgos", "oportunidades", "soporte"]],
  ["Quality Control", ["calidad", "inspecciones"]],
];
export const AUDIT_TYPES_BY_WS = { auditorias: ["LPA", "Producto", "Proceso", "Sistema"], internas: ["Interna"] };
export const isAuditWs = (ws) => ws in AUDIT_TYPES_BY_WS;
export const typesOf = (ws) => AUDIT_TYPES_BY_WS[ws] || [];

export const planWs = (plan) => (plan?.audit_type === "Interna" ? "internas" : "auditorias");
export const auditWs = (audit) => planWs(db.get("audit_plans", audit?.plan_id));
export const findingWs = (f) => f?.module || "auditorias";

export const plansOf = (ws) => db.rows("audit_plans").filter((p) => typesOf(ws).includes(p.audit_type));
export const auditsOf = (ws) => { const ids = new Set(plansOf(ws).map((p) => p.id)); return db.rows("audits").filter((a) => ids.has(a.plan_id)); };
export const findingsOf = (ws) => db.rows("findings").filter((f) => findingWs(f) === ws);
/** Acciones vencidas = hallazgos cuyo plazo de cierre de acciones ya pasó; verificaciones vencidas = plazo de verificación */
export const lateActionsOf = (ws) => findingsOf(ws).filter((f) => overdueKind(f) === "cierre");
export const lateVerifyOf = (ws) => findingsOf(ws).filter((f) => overdueKind(f) === "verificacion");
export const formsOf = (ws) => db.rows("forms").filter((f) => typesOf(ws).includes(f.audit_type));


/** Tipo de la auditoría que originó un hallazgo (null si no viene de una auditoría) */
export const findingAuditType = (f) => { const a = db.get("audits", f?.audit_id); return a ? db.get("audit_plans", a.plan_id)?.audit_type || null : null; };
/** Datos de identificación de una auditoría: el producto (parte, descripción, línea, cliente) viene de su
 *  FORMATO; el proceso de la auditoría (process_id o, en internas, process_area_id); el turno, de la visita. */
export function auditInfo(a) {
  const form = db.get("forms", a?.form_id), proc = a?.process_id ? db.get("processes", a.process_id) : null;
  const area = a?.process_area_id ? db.get("areas", a.process_area_id) : null, client = form?.client_id ? db.get("clients", form.client_id) : null;
  return { form, proc, area, client, part_number: form?.part_number || "", product_name: form?.product_name || "", line: form?.line || "", shift: a?.shift || "" };
}
export const SHIFTS = ["1", "2", "3"];
export const TYPE_ICON = { LPA: "layers", Producto: "box", Proceso: "gear", Sistema: "monitor", Interna: "internal" };
