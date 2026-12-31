import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  montarStock,
  nuevoId,
  valorDe,
  type EscenarioDeStock,
  type MontajeDeStock,
} from "./stock-casos-apoyo";
import { abrirConteoDe, contarEn } from "./stock-conteo-hora-apoyo";

/**
 * Lo que el control de existencia negativa no mira (ajustes, anulaciones y conteos) no se frena, pero deja constancia en la auditoría como cualquier excepción: una sola vez, en la misma transacción.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("stock: constancia del negativo", () => {
  let c: MontajeDeStock;
  let e: EscenarioDeStock;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarStock(base);
    e = await c.escenario();
    await c.fijarNivel(e.empresa, "PERMITIR");
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const nuevo = async () => ({ dep: await c.deposito(e), ...(await c.articulo(e)) });
  type Nuevo = Awaited<ReturnType<typeof nuevo>>;
  const renglon = (n: Nuevo, cantidad: string) => ({
    productoId: n.producto,
    cantidad,
    unidadId: "UNIDAD",
  });
  const entrar = (n: Nuevo, cantidad: string) =>
    c.casos.registrarEntrada(e.gerente, {
      clave: nuevoId(),
      depositoId: n.dep,
      motivo: "OTRA_ENTRADA",
      renglones: [renglon(n, cantidad)],
    });
  const excepcionesDe = async (movimientoId: string) =>
    (await c.auditoria(e.empresa, "CONTROL_EXCEPCION"))
      .filter((f) => f["entidad_id"] === movimientoId)
      .map((f) => ({ despues: f["despues"] as Record<string, unknown> }));

  it("un ajuste que resta por debajo de cero deja una constancia; repetido con la misma clave no deja otra", async () => {
    const n = await nuevo();
    valorDe(await entrar(n, "2"));
    const clave = nuevoId();
    const ajustar = () =>
      c.casos.ajustar(e.gerente, {
        clave,
        depositoId: n.dep,
        detalle: "Falta",
        renglones: [{ ...renglon(n, "5"), sentido: "RESTA" as const }],
      });
    const r = valorDe(await ajustar());
    valorDe(await ajustar());
    expect(await excepcionesDe(r.movimientoId)).toEqual([
      {
        despues: {
          control: "stock.existencia_negativa",
          nivel: "PERMITIR",
          avisoAceptado: false,
          depositoId: n.dep,
          productoId: n.producto,
          existenciaResultante: "-3.0000",
        },
      },
    ]);
  });

  it("un ajuste que no llega a cero, o que suma, no deja constancia", async () => {
    const n = await nuevo();
    valorDe(await entrar(n, "5"));
    for (const sentido of ["RESTA", "SUMA"] as const) {
      const r = valorDe(
        await c.casos.ajustar(e.gerente, {
          clave: nuevoId(),
          depositoId: n.dep,
          detalle: "Recuento",
          renglones: [{ ...renglon(n, "5"), sentido }],
        }),
      );
      expect(await excepcionesDe(r.movimientoId), sentido).toEqual([]);
    }
  });

  it("anular una entrada ya consumida deja el saldo en negativo y su constancia; dos a la vez anulan una sola", async () => {
    const n = await nuevo();
    const entrada = valorDe(await entrar(n, "4"));
    valorDe(
      await c.casos.registrarSalida(e.gerente, {
        clave: nuevoId(),
        depositoId: n.dep,
        motivo: "MERMA",
        renglones: [renglon(n, "3")],
      }),
    );
    const anular = () =>
      c.casos.anularMovimiento(e.gerente, {
        clave: nuevoId(),
        movimientoId: entrada.movimientoId,
        detalle: "Mal cargada",
      });
    const hechas = (await Promise.all([anular(), anular()])).filter((r) => r.ok);
    expect(hechas).toHaveLength(1);
    const anulacion = hechas[0]?.ok ? hechas[0].valor.anulacionId : "";
    expect((await excepcionesDe(anulacion)).map((f) => f.despues["existenciaResultante"])).toEqual([
      "-3.0000",
    ]);
  });

  it("un conteo que deja en negativo (se movió después de contar) deja su constancia", async () => {
    const n = await nuevo();
    valorDe(await entrar(n, "10"));
    const conteo = await abrirConteoDe(c, e, n.dep);
    valorDe(await contarEn(c, e.gerente, conteo, n.producto, "1"));
    const despues = { ...e.gerente, ahora: new Date(e.gerente.ahora.getTime() + 60_000) };
    valorDe(
      await c.casos.registrarSalida(despues, {
        clave: nuevoId(),
        depositoId: n.dep,
        motivo: "MERMA",
        renglones: [renglon(n, "4")],
      }),
    );
    const r = valorDe(
      await c.aplicarConteo(despues, conteo, [
        { productoId: n.producto, motivo: "OTRA_SALIDA", detalle: "Falta" },
      ]),
    );
    expect((await excepcionesDe(r.movimientoId ?? "")).map((f) => f.despues)).toMatchObject([
      { existenciaResultante: "-3.0000" },
    ]);
  });
});
