import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";
import {
  ALICUOTAS_PARA_ELEGIR,
  CLAVE_DE_TEXTO_DE_LA_ALICUOTA,
  CLAVE_DE_TEXTO_DEL_TIPO,
  TIPOS_DE_FACTURA,
} from "./modelo-de-factura";

/**
 * Los textos de «Nueva compra» ya resueltos (Compras PR 6b). Acá no se arma ningún texto nuevo: se eligen los aprobados del catálogo (cada uno con su fuente en su catálogo; los de compras salen de
 * `compra.html`, «Textos aprobados» del 09/11/2026). Lo que la maqueta dice y no tiene texto aprobado NO se escribe: va a «Pendiente de texto» del informe del PR.
 */
export type TextosDeNuevaCompra = Readonly<{
  proveedor: string;
  agregarProveedor: string;
  yaExisteUnProveedor: string;
  agregar: string;
  cancelar: string;
  cerrar: string;
  persona: string;
  empresa: string;
  nombre: string;
  razonSocial: string;
  agregarProducto: string;
  /** «Nuevo producto» desde la compra (DEC-COM-210). */
  nuevoProducto: string;
  queEs: string;
  unidad: string;
  guardar: string;
  alicuotaDeIva: string;
  sinControlDeStock: string;
  comoSeCompra: string;
  cantidad: string;
  /** «Peso recibido»: el peso real de una presentación de peso variable (texto de la maqueta `compra.html`, aprobado el 09/11/2026). */
  pesoRecibido: string;
  precioPor: string;
  precio: string;
  entraATuStock: string;
  /** «Declaralos en la ficha del proveedor»: dónde se corrige el punto de venta sin declarar (E1-03, dueño 05/12/2026). */
  declaralosEnLaFicha: string;
  costoPorUnidadDeStock: string;
  sinPrecio: string;
  total: string;
  remitoDelProveedor: string;
  puntoDeVenta: string;
  darDeAltaOtroPuntoDeVenta: string;
  agregarPuntoDeVenta: string;
  numeroDelPuntoDeVenta: string;
  sinConexion: string;
  numero: string;
  fechaDelRemito: string;
  deposito: string;
  quitar: string;
  sinElegir: string;
  comprarYRecibir: string;
  /** «Recibir»: el botón de la recepción separada (mismo componente, sin precio). */
  recibir: string;
  enviando: string;
  reintentar: string;
  sinResultados: string;
  escribiParaVerMas: string;
  /** La factura («Con factura»). */
  comprobante: string;
  tipo: string;
  fechaDeLaFactura: string;
  vencimientoDePago: string;
  periodo: string;
  avisoPeriodoTardio: string;
  cantidadFacturada: string;
  precioNeto: string;
  iva: string;
  netoDeLaLinea: string;
  sinIvaDiscriminado: string;
  importes: string;
  percepciones: string;
  percepcionIva: string;
  percepcionOtrosNacionales: string;
  percepcionIngresosBrutos: string;
  percepcionMunicipal: string;
  impuestoInterno: string;
  otroTributo: string;
  otroTributoDescripcion: string;
  totalCalculado: string;
  totalSegunLaFactura: string;
  totalCoincide: string;
  totalNoCoincide: string;
  /** La etiqueta del campo del motivo de la diferencia con el total del papel y el rechazo aprobado cuando falta (COM-02b). */
  motivoDeLaDiferencia: string;
  motivo: string;
  ivaImpreso: Readonly<Record<string, string>>;
  totalEnDolares: string;
  faltaCompletar: string;
  cotizacion: string;
  cuit: string;
  /** El texto de cada tipo de factura y de cada alícuota, por su valor. Son datos y no funciones: los textos viajan de una página de servidor a un componente de cliente. */
  tiposDeFactura: Readonly<Record<string, string>>;
  alicuotas: Readonly<Record<string, string>>;
}>;

