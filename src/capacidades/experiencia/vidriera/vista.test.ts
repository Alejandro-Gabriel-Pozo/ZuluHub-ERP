import { LARGO_MAXIMO_DEL_NOMBRE_DE_ELECCION } from "../../../primitivas/texto/nombre-de-eleccion";
import { describe, expect, it } from "vitest";
import {
  BARBERIA,
  CAFETERIA,
  VIDRIERAS_DE_EJEMPLO,
  HOSTERIA,
  PANADERIA,
  type VidrieraDeEjemplo,
} from "../../../../test/fixtures/vidrieras";
import type { VidrieraPublicada } from "../../../puertos/vidriera-publica";
import { COLOR_POR_DEFECTO_DE_LA_CARTA } from "./color-de-la-vidriera";
import { resolverProductoPorSegmento } from "./direccion";
import { temaDeLaCarta } from "./tema-de-la-carta";
import {
  LARGO_MAXIMO_DE_LA_GUARNICION,
  armarVistaDeVidriera,
  formatearImporte,
  textoDelPrecioDeLista,
  type VistaDeVidriera,
} from "./vista";

/** Una carta de ejemplo como la devolvería el puerto (el falso hace lo mismo con sus datos). */
function publicada(c: VidrieraDeEjemplo, lugar: string | null = null): VidrieraPublicada {
  return {
    id: c.id,
    codigo: c.codigo,
    nombre: c.nombre,
    rubro: c.rubro,
    lugar,
    mensajeDePortada: null,
    nombreDeDireccion: null,
    perillasDeModelo: [],
    identidad: {
      modelo: "LISTA",
      cara: null,
      colorPropio: null,
      colorDeLaEmpresa: null,
      logo: null,
      portada: null,
    },
    redes: { instagram: null, whatsapp: null, ubicacion: null, facebook: null },
    cuentasDeImagen: [],
    letraBase: "NORMAL",
    secciones: c.secciones,
  };
}

const vista = (c: VidrieraDeEjemplo, ruta = `/${c.codigo}`): VistaDeVidriera =>
  armarVistaDeVidriera(publicada(c), ruta);

const productos = (v: VistaDeVidriera) => v.secciones.flatMap((s) => s.productos);
const producto = (v: VistaDeVidriera, nombre: string) => {
  const p = productos(v).find((x) => x.nombre === nombre);
  if (p === undefined) throw new Error(`falta ${nombre}`);
  return p;
};

describe("formatearImporte (es-AR, D3)", () => {
  const ars = (monto: string) => ({ moneda: "ARS", monto });

  it.each([
    ["0.00", "$ 0"],
    ["5.00", "$ 5"],
    ["99.00", "$ 99"],
    ["100.00", "$ 100"],
    ["999.00", "$ 999"],
    ["1000.00", "$ 1.000"],
    ["2500.00", "$ 2.500"],
    ["12345.00", "$ 12.345"],
    ["123456.00", "$ 123.456"],
    ["1234567.00", "$ 1.234.567"],
    ["24133.34", "$ 24.133,34"],
    ["2500.50", "$ 2.500,50"],
    ["0.05", "$ 0,05"],
    ["10.10", "$ 10,10"],
  ])("%s → %s (centavos solo si no son cero)", (monto, esperado) => {
    expect(formatearImporte(ars(monto))).toBe(esperado);
  });

  it("sin parte decimal también anda", () => {
    expect(formatearImporte(ars("2500"))).toBe("$ 2.500");
  });

  it("otra moneda lleva su código en vez del signo", () => {
    expect(formatearImporte({ moneda: "USD", monto: "10.00" })).toBe("USD 10");
  });
});

