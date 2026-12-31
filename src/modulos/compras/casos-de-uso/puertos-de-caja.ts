/**
 * Los puertos que compras declara contra caja (el egreso de efectivo y las salidas que se marcan contra un gasto). Parte del contrato de compras:
 * `contrato.ts` los vuelve a exportar.
 */
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { SalidaParaMarcar } from "../dominio/marca-de-salida";
import type { Resultado } from "../../../primitivas/resultado/resultado";
import type { TxDeCompras, TxDeConsultasDeCompras } from "./transaccion";

/** Los motivos por los que caja no deja sacar o devolver el efectivo de un pago (los que caja distingue, traducidos a los códigos de compras). */
export type CodigoDeEgresoDeCaja =
  | "CAJA_NO_ENCONTRADA"
  | "CAJA_INACTIVA"
  | "CAJA_DE_OTRA_SUCURSAL"
  | "SIN_SESION_ABIERTA"
  | "CAJA_EN_CIERRE"
  | "JORNADA_DE_CAJA_NO_ABIERTA"
  | "CAJA_SIN_EFECTIVO_SUFICIENTE"
  | "EGRESO_DE_CAJA_RECHAZADO"
  | "EGRESO_DE_CAJA_NO_ANULABLE"
  | "CAJA_CERRADA_PARA_ANULAR"
  | "CLAVE_REUTILIZADA"
  | "SIN_PERMISO"
  // El módulo Caja no está activo (o está en solo lectura): no sale efectivo.
  | "MODULO_NO_ACTIVO"
  | "MODULO_EN_SOLO_LECTURA";

/** La caja quedaría bajo cero: no se escribió nada y se puede repetir confirmando (DEC-CAJ-169). El control y su nivel los decide Caja. */
export type AvisoDeCajaBajoCero = Readonly<{
  codigo: "CONTROL_REQUIERE_CONFIRMACION";
  control: string;
  /** Sin importe con el conteo ciego de la caja. */
  parametros?: Readonly<{ saldo: string }>;
}>;

/**
 * El puerto de egreso de efectivo que declara compras y IMPLEMENTA la composición con caja (E9 T10b, D-E9-7: compras no importa caja). Corre en la transacción del
 * pago y NO autoriza (el permiso es el de la acción de compras que paga o anula el pago). `registrar` saca el importe de la caja abierta indicada; `anular` devuelve
 * lo sacado con un registro nuevo (`anulacionId: null` si el pago no había salido de la caja). Sin sesión abierta falla cerrado con su código: se puede pagar por otro medio.
 */
export type EgresoDeCaja = Readonly<{
  registrar(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{
      cajaId: string;
      /**
       * La sucursal en la que se espera la caja (una caja de otra se rechaza). `null` SOLO para un GASTO (GS-3): no tiene una sucursal única, la plata sale de una caja de una sucursal dentro del alcance de quien
       * paga (no necesariamente una de las imputadas) y la composición toma la sucursal de la propia caja y la exige dentro de ese alcance.
       */
      sucursalId: string | null;
      pagoId: string;
      /** Texto decimal en pesos (`"2420.00"`). */
      importe: string;
      motivo: string;
      /** Lo que la persona confirmó al ver el aviso. No entra en la huella del pago. */
      confirmaciones?: readonly string[] | undefined;
    }>,
  ): Promise<
    Resultado<
      Readonly<{ movimientoId: string; yaExistia: boolean }>,
      CodigoDeEgresoDeCaja | AvisoDeCajaBajoCero
    >
  >;
  anular(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    /** Con `cajaId` (la del pago a cuenta) se exige que esa caja esté dentro del alcance de quien anula, como al sacar el efectivo; sin él (el atajo de la factura completa), como siempre. */
    entrada: Readonly<{ pagoId: string; motivo: string; cajaId?: string }>,
  ): Promise<Resultado<Readonly<{ anulacionId: string | null }>, CodigoDeEgresoDeCaja>>;
}>;

/** Las salidas de Caja con rubro que compras lee para marcarlas contra un gasto (GS-MARCA): la composición lo implementa con caja. Solo lecturas, sin nombres de terceros y sin autorizar. */
export type SalidasParaCompras = Readonly<{
  /** Las NO anuladas de ese importe exacto, de esas sucursales y a lo sumo `dias` de `fecha`, las más recientes primero (hasta `limite`). */
  candidatas(
    tx: TxDeCompras | TxDeConsultasDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{
      importe: string;
      sucursalIds: readonly string[];
      fecha: string;
      dias: number;
      limite: number;
    }>,
  ): Promise<readonly SalidaParaMarcar[]>;
  /** Una salida con rubro por su id, anulada o no; `null` si no existe en la empresa. */
  obtener(
    tx: TxDeCompras | TxDeConsultasDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ salidaId: string }>,
  ): Promise<SalidaParaMarcar | null>;
}>;
