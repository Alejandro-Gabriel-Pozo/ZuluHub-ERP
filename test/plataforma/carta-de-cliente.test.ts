import { describe, expect, it } from "vitest";
import { idDeCarta, leerCarta, mapaDeIds, ORDEN_DE_LA_CARGA } from "../../scripts/carta-de-cliente";

const EMPRESA_A = "11111111-1111-4111-8111-111111111111";
const EMPRESA_B = "22222222-2222-4222-8222-222222222222";

const base = () => ({
  version: 1,
  moneda: "ARS",
  secciones: [{ clave: "platos", nombre: "Platos" }],
  productos: [
    {
      clave: "milanesa-de-carne",
      nombre: "Milanesa de carne",
      claseDeUso: "VENDIBLE",
      alicuota: "21",
      seccion: "platos",
      precio: "12500.50",
      grupos: [
        {
          clave: "guarnicion",
          nombre: "Guarnición",
          esObligatorio: true,
          admiteVarias: false,
          opciones: [
            { clave: "papas", nombre: "Papas fritas" },
            { clave: "pure", nombre: "Puré" },
          ],
        },
      ],
    },
    {
      clave: "milanesa-de-pollo",
      nombre: "Milanesa de pollo",
      claseDeUso: "VENDIBLE",
      alicuota: "21",
      precio: "11000",
    },
    { clave: "agua", nombre: "Agua", claseDeUso: "REVENTA", alicuota: "21", precio: "2500" },
  ],
  familias: [
    {
      clave: "milanesas",
      nombre: "Milanesas",
      productos: ["milanesa-de-carne", "milanesa-de-pollo"],
    },
  ],
});

const problemasDe = (carta: unknown): readonly string[] => {
  const leida = leerCarta(carta);
  return leida.ok ? [] : leida.problemas;
};

describe("leerCarta: lista de permitidos", () => {
  it("una carta válida se lee y queda en forma canónica", () => {
    const leida = leerCarta(base());
    expect(leida.ok).toBe(true);
    if (leida.ok) {
      expect(leida.carta.productos).toHaveLength(3);
      expect(leida.carta.productos[2]?.unidadBaseId).toBe("UNIDAD");
      expect(leida.carta.productos[0]?.precio).toBe("12500.50");
    }
  });

  it.each([
    ["no es un objeto", [] as unknown],
    ["campo no permitido en la raíz", { ...base(), extra: 1 }],
    ["versión distinta", { ...base(), version: 2 }],
    ["moneda distinta de ARS", { ...base(), moneda: "USD" }],
  ])("rechaza: %s", (_nombre, carta) => {
    expect(problemasDe(carta).length).toBeGreaterThan(0);
  });

  const conProducto = (cambios: Record<string, unknown>) => {
    const carta = base();
    return { ...carta, productos: [{ ...carta.productos[0], ...cambios }] };
  };

  it.each([
    ["precio como número", { precio: 12500 }],
    ["precio con coma", { precio: "12500,50" }],
    ["precio con tres decimales", { precio: "12500.505" }],
    ["precio cero", { precio: "0.00" }],
    ["precio negativo", { precio: "-5" }],
    ["precio con exponente", { precio: "1e4" }],
    ["precio con ceros a la izquierda", { precio: "012" }],
    ["clase que no se carga", { claseDeUso: "ELABORADO" }],
    ["clase inexistente", { claseDeUso: "OTRA" }],
    ["alícuota inventada", { alicuota: "19" }],
    ["unidad inexistente", { unidadBaseId: "CAJON" }],
    ["clave con mayúsculas", { clave: "Milanesa" }],
    ["clave con espacios", { clave: "milanesa de carne" }],
    ["clave vacía", { clave: "" }],
    ["sección que no existe", { seccion: "postres" }],
    ["campo que nadie previó", { sucursalId: "x" }],
    ["nombre vacío", { nombre: "   " }],
  ])("producto: rechaza %s", (_nombre, cambios) => {
    expect(problemasDe(conProducto(cambios)).length).toBeGreaterThan(0);
  });

  it("rechaza claves y nombres repetidos (producto, sección, opción, grupo)", () => {
    const carta = base();
    expect(
      problemasDe({ ...carta, productos: [carta.productos[0], carta.productos[0]] }).length,
    ).toBeGreaterThan(0);
    expect(
      problemasDe({
        ...carta,
        productos: [carta.productos[0], { ...carta.productos[1], nombre: "MILANESA DE CARNE" }],
        familias: [],
      }).length,
    ).toBeGreaterThan(0);
    expect(
      problemasDe({
        ...carta,
        secciones: [...carta.secciones, { clave: "platos", nombre: "Otra" }],
      }).length,
    ).toBeGreaterThan(0);
    const grupo = carta.productos[0]?.grupos?.[0];
    expect(
      problemasDe(
        conProducto({
          grupos: [
            {
              ...grupo,
              opciones: [
                { clave: "a", nombre: "Papas" },
                { clave: "b", nombre: "papas" },
              ],
            },
          ],
        }),
      ).length,
    ).toBeGreaterThan(0);
    expect(
      problemasDe(conProducto({ grupos: [grupo, { ...grupo, clave: "otra" }] })).length,
    ).toBeGreaterThan(0);
  });

  it("un grupo sin opciones o con un campo ajeno se rechaza", () => {
    const grupo = base().productos[0]?.grupos?.[0];
    expect(
      problemasDe(conProducto({ grupos: [{ ...grupo, opciones: [] }] })).length,
    ).toBeGreaterThan(0);
    expect(
      problemasDe(conProducto({ grupos: [{ ...grupo, recargo: "10" }] })).length,
    ).toBeGreaterThan(0);
  });

  it("las familias: mínimo dos miembros, miembros que existen y un producto en una sola familia", () => {
    const carta = base();
    const familia = carta.familias[0];
    expect(
      problemasDe({ ...carta, familias: [{ ...familia, productos: ["agua"] }] }).length,
    ).toBeGreaterThan(0);
    expect(
      problemasDe({ ...carta, familias: [{ ...familia, productos: ["agua", "no-existe"] }] })
        .length,
    ).toBeGreaterThan(0);
    expect(
      problemasDe({
        ...carta,
        familias: [
          familia,
          { clave: "otra", nombre: "Otra", productos: ["milanesa-de-carne", "agua"] },
        ],
      }).length,
    ).toBeGreaterThan(0);
  });

  it("junta todos los problemas en una sola pasada (no corta en el primero)", () => {
    const carta = base();
    const rota = {
      ...carta,
      moneda: "USD",
      productos: [{ ...carta.productos[0], precio: "x", alicuota: "19" }],
    };
    expect(problemasDe(rota).length).toBeGreaterThanOrEqual(3);
  });
});

