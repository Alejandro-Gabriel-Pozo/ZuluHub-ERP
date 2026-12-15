import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { ok } from "../../src/primitivas/resultado/resultado";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * «Lo que falta» de Inicio guía la puesta en marcha (H3, DEC-PAN-125): Cajas, Depósitos y Productos, cada uno SOLO si la persona puede entrar a esa pantalla (módulo activo y permiso, la regla del menú) y la lectura
 * dice que falta; una lectura que falla no muestra nada y deja en el registro solo el tipo; lo fiscal va al final. Previene: un enlace a una pantalla oculta o rechazada, un pendiente falso por una lectura caída y el orden
 * trastocado. Solo se simula lo externo (permisos y lecturas).
 */
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

const mundo = vi.hoisted(
  (): {
    permisos: unknown;
    cajas: unknown;
    depositos: unknown;
    productos: unknown;
    sinPrecio: unknown;
    fiscal: unknown;
    lecturas: string[];
    lanza: string | null;
  } => ({
    permisos: null,
    cajas: null,
    depositos: null,
    productos: null,
    sinPrecio: null,
    fiscal: null,
    lecturas: [],
    lanza: null,
  }),
);
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({ permisosDelActor: () => Promise.resolve(mundo.permisos) }),
  },
}));
const leer = (que: string, valor: unknown) => {
  mundo.lecturas.push(que);
  if (mundo.lanza === que) return Promise.reject(new TypeError("la base no responde"));
  return Promise.resolve(valor);
};
vi.mock("../../apps/web/servidor/cajas", () => ({
  cargarLasCajas: () => leer("cajas", mundo.cajas),
}));
vi.mock("../../apps/web/servidor/depositos-de-stock", () => ({
  cargarLosDepositos: () => leer("depositos", mundo.depositos),
}));
vi.mock("../../apps/web/servidor/productos", () => ({
  hayProductos: () => leer("productos", mundo.productos),
  hayProductosSinPrecio: () => leer("precios", mundo.sinPrecio),
}));
vi.mock("../../apps/web/servidor/configuracion-fiscal", () => ({
  cargarElEstadoDeLaConfiguracion: () => leer("fiscal", mundo.fiscal),
}));

const RUTA = "../../apps/web/servidor/modulos";
type Pendiente = { id: string; titulo: string; href: string };
const pendientes = async (): Promise<readonly Pendiente[]> => {
  const { pendientesDeLaEmpresa } = (await import(/* @vite-ignore */ RUTA)) as {
    pendientesDeLaEmpresa: (c: unknown) => Promise<readonly Pendiente[]>;
  };
  return pendientesDeLaEmpresa({ empresaId: "empresa-1" });
};

const TODO = ["cajas.editar", "stock.ver", "productos.ver", "datos_fiscales.editar"];
const conPermisos = (
  acciones: string[],
  activos = ["caja", "stock", "catalogo", "administracion"],
) => {
  mundo.permisos = ok({ acciones, modulos: { activos, enSoloLectura: [] } });
};
const SIN_CAJAS = { ok: true, dato: { cajas: [] } };
const SIN_DEPOSITOS = { ok: true, dato: { depositos: [] } };
const SIN_PRODUCTOS = { ok: true, dato: false };
const FISCAL_PENDIENTE = {
  ok: true,
  dato: {
    emisorId: "emisor",
    datosFiscales: { estado: "SIN_CARGAR" },
    puntosDeVenta: { estado: "SIN_PUNTOS", total: 0, activos: 0, ambientesEnUso: [] },
    certificados: [],
  },
};

let registro: MockInstance<typeof console.error>;
beforeEach(() => {
  mundo.lecturas = [];
  mundo.lanza = null;
  mundo.cajas = SIN_CAJAS;
  mundo.depositos = SIN_DEPOSITOS;
  mundo.productos = SIN_PRODUCTOS;
  mundo.sinPrecio = { ok: true, dato: false };
  mundo.fiscal = FISCAL_PENDIENTE;
  conPermisos(TODO);
  registro = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  registro.mockRestore();
});

