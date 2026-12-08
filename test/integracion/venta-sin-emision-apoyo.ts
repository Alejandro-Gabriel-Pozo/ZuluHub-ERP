import type pg from "pg";
import { expect } from "vitest";
import { claveNueva } from "./caja-apoyo";
import type { Mundo } from "./fiscal-apoyo";
import type { Intento, SesionDePrueba } from "./sesiones";

/**
 * Apoyo de las pruebas de la migración 0154 (CVC-1, «Comprobantes de venta cargados»): una empresa lista (sucursal, medio de pago, concepto, punto de venta externo) y SQL directo con el rol de la
 * aplicación para cargar un comprobante con sus líneas e importes. Los datos de fondo los crea el dueño de la base (evade RLS); lo que se prueba lo hace siempre el rol de la aplicación.
 */

export const HUELLA = "a".repeat(64);
export const HOY = "2026-11-09";

/** Todo lo que una prueba necesita de una empresa. */
export type Empresa = Readonly<{
  m: Mundo;
  sucursal: string;
  otraSucursal: string;
  medio: string;
  concepto: string;
  punto: string;
  /** Un punto de otra sucursal de la MISMA empresa. */
  puntoDeOtraSucursal: string;
}>;

export async function armarEmpresa(dueno: pg.Client, m: Mundo): Promise<Empresa> {
  const un = async (texto: string, p: unknown[]): Promise<string> =>
    ((await dueno.query<{ id: string }>(texto, p)).rows[0] as { id: string }).id;
  const otraSucursal = await un(
    "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
    [m.empresa],
  );
  const medio = await un(
    "insert into medio_de_pago (empresa_id, tipo) values ($1, 'EFECTIVO') returning id",
    [m.empresa],
  );
  const concepto = await un(
    `insert into concepto_de_venta_cargada (empresa_id, nombre, nombre_clave, alicuota_por_defecto, clave_idempotencia, creado_por)
     values ($1, 'Alojamiento', 'alojamiento', '21', $2, $3) returning id`,
    [m.empresa, claveNueva(), m.persona],
  );
  const punto = await un(
    `insert into punto_de_venta_externo (empresa_id, emisor_id, sucursal_id, numero, clave_idempotencia, creado_por)
     values ($1, $2, $3, 3, $4, $5) returning id`,
    [m.empresa, m.emisor, m.sucursal, claveNueva(), m.persona],
  );
  const puntoDeOtraSucursal = await un(
    `insert into punto_de_venta_externo (empresa_id, emisor_id, sucursal_id, numero, clave_idempotencia, creado_por)
     values ($1, $2, $3, 4, $4, $5) returning id`,
    [m.empresa, m.emisor, otraSucursal, claveNueva(), m.persona],
  );
  return {
    m,
    sucursal: m.sucursal,
    otraSucursal,
    medio,
    concepto,
    punto,
    puntoDeOtraSucursal,
  };
}

export type Cabecera = Partial<{
  punto: string;
  sucursal: string;
  clase: string;
  tipo: string;
  numero: number;
  fecha: string;
  asociada: string | null;
  reemplazaA: string | null;
  neto: string | null;
  noGravado: string | null;
  exento: string | null;
  iva: string | null;
  total: string;
  medio: string | null;
  aCuenta: boolean;
  estado: string;
  clave: string;
  origen: string;
  importacion: string | null;
  fila: number | null;
  registradoPor: string;
}>;

let siguiente = 1000;
/** Un número de comprobante que no se repite entre casos. */
export const numeroNuevo = (): number => siguiente++;

export const idDe = (r: Intento): string => {
  expect(r.ok, r.ok ? "" : `${r.codigo} ${r.restriccion ?? ""}: ${r.mensaje}`).toBe(true);
  return ((r as Extract<Intento, { ok: true }>).rows[0] as { id: string }).id;
};

