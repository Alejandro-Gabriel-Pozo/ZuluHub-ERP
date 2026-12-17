import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { precioDeBase, productoDeBase } from "./catalogo-apoyo";
import {
  montarStock,
  nuevoId,
  valorDe,
  type EscenarioDeStock,
  type MontajeDeStock,
} from "./stock-casos-apoyo";

/**
 * Precio sin IVA, food cost y margen en la ficha de la receta, con la base real y los roles reales: se calculan sobre el precio de venta vigente (el de la sucursal si tiene el suyo, si no el de la empresa;
 * uno futuro no cuenta), con costo completo y con la forma de venta de una unidad; sin eso, todo es «sin dato» (nunca un número inventado). Solo lo ve quien tiene `costos.ver`, y una empresa no ve el precio de otra.
 * Previene: un margen con un costo parcial, calculado sobre el precio con IVA, con el precio de otra sucursal o de otra empresa, o mostrado a quien no puede ver costos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const AYER = "2020-01-01T00:00:00Z";
const kilos = { unidadBase: "KILOGRAMO", dimension: "MASA" } as const;
const SIN_DATO = { precioSinIva: null, foodCost: null, margen: null, margenPorcentaje: null };

describe.skipIf(base === null)("food cost y margen en la ficha de la receta", () => {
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

  const costear = async (producto: string, costoUnitario: string) =>
    valorDe(
      await c.casos.registrarEntrada(e.gerente, {
        clave: nuevoId(),
        depositoId: dep,
        motivo: "COMPRA",
        confirmaExistenciaPrevia: true,
        renglones: [{ productoId: producto, cantidad: "10", unidadId: "KILOGRAMO", costoUnitario }],
      }),
    );
  /** Un vendible con receta de 3,85 kg de harina a $ 1.000 el kilo: cuesta $ 3.850 por unidad (rinde 1). */
  const platoConCosto = async (datos: Parameters<typeof productoDeBase>[2] = {}) => {
    const harina = await c.articulo(e, { clase: "MATERIA_PRIMA", ...kilos });
    const plato = await productoDeBase(c.dueno, e.empresa, { clase: "VENDIBLE", ...datos });
    valorDe(
      await c.casos.guardarComposicion(e.gerente, {
        productoId: plato,
        versionEsperada: 0,
        rinde: "1",
        componentes: [{ productoId: harina.producto, cantidad: "3.85", unidadId: "KILOGRAMO" }],
      }),
    );
    await costear(harina.producto, "1000");
    return { plato, harina };
  };
  const precio = (
    producto: string,
    valor: string | null,
    datos: { sucursal?: string | null; desde?: string } = {},
  ) =>
    precioDeBase(c.dueno, {
      empresa: e.empresa,
      producto,
      precio: valor,
      desde: datos.desde ?? AYER,
      sucursal: datos.sucursal ?? null,
    });
  const ventaDeLaCentral = async (producto: string, quien = e.gerente) =>
    valorDe(await c.consultas.fichaDeReceta(quien, { productoId: producto }))?.costos?.venta;
  const ventaDeLaSucursal = async (producto: string, sucursal: string = e.sucursal) =>
    valorDe(
      await c.consultas.recetaDeSucursal(e.gerente, { productoId: producto, sucursalId: sucursal }),
    )?.ficha?.costos?.venta;

  it("con precio de la empresa 12.100 al 21 %: sin IVA 10.000, food cost 38,5 %, margen 6.150 (61,5 %)", async () => {
    const { plato } = await platoConCosto();
    await precio(plato, "12100");
    expect(await ventaDeLaCentral(plato)).toEqual({
      precioSinIva: "10000.00",
      foodCost: "38.5",
      margen: "6150.00",
      margenPorcentaje: "61.5",
    });
  });

  it("alícuota 0 %: el precio sin IVA es el precio; costo mayor que el precio: food cost sobre 100 y margen negativo con su signo", async () => {
    const exento = await platoConCosto({ alicuota: "0" });
    await precio(exento.plato, "9000");
    expect(await ventaDeLaCentral(exento.plato)).toEqual({
      precioSinIva: "9000.00",
      foodCost: "42.8",
      margen: "5150.00",
      margenPorcentaje: "57.2",
    });
    const caro = await platoConCosto();
    await precio(caro.plato, "4500");
    expect(await ventaDeLaCentral(caro.plato)).toEqual({
      precioSinIva: "3719.01",
      foodCost: "103.5",
      margen: "-130.99",
      margenPorcentaje: "-3.5",
    });
  });

  it("la ficha de la central usa el precio de la empresa y la de una sucursal usa el suyo, o el de la empresa si no tiene", async () => {
    const { plato } = await platoConCosto();
    await precio(plato, "12100");
    await precio(plato, "6050", { sucursal: e.sucursal, desde: "2020-02-01T00:00:00Z" });
    expect(await ventaDeLaCentral(plato)).toMatchObject({ precioSinIva: "10000.00" });
    expect(await ventaDeLaSucursal(plato, e.sucursal)).toMatchObject({
      precioSinIva: "5000.00",
      foodCost: "77.0",
      margen: "1150.00",
      margenPorcentaje: "23.0",
    });
    // La otra sucursal no tiene precio propio: rige el de la empresa. Y una sucursal que «vuelve al precio de la empresa» (precio nulo) también.
    expect(await ventaDeLaSucursal(plato, e.otraSucursal)).toMatchObject({
      precioSinIva: "10000.00",
    });
    await precio(plato, null, { sucursal: e.sucursal, desde: "2020-03-01T00:00:00Z" });
    expect(await ventaDeLaSucursal(plato, e.sucursal)).toMatchObject({ precioSinIva: "10000.00" });
  });

  it("un precio que todavía no rige no cuenta; rige el último vigente", async () => {
    const { plato } = await platoConCosto();
    await precio(plato, "12100");
    await precio(plato, "6050", { desde: "2020-06-01T00:00:00Z" });
    expect(await ventaDeLaCentral(plato)).toMatchObject({ precioSinIva: "5000.00" });
    await precio(plato, "24200", { desde: "2999-01-01T00:00:00Z" });
    expect(await ventaDeLaCentral(plato)).toMatchObject({ precioSinIva: "5000.00" });
  });

  it("sin precio, con precio abierto, sin alícuota, con otro paso de venta o con costo incompleto: todo «sin dato»", async () => {
    const sinPrecio = await platoConCosto();
    expect(await ventaDeLaCentral(sinPrecio.plato)).toEqual(SIN_DATO);
    const abierto = await platoConCosto();
    await precio(abierto.plato, null);
    expect(await ventaDeLaCentral(abierto.plato)).toEqual(SIN_DATO);
    const otroPaso = await platoConCosto({ paso: "2" });
    await precio(otroPaso.plato, "12100");
    expect(await ventaDeLaCentral(otroPaso.plato)).toEqual(SIN_DATO);
    // Una receta de un ingrediente sin costo: el costo está incompleto y no se calcula nada.
    const sinCosto = await c.articulo(e, { clase: "MATERIA_PRIMA", ...kilos });
    const incompleto = await productoDeBase(c.dueno, e.empresa, { clase: "VENDIBLE" });
    valorDe(
      await c.casos.guardarComposicion(e.gerente, {
        productoId: incompleto,
        versionEsperada: 0,
        rinde: "1",
        componentes: [{ productoId: sinCosto.producto, cantidad: "1", unidadId: "KILOGRAMO" }],
      }),
    );
    await precio(incompleto, "12100");
    expect(await ventaDeLaCentral(incompleto)).toEqual(SIN_DATO);
  });

  it("vendido por fracciones (paso 0,125 y porciones 2 y 8): el food cost se calcula sobre el precio de la unidad ENTERA, igual que con paso 1", async () => {
    const entera = await platoConCosto();
    await precio(entera.plato, "12100");
    const porFracciones = await platoConCosto({ paso: "0.125" });
    await c.dueno.query("update producto set porciones_ofrecidas = array[2, 8] where id = $1", [
      porFracciones.plato,
    ]);
    await precio(porFracciones.plato, "12100");
    const esperado = {
      precioSinIva: "10000.00",
      foodCost: "38.5",
      margen: "6150.00",
      margenPorcentaje: "61.5",
    };
    expect(await ventaDeLaCentral(entera.plato)).toEqual(esperado);
    expect(await ventaDeLaCentral(porFracciones.plato)).toEqual(esperado);
  });

  it("un producto con precio por tamaño (variante) no tiene un precio único: «sin dato»", async () => {
    const { plato } = await platoConCosto();
    // El precio vive en la opción de la variante, no en el producto: no hay fila de producto.
    expect(await ventaDeLaCentral(plato)).toEqual(SIN_DATO);
  });

  it("sin costos.ver no se manda nada: ni costo, ni precio, ni food cost, ni margen", async () => {
    const { plato } = await platoConCosto();
    await precio(plato, "12100");
    const ficha = valorDe(await c.consultas.fichaDeReceta(e.operador, { productoId: plato }));
    expect(ficha).not.toBeNull();
    expect(Object.keys(ficha ?? {})).not.toContain("costos");
    const deSucursal = valorDe(
      await c.consultas.recetaDeSucursal(e.operador, { productoId: plato, sucursalId: e.sucursal }),
    );
    expect(Object.keys(deSucursal?.ficha ?? {})).not.toContain("costos");
  });

  it("aislamiento: otra empresa no ve la receta ni el precio, y su precio no entra en la cuenta", async () => {
    const { plato } = await platoConCosto();
    await precio(plato, "12100");
    expect(
      valorDe(await c.consultas.fichaDeReceta(otra.gerente, { productoId: plato })),
    ).toBeNull();
    const suyo = await productoDeBase(c.dueno, otra.empresa, { clase: "VENDIBLE" });
    await precioDeBase(c.dueno, {
      empresa: otra.empresa,
      producto: suyo,
      precio: "99999",
      desde: AYER,
    });
    expect(await ventaDeLaCentral(plato)).toMatchObject({ precioSinIva: "10000.00" });
  });

  it("leer no escribe y varias lecturas a la vez dan lo mismo", async () => {
    const { plato } = await platoConCosto();
    await precio(plato, "12100");
    const contar = async () =>
      Number(
        (
          await c.dueno.query<{ n: string }>(
            "select (select count(*) from precio_de_venta where empresa_id = $1) + (select count(*) from composicion where empresa_id = $1) as n",
            [e.empresa],
          )
        ).rows[0]?.n,
      );
    const antes = await contar();
    const lecturas = await Promise.all(Array.from({ length: 6 }, () => ventaDeLaCentral(plato)));
    for (const l of lecturas) expect(l).toEqual(lecturas[0]);
    expect(await contar()).toBe(antes);
  });
});
