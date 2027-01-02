import type { Generated } from "kysely";

/** Las tablas de abonos (0440 y 0441). Las fechas civiles se leen como texto (`::text`: nunca pasan por `Date`). La versión la sube la aplicación y la base comprueba que sea de a uno. */
export type AbonosDb = {
  abono: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    parte_id: string;
    producto_id: string;
    desde_mes: string;
    hasta_mes: string | null;
    creado_por: string;
    dado_de_alta_en: Date;
    version: Generated<number>;
    baja_por: string | null;
    baja_en: Date | null;
  };
  cuota_de_abono: {
    id: Generated<string>;
    empresa_id: string;
    sucursal_id: string;
    abono_id: string;
    mes: string;
    importe: string;
    generada_por: string;
    generada_en: Date;
  };
  cobro_de_cuota: {
    id: Generated<string>;
    empresa_id: string;
    cuota_id: string;
    ticket_id: string;
    cobrado_por: string;
    cobrado_en: Date;
    anulado_por: string | null;
    anulado_en: Date | null;
  };
};
