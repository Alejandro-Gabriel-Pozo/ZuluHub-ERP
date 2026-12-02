import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ClaveDeTexto } from "../../src/capacidades/vocabulario/catalogo";
import { describe, expect, it, vi } from "vitest";
import type * as SucursalElegida from "../../apps/web/servidor/sucursal-elegida";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * `pantallaDeOperacion` y `conTitulo` de verdad (la guarda y el armazón reales): el título de la pantalla es el único `h1`.
 * Previene: dos títulos en la pantalla (el genérico del armazón y el real como `h2`), o que inicio y cuenta pierdan el suyo.
 * Solo se simula lo externo: la sesión, la puerta y la empresa.
 */
vi.mock("server-only", () => ({}));
// La sucursal de la barra (dueño, 02/12/2026) sale de otra consulta: cada prueba dice qué sucursales hay (por defecto, ninguna que mostrar).
type RespuestaDeSucursales = { ok: boolean; dato?: unknown };
const sucursales = vi.hoisted((): { respuesta: RespuestaDeSucursales } => ({
  respuesta: { ok: true, dato: { elegibles: [], efectiva: "" } },
}));
vi.mock("../../apps/web/servidor/sucursal-elegida", async (importOriginal) => ({
  ...(await importOriginal<typeof SucursalElegida>()),
  sucursalDelPedido: () => Promise.resolve(sucursales.respuesta),
}));
// La barra pide los permisos de la persona (`permisosDelActor`): acá ve «Comprobantes» (el filtro se prueba en `modulos-de-la-barra.test.ts`).
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        Promise.resolve({
          ok: true,
          valor: {
            acciones: ["comprobantes.ver"],
            modulos: { activos: ["facturacion"], enSoloLectura: [] },
          },
        }),
    }),
  },
}));
vi.mock("../../apps/web/servidor/sesion", () => ({
  // Sin lecturas compartidas: cada consulta abre la suya (la página las pide igual).
  dependenciasDeSesion: {},
  empresaDelPedido: () =>
    Promise.resolve({
      puerta: { marca: { nombre: "Marca de prueba" } },
      entrada: {
        ok: true,
        dato: { tipo: "ENTRA", empresa: { nombre: "Empresa de prueba" }, contexto: {} },
      },
    }),
}));

// Con ruta en una variable: el `tsc` de la raíz (sin DOM) no sigue la guarda hasta los componentes de cliente.
const cargar = (): Promise<{
  conTitulo: (titulo: string, cuerpo: ReactNode) => unknown;
  pantallaDeOperacion: (
    opciones: { titulo: ClaveDeTexto; actual?: "inicio" | "cuenta" },
    contenido: () => unknown,
  ) => Promise<ReactNode>;
}> => {
  const ruta = "../../apps/web/pantallas/operacion";
  return import(/* @vite-ignore */ ruta);
};

const h1s = (marcado: string): string[] =>
  [...marcado.matchAll(/<h1\b[^>]*>(.*?)<\/h1>/g)].map((m) => m[1] as string);

describe("pantallaDeOperacion y conTitulo", () => {
  it("con conTitulo, el único h1 es el título real y el cuerpo se ve", async () => {
    const { conTitulo, pantallaDeOperacion } = await cargar();
    const arbol = await pantallaDeOperacion({ titulo: "fiscal.pantalla.titulo" }, () =>
      conTitulo("Factura B 00001-00001234", createElement("p", null, "cuerpo del detalle")),
    );
    const marcado = renderToStaticMarkup(arbol);
    expect(h1s(marcado)).toEqual(["Factura B 00001-00001234"]);
    expect(marcado).toContain("<p>cuerpo del detalle</p>");
  });

  it("sin conTitulo, el h1 es el de la clave del catálogo (el genérico «Comprobante»)", async () => {
    const { pantallaDeOperacion } = await cargar();
    const arbol = await pantallaDeOperacion({ titulo: "fiscal.pantalla.titulo" }, () =>
      createElement("p", null, "cuerpo"),
    );
    expect(h1s(renderToStaticMarkup(arbol))).toEqual(["Comprobante"]);
  });

  it.each([
    ["inicio.titulo", "inicio", "Inicio"],
    ["cuenta.titulo", "cuenta", "Cuenta"],
  ] as const)(
    "%s mantiene su título del catálogo y su cuerpo, y marca su destino como actual",
    async (clave, actual, titulo) => {
      const { pantallaDeOperacion } = await cargar();
      const arbol = await pantallaDeOperacion({ titulo: clave, actual }, async () =>
        Promise.resolve(createElement("p", null, `cuerpo de ${actual}`)),
      );
      const marcado = renderToStaticMarkup(arbol);
      expect(h1s(marcado)).toEqual([titulo]);
      expect(marcado).toContain(`<p>cuerpo de ${actual}</p>`);
      expect(marcado.match(/aria-current="page"/g)).toHaveLength(1);
    },
  );

  it("sin destino actual (la pantalla de un módulo) ningún destino fijo queda marcado", async () => {
    const { pantallaDeOperacion } = await cargar();
    const arbol = await pantallaDeOperacion({ titulo: "fiscal.pantalla.titulo" }, () =>
      createElement("p", null, "cuerpo"),
    );
    expect(renderToStaticMarkup(arbol)).not.toContain("aria-current");
  });

  describe("la sucursal en la barra", () => {
    const armar = async (): Promise<string> => {
      const { pantallaDeOperacion } = await cargar();
      const arbol = await pantallaDeOperacion({ titulo: "inicio.titulo", actual: "inicio" }, () =>
        createElement("p", null, "cuerpo"),
      );
      return renderToStaticMarkup(arbol);
    };
    const poner = (elegibles: { id: string; nombre: string; activa: boolean }[], efectiva = "") => {
      sucursales.respuesta = { ok: true, dato: { elegibles, efectiva } };
    };
    const centro = { id: "s-1", nombre: "Centro", activa: true };
    const norte = { id: "s-2", nombre: "Norte", activa: true };

    it("sin sucursales que listar no se dibuja la fila y la pantalla sale igual", async () => {
      poner([]);
      const marcado = await armar();
      expect(marcado).not.toContain("Sucursal:");
      expect(marcado).toContain("<p>cuerpo</p>");
    });

    it("con una sola es solo el nombre, sin botón para cambiar", async () => {
      poner([centro], "s-1");
      const marcado = await armar();
      expect(marcado).toContain("Sucursal:");
      expect(marcado).toContain("Centro");
      expect(marcado).not.toContain("aria-haspopup");
    });

    it("con varias, la elegida es un botón que abre la lista", async () => {
      poner([centro, norte], "s-2");
      const marcado = await armar();
      expect(marcado).toContain("Sucursal:");
      expect(marcado).toContain("Norte");
      expect(marcado).toContain('aria-haspopup="dialog"');
    });

    it("con varias y ninguna elegida pide elegir, nunca dice «todas»", async () => {
      poner([centro, norte], "");
      const marcado = await armar();
      expect(marcado).toContain("Elegí una sucursal");
      expect(marcado.toLowerCase()).not.toContain("todas");
    });

    it("si la consulta falla, no hay fila y la pantalla sale igual (todo nace cerrado)", async () => {
      sucursales.respuesta = { ok: false };
      const marcado = await armar();
      expect(marcado).not.toContain("Sucursal:");
      expect(marcado).toContain("<p>cuerpo</p>");
    });
  });
});
