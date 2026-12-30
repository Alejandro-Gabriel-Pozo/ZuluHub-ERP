import type { ConAlmacen } from "../casos-de-uso/adjuntos";
import type { DependenciasDeConsultasDeCompras } from "../casos-de-uso/contrato";
import type { ControlDeStockParaComprar } from "../casos-de-uso/control-de-stock-para-comprar";
import { crearLector, crearLectorConSnapshot } from "./comun";
import { armarConsultasDeCompras } from "./compras";
import { armarConsultasDeConciliacion } from "./conciliacion";
import { armarConsultasDeDevoluciones } from "./devoluciones";
import { armarConsultasDeNotasDeCredito } from "./notas-de-credito";
import { armarConsultasDeDiferencias } from "./diferencias";
import { armarConsultasDeFicha } from "./ficha";
import { armarConsultasParaComprar } from "./consultas-para-comprar";
import { armarConsultasDeNivel } from "./nivel";
import { armarConsultasDeOrdenes } from "./ordenes";
import { armarConsultasDeReemplazo } from "./reemplazo";
import { armarConsultasDeGastos } from "./gastos";
import { armarConsultasDeSalidasDeUnGasto } from "./salidas-de-un-gasto";
import { armarConsultasDeRubrosDeGasto } from "./rubros-de-gasto";
import { armarConsultasDeAdjuntos } from "./adjuntos";
import { armarConsultasDeAvisosDeLaFactura } from "./avisos-de-la-factura";
import { armarConsultasDePedidosDePago } from "./pedidos-de-pago";
import { armarConsultasDeCuentasBancarias } from "./cuentas-bancarias";
import { armarConsultasDeRespuestasDePedidos } from "./respuestas-de-pedidos";
import { armarConsultasDelRastro } from "./rastro-de-la-factura";
import { armarConsultasDePagosACuenta } from "./pagos-a-cuenta";
import { armarConsultasDelLibroIva } from "./libro-iva";
import { armarConsultasDeDatosFiscales } from "./datos-fiscales";
import { armarConsultasDelGastoPorRubro } from "./gasto-por-rubro";
import type { SalidasDelInformeDeGasto } from "../casos-de-uso/salidas-del-informe-de-gasto";

/**
 * Las consultas por pantalla de compras (ADR-005): solo lectura (`read committed`), cada una pide su acción al guard dentro de su transacción. Una fila de
 * otra empresa es indistinguible de una que no existe (la RLS).
 */
export function crearConsultasDeCompras(
  d: DependenciasDeConsultasDeCompras &
    Readonly<{ controlDeStock?: ControlDeStockParaComprar | undefined }> &
    ConAlmacen,
  /** La lectura de las salidas de Caja del informe de gasto (GS-4): la composición lo implementa con caja. */
  salidasDelInforme?: SalidasDelInformeDeGasto,
) {
  const leer = crearLector(d);
  return {
    ...armarConsultasDeFicha(leer),
    ...armarConsultasDeCompras(leer),
    ...armarConsultasParaComprar(leer, d.controlDeStock),
    ...armarConsultasDeConciliacion(leer),
    ...armarConsultasDeNivel(leer),
    ...armarConsultasDeOrdenes(leer),
    ...armarConsultasDeDevoluciones(leer),
    ...armarConsultasDeNotasDeCredito(leer),
    ...armarConsultasDeReemplazo(leer),
    ...armarConsultasDeDiferencias(leer),
    ...armarConsultasDeRubrosDeGasto(leer),
    ...armarConsultasDeGastos(leer),
    ...armarConsultasDeSalidasDeUnGasto(leer, d.salidasDeCaja),
    ...armarConsultasDePagosACuenta(leer, d.libroDeProveedores),
    ...armarConsultasDeAdjuntos(leer, d),
    ...armarConsultasDeAvisosDeLaFactura(leer),
    ...armarConsultasDePedidosDePago(leer, d.libroDeProveedores),
    ...armarConsultasDeRespuestasDePedidos(leer, d),
    ...armarConsultasDeCuentasBancarias(leer),
    ...armarConsultasDelRastro(leer, d),
    ...armarConsultasDelLibroIva(leer),
    ...armarConsultasDeDatosFiscales(leer),
    ...armarConsultasDelGastoPorRubro(crearLectorConSnapshot(d), salidasDelInforme),
  };
}

export type ConsultasDeCompras = ReturnType<typeof crearConsultasDeCompras>;
