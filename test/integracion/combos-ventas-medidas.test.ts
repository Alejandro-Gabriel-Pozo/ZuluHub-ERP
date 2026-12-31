import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ComponenteDeConjunto } from "../../src/modulos/catalogo/dominio/conjuntos";
import {
  opcionId,
  productoId,
  seccionDeCartaId,
} from "../../src/modulos/catalogo/dominio/identificadores";
import { nombreAlAzarDeProducto, productoDeBase } from "./catalogo-apoyo";
import { crearComboParaVender, seccionParaCombos } from "./combos-ventas-apoyo";
import {
  montarVentas,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * Vender una promoción con un plato que ofrece varias medidas (0189, dueño 15/12/2026: «cuesta lo mismo con cualquier medida»), con la base real: el cliente elige
 * «Chico» o «Mediano», la línea sale al precio del combo con cualquiera de las dos, y la unidad se sella con la medida elegida y su precio de lista. Un reintento
 * con la misma medida es la misma línea; con otra medida, `LINEA_ID_EN_USO`; un clic doble deja una sola línea. Previene: un café sin medida, una medida que la
 * promoción no ofrece, un combo cobrado distinto según la medida y una línea duplicada por un reintento.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const AHORA = "2026-01-01T00:00:00Z";

describe.skipIf(base === null)("combos: vender una promoción con medida a elegir", () => {
  let m: MundoDeVentas;
  let e: EscenarioDeVentas;
  let combo = "";
  const o = { chico: "", mediano: "", grande: "" };
  let cafe = "";

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { conexiones: 8 });
    e = await m.escenario();
    const cafes = await seccionParaCombos(m, e.empresa, "Cafes");
    cafe = await productoDeBase(m.dueno, e.empresa, { nombre: nombreAlAzarDeProducto("Cafe") });
    await m.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
      cafe,
      cafes,
    ]);
    const medida = await m.grupoDeBase(e.empresa, cafe, { clase: "VARIANTE", esTamano: true });
    for (const [clave, nombre, orden, precio] of [
      ["chico", "Chico", 1, "2500"],
      ["mediano", "Mediano", 2, "3300"],
      ["grande", "Grande", 3, "4100"],
    ] as const) {
      o[clave] = (await m.opcionDeBase(e.empresa, cafe, medida, { nombre, orden })).opcion;
      await m.precio({
        empresa: e.empresa,
        producto: cafe,
        opcion: o[clave],
        precio,
        desde: AHORA,
      });
    }
    const componentes: ComponenteDeConjunto[] = [
      {
        tipo: "ELECCION_EN_SECCION",
        cantidad: 1,
        seccionDeCartaId: seccionDeCartaId(cafes),
        platos: [
          {
            productoId: productoId(cafe),
            varianteOpcionId: null,
            opcionIds: [],
            medidas: [opcionId(o.chico), opcionId(o.mediano)],
          },
        ],
      },
    ];
    combo = await crearComboParaVender(m, e, componentes, "3000");
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  const abrirCuenta = async () => {
    const cuenta = nuevoId();
    valorDe(await m.casos.abrirCuenta(e.gerente, { cuentaId: cuenta, sucursalId: e.sucursal }));
    return cuenta;
  };
  const pedido = (cuenta: string, lineaId: string, medida?: string) => ({
    cuentaId: cuenta,
    lineaId,
    productoId: combo,
    elecciones: [
      {
        posicion: 1,
        unidad: 1,
        productoId: cafe,
        ...(medida === undefined ? {} : { varianteOpcionId: medida }),
        opcionIds: [],
      },
    ],
  });
  const lineasDe = (cuenta: string) =>
    m.contar("select count(*) as n from linea_cuenta where cuenta_id = $1", [cuenta]);
  const selloDe = async (linea: string) =>
    m.filas<{ variante_opcion_id: string; precio_de_lista: string; precio_unitario: string }>(
      `select k.variante_opcion_id, k.precio_de_lista::text as precio_de_lista, l.precio_unitario::text as precio_unitario
         from linea_cuenta_componente k join linea_cuenta l on l.id = k.linea_id where k.linea_id = $1`,
      [linea],
    );

  it("con Chico o con Mediano la línea sale al precio del combo y sella la medida elegida con su precio de lista", async () => {
    const cuenta = await abrirCuenta();
    const [chico, mediano] = [nuevoId(), nuevoId()];
    valorDe(await m.casos.agregarLineaDeConjunto(e.operador, pedido(cuenta, chico, o.chico)));
    valorDe(await m.casos.agregarLineaDeConjunto(e.operador, pedido(cuenta, mediano, o.mediano)));
    expect(await selloDe(chico)).toEqual([
      {
        variante_opcion_id: o.chico,
        precio_de_lista: "2500.000000",
        precio_unitario: "3000.000000",
      },
    ]);
    expect(await selloDe(mediano)).toEqual([
      {
        variante_opcion_id: o.mediano,
        precio_de_lista: "3300.000000",
        precio_unitario: "3000.000000",
      },
    ]);
  });

  it("sin medida, con una que la promoción no ofrece o con la medida como opción: se rechaza y no escribe nada", async () => {
    const cuenta = await abrirCuenta();
    expect(await m.casos.agregarLineaDeConjunto(e.operador, pedido(cuenta, nuevoId()))).toEqual({
      ok: false,
      error: { error: "ELECCION_INCOMPLETA", posicion: 1, unidad: 1 },
    });
    expect(
      await m.casos.agregarLineaDeConjunto(e.operador, pedido(cuenta, nuevoId(), o.grande)),
    ).toEqual({ ok: false, error: { error: "ELECCION_INVALIDA", posicion: 1, unidad: 1 } });
    const comoOpcion = pedido(cuenta, nuevoId());
    expect(
      (
        await m.casos.agregarLineaDeConjunto(e.operador, {
          ...comoOpcion,
          elecciones: [{ posicion: 1, unidad: 1, productoId: cafe, opcionIds: [o.chico] }],
        })
      ).ok,
    ).toBe(false);
    expect(await lineasDe(cuenta)).toBe(0);
  });

  it("repetir con la misma medida devuelve la misma línea (yaExistia); con otra medida y el mismo id, LINEA_ID_EN_USO", async () => {
    const cuenta = await abrirCuenta();
    const linea = nuevoId();
    valorDe(await m.casos.agregarLineaDeConjunto(e.operador, pedido(cuenta, linea, o.chico)));
    expect(
      await m.casos.agregarLineaDeConjunto(e.operador, pedido(cuenta, linea, o.chico)),
    ).toMatchObject({ ok: true, valor: { posicion: 1, yaExistia: true } });
    expect(
      await m.casos.agregarLineaDeConjunto(e.operador, pedido(cuenta, linea, o.mediano)),
    ).toEqual({ ok: false, error: "LINEA_ID_EN_USO" });
    expect(await lineasDe(cuenta)).toBe(1);
  });

  it("clic doble con la misma medida (dos a la vez, mismo id): una sola línea", async () => {
    const cuenta = await abrirCuenta();
    const p = pedido(cuenta, nuevoId(), o.mediano);
    const dobles = await Promise.all([
      m.casos.agregarLineaDeConjunto(e.operador, p),
      m.casos.agregarLineaDeConjunto(e.operador, p),
    ]);
    expect(dobles.filter((r) => r.ok && !r.valor.yaExistia)).toHaveLength(1);
    for (const r of dobles) {
      if (!r.ok) expect(r.error).toBe("LINEA_ID_EN_USO");
    }
    expect(await lineasDe(cuenta)).toBe(1);
  });
});
