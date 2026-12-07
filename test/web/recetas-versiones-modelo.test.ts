import { describe, expect, it } from "vitest";
import {
  leerLasVersionesAComparar,
  rutaDeCompararLasVersiones,
  rutaDeLasVersiones,
} from "../../apps/web/ui/plantillas/recetas/filtros-de-recetas";
import {
  armarLaComparacion,
  armarLasVersiones,
} from "../../apps/web/ui/plantillas/recetas/modelo-de-versiones";

/**
 * El modelo de vista de las versiones y de su comparación (maqueta `receta.html`, decisión 99): lo que se ve y nada más. La primera es «vigente»; «Comparar» desde la segunda; la hora sale en Argentina;
 * sin `costos.ver` no hay costo; sin costo es «Sin costo» (nunca cero); la comparación dice qué se agregó, quitó o cambió y los tres costos, o «Sin costo» si falta alguno de los dos lados.
 */
const ID = "0d9b7a40-5c1e-4a52-9b6f-3f8d2a1c7e90";
const producto = { id: ID, nombre: "Pizza" };
// 00:30 UTC es 21:30 del día anterior en Argentina.
const EN = new Date("2026-12-02T00:30:00.000Z");
const version = (n: number, extra: object = {}) => ({
  version: n,
  creadaPorNombre: "ana@ejemplo.test",
  creadaEn: EN,
  ...extra,
});

describe("armarLasVersiones", () => {
  it("la más nueva es «vigente»; «Comparar» con la anterior desde la segunda; la hora es la de Argentina", () => {
    const armadas = armarLasVersiones(producto, [version(2), version(1)]);
    expect(armadas.titulo).toBe("Pizza");
    expect(armadas.filas).toEqual([
      {
        clave: "2",
        rotulo: "Versión 2 · vigente",
        costo: null,
        detalle: "01/12/2026 21:30 · ana@ejemplo.test",
        comparar: {
          href: `/catalogo/recetas/${ID}/versiones/comparar?desde=1&hasta=2`,
          texto: "Comparar",
        },
      },
      {
        clave: "1",
        rotulo: "Versión 1",
        costo: null,
        detalle: "01/12/2026 21:30 · ana@ejemplo.test",
        comparar: null,
      },
    ]);
  });

  it("sin el nombre de quien la guardó, solo la fecha", () => {
    expect(
      armarLasVersiones(producto, [version(1, { creadaPorNombre: null })]).filas[0]?.detalle,
    ).toBe("01/12/2026 21:30");
  });

  it("con costos.ver (viene la moneda) el costo es texto a 2 decimales; si no se sabe, «Sin costo», nunca cero; sin costos.ver no hay costo", () => {
    const filas = armarLasVersiones(producto, [
      version(3, { moneda: "ARS", costoPorUnidad: "1234.567000" }),
      version(2, { moneda: "ARS", costoPorUnidad: null }),
      version(1),
    ]).filas;
    expect(filas.map((f) => f.costo)).toEqual(["$ 1.234,57", "Sin costo", null]);
  });

  it("sin versiones no hay filas", () => {
    expect(armarLasVersiones(producto, []).filas).toEqual([]);
  });
});

