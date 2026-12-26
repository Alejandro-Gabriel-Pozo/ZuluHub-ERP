import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { FechaCivil } from "../../src/primitivas/tiempo/fecha-civil";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { nuevaClave, nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * Anular EN PARTE anula la línea entera y deja el resto en una copia: el cierre del día lista lo anulado (la línea menos su resto), no la línea entera.
 * Previene: 3 cafés de $ 1.000, se anula 1 y se leen $ 3.000 anulados.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });
describe.skipIf(base === null)("cierre: lo anulado en parte", () => {
  let m: MundoDeSalon;
  let e: EscenarioDeVentas;
  let proxima = 0;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base);
  });
  afterAll(async () => {
    await m.cerrar();
  });
  const nuevoEscenario = async () => {
    e = await m.escenario();
  };

  const abrirMesa = async () => {
    const n = ++proxima;
    const mesaId = nuevoId();
    valorDe(
      await m.salon.crearMesa(e.gerente, {
        mesaId,
        sucursalId: e.sucursal,
        numero: n,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 1 + ((n - 1) % 7) * 2,
        fila: 1 + Math.floor((n - 1) / 7) * 2,
      }),
    );
    return valorDe(
      await m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
    ).cuentaId;
  };
  const agregar = async (cuentaId: string) => {
    const lineaId = nuevoId();
    valorDe(
      await m.salon.agregarAlPedido(e.gerente, {
        cuentaId,
        lineaId,
        productoId: e.producto,
        opcionIds: [],
        cantidad: "1",
      }),
    );
    return lineaId;
  };
  const enviar = async (cuentaId: string) =>
    valorDe(
      await m.salon.enviarACocina(e.gerente, {
        envioId: nuevoId(),
        cuentaId,
        claveIdempotencia: nuevaClave(),
      }),
    );
  const agregarTres = async (cuentaId: string) => {
    const lineaId = nuevoId();
    valorDe(
      await m.salon.agregarAlPedido(e.gerente, {
        cuentaId,
        lineaId,
        productoId: e.producto,
        opcionIds: [],
        cantidad: "3",
      }),
    );
    return lineaId;
  };
  const anular = async (cuentaId: string, lineaId: string, cantidad: string) =>
    valorDe(
      await m.salon.anularItemEnviado(e.gerente, {
        cuentaId,
        lineaId,
        cantidad,
        motivo: "Se cayó",
        avisoId: nuevoId(),
      }),
    );
  /** Los importes que lista el cierre del día, de menor a mayor. */
  const listados = async () =>
    valorDe(
      await m.consultas.anulacionesDeLaJornada(e.gerente, {
        sucursalId: e.sucursal,
        fechaNegocio: "2026-11-09" as FechaCivil,
      }),
    )
      .map((a) => a.importe)
      .sort();

  it("1 de 3: se lista lo anulado, no la línea entera", async () => {
    await nuevoEscenario();
    const cuenta = await abrirMesa();
    const linea = await agregarTres(cuenta);
    await enviar(cuenta);
    await anular(cuenta, linea, "1");
    expect(await listados()).toEqual(["1000.00"]);
  });

  it("dos parciales seguidos y después el resto: suma exactamente las tres unidades", async () => {
    await nuevoEscenario();
    const cuenta = await abrirMesa();
    const linea = await agregarTres(cuenta);
    await enviar(cuenta);
    const primera = await anular(cuenta, linea, "1");
    const segunda = await anular(cuenta, primera.lineaDelResto as string, "1");
    expect(await listados()).toEqual(["1000.00", "1000.00"]);
    await anular(cuenta, segunda.lineaDelResto as string, "1");
    expect(await listados()).toEqual(["1000.00", "1000.00", "1000.00"]);
  });

  it("la cantidad entera: la línea completa, como antes", async () => {
    await nuevoEscenario();
    const cuenta = await abrirMesa();
    const linea = await agregarTres(cuenta);
    await enviar(cuenta);
    await anular(cuenta, linea, "3");
    expect(await listados()).toEqual(["3000.00"]);
  });

  it("en una mesa dividida, una parcial en una de las cuentas lista solo lo anulado", async () => {
    await nuevoEscenario();
    const madre = await abrirMesa();
    const lineas = [await agregarTres(madre), await agregar(madre)];
    await enviar(madre);
    const r = valorDe(
      await m.salon.dividirCuenta(e.gerente, {
        divisionId: nuevoId(),
        cuentaId: madre,
        partes: 2,
        asignaciones: lineas.map((lineaId, i) => ({
          lineaId,
          forma: "ENTERO" as const,
          parte: i + 1,
        })),
        sucursalDeTrabajo: e.sucursal,
      }),
    );
    const parte = r.cuentas[0]?.cuentaId as string;
    const [deLaParte] = await m.filas<{ id: string }>(
      "select id from linea_cuenta where cuenta_id = $1 and estado = 'VIGENTE'",
      [parte],
    );
    await anular(parte, deLaParte?.id as string, "1");
    expect(await listados()).toEqual(["1000.00"]);
  });
});
