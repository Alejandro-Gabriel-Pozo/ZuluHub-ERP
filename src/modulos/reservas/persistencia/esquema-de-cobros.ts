import type { Generated } from "kysely";

/** Las tablas del cobro de la seña y lo que cuelga de él (0259, 0288 y 0310). Parte de `esquema.ts`. */
export type EsquemaDeCobros = {
  /** 0259: el vínculo de cada cobro de seña con su estadía. El importe es el del ingreso de Caja. */
  cobro_de_reserva: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    estadia_id: string;
    cliente_parte_id: string;
    ingreso_id: string;
    asiento_id: string;
    huella: string;
    cobrado_por: string;
    cobrado_en: Date;
    creado_en: Generated<Date>;
    /** 0311: lo pone la base según el estado y la salida de la estadía al cobrar. */
    tipo: Generated<"SENA" | "PAGO">;
  };
  /** 0288: la anulación de un cobro de seña (solo alta; una por cobro). */
  anulacion_de_cobro_de_reserva: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    estadia_id: string;
    cobro_id: string;
    motivo: string;
    anulado_por: string;
    anulado_en: Date;
    creado_en: Generated<Date>;
  };
  /** 0310: una devolución (total o parcial) de un cobro de seña (solo alta). */
  devolucion_de_cobro_de_reserva: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    estadia_id: string;
    cobro_id: string;
    movimiento_de_dinero_id: string;
    asiento_id: string;
    motivo: string;
    huella: string;
    devuelto_por: string;
    devuelto_en: Date;
    creado_en: Generated<Date>;
  };
  /** 0312: retener o dejar a favor la seña de una cancelada o no presentada (solo alta). */
  resolucion_de_sena: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    estadia_id: string;
    cobro_id: string;
    tipo: "RETENCION" | "A_FAVOR";
    importe: string;
    moneda: Generated<string>;
    propuesto: string;
    motivo: string | null;
    asiento_id: string | null;
    huella: string;
    resuelto_por: string;
    resuelto_en: Date;
    creado_en: Generated<Date>;
  };
  /** 0312: la anulación de una resolución (solo alta; una por resolución). */
  anulacion_de_resolucion_de_sena: {
    id: string;
    empresa_id: string;
    resolucion_id: string;
    asiento_id: string | null;
    motivo: string;
    anulado_por: string;
    anulado_en: Date;
    creado_en: Generated<Date>;
  };
  /** 0313: la política de cancelación de una sucursal (solo alta) y sus tramos. */
  politica_de_cancelacion: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    texto: string | null;
    creada_por: string;
    creada_en: Generated<Date>;
  };
  tramo_de_cancelacion: {
    empresa_id: string;
    politica_id: string;
    horas_antes: number;
    porcentaje_que_devuelve: number;
    destino_de_lo_no_devuelto: "RETENCION" | "A_FAVOR";
  };
};
