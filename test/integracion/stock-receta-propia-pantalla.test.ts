import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { verLaRecetaDeLaSucursal } from "../../src/composicion/receta-de-sucursal-web";
import {
  crearCasosDeUsoDeStock,
  crearConsultasDeStock,
  type CasosDeUsoDeStock,
  type TxDeStock,
} from "../../src/modulos/stock/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { productoDeBase } from "./catalogo-apoyo";
import type { TxDePrueba } from "./entorno";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { articuloDeBase } from "./stock-apoyo";
import { montarVentas, valorDe, type EscenarioDeVentas, type MundoDeVentas } from "./ventas-apoyo";

/**
 * Receta propia por sucursal, T5.1: la consulta `recetaDeSucursal` (qué receta rige en una sucursal y si la central cambió) con la base real y los roles reales. Lo que rige lo decide la misma regla de
 * la base que usa la venta; el aviso «la central cambió» se CALCULA (no se escribe). Sin sucursal en el alcance, o de otra empresa, es indistinguible de un producto que no existe.
 * Previene: que la ficha diga una receta y la venta descuente otra, o que una sucursal vea la propia de otra.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

const kilos = { unidadBase: "KILOGRAMO", dimension: "MASA" } as const;

describe.skipIf(base === null)("la receta que rige en una sucursal (T5.1)", () => {
  let m: MundoDeVentas;
  let stock: CasosDeUsoDeStock;
  let consultas: ReturnType<typeof crearConsultasDeStock>;
  let transacciones: Transacciones<TxDeStock>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, {
      stock: true,
      conexiones: 8,
      ajustarTx: (tx: TxDePrueba): TxDePrueba => tx,
    });
    transacciones = m.entorno as unknown as Transacciones<TxDeStock>;
    stock = crearCasosDeUsoDeStock({ transacciones, reglas: m.reglas });
    consultas = crearConsultasDeStock({ transacciones, reglas: m.reglas });
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  const linea = (productoId: string, cantidad: string) => ({
    productoId,
    cantidad,
    unidadId: "KILOGRAMO",
  });
  /** Un plato con receta CENTRAL (versión 1: harina) y, si se pide, una propia de la sucursal principal (versión 1 nacida de la central 1: queso). */
  const escenario = async (conPropia: boolean) => {
    const e: EscenarioDeVentas = await m.escenario();
    const harina = await articuloDeBase(m.dueno, e, { clase: "MATERIA_PRIMA", ...kilos });
    const queso = await articuloDeBase(m.dueno, e, { clase: "MATERIA_PRIMA", ...kilos });
    const plato = await productoDeBase(m.dueno, e.empresa, { clase: "VENDIBLE" });
    valorDe(
      await stock.guardarComposicion(e.gerente, {
        productoId: plato,
        versionEsperada: 0,
        rinde: "1",
        componentes: [linea(harina.producto, "0.1")],
      }),
    );
    if (conPropia) {
      valorDe(
        await stock.guardarComposicionPropia(e.gerente, {
          productoId: plato,
          sucursalId: e.sucursal,
          origenNumero: 1,
          versionEsperada: 0,
          rinde: "1",
          componentes: [linea(queso.producto, "0.5")],
        }),
      );
    }
    return { e, harina, queso, plato };
  };
  const ver = async (e: EscenarioDeVentas, plato: string, sucursal: string) =>
    valorDe(
      await consultas.recetaDeSucursal(e.gerente, { productoId: plato, sucursalId: sucursal }),
    );

  it("sin propia rige la central: «CENTRAL», sin aviso, con la ficha de la central", async () => {
    const { e, plato, harina } = await escenario(false);
    const r = await ver(e, plato, e.sucursal);
    expect(r).toMatchObject({
      rige: "CENTRAL",
      ultimaCentral: 1,
      ultimaPropia: 0,
      origenNumero: null,
      centralCambio: false,
    });
    expect(r?.ficha?.componentes.map((c) => c.productoId)).toEqual([harina.producto]);
  });

  it("con propia rige la propia en SU sucursal y la central en la otra; el aviso aparece cuando la central avanza y se apaga al guardar una propia nueva", async () => {
    const { e, plato, harina, queso } = await escenario(true);
    const aqui = await ver(e, plato, e.sucursal);
    expect(aqui).toMatchObject({
      rige: "PROPIA",
      ultimaPropia: 1,
      origenNumero: 1,
      centralCambio: false,
    });
    expect(aqui?.ficha?.componentes.map((c) => c.productoId)).toEqual([queso.producto]);
    const alla = await ver(e, plato, e.otraSucursal);
    expect(alla).toMatchObject({ rige: "CENTRAL", ultimaPropia: 0, centralCambio: false });
    expect(alla?.ficha?.componentes.map((c) => c.productoId)).toEqual([harina.producto]);

    // La central avanza: la propia sigue rigiendo y el aviso se calcula.
    valorDe(
      await stock.guardarComposicion(e.gerente, {
        productoId: plato,
        versionEsperada: 1,
        rinde: "1",
        componentes: [linea(harina.producto, "0.2")],
      }),
    );
    expect(await ver(e, plato, e.sucursal)).toMatchObject({
      rige: "PROPIA",
      ultimaCentral: 2,
      centralCambio: true,
    });
    // Se resuelve editando la propia desde la central de hoy: nueva versión que nace de la 2.
    valorDe(
      await stock.guardarComposicionPropia(e.gerente, {
        productoId: plato,
        sucursalId: e.sucursal,
        origenNumero: 2,
        versionEsperada: 1,
        rinde: "1",
        componentes: [linea(queso.producto, "0.6")],
      }),
    );
    expect(await ver(e, plato, e.sucursal)).toMatchObject({
      rige: "PROPIA",
      ultimaPropia: 2,
      origenNumero: 2,
      centralCambio: false,
    });
  });

  it("volver a la central: rige la central, sin aviso, y la última propia vacía queda como versión esperada", async () => {
    const { e, plato, harina } = await escenario(true);
    valorDe(
      await stock.volverALaCentral(e.gerente, {
        productoId: plato,
        sucursalId: e.sucursal,
        versionEsperada: 1,
      }),
    );
    const r = await ver(e, plato, e.sucursal);
    expect(r).toMatchObject({
      rige: "CENTRAL",
      ultimaPropia: 2,
      origenNumero: null,
      centralCambio: false,
    });
    expect(r?.ficha?.componentes.map((c) => c.productoId)).toEqual([harina.producto]);
  });

  it("el costo de la ficha usa la receta de esa sucursal (con `costos.ver`; sin costo es null, nunca cero)", async () => {
    const { e, plato } = await escenario(true);
    const r = await ver(e, plato, e.sucursal);
    // Sin compras no hay costo de los ingredientes: «incompleto», nunca cero.
    expect(r?.ficha?.costos).toMatchObject({ incompleto: true });
  });

  it("alcance y aislamiento: quien no tiene la sucursal en su alcance no la ve; una sucursal o un producto de otra empresa, tampoco; ids mal formados, tampoco", async () => {
    const a = await escenario(true);
    const b = await escenario(true);
    const deA = await personaConRolPropio(m.dueno, {
      empresa: a.e.empresa,
      sucursal: a.e.sucursal,
      acciones: ["stock.ver"],
      ahora: a.e.gerente.ahora,
    });
    const consulta = async (
      contexto: typeof deA,
      productoId: string,
      sucursalId: string,
    ): Promise<unknown> =>
      valorDe(await consultas.recetaDeSucursal(contexto, { productoId, sucursalId }));
    expect(await consulta(deA, a.plato, a.e.sucursal)).toMatchObject({ rige: "PROPIA" });
    expect(await consulta(deA, a.plato, a.e.otraSucursal)).toBeNull();
    expect(await consulta(a.e.gerente, a.plato, b.e.sucursal)).toMatchObject({ rige: "CENTRAL" });
    expect(await consulta(a.e.gerente, b.plato, a.e.sucursal)).toBeNull();
    expect(await consulta(a.e.gerente, "no-es-un-uuid", a.e.sucursal)).toBeNull();
    expect(await consulta(a.e.gerente, a.plato, "tampoco")).toBeNull();
    // Un operador sin `stock.ver`... el operador sí mira stock, pero solo sus sucursales: la otra no.
    expect(await consulta(a.e.operador, a.plato, a.e.otraSucursal)).toBeNull();
  });

  it("la lectura de composición: un id mal formado es null y una sucursal válida con producto válido trae la receta", async () => {
    const { e, plato } = await escenario(true);
    const d = {
      consultas: () => consultas,
      respuesta: { registrar: () => undefined },
    };
    expect(
      await verLaRecetaDeLaSucursal(d, e.gerente, { productoId: "x", sucursalId: e.sucursal }),
    ).toEqual({ ok: true, dato: null });
    const r = await verLaRecetaDeLaSucursal(d, e.gerente, {
      productoId: plato,
      sucursalId: e.sucursal,
    });
    expect(r).toMatchObject({ ok: true, dato: { rige: "PROPIA" } });
  });
});
