import { deLaMarca, deLaEmpresa } from "../../../../test/utilidades/alcance-del-host";
import { describe, expect, it } from "vitest";
import { empresaId, sucursalId, tenantId } from "../../../primitivas/identificadores/marca";
import { formaDeFamilia } from "./forma-de-familia";
import {
  armarVidrieraPublicada,
  listaDePreciosParaLaCarta,
  type CartaLeida,
  type FamiliaLeida,
  type GrupoLeido,
  type PrecioLeido,
  type ProductoLeido,
} from "./carta-publicada";

/**
 * La carta que ve el comensal, con los valores del ensayo de la carta real (§8.1 y §8.2): lo que sale, a qué precio, en qué orden y por qué lo que no sale no sale.
 * Pura: sin base. La base real la ejerce `test/integracion/carta-publica-lectura.test.ts` con el rol público verdadero.
 */
const S1 = sucursalId("00000000-0000-4000-8000-0000000000a1");
const S2 = sucursalId("00000000-0000-4000-8000-0000000000a2");
const MARCA = "00000000-0000-4000-8000-0000000000b1";
const empresa = (precio: string | null): PrecioLeido => ({ precio, sucursalId: null });
const sucursal = (precio: string | null, s = S1): PrecioLeido => ({ precio, sucursalId: s });

const producto = (
  id: string,
  nombre: string,
  seccionId: string,
  extra: Partial<ProductoLeido> = {},
): ProductoLeido => ({
  id,
  nombre,
  descripcion: null,
  seccionId,
  activo: true,
  precioBase: empresa("1000"),
  grupos: [],
  foto: null,
  fotoVisible: true,
  ...extra,
});

const GUARNICION: GrupoLeido = {
  titulo: "Guarnición",
  clase: "INCLUIDA",
  esObligatorio: true,
  opciones: ["Puré", "Ensalada", "Papas fritas"].map((nombre) => ({
    nombre,
    recargoDeLaVersion: "0",
    precio: null,
  })),
};
const EXTRAS: GrupoLeido = {
  titulo: "Extras",
  clase: "ADICIONAL",
  esObligatorio: false,
  opciones: [{ nombre: "Huevo frito", recargoDeLaVersion: "400", precio: null }],
};
const TAMANO: GrupoLeido = {
  titulo: "Tamaño",
  clase: "VARIANTE",
  esObligatorio: true,
  opciones: [
    { nombre: "Chico", recargoDeLaVersion: "0", precio: empresa("2000") },
    { nombre: "Mediano", recargoDeLaVersion: "0", precio: empresa("2500") },
    { nombre: "Grande", recargoDeLaVersion: "0", precio: empresa("3000") },
  ],
};

/** El ensayo de §8.1: secciones Entradas, Platos, Postres, Cafetería y los productos con su precio. */
function ensayo(cambios: Partial<CartaLeida> = {}): CartaLeida {
  return {
    carta: {
      id: "00000000-0000-4000-8000-0000000000c1",
      codigo: "Ab3dEf6hIj9lMn2pQr5tUv",
      nombre: "Parador El Ensayo",
      rubro: null,
      lugar: null,
      mensajeDePortada: null,
      estado: "EN_LINEA",
      sucursalId: S1,
      modelo: "LISTA",
      cara: null,
      colorPropio: null,
      logo: null,
      portada: null,
      redes: { instagram: null, whatsapp: null, ubicacion: null, facebook: null },
    },
    colorDeLaEmpresa: null,
    cuentasDeImagen: [],
    sucursalActiva: true,
    empresaId: empresaId("00000000-0000-4000-8000-0000000000e1"),
    tenantId: tenantId("00000000-0000-4000-8000-0000000000f1"),
    marcaId: MARCA,
    estadoDeLaEmpresa: "ACTIVE",
    estadoDelTenant: "ACTIVE",
    secciones: [
      { id: "entradas", nombre: "Entradas", activa: true },
      { id: "platos", nombre: "Platos", activa: true },
      { id: "postres", nombre: "Postres", activa: true },
      { id: "cafeteria", nombre: "Cafetería", activa: true },
      { id: "meriendas", nombre: "Meriendas", activa: false },
    ],
    productos: [
      producto("p-cafe", "Café", "cafeteria", { precioBase: null, grupos: [TAMANO] }),
      producto("p-empanada", "Empanada de carne", "entradas", {
        precioBase: empresa("1500"),
        descripcion: "Frita o al horno",
      }),
      producto("p-flan", "Flan", "postres", { precioBase: empresa("4200.50") }),
      producto("p-helado", "Helado", "postres", { precioBase: null }),
      producto("p-milanesa", "Milanesa napolitana", "platos", {
        precioBase: empresa("9500"),
        grupos: [GUARNICION, EXTRAS],
      }),
      producto("p-budin", "Budín", "meriendas", { precioBase: empresa("2800") }),
      producto("p-sopa", "Sopa del día", "sin-seccion", { precioBase: empresa("3000") }),
      producto("p-tarta", "Tarta de ricota", "postres", {
        precioBase: empresa("3800"),
        activo: false,
      }),
    ],
    disponibilidad: [],
    ...cambios,
  };
}

const nombres = (v: ReturnType<typeof armarVidrieraPublicada>) =>
  v?.secciones.map((s) => [s.nombre, s.productos.map((p) => p.nombre)]);

