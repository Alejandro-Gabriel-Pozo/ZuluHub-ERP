import type { Generated } from "kysely";

/** Las columnas que usa la aplicación de `consulta` (0490). */
export type ConsultasDb = {
  consulta: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    origen: string;
    nombre: string;
    telefono: string | null;
    email: string | null;
    entrada: string;
    salida: string;
    adultos: number;
    menores: number;
    mensaje: string | null;
    estado: Generated<string>;
    motivo_de_descarte: string | null;
    parte_id: string | null;
    reserva_id: string | null;
    creada_por: string | null;
    anonimizada_en: Generated<Date | null>;
    recibida_en: Date;
    para_revisar: Generated<boolean>;
    version: Generated<number>;
  };
};
