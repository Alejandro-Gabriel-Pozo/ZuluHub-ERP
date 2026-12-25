import {
  crearCasosDeUsoDePresupuestos,
  crearConsultasDePresupuestos,
} from "../modulos/presupuestos/publico";
import type { AlmacenDeArchivos } from "../puertos/almacen-de-archivos";
import { armarPdfDePresupuesto } from "./pdf-de-presupuesto-web";
import { perezoso } from "./perezoso";
import type { BaseDeWeb } from "./web-base";

export function armarWebDePresupuestos({ conexiones, reglas }: BaseDeWeb) {
  // Las imágenes de la plantilla: perezoso, las variables `PEDERNAL_R2_*` se piden recién al usarlo y sin ellas cierra (`ALMACEN_NO_DISPONIBLE`).
  const almacen: AlmacenDeArchivos = {
    guardar: (pedido) => conexiones.almacenDeArchivos().guardar(pedido),
    leer: (pedido) => conexiones.almacenDeArchivos().leer(pedido),
    firmarSubida: (pedido) => conexiones.almacenDeArchivos().firmarSubida(pedido),
    firmarDescarga: (pedido) => conexiones.almacenDeArchivos().firmarDescarga(pedido),
    verificar: (pedido) => conexiones.almacenDeArchivos().verificar(pedido),
    copiarSiCoincide: (pedido) => conexiones.almacenDeArchivos().copiarSiCoincide(pedido),
  };
  return {
    /**
     * Presupuestos (P2 y P3): los casos de uso y las consultas, cada uno con SU acción (guard primero). El módulo está «en desarrollo»: mientras no se abra, el guard rechaza todo. Sus repositorios
     * llegan en la transacción por `tx-de-modulos.ts`.
     */
    casosDeUsoDePresupuestos: perezoso(() =>
      crearCasosDeUsoDePresupuestos({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
        almacen,
        armarPdf: armarPdfDePresupuesto,
      }),
    ),
    consultasDePresupuestos: perezoso(() =>
      crearConsultasDePresupuestos({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
        almacen,
        armarPdf: armarPdfDePresupuesto,
      }),
    ),
  };
}
