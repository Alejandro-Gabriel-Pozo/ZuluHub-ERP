import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/** Los textos de «Cortesías» de ventas ya resueltos: casi todos son claves aprobadas de otras pantallas. */
export type TextosDeCortesias = Readonly<{
  sucursal: string;
  elegirSucursal: string;
  desde: string;
  hasta: string;
  aplicar: string;
  porPersona: string;
  detalle: string;
  vacio: string;
  sinSucursal: string;
  fecha: string;
  fechaYHora: string;
  persona: string;
  cortesias: string;
  producto: string;
  cantidad: string;
  ticket: string;
  sinNombre: string;
  numeroDeTicket: (numero: number) => string;
}>;

export function textosDeCortesias(): TextosDeCortesias {
  return {
    sucursal: texto({}, "sucursal.etiqueta"),
    elegirSucursal: texto({}, "sucursal.elegir"),
    desde: texto({}, "fiscal.pantalla.listado_rotulo_desde"),
    hasta: texto({}, "fiscal.pantalla.listado_rotulo_hasta"),
    aplicar: texto({}, "fiscal.pantalla.listado_aplicar"),
    porPersona: texto({}, "ventas.anulaciones.por_persona"),
    detalle: texto({}, "stock.accion.detalle"),
    vacio: texto({}, "catalogo.lista.sin_resultados"),
    sinSucursal: texto({}, "ventas.anulaciones.sin_sucursal"),
    fecha: texto({}, "fiscal.pantalla.rotulo_fecha"),
    fechaYHora: texto({}, "ventas.anulaciones.fecha_y_hora"),
    persona: texto({}, "clientes.lista.persona"),
    cortesias: texto({}, "cierre.control.cortesias"),
    producto: texto({}, "catalogo.opciones.producto"),
    cantidad: texto({}, "ventas.venta.cantidad"),
    ticket: texto({}, "ventas.anulaciones.ticket"),
    sinNombre: texto({}, "receta.ficha.sin_dato"),
    numeroDeTicket: (numero) => texto({}, "ventas.ticket.numero", { numero: String(numero) }),
  };
}
