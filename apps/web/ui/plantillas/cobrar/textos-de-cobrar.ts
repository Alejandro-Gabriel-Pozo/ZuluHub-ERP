import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Los textos de la hoja de COBRAR ya resueltos (`ventas.cobro.*` y `ventas.ticket.*`, cada uno con su fuente en `catalogo-ventas.ts`). Aparte del modelo para que cada archivo sea chico.
 * Acá no se arma ningún texto nuevo: se eligen los aprobados.
 */

export type TextosDeCobrar = Readonly<{
  cobrar: string;
  cobrado: string;
  total: string;
  medio: string;
  importe: string;
  cuentaDeCobro: string;
  sinElegir: string;
  vuelto: string;
  faltaCobrar: string;
  cobroCompleto: string;
  sobran: string;
  importeNoValido: string;
  abrirLaCaja: string;
  /** El mostrador de un hotel sin caja abierta. */
  abrirLaCajaConHabitaciones: string;
  /** «Todavía no hay una caja en esta sucursal.» (DEC-CAJ-105): la sucursal no tiene ninguna caja creada. */
  sinCaja: string;
  agregarOtroMedio: string;
  quitar: string;
  titulo: string;
  volverALaCuenta: string;
  resultado: string;
  noSePudo: string;
  ultimoNoFigura: string;
  noSePudoRevisar: string;
  reintentar: string;
  ticketsDelDia: string;
  volverAlCobro: string;
  abrirCaja: string;
  cupon: string;
  ultimos4: string;
  marca: string;
  cuotas: string;
  dni: string;
  opcional: string;
  anular: string;
  /** VFCP-9: la hoja de anular un ticket COBRADO (anula y devuelve el dinero en la misma operación). */
  anularYDevolver: string;
  anularParteDividida: string;
  anularSinRespuesta: string;
  anularMesaEntera: string;
  paraVolverACobrarla: string;
  platoCompartidoStock: string;
  reversoEnPosnet: string;
  devueltoEnParteAntes: string;
  ventaCompensadaConAcceso: string;
  seDevuelveEnCaja: string;
  abrirLaCajaParaDevolver: string;
  caja: string;
  motivo: string;
  motivoObligatorio: string;
  anulado: string;
  imprimirTicket: string;
  ticketDelCliente: string;
  imprimir: string;
  volver: string;
  nuevaVenta: string;
  cancelar: string;
  confirmar: string;
  noPermitido: string;
  cajaEnCierre: string;
  diaEnCierre: string;
  diaCerrado: string;
  enviando: string;
  sinConexion: string;
  noSePuedeEnviar: string;
  verificando: string;
  cerrar: string;
}>;

/** Los textos de la hoja ya resueltos. Reutiliza los aprobados que ya tienen clave en otro módulo cuando son el mismo texto y la misma función («Sin elegir», «Cerrar», los de conexión). */
export function textosDeCobrar(): TextosDeCobrar {
  return {
    cobrar: texto({}, "ventas.cobro.cobrar"),
    cobrado: texto({}, "ventas.cobro.cobrado"),
    total: texto({}, "ventas.venta.total"),
    medio: texto({}, "ventas.cobro.medio"),
    importe: texto({}, "ventas.cobro.importe"),
    cuentaDeCobro: texto({}, "ventas.cobro.cuenta_de_cobro"),
    sinElegir: texto({}, "catalogo.dato.sin_elegir"),
    vuelto: texto({}, "ventas.cobro.vuelto"),
    faltaCobrar: texto({}, "ventas.cobro.falta_cobrar"),
    cobroCompleto: texto({}, "ventas.cobro.cobro_completo"),
    sobran: texto({}, "ventas.cobro.sobran"),
    importeNoValido: texto({}, "ventas.cobro.importe_no_valido"),
    abrirLaCaja: texto({}, "ventas.cobro.abri_la_caja"),
    abrirLaCajaConHabitaciones: texto({}, "ventas.habitacion.abri_la_caja"),
    sinCaja: texto({}, "caja.configuracion.falta_caja"),
    agregarOtroMedio: texto({}, "ventas.cobro.agregar_otro_medio"),
    quitar: texto({}, "ventas.venta.quitar"),
    titulo: texto({}, "ventas.cobro.titulo"),
    volverALaCuenta: texto({}, "ventas.cobro.volver_a_la_cuenta"),
    resultado: texto({}, "ventas.cobro.resultado"),
    noSePudo: texto({}, "ventas.cobro.no_se_pudo"),
    ultimoNoFigura: texto({}, "ventas.cobro.ultimo_no_figura"),
    noSePudoRevisar: texto({}, "ventas.cobro.no_se_pudo_revisar"),
    reintentar: texto({}, "estado.reintentar"),
    ticketsDelDia: texto({}, "ventas.tickets.titulo"),
    volverAlCobro: texto({}, "ventas.cobro.volver_al_cobro"),
    abrirCaja: texto({}, "caja.sesion.abrir"),
    cupon: texto({}, "ventas.cobro.dato.cupon"),
    ultimos4: texto({}, "ventas.cobro.dato.ultimos4"),
    marca: texto({}, "ventas.cobro.dato.marca"),
    cuotas: texto({}, "ventas.cobro.dato.cuotas"),
    dni: texto({}, "ventas.cobro.dato.dni"),
    opcional: texto({}, "ventas.cobro.dato.opcional"),
    anular: texto({}, "ventas.ticket.anular"),
    anularYDevolver: texto({}, "ventas.ticket.anular_y_devolver"),
    anularParteDividida: texto({}, "ventas.ticket.anular_parte_dividida"),
    anularSinRespuesta: texto({}, "ventas.ticket.anular_sin_respuesta"),
    anularMesaEntera: texto({}, "ventas.ticket.anular_mesa_entera"),
    paraVolverACobrarla: texto({}, "ventas.ticket.para_volver_a_cobrarla"),
    platoCompartidoStock: texto({}, "ventas.ticket.plato_compartido_stock"),
    devueltoEnParteAntes: texto({}, "ventas.ticket.devuelto_en_parte_antes"),
    ventaCompensadaConAcceso: texto({}, "ventas.ticket.venta_compensada_con_acceso"),
    seDevuelveEnCaja: texto({}, "ventas.ticket.se_devuelve_en_caja"),
    abrirLaCajaParaDevolver: texto({}, "ventas.ticket.abrir_la_caja_para_devolver"),
    reversoEnPosnet: texto({}, "ventas.ticket.reverso_en_posnet"),
    caja: texto({}, "caja.pantalla.titulo"),
    motivo: texto({}, "ventas.ticket.motivo"),
    motivoObligatorio: texto({}, "ventas.ticket.motivo_obligatorio"),
    anulado: texto({}, "ventas.ticket.anulado"),
    imprimirTicket: texto({}, "ventas.ticket.imprimir_ticket"),
    ticketDelCliente: texto({}, "ventas.ticket.del_cliente"),
    imprimir: texto({}, "ventas.ticket.imprimir"),
    volver: texto({}, "ventas.ticket.volver"),
    nuevaVenta: texto({}, "ventas.venta.nueva"),
    cancelar: texto({}, "ventas.venta.cancelar"),
    confirmar: texto({}, "ventas.venta.validar"),
    noPermitido: texto({}, "ventas.error.accion_no_permitida"),
    cajaEnCierre: texto({}, "ventas.error.caja_en_cierre"),
    diaEnCierre: texto({}, "cierre.error.en_cierre"),
    diaCerrado: texto({}, "cierre.error.cerrada"),
    enviando: texto({}, "conexion.enviando"),
    sinConexion: texto({}, "conexion.sin_conexion"),
    noSePuedeEnviar: texto({}, "conexion.no_se_puede_enviar"),
    verificando: texto({}, "conexion.verificando"),
    cerrar: texto({}, "vidriera.producto.cerrar"),
  };
}

