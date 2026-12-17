import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { grupoDeBase, opcionDeBase, precioDeBase, productoDeBase } from "./catalogo-apoyo";
import {
  montarStock,
  nuevoId,
  valorDe,
  type EscenarioDeStock,
  type MontajeDeStock,
} from "./stock-casos-apoyo";

/**
 * El food cost del plato CON sus opciones elegibles (guarniciones, salsas), con la base real y los roles reales: cada opción de un grupo que consume algo trae su costo y el plato completo (parte fija + opción)
 * contra el precio con el recargo de la opción (el de la sucursal si tiene el suyo); rige la última versión de la opción; los grupos de tamaño, inactivos o sin consumo no cuentan; solo lo ve quien tiene
 * `costos.ver` y una empresa no ve las opciones de otra. Con lectores de mentira, los bordes del cálculo: `src/modulos/stock/casos-de-uso/lectura-de-recetas-elecciones.test.ts`.
 * Previene: un food cost optimista por no sumar lo que se elige, un recargo que no entra al precio, una versión vieja de la opción y opciones de otra empresa o sucursal.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const AYER = "2020-01-01T00:00:00Z";
const kilos = { unidadBase: "KILOGRAMO", dimension: "MASA" } as const;

describe.skipIf(base === null)("food cost con opciones en la ficha de la receta", () => {
  let c: MontajeDeStock;
  let e: EscenarioDeStock;
  let otra: EscenarioDeStock;
  let dep: string;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarStock(base);
    e = await c.escenario();
    otra = await c.escenario();
    dep = await c.deposito(e, { deVenta: true });
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** Una materia prima en kilos comprada a $ 1.000 el kilo (su artículo y su costo de compra). */
  const insumo = async (): Promise<string> => {
    const a = await c.articulo(e, { clase: "MATERIA_PRIMA", ...kilos });
    valorDe(
      await c.casos.registrarEntrada(e.gerente, {
        clave: nuevoId(),
        depositoId: dep,
        motivo: "COMPRA",
        confirmaExistenciaPrevia: true,
        renglones: [
          { productoId: a.producto, cantidad: "10", unidadId: "KILOGRAMO", costoUnitario: "1000" },
        ],
      }),
    );
    return a.producto;
  };
  /** Un plato con receta de 3,85 kg a $ 1.000 el kilo ($ 3.850) y precio $ 12.100 con IVA 21 %. */
  const plato = async () => {
    const harina = await insumo();
    const id = await productoDeBase(c.dueno, e.empresa, { clase: "VENDIBLE" });
    valorDe(
      await c.casos.guardarComposicion(e.gerente, {
        productoId: id,
        versionEsperada: 0,
        rinde: "1",
        componentes: [{ productoId: harina, cantidad: "3.85", unidadId: "KILOGRAMO" }],
      }),
    );
    await precioDeBase(c.dueno, { empresa: e.empresa, producto: id, precio: "12100", desde: AYER });
    return id;
  };
  const consume = async (version: string, lineas: ReadonlyArray<[string, string]>, desde = 0) => {
    let numero = desde;
    for (const [insumoId, cantidad] of lineas) {
      numero += 1;
      await c.dueno.query(
        "insert into consumo_de_opcion (empresa_id, version_de_opcion_id, numero, insumo_id, cantidad, escala_con_tamano) values ($1, $2, $3, $4, $5, false)",
        [e.empresa, version, numero, insumoId, cantidad],
      );
    }
  };
  const elecciones = async (producto: string, quien = e.gerente) =>
    valorDe(await c.consultas.fichaDeReceta(quien, { productoId: producto }))?.costos?.elecciones;
  const deLaSucursal = async (producto: string, sucursal: string = e.sucursal) =>
    valorDe(
      await c.consultas.recetaDeSucursal(e.gerente, { productoId: producto, sucursalId: sucursal }),
    )?.ficha?.costos?.elecciones;

  it("cada opción trae su costo y el plato completo; con recargo, contra el precio con el recargo", async () => {
    const id = await plato();
    const pure = await insumo();
    const papas = await insumo();
    await c.dueno.query("begin");
    const guarnicion = await grupoDeBase(c.dueno, e.empresa, id, {
      clase: "INCLUIDA",
      nombre: "Guarnición",
      esObligatorio: true,
    });
    const opPure = await opcionDeBase(c.dueno, e.empresa, id, guarnicion, {
      nombre: "Puré",
      orden: 1,
    });
    await consume(opPure.version, [[pure, "0.42"]]);
    const extras = await grupoDeBase(c.dueno, e.empresa, id, {
      clase: "ADICIONAL",
      nombre: "Extras",
      orden: 2,
    });
    const opPapas = await opcionDeBase(c.dueno, e.empresa, id, extras, {
      nombre: "Papas fritas",
      recargo: "1210",
    });
    await consume(opPapas.version, [[papas, "0.61"]]);
    await c.dueno.query("commit");

    const r = await elecciones(id);
    expect(r?.map((g) => g.nombre)).toEqual(["Guarnición", "Extras"]);
    expect(r?.[0]).toMatchObject({ esObligatorio: true, admiteVarias: false });
    expect(r?.[0]?.opciones[0]).toMatchObject({
      nombre: "Puré",
      recargo: null,
      costo: "420.000000",
      costoDelPlato: "4270.000000",
      venta: {
        precioSinIva: "10000.00",
        foodCost: "42.7",
        margen: "5730.00",
        margenPorcentaje: "57.3",
      },
    });
    expect(r?.[1]?.opciones[0]).toMatchObject({
      nombre: "Papas fritas",
      recargo: "1210.000000",
      costo: "610.000000",
      costoDelPlato: "4460.000000",
      venta: {
        precioSinIva: "11000.00",
        foodCost: "40.5",
        margen: "6540.00",
        margenPorcentaje: "59.5",
      },
    });
  });

  it("el recargo propio de la sucursal manda sobre el de la última versión; en la central rige el de la versión", async () => {
    const id = await plato();
    const papas = await insumo();
    await c.dueno.query("begin");
    const extras = await grupoDeBase(c.dueno, e.empresa, id, { clase: "ADICIONAL" });
    const op = await opcionDeBase(c.dueno, e.empresa, id, extras, {
      nombre: "Papas",
      recargo: "1210",
    });
    await consume(op.version, [[papas, "0.61"]]);
    await c.dueno.query("commit");
    await precioDeBase(c.dueno, {
      empresa: e.empresa,
      producto: id,
      opcion: op.opcion,
      sucursal: e.sucursal,
      precio: "605",
      desde: AYER,
    });
    expect((await elecciones(id))?.[0]?.opciones[0]).toMatchObject({
      recargo: "1210.000000",
      venta: { precioSinIva: "11000.00" },
    });
    // 12.100 + 605 = 12.705 con IVA → 10.500 sin IVA.
    expect((await deLaSucursal(id, e.sucursal))?.[0]?.opciones[0]).toMatchObject({
      recargo: "605.000000",
      venta: { precioSinIva: "10500.00" },
    });
    // La otra sucursal no tiene recargo propio: el de la versión.
    expect((await deLaSucursal(id, e.otraSucursal))?.[0]?.opciones[0]).toMatchObject({
      recargo: "1210.000000",
    });
  });

  it("rige la ÚLTIMA versión de la opción (lo que consumía una versión vieja no cuenta)", async () => {
    const id = await plato();
    const pure = await insumo();
    await c.dueno.query("begin");
    const grupo = await grupoDeBase(c.dueno, e.empresa, id, { clase: "INCLUIDA" });
    const op = await opcionDeBase(c.dueno, e.empresa, id, grupo, { nombre: "Puré" });
    await consume(op.version, [[pure, "0.42"]]);
    await c.dueno.query("commit");
    await c.dueno.query("begin");
    const nueva = nuevoId();
    await c.dueno.query(
      `insert into version_de_opcion (id, empresa_id, opcion_id, numero, nombre, recargo, factor_de_tamano, creado_en)
       values ($1, $2, $3, 2, 'Puré', 0, 1, now())`,
      [nueva, e.empresa, op.opcion],
    );
    await consume(nueva, [[pure, "1"]]);
    await c.dueno.query("commit");
    expect((await elecciones(id))?.[0]?.opciones[0]?.costo).toBe("1000.000000");
  });

  it("una opción sin consumo cargado dice «sin costo»; un grupo sin ningún consumo, un grupo inactivo, un tamaño y una opción inactiva no se muestran", async () => {
    const id = await plato();
    const pure = await insumo();
    await c.dueno.query("begin");
    const grupo = await grupoDeBase(c.dueno, e.empresa, id, { clase: "INCLUIDA", nombre: "Guarn" });
    const a = await opcionDeBase(c.dueno, e.empresa, id, grupo, { nombre: "Puré", orden: 1 });
    await consume(a.version, [[pure, "0.42"]]);
    await opcionDeBase(c.dueno, e.empresa, id, grupo, { nombre: "Ensalada", orden: 2 });
    const baja = await opcionDeBase(c.dueno, e.empresa, id, grupo, { nombre: "Baja", orden: 3 });
    await consume(baja.version, [[pure, "1"]]);
    await c.dueno.query("update opcion set activa = false where id = $1", [baja.opcion]);
    const coccion = await grupoDeBase(c.dueno, e.empresa, id, { clase: "INCLUIDA", nombre: "Pto" });
    await opcionDeBase(c.dueno, e.empresa, id, coccion, { nombre: "Jugoso" });
    const inactivo = await grupoDeBase(c.dueno, e.empresa, id, {
      clase: "INCLUIDA",
      nombre: "Inactivo",
      activo: false,
    });
    const i = await opcionDeBase(c.dueno, e.empresa, id, inactivo, { nombre: "X" });
    await consume(i.version, [[pure, "1"]]);
    const tamano = await grupoDeBase(c.dueno, e.empresa, id, {
      clase: "VARIANTE",
      esTamano: true,
      nombre: "Tamaño",
    });
    await opcionDeBase(c.dueno, e.empresa, id, tamano, { nombre: "Grande", factor: "1.5" });
    await c.dueno.query("commit");

    const r = await elecciones(id);
    expect(r?.map((g) => g.nombre)).toEqual(["Guarn"]);
    expect(r?.[0]?.opciones.map((o) => [o.nombre, o.costo === null])).toEqual([
      ["Puré", false],
      ["Ensalada", true],
    ]);
    expect(r?.[0]?.opciones[1]).toMatchObject({
      costoDelPlato: null,
      venta: { precioSinIva: null, foodCost: null, margen: null, margenPorcentaje: null },
    });
  });

  it("un plato sin opciones tiene la lista vacía", async () => {
    expect(await elecciones(await plato())).toEqual([]);
  });

  it("sin costos.ver no se manda nada de las opciones", async () => {
    const id = await plato();
    const pure = await insumo();
    await c.dueno.query("begin");
    const grupo = await grupoDeBase(c.dueno, e.empresa, id, { clase: "INCLUIDA" });
    const op = await opcionDeBase(c.dueno, e.empresa, id, grupo);
    await consume(op.version, [[pure, "0.42"]]);
    await c.dueno.query("commit");
    const ficha = valorDe(await c.consultas.fichaDeReceta(e.operador, { productoId: id }));
    expect(ficha).not.toBeNull();
    expect(Object.keys(ficha ?? {})).not.toContain("costos");
  });

  it("aislamiento: otra empresa no ve las opciones de este plato", async () => {
    const id = await plato();
    const pure = await insumo();
    await c.dueno.query("begin");
    const grupo = await grupoDeBase(c.dueno, e.empresa, id, { clase: "INCLUIDA" });
    const op = await opcionDeBase(c.dueno, e.empresa, id, grupo);
    await consume(op.version, [[pure, "0.42"]]);
    await c.dueno.query("commit");
    expect(valorDe(await c.consultas.fichaDeReceta(otra.gerente, { productoId: id }))).toBeNull();
  });

  it("leer no escribe y varias lecturas a la vez dan lo mismo", async () => {
    const id = await plato();
    const pure = await insumo();
    await c.dueno.query("begin");
    const grupo = await grupoDeBase(c.dueno, e.empresa, id, { clase: "INCLUIDA" });
    const op = await opcionDeBase(c.dueno, e.empresa, id, grupo);
    await consume(op.version, [[pure, "0.42"]]);
    await c.dueno.query("commit");
    const contar = async () =>
      Number(
        (
          await c.dueno.query<{ n: string }>(
            "select (select count(*) from opcion where empresa_id = $1) + (select count(*) from version_de_opcion where empresa_id = $1) + (select count(*) from consumo_de_opcion where empresa_id = $1) as n",
            [e.empresa],
          )
        ).rows[0]?.n,
      );
    const antes = await contar();
    const lecturas = await Promise.all(Array.from({ length: 6 }, () => elecciones(id)));
    for (const l of lecturas) expect(l).toEqual(lecturas[0]);
    expect(await contar()).toBe(antes);
  });
});
