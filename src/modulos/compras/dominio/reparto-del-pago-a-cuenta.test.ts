import fc from "fast-check";
import { describe, expect, it } from "vitest";
import "../../../../test/propiedades/configuracion";
import { ORDEN_DEL_PAGO_A_CUENTA, ordenDeLaRetencion } from "./pago-a-cuenta";
import { repartirElPagoACuenta, type CargoParaElReparto } from "./reparto-del-pago-a-cuenta";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";

const reparto = (
  transferido: bigint,
  retenciones: bigint[],
  cargos: { id: string; pendiente: bigint; pedido: bigint }[],
) =>
  repartirElPagoACuenta({
    transferido,
    retenciones,
    cargos: cargos.map((c) => ({ comprobanteId: c.id, pendiente: c.pendiente, pedido: c.pedido })),
  });

describe("repartirElPagoACuenta: la retención proporcional (DEC-COM-176)", () => {
  it("el ejemplo de la maqueta: Ganancias 2.764,00 sobre 142.800,00 y 41.500,00 da 2.141,62 y 622,38", () => {
    const r = reparto(
      18_153_600n,
      [276_400n],
      [
        { id: A, pendiente: 14_280_000n, pedido: 14_280_000n },
        { id: B, pendiente: 4_150_000n, pedido: 4_150_000n },
      ],
    );
    expect(r).toEqual({
      ok: true,
      valor: {
        imputado: [
          { comprobanteId: A, importe: 14_280_000n },
          { comprobanteId: B, importe: 4_150_000n },
        ],
        delPago: 18_153_600n,
        excedente: 0n,
        retencionAbierta: 0n,
        asignaciones: [
          { orden: 1, comprobanteId: A, importe: 14_065_838n },
          { orden: 11, comprobanteId: A, importe: 214_162n },
          { orden: 1, comprobanteId: B, importe: 4_087_762n },
          { orden: 11, comprobanteId: B, importe: 62_238n },
        ],
      },
    });
  });

  it("una sola factura: lo transferido y la retención entera", () => {
    expect(
      reparto(9_000_000n, [1_000_000n], [{ id: A, pendiente: 10_000_000n, pedido: 10_000_000n }]),
    ).toEqual({
      ok: true,
      valor: {
        imputado: [{ comprobanteId: A, importe: 10_000_000n }],
        delPago: 9_000_000n,
        excedente: 0n,
        retencionAbierta: 0n,
        asignaciones: [
          { orden: ORDEN_DEL_PAGO_A_CUENTA, comprobanteId: A, importe: 9_000_000n },
          { orden: ordenDeLaRetencion(1), comprobanteId: A, importe: 1_000_000n },
        ],
      },
    });
  });

  it("cada retención se reparte por separado, proporcional a lo imputado a cada factura", () => {
    const r = reparto(
      500n,
      [300n, 200n],
      [
        { id: A, pendiente: 600n, pedido: 600n },
        { id: B, pendiente: 400n, pedido: 400n },
      ],
    );
    expect(r).toMatchObject({
      ok: true,
      valor: { delPago: 500n, excedente: 0n, retencionAbierta: 0n },
    });
    if (!r.ok) return;
    expect(r.valor.asignaciones).toEqual([
      { orden: 1, comprobanteId: A, importe: 300n },
      { orden: 11, comprobanteId: A, importe: 180n },
      { orden: 12, comprobanteId: A, importe: 120n },
      { orden: 1, comprobanteId: B, importe: 200n },
      { orden: 11, comprobanteId: B, importe: 120n },
      { orden: 12, comprobanteId: B, importe: 80n },
    ]);
  });

  it("el peso es lo que ESTE pago imputa (lo pedido topado con lo pendiente), no el total de la factura", () => {
    const r = reparto(
      1_000n,
      [100n],
      [
        { id: A, pendiente: 10_000n, pedido: 500n },
        { id: B, pendiente: 500n, pedido: 600n },
      ],
    );
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.valor.asignaciones).toEqual([
      { orden: 1, comprobanteId: A, importe: 450n },
      { orden: 11, comprobanteId: A, importe: 50n },
      { orden: 1, comprobanteId: B, importe: 450n },
      { orden: 11, comprobanteId: B, importe: 50n },
    ]);
    expect(r.valor.excedente).toBe(100n);
  });

  it("el sobrante del redondeo va a la primera factura de la lista, aunque su resto sea menor", () => {
    const r = reparto(
      200n,
      [1n],
      [
        { id: A, pendiente: 100n, pedido: 100n },
        { id: B, pendiente: 101n, pedido: 101n },
      ],
    );
    // 1 × 100/201 = 0,497… y 1 × 101/201 = 0,502…: los dos pisos son cero y el centavo es de A (la primera).
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.valor.asignaciones).toEqual([
      { orden: 1, comprobanteId: A, importe: 99n },
      { orden: 11, comprobanteId: A, importe: 1n },
      { orden: 1, comprobanteId: B, importe: 101n },
    ]);
    // Más de un centavo de sobrante: 5 entre tres facturas iguales da 1,66… cada una; los pisos suman 3 y los 2 que sobran van a la primera.
    const tres = reparto(
      295n,
      [5n],
      [
        { id: A, pendiente: 100n, pedido: 100n },
        { id: B, pendiente: 100n, pedido: 100n },
        { id: C, pendiente: 100n, pedido: 100n },
      ],
    );
    if (!tres.ok) throw new Error("debía repartir");
    expect(tres.valor.asignaciones.filter((x) => x.orden === 11)).toEqual([
      { orden: 11, comprobanteId: A, importe: 3n },
      { orden: 11, comprobanteId: B, importe: 1n },
      { orden: 11, comprobanteId: C, importe: 1n },
    ]);
  });

  it("si el redondeo de varias retenciones pasa lo imputado de una factura, el centavo se corre a la siguiente con lugar", () => {
    // Tres facturas de 0,01 y dos retenciones de 0,01: cada una, sola, iría a A (empate al primero); A no admite 0,02.
    const r = reparto(
      1n,
      [1n, 1n],
      [
        { id: A, pendiente: 1n, pedido: 1n },
        { id: B, pendiente: 1n, pedido: 1n },
        { id: C, pendiente: 1n, pedido: 1n },
      ],
    );
    expect(r).toEqual({
      ok: true,
      valor: {
        imputado: [
          { comprobanteId: A, importe: 1n },
          { comprobanteId: B, importe: 1n },
          { comprobanteId: C, importe: 1n },
        ],
        delPago: 1n,
        excedente: 0n,
        retencionAbierta: 0n,
        asignaciones: [
          { orden: 11, comprobanteId: A, importe: 1n },
          { orden: 12, comprobanteId: B, importe: 1n },
          { orden: 1, comprobanteId: C, importe: 1n },
        ],
      },
    });
  });

  it("con una sola retención, el sobrante que no entra en la primera factura pasa a la siguiente con lugar", () => {
    // 200 sobre 0,01 + 1,00 + 1,00: pisos 0 / 99 / 99 y sobrante 2 a la primera, que admite 1.
    expect(
      reparto(
        1n,
        [200n],
        [
          { id: A, pendiente: 1n, pedido: 1n },
          { id: B, pendiente: 100n, pedido: 100n },
          { id: C, pendiente: 100n, pedido: 100n },
        ],
      ),
    ).toMatchObject({
      ok: true,
      valor: {
        delPago: 1n,
        asignaciones: [
          { orden: 11, comprobanteId: A, importe: 1n },
          { orden: 11, comprobanteId: B, importe: 100n },
          { orden: 1, comprobanteId: C, importe: 1n },
          { orden: 11, comprobanteId: C, importe: 99n },
        ],
      },
    });
  });

  it("la corrección empieza por la última retención con algo en la factura y salta las que no tienen nada", () => {
    // Cancela 9 y se imputan 3: la tercera retención queda abierta entera (imputable 0) y no se toca.
    expect(
      reparto(
        1n,
        [2n, 1n, 5n],
        [
          { id: A, pendiente: 1n, pedido: 1n },
          { id: B, pendiente: 1n, pedido: 1n },
          { id: C, pendiente: 1n, pedido: 1n },
        ],
      ),
    ).toEqual({
      ok: true,
      valor: {
        imputado: [
          { comprobanteId: A, importe: 1n },
          { comprobanteId: B, importe: 1n },
          { comprobanteId: C, importe: 1n },
        ],
        delPago: 0n,
        excedente: 1n,
        retencionAbierta: 5n,
        asignaciones: [
          { orden: 11, comprobanteId: A, importe: 1n },
          { orden: 12, comprobanteId: B, importe: 1n },
          { orden: 11, comprobanteId: C, importe: 1n },
        ],
      },
    });
  });

  it("la corrección salta las facturas sin lugar y puede repartir el exceso en varias", () => {
    // A y B llenas de retención antes de corregir; C con lugar para dos centavos.
    const r = reparto(
      0n,
      [2n, 2n, 2n],
      [
        { id: A, pendiente: 2n, pedido: 2n },
        { id: B, pendiente: 2n, pedido: 2n },
        { id: C, pendiente: 2n, pedido: 2n },
      ],
    );
    expect(r).toMatchObject({ ok: true, valor: { delPago: 0n, retencionAbierta: 0n } });
    if (!r.ok) return;
    for (const id of [A, B, C]) {
      const deLaFactura = r.valor.asignaciones.filter((x) => x.comprobanteId === id);
      expect(deLaFactura.reduce((a, x) => a + x.importe, 0n)).toBe(2n);
      expect(deLaFactura.every((x) => x.orden !== ORDEN_DEL_PAGO_A_CUENTA)).toBe(true);
    }
    for (const orden of [11, 12, 13]) {
      expect(
        r.valor.asignaciones.filter((x) => x.orden === orden).reduce((a, x) => a + x.importe, 0n),
      ).toBe(2n);
    }
  });

  it("lo que pide de más una factura se topa con lo pendiente y el resto queda a favor, descontado de lo transferido", () => {
    expect(reparto(1_000n, [], [{ id: A, pendiente: 400n, pedido: 1_000n }])).toEqual({
      ok: true,
      valor: {
        imputado: [{ comprobanteId: A, importe: 400n }],
        delPago: 400n,
        excedente: 600n,
        retencionAbierta: 0n,
        asignaciones: [{ orden: 1, comprobanteId: A, importe: 400n }],
      },
    });
  });

  it("una factura sin pendiente recibe cero y todo va a crédito", () => {
    expect(reparto(1_000n, [], [{ id: A, pendiente: 0n, pedido: 1_000n }])).toEqual({
      ok: true,
      valor: {
        imputado: [],
        delPago: 0n,
        excedente: 1_000n,
        retencionAbierta: 0n,
        asignaciones: [],
      },
    });
  });

  it("si lo que sobra supera lo transferido, quedan abiertas las ÚLTIMAS retenciones", () => {
    expect(reparto(100n, [900n], [{ id: A, pendiente: 300n, pedido: 300n }])).toEqual({
      ok: true,
      valor: {
        imputado: [{ comprobanteId: A, importe: 300n }],
        delPago: 0n,
        excedente: 100n,
        retencionAbierta: 600n,
        asignaciones: [{ orden: 11, comprobanteId: A, importe: 300n }],
      },
    });
    const dos = reparto(100n, [200n, 300n], [{ id: A, pendiente: 400n, pedido: 400n }]);
    expect(dos).toEqual({
      ok: true,
      valor: {
        imputado: [{ comprobanteId: A, importe: 400n }],
        delPago: 0n,
        excedente: 100n,
        retencionAbierta: 100n,
        asignaciones: [
          { orden: 11, comprobanteId: A, importe: 200n },
          { orden: 12, comprobanteId: A, importe: 200n },
        ],
      },
    });
  });

  it("sin facturas, todo lo transferido es excedente y las retenciones quedan abiertas", () => {
    expect(reparto(700n, [50n], [])).toEqual({
      ok: true,
      valor: {
        imputado: [],
        delPago: 0n,
        excedente: 700n,
        retencionAbierta: 50n,
        asignaciones: [],
      },
    });
  });

  it("imputar más de lo cancelado es un error, también justo un centavo de más", () => {
    expect(reparto(100n, [], [{ id: A, pendiente: 500n, pedido: 101n }])).toEqual({
      ok: false,
      error: "IMPUTACIONES_EXCEDEN_LO_CANCELADO",
    });
    expect(
      reparto(
        100n,
        [50n],
        [
          { id: A, pendiente: 500n, pedido: 100n },
          { id: B, pendiente: 500n, pedido: 51n },
        ],
      ),
    ).toEqual({ ok: false, error: "IMPUTACIONES_EXCEDEN_LO_CANCELADO" });
    expect(reparto(100n, [50n], [{ id: A, pendiente: 500n, pedido: 150n }])).toMatchObject({
      ok: true,
    });
  });
});

