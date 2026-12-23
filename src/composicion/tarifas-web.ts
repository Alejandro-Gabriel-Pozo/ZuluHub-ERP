import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ConsultasDeCatalogo } from "../modulos/catalogo/publico";
import {
  claveDeCasilla,
  tiposSinPrecio,
  type CasosDeUsoDeTarifas,
  type ConsultasDeTarifas,
} from "../modulos/tarifas/publico";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errDelRechazo,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import { idDerivado } from "./conjunto-de-opciones";
import {
  leerElPedidoDeAgregarConcepto,
  leerElPedidoDeAgregarTemporada,
  leerElPedidoDeBajaDeTemporada,
  leerElPedidoDeCargaDePrecios,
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
import {
  casillasDeLaTarifa,
  tiposParaLaGrilla,
  type CasillaParaLaPantalla,
  type LecturasParaLaGrilla,
} from "./precios-de-tarifas";

/**
 * La pantalla «Tarifas» (T2-2, P1; maqueta aprobada por el dueño, DEC-RES-077): la lista de la sucursal de trabajo, la ficha de una tarifa, el alta con su concepto base, editar y pausar o
 * reactivar, sus conceptos, sus temporadas y los precios de cada una. Reglas: la sucursal la fija el servidor (sin sucursal, cierra); una tarifa de otra sucursal se trata como inexistente; el permiso lo decide cada caso de uso. Lista blanca de lo que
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
    | "agregarPeriodo"
    | "darDeBajaPeriodo"
    | "cargarValores"
  >;
  consultas: () => Pick<ConsultasDeTarifas, "listarTarifas" | "verTarifa">;
  catalogo: () => Pick<ConsultasDeCatalogo, "productosVendibles">;
  reservas: () => LecturasParaLaGrilla;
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
  productoId: string;
  producto: string;
  rol: string;
  cobro: string;
  incluido: boolean;
}>;

export type TemporadaParaLaPantalla = Readonly<{
  id: string;
  desde: string;
  hasta: string;
  /** El precio que rige en cada casilla cargada, por `claveDeCasilla`. */
  precios: Readonly<Record<string, string>>;
  /** Los tipos de habitación a los que les falta algún precio. */
  sinPrecio: readonly string[];
}>;

export type FichaDeTarifaParaLaPantalla = TarifaParaLaPantalla &
  Readonly<{
    conceptos: readonly ConceptoParaLaPantalla[];
    temporadas: readonly TemporadaParaLaPantalla[];
    /** Las casillas de la grilla de precios; `null` si quien mira no puede leer los tipos de habitación. */
    casillas: readonly CasillaParaLaPantalla[] | null;
  }>;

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

/** Una tarifa de la sucursal de trabajo con sus conceptos (con su nombre, que trae la lectura de la tarifa) y sus temporadas vigentes. Es una LECTURA. */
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
    const nombres = new Map(r.valor.productos.map((p) => [p.id, p.nombre]));
    const grilla = await tiposParaLaGrilla(d.reservas(), contexto, sucursalId);
    if (!grilla.ok) return rechazo(d, grilla.error);
    const tipos = grilla.valor;
    const { conceptos, valores } = r.valor;
    const sinPrecio = (periodoId: string): readonly string[] => {
      if (tipos === null) return [];
      const faltan = new Set(
        tiposSinPrecio(
          conceptos,
          valores.filter((v) => v.periodoId === periodoId),
          tipos.tipos,
        ),
      );
      return tipos.tipos.filter((t) => faltan.has(t.id)).map((t) => t.nombre);
    };
    return {
      ok: true,
      dato: {
        ...aTarifa(r.valor.tarifa),
        conceptos: conceptos.map((c) => ({
          id: c.id,
          productoId: c.productoId,
          // La lectura trae el nombre de cada producto referenciado.
          producto: nombres.get(c.productoId) as string,
          rol: c.rol,
          cobro: c.cobro,
          incluido: c.incluido,
        })),
        temporadas: r.valor.periodos
          .filter((p) => p.vigente)
          .map((p) => ({
            id: p.id,
            desde: p.desde,
            hasta: p.hasta,
            precios: Object.fromEntries(
              valores
                .filter((v) => v.periodoId === p.id)
                // La lectura solo trae los que rigen con importe (los retirados no llegan).
                .map((v) => [claveDeCasilla(v), v.importe as string]),
            ),
            sinPrecio: sinPrecio(p.id),
          })),
        casillas: tipos === null ? null : casillasDeLaTarifa(tipos, conceptos),
      },
    };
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

export function agregarLaTemporada(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ temporadaId: string; yaExistia: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeAgregarTemporada,
    async (p) =>
      (await esDeLaSucursal(d, contexto, sucursalId, p.tarifaId))
        ? d.casosDeUso().agregarPeriodo(contexto, {
            id: p.claveDeCreacion,
            tarifaId: p.tarifaId,
            versionEsperada: p.versionEsperada,
            desde: p.desde,
            hasta: p.hasta,
          })
        : null,
    (s) => ({ temporadaId: s.periodo.id, yaExistia: s.yaExistia }),
    traducirErrorDeTarifas,
  );
}

export function darDeBajaLaTemporada(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ temporadaId: string; yaEstaba: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeBajaDeTemporada,
    async (p) =>
      (await esDeLaSucursal(d, contexto, sucursalId, p.tarifaId))
        ? d.casosDeUso().darDeBajaPeriodo(contexto, {
            tarifaId: p.tarifaId,
            versionEsperada: p.versionEsperada,
            periodoId: p.temporadaId,
          })
        : null,
    (s) => ({ temporadaId: s.periodo.id, yaEstaba: s.yaEstaba }),
    traducirErrorDeTarifas,
  );
}

/** Guarda las casillas que cambiaron de una temporada, todas o ninguna. El id de cada fila sale de la clave de la vista y su posición: repetir el mismo envío no escribe de nuevo. */
export function cargarLosPrecios(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ cargados: number; yaExistia: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeCargaDePrecios,
    async (p) =>
      (await esDeLaSucursal(d, contexto, sucursalId, p.tarifaId))
        ? d.casosDeUso().cargarValores(contexto, {
            tarifaId: p.tarifaId,
            versionEsperada: p.versionEsperada,
            valores: p.cambios.map((c, posicion) => ({
              ...c,
              id: idDerivado(p.claveDeCreacion, posicion),
              periodoId: p.temporadaId,
            })),
          })
        : null,
    (s) => ({ cargados: s.cargados.length, yaExistia: s.yaExistia }),
    traducirErrorDeTarifas,
  );
}
