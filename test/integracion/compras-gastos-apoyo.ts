import { randomUUID } from "node:crypto";
import type pg from "pg";
import { claveDeCompra, huellaAlAzar } from "./compras-apoyo";
import type { Mundo } from "./fiscal-apoyo";
import { numeroUnico } from "./unicos";

/** Armado de gastos con SQL del dueño (lo que se prueba pasa por el rol de la aplicación o por los casos de uso): un rubro y un comprobante GASTO con su renglón y su imputación. */

/** Un CUIT válido de proveedor (dígito verificador correcto). */
export const CUIT_DEL_PROVEEDOR = "20123456786";

export async function rubroDeBase(
  c: pg.Client,
  m: Pick<Mundo, "empresa" | "persona">,
  nombre = `Rubro ${randomUUID().slice(0, 8)}`,
  activo = true,
): Promise<string> {
  const id = randomUUID();
  await c.query(
    `insert into rubro_de_gasto (id, empresa_id, nombre, nombre_clave, creado_por) values ($1, $2, $3, $4, $5)`,
    [id, m.empresa, nombre, nombre.toLowerCase(), m.persona],
  );
  if (!activo) await c.query("update rubro_de_gasto set activo = false where id = $1", [id]);
  return id;
}

export type OpcionesDeGasto = Readonly<{
  /** `null` = «sin sucursal». Por defecto, una sola fila al 100 % en `sucursal`. */
  imputaciones?: readonly Readonly<{ sucursal: string | null; porcentaje: string }>[];
  rubro?: string | null;
  /** Lo que se pone en la naturaleza y el nivel del comprobante (para armar casos incoherentes). */
  naturaleza?: "GASTO" | "MERCADERIA";
  nivel?: string;
  /** Si el renglón lleva rubro. */
  renglonSinRubro?: boolean;
  periodo?: string | null;
  numero?: number;
}>;

/** Un comprobante de GASTO con su renglón por rubro, su imputación, su alícuota y todo, en UNA transacción. Devuelve el id; lanza lo que rechace la base. */
export async function gastoDeBase(
  c: pg.Client,
  m: Pick<Mundo, "empresa" | "persona" | "sucursal">,
  proveedor: string,
  opciones: OpcionesDeGasto = {},
): Promise<string> {
  const id = randomUUID();
  const naturaleza = opciones.naturaleza ?? "GASTO";
  const nivel = opciones.nivel ?? (naturaleza === "GASTO" ? "GASTO" : "CON_COMPROBANTE");
  const imputaciones = opciones.imputaciones ?? [{ sucursal: m.sucursal, porcentaje: "100" }];
  await c.query("begin");
  try {
    const rubro = opciones.rubro === undefined ? await rubroDeBase(c, m) : opciones.rubro;
    await c.query(
      `insert into comprobante_de_proveedor (id, empresa_id, proveedor_id, clase, tipo, punto_de_venta, numero, fecha_del_comprobante, neto_gravado, no_gravado, exento,
         iva, tributos_total, credito_fiscal_computable, total_calculado, total_segun_factura, proveedor_cuit, proveedor_razon_social, nivel, naturaleza, periodo,
         clave_idempotencia, huella, registrado_por)
       values ($1, $2, $3, 'FACTURA', 'FACTURA_A', 1, $4, '2026-10-10', 1000, 0, 0, 210, 0, 210, 1210, 1210, $5, 'Proveedor Sur', $6, $7, $8, $9, $10, $11)`,
      [
        id,
        m.empresa,
        proveedor,
        opciones.numero ?? numeroUnico(),
        CUIT_DEL_PROVEEDOR,
        nivel,
        naturaleza,
        opciones.periodo ?? null,
        claveDeCompra(),
        huellaAlAzar(),
        m.persona,
      ],
    );
    await c.query(
      `insert into linea_de_comprobante (empresa_id, comprobante_id, numero, descripcion, unidad, cantidad_facturada, precio_neto, alicuota, neto_de_linea, iva_de_linea, concepto_id)
       values ($1, $2, 1, 'Luz de octubre', 'un', 1, 1000, '21', 1000, 210, $3)`,
      [m.empresa, id, opciones.renglonSinRubro === true ? null : rubro],
    );
    await c.query(
      "insert into importe_por_alicuota (empresa_id, comprobante_id, alicuota, neto, iva) values ($1, $2, '21', 1000, 210)",
      [m.empresa, id],
    );
    let numeroDeFila = 1;
    for (const { sucursal, porcentaje } of imputaciones) {
      await c.query(
        "insert into imputacion_de_comprobante (empresa_id, comprobante_id, numero, sucursal_id, porcentaje) values ($1, $2, $3, $4, $5)",
        [m.empresa, id, numeroDeFila++, sucursal, porcentaje],
      );
    }
    await c.query("commit");
  } catch (error) {
    await c.query("rollback");
    throw error;
  }
  return id;
}
