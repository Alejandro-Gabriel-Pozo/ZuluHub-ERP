import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, gastoDe, pagoACuenta } from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";

/**
 * «Declarar pago» sin el módulo Caja (dueño, «10 A», 24/12/2026): lo que no pasa por la caja se declara igual; el efectivo sigue pidiendo el módulo, aunque haya quedado una sesión de caja abierta y el pedido venga armado
 * a mano, y el rechazo no deja ni movimiento, ni pago, ni asiento. Cubre el pago de la factura, el pago a cuenta, el anticipo y el recupero de saldo del proveedor (plata que entra). Anular en efectivo sigue permitido.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: pagos sin el módulo Caja", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** Una factura (un gasto a pagar de 1210,00) y una caja con la sesión ABIERTA y 10000,00, armadas con el módulo Caja prendido. */
  const armar = async () => {
    c.encenderModulo("caja");
    const m = await armarMundo(c);
    const factura = await gastoDe(c, m, "1000.00", "1210.00");
    const caja = await c.cajaAbierta(m.e, "10000.00");
    return { m, factura, caja };
  };
  type A = Awaited<ReturnType<typeof armar>>;

  const salida = (a: A) => ({ cajaId: a.caja.cajaId, motivo: "Pago en efectivo" });
  const pago = (a: A, medio: string, extra: Record<string, unknown> = {}) => ({
    clave: nuevoId(),
    comprobanteId: a.factura,
    fechaDePago: "2026-10-11",
    medio,
    ...extra,
  });
  const declarar = (a: A, pedido: Record<string, unknown>) =>
    c.casos.declararPago(a.m.e.gerente, pedido as never);

  /** Todo lo que un pago escribe. */
  const huella = async (a: A) => {
    const n = (consulta: string) => c.contar(consulta, [a.m.e.empresa]);
    return {
      pagos: await n("select count(*) as n from pago_de_comprobante where empresa_id = $1"),
      aCuenta: await n("select count(*) as n from pago_a_proveedor where empresa_id = $1"),
      asientos: await n("select count(*) as n from asiento_de_saldo where empresa_id = $1"),
      movimientos: await n("select count(*) as n from movimiento_caja where empresa_id = $1"),
      auditorias: await n("select count(*) as n from auditoria_empresa where empresa_id = $1"),
    };
  };

  it("sin Caja, una transferencia se declara: un pago y su asiento, sin ningún movimiento de caja", async () => {
    const a = await armar();
    c.apagarModulo("caja");
    const antes = await huella(a);
    valorDe(await declarar(a, pago(a, "TRANSFERENCIA")));
    const despues = await huella(a);
    expect(despues.pagos).toBe(antes.pagos + 1);
    expect(despues.asientos).toBe(antes.asientos + 1);
    expect(despues.movimientos).toBe(antes.movimientos);
  });

  it("sin Caja, el efectivo armado a mano se rechaza aunque la sesión quedó abierta: ni pago, ni movimiento, ni asiento; con Caja prendida, pasa como siempre", async () => {
    const a = await armar();
    const efectivo = pago(a, "EFECTIVO", { salidaDeCaja: salida(a) });
    c.apagarModulo("caja");
    const antes = await huella(a);
    expect(codigoDe(await declarar(a, efectivo))).toBe("MODULO_NO_ACTIVO");
    expect(await huella(a)).toEqual(antes);
    c.encenderModulo("caja");
    valorDe(await declarar(a, efectivo));
    const despues = await huella(a);
    expect(despues.pagos).toBe(antes.pagos + 1);
    expect(despues.movimientos).toBe(antes.movimientos + 1);
  });

  it("sin Caja tampoco sale efectivo por un pago a cuenta ni por un anticipo; por transferencia, los dos pasan", async () => {
    const a = await armar();
    c.apagarModulo("caja");
    const enEfectivo = {
      medios: [{ medio: "EFECTIVO", importe: "100.00" }],
      salidaDeCaja: salida(a),
    };
    const antes = await huella(a);
    const conImputacion = { imputaciones: [{ comprobanteId: a.factura, importe: "100.00" }] };
    const aCuenta = await c.casos.declararPagoACuenta(
      a.m.e.gerente,
      pagoACuenta(a.m, { ...enEfectivo, ...conImputacion }) as never,
    );
    expect(codigoDe(aCuenta)).toBe("MODULO_NO_ACTIVO");
    const { imputaciones: _sin, ...anticipo } = pagoACuenta(a.m, enEfectivo);
    void _sin;
    const adelanto = await c.casos.registrarAnticipoAProveedor(a.m.e.gerente, anticipo as never);
    expect(codigoDe(adelanto)).toBe("MODULO_NO_ACTIVO");
    expect(await huella(a)).toEqual(antes);

    const transferido = { medios: [{ medio: "TRANSFERENCIA", importe: "100.00" }] };
    valorDe(
      await c.casos.declararPagoACuenta(
        a.m.e.gerente,
        pagoACuenta(a.m, { ...transferido, ...conImputacion }) as never,
      ),
    );
    const { imputaciones: _otra, ...otro } = pagoACuenta(a.m, transferido);
    void _otra;
    valorDe(await c.casos.registrarAnticipoAProveedor(a.m.e.gerente, otro as never));
    const despues = await huella(a);
    expect(despues.aCuenta).toBe(antes.aCuenta + 2);
    expect(despues.movimientos).toBe(antes.movimientos);
  });

  it("sin Caja: el mismo pago dos veces y dos pagos a la vez dejan UN solo pago", async () => {
    const a = await armar();
    c.apagarModulo("caja");
    const pedido = pago(a, "TRANSFERENCIA");
    const antes = await huella(a);
    const dobles = await Promise.all([declarar(a, pedido), declarar(a, pedido)]);
    const ids = dobles.map((r) => valorDe(r).pagoId);
    expect(new Set(ids).size).toBe(1);
    expect((await huella(a)).pagos).toBe(antes.pagos + 1);

    const b = await armar();
    c.apagarModulo("caja");
    const previo = await huella(b);
    const dos = await Promise.all([
      declarar(b, pago(b, "TRANSFERENCIA")),
      declarar(b, pago(b, "TARJETA_DEBITO")),
    ]);
    expect(dos.filter((r) => r.ok)).toHaveLength(1);
    expect((await huella(b)).pagos).toBe(previo.pagos + 1);
    expect((await huella(b)).asientos).toBe(previo.asientos + 1);
  });

  it("anular un pago en efectivo sigue permitido con la Caja apagada: la plata vuelve con un registro nuevo", async () => {
    const a = await armar();
    const { pagoId } = valorDe(await declarar(a, pago(a, "EFECTIVO", { salidaDeCaja: salida(a) })));
    c.apagarModulo("caja");
    const antes = await huella(a);
    valorDe(await c.casos.anularPago(a.m.e.gerente, { pagoId, motivo: "Se cargó mal" }));
    expect((await huella(a)).movimientos).toBe(antes.movimientos + 1);
  });

  /** Un anticipo por transferencia de 1.000: el saldo a favor que después se recupera. */
  const conSaldoAFavor = async () => {
    const a = await armar();
    const { imputaciones: _i, ...anticipo } = pagoACuenta(a.m);
    void _i;
    const { pagoId } = valorDe(
      await c.casos.registrarAnticipoAProveedor(a.m.e.gerente, anticipo as never),
    );
    return { a, credito: { tipo: "PAGO_A_CUENTA", id: pagoId, orden: 1, importe: "300.00" } };
  };
  const recuperar = (
    { a, credito }: Awaited<ReturnType<typeof conSaldoAFavor>>,
    medio: "EFECTIVO" | "TRANSFERENCIA",
  ) => ({
    clave: nuevoId(),
    proveedorId: a.m.proveedor,
    fecha: "2026-10-11",
    medios: [{ medio, importe: "300.00" }],
    ...(medio === "EFECTIVO" ? { ingresoDeCaja: salida(a) } : {}),
    creditos: [credito],
    motivo: "El proveedor devolvió el anticipo",
  });
  const registrar = (a: A, pedido: Record<string, unknown>) =>
    c.casos.registrarReintegroDeProveedor(a.m.e.gerente, pedido as never);
  const reintegros = (a: A) =>
    c.contar("select count(*) as n from reintegro_de_proveedor where empresa_id = $1", [
      a.m.e.empresa,
    ]);

  it("sin Caja no entra efectivo al recuperar un saldo, aunque la sesión quedó abierta: ni reintegro, ni movimiento, ni asiento; con Caja prendida, entra", async () => {
    const s = await conSaldoAFavor();
    const efectivo = recuperar(s, "EFECTIVO");
    c.apagarModulo("caja");
    const antes = await huella(s.a);
    expect(codigoDe(await registrar(s.a, efectivo))).toBe("MODULO_NO_ACTIVO");
    expect(await huella(s.a)).toEqual(antes);
    expect(await reintegros(s.a)).toBe(0);
    c.encenderModulo("caja");
    valorDe(await registrar(s.a, efectivo));
    expect((await huella(s.a)).movimientos).toBe(antes.movimientos + 1);
    // Con la Caja otra vez apagada, repetir ese mismo pedido devuelve lo hecho y anularlo sigue permitido (sale con un registro nuevo).
    c.apagarModulo("caja");
    const repetido = valorDe(await registrar(s.a, efectivo));
    expect(repetido.yaExistia).toBe(true);
    expect((await huella(s.a)).movimientos).toBe(antes.movimientos + 1);
    valorDe(
      await c.casos.anularReintegro(s.a.m.e.gerente, {
        clave: nuevoId(),
        reintegroId: repetido.reintegroId,
        motivo: "Se cargó mal",
      }),
    );
    expect((await huella(s.a)).movimientos).toBe(antes.movimientos + 2);
  });

  it("sin Caja, recuperar por transferencia pasa; el mismo pedido dos veces y dos a la vez dejan un solo efecto, sin movimiento de caja", async () => {
    const s = await conSaldoAFavor();
    c.apagarModulo("caja");
    const antes = await huella(s.a);
    const pedido = recuperar(s, "TRANSFERENCIA");
    const dos = await Promise.all([registrar(s.a, pedido), registrar(s.a, pedido)]);
    expect(new Set(dos.map((r) => valorDe(r).reintegroId)).size).toBe(1);
    valorDe(await registrar(s.a, pedido));
    expect(await reintegros(s.a)).toBe(1);
    expect((await huella(s.a)).movimientos).toBe(antes.movimientos);
  });
});
