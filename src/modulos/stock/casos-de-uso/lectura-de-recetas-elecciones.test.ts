import { describe, expect, it, vi } from "vitest";
import type { GrupoParaCostear, ProductoParaStock } from "../../catalogo/publico";
import type { ComposicionGuardada } from "../persistencia/modelo";
import type { TxDeConsultasDeStock } from "./contrato";
import { fichaDeLaVersion } from "./lectura-de-recetas";

/**
 * El food cost del plato CON sus opciones elegibles (guarniciones, salsas), con un lector de mentira en memoria: la parte fija sigue igual y cada opción de un grupo que consume algo trae su costo y el plato
 * completo contra el precio con su recargo. Cubre: opción con recargo, opción sin costo y sin consumo cargado («sin costo», nunca cero), parte fija sin costo, dos grupos, un grupo que no consume (no se muestra), el
 * elaborado anidado (con y sin stock propio), la sucursal, el precio sin dato y la unidad que no convierte. Con la base real: `test/integracion/stock-receta-elecciones.test.ts`.
 * Previene: un food cost optimista por no sumar lo que se elige, «sin costo» tratado como cero y un recargo que no entra al precio.
 */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const EMPRESA = "e-1";
const AHORA = new Date("2026-12-16T12:00:00Z");
const contexto = { empresaId: EMPRESA, ahora: AHORA } as never;
const SUCURSAL = id(900);
const PLATO = id(1);
const HARINA = id(10); // producto
const HARINA_A = id(11); // artículo
const PURE = id(20);
const PURE_A = id(21);
const PAPAS = id(30);
const PAPAS_A = id(31);
const ENSALADA = id(40);
const SALSA_BASE = id(50); // materia prima del elaborado
const SALSA_BASE_A = id(51);
const SALSA = id(60); // ELABORADO sin stock propio
const SIN_PRECIO_DE_COMPRA = id(70);
const SIN_PRECIO_DE_COMPRA_A = id(71);

const producto = (
  pid: string,
  claseDeUso: ProductoParaStock["claseDeUso"],
  unidadBaseId = "KILOGRAMO",
): ProductoParaStock => ({
  id: pid,
  nombre: `producto-${pid.slice(-2)}`,
  nombreClave: `producto-${pid.slice(-2)}`,
  claseDeUso,
  tipo: "BIEN",
  activo: true,
  unidadBaseId,
  dimension: unidadBaseId === "UNIDAD" ? "CONTEO" : "MASA",
});

const PRODUCTOS = [
  producto(PLATO, "VENDIBLE", "UNIDAD"),
  producto(HARINA, "MATERIA_PRIMA"),
  producto(PURE, "MATERIA_PRIMA"),
  producto(PAPAS, "MATERIA_PRIMA"),
  producto(ENSALADA, "MATERIA_PRIMA"),
  producto(SALSA_BASE, "MATERIA_PRIMA"),
  producto(SALSA, "ELABORADO"),
  producto(SIN_PRECIO_DE_COMPRA, "MATERIA_PRIMA"),
];
const ARTICULOS = [
  { id: HARINA_A, productoId: HARINA },
  { id: PURE_A, productoId: PURE },
  { id: PAPAS_A, productoId: PAPAS },
  { id: SALSA_BASE_A, productoId: SALSA_BASE },
  { id: SIN_PRECIO_DE_COMPRA_A, productoId: SIN_PRECIO_DE_COMPRA },
].map((a) => ({ ...a, unidadDeStockId: "KILOGRAMO", activo: true }));
/** Costo de compra por kilo: harina 1.000, puré 1.000, papas 1.000, base de la salsa 1.000 (sin costo: el artículo sin compra). */
const COSTOS = new Map([
  [HARINA_A, "1000.000000"],
  [PURE_A, "1000.000000"],
  [PAPAS_A, "1000.000000"],
  [SALSA_BASE_A, "1000.000000"],
]);

const versionDe = (componentes: ComposicionGuardada["componentes"]): ComposicionGuardada =>
  ({
    id: id(800),
    empresaId: EMPRESA,
    productoId: PLATO,
    numero: 1,
    rinde: "1",
    creadaPor: "p",
    creadaEn: AHORA,
    pasos: null,
    sucursalId: null,
    origenNumero: null,
    componentes,
  }) as unknown as ComposicionGuardada;
