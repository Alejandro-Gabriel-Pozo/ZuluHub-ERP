import type { ContextoOperativo } from "../../../contexto/contexto";
import { cuentaPorId, type MesaDeLaCuenta } from "../../ventas/publico";
import { ANCLA_DE_MESA } from "../casos-de-uso/cuenta-de-mesa";
import type { TxDeConsultasDeSalon } from "./contrato";

/**
 * La mesa de una cuenta, para avisar antes de anular su ticket: anularlo no la reabre ni deja volver a cobrar desde ella. Lectura DENTRO de la transacción de quien pregunta, que ya autorizó y
 * comprobó la sucursal del ticket. No mira la perilla `salon`: lo ya cobrado en una mesa se avisa aunque el plan cambie.
 */
export async function mesaDeLaCuentaEnTx(
  tx: Pick<TxDeConsultasDeSalon, "cuentas" | "unionesYDivisiones">,
  contexto: ContextoOperativo,
  cuentaId: string,
): Promise<MesaDeLaCuenta> {
  const { empresaId } = contexto;
  const cuenta = await cuentaPorId(tx, empresaId, cuentaId);
  if (cuenta === null) return null;
  const parte = await tx.unionesYDivisiones.divisionPorHija(empresaId, cuenta.id);
  const forma = parte !== null ? "PARTE" : cuenta.ancla?.tipo === ANCLA_DE_MESA ? "ENTERA" : null;
  if (forma === null) return null;
  const lineas = await tx.cuentas.lineasDeCuenta(empresaId, cuenta.id);
  const compartidos = await tx.cuentas.partesCompartidas(
    empresaId,
    lineas.filter((l) => l.estado === "VIGENTE").map((l) => l.id),
  );
  return { forma, conPlatoCompartido: compartidos.size > 0 };
}