/** «Ticket N.º 12». */
export const rotuloDelTicket = (numero: number): string =>
  texto({}, "ventas.ticket.numero", { numero: String(numero) });

/** «Quedó stock en negativo en: Papas, Queso» (DEC-STK-025): los nombres tal como los dio el servidor, separados por comas. */
export const avisoDeExistenciaNegativa = (articulos: readonly string[]): string =>
  texto({}, "stock.excepciones.aviso", { articulos: articulos.join(", ") });

/** «No descontó stock de: Salsa casera (sin artículo ni receta)» (DEC-STK-026): los nombres tal como los dio el servidor, separados por comas. */
export const avisoDeConsumoSinCobertura = (insumos: readonly string[]): string =>
  texto({}, "stock.cobertura.al_vender", { insumos: insumos.join(", ") });

/** Con muchos productos el aviso empujaba «Nueva venta» fuera de la pantalla del teléfono: se nombran estos y el resto se cuenta. */
const NOMBRES_EN_EL_AVISO = 5;
const losPrimerosYElResto = (productos: readonly string[]): string => {
  const primeros = productos.slice(0, NOMBRES_EN_EL_AVISO).join(", ");
  const resto = productos.length - NOMBRES_EN_EL_AVISO;
  return resto > 0
    ? `${primeros} ${texto({}, "stock.cobertura.y_mas", { cantidad: String(resto) })}`
    : primeros;
};

/** «No se descontó stock de: Milanesa. …» (dueño, 29/12/2026): qué pasó, qué se puede hacer y quién lo resuelve. */
export const avisoDeStockNoDescontado = (productos: readonly string[]): string =>
  texto({}, "stock.cobertura.no_descontado", { productos: losPrimerosYElResto(productos) });

/** «El stock volvió a productos ocultos: Milanesa. …» (DEC-STK-041): sirve para uno o varios. */
export const avisoDeStockAOcultos = (productos: readonly string[]): string =>
  texto({}, "ventas.ticket.stock_a_oculto", { productos: losPrimerosYElResto(productos) });

/** El rótulo de un dato: «Cupón (opcional)», como en la maqueta de los datos del cobro (el texto «(opcional)» ya lleva sus paréntesis). */
export const rotuloDeUnDato = (dato: string, opcional: string): string => `${dato} ${opcional}`;

/**
 * El aviso de la hoja «Anular» de una venta a cuenta con pagos (dueño, 26 y 29/12/2026): quien llama manda los importes con `formatearImporteSinCortes`. `pagado` llega solo cuando queda menos
 * que lo pagado.
 */
export function avisoDeLoQueQuedaAFavor(disponible: string, pagado?: string): string {
  return pagado === undefined
    ? texto({}, "ventas.ticket.anular_queda_a_favor", { importe: disponible })
    : texto({}, "ventas.ticket.anular_queda_a_favor_en_parte", { importe: pagado, disponible });
}
