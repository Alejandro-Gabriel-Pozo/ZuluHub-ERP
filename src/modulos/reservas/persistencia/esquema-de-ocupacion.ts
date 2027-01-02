import type { Generated } from "kysely";

/** La ocupación de agenda (0172, 0173, 0314 y 0491): qué noches de qué habitación están tomadas y por quién. */
export type EsquemaDeOcupacion = {
  ocupacion_de_agenda: {
    id: Generated<string>;
    empresa_id: string;
    sucursal_id: string;
    recurso_id: string;
    /** Un `daterange` `[desde, hasta)`: se escribe y se lee con SQL (la conexión no tiene intérprete para ese tipo). */
    noches: string;
    bloqueo_id: string | null;
    estadia_id: string | null;
    /** La ocupación de estadía que convive con ese bloqueo (0314). */
    bajo_bloqueo_id: Generated<string | null>;
    /** La retención de una consulta (0491): quién retiene y hasta cuándo. */
    consulta_id: Generated<string | null>;
    vence_en: Generated<Date | null>;
    vigente: Generated<boolean>;
    liberada_en: Generated<Date | null>;
    motivo_de_liberacion: Generated<string | null>;
    creada_en: Date;
    creado_en: Generated<Date>;
  };
};
