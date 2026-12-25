import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { err, type Resultado } from "../../../primitivas/resultado/resultado";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  claseDeComprobante,
  letraDeComprobante,
  type InstantaneaDeEmisor,
  type TipoDeComprobante,
} from "./comprobante-emitido";
import {
  armarContenido,
  LIMITES_DE_COMPROBANTE,
  type Ambiente,
  type ComprobanteNuevo,
  type Concepto,
  type ContextoDeEmision,
  type EntradaDeComprobante,
  type ErrorDeComprobanteNuevo,
  type PeriodoDeServicio,
} from "./comprobante-nuevo";
import type { EstadoDeComprobanteArca } from "./estados-de-comprobante";
import type { EmisorId } from "./identificadores";
import type { Receptor } from "./receptor";

/**
 * Nota de crédito y nota de débito asociadas a un comprobante (spec H7 facturación §B.3.5).
 *
 * - El asociado debe estar `AUTORIZADO`, ser de la misma empresa, del MISMO EMISOR y del mismo
 *   ambiente, y de clase factura o nota de débito (ASUMIDO: una nota de crédito puede cancelar una
 *   de débito).
 * - La letra es la del asociado (no se recalcula: el emisor pudo cambiar de condición después de
 *   facturar) y el receptor es una COPIA del del asociado (una nota a otro receptor no corrige la
 *   factura).
 * - El motivo de una nota de crédito es obligatorio, sin contar los espacios de los bordes, y de hasta
 *   `LIMITES_DE_COMPROBANTE.motivo` caracteres; el de una nota de débito es opcional (mismo código de error:
 *   `MOTIVO_INVALIDO`, como en los demás motivos del módulo).
 * - La nota de CRÉDITO toma el concepto y el período de servicio del asociado y no mira los que lleguen: anula lo que ese comprobante facturó. El vencimiento de pago es el mayor entre el del asociado y el día
 *   de la nota, porque ARCA rechaza uno anterior a la fecha del comprobante (WSFE v4.8, error 10036). SUPUESTO (DEC-FIS-053), a confirmar. La de débito usa los suyos (puede cobrar otra cosa).
 * - Los renglones los da quien emite; fiscal no decide si la nota es total o parcial. El importe
 *   siempre es positivo: la clase da el sentido. Una nota mayor que su asociado se permite (ARCA la
 *   aprueba con la observación 10237, que se muestra): es un control (ADR-008), no una regla.
 * - A ARCA se le informa el asociado (`CbtesAsoc`, error 10197).
 */

type BaseDelComprobanteAAsociar = Readonly<{
  empresaId: EmpresaId;
  emisorId: EmisorId;
  ambiente: Ambiente;
  tipo: TipoDeComprobante;
  /** El punto de venta y el CUIT salen de la instantánea del emisor, tal como se emitió. */
  emisor: Pick<InstantaneaDeEmisor, "cuit" | "puntoDeVentaNumero">;
  receptor: Receptor;
  /** Los que hereda la nota de crédito. */
  concepto: Concepto;
  servicio: PeriodoDeServicio | null;
}>;

/** Lo que se lee del comprobante a asociar. Solo uno `AUTORIZADO` tiene número y fecha. */
export type ComprobanteAAsociar =
  | (BaseDelComprobanteAAsociar &
      Readonly<{
        estado: Exclude<EstadoDeComprobanteArca, "AUTORIZADO">;
      }>)
  | (BaseDelComprobanteAAsociar &
      Readonly<{ estado: "AUTORIZADO"; numero: bigint; fechaEmision: FechaCivil }>);

export type EntradaDeNota = Readonly<{
  clase: "NOTA_CREDITO" | "NOTA_DEBITO";
  /** Por qué se emite: obligatorio en la nota de crédito (D-17), opcional en la de débito. */
  motivo: string | null;
}> &
  Omit<EntradaDeComprobante, "receptor">;

export type ErrorDeNota =
  | ErrorDeComprobanteNuevo
  | Readonly<{ codigo: "ASOCIADO_NO_AUTORIZADO" }>
  | Readonly<{ codigo: "ASOCIADO_DE_OTRA_EMPRESA" }>
  | Readonly<{ codigo: "ASOCIADO_DE_OTRO_EMISOR" }>
  | Readonly<{ codigo: "ASOCIADO_DE_OTRO_AMBIENTE" }>
  | Readonly<{ codigo: "ASOCIADO_NO_ASOCIABLE" }>
  | Readonly<{ codigo: "MOTIVO_INVALIDO" }>;

/**
 * Arma la nota. Devuelve el PRIMER error, en este orden: empresa, estado, emisor, ambiente y clase
 * del asociado; motivo; y después los de renglones, modo de precio, fechas y total.
 */
export function armarNotaAsociada(
  asociado: ComprobanteAAsociar,
  entrada: EntradaDeNota,
  contexto: ContextoDeEmision,
): Resultado<ComprobanteNuevo, ErrorDeNota> {
  if (asociado.empresaId !== contexto.empresaId) return err({ codigo: "ASOCIADO_DE_OTRA_EMPRESA" });
  if (asociado.estado !== "AUTORIZADO") return err({ codigo: "ASOCIADO_NO_AUTORIZADO" });
  if (asociado.emisorId !== contexto.emisorId) return err({ codigo: "ASOCIADO_DE_OTRO_EMISOR" });
  if (asociado.ambiente !== contexto.ambiente) return err({ codigo: "ASOCIADO_DE_OTRO_AMBIENTE" });
  if (claseDeComprobante(asociado.tipo) === "NOTA_CREDITO") {
    return err({ codigo: "ASOCIADO_NO_ASOCIABLE" });
  }
  const motivo = entrada.motivo?.trim() ?? "";
  if (motivo.length > LIMITES_DE_COMPROBANTE.motivo) return err({ codigo: "MOTIVO_INVALIDO" });
  // D-17: anular sin decir por qué no se puede, ni por otra vía que la pantalla; la nota de débito sí puede ir sin motivo.
  if (entrada.clase === "NOTA_CREDITO" && motivo === "") return err({ codigo: "MOTIVO_INVALIDO" });
  return armarContenido({
    contexto,
    clase: entrada.clase,
    letra: letraDeComprobante(asociado.tipo),
    receptor: asociado.receptor,
    asociado: {
      tipo: asociado.tipo,
      puntoDeVenta: asociado.emisor.puntoDeVentaNumero,
      numero: asociado.numero,
      cuit: asociado.emisor.cuit,
      fecha: asociado.fechaEmision,
    },
    motivo: motivo === "" ? null : motivo,
    entrada: entrada.clase === "NOTA_CREDITO" ? heredando(entrada, asociado, contexto) : entrada,
  });
}

/** La entrada de una nota de crédito con el concepto y el período del comprobante que anula. */
function heredando(
  entrada: EntradaDeNota,
  asociado: ComprobanteAAsociar,
  contexto: ContextoDeEmision,
): EntradaDeNota {
  const { concepto, servicio } = asociado;
  if (servicio === null) return { ...entrada, concepto, servicio };
  // Las fechas son `YYYY-MM-DD`: el orden del texto es el orden del calendario.
  const vencimientoDePago =
    servicio.vencimientoDePago < contexto.hoy ? contexto.hoy : servicio.vencimientoDePago;
  return { ...entrada, concepto, servicio: { ...servicio, vencimientoDePago } };
}