describe("armarLaComparacion", () => {
  const lado = (bruto: string, merma = "0.0000") => ({ bruto, unidadId: "KILOGRAMO", merma });
  /** Por defecto: agregado (sin «antes»), quitado (sin «ahora») y cambiado (de 0,1 a 0,2 Kilogramo). */
  const cambio = (tipo: "AGREGADO" | "QUITADO" | "CAMBIADO", nombre: string, id = nombre) => ({
    productoId: id,
    nombre,
    tipo,
    antes: tipo === "AGREGADO" ? null : lado("0.1000", "5.0000"),
    ahora: tipo === "QUITADO" ? null : lado(tipo === "CAMBIADO" ? "0.2000" : "0.0500", "5.0000"),
  });

  it("dice «Versión A → B», cada ingrediente con su marca y, con costos.ver, antes, ahora y diferencia", () => {
    const armada = armarLaComparacion(producto, {
      desde: 1,
      hasta: 2,
      cambios: [
        cambio("AGREGADO", "Queso"),
        cambio("QUITADO", "Harina"),
        cambio("CAMBIADO", "Sal"),
      ],
      costos: {
        porUnidadDesde: "10.000000",
        porUnidadHasta: "7.500000",
        diferencia: "-2.500000",
        incompleto: false,
      },
    });
    expect(armada.encabezado).toBe("Versión 1 → 2");
    expect(armada.sinCambios).toBeNull();
    expect(armada.cambios.map((c) => [c.nombre, c.marca])).toEqual([
      ["Queso", "Agregado"],
      ["Harina", "Quitado"],
      ["Sal", "Cambió"],
    ]);
    // Cómo estaba y cómo está; del lado donde no estaba, «—» en cada dato.
    expect(armada.cambios.map((c) => c.detalle)).toEqual([
      "Antes Bruto — · Merma — → ahora Bruto 0,05 Kilogramo · Merma 5 %",
      "Antes Bruto 0,1 Kilogramo · Merma 5 % → ahora Bruto — · Merma —",
      "Antes Bruto 0,1 Kilogramo · Merma 5 % → ahora Bruto 0,2 Kilogramo · Merma 5 %",
    ]);
    expect(armada.costos).toEqual([
      { rotulo: "Costo antes", valor: "$ 10,00", fuerte: false },
      { rotulo: "Costo ahora", valor: "$ 7,50", fuerte: true },
      { rotulo: "Diferencia", valor: "-$ 2,50", fuerte: false },
    ]);
  });

  it("sin cambios dice «No hay cambios.»; sin costos.ver no hay costos", () => {
    const armada = armarLaComparacion(producto, { desde: 2, hasta: 3, cambios: [] });
    expect(armada.sinCambios).toBe("No hay cambios.");
    expect(armada.cambios).toEqual([]);
    expect(armada.costos).toEqual([]);
  });

  it("si falta el costo de algún componente, los tres dicen «Sin costo» (nunca un valor parcial ni cero)", () => {
    const armada = armarLaComparacion(producto, {
      desde: 1,
      hasta: 2,
      cambios: [],
      costos: {
        porUnidadDesde: "10.000000",
        porUnidadHasta: "0.000000",
        diferencia: null,
        incompleto: true,
      },
    });
    expect(armada.costos.map((c) => c.valor)).toEqual(["Sin costo", "Sin costo", "Sin costo"]);
  });

  it("el mismo producto que se agrega y se quita no repite clave", () => {
    const armada = armarLaComparacion(producto, {
      desde: 1,
      hasta: 2,
      cambios: [cambio("AGREGADO", "A", "x"), cambio("QUITADO", "A", "x")],
    });
    expect(new Set(armada.cambios.map((c) => c.clave)).size).toBe(2);
  });
});

describe("las direcciones de versiones y comparar", () => {
  it("se arman con el id y enteros que dio el servidor", () => {
    expect(rutaDeLasVersiones(ID)).toBe(`/catalogo/recetas/${ID}/versiones`);
    expect(rutaDeCompararLasVersiones(ID, 2, 5)).toBe(
      `/catalogo/recetas/${ID}/versiones/comparar?desde=2&hasta=5`,
    );
  });

  it.each([
    [
      { desde: "1", hasta: "2" },
      { desde: 1, hasta: 2 },
    ],
    [
      { desde: ["3", "9"], hasta: "4" },
      { desde: 3, hasta: 4 },
    ],
    [
      { desde: "123456789", hasta: "2" },
      { desde: 123456789, hasta: 2 },
    ],
    [{ hasta: "2" }, null],
    [{ desde: "1" }, null],
    [{ desde: "0", hasta: "2" }, null],
    [{ desde: "-1", hasta: "2" }, null],
    [{ desde: "1.5", hasta: "2" }, null],
    [{ desde: "01", hasta: "2" }, null],
    [{ desde: "1e3", hasta: "2" }, null],
    [{ desde: " 1", hasta: "2" }, null],
    [{ desde: "1234567890", hasta: "2" }, null],
    [{ desde: "1", hasta: "" }, null],
  ])("lee %j como %j (solo enteros positivos escritos con dígitos)", (params, esperado) => {
    expect(leerLasVersionesAComparar(params)).toEqual(esperado);
  });
});
