import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { compararLasVersionesDeLaReceta } from "../../src/composicion/comparar-versiones-web";
import {
  listarLasVersionesDeLaReceta,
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
 * Versiones de la receta y «Comparar» (entrega 2 de Recetas) con la base real y los roles reales: la comparación dice qué se agregó, quitó o cambió entre dos versiones de la CENTRAL; las propias de una
 * sucursal no se mezclan; sin `costos.ver` no sale ningún costo; un producto, una versión o una empresa que no corresponden son indistinguibles de «no existe»; leer no escribe y repetir da lo mismo.
 * Previene: mostrar la receta de una sucursal como si fuera la de la central, filtrar un costo a quien no puede verlo, ver la receta de otra empresa o que una lectura deje rastros.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

const kilos = { unidadBase: "KILOGRAMO", dimension: "MASA" } as const;

describe.skipIf(base === null)("versiones de la receta y comparar", () => {
  let m: MundoDeVentas;
  let stock: CasosDeUsoDeStock;
  let consultas: ReturnType<typeof crearConsultasDeStock>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, {
      stock: true,
      conexiones: 8,
      ajustarTx: (tx: TxDePrueba): TxDePrueba => tx,
    });
    const transacciones = m.entorno as unknown as Transacciones<TxDeStock>;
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
  const dependencias = () => ({
    consultas: () => consultas,
    respuesta: { registrar: () => undefined },
  });
  const dependenciasConPersonas = (): DependenciasDeRecetasWeb => ({
    casosDeUso: () => stock,
    consultas: () => consultas,
    personas: () => crearConsultasDeIdentidad({ transacciones: m.entorno, reglas: m.reglas }),
    respuesta: { registrar: () => undefined },
  });

  /** Un plato con tres versiones centrales: 1 = harina; 2 = harina (más) y queso; 3 = solo queso. Y una propia de la sucursal principal. */
  const escenario = async () => {
    const e: EscenarioDeVentas = await m.escenario();
    const harina = await articuloDeBase(m.dueno, e, { clase: "MATERIA_PRIMA", ...kilos });
    const queso = await articuloDeBase(m.dueno, e, { clase: "MATERIA_PRIMA", ...kilos });
    const plato = await productoDeBase(m.dueno, e.empresa, { clase: "VENDIBLE" });
    const guardar = async (esperada: number, componentes: ReturnType<typeof linea>[]) =>
      valorDe(
        await stock.guardarComposicion(e.gerente, {
          productoId: plato,
          versionEsperada: esperada,
          rinde: "1",
          componentes,
        }),
      );
    await guardar(0, [linea(harina.producto, "0.1")]);
    await guardar(1, [linea(harina.producto, "0.2"), linea(queso.producto, "0.05")]);
    await guardar(2, [linea(queso.producto, "0.05")]);
    valorDe(
      await stock.guardarComposicionPropia(e.gerente, {
        productoId: plato,
        sucursalId: e.sucursal,
        origenNumero: 3,
        versionEsperada: 0,
        rinde: "1",
        componentes: [linea(harina.producto, "9")],
      }),
    );
    return { e, harina, queso, plato };
  };
  /** El dato de una respuesta de la web; un rechazo rompe la prueba. */
  const datoDe = <T>(r: { ok: true; dato: T } | { ok: false; error: unknown }): T => {
    if (!r.ok) throw new Error(`rechazada: ${JSON.stringify(r.error)}`);
    return r.dato;
  };
  const comparar = async (
    contexto: EscenarioDeVentas["gerente"],
    productoId: string,
    desde: number,
    hasta: number,
  ) =>
    datoDe(
      await compararLasVersionesDeLaReceta(dependencias(), contexto, { productoId, desde, hasta }),
    );

  it("dice qué se agregó, quitó o cambió entre dos versiones de la central, con el costo (incompleto sin compras: nunca cero)", async () => {
    const { e, plato, harina, queso } = await escenario();
    const c12 = await comparar(e.gerente, plato, 1, 2);
    expect(c12).toMatchObject({ desde: 1, hasta: 2 });
    expect(c12?.cambios.map((x) => [x.productoId, x.tipo]).sort()).toEqual(
      [
        [harina.producto, "CAMBIADO"],
        [queso.producto, "AGREGADO"],
      ].sort(),
    );
    // Cómo estaba cada ingrediente y cómo está: el bruto es el de cada versión; del lado donde no estaba, null.
    const deHarina = c12?.cambios.find((x) => x.productoId === harina.producto);
    expect(deHarina?.antes).toMatchObject({ unidadId: "KILOGRAMO", merma: "0.0000" });
    expect(Number(deHarina?.antes?.bruto)).toBe(0.1);
    expect(Number(deHarina?.ahora?.bruto)).toBe(0.2);
    const deQueso = c12?.cambios.find((x) => x.productoId === queso.producto);
    expect(deQueso?.antes).toBeNull();
    expect(Number(deQueso?.ahora?.bruto)).toBe(0.05);
    const c23 = await comparar(e.gerente, plato, 2, 3);
    expect(c23?.cambios.map((x) => [x.productoId, x.tipo])).toEqual([[harina.producto, "QUITADO"]]);
    expect(c23?.cambios[0]?.ahora).toBeNull();
    expect(Number(c23?.cambios[0]?.antes?.bruto)).toBe(0.2);
    expect(c12?.costos).toMatchObject({ moneda: "ARS", incompleto: true, diferencia: null });
    // Una versión contra sí misma: no hay cambios.
    expect((await comparar(e.gerente, plato, 2, 2))?.cambios).toEqual([]);
  });

  it("las versiones propias de la sucursal no se mezclan: la propia (número 1 en la sucursal) no es la versión 1 de la central, y el número 4 no existe", async () => {
    const { e, plato, harina } = await escenario();
    const c = await comparar(e.gerente, plato, 1, 2);
    expect(c?.cambios.some((x) => x.productoId === harina.producto && x.tipo === "CAMBIADO")).toBe(
      true,
    );
    expect(await comparar(e.gerente, plato, 3, 4)).toBeNull();
    const lista = valorDe(await consultas.versionesDeReceta(e.gerente, { productoId: plato }));
    expect(lista.map((v) => v.version)).toEqual([3, 2, 1]);
  });

  it("sin costos.ver no sale ningún costo ni en la comparación ni en la lista", async () => {
    const { e, plato } = await escenario();
    const soloMirar = await personaConRolPropio(m.dueno, {
      empresa: e.empresa,
      sucursal: e.sucursal,
      acciones: ["stock.ver"],
      ahora: e.gerente.ahora,
    });
    const c = await comparar(soloMirar, plato, 1, 2);
    expect(c).not.toBeNull();
    expect(Object.keys(c ?? {})).not.toContain("costos");
    const lista = valorDe(await consultas.versionesDeReceta(soloMirar, { productoId: plato }));
    for (const v of lista) expect(Object.keys(v)).not.toContain("costoPorUnidad");
  });

  it("sin stock.ver el guard rechaza; un producto de otra empresa, un id mal escrito o una versión inexistente son «no existe»", async () => {
    const a = await escenario();
    const b = await escenario();
    const sinPermiso = await personaConRolPropio(m.dueno, {
      empresa: a.e.empresa,
      sucursal: a.e.sucursal,
      acciones: ["caja.ver"],
      ahora: a.e.gerente.ahora,
    });
    const rechazada = await compararLasVersionesDeLaReceta(dependencias(), sinPermiso, {
      productoId: a.plato,
      desde: 1,
      hasta: 2,
    });
    expect(rechazada.ok).toBe(false);
    expect(await comparar(a.e.gerente, b.plato, 1, 2)).toBeNull();
    expect(await comparar(a.e.gerente, "no-es-un-uuid", 1, 2)).toBeNull();
    expect(await comparar(a.e.gerente, a.plato, 1, 99)).toBeNull();
    expect(await comparar(a.e.gerente, a.plato, 0, 1)).toBeNull();
    const ajenas = datoDe(
      await listarLasVersionesDeLaReceta(dependenciasConPersonas(), a.e.gerente, b.plato),
    );
    expect(ajenas).toEqual([]);
  });

  it("la lista de la web trae el nombre de quien guardó y no su id; de la más nueva a la más vieja", async () => {
    const { e, plato } = await escenario();
    const lista = datoDe(
      await listarLasVersionesDeLaReceta(dependenciasConPersonas(), e.gerente, plato),
    );
    expect(lista.map((v) => v.version)).toEqual([3, 2, 1]);
    for (const v of lista) {
      expect(Object.keys(v)).not.toContain("creadaPor");
      expect(Object.keys(v)).toContain("creadaPorNombre");
    }
  });

  it("leer no escribe y repetir (o leer a la vez) da lo mismo", async () => {
    const { e, plato } = await escenario();
    const contar = async () =>
      Number(
        (
          await m.dueno.query<{ n: string }>(
            "select count(*)::text as n from composicion where empresa_id = $1",
            [e.empresa],
          )
        ).rows[0]?.n,
      );
    const antes = await contar();
    const lecturas = await Promise.all(
      Array.from({ length: 6 }, () => comparar(e.gerente, plato, 1, 3)),
    );
    for (const l of lecturas) expect(l).toEqual(lecturas[0]);
    expect(await contar()).toBe(antes);
  });
});
