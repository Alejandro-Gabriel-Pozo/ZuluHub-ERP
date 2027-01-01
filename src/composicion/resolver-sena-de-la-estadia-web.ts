import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { ARS } from "../primitivas/dinero/moneda";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import { aRespuesta, aRespuestaDeExcepcion, errDelRechazo } from "./a-respuesta";
import { montoDeLaPantalla } from "./entradas-de-devolver";
import { identificador, leer, texto } from "./entradas-de-facturacion-lectura";
import { respuestaGenericaDeReservas, traducirErrorDeReservas } from "./errores-de-reservas";
import type { crearResolucionDeSenaDeReservas } from "./resolucion-de-sena-de-reservas";
import type { DependenciasDeReservasWeb } from "./reservas-web-listas";
import { esEstadiaDeLaSucursal } from "./reservas-web-pertenencia";

/**
 * «Retener» y «Dejar a favor del cliente» la seña de una cancelada, y anular esa resolución, desde la cuenta de la estadía. La SUCURSAL la pone el servidor; del navegador vienen la estadía, el
 * cobro, la clave del intento, el importe y el motivo. Lo propuesto, los permisos y el tope los decide el servidor. Previene: resolver la seña de otra sucursal y resolver dos veces por un doble toque.
 */
export type DependenciasDeResolverLaSenaWeb = DependenciasDeReservasWeb &
  Readonly<{ resolucion: () => ReturnType<typeof crearResolucionDeSenaDeReservas> }>;

type Hecho = Readonly<{ yaEstaba: boolean }>;

const formaDeResolver = z.strictObject({
  estadiaId: identificador,
  cobroId: identificador,
  claveIdempotencia: identificador,
  tipo: z.enum(["RETENCION", "A_FAVOR"]),
  importe: montoDeLaPantalla,
  libreVisto: montoDeLaPantalla,
  motivo: texto,
});

const formaDeAnular = z.strictObject({
  estadiaId: identificador,
  resolucionId: identificador,
  claveIdempotencia: identificador,
  motivo: texto,
});

/** Lo común: la estadía tiene que ser de la sucursal de trabajo, y el resultado sale por Reservas. */
async function enLaEstadia(
  d: DependenciasDeResolverLaSenaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  estadiaId: string,
  hacer: () => Promise<Resultado<Hecho, unknown>>,
): Promise<Respuesta<Hecho>> {
  try {
    const suya = await esEstadiaDeLaSucursal(d, contexto, sucursalId, estadiaId);
    if (suya.ok && !suya.valor) return respuestaGenericaDeReservas();
    const hecho = suya.ok ? await hacer() : suya;
    return aRespuesta(
      hecho.ok
        ? ok(hecho.valor)
        : errDelRechazo(d.respuesta, "reservas", hecho.error, traducirErrorDeReservas),
      d.respuesta,
      (s) => ({ yaEstaba: s.yaEstaba }),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

export async function resolverLaSenaDeLaEstadia(
  d: DependenciasDeResolverLaSenaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Hecho>> {
  const pedido = leer(formaDeResolver, crudo);
  if (sucursalId === "" || !pedido.ok) return respuestaGenericaDeReservas();
  const e = pedido.valor;
  return enLaEstadia(d, contexto, sucursalId, e.estadiaId, () =>
    d.resolucion().resolverSenaDeEstadia(contexto, {
      id: e.claveIdempotencia,
      estadiaId: e.estadiaId,
      cobroId: e.cobroId,
      tipo: e.tipo,
      importe: { moneda: ARS, monto: e.importe },
      libreVisto: e.libreVisto,
      motivo: e.motivo,
    }),
  );
}

export async function anularLaResolucionDeSena(
  d: DependenciasDeResolverLaSenaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Hecho>> {
  const pedido = leer(formaDeAnular, crudo);
  if (sucursalId === "" || !pedido.ok) return respuestaGenericaDeReservas();
  const e = pedido.valor;
  return enLaEstadia(d, contexto, sucursalId, e.estadiaId, () =>
    d.resolucion().anularResolucionDeSena(contexto, {
      id: e.claveIdempotencia,
      estadiaId: e.estadiaId,
      resolucionId: e.resolucionId,
      motivo: e.motivo,
    }),
  );
}
