import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { valorDe, nuevoId } from "./clientes-apoyo";
import { RONDAS } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import {
  armarMundo,
  gastoDe,
  lecturas,
  pagoACuenta,
  type MundoDePagos,
} from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";

/**
 * Compras CP-2a, dos actores a la vez sobre lo mismo, con la base real (serializable, con reintento): (a) dos pagos a cuenta sobre la misma factura nunca imputan más que lo pendiente y lo que sobra va a crédito; (b) un pago a
 * cuenta contra anular el gasto: gana uno solo; (c) dos pagos que cruzan las mismas facturas en orden inverso ([A, B] y [B, A]) no se abrazan; (f) dos anulaciones del mismo pago dejan una. Ninguno agota los reintentos.
 * (d) y (e), que necesitan aplicar un anticipo, son de CP-2a-2.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

describe.skipIf(base === null)("compras: el pago a cuenta con dos actores a la vez", () => {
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

  const codigo = (r: Parameters<typeof codigoDe>[0]): string =>
    !r.ok && typeof r.error === "object" && r.error !== null && "error" in r.error
      ? String(r.error.error)
      : codigoDe(r);
  const pagar = (m: MundoDePagos, extra: Record<string, unknown>) =>
    c.casos.declararPagoACuenta(m.e.gerente, pagoACuenta(m, extra) as never);
  const enParalelo = async <T>(trabajos: readonly (() => Promise<T>)[]): Promise<T[]> => {
    c.armarBarrera(trabajos.length);
    try {
      return await Promise.all(trabajos.map((t) => t()));
    } finally {
      c.soltarBarrera();
    }
  };
  /** Lo mismo con dos trabajos de resultados distintos. */
  const enParaleloDe = async <A, B>(a: () => Promise<A>, b: () => Promise<B>): Promise<[A, B]> => {
    c.armarBarrera(2);
    try {
      return await Promise.all([a(), b()]);
    } finally {
      c.soltarBarrera();
    }
  };
  const sinAgotar = (rs: readonly Parameters<typeof codigoDe>[0][]) => {
    for (const r of rs) expect(codigo(r)).not.toBe("ConcurrenciaAgotada");
  };

  it("(a) dos pagos a cuenta a la vez sobre la misma factura: nunca se imputa más que lo pendiente; el segundo ve lo que queda y el resto va a crédito", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armarMundo(c);
      const f = await gastoDe(c, m, "1000.00", "1210.00");
      const pedido = {
        medios: [{ medio: "TRANSFERENCIA", importe: "1210.00" }],
        imputaciones: [{ comprobanteId: f, importe: "1210.00" }],
      };
      const rs = await enParalelo([() => pagar(m, pedido), () => pagar(m, pedido)]);
      sinAgotar(rs);
      expect(rs.every((r) => r.ok)).toBe(true);
      const [{ t }] = (await c.filas<{ t: string }>(
        `select coalesce(sum(i.importe), 0)::text as t from imputacion_de_saldo i join asiento_de_saldo a on a.id = i.saldado_id and a.empresa_id = i.empresa_id where a.origen_id = $1`,
        [f],
      )) as [{ t: string }];
      expect(t).toBe("1210.00");
      expect(await l.pendiente(f)).toBe("0.00");
      expect(await l.saldo(m)).toBe("-1210.00");
      const excedentes = rs.flatMap((r) => (r.ok ? [r.valor.excedente] : [])).sort();
      expect(excedentes).toEqual(["0.00", "1210.00"]);
    }
  });

  it("(b) pagar a cuenta y anular el gasto a la vez: gana uno solo (o el gasto queda con el pago, o queda anulado sin pagos)", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armarMundo(c);
      const f = await gastoDe(c, m, "1000.00", "1210.00");
      const [p, a] = await enParaleloDe(
        () =>
          pagar(m, {
            medios: [{ medio: "QR", importe: "500.00" }],
            imputaciones: [{ comprobanteId: f, importe: "500.00" }],
          }),
        () => c.casos.anularGasto(m.e.gerente, { comprobanteId: f, motivo: "Se cargó mal" }),
      );
      sinAgotar([p, a]);
      expect(p.ok !== a.ok).toBe(true);
      const [fila] = await c.filas<{ estado: string }>(
        "select estado from comprobante_de_proveedor where id = $1",
        [f],
      );
      if (p.ok) {
        expect(codigo(a)).toBe("COMPROBANTE_CON_PAGOS");
        expect(fila?.estado).toBe("REGISTRADO");
        expect(await l.pendiente(f)).toBe("710.00");
      } else {
        expect(codigo(p)).toBe("COMPROBANTE_ANULADO");
        expect(fila?.estado).toBe("ANULADO");
        expect(await l.cuantos("pago_a_proveedor", "empresa_id = $1", [m.e.empresa])).toBe(0);
      }
    }
  });

  it("(c) dos pagos que imputan [A, B] y [B, A] a la vez no se abrazan: los dos entran, las facturas quedan saldadas una vez y el resto va a crédito", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armarMundo(c);
      const a = await gastoDe(c, m, "1000.00", "1210.00");
      const b = await gastoDe(c, m, "1000.00", "1210.00");
      const medios = [{ medio: "TRANSFERENCIA", importe: "2420.00" }];
      const rs = await enParalelo([
        () =>
          pagar(m, {
            medios,
            imputaciones: [
              { comprobanteId: a, importe: "1210.00" },
              { comprobanteId: b, importe: "1210.00" },
            ],
          }),
        () =>
          pagar(m, {
            medios,
            imputaciones: [
              { comprobanteId: b, importe: "1210.00" },
              { comprobanteId: a, importe: "1210.00" },
            ],
          }),
      ]);
      sinAgotar(rs);
      expect(rs.every((r) => r.ok)).toBe(true);
      expect([await l.pendiente(a), await l.pendiente(b)]).toEqual(["0.00", "0.00"]);
      expect(await l.saldo(m)).toBe("-2420.00");
    }
  });

  it("(c) y con «lo más antiguo» a la vez, tampoco: se turnan y el total imputado a cada factura nunca pasa de lo pendiente", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armarMundo(c);
      const a = await gastoDe(c, m, "1000.00", "1210.00", { vencimientoDePago: "2026-11-01" });
      const b = await gastoDe(c, m, "1000.00", "1210.00", { vencimientoDePago: "2026-11-02" });
      const rs = await enParalelo([
        () =>
          pagar(m, {
            medios: [{ medio: "QR", importe: "1500.00" }],
            imputaciones: undefined,
            loMasAntiguo: true,
          }),
        () =>
          pagar(m, {
            medios: [{ medio: "QR", importe: "1500.00" }],
            imputaciones: undefined,
            loMasAntiguo: true,
          }),
      ]);
      sinAgotar(rs);
      expect(rs.every((r) => r.ok)).toBe(true);
      expect([await l.pendiente(a), await l.pendiente(b)]).toEqual(["0.00", "0.00"]);
      expect(await l.saldo(m)).toBe("-580.00");
    }
  });

  it("(f) dos anulaciones del mismo pago a la vez: una sola gana (la otra, PAGO_YA_ANULADO) y queda un solo espejo", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armarMundo(c);
      const f = await gastoDe(c, m, "1000.00", "1210.00");
      const r = valorDe(
        await pagar(m, {
          medios: [{ medio: "QR", importe: "1210.00" }],
          imputaciones: [{ comprobanteId: f, importe: "1210.00" }],
          retenciones: [{ tipo: "IVA", importe: "10.00" }],
        }),
      );
      const rs = await enParalelo([
        () =>
          c.casos.anularPagoACuenta(m.e.gerente, {
            clave: nuevoId(),
            pagoId: r.pagoId,
            motivo: "Se pagó mal",
          }),
        () =>
          c.casos.anularPagoACuenta(m.e.administrador, {
            clave: nuevoId(),
            pagoId: r.pagoId,
            motivo: "Se pagó mal",
          }),
      ]);
      sinAgotar(rs);
      expect(rs.filter((x) => x.ok)).toHaveLength(1);
      expect(rs.filter((x) => !x.ok).map(codigo)).toEqual(["PAGO_YA_ANULADO"]);
      expect(await l.cuantos("pago_a_proveedor", "anula_a = $1", [r.pagoId])).toBe(1);
      expect(
        await l.cuantos("retencion_de_pago", "pago_id = $1 and anula_a is not null", [r.pagoId]),
      ).toBe(1);
      expect(await l.saldo(m)).toBe("1210.00");
    }
  });
});
