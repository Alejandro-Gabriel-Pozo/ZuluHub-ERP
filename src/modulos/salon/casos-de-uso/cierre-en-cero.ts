import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import { importeDesdeJson } from "../../../primitivas/dinero/importe";
import { precioUnitarioDesdeTexto } from "../../../primitivas/dinero/precio-unitario";
import { lineasDeCuenta } from "../../ventas/publico";
import { MOTIVO_TRASLADADA } from "./cuenta-de-mesa";
import type { DependenciasDeSalon, TxDeSalon } from "./contrato";

/**
 * ¿Se le sacó algo con precio a lo que el cliente ya vio? Mira la cuenta y también las cuentas de las que viene (la madre de una división, el origen de una unión), cada una contra la primera vez que
 * ELLA se vio: dividir o unir no borra lo anulado. Lo que dividir y unir anulan para trasladar no cuenta.
 */
async function seSacoConImporte(
  tx: TxDeSalon,
  empresaId: EmpresaId,
  cuentaId: string,
): Promise<boolean> {
  const porMirar = [cuentaId];
  const miradas = new Set<string>();
  for (let id = porMirar.pop(); id !== undefined; id = porMirar.pop()) {
    if (miradas.has(id)) continue;
    miradas.add(id);
    const vista = await tx.cuentasMostradas.primeraVez(empresaId, id);
    if (vista !== null) {
      const sacada = (await lineasDeCuenta(tx, empresaId, id)).some(
        (l) =>
          l.anuladaEn !== null &&
          l.anuladaEn >= vista &&
          l.motivoDeAnulacion !== MOTIVO_TRASLADADA &&
          precioUnitarioDesdeTexto(l.precioUnitario).unidades > 0n,
      );
      if (sacada) return true;
    }
    const division = await tx.unionesYDivisiones.divisionPorHija(empresaId, id);
    if (division !== null) porMirar.push(division.division.cuentaMadreId);
    const uniones = await tx.unionesYDivisiones.unionesDeDestino(empresaId, id);
    porMirar.push(...uniones.map((u) => u.cuentaOrigenId));
  }
  return false;
}

/**
 * Cerrar en $ 0 una cuenta que el cliente ya vio con importe (se le sacó algo después de mostrarla) pide quien pueda cambiar precios (gerente y administrador de fábrica, delegable): dueño,
 * «si la cuenta ya se le mostró al cliente con importe […] pide autorización» (A-113 p. 33). SUPUESTO de quién autoriza (DEC-VEN-193), hasta que exista la autorización del 25/12 (DEC-AUD-009).
 */
export async function autorizarElCierreEnCero(
  tx: TxDeSalon,
  dependencias: DependenciasDeSalon,
  contexto: ContextoOperativo,
  entrada: Readonly<{ cuentaId: string; totalEsperado: Parameters<typeof importeDesdeJson>[0] }>,
) {
  if (importeDesdeJson(entrada.totalEsperado).unidades !== 0n) return ok(null);
  if (!(await seSacoConImporte(tx, contexto.empresaId, entrada.cuentaId))) return ok(null);
  const permiso = await exigirAccion(dependencias.reglas, "productos.cambiar_precio", () =>
    tx.autorizacion.delActor(contexto),
  );
  return permiso.ok ? ok(null) : err("CUENTA_MOSTRADA_CON_IMPORTE" as const);
}
