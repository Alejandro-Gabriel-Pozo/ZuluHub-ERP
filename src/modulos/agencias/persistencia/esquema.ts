import type { Generated } from "kysely";

/** Las tablas de agencias (0510 a 0512). Los importes y porcentajes son texto decimal (ADR-006). La versión la sube la aplicación y la base comprueba que sea de a uno. */
export type AgenciasDb = {
  agencia: {
    id: string;
    empresa_id: string;
    parte_id: string;
    porcentaje: string;
    activa: Generated<boolean>;
    creada_por: string;
    dada_de_alta_en: Date;
    version: Generated<number>;
  };
  agencia_en_reserva: {
    id: Generated<string>;
    empresa_id: string;
    sucursal_id: string;
    agencia_id: string;
    estadia_id: string;
    porcentaje: string;
    asignada_por: string;
    asignada_en: Date;
    quitada_por: string | null;
    quitada_en: Date | null;
  };
  liquidacion_de_agencia: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    agencia_id: string;
    moneda: Generated<string>;
    importe_calculado: string;
    importe: string;
    motivo_de_ajuste: string | null;
    huella: string;
    liquidada_por: string;
    liquidada_en: Date;
    anulada_por: string | null;
    anulada_en: Date | null;
    motivo_de_anulacion: string | null;
  };
  renglon_de_liquidacion_de_agencia: {
    id: Generated<string>;
    empresa_id: string;
    sucursal_id: string;
    liquidacion_id: string;
    asignacion_id: string;
    estadia_id: string;
    base: string;
    porcentaje: string;
    comision_calculada: string;
    vigente: Generated<boolean>;
  };
};
