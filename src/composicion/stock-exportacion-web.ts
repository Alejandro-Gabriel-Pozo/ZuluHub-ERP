import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type {
  SalidaDeExportarExistencias,
  SalidaDeExportarMovimientos,
} from "../modulos/stock/publico";
import {
  celdaDecimal,
  celdaDeFecha,
  celdaDeTexto,
  type Celda,
  type HojaDePlanilla,
} from "../primitivas/planilla/celda";
import { err, ok } from "../primitivas/resultado/resultado";
import { diaCivilEnArgentina } from "../primitivas/tiempo/instante-en-argentina";
import { fechaYHoraParaMostrar } from "../primitivas/tiempo/instante-para-mostrar";
import type { EscritorDePlanilla } from "../puertos/escritor-de-planilla";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { correosDe, type ConsultasDeCorreos } from "./correos-de-personas";
import { entradaDeExportarCompras } from "./entradas-de-compras";
import { accionDeStock } from "./errores-de-stock";
import {
  encabezadosDeExistencias,
  encabezadosDeMovimientos,
  nombreDeLaHojaDeExistencias,
  nombreDeLaHojaDeMovimientos,
  rotuloDelTotal,
  textoDeLaClase,
  textoDelMotivo,
  textoDeSiONo,
  unidadParaElArchivo,
} from "./stock-exportacion-textos";
import type { Web } from "./web";

/**
 * Las dos descargas de stock a Excel: las existencias valorizadas de hoy y los movimientos de un período. El caso de uso decide permisos y alcance, lee en una transacción y audita;
 * acá se arman las hojas y el archivo. La sucursal la pone el servidor (la elegida y verificada), nunca el pedido. Nunca sale un archivo a medias: o entero o el error.
 */
export type DependenciasDeExportacionDeStock = Readonly<{
  casos: () => Pick<
    ReturnType<Web["casosDeUsoDeStock"]>,
    "exportarExistenciasDeStock" | "exportarMovimientosDeStock"
  >;
  consultasDeIdentidad: ConsultasDeCorreos;
  /** Las sucursales con su nombre (las del alcance de quien pide). Una que no está se rotula vacía: nunca se inventa un nombre. */
  sucursales: (contexto: ContextoOperativo) => Promise<ReadonlyMap<string, string>>;
  escritor: EscritorDePlanilla;
  respuesta: DependenciasDeRespuesta;
}>;

export type ArchivoDeStock = Readonly<{ nombre: string; contenido: Uint8Array }>;

export function hojaDeExistencias(
  salida: SalidaDeExportarExistencias,
  sucursal: string,
): HojaDePlanilla {
  const filas = salida.filas.map((f): readonly Celda[] => [
    celdaDeTexto(sucursal),
    celdaDeTexto(f.deposito),
    celdaDeTexto(f.nombre),
    celdaDecimal(f.existencia, 4),
    celdaDeTexto(unidadParaElArchivo(f.unidadId)),
    celdaDecimal(f.costoUnitario, 6),
    celdaDecimal(f.valor, 2),
    celdaDecimal(f.cantidadSinCosto, 4),
    celdaDeTexto(salida.moneda),
  ]);
  const total: readonly Celda[] = [
    celdaDeTexto(rotuloDelTotal()),
    null,
    null,
    null,
    null,
    null,
    celdaDecimal(salida.valorTotal, 2),
    null,
    celdaDeTexto(salida.moneda),
  ];
  return {
    nombre: nombreDeLaHojaDeExistencias(),
    encabezados: encabezadosDeExistencias(),
    filas: [...filas, total],
  };
}

export function hojaDeMovimientos(
  salida: SalidaDeExportarMovimientos,
  sucursal: string,
  correos: ReadonlyMap<string, string>,
): HojaDePlanilla {
  return {
    nombre: nombreDeLaHojaDeMovimientos(),
    encabezados: encabezadosDeMovimientos(),
    filas: salida.movimientos.map((m): readonly Celda[] => [
      celdaDeFecha(m.fechaDeNegocio),
      celdaDeTexto(fechaYHoraParaMostrar(m.hechoEn.toISOString())),
      celdaDeTexto(sucursal),
      celdaDeTexto(m.depositoNombre),
      celdaDeTexto(textoDeLaClase(m.clase)),
      celdaDeTexto(textoDelMotivo(m.motivo)),
      celdaDeTexto(m.nombre),
      celdaDecimal(m.cantidad, 4),
      celdaDeTexto(unidadParaElArchivo(m.unidadId)),
      celdaDeTexto(textoDeSiONo(m.anulado)),
      celdaDeTexto(correos.get(m.registradoPor) ?? null),
      celdaDeTexto(m.detalle),
    ]),
  };
}

export function exportarLasExistencias(
  d: DependenciasDeExportacionDeStock,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<ArchivoDeStock>> {
  return accionDeStock<null, Uint8Array, ArchivoDeStock>(
    d.respuesta,
    null,
    () => ok(null),
    async () => {
      const r = await d.casos().exportarExistenciasDeStock(contexto, { sucursalId });
      // Las existencias no tienen período que acortar: el aviso de «demasiado grande» (que habla del período) acá es el genérico.
      if (!r.ok) {
        return r.error === "EXPORTACION_DE_STOCK_DEMASIADO_GRANDE"
          ? err("STOCK_ACCION_NO_PERMITIDA")
          : r;
      }
      const sucursal = (await d.sucursales(contexto)).get(sucursalId) ?? "";
      return ok(await d.escritor.escribir([hojaDeExistencias(r.valor, sucursal)]));
    },
    (contenido) => ({
      nombre: `${nombreDeLaHojaDeExistencias()}_${diaCivilEnArgentina(contexto.ahora)}.xlsx`,
      contenido,
    }),
  );
}

/** Del pedido solo se leen `desde` y `hasta` (obligatorias, las mismas reglas de forma que la exportación de compras). */
export function exportarLosMovimientos(
  d: DependenciasDeExportacionDeStock,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<ArchivoDeStock>> {
  return accionDeStock<
    Readonly<{ desde: string; hasta: string }>,
    Readonly<{ desde: string; hasta: string; contenido: Uint8Array }>,
    ArchivoDeStock
  >(
    d.respuesta,
    crudo,
    entradaDeExportarCompras,
    async ({ desde, hasta }) => {
      const r = await d.casos().exportarMovimientosDeStock(contexto, { sucursalId, desde, hasta });
      if (!r.ok) return r;
      const correos = await correosDe(d.consultasDeIdentidad, contexto, [
        ...new Set(r.valor.movimientos.map((m) => m.registradoPor as string)),
      ]);
      if (!correos.ok) return correos;
      const sucursal = (await d.sucursales(contexto)).get(sucursalId) ?? "";
      return ok({
        desde,
        hasta,
        contenido: await d.escritor.escribir([hojaDeMovimientos(r.valor, sucursal, correos.valor)]),
      });
    },
    ({ desde, hasta, contenido }) => ({
      nombre: `${nombreDeLaHojaDeMovimientos()}_${desde}_${hasta}.xlsx`,
      contenido,
    }),
  );
}