describe("repartirElPagoACuenta: propiedades", () => {
  const IDS = [
    A,
    B,
    C,
    "44444444-4444-4444-8444-444444444444",
    "55555555-5555-4555-8555-555555555555",
  ];
  const centavos = (max: number) => fc.bigInt({ min: 0n, max: BigInt(max) });
  const caso = fc.record({
    transferido: centavos(5_000_000),
    retenciones: fc.array(fc.bigInt({ min: 1n, max: 500_000n }), { maxLength: 4 }),
    cargos: fc
      .array(
        fc.record({
          pendiente: centavos(3_000_000),
          pedido: fc.bigInt({ min: 1n, max: 3_000_000n }),
        }),
        {
          maxLength: IDS.length,
        },
      )
      .map((cs) =>
        cs.map((c, i): CargoParaElReparto => ({ ...c, comprobanteId: IDS[i] as string })),
      ),
  });

  it("cierra al centavo: por factura, por retención y en total; nada negativo; mismo pedido, mismo reparto", () => {
    fc.assert(
      fc.property(caso, ({ transferido, retenciones, cargos }) => {
        const r = repartirElPagoACuenta({ transferido, retenciones, cargos });
        const cancelado = transferido + retenciones.reduce((a, x) => a + x, 0n);
        const pedido = cargos.reduce((a, c) => a + c.pedido, 0n);
        if (pedido > cancelado) {
          expect(r).toEqual({ ok: false, error: "IMPUTACIONES_EXCEDEN_LO_CANCELADO" });
          return;
        }
        if (!r.ok) throw new Error("debía repartir");
        expect(repartirElPagoACuenta({ transferido, retenciones, cargos })).toEqual(r);
        const v = r.valor;
        expect(v.asignaciones.every((x) => x.importe > 0n)).toBe(true);
        const totalImputado = v.imputado.reduce((a, x) => a + x.importe, 0n);
        expect(totalImputado + v.excedente + v.retencionAbierta).toBe(cancelado);
        expect(v.delPago + v.excedente).toBe(transferido);
        for (const f of v.imputado) {
          const cargo = cargos.find((c) => c.comprobanteId === f.comprobanteId);
          expect(f.importe).toBe(
            cargo!.pedido < cargo!.pendiente ? cargo!.pedido : cargo!.pendiente,
          );
          const asignado = v.asignaciones
            .filter((x) => x.comprobanteId === f.comprobanteId)
            .reduce((a, x) => a + x.importe, 0n);
          expect(asignado).toBe(f.importe);
        }
        const deOrden = (orden: number) =>
          v.asignaciones.filter((x) => x.orden === orden).reduce((a, x) => a + x.importe, 0n);
        expect(deOrden(ORDEN_DEL_PAGO_A_CUENTA)).toBe(v.delPago);
        // Lo imputable de cada retención se toma en orden; lo abierto es el final.
        let resta = totalImputado - v.delPago;
        for (const [j, ret] of retenciones.entries()) {
          const toma = ret < resta ? ret : resta;
          resta -= toma;
          expect(deOrden(ordenDeLaRetencion(j + 1))).toBe(toma);
          // Proporcional: cada parte está a menos de (facturas + retenciones) centavos de su parte exacta (el sobrante de cada una va a la primera y la corrección del tope mueve a lo sumo eso).
          for (const f of v.imputado) {
            const parte = v.asignaciones
              .filter(
                (x) => x.orden === ordenDeLaRetencion(j + 1) && x.comprobanteId === f.comprobanteId,
              )
              .reduce((a, x) => a + x.importe, 0n);
            const exactoPorImputado = toma * f.importe;
            const diferencia = parte * totalImputado - exactoPorImputado;
            const tope = BigInt(cargos.length + retenciones.length) * totalImputado;
            expect(diferencia < tope && -diferencia < tope).toBe(true);
          }
        }
      }),
    );
  });

  it("con una sola retención, cada parte queda a menos de (cantidad de facturas) centavos de la exacta y solo la primera recibe de más", () => {
    fc.assert(
      fc.property(caso, ({ transferido, retenciones, cargos }) => {
        const una = retenciones.slice(0, 1);
        const r = repartirElPagoACuenta({ transferido, retenciones: una, cargos });
        if (!r.ok) return;
        const total = r.valor.imputado.reduce((a, x) => a + x.importe, 0n);
        const imputable = total - r.valor.delPago;
        for (const f of r.valor.imputado) {
          const parte = r.valor.asignaciones
            .filter((x) => x.orden === ordenDeLaRetencion(1) && x.comprobanteId === f.comprobanteId)
            .reduce((a, x) => a + x.importe, 0n);
          const diferencia = parte * total - imputable * f.importe;
          const tope = BigInt(r.valor.imputado.length) * total;
          expect(diferencia < tope && -diferencia < total).toBe(true);
        }
      }),
    );
  });
  it("con una sola retención y sin pasar el tope de la primera, solo la primera recibe de más y a lo sumo (n − 1) centavos; las demás, el piso exacto", () => {
    fc.assert(
      fc.property(caso, ({ transferido, retenciones, cargos }) => {
        const r = repartirElPagoACuenta({
          transferido,
          retenciones: retenciones.slice(0, 1),
          cargos,
        });
        if (!r.ok || r.valor.imputado.length === 0) return;
        const total = r.valor.imputado.reduce((a, x) => a + x.importe, 0n);
        const imputable = total - r.valor.delPago;
        const parteDe = (id: string) =>
          r.valor.asignaciones
            .filter((x) => x.orden === ordenDeLaRetencion(1) && x.comprobanteId === id)
            .reduce((a, x) => a + x.importe, 0n);
        const pisos = r.valor.imputado.map((f) => (imputable * f.importe) / total);
        const sobrante = imputable - pisos.reduce((a, p) => a + p, 0n);
        const n = BigInt(r.valor.imputado.length);
        expect(sobrante >= 0n && sobrante <= n - 1n).toBe(true);
        const [primera, ...resto] = r.valor.imputado;
        if (primera === undefined) return;
        if ((pisos[0] as bigint) + sobrante > primera.importe) {
          // La primera no admite todo el sobrante: queda llena y lo demás pasó a las siguientes.
          expect(parteDe(primera.comprobanteId)).toBe(primera.importe);
          return;
        }
        expect(parteDe(primera.comprobanteId)).toBe((pisos[0] as bigint) + sobrante);
        for (const [i, f] of resto.entries()) expect(parteDe(f.comprobanteId)).toBe(pisos[i + 1]);
      }),
    );
  });
});