describe("armarVistaDeVidriera: la cafetería", () => {
  const v = vista(CAFETERIA);

  it("conserva el nombre, el rubro, el lugar y el orden de las secciones", () => {
    const con = armarVistaDeVidriera(publicada(CAFETERIA, "Av. Belgrano 412"), "/x");
    expect(con.nombre).toBe("La Esquina Café");
    expect(con.rubro).toBe(CAFETERIA.rubro);
    expect(con.lugar).toBe("Av. Belgrano 412");
    expect(v.lugar).toBeNull();
    expect(v.secciones.map((s) => s.nombre)).toEqual(CAFETERIA.secciones.map((s) => s.nombre));
    expect(v.totalDeProductos).toBe(60);
  });

  it("rubro y lugar nulos pasan como nulos (la pantalla no pinta esa línea) y el mensaje de la portada viaja siempre, tal cual", () => {
    const sinNada = armarVistaDeVidriera({ ...publicada(CAFETERIA), rubro: null }, "/x");
    expect(sinNada.rubro).toBeNull();
    expect(sinNada.lugar).toBeNull();
    expect(sinNada.mensajeDePortada).toBeNull();
    const con = armarVistaDeVidriera(
      { ...publicada(CAFETERIA), mensajeDePortada: "Desliza para ver el menú" },
      "/x",
    );
    expect(con.mensajeDePortada).toBe("Desliza para ver el menú");
    expect(con.rubro).toBe(CAFETERIA.rubro);
  });

  it("medidas (regla del dueño, 12/11/2026): el detalle lleva el nombre de cada medida; la línea de lista también lo lleva, con una sola medida y con varias", () => {
    const con = (tamanos: readonly { nombre: string; recargo: string }[]) =>
      armarVistaDeVidriera(
        {
          ...publicada(CAFETERIA),
          secciones: [
            {
              id: "s",
              nombre: "S",
              productos: [
                {
                  id: "p",
                  nombre: "Café",
                  descripcion: null,
                  agotado: false,
                  foto: null,
                  precioBase: "0",
                  tamanos,
                  obligatorios: [],
                  adicionales: [],
                },
              ],
            },
          ],
        },
        "/x",
      ).secciones[0]?.productos[0];
    const una = con([{ nombre: "Grande", recargo: "3000" }]);
    expect(una?.tamanos).toEqual([{ nombre: "Grande", precio: "$ 3.000" }]);
    expect(una?.precioEnLista).toBe("$ 3.000");
    const varias = con([
      { nombre: "Chico", recargo: "2000" },
      { nombre: "Grande", recargo: "3000" },
    ]);
    expect(varias?.tamanos.map((t) => t.nombre)).toEqual(["Chico", "Grande"]);
    expect(varias?.precioEnLista).toBe("desde $ 2.000");
  });

  it("la vista ya no lleva la letra base de la carta (decisión del dueño, 01/12/2026: sin control de letra)", () => {
    expect(Object.keys(armarVistaDeVidriera(publicada(CAFETERIA), "/x"))).not.toContain(
      "letraBase",
    );
  });

  it("sin descripciones cargadas la guía sale vacía y ninguna opción lleva descripción (dueño, 02/12/2026)", () => {
    const vista = armarVistaDeVidriera(publicada(CAFETERIA), "/x");
    expect(vista.guia).toEqual({ grupos: [] });
    const opciones = vista.secciones
      .flatMap((s) => s.productos)
      .flatMap((p) => [...p.obligatorios, ...p.adicionales])
      .flatMap((g) => g.opciones);
    expect(opciones.length).toBeGreaterThan(0);
    for (const o of opciones) expect(o.descripcion).toBeNull();
  });

  it("sin portada ni redes cargadas salen vacías: nulos, nunca un texto inventado", () => {
    const vista = armarVistaDeVidriera(publicada(CAFETERIA), "/x");
    expect(vista.portada).toBeNull();
    expect(vista.redes).toEqual({
      instagram: null,
      whatsapp: null,
      ubicacion: null,
      facebook: null,
    });
  });

  it("la portada sale desde la dirección PROPIA de la carta (`<ruta>/portada/<versión>.webp`, nunca la del proveedor) y las redes con su enlace: WhatsApp arma `https://wa.me/<número>`, las demás como se guardaron", () => {
    const base = publicada(CAFETERIA);
    const vista = armarVistaDeVidriera(
      {
        ...base,
        identidad: {
          ...base.identidad,
          portada: {
            proveedor: "CLOUDINARY",
            cuenta: "demo",
            idPublico: "portadas/cafe",
            version: "1700000001",
            extension: "jpg",
          },
        },
        redes: {
          instagram: "https://www.instagram.com/mi.cafe",
          whatsapp: "542991234567",
          ubicacion: null,
          facebook: "https://www.facebook.com/mi.cafe",
        },
      },
      "/cafe-1",
    );
    expect(vista.portada).toBe("/cafe-1/portada/1700000001.webp");
    expect(JSON.stringify(vista.portada)).not.toContain("cloudinary");
    expect(vista.redes).toEqual({
      instagram: "https://www.instagram.com/mi.cafe",
      whatsapp: "https://wa.me/542991234567",
      ubicacion: null,
      facebook: "https://www.facebook.com/mi.cafe",
    });
  });

  it("las secciones llevan un ancla con el slug del nombre", () => {
    expect(v.secciones.map((s) => s.id)).toEqual([
      "cafes",
      "infusiones",
      "bebidas-frias",
      "desayunos-y-meriendas",
      "salados",
      "pasteleria",
    ]);
  });

  it("con tamaños el precio de la lista es «desde» el menor", () => {
    const p = producto(v, "Capuchino");
    expect(p.precioEnLista).toBe("desde $ 3.300");
    expect(p.tamanos).toEqual([
      { nombre: "Chico", precio: "$ 3.300" },
      { nombre: "Mediano", precio: "$ 3.700" },
      { nombre: "Grande", precio: "$ 4.100" },
    ]);
  });

  it("sin variantes el precio es el de siempre, sin «desde»", () => {
    const p = producto(v, "Alfajor de maicena");
    expect(p.precioEnLista).toBe("$ 1.500");
    expect(p.tamanos).toEqual([]);
    expect(p.guarnicion).toBeNull();
  });

  it("la guarnición sin recargo sale como una línea bajo el nombre", () => {
    const con = productos(v).filter((p) => p.guarnicion !== null);
    expect(con.length).toBeGreaterThanOrEqual(4);
    expect(con.every((p) => p.guarnicion === "Con papas fritas, puré o ensalada")).toBe(true);
  });

  it("los adicionales con recargo salen con «+ $ …» y el que no cobra, solo con el nombre", () => {
    const p = producto(v, "Capuchino");
    expect(p.adicionales).toEqual([
      {
        titulo: "Para sumar",
        opciones: [
          { nombre: "Leche de almendras", recargo: "+ $ 600", descripcion: null },
          { nombre: "Shot extra", recargo: "+ $ 700", descripcion: null },
          { nombre: "Crema", recargo: null, descripcion: null },
        ],
      },
    ]);
  });

  it("marca los agotados y conserva la descripción", () => {
    expect(producto(v, "Café helado").agotado).toBe(true);
    expect(producto(v, "Espresso").agotado).toBe(false);
    expect(producto(v, "Capuchino").descripcion).toBe("Espresso, leche espumada y cacao amargo.");
    expect(producto(v, "Espresso").descripcion).toBeNull();
  });

  it("los enlaces cuelgan de la ruta pública y resuelven al producto de origen", () => {
    const p = producto(v, "Capuchino");
    expect(p.href).toBe(`/ejemplo-cafeteria/${p.segmento}`);
    const todos = CAFETERIA.secciones.flatMap((s) => s.productos);
    const r = resolverProductoPorSegmento(
      CAFETERIA.id,
      todos.map((x) => ({ productoId: x.id, nombre: x.nombre })),
      p.segmento,
    );
    expect(r.ok && todos.find((x) => x.id === r.valor.productoId)?.nombre).toBe("Capuchino");
  });

  it("en el host dedicado la ruta es vacía: el enlace parte de la raíz y la carta es «/»", () => {
    const d = vista(CAFETERIA, "");
    expect(producto(d, "Capuchino").href).toBe(`/${producto(d, "Capuchino").segmento}`);
    expect(d.hrefDeLaVidriera).toBe("/");
    expect(v.hrefDeLaVidriera).toBe("/ejemplo-cafeteria");
  });

  it("cada producto sabe en qué sección está", () => {
    for (const s of v.secciones) for (const p of s.productos) expect(p.seccion).toBe(s.id);
  });

  it("la vista no deja salir ningún id interno ni dinero como número", () => {
    const json = JSON.stringify(v);
    const ids = VIDRIERAS_DE_EJEMPLO.flatMap((c) => [
      c.id,
      ...c.secciones.flatMap((s) => [s.id, ...s.productos.map((p) => p.id)]),
    ]);
    for (const id of ids) expect(json).not.toContain(id);
    expect(json).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-/);
    expect(JSON.parse(json)).toEqual(v);
  });
});