describe("L-1: lo que sale y en qué orden", () => {
  it("las secciones activas en su orden, con sus productos; sin precio, sin sección, desactivados o en sección apagada no salen", () => {
    const v = armarVidrieraPublicada(ensayo(), deLaMarca(MARCA));
    expect(nombres(v)).toEqual([
      ["Entradas", ["Empanada de carne"]],
      ["Platos", ["Milanesa napolitana"]],
      ["Postres", ["Flan"]],
      ["Cafetería", ["Café"]],
    ]);
  });

  it("los datos de la carta pasan tal cual; el rubro y el lugar nulos pasan nulos; el mensaje de portada viaja; la letra es la normal; sin agotado ni foto", () => {
    const v = armarVidrieraPublicada(
      ensayo({
        carta: {
          ...ensayo().carta,
          rubro: "Parrilla",
          lugar: "Huinganco",
          mensajeDePortada: "Desliza para ver el menú",
        },
      }),
      deLaMarca(MARCA),
    );
    expect(v).toMatchObject({
      id: "00000000-0000-4000-8000-0000000000c1",
      codigo: "Ab3dEf6hIj9lMn2pQr5tUv",
      nombre: "Parador El Ensayo",
      rubro: "Parrilla",
      lugar: "Huinganco",
      mensajeDePortada: "Desliza para ver el menú",
      letraBase: "NORMAL",
    });
    const sinNada = armarVidrieraPublicada(ensayo(), deLaMarca(MARCA));
    expect([sinNada?.rubro, sinNada?.lugar, sinNada?.mensajeDePortada]).toEqual([null, null, null]);
    for (const p of sinNada?.secciones.flatMap((s) => s.productos) ?? []) {
      expect([p.agotado, p.foto]).toEqual([false, null]);
    }
  });

  it("la identidad de la carta lleva sus cinco datos tal cual, cada uno en su lugar (lo ELEGIDO, sin ajustar), y sin elegir sale con los vacíos", () => {
    const logo = {
      proveedor: "CLOUDINARY",
      cuenta: "mi-cafe",
      idPublico: "carta/logo",
      version: "1712345678",
      extension: "png",
    } as const;
    const v = armarVidrieraPublicada(
      ensayo({
        carta: {
          ...ensayo().carta,
          modelo: "LIBRO",
          cara: "NOCHE",
          colorPropio: "#112233",
          logo,
        },
        colorDeLaEmpresa: "#445566",
        cuentasDeImagen: ["mi-cafe"],
      }),
      deLaMarca(MARCA),
    );
    expect(v?.identidad).toEqual({
      modelo: "LIBRO",
      cara: "NOCHE",
      colorPropio: "#112233",
      colorDeLaEmpresa: "#445566",
      logo,
      portada: null,
    });
    expect(armarVidrieraPublicada(ensayo(), deLaMarca(MARCA))?.identidad).toEqual({
      modelo: "LISTA",
      cara: null,
      colorPropio: null,
      colorDeLaEmpresa: null,
      logo: null,
      portada: null,
    });
  });

  it("la portada y las redes (DEC-CAT-018 y 019) salen tal cual; una portada de una cuenta que la empresa NO declaró (o retiró) no se muestra, como el logo", () => {
    const portada = {
      proveedor: "CLOUDINARY",
      cuenta: "mi-cafe",
      idPublico: "carta/portada",
      version: "1712345679",
      extension: "jpg",
    } as const;
    const redes = {
      instagram: "https://www.instagram.com/mi.cafe",
      whatsapp: "542991234567",
      ubicacion: null,
      facebook: null,
    };
    const con = (cuentas: readonly string[]) =>
      armarVidrieraPublicada(
        ensayo({ carta: { ...ensayo().carta, portada, redes }, cuentasDeImagen: cuentas }),
        deLaMarca(MARCA),
      );
    expect(con(["mi-cafe"])?.identidad.portada).toEqual(portada);
    expect(con(["mi-cafe"])?.redes).toEqual(redes);
    // Cuenta no declarada o retirada: sin portada (ni se muestra ni se trae); las redes no dependen de la cuenta.
    expect(con([])?.identidad.portada).toBeNull();
    expect(con(["otra-cuenta"])?.identidad.portada).toBeNull();
    expect(con([])?.redes).toEqual(redes);
    // Sin nada cargado: sin portada y sin redes.
    expect(armarVidrieraPublicada(ensayo(), deLaMarca(MARCA))?.redes).toEqual({
      instagram: null,
      whatsapp: null,
      ubicacion: null,
      facebook: null,
    });
  });

  it("un logo de una cuenta que la empresa NO declaró (o retiró) no se muestra: la carta sale sin logo y lleva las cuentas declaradas para validar al traer", () => {
    const logo = {
      proveedor: "CLOUDINARY",
      cuenta: "ajena",
      idPublico: "carta/logo",
      version: "1712345678",
      extension: "png",
    } as const;
    for (const cuentasDeImagen of [[], ["mi-cafe"], ["otra", "ajena-2"]]) {
      const v = armarVidrieraPublicada(
        ensayo({ carta: { ...ensayo().carta, logo }, cuentasDeImagen }),
        deLaMarca(MARCA),
      );
      expect(v?.identidad.logo, cuentasDeImagen.join(",")).toBeNull();
      expect(v?.cuentasDeImagen).toEqual(cuentasDeImagen);
    }
    const declarada = armarVidrieraPublicada(
      ensayo({ carta: { ...ensayo().carta, logo }, cuentasDeImagen: ["ajena"] }),
      deLaMarca(MARCA),
    );
    expect(declarada?.identidad.logo).toEqual(logo);
  });

  it("el orden de la entrada se respeta: dos productos de una sección salen como llegaron (la base los ordena por nombre y id)", () => {
    const v = armarVidrieraPublicada(
      ensayo({
        productos: [
          producto("a", "Flan", "postres"),
          producto("b", "Helado", "postres"),
          producto("c", "Alfajor", "postres"),
        ],
      }),
      deLaMarca(MARCA),
    );
    expect(v?.secciones[0]?.productos.map((p) => p.nombre)).toEqual(["Flan", "Helado", "Alfajor"]);
  });

  it("L-6: la descripción viaja y la ausencia es nula", () => {
    const v = armarVidrieraPublicada(ensayo(), deLaMarca(MARCA));
    const todos = v?.secciones.flatMap((s) => s.productos) ?? [];
    expect(todos.find((p) => p.nombre === "Empanada de carne")?.descripcion).toBe(
      "Frita o al horno",
    );
    expect(todos.find((p) => p.nombre === "Flan")?.descripcion).toBeNull();
  });
});

describe("foto por plato (DEC-CAT-044): la misma regla de defensa en profundidad que el logo y la portada", () => {
  const foto = {
    proveedor: "CLOUDINARY",
    cuenta: "mi-cafe",
    idPublico: "carta/plato",
    version: "1712345680",
    extension: "jpg",
  } as const;
  const conFoto = (fotoVisible: boolean, cuentasDeImagen: readonly string[]) =>
    armarVidrieraPublicada(
      ensayo({
        productos: [producto("p-flan", "Flan", "postres", { foto, fotoVisible })],
        cuentasDeImagen,
      }),
      deLaMarca(MARCA),
    )?.secciones[0]?.productos[0]?.foto;

  it("con la cuenta declarada y visible, sale con sus partes, sin alt y visible", () => {
    expect(conFoto(true, ["mi-cafe"])).toEqual({ partes: foto, alt: null, visible: true });
  });

  it("fotoVisible en falso sale igual pero visible en falso: el comensal no la ve, aparte de «Ocultar» del producto", () => {
    expect(conFoto(false, ["mi-cafe"])).toEqual({ partes: foto, alt: null, visible: false });
  });

  it("de una cuenta que la empresa NO declaró (o retiró) no se muestra, aunque fotoVisible sea true", () => {
    for (const cuentasDeImagen of [[], ["otra-cuenta"], ["otra", "ajena-2"]]) {
      expect(conFoto(true, cuentasDeImagen), cuentasDeImagen.join(",")).toBeNull();
    }
  });

  it("sin foto cargada sale null, visible o no (fila de solo texto, como hoy)", () => {
    expect(
      armarVidrieraPublicada(
        ensayo({
          productos: [producto("p-flan", "Flan", "postres", { foto: null, fotoVisible: false })],
        }),
        deLaMarca(MARCA),
      )?.secciones[0]?.productos[0]?.foto,
    ).toBeNull();
  });
});

