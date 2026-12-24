import type { Generated } from "kysely";

/**
 * Las tablas de las tarifas (migración 0191). Las fechas (`date`) y los rangos de noches se leen como texto (`::text`, `lower(noches)::text`): la conexión no tiene intérprete para esos
 * tipos y una fecha civil nunca pasa por `Date`. Los importes y valores (`numeric`) se leen como texto decimal (ADR-006). `vigente_desde` de valores y reglas lo pone la base (`now()`) y
 * la aplicación no lo escribe (T12); la versión, la hora de cambio y la identidad las cuidan los disparadores.
 */
export type TarifasDb = {
  tarifa: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    nombre: string;
    unidad_de_cobro: string;
    redondeo: string;
    estado: Generated<string>;
    creada_en: Date;
    creada_por: string;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
    compartida_id: Generated<string | null>;
  };
  tarifa_compartida: {
    id: string;
    empresa_id: string;
    creada_en: Date;
    creada_por: string;
    creado_en: Generated<Date>;
  };
  periodo_de_tarifa: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    tarifa_id: string;
    noches: string;
    vigente: Generated<boolean>;
    cargado_en: Date;
    cargado_por: string;
    dado_de_baja_en: Date | null;
    dado_de_baja_por: string | null;
    creado_en: Generated<Date>;
  };
  concepto_de_tarifa: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    tarifa_id: string;
    producto_id: string;
    rol: string;
    cobro: string;
    incluido: boolean;
    vigente: Generated<boolean>;
    cargado_en: Date;
    cargado_por: string;
    dado_de_baja_en: Date | null;
    dado_de_baja_por: string | null;
    creado_en: Generated<Date>;
  };
  valor_de_tarifa: {
    id: Generated<string>;
    empresa_id: string;
    sucursal_id: string;
    tarifa_id: string;
    periodo_id: string;
    categoria_id: string;
    producto_id: string;
    clave_de_ocupacion: string;
    adultos: number | null;
    armado_id: string | null;
    importe: string | null;
    moneda: Generated<string>;
    vigente_desde: Generated<Date>;
    cargado_por: string;
    creado_en: Generated<Date>;
  };
  regla_de_tarifa: {
    id: Generated<string>;
    empresa_id: string;
    sucursal_id: string;
    tarifa_id: string;
    periodo_id: string;
    cuando: string;
    dia_de_semana: number | null;
    producto_id: string;
    categoria_id: string | null;
    clave_de_ocupacion: string | null;
    adultos: number | null;
    armado_id: string | null;
    tipo_de_regla: string | null;
    valor: string | null;
    vigente_desde: Generated<Date>;
    cargada_por: string;
    creado_en: Generated<Date>;
  };
  feriado: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    fecha: string;
    nombre: string;
    vigente: Generated<boolean>;
    cargado_en: Date;
    cargado_por: string;
    dado_de_baja_en: Date | null;
    dado_de_baja_por: string | null;
    creado_en: Generated<Date>;
  };
};
