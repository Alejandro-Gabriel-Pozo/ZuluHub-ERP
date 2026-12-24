import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";

/** Los textos de la sección «Adjuntos» de una factura ya resueltos; todos salen del catálogo con su fuente. Son solo cadenas: cruzan al componente de cliente. */
export type TextosDeAdjuntos = Readonly<{
  titulo: string;
  vacio: string;
  archivo: string;
  subir: string;
  subiendo: string;
  descargar: string;
  anular: string;
  anulado: string;
  motivo: string;
  cancelar: string;
  cerrar: string;
  reintentar: string;
  tipoNoAdmitido: string;
  tamanoInvalido: string;
  tope: string;
  noSePudo: string;
  almacenNoDisponible: string;
}>;

export function textosDeAdjuntos(): TextosDeAdjuntos {
  return {
    titulo: texto({}, "compras.adjuntos.titulo"),
    vacio: texto({}, "compras.adjuntos.vacio"),
    archivo: texto({}, "compras.adjuntos.archivo"),
    subir: texto({}, "compras.adjuntos.subir"),
    subiendo: texto({}, "compras.adjuntos.subiendo"),
    descargar: texto({}, "compras.adjuntos.descargar"),
    anular: texto({}, "compras.adjuntos.anular"),
    anulado: texto({}, "compras.adjuntos.anulado"),
    motivo: texto({}, "compras.adjuntos.motivo"),
    cancelar: texto({}, "catalogo.accion.cancelar"),
    cerrar: texto({}, "vidriera.producto.cerrar"),
    reintentar: texto({}, "estado.reintentar"),
    tipoNoAdmitido: texto({}, "compras.adjuntos.error_tipo"),
    tamanoInvalido: texto({}, "compras.adjuntos.error_tamano"),
    tope: texto({}, "compras.adjuntos.error_tope"),
    noSePudo: texto({}, "compras.adjuntos.error_subida"),
    almacenNoDisponible: texto({}, "compras.adjuntos.error_almacen"),
  };
}
