import type { Generated } from "kysely";
import type { ClaseDeCajaFuerte } from "../estados";

/** Tablas de la caja fuerte (0220), las dos de solo inserción. Los importes (`numeric`) y las fechas se leen y escriben como texto: nunca `number`. */
export type TablasDeCajaFuerte = {
  caja_fuerte: {
    id: Generated<string>;
    empresa_id: string;
    sucursal_id: string;
    nombre: string;
    creado_en: Generated<Date>;
  };
  movimiento_de_caja_fuerte: {
    id: Generated<string>;
    empresa_id: string;
    sucursal_id: string;
    caja_fuerte_id: string;
    clase: ClaseDeCajaFuerte;
    importe: string;
    moneda: Generated<string>;
    contado: string | null;
    /** La fija la base (la de la sesión de la pata de caja o la del día de negocio de la sucursal). */
    fecha_negocio: Generated<string>;
    /** `null` solo en un conteo que coincide. */
    motivo: string | null;
    sesion_id: string | null;
    movimiento_caja_id: string | null;
    anula_a: string | null;
    clave: string;
    huella: string;
    registrado_por: string;
    registrado_en: Date;
    creado_en: Generated<Date>;
  };
};

export const COLUMNAS_DE_CAJA_FUERTE = {
  caja_fuerte: ["id", "empresa_id", "sucursal_id", "nombre", "creado_en"],
  movimiento_de_caja_fuerte: [
    "id",
    "empresa_id",
    "sucursal_id",
    "caja_fuerte_id",
    "clase",
    "importe",
    "moneda",
    "contado",
    "fecha_negocio",
    "motivo",
    "sesion_id",
    "movimiento_caja_id",
    "anula_a",
    "clave",
    "huella",
    "registrado_por",
    "registrado_en",
    "creado_en",
  ],
} as const;