describe("L-2 y L-3: precios, tamaños, guarnición y extras", () => {
  const delProducto = (nombre: string, cambios: Partial<CartaLeida> = {}) =>
    armarVidrieraPublicada(ensayo(cambios), deLaMarca(MARCA))
      ?.secciones.flatMap((s) => s.productos)
      .find((p) => p.nombre === nombre);

  it("un producto sin tamaños sale con su precio base en texto exacto", () => {
    expect(delProducto("Flan")).toMatchObject({
      precioBase: "4200.50",
      tamanos: [],
      obligatorios: [],
      adicionales: [],
    });
  });

  it("con tamaños: precio base «0» y el precio FINAL de cada tamaño como recargo, en el orden del comerciante", () => {
    // El grupo de tamaño NO se repite entre los obligatorios ni los adicionales: ya está en `tamanos`.
    expect(delProducto("Café")).toMatchObject({
      obligatorios: [],
      adicionales: [],
      precioBase: "0",
      tamanos: [
        { nombre: "Chico", recargo: "2000" },
        { nombre: "Mediano", recargo: "2500" },
        { nombre: "Grande", recargo: "3000" },
      ],
    });
  });

  it("L-3: el Grande con precio propio de la sucursal (la fila que resolvió `precio_vigente`) sale a ese precio; los otros tamaños no cambian", () => {
    const cafe = producto("p-cafe", "Café", "cafeteria", {
      precioBase: null,
      grupos: [
        {
          ...TAMANO,
          opciones: TAMANO.opciones.map((o) =>
            o.nombre === "Grande" ? { ...o, precio: sucursal("3200") } : o,
          ),
        },
      ],
    });
    expect(
      delProducto("Café", { productos: [cafe] })?.tamanos.map((t) => [t.nombre, t.recargo]),
    ).toEqual([
      ["Chico", "2000"],
      ["Mediano", "2500"],
      ["Grande", "3200"],
    ]);
  });

  it("un tamaño sin precio no sale; si NINGUNO tiene precio, el producto no sale", () => {
    const sinGrande = producto("p-cafe", "Café", "cafeteria", {
      precioBase: null,
      grupos: [
        {
          ...TAMANO,
          opciones: TAMANO.opciones.map((o) =>
            o.nombre === "Grande" ? { ...o, precio: empresa(null) } : o,
          ),
        },
      ],
    });
    expect(delProducto("Café", { productos: [sinGrande] })?.tamanos.map((t) => t.nombre)).toEqual([
      "Chico",
      "Mediano",
    ]);
    const ninguno = producto("p-cafe", "Café", "cafeteria", {
      precioBase: null,
      grupos: [
        {
          ...TAMANO,
          opciones: TAMANO.opciones.map((o) => ({
            ...o,
            precio: o.nombre === "Chico" ? null : empresa(null),
          })),
        },
      ],
    });
    expect(delProducto("Café", { productos: [ninguno] })).toBeUndefined();
  });

  it("L-2: la guarnición incluida va como obligatoria con recargo 0 y el extra como adicional con el recargo de la empresa", () => {
    expect(delProducto("Milanesa napolitana")).toMatchObject({
      precioBase: "9500",
      obligatorios: [
        {
          titulo: "Guarnición",
          opciones: [
            { nombre: "Puré", recargo: "0" },
            { nombre: "Ensalada", recargo: "0" },
            { nombre: "Papas fritas", recargo: "0" },
          ],
        },
      ],
      adicionales: [{ titulo: "Extras", opciones: [{ nombre: "Huevo frito", recargo: "400" }] }],
    });
  });

  it("el recargo propio de la sucursal gana sobre el de la empresa; la fila de la empresa o con precio nulo no cuenta como propia", () => {
    const extras = (precio: PrecioLeido | null): GrupoLeido => ({
      ...EXTRAS,
      opciones: [{ nombre: "Huevo frito", recargoDeLaVersion: "400", precio }],
    });
    const con = (precio: PrecioLeido | null) =>
      delProducto("Milanesa napolitana", {
        productos: [
          producto("p-milanesa", "Milanesa napolitana", "platos", {
            grupos: [GUARNICION, extras(precio)],
          }),
        ],
      })?.adicionales[0]?.opciones[0]?.recargo;
    expect(con(sucursal("550"))).toBe("550");
    expect(con(sucursal(null))).toBe("400");
    expect(con(empresa("550"))).toBe("400");
    expect(con(null)).toBe("400");
  });

  it("un adicional OBLIGATORIO va con los obligatorios (con su recargo) y una incluida opcional va con los adicionales en 0; un grupo sin opciones se omite", () => {
    const extrasObligatorios: GrupoLeido = {
      ...EXTRAS,
      titulo: "Salsa",
      esObligatorio: true,
      opciones: [{ nombre: "Criolla", recargoDeLaVersion: "300", precio: null }],
    };
    const incluidaOpcional: GrupoLeido = {
      ...GUARNICION,
      titulo: "Aderezos",
      esObligatorio: false,
      opciones: [{ nombre: "Sal", recargoDeLaVersion: "0", precio: null }],
    };
    const vacio: GrupoLeido = { ...EXTRAS, titulo: "Vacío", opciones: [] };
    const p = delProducto("Milanesa napolitana", {
      productos: [
        producto("p-milanesa", "Milanesa napolitana", "platos", {
          grupos: [GUARNICION, extrasObligatorios, incluidaOpcional, vacio],
        }),
      ],
    });
    expect(p?.obligatorios.map((g) => [g.titulo, g.opciones.map((o) => o.recargo)])).toEqual([
      ["Guarnición", ["0", "0", "0"]],
      ["Salsa", ["300"]],
    ]);
    expect(p?.adicionales.map((g) => [g.titulo, g.opciones.map((o) => o.recargo)])).toEqual([
      ["Aderezos", ["0"]],
    ]);
  });

  it("una opción INCLUIDA va siempre con recargo 0, aunque su versión o una fila de la sucursal digan otra cosa; el grupo de tamaño, aunque no fuera obligatorio, no cae en los adicionales", () => {
    const conRecargo: GrupoLeido = {
      ...GUARNICION,
      opciones: [{ nombre: "Puré", recargoDeLaVersion: "50", precio: sucursal("70") }],
    };
    const noObligatoria: GrupoLeido = { ...TAMANO, esObligatorio: false };
    const p = delProducto("Café", {
      productos: [
        producto("p-cafe", "Café", "cafeteria", {
          precioBase: null,
          grupos: [noObligatoria, conRecargo],
        }),
      ],
    });
    expect(p?.obligatorios[0]?.opciones).toEqual([{ nombre: "Puré", recargo: "0" }]);
    expect(p?.adicionales).toEqual([]);
    const opcional = delProducto("Café", {
      productos: [
        producto("p-cafe", "Café", "cafeteria", {
          precioBase: null,
          grupos: [noObligatoria, { ...conRecargo, esObligatorio: false }],
        }),
      ],
    });
    expect(opcional?.adicionales[0]?.opciones).toEqual([{ nombre: "Puré", recargo: "0" }]);
    expect(opcional?.adicionales).toHaveLength(1);
  });

  it("L-4: el producto sin precio sale en cuanto tiene uno de la empresa o de la sucursal", () => {
    const helado = (precio: PrecioLeido | null) =>
      producto("p-helado", "Helado", "postres", { precioBase: precio });
    expect(delProducto("Helado", { productos: [helado(null)] })).toBeUndefined();
    expect(delProducto("Helado", { productos: [helado(empresa(null))] })).toBeUndefined();
    expect(delProducto("Helado", { productos: [helado(empresa("3500"))] })?.precioBase).toBe(
      "3500",
    );
    expect(delProducto("Helado", { productos: [helado(sucursal("3600"))] })?.precioBase).toBe(
      "3600",
    );
  });
});

