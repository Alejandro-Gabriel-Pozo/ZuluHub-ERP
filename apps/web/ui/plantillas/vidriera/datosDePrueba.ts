import { textosDeVidriera } from "../../../../../src/capacidades/experiencia/vidriera/textos";
import type {
  VistaDeVidriera,
  VistaDeFoto,
  VistaDeGuia,
  VistaDeProducto,
  VistaDeRedes,
  VistaDeSeccion,
} from "../../../../../src/capacidades/experiencia/vidriera/vista";

/**
 * Cartas ya armadas (`VistaDeVidriera`) para las pruebas de la plantilla. En el navegador no se puede armar la
 * vista de verdad (las direcciones usan `node:crypto`; eso lo prueban las pruebas de Node), así que acá se
 * escriben a mano, con las formas que importan: tamaños, adicionales, guarnición, agotado, con y sin
 * descripción, con y sin foto, nombres con tildes y una palabra muy larga.
 */

export const TEXTOS = textosDeVidriera({});

const RUTA = "/ejemplo";

const hexa = (n: number): string =>
  (n * 2654435761 + 12345).toString(16).slice(-8).padStart(8, "0");

/** Un bloque de color como SVG en línea: ni archivos ni pedidos de red. */
export function fotoDePrueba(
  tono = 30,
  ancho = 480,
  alto = 360,
  alt = "Foto de prueba",
): VistaDeFoto {
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${ancho} ${alto}'>` +
    `<rect width='${ancho}' height='${alto}' fill='hsl(${tono} 38% 46%)'/></svg>`;
  return { direccion: `data:image/svg+xml,${encodeURIComponent(svg)}`, alt, ancho, alto };
}

export function productoDePrueba(
  nombre: string,
  n: number,
  resto: Partial<VistaDeProducto> = {},
): VistaDeProducto {
  const segmento = `${nombre
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")}-${hexa(n)}`;
  return {
    segmento,
    href: `${RUTA}/${segmento}`,
    seccion: "cafes",
    nombre,
    descripcion: null,
    agotado: false,
    precioEnLista: "$ 1.500",
    importeDeLista: { importe: { moneda: "ARS", monto: "1500.00" }, desde: false },
    guarnicion: null,
    tamanos: [],
    obligatorios: [],
    adicionales: [],
    foto: null,
    ...resto,
  };
}

const TAMANOS = [
  { nombre: "Chico", precio: "$ 3.300" },
  { nombre: "Mediano", precio: "$ 3.700" },
  { nombre: "Grande", precio: "$ 4.100" },
];

const ADICIONALES = [
  {
    titulo: "Para sumar",
    opciones: [
      { nombre: "Leche de almendras", recargo: "+ $ 600", descripcion: null },
      { nombre: "Shot extra", recargo: "+ $ 700", descripcion: null },
      { nombre: "Crema", recargo: null, descripcion: null },
    ],
  },
];

/** Los productos con forma propia que las pruebas buscan por nombre. */
export const CAPUCHINO = productoDePrueba("Capuchino", 1, {
  descripcion: "Espresso, leche espumada y cacao amargo.",
  precioEnLista: "desde $ 3.300",
  tamanos: TAMANOS,
  adicionales: ADICIONALES,
});
export const CAFE_HELADO = productoDePrueba("Café helado", 2, {
  agotado: true,
  precioEnLista: "desde $ 3.900",
  tamanos: TAMANOS,
});
export const MILANESA = productoDePrueba("Sándwich de milanesa", 3, {
  precioEnLista: "$ 8.600",
  guarnicion: "Con papas fritas, puré o ensalada",
  descripcion: "Milanesa de ternera, lechuga, tomate y mayonesa casera.",
  obligatorios: [
    {
      titulo: "Guarnición",
      opciones: [
        { nombre: "Papas fritas", recargo: null, descripcion: null },
        { nombre: "Puré", recargo: null, descripcion: null },
        { nombre: "Ensalada", recargo: null, descripcion: null },
      ],
    },
  ],
});

/** Un plato con dos grupos obligatorios cuyas opciones llevan descripción (menos «Puré») y uno de adicionales sin ninguna: el caso de la guía de opciones (dueño, 02/12/2026). */
export const CON_OPCIONES_DESCRITAS = productoDePrueba("Milanesa a la napolitana", 8, {
  precioEnLista: "$ 9.800",
  descripcion: "Con jamón, salsa y queso gratinado.",
  obligatorios: [
    {
      titulo: "Guarnición",
      opciones: [
        {
          nombre: "Papas fritas",
          recargo: null,
          descripcion: "Bastones, fritas en aceite de girasol.",
        },
        { nombre: "Puré", recargo: null, descripcion: null },
      ],
    },
    {
      titulo: "Salsa",
      opciones: [
        { nombre: "Barbacoa", recargo: null, descripcion: "Ahumada, con un toque dulce." },
        { nombre: "Rosa", recargo: null, descripcion: "Tomate y crema." },
      ],
    },
  ],
  adicionales: [
    {
      titulo: "Para sumar",
      opciones: [{ nombre: "Huevo frito", recargo: "+ $ 800", descripcion: null }],
    },
  ],
});