export function textosDeNuevaCompra(): TextosDeNuevaCompra {
  return {
    proveedor: texto({}, "compras.compra.proveedor"),
    declaralosEnLaFicha: texto({}, "compras.error.puntos_de_venta_donde"),
    agregarProveedor: texto({}, "compras.ficha.agregar_proveedor"),
    yaExisteUnProveedor: texto({}, "compras.ficha.ya_existe_un_proveedor_con_ese_nombre"),
    agregar: texto({}, "compras.ficha.agregar"),
    cancelar: texto({}, "catalogo.accion.cancelar"),
    cerrar: texto({}, "vidriera.producto.cerrar"),
    persona: texto({}, "clientes.lista.persona"),
    empresa: texto({}, "clientes.lista.empresa"),
    nombre: texto({}, "catalogo.dato.nombre"),
    razonSocial: texto({}, "clientes.lista.razon_social"),
    agregarProducto: texto({}, "catalogo.seccion.agregar_producto"),
    nuevoProducto: texto({}, "catalogo.lista.nuevo"),
    queEs: texto({}, "catalogo.lista.que_es"),
    unidad: texto({}, "catalogo.dato.unidad"),
    guardar: texto({}, "catalogo.accion.guardar"),
    alicuotaDeIva: texto({}, "catalogo.dato.alicuota_de_iva"),
    sinControlDeStock: texto({}, "receta.edicion.sin_control_de_stock"),
    comoSeCompra: texto({}, "compras.compra.como_se_compra"),
    cantidad: texto({}, "compras.compra.cantidad"),
    pesoRecibido: texto({}, "compras.recepcion.peso_recibido"),
    precioPor: texto({}, "compras.compra.precio_por"),
    precio: texto({}, "fiscal.pantalla.emitir_precio"),
    entraATuStock: texto({}, "compras.compra.entra_a_tu_stock"),
    costoPorUnidadDeStock: texto({}, "compras.compra.costo_por_unidad_de_stock"),
    sinPrecio: texto({}, "catalogo.precio.sin_precio"),
    total: texto({}, "fiscal.pantalla.rotulo_total"),
    remitoDelProveedor: texto({}, "compras.recepcion.remito_del_proveedor"),
    puntoDeVenta: texto({}, "fiscal.pantalla.rotulo_punto_de_venta"),
    darDeAltaOtroPuntoDeVenta: texto({}, "compras.factura.dar_de_alta_otro_punto_de_venta"),
    agregarPuntoDeVenta: texto({}, "compras.ficha.agregar_punto_de_venta"),
    numeroDelPuntoDeVenta: texto({}, "compras.ficha.numero_del_punto_de_venta"),
    sinConexion: texto({}, "conexion.no_se_puede_enviar"),
    numero: texto({}, "compras.recepcion.numero"),
    fechaDelRemito: texto({}, "compras.recepcion.fecha_del_remito"),
    deposito: texto({}, "compras.compra.deposito"),
    quitar: texto({}, "catalogo.accion.quitar"),
    sinElegir: texto({}, "catalogo.dato.sin_elegir"),
    comprarYRecibir: texto({}, "compras.compra.comprar_y_recibir"),
    recibir: texto({}, "compras.recepcion.recibir"),
    enviando: texto({}, "conexion.enviando"),
    reintentar: texto({}, "estado.reintentar"),
    sinResultados: texto({}, "catalogo.lista.sin_resultados"),
    escribiParaVerMas: texto({}, "compras.busqueda.escribi_para_ver_mas"),
    comprobante: texto({}, "compras.factura.comprobante"),
    tipo: texto({}, "compras.factura.tipo"),
    fechaDeLaFactura: texto({}, "compras.factura.fecha_de_la_factura"),
    vencimientoDePago: texto({}, "compras.factura.vencimiento_de_pago"),
    periodo: texto({}, "compras.factura.periodo"),
    avisoPeriodoTardio: texto({}, "compras.factura.aviso_periodo_tardio"),
    cantidadFacturada: texto({}, "compras.factura.cantidad_facturada"),
    precioNeto: texto({}, "compras.factura.precio_neto"),
    iva: texto({}, "compras.factura.iva"),
    netoDeLaLinea: texto({}, "compras.factura.neto_de_la_linea"),
    sinIvaDiscriminado: texto({}, "compras.factura.sin_iva_discriminado"),
    importes: texto({}, "compras.factura.importes"),
    percepciones: texto({}, "compras.factura.percepciones"),
    percepcionIva: texto({}, "compras.factura.percepcion_iva"),
    percepcionOtrosNacionales: texto({}, "compras.factura.percepcion_otros_nacionales"),
    percepcionIngresosBrutos: texto({}, "compras.factura.percepcion_ingresos_brutos"),
    percepcionMunicipal: texto({}, "compras.factura.percepcion_municipal"),
    impuestoInterno: texto({}, "compras.factura.impuesto_interno"),
    otroTributo: texto({}, "compras.factura.otro_tributo"),
    otroTributoDescripcion: texto({}, "compras.factura.otro_tributo_descripcion"),
    totalCalculado: texto({}, "compras.factura.total_calculado"),
    totalSegunLaFactura: texto({}, "compras.factura.total_segun_la_factura"),
    totalCoincide: texto({}, "compras.error.total_coincide"),
    totalNoCoincide: texto({}, "compras.error.total_no_coincide"),
    motivoDeLaDiferencia: texto({}, "compras.factura.motivo_de_la_diferencia"),
    motivo: texto({}, "ventas.ticket.motivo"),
    totalEnDolares: texto({}, "compras.factura.total_en_dolares"),
    faltaCompletar: texto({}, "catalogo.estado.falta_completar"),
    cotizacion: texto({}, "compras.factura.cotizacion"),
    ivaImpreso: Object.fromEntries(
      ["2.5", "5", "10.5", "21", "27"].map((a) => [
        a,
        texto({}, "compras.factura.iva_impreso", { alicuota: `${a.replace(".", ",")} %` }),
      ]),
    ),
    cuit: texto({}, "compras.ficha.cuit"),
    tiposDeFactura: Object.fromEntries(
      TIPOS_DE_FACTURA.map((t) => [t, texto({}, CLAVE_DE_TEXTO_DEL_TIPO[t])]),
    ),
    alicuotas: Object.fromEntries(
      ALICUOTAS_PARA_ELEGIR.map((a) => [a, texto({}, CLAVE_DE_TEXTO_DE_LA_ALICUOTA[a])]),
    ),
  };
}