describe("D-1 a D-3: lo oculto, activo y desactivado", () => {
  const sale = (nombre: string, cambios: Partial<CartaLeida>) =>
    armarVidrieraPublicada(ensayo(cambios), deLaMarca(MARCA))?.secciones.some((s) =>
      s.productos.some((p) => p.nombre === nombre),
    ) === true;
  const fila = (productoId: string, s: typeof S1 | null, oculto: boolean) => ({
    productoId: productoId as never,
    sucursalId: s,
    oculto,
    fueraDeCarta: false,
  });

  it("oculto en el local o en toda la empresa no sale; oculto en OTRO local sí; la empresa vuelta a mostrar tampoco oculta", () => {
    expect(sale("Flan", { disponibilidad: [fila("p-flan", S1, true)] })).toBe(false);
    expect(sale("Flan", { disponibilidad: [fila("p-flan", null, true)] })).toBe(false);
    expect(sale("Flan", { disponibilidad: [fila("p-flan", S2, true)] })).toBe(true);
    expect(sale("Flan", { disponibilidad: [fila("p-flan", S1, false)] })).toBe(true);
    expect(
      sale("Flan", { disponibilidad: [fila("p-flan", null, false), fila("p-flan", S2, true)] }),
    ).toBe(true);
    // Un local no puede «mostrar» lo que la empresa oculta.
    expect(
      sale("Flan", { disponibilidad: [fila("p-flan", null, true), fila("p-flan", S1, false)] }),
    ).toBe(false);
    // Lo oculto de un producto no afecta a otro.
    expect(sale("Flan", { disponibilidad: [fila("p-empanada", S1, true)] })).toBe(true);
  });

  it("«No ofrecer hoy» (0174): fuera de la carta en el local o en la empresa no sale; en OTRO local sí; volver a ofrecer en el local no tapa a la empresa; independiente de «Ocultar»", () => {
    const fuera = (
      productoId: string,
      s: typeof S1 | null,
      fueraDeCarta: boolean,
      oculto = false,
    ) => ({
      productoId: productoId as never,
      sucursalId: s,
      oculto,
      fueraDeCarta,
    });
    expect(sale("Flan", { disponibilidad: [fuera("p-flan", S1, true)] })).toBe(false);
    expect(sale("Flan", { disponibilidad: [fuera("p-flan", null, true)] })).toBe(false);
    expect(sale("Flan", { disponibilidad: [fuera("p-flan", S2, true)] })).toBe(true);
    expect(sale("Flan", { disponibilidad: [fuera("p-flan", S1, false)] })).toBe(true);
    expect(
      sale("Flan", { disponibilidad: [fuera("p-flan", null, true), fuera("p-flan", S1, false)] }),
    ).toBe(false);
    // Fuera de la carta Y oculto a la vez, o cada marca en su fila: no sale.
    expect(sale("Flan", { disponibilidad: [fuera("p-flan", S1, true, true)] })).toBe(false);
    expect(
      sale("Flan", {
        disponibilidad: [fuera("p-flan", S1, true), fuera("p-flan", null, false, true)],
      }),
    ).toBe(false);
    // Lo que está fuera de la carta en un producto no afecta a otro.
    expect(sale("Flan", { disponibilidad: [fuera("p-empanada", S1, true)] })).toBe(true);
    expect(sale("Empanada de carne", { disponibilidad: [fuera("p-empanada", S1, true)] })).toBe(
      false,
    );
    expect(sale("Empanada de carne", { disponibilidad: [fuera("p-flan", S1, true)] })).toBe(true);
  });

  it("una sección que se queda sin productos no sale; el producto desactivado no sale aunque no esté oculto", () => {
    const v = armarVidrieraPublicada(
      ensayo({ disponibilidad: [fila("p-empanada", S1, true)] }),
      deLaMarca(MARCA),
    );
    expect(v?.secciones.map((s) => s.nombre)).toEqual(["Platos", "Postres", "Cafetería"]);
    expect(sale("Tarta de ricota", {})).toBe(false);
  });

  it("L-7: sin sección apagada ni productos de esa sección, vuelve cuando la sección se prende", () => {
    const apagada = ensayo({
      secciones: ensayo().secciones.map((s) => (s.id === "postres" ? { ...s, activa: false } : s)),
    });
    expect(sale("Flan", apagada)).toBe(false);
    expect(sale("Flan", ensayo())).toBe(true);
  });
});

