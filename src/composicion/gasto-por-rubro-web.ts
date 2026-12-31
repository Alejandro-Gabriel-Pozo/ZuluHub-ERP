import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { InformeDeGasto } from "../modulos/compras/publico";
import type { Celda, HojaDePlanilla } from "../primitivas/planilla/celda";
import { celdaDeTexto, celdaDecimal } from "../primitivas/planilla/celda";
import { err, ok } from "../primitivas/resultado/resultado";
import type { EscritorDePlanilla } from "../puertos/escritor-de-planilla";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { entradaDeExportarCompras } from "./entradas-de-compras";
import { accionDeCompras } from "./errores-de-compras";
import { conLaFechaMalEscrita, motivoDelPeriodo } from "./periodo-de-compras";
import {
  encabezadosDeLasSalidasConFactura,
  encabezadosDelGastoPorRubro,
  nombreDelArchivoDelGastoPorRubro,
  notaDelIva,
  rotuloDeLosTotales,
  rotuloSinRubro,
  rotuloSinSucursal,
  tituloDeLasSalidasConFactura,
  tituloDelGastoPorRubro,
} from "./gasto-por-rubro-textos";
import { diaCivilEnArgentina } from "../primitivas/tiempo/instante-en-argentina";
import type { Web } from "./web";

/**
 * El informe «Gasto por rubro y sucursal» para la web (Compras GS-4): la pantalla y el archivo de Excel salen de LA MISMA armada (`armarElInformeParaMostrar`), así que tienen siempre el mismo contenido. Las consultas exigen `gastos.ver`
 * y `costos.ver` adentro (el Excel suma `compras.exportar`) y leen en una transacción de solo lectura con snapshot: repetirlas da lo mismo y no escriben nada. Los errores salen como el genérico (`errores-de-compras.ts`). Nunca devuelve un
 * archivo a medias: o sale entero o sale el error.
 * LA NOTA «Las salidas de caja no discriminan IVA» VA SIEMPRE: en la pantalla y en la primera hoja del archivo, aunque una de las dos fuentes dé cero o no haya ninguna fila (condición del dueño, 04/12/2026): no depende de los datos.
 * Chequeo: `gasto-por-rubro-web.test.ts` y `test/web/gasto-por-rubro-descarga.test.ts`.
 */

export type DependenciasDelGastoPorRubroWeb = Readonly<{
  consultas: () => Pick<
    ReturnType<Web["consultasDeCompras"]>,
    "gastoPorRubroSucursalYMes" | "exportarGastoPorRubroSucursalYMes"
  >;
  /** Las sucursales con su nombre (las del alcance de quien mira): rotulan las filas. Una que no está se rotula vacía: nunca se inventa un nombre. */
  sucursales: (contexto: ContextoOperativo) => Promise<ReadonlyMap<string, string>>;
  escritor: EscritorDePlanilla;
  respuesta: DependenciasDeRespuesta;
}>;

export type ArchivoDelGastoPorRubro = Readonly<{ nombre: string; contenido: Uint8Array }>;

/** Lo que dibuja la pantalla (y arma el archivo): la tabla principal con sus totales, la nota y las salidas con factura. */
export type InformeParaMostrar = Readonly<{
  /** Fechas civiles `AAAA-MM-DD` del período que se aplicó. */
  desde: string;
  hasta: string;
  /** La tabla: período, rubro, sucursal, «Compras», «Caja» y total. Sin los totales. */
  principal: HojaDePlanilla;
  /** La fila de totales por columna. */
  totales: readonly Celda[];
  /** La nota fiscal: siempre presente. */
  nota: string;
  conFactura: HojaDePlanilla;
}>;

const dinero = (v: string): Celda => celdaDecimal(v, 2);
/** `AAAA-MM` como «MM/AAAA». */
const mesParaMostrar = (mes: string): string => `${mes.slice(5, 7)}/${mes.slice(0, 4)}`;

