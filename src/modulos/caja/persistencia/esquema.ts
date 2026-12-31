import type { Generated } from "kysely";
import type {
  CategoriaDeSalida,
  SentidoDeMovimientoDeDinero,
} from "../dominio/movimiento-de-dinero";
import type { ConQueSePago } from "../dominio/con-que-se-pago";
import type { OrigenDevoluble } from "../dominio/devolucion";
import type { ClaseDeMovimiento, EstadoDeSesion, TipoDeCuenta, TipoDeMedio } from "../estados";
import { COLUMNAS_DE_CAJA_FUERTE, type TablasDeCajaFuerte } from "./esquema-de-caja-fuerte";
import { COLUMNAS_DEL_CIERRE_DE_CAJA, type TablasDelCierreDeCaja } from "./esquema-del-cierre";

export type { ConQueSePago, OrigenDevoluble };

/**
 * Tablas de caja (0027): la configuración (`caja`, `medio_de_pago`, `cuenta_de_cobro`) y la operación (`sesion_caja`, `movimiento_caja`,
 * `arqueo_caja`, `arqueo_billete` y `cobro`, que escribe el puerto de cobrar) y, de solo lectura para la app, `valor_de_lista` (las marcas de
 * tarjeta) y `correccion_de_medio` (el medio vigente de un cobro y su corrección) y, en `esquema-del-cierre.ts`, lo de la contribución al cierre del día. Las fechas (`date`) y las horas (`time`) se leen y escriben como texto; los importes (`numeric`) también: nunca `number`.
 */
