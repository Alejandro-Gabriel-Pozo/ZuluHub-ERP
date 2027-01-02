import type { ColumnType, Generated } from "kysely";

/** Las tablas de 0421 y 0422; `esquema.ts` las junta en `ReservasDb`. */
export type EsquemaDeTurnos = {
  turno: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    servicio_id: string;
    recurso_id: string;
    inicio: Date;
    fin: Date;
    cliente: string;
    telefono: string | null;
    estado: Generated<string>;
    creado_por: string;
    dado_de_alta_en: Date;
    ausente_por: ColumnType<string | null, never, string | null>;
    ausente_en: ColumnType<Date | null, never, Date | null>;
    cancelado_por: string | null;
    cancelado_en: Date | null;
    motivo_de_cancelacion: string | null;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
  ocupacion_de_franja: {
    id: Generated<string>;
    empresa_id: string;
    sucursal_id: string;
    recurso_id: string;
    tramo: string;
    tipo: string;
    turno_id: string | null;
    vence_en: Date | null;
    vigente: Generated<boolean>;
    liberada_en: Date | null;
    motivo_de_liberacion: string | null;
    creada_en: Date;
    creado_en: Generated<Date>;
  };
  servicio_de_turno: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    nombre: string;
    duracion_minutos: number;
    producto_id: string | null;
    sena_fija: string | null;
    sena_porcentaje: number | null;
    moneda: Generated<string>;
    activo: Generated<boolean>;
    creado_por: string;
    dado_de_alta_en: Date;
    cambiado_por: string | null;
    cambiado_en: Date | null;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
  profesional_de_servicio: {
    empresa_id: string;
    sucursal_id: string;
    servicio_id: string;
    recurso_id: string;
    orden: number;
    ultima_asignacion_en: Date;
    activo: Generated<boolean>;
    creado_por: string;
    dado_de_alta_en: Date;
    cambiado_por: string | null;
    cambiado_en: Date | null;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
  recurso_de_agenda: {
    recurso_id: string;
    empresa_id: string;
    sucursal_id: string;
    clase: string;
    persona_id: string | null;
    creado_por: string;
    dado_de_alta_en: Date;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
};
