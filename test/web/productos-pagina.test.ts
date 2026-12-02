import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as SucursalElegida from "../../apps/web/servidor/sucursal-elegida";
import { errorDeCodigo, type Respuesta } from "../../src/capacidades/experiencia/respuesta";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * La página de la lista de productos (A1, T1): lee los filtros y la página de la dirección, pide la lista al servidor con el contexto de la empresa y SOLO con lo que la
 * dirección declara (una clase o un estado desconocido vuelve a «Todos»), y pinta cada situación con su texto del catálogo: la lista, la lista vacía («Sin resultados») y los errores
 * (el del guard con su motivo; el inesperado con la referencia y sin el código crudo). Un solo `h1`, el del armazón. Sin entrada en la barra: se llega por la dirección.
 */
vi.mock("server-only", () => ({}));
// La sucursal de la barra (dueño, 02/12/2026) sale de otra consulta: acá no hay sucursales que mostrar.
vi.mock("../../apps/web/servidor/sucursal-elegida", async (importOriginal) => ({
  ...(await importOriginal<typeof SucursalElegida>()),
  sucursalDelPedido: () =>
    Promise.resolve({ ok: true, dato: { elegibles: [], elegida: null, efectiva: "" } }),
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        permisos.falla
          ? Promise.reject(new Error("la base no responde"))
          : Promise.resolve({
              ok: true,
              valor: {
                acciones: permisos.acciones,
                modulos: { activos: permisos.activos, enSoloLectura: permisos.soloLectura },
              },
            }),
    }),
  },
}));
const permisos = vi.hoisted(
  (): { acciones: string[]; activos: string[]; soloLectura: string[]; falla: boolean } => ({
    acciones: ["productos.ver"],
    activos: ["catalogo"],
    soloLectura: [],
    falla: false,
  }),
);
const servidor = vi.hoisted(
  (): { llamadas: { contexto: unknown; entrada: unknown }[]; respuesta: unknown } => ({
    llamadas: [],
    respuesta: null,
  }),
);
vi.mock("../../apps/web/servidor/productos", () => ({
  cargarLosProductos: (contexto: unknown, entrada: unknown) => {
    servidor.llamadas.push({ contexto, entrada });
    return Promise.resolve(servidor.respuesta);
  },
}));
// C2: dónde está oculto cada producto (la marca y el filtro «Oculto»); aquí, ninguno. La lectura de ocultos tiene sus propias pruebas.
vi.mock("../../apps/web/servidor/ocultar", () => ({
  cargarLosOcultos: () => Promise.resolve({ ok: true, dato: [] }),
}));
vi.mock("../../apps/web/servidor/sesion", () => ({
  dependenciasDeSesion: {},
  empresaDelPedido: () =>
    Promise.resolve({
      puerta: { marca: { nombre: "Marca de prueba" } },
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

const RUTA = "../../apps/web/app/s/app/(operacion)/catalogo/productos/page";
const cargar = (): Promise<{
  default: (p: {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
  }) => Promise<unknown>;
}> => import(/* @vite-ignore */ RUTA);

const html = async (params: Record<string, string | string[] | undefined> = {}) => {
  const { default: Pagina } = await cargar();
  return renderToStaticMarkup(
    (await Pagina({ searchParams: Promise.resolve(params) })) as ReactNode,
  );
};
const texto = async (params?: Record<string, string | string[] | undefined>) =>
  (await html(params)).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const responde = (r: Respuesta<unknown>) => {
  servidor.respuesta = r;
};
const PAGINA = {
  productos: [
    {
      id: "a1",
      nombre: "Milanesa napolitana",
      claseDeUso: "VENDIBLE",
      estado: "ACTIVO",
      seccion: "Platos principales",
      precio: { tipo: "EMPRESA", importe: "9000.00" },
    },
    {
      id: "a2",
      nombre: "Harina 000",
      claseDeUso: "MATERIA_PRIMA",
      estado: "DESACTIVADO",
      seccion: null,
      precio: null,
    },
  ],
  siguiente: "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b:harina 000",
};

describe("la página de la lista de productos", () => {
  beforeEach(() => {
    servidor.llamadas = [];
    permisos.acciones = ["productos.ver"];
    permisos.activos = ["catalogo"];
    permisos.soloLectura = [];
    permisos.falla = false;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    responde({ ok: true, dato: PAGINA });
  });

  it("«Nuevo producto» sale solo con productos.crear y lleva a la pantalla del alta", async () => {
    permisos.acciones = ["productos.ver", "productos.crear"];
    const marcado = await html();
    expect(
      /<a[^>]*href="\/catalogo\/productos\/nuevo"[^>]*>[^<]*Nuevo producto/.test(marcado),
    ).toBe(true);
  });

  it("sin productos.crear, con el módulo en solo lectura o con los permisos sin poder leerse, no hay «Nuevo producto»", async () => {
    expect(await texto()).not.toContain("Nuevo producto");
    // El servidor no devuelve las acciones que crean de un módulo en solo lectura.
    permisos.acciones = ["productos.ver"];
    permisos.activos = [];
    permisos.soloLectura = ["catalogo"];
    expect(await texto()).not.toContain("Nuevo producto");
    permisos.soloLectura = [];
    permisos.activos = ["catalogo"];
    permisos.acciones = ["productos.ver", "productos.crear"];
    permisos.falla = true;
    expect(await html()).not.toContain("/catalogo/productos/nuevo");
  });

  it("un solo h1 «Productos», los filtros y una fila por producto con su marca, su clase y su precio", async () => {
    const marcado = await html();
    expect([...marcado.matchAll(/<h1\b[^>]*>(.*?)<\/h1>/g)].map((m) => m[1])).toEqual([
      "Productos",
    ]);
    const t = await texto();
    expect(t).toContain("Buscar");
    expect(t).toContain("¿Qué es?");
    expect(t).toContain("Milanesa napolitana");
    expect(t).toContain("$ 9.000,00");
    expect(t).toContain("Harina 000");
    expect(t).toContain("Desactivado");
    expect(t).toContain("Página siguiente");
  });

  it("cada fila dice «clase · sección»; vendible sin sección, «clase · —» con el guion oculto al lector; no vendible, solo la clase", async () => {
    responde({
      ok: true,
      dato: {
        ...PAGINA,
        productos: [
          ...PAGINA.productos,
          {
            id: "a3",
            nombre: "Gaseosa",
            claseDeUso: "REVENTA",
            estado: "ACTIVO",
            seccion: null,
            precio: { tipo: "SIN_PRECIO" },
          },
        ],
      },
    });
    const t = await texto();
    expect(t).toContain("Producto vendible · Platos principales");
    expect(t).toContain("Materia prima");
    expect(t).not.toContain("Materia prima ·");
    expect(t).toContain("Reventa · —");
    expect(await html()).toContain('<span aria-hidden="true"> · —</span>');
    expect(t.match(/—/g)).toHaveLength(1);
    expect(t).not.toContain("Sin resultados");
  });

  it("pide la lista con el contexto del servidor y lo que dice la dirección", async () => {
    await html({ texto: " mila ", clase: "VENDIBLE", estado: "FALTA_COMPLETAR", despues: "x:y" });
    expect(servidor.llamadas).toEqual([
      {
        contexto: { id: "contexto" },
        entrada: { texto: "mila", clase: "VENDIBLE", estado: "FALTA_COMPLETAR", despues: "x:y" },
      },
    ]);
  });

  it("sin nada en la dirección pide todo; una clase o un estado desconocido vuelve a «Todos»", async () => {
    await html();
    await html({ clase: "SERVICIO", estado: "BORRADO" });
    expect(servidor.llamadas.map((l) => l.entrada)).toEqual([
      { texto: "", clase: "", estado: "", despues: "" },
      { texto: "", clase: "", estado: "", despues: "" },
    ]);
  });

  it("los filtros de la dirección quedan puestos en el formulario", async () => {
    const marcado = await html({ texto: "mila", clase: "VENDIBLE", estado: "ACTIVO" });
    expect(marcado).toContain('value="mila"');
    expect(marcado).toMatch(/<option value="VENDIBLE" selected/);
    expect(marcado).toMatch(/<option value="ACTIVO" selected/);
  });

  it("«Página siguiente» conserva los filtros y lleva la clave de la consulta", async () => {
    const marcado = await html({ clase: "INSUMO" });
    const href = /<a[^>]*href="([^"]+)"[^>]*>Página siguiente/.exec(marcado)?.[1] ?? "";
    const url = new URL(href.replace(/&amp;/g, "&"), "https://app.ejemplo.test");
    expect(url.pathname).toBe("/catalogo/productos");
    expect(url.searchParams.get("clase")).toBe("INSUMO");
    expect(url.searchParams.get("despues")).toBe(PAGINA.siguiente);
  });

  it("la última página no ofrece «Página siguiente»", async () => {
    responde({ ok: true, dato: { ...PAGINA, siguiente: null } });
    expect(await texto()).not.toContain("Página siguiente");
  });

  it("una lista vacía dice «Sin resultados», sin tarjetas y con los filtros", async () => {
    responde({ ok: true, dato: { productos: [], siguiente: null } });
    const t = await texto();
    expect(t).toContain("Buscar");
    expect(t).toContain("Sin resultados");
    expect(await html()).not.toMatch(/_tarjeta_/);
    expect(t).not.toContain("Página siguiente");
  });

  it("una búsqueda sin coincidencias dice «Sin resultados» y deja el texto buscado en el formulario", async () => {
    responde({ ok: true, dato: { productos: [], siguiente: null } });
    const marcado = await html({ texto: "zzz" });
    expect(marcado).toContain('value="zzz"');
    expect(await texto({ texto: "zzz" })).toContain("Sin resultados");
  });

  it("con un error no se dice «Sin resultados»", async () => {
    responde({ ok: false, error: errorDeCodigo("MODULO_EN_DESARROLLO") });
    expect(await texto()).not.toContain("Sin resultados");
  });

  it("el motivo del guard (el módulo en desarrollo) sale con su texto y sin lista", async () => {
    responde({ ok: false, error: errorDeCodigo("MODULO_EN_DESARROLLO") });
    const marcado = await html();
    expect(marcado).not.toMatch(/_tarjeta_/);
    expect(marcado).not.toContain("MODULO_EN_DESARROLLO");
    expect(await texto()).toContain("Esta función todavía está en desarrollo.");
  });

  it("un fallo inesperado sale con su referencia y sin el código crudo", async () => {
    responde({ ok: false, error: { ...errorDeCodigo("ERROR_INTERNO"), referencia: "PD-ABC123" } });
    const t = await texto();
    expect(t).toContain("PD-ABC123");
    expect(t).not.toContain("ERROR_INTERNO");
  });
});
