import { crearCasosDeUsoDeAbonos, crearCobroDeAbonos } from "../modulos/abonos/publico";
import { crearStockDeVentas } from "./stock-de-ventas";
import { perezoso } from "./perezoso";
import type { BaseDeWeb } from "./web-base";

export function armarWebDeAbonos({ conexiones, reglas }: BaseDeWeb) {
  return {
    /** Abonos (alta y baja), con SU acción (guard primero). El módulo está «en desarrollo»: mientras no se abra, el guard rechaza todo. Su repositorio llega en la transacción por `tx-de-modulos.ts`. */
    casosDeUsoDeAbonos: perezoso(() =>
      crearCasosDeUsoDeAbonos({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    /** Cobrar una cuota en caja: la venta, la caja y el stock en la misma transacción. */
    cobroDeAbonos: perezoso(() =>
      crearCobroDeAbonos({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
        stock: crearStockDeVentas(reglas),
      }),
    ),
  };
}
