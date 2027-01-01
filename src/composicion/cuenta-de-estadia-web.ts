import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { diaCivilEnArgentina } from "../primitivas/tiempo/instante-en-argentina";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { aRespuestaDeExcepcion, errDelRechazo } from "./a-respuesta";
import { identificador, leer } from "./entradas-de-facturacion-lectura";
import {
  accionDeReservas,
  respuestaGenericaDeReservas,
  traducirErrorDeReservas,
} from "./errores-de-reservas";
import { parte } from "./calendario-web";
import type { HabitacionDeLaReserva } from "./reserva-web";
import { conError, type DependenciasDeReservasWeb } from "./reservas-web-listas";
import { esEstadiaDeLaSucursal, siEsDeLaSucursal } from "./reservas-web-pertenencia";
import type { Web } from "./web";

/**
 * La pantalla «Cuenta de la estadía»: los cargos, el saldo y las noches sin pasar, con UNA acción (pasarlas a la cuenta). Vive acá para probarse con la base real sin levantar Next. No agrega reglas: lee
 * con `cuentaDeLaEstadia` (`folios.ver`) y escribe con `pasarNochesALaCuenta` (`estadias.liquidar`, y `folios.abrir` si no hay cuenta). La sucursal la pone el servidor. Lo que la tarifa trae incluido
 * (en cero) no se muestra, pero sus renglones se pasan junto con los demás. Repetir el pase (doble clic, reintento) usa la misma clave y no duplica; dos personas a la vez: la segunda ve que los datos
 * cambiaron.
 */

const INCLUIDAS: ReadonlySet<string | null> = new Set(["INCLUIDO", "MENOR_INCLUIDO"]);

export type DependenciasDeCuentaDeEstadiaWeb = DependenciasDeReservasWeb &
  Readonly<{
    consultasDeVentas: () => Pick<ReturnType<Web["consultasDeVentas"]>, "fichaDelTicketDelDia">;
  }>;

export type CuentaDeEstadiaParaLaPantalla = Readonly<{
  estadiaId: string;
  habitacion: string;
  titular: string;
  entrada: string;
  salida: string;
  parteId: string | null;
  delCliente: "SIN_CLIENTE" | "SIN_DOCUMENTO" | null;
  /** `false` mientras no se registró la entrada: ninguna noche se puede pasar. */
  entro: boolean;
  /** Las noches sin precio cargado: no están en el saldo. */
  nochesSinPrecio: readonly string[];
  /** La ficha deja poner precio: confirmada, en la casa o finalizada (DEC-RES-124). */
  admitePrecio: boolean;
  /** Con qué se puede poner precio; `null` si no falta ninguna, está cerrada o no se pudo leer. */
  opcionesDePrecio: NonNullable<HabitacionDeLaReserva["precio"]>["opciones"];
  /** `false` si todavía no se abrió. */
  abierta: boolean;
  saldo: string;
  /** Los cobros de seña, en orden: el día de Argentina (`aaaa-mm-dd`) y el importe (texto decimal). */
  cobros: readonly Readonly<{
    id: string;
    fecha: string;
    importe: string;
    anulado: boolean;
    sePuedeAnular: boolean;
    sePuedeDevolver: boolean;
    /** Lo devuelto hasta ahora (texto decimal); `"0.00"` si nada. */
    devuelto: string;
    resoluciones: readonly Readonly<{
      id: string;
      tipo: "RETENCION" | "A_FAVOR";
      importe: string;
    }>[];
    porResolver: Readonly<{
      propuesto: string;
      destino: "RETENCION" | "A_FAVOR";
      libre: string;
      retener: boolean;
      aFavor: boolean;
    }> | null;
  }>[];
  cargos: readonly Readonly<{
    id: string;
    fecha: string;
    /** El nombre del producto de una noche; `null` en un consumo. */
    concepto: string | null;
    /** El número del ticket de un consumo; `null` en una noche o si no se puede leer. */
    ticket: number | null;
    /** El id, para abrir su ficha; `null` si no hay número. */
    ticketId: string | null;
    esConsumo: boolean;
    importe: string;
    /** El cargo que se anuló y su inverso. */
    anulado: boolean;
  }>[];
  noches: readonly Readonly<{
    renglonId: string;
    noche: string;
    concepto: string;
    importe: string;
    /** `null` si hoy se puede pasar; si no, desde qué día. */
    desde: string | null;
  }>[];
  /** Lo que se manda al pasar: las noches que hoy se pueden, con lo que la tarifa trae incluido. */
  paraPasar: readonly string[];
}>;

