import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * Compras GS-3, «Anular un gasto»: con la base real, los casos de uso reales y el libro real. I5: anular dos veces deja UNA anulación y no escribe; con un pago vigente no se anula; el cargo se espeja y la
 * auditoría queda una vez. Concurrencia (dos anulaciones a la vez; anular contra pagar a la vez: nunca un gasto anulado Y pagado), atomicidad (si el libro falla no queda anulado), aislamiento entre empresas,
 * autorización, alcance por imputación y que lo que no es un gasto (una factura de mercadería, un comprobante ajeno) no se anula por esta puerta. La regresión de `anularFactura` (N3 y N4) la recorren
 * `compras-conciliacion-separada.test.ts` y compañía: la extracción no cambia su comportamiento.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: anular un gasto", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  type Base = Readonly<{ e: EscenarioDeCompras; proveedor: string; rubro: string; cuit: string }>;
  type M = Base & Readonly<{ gasto: string }>;

  /** Una empresa con proveedor, punto de venta, rubro «Electricidad» y un gasto de 12.100 repartido 60/40 ya registrado. */
  const armar = async (): Promise<M> => {
    const e: EscenarioDeCompras = await c.escenario();
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const rubro = valorDe(
      await c.casos.crearRubroDeGasto(e.gerente, { id: randomUUID(), nombre: "Electricidad" }),
    ).rubro.id;
    const cuit = cuitUnico();
    const m = { e, proveedor, rubro, cuit };
    const gasto = valorDe(await registrar(m, pedido(m))).comprobanteId;
    return { ...m, gasto };
  };

  const pedido = (m: Base, extra: Record<string, unknown> = {}) => ({
    clave: nuevoId(),
    proveedorId: m.proveedor,
    gasto: {
      tipo: "FACTURA_A",
      puntoDeVenta: 5,
      numero: numeroUnico(),
      fecha: "2026-10-15",
      vencimientoDePago: "2026-11-15",
      renglones: [{ rubroId: m.rubro, neto: "10000", alicuota: "21" }],
      percepciones: null,
      totalSegunFactura: "12100.00",
      cuitDelProveedor: m.cuit,
      imputaciones: [
        { sucursalId: m.e.sucursal, porcentaje: "60" },
        { sucursalId: m.e.otraSucursal, porcentaje: "40" },
      ],
      ...extra,
    },
  });
  const registrar = (
    m: Base,
    p: ReturnType<typeof pedido>,
    quien: ContextoOperativo = m.e.gerente,
  ) => c.casos.registrarGasto(quien, p);
  const anular = (
    m: M,
    quien: ContextoOperativo = m.e.gerente,
    id = m.gasto,
    motivo = "Se cargó mal",
  ) => c.casos.anularGasto(quien, { comprobanteId: id, motivo });
  const pagar = (m: M, quien: ContextoOperativo = m.e.gerente, id = m.gasto) =>
    c.casos.declararPago(quien, {
      clave: nuevoId(),
      comprobanteId: id,
      fechaDePago: "2026-10-11",
      medio: "TRANSFERENCIA",
    });

  const estado = async (id: string) =>
    (
      await c.filas<{ estado: string }>(
        "select estado from comprobante_de_proveedor where id = $1",
        [id],
      )
    )[0]?.estado;
  const asientos = (id: string) =>
    c.contar("select count(*) as n from asiento_de_saldo where origen_id = $1", [id]);
  const auditorias = async (m: M) => (await c.auditoria(m.e.empresa, "GASTO_ANULADO")).length;
  const pagos = (id: string) =>
    c.contar(
      "select count(*) as n from pago_de_comprobante where comprobante_id = $1 and anulado_en is null",
      [id],
    );

  it("anula el gasto: queda ANULADO con quién, cuándo y por qué; el cargo se espeja (nada se borra) y la auditoría queda una vez", async () => {
    const m = await armar();
    expect(await asientos(m.gasto)).toBe(1);
    expect(await anular(m)).toEqual({ ok: true, valor: { anulada: true } });
    expect(await estado(m.gasto)).toBe("ANULADO");
    expect(await asientos(m.gasto)).toBe(2);
    const espejo = await c.filas<{ importe: string; anula_a: string | null }>(
      `select d.importe::text as importe, a.anula_a from distribucion_de_asiento d
         join asiento_de_saldo a on a.id = d.asiento_id and a.empresa_id = d.empresa_id
        where a.origen_id = $1 order by a.anula_a nulls first, d.importe desc`,
      [m.gasto],
    );
    // Un cargo (7.260 y 4.840) y su espejo con los importes en negativo que lo anula (el neto es cero): nada se borra.
    expect(espejo.map((f) => [f.anula_a === null, f.importe])).toEqual([
      [true, "7260.00"],
      [true, "4840.00"],
      [false, "-4840.00"],
      [false, "-7260.00"],
    ]);
    const [fila] = await c.filas<{ por: string | null; motivo: string | null }>(
      "select anulado_por as por, motivo_de_anulacion as motivo from comprobante_de_proveedor where id = $1",
      [m.gasto],
    );
    expect(fila).toEqual({ por: m.e.personaDelGerente, motivo: "Se cargó mal" });
    expect(await auditorias(m)).toBe(1);
    // La factura queda libre: se puede volver a cargar el mismo número.
    const otra = pedido(m);
    const dato = pedido(m).gasto;
    expect((await registrar(m, { ...otra, gasto: { ...dato, numero: numeroUnico() } })).ok).toBe(
      true,
    );
  });

  it("I5: anular dos veces un gasto es COMPROBANTE_ANULADO y no escribe de nuevo; con un pago vigente no se anula (COMPROBANTE_YA_PAGADO con el id del pago) y sí después de anular el pago", async () => {
    const m = await armar();
    expect(await anular(m)).toMatchObject({ ok: true });
    expect(await anular(m)).toEqual({ ok: false, error: "COMPROBANTE_ANULADO" });
    expect([await asientos(m.gasto), await auditorias(m)]).toEqual([2, 1]);

    const pagado = await armar();
    const pago = valorDe(await pagar(pagado));
    const rechazo = await anular(pagado);
    expect(rechazo).toEqual({
      ok: false,
      error: { error: "COMPROBANTE_YA_PAGADO", pagoId: pago.pagoId },
    });
    expect(await estado(pagado.gasto)).toBe("REGISTRADO");
    expect(await asientos(pagado.gasto)).toBe(1);
    valorDe(
      await c.casos.anularPago(pagado.e.gerente, { pagoId: pago.pagoId, motivo: "Se pagó mal" }),
    );
    expect(await anular(pagado)).toMatchObject({ ok: true });
    expect(await estado(pagado.gasto)).toBe("ANULADO");
  });

  it("CONCURRENCIA: dos anulaciones a la vez dejan UNA (la otra es COMPROBANTE_ANULADO), un solo espejo y una sola auditoría", async () => {
    const m = await armar();
    c.armarBarrera(2);
    try {
      const rs = await Promise.all([anular(m), anular(m, m.e.administrador)]);
      expect(rs.filter((r) => r.ok)).toHaveLength(1);
      expect(rs.filter((r) => !r.ok && r.error === "COMPROBANTE_ANULADO")).toHaveLength(1);
    } finally {
      c.soltarBarrera();
    }
    expect([await asientos(m.gasto), await auditorias(m)]).toEqual([2, 1]);
  });

  it("CONCURRENCIA: anular y pagar a la vez: nunca un gasto anulado Y pagado (gana uno y el otro ve el estado nuevo)", async () => {
    const m = await armar();
    c.armarBarrera(2);
    try {
      const [a, p] = await Promise.all([anular(m), pagar(m, m.e.administrador)]);
      const anulado = (await estado(m.gasto)) === "ANULADO";
      const pagado = (await pagos(m.gasto)) === 1;
      expect(anulado && pagado).toBe(false);
      expect(a.ok || p.ok).toBe(true);
      if (anulado) expect(p).toEqual({ ok: false, error: "COMPROBANTE_ANULADO" });
      else expect(a).toMatchObject({ ok: false, error: { error: "COMPROBANTE_YA_PAGADO" } });
    } finally {
      c.soltarBarrera();
    }
  });

  it("ATOMICIDAD: si el libro falla al espejar el cargo el gasto sigue REGISTRADO, sin auditoría ni asiento de más; reintentar sin la falla lo anula", async () => {
    const m = await armar();
    c.inyectarFalla("libro");
    try {
      await expect(anular(m)).rejects.toThrow(/falla inyectada/);
    } finally {
      c.inyectarFalla(null);
    }
    expect(await estado(m.gasto)).toBe("REGISTRADO");
    expect([await asientos(m.gasto), await auditorias(m)]).toEqual([1, 0]);
    expect(await anular(m)).toMatchObject({ ok: true });
  });

  it("AUTORIZACIÓN: el operador no anula (SIN_PERMISO) y sin el permiso no se escribe nada; AISLAMIENTO: un gasto de otra empresa es COMPROBANTE_NO_ENCONTRADO", async () => {
    const m = await armar();
    const ajena = await armar();
    expect(await anular(m, m.e.operador)).toEqual({ ok: false, error: "SIN_PERMISO" });
    expect(await anular(m, m.e.gerente, ajena.gasto)).toEqual({
      ok: false,
      error: "COMPROBANTE_NO_ENCONTRADO",
    });
    expect(await estado(m.gasto)).toBe("REGISTRADO");
    expect(await estado(ajena.gasto)).toBe("REGISTRADO");
    expect(await auditorias(m)).toBe(0);
  });

  it("VALIDACIÓN: sin motivo, con un motivo vacío o con un id roto no se anula nada", async () => {
    const m = await armar();
    for (const motivo of ["", "   "]) {
      expect((await anular(m, m.e.gerente, m.gasto, motivo)).ok).toBe(false);
    }
    expect(await anular(m, m.e.gerente, "no-es-un-id")).toEqual({
      ok: false,
      error: "COMPROBANTE_NO_ENCONTRADO",
    });
    expect(await estado(m.gasto)).toBe("REGISTRADO");
  });

  it("ALCANCE: con alcance de una sola sucursal se anula el gasto que cae TODO en ella y no el repartido con otra", async () => {
    const m = await armar();
    const propio = valorDe(
      await registrar(
        m,
        pedido(m, { imputaciones: [{ sucursalId: m.e.sucursal, porcentaje: "100" }] }),
      ),
    ).comprobanteId;
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      expect(await anular(m, m.e.administrador)).toEqual({
        ok: false,
        error: "SUCURSAL_FUERA_DE_ALCANCE",
      });
      expect(await anular(m, m.e.administrador, propio)).toMatchObject({ ok: true });
    } finally {
      c.alcances.delete(persona);
    }
    expect(await estado(m.gasto)).toBe("REGISTRADO");
    expect(await estado(propio)).toBe("ANULADO");
  });

  it("lo que no es un gasto no se anula por esta puerta, y anularFactura sigue sin atender un gasto (falla cerrado)", async () => {
    const m = await armar();
    expect(
      await c.casos.anularFactura(m.e.gerente, { comprobanteId: m.gasto, motivo: "Se cargó mal" }),
    ).toEqual({ ok: false, error: "COMPROBANTE_NO_ENCONTRADO" });
    expect(await estado(m.gasto)).toBe("REGISTRADO");
  });
});
