import { describe, expect, it } from "vitest";
import {
  precioDeLaFamilia,
  precioDelMiembro,
  productosVisibles,
  renglonesDeLaSeccion,
} from "../../apps/web/ui/plantillas/venta/modelo-de-familias-en-el-pos";
import {
  textosDeLaVenta,
  type ProductoDeLaVenta,
} from "../../apps/web/ui/plantillas/venta/modelo-de-venta-rapida";

/**
 * FAM-3: cómo se juntan en renglones los productos de una familia del POS y qué precio dice cada tarjeta. Solo presentación: el servidor ya dijo quién es miembro; acá se decide qué se dibuja
 * como un renglón que se despliega. Cada rama tiene su caso, con la salida exacta (no «algo parecido»), porque este archivo está en el grupo de mutación «web (venta rápida)».
 */
const G = { id: "g", nombre: "Gaseosas", mayorPrecioPrimero: false } as const;
const C = { id: "c", nombre: "Cafés", mayorPrecioPrimero: false } as const;
const V = { id: "v", nombre: "Bodega", mayorPrecioPrimero: true } as const;
const VAPAGADA = { id: "v", nombre: "Bodega", mayorPrecioPrimero: false } as const;
type Familia = typeof G | typeof C | typeof V | typeof VAPAGADA | null;
const textos = textosDeLaVenta();

const p = (
  id: string,
  nombre: string,
  seccionId: string | null,
  familia: Familia = null,
  nombreEnLaFamilia: string | null = null,
  posicionEnLaFamilia: number | null = familia === null ? null : 1,
  extra: Partial<ProductoDeLaVenta> = {},
): ProductoDeLaVenta => ({
  id,
  nombre,
  codigo: null,
  codigoDeBarras: null,
  seccionId,
  unidadDeVentaId: "UNIDAD",
  pasoMinimo: "1.0000",
  porcionesOfrecidas: [],
  precio: { tipo: "BASE", importe: "100.00" },
  variante: null,
  grupos: [],
  familia,
  nombreEnLaFamilia,
  posicionEnLaFamilia,
  ...extra,
});
const secciones = [
  { id: "b", nombre: "Bebidas" },
  { id: "k", nombre: "Calientes" },
] as const;
/** «P:id» para un producto suelto y «F:id[miembros]» para una familia: la forma de leer los renglones. */
const leer = (productos: readonly ProductoDeLaVenta[]) =>
  renglonesDeLaSeccion(productos).map((r) =>
    r.tipo === "PRODUCTO"
      ? `P:${r.producto.id}`
      : `F:${r.familiaId}[${r.miembros.map((m) => m.id).join(",")}]`,
  );