const linea = (numero: number, articuloId: string, cantidad: string) => ({
  numero,
  articuloId,
  compuestoId: null,
  cantidad,
  unidadId: "KILOGRAMO",
  dimension: "MASA",
  perdida: "0.0000",
});
/** Parte fija: 3,45 kg de harina a $ 1.000 = $ 3.450 por plato (rinde 1). */
const FIJA = versionDe([linea(1, HARINA_A, "3.4500")]);

type Opcion = Readonly<{
  nombre: string;
  recargo?: string;
  consume?: ReadonlyArray<{ insumoId: string; cantidad: string }>;
}>;
const grupo = (n: number, nombre: string, opciones: readonly Opcion[], obligatorio = true) => ({
  grupoId: id(1000 + n),
  nombre,
  clase: "INCLUIDA" as const,
  esObligatorio: obligatorio,
  admiteVarias: false,
  opciones: opciones.map((o, i) => ({
    opcionId: id(2000 + n * 10 + i),
    versionId: id(3000 + n * 10 + i),
    nombre: o.nombre,
    recargoConIva: o.recargo ?? "0.000000",
  })),
  _consumos: opciones.map((o) => o.consume ?? []),
});

function montar(
  grupos: ReturnType<typeof grupo>[],
  datos: {
    precio?: Record<string, string | null> | null;
    costos?: Map<string, string>;
    productos?: ProductoParaStock[];
    articulos?: typeof ARTICULOS;
    receta?: ComposicionGuardada | null;
  } = {},
) {
  const costos = datos.costos ?? COSTOS;
  const productos = datos.productos ?? PRODUCTOS;
  const articulos = datos.articulos ?? ARTICULOS;
  const consumoPorVersion = new Map(
    grupos.flatMap((g) =>
      g.opciones.map((o, i) => [
        o.versionId,
        (g._consumos[i] ?? []).map((c) => ({ ...c, escalaConTamano: false })),
      ]),
    ),
  );
  const sinConsumos = grupos.map((g): GrupoParaCostear => {
    const { _consumos, ...resto } = g;
    void _consumos;
    return resto;
  });
  const eleccionesDelProducto = vi.fn(() => Promise.resolve(sinConsumos));
  const precioDeVenta = vi.fn().mockResolvedValue(
    datos.precio === null
      ? null
      : {
          precio: "12100.000000",
          unidadDelPrecioId: "UNIDAD",
          pasoMinimo: "1.0000",
          unidadBaseId: "UNIDAD",
          ivaEnPuntos: "21.0000",
          ...datos.precio,
        },
  );
  const tx = {
    articulosDeStock: {
      porIds: (_e: string, ids: string[]) =>
        Promise.resolve(articulos.filter((a) => ids.includes(a.id))),
      porProductos: (_e: string, ids: string[]) =>
        Promise.resolve(articulos.filter((a) => ids.includes(a.productoId))),
    },
    productosParaStock: {
      porIds: (_e: string, ids: string[]) =>
        Promise.resolve(productos.filter((p) => ids.includes(p.id))),
      precioDeVenta,
      eleccionesDelProducto,
      consumoDeVersiones: () => Promise.resolve(consumoPorVersion),
    },
    costosDeStock: {
      promediosEnDepositosDeVenta: () => Promise.resolve(new Map<string, string>()),
      ultimaCompraConCosto: (_e: string, _a: unknown, articuloId: string) => {
        const costo = costos.get(articuloId);
        return Promise.resolve(costo === undefined ? null : { costoUnitario: costo });
      },
    },
    composicionesDeStock: {
      ultimaVersion: () => Promise.resolve(datos.receta ?? null),
      vigenteParaSucursal: () => Promise.resolve(datos.receta ?? null),
    },
  } as unknown as TxDeConsultasDeStock;
  return { tx, eleccionesDelProducto, precioDeVenta };
}

const ficha = (tx: TxDeConsultasDeStock, fija = FIJA, sucursal: string | null = null) =>
  fichaDeLaVersion(tx, contexto, "TODAS", fija, fija, true, sucursal);

const GUARNICION = grupo(1, "Guarnición", [
  { nombre: "Puré", consume: [{ insumoId: PURE, cantidad: "0.4200" }] },
  {
    nombre: "Papas fritas",
    recargo: "1210.000000",
    consume: [{ insumoId: PAPAS, cantidad: "0.6100" }],
  },
]);

