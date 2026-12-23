import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { anularLaFactura } from "../../src/composicion/anular-factura-web";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * «Anular» una factura cargada sola por la composición web, con base real: deja el comprobante anulado y el saldo en cero con un contrasiento; repetir (un reintento tras un corte, o dos a la vez) no escribe de nuevo ni es un error;
 * anular contra pagar y contra conciliar nunca deja las dos cosas; el Libro IVA muestra la anulación en el mes en que se anula; sin permiso u otra empresa, el genérico.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("anular una factura: composición web", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    c.encenderPerilla("recepcion_separada");
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const dependencias = () => ({
    casosDeUso: () => c.casos,
    respuesta: { registrar: () => undefined },
  });
  const armar = async () => {
    const e: EscenarioDeCompras = await c.escenario();
    valorDe(
      await c.casos.configurarCompras(e.gerente, {
        nivel: "RECEPCION_SEPARADA",
        versionEsperada: 1,
      }),
    );
    const deposito = await c.deposito(e);
    const { producto } = await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" });
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    return { e, deposito, producto, proveedor, cuit: cuitUnico() };
  };
  type M = Awaited<ReturnType<typeof armar>>;
  /** Una factura de 1000 g a $ 1 + 21 %. */
  const facturar = async (m: M) =>
    valorDe(
      await c.casos.registrarFactura(m.e.operador, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        factura: {
          tipo: "FACTURA_A",
          puntoDeVenta: 5,
          numero: numeroUnico(),
          fecha: "2026-09-10",
          lineas: [
            { productoId: m.producto, cantidadFacturada: "1000", precioNeto: "1", alicuota: "21" },
          ],
          totalSegunFactura: "1210.00",
          cuitDelProveedor: m.cuit,
        },
      }),
    ).comprobanteId;
  const anular = (quien: M["e"]["gerente"], comprobanteId: string, motivo = "Se cargó mal") =>
    anularLaFactura(dependencias(), quien, { comprobanteId, motivo });
  const estado = async (id: string) =>
    (
      await c.filas<{ estado: string }>(
        "select estado from comprobante_de_proveedor where id = $1",
        [id],
      )
    )[0]?.estado;
  /** Lo que se le debe al proveedor según el libro. */
  const saldo = async (m: M) =>
    (
      await c.filas<{ s: string }>(
        "select saldo::text as s from saldo_de_parte where parte_id = $1 and sentido = 'A_PAGAR'",
        [m.proveedor],
      )
    )[0]?.s ?? "0.00";
  const anulaciones = async (m: M) => (await c.auditoria(m.e.empresa, "FACTURA_ANULADA")).length;

  it("anula, deja el saldo en cero y el Libro IVA la muestra anulada en el mes de la anulación", async () => {
    const m = await armar();
    const factura = await facturar(m);
    expect(await anular(m.e.gerente, factura)).toEqual({ ok: true, dato: { yaEstaba: false } });
    expect(await estado(factura)).toBe("ANULADO");
    expect(await saldo(m)).toBe("0.00");
    const mesDeLaAnulacion = String(
      (
        await c.filas<{ m: string }>(
          "select to_char(anulado_en at time zone 'America/Argentina/Buenos_Aires', 'YYYY-MM') as m from comprobante_de_proveedor where id = $1",
          [factura],
        )
      )[0]?.m,
    );
    const filasEn = async (desde: string, hasta: string) =>
      valorDe(await c.consultas.libroIvaCompras(m.e.gerente, { desde, hasta }))
        .filas.filter((f) => f.comprobanteId === factura)
        .map((f) => f.tipoDeFila);
    // La factura es de septiembre: ese mes sigue mostrando solo el comprobante; la anulación aparece en el mes en que se anuló.
    expect(mesDeLaAnulacion > "2026-09").toBe(true);
    expect(await filasEn("2026-09-01", "2026-09-30")).toEqual(["COMPROBANTE"]);
    const ultimoDia = new Date(
      Date.UTC(Number(mesDeLaAnulacion.slice(0, 4)), Number(mesDeLaAnulacion.slice(5)), 0),
    )
      .toISOString()
      .slice(0, 10);
    expect(await filasEn(`${mesDeLaAnulacion}-01`, ultimoDia)).toContain("ANULACION");
  });

  it("dos a la vez y un reintento: una sola anulación y ninguno es un error", async () => {
    const m = await armar();
    const factura = await facturar(m);
    c.armarBarrera(2);
    let dos;
    try {
      dos = await Promise.all([anular(m.e.gerente, factura), anular(m.e.administrador, factura)]);
    } finally {
      c.soltarBarrera();
    }
    expect(dos.map((r) => (r.ok ? r.dato.yaEstaba : null)).sort()).toEqual([false, true]);
    expect(await anular(m.e.gerente, factura)).toEqual({ ok: true, dato: { yaEstaba: true } });
    expect(await anulaciones(m)).toBe(1);
    expect(await saldo(m)).toBe("0.00");
  });

  it("anular contra pagar: nunca queda anulada y pagada", async () => {
    for (let ronda = 0; ronda < 4; ronda += 1) {
      const m = await armar();
      const factura = await facturar(m);
      c.armarBarrera(2);
      let dos;
      try {
        dos = await Promise.all([
          anular(m.e.gerente, factura),
          c.casos.declararPago(m.e.administrador, {
            clave: nuevoId(),
            comprobanteId: factura,
            fechaDePago: "2026-10-11",
            medio: "TRANSFERENCIA",
          }),
        ]);
      } finally {
        c.soltarBarrera();
      }
      expect(dos.filter((r) => r.ok)).toHaveLength(1);
      expect(await estado(factura)).toBe(dos[0].ok ? "ANULADO" : "REGISTRADO");
      expect(await saldo(m)).toBe("0.00");
    }
  });

  it("anular contra conciliar: gana una sola", async () => {
    for (let ronda = 0; ronda < 4; ronda += 1) {
      const m = await armar();
      const factura = await facturar(m);
      const recepcion = valorDe(
        await c.casos.registrarRecepcion(m.e.operador, {
          clave: nuevoId(),
          sucursalId: m.e.sucursal,
          proveedorId: m.proveedor,
          renglones: [
            {
              productoId: m.producto,
              unidadDeCompraId: "KILOGRAMO",
              cantidad: "1",
              precioPor: "UNIDAD",
              unidadDePrecioId: "KILOGRAMO",
              precio: "1000",
            },
          ],
        }),
      ).recepcionId;
      valorDe(
        await c.casos.confirmarRecepcion(m.e.gerente, {
          recepcionId: recepcion,
          depositoId: m.deposito,
        }),
      );
      c.armarBarrera(2);
      let dos;
      try {
        dos = await Promise.all([
          anular(m.e.gerente, factura),
          c.casos.conciliarFactura(m.e.administrador, {
            clave: nuevoId(),
            comprobanteId: factura,
            asignaciones: [
              {
                lineaDeFactura: 1,
                recepcionId: recepcion,
                lineaDeRecepcion: 1,
                cantidad: "1000",
              },
            ],
          }),
        ]);
      } finally {
        c.soltarBarrera();
      }
      expect(dos.filter((r) => r.ok)).toHaveLength(1);
      expect(await estado(factura)).toBe(dos[0].ok ? "ANULADO" : "REGISTRADO");
    }
  });

  it("el empleado, otra empresa, sin motivo o con un campo de más: el genérico y nada cambia; a una ya anulada tampoco se le filtra el estado", async () => {
    const m = await armar();
    const otra = await armar();
    const factura = await facturar(m);
    for (const [quien, crudo] of [
      [m.e.operador, { comprobanteId: factura, motivo: "x y" }],
      [otra.e.gerente, { comprobanteId: factura, motivo: "x y" }],
      [m.e.gerente, { comprobanteId: factura, motivo: " " }],
      [m.e.gerente, { comprobanteId: factura, motivo: "x y", empresaId: otra.e.empresa }],
    ] as const) {
      expect((await anularLaFactura(dependencias(), quien, crudo)).ok).toBe(false);
    }
    expect(await estado(factura)).toBe("REGISTRADO");
    valorDe(await c.casos.anularFactura(m.e.gerente, { comprobanteId: factura, motivo: "Mal" }));
    expect((await anular(m.e.operador, factura)).ok).toBe(false);
    expect((await anular(otra.e.gerente, factura)).ok).toBe(false);
  });
});