/** Puro: el reloj, la base y el servidor no entran. Un rubro ausente es «Sin rubro» y una sucursal ausente es «Sin sucursal (administración central)»: filas explícitas, nunca celdas vacías. */
export function armarElInformeParaMostrar(
  informe: InformeDeGasto,
  sucursales: ReadonlyMap<string, string>,
): InformeParaMostrar {
  const e = encabezadosDelGastoPorRubro();
  const s = encabezadosDeLasSalidasConFactura();
  const rubro = (nombre: string | null): Celda => celdaDeTexto(nombre ?? rotuloSinRubro());
  const sucursal = (id: string | null): Celda =>
    celdaDeTexto(id === null ? rotuloSinSucursal() : (sucursales.get(id) ?? ""));
  return {
    desde: informe.desde,
    hasta: informe.hasta,
    principal: {
      nombre: tituloDelGastoPorRubro(),
      encabezados: [e.periodo, e.rubro, e.sucursal, e.compras, e.caja, e.total],
      filas: informe.filas.map((f): readonly Celda[] => [
        celdaDeTexto(mesParaMostrar(f.mes)),
        rubro(f.rubro),
        sucursal(f.sucursalId),
        dinero(f.compras),
        dinero(f.caja),
        dinero(f.total),
      ]),
    },
    totales: [
      celdaDeTexto(rotuloDeLosTotales()),
      null,
      null,
      dinero(informe.totales.compras),
      dinero(informe.totales.caja),
      dinero(informe.totales.total),
    ],
    nota: notaDelIva(),
    conFactura: {
      nombre: tituloDeLasSalidasConFactura(),
      encabezados: [s.periodo, s.rubro, s.sucursal, s.importe],
      filas: informe.salidasConFactura.map((f): readonly Celda[] => [
        celdaDeTexto(mesParaMostrar(f.mes)),
        rubro(f.rubro),
        sucursal(f.sucursalId),
        dinero(f.importe),
      ]),
    },
  };
}

/** Las hojas del archivo: la principal con sus totales y, debajo, la nota; y la de las salidas con factura (con sus encabezados aunque no haya ninguna). */
export function hojasDelInforme(informe: InformeParaMostrar): readonly HojaDePlanilla[] {
  const vacias = informe.principal.encabezados.length - 1;
  return [
    {
      ...informe.principal,
      filas: [
        ...informe.principal.filas,
        informe.totales,
        [celdaDeTexto(informe.nota), ...Array.from({ length: vacias }, (): Celda => null)],
      ],
    },
    informe.conFactura,
  ];
}

/** El período rechazado se dice por su nombre; el resto sale como llegó. */
const conElMotivo = <R extends Readonly<{ ok: boolean; error?: unknown }>>(
  entrada: Readonly<{ desde: string; hasta: string }>,
  r: R,
) => (!r.ok && r.error === "PERIODO_INVALIDO" ? err(motivoDelPeriodo(entrada)) : r);

/** El informe de los meses entre `desde` y `hasta` (las dos obligatorias) para la pantalla; lo no permitido es el genérico. */
export function cargarElGastoPorRubro(
  d: DependenciasDelGastoPorRubroWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<InformeParaMostrar>> {
  return conLaFechaMalEscrita(crudo, () =>
    accionDeCompras(
      d.respuesta,
      crudo,
      entradaDeExportarCompras,
      async (entrada) => {
        const r = conElMotivo(
          entrada,
          await d.consultas().gastoPorRubroSucursalYMes(contexto, entrada),
        );
        if (!r.ok) return r;
        return ok({ informe: r.valor, sucursales: await d.sucursales(contexto) });
      },
      ({ informe, sucursales }) => armarElInformeParaMostrar(informe, sucursales),
    ),
  );
}

/** El archivo para la ruta de descarga. Mismo pedido que la pantalla, misma armada; pide además `compras.exportar`. */
export function exportarElGastoPorRubro(
  d: DependenciasDelGastoPorRubroWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ArchivoDelGastoPorRubro>> {
  return conLaFechaMalEscrita(crudo, () =>
    accionDeCompras(
      d.respuesta,
      crudo,
      entradaDeExportarCompras,
      async (entrada) => {
        const r = conElMotivo(
          entrada,
          await d.consultas().exportarGastoPorRubroSucursalYMes(contexto, entrada),
        );
        if (!r.ok) return r;
        const informe = armarElInformeParaMostrar(r.valor, await d.sucursales(contexto));
        return ok({
          informe,
          contenido: await d.escritor.escribir(hojasDelInforme(informe)),
        });
      },
      ({ informe, contenido }) => ({
        nombre: nombreDelArchivoDelGastoPorRubro(
          informe.desde,
          informe.hasta,
          diaCivilEnArgentina(contexto.ahora),
        ),
        contenido,
      }),
    ),
  );
}