describe("FAM-2a: las familias que la carta dibuja agrupadas", () => {
  // Una gaseosa por marca en la sección «Bebidas»: tres productos, uno sin precio, uno desactivado.
  const gaseosas = (): Partial<CartaLeida> => ({
    secciones: [...ensayo().secciones, { id: "bebidas", nombre: "Bebidas", activa: true }],
    productos: [
      ...ensayo().productos,
      producto("g-zero", "Coca-Cola Zero 500 cc", "bebidas", { precioBase: empresa("2500") }),
      producto("g-comun", "Coca-Cola 500 cc", "bebidas", { precioBase: empresa("2500") }),
      producto("g-lima", "Sprite Lima 500 cc", "bebidas", { precioBase: empresa("2400") }),
      producto("g-sin-precio", "Fanta 500 cc", "bebidas", { precioBase: null }),
      producto("g-apagado", "Pepsi 500 cc", "bebidas", { activo: false }),
    ],
  });
  const familia = (cambios: Partial<FamiliaLeida> = {}): FamiliaLeida => ({
    id: "f-gaseosas",
    nombre: "Gaseosas 500 cc",
    activa: true,
    agruparEnCarta: true,
    // «En fila» (la persona la eligió) agrupa con cualquier precio: estas pruebas son de QUÉ miembros y QUÉ familias salen; la forma automática se prueba aparte.
    formaEnLaCarta: "EN_FILA",
    miembros: [
      { productoId: "g-zero", seccionId: "bebidas", nombreEnLaFamilia: "Zero" },
      { productoId: "g-comun", seccionId: "bebidas", nombreEnLaFamilia: null },
      { productoId: "g-lima", seccionId: "bebidas", nombreEnLaFamilia: "Lima" },
      { productoId: "g-sin-precio", seccionId: "bebidas", nombreEnLaFamilia: "Fanta" },
      { productoId: "g-apagado", seccionId: "bebidas", nombreEnLaFamilia: "Pepsi" },
    ],
    ...cambios,
  });
  const bebidas = (cambios: Partial<CartaLeida>) =>
    armarVidrieraPublicada(ensayo({ ...gaseosas(), ...cambios }), deLaMarca(MARCA))?.secciones.find(
      (x) => x.id === "bebidas",
    );

  it("la familia sale con su nombre y SOLO los miembros publicados (sin precio, desactivados u ocultos quedan afuera), en el orden de la familia, con su nombre dentro de la familia", () => {
    const b = bebidas({
      familias: [familia()],
      disponibilidad: [
        { productoId: "g-lima" as never, sucursalId: S1, oculto: true, fueraDeCarta: false },
      ],
    });
    expect(b?.familias).toEqual([
      {
        id: "f-gaseosas",
        nombre: "Gaseosas 500 cc",
        productos: [
          { productoId: "g-zero", nombreEnLaFamilia: "Zero" },
          { productoId: "g-comun", nombreEnLaFamilia: null },
        ],
        forma: { tipo: "EN_FILA" },
      },
    ]);
  });

  it("los productos de la familia siguen en `productos` con su nombre completo (quien no dibuja grupos los ve sueltos como siempre)", () => {
    const b = bebidas({ familias: [familia()] });
    expect(b?.productos.map((p) => p.nombre)).toEqual([
      "Coca-Cola Zero 500 cc",
      "Coca-Cola 500 cc",
      "Sprite Lima 500 cc",
    ]);
  });

  it("si queda un solo miembro publicado no hay grupo: sale suelto (sin `familias`)", () => {
    const b = bebidas({
      familias: [familia()],
      disponibilidad: [
        { productoId: "g-comun" as never, sucursalId: S1, oculto: true, fueraDeCarta: false },
        { productoId: "g-lima" as never, sucursalId: null, oculto: true, fueraDeCarta: false },
      ],
    });
    expect(b?.productos.map((p) => p.id)).toEqual(["g-zero"]);
    expect(b !== undefined && "familias" in b).toBe(false);
  });

  it("no agrupa si la familia está desactivada, no agrupa en la carta, tiene un solo miembro o sus miembros están en secciones distintas (la MISMA regla del orden)", () => {
    const otraSeccion = familia().miembros.map((m, i) =>
      i === 2 ? { ...m, seccionId: "platos" } : m,
    );
    for (const cambios of [
      { activa: false },
      { agruparEnCarta: false },
      { miembros: familia().miembros.slice(0, 1) },
      { miembros: otraSeccion },
    ]) {
      const b = bebidas({ familias: [familia(cambios)] });
      expect(b !== undefined && "familias" in b, JSON.stringify(cambios).slice(0, 40)).toBe(false);
    }
  });

  it("la sección común se mira con TODOS los miembros que llegan, también los que no salen por falta de precio: uno de otra sección impide el grupo", () => {
    const miembros = [
      ...familia().miembros,
      { productoId: "g-afuera", seccionId: "platos", nombreEnLaFamilia: null },
    ];
    expect("familias" in (bebidas({ familias: [familia({ miembros })] }) ?? {})).toBe(false);
  });

  it("las familias de una sección salen por nombre sin distinguir mayúsculas y, si empatan, por id; una carta sin familias sale como antes (sin la clave)", () => {
    const dos = [
      familia({ id: "f-2", nombre: "bebidas" }),
      familia({ id: "f-1", nombre: "Aguas" }),
      familia({ id: "f-0", nombre: "Bebidas" }),
    ];
    expect(bebidas({ familias: dos })?.familias?.map((f) => f.id)).toEqual(["f-1", "f-0", "f-2"]);
    const v = armarVidrieraPublicada(ensayo(gaseosas()), deLaMarca(MARCA));
    expect(v?.secciones.every((x) => !("familias" in x))).toBe(true);
  });
});