describe("ids estables", () => {
  const carta = (() => {
    const leida = leerCarta(base());
    if (!leida.ok) throw new Error("la carta de la prueba no sirve");
    return leida.carta;
  })();

  it("mismo archivo y misma empresa: mismos ids (idempotencia de la clave)", () => {
    expect(mapaDeIds(EMPRESA_A, carta)).toEqual(mapaDeIds(EMPRESA_A, carta));
  });

  it("otra empresa: ningún id se comparte (aislamiento)", () => {
    const a = Object.values(mapaDeIds(EMPRESA_A, carta));
    const b = new Set(Object.values(mapaDeIds(EMPRESA_B, carta)));
    expect(a.some((id) => b.has(id))).toBe(false);
  });

  it("todos los ids del mapa son distintos y son uuid v5", () => {
    const ids = Object.values(mapaDeIds(EMPRESA_A, carta));
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids)
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("renombrar un producto no cambia su id; cambiar la clave sí", () => {
    expect(idDeCarta(EMPRESA_A, "producto", ["agua"])).toBe(
      idDeCarta(EMPRESA_A, "producto", ["agua"]),
    );
    expect(idDeCarta(EMPRESA_A, "producto", ["agua"])).not.toBe(
      idDeCarta(EMPRESA_A, "producto", ["agua-2"]),
    );
  });

  it("el tipo entra en el id: producto y sección con la misma clave no chocan", () => {
    expect(idDeCarta(EMPRESA_A, "producto", ["x"])).not.toBe(
      idDeCarta(EMPRESA_A, "seccion", ["x"]),
    );
  });

  it("el mapa trae el producto, su precio, su grupo y sus opciones", () => {
    const mapa = mapaDeIds(EMPRESA_A, carta);
    expect(Object.keys(mapa)).toContain("producto:milanesa-de-carne");
    expect(Object.keys(mapa)).toContain("precio:milanesa-de-carne");
    expect(Object.keys(mapa)).toContain("grupo:milanesa-de-carne/guarnicion");
    expect(Object.keys(mapa)).toContain("opcion:milanesa-de-carne/guarnicion/papas");
    expect(Object.keys(mapa)).toContain("familia:milanesas");
  });
});

describe("orden de la carga", () => {
  it("la asignación de sección va después de los precios, y las secciones antes que todo", () => {
    expect([...ORDEN_DE_LA_CARGA]).toEqual([
      "secciones",
      "productos",
      "opciones",
      "precios",
      "asignar-seccion",
      "familias",
    ]);
  });
});
