import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { claveDeCompra, huellaAlAzar, proveedorDeBase } from "./compras-apoyo";
import { motivoDeRechazo } from "./compras-devoluciones-apoyo";
import { crearBaseAparte } from "./entorno";
import { conAppDe, crearMundo, denegado, type Mundo } from "./fiscal-apoyo";
import type { BaseDePruebas } from "./global";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import type { Intento } from "./sesiones";
import { MIGRACION_DEL_RENOMBRE, revertirElRenombre } from "./renombre-de-vidriera-apoyo";

/**
 * Migración 0149 (AUD-AISL-2, COM-17): la política de alta de siete tablas de Compras con `registrado_por` exige que sea la persona del contexto firmado. Con el rol REAL
 * de la aplicación y SQL directo (sin pasar por los casos de uso): a nombre de otra persona, rechazado por la política (42501); con la persona del contexto, la política NO
 * lo frena (lo que falle será otra restricción, nunca la de seguridad); en otra empresa, rechazado. La reversión afloja las ocho políticas, se puede repetir y se puede
 * volver a aplicar la migración. El choque entre la política pública de `producto` y el lector lo cubre `carta-publica-oculto-paridad.test.ts`.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const ARCHIVO = "0149_cerraduras_de_la_base.sql";
const leer = (...partes: string[]) => readFile(join(CARPETA_DE_MIGRACIONES, ...partes), "utf8");

/** Las siete tablas de Compras con `registrado_por NOT NULL` cuya política de alta no ataba a la persona (inventario de 0149). */
const TABLAS = [
  "recepcion",
  "comprobante_de_proveedor",
  "conciliacion",
  "pago_de_comprobante",
  "correccion_de_compra",
  "devolucion_a_proveedor",
  "correccion_de_lo_recibido",
] as const;
type Tabla = (typeof TABLAS)[number];

/** La política no frenó: o entró o falló por OTRA restricción (faltan los demás datos de la fila), nunca por la política (42501). */
function sinFrenoDeLaPolitica(r: Intento): void {
  if (r.ok) return;
  expect(r.codigo, r.mensaje).not.toBe("42501");
}

