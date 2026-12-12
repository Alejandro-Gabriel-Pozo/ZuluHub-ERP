import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import {
  ALICUOTAS_DE_UN_CONCEPTO,
  TIPOS_CON_NUMERO_INICIAL,
  nombreDelTipo,
  type TextosDeVentasCargadas,
  type TipoConNumeroInicial,
} from "./modelo-de-ventas-cargadas";

/**
 * Los textos de «Comprobantes de venta cargados» (CVC-3a-2) ya resueltos. Acá no se arma ningún texto nuevo: «Administrar» y los doce de la maqueta v14 son los aceptados (DEC-CVC-034 y DEC-CVC-012/028, claves
 * `ventas_cargadas.*`); el título es el nombre aprobado del módulo; «Sucursal», «Guardar», «Desactivar», «Activo», «Desactivado» y «Cerrar» son los que ya existen en el catálogo. Los nombres de tipo («Factura A»)
 * son los de Facturación y las alícuotas («10,5 %») las del producto: «Alícuota por defecto 10,5 %» lleva el valor que ya trae su «%», sin repetirlo.
 */
export function textosDeVentasCargadas(): TextosDeVentasCargadas {
  const numeroInicialDe = Object.fromEntries(
    TIPOS_CON_NUMERO_INICIAL.map((tipo) => [
      tipo,
      texto({}, "ventas_cargadas.puntos.numero_inicial", { tipo: nombreDelTipo(tipo) ?? tipo }),
    ]),
  ) as Readonly<Record<TipoConNumeroInicial, string>>;
  const alicuotas = Object.fromEntries(
    ALICUOTAS_DE_UN_CONCEPTO.map(([valor, clave]) => [valor, texto({}, clave)]),
  );
  return {
    titulo: texto({}, "roles.modulo.venta_sin_emision"),
    administrar: texto({}, "ventas_cargadas.accion.administrar"),
    cargar: texto({}, "ventas_cargadas.accion.cargar"),
    importar: texto({}, "ventas_cargadas.importar.titulo"),
    exportar: texto({}, "compras.exportacion.exportar"),
    cerrar: texto({}, "vidriera.producto.cerrar"),
    elegir: texto({}, "selector.elegir_una_opcion"),
    puntosTitulo: texto({}, "ventas_cargadas.puntos.titulo"),
    altaTitulo: texto({}, "ventas_cargadas.puntos.alta_titulo"),
    numeroDelPunto: texto({}, "ventas_cargadas.puntos.numero"),
    emisor: texto({}, "ventas_cargadas.puntos.emisor"),
    sucursal: texto({}, "sucursal.etiqueta"),
    unaSolaSucursal: texto({}, "ventas_cargadas.puntos.una_sola_sucursal"),
    guardar: texto({}, "caja.accion.guardar"),
    activo: texto({}, "caja.estado.activo"),
    desactivado: texto({}, "caja.estado.desactivado"),
    desactivar: texto({}, "caja.accion.desactivar"),
    conceptosTitulo: texto({}, "ventas_cargadas.conceptos.titulo"),
    conceptoNuevo: texto({}, "ventas_cargadas.conceptos.nuevo"),
    conceptosDeLaEmpresa: texto({}, "ventas_cargadas.conceptos.de_la_empresa"),
    alicuotaPorDefecto: texto({}, "ventas_cargadas.conceptos.alicuota_por_defecto"),
    vacioDeConceptos: texto({}, "ventas_cargadas.conceptos.vacio"),
    numeroInicialDe,
    alicuotas,
    alicuotaEnLista: Object.fromEntries(
      Object.entries(alicuotas).map(([valor, nombre]) => [
        valor,
        texto({}, "ventas_cargadas.conceptos.alicuota_en_lista", { alicuota: nombre }),
      ]),
    ),
  };
}
