import type { Generated } from "kysely";

/** Las tablas de 0430 y 0431 que este módulo lee y escribe con el constructor de consultas; `esquema.ts` las junta en `ReservasDb`. */
export type EsquemaDeReservasDeMesa = {
  reserva_de_mesa: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    recurso_id: string;
    inicio: Date;
    fin: Date;
    comensales: number | null;
    titular: string;
    telefono: string | null;
    estado: Generated<string>;
    cuenta_id: string | null;
    creado_por: string;
    dado_de_alta_en: Date;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
  reserva_de_mesa_estado: {
    id: Generated<string>;
    empresa_id: string;
    sucursal_id: string;
    reserva_de_mesa_id: string;
    version_de_reserva: number;
    estado: string;
    motivo: string | null;
    hecho_por: string;
    hecho_en: Date;
    creado_en: Generated<Date>;
  };
  configuracion_de_reserva_de_mesa: {
    empresa_id: string;
    sucursal_id: string;
    duracion_minutos: Generated<number>;
    tope_de_comensales: number | null;
    actualizada_por: string;
    actualizada_en: Date;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
};