describe("renglonesDeLaSeccion", () => {
  it("sin familias deja los productos tal cual, en el orden del servidor (no los reordena)", () => {
    expect(leer([p("z", "Zeta", "b"), p("a", "Alfa", "b")])).toEqual(["P:z", "P:a"]);
    expect(renglonesDeLaSeccion([])).toEqual([]);
  });

  it("dos miembros de la misma familia son UN renglón con su id y su nombre", () => {
    const r = renglonesDeLaSeccion([
      p("x", "Coca Zero", "b", G, "Zero", 1),
      p("y", "Coca", "b", G, null, 2),
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ tipo: "FAMILIA", familiaId: "g", nombre: "Gaseosas" });
  });

  it("con UN solo miembro en la sección sale suelto; con dos se agrupan (el borde es 2)", () => {
    expect(leer([p("x", "Coca Zero", "b", G, "Zero")])).toEqual(["P:x"]);
    expect(leer([p("x", "Coca Zero", "b", G, "Zero", 1), p("y", "Coca", "b", G, null, 2)])).toEqual(
      ["F:g[x,y]"],
    );
  });

  it("los miembros salen en el orden de la familia, no alfabético ni el del servidor", () => {
    const lista = [
      p("pomelo", "Aquarius Pomelo", "b", G, "Pomelo", 2),
      p("zero", "Coca Zero", "b", G, "Zero", 1),
      p("tonica", "Tónica", "b", G, null, 3),
    ];
    expect(leer(lista)).toEqual(["F:g[zero,pomelo,tonica]"]);
    expect(leer([...lista].reverse())).toEqual(["F:g[zero,pomelo,tonica]"]);
  });

  it("a igual lugar en la familia, por nombre completo sin tildes ni mayúsculas; sin lugar cuenta como 0", () => {
    expect(
      leer([
        p("b", "Zumo", "b", G, null, 5),
        p("a", "ÁBACO", "b", G, null, 5),
        p("c", "Zeta", "b", G, null, 5),
      ]),
    ).toEqual(["F:g[a,c,b]"]);
    expect(leer([p("u", "Uno", "b", G, null, null), p("d", "Dos", "b", G, null, 1)])).toEqual([
      "F:g[u,d]",
    ]);
    expect(leer([p("d", "Dos", "b", G, null, -1), p("u", "Uno", "b", G, null, null)])).toEqual([
      "F:g[d,u]",
    ]);
  });

  it("dos familias se agrupan cada una por su cuenta y un producto suelto de otra no se mezcla", () => {
    expect(
      leer([
        p("a", "Agua", "b"),
        p("z", "Coca Zero", "b", G, "Zero", 1),
        p("l", "Latte", "b", C),
        p("c", "Coca", "b", G, null, 2),
        p("m", "Moka", "b", C),
      ]),
    ).toEqual(["P:a", "F:c[l,m]", "F:g[z,c]"]);
  });

  it("el renglón de la familia se ordena por el NOMBRE DE LA FAMILIA entre los sueltos (sin tildes ni mayúsculas)", () => {
    expect(
      leer([
        p("s", "Soda", "b"),
        p("z", "Coca Zero", "b", G, "Zero", 1),
        p("a", "agua", "b"),
        p("c", "Coca", "b", G, null, 2),
        p("t", "Té", "b"),
      ]),
    ).toEqual(["P:a", "F:g[z,c]", "P:s", "P:t"]);
    expect(
      leer([
        p("e", "Éclair", "b"),
        p("l", "Latte", "b", C),
        p("m", "Moka", "b", C),
        p("d", "Dulce", "b"),
      ]),
    ).toEqual(["F:c[l,m]", "P:d", "P:e"]);
  });

  it("con el mismo nombre, desempata por id (un producto «Gaseosas» y la familia «Gaseosas»)", () => {
    expect(
      leer([
        p("zzz", "Gaseosas", "b"),
        p("x", "Coca Zero", "b", G, null, 1),
        p("y", "Coca", "b", G, null, 2),
        p("aaa", "gaseosas", "b"),
      ]),
    ).toEqual(["P:aaa", "F:g[x,y]", "P:zzz"]);
  });

  describe("«Mayor precio primero» (0169)", () => {
    const vino = (id: string, importe: string, posicion: number, familia: Familia = V) =>
      p(id, `Vino ${id}`, "b", familia, null, posicion, { precio: { tipo: "BASE", importe } });
    const copaYBotella = (id: string, copa: string, botella: string, posicion: number) =>
      p(id, `Vino ${id}`, "b", V, null, posicion, {
        precio: { tipo: "SEGUN_MEDIDA" },
        variante: {
          grupoId: "g",
          nombre: "Medida",
          esTamano: true,
          opciones: [
            { id: "o1", nombre: "Copa", precio: copa },
            { id: "o2", nombre: "Botella", precio: botella },
          ],
        },
      });

    it("encendido, el desplegable va de mayor a menor precio; apagado, en el orden de la familia", () => {
      const lista = (f: Familia) => [
        vino("a", "9000.00", 1, f),
        vino("b", "15000.00", 2, f),
        vino("c", "12000.00", 3, f),
      ];
      expect(leer(lista(V))).toEqual(["F:v[b,c,a]"]);
      expect(leer(lista(VAPAGADA))).toEqual(["F:v[a,b,c]"]);
    });

    it("con medidas vale la más cara (la botella), un sin precio va al final y a igual precio queda el orden de la familia", () => {
      expect(
        leer([
          copaYBotella("reserva", "1800.00", "9000.00", 1),
          copaYBotella("corte", "1500.00", "12000.00", 2),
          p("abierto", "Vino abierto", "b", V, null, 3, { precio: { tipo: "SIN_PRECIO" } }),
          vino("igual-1", "7000.00", 4),
          vino("igual-2", "7000.00", 5),
        ]),
      ).toEqual(["F:v[corte,reserva,igual-1,igual-2,abierto]"]);
    });

    it("la posición de la familia entre los sueltos no cambia: sigue por el nombre de la familia", () => {
      expect(
        leer([
          vino("a", "100.00", 1),
          vino("b", "200.00", 2),
          p("s", "Agua", "b"),
          p("t", "Zumo", "b"),
        ]),
      ).toEqual(["P:s", "F:v[b,a]", "P:t"]);
    });

    it("no muta lo que recibe", () => {
      const entrada = [vino("a", "100.00", 1), vino("b", "200.00", 2)];
      const copia = JSON.stringify(entrada);
      leer(entrada);
      expect(JSON.stringify(entrada)).toBe(copia);
    });
  });
});

