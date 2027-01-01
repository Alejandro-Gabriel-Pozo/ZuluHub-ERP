import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { centavosDeUnImporte, importeATextoDeCentavos } from "../dominio/desglose";
import type { VinculoDeCobro } from "../persistencia/repositorio-de-vinculos";
import type { TxDeVentaSinEmision } from "./contrato";
import type { ErrorDeVentaSinEmision } from "./errores";

export const MAXIMO_DE_COBROS_POR_COMPROBANTE = 50;

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Un cobro de caja (el de un ticket o el de un ingreso de dinero) y cuánto de él cubre el comprobante: texto decimal en pesos, hasta dos decimales. */
export type CobroAVincular = Readonly<{ cobroId: string; importeCubierto: string }>;

/**
 * Valida los cobros de un pedido sin tocar la base: de 1 a 50, sin repetir, con un identificador y un importe cubierto válidos (mayor que cero, dos decimales). Los devuelve con el importe en su forma canónica y
 * ordenados por identificador: dos pedidos que se pisan toman los cobros en el MISMO orden y no se traban entre sí.
 */
export function validarCobros(
  cobros: readonly CobroAVincular[],
): Resultado<readonly CobroAVincular[], ErrorDeVentaSinEmision> {
  if (cobros.length < 1 || cobros.length > MAXIMO_DE_COBROS_POR_COMPROBANTE)
    return err("COBROS_INVALIDOS");
  const vistos = new Set<string>();
  const validos: CobroAVincular[] = [];
  for (const cobro of cobros) {
    if (!ES_UUID.test(cobro.cobroId)) return err("IDENTIFICADOR_INVALIDO");
    const id = cobro.cobroId.toLowerCase();
    if (vistos.has(id)) return err("COBROS_INVALIDOS");
    vistos.add(id);
    const centavos = centavosDeUnImporte(cobro.importeCubierto);
    if (centavos === null) return err("IMPORTE_CUBIERTO_INVALIDO");
    validos.push({ cobroId: id, importeCubierto: importeATextoDeCentavos(centavos) });
  }
  return ok(validos.sort((a, b) => (a.cobroId < b.cobroId ? -1 : a.cobroId > b.cobroId ? 1 : 0)));
}

export type ResultadoDeVincular = Readonly<{
  /** Todos los vínculos vigentes del comprobante después de vincular. */
  vinculos: readonly VinculoDeCobro[];
  /** Los cobros que entraron en esta llamada (los que ya estaban vinculados a este comprobante con el mismo importe no cuentan). */
  nuevos: readonly string[];
}>;

/**
 * Vincula los cobros (ya validados) a un comprobante REGISTRADO, en la transacción del llamador. A una NOTA DE CRÉDITO no se le vincula nada (`COBRO_EN_NOTA_DE_CREDITO`): es la única puerta a un vínculo, así que vale para cargar, completar, corregir y vincular. Cada vínculo es `INSERT ... ON CONFLICT DO NOTHING` sobre la única del cobro vigente: si otro pedido lo tomó a la
 * vez, quien pierde mira qué hay: el mismo cobro en este comprobante con el mismo importe es una repetición (no escribe de nuevo); cualquier otra cosa es `COBRO_YA_VINCULADO`. Lo que la base valida (misma sucursal,
 * cobro sin anular, importe no mayor que el del cobro) sale como error de persistencia que el caso de uso traduce.
 */
export async function vincularEnLaTransaccion(
  tx: TxDeVentaSinEmision,
  contexto: ContextoOperativo,
  empresaId: EmpresaId,
  persona: PersonaId,
  comprobante: Readonly<{ id: string; clase: string }>,
  cobros: readonly CobroAVincular[],
): Promise<Resultado<ResultadoDeVincular, ErrorDeVentaSinEmision | ErrorDePersistencia>> {
  if (comprobante.clase === "NOTA_DE_CREDITO") return err("COBRO_EN_NOTA_DE_CREDITO");
  const comprobanteId = comprobante.id;
  const nuevos: string[] = [];
  // Ticket y ficha del cliente antes de escribir (el orden de facturar): después, la deuda.
  const ventas = await tx.deudaDeLasVentas.tomar(
    contexto,
    cobros.map((c) => c.cobroId),
  );
  for (const cobro of cobros) {
    const creado = await tx.vinculosDeCobros.insertar(empresaId, {
      comprobanteId,
      cobroId: cobro.cobroId,
      importeCubierto: cobro.importeCubierto,
      vinculadoPor: persona,
    });
    if (creado !== undefined) {
      nuevos.push(cobro.cobroId);
      continue;
    }
    const vigente = await tx.vinculosDeCobros.vigenteDelCobro(empresaId, cobro.cobroId);
    const repeticion =
      vigente !== null &&
      vigente.comprobanteId === comprobanteId &&
      vigente.importeCubierto === cobro.importeCubierto;
    if (!repeticion) return err("COBRO_YA_VINCULADO");
  }
  if (nuevos.length > 0) await tx.deudaDeLasVentas.reabrir(contexto, ventas);
  return ok({
    vinculos: await tx.vinculosDeCobros.vigentesDelComprobante(empresaId, comprobanteId),
    nuevos,
  });
}

/** Los errores de la base que el vínculo traduce a errores de negocio (los admiten todos los casos de uso que vinculan). */
export const ERRORES_DE_VINCULO = [
  "COBRO_NO_ENCONTRADO",
  "COBRO_DE_OTRA_SUCURSAL",
  "COBRO_ANULADO",
  "COBRO_DE_CUENTA_CORRIENTE",
  "COBRO_DEVUELTO",
  "COBRO_DE_VENTA_FACTURADA",
  "COBRO_EXCEDE_EL_TOTAL",
  "COBRO_EXCEDIDO",
  "COMPROBANTE_NO_VIGENTE",
  "COMPROBANTE_EN_CUENTA_CORRIENTE",
  "COMPROBANTE_QUEDARIA_SIN_COBROS",
] as const satisfies readonly ErrorDeVentaSinEmision[];
