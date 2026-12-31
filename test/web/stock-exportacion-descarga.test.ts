import { beforeEach, describe, expect, it, vi } from "vitest";
import { texto } from "../../src/capacidades/vocabulario/vocabulario";
import {
  CODIGOS_PUBLICOS,
  errorDeCodigo,
  type Respuesta,
} from "../../src/capacidades/experiencia/respuesta";
import { leerLaPaginaDeRechazo } from "../utilidades/pagina-de-rechazo";

/**
 * Las descargas de stock (`/stock/valorizado/exportar` y `/stock/movimientos/exportar`): solo GET, sin caché, la sucursal la pone el servidor, y un pedido que no sale de esta misma aplicación
 * (`Sec-Fetch-Site`) no llega ni a la lectura.
 */
vi.mock("server-only", () => ({}));
const estado = vi.hoisted(
  (): {
    cabeceras: Record<string, string>;
    llamadas: unknown[];
    respuesta: unknown;
    acciones: readonly string[];
  } => ({
    cabeceras: {},
    llamadas: [],
    respuesta: null,
    acciones: [],
  }),
);
vi.mock("next/headers", () => ({
  headers: () =>
    Promise.resolve({ get: (nombre: string) => estado.cabeceras[nombre.toLowerCase()] ?? null }),
}));
vi.mock("../../apps/web/servidor/composicion", () => ({ web: {} }));
vi.mock("../../apps/web/servidor/sesion", () => ({
  dependenciasDeSesion: { respuesta: { registrar: () => undefined } },
}));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (hacer: (contexto: unknown) => Promise<unknown>) =>
    hacer({ contexto: "de prueba" }),
}));
vi.mock("../../apps/web/servidor/stock", () => ({
  laSucursalDeStock: () => Promise.resolve({ ok: true, dato: "sucursal-elegida" }),
}));
vi.mock("../../apps/web/servidor/permisos-de-la-persona", () => ({
  errorConElPermisoQueFalta: (_c: unknown, error: unknown, acciones: readonly string[]) => {
    estado.acciones = acciones;
    return Promise.resolve(error);
  },
}));
vi.mock("../../apps/web/servidor/sucursal-elegida", () => ({
  sucursalesParaElegir: () => Promise.resolve({ ok: true, dato: [] }),
}));
vi.mock("../../src/composicion/stock-exportacion-web", () => ({
  exportarLasExistencias: (_d: unknown, _c: unknown, sucursalId: string) => {
    estado.llamadas.push({ sucursalId });
    return Promise.resolve(estado.respuesta);
  },
  exportarLosMovimientos: (_d: unknown, _c: unknown, sucursalId: string, crudo: object) => {
    estado.llamadas.push({ sucursalId, ...crudo });
    return Promise.resolve(estado.respuesta);
  },
}));

const BASE = "../../apps/web/app/s/app/(operacion)/stock";
type Ruta = { GET: (p: Request) => Promise<Response> } & Record<string, unknown>;
const cargar = (pestana: string): Promise<Ruta> =>
  import(/* @vite-ignore */ `${BASE}/${pestana}/exportar/route`);
const pedir = async (pestana: string, consulta = ""): Promise<Response> =>
  (await cargar(pestana)).GET(
    new Request(`https://app.test/stock/${pestana}/exportar?${consulta}`),
  );

const ARCHIVO: Respuesta<{ nombre: string; contenido: Uint8Array }> = {
  ok: true,
  dato: { nombre: "Existencias_2026-12-30.xlsx", contenido: new Uint8Array([80, 75, 3, 4]) },
};

beforeEach(() => {
  estado.cabeceras = { "sec-fetch-site": "same-origin" };
  estado.llamadas = [];
  estado.respuesta = ARCHIVO;
});

describe.each(["valorizado", "movimientos"])("la descarga de stock «%s»", (pestana) => {
  it("sale como archivo adjunto de Excel, sin caché", async () => {
    const r = await pedir(pestana);
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Disposition")).toBe(
      'attachment; filename="Existencias_2026-12-30.xlsx"',
    );
    expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("solo GET; HEAD responde 405 sin leer nada", async () => {
    const ruta = await cargar(pestana);
    for (const metodo of ["POST", "PUT", "PATCH", "DELETE"]) expect(ruta[metodo]).toBeUndefined();
    expect(ruta["maxDuration"]).toBe(30);
    expect((ruta["HEAD"] as () => Response)().status).toBe(405);
    expect(estado.llamadas).toEqual([]);
  });

  it("un error sale en la página de rechazo de su pantalla, sin código técnico", async () => {
    estado.respuesta = { ok: false, error: errorDeCodigo("STOCK_ACCION_NO_PERMITIDA") };
    const r = await pedir(pestana);
    expect(r.status).toBe(CODIGOS_PUBLICOS["STOCK_ACCION_NO_PERMITIDA"].estadoHttp);
    const pagina = await leerLaPaginaDeRechazo(r);
    expect(pagina.parrafos).toEqual([texto({}, errorDeCodigo("STOCK_ACCION_NO_PERMITIDA").clave)]);
    expect(["/stock/valorizado", "/stock/movimientos"]).toContain(pagina.volver);
    expect(pagina.html).not.toContain("STOCK_ACCION_NO_PERMITIDA");
  });

  it.each(["cross-site", "same-site", "", "otra-cosa"])(
    "un pedido con Sec-Fetch-Site «%s» se rechaza antes de leer nada",
    async (valor) => {
      estado.cabeceras = { "sec-fetch-site": valor };
      expect((await pedir(pestana)).status).not.toBe(200);
      expect(estado.llamadas).toEqual([]);
    },
  );
});

describe("lo que se lee del pedido", () => {
  it("la sucursal la pone el servidor y solo llegan las dos fechas", async () => {
    await pedir("movimientos", "desde=2026-07-01&hasta=2026-09-30&sucursalId=ajena&empresaId=x");
    expect(estado.llamadas).toEqual([
      { sucursalId: "sucursal-elegida", desde: "2026-07-01", hasta: "2026-09-30" },
    ]);
  });
});

describe("el rechazo por permiso", () => {
  it.each([
    ["valorizado", ["stock.exportar", "stock.ver", "costos.ver"]],
    ["movimientos", ["stock.exportar", "stock.ver"]],
  ])("«%s» busca cuál de sus permisos falta", async (pestana, acciones) => {
    estado.respuesta = { ok: false, error: errorDeCodigo("SIN_PERMISO") };
    await pedir(pestana);
    expect(estado.acciones).toEqual(acciones);
  });
});