describe("la forma de las familias de la carta: la MISMA regla de la ficha (`formaDeFamilia`), con la forma elegida o la automática", () => {
  const seccion = [...ensayo().secciones, { id: "bebidas", nombre: "Bebidas", activa: true }];
  const base = (productos: ProductoLeido[], formaEnLaCarta?: FamiliaLeida["formaEnLaCarta"]) => {
    const familias: FamiliaLeida[] = [
      {
        id: "f",
        nombre: "Gaseosas",
        activa: true,
        agruparEnCarta: true,
        ...(formaEnLaCarta === undefined ? {} : { formaEnLaCarta }),
        miembros: productos.map((p) => ({
          productoId: p.id,
          seccionId: "bebidas",
          nombreEnLaFamilia: null,
        })),
      },
    ];
    return armarVidrieraPublicada(
      ensayo({ secciones: seccion, productos: [...ensayo().productos, ...productos], familias }),
      deLaMarca(MARCA),
    )?.secciones.find((x) => x.id === "bebidas");
  };
  const gaseosa = (id: string, precio: string) =>
    producto(id, `Gaseosa ${id}`, "bebidas", { precioBase: empresa(precio) });

  it("sin forma elegida: mismo precio → línea; precios distintos → sueltos (no hay grupo)", () => {
    expect(base([gaseosa("a", "2200"), gaseosa("b", "2200")])?.familias?.[0]?.forma).toEqual({
      tipo: "LINEA",
      aparte: [],
    });
    expect(base([gaseosa("a", "2200"), gaseosa("b", "2400")])?.familias).toBeUndefined();
  });

  it("En fila agrupa con precios distintos y Tabla sin medidas cae a En fila", () => {
    const ps = [gaseosa("a", "2200"), gaseosa("b", "2400")];
    expect(base(ps, "EN_FILA")?.familias?.[0]?.forma).toEqual({ tipo: "EN_FILA" });
    expect(base(ps, "TABLA")?.familias?.[0]?.forma).toEqual({ tipo: "EN_FILA" });
  });

  it("Descripción con precios distintos: la línea lleva el más frecuente y los otros van aparte (por id de producto)", () => {
    const ps = [
      gaseosa("a", "2400"),
      gaseosa("b", "2200"),
      gaseosa("c", "2200"),
      gaseosa("d", "2200"),
    ];
    expect(base(ps, "DESCRIPCION")?.familias?.[0]?.forma).toEqual({ tipo: "LINEA", aparte: ["a"] });
  });

  it("con medidas: tabla con las columnas de las medidas (el precio de cada una es el final de la opción); Descripción con medidas cae a En fila", () => {
    const cafe = (id: string) => producto(id, `Café ${id}`, "bebidas", { grupos: [TAMANO] });
    expect(base([cafe("a"), cafe("b")])?.familias?.[0]?.forma).toEqual({
      tipo: "TABLA",
      medidas: ["Chico", "Mediano", "Grande"],
    });
    expect(base([cafe("a"), cafe("b")], "DESCRIPCION")?.familias?.[0]?.forma).toEqual({
      tipo: "EN_FILA",
    });
  });

  it("con más de 3 medidas: lista", () => {
    const jarra = { nombre: "Jarra", recargoDeLaVersion: "0", precio: empresa("9000") };
    const cuatro = (id: string) =>
      producto(id, `Cerveza ${id}`, "bebidas", {
        grupos: [{ ...TAMANO, opciones: [...TAMANO.opciones, jarra] }],
      });
    expect(base([cuatro("a"), cuatro("b")])?.familias?.[0]?.forma).toEqual({ tipo: "LISTA" });
  });
});

describe("«Mayor precio primero» (0169): la familia pide salir de mayor a menor precio, con la regla única de `ordenarPorMayorPrecio`", () => {
  const seccion = [...ensayo().secciones, { id: "bebidas", nombre: "Bebidas", activa: true }];
  const vino = (id: string, precio: string) =>
    producto(id, `Vino ${id}`, "bebidas", { precioBase: empresa(precio) });
  const armar = (
    productos: ProductoLeido[],
    cambios: Partial<FamiliaLeida> = {},
    cartaCambios: Partial<CartaLeida> = {},
  ) => {
    const familias: FamiliaLeida[] = [
      {
        id: "f-bodega",
        nombre: "Bodega",
        activa: true,
        agruparEnCarta: true,
        formaEnLaCarta: "EN_FILA",
        miembros: productos.map((p) => ({
          productoId: p.id,
          seccionId: "bebidas",
          nombreEnLaFamilia: null,
        })),
        ...cambios,
      },
    ];
    return armarVidrieraPublicada(
      ensayo({
        secciones: seccion,
        productos: [...ensayo().productos, ...productos],
        familias,
        ...cartaCambios,
      }),
      deLaMarca(MARCA),
    )?.secciones.find((x) => x.id === "bebidas");
  };
  const ids = (b: ReturnType<typeof armar>) => b?.familias?.[0]?.productos.map((p) => p.productoId);

  it("encendido: de mayor a menor precio; apagado o sin la clave: el orden de la familia, como siempre", () => {
    const ps = [vino("a", "9000"), vino("b", "15000"), vino("c", "12000")];
    expect(ids(armar(ps, { mayorPrecioPrimero: true }))).toEqual(["b", "c", "a"]);
    expect(ids(armar(ps, { mayorPrecioPrimero: false }))).toEqual(["a", "b", "c"]);
    expect(ids(armar(ps))).toEqual(["a", "b", "c"]);
  });

  it("comparación exacta de decimales y desempate estable por el orden de la familia", () => {
    const ps = [vino("a", "10.5"), vino("b", "10.50"), vino("c", "10.51"), vino("d", "9999.99")];
    expect(ids(armar(ps, { mayorPrecioPrimero: true }))).toEqual(["d", "c", "a", "b"]);
  });

  it("con medidas vale la más cara: un vino por copa y botella se ordena por la botella", () => {
    const copaYBotella = (id: string, copa: string, botella: string) =>
      producto(id, `Vino ${id}`, "bebidas", {
        precioBase: null,
        grupos: [
          {
            ...TAMANO,
            opciones: [
              { nombre: "Copa", recargoDeLaVersion: "0", precio: empresa(copa) },
              { nombre: "Botella", recargoDeLaVersion: "0", precio: empresa(botella) },
            ],
          },
        ],
      });
    const ps = [
      copaYBotella("reserva", "1800", "9000"),
      copaYBotella("corte", "1500", "12000"),
      vino("rosado", "7000"),
    ];
    expect(ids(armar(ps, { mayorPrecioPrimero: true }))).toEqual(["corte", "reserva", "rosado"]);
  });

  it("el orden vale también para lo que dibuja la forma (la tabla de medidas sigue el mismo orden) y no cambia qué miembros salen", () => {
    const ps = [vino("a", "1000"), vino("b", "3000")];
    const b = armar(ps, { mayorPrecioPrimero: true, formaEnLaCarta: "EN_FILA" });
    expect(ids(b)).toEqual(["b", "a"]);
    expect(b?.productos.map((p) => p.id)).toEqual(["a", "b"]);
  });

  it("un miembro oculto en la sucursal no entra ni mueve a los demás", () => {
    const ps = [vino("a", "1000"), vino("b", "3000"), vino("c", "2000")];
    const b = armar(
      ps,
      { mayorPrecioPrimero: true },
      {
        disponibilidad: [
          { productoId: "b" as never, sucursalId: S1, oculto: true, fueraDeCarta: false },
        ],
      },
    );
    expect(ids(b)).toEqual(["c", "a"]);
  });
});

