import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ConsultasDeCatalogo } from "../modulos/catalogo/publico";
import type { CasosDeUsoDeTarifas, ConsultasDeTarifas } from "../modulos/tarifas/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errDelRechazo,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import {
  leerElPedidoDeAgregarConcepto,
  leerElPedidoDeCrearTarifa,
  leerElPedidoDeEditarTarifa,
  leerElPedidoDeQuitarConcepto,
  leerElPedidoDeUnaTarifa,
} from "./entradas-de-tarifas";
import {
  accionDeReservas,
  respuestaGenericaDeReservas,
  traducirErrorDeReservas,
  traducirErrorDeTarifas,
} from "./errores-de-reservas";

/**
 * La pantalla «Tarifas» (T2-2, P1; maqueta aprobada por el dueño, DEC-RES-077): la lista de la sucursal de trabajo, la ficha de una tarifa, el alta con su concepto base, editar y pausar o
 * reactivar. Reglas: la sucursal la fija el servidor (sin sucursal, cierra); una tarifa de otra sucursal se trata como inexistente; el permiso lo decide cada caso de uso. Lista blanca de lo que
 * sale hacia la pantalla. Chequeo: `test/integracion/tarifas-web.test.ts`.
 */
export type DependenciasDeTarifasWeb = Readonly<{
  casosDeUso: () => Pick<
    CasosDeUsoDeTarifas,
    | "crearTarifa"
    | "editarTarifa"
    | "pausarTarifa"
    | "reactivarTarifa"
    | "agregarConcepto"
    | "quitarConcepto"
  >;
  consultas: () => Pick<ConsultasDeTarifas, "listarTarifas" | "verTarifa">;
  catalogo: () => Pick<ConsultasDeCatalogo, "productosVendibles" | "verProducto">;
  respuesta: DependenciasDeRespuesta;
}>;

export type TarifaParaLaPantalla = Readonly<{
  id: string;
  nombre: string;
  redondeo: string;
  pausada: boolean;
  version: number;
}>;

export type ConceptoParaLaPantalla = Readonly<{
  id: string;
  producto: string;
  rol: string;
  cobro: string;
  incluido: boolean;
}>;

export type FichaDeTarifaParaLaPantalla = TarifaParaLaPantalla &
  Readonly<{ conceptos: readonly ConceptoParaLaPantalla[] }>;

export type ListaDeTarifasParaLaPantalla = Readonly<{ tarifas: readonly TarifaParaLaPantalla[] }>;
export type ProductoParaElegir = Readonly<{ id: string; nombre: string }>;

type TarifaLeida = Readonly<{
  id: string;
  nombre: string;
  redondeo: string;
  estado: string;
  version: number;
}>;

const aTarifa = (t: TarifaLeida): TarifaParaLaPantalla => ({
  id: t.id,
  nombre: t.nombre,
  redondeo: t.redondeo,
  pausada: t.estado === "PAUSADA",
  version: t.version,
});

const rechazo = (d: DependenciasDeTarifasWeb, error: unknown): Respuesta<never> =>
  aRespuesta(
    errDelRechazo(d.respuesta, "reservas", error, traducirErrorDeReservas),
    d.respuesta,
    (nunca: never) => nunca,
  );

