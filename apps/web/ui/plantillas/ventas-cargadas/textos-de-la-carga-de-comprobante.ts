import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import type { TextosDeClienteYTickets } from "./ClienteYTickets.cliente";
import { ALICUOTAS_DE_UN_CONCEPTO } from "./modelo-de-ventas-cargadas";

/**
 * Los textos de la pantalla «Cargar comprobante» (CVC-3c-2) ya resueltos, como DATOS PLANOS (viajan a un componente de cliente). Los de la carga son los de la maqueta v14 (DEC-CVC-012) y los dos aceptados por
 * delegación (DEC-CVC-046, claves `ventas_cargadas.*`); lo demás ya existe en el catálogo («Sucursal», «Letra», «Fecha», «Medio de pago», «Neto gravado», «IVA», «Total», «Nombre», «Quitar», «Guardar»).
 */
export type TextosDeLaCargaDeComprobante = Readonly<{
  titulo: string;
  sucursal: string;
  puntoDeVenta: string;
  letra: string;
  fecha: string;
  numero: string;
  /** El texto con el marcador `{numero}` ya resuelto por el catálogo (se completa en pantalla). */
  numeroSugerido: string;
  conceptos: string;
  concepto: string;
  alicuota: string;
  importe: string;
  importeSinIva: string;
  importeConIva: string;
  importeConIvaAyuda: string;
  agregarConcepto: string;
  quitar: string;
  netoGravado: string;
  iva: string;
  total: string;
  medioDePago: string;
  pendienteDeCobro: string;
  numeroDeDocumento: string;
  nombre: string;
  cae: string;
  caeAyuda: string;
  guardar: string;
  tipoFactura: string;
  tipoNotaDeCredito: string;
  tipoNotaDeDebito: string;
  facturaQueCorrige: string;
  acreditable: string;
  guardado: string;
  cargarOtro: string;
  sinConceptos: string;
  sinPuntos: string;
  elegir: string;
  clienteYTickets: TextosDeClienteYTickets;
  alicuotas: Readonly<Record<string, string>>;
}>;

export function textosDeLaCargaDeComprobante(): TextosDeLaCargaDeComprobante {
  return {
    titulo: texto({}, "ventas_cargadas.accion.cargar"),
    sucursal: texto({}, "sucursal.etiqueta"),
    puntoDeVenta: texto({}, "ventas_cargadas.filtro.punto_de_venta"),
    letra: texto({}, "fiscal.pantalla.listado_rotulo_letra"),
    fecha: texto({}, "fiscal.pantalla.rotulo_fecha"),
    numero: texto({}, "ventas_cargadas.carga.numero"),
    numeroSugerido: texto({}, "ventas_cargadas.carga.numero_sugerido"),
    conceptos: texto({}, "ventas_cargadas.conceptos.titulo"),
    concepto: texto({}, "ventas_cargadas.carga.concepto"),
    alicuota: texto({}, "ventas_cargadas.carga.alicuota"),
    importe: texto({}, "ventas_cargadas.carga.importe"),
    importeSinIva: texto({}, "ventas_cargadas.carga.importe_sin_iva"),
    importeConIva: texto({}, "compras.factura.importe_con_iva"),
    importeConIvaAyuda: texto({}, "ventas_cargadas.carga.importe_con_iva"),
    agregarConcepto: texto({}, "ventas_cargadas.carga.agregar_concepto"),
    quitar: texto({}, "catalogo.accion.quitar"),
    netoGravado: texto({}, "ventas_cargadas.detalle.neto_gravado"),
    iva: texto({}, "fiscal.pantalla.emitir_iva"),
    total: texto({}, "fiscal.pantalla.rotulo_total"),
    medioDePago: texto({}, "ventas_cargadas.detalle.medio_de_pago"),
    pendienteDeCobro: texto({}, "ventas_cargadas.carga.pendiente_de_cobro"),
    numeroDeDocumento: texto({}, "ventas_cargadas.carga.numero_de_documento"),
    nombre: texto({}, "caja.campo.nombre"),
    cae: texto({}, "ventas_cargadas.carga.cae"),
    caeAyuda: texto({}, "ventas_cargadas.carga.cae_ayuda"),
    guardar: texto({}, "caja.accion.guardar"),
    tipoFactura: texto({}, "fiscal.pantalla.tipo_factura"),
    tipoNotaDeCredito: texto({}, "fiscal.pantalla.tipo_nota_de_credito"),
    tipoNotaDeDebito: texto({}, "fiscal.pantalla.tipo_nota_de_debito"),
    facturaQueCorrige: texto({}, "compras.factura.factura_que_corrige"),
    acreditable: texto({}, "ventas_cargadas.carga.acreditable"),
    guardado: texto({}, "ventas_cargadas.carga.guardado"),
    cargarOtro: texto({}, "ventas_cargadas.carga.cargar_otro"),
    sinConceptos: texto({}, "ventas_cargadas.carga.sin_conceptos"),
    sinPuntos: texto({}, "ventas_cargadas.carga.sin_puntos"),
    elegir: texto({}, "selector.elegir_una_opcion"),
    clienteYTickets: {
      cliente: texto({}, "fiscal.pantalla.rotulo_cliente"),
      quitar: texto({}, "catalogo.accion.quitar"),
      titulo: texto({}, "ventas_cargadas.tickets.titulo"),
      incluye: texto({}, "ventas_cargadas.tickets.incluye"),
      deudaNueva: texto({}, "ventas_cargadas.tickets.deuda_nueva"),
      ticket: texto({}, "ventas_cargadas.tickets.ticket"),
      seSuma: texto({}, "ventas_cargadas.tickets.se_suma"),
    },
    alicuotas: Object.fromEntries(
      ALICUOTAS_DE_UN_CONCEPTO.map(([valor, clave]) => [valor, texto({}, clave)]),
    ),
  };
}
