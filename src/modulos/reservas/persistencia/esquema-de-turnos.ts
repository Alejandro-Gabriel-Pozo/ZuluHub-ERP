import type { Generated } from "kysely";

/** Las tablas de 0421; `esquema.ts` las junta en `ReservasDb`. */
export type EsquemaDeTurnos = {
  turno: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    recurso_id: string;
    inicio: Date;
    fin: Date;
    cliente: string;
    telefono: string | null;
    estado: Generated<string>;
    creado_por: string;
    dado_de_alta_en: Date;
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
    reserva_de_mesa_id: string | null;
    vence_en: Date | null;
    vigente: Generated<boolean>;
    liberada_en: Date | null;
    motivo_de_liberacion: string | null;
    creada_en: Date;
    creado_en: Generated<Date>;
  };
};
