import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as SucursalElegida from "../../apps/web/servidor/sucursal-elegida";
import { errorDeCodigo, type Respuesta } from "../../src/capacidades/experiencia/respuesta";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * La página de «Carta en línea» (C1): pide al servidor lo suyo con la sucursal que FIJA el servidor (nunca «todas»: sin ninguna, manda a elegirla), liga a las acciones lo que la persona vio (la clave
 * de creación de una carta nueva —una nueva por apertura—, la carta, la sucursal mostrada y su versión, y el ESTADO que pide el botón) y pinta cada situación con su texto del catálogo: botones activos
 * o apagados según el permiso, el contador y los motivos, y los errores. Un solo `h1`.
 */
vi.mock("server-only", () => ({}));
// La sucursal de la barra (dueño, 02/12/2026) sale de otra consulta: acá no hay sucursales que mostrar.
vi.mock("../../apps/web/servidor/sucursal-elegida", async (importOriginal) => ({
  ...(await importOriginal<typeof SucursalElegida>()),
  sucursalDelPedido: () =>
    Promise.resolve({ ok: true, dato: { elegibles: [], elegida: null, efectiva: "" } }),
}));
const mundo = vi.hoisted(
  (): {
    permisos: unknown;
    sucursal: string;
    respuesta: unknown;
    llamadas: unknown[][];
    claves: string[];
    ligadas: { accion: string; args: unknown[] }[];
    redirigido: string | null;
    platos: unknown;
    pedidosDePlatos: unknown[][];
  } => ({
    permisos: null,
    sucursal: "",
    respuesta: null,
    llamadas: [],
    claves: [],
    ligadas: [],
    redirigido: null,
    platos: null,
    pedidosDePlatos: [],
  }),
);
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  redirect: (destino: string) => {
    mundo.redirigido = destino;
    throw new Error("REDIRECT");
  },
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: { consultasDeEmpresas: () => ({ permisosDelActor: () => Promise.resolve(mundo.permisos) }) },
}));
vi.mock("../../apps/web/servidor/carta-en-linea", () => ({
  sucursalDeLaCarta: () => Promise.resolve(mundo.sucursal),
  cargarLaCartaEnLinea: (...args: unknown[]) => {
    mundo.llamadas.push(args);
    return Promise.resolve(mundo.respuesta);
  },
  nuevaClaveDeCarta: () => {
    const clave = `clave-${String(mundo.claves.length + 1)}`;
    mundo.claves.push(clave);
    return clave;
  },
}));
const accion = (nombre: string) => ({
  bind: (...ligadas: unknown[]) => {
    mundo.ligadas.push({ accion: nombre, args: ligadas });
    return () => Promise.resolve({ error: null });
  },
});
vi.mock("../../apps/web/app/s/app/acciones-de-carta-en-linea", () => ({
  guardarLosTextosAccion: accion("guardar"),
  estadoDeLaCartaAccion: accion("estado"),
}));
vi.mock("../../apps/web/servidor/platos-de-la-carta", () => ({
  cargarLosPlatos: (...args: unknown[]) => {
    mundo.pedidosDePlatos.push(args);
    return Promise.resolve(mundo.platos);
  },
}));
vi.mock("../../apps/web/app/s/app/acciones-de-platos-de-la-carta", () => ({
  moverElRenglonAccion: accion("mover"),
  guardarLaFotoDelPlatoAccion: accion("foto"),
  ocultarOMostrarElPlatoAccion: accion("ocultar"),
}));
vi.mock("../../apps/web/servidor/sesion", () => ({
  dependenciasDeSesion: {},
  empresaDelPedido: () =>
    Promise.resolve({
      puerta: { marca: { nombre: "Marca de prueba", hostDeApp: "app.ejemplo.test" } },
      entrada: {
        ok: true,
        dato: {
          tipo: "ENTRA",
          empresa: { nombre: "Empresa de prueba" },
          contexto: { id: "contexto" },
        },
      },
    }),
}));