describe("armarVistaDeVidriera: fotos", () => {
  const v = vista(PANADERIA);

  it("solo las fotos visibles salen, con el texto alternativo o «Foto de {nombre}», en la ruta propia de la carta", () => {
    const origen = PANADERIA.secciones.flatMap((s) => s.productos);
    for (const o of origen) {
      const p = producto(v, o.nombre);
      if (o.foto !== null && o.foto.visible) {
        expect(p.foto).toEqual({
          direccion: `/${PANADERIA.codigo}/foto/${p.segmento}/${o.foto.partes.version}.webp`,
          alt: o.foto.alt ?? `Foto de ${o.nombre}`,
          ancho: 480,
          alto: 360,
        });
      } else {
        expect(p.foto, o.nombre).toBeNull();
      }
    }
  });

  it("una foto oculta no deja ni su dirección en la vista", () => {
    const json = JSON.stringify(v);
    for (const o of PANADERIA.secciones.flatMap((s) => s.productos)) {
      if (o.foto !== null && !o.foto.visible) {
        const segmento = producto(v, o.nombre).segmento;
        expect(json).not.toContain(`/foto/${segmento}/`);
      }
    }
  });

  it("hay productos con foto, con foto sin texto alternativo y sin foto", () => {
    const fotos = productos(v).map((p) => p.foto);
    expect(fotos.some((f) => f !== null)).toBe(true);
    expect(fotos.some((f) => f?.alt.startsWith("Foto de "))).toBe(true);
    expect(fotos.some((f) => f === null)).toBe(true);
  });
});