/** La guía de la empresa de ejemplo: ya armada, filtrada y ordenada como la entrega el servidor. */
export const GUIA_DE_PRUEBA: VistaDeGuia = {
  grupos: [
    {
      titulo: "Guarnición",
      opciones: [
        { nombre: "Ensalada mixta", descripcion: "Lechuga, tomate y cebolla." },
        { nombre: "Papas fritas", descripcion: "Bastones, fritas en aceite de girasol." },
      ],
    },
    {
      titulo: "Salsa",
      opciones: [
        { nombre: "Barbacoa", descripcion: "Ahumada, con un toque dulce." },
        { nombre: "Rosa", descripcion: "Tomate y crema." },
      ],
    },
  ],
};

export const SIN_GUIA_DE_PRUEBA: VistaDeGuia = { grupos: [] };
export const NOQUIS = productoDePrueba("Ñoquis de calabaza", 4, {
  precioEnLista: "$ 9.400",
  descripcion: "Salsa fileto o crema.\nCon queso rallado.",
});
export const SIN_NADA = productoDePrueba("Medialuna", 5, { precioEnLista: "$ 900" });
export const CON_FOTO = productoDePrueba("Torta rogel", 6, {
  precioEnLista: "$ 21.000",
  foto: fotoDePrueba(25, 480, 360, "Torta rogel con dulce de leche"),
});
export const LARGO = productoDePrueba("Hamburguesaconquesocheddarbaconcebollacaramelizada", 7, {
  precioEnLista: "desde $ 12.345.678,50",
  descripcion: "Palabra_larguisima_sin_espacios_para_probar_que_nunca_se_sale_de_la_pantalla.",
});

const NOMBRES = [
  "Espresso",
  "Americano",
  "Cortado",
  "Lágrima",
  "Doppio",
  "Macchiato",
  "Té negro",
  "Té verde",
  "Mate cocido",
  "Chocolatada",
  "Agua sin gas",
  "Gaseosa",
  "Jugo de naranja",
  "Limonada",
  "Licuado de frutilla",
  "Tostado de jamón y queso",
  "Ensalada de la casa",
  "Brownie",
  "Budín de limón",
  "Alfajor de maicena",
];

const SIN_REDES_DE_PRUEBA: VistaDeRedes = {
  instagram: null,
  whatsapp: null,
  ubicacion: null,
  facebook: null,
};

/** Las cuatro redes cargadas, con direcciones de ejemplo. */
export const REDES_DE_PRUEBA: VistaDeRedes = {
  instagram: "https://www.instagram.com/laesquinacafe",
  whatsapp: "https://wa.me/5492991234567",
  ubicacion: "https://maps.google.com/?q=Av.+Belgrano+412",
  facebook: "https://www.facebook.com/laesquinacafe",
};

/**
 * Una carta de `cantidad` productos (los 7 con forma propia y el resto de relleno) repartidos en seis secciones.
 * `cantidad` por encima de 40 hace aparecer la búsqueda.
 */
export function vidrieraDePrueba(
  opciones: {
    cantidad?: number;
    portada?: string | null;
    redes?: VistaDeRedes;
    guia?: VistaDeGuia;
    /** Sustituye a los siete productos con forma propia (para armar un caso puntual). */
    propios?: readonly VistaDeProducto[];
    logo?: string | null;
    lugar?: string | null;
    rubro?: string | null;
    modelo?: VistaDeVidriera["modelo"];
  } = {},
): VistaDeVidriera {
  const {
    modelo = "LISTA",
    cantidad = 60,
    portada = null,
    redes = SIN_REDES_DE_PRUEBA,
    guia = SIN_GUIA_DE_PRUEBA,
    logo = null,
    lugar = "Av. Belgrano 412 · todos los días de 7 a 21",
    rubro = "Cafetería",
  } = opciones;
  const propios = opciones.propios ?? [
    CAPUCHINO,
    CAFE_HELADO,
    MILANESA,
    NOQUIS,
    SIN_NADA,
    CON_FOTO,
    LARGO,
  ];
  const relleno = Array.from({ length: Math.max(0, cantidad - propios.length) }, (_, i) =>
    productoDePrueba(`${NOMBRES[i % NOMBRES.length] ?? "Producto"} ${i + 1}`, 100 + i, {
      precioEnLista: `$ ${String(1000 + i * 100)}`,
    }),
  );
  const todos = [...propios, ...relleno].slice(0, cantidad);
  const nombresDeSeccion = [
    "Cafés",
    "Infusiones",
    "Bebidas frías",
    "Desayunos y meriendas",
    "Salados",
    "Pastelería",
  ];
  const tamano = Math.ceil(todos.length / nombresDeSeccion.length);
  const secciones: VistaDeSeccion[] = nombresDeSeccion.flatMap((nombre, i) => {
    const id = nombre
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-");
    const productos = todos.slice(i * tamano, (i + 1) * tamano).map((p) => ({ ...p, seccion: id }));
    return productos.length === 0 ? [] : [{ id, nombre, productos }];
  });
  return {
    modelo,
    nombre: "La Esquina Café",
    rubro,
    mensajeDePortada: null,
    lugar,
    portada,
    redes,
    guia,
    identidad: { cara: "DIA", tema: null, inicial: "L", logo },
    hrefDeLaVidriera: RUTA,
    secciones,
    totalDeProductos: secciones.reduce((n, s) => n + s.productos.length, 0),
  };
}
