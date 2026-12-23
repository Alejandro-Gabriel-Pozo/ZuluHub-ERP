import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { RONDAS, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import {
  armarMundo,
  gastoDe,
  lecturas,
  pagoACuenta,
  retencion,
  type MundoDePagos,
} from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";

/**
 * La retención PROPORCIONAL del pago a cuenta (DEC-COM-176, dueño, 14/12/2026, «Proporcional»), con la base real, los casos de uso reales y el libro real: cuánto de cada retención y de lo transferido queda imputado a
 * cada factura (el ejemplo de la maqueta aprobada), la repetición del mismo pago (I1: un pago y las mismas imputaciones) y dos pagos a la vez sobre las mismas facturas (nunca se imputa de más; el segundo ve lo que
 * queda y su retención queda abierta).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

describe.skipIf(base === null)("compras: la retención proporcional del pago a cuenta", () => {
  let c: MontajeDeCompras;
  let l: ReturnType<typeof lecturas>;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    l = lecturas(c);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** Lo imputado por cada asiento del pago (su orden) a cada factura, en orden: `[orden, factura, importe]`. */
  const imputadoPorAsiento = async (pagoId: string) =>
    (
      await c.filas<{ orden: number; factura: string; importe: string }>(
        `select sa.origen_orden as orden, sd.origen_id::text as factura, sum(i.importe)::text as importe
           from imputacion_de_saldo i
           join asiento_de_saldo sa on sa.id = i.saldante_id and sa.empresa_id = i.empresa_id
           join asiento_de_saldo sd on sd.id = i.saldado_id and sd.empresa_id = i.empresa_id
          where sa.origen_tipo = 'compras.pago_a_proveedor' and sa.origen_id = $1
          group by sa.origen_orden, sd.origen_id
          order by sa.origen_orden, sd.origen_id`,
        [pagoId],
      )
    ).map((f) => [f.orden, f.factura, f.importe]);

  /** Las dos facturas de la maqueta (142.800,00 y 41.500,00; netos que cierran con IVA 21 %) y el pedido que las paga con Ganancias 2.764,00. */
  const facturasDeLaMaqueta = async (m: MundoDePagos) => {
    const a = await gastoDe(c, m, "118016.53", "142800.00");
    const b = await gastoDe(c, m, "34297.52", "41500.00", {
      imputaciones: [{ sucursalId: m.e.otraSucursal, porcentaje: "100" }],
    });
    const extra = {
      medios: [{ medio: "TRANSFERENCIA", importe: "181536.00" }],
      imputaciones: [
        { comprobanteId: a, importe: "142800.00" },
        { comprobanteId: b, importe: "41500.00" },
      ],
      retenciones: [retencion({ importe: "2764.00" })],
    };
    return { a, b, extra };
  };
  /** Lo esperado del ejemplo, ordenado como la consulta (por orden del asiento y por id de la factura). */
  const esperadoDeLaMaqueta = (a: string, b: string) =>
    [
      [1, a, "140658.39"],
      [1, b, "40877.61"],
      [11, a, "2141.61"],
      [11, b, "622.39"],
    ].sort((x, y) =>
      x[0] === y[0] ? String(x[1]).localeCompare(String(y[1])) : Number(x[0]) - Number(y[0]),
    );

  it("DINERO: el ejemplo de la maqueta, Ganancias 2.764,00 sobre 142.800,00 y 41.500,00, queda 2.141,61 y 622,39; lo transferido completa cada factura", async () => {
    const m = await armarMundo(c);
    const { a, b, extra } = await facturasDeLaMaqueta(m);
    const r = valorDe(
      await c.casos.declararPagoACuenta(m.e.gerente, pagoACuenta(m, extra) as never),
    );
    expect(r).toMatchObject({ yaExistia: false, excedente: "0.00" });
    expect(await imputadoPorAsiento(r.pagoId)).toEqual(esperadoDeLaMaqueta(a, b));
    expect([await l.pendiente(a), await l.pendiente(b)]).toEqual(["0.00", "0.00"]);
    expect(await l.saldo(m)).toBe("0.00");
    // Cada asiento sigue siendo uno por clase y por el total (la forma del libro no cambia).
    expect(
      (await l.asientosDelPago(r.pagoId)).map((x) => [x.orden, x.importe, x.imputado]),
    ).toEqual([
      [1, "-181536.00", "181536.00"],
      [11, "-2764.00", "2764.00"],
    ]);
  });

  it("I1: el mismo pago enviado dos veces (misma clave) deja un pago y las mismas imputaciones, y devuelve yaExistia", async () => {
    const m = await armarMundo(c);
    const { a, b, extra } = await facturasDeLaMaqueta(m);
    const pedido = pagoACuenta(m, extra);
    const [primero, segundo] = [
      valorDe(await c.casos.declararPagoACuenta(m.e.gerente, pedido as never)),
      valorDe(await c.casos.declararPagoACuenta(m.e.gerente, pedido as never)),
    ];
    expect(segundo).toEqual({ pagoId: primero.pagoId, yaExistia: true, excedente: "0.00" });
    expect(
      await l.cuantos("pago_a_proveedor", "empresa_id = $1 and anula_a is null", [m.e.empresa]),
    ).toBe(1);
    expect(await imputadoPorAsiento(primero.pagoId)).toEqual(esperadoDeLaMaqueta(a, b));
    expect(
      await l.cuantos(
        "imputacion_de_saldo i join asiento_de_saldo sa on sa.id = i.saldante_id and sa.empresa_id = i.empresa_id",
        "sa.origen_id = $1",
        [primero.pagoId],
      ),
    ).toBe(4);
  });

  it("anular el pago espeja los mismos centavos y lo imputado al pagar no se recalcula", async () => {
    const m = await armarMundo(c);
    const { a, b, extra } = await facturasDeLaMaqueta(m);
    const { pagoId } = valorDe(
      await c.casos.declararPagoACuenta(m.e.gerente, pagoACuenta(m, extra) as never),
    );
    const antes = await l.asientosDelPago(pagoId);
    valorDe(
      await c.casos.anularPagoACuenta(m.e.gerente, {
        clave: randomUUID(),
        pagoId,
        motivo: "Pago mal cargado",
      }),
    );
    const despues = await l.asientosDelPago(pagoId);
    for (const asiento of antes) {
      expect(despues.map((x) => [x.orden, x.importe])).toContainEqual([
        asiento.orden,
        asiento.importe.replace("-", ""),
      ]);
    }
    expect([await l.pendiente(a), await l.pendiente(b)]).toEqual(["142800.00", "41500.00"]);
  });

  it("CONCURRENCIA: dos pagos con retención a la vez sobre las mismas dos facturas: uno reparte como la maqueta y el otro no imputa nada (todo a favor y la retención abierta)", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armarMundo(c);
      const { a, b, extra } = await facturasDeLaMaqueta(m);
      c.armarBarrera(2);
      const rs = await Promise.all([
        c.casos.declararPagoACuenta(m.e.gerente, pagoACuenta(m, extra) as never),
        c.casos.declararPagoACuenta(m.e.gerente, pagoACuenta(m, extra) as never),
      ]).finally(() => c.soltarBarrera());
      for (const r of rs) expect(codigoDe(r)).not.toBe("ConcurrenciaAgotada");
      const [uno, otro] = rs.map((r) => valorDe(r));
      if (uno === undefined || otro === undefined) throw new Error("faltan los dos pagos");
      const [ganador, segundo] = uno.excedente === "0.00" ? [uno, otro] : [otro, uno];
      // El segundo vio las facturas saldadas: lo transferido queda a favor y la retención, abierta.
      expect(segundo.excedente).toBe("184300.00");
      expect(await imputadoPorAsiento(ganador.pagoId)).toEqual(esperadoDeLaMaqueta(a, b));
      expect(await imputadoPorAsiento(segundo.pagoId)).toEqual([]);
      expect([await l.pendiente(a), await l.pendiente(b)]).toEqual(["0.00", "0.00"]);
      expect(await l.saldo(m)).toBe("-184300.00");
    }
  });
});
