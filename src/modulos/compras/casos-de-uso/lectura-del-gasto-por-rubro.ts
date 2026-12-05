import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import { armarElInforme } from "../dominio/gasto-por-rubro/armar-informe";
import type { InformeDeGasto, SalidaParaElInforme } from "../dominio/gasto-por-rubro/datos";
import { FILAS_MAXIMAS_DE_LA_EXPORTACION } from "../dominio/exportacion/limites";
import { mesesDelLibro } from "../dominio/libro-iva/armar-libro";
import type { TxDeConsultasDeCompras } from "./contrato";
import type { SalidasDelInformeDeGasto } from "./salidas-del-informe-de-gasto";

/**
 * El informe «Gasto por rubro y sucursal» de un rango de meses (Compras, GS-4). SOLO LECTURA. Todo filtra por la empresa del contexto; la consulta que lo envuelve pidió `gastos.ver` y `costos.ver` (y `compras.exportar` para el Excel).
 * Entrada inválida o más de 12 meses: `PERIODO_INVALIDO`, sin leer. Por encima del tope de filas (gastos más salidas, el mismo que el de la exportación de compras) rechaza el pedido entero (`INFORME_DEMASIADO_GRANDE`): nunca un informe truncado
 * que parece completo.
 *
 * UNA LECTURA CONSISTENTE: la consulta corre en una transacción de solo lectura con snapshot (`serializable`), así que los gastos, las salidas de Caja, sus anulaciones y las marcas se leen del MISMO instante. Una marca o una anulación que entra
 * a mitad no puede dejar una salida sumando y a la vez en «salidas con factura», ni en ninguno de los dos lugares: cada salida se decide una sola vez con lo que ese instante dice. Alcance: cada uno ve las filas de las sucursales de las suyas.
 */

export type { InformeDeGasto };

export type EntradaDelInformeDeGasto = Readonly<{
  /** Fechas civiles `AAAA-MM-DD`: el informe cubre los meses completos entre la de `desde` y la de `hasta`. */
  desde: string;
  hasta: string;
}>;

export type ErrorDelInformeDeGasto = "PERIODO_INVALIDO" | "INFORME_DEMASIADO_GRANDE";

const ultimoDiaDelMes = (mes: string): string => {
  const [anio, m] = mes.split("-").map(Number);
  // Día 0 del mes siguiente = último de este (calendario civil, sin zona ni reloj).
  const dia = new Date(Date.UTC(anio ?? 0, m ?? 0, 0)).getUTCDate();
  return `${mes}-${String(dia).padStart(2, "0")}`;
};

export async function gastoPorRubroSucursalYMesDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  salidasDeCaja: SalidasDelInformeDeGasto | undefined,
  entrada: EntradaDelInformeDeGasto,
  /** El tope de filas; solo las pruebas lo cambian. */
  filasMaximas: number = FILAS_MAXIMAS_DE_LA_EXPORTACION,
): Promise<Resultado<InformeDeGasto, ErrorDelInformeDeGasto>> {
  if (!fechaCivilDesdeTexto(entrada.desde).ok || !fechaCivilDesdeTexto(entrada.hasta).ok) {
    return err("PERIODO_INVALIDO");
  }
  const meses = mesesDelLibro(entrada.desde, entrada.hasta);
  if (!meses.ok) return err("PERIODO_INVALIDO");
  if (salidasDeCaja === undefined) {
    // Sin la lectura de Caja el informe sumaría solo Compras y parecería completo: se cierra.
    throw new Error("el informe de gasto necesita la lectura de las salidas de Caja");
  }
  const { empresaId } = contexto;
  const rango = meses.valor;
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  const gastos = await tx.gastoPorRubroDeCompras.gastosDelRango(empresaId, rango, filasMaximas + 1);
  if (gastos.length > filasMaximas) return err("INFORME_DEMASIADO_GRANDE");
  const deCaja = await salidasDeCaja.delPeriodo(tx, contexto, {
    desde: `${rango.mesDesde}-01`,
    hasta: ultimoDiaDelMes(rango.mesHasta),
    limite: filasMaximas - gastos.length + 1,
  });
  if (gastos.length + deCaja.length > filasMaximas) return err("INFORME_DEMASIADO_GRANDE");
  const cubiertas = await tx.marcasDeSalida.cubiertasPorUnGastoVivo(
    empresaId,
    deCaja.map((s) => s.id),
  );
  const salidas: SalidaParaElInforme[] = deCaja.map((s) => ({
    id: s.id,
    rubroId: s.rubroId,
    sucursalId: s.sucursalId,
    importe: s.importe,
    mes: s.fechaNegocio.slice(0, 7),
    gastoDeLaMarca: cubiertas.get(s.id) ?? null,
  }));
  const rubros = await tx.gastoPorRubroDeCompras.nombresDeRubros(empresaId, [
    ...gastos.flatMap((g) => g.renglones.flatMap((r) => (r.rubroId === null ? [] : [r.rubroId]))),
    ...salidas.flatMap((s) => (s.rubroId === null ? [] : [s.rubroId])),
  ]);
  return ok(
    armarElInforme({
      desde: entrada.desde,
      hasta: entrada.hasta,
      mesDesde: rango.mesDesde,
      mesHasta: rango.mesHasta,
      alcance,
      gastos,
      salidas,
      rubros,
    }),
  );
}
