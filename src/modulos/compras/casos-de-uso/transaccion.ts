/** La transacción de compras (la de escritura y la de consultas). Parte del contrato de compras: `contrato.ts` las vuelve a exportar. */
import type { RepositorioDePresentaciones, RepositorioDeProductos } from "../../catalogo/publico";
import type { RepositoriosDeClientes } from "../../clientes/publico";
import type { TxDeStock } from "../../stock/publico";
import type { RepositoriosDeCompras } from "../persistencia/repositorios-de-compras";

/**
 * Lo que recibe el trabajo de una transacción de compras (ADR-004): los repositorios de compras, el directorio de partes (los proveedores son partes) y todo lo de stock (sucursal, auditoría, autorización,
 * estado de la empresa y los repositorios con que stock registra la entrada: la compra y su entrada de stock son UNA transacción). La composición lo arma sobre la conexión de la transacción.
 */
export type TxDeCompras = TxDeStock &
  RepositoriosDeCompras &
  RepositoriosDeClientes &
  /** Las presentaciones son del catálogo (X5): compras las lee por su repositorio, nunca por SQL a la tabla. */
  Readonly<{ presentacionesDeProducto: RepositorioDePresentaciones }>;

/** Lo que reciben las consultas: transacciones de solo lectura con la autorización y los repositorios (que solo leen). */
export type TxDeConsultasDeCompras = Pick<TxDeStock, "autorizacion"> &
  RepositoriosDeCompras &
  RepositoriosDeClientes &
  Readonly<{
    presentacionesDeProducto: RepositorioDePresentaciones;
    /** Solo la lista del catálogo: «productos para comprar» busca con la MISMA regla de nombre que el catálogo (una regla, un lugar). */
    productos: Pick<RepositorioDeProductos, "listar" | "obtener">;
  }>;
