import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { verLaRecetaDeLaSucursal } from "../../src/composicion/receta-de-sucursal-web";
import {
  guardarLaRecetaPropia,
  volverALaCentralDeLaReceta,
} from "../../src/composicion/recetas-propias-web";
import {
  verLaConfirmacionDeLaReceta,
  type DependenciasDeRecetasWeb,
} from "../../src/composicion/recetas-web";
import { crearConsultasDeIdentidad } from "../../src/modulos/identidad/publico";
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

  it("qué puede hacer cada persona: gerente (alcance total) edita la central y la propia; rol propio con una sucursal, solo la propia; sin `composiciones.editar`, nada", async () => {
    const { e, plato } = await escenario(true);
    const deSucursal = await personaConRolPropio(m.dueno, {
      empresa: e.empresa,
      sucursal: e.sucursal,
      acciones: ["composiciones.editar", "stock.ver"],
      ahora: e.gerente.ahora,
    });
    const soloMira = await personaConRolPropio(m.dueno, {
      empresa: e.empresa,
      sucursal: e.sucursal,
      acciones: ["stock.ver"],
      ahora: e.gerente.ahora,
    });
    const puede = async (contexto: typeof deSucursal) => {
      const r = valorDe(
        await consultas.recetaDeSucursal(contexto, { productoId: plato, sucursalId: e.sucursal }),
      );
      return [r?.puedeEditarLaCentral, r?.puedeEditarLaPropia];
    };
    expect(await puede(e.gerente)).toEqual([true, true]);
    expect(await puede(deSucursal)).toEqual([false, true]);
    expect(await puede(soloMira)).toEqual([false, false]);
  });

  /** Las dependencias de la composición web de recetas, con la misma base. */
  const dependencias = () => {
    const d: DependenciasDeRecetasWeb = {
      casosDeUso: () => stock,
      consultas: () => consultas,
      personas: () => crearConsultasDeIdentidad({ transacciones: m.entorno, reglas: m.reglas }),
      respuesta: { registrar: () => undefined },
    };
    return d;
  };
  const pedido = (
    productoId: string,
    versionEsperada: number,
    ingrediente: string,
    bruto: string,
  ) => ({
    productoId,
    versionEsperada,
    rinde: "1",
    pasos: "",
    lineas: [{ ingredienteId: ingrediente, bruto, merma: "" }],
    unidades: { [ingrediente]: "KILOGRAMO" },
  });

  it("guardar la propia por la composición web: crea la versión de la sucursal, repetir es yaExistia y volver a la central dos veces es ok", async () => {
    const { e, plato, queso } = await escenario(false);
    const d = { casosDeUso: () => stock, respuesta: { registrar: () => undefined } };
    const donde = { sucursalId: e.sucursal, origenNumero: 1 };
    const crudo = pedido(plato, 0, queso.producto, "0.5");
    expect(await guardarLaRecetaPropia(d, e.gerente, crudo, donde)).toEqual({
      ok: true,
      dato: { productoId: plato, version: 1, yaExistia: false },
    });
    expect(await guardarLaRecetaPropia(d, e.gerente, crudo, donde)).toMatchObject({
      ok: true,
      dato: { version: 1, yaExistia: true },
    });
    expect((await ver(e, plato, e.sucursal))?.rige).toBe("PROPIA");
    const volver = { productoId: plato, sucursalId: e.sucursal, versionEsperada: 1 };
    expect(await volverALaCentralDeLaReceta(d, e.gerente, volver)).toEqual({
      ok: true,
      dato: { productoId: plato },
    });
    expect(await volverALaCentralDeLaReceta(d, e.gerente, volver)).toMatchObject({ ok: true });
    expect((await ver(e, plato, e.sucursal))?.rige).toBe("CENTRAL");
    // Un pedido mal formado sale como el genérico, sin escribir.
    expect(
      await volverALaCentralDeLaReceta(d, e.gerente, { ...volver, sucursalId: "x" }),
    ).toMatchObject({
      ok: false,
    });
  });

  it("la confirmación de la propia calcula con la sucursal: sin costos conocidos «ahora» es null, nunca cero, y trae los netos", async () => {
    const { e, plato, queso } = await escenario(true);
    const r = await verLaConfirmacionDeLaReceta(
      dependencias(),
      e.gerente,
      pedido(plato, 1, queso.producto, "0.7"),
      e.sucursal,
    );
    expect(r).toMatchObject({ ok: true });
    expect(r.ok && r.dato?.netos[queso.producto]).toBeDefined();
    // Una sucursal fuera del alcance de quien pide no se calcula.
    const fuera = await verLaConfirmacionDeLaReceta(
      dependencias(),
      e.operador,
      pedido(plato, 1, queso.producto, "0.7"),
      e.otraSucursal,
    );
    expect(fuera.ok && fuera.dato).toBeNull();
  });

  it("la ficha de cocina de la sucursal imprime la propia; la de otra sucursal y la sin sucursal, la de la central; fuera del alcance o mal escrita, nada", async () => {
    const { e, plato, harina, queso } = await escenario(true);
    const cocina = async (contexto: typeof e.gerente, sucursalId?: string) => {
      const r = valorDe(
        await consultas.fichaDeCocina(contexto, {
          productoId: plato,
          ...(sucursalId === undefined ? {} : { sucursalId }),
        }),
      );
      return r?.componentes.map((c) => c.productoId) ?? null;
    };
    expect(await cocina(e.gerente, e.sucursal)).toEqual([queso.producto]);
    expect(await cocina(e.gerente, e.otraSucursal)).toEqual([harina.producto]);
    expect(await cocina(e.gerente)).toEqual([harina.producto]);
    // Volver a la central: la cocina de la sucursal vuelve a imprimir la central.
    valorDe(
      await stock.volverALaCentral(e.gerente, {
        productoId: plato,
        sucursalId: e.sucursal,
        versionEsperada: 1,
      }),
    );
    expect(await cocina(e.gerente, e.sucursal)).toEqual([harina.producto]);
    // El operador (solo su sucursal) no ve la cocina de otra sucursal; un id mal escrito, tampoco.
    expect(await cocina(e.operador, e.otraSucursal)).toBeNull();
    expect(await cocina(e.gerente, "no-es-un-uuid")).toBeNull();
    // Sin ficha de cocina con costos ni precios: la consulta no los trae.
    const r = valorDe(
      await consultas.fichaDeCocina(e.gerente, { productoId: plato, sucursalId: e.sucursal }),
    );
    expect(JSON.stringify(r)).not.toMatch(/costo|precio/i);
  });
});
