import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { claveNueva } from "./caja-apoyo";
import { crearBaseAparte } from "./entorno";
import { conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import type { Intento, SesionDePrueba } from "./sesiones";
import {
  armarEmpresa,
  cabecera,
  cargarCompleta,
  hayAlguienEsperando,
  idDe,
  importe,
  linea,
  numeroNuevo,
  pendienteDelDueno,
  type Empresa,
} from "./venta-sin-emision-apoyo";

/**
 * Migración 0154 (CVC-1): lo que pasa cuando dos personas actúan a la vez, con dos conexiones reales (una queda esperando el bloqueo de la otra). Cada caso arma su propia empresa y confirma datos
 * de verdad. Previene: dos notas de crédito que juntas superan la factura, una factura anulada con una nota vigente, el mismo número cargado dos veces, un pendiente completado dos veces,
 * un comprobante contra un punto que se está desactivando.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("migración 0154: concurrencia (dos conexiones)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  const b = () => propia.base;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  /** Una empresa nueva con su punto, y una factura A de $ 1.210,00 ya confirmada. */
  async function escenario(): Promise<{ m: Mundo; e: Empresa; factura: string }> {
    const m = await crearMundo(dueno);
    const e = await armarEmpresa(dueno, m);
    let factura = "";
    await conAppDe(b(), m, async (s) => {
      factura = await cargarCompleta(s, e);
      expect((await s.confirmar()).ok).toBe(true);
    });
    return { m, e, factura };
  }

  /**
   * `primero` actúa y NO confirma; `segundo` llega en otra conexión y queda esperando; después `primero` confirma. Devuelve lo que le pasó al segundo (y si confirmó, lo confirma).
   */
  async function turnarse(
    m: Mundo,
    primero: (s: SesionDePrueba) => Promise<Intento>,
    segundo: (s: SesionDePrueba) => Promise<Intento>,
  ): Promise<{ primero: Intento; segundo: Intento }> {
    return conAppDe(b(), m, async (s1) => {
      const r1 = await primero(s1);
      const enVuelo = conAppDe(b(), m, async (s2) => {
        const r2 = await segundo(s2);
        if (r2.ok) expect((await s2.confirmar()).ok).toBe(true);
        return r2;
      });
      expect(await hayAlguienEsperando(dueno)).toBe(true);
      if (r1.ok) expect((await s1.confirmar()).ok).toBe(true);
      return { primero: r1, segundo: await enVuelo };
    });
  }

  /** Cabecera + línea + importe (lo que se confirma); devuelve el resultado de la CABECERA, que es donde choca. */
  async function cargarConLineas(
    s: SesionDePrueba,
    e: Empresa,
    c: { numero?: number; clave?: string },
  ): Promise<Intento> {
    const r = await cabecera(s, e, c);
    if (r.ok) {
      const id = idDe(r);
      await linea(s, e, id, 1, "21", "1000.00", "210.00");
      await importe(s, e, id, "21", "1000.00", "210.00");
    }
    return r;
  }

  const nc = (e: Empresa, factura: string) => (s: SesionDePrueba) =>
    cabecera(s, e, {
      clase: "NOTA_DE_CREDITO",
      tipo: "NOTA_CREDITO_A",
      asociada: factura,
      neto: "700.00",
      iva: "147.00",
      total: "847.00",
    }).then(async (r) => {
      if (r.ok) {
        const id = idDe(r);
        await linea(s, e, id, 1, "21", "700.00", "147.00");
        await importe(s, e, id, "21", "700.00", "147.00");
      }
      return r;
    });

  it("dos notas de crédito que juntas superan la factura: entra una sola, la otra espera y se rechaza", async () => {
    const { m, e, factura } = await escenario();
    const r = await turnarse(m, nc(e, factura), nc(e, factura));
    expect(r.primero.ok).toBe(true);
    expect(!r.segundo.ok && r.segundo.restriccion).toBe("cvc_c_nc_saldo_ck");
    const n = await dueno.query<{ n: number }>(
      "select count(*)::int as n from comprobante_de_venta_cargado where factura_asociada_id = $1 and estado <> 'ANULADO'",
      [factura],
    );
    expect(n.rows[0]?.n).toBe(1);
  });

  it("una nota que entra mientras se anula su factura: o se anula sin notas, o la nota falla; nunca una factura ANULADA con una nota vigente", async () => {
    // La nota entra primero (sin confirmar): la anulación espera y, al confirmarse la nota, se rechaza.
    const a = await escenario();
    const ra = await turnarse(a.m, nc(a.e, a.factura), (s) =>
      s.intentar(
        `update comprobante_de_venta_cargado set estado = 'ANULADO', anulado_por = $2, anulado_en = now(), motivo_de_anulacion = 'Prueba' where id = $1`,
        [a.factura, a.m.persona],
      ),
    );
    expect(ra.primero.ok).toBe(true);
    expect(!ra.segundo.ok && ra.segundo.restriccion).toBe("cvc_c_factura_con_notas");

    // La anulación va primero (sin confirmar): la nota espera y, al anularse la factura, se rechaza.
    const c = await escenario();
    const rc = await turnarse(
      c.m,
      (s) =>
        s.intentar(
          `update comprobante_de_venta_cargado set estado = 'ANULADO', anulado_por = $2, anulado_en = now(), motivo_de_anulacion = 'Prueba' where id = $1`,
          [c.factura, c.m.persona],
        ),
      nc(c.e, c.factura),
    );
    expect(rc.primero.ok).toBe(true);
    expect(!rc.segundo.ok && rc.segundo.restriccion).toBe("cvc_c_nota_factura_ck");
    const vigentes = await dueno.query<{ n: number }>(
      `select count(*)::int as n from comprobante_de_venta_cargado f join comprobante_de_venta_cargado n on n.factura_asociada_id = f.id
        where f.estado = 'ANULADO' and n.estado <> 'ANULADO' and f.empresa_id = any($1)`,
      [[a.m.empresa, c.m.empresa]],
    );
    expect(vigentes.rows[0]?.n).toBe(0);
  });

  it("el mismo número cargado a la vez desde dos conexiones: una gana, la otra recibe 23505", async () => {
    const { m, e } = await escenario();
    const numero = numeroNuevo();
    const carga = (s: SesionDePrueba) => cargarConLineas(s, e, { numero });
    const r = await turnarse(m, carga, carga);
    expect(r.primero.ok).toBe(true);
    expect(!r.segundo.ok && r.segundo.restriccion).toBe("cvc_c_duplicado_uk");
  });

  it("doble envío con la misma clave de idempotencia en paralelo: una sola fila", async () => {
    const { m, e } = await escenario();
    const k = claveNueva();
    const carga = (s: SesionDePrueba) => cargarConLineas(s, e, { clave: k });
    const r = await turnarse(m, carga, carga);
    expect(r.primero.ok).toBe(true);
    expect(!r.segundo.ok && r.segundo.restriccion).toBe("cvc_c_clave_uk");
    const n = await dueno.query<{ n: number }>(
      "select count(*)::int as n from comprobante_de_venta_cargado where clave_idempotencia = $1",
      [k],
    );
    expect(n.rows[0]?.n).toBe(1);
  });

  it("completar un pendiente dos veces a la vez: una gana y la otra ve que ya está completado", async () => {
    const { m, e } = await escenario();
    const id = await pendienteDelDueno(dueno, e);
    // Quien llega segundo manda OTRO contenido (a cuenta, sin medio): si el primero ya completó, no se puede reescribir lo completado.
    const completar = (aCuenta: boolean) => async (s: SesionDePrueba) => {
      const r = await s.intentar(
        `update comprobante_de_venta_cargado set estado = 'REGISTRADO', neto_gravado = 1000, no_gravado = 0, exento = 0, iva = 210, medio_de_pago_id = $2, a_cuenta = $4,
           completado_por = $3 where id = $1`,
        [id, aCuenta ? null : e.medio, m.persona, aCuenta],
      );
      if (r.ok) {
        await linea(s, e, id, 1, "21", "1000.00", "210.00");
        await importe(s, e, id, "21", "1000.00", "210.00");
      }
      return r;
    };
    const r = await turnarse(m, completar(false), completar(true));
    expect(r.primero.ok).toBe(true);
    expect(!r.segundo.ok && r.segundo.restriccion).toBe("comprobante_de_venta_cargado_inmutable");
    const medio = await dueno.query<{ a_cuenta: boolean; medio_de_pago_id: string | null }>(
      "select a_cuenta, medio_de_pago_id from comprobante_de_venta_cargado where id = $1",
      [id],
    );
    expect(medio.rows[0]).toEqual({ a_cuenta: false, medio_de_pago_id: e.medio });
    const lineas = await dueno.query<{ n: number }>(
      "select count(*)::int as n from linea_de_venta_cargada where comprobante_id = $1",
      [id],
    );
    expect(lineas.rows[0]?.n).toBe(1);
  });

  it("desactivar el punto mientras se carga un comprobante, y al revés: se turnan y nunca entra uno contra un punto ya inactivo", async () => {
    // La desactivación va primero (sin confirmar): la carga espera y, al confirmarse, se rechaza.
    const a = await escenario();
    const desactivar = (x: { m: Mundo; e: Empresa }) => (s: SesionDePrueba) =>
      s.intentar(
        `update punto_de_venta_externo set estado = 'INACTIVO', desactivado_por = $2 where id = $1`,
        [x.e.punto, x.m.persona],
      );
    const ra = await turnarse(a.m, desactivar(a), (s) => cabecera(s, a.e));
    expect(ra.primero.ok).toBe(true);
    expect(!ra.segundo.ok && ra.segundo.restriccion).toBe("cvc_c_punto_inactivo");

    // La carga va primero (sin confirmar): la desactivación espera y gana después; el comprobante ya entró.
    const c = await escenario();
    const rc = await turnarse(
      c.m,
      (s) => cargarCompleta(s, c.e).then(() => ({ ok: true as const, filas: 1, rows: [] })),
      desactivar(c),
    );
    expect(rc.primero.ok && rc.segundo.ok).toBe(true);
    const estado = await dueno.query<{ estado: string }>(
      "select estado from punto_de_venta_externo where id = $1",
      [c.e.punto],
    );
    expect(estado.rows[0]?.estado).toBe("INACTIVO");
  });
});