/** La cabecera sola (factura A de $ 1.210,00 por defecto: neto $ 1.000,00 + IVA $ 210,00). */
export function cabecera(s: SesionDePrueba, e: Empresa, c: Cabecera = {}): Promise<Intento> {
  const pendiente = c.estado === "PENDIENTE_DE_COMPLETAR";
  return s.intentar(
    `insert into comprobante_de_venta_cargado (empresa_id, punto_de_venta_externo_id, sucursal_id, clase, tipo, numero, fecha_del_comprobante, factura_asociada_id,
        reemplaza_a, neto_gravado, no_gravado, exento, iva, total, medio_de_pago_id, a_cuenta, estado, origen, importacion_id, fila_de_importacion,
        clave_idempotencia, huella, registrado_por)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23) returning id`,
    [
      e.m.empresa,
      c.punto ?? e.punto,
      c.sucursal ?? e.sucursal,
      c.clase ?? "FACTURA",
      c.tipo ?? "FACTURA_A",
      c.numero ?? numeroNuevo(),
      c.fecha ?? HOY,
      c.asociada ?? null,
      c.reemplazaA ?? null,
      c.neto === undefined ? (pendiente ? null : "1000.00") : c.neto,
      c.noGravado === undefined ? (pendiente ? null : "0.00") : c.noGravado,
      c.exento === undefined ? (pendiente ? null : "0.00") : c.exento,
      c.iva === undefined ? (pendiente ? null : "210.00") : c.iva,
      c.total ?? "1210.00",
      c.medio === undefined ? (pendiente || c.aCuenta === true ? null : e.medio) : c.medio,
      c.aCuenta ?? false,
      c.estado ?? "REGISTRADO",
      c.origen ?? "MANUAL",
      c.importacion ?? null,
      c.fila ?? null,
      c.clave ?? claveNueva(),
      HUELLA,
      c.registradoPor ?? e.m.persona,
    ],
  );
}

export function linea(
  s: SesionDePrueba,
  e: Empresa,
  comprobante: string,
  numero: number,
  alicuota: string,
  neto: string,
  iva: string,
): Promise<Intento> {
  return s.intentar(
    `insert into linea_de_venta_cargada (empresa_id, comprobante_id, numero, concepto_id, concepto_nombre, alicuota, neto, iva)
     values ($1, $2, $3, $4, 'Alojamiento', $5, $6, $7)`,
    [e.m.empresa, comprobante, numero, e.concepto, alicuota, neto, iva],
  );
}

export function importe(
  s: SesionDePrueba,
  e: Empresa,
  comprobante: string,
  alicuota: string,
  neto: string,
  iva: string,
): Promise<Intento> {
  return s.intentar(
    `insert into importe_por_alicuota_de_venta_cargada (empresa_id, comprobante_id, alicuota, neto, iva) values ($1, $2, $3, $4, $5)`,
    [e.m.empresa, comprobante, alicuota, neto, iva],
  );
}

/** Cabecera + una línea + su importe por alícuota (todo cierra); devuelve el id. */
export async function cargarCompleta(
  s: SesionDePrueba,
  e: Empresa,
  c: Cabecera = {},
): Promise<string> {
  const id = idDe(await cabecera(s, e, c));
  const neto = c.neto ?? "1000.00";
  const iva = c.iva ?? "210.00";
  expect((await linea(s, e, id, 1, "21", neto, iva)).ok).toBe(true);
  expect((await importe(s, e, id, "21", neto, iva)).ok).toBe(true);
  return id;
}

/** Un comprobante pendiente (de una importación) creado por el dueño de la base, en su propia transacción. */
export async function pendienteDelDueno(dueno: pg.Client, e: Empresa): Promise<string> {
  const importacion = (
    await dueno.query<{ id: string }>(
      `insert into importacion_de_comprobantes (empresa_id, sha256, cantidad_nuevas, cantidad_ya_cargadas, cantidad_con_problemas, subida_por)
       values ($1, $2, 1, 0, 0, $3) returning id`,
      [e.m.empresa, "b".repeat(64), e.m.persona],
    )
  ).rows[0]?.id as string;
  return (
    await dueno.query<{ id: string }>(
      `insert into comprobante_de_venta_cargado (empresa_id, punto_de_venta_externo_id, sucursal_id, clase, tipo, numero, fecha_del_comprobante, total, estado, origen,
          importacion_id, fila_de_importacion, clave_idempotencia, huella, registrado_por)
       values ($1, $2, $3, 'FACTURA', 'FACTURA_A', $4, $5, 1210.00, 'PENDIENTE_DE_COMPLETAR', 'ARCA', $6, 1, $7, $8, $9) returning id`,
      [
        e.m.empresa,
        e.punto,
        e.sucursal,
        numeroNuevo(),
        HOY,
        importacion,
        claveNueva(),
        HUELLA,
        e.m.persona,
      ],
    )
  ).rows[0]?.id as string;
}

/** Espera (hasta 5 s) a que alguna sesión de la base esté bloqueada esperando un bloqueo. */
export async function hayAlguienEsperando(dueno: pg.Client): Promise<boolean> {
  const inicio = Date.now();
  while (Date.now() - inicio < 5000) {
    const { rows } = await dueno.query(
      "select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
    );
    if (rows.length > 0) return true;
    await new Promise((r) => setTimeout(r, 10));
  }
  return false;
}
