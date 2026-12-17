import type { ConAlmacen } from "./adjuntos";
import type { ConEnvioDePedidos } from "./enviar-pedido-de-pago";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { Resultado } from "../../../primitivas/resultado/resultado";
import type { TipoDeCredito } from "../dominio/reintegro-de-proveedor";
import type { CodigoDelLibroDeProveedores, DependenciasDeCompras, TxDeCompras } from "./contrato";
import type { IngresoDeCaja } from "./ingreso-de-caja";

/** Lo que el libro rechaza de un reintegro además de lo que rechaza de cualquier asiento. */
export type CodigoDelLibroDeReintegros =
  | CodigoDelLibroDeProveedores
  | "CREDITO_NO_ENCONTRADO"
  | "CREDITO_NO_REINTEGRABLE"
  | "REINTEGRO_NO_ENCONTRADO"
  | "REINTEGRO_YA_ANULADO";

/** Un crédito del pedido: de dónde sale (un pago a cuenta o una nota) y cuánto se reintegra de él (texto decimal en pesos, mayor que cero). */
export type CreditoAReintegrar = Readonly<{
  tipo: TipoDeCredito;
  id: string;
  orden: number;
  importe: string;
}>;

/**
 * El puerto del libro de saldos para el reintegro del proveedor (Compras CP-4a): compras lo declara y la composición lo implementa con `saldos_de_partes` (compras no importa el libro). Corre en la transacción del reintegro y NO
 * autoriza (el permiso es el del caso de uso). Vive aparte de `LibroDeProveedores` para no crecer `contrato.ts`.
 */
export type LibroDeReintegros = Readonly<{
  /**
   * El asiento `REINTEGRO_DE_PROVEEDOR` (+) por el total, con el reparto por sucursal que heredan los créditos, imputado contra cada crédito pedido (el crédito resta, el reintegro suma), en el orden de `creditos`. Cada crédito tiene que ser
   * del proveedor, estar vigente, ser reintegrable (la regla única `esCreditoReintegrable`) y tener abierto lo que se pide: el tope lo impone la base (dos reintegros a la vez que juntos pasan lo abierto: uno falla con
   * `APLICACION_EXCEDE_LO_DISPONIBLE`). Las claves salen del reintegro: repetir devuelve lo hecho. Devuelve los centros de costo del asiento, para el alcance de quien opera.
   */
  registrarReintegro(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{
      reintegroId: string;
      proveedorId: string;
      /** Texto decimal en pesos: lo reintegrado (la suma de los créditos). */
      total: string;
      creditos: readonly CreditoAReintegrar[];
      hechoEn: Date;
    }>,
  ): Promise<
    Resultado<Readonly<{ centros: readonly (string | null)[] }>, CodigoDelLibroDeReintegros>
  >;
  /** El espejo del asiento del reintegro: deshace sus imputaciones (el crédito vuelve a estar abierto) y no borra nada. Sin asiento falla cerrado (`REINTEGRO_NO_ENCONTRADO`). */
  anularReintegro(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ reintegroId: string }>,
  ): Promise<Resultado<null, CodigoDelLibroDeReintegros>>;
  /** Los centros de costo del asiento de un reintegro (el alcance de quien lo repite o lo anula). Sin asiento falla cerrado. */
  centrosDeCostoDelReintegro(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ reintegroId: string }>,
  ): Promise<Resultado<readonly (string | null)[], CodigoDelLibroDeReintegros>>;
}>;

/** Lo que reciben los casos de uso del reintegro: las dependencias de compras más el puerto del libro del reintegro y el del ingreso de efectivo a la caja (CP-4b). Sin ese puerto el efectivo no entra a ninguna caja y un reintegro en efectivo se rechaza (nace cerrado). */
export type DependenciasDeReintegros = DependenciasDeCompras &
  ConAlmacen &
  ConEnvioDePedidos &
  Readonly<{ libroDeReintegros: LibroDeReintegros; ingresoDeCaja?: IngresoDeCaja | undefined }>;
