import type { ImporteJson } from "../../../primitivas/dinero/importe";
import type { cajaParaVentas } from "../../caja/publico";

/** Lo que se devolvió al anular un ticket cobrado (lo calculó el servidor): `devolucionId: null` si no quedaba nada por devolver (ya se había devuelto todo por «Devolver»). */
export type DevolucionDeLaAnulacion = Extract<
  Awaited<ReturnType<typeof cajaParaVentas.devolverElRestoEnTx>>,
  { ok: true }
>["valor"];

const FORMA_DE_IMPORTE = (v: unknown): v is ImporteJson =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as ImporteJson).moneda === "string" &&
  typeof (v as ImporteJson).monto === "string";

/** La devolución que quedó guardada en la corrección (la escribió esta misma función); una forma que no es la esperada se lee como «sin devolución». */
export function devolucionGuardada(
  resultado: Readonly<Record<string, unknown>>,
): DevolucionDeLaAnulacion | null {
  const d = resultado["devolucion"];
  if (typeof d !== "object" || d === null) return null;
  const { devolucionId, total, lineas } = d as Record<string, unknown>;
  if ((typeof devolucionId !== "string" && devolucionId !== null) || !FORMA_DE_IMPORTE(total)) {
    return null;
  }
  if (!Array.isArray(lineas)) return null;
  return { devolucionId, total, lineas: lineas as DevolucionDeLaAnulacion["lineas"] };
}
