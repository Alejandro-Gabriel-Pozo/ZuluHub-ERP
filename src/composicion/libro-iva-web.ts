import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { Celda, HojaDePlanilla } from "../primitivas/planilla/celda";
import {
  celdaDeFecha,
  celdaDeTexto,
  celdaDecimal,
  celdaEntera,
} from "../primitivas/planilla/celda";
import type { EscritorDePlanilla } from "../puertos/escritor-de-planilla";
import { err, ok } from "../primitivas/resultado/resultado";
import type { LibroIvaCompras } from "../modulos/compras/publico";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { entradaDeExportarCompras } from "./entradas-de-compras";
import { accionDeCompras } from "./errores-de-compras";
import { conLaFechaMalEscrita, motivoDelPeriodo } from "./periodo-de-compras";
import {
  COLUMNAS_FIJAS_DEL_LIBRO,
  encabezadoDelIvaPorAlicuota,
  encabezadoDelNetoPorAlicuota,
  avisoDeOtroTributo,
  encabezadoDelTributo,
  encabezadosDelLibroIva,
  marcaDeAnulacion,
  marcaDeConfirmacion,
  nombreDelArchivoDelLibroIva,
  rotuloDeLosTotales,
  textoDeLaClase,
  tituloDelLibroIva,
} from "./libro-iva-textos";
import { diaCivilEnArgentina } from "../primitivas/tiempo/instante-en-argentina";
import type { Web } from "./web";

/**
 * El Libro IVA Compras para la web (PR-LIVA-1): la pantalla y el archivo de Excel salen de LA MISMA hoja (`hojaDelLibroIva`), así que tienen siempre el mismo contenido. La consulta exige `compras.exportar` y `costos.ver`
 * adentro, con alcance sobre todas las sucursales, y lee en una transacción de solo lectura: repetirla da lo mismo y no escribe nada. Los errores salen como el genérico (`errores-de-compras.ts`). Nunca devuelve un archivo
 * a medias: o sale entero o sale el error. Cada tipo de percepción o tributo que aparece en el período tiene su columna antes de «Total» (dueño 22/12, DEC-COM-221).
 * Chequeo: `test/integracion/compras-libro-iva-web.test.ts` y `libro-iva-web.test.ts`.
 */

export type DependenciasDelLibroIvaWeb = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeCompras"]>, "libroIvaCompras">;
  escritor: EscritorDePlanilla;
  respuesta: DependenciasDeRespuesta;
}>;

export type ArchivoDelLibroIva = Readonly<{ nombre: string; contenido: Uint8Array }>;

const dinero = (v: string): Celda => celdaDecimal(v, 2);

