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
  /** 0277: lo que el cliente ya debía al empezar. Una sola vigente por cliente; solo se anula. */
  saldo_inicial_del_cliente: {
    id: Generated<string>;
    empresa_id: string;
    parte_id: string;
    sucursal_id: string;
    importe: string;
    moneda: Generated<string>;
    asiento_id: string;
    clave_idempotencia: string;
    cargado_por: string;
    cargado_en: Date;
    anulado_por: Generated<string | null>;
    anulado_en: Generated<Date | null>;
    anulacion_asiento_id: Generated<string | null>;
    anulacion_clave: Generated<string | null>;
    motivo_de_anulacion: Generated<string | null>;
  };
  comprobante_cargado_a_cuenta: {
    id: Generated<string>;
    empresa_id: string;
    comprobante_id: string;
    importe: string;
    moneda: Generated<string>;
    /** `null` solo si los tickets incluidos cubren todo el total. */
    asiento_id: string | null;
    eleccion: "SIN_TICKETS" | "INCLUYE_TICKETS" | "DEUDA_NUEVA";
    tickets_pendientes: number;
    cargado_por: string;
    cargado_en: Date;
    creado_en: Generated<Date>;
  };
  /** 0242: los tickets a cuenta que una factura cargada incluye. Solo se sueltan (al anularla), nunca se borran. */
  ticket_de_comprobante_cargado: {
    id: Generated<string>;
    empresa_id: string;
    comprobante_id: string;
    ticket_id: string;
    importe: string;
    moneda: Generated<string>;
    vigente: Generated<boolean>;
    vinculado_por: string;
    vinculado_en: Date;
    soltado_por: string | null;
    soltado_en: Date | null;
    creado_en: Generated<Date>;
  };
  /** Tablas de otros módulos que esta lee (solo lectura) para saber qué tickets están sin facturar. */
  ticket: {
    id: Generated<string>;
    empresa_id: string;
    sucursal_id: string;
    numero: number;
    fecha_negocio: Date | string;
    estado: string;
    cargado_a_parte_id: string | null;
  };
  asiento_de_saldo: {
    id: Generated<string>;
    empresa_id: string;
    parte_id: string;
    clase: string;
    naturaleza: string;
    importe: string;
    origen_tipo: string;
    origen_id: string;
  };
  saldo_de_asiento: { empresa_id: string; asiento_id: string; anulado: boolean };
  documento_de_ticket: { empresa_id: string; ticket_id: string; vigente: boolean };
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
