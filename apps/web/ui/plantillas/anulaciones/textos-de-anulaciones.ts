import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/** Los textos de «Anulaciones» ya resueltos. No se arma ninguno nuevo: los propios son `ventas.anulaciones.*` (DEC-IDE-015, DEC-PAN-146 y DEC-PAN-148) y el resto reutiliza claves ya aprobadas. */
export type TextosDeAnulaciones = Readonly<{
  titulo: string;
  sucursal: string;
  elegirSucursal: string;
  desde: string;
  hasta: string;
  aplicar: string;
  porPersona: string;
  porProducto: string;
  detalle: string;
  nota: string;
  vacio: string;
  fechaYHora: string;
  persona: string;
  producto: string;
  cantidad: string;
  anulaciones: string;
  sinSucursal: string;
  importe: string;
  motivo: string;
  mesaOTicket: string;
  cuentaMostrada: string;
  aCuentaCorriente: string;
  estado: string;
  quePaso: string;
  volvio: string;
  sePerdio: string;
  sinDato: string;
  sinEnviar: string;
  enviado: string;
  cuenta: string;
  ticket: string;
  sinNombre: string;
  numeroDeMesa: (numero: number) => string;
  numeroDeTicket: (numero: number) => string;
}>;

/** Sin el módulo «salon» no hay mesas: la columna del lugar es solo la del ticket. */
export function textosDeAnulaciones(conMesas = true): TextosDeAnulaciones {
  return {
    titulo: texto({}, "cierre.control.anulaciones"),
    sucursal: texto({}, "sucursal.etiqueta"),
    elegirSucursal: texto({}, "sucursal.elegir"),
    desde: texto({}, "fiscal.pantalla.listado_rotulo_desde"),
    hasta: texto({}, "fiscal.pantalla.listado_rotulo_hasta"),
    aplicar: texto({}, "fiscal.pantalla.listado_aplicar"),
    porPersona: texto({}, "ventas.anulaciones.por_persona"),
    porProducto: texto({}, "ventas.anulaciones.por_producto"),
    detalle: texto({}, "stock.accion.detalle"),
    nota: texto({}, "ventas.anulaciones.nota"),
    vacio: texto({}, "ventas.anulaciones.vacio"),
    fechaYHora: texto({}, "ventas.anulaciones.fecha_y_hora"),
    persona: texto({}, "clientes.lista.persona"),
    producto: texto({}, "catalogo.opciones.producto"),
    cantidad: texto({}, "ventas.venta.cantidad"),
    anulaciones: texto({}, "cierre.control.anulaciones"),
    sinSucursal: texto({}, "ventas.anulaciones.sin_sucursal"),
    importe: texto({}, "ventas.cobro.importe"),
    motivo: texto({}, "ventas.ticket.motivo"),
    mesaOTicket: texto(
      {},
      conMesas ? "ventas.anulaciones.mesa_o_ticket" : "ventas.anulaciones.ticket",
    ),
    cuentaMostrada: texto({}, "ventas.anulaciones.cuenta_mostrada"),
    aCuentaCorriente: texto({}, "ventas.anulaciones.a_cuenta_corriente"),
    estado: texto({}, "fiscal.pantalla.listado_rotulo_estado"),
    quePaso: texto({}, "ventas.anulaciones.que_paso"),
    volvio: texto({}, "comandas.texto.anulacion_volvio"),
    sePerdio: texto({}, "comandas.texto.anulacion_se_perdio"),
    sinDato: texto({}, "receta.ficha.sin_dato"),
    sinEnviar: texto({}, "compras.pedidos_de_pago.sin_enviar"),
    enviado: texto({}, "presupuestos.estado.enviado"),
    cuenta: texto({}, "ventas.anulaciones.cuenta"),
    ticket: texto({}, "ventas.anulaciones.ticket"),
    sinNombre: texto({}, "receta.ficha.sin_dato"),
    numeroDeMesa: (numero) =>
      texto({}, "salon.texto.admin_mesa_numero", { numero: String(numero) }),
    numeroDeTicket: (numero) => texto({}, "ventas.ticket.numero", { numero: String(numero) }),
  };
}