describe("pendientes de puesta en marcha", () => {
  it("empresa nueva: Cajas, Depósitos y Productos con los nombres del menú, en ese orden, y lo fiscal al final", async () => {
    const lista = await pendientes();
    expect(lista.map((p) => p.id)).toEqual([
      "cajas",
      "depositos",
      "productos",
      "configuracion-fiscal",
    ]);
    expect(lista.slice(0, 3).map((p) => [p.titulo, p.href])).toEqual([
      ["Cajas", "/caja/cajas"],
      ["Depósitos", "/stock/depositos"],
      ["Productos", "/catalogo/productos"],
    ]);
  });

  it("con todo cargado (una caja activa, un depósito de venta, un producto) no sale ninguno de los tres", async () => {
    mundo.cajas = { ok: true, dato: { cajas: [{ activa: true }] } };
    mundo.depositos = { ok: true, dato: { depositos: [{ deVenta: true, activo: true }] } };
    mundo.productos = { ok: true, dato: true };
    expect((await pendientes()).map((p) => p.id)).toEqual(["configuracion-fiscal"]);
  });

  it("una caja desactivada o un depósito que no es de venta no alcanzan", async () => {
    mundo.cajas = { ok: true, dato: { cajas: [{ activa: false }] } };
    mundo.depositos = { ok: true, dato: { depositos: [{ deVenta: false, activo: true }] } };
    expect((await pendientes()).map((p) => p.id)).toEqual([
      "cajas",
      "depositos",
      "productos",
      "configuracion-fiscal",
    ]);
  });

  it("sin el permiso de una pantalla no se ofrece ese pendiente ni se hace su lectura", async () => {
    conPermisos(["productos.ver"]);
    expect((await pendientes()).map((p) => p.id)).toEqual(["productos"]);
    expect(mundo.lecturas).toEqual(["productos", "precios"]);
  });

  it("con Stock apagado no se ofrece Depósitos ni se lee; el resto sigue", async () => {
    conPermisos(TODO, ["caja", "catalogo", "administracion"]);
    expect((await pendientes()).map((p) => p.id)).toEqual([
      "cajas",
      "productos",
      "configuracion-fiscal",
    ]);
    expect(mundo.lecturas).not.toContain("depositos");
  });

  it("sin poder leer los permisos no se ofrece nada de puesta en marcha (denegar por defecto)", async () => {
    mundo.permisos = { ok: false };
    const lista = await pendientes();
    expect(lista.map((p) => p.id)).not.toContain("cajas");
    expect(mundo.lecturas.filter((l) => l !== "fiscal")).toEqual([]);
  });

  it.each(["cajas", "depositos", "productos"])(
    "si falla la lectura de %s no sale ese pendiente (ni uno falso), sale el resto y queda solo el tipo en el registro",
    async (que) => {
      mundo.lanza = que;
      const ids = (await pendientes()).map((p) => p.id);
      expect(ids).not.toContain(que);
      expect(ids).toHaveLength(3);
      const lineas = registro.mock.calls.map((l) => l.map(String).join(" ")).join("\n");
      expect(lineas).toContain("TypeError");
      expect(lineas).not.toContain("la base no responde");
    },
  );

  it("una respuesta con error de la lectura tampoco muestra el pendiente", async () => {
    mundo.cajas = { ok: false, error: { codigo: "CAJA_ACCION_NO_PERMITIDA" } };
    mundo.productos = { ok: false, error: { codigo: "CAJA_ACCION_NO_PERMITIDA" } };
    expect((await pendientes()).map((p) => p.id)).toEqual(["depositos", "configuracion-fiscal"]);
  });

  it("con productos y alguno sin precio sale «Precios» (texto ya aprobado) hacia la lista, entre Productos y lo fiscal; sin productos sale «Productos» y no «Precios»", async () => {
    mundo.cajas = { ok: true, dato: { cajas: [{ activa: true }] } };
    mundo.depositos = { ok: true, dato: { depositos: [{ deVenta: true, activo: true }] } };
    mundo.productos = { ok: true, dato: true };
    mundo.sinPrecio = { ok: true, dato: true };
    const lista = await pendientes();
    expect(lista.map((p) => [p.id, p.titulo, p.href])).toEqual([
      ["precios", "Precios", "/catalogo/productos"],
      ["configuracion-fiscal", expect.any(String) as unknown, expect.any(String) as unknown],
    ]);
    mundo.productos = SIN_PRODUCTOS;
    expect((await pendientes()).map((p) => p.id)).toContain("productos");
    expect((await pendientes()).map((p) => p.id)).not.toContain("precios");
  });

  it("sin el permiso de Productos no se ofrece «Precios» ni se hace su lectura; con la lectura caída o con error no sale", async () => {
    mundo.sinPrecio = { ok: true, dato: true };
    conPermisos(["cajas.editar"]);
    expect((await pendientes()).map((p) => p.id)).not.toContain("precios");
    expect(mundo.lecturas).not.toContain("precios");
    conPermisos(TODO);
    mundo.productos = { ok: true, dato: true };
    mundo.lanza = "precios";
    expect((await pendientes()).map((p) => p.id)).not.toContain("precios");
    mundo.lanza = null;
    mundo.sinPrecio = { ok: false, error: { codigo: "CAJA_ACCION_NO_PERMITIDA" } };
    expect((await pendientes()).map((p) => p.id)).not.toContain("precios");
  });
});