const CARTA = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const SUCURSAL = "5c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
const PAGINA = "../../apps/web/app/s/app/(operacion)/catalogo/carta-en-linea/page";
const html = async (direccion: Record<string, string> = {}) => {
  const { default: Pagina } = (await import(/* @vite-ignore */ PAGINA)) as {
    default: (props: { searchParams: Promise<Record<string, string>> }) => Promise<unknown>;
  };
  return renderToStaticMarkup(
    (await Pagina({ searchParams: Promise.resolve(direccion) })) as ReactNode,
  );
};
const principal = (m: string) => /<main\b[^>]*>(.*)<\/main>/s.exec(m)?.[1] ?? "";
const texto = (m: string) =>
  principal(m)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
const h1 = (m: string) => [...m.matchAll(/<h1\b[^>]*>(.*?)<\/h1>/g)].map((x) => x[1]);
const dato = (carta: unknown, extra: Record<string, unknown> = {}): Respuesta<unknown> => ({
  ok: true,
  dato: {
    carta,
    direccion: carta === null ? null : "https://app.ejemplo.test/CODIGO",
    qrSvg:
      carta === null
        ? null
        : '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1"/></svg>',
    salen: 12,
    faltan: { sinPrecio: 2, sinSeccion: 0, desactivados: 1, ocultos: 0 },
    ...extra,
  },
});
const EXISTENTE = {
  id: CARTA,
  nombre: "Parador",
  rubro: "Parrilla",
  lugar: null,
  estado: "FUERA_DE_LINEA",
  version: 3,
  cara: "NOCHE",
  colorPropio: "#17562f",
  logo: "https://res.cloudinary.com/demo/image/upload/v1700000000/logos/parador.png",
};
const puede = (acciones: string[]) => {
  mundo.permisos = {
    ok: true,
    valor: { acciones, modulos: { activos: ["vidriera"], enSoloLectura: [] } },
  };
};
const TODOS = [
  "vidrieras.ver",
  "vidrieras.editar",
  "vidrieras.crear",
  "vidrieras.publicar_en_linea",
  "vidrieras.retirar_de_linea",
];

