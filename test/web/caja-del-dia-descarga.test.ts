import { beforeEach, describe, expect, it, vi } from "vitest";
import { texto } from "../../src/capacidades/vocabulario/vocabulario";
import {
  CODIGOS_PUBLICOS,
  errorDeCodigo,
  type Respuesta,
} from "../../src/capacidades/experiencia/respuesta";
import { leerLaPaginaDeRechazo } from "../utilidades/pagina-de-rechazo";

/**
 * La descarga de la caja del día (`/caja/cierre-del-dia/exportar`): solo GET, sin caché, la sucursal la pone el servidor, solo se lee la fecha, y un pedido que no sale de esta misma aplicación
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
vi.mock("../../apps/web/servidor/permisos-de-la-persona", () => ({
  errorConElPermisoQueFalta: (_c: unknown, error: unknown, acciones: readonly string[]) => {
    estado.acciones = acciones;
    return Promise.resolve(error);
  },
}));
vi.mock("../../apps/web/servidor/sucursal-elegida", () => ({
  sucursalDelPedido: () => Promise.resolve({ ok: true, dato: { efectiva: "sucursal-elegida" } }),
  sucursalesParaElegir: () => Promise.resolve({ ok: true, dato: [] }),
}));
vi.mock("../../src/composicion/caja-del-dia-exportacion-web", () => ({
  exportarLaCajaDelDia: (_d: unknown, _c: unknown, sucursalId: string, fecha?: string) => {
    estado.llamadas.push({ sucursalId, fecha });
    return Promise.resolve(estado.respuesta);
  },
}));

const RUTA = "../../apps/web/app/s/app/(operacion)/caja/cierre-del-dia/exportar/route";
type Ruta = { GET: (p: Request) => Promise<Response> } & Record<string, unknown>;
const cargar = (): Promise<Ruta> => import(/* @vite-ignore */ RUTA);
const pedir = async (consulta = "fecha=2026-12-30"): Promise<Response> =>
  (await cargar()).GET(new Request(`https://app.test/caja/cierre-del-dia/exportar?${consulta}`));

const ARCHIVO: Respuesta<{ nombre: string; contenido: Uint8Array }> = {
  ok: true,
  dato: { nombre: "Caja_2026-12-30.xlsx", contenido: new Uint8Array([80, 75, 3, 4]) },
};

beforeEach(() => {
  estado.cabeceras = { "sec-fetch-site": "same-origin" };
  estado.llamadas = [];
  estado.respuesta = ARCHIVO;
});

describe("la descarga de la caja del día", () => {
  it("sale como archivo adjunto de Excel, sin caché", async () => {
    const r = await pedir();
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Disposition")).toBe(
      'attachment; filename="Caja_2026-12-30.xlsx"',
    );
    expect(r.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("la sucursal la pone el servidor y del pedido solo se lee la fecha", async () => {
    await pedir("fecha=2026-12-01&sucursalId=ajena&empresaId=x");
    expect(estado.llamadas).toEqual([{ sucursalId: "sucursal-elegida", fecha: "2026-12-01" }]);
  });

  it("solo GET; HEAD responde 405 sin leer nada", async () => {
    const ruta = await cargar();
    for (const metodo of ["POST", "PUT", "PATCH", "DELETE"]) expect(ruta[metodo]).toBeUndefined();
    expect(ruta["maxDuration"]).toBe(30);
    expect((ruta["HEAD"] as () => Response)().status).toBe(405);
    expect(estado.llamadas).toEqual([]);
  });

  it("un rechazo por permiso busca cuál falta y sale en la página de rechazo, con su «Volver»", async () => {
    estado.respuesta = { ok: false, error: errorDeCodigo("SIN_PERMISO") };
    const r = await pedir();
    expect(estado.acciones).toEqual(["cajas.exportar", "cajas.ver"]);
    expect(r.status).toBe(CODIGOS_PUBLICOS["SIN_PERMISO"].estadoHttp);
    expect(await leerLaPaginaDeRechazo(r)).toMatchObject({
      titulo: texto({}, "cierre.titulo"),
      volver: "/caja/cierre-del-dia",
      parrafos: [texto({}, errorDeCodigo("SIN_PERMISO").clave)],
    });
  });

  it.each(["cross-site", "same-site", "", "otra-cosa"])(
    "un pedido con Sec-Fetch-Site «%s» se rechaza antes de leer nada",
    async (valor) => {
      estado.cabeceras = { "sec-fetch-site": valor };
      expect((await pedir()).status).not.toBe(200);
      expect(estado.llamadas).toEqual([]);
    },
  );
});