describe("armarVistaDeVidriera: casos de borde", () => {
  const base = publicada(CAFETERIA);
  const uno = CAFETERIA.secciones[0]?.productos[0] as NonNullable<
    (typeof CAFETERIA.secciones)[number]["productos"][number]
  >;

  it("un producto sin precio calculable no se muestra, y la sección que queda vacía tampoco", () => {
    const malo = {
      ...uno,
      id: "00000000-0000-4000-8000-0000000000aa",
      precioBase: "no es un precio",
    };
    const v = armarVistaDeVidriera(
      {
        ...base,
        secciones: [
          { id: "s1", nombre: "Rotos", productos: [malo] },
          { id: "s2", nombre: "Sanos", productos: [malo, uno] },
        ],
      },
      "/x",
    );
    expect(v.secciones.map((s) => s.nombre)).toEqual(["Sanos"]);
    expect(v.secciones[0]?.productos.map((p) => p.nombre)).toEqual([uno.nombre]);
    expect(v.totalDeProductos).toBe(1);
  });

  it("dejar de mostrar un producto no cambia la dirección de los demás", () => {
    const malo = { ...uno, id: "00000000-0000-4000-8000-0000000000aa", precioBase: "x" };
    const sano = { ...uno, id: "00000000-0000-4000-8000-0000000000bb", nombre: "Otro" };
    const con = armarVistaDeVidriera(
      { ...base, secciones: [{ id: "s", nombre: "A", productos: [malo, sano] }] },
      "/x",
    );
    const sin = armarVistaDeVidriera(
      {
        ...base,
        secciones: [{ id: "s", nombre: "A", productos: [{ ...malo, precioBase: "1" }, sano] }],
      },
      "/x",
    );
    expect(con.secciones[0]?.productos[0]?.segmento).toBe(sin.secciones[0]?.productos[1]?.segmento);
  });

  it("una carta sin productos queda sin secciones", () => {
    const v = armarVistaDeVidriera({ ...base, secciones: [] }, "/x");
    expect(v.secciones).toEqual([]);
    expect(v.totalDeProductos).toBe(0);
  });

  it("dos secciones con el mismo nombre no comparten ancla", () => {
    const v = armarVistaDeVidriera(
      {
        ...base,
        secciones: [
          { id: "a", nombre: "Postres", productos: [uno] },
          {
            id: "b",
            nombre: "Postres",
            productos: [{ ...uno, id: "00000000-0000-4000-8000-0000000000cc" }],
          },
          {
            id: "c",
            nombre: "Postres",
            productos: [{ ...uno, id: "00000000-0000-4000-8000-0000000000dd" }],
          },
          {
            id: "d",
            nombre: "Postres 2",
            productos: [{ ...uno, id: "00000000-0000-4000-8000-0000000000ee" }],
          },
        ],
      },
      "/x",
    );
    expect(v.secciones.map((s) => s.id)).toEqual([
      "postres",
      "postres-2",
      "postres-3",
      "postres-2-2",
    ]);
  });

  it("un nombre sin letras ni números usa el ancla por defecto de las direcciones", () => {
    const v = armarVistaDeVidriera(
      { ...base, secciones: [{ id: "a", nombre: "★★★", productos: [uno] }] },
      "/x",
    );
    expect(v.secciones[0]?.id).toBe("producto");
  });
});

describe("guarnición", () => {
  const base = publicada(CAFETERIA);
  const uno = CAFETERIA.secciones[0]?.productos[0] as NonNullable<
    (typeof CAFETERIA.secciones)[number]["productos"][number]
  >;
  const PLANTILLA = "Con {grupo} a elección";
  const conGuarniciones = (
    opciones: { nombre: string; recargo: string }[],
    titulo = "Guarnición",
    plantilla: string | null = PLANTILLA,
  ) =>
    armarVistaDeVidriera(
      {
        ...base,
        secciones: [
          {
            id: "a",
            nombre: "A",
            productos: [{ ...uno, obligatorios: [{ titulo, opciones }] }],
          },
        ],
      },
      "/x",
      false,
      plantilla,
    ).secciones[0]?.productos[0];

  it("una sola opción: «Con puré»", () => {
    expect(conGuarniciones([{ nombre: "Puré", recargo: "0" }])?.guarnicion).toBe("Con puré");
  });

  it("dos opciones: «Con puré o ensalada»", () => {
    expect(
      conGuarniciones([
        { nombre: "Puré", recargo: "0" },
        { nombre: "Ensalada", recargo: "0" },
      ])?.guarnicion,
    ).toBe("Con puré o ensalada");
  });

  it("tres o más: las separa con coma y la última con «o»", () => {
    expect(
      conGuarniciones([
        { nombre: "Papas fritas", recargo: "0" },
        { nombre: "Puré", recargo: "0" },
        { nombre: "Ensalada", recargo: "0" },
        { nombre: "Arroz", recargo: "0" },
      ])?.guarnicion,
    ).toBe("Con papas fritas, puré, ensalada o arroz");
  });

  it("solo baja la inicial de cada opción: el resto del nombre queda como lo escribió el comerciante", () => {
    expect(conGuarniciones([{ nombre: "Papas BRAVAS", recargo: "0" }])?.guarnicion).toBe(
      "Con papas BRAVAS",
    );
  });

  const LARGA = (n = 1) => [
    { nombre: "a".repeat(LARGO_MAXIMO_DE_LA_GUARNICION - "Con ".length + n - 1), recargo: "0" },
  ];

  it(`si la línea pasa de ${LARGO_MAXIMO_DE_LA_GUARNICION} caracteres cae a «Con {grupo} a elección» con el título del grupo`, () => {
    const justo = "a".repeat(LARGO_MAXIMO_DE_LA_GUARNICION - "Con ".length);
    expect(conGuarniciones([{ nombre: justo, recargo: "0" }])?.guarnicion).toBe(`Con ${justo}`);
    expect(conGuarniciones(LARGA(2))?.guarnicion).toBe("Con guarnición a elección");
  });

  it("el grupo da el nombre: «Salsa» dice «Con salsa a elección»; solo baja la inicial", () => {
    expect(conGuarniciones(LARGA(2), "Salsa")?.guarnicion).toBe("Con salsa a elección");
    expect(conGuarniciones(LARGA(2), "Punto DE la carne")?.guarnicion).toBe(
      "Con punto DE la carne a elección",
    );
    expect(conGuarniciones(LARGA(2), "  Acompañamiento  ")?.guarnicion).toBe(
      "Con acompañamiento a elección",
    );
  });

  it("la frase sale de la plantilla del catálogo, no de un texto escrito acá", () => {
    expect(conGuarniciones(LARGA(2), "Salsa", "Elegí {grupo}")?.guarnicion).toBe("Elegí salsa");
    expect(conGuarniciones(LARGA(2), "Salsa", "Con $& {grupo}")?.guarnicion).toBe("Con $& salsa");
  });

  it("un título de exactamente el máximo del dato se usa; uno más largo, vacío o sin plantilla no deja línea", () => {
    const maximo = "S".repeat(LARGO_MAXIMO_DEL_NOMBRE_DE_ELECCION);
    expect(conGuarniciones(LARGA(2), maximo)?.guarnicion).toBe(
      `Con ${"s"}${"S".repeat(79)} a elección`,
    );
    expect(conGuarniciones(LARGA(2), `${maximo}S`)?.guarnicion).toBeNull();
    expect(conGuarniciones(LARGA(2), "")?.guarnicion).toBeNull();
    expect(conGuarniciones(LARGA(2), "   ")?.guarnicion).toBeNull();
    expect(conGuarniciones(LARGA(2), "Salsa", null)?.guarnicion).toBeNull();
  });

  it("la línea de pocas opciones no depende de la plantilla", () => {
    expect(conGuarniciones([{ nombre: "Puré", recargo: "0" }], "Salsa", null)?.guarnicion).toBe(
      "Con puré",
    );
  });

  it("con recargo no es una guarnición de la lista: va en la tarjeta con su «+ $ …»", () => {
    const p = conGuarniciones([
      { nombre: "Puré", recargo: "0" },
      { nombre: "Papas con cheddar", recargo: "800" },
    ]);
    expect(p?.guarnicion).toBeNull();
    expect(p?.obligatorios[0]?.opciones[1]).toEqual({
      nombre: "Papas con cheddar",
      recargo: "+ $ 800",
      descripcion: null,
    });
  });

  it("la primera guarnición sin recargo se usa aunque haya otro grupo obligatorio antes", () => {
    const v = armarVistaDeVidriera(
      {
        ...base,
        secciones: [
          {
            id: "a",
            nombre: "A",
            productos: [
              {
                ...uno,
                obligatorios: [
                  { titulo: "Punto", opciones: [{ nombre: "Jugoso", recargo: "100" }] },
                  { titulo: "Guarnición", opciones: [{ nombre: "Puré", recargo: "0" }] },
                ],
              },
            ],
          },
        ],
      },
      "/x",
    );
    expect(v.secciones[0]?.productos[0]?.guarnicion).toBe("Con puré");
  });
});

