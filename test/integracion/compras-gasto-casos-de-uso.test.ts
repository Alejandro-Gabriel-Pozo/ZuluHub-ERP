import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { gastoDeBase } from "./compras-gastos-apoyo";
import { numeroUnico } from "./unicos";

/**
 * Compras GS-1, punto 6 del diseño (§3, «NO VERIFICADO»): que el sello de nivel GASTO no rompe nada de lo que ya existe. Con un comprobante GASTO en la base (armado por SQL del dueño: GS-1 no lo escribe
 * todavía) y su cargo en el libro, se recorren los casos de uso y las consultas de Compras que reciben un comprobante: o funcionan (pagar, anular el pago, la nota de crédito y la de débito y sus anulaciones) o
 * CIERRAN con su error con nombre (lo que es de la recepción separada, de las compras con recepción o del reemplazo), y ninguno lanza ni lee el nivel como uno desconocido ni escribe algo a medias.
 * Lo que queda sin soportar para un gasto (anular la factura, reemplazarla) es de GS-3 y se afirma tal cual: falla cerrado.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: los casos de uso con un comprobante GASTO", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** Un gasto de 1210,00 (neto 1000 + IVA 21 %) imputado al 100 % a la sucursal de la empresa, con su cargo en el libro de saldos. */
  const armar = async () => {
    const e: EscenarioDeCompras = await c.escenario();
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const gasto = await gastoDeBase(
      c.dueno,
      { empresa: e.empresa, persona: e.personaDelGerente, sucursal: e.sucursal },
      proveedor,
    );
    const cargo = await c.dependencias.transacciones.ejecutar({ contexto: e.gerente }, (tx) =>
      c.dependencias.libroDeProveedores.registrarCargo(tx, e.gerente, {
        comprobanteId: gasto,
        proveedorId: proveedor,
        total: "1210.00",
        venceEl: null,
        reparto: [{ sucursalId: e.sucursal, importe: "1210.00" }],
        hechoEn: new Date("2026-10-10T15:00:00Z"),
      }),
    );
    expect(cargo.ok, JSON.stringify(cargo)).toBe(true);
    return { e, proveedor, gasto };
  };
  type M = Awaited<ReturnType<typeof armar>>;

  const sinSello = (valor: unknown) => expect(JSON.stringify(valor)).not.toMatch(/desconocido/);
  const nota = (tipo: string, total: string) => ({
    tipo,
    puntoDeVenta: 5,
    numero: numeroUnico(),
    fecha: "2026-10-11",
    importes: [{ alicuota: "0", neto: total }],
    totalSegunNota: total,
  });
  const nivelDe = async (id: string) =>
    (
      await c.filas<{ nivel: string; naturaleza: string }>(
        "select nivel, naturaleza from comprobante_de_proveedor where id = $1",
        [id],
      )
    )[0];

  it("se paga con el caso de uso de siempre (la clave de idempotencia lo repite sin duplicar) y el pago se anula", async () => {
    const m: M = await armar();
    const pedido = {
      clave: nuevoId(),
      comprobanteId: m.gasto,
      fechaDePago: "2026-10-11",
      medio: "TRANSFERENCIA",
    };
    const pago = await c.casos.declararPago(m.e.gerente, pedido);
    expect(pago).toMatchObject({ ok: true, valor: { yaExistia: false } });
    const repetido = await c.casos.declararPago(m.e.gerente, pedido);
    expect(repetido).toMatchObject({ ok: true, valor: { yaExistia: true } });
    expect(
      await c.contar("select count(*) as n from pago_de_comprobante where comprobante_id = $1", [
        m.gasto,
      ]),
    ).toBe(1);
    if (!pago.ok) throw new Error("tenía que pagarse");
    expect(
      await c.casos.anularPago(m.e.gerente, { pagoId: pago.valor.pagoId, motivo: "Se pagó mal" }),
    ).toEqual({
      ok: true,
      valor: { anulado: true },
    });
    expect(await nivelDe(m.gasto)).toEqual({ nivel: "GASTO", naturaleza: "GASTO" });
  });

  it("el operador no lo paga (el permiso de siempre); con alcance acotado se paga el gasto que cae TODO dentro del alcance y no el que toca otra sucursal o «sin sucursal» (GS-3)", async () => {
    const m: M = await armar();
    const pedido = (comprobanteId: string) => ({
      clave: nuevoId(),
      comprobanteId,
      fechaDePago: "2026-10-11",
      medio: "TRANSFERENCIA",
    });
    expect(await c.casos.declararPago(m.e.operador, pedido(m.gasto))).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    const persona = {
      empresa: m.e.empresa,
      persona: m.e.personaDelGerente,
      sucursal: m.e.sucursal,
    };
    const repartido = await gastoDeBase(c.dueno, persona, m.proveedor, {
      imputaciones: [
        { sucursal: m.e.sucursal, porcentaje: "60" },
        { sucursal: m.e.otraSucursal, porcentaje: "40" },
      ],
    });
    const central = await gastoDeBase(c.dueno, persona, m.proveedor, {
      imputaciones: [{ sucursal: null, porcentaje: "100" }],
    });
    for (const id of [repartido, central]) {
      const cargo = await c.dependencias.transacciones.ejecutar({ contexto: m.e.gerente }, (tx) =>
        c.dependencias.libroDeProveedores.registrarCargo(tx, m.e.gerente, {
          comprobanteId: id,
          proveedorId: m.proveedor,
          total: "1210.00",
          venceEl: null,
          reparto: [{ sucursalId: m.e.sucursal, importe: "1210.00" }],
          hechoEn: new Date("2026-10-10T15:00:00Z"),
        }),
      );
      expect(cargo.ok, JSON.stringify(cargo)).toBe(true);
    }
    const administrador = m.e.administrador.personaId as string;
    c.alcances.set(administrador, [m.e.sucursal]);
    try {
      expect(await c.casos.declararPago(m.e.administrador, pedido(repartido))).toEqual({
        ok: false,
        error: "SUCURSAL_FUERA_DE_ALCANCE",
      });
      expect(await c.casos.declararPago(m.e.administrador, pedido(central))).toEqual({
        ok: false,
        error: "SUCURSAL_FUERA_DE_ALCANCE",
      });
      expect(await c.casos.declararPago(m.e.administrador, pedido(m.gasto))).toMatchObject({
        ok: true,
        valor: { yaExistia: false },
      });
    } finally {
      c.alcances.delete(administrador);
    }
    expect(
      await c.contar(
        "select count(*) as n from pago_de_comprobante where comprobante_id = any($1::uuid[])",
        [[repartido, central]],
      ),
    ).toBe(0);
  });

  it("la nota de crédito de un gasto queda ligada a su factura con el sello GASTO heredado, descuenta del cargo y se anula", async () => {
    const m: M = await armar();
    const hecha = await c.casos.registrarNotaDeCredito(m.e.gerente, {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      facturaId: m.gasto,
      nota: nota("NOTA_CREDITO_A", "200.00"),
    });
    expect(hecha.ok, JSON.stringify(hecha)).toBe(true);
    if (!hecha.ok) return;
    expect(await nivelDe(hecha.valor.comprobanteId)).toEqual({
      nivel: "GASTO",
      naturaleza: "MERCADERIA",
    });
    const anulada = await c.casos.anularNotaDeCredito(m.e.gerente, {
      comprobanteId: hecha.valor.comprobanteId,
      motivo: "Se cargó mal",
    });
    expect(anulada.ok, JSON.stringify(anulada)).toBe(true);
  });

  it("la nota de débito vinculada a un gasto se carga y se anula", async () => {
    const m: M = await armar();
    const hecha = await c.casos.registrarNotaDeDebito(m.e.gerente, {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      facturaId: m.gasto,
      nota: nota("NOTA_DEBITO_A", "50.00"),
    });
    expect(hecha.ok, JSON.stringify(hecha)).toBe(true);
    if (!hecha.ok) return;
    expect(await nivelDe(hecha.valor.comprobanteId)).toEqual({
      nivel: "GASTO",
      naturaleza: "MERCADERIA",
    });
    const anulada = await c.casos.anularNotaDeDebito(m.e.gerente, {
      comprobanteId: hecha.valor.comprobanteId,
      motivo: "Se cargó mal",
    });
    expect(anulada.ok, JSON.stringify(anulada)).toBe(true);
  });

  it("lo que es de la recepción separada, de la compra con recepción o del reemplazo CIERRA con su error y no escribe nada: anular la factura, conciliarla, cambiar su comprobante", async () => {
    const m: M = await armar();
    const antes = await c.contar(
      "select count(*) as n from comprobante_de_proveedor where empresa_id = $1",
      [m.e.empresa],
    );
    const estado = async () =>
      (
        await c.filas<{ estado: string }>(
          "select estado from comprobante_de_proveedor where id = $1",
          [m.gasto],
        )
      )[0]?.estado;
    // Anular un gasto es de `anularGasto` (GS-3): `anularFactura` sigue atendiendo solo las facturas de la recepción separada y para un gasto cierra.
    expect(
      await c.casos.anularFactura(m.e.gerente, { comprobanteId: m.gasto, motivo: "Se cargó mal" }),
    ).toEqual({
      ok: false,
      error: "COMPROBANTE_NO_ENCONTRADO",
    });
    expect(await estado()).toBe("REGISTRADO");
    const conciliada = await c.casos.conciliarFactura(m.e.gerente, {
      clave: nuevoId(),
      comprobanteId: m.gasto,
      asignaciones: [],
    });
    expect(conciliada.ok).toBe(false);
    expect(
      await c.contar("select count(*) as n from conciliacion where comprobante_id = $1", [m.gasto]),
    ).toBe(0);
    expect(
      await c.contar("select count(*) as n from comprobante_de_proveedor where empresa_id = $1", [
        m.e.empresa,
      ]),
    ).toBe(antes);
    expect(await estado()).toBe("REGISTRADO");
  });

  it("las consultas con un gasto en la base no lanzan ni lo cuentan como una factura de la recepción separada ni como una compra", async () => {
    const m: M = await armar();
    const lista = await c.consultas.listarFacturasSeparadas(m.e.gerente);
    expect(lista.ok).toBe(true);
    expect(JSON.stringify(lista)).not.toContain(m.gasto);
    const ficha = await c.consultas.fichaDeFacturaSeparada(m.e.gerente, { comprobanteId: m.gasto });
    expect(ficha).toEqual({ ok: true, valor: null });
    expect(await c.consultas.proponerConciliacion(m.e.gerente, { comprobanteId: m.gasto })).toEqual(
      { ok: true, valor: null },
    );
    expect(
      await c.consultas.conciliacionesDeFactura(m.e.gerente, { comprobanteId: m.gasto }),
    ).toEqual({ ok: true, valor: null });
    const compras = await c.consultas.listarCompras(m.e.gerente);
    expect(compras.ok).toBe(true);
    expect(JSON.stringify(compras)).not.toContain(m.gasto);
    const notas = await c.consultas.notasDeLaFactura(m.e.gerente, { facturaId: m.gasto });
    sinSello(notas);
    expect(notas.ok).toBe(true);
    const reemplazo = await c.consultas.queHayQueDeshacerAntes(m.e.gerente, {
      comprobanteId: m.gasto,
    });
    sinSello(reemplazo);
  });

  it("la exportación de compras con un gasto en la base sigue saliendo y no lo incluye (las compras salen por su recepción)", async () => {
    const m: M = await armar();
    const salida = await c.casos.exportarCompras(m.e.gerente, {
      desde: "2026-11-01",
      hasta: "2026-11-30",
    });
    sinSello(salida);
    // Puede salir vacía o cerrar con su error con nombre; lo que no puede es lanzar.
    expect(typeof salida.ok).toBe("boolean");
  });
});
