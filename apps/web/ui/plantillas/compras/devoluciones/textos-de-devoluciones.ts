import { claveDelNombreDeLaAccion } from "../../../../../../src/capacidades/vocabulario/nombre-de-la-accion";
import type { ClaveDeTexto } from "../../../../../../src/capacidades/vocabulario/catalogo";
import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Los textos de «Devoluciones al proveedor» ya resueltos (Compras N4): la lista, la hoja «Devolver al proveedor» y el detalle con «Anular devolución». Cada texto sale del catálogo con su fuente
 * (`catalogo-compras.ts` y `catalogo-compras-costo.ts`) y la ficha `ficha-de-devoluciones.ts`. Lo que no tiene texto aprobado NO se escribe acá: va a la lista de textos por aprobar del PR.
 */
export type TextosDeDevoluciones = Readonly<{
  verLaNota: string;
  faltaPermisoDeAnularNota: string;
  titulo: string;
  devolucion: string;
  devolverAlProveedor: string;
  proveedor: string;
  deposito: string;
  remitoDelProveedor: string;
  numero: string;
  fechaDelRemito: string;
  cantidadADevolver: string;
  compra: string;
  recibido: string;
  motivoDeLaDevolucion: string;
  anulada: string;
  /** «Nota de crédito pendiente» (literal del dueño). */
  notaPendiente: string;
  anularDevolucion: string;
  anular: string;
  motivo: string;
  cancelar: string;
  cerrar: string;
  sinElegir: string;
  sinResultados: string;
  paginaSiguiente: string;
  enviando: string;
  reintentar: string;
}>;

export function textosDeDevoluciones(): TextosDeDevoluciones {
  return {
    verLaNota: texto({}, "compras.devolucion_proveedor.ver_la_nota"),
    faltaPermisoDeAnularNota: texto({}, "error.sin_permiso_con_nombre", {
      permiso: texto(
        {},
        claveDelNombreDeLaAccion("notas_de_credito_de_proveedor.anular") as ClaveDeTexto,
      ),
    }),
    titulo: texto({}, "compras.devolucion_proveedor.titulo_lista"),
    devolucion: texto({}, "compras.devolucion_proveedor.devolucion"),
    devolverAlProveedor: texto({}, "compras.control.devolver_al_proveedor"),
    proveedor: texto({}, "compras.compra.proveedor"),
    deposito: texto({}, "compras.compra.deposito"),
    remitoDelProveedor: texto({}, "compras.recepcion.remito_del_proveedor"),
    numero: texto({}, "compras.recepcion.numero"),
    fechaDelRemito: texto({}, "compras.recepcion.fecha_del_remito"),
    cantidadADevolver: texto({}, "compras.control.cantidad_a_devolver"),
    compra: texto({}, "compras.compra.compra"),
    recibido: texto({}, "compras.conciliacion.recibido"),
    motivoDeLaDevolucion: texto({}, "compras.control.motivo_de_la_devolucion"),
    anulada: texto({}, "compras.orden.anulada"),
    notaPendiente: texto({}, "compras.devolucion_proveedor.nota_pendiente"),
    anularDevolucion: texto({}, "compras.devolucion_proveedor.anular_devolucion"),
    anular: texto({}, "ventas.ticket.anular"),
    motivo: texto({}, "ventas.ticket.motivo"),
    cancelar: texto({}, "catalogo.accion.cancelar"),
    cerrar: texto({}, "vidriera.producto.cerrar"),
    sinElegir: texto({}, "catalogo.dato.sin_elegir"),
    sinResultados: texto({}, "catalogo.lista.sin_resultados"),
    paginaSiguiente: texto({}, "fiscal.pantalla.listado_pagina_siguiente"),
    enviando: texto({}, "conexion.enviando"),
    reintentar: texto({}, "estado.reintentar"),
  };
}
