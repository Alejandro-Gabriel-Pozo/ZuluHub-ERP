import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as SucursalElegida from "../../apps/web/servidor/sucursal-elegida";
import { errorDeCodigo, type Respuesta } from "../../src/capacidades/experiencia/respuesta";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * Las tres páginas de «Comprobantes de venta cargados» (CVC-3a-2): la anfitriona provisoria con «Administrar», «Puntos de venta externos» y «Conceptos». Cada una pide al servidor con el contexto de la empresa, liga a las
 * acciones lo que la persona vio (el id de ESTE intento de alta, el emisor, o el concepto y su versión) y pinta cada situación con textos del catálogo. Los tres roles las ven (`ventas_cargadas.ver`); solo quien administra ve
 * los formularios y los botones (el operador, de solo lectura); sin `ver`, con el módulo cerrado o sin poder leer los permisos, el genérico y nada más. Un solo `h1`.
 */
vi.mock("server-only", () => ({}));
const mundo = vi.hoisted(
  (): {
    acciones: string[] | null;
    llamadas: { que: string; args: unknown[] }[];
    puntos: unknown;
    conceptos: unknown;
    emisores: unknown;
    sucursales: unknown;
    ids: string[];
    ligadas: { accion: string; args: unknown[] }[];
  } => ({
    acciones: [],
    llamadas: [],
    puntos: null,
    conceptos: null,
    emisores: null,
    sucursales: null,
    ids: [],
    ligadas: [],
  }),
);
vi.mock("../../apps/web/servidor/sucursal-elegida", async (importOriginal) => ({
  ...(await importOriginal<typeof SucursalElegida>()),
  sucursalDelPedido: () =>
    Promise.resolve({ ok: true, dato: { elegibles: [], elegida: null, efectiva: "" } }),
  sucursalesAbiertasParaElegir: (...args: unknown[]) => {
    mundo.llamadas.push({ que: "sucursales", args });
    return Promise.resolve(mundo.sucursales);
  },
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        Promise.resolve(
          mundo.acciones === null
            ? { ok: false }
            : {
                ok: true,
                valor: {
                  acciones: mundo.acciones,
                  modulos: { activos: ["venta_sin_emision"], enSoloLectura: [] },
                },
              },
        ),
    }),
  },
}));
vi.mock("../../apps/web/servidor/ventas-cargadas", () => ({
  cargarLosPuntosDeVentaExternos: (...args: unknown[]) => {
    mundo.llamadas.push({ que: "puntos", args });
    return Promise.resolve(mundo.puntos);
  },
  cargarLosConceptosDeVentaCargada: (...args: unknown[]) => {
    mundo.llamadas.push({ que: "conceptos", args });
    return Promise.resolve(mundo.conceptos);
  },
  cargarLosEmisoresParaElAlta: (...args: unknown[]) => {
    mundo.llamadas.push({ que: "emisores", args });
    return Promise.resolve(mundo.emisores);
  },
  nuevoIdDeAltaDeVentaCargada: () => {
    const id = `id-${String(mundo.ids.length + 1)}`;
    mundo.ids.push(id);
    return id;
  },
}));
const accion = (nombre: string) => ({
  bind: (...ligadas: unknown[]) => {
    mundo.ligadas.push({ accion: nombre, args: ligadas });
    return () => Promise.resolve({ error: null });
  },
});
vi.mock("../../apps/web/app/s/app/acciones-de-ventas-cargadas", () => ({
  darDeAltaElPuntoAccion: accion("punto"),
  crearConceptoAccion: accion("concepto"),
  desactivarConceptoAccion: accion("desactivar"),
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

import { textosDeVentasCargadas } from "../../apps/web/ui/plantillas/ventas-cargadas/textos-de-ventas-cargadas";

const P1 = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const P2 = "7d2e1f00-1111-4222-8333-944455556666";
const E1 = "5a5a5a5a-1111-4222-8333-444455556666";
const S1 = "9a9a9a9a-1111-4222-8333-444455556666";
const K1 = "1a1a1a1a-1111-4222-8333-444455556666";
const K2 = "2b2b2b2b-1111-4222-8333-444455556666";
const K3 = "3c3c3c3c-1111-4222-8333-444455556666";
const RAIZ = "../../apps/web/app/s/app/(operacion)/ventas-cargadas";
type Pagina = () => Promise<unknown>;
const html = async (ruta: string) => {
  const { default: Pagina } = (await import(/* @vite-ignore */ `${RAIZ}${ruta}`)) as {
    default: Pagina;
  };
  return renderToStaticMarkup((await Pagina()) as ReactNode);
};
const h1 = (marcado: string) => [...marcado.matchAll(/<h1\b[^>]*>(.*?)<\/h1>/g)].map((m) => m[1]);
const ok = <D>(dato: D): Respuesta<D> => ({ ok: true, dato });
const VER = ["ventas_cargadas.ver"];
const GERENTE = [
  ...VER,
  "ventas_cargadas.administrar_puntos_de_venta",
  "ventas_cargadas.administrar_conceptos",
];

beforeEach(() => {
  Object.assign(mundo, {
    acciones: GERENTE,
    llamadas: [],
    ids: [],
    ligadas: [],
    puntos: ok([
      {
        id: P1,
        numero: 3,
        emisorId: E1,
        sucursalId: S1,
        activo: true,
        version: 1,
        numerosIniciales: [
          { tipo: "FACTURA_A", numero: 10 },
          { tipo: "FACTURA_C", numero: 99 },
        ],
      },
      {
        id: P2,
        numero: 1,
        emisorId: E1,
        sucursalId: S1,
        activo: false,
        version: 4,
        numerosIniciales: [],
      },
    ]),
    conceptos: ok([
      { id: K1, nombre: "Alquiler de salón", alicuotaPorDefecto: "10.5", activo: true, version: 3 },
      { id: K2, nombre: "Desayuno", alicuotaPorDefecto: "21", activo: true, version: 1 },
      { id: K3, nombre: "Vario", alicuotaPorDefecto: "0", activo: false, version: 2 },
    ]),
    emisores: ok([{ id: E1, cuit: "30712345678", esPrincipal: true, activo: true }]),
    sucursales: ok([{ id: S1, nombre: "Centro", activa: true }]),
  });
});

describe("la página anfitriona «Comprobantes de venta cargados»", () => {
  it("un solo h1; solo el botón «Administrar» (sin lista ni otro texto) con ver; el panel arranca cerrado", async () => {
    mundo.acciones = VER;
    const marcado = await html("/page");
    expect(h1(marcado)).toEqual(["Comprobantes de venta cargados"]);
    expect(marcado).toContain(">Administrar<");
    expect(marcado.match(/<button/g)).toHaveLength(1);
    expect(marcado).not.toContain("<form");
    expect(marcado).not.toContain("<table");
  });

  it("sin `ventas_cargadas.ver` (o con el módulo cerrado) sale el «sin permiso» de la plataforma y no hay botón", async () => {
    mundo.acciones = [];
    const marcado = await html("/page");
    expect(marcado).toContain("No tenés permiso para hacer esto.");
    expect(marcado).not.toContain("Administrar");
  });

  it("si no se pueden leer los permisos, no se muestra el botón (fail closed)", async () => {
    mundo.acciones = null;
    const marcado = await html("/page");
    expect(marcado).not.toContain("Administrar");
  });
});

describe("la página «Puntos de venta externos»", () => {
  it("el gerente ve el alta (número, sucursal y los cuatro números iniciales) y la lista con los activos primero", async () => {
    const marcado = await html("/puntos-de-venta/page");
    expect(h1(marcado)).toEqual(["Puntos de venta externos"]);
    expect(marcado).toContain("Alta de punto de venta externo");
    expect(marcado).toMatch(/<label[^>]*>Número del punto de venta externo<\/label>/);
    expect(marcado).toMatch(/<input[^>]*name="numero"/);
    expect(marcado).toMatch(/<select[^>]*name="sucursal"/);
    expect(marcado).toContain("Cada punto de venta pertenece a una sola sucursal.");
    for (const tipo of ["FACTURA_A", "FACTURA_B", "NOTA_CREDITO_A", "NOTA_DEBITO_A"]) {
      expect(marcado).toMatch(new RegExp(`name="inicial-${tipo}"`));
    }
    for (const rotulo of [
      "Número inicial · Factura A",
      "Número inicial · Factura B",
      "Número inicial · Nota de crédito A",
      "Número inicial · Nota de débito A",
    ]) {
      expect(marcado).toContain(rotulo);
    }
    expect(marcado).toContain("30-71234567-8");
    const numeros = [...marcado.matchAll(/<span class="[^"]*nombre[^"]*">([^<]*)<\/span>/g)].map(
      (m) => m[1],
    );
    expect(numeros).toEqual(["00003", "00001"]);
    expect(marcado).toContain("Activo");
    expect(marcado).toContain("Desactivado");
  });

  it("de un punto solo se dibujan los tipos que la pantalla ofrece (la Factura C no aparece)", async () => {
    const marcado = await html("/puntos-de-venta/page");
    const fila = marcado.split("<li").find((f) => f.includes("00003")) ?? "";
    expect(fila).toContain("Número inicial · Factura A");
    expect(fila).not.toContain("Factura C");
  });

  it("pide la lista con el contexto del servidor, fija UN id de alta por apertura y liga el id y el emisor a la acción", async () => {
    await html("/puntos-de-venta/page");
    expect(mundo.llamadas.find((l) => l.que === "puntos")?.args).toEqual([{ id: "contexto" }]);
    expect(mundo.ligadas).toEqual([{ accion: "punto", args: [null, "id-1", E1] }]);
    await html("/puntos-de-venta/page");
    expect(mundo.ligadas.map((l) => l.args)).toEqual([
      [null, "id-1", E1],
      [null, "id-2", E1],
    ]);
  });

  it("el operador ve la lista de solo lectura: sin formulario, sin botones, sin pedir emisores ni sucursales", async () => {
    mundo.acciones = VER;
    const marcado = await html("/puntos-de-venta/page");
    expect(marcado).toContain("00003");
    expect(marcado).not.toContain("<form");
    expect(marcado).not.toContain("<button");
    expect(marcado).not.toContain("Alta de punto de venta externo");
    expect(mundo.llamadas.map((l) => l.que)).toEqual(["puntos"]);
    expect(mundo.ligadas).toEqual([]);
  });

  it("sin emisor activo o sin sucursal abierta no se ofrece el alta (solo lectura)", async () => {
    mundo.emisores = ok([]);
    expect(await html("/puntos-de-venta/page")).not.toContain("<form");
    mundo.emisores = ok([{ id: E1, cuit: "30712345678", esPrincipal: true, activo: true }]);
    mundo.sucursales = ok([]);
    expect(await html("/puntos-de-venta/page")).not.toContain("<form");
  });

  it("sin permiso de mirar (la lectura rechaza) sale el genérico y ningún formulario", async () => {
    mundo.puntos = { ok: false, error: errorDeCodigo("VENTA_SIN_EMISION_ACCION_NO_PERMITIDA") };
    const marcado = await html("/puntos-de-venta/page");
    expect(marcado).toContain("Esta acción no está permitida");
    expect(marcado).not.toContain("<form");
  });

  it("una lista vacía no lleva texto (no hay uno aprobado)", async () => {
    mundo.puntos = ok([]);
    mundo.acciones = VER;
    const marcado = await html("/puntos-de-venta/page");
    expect(marcado).toMatch(/<ul[^>]*aria-label="Puntos de venta externos"[^>]*><\/ul>/);
    expect(marcado).not.toMatch(/Todavía|Creá/);
  });
});

describe("la página «Conceptos»", () => {
  it("el gerente ve «Nuevo concepto» con «Guardar» apagado, la alícuota y la lista con los activos primero", async () => {
    const marcado = await html("/conceptos/page");
    expect(h1(marcado)).toEqual(["Conceptos"]);
    expect(marcado).toMatch(/<label[^>]*>Nuevo concepto<\/label>/);
    expect(marcado).toMatch(/<input[^>]*name="nombre"[^>]*value=""/);
    expect(marcado).toMatch(/<label[^>]*>Alícuota por defecto<\/label>/);
    expect(marcado).toMatch(/<select[^>]*name="alicuota"/);
    expect(marcado).toMatch(/<button[^>]*disabled[^>]*>Guardar/);
    expect(marcado).toContain("Conceptos de la empresa");
    const nombres = [...marcado.matchAll(/<span class="[^"]*nombre[^"]*">([^<]*)<\/span>/g)].map(
      (m) => m[1],
    );
    expect(nombres).toEqual(["Alquiler de salón", "Desayuno", "Vario"]);
  });

  it("cada concepto lleva su «Alícuota por defecto» con el valor del catálogo, sin repetir el «%»", async () => {
    const marcado = await html("/conceptos/page");
    expect(marcado).toContain("Alícuota por defecto 10,5 %");
    expect(marcado).toContain("Alícuota por defecto 21 %");
    expect(marcado).not.toMatch(/%\s*%/);
  });

  it("«Desactivar» en cada concepto activo; el desactivado queda a la vista con «Desactivado» y sin botón", async () => {
    const marcado = await html("/conceptos/page");
    expect(marcado.match(/>Desactivar</g)).toHaveLength(2);
    const fila = marcado.split("<li").find((f) => f.includes("Vario")) ?? "";
    expect(fila).toContain("Desactivado");
    expect(fila).not.toContain("<button");
  });

  it("fija UN id de alta por apertura y liga a cada «Desactivar» el concepto y la versión que se vieron", async () => {
    await html("/conceptos/page");
    expect(mundo.ligadas.filter((l) => l.accion === "concepto")).toEqual([
      { accion: "concepto", args: [null, "id-1"] },
    ]);
    expect(mundo.ligadas.filter((l) => l.accion === "desactivar").map((l) => l.args)).toEqual([
      [null, K1, 3],
      [null, K2, 1],
    ]);
    await html("/conceptos/page");
    expect(mundo.ligadas.filter((l) => l.accion === "concepto").map((l) => l.args)).toEqual([
      [null, "id-1"],
      [null, "id-2"],
    ]);
  });

  it("el operador ve la lista de solo lectura: sin «Nuevo concepto», sin «Guardar» y sin «Desactivar»", async () => {
    mundo.acciones = VER;
    const marcado = await html("/conceptos/page");
    expect(marcado).toContain("Alquiler de salón");
    expect(marcado).not.toContain("<form");
    expect(marcado).not.toContain("<button");
    expect(mundo.ligadas).toEqual([]);
  });

  it("la lista vacía dice «Todavía no hay conceptos. Creá el primero.» solo a quien puede crearlos", async () => {
    mundo.conceptos = ok([]);
    expect(await html("/conceptos/page")).toContain("Todavía no hay conceptos. Creá el primero.");
    mundo.acciones = VER;
    expect(await html("/conceptos/page")).not.toContain("Todavía no hay conceptos");
  });

  it("sin permiso de mirar sale el genérico y ningún formulario", async () => {
    mundo.conceptos = { ok: false, error: errorDeCodigo("VENTA_SIN_EMISION_ACCION_NO_PERMITIDA") };
    const marcado = await html("/conceptos/page");
    expect(marcado).toContain("Esta acción no está permitida");
    expect(marcado).not.toContain("<form");
  });
});

describe("los textos de las pantallas viajan a componentes de cliente", () => {
  it("son datos planos (sin funciones): una función en un prop de un componente de cliente rompe la pantalla en el navegador (React #441)", () => {
    const sinFunciones = (valor: unknown): boolean =>
      typeof valor === "function"
        ? false
        : typeof valor === "object" && valor !== null
          ? Object.values(valor).every(sinFunciones)
          : true;
    expect(sinFunciones(textosDeVentasCargadas())).toBe(true);
    expect(JSON.parse(JSON.stringify(textosDeVentasCargadas()))).toEqual(textosDeVentasCargadas());
  });
});