describe("las otras cartas de ejemplo", () => {
  it("la hostería muestra la botella con redondeo a centavos, con coma", () => {
    const v = vista(HOSTERIA);
    const malbec = producto(v, "Malbec reserva");
    expect(malbec.tamanos.map((t) => t.precio)).toEqual(["$ 6.800", "$ 24.133,34"]);
    expect(malbec.precioEnLista).toBe("desde $ 6.800");
  });

  it("la barbería arma todos sus servicios", () => {
    const v = vista(BARBERIA);
    expect(v.totalDeProductos).toBe(BARBERIA.secciones.reduce((n, s) => n + s.productos.length, 0));
  });

  it("ninguna carta de ejemplo pierde productos y todas arman direcciones distintas", () => {
    for (const c of VIDRIERAS_DE_EJEMPLO) {
      const v = vista(c);
      expect(v.totalDeProductos, c.codigo).toBe(
        c.secciones.reduce((n, s) => n + s.productos.length, 0),
      );
      const hrefs = productos(v).map((p) => p.href);
      expect(new Set(hrefs).size, c.codigo).toBe(hrefs.length);
    }
  });
});

describe("armarVistaDeVidriera: identidad (V1b)", () => {
  const con = (
    identidad: Partial<VidrieraPublicada["identidad"]>,
    nombre = "La Esquina Café",
  ): VistaDeVidriera["identidad"] =>
    armarVistaDeVidriera(
      {
        ...publicada(CAFETERIA),
        nombre,
        identidad: { ...publicada(CAFETERIA).identidad, ...identidad },
      },
      "/x",
    ).identidad;
  const tema = (cara: "DIA" | "BOLICHE" | "NOCHE", color: string) => {
    const r = temaDeLaCarta(cara, color);
    if (!r.ok) throw new Error("color válido esperado");
    return r.valor;
  };

  it("sin nada elegido: la cara de siempre y NINGÚN tema (la carta se ve como siempre)", () => {
    expect(con({})).toEqual({ cara: "DIA", tema: null, inicial: "L", logo: null });
  });

  it("cara y color propio: el tema de esa cara con ese color", () => {
    expect(con({ cara: "NOCHE", colorPropio: "#1f4e79" })).toEqual({
      cara: "NOCHE",
      tema: tema("NOCHE", "#1f4e79"),
      inicial: "L",
      logo: null,
    });
  });

  it("solo el color: rige DIA con ese color; solo la cara: rige el color por defecto (el azul de la maqueta)", () => {
    expect(con({ colorPropio: "#17562f" })).toMatchObject({
      cara: "DIA",
      tema: tema("DIA", "#17562f"),
    });
    expect(con({ cara: "BOLICHE" })).toMatchObject({
      cara: "BOLICHE",
      tema: tema("BOLICHE", COLOR_POR_DEFECTO_DE_LA_CARTA),
    });
    expect(COLOR_POR_DEFECTO_DE_LA_CARTA).toBe("#1f4e79");
  });

  it("el color propio gana sobre el de la empresa; sin propio rige el de la empresa", () => {
    expect(con({ cara: "DIA", colorPropio: "#17562f", colorDeLaEmpresa: "#7a1f2b" }).tema).toEqual(
      tema("DIA", "#17562f"),
    );
    expect(con({ cara: "DIA", colorDeLaEmpresa: "#7a1f2b" }).tema).toEqual(tema("DIA", "#7a1f2b"));
    expect(con({ colorDeLaEmpresa: "#7a1f2b" })).toMatchObject({
      cara: "DIA",
      tema: tema("DIA", "#7a1f2b"),
    });
  });

  it("el logo es una dirección PROPIA de la carta, con su versión: nunca la del proveedor", () => {
    const partes = {
      proveedor: "CLOUDINARY",
      cuenta: "demo",
      idPublico: "logos/cafe",
      version: "1700000000",
      extension: "png",
    } as const;
    expect(con({ logo: partes }).logo).toBe("/x/logo/1700000000.webp");
    expect(con({ logo: null }).logo).toBeNull();
    // Solo el logo no elige cara ni color: la carta no tiene tema, pero sí placa con su logo.
    expect(con({ logo: partes })).toMatchObject({ cara: "DIA", tema: null });
    expect(
      armarVistaDeVidriera(
        { ...publicada(CAFETERIA), identidad: { ...publicada(CAFETERIA).identidad, logo: partes } },
        "",
      ).identidad.logo,
    ).toBe("/logo/1700000000.webp");
  });

  it("un color que no es `#rrggbb` (no debería llegar de la base) deja la carta sin tema, sin romper", () => {
    expect(con({ cara: "NOCHE", colorPropio: "rojo" })).toEqual({
      cara: "NOCHE",
      tema: null,
      inicial: "L",
      logo: null,
    });
  });

  it("la inicial es la primera letra del nombre, sin espacios y en mayúscula; un emoji o una letra con tilde cuentan como una", () => {
    expect(con({}, "  ana ").inicial).toBe("A");
    expect(con({}, "ñandú").inicial).toBe("Ñ");
    expect(con({}, "😀 Fiesta").inicial).toBe("😀");
    expect(con({}, "").inicial).toBe("");
    expect(con({}, "   ").inicial).toBe("");
  });
});

