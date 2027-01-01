import type { Generated } from "kysely";

/** La historia de limpieza de las habitaciones (migración 0470): solo de alta. */
export type EsquemaDePreparacion = {
  evento_de_preparacion: {
    id: Generated<string>;
    empresa_id: string;
    sucursal_id: string;
    recurso_id: string;
    numero: number;
    estado_anterior: string | null;
    estado: string;
    origen: string;
    armado_id: string | null;
    estadia_id: string | null;
    clave_idempotencia: string | null;
    huella: string | null;
    hecho_por: string;
    hecho_en: Date;
  };
};
