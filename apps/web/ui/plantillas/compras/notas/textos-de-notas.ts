import { claveDelNombreDeLaAccion } from "../../../../../../src/capacidades/vocabulario/nombre-de-la-accion";
import type { ClaveDeTexto } from "../../../../../../src/capacidades/vocabulario/catalogo";
import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";
import { CLAVE_DE_TEXTO_DE_LA_ALICUOTA } from "../nueva/modelo-de-factura";

/**
 * Los textos de las pantallas de notas del proveedor ya resueltos (NOTAS-2c-1): «Notas de la factura» y «Cargar una nota del proveedor». Cada texto sale del catálogo con su fuente (`catalogo-compras-costo.ts`; lo demás ya existía
 * y se reutiliza). Lo que no tiene texto aprobado NO se escribe acá: va a la lista de textos por aprobar del PR.
 */
export type TextosDeNotas = Readonly<{
  verElPago: string;
  faltaPermisoDeAnularPago: string;
  devolucionesQueCubre: string;
  titulo: string;
  cargarTitulo: string;
  totalDeLaFactura: string;
  creditosVigentes: string;
  debitosVinculados: string;
  importeAPagar: string;
  saldadaPorNotas: string;
  saldoAFavor: string;
  notaDeCredito: string;
  notaDeDebito: string;
  cargarNotaDeCredito: string;
  cargarNotaDeDebito: string;
  vigente: string;
  anulada: string;
  anular: string;
  motivo: string;
  cancelar: string;
  cerrar: string;
  todaviaSePuedeAcreditar: string;
  tipo: string;
  puntoDeVenta: string;
  darDeAltaOtroPuntoDeVenta: string;
  agregarPuntoDeVenta: string;
  numeroDelPuntoDeVenta: string;
  declaralosEnLaFicha: string;
  sinConexion: string;
  numero: string;
  fecha: string;
  periodo: string;
  avisoPeriodoTardio: string;
  iva: string;
  sinIvaDiscriminado: string;
  neto: string;
  totalDeLaNota: string;
  /** La etiqueta del campo del motivo de la diferencia con el total de la nota y el rechazo aprobado cuando falta (COM-02b). */
  motivoDeLaDiferencia: string;
  ivaImpreso: Readonly<Record<string, string>>;
  guardar: string;
  enviando: string;
  reintentar: string;
  sinElegir: string;
  tituloDeLaLista: string;
  facturaQueCorrige: string;
  sinNotas: string;
  paginaSiguiente: string;
  alicuotas: Readonly<Record<string, string>>;
}>;

export function textosDeNotas(): TextosDeNotas {
  return {
    verElPago: texto({}, "compras.notas.ver_el_pago"),
    faltaPermisoDeAnularPago: texto({}, "error.sin_permiso_con_nombre", {
      permiso: texto(
        {},
        claveDelNombreDeLaAccion("comprobantes_de_proveedor.anular_pago") as ClaveDeTexto,
      ),
    }),
    devolucionesQueCubre: texto({}, "compras.notas.devoluciones_que_cubre"),
    titulo: texto({}, "compras.notas.titulo"),
    cargarTitulo: texto({}, "compras.notas.cargar_titulo"),
    totalDeLaFactura: texto({}, "compras.notas.total_de_la_factura"),
    creditosVigentes: texto({}, "compras.notas.creditos_vigentes"),
    debitosVinculados: texto({}, "compras.notas.debitos_vinculados"),
    importeAPagar: texto({}, "compras.notas.importe_a_pagar"),
    saldadaPorNotas: texto({}, "compras.notas.saldada_por_notas"),
    saldoAFavor: texto({}, "compras.notas.saldo_a_favor"),
    notaDeCredito: texto({}, "fiscal.pantalla.tipo_nota_de_credito"),
    notaDeDebito: texto({}, "fiscal.pantalla.tipo_nota_de_debito"),
    cargarNotaDeCredito: texto({}, "compras.factura.cargar_nota_de_credito"),
    cargarNotaDeDebito: texto({}, "compras.notas.cargar_nota_de_debito"),
    vigente: texto({}, "compras.notas.vigente"),
    anulada: texto({}, "compras.orden.anulada"),
    anular: texto({}, "ventas.ticket.anular"),
    motivo: texto({}, "ventas.ticket.motivo"),
    cancelar: texto({}, "catalogo.accion.cancelar"),
    cerrar: texto({}, "vidriera.producto.cerrar"),
    todaviaSePuedeAcreditar: texto({}, "compras.notas.todavia_se_puede_acreditar"),
    tipo: texto({}, "compras.factura.tipo"),
    puntoDeVenta: texto({}, "fiscal.pantalla.rotulo_punto_de_venta"),
    darDeAltaOtroPuntoDeVenta: texto({}, "compras.factura.dar_de_alta_otro_punto_de_venta"),
    agregarPuntoDeVenta: texto({}, "compras.ficha.agregar_punto_de_venta"),
    numeroDelPuntoDeVenta: texto({}, "compras.ficha.numero_del_punto_de_venta"),
    declaralosEnLaFicha: texto({}, "compras.error.puntos_de_venta_donde"),
    sinConexion: texto({}, "conexion.no_se_puede_enviar"),
    numero: texto({}, "compras.recepcion.numero"),
    fecha: texto({}, "fiscal.pantalla.rotulo_fecha"),
    periodo: texto({}, "compras.factura.periodo"),
    avisoPeriodoTardio: texto({}, "compras.factura.aviso_periodo_tardio"),
    iva: texto({}, "compras.factura.iva"),
    sinIvaDiscriminado: texto({}, "compras.factura.sin_iva_discriminado"),
    neto: texto({}, "receta.ficha.neto"),
    totalDeLaNota: texto({}, "compras.notas.total_de_la_nota"),
    motivoDeLaDiferencia: texto({}, "compras.factura.motivo_de_la_diferencia"),
    ivaImpreso: Object.fromEntries(
      ["2.5", "5", "10.5", "21", "27"].map((a) => [
        a,
        texto({}, "compras.factura.iva_impreso", { alicuota: `${a.replace(".", ",")} %` }),
      ]),
    ),
    guardar: texto({}, "catalogo.accion.guardar"),
    enviando: texto({}, "conexion.enviando"),
    reintentar: texto({}, "estado.reintentar"),
    sinElegir: texto({}, "catalogo.dato.sin_elegir"),
    tituloDeLaLista: texto({}, "compras.factura.notas_de_credito"),
    facturaQueCorrige: texto({}, "compras.factura.factura_que_corrige"),
    sinNotas: texto({}, "fiscal.pantalla.sin_notas"),
    paginaSiguiente: texto({}, "fiscal.pantalla.listado_pagina_siguiente"),
    alicuotas: Object.fromEntries(
      Object.entries(CLAVE_DE_TEXTO_DE_LA_ALICUOTA).map(([a, clave]) => [a, texto({}, clave)]),
    ),
  };
}