describe("armarVistaDeVidriera: el modelo efectivo (L1 del Libro)", () => {
  const con = (
    modelo: "LISTA" | "CUADRICULA" | "LIBRO",
    perillasDeModelo: readonly string[],
    ahorroDeDatos?: boolean,
  ) =>
    armarVistaDeVidriera(
      {
        ...publicada(CAFETERIA),
        identidad: { ...publicada(CAFETERIA).identidad, modelo },
        perillasDeModelo,
      },
      "/c",
      ahorroDeDatos,
    ).modelo;

  it("Lista se dibuja como Lista, con o sin perillas, y por omisión el pedido no ahorra datos", () => {
    expect(con("LISTA", [])).toBe("LISTA");
    expect(con("LISTA", ["vidriera_modelo_libro"])).toBe("LISTA");
  });

  it("Libro solo se dibuja con su perilla encendida; apagada, Lista", () => {
    expect(con("LIBRO", ["vidriera_modelo_libro"])).toBe("LIBRO");
    expect(con("LIBRO", [])).toBe("LISTA");
    expect(con("LIBRO", ["vidriera_modelo_cuadricula"])).toBe("LISTA");
  });

  it("con `Save-Data: on` se dibuja Lista aunque la perilla esté encendida; sin él, Libro", () => {
    expect(con("LIBRO", ["vidriera_modelo_libro"], true)).toBe("LISTA");
    expect(con("LIBRO", ["vidriera_modelo_libro"], false)).toBe("LIBRO");
  });

  it("Cuadrícula sin ninguna foto visible cae a Lista aunque su perilla esté encendida", () => {
    expect(con("CUADRICULA", ["vidriera_modelo_cuadricula"])).toBe("LISTA");
  });

  it("Cuadrícula con una foto VISIBLE se dibuja Cuadrícula; con la foto oculta, Lista", () => {
    const base = publicada(CAFETERIA);
    const conFoto = (visible: boolean) => {
      const [primera, ...resto] = base.secciones;
      const [uno, ...otros] = primera!.productos;
      const foto = {
        partes: {
          proveedor: "CLOUDINARY",
          cuenta: "demo",
          idPublico: "fotos/cafe",
          version: "1700000000",
          extension: "jpg",
        },
        alt: null,
        visible,
      } as const;
      return armarVistaDeVidriera(
        {
          ...base,
          identidad: { ...base.identidad, modelo: "CUADRICULA" },
          perillasDeModelo: ["vidriera_modelo_cuadricula"],
          cuentasDeImagen: ["demo"],
          secciones: [{ ...primera!, productos: [{ ...uno!, foto }, ...otros] }, ...resto],
        },
        "/c",
      ).modelo;
    };
    expect(conFoto(true)).toBe("CUADRICULA");
    expect(conFoto(false)).toBe("LISTA");
  });
});