/** «3 resultados» / «1 resultado» / «Sin resultados»: lo que se anuncia debajo de un buscador. Los textos del buscador de la vidriera, el mismo mecanismo. */
export function anuncioDeResultados(cantidad: number, sinResultados: string): string {
  if (cantidad === 0) return sinResultados;
  return cantidad === 1
    ? texto({}, "vidriera.buscar.un_resultado")
    : texto({}, "vidriera.buscar.resultados", { cantidad: String(cantidad) });
}

/**
 * Lo que se dice debajo de un buscador que también se abre vacío: nada mientras no contestó (no «Sin resultados» antes de tiempo, ni si la lectura falló); «Escribí para ver más» si quedaron afuera del tope;
 * «Sin resultados» solo con una respuesta sin nada; y la cantidad solo cuando se buscó algo (con el campo vacío sería el tope, no la cantidad).
 */
export function anuncioDeBusqueda(
  lectura: Readonly<{ dato: Readonly<{ hayMas?: boolean }> | null }>,
  consulta: string,
  cantidad: number,
  textos: Readonly<{ sinResultados: string; escribiParaVerMas: string }>,
): string {
  if (lectura.dato === null) return "";
  if (lectura.dato.hayMas === true) return textos.escribiParaVerMas;
  if (cantidad > 0 && consulta.trim() === "") return "";
  return anuncioDeResultados(cantidad, textos.sinResultados);
}