describe("fichaDeLaVersion: elecciones del plato", () => {
  it("la parte fija queda igual y cada opción trae su costo y el plato con ella (sin recargo y con recargo)", async () => {
    const { tx } = montar([GUARNICION]);
    const r = await ficha(tx);
    expect(r.costos?.porUnidad).toBe("3450.000000");
    expect(r.costos?.venta).toEqual({
      precioSinIva: "10000.00",
      foodCost: "34.5",
      margen: "6550.00",
      margenPorcentaje: "65.5",
    });
    expect(r.costos?.elecciones).toEqual([
      {
        grupoId: GUARNICION.grupoId,
        nombre: "Guarnición",
        esObligatorio: true,
        admiteVarias: false,
        opciones: [
          {
            opcionId: GUARNICION.opciones[0]?.opcionId,
            nombre: "Puré",
            recargo: null,
            costo: "420.000000",
            costoDelPlato: "3870.000000",
            venta: {
              precioSinIva: "10000.00",
              foodCost: "38.7",
              margen: "6130.00",
              margenPorcentaje: "61.3",
            },
          },
          {
            opcionId: GUARNICION.opciones[1]?.opcionId,
            nombre: "Papas fritas",
            recargo: "1210.000000",
            costo: "610.000000",
            costoDelPlato: "4060.000000",
            venta: {
              precioSinIva: "11000.00",
              foodCost: "36.9",
              margen: "6940.00",
              margenPorcentaje: "63.1",
            },
          },
        ],
      },
    ]);
  });

  it("una opción sin consumo cargado en un grupo que sí consume dice «sin costo» (nunca cero) y no se mezcla con las otras", async () => {
    const g = grupo(1, "Guarnición", [
      { nombre: "Puré", consume: [{ insumoId: PURE, cantidad: "0.4200" }] },
      { nombre: "Ensalada" },
    ]);
    const r = await ficha(montar([g]).tx);
    const [pure, ensalada] = r.costos?.elecciones[0]?.opciones ?? [];
    expect(pure?.costoDelPlato).toBe("3870.000000");
    expect(ensalada).toMatchObject({
      nombre: "Ensalada",
      costo: null,
      costoDelPlato: null,
      venta: { precioSinIva: null, foodCost: null, margen: null, margenPorcentaje: null },
    });
  });

  it("un insumo sin costo de compra ni promedio deja la opción «sin costo»; uno sin artículo activo también", async () => {
    const g = grupo(1, "Guarnición", [
      { nombre: "Sin compra", consume: [{ insumoId: SIN_PRECIO_DE_COMPRA, cantidad: "1.0000" }] },
      { nombre: "Sin artículo", consume: [{ insumoId: ENSALADA, cantidad: "1.0000" }] },
    ]);
    const r = await ficha(montar([g]).tx);
    expect(r.costos?.elecciones[0]?.opciones.map((o) => [o.costo, o.costoDelPlato])).toEqual([
      [null, null],
      [null, null],
    ]);
  });

  it("una opción con dos insumos suma los dos con la misma cuenta de la receta", async () => {
    const g = grupo(1, "Guarnición", [
      {
        nombre: "Mixta",
        consume: [
          { insumoId: PURE, cantidad: "0.2000" },
          { insumoId: PAPAS, cantidad: "0.3000" },
        ],
      },
    ]);
    const r = await ficha(montar([g]).tx);
    expect(r.costos?.elecciones[0]?.opciones[0]?.costo).toBe("500.000000");
  });

  it("la parte fija sin costo deja todas las opciones sin costo del plato ni margen (la opción sí tiene el suyo)", async () => {
    const { tx } = montar([GUARNICION], {
      costos: new Map([
        [PURE_A, "1000.000000"],
        [PAPAS_A, "1000.000000"],
      ]),
    });
    const r = await ficha(tx);
    expect(r.costos?.incompleto).toBe(true);
    const [pure] = r.costos?.elecciones[0]?.opciones ?? [];
    expect(pure).toMatchObject({ costo: "420.000000", costoDelPlato: null });
    expect(pure?.venta.foodCost).toBeNull();
  });

  it("dos grupos: cada opción se compara solo contra la parte fija, sin combinaciones", async () => {
    const salsas = grupo(
      2,
      "Salsa",
      [{ nombre: "Chimichurri", consume: [{ insumoId: SALSA_BASE, cantidad: "0.1500" }] }],
      false,
    );
    const r = await ficha(montar([GUARNICION, salsas]).tx);
    expect(r.costos?.elecciones.map((g) => [g.nombre, g.esObligatorio])).toEqual([
      ["Guarnición", true],
      ["Salsa", false],
    ]);
    expect(r.costos?.elecciones[1]?.opciones[0]?.costoDelPlato).toBe("3600.000000");
  });

  it("un grupo donde ninguna opción consume (punto de cocción) no se muestra", async () => {
    const coccion = grupo(3, "Punto de cocción", [{ nombre: "Jugoso" }, { nombre: "Cocido" }]);
    const r = await ficha(montar([coccion]).tx);
    expect(r.costos?.elecciones).toEqual([]);
  });

  it("un plato sin grupos tiene la lista vacía y no lee consumos ni productos", async () => {
    const { tx } = montar([]);
    const r = await ficha(tx);
    expect(r.costos?.elecciones).toEqual([]);
  });

  it("una opción que consume un elaborado sin stock propio se costea con la receta del elaborado (anidado)", async () => {
    // El elaborado rinde 1 kg y lleva 0,15 kg de base a $ 1.000: $ 150 el kilo; la opción usa 0,1 kg: $ 15.
    const receta = {
      ...versionDe([linea(1, SALSA_BASE_A, "0.1500")]),
      productoId: SALSA,
    } as ComposicionGuardada;
    const g = grupo(2, "Salsa", [
      { nombre: "Casera", consume: [{ insumoId: SALSA, cantidad: "0.1000" }] },
    ]);
    const r = await ficha(montar([g], { receta }).tx);
    expect(r.costos?.elecciones[0]?.opciones[0]).toMatchObject({
      costo: "15.000000",
      costoDelPlato: "3465.000000",
    });
  });

  it("un elaborado sin receta ni stock propio queda «sin costo»", async () => {
    const g = grupo(2, "Salsa", [
      { nombre: "Casera", consume: [{ insumoId: SALSA, cantidad: "0.1000" }] },
    ]);
    const r = await ficha(montar([g], { receta: null }).tx);
    expect(r.costos?.elecciones[0]?.opciones[0]?.costo).toBeNull();
  });

  it("sin precio de venta de una unidad: se sabe el costo del plato pero no el food cost ni el margen", async () => {
    const r = await ficha(montar([GUARNICION], { precio: { precio: null } }).tx);
    expect(r.costos?.elecciones[0]?.opciones[0]).toMatchObject({
      costoDelPlato: "3870.000000",
      venta: { precioSinIva: null, foodCost: null, margen: null, margenPorcentaje: null },
    });
  });

  it("sin ningún precio cargado: igual, sin dato", async () => {
    const r = await ficha(montar([GUARNICION], { precio: null }).tx);
    expect(r.costos?.elecciones[0]?.opciones[1]?.venta.foodCost).toBeNull();
    expect(r.costos?.elecciones[0]?.opciones[1]?.costoDelPlato).toBe("4060.000000");
  });

  it("pide las opciones del producto de la receta con la sucursal y la hora del contexto (nunca «todas»)", async () => {
    const { tx, eleccionesDelProducto } = montar([GUARNICION]);
    await ficha(tx, FIJA, SUCURSAL);
    expect(eleccionesDelProducto).toHaveBeenCalledWith(EMPRESA, PLATO, SUCURSAL, AHORA);
  });

  it("una unidad que no convierte es una falla explícita, no un cero", async () => {
    // El producto se mide en unidades pero su artículo de stock está en kilos: no hay conversión.
    const productos = PRODUCTOS.map((p) =>
      p.id === PURE ? producto(PURE, "MATERIA_PRIMA", "UNIDAD") : p,
    );
    await expect(ficha(montar([GUARNICION], { productos }).tx)).rejects.toThrow(/no convierte/);
  });

  it("un artículo de stock inactivo no aporta costo: la opción queda «sin costo»", async () => {
    const articulos = ARTICULOS.map((a) => (a.productoId === PURE ? { ...a, activo: false } : a));
    const r = await ficha(montar([GUARNICION], { articulos }).tx);
    expect(r.costos?.elecciones[0]?.opciones[0]?.costo).toBeNull();
    expect(r.costos?.elecciones[0]?.opciones[1]?.costo).toBe("610.000000");
  });

  it("una opción que consume un producto que no existe es una falla explícita, no un cero", async () => {
    const productos = PRODUCTOS.filter((p) => p.id !== PURE);
    await expect(ficha(montar([GUARNICION], { productos }).tx)).rejects.toThrow(/no existe/);
  });

  it("sin costos.ver la ficha no trae costos ni lee las opciones", async () => {
    const { tx, eleccionesDelProducto } = montar([GUARNICION]);
    const r = await fichaDeLaVersion(tx, contexto, "TODAS", FIJA, FIJA, false, null);
    expect(r.costos).toBeUndefined();
    expect(eleccionesDelProducto).not.toHaveBeenCalled();
  });
});
