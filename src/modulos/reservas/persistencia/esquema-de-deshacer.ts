import type { Generated } from "kysely";

/** La tabla de los «deshacer» de una estadía (0315), parte de `ReservasDb`. */
export type EsquemaDeDeshacer = {
  /** 0315: cada «deshacer» de una estadía. Solo alta. */
  deshacer_de_estadia: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    estadia_id: string;
    accion: string;
    accion_hecha_por: string;
    accion_hecha_en: Date;
    motivo_anterior: string | null;
    salida_anterior: string | null;
    recurso_anterior: string | null;
    motivo: string | null;
    huella: string;
    hecho_por: string;
    hecho_en: Date;
    creado_en: Generated<Date>;
  };
};
