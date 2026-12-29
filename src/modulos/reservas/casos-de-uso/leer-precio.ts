import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { motivoDePrecioDesdeTexto } from "../../../primitivas/texto/motivo-de-precio";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import { importePactadoDeLaEstadia } from "../dominio/estadias";
import { esCero, leerLoVisto, type TotalDeUnaNoche } from "../dominio/precio-pactado";
import { ES_UUID } from "./comun";
import type { ErrorDeReservas } from "./errores";

/** Lo que entra al pactar un precio, validado una sola vez: la forma, los importes, las fechas y los motivos. No toca la base. */

/** Lo que manda la pantalla para pactar: una tarifa (el importe lo calcula el servidor) o un producto y un total escrito a mano. */
export type PrecioPedido = Readonly<{
  /** La clave de idempotencia de la operación (una por formulario abierto). */
  id: string;
  tarifaId?: string | undefined;
  productoId?: string | undefined;
  /** Texto decimal en pesos, para TODAS las noches sin precio. */
  total?: string | undefined;
  motivoDeCortesia?: string | null | undefined;
  /** Solo para la cortesía (total cero): la única noche sin precio que se regala (`AAAA-MM-DD`). Sin `productoId`, el concepto lo elige el servidor. */
  noche?: string | undefined;
  /** El porqué; obligatorio solo al poner precio después de la salida (DEC-RES-124). */
  motivo?: string | null | undefined;
  /** Lo que la persona vio, noche por noche, antes de guardar (tarifa o total a mano). Si ya no es lo que quedaría, no se pacta (`VERSION_DESACTUALIZADA`). No cambia la huella: es una condición, no el pedido. */
  visto?: readonly TotalDeUnaNoche[] | undefined;
}>;

export type PrecioLeido =
  | Readonly<{
      id: string;
      modo: "TARIFA";
      tarifaId: string;
      motivo: string | null;
      visto: readonly TotalDeUnaNoche[] | null;
    }>
  | Readonly<{
      id: string;
      modo: "MANUAL";
      /** `null`: lo elige el servidor (`productoDeLaCortesia`, el concepto de alojamiento). */
      productoId: string | null;
      total: string;
      motivoDeCortesia: string | null;
      noche: string | null;
      motivo: string | null;
      visto: readonly TotalDeUnaNoche[] | null;
    }>;

/** Los motivos se validan una sola vez, al leer: sin espacios de más y de 1 a 200 caracteres. */
export function leerElMotivo(valor: unknown): Resultado<string, "MOTIVO_INVALIDO"> {
  if (typeof valor !== "string") return err("MOTIVO_INVALIDO");
  const motivo = motivoDePrecioDesdeTexto(valor);
  return motivo.ok ? ok(motivo.valor) : err("MOTIVO_INVALIDO");
}

/** El motivo de cortesía es opcional: sin dato es `null`. */
export function leerLaCortesia(valor: unknown): Resultado<string | null, "MOTIVO_INVALIDO"> {
  return valor === undefined || valor === null ? ok(null) : leerElMotivo(valor);
}

export function leerElPrecio(pedido: PrecioPedido): Resultado<PrecioLeido, ErrorDeReservas> {
  const { id, tarifaId, productoId, total, noche } = pedido;
  if (typeof id !== "string" || !ES_UUID.test(id)) return err("IDENTIFICADOR_INVALIDO");
  const manual = productoId !== undefined || total !== undefined || noche !== undefined;
  const visto = pedido.visto === undefined ? ok(null) : leerLoVisto(pedido.visto);
  const porQue = leerLaCortesia(pedido.motivo);
  if (!porQue.ok) return porQue;
  if (tarifaId !== undefined) {
    if (manual || (pedido.motivoDeCortesia ?? null) !== null) return err("PRECIO_DOBLE");
    if (typeof tarifaId !== "string" || !ES_UUID.test(tarifaId))
      return err("IDENTIFICADOR_INVALIDO");
    if (!visto.ok) return visto;
    return ok({
      id: id.toLowerCase(),
      modo: "TARIFA",
      tarifaId: tarifaId.toLowerCase(),
      motivo: porQue.valor,
      visto: visto.valor,
    });
  }
  // Elegir una noche es solo para la cortesía: ahí no hay reparto que mirar.
  if (pedido.visto !== undefined && noche !== undefined) return err("PRECIO_DOBLE");
  if (noche !== undefined && (typeof noche !== "string" || !fechaCivilDesdeTexto(noche).ok)) {
    return err("FECHA_INVALIDA");
  }
  if (productoId !== undefined && (typeof productoId !== "string" || !ES_UUID.test(productoId))) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  const canonico = importePactadoDeLaEstadia(total);
  if (!canonico.ok || canonico.valor === null) return err("IMPORTE_INVALIDO");
  const cortesia = leerLaCortesia(pedido.motivoDeCortesia);
  if (!cortesia.ok) return cortesia;
  if (!visto.ok) return visto;
  // Elegir una noche es solo para regalarla.
  if (noche !== undefined && !esCero(canonico.valor)) return err("IMPORTE_INVALIDO");
  return ok({
    id: id.toLowerCase(),
    modo: "MANUAL",
    productoId: productoId?.toLowerCase() ?? null,
    total: canonico.valor,
    motivoDeCortesia: cortesia.valor,
    noche: noche ?? null,
    motivo: porQue.valor,
    visto: visto.valor,
  });
}