describe("coherencia: la ficha y la carta dicen lo mismo para los mismos datos (una sola función, `formaDeFamilia`)", () => {
  const seccion = [...ensayo().secciones, { id: "bebidas", nombre: "Bebidas", activa: true }];
  const jarra = { nombre: "Jarra", recargoDeLaVersion: "0", precio: empresa("9000") };
  const cuatro: GrupoLeido = { ...TAMANO, opciones: [...TAMANO.opciones, jarra] };
  const sencillo = (id: string, precio: string) =>
    producto(id, `P ${id}`, "bebidas", { precioBase: empresa(precio) });
  const conMedidas = (id: string, grupo: GrupoLeido) =>
    producto(id, `P ${id}`, "bebidas", { grupos: [grupo] });

  const escenarios: [string, ProductoLeido[], "DESCRIPCION" | "TABLA" | "EN_FILA" | null][] = [
    ["mismo precio", [sencillo("a", "2200"), sencillo("b", "2200")], null],
    ["precios distintos", [sencillo("a", "2200"), sencillo("b", "2400")], null],
    ["tabla", [conMedidas("a", TAMANO), conMedidas("b", TAMANO)], null],
    ["lista", [conMedidas("a", cuatro), conMedidas("b", cuatro)], null],
    ["mezcla con y sin medidas", [conMedidas("a", TAMANO), sencillo("b", "2200")], null],
    ["En fila con precios distintos", [sencillo("a", "2200"), sencillo("b", "2400")], "EN_FILA"],
    ["Tabla sin medidas", [sencillo("a", "2200"), sencillo("b", "2200")], "TABLA"],
    ["Tabla con 4 medidas", [conMedidas("a", cuatro), conMedidas("b", cuatro)], "TABLA"],
    [
      "Descripción con precio aparte",
      [sencillo("a", "2200"), sencillo("b", "2200"), sencillo("c", "2400")],
      "DESCRIPCION",
    ],
    ["Descripción con medidas", [conMedidas("a", TAMANO), conMedidas("b", TAMANO)], "DESCRIPCION"],
  ];

  it.each(escenarios)("%s", (_nombre, productos, formaEnLaCarta) => {
    // Lo que la FICHA arma desde la base: miembros con sus medidas y precios de la empresa.
    const deLaFicha = formaDeFamilia({
      familiaActiva: true,
      agruparEnCarta: true,
      formaElegida: formaEnLaCarta,
      miembros: productos.map((p) => {
        const medidas = p.grupos.flatMap((g) =>
          g.clase === "VARIANTE"
            ? g.opciones.map((o, orden) => ({
                nombre: o.nombre,
                orden,
                precio: o.precio?.precio ?? null,
              }))
            : [],
        );
        return {
          productoId: p.id,
          seccionId: "bebidas",
          activo: true,
          oculto: false,
          medidas,
          precio: medidas.length === 0 ? (p.precioBase?.precio ?? null) : null,
        };
      }),
    });
    // Lo que la CARTA PÚBLICA publica con los mismos datos.
    const familia: FamiliaLeida = {
      id: "f",
      nombre: "Familia",
      activa: true,
      agruparEnCarta: true,
      formaEnLaCarta,
      miembros: productos.map((p) => ({
        productoId: p.id,
        seccionId: "bebidas",
        nombreEnLaFamilia: null,
      })),
    };
    const deLaCarta = armarVidrieraPublicada(
      ensayo({
        secciones: seccion,
        productos: [...ensayo().productos, ...productos],
        familias: [familia],
      }),
      deLaMarca(MARCA),
    )?.secciones.find((x) => x.id === "bebidas")?.familias?.[0]?.forma;

    if (deLaFicha.forma === "SUELTOS") {
      expect(deLaCarta).toBeUndefined();
    } else if (deLaFicha.forma === "LINEA") {
      expect(deLaCarta).toEqual({ tipo: "LINEA", aparte: deLaFicha.aparte ?? [] });
    } else if (deLaFicha.forma === "TABLA") {
      expect(deLaCarta).toEqual({ tipo: "TABLA", medidas: deLaFicha.medidas });
    } else {
      expect(deLaCarta).toEqual({ tipo: deLaFicha.forma });
    }
  });
});

describe("la carta no se sirve: una sola respuesta, `null`", () => {
  it("retirada, sucursal cerrada, de otra marca o con la empresa o el tenant sin operar", () => {
    const sirve = (cambios: Partial<CartaLeida>, marca = MARCA) =>
      armarVidrieraPublicada(ensayo(cambios), deLaMarca(marca)) !== null;
    expect(sirve({})).toBe(true);
    expect(sirve({ carta: { ...ensayo().carta, estado: "FUERA_DE_LINEA" } })).toBe(false);
    expect(sirve({ sucursalActiva: false })).toBe(false);
    expect(sirve({}, "00000000-0000-4000-8000-0000000000b2")).toBe(false);
    for (const estadoDeLaEmpresa of [
      "PROVISIONING",
      "SUSPENDED",
      "CANCELLED",
      "DELETING",
    ] as const) {
      expect(sirve({ estadoDeLaEmpresa }), estadoDeLaEmpresa).toBe(false);
    }
    expect(sirve({ estadoDelTenant: "SUSPENDED" })).toBe(false);
  });

  it("una carta sin ningún producto que salga se sirve igual, vacía (poner en línea lo impide en la acción, no acá)", () => {
    expect(armarVidrieraPublicada(ensayo({ productos: [] }), deLaMarca(MARCA))?.secciones).toEqual(
      [],
    );
  });
});

describe("armarVidrieraPublicada: dueño del host (H-DOM-1)", () => {
  const carta = ensayo();
  const empresaDeLaCarta = carta.empresaId;

  it("host de la marca: sirve la carta de cualquiera de sus empresas", () => {
    expect(armarVidrieraPublicada(carta, deLaMarca(MARCA))).not.toBeNull();
  });

  it("host dedicado a la empresa de la carta: la sirve", () => {
    expect(armarVidrieraPublicada(carta, deLaEmpresa(MARCA, empresaDeLaCarta))).not.toBeNull();
  });

  it("host dedicado a OTRA empresa de la misma marca: null (la neutra)", () => {
    expect(armarVidrieraPublicada(carta, deLaEmpresa(MARCA, "otra-empresa"))).toBeNull();
  });

  it("un dueño que no es ni marca ni empresa (llamador sin tipos) no sirve nada", () => {
    const sinTipos = {
      marcaId: MARCA,
      duenio: { tipo: "OTRO", empresaId: empresaDeLaCarta },
    } as unknown as Parameters<typeof armarVidrieraPublicada>[1];
    expect(armarVidrieraPublicada(carta, sinTipos)).toBeNull();
  });

  it("sin dueño (llamador sin tipos) FALLA, no sirve: una ruta que lo omita se nota en el primer uso", () => {
    const sinDuenio = { marcaId: MARCA } as unknown as Parameters<typeof armarVidrieraPublicada>[1];
    expect(() => armarVidrieraPublicada(carta, sinDuenio)).toThrow();
  });
});