describe.skipIf(base === null)("0149: el alta de Compras a nombre de quien la hace", () => {
  const b = () => base as BaseDePruebas;
  let aparte: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let otra: Mundo;
  let proveedor: string;
  let proveedorAjeno: string;
  let motivo: string;

  beforeAll(async () => {
    aparte = await crearBaseAparte(b());
    dueno = new pg.Client({ connectionString: aparte.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    otra = await crearMundo(dueno);
    proveedor = await proveedorDeBase(dueno, m);
    proveedorAjeno = await proveedorDeBase(dueno, otra);
    motivo = await motivoDeRechazo(dueno);
  });
  afterAll(async () => {
    await dueno.end();
    await aparte.destruir();
  });

  const politica = async (tabla: string, nombre: string) =>
    (
      await dueno.query<{ with_check: string | null; qual: string | null }>(
        "select with_check, qual from pg_policies where schemaname = 'public' and tablename = $1 and policyname = $2",
        [tabla, nombre],
      )
    ).rows[0];
  const correr = async (sql: string) => {
    await dueno.query("begin");
    try {
      await dueno.query(sql);
      await dueno.query("commit");
    } catch (error) {
      await dueno.query("rollback");
      throw error;
    }
  };

  /**
   * La cabecera de cada tabla con los datos que piden sus disparadores previos (que corren ANTES de mirar la política): empresa, proveedor y sucursal de verdad.
   * Los renglones y demás partes no se cargan: la prueba nunca confirma (todo se deshace), solo mira si la POLÍTICA deja entrar la cabecera.
   */
  const alta = (tabla: Tabla, de: Mundo, proveedorDe: string, persona: string) => {
    const comunes = { empresa_id: de.empresa, registrado_por: persona };
    const conClave = { clave_idempotencia: claveDeCompra(), huella: huellaAlAzar() };
    const filas: Record<Tabla, Record<string, unknown>> = {
      recepcion: {
        ...comunes,
        ...conClave,
        sucursal_id: de.sucursal,
        proveedor_id: proveedorDe,
        nivel: "COMPRA_SIMPLE",
        hecho_en: "2026-11-10T15:00:00Z",
      },
      comprobante_de_proveedor: {
        ...comunes,
        ...conClave,
        proveedor_id: proveedorDe,
        clase: "FACTURA",
        tipo: "FACTURA_A",
        punto_de_venta: 1,
        numero: 1,
        fecha_del_comprobante: "2026-11-10",
        neto_gravado: 1000,
        no_gravado: 0,
        exento: 0,
        iva: 210,
        tributos_total: 0,
        credito_fiscal_computable: 210,
        total_calculado: 1210,
        total_segun_factura: 1210,
        proveedor_razon_social: "Proveedor Sur",
        nivel: "CON_COMPROBANTE",
      },
      conciliacion: { ...comunes },
      pago_de_comprobante: { ...comunes },
      correccion_de_compra: { ...comunes },
      devolucion_a_proveedor: {
        ...comunes,
        ...conClave,
        sucursal_id: de.sucursal,
        proveedor_id: proveedorDe,
        motivo_id: motivo,
        hecho_en: "2026-11-10T15:00:00Z",
      },
      correccion_de_lo_recibido: { ...comunes },
    };
    const fila = filas[tabla];
    const columnas = Object.keys(fila);
    return {
      texto: `insert into ${tabla} (${columnas.join(", ")}) values (${columnas.map((_, i) => `$${i + 1}`).join(", ")})`,
      parametros: Object.values(fila),
    };
  };

  it.each(TABLAS)(
    "%s: a nombre de OTRA persona, rechazado por la política; con la persona del contexto, la política no lo frena",
    async (tabla) => {
      await conAppDe(aparte.base, m, async (s) => {
        const ajena = alta(tabla, m, proveedor, otra.persona);
        denegado(await s.intentar(ajena.texto, ajena.parametros));
        const propia = alta(tabla, m, proveedor, m.persona);
        sinFrenoDeLaPolitica(await s.intentar(propia.texto, propia.parametros));
      });
    },
  );

  it.each(TABLAS)(
    "%s: en OTRA empresa, rechazado aunque la persona sea la del contexto",
    async (tabla) => {
      await conAppDe(aparte.base, m, async (s) => {
        const deOtra = alta(tabla, otra, proveedorAjeno, m.persona);
        // Rechazado, sea por la política (42501) o por el disparador previo que no ve la sucursal de otra empresa (23503): nunca entra.
        expect((await s.intentar(deOtra.texto, deOtra.parametros)).ok).toBe(false);
      });
    },
  );

  it("sin persona en el contexto, el alta se rechaza aunque la fila traiga una persona", async () => {
    await conAppDe(
      aparte.base,
      m,
      async (s) => {
        for (const tabla of TABLAS) {
          const fila = alta(tabla, m, proveedor, m.persona);
          denegado(await s.intentar(fila.texto, fila.parametros));
        }
      },
      null,
    );
  });

  it("la reversión afloja las ocho políticas, se puede repetir y la migración se vuelve a aplicar", async () => {
    const reversion = await leer("reversiones", "0149_revertir_cerraduras_de_la_base.sql");
    const migracion = await leer(ARCHIVO);
    await revertirElRenombre(dueno);
    const estado = async () => ({
      altas: await Promise.all(TABLAS.map((t) => politica(t, `${t}_app_alta`))),
      producto: await politica("producto", "producto_publico_de_carta"),
    });
    const atadas = (e: Awaited<ReturnType<typeof estado>>) =>
      e.altas.every((p) => (p?.with_check ?? "").includes("app_persona_id")) &&
      (e.producto?.qual ?? "").includes("disponibilidad_de_producto");

    expect(atadas(await estado())).toBe(true);
    await correr(reversion);
    const aflojada = await estado();
    expect(aflojada.altas.every((p) => !(p?.with_check ?? "").includes("app_persona_id"))).toBe(
      true,
    );
    expect(aflojada.altas.every((p) => (p?.with_check ?? "").includes("empresa_operable"))).toBe(
      true,
    );
    expect(aflojada.producto?.qual ?? "").not.toContain("disponibilidad_de_producto");
    expect(aflojada.producto?.qual ?? "").toContain("carta_publica");
    // La reversión deja libre su fila del registro y se puede repetir sin que cambie nada.
    const registro = await dueno.query("select 1 from migracion where nombre = $1", [ARCHIVO]);
    expect(registro.rowCount).toBe(0);
    await correr(reversion);
    expect(await estado()).toEqual(aflojada);
    // Y la migración vuelve a dejar las políticas atadas.
    await correr(migracion);
    expect(atadas(await estado())).toBe(true);
    // La base compartida del archivo vuelve a quedar como la dejan todas las migraciones.
    await correr(await leer(MIGRACION_DEL_RENOMBRE));
  });
});