/** La cuenta de una estadía de la sucursal de trabajo. Es una LECTURA. */
export async function verLaCuentaDeLaEstadia(
  d: DependenciasDeCuentaDeEstadiaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  estadiaId: string,
): Promise<Respuesta<CuentaDeEstadiaParaLaPantalla>> {
  if (sucursalId === "") return respuestaGenericaDeReservas();
  try {
    const suya = await esEstadiaDeLaSucursal(d, contexto, sucursalId, estadiaId);
    if (!suya.ok) return conError(suya.error, d);
    if (!suya.valor) return respuestaGenericaDeReservas();
    const leida = await d.consultas().cuentaDeLaEstadia(contexto, { estadiaId });
    if (!leida.ok) return conError(leida.error, d);
    const c = leida.valor;
    const admitePrecio = c.estadia.estado !== "CANCELADA" && c.estadia.estado !== "NO_SHOW";
    const nombres = new Map(c.productos.map((p) => [p.id, p.nombre]));
    const numeros = new Map<string, number>();
    // El número del ticket lo lee Ventas, con su permiso: sin él el consumo figura sin número.
    for (const id of new Set(c.cargos.flatMap((x) => (x.ticketId === null ? [] : [x.ticketId])))) {
      const ficha = await d.consultasDeVentas().fichaDelTicketDelDia(contexto, { ticketId: id });
      if (ficha.ok) numeros.set(id, ficha.valor.numero);
      else errDelRechazo(d.respuesta, "reservas", ficha.error, traducirErrorDeReservas);
    }
    return {
      ok: true,
      dato: {
        estadiaId,
        habitacion: c.estadia.habitacion,
        titular: c.estadia.titular,
        entrada: c.estadia.entrada,
        salida: c.estadia.salida,
        parteId: c.estadia.parteId,
        delCliente: c.delCliente,
        entro: c.estadia.estado === "EN_CASA" || c.estadia.estado === "FINALIZADA",
        nochesSinPrecio: c.nochesSinPrecio,
        admitePrecio,
        opcionesDePrecio:
          admitePrecio && c.nochesSinPrecio.length > 0
            ? await parte(d, () => d.consultas().opcionesDePrecio(contexto, { estadiaId }))
            : null,
        abierta: c.cuenta !== null,
        saldo: c.saldo,
        cobros: c.cobros.map((x) => ({
          id: x.cobroId,
          anulado: x.anulado,
          sePuedeAnular: x.sePuedeAnular,
          sePuedeDevolver: x.sePuedeDevolver,
          devuelto: x.devuelto.monto,
          resoluciones: x.resoluciones,
          porResolver: x.porResolver,
          fecha: diaCivilEnArgentina(x.creadoEn),
          importe: x.total.monto,
        })),
        cargos: c.cargos
          .filter((x) => !INCLUIDAS.has(x.clave))
          .map((x) => ({
            id: x.id,
            fecha: x.noche ?? x.fechaNegocio,
            concepto: x.productoId === null ? null : (nombres.get(x.productoId) ?? null),
            ticket: x.ticketId === null ? null : (numeros.get(x.ticketId) ?? null),
            // Solo con el número leído: quien no puede ver el ticket no recibe el enlace.
            ticketId: x.ticketId !== null && numeros.has(x.ticketId) ? x.ticketId : null,
            esConsumo: x.origen === "CONSUMO",
            importe: x.importe,
            anulado: x.anuladoPorId !== null || x.anulaCargoId !== null,
          })),
        noches: c.sinPasar
          .filter((r) => !INCLUIDAS.has(r.clave))
          .map((r) => ({
            renglonId: r.id,
            noche: r.noche,
            concepto: nombres.get(r.productoId) ?? "",
            importe: r.importe,
            desde: r.desde,
          })),
        paraPasar: c.sinPasar.filter((r) => r.sePuedePasar).map((r) => r.id),
      },
    };
  } catch (error) {
    return aRespuestaDeExcepcion(error, d.respuesta);
  }
}

const FORMA_DE_PASAR = z.object({
  estadiaId: identificador,
  clave: identificador,
  renglonIds: z.array(identificador).min(1).max(1000),
});
type PedidoDePasar = z.infer<typeof FORMA_DE_PASAR>;

function leerElPedidoDePasar(crudo: unknown): Resultado<PedidoDePasar, "PEDIDO_INVALIDO"> {
  const forma = leer(FORMA_DE_PASAR, crudo);
  return forma.ok ? ok(forma.valor) : err("PEDIDO_INVALIDO");
}

/** Si otra persona ya pasó alguna de esas noches, o cambiaron, se avisa que los datos cambiaron: no se pasa nada a medias. */
const traducir = (error: unknown): unknown =>
  error === "NOCHE_YA_PASADA" || error === "RENGLON_NO_ENCONTRADO"
    ? { codigo: "FISCAL_VERSION_DESACTUALIZADA" }
    : traducirErrorDeReservas(error);

export function pasarLasNochesALaCuenta(
  d: DependenciasDeCuentaDeEstadiaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDePasar,
    (p) =>
      siEsDeLaSucursal([() => esEstadiaDeLaSucursal(d, contexto, sucursalId, p.estadiaId)], () =>
        d.casosDeUso().pasarNochesALaCuenta(contexto, {
          id: p.clave,
          estadiaId: p.estadiaId,
          renglonIds: p.renglonIds,
        }),
      ),
    // Sin el importe de la cuenta: el único «saldo» es el de la lectura.
    (s) => ({ yaEstaba: s.yaEstaba }),
    traducir,
  );
}