export type CajaDb = TablasDelCierreDeCaja &
  TablasDeCajaFuerte & {
    caja: {
      id: Generated<string>;
      empresa_id: string;
      sucursal_id: string;
      nombre: string;
      activa: Generated<boolean>;
      creado_en: Generated<Date>;
      actualizado_en: Generated<Date>;
      version: Generated<number>;
    };
    medio_de_pago: {
      id: Generated<string>;
      empresa_id: string;
      tipo: TipoDeMedio;
      nombre: string | null;
      activo: Generated<boolean>;
      pide_cupon: Generated<boolean>;
      pide_ultimos4: Generated<boolean>;
      pide_marca: Generated<boolean>;
      pide_cuotas: Generated<boolean>;
      pide_dni: Generated<boolean>;
      avisa_si_falta_cupon: Generated<boolean>;
      avisa_si_falta_ultimos4: Generated<boolean>;
      avisa_si_falta_marca: Generated<boolean>;
      avisa_si_falta_cuotas: Generated<boolean>;
      avisa_si_falta_dni: Generated<boolean>;
      creado_en: Generated<Date>;
      actualizado_en: Generated<Date>;
      version: Generated<number>;
    };
    cuenta_de_cobro: {
      id: Generated<string>;
      empresa_id: string;
      tipo: TipoDeCuenta;
      nombre: string;
      identificador_externo: string | null;
      sucursal_id: string;
      activa: Generated<boolean>;
      creado_en: Generated<Date>;
      actualizado_en: Generated<Date>;
      version: Generated<number>;
    };
    sesion_caja: {
      id: Generated<string>;
      empresa_id: string;
      caja_id: string;
      estado: Generated<EstadoDeSesion>;
      fecha_negocio: string;
      hora_de_corte: string;
      zona_horaria: string;
      abierta_en: Date;
      abierta_por: string;
      cierre_iniciado_en: Date | null;
      cierre_iniciado_por: string | null;
      cerrada_en: Date | null;
      cerrada_por: string | null;
      observacion: string | null;
      clave_idempotencia: string;
      huella: string;
      creado_en: Generated<Date>;
      actualizado_en: Generated<Date>;
      version: Generated<number>;
    };
    movimiento_caja: {
      id: Generated<string>;
      empresa_id: string;
      sesion_id: string;
      clase: ClaseDeMovimiento;
      medio_de_pago_id: string;
      cuenta_de_cobro_id: string | null;
      moneda: Generated<string>;
      importe: string;
      motivo: string | null;
      anula_a: string | null;
      corrige_jornada: string | null;
      registrado_en: Date;
      registrado_por: string;
      clave_idempotencia: string | null;
      huella: string | null;
      creado_en: Generated<Date>;
    };
    /** Vista (0267): movimientos de la sesión más el traslado de las correcciones de medio. De acá sale lo esperado; no se escribe. */
    importe_de_sesion_por_medio: {
      empresa_id: string;
      sesion_id: string;
      medio_de_pago_id: string;
      cuenta_de_cobro_id: string | null;
      importe: string;
    };
    movimiento_de_dinero: {
      id: Generated<string>;
      empresa_id: string;
      sucursal_id: string;
      sesion_id: string;
      sentido: SentidoDeMovimientoDeDinero;
      importe: string;
      moneda: Generated<string>;
      categoria: CategoriaDeSalida | null;
      concepto: string | null;
      motivo: string | null;
      tercero_nombre: string | null;
      tercero_persona_id: string | null;
      referencia: string | null;
      devuelve_a: string | null;
      /** La cobranza que devuelve (0114): su tipo y su id; con `devolucion_id`, el pedido que agrupa las líneas por medio. Solo la salida de categoría devolución. */
      devuelve_origen_tipo: OrigenDevoluble | null;
      devuelve_origen_id: string | null;
      devolucion_id: string | null;
      movimiento_id: string | null;
      /** El rubro de gasto de la salida (0134): obligatorio en gasto menor y «otro», nulo en las demás y en lo anterior a la migración. */
      rubro_id: string | null;
      /** La sucursal a la que se imputa el gasto (0134); nula = la de la caja (`sucursal_id`). */
      sucursal_imputada_id: string | null;
      clave: string;
      huella: string;
      registrado_por: string;
      registrado_en: Date;
      creado_en: Generated<Date>;
    };
    /** Una corrección de una jornada ya cerrada (0152, DEC-CAJ-115): solo inserción; no es un movimiento de caja y no toca el efectivo de ninguna sesión. */
    diferencia_de_jornada_cerrada: {
      id: Generated<string>;
      empresa_id: string;
      sucursal_id: string;
      jornada_corregida: string;
      sesion_corregida_id: string;
      medio_de_pago_id: string;
      cuenta_de_cobro_id: string | null;
      importe: string;
      moneda: Generated<string>;
      motivo: string;
      /** La fecha de la jornada EN LA QUE ENTRA: hoy, o la siguiente si hoy ya estaba cerrada (DEC-CAJ-116). */
      fecha_de_registro: string;
      registrado_por: string;
      registrado_en: Date;
      clave: string;
      huella: string;
      creado_en: Generated<Date>;
    };
    /** Una devolución hecha SIN la nota de crédito de un ticket facturado (0197, C2): solo inserción; quién la autorizó, cuándo, cuánto y por qué. */
    devolucion_sin_nota_de_credito: {
      id: Generated<string>;
      empresa_id: string;
      devolucion_id: string;
      cobranza_id: string;
      importe: string;
      moneda: Generated<string>;
      motivo: string;
      autorizada_por: string;
      autorizada_en: Date;
      creado_en: Generated<Date>;
    };
    cobro: {
      movimiento_id: string;
      empresa_id: string;
      origen_tipo: string;
      origen_id: string;
      origen_orden: number;
      cupon: string | null;
      ultimos4: string | null;
      marca_de_tarjeta_id: string | null;
      cuotas: number | null;
      dni: string | null;
      /** 0205 (DEC-CAJ-124): con qué se pagó un cobro por QR (`TARJETA_CREDITO`, `TARJETA_DEBITO` o `TRANSFERENCIA`); `null` si no se eligió. Solo la admite un medio QR (lo impone la base). */
      con_que_se_pago: ConQueSePago | null;
      /** El sello que calcula la base al insertar (PR-7-caja): los datos que el medio pide y quedaron vacíos. Nunca se escribe desde acá. */
      datos_pendientes: Generated<string[]>;
      creado_en: Generated<Date>;
    };
    arqueo_caja: {
      empresa_id: string;
      sesion_id: string;
      medio_de_pago_id: string;
      cuenta_de_cobro_id: string | null;
      moneda: Generated<string>;
      esperado: string;
      contado: string | null;
      contado_monedas: string | null;
      conforme: Generated<boolean>;
      conforme_por: string | null;
      conforme_en: Date | null;
      diferencia: Generated<string | null>;
      creado_en: Generated<Date>;
    };
    arqueo_billete: {
      empresa_id: string;
      sesion_id: string;
      denominacion: number;
      cantidad: number;
      creado_en: Generated<Date>;
    };
    /** Lista del sistema, global (sin `empresa_id`): la app solo la lee. Hoy la usa el cobro (marcas de tarjeta). */
    valor_de_lista: {
      id: Generated<string>;
      lista: "MARCAS_DE_TARJETA" | "MOTIVOS_DE_RECHAZO";
      nombre: string;
      activo: Generated<boolean>;
      fija: Generated<boolean>;
      creado_en: Generated<Date>;
      actualizado_en: Generated<Date>;
      version: Generated<number>;
    };
    correccion_de_medio: {
      id: Generated<string>;
      empresa_id: string;
      cobro_id: string;
      secuencia: number;
      sucursal_id: string;
      fecha_negocio: string;
      medio_antes_id: string;
      cuenta_antes_id: string | null;
      medio_despues_id: string;
      cuenta_despues_id: string | null;
      motivo: string;
      corregido_en: Date;
      corregido_por: string;
      clave_idempotencia: string;
      huella: string;
      creado_en: Generated<Date>;
    };
  };