describe("productosVisibles con familias", () => {
  const lista = [
    p("z", "Coca Zero 500", "b", G, "Zero", 1),
    p("c", "Coca 500", "b", G, null, 2),
    p("t", "Tónica", "k", G, "Tónica", 3),
    p("l", "Latte", "k", C, null, 1),
    p("m", "Moka", "k", C, null, 2),
    p("h", "Huérfano", null),
    p("g2", "Gaseosa suelta", null, G, "Suelta", 4),
  ];
  const formas = (g: ReturnType<typeof productosVisibles>) =>
    g.map((x) => [
      x.seccion?.id ?? null,
      x.renglones.map((r) =>
        r.tipo === "PRODUCTO"
          ? `P:${r.producto.id}`
          : `F:${r.familiaId}[${r.miembros.map((m) => m.id).join(",")}]`,
      ),
    ]);

  it("sin búsqueda ni pestaña: un renglón por sección con los miembros que viven ahí; los sin sección al final", () => {
    expect(formas(productosVisibles(lista, secciones, "", null))).toEqual([
      ["b", ["F:g[z,c]"]],
      ["k", ["F:c[l,m]", "P:t"]],
      [null, ["P:h", "P:g2"]],
    ]);
  });

  it("una pestaña deja solo los productos de esa sección (nunca esconde uno de los suyos)", () => {
    const k = productosVisibles(lista, secciones, "", "k");
    expect(k).toHaveLength(1);
    expect(k[0]?.productos.map((x) => x.id)).toEqual(["t", "l", "m"]);
    expect(formas(k)).toEqual([["k", ["F:c[l,m]", "P:t"]]]);
  });

  it("con texto en la búsqueda no se agrupa: cada producto va suelto con su nombre completo", () => {
    for (const texto of ["coca", "zero", "gaseosas", "o"]) {
      const g = productosVisibles(lista, secciones, texto, null);
      expect(
        g.flatMap((x) => x.renglones).every((r) => r.tipo === "PRODUCTO"),
        texto,
      ).toBe(true);
      expect(g.flatMap((x) => x.renglones).length).toBe(g.flatMap((x) => x.productos).length);
    }
  });

  it("una búsqueda en blanco (solo espacios) NO es buscar: se ve todo y agrupado", () => {
    expect(formas(productosVisibles(lista, secciones, "   ", null))).toEqual(
      formas(productosVisibles(lista, secciones, "", null)),
    );
    expect(
      productosVisibles(lista, secciones, "   ", null)[0]?.renglones.map((r) => r.tipo),
    ).toEqual(["FAMILIA"]);
  });

  it("encuentra por nombre completo, por nombre en la familia, por nombre de la familia, por código y por código de barras", () => {
    const ids = (texto: string) =>
      productosVisibles(
        [
          ...lista,
          p("k1", "Con código", "b", null, null, null, { codigo: "A-77" }),
          p("k2", "Con barras", "b", null, null, null, { codigoDeBarras: "7790001" }),
        ],
        secciones,
        texto,
        null,
      )
        .flatMap((x) => x.productos)
        .map((x) => x.id)
        .sort();
    expect(ids("500")).toEqual(["c", "z"]); // nombre completo
    expect(ids("zero")).toEqual(["z"]); // completo y corto a la vez
    expect(ids("tonica")).toEqual(["t"]); // sin tildes: nombre en la familia
    expect(ids("gaseosas")).toEqual(["c", "g2", "t", "z"]); // nombre de la familia
    expect(ids("suelta")).toEqual(["g2"]); // nombre corto que no está en el completo
    expect(ids("a-77")).toEqual(["k1"]); // código
    expect(ids("7790001")).toEqual(["k2"]); // código de barras
    expect(ids("coca zero")).toEqual(["z"]); // cada palabra, en cualquier orden
    expect(ids("zero coca")).toEqual(["z"]);
    expect(ids("nada de nada")).toEqual([]);
  });

  it("los productos sin familia ni nombre corto no inventan texto al buscar (no matchean «null» ni «undefined»)", () => {
    const sin = [p("h", "Huérfano", "b")];
    expect(productosVisibles(sin, secciones, "null", null)).toEqual([]);
    expect(productosVisibles(sin, secciones, "undefined", null)).toEqual([]);
  });

  it("sin familia ni búsqueda, los renglones son los mismos productos de siempre y en el mismo orden", () => {
    const sueltos = [p("b2", "Beta", "b"), p("a1", "Alfa", "b")];
    expect(formas(productosVisibles(sueltos, secciones, "", null))).toEqual([
      ["b", ["P:b2", "P:a1"]],
    ]);
  });
});

