import type { Generated } from "kysely";
import type { EsquemaDeCobros } from "./esquema-de-cobros";
import type { EsquemaDeDeshacer } from "./esquema-de-deshacer";
import type { EsquemaDeFacturaT } from "./esquema-de-factura-t";

/**
 * Las tablas de los tipos de habitación y las habitaciones (Reservas, PR-1; migración 0168), de los bloqueos con su ocupación de agenda (migración 0172) de las estadías (migración 0173) y de los armados y las camas (migración 0175). En la base se llaman por su forma general (`categoria_de_recurso`, `recurso`) porque
 * la reserva de otros recursos (una cabaña, una sala) va a reusarlas; acá el módulo las nombra como las ve el hotel. Las fechas (`date`) y las horas (`time`) se leen como texto
 * (`::text`): la conexión no tiene intérprete para esos tipos y una fecha civil nunca pasa por `Date`. La versión, la hora de cambio y la identidad las cuidan los disparadores.
 */
export type ReservasDb = EsquemaDeFacturaT &
  EsquemaDeDeshacer &
  EsquemaDeCobros & {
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
      /** 0234: a qué tipo de la empresa corresponde; la app no la manda en el alta. */
      tipo_de_empresa_id: Generated<string | null>;
    };
    tipo_de_habitacion_de_empresa: {
      id: string;
      empresa_id: string;
      nombre: string;
      activo: Generated<boolean>;
      dado_de_alta_en: Date;
      creado_por: string;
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
    turno: {
      id: string;
      empresa_id: string;
      sucursal_id: string;
      recurso_id: string;
      inicio: Date;
      fin: Date;
      cliente: string;
      telefono: string | null;
      estado: Generated<string>;
      creado_por: string;
      dado_de_alta_en: Date;
      cancelado_por: string | null;
      cancelado_en: Date | null;
      motivo_de_cancelacion: string | null;
      creado_en: Generated<Date>;
      actualizado_en: Generated<Date>;
      version: Generated<number>;
    };
    ocupacion_de_franja: {
      id: Generated<string>;
      empresa_id: string;
      sucursal_id: string;
      recurso_id: string;
      tramo: string;
      tipo: string;
      turno_id: string | null;
      vence_en: Date | null;
      vigente: Generated<boolean>;
      liberada_en: Date | null;
      motivo_de_liberacion: string | null;
      creada_en: Date;
      creado_en: Generated<Date>;
    };
    bloqueo: {
      id: string;
      empresa_id: string;
      sucursal_id: string;
      recurso_id: string;
      desde: string;
      hasta: string;
      /** `time` de Argentina (0367): se escribe y se lee como `HH:MM`. */
      hora_desde: string | null;
      hora_hasta: string | null;
      sin_fin: Generated<boolean>;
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
      bloqueo_id: string | null;
      estadia_id: string | null;
      /** La ocupación de estadía que convive con ese bloqueo (0314). */
      bajo_bloqueo_id: Generated<string | null>;
      vigente: Generated<boolean>;
      liberada_en: Date | null;
      motivo_de_liberacion: string | null;
      creada_en: Date;
      creado_en: Generated<Date>;
    };
    estadia: {
      id: string;
      empresa_id: string;
      /** 0254: se puede cargar consumos del bar a la habitación (viene en sí). */
      permite_consumos: Generated<boolean>;
      sucursal_id: string;
      recurso_id: string;
      entrada: string;
      salida: string;
      titular: string;
      telefono: string | null;
      email: string | null;
      documento_tipo: string | null;
      documento_numero: string | null;
      adultos: number;
      menores: number;
      /** `numeric(18,2)`: se lee como texto (`::text`); nunca pasa por un número de JavaScript. */
      importe_pactado: string | null;
      moneda: Generated<string>;
      nota: string | null;
      /** El cliente (`parte`) de la estadía (0178): se fija una sola vez, nunca se cambia ni se quita. */
      parte_id: string | null;
      /** Cuándo se vaciaron los datos personales de la estadía porque su cliente se anonimizó (0178); una sola vez. */
      anonimizada_en: Date | null;
      armado_id: string | null;
      cama_id: string | null;
      /** La reserva (cabecera) a la que pertenece; nula en una estadía suelta. Se fija solo al insertar. */
      reserva_id: string | null;
      estado: Generated<string>;
      creada_por: string;
      dado_de_alta_en: Date;
      entrada_registrada_por: string | null;
      entrada_registrada_en: Date | null;
      salida_registrada_por: string | null;
      salida_registrada_en: Date | null;
      cancelada_por: string | null;
      cancelada_en: Date | null;
      motivo_de_cancelacion: string | null;
      no_show_por: string | null;
      no_show_en: Date | null;
      creado_en: Generated<Date>;
      actualizado_en: Generated<Date>;
      version: Generated<number>;
    };
    armado: {
      id: string;
      empresa_id: string;
      nombre: string;
      plazas: number;
      orden: Generated<number>;
      activo: Generated<boolean>;
      creado_por: string;
      dado_de_alta_en: Date;
      creado_en: Generated<Date>;
      actualizado_en: Generated<Date>;
      version: Generated<number>;
    };
    cama: {
      id: string;
      empresa_id: string;
      nombre: string;
      descripcion: string;
      orden: Generated<number>;
      activa: Generated<boolean>;
      creada_por: string;
      dada_de_alta_en: Date;
      creado_en: Generated<Date>;
      actualizado_en: Generated<Date>;
      version: Generated<number>;
    };
    armado_cama: {
      id: Generated<string>;
      empresa_id: string;
      armado_id: string;
      cama_id: string;
      orden: Generated<number>;
      activa: Generated<boolean>;
      creada_por: string;
      dada_de_alta_en: Date;
      creado_en: Generated<Date>;
      actualizado_en: Generated<Date>;
      version: Generated<number>;
    };
    habitacion_armado: {
      id: Generated<string>;
      empresa_id: string;
      sucursal_id: string;
      recurso_id: string;
      armado_id: string;
      activa: Generated<boolean>;
      creada_por: string;
      dada_de_alta_en: Date;
      creado_en: Generated<Date>;
      actualizado_en: Generated<Date>;
      version: Generated<number>;
    };
    reserva: {
      id: string;
      empresa_id: string;
      sucursal_id: string;
      numero: number;
      nota: string | null;
      creada_por: string;
      dada_de_alta_en: Date;
      creado_en: Generated<Date>;
    };
    contador_de_reserva: {
      empresa_id: string;
      sucursal_id: string;
      ultimo: number;
    };
    pacto_de_precio: {
      id: Generated<string>;
      empresa_id: string;
      sucursal_id: string;
      estadia_id: string;
      tipo: string;
      huella: string;
      motivo: string | null;
      hecho_por: string;
      hecho_en: Date;
      creado_en: Generated<Date>;
    };
    renglon_pactado: {
      id: Generated<string>;
      empresa_id: string;
      sucursal_id: string;
      estadia_id: string;
      pacto_id: string;
      noche: string;
      producto_id: string;
      clave_de_ocupacion: string | null;
      cantidad: number;
      /** `numeric(18,2)`: se lee como texto (`::text`); nunca pasa por un número de JavaScript. */
      importe: string;
      moneda: Generated<string>;
      origen: string;
      tarifa_id: string | null;
      valor_id: string | null;
      origen_del_precio: string | null;
      motivo_de_cortesia: string | null;
      estado: Generated<string>;
      anulado_por_pacto_id: string | null;
      motivo_de_anulacion: string | null;
      no_dormida_por_pacto_id: string | null;
      tipo_vendido_id: string | null;
      liquidacion_id: Generated<string | null>;
      creado_en: Generated<Date>;
    };
    folio: {
      id: Generated<string>;
      empresa_id: string;
      sucursal_id: string;
      responsable_parte_id: string;
      estado: Generated<string>;
      abierto_por: string;
      abierto_en: Date;
      cerrado_por: string | null;
      cerrado_en: Date | null;
      creado_en: Generated<Date>;
      actualizado_en: Generated<Date>;
      version: Generated<number>;
    };
    vinculo_folio_estadia: {
      empresa_id: string;
      sucursal_id: string;
      folio_id: string;
      estadia_id: string;
      principal: boolean;
      creado_en: Generated<Date>;
    };
    liquidacion: {
      id: Generated<string>;
      empresa_id: string;
      sucursal_id: string;
      folio_id: string;
      estadia_id: string;
      huella: string;
      hecha_por: string;
      hecha_en: Date;
      creado_en: Generated<Date>;
    };
    cargo_de_folio: {
      id: Generated<string>;
      empresa_id: string;
      sucursal_id: string;
      folio_id: string;
      origen: string;
      estadia_id: string;
      /** Los dos van en las noches y son nulos en un consumo (`cargo_forma_ck`). */
      renglon_id: string | null;
      producto_id: string | null;
      /** Solo en un consumo: el ticket del bar (0254). */
      ticket_id: string | null;
      /** `numeric(18,2)`: se lee como texto (`::text`). */
      importe: string;
      moneda: Generated<string>;
      /** La fija la base. */
      fecha_negocio: Generated<string>;
      cargado_por: string;
      cargado_en: Date;
      anula_cargo_id: string | null;
      anulado_por_id: string | null;
      creado_en: Generated<Date>;
    };
    /** 0301: una factura pedida desde una estadía y los cargos que cubre. Solo alta. */
    facturacion_de_estadia: {
      id: Generated<string>;
      empresa_id: string;
      sucursal_id: string;
      folio_id: string;
      estadia_id: string;
      /** Nulo cuando las señas facturadas cubren todo: no hay factura en cero (0303). */
      comprobante_id: string | null;
      huella: string;
      hecha_por: string;
      hecha_en: Date;
      creado_en: Generated<Date>;
    };
    factura_de_sena: {
      id: Generated<string>;
      empresa_id: string;
      sucursal_id: string;
      estadia_id: string;
      cobro_id: string;
      comprobante_id: string;
      alicuota: string | null;
      /** La fija la base. */
      vuelta: Generated<number>;
      huella: string;
      hecha_por: string;
      hecha_en: Date;
      creado_en: Generated<Date>;
    };
    factura_de_retencion: {
      id: Generated<string>;
      empresa_id: string;
      sucursal_id: string;
      estadia_id: string;
      cobro_id: string;
      resolucion_id: string;
      comprobante_id: string;
      alicuota: string | null;
      /** La fija la base. */
      vuelta: Generated<number>;
      huella: string;
      hecha_por: string;
      hecha_en: Date;
      creado_en: Generated<Date>;
    };
    sena_descontada: {
      empresa_id: string;
      facturacion_id: string;
      folio_id: string;
      estadia_id: string;
      cobro_id: string;
      /** El renglón del comprobante que se redujo; 0 si la facturación no tiene comprobante. */
      posicion: number;
      importe: string;
      /** La fija la base. */
      vuelta: Generated<number>;
      creado_en: Generated<Date>;
    };
    cargo_facturado: {
      empresa_id: string;
      sucursal_id: string;
      facturacion_id: string;
      folio_id: string;
      estadia_id: string;
      cargo_id: string;
      /** La fija la base. */
      vuelta: Generated<number>;
      /** Nulo en un consumo. */
      origen_del_tipo: string | null;
      creado_en: Generated<Date>;
    };
  };
