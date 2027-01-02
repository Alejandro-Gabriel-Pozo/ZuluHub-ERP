import {
  crearCasosDeUsoDeVentas,
  crearConsultaDePlatosCompartidosAnulados,
  crearConsultaDeStockNoDescontado,
  crearConsultasDeServicio,
  crearConsultasDeVentas,
} from "../modulos/ventas/publico";
import { crearCuentaCorrienteDeVentas } from "./cuenta-corriente-de-ventas";
import {
  crearCuentaDeEstadiaDeVentas,
  crearHabitacionDelTicket,
} from "./cuenta-de-estadia-de-ventas";
import { crearFacturadorDeTickets } from "./facturacion-de-tickets";
import { crearMesaDelTicket } from "./mesa-del-ticket";
import { crearCuotasDeAbonoDeVentas } from "./cuotas-de-abono-de-ventas";
import { perezoso } from "./perezoso";
import { crearLecturaDeStockNoDescontado, crearStockDeVentas } from "./stock-de-ventas";
import type { BaseDeWeb } from "./web-base";

export function armarWebDeVentas({ conexiones, reglas }: BaseDeWeb) {
  return {
    /**
     * Ventas (E4): abrir, cargar, anular y cerrar la cuenta y anular el ticket, cada uno con SU acción. El módulo sigue `en_desarrollo`: el
     * guard rechaza todo con `MODULO_EN_DESARROLLO` hasta que el dueño lo pase a disponible.
     */
    casosDeUsoDeVentas: perezoso(() =>
      crearCasosDeUsoDeVentas({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
        // Facturar un ticket (E1 §3.4): la composición es el único lugar donde ventas y fiscal se tocan.
        facturador: crearFacturadorDeTickets(reglas),
        // Descontar y devolver stock al cerrar y anular un ticket (E5-T12): la composición es el único lugar donde ventas y stock se tocan.
        stock: crearStockDeVentas(reglas),
        // Cargar la venta a la cuenta corriente del cliente y anular ese cargo (CC-2): la composición es el único lugar donde ventas y cuenta_corriente se tocan.
        cuentaCorriente: crearCuentaCorrienteDeVentas(reglas),
        // Cargar la venta a la habitación de un huésped (DEC-RES-101): acá se tocan ventas y reservas.
        cuentaDeEstadia: crearCuentaDeEstadiaDeVentas(),
        cuotasDeAbono: crearCuotasDeAbonoDeVentas(),
      }),
    ),
    consultasDeVentas: perezoso(() =>
      crearConsultasDeVentas({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
        facturador: crearFacturadorDeTickets(reglas),
        habitacionDelTicket: crearHabitacionDelTicket(),
        mesaDelTicket: crearMesaDelTicket(),
      }),
    ),
    /** Lo que la venta cobrada no pudo descontar de stock: lo lee quien cobra (DEC-STK-034). */
    consultaDeStockNoDescontado: perezoso(() =>
      crearConsultaDeStockNoDescontado({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
        stock: crearLecturaDeStockNoDescontado(reglas),
      }),
    ),
    /** Los platos compartidos de tickets anulados, para corregir con un ajuste (DEC-STK-031). */
    consultaDePlatosCompartidosAnulados: perezoso(() =>
      crearConsultaDePlatosCompartidosAnulados({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
      }),
    ),
    /** La factura de una estadía (P2): la vista previa y la emisión corren en la transacción compuesta. */
    facturaDeEstadia: () => ({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    /** Las lecturas del servicio de la sucursal (SAL-SRV): el abierto, la lista y el detalle. */
    consultasDeServicio: perezoso(() =>
      crearConsultasDeServicio({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
        habitacionDelTicket: crearHabitacionDelTicket(),
      }),
    ),
  };
}