/** La hoja del libro: una fila por comprobante y por anulación, y al final los totales por columna. Puro: el reloj y la base no entran. */
export function hojaDelLibroIva(libro: LibroIvaCompras): HojaDePlanilla {
  const rotulos = encabezadosDelLibroIva();
  const columnas = [
    rotulos.fecha,
    rotulos.anulacion,
    rotulos.tipo,
    rotulos.letra,
    rotulos.punto_de_venta,
    rotulos.numero,
    rotulos.cuit,
    rotulos.proveedor,
    rotulos.neto_gravado,
    ...libro.alicuotas.flatMap((a) => [
      encabezadoDelNetoPorAlicuota(a),
      encabezadoDelIvaPorAlicuota(a),
    ]),
    rotulos.no_gravado,
    rotulos.exento,
    rotulos.iva,
    ...libro.tributos.map(encabezadoDelTributo),
    rotulos.total,
    rotulos.credito_fiscal_computable,
    rotulos.motivo,
  ];
  const filas = libro.filas.map((f): readonly Celda[] => [
    celdaDeFecha(f.fechaDelComprobante),
    f.tipoDeFila === "ANULACION" ? celdaDeTexto(marcaDeAnulacion()) : null,
    celdaDeTexto(textoDeLaClase(f.clase)),
    celdaDeTexto(f.letra),
    celdaEntera(f.puntoDeVenta),
    celdaEntera(f.numero),
    celdaDeTexto(f.proveedorCuit),
    celdaDeTexto(f.proveedorRazonSocial),
    dinero(f.netoGravado),
    ...libro.alicuotas.flatMap((a): Celda[] => {
      const p = f.porAlicuota.find((x) => x.alicuota === a);
      return [p === undefined ? null : dinero(p.neto), p === undefined ? null : dinero(p.iva)];
    }),
    dinero(f.noGravado),
    dinero(f.exento),
    dinero(f.iva),
    ...libro.tributos.map((tipo): Celda => {
      const t = f.tributos.find((x) => x.tipo === tipo);
      return t === undefined ? null : dinero(t.importe);
    }),
    dinero(f.total),
    dinero(f.creditoFiscalComputable),
    // La marca del crédito confirmado va en «Motivo»: en la columna «Anulación» se leería como una anulación.
    celdaDeTexto(f.tipoDeFila === "CONFIRMACION" ? marcaDeConfirmacion() : f.motivoDeAnulacion),
  ]);
  const t = libro.totales;
  const totales: readonly Celda[] = [
    celdaDeTexto(rotuloDeLosTotales()),
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    dinero(t.netoGravado),
    ...t.porAlicuota.flatMap((p): Celda[] => [dinero(p.neto), dinero(p.iva)]),
    dinero(t.noGravado),
    dinero(t.exento),
    dinero(t.iva),
    ...t.porTributo.map((p) => dinero(p.importe)),
    dinero(t.total),
    dinero(t.creditoFiscalComputable),
    null,
  ];
  return { nombre: tituloDelLibroIva(), encabezados: columnas, filas: [...filas, totales] };
}

/** El libro de los meses entre `desde` y `hasta` (las dos obligatorias) para la pantalla; lo no permitido es el genérico. */
export function cargarElLibroIva(
  d: DependenciasDelLibroIvaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<
  Respuesta<HojaDePlanilla & Readonly<{ desde: string; hasta: string; aviso: string | null }>>
> {
  return conLaFechaMalEscrita(crudo, () =>
    accionDeCompras(
      d.respuesta,
      crudo,
      entradaDeExportarCompras,
      (entrada) => leerElLibro(d, contexto, entrada),
      (libro) => ({
        ...hojaDelLibroIva(libro),
        desde: libro.desde,
        hasta: libro.hasta,
        aviso: avisoDeOtroTributo(libro.importesEnOtroTributo),
      }),
    ),
  );
}

/** La consulta, con sus dos rechazos propios dichos por su nombre: el período y que el libro es de todas las sucursales (no es un permiso). */
async function leerElLibro(
  d: DependenciasDelLibroIvaWeb,
  contexto: ContextoOperativo,
  entrada: Readonly<{ desde: string; hasta: string }>,
) {
  const r = await d.consultas().libroIvaCompras(contexto, entrada);
  if (r.ok) return r;
  if (r.error === "PERIODO_INVALIDO") return err(motivoDelPeriodo(entrada));
  return r.error === "SUCURSAL_FUERA_DE_ALCANCE"
    ? err("COMPRAS_LIBRO_DE_TODA_LA_EMPRESA" as const)
    : r;
}

/** El archivo del libro para la ruta de descarga. Mismo pedido que la pantalla, misma hoja. */
export function exportarElLibroIva(
  d: DependenciasDelLibroIvaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ArchivoDelLibroIva>> {
  return conLaFechaMalEscrita(crudo, () =>
    accionDeCompras(
      d.respuesta,
      crudo,
      entradaDeExportarCompras,
      async (entrada) => {
        const r = await leerElLibro(d, contexto, entrada);
        if (!r.ok) return r;
        return ok({
          libro: r.valor,
          contenido: await d.escritor.escribir([hojaDelLibroIva(r.valor)]),
        });
      },
      ({ libro, contenido }) => ({
        nombre: nombreDelArchivoDelLibroIva(
          libro.desde,
          libro.hasta,
          diaCivilEnArgentina(contexto.ahora),
        ),
        contenido,
      }),
    ),
  );
}

export { COLUMNAS_FIJAS_DEL_LIBRO };
