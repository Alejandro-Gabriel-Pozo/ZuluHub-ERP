import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  esErrorDePersistencia,
  type ErrorDePersistencia,
  type Transacciones,
} from "../../../puertos/transacciones";
import { traducirErroresDelCobro } from "../../caja/publico";
import {
  idDerivado,
  REINTENTOS_AL_COBRAR,
  traducirErrorDeVentas,
  venderConPrecioFijadoEnTx,
  type DependenciasDeVentas,
  type EntradaDeCobrar,
  type ErrorDeVentas,
  type TxDeVentas,
} from "../../ventas/publico";
import { cobraElMes } from "../dominio/meses";
import type { CuotaParaCobrar } from "../persistencia/repositorio-de-abonos";
import { esId, exigirLaSucursal, prepararCaso } from "./comun";
import type { TxDeAbonos } from "./contrato";
import { DECLARACIONES_DE_COBRO } from "./declaraciones-de-cobro";
import type { ErrorDeAbonos } from "./errores";

export type TxDeCobroDeAbonos = TxDeVentas & TxDeAbonos;

export type DependenciasDeCobroDeAbonos = Readonly<{
  transacciones: Transacciones<TxDeCobroDeAbonos>;
  reglas: ReglasDeEmpresa;
  stock?: DependenciasDeVentas["stock"];
}>;

/** No lleva importe, clave ni ids de la venta: los decide o los deriva el servidor. */
export type EntradaDeCobrarCuota = Readonly<{
  cuotaId: string;
  /** Cuántos cobros anulados tenía la cuota cuando la pantalla la mostró. Un reintento repite el mismo número y no cobra de nuevo, aunque entre medio se haya anulado. */
  intento: number;
  cajaId: string;
  cobros: EntradaDeCobrar["cobros"];
}>;

export type SalidaDeCobrarCuota = Readonly<{
  ticketId: string;
  numero: number;
  total: Readonly<{ moneda: string; monto: string }>;
  yaExistia: boolean;
}>;

type R = Resultado<SalidaDeCobrarCuota, ErrorDeAbonos | ErrorDeVentas | ErrorDePersistencia>;

/** Los ids de la venta salen de la cuota y del intento: dos toques, dos cajas o un reintento caen en la MISMA venta. */
function idsDeLaVenta(cuotaId: string, intento: number) {
  const partes = [cuotaId.toLowerCase(), String(intento)] as const;
  return {
    cuentaId: idDerivado("cuota-cuenta", ...partes),
    ejemplarId: idDerivado("cuota-ejemplar", ...partes),
    lineaId: idDerivado("cuota-linea", ...partes),
    claveIdempotencia: idDerivado("cuota-cobro", ...partes),
  };
}

/** El mes quedó fuera del abono por la baja: esa cuota no se cobra (la base lo impide además, 0441). */
const seCobra = (cuota: CuotaParaCobrar): boolean =>
  cobraElMes({ desdeMes: cuota.mes, hastaMes: cuota.hastaMes }, cuota.mes);

async function cobrar(
  tx: TxDeCobroDeAbonos,
  d: DependenciasDeCobroDeAbonos,
  contexto: ContextoOperativo,
  entrada: EntradaDeCobrarCuota,
): Promise<R> {
  const { empresaId } = contexto;
  const previo = await prepararCaso(tx, contexto, d.reglas, DECLARACIONES_DE_COBRO.cobrarCuota);
  if (!previo.ok) return previo;
  const cuota = await tx.abonos.cuota(empresaId, entrada.cuotaId);
  if (cuota === null) return err("CUOTA_NO_ENCONTRADA");
  const alcance = await exigirLaSucursal(tx, contexto, cuota.sucursalId);
  if (!alcance.ok) return alcance;

  // El intento dice qué cobro se pide: uno que ya se anuló no se repite; uno que todavía no existe viene de una pantalla equivocada.
  if (entrada.intento < cuota.anulados) return err("COBRO_ANULADO");
  if (entrada.intento > cuota.anulados) return err("VERSION_DESACTUALIZADA");
  // Ya cobrada con este intento: se sigue, y ventas devuelve lo hecho. Sin cobrar, la cuota tiene que seguir siendo cobrable.
  if (cuota.ticketVigente === null && !seCobra(cuota)) return err("CUOTA_NO_SE_COBRA");
  const ids = idsDeLaVenta(cuota.id, entrada.intento);

  const venta = await venderConPrecioFijadoEnTx(
    tx,
    contexto,
    previo.valor.persona,
    {
      ...ids,
      sucursalId: cuota.sucursalId,
      productoId: cuota.productoId,
      importe: cuota.importe,
      cobro: { cajaId: entrada.cajaId, cobros: entrada.cobros },
    },
    d.stock,
  );
  if (!venta.ok) {
    // Otra caja ya la cobró (mismo intento, otro pedido de cobro).
    return cuota.ticketVigente === null ? venta : err("CUOTA_YA_COBRADA");
  }
  if (!venta.valor.yaExistia) {
    await tx.abonos.insertarCobro(empresaId, {
      cuotaId: cuota.id,
      ticketId: venta.valor.ticketId,
      persona: previo.valor.persona,
      ahora: contexto.ahora,
    });
    await tx.auditoria.registrar({
      empresaId,
      actorPersonaId: previo.valor.persona,
      accion: "CUOTA_COBRADA",
      entidad: "cuota_de_abono",
      entidadId: cuota.id,
      antes: { cobrada: false },
      despues: {
        cobrada: true,
        ticketId: venta.valor.ticketId,
        importe: cuota.importe,
        moneda: "ARS",
      },
    });
  }
  return ok({
    ticketId: venta.valor.ticketId,
    numero: venta.valor.numero,
    total: venta.valor.total,
    yaExistia: venta.valor.yaExistia,
  });
}

/**
 * Cobrar una cuota en la caja (guard `abonos.ver` Y los cuatro permisos de la venta, con `tickets.cobrar`; la sucursal en el alcance), en UNA transacción: la venta del plan al importe congelado de la cuota, el cobro en
 * caja, el stock si corresponde, el vínculo con la cuota y la auditoría; o todo o nada. Repetición (`CLAVE_DE_IDEMPOTENCIA`): la clave y los ids de la venta salen de la cuota y del intento, así que
 * repetir devuelve la venta hecha. Concurrencia: dos cajas a la vez dejan una sola venta (ids iguales) y la base admite un solo cobro vigente por cuota (0441).
 */
export function crearCobroDeAbonos(d: DependenciasDeCobroDeAbonos) {
  return {
    cobrarCuota: async (contexto: ContextoOperativo, entrada: EntradaDeCobrarCuota): Promise<R> => {
      if (!esId(entrada.cuotaId) || !esId(entrada.cajaId)) return err("IDENTIFICADOR_INVALIDO");
      if (!Number.isSafeInteger(entrada.intento) || entrada.intento < 0) {
        return err("VERSION_DESACTUALIZADA");
      }
      const resultado = await d.transacciones.ejecutar(
        { contexto, reintentos: REINTENTOS_AL_COBRAR },
        (tx) => cobrar(tx, d, contexto, entrada),
      );
      if (resultado.ok || !esErrorDePersistencia(resultado.error)) return resultado;
      // Una restricción de la base (caja o venta) sale con su código de negocio.
      const error = traducirErroresDelCobro(err(resultado.error));
      return traducirErrorDeVentas<SalidaDeCobrarCuota>(error, d.stock) as R;
    },
  };
}

export type CobroDeAbonos = ReturnType<typeof crearCobroDeAbonos>;