/** Las tarifas de la sucursal de trabajo (activas y pausadas). Es una LECTURA. */
export async function verLasTarifas(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<ListaDeTarifasParaLaPantalla>> {
  if (sucursalId === "") return respuestaGenericaDeReservas();
  try {
    const r = await d.consultas().listarTarifas(contexto, { sucursalId });
    if (!r.ok) return rechazo(d, r.error);
    return { ok: true, dato: { tarifas: r.valor.map(aTarifa) } };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/**
 * El nombre de cada producto de los conceptos: de la lista de vendibles y, para el que ya no lo es (desactivado), de su ficha. Si el catálogo no deja leer, no se muestra nada (cierra).
 */
async function conNombres(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  conceptos: readonly Readonly<{
    id: string;
    productoId: string;
    rol: string;
    cobro: string;
    incluido: boolean;
  }>[],
): Promise<Resultado<readonly ConceptoParaLaPantalla[], unknown>> {
  const vendibles = await d.catalogo().productosVendibles(contexto);
  if (!vendibles.ok) return vendibles;
  const nombres = new Map(vendibles.valor.map((p) => [p.id, p.nombre]));
  const salida: ConceptoParaLaPantalla[] = [];
  for (const c of conceptos) {
    let nombre = nombres.get(c.productoId);
    if (nombre === undefined) {
      const ficha = await d.catalogo().verProducto(contexto, { productoId: c.productoId });
      if (!ficha.ok) return ficha;
      if (ficha.valor === null) return err("CONCEPTO_SIN_PRODUCTO");
      nombre = ficha.valor.producto.nombre;
    }
    salida.push({
      id: c.id,
      producto: nombre,
      rol: c.rol,
      cobro: c.cobro,
      incluido: c.incluido,
    });
  }
  return ok(salida);
}

/** Una tarifa de la sucursal de trabajo con sus conceptos. Es una LECTURA. */
export async function verLaTarifa(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  tarifaId: string,
): Promise<Respuesta<FichaDeTarifaParaLaPantalla>> {
  if (sucursalId === "") return respuestaGenericaDeReservas();
  try {
    const r = await d.consultas().verTarifa(contexto, { tarifaId });
    if (!r.ok) return rechazo(d, r.error);
    if (r.valor.tarifa.sucursalId !== sucursalId) return respuestaGenericaDeReservas();
    const conceptos = await conNombres(d, contexto, r.valor.conceptos);
    if (!conceptos.ok) return rechazo(d, conceptos.error);
    return { ok: true, dato: { ...aTarifa(r.valor.tarifa), conceptos: conceptos.valor } };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Los productos que pueden ser el concepto base de una tarifa. Es una LECTURA. */
export async function verLosProductosParaTarifas(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly ProductoParaElegir[]>> {
  try {
    const r = await d.catalogo().productosVendibles(contexto);
    if (!r.ok) return rechazo(d, r.error);
    return { ok: true, dato: r.valor.map((p) => ({ id: p.id, nombre: p.nombre })) };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** ¿La tarifa es de la sucursal de trabajo? Si no, la acción sale con el genérico, como si no existiera. */
async function esDeLaSucursal(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  tarifaId: string,
): Promise<boolean> {
  const r = await d.consultas().verTarifa(contexto, { tarifaId });
  return r.ok && r.valor.tarifa.sucursalId === sucursalId;
}

export function crearLaTarifa(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ tarifaId: string; yaExistia: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeCrearTarifa,
    (p) =>
      d.casosDeUso().crearTarifa(contexto, {
        id: p.claveDeCreacion,
        sucursalId,
        nombre: p.nombre,
        unidadDeCobro: "UNIDAD_NOCHE",
        redondeo: p.redondeo,
        conceptoBase: { id: p.claveDelConcepto, productoId: p.productoId, cobro: p.cobro },
      }),
    (s) => ({ tarifaId: s.tarifa.id, yaExistia: s.yaExistia }),
    traducirErrorDeTarifas,
  );
}

export function editarLaTarifa(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ tarifaId: string; yaEstaba: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeEditarTarifa,
    async (p) =>
      (await esDeLaSucursal(d, contexto, sucursalId, p.tarifaId))
        ? d.casosDeUso().editarTarifa(contexto, p)
        : null,
    (s) => ({ tarifaId: s.tarifa.id, yaEstaba: s.yaEstaba }),
    traducirErrorDeTarifas,
  );
}

/** Pausa (`activa: false`) o reactiva (`activa: true`) la tarifa; repetirlo es éxito sin escribir. */
export function cambiarElEstadoDeLaTarifa(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
  activa: boolean,
): Promise<Respuesta<Readonly<{ tarifaId: string; yaEstaba: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeUnaTarifa,
    async (p) => {
      if (!(await esDeLaSucursal(d, contexto, sucursalId, p.tarifaId))) return null;
      return activa
        ? d.casosDeUso().reactivarTarifa(contexto, p)
        : d.casosDeUso().pausarTarifa(contexto, p);
    },
    (s) => ({ tarifaId: s.tarifa.id, yaEstaba: s.yaEstaba }),
    traducirErrorDeTarifas,
  );
}

export function agregarElConcepto(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ conceptoId: string; yaExistia: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeAgregarConcepto,
    async (p) =>
      (await esDeLaSucursal(d, contexto, sucursalId, p.tarifaId))
        ? d.casosDeUso().agregarConcepto(contexto, {
            id: p.claveDeCreacion,
            tarifaId: p.tarifaId,
            versionEsperada: p.versionEsperada,
            productoId: p.productoId,
            rol: p.rol,
            cobro: p.cobro,
            incluido: p.incluido === "on",
          })
        : null,
    (s) => ({ conceptoId: s.concepto.id, yaExistia: s.yaExistia }),
    traducirErrorDeTarifas,
  );
}

export function quitarElConcepto(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ conceptoId: string; yaEstaba: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeQuitarConcepto,
    async (p) =>
      (await esDeLaSucursal(d, contexto, sucursalId, p.tarifaId))
        ? d.casosDeUso().quitarConcepto(contexto, p)
        : null,
    (s) => ({ conceptoId: s.concepto.id, yaEstaba: s.yaEstaba }),
    traducirErrorDeTarifas,
  );
}