describe("la descripción de la opción y la guía llegan de la lectura", () => {
  const base = publicada(CAFETERIA);
  const uno = base.secciones[0]!.productos[0]!;
  const armar = (
    opciones: { nombre: string; recargo: string; descripcion?: string }[],
    enGuia = false,
  ) =>
    armarVistaDeVidriera(
      {
        ...base,
        secciones: [
          {
            id: "a",
            nombre: "A",
            productos: [
              {
                ...uno,
                obligatorios: [{ titulo: "Salsas", ...(enGuia ? { enGuia } : {}), opciones }],
                adicionales: [],
              },
            ],
          },
        ],
      },
      "/x",
    );

  it("la descripción de la opción sale en la vista; sin ficha, null", () => {
    const v = armar([
      { nombre: "Rosa", recargo: "0", descripcion: "Tomate y crema" },
      { nombre: "Fileto", recargo: "0" },
    ]);
    expect(v.secciones[0]?.productos[0]?.obligatorios[0]?.opciones).toEqual([
      { nombre: "Rosa", recargo: null, descripcion: "Tomate y crema" },
      { nombre: "Fileto", recargo: null, descripcion: null },
    ]);
  });

  it("la guía sale armada de los grupos marcados con opciones con descripción; sin marca o sin descripción, vacía", () => {
    const rosa = { nombre: "Rosa", recargo: "0", descripcion: "Tomate y crema" };
    expect(armar([rosa], true).guia).toEqual({
      grupos: [{ titulo: "Salsas", opciones: [{ nombre: "Rosa", descripcion: "Tomate y crema" }] }],
    });
    expect(armar([rosa]).guia).toEqual({ grupos: [] });
    expect(armar([{ nombre: "Rosa", recargo: "0" }], true).guia).toEqual({ grupos: [] });
  });
});

