import type { Generated } from "kysely";

/**
 * Tabla de la cuenta corriente de clientes (0106): la ficha de habilitación del cliente a deber. Los importes (`numeric`) se leen y escriben como texto:
 * nunca `number`. La aplicación no escribe `id`, `moneda`, `estado` al alta, fechas ni versión (los fija la base); `estado`, `motivo_de_suspension`, `plazo_dias` y
 * `limite` son lo único que cambia después (privilegio por columna).
 */
export type CuentaDelClienteDb = {
  cuenta_del_cliente: {
    id: Generated<string>;
    empresa_id: string;
    parte_id: string;
    plazo_dias: number;
    limite: string;
    moneda: Generated<string>;
    estado: Generated<"HABILITADA" | "SUSPENDIDA">;
    motivo_de_suspension: string | null;
    clave_idempotencia: string;
    huella: string;
    habilitada_por: string;
    habilitada_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
  /** 0199 (C1): la marca de que una nota de crédito de venta ya se aplicó (o no tuvo efecto) a la cuenta del cliente. Solo inserción. */
  nota_de_credito_aplicada_a_cuenta: {
    id: Generated<string>;
    empresa_id: string;
    comprobante_id: string;
    resultado: "APLICADA" | "SIN_EFECTO";
    motivo_sin_efecto: string | null;
    ticket_id: string | null;
    /** 0210 (B): la factura cargada a cuenta que corrige la nota, si no es de un ticket. */
    factura_id: string | null;
    asignado: string;
    imputado: string;
    excedente: string;
    moneda: Generated<string>;
    asiento_id: string | null;
    excedente_asiento_id: string | null;
    aplicada_por: string;
    aplicada_en: Date;
    creado_en: Generated<Date>;
  };
  /** 0209 (A): la marca de que una factura emitida a mano ya se cargó (o no tuvo efecto) en la cuenta del cliente. Solo inserción. */
  factura_cargada_a_cuenta: {
    id: Generated<string>;
    empresa_id: string;
    comprobante_id: string;
    resultado: "CARGADA" | "SIN_EFECTO";
    motivo_sin_efecto: string | null;
    importe: string;
    moneda: Generated<string>;
    asiento_id: string | null;
    cargada_por: string;
    cargada_en: Date;
    creado_en: Generated<Date>;
  };
  comprobante_cargado_a_cuenta: {
    id: Generated<string>;
    empresa_id: string;
    comprobante_id: string;
    importe: string;
    moneda: Generated<string>;
    asiento_id: string;
    cargado_por: string;
    cargado_en: Date;
    creado_en: Generated<Date>;
  };
  /** 0211 (C): la compensación entre las dos cuentas de una parte: une el asiento A_COBRAR y el A_PAGAR. Solo inserción. */
  compensacion_de_saldo: {
    id: Generated<string>;
    empresa_id: string;
    clave: string;
    parte_id: string;
    importe: string;
    moneda: Generated<string>;
    referencia: string | null;
    huella: string;
    asiento_a_cobrar_id: string;
    asiento_a_pagar_id: string;
    registrada_por: string;
    registrada_en: Date;
    creado_en: Generated<Date>;
  };
};
