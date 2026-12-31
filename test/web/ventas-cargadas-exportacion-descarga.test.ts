import { beforeEach, describe, expect, it, vi } from "vitest";
import { texto } from "../../src/capacidades/vocabulario/vocabulario";
import {
  CODIGOS_PUBLICOS,
  errorDeCodigo,
  type Respuesta,
} from "../../src/capacidades/experiencia/respuesta";
import { leerLaPaginaDeRechazo } from "../utilidades/pagina-de-rechazo";

/**
 * La descarga del archivo de comprobantes de venta cargados (`/ventas-cargadas/exportar`): solo GET, sin caché, nombre de archivo del servidor, tipo de contenido según el formato, error genérico sin texto del
 * cliente, y un pedido que no sale de esta misma aplicación (`Sec-Fetch-Site`) no llega ni a la lectura. Previene: un archivo cacheado con importes y clientes de la empresa, un nombre armado con lo que escribió el
 * cliente y registros de auditoría sembrados desde otro sitio. Los permisos, el aislamiento y el contenido se prueban con la base real en `test/integracion/venta-sin-emision-exportacion.test.ts`.
 */
vi.mock("server-only", () => ({}));
const estado = vi.hoisted(
  (): { cabeceras: Record<string, string>; llamadas: unknown[]; respuesta: unknown } => ({
    cabeceras: {},
    llamadas: [],
    respuesta: null,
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
vi.mock("../../src/composicion/ventas-cargadas-exportacion-web", () => ({
  exportarLosComprobantesCargados: (_d: unknown, _contexto: unknown, crudo: unknown) => {
    estado.llamadas.push(crudo);
    return Promise.resolve(estado.respuesta);
  },
}));

const RUTA = "../../apps/web/app/s/app/(operacion)/ventas-cargadas/exportar/route";
type Ruta = { GET: (p: Request) => Promise<Response> } & Record<string, unknown>;
const cargar = (): Promise<Ruta> => import(/* @vite-ignore */ RUTA);
const pedir = async (consulta = "desde=2026-12-01&hasta=2026-12-31"): Promise<Response> =>
  (await cargar()).GET(new Request(`https://app.test/ventas-cargadas/exportar?${consulta}`));

const EXCEL: Respuesta<{ nombre: string; formato: "xlsx" | "csv"; contenido: Uint8Array }> = {
  ok: true,
  dato: {
    nombre: "comprobantes-de-venta-cargados_2026-12-01_2026-12-31.xlsx",
    formato: "xlsx",
    contenido: new Uint8Array([80, 75, 3, 4]),
  },
};

beforeEach(() => {
  estado.cabeceras = { "sec-fetch-site": "same-origin" };
  estado.llamadas = [];
  estado.respuesta = EXCEL;
});

describe("la descarga del archivo de comprobantes de venta cargados", () => {
  it("sale como archivo adjunto de Excel, sin caché, con el nombre que arma el servidor", async () => {
    const r = await pedir();
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(r.headers.get("Content-Disposition")).toBe(
      'attachment; filename="comprobantes-de-venta-cargados_2026-12-01_2026-12-31.xlsx"',
    );
    expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(r.headers.get("Content-Length")).toBe("4");
    expect([...new Uint8Array(await r.arrayBuffer())]).toEqual([80, 75, 3, 4]);
  });

  it("el CSV sale con su tipo de contenido y su extensión", async () => {
    estado.respuesta = {
      ok: true,
      dato: {
        nombre: "comprobantes-de-venta-cargados_2026-12-01_2026-12-31.csv",
        formato: "csv",
        contenido: new Uint8Array([97]),
      },
    };
    const r = await pedir("desde=2026-12-01&hasta=2026-12-31&formato=csv");
    expect(r.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(r.headers.get("Content-Disposition")).toContain(".csv");
  });

  it("del pedido solo se leen la sucursal, las dos fechas y el formato: cualquier otra clave no llega", async () => {
    await pedir(
      "desde=2026-12-01&hasta=2026-12-31&sucursal=abc&formato=csv&empresaId=otra&nombre=../../etc",
    );
    expect(estado.llamadas).toEqual([
      { sucursalElegida: "abc", desde: "2026-12-01", hasta: "2026-12-31", formato: "csv" },
    ]);
  });

  it("sin sucursal ni formato en la dirección, esas claves no viajan (el servidor decide)", async () => {
    await pedir();
    expect(estado.llamadas).toEqual([{ desde: "2026-12-01", hasta: "2026-12-31" }]);
  });

  it("solo GET: la ruta no ofrece ningún otro método", async () => {
    const ruta = await cargar();
    for (const metodo of ["POST", "PUT", "PATCH", "DELETE"]) expect(ruta[metodo]).toBeUndefined();
    expect(ruta["runtime"]).toBe("nodejs");
    expect(ruta["dynamic"]).toBe("force-dynamic");
    expect(ruta["maxDuration"]).toBe(30);
  });

  it("HEAD no exporta ni deja registro: se rechaza con 405 antes de leer nada", async () => {
    const ruta = await cargar();
    const r = (ruta["HEAD"] as () => Response)();
    expect(r.status).toBe(405);
    expect(r.headers.get("Allow")).toBe("GET");
    expect(await r.text()).toBe("");
    expect(estado.llamadas).toEqual([]);
  });

  it("un error sale como el texto de su motivo, con su estado, sin código técnico, sin texto del cliente ni detalle", async () => {
    estado.respuesta = {
      ok: false,
      error: errorDeCodigo("VENTA_SIN_EMISION_ACCION_NO_PERMITIDA"),
    };
    const r = await pedir("desde=<script>&hasta=2026-12-31");
    expect(r.status).toBe(CODIGOS_PUBLICOS["VENTA_SIN_EMISION_ACCION_NO_PERMITIDA"].estadoHttp);
    expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(r.headers.get("Content-Disposition")).toBeNull();
    const { html: cuerpo, ...pagina } = await leerLaPaginaDeRechazo(r);
    expect(pagina).toEqual({
      titulo: texto({}, "roles.modulo.venta_sin_emision"),
      volver: "/ventas-cargadas",
      parrafos: [texto({}, errorDeCodigo("VENTA_SIN_EMISION_ACCION_NO_PERMITIDA").clave)],
    });
    expect(cuerpo).not.toContain("VENTA_SIN_EMISION_ACCION_NO_PERMITIDA");
    expect(cuerpo).not.toContain("<script");
    expect(cuerpo).not.toContain("2026-12-31" /* nada de lo pedido */);
  });

  it.each(["cross-site", "same-site", "", "otra-cosa"])(
    "un pedido con Sec-Fetch-Site «%s» se rechaza antes de leer nada",
    async (valor) => {
      estado.cabeceras = { "sec-fetch-site": valor };
      const r = await pedir();
      expect(r.status).not.toBe(200);
      expect(estado.llamadas).toEqual([]);
    },
  );

  it("un pedido sin Sec-Fetch-Site (no viene de un navegador) se rechaza: se falla cerrado", async () => {
    estado.cabeceras = {};
    const r = await pedir();
    expect(r.status).not.toBe(200);
    expect(estado.llamadas).toEqual([]);
  });

  it.each(["same-origin", "none"])(
    "un pedido con Sec-Fetch-Site «%s» (clic en el sitio o dirección tipeada) pasa",
    async (valor) => {
      estado.cabeceras = { "sec-fetch-site": valor };
      expect((await pedir()).status).toBe(200);
      expect(estado.llamadas).toHaveLength(1);
    },
  );
});