describe("las familias de una sección llegan a la vista (la forma ya viene decidida por el servidor)", () => {
  const base = publicada(CAFETERIA);
  const molde = base.secciones[0]!.productos[0]!;
  const producto = (
    id: string,
    nombre: string,
    precioBase: string,
    medidas: { nombre: string; recargo: string }[] = [],
  ) => ({ ...molde, id, nombre, precioBase, tamanos: medidas, obligatorios: [], adicionales: [] });
  type Familia = NonNullable<VidrieraPublicada["secciones"][number]["familias"]>[number];
  const armar = (productos: ReturnType<typeof producto>[], familias?: Familia[]) =>
    armarVistaDeVidriera(
      {
        ...base,
        secciones: [
          {
            id: "s",
            nombre: "Bebidas",
            productos,
            ...(familias === undefined ? {} : { familias }),
          },
        ],
      },
      "/x",
    ).secciones[0]!;
  const familia = (
    nombre: string,
    miembros: { id: string; corto: string | null }[],
    forma: Familia["forma"],
  ): Familia => ({
    id: `f-${nombre}`,
    nombre,
    productos: miembros.map((m) => ({ productoId: m.id, nombreEnLaFamilia: m.corto })),
    forma,
  });
  const MEDIDAS = [
    { nombre: "Chico", recargo: "0" },
    { nombre: "Mediano", recargo: "300" },
    { nombre: "Grande", recargo: "600" },
  ];
  const gaseosas = [
    producto("g1", "Coca-Cola Zero 500 cc", "2200.00"),
    producto("g2", "Aquarius Pomelo 500 cc", "2200"),
    producto("g3", "Sprite 500 cc", "2400"),
  ];
  const miembrosG = [
    { id: "g1", corto: "Zero" },
    { id: "g2", corto: "Pomelo" },
    { id: "g3", corto: null },
  ];

  it("sin familias la sección sale sin la clave (carta idéntica a la de antes)", () => {
    expect(Object.keys(armar(gaseosas)).sort()).toEqual(["id", "nombre", "productos"]);
  });

  it("LINEA: el precio sale de un producto que va en la línea y los «aparte» llevan su producto y su precio", () => {
    const seccion = armar(gaseosas, [
      familia("Gaseosas", miembrosG, { tipo: "LINEA", aparte: ["g3"] }),
    ]);
    expect(seccion.productos).toHaveLength(3);
    const f = seccion.familias![0]!;
    expect(f.nombre).toBe("Gaseosas");
    expect(Object.keys(f)).toEqual(["nombre", "productos", "forma"]);
    expect(f.productos.map((m) => [m.producto.nombre, m.nombreEnLaFamilia])).toEqual([
      ["Coca-Cola Zero 500 cc", "Zero"],
      ["Aquarius Pomelo 500 cc", "Pomelo"],
      ["Sprite 500 cc", null],
    ]);
    expect(f.productos[0]?.producto).toBe(seccion.productos[0]);
    expect(f.forma).toEqual({
      tipo: "LINEA",
      precio: "$ 2.200",
      aparte: [{ producto: seccion.productos[2], nombreEnLaFamilia: null }],
    });
  });

  it("LINEA: si el primero va aparte, el precio es el del primero que va en la línea", () => {
    const seccion = armar(gaseosas, [
      familia("Gaseosas", miembrosG, { tipo: "LINEA", aparte: ["g1"] }),
    ]);
    expect(seccion.familias![0]!.forma).toMatchObject({ tipo: "LINEA", precio: "$ 2.200" });
    const otra = armar(
      [gaseosas[2]!, gaseosas[0]!],
      [
        familia(
          "G",
          [
            { id: "g3", corto: null },
            { id: "g1", corto: null },
          ],
          { tipo: "LINEA", aparte: ["g3"] },
        ),
      ],
    );
    expect(otra.familias![0]!.forma).toMatchObject({ precio: "$ 2.200" });
  });

  it("TABLA: una columna por medida con el precio de cada una; la medida que un producto no ofrece queda en null; se busca sin distinguir mayúsculas", () => {
    const cafes = [
      producto("c1", "Espresso", "2000", MEDIDAS),
      producto("c2", "Latte", "2000", [MEDIDAS[0]!, { nombre: "GRANDE", recargo: "600" }]),
      producto("c3", "Lágrima", "2200", MEDIDAS),
    ];
    const seccion = armar(cafes, [
      familia(
        "Café",
        [
          { id: "c1", corto: "Espresso" },
          { id: "c2", corto: null },
          { id: "c3", corto: "Lágrima" },
        ],
        { tipo: "TABLA", medidas: ["Chico", "Mediano", "Grande"] },
      ),
    ]);
    expect(seccion.familias![0]!.forma).toEqual({
      tipo: "TABLA",
      medidas: ["Chico", "Mediano", "Grande"],
      celdas: [
        ["$ 2.000", "$ 2.300", "$ 2.600"],
        ["$ 2.000", null, "$ 2.600"],
        ["$ 2.200", "$ 2.500", "$ 2.800"],
      ],
    });
  });

  it("LISTA y EN_FILA pasan tal cual, con todos los productos", () => {
    for (const forma of [{ tipo: "LISTA" }, { tipo: "EN_FILA" }] as const) {
      const f = armar(gaseosas, [familia("Gaseosas", miembrosG, forma)]).familias![0]!;
      expect(f.forma).toEqual(forma);
      expect(f.productos).toHaveLength(3);
    }
  });

  it("un miembro sin precio calculable queda fuera; con menos de dos no se agrupa", () => {
    const roto = producto("g3", "Sprite 500 cc", "esto no es un precio");
    const dos = armar(
      [gaseosas[0]!, gaseosas[1]!, roto],
      [familia("Gaseosas", miembrosG, { tipo: "EN_FILA" })],
    );
    expect(dos.familias?.[0]?.productos).toHaveLength(2);
    const uno = armar([gaseosas[0]!, roto], [familia("Gaseosas", miembrosG, { tipo: "EN_FILA" })]);
    expect(uno.familias).toBeUndefined();
  });

  it("un miembro que no está en la sección no cuenta: queda uno y la familia no se agrupa", () => {
    const seccion = armar(
      [gaseosas[0]!],
      [
        familia(
          "G",
          [
            { id: "g1", corto: "Zero" },
            { id: "otro", corto: "X" },
          ],
          { tipo: "EN_FILA" },
        ),
      ],
    );
    expect(seccion.familias).toBeUndefined();
  });

  it("un producto en dos familias entra en la primera y no se repite", () => {
    const seccion = armar(gaseosas, [
      familia(
        "Primera",
        [
          { id: "g1", corto: "Zero" },
          { id: "g2", corto: "Pomelo" },
        ],
        { tipo: "EN_FILA" },
      ),
      familia(
        "Segunda",
        [
          { id: "g2", corto: "Pomelo" },
          { id: "g3", corto: "Sprite" },
        ],
        { tipo: "EN_FILA" },
      ),
    ]);
    expect(seccion.familias?.map((f) => f.nombre)).toEqual(["Primera"]);
  });
});

describe("textoDelPrecioDeLista: el precio que dice la carta, sin el nombre de la medida (DEC-CAT-036)", () => {
  const precio = (monto: string, moneda = "ARS") => ({ moneda, monto });

  it("un solo precio posible: sin «desde»", () => {
    expect(textoDelPrecioDeLista({ desde: false, precioDeLista: precio("3300.00") })).toBe(
      "$ 3.300",
    );
  });

  it("más de un precio posible: «desde» y el mínimo exacto, con centavos solo si no son cero", () => {
    expect(textoDelPrecioDeLista({ desde: true, precioDeLista: precio("2000.00") })).toBe(
      "desde $ 2.000",
    );
    expect(textoDelPrecioDeLista({ desde: true, precioDeLista: precio("2500.50") })).toBe(
      "desde $ 2.500,50",
    );
  });

  it("nunca lleva el nombre de una medida y la moneda sale explícita si no es pesos", () => {
    const texto = textoDelPrecioDeLista({ desde: true, precioDeLista: precio("10.00", "USD") });
    expect(texto).toBe("desde USD 10");
    expect(texto).not.toMatch(/Chico|Mediano|Grande/);
  });
});