describe("la descripción de la opción (ficha, 0126)", () => {
  const conDescripciones: GrupoLeido = {
    titulo: "Salsa",
    clase: "INCLUIDA",
    esObligatorio: true,
    opciones: [
      { nombre: "Rosa", recargoDeLaVersion: "0", precio: null, descripcion: "Tomate y crema" },
      { nombre: "Crema", recargoDeLaVersion: "0", precio: null, descripcion: null },
      { nombre: "Boloñesa", recargoDeLaVersion: "0", precio: null },
    ],
  };
  const extra: GrupoLeido = {
    titulo: "Extras",
    clase: "ADICIONAL",
    esObligatorio: false,
    opciones: [
      {
        nombre: "Parmesano",
        recargoDeLaVersion: "300",
        precio: null,
        descripcion: "Rallado en el momento",
      },
    ],
  };
  const de = (nombre: string) =>
    armarVidrieraPublicada(
      ensayo({
        productos: [
          producto("p-tallarines", "Tallarines", "platos", {
            precioBase: empresa("8000"),
            grupos: [conDescripciones, extra],
          }),
        ],
      }),
      deLaMarca(MARCA),
    )
      ?.secciones.flatMap((s) => s.productos)
      .find((p) => p.nombre === nombre);

  it("la descripción de una opción con ficha viaja con la opción, en las obligatorias y en las adicionales", () => {
    const tallarines = de("Tallarines");
    expect(tallarines?.obligatorios[0]?.opciones[0]).toEqual({
      nombre: "Rosa",
      recargo: "0",
      descripcion: "Tomate y crema",
    });
    expect(tallarines?.adicionales[0]?.opciones[0]).toEqual({
      nombre: "Parmesano",
      recargo: "300",
      descripcion: "Rallado en el momento",
    });
  });

  it("sin ficha (nula o ausente) la opción sale exactamente como antes: sin la clave `descripcion`", () => {
    const opciones = de("Tallarines")?.obligatorios[0]?.opciones ?? [];
    expect(opciones[1]).toEqual({ nombre: "Crema", recargo: "0" });
    expect(opciones[2]).toEqual({ nombre: "Boloñesa", recargo: "0" });
    expect(Object.keys(opciones[1] ?? {})).not.toContain("descripcion");
  });
});

describe("la marca «aparece en la guía» del grupo (0127)", () => {
  const grupo = (titulo: string, extra: Partial<GrupoLeido> = {}): GrupoLeido => ({
    titulo,
    clase: "INCLUIDA",
    esObligatorio: true,
    opciones: [{ nombre: "Rosa", recargoDeLaVersion: "0", precio: null }],
    ...extra,
  });
  const de = (grupos: GrupoLeido[]) =>
    armarVidrieraPublicada(
      ensayo({
        productos: [
          producto("p-tallarines", "Tallarines", "platos", {
            precioBase: empresa("8000"),
            grupos,
          }),
        ],
      }),
      deLaMarca(MARCA),
    )
      ?.secciones.flatMap((s) => s.productos)
      .find((p) => p.nombre === "Tallarines");

  it("un grupo marcado viaja con `enGuia: true`, en las obligatorias y en las adicionales", () => {
    const p = de([
      grupo("Salsa", { apareceEnLaGuia: true }),
      grupo("Extras", { clase: "ADICIONAL", esObligatorio: false, apareceEnLaGuia: true }),
    ]);
    expect(p?.obligatorios[0]?.enGuia).toBe(true);
    expect(p?.adicionales[0]?.enGuia).toBe(true);
  });

  it("un grupo sin marca (ausente o false) sale como antes: sin la clave `enGuia`", () => {
    const p = de([grupo("Salsa"), grupo("Guarnición", { apareceEnLaGuia: false })]);
    expect(Object.keys(p?.obligatorios[0] ?? {})).not.toContain("enGuia");
    expect(Object.keys(p?.obligatorios[1] ?? {})).not.toContain("enGuia");
  });

  it("la marca no cambia nada del precio ni de las opciones del grupo", () => {
    const marcado = de([grupo("Salsa", { apareceEnLaGuia: true })]);
    const sinMarcar = de([grupo("Salsa")]);
    expect({ ...marcado?.obligatorios[0], enGuia: undefined }).toEqual({
      ...sinMarcar?.obligatorios[0],
      enGuia: undefined,
    });
  });
});

describe("listaDePreciosParaLaCarta (la lista de platos de «Carta en línea», DEC-CAT-048)", () => {
  it("es el MISMO precio que la carta pública: base sin medidas; con medidas, el menor y «desde»; con una guarnición sin recargo, igual", () => {
    expect(listaDePreciosParaLaCarta(producto("p", "Flan", "s"))?.precioDeLista).toEqual({
      monto: "1000.00",
      moneda: "ARS",
    });
    const conMedidas = listaDePreciosParaLaCarta(
      producto("p", "Café", "s", { precioBase: null, grupos: [TAMANO] }),
    );
    expect(conMedidas?.desde).toBe(true);
    expect(conMedidas?.precioDeLista.monto).toBe("2000.00");
    expect(
      listaDePreciosParaLaCarta(producto("p", "Bife", "s", { grupos: [GUARNICION] }))?.desde,
    ).toBe(false);
  });

  it("sin precio para la carta (sin fila, precio abierto o medidas sin precio) es `null`: la pantalla dice «Sin precio»", () => {
    expect(listaDePreciosParaLaCarta(producto("p", "Flan", "s", { precioBase: null }))).toBeNull();
    expect(
      listaDePreciosParaLaCarta(producto("p", "Flan", "s", { precioBase: empresa(null) })),
    ).toBeNull();
    expect(
      listaDePreciosParaLaCarta(
        producto("p", "Café", "s", {
          precioBase: null,
          grupos: [{ ...TAMANO, opciones: TAMANO.opciones.map((o) => ({ ...o, precio: null })) }],
        }),
      ),
    ).toBeNull();
  });

  it("el precio propio de la sucursal gana al de la empresa (lo resuelve la lectura: llega como precio leído)", () => {
    expect(
      listaDePreciosParaLaCarta(producto("p", "Flan", "s", { precioBase: sucursal("2500") }))
        ?.precioDeLista.monto,
    ).toBe("2500.00");
  });
});
