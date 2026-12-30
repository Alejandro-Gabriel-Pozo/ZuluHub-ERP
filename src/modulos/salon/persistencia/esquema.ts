import type { Generated } from "kysely";

/**
 * Las tablas del salón (0038, E7). Una tabla de solo inserción no tiene columnas de actualización. Un test compara estas columnas con el catálogo de la
 * base (`salon-persistencia.test.ts`).
 */
export type SalonDb = {
  mesa: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    numero: number;
    forma: string;
    tamano: string;
    columna: number;
    fila: number;
    activa: Generated<boolean>;
    creada_por: string;
    creada_en: Date;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
    /** Las sillas (1 a 40); nula = sin cargar (0128). */
    sillas: number | null;
  };
  mesa_celda: {
    empresa_id: string;
    sucursal_id: string;
    mesa_id: string;
    columna: number;
    fila: number;
    activa: Generated<boolean>;
    creado_en: Generated<Date>;
  };
  figura_de_salon: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    tipo: string;
    columna: number;
    fila: number;
    ancho: number;
    alto: number;
    activa: Generated<boolean>;
    creada_por: string;
    creada_en: Date;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
  figura_celda: {
    empresa_id: string;
    sucursal_id: string;
    figura_id: string;
    columna: number;
    fila: number;
    activa: Generated<boolean>;
    creado_en: Generated<Date>;
  };
  union_de_mesas: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    cuenta_destino_id: string;
    mesa_destino_id: string;
    cuenta_origen_id: string;
    mesa_origen_id: string;
    clave: string;
    unida_por: string;
    unida_en: Date;
    creado_en: Generated<Date>;
    /** Lo que se sumó y lo que quedó al unir (0128); cero = sin dato; nulas en las uniones anteriores. */
    sillas_sumadas: number | null;
    comensales_sumados: number | null;
    sillas_resultantes: number | null;
    comensales_resultantes: number | null;
  };
  linea_unida: {
    empresa_id: string;
    linea_id: string;
    union_id: string;
    mesa_origen_id: string;
    creado_en: Generated<Date>;
  };
  division_de_cuenta: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    cuenta_madre_id: string;
    mesa_id: string;
    partes: number;
    dividida_por: string;
    dividida_en: Date;
    huella: string;
    creado_en: Generated<Date>;
  };
  parte_de_division: {
    empresa_id: string;
    division_id: string;
    numero: number;
    cuenta_id: string;
    creado_en: Generated<Date>;
  };
  cuenta_mostrada: {
    empresa_id: string;
    cuenta_id: string;
    origen: "PANTALLA" | "IMPRESION" | "COBRO";
    sucursal_id: string;
    jornada: Generated<Date>;
    mostrada_por: string;
    mostrada_en: Date;
    heredada_de: Generated<string | null>;
    creado_en: Generated<Date>;
  };
  cuenta_cerrada_sin_consumo: {
    id: Generated<string>;
    empresa_id: string;
    sucursal_id: string;
    cuenta_id: string;
    jornada: Generated<string>;
    moneda: string;
    importe: string;
    motivo: string;
    cerrada_por: string;
    cerrada_en: Date;
    creado_en: Generated<Date>;
  };
  ocupacion_de_mesa: {
    empresa_id: string;
    cuenta_id: string;
    sucursal_id: string;
    mesa_id: string;
    comensales: number;
    sillas: number | null;
    /** Generada: más comensales que sillas. */
    excede: Generated<boolean>;
    registrada_por: string;
    registrada_en: Date;
    actualizada_por: string;
    actualizada_en: Date;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
};

/** Tablas y columnas del módulo, en el orden de la base; un test las compara con el catálogo. */
export const COLUMNAS_DE_SALON = {
  mesa: [
    "id",
    "empresa_id",
    "sucursal_id",
    "numero",
    "forma",
    "tamano",
    "columna",
    "fila",
    "activa",
    "creada_por",
    "creada_en",
    "creado_en",
    "actualizado_en",
    "version",
    "sillas",
  ],
  mesa_celda: ["empresa_id", "sucursal_id", "mesa_id", "columna", "fila", "activa", "creado_en"],
  figura_de_salon: [
    "id",
    "empresa_id",
    "sucursal_id",
    "tipo",
    "columna",
    "fila",
    "ancho",
    "alto",
    "activa",
    "creada_por",
    "creada_en",
    "creado_en",
    "actualizado_en",
    "version",
  ],
  figura_celda: [
    "empresa_id",
    "sucursal_id",
    "figura_id",
    "columna",
    "fila",
    "activa",
    "creado_en",
  ],
  union_de_mesas: [
    "id",
    "empresa_id",
    "sucursal_id",
    "cuenta_destino_id",
    "mesa_destino_id",
    "cuenta_origen_id",
    "mesa_origen_id",
    "clave",
    "unida_por",
    "unida_en",
    "creado_en",
    "sillas_sumadas",
    "comensales_sumados",
    "sillas_resultantes",
    "comensales_resultantes",
  ],
  linea_unida: ["empresa_id", "linea_id", "union_id", "mesa_origen_id", "creado_en"],
  division_de_cuenta: [
    "id",
    "empresa_id",
    "sucursal_id",
    "cuenta_madre_id",
    "mesa_id",
    "partes",
    "dividida_por",
    "dividida_en",
    "huella",
    "creado_en",
  ],
  parte_de_division: ["empresa_id", "division_id", "numero", "cuenta_id", "creado_en"],
  cuenta_mostrada: [
    "empresa_id",
    "cuenta_id",
    "origen",
    "sucursal_id",
    "jornada",
    "mostrada_por",
    "mostrada_en",
    "heredada_de",
    "creado_en",
  ],
  cuenta_cerrada_sin_consumo: [
    "id",
    "empresa_id",
    "sucursal_id",
    "cuenta_id",
    "jornada",
    "moneda",
    "importe",
    "motivo",
    "cerrada_por",
    "cerrada_en",
    "creado_en",
  ],
  ocupacion_de_mesa: [
    "empresa_id",
    "cuenta_id",
    "sucursal_id",
    "mesa_id",
    "comensales",
    "sillas",
    "excede",
    "registrada_por",
    "registrada_en",
    "actualizada_por",
    "actualizada_en",
    "creado_en",
    "actualizado_en",
    "version",
  ],
} as const;