beforeEach(() => {
  Object.assign(mundo, {
    sucursal: SUCURSAL,
    llamadas: [],
    claves: [],
    ligadas: [],
    redirigido: null,
    respuesta: dato(EXISTENTE),
    // Sin `productos.ver` la lectura de los platos falla: no hay chips (solo la Portada de siempre).
    platos: { ok: false, error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") },
    pedidosDePlatos: [],
  });
  puede(TODOS);
});

describe("la página «Carta en línea»", () => {
  it("un solo h1, con la sucursal que fija el servidor y el host de la marca; sin sucursal manda a elegirla (nunca «todas»)", async () => {
    const marcado = await html();
    expect(h1(marcado)).toEqual(["Carta en línea"]);
    expect(mundo.llamadas).toEqual([[{ id: "contexto" }, SUCURSAL]]);
    mundo.sucursal = "";
    mundo.llamadas = [];
    await expect(html()).rejects.toThrow("REDIRECT");
    expect(mundo.redirigido).toBe("/sucursal");
    expect(mundo.llamadas).toEqual([]);
  });

  it("muestra el estado, el botón «Poner en línea», los tres campos con sus valores, la dirección, «Descargar QR», «No disponible», el contador y los motivos con cantidad", async () => {
    const marcado = await html();
    const t = texto(marcado);
    for (const esperado of [
      "Fuera de línea",
      "Poner en línea",
      "Dirección pública",
      "https://app.ejemplo.test/CODIGO",
      "Copiar",
      "Descargar QR",
      "No disponible",
      "Salen 12 productos",
      "Sin precio · 2",
      "Desactivado · 1",
    ])
      expect(t).toContain(esperado);
    expect(t).not.toContain("Sin sección ·");
    expect(marcado).toContain('value="Parador"');
    expect(marcado).toContain('value="Parrilla"');
    // La identidad guardada: la cara elegida, la paleta y el logo.
    expect(marcado).toMatch(/<input(?=[^>]*value="NOCHE")(?=[^>]*checked)[^>]*>/);
    expect(marcado).toMatch(/<option(?=[^>]*value="#17562f")(?=[^>]*selected)[^>]*>/);
    expect(marcado).toContain(
      'value="https://res.cloudinary.com/demo/image/upload/v1700000000/logos/parador.png"',
    );
    // Sin script, el enlace baja el SVG (el PNG lo arma el navegador al hidratar).
    expect(marcado).toMatch(/<a[^>]*download="qr-de-la-carta\.svg"[^>]*>Descargar QR<\/a>/);
  });

  it("liga a «Guardar» la carta, la sucursal mostrada y la versión vista, y a «Poner en línea» el ESTADO que pide (no alterna)", async () => {
    await html();
    expect(mundo.ligadas).toEqual([
      {
        accion: "guardar",
        args: [null, { cartaId: CARTA, sucursalId: SUCURSAL, versionEsperada: 3 }],
      },
      {
        accion: "estado",
        args: [
          null,
          { cartaId: CARTA, sucursalId: SUCURSAL, versionEsperada: 3, estado: "EN_LINEA" },
        ],
      },
    ]);
    mundo.ligadas = [];
    mundo.respuesta = dato({ ...EXISTENTE, estado: "EN_LINEA", version: 4 });
    expect(texto(await html())).toContain("Sacar de línea");
    expect(mundo.ligadas[1]).toEqual({
      accion: "estado",
      args: [
        null,
        { cartaId: CARTA, sucursalId: SUCURSAL, versionEsperada: 4, estado: "FUERA_DE_LINEA" },
      ],
    });
  });

  it("una carta nueva: sin estado ni botón de línea, una clave de creación NUEVA por apertura y versión en null; sin dirección", async () => {
    mundo.respuesta = dato(null);
    const t = texto(await html());
    expect(t).not.toContain("Poner en línea");
    expect(t).not.toContain("Dirección pública");
    expect(mundo.ligadas).toEqual([
      {
        accion: "guardar",
        args: [null, { cartaId: "clave-1", sucursalId: SUCURSAL, versionEsperada: null }],
      },
    ]);
    mundo.ligadas = [];
    await html();
    expect(mundo.ligadas[0]?.args).toEqual([
      null,
      { cartaId: "clave-2", sucursalId: SUCURSAL, versionEsperada: null },
    ]);
  });

  it("sin permiso para cambiar (un operador) los botones salen apagados; con permiso y productos, activos; sin productos que salgan, «Poner en línea» apagado", async () => {
    puede(["vidrieras.ver"]);
    const apagado = await html();
    expect(
      [...apagado.matchAll(/<button\b[^>]*disabled[^>]*>(.*?)<\/button>/g)].map((m) => m[1]),
    ).toEqual(expect.arrayContaining(["Poner en línea", "Guardar"]));
    puede(TODOS);
    const activo = await html();
    expect(activo).not.toMatch(/<button\b[^>]*disabled[^>]*>Poner en línea/);
    mundo.respuesta = dato(EXISTENTE, { salen: 0 });
    expect(await html()).toMatch(/<button\b[^>]*disabled[^>]*>Poner en línea/);
  });

  it("sin leer los permisos todo sale apagado (cierra); con un solo producto el contador va en singular", async () => {
    mundo.permisos = { ok: false, error: { codigo: "SIN_PERMISO" } };
    mundo.respuesta = dato(EXISTENTE, { salen: 1 });
    const marcado = await html();
    expect(texto(marcado)).toContain("Sale 1 producto");
    expect(marcado).toMatch(/<button\b[^>]*disabled[^>]*>Poner en línea/);
    expect(marcado).toMatch(/<button\b[^>]*disabled[^>]*>Guardar/);
  });

  it("si el servidor rechaza la lectura (módulo en desarrollo, hoy) sale su motivo y ningún dato", async () => {
    mundo.respuesta = { ok: false, error: errorDeCodigo("MODULO_EN_DESARROLLO") };
    const marcado = await html();
    expect(h1(marcado)).toEqual(["Carta en línea"]);
    expect(texto(marcado)).not.toContain("Parador");
    expect(mundo.ligadas).toEqual([]);
  });

  describe("por partes (DEC-CAT-048)", () => {
    const SECCION = "7e2a1b3c-4d5e-4f60-8a1b-2c3d4e5f6a7b";
    const PRODUCTO = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
    const FAMILIA = "1f2e3d4c-5b6a-4978-8a69-5b4c3d2e1f0a";
    const PLATOS = {
      ok: true,
      dato: {
        secciones: [{ id: SECCION, nombre: "Entradas", cantidad: 2 }],
        sinSeccion: 0,
        elegida: {
          seccionId: SECCION,
          versionDelOrden: 5,
          renglones: [
            { tipo: "FAMILIA", id: FAMILIA, nombre: "Empanadas" },
            {
              tipo: "PRODUCTO",
              id: PRODUCTO,
              nombre: "Provoleta",
              version: 7,
              precio: "$ 6.800",
              oculto: true,
              foto: null,
              fotoVisible: true,
            },
          ],
        },
      },
    };

    it("en la Portada: los chips (Portada actual, la sección con su cantidad, Nueva sección), «Ver» y la Portada de siempre; pide los platos sin sección elegida", async () => {
      mundo.platos = { ...PLATOS, dato: { ...PLATOS.dato, elegida: null } };
      const marcado = await html();
      expect(mundo.pedidosDePlatos).toEqual([[{ id: "contexto" }, { sucursalId: SUCURSAL }]]);
      expect(marcado).toMatch(
        /<a[^>]*href="\/catalogo\/carta-en-linea"[^>]*aria-current="page"[^>]*>Portada<\/a>/,
      );
      expect(marcado).toContain(`href="/catalogo/carta-en-linea?seccion=${SECCION}"`);
      expect(texto(marcado)).toContain("Entradas 2");
      expect(marcado).toContain('href="/catalogo/secciones/nueva"');
      expect(marcado).toMatch(
        /<a[^>]*href="https:\/\/app\.ejemplo\.test\/CODIGO"[^>]*target="_blank"[^>]*>Ver<\/a>/,
      );
      expect(texto(marcado)).toContain("Salen 12 productos");
    });

    it("en una sección: su lista (sin la Portada), y liga a ↑/↓ la sección, la versión de su orden y la lista como se ve; a la hoja, el producto, su versión y el ESTADO que pide", async () => {
      mundo.platos = PLATOS;
      const marcado = await html({ seccion: SECCION });
      expect(mundo.pedidosDePlatos).toEqual([
        [{ id: "contexto" }, { sucursalId: SUCURSAL, seccionId: SECCION }],
      ]);
      const t = texto(marcado);
      expect(t).toContain("Provoleta");
      expect(t).toContain("$ 6.800");
      expect(t).toContain("Oculto");
      expect(t).toContain("Agregar producto");
      expect(t).not.toContain("Salen 12 productos");
      expect(marcado).toMatch(/<a[^>]*aria-current="page"[^>]*>Entradas/);
      expect(mundo.ligadas.filter((l) => l.accion !== "guardar" && l.accion !== "estado")).toEqual([
        {
          accion: "mover",
          args: [
            null,
            {
              seccionId: SECCION,
              versionDelOrden: 5,
              renglones: [
                { tipo: "FAMILIA", id: FAMILIA },
                { tipo: "PRODUCTO", id: PRODUCTO },
              ],
            },
          ],
        },
        { accion: "foto", args: [null, { productoId: PRODUCTO, versionEsperada: 7 }] },
        // Está oculto: el botón pide MOSTRARLO (no alterna).
        { accion: "ocultar", args: [null, PRODUCTO, false] },
      ]);
    });

    it("los sin sección: se pide con `null`, sin flechas ni «Agregar producto»", async () => {
      mundo.platos = {
        ok: true,
        dato: {
          ...PLATOS.dato,
          sinSeccion: 1,
          elegida: {
            seccionId: null,
            versionDelOrden: null,
            renglones: [PLATOS.dato.elegida.renglones[1]],
          },
        },
      };
      const marcado = await html({ seccion: "sin" });
      expect(mundo.pedidosDePlatos[0]?.[1]).toEqual({ sucursalId: SUCURSAL, seccionId: null });
      expect(marcado).not.toContain("Subir");
      expect(texto(marcado)).not.toContain("Agregar producto");
      expect(mundo.ligadas.map((l) => l.accion)).not.toContain("mover");
    });

    it("sin poder leer los platos (sin `productos.ver`) no hay chips: solo la Portada", async () => {
      const marcado = await html({ seccion: SECCION });
      expect(marcado).not.toContain("aria-current");
      expect(texto(marcado)).toContain("Salen 12 productos");
    });
  });
});