describe("precioDeLaFamilia (la tarjeta de la familia cerrada)", () => {
  const con = (importe: string) =>
    p("x", "X", "b", G, null, 1, { precio: { tipo: "BASE", importe } });
  const medida = p("m", "M", "b", G, null, 1, { precio: { tipo: "SEGUN_MEDIDA" } });
  const sin = p("s", "S", "b", G, null, 1, { precio: { tipo: "SIN_PRECIO" } });

  it("con el mismo precio en todos, lo dice (aunque venga escrito con otra cantidad de ceros)", () => {
    expect(precioDeLaFamilia([con("1800.00"), con("1800.00")], textos)).toBe("$ 1.800,00");
    expect(precioDeLaFamilia([con("1800.00"), con("1800.000000"), con("1800")], textos)).toBe(
      "$ 1.800,00",
    );
    expect(precioDeLaFamilia([con("500")], textos)).toBe("$ 500,00");
  });

  const conMedidas = (...precios: string[]) =>
    p("m", "M", "b", G, null, 1, {
      precio: { tipo: "SEGUN_MEDIDA" },
      variante: {
        grupoId: "v",
        nombre: "Tamaño",
        esTamano: true,
        opciones: precios.map((precio, i) => ({ id: String(i), nombre: `M${i}`, precio })),
      },
    });

  it("con precios distintos dice «desde» y el más bajo, venga primero, en el medio o último (ni el primero ni el último por defecto)", () => {
    expect(precioDeLaFamilia([con("1800.00"), con("2000.00")], textos)).toBe("desde $ 1.800,00");
    expect(precioDeLaFamilia([con("2000.00"), con("1800.00"), con("1800.00")], textos)).toBe(
      "desde $ 1.800,00",
    );
    expect(precioDeLaFamilia([con("1800.00"), con("2000.00"), con("1800.00")], textos)).toBe(
      "desde $ 1.800,00",
    );
    expect(precioDeLaFamilia([con("2000.00"), con("1500.50"), con("1800.00")], textos)).toBe(
      "desde $ 1.500,50",
    );
  });

  it("compara como decimal exacto, no por el texto: 900 es menor que 1200 y 0,3 menor que 0,30000001", () => {
    expect(precioDeLaFamilia([con("1200.00"), con("900.00")], textos)).toBe("desde $ 900,00");
    expect(
      precioDeLaFamilia([con("99999999999999999.50"), con("99999999999999999.25")], textos),
    ).toBe("desde $ 99.999.999.999.999.999,25");
  });

  it("el orden de los productos no cambia el resultado", () => {
    const lista = [con("1200.00"), con("900.00"), con("1000.00"), con("900.000000")];
    const esperado = precioDeLaFamilia(lista, textos);
    expect(esperado).toBe("desde $ 900,00");
    expect(precioDeLaFamilia([...lista].reverse(), textos)).toBe(esperado);
    expect(precioDeLaFamilia([lista[2]!, lista[0]!, lista[3]!, lista[1]!], textos)).toBe(esperado);
  });

  it("el cero es un precio real (SUPUESTO (DEC-VEN-112): se revierte filtrando ceros)", () => {
    expect(precioDeLaFamilia([con("0.00"), con("500.00")], textos)).toBe("desde $ 0,00");
  });

  it("un producto con medidas aporta su medida más barata", () => {
    expect(precioDeLaFamilia([conMedidas("1200.00", "900.00"), con("1000.00")], textos)).toBe(
      "desde $ 900,00",
    );
    expect(precioDeLaFamilia([conMedidas("1200.00", "1500.00"), con("1000.00")], textos)).toBe(
      "desde $ 1.000,00",
    );
    expect(precioDeLaFamilia([conMedidas("700.00", "900.00"), conMedidas("800.00")], textos)).toBe(
      "desde $ 700,00",
    );
  });

  it("los productos sin precio (o según medida sin medidas) no aportan; si ninguno tiene precio, no dice nada; sin productos, tampoco", () => {
    expect(precioDeLaFamilia([con("1800.00"), medida], textos)).toBe("desde $ 1.800,00");
    expect(precioDeLaFamilia([medida, con("1800.00")], textos)).toBe("desde $ 1.800,00");
    expect(precioDeLaFamilia([con("1800.00"), sin], textos)).toBe("desde $ 1.800,00");
    expect(precioDeLaFamilia([medida, medida], textos)).toBeNull();
    expect(precioDeLaFamilia([sin, sin], textos)).toBeNull();
    expect(precioDeLaFamilia([medida, sin], textos)).toBeNull();
    expect(precioDeLaFamilia([], textos)).toBeNull();
  });
});