/** Tablas y columnas del módulo, en el orden de la base; un test las compara con el catálogo de la base. */
export const COLUMNAS_DE_CAJA = {
  caja: [
    "id",
    "empresa_id",
    "sucursal_id",
    "nombre",
    "activa",
    "creado_en",
    "actualizado_en",
    "version",
  ],
  medio_de_pago: [
    "id",
    "empresa_id",
    "tipo",
    "nombre",
    "activo",
    "pide_cupon",
    "pide_ultimos4",
    "pide_marca",
    "pide_cuotas",
    "pide_dni",
    "creado_en",
    "actualizado_en",
    "version",
    "avisa_si_falta_cupon",
    "avisa_si_falta_ultimos4",
    "avisa_si_falta_marca",
    "avisa_si_falta_cuotas",
    "avisa_si_falta_dni",
  ],
  cuenta_de_cobro: [
    "id",
    "empresa_id",
    "tipo",
    "nombre",
    "identificador_externo",
    "sucursal_id",
    "activa",
    "creado_en",
    "actualizado_en",
    "version",
  ],
  sesion_caja: [
    "id",
    "empresa_id",
    "caja_id",
    "estado",
    "fecha_negocio",
    "hora_de_corte",
    "zona_horaria",
    "abierta_en",
    "abierta_por",
    "cierre_iniciado_en",
    "cierre_iniciado_por",
    "cerrada_en",
    "cerrada_por",
    "observacion",
    "clave_idempotencia",
    "huella",
    "creado_en",
    "actualizado_en",
    "version",
  ],
  movimiento_caja: [
    "id",
    "empresa_id",
    "sesion_id",
    "clase",
    "medio_de_pago_id",
    "cuenta_de_cobro_id",
    "moneda",
    "importe",
    "motivo",
    "anula_a",
    "corrige_jornada",
    "registrado_en",
    "registrado_por",
    "clave_idempotencia",
    "huella",
    "creado_en",
  ],
  cobro: [
    "movimiento_id",
    "empresa_id",
    "origen_tipo",
    "origen_id",
    "origen_orden",
    "cupon",
    "ultimos4",
    "marca_de_tarjeta_id",
    "cuotas",
    "dni",
    "creado_en",
    "datos_pendientes",
    "con_que_se_pago",
  ],
  arqueo_caja: [
    "empresa_id",
    "sesion_id",
    "medio_de_pago_id",
    "cuenta_de_cobro_id",
    "moneda",
    "esperado",
    "contado",
    "contado_monedas",
    "conforme",
    "conforme_por",
    "conforme_en",
    "diferencia",
    "creado_en",
  ],
  arqueo_billete: ["empresa_id", "sesion_id", "denominacion", "cantidad", "creado_en"],
  valor_de_lista: [
    "id",
    "lista",
    "nombre",
    "activo",
    "fija",
    "creado_en",
    "actualizado_en",
    "version",
  ],
  correccion_de_medio: [
    "id",
    "empresa_id",
    "cobro_id",
    "secuencia",
    "sucursal_id",
    "fecha_negocio",
    "medio_antes_id",
    "cuenta_antes_id",
    "medio_despues_id",
    "cuenta_despues_id",
    "motivo",
    "corregido_en",
    "corregido_por",
    "clave_idempotencia",
    "huella",
    "creado_en",
  ],
  ...COLUMNAS_DE_CAJA_FUERTE,
  ...COLUMNAS_DEL_CIERRE_DE_CAJA,
} as const;
