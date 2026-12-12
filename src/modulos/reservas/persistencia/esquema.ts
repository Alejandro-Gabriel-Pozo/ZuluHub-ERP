import type { Generated } from "kysely";

/**
 * Las tablas de los tipos de habitación y las habitaciones (Reservas, PR-1; migración 0168) y de los bloqueos con su ocupación de agenda (migración 0172). En la base se llaman por su forma general (`categoria_de_recurso`, `recurso`) porque
 * la reserva de otros recursos (una cabaña, una sala) va a reusarlas; acá el módulo las nombra como las ve el hotel. Las fechas (`date`) y las horas (`time`) se leen como texto
 * (`::text`): la conexión no tiene intérprete para esos tipos y una fecha civil nunca pasa por `Date`. La versión, la hora de cambio y la identidad las cuidan los disparadores.
 */
export type ReservasDb = {
  categoria_de_recurso: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    nombre: string;
    encuadre: string;
    activa: Generated<boolean>;
    creada_en: Date;
    creada_por: string;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
  capacidad_de_categoria: {
    id: Generated<string>;
    empresa_id: string;
    categoria_id: string;
    vigente_desde: string;
    maximo_adultos: number;
    maximo_menores: number;
    plazas: number;
    plazas_en_cama_compartida: number;
    maximo_camas_extra: number;
    maximo_cunas: number;
    cargada_en: Date;
    cargada_por: string;
    creado_en: Generated<Date>;
  };
  recurso: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    modelo: Generated<string>;
    nombre: string;
    hora_entrada: string;
    hora_salida: string;
    activo_desde: string;
    inactivo_desde: string | null;
    creado_por: string;
    dado_de_alta_en: Date;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
  categoria_del_recurso: {
    id: Generated<string>;
    empresa_id: string;
    sucursal_id: string;
    recurso_id: string;
    categoria_id: string;
    vigente_desde: string;
    asignada_en: Date;
    asignada_por: string;
    creado_en: Generated<Date>;
  };
  bloqueo: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    recurso_id: string;
    desde: string;
    hasta: string;
    motivo: string;
    creado_por: string;
    dado_de_alta_en: Date;
    levantado_desde: string | null;
    levantado_por: string | null;
    levantado_en: Date | null;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
  ocupacion_de_agenda: {
    id: Generated<string>;
    empresa_id: string;
    sucursal_id: string;
    recurso_id: string;
    /** Un `daterange` `[desde, hasta)`: se escribe y se lee con SQL (la conexión no tiene intérprete para ese tipo). */
    noches: string;
    bloqueo_id: string;
    vigente: Generated<boolean>;
    liberada_en: Date | null;
    motivo_de_liberacion: string | null;
    creada_en: Date;
    creado_en: Generated<Date>;
  };
};