describe("precioDelMiembro (el precio de cada producto dentro del desplegable)", () => {
  it("sin medidas, el precio de la tarjeta de siempre (de lista, según medida o sin precio)", () => {
    expect(precioDelMiembro(p("a", "A", "b"), textos)).toBe("$ 100,00");
    expect(
      precioDelMiembro(
        p("a", "A", "b", null, null, null, { precio: { tipo: "SIN_PRECIO" } }),
        textos,
      ),
    ).toBe(textos.sinPrecio);
  });

  it("con medidas, cada una con su nombre y su precio, en el orden del servidor, separadas por « · »", () => {
    const cafe = p("c", "Cortado", "b", C, null, 1, {
      precio: { tipo: "SEGUN_MEDIDA" },
      variante: {
        grupoId: "v",
        nombre: "Tamaño",
        esTamano: true,
        opciones: [
          { id: "1", nombre: "Chico", precio: "900.00" },
          { id: "2", nombre: "Grande", precio: "1200.000000" },
        ],
      },
    });
    expect(precioDelMiembro(cafe, textos)).toBe("Chico $ 900,00 · Grande $ 1.200,00");
    const una = p("c", "Cortado", "b", C, null, 1, {
      precio: { tipo: "SEGUN_MEDIDA" },
      variante: {
        grupoId: "v",
        nombre: "Tamaño",
        esTamano: true,
        opciones: [{ id: "1", nombre: "Único", precio: "900.00" }],
      },
    });
    expect(precioDelMiembro(una, textos)).toBe("Único $ 900,00");
  });
});
