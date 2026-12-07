import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import {
  armarMundo,
  lecturas,
  pagoACuenta,
  retencion,
  type MundoDePagos,
} from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";

/**
 * Compras CP-2a, «registrar un anticipo» (registrarAnticipoAProveedor): un pago SIN factura que queda como saldo a favor del proveedor (un asiento `CREDITO_A_FAVOR` y uno `RETENCION_PRACTICADA` por retención, todos sin imputar).
 * I2 (el doble clic deja un solo anticipo), sucursales opcionales (D3: una, varias o ninguna; sin ninguna solo opera quien alcanza TODAS), caja por lo transferido, moneda, aislamiento y autorización.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: el anticipo a un proveedor", () => {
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

  const anticipo = (m: MundoDePagos, extra: Record<string, unknown> = {}, quien = m.e.gerente) => {
    const { imputaciones: _sinImputaciones, ...pedido } = pagoACuenta(m, extra);
    void _sinImputaciones;
    return c.casos.registrarAnticipoAProveedor(quien, pedido as never);
  };
  const anticipos = (m: MundoDePagos) =>
    l.cuantos("pago_a_proveedor", "empresa_id = $1 and tipo = 'ANTICIPO' and anula_a is null", [
      m.e.empresa,
    ]);
  const auditorias = async (m: MundoDePagos) =>
    (await c.auditoria(m.e.empresa, "ANTICIPO_REGISTRADO")).length;
  const centros = (pagoId: string) =>
    c.filas<{ s: string | null; i: string }>(
      `select d.sucursal_id as s, d.importe::text as i from distribucion_de_asiento d
         join asiento_de_saldo a on a.id = d.asiento_id and a.empresa_id = d.empresa_id
        where a.origen_id = $1 and a.origen_orden = 1 order by d.sucursal_id nulls last`,
      [pagoId],
    );

  it("el anticipo es un saldo a favor por lo transferido y una retención abierta por cada retención; el saldo queda negativo por todo", async () => {
    const m = await armarMundo(c);
    const r = valorDe(
      await anticipo(m, {
        medios: [{ medio: "TRANSFERENCIA", importe: "90000.00" }],
        retenciones: [
          retencion({ importe: "10000.00" }),
          retencion({ tipo: "OTRA", descripcion: "Municipal", importe: "5.00" }),
        ],
      }),
    );
    expect(r).toMatchObject({ yaExistia: false, excedente: "100005.00" });
    expect(await l.asientosDelPago(r.pagoId)).toEqual([
      {
        orden: 1,
        clase: "CREDITO_A_FAVOR",
        importe: "-90000.00",
        naturaleza: "ORIGINAL",
        imputado: "0.00",
      },
      {
        orden: 11,
        clase: "RETENCION_PRACTICADA",
        importe: "-10000.00",
        naturaleza: "ORIGINAL",
        imputado: "0.00",
      },
      {
        orden: 12,
        clase: "RETENCION_PRACTICADA",
        importe: "-5.00",
        naturaleza: "ORIGINAL",
        imputado: "0.00",
      },
    ]);
    expect(await l.saldo(m)).toBe("-100005.00");
    expect(await l.cuantos("pago_a_proveedor", "id = $1 and tipo = 'ANTICIPO'", [r.pagoId])).toBe(
      1,
    );
    expect(await auditorias(m)).toBe(1);
  });

  it("I2: el doble clic en registrar el anticipo (misma clave) deja un solo anticipo, un solo crédito y una sola auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
    const m = await armarMundo(c);
    const caja = await c.cajaAbierta(m.e, "5000.00");
    const pedido = {
      clave: nuevoId(),
      medios: [{ medio: "EFECTIVO", importe: "700.00" }],
      salidaDeCaja: { cajaId: caja.cajaId, motivo: "Anticipo" },
      retenciones: [retencion({ importe: "30.00" })],
      sucursalIds: [m.e.sucursal],
    };
    const [a, b] = await Promise.all([
      c.casos.registrarAnticipoAProveedor(m.e.gerente, { ...pagoSin(m), ...pedido } as never),
      c.casos.registrarAnticipoAProveedor(m.e.gerente, { ...pagoSin(m), ...pedido } as never),
    ]);
    const primero = valorDe(a.ok ? a : b);
    expect([a, b].filter((x) => x.ok && !x.valor.yaExistia)).toHaveLength(1);
    expect(await anticipos(m)).toBe(1);
    expect((await l.asientosDelPago(primero.pagoId)).map((x) => x.clase)).toEqual([
      "CREDITO_A_FAVOR",
      "RETENCION_PRACTICADA",
    ]);
    expect(await auditorias(m)).toBe(1);
    expect(
      await c.contar(
        "select count(*) as n from movimiento_caja where sesion_id = $1 and clase = 'EGRESO_MANUAL'",
        [caja.sesionId],
      ),
    ).toBe(1);
    expect(
      valorDe(
        await c.casos.registrarAnticipoAProveedor(m.e.gerente, {
          ...pagoSin(m),
          ...pedido,
        } as never),
      ),
    ).toMatchObject({ yaExistia: true });
    for (const distinto of [
      { ...pedido, sucursalIds: [] },
      { ...pedido, medios: [{ medio: "EFECTIVO", importe: "701.00" }] },
      { ...pedido, retenciones: [] },
    ]) {
      expect(
        codigoDe(
          await c.casos.registrarAnticipoAProveedor(m.e.gerente, {
            ...pagoSin(m),
            ...distinto,
          } as never),
        ),
      ).toBe("CLAVE_REUTILIZADA");
    }
    expect(await anticipos(m)).toBe(1);
  });
  /** El pedido base sin imputaciones, con la clave de `pedido` pisada por quien llama. */
  const pagoSin = (m: MundoDePagos) => {
    const { imputaciones: _i, clave: _c, ...resto } = pagoACuenta(m);
    void _i;
    void _c;
    return resto;
  };

  it("D3: sucursales opcionales: una lleva todo; varias lo reparten por partes iguales (el sobrante al primero); ninguna es «sin sucursal»", async () => {
    const m = await armarMundo(c);
    const una = valorDe(await anticipo(m, { sucursalIds: [m.e.otraSucursal] }));
    expect(await centros(una.pagoId)).toEqual([{ s: m.e.otraSucursal, i: "-1000.00" }]);
    const dos = valorDe(
      await anticipo(m, {
        medios: [{ medio: "QR", importe: "100.01" }],
        sucursalIds: [m.e.sucursal, m.e.otraSucursal],
      }),
    );
    const partes = (await centros(dos.pagoId)).map((x) => x.i).sort();
    expect(partes).toEqual(["-50.00", "-50.01"]);
    const ninguna = valorDe(await anticipo(m));
    expect(await centros(ninguna.pagoId)).toEqual([{ s: null, i: "-1000.00" }]);
    // El saldo por centro suma el saldo.
    const [{ t }] = (await c.filas<{ t: string }>(
      "select sum(saldo)::text as t from saldo_de_parte_por_centro_de_costo where parte_id = $1",
      [m.proveedor],
    )) as [{ t: string }];
    expect(t).toBe(await l.saldo(m));
  });

  it("D3: sin sucursales solo opera quien alcanza TODAS; con sucursales, las de su alcance; una sucursal inexistente o de otra empresa se rechaza sin escribir", async () => {
    const m = await armarMundo(c);
    const otra = await armarMundo(c);
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      expect(codigoDe(await anticipo(m, {}, m.e.administrador))).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      expect(
        codigoDe(await anticipo(m, { sucursalIds: [m.e.otraSucursal] }, m.e.administrador)),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      expect(
        codigoDe(
          await anticipo(m, { sucursalIds: [m.e.sucursal, m.e.otraSucursal] }, m.e.administrador),
        ),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      expect(
        valorDe(await anticipo(m, { sucursalIds: [m.e.sucursal] }, m.e.administrador)).yaExistia,
      ).toBe(false);
    } finally {
      c.alcances.delete(persona);
    }
    expect(codigoDe(await anticipo(m, { sucursalIds: [otra.e.sucursal] }))).toBe(
      "SUCURSAL_NO_ENCONTRADA",
    );
    expect(codigoDe(await anticipo(m, { sucursalIds: [nuevoId()] }))).toBe(
      "SUCURSAL_NO_ENCONTRADA",
    );
    expect(await anticipos(m)).toBe(1);
  });

  it("solo la línea en efectivo mueve la caja (no las retenciones ni los otros medios); la moneda que no es pesos y el proveedor ajeno se rechazan", async () => {
    const m = await armarMundo(c);
    const otra = await armarMundo(c);
    const caja = await c.cajaAbierta(m.e, "5000.00");
    const r = valorDe(
      await anticipo(m, {
        medios: [
          { medio: "EFECTIVO", importe: "300.00" },
          { medio: "TRANSFERENCIA", importe: "700.00" },
        ],
        salidaDeCaja: { cajaId: caja.cajaId, motivo: "Anticipo mixto" },
        retenciones: [retencion({ importe: "100.00" })],
      }),
    );
    expect(
      await c.filas(
        "select importe::text as i from movimiento_caja where sesion_id = $1 and clase = 'EGRESO_MANUAL'",
        [caja.sesionId],
      ),
    ).toEqual([{ i: "-300.00" }]);
    expect(r.excedente).toBe("1100.00");
    expect(codigoDe(await anticipo(m, { moneda: "USD" }))).toBe("MONEDA_NO_SOPORTADA");
    expect(codigoDe(await anticipo({ ...m, proveedor: otra.proveedor }))).toBe(
      "PROVEEDOR_NO_ENCONTRADO",
    );
    expect(codigoDe(await anticipo(m, { medios: [{ medio: "EFECTIVO", importe: "10.00" }] }))).toBe(
      "SALIDA_DE_CAJA_INVALIDA",
    );
    expect(await anticipos(m)).toBe(1);
  });

  it("AUTORIZACIÓN: el operador no registra anticipos (SIN_PERMISO) y no queda nada", async () => {
    const m = await armarMundo(c);
    expect(codigoDe(await anticipo(m, {}, m.e.operador))).toBe("SIN_PERMISO");
    expect(await anticipos(m)).toBe(0);
    expect(await auditorias(m)).toBe(0);
  });
});
