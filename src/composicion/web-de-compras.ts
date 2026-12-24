import { randomBytes } from "node:crypto";
import { crearCasosDeUsoDeCompras, crearConsultasDeCompras } from "../modulos/compras/publico";
import { crearPuertosDeStock } from "../modulos/stock/publico";
import type { AlmacenDeArchivos } from "../puertos/almacen-de-archivos";
import { crearCuentaDelProveedor } from "./cuenta-del-proveedor";
import { crearControlDeStockParaComprar } from "./control-de-stock-para-comprar";
import { crearEgresoDeCaja } from "./egreso-de-caja";
import { crearIngresoDeCaja } from "./ingreso-de-caja";
import { crearIvaDeLaEmpresa } from "./iva-de-la-empresa";
import { crearLibroDeProveedores } from "./libro-de-proveedores";
import { crearLibroDeReintegros } from "./reintegro-en-el-libro";
import { perezoso } from "./perezoso";
import { crearSalidasDelInformeDeGasto } from "./salidas-del-informe-de-gasto";
import { crearSalidasParaCompras } from "./salidas-para-compras";
import type { BaseDeWeb } from "./web-base";

export function armarWebDeCompras({ conexiones, reglas }: BaseDeWeb) {
  /**
   * El almacén de los adjuntos, perezoso: las cuatro variables `PEDERNAL_R2_*` se piden la primera vez que alguien sube o baja un archivo. Sin ellas el resto de Compras anda igual y el adjunto falla
   * cerrado (el caso de uso lo traduce a `ALMACEN_NO_DISPONIBLE`).
   */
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
     * Compras (E9, N1 y N2): la ficha del proveedor, «Comprar y recibir» con su factura y su pago, anular, el nivel y las consultas, cada uno con SU acción de
     * `compras`. Los puertos de stock (la entrada por origen, los artículos controlados y la existencia) los arma esta composición y compras los recibe:
     * es el único lugar donde se tocan los dos módulos.
     */
    casosDeUsoDeCompras: perezoso(() =>
      crearCasosDeUsoDeCompras({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
        stock: crearPuertosDeStock({ reglas }),
        egresoDeCaja: crearEgresoDeCaja(reglas),
        ingresoDeCaja: crearIngresoDeCaja(reglas),
        salidasDeCaja: crearSalidasParaCompras(),
        libroDeProveedores: crearLibroDeProveedores(),
        almacen,
        // El secreto de la dirección de respuesta de un pedido de pago: 128 bits al azar en hexadecimal (el módulo no usa azar).
        tokenDeRespuesta: () => randomBytes(16).toString("hex"),
        libroDeReintegros: crearLibroDeReintegros(),
        ivaDeLaEmpresa: crearIvaDeLaEmpresa(),
      }),
    ),
    consultasDeCompras: perezoso(() =>
      crearConsultasDeCompras(
        {
          transacciones: conexiones.transaccionesDeApp(),
          reglas,
          libroDeProveedores: crearLibroDeProveedores(),
          almacen,
          salidasDeCaja: crearSalidasParaCompras(),
          controlDeStock: crearControlDeStockParaComprar(reglas),
        },
        crearSalidasDelInformeDeGasto(),
      ),
    ),
    /** La cuenta del proveedor desde el libro (lo que se debe y lo que queda a favor): una lectura que cruza compras y el libro, por eso vive en la composición. */
    cuentaDelProveedor: perezoso(() =>
      crearCuentaDelProveedor({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
  };
}
