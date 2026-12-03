import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El servidor del portal (`apps/web/servidor/portal.ts`): fino a propósito. Resuelve quién actúa con `conLaEmpresa` y delega en la composición el pedido tal cual: la empresa y la persona
 * las fija el servidor, no el formulario. La validez de cada dato la decide la composición (`entradas-de-portal.test.ts`), no esta capa.
 */
vi.mock("server-only", () => ({}));
const revalidar = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath: revalidar }));
const mundo = vi.hoisted(() => ({
  pedidos: [] as unknown[][],
  error: null as { codigo: string } | null,
  sinSesion: false,
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: { casosDeUsoDePortal: () => ({}), consultasDePortal: () => ({}) },
}));
vi.mock("../../apps/web/servidor/sesion", () => ({ dependenciasDeSesion: { respuesta: {} } }));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (hacer: (contexto: unknown) => Promise<unknown>) =>
    mundo.sinSesion
      ? Promise.resolve({ ok: false, error: { codigo: "SESION_VENCIDA" } })
      : hacer({ empresaId: "e1" }),
}));
vi.mock("../../src/composicion/portal-web", () => ({
  guardarElPortal: (...args: unknown[]) => {
    mundo.pedidos.push(["guardar", ...args]);
    return Promise.resolve(
      mundo.error === null ? { ok: true, dato: {} } : { ok: false, error: mundo.error },
    );
  },
  imagenDelPortalParaAdministrar: (...args: unknown[]) => {
    mundo.pedidos.push(["imagen", ...args]);
    return Promise.resolve(new Uint8Array([1, 2, 3]));
  },
  verElPortal: (...args: unknown[]) => {
    mundo.pedidos.push(["ver", ...args]);
    return Promise.resolve({ ok: true, dato: null });
  },
}));

import {
  cargarElPortal,
  atenderLaImagenDelPortal,
  cargarLaImagenDelPortal,
  guardarElAspectoDelPortal,
  guardarElPortalDeLaEmpresa,
  nuevaClaveDePortal,
} from "../../apps/web/servidor/portal";

beforeEach(() => {
  mundo.pedidos.length = 0;
  mundo.error = null;
  mundo.sinSesion = false;
  revalidar.mockClear();
});

describe("el servidor del portal", () => {
  it("guardar delega con el contexto que resolvió el servidor y el pedido tal cual", async () => {
    const pedido = { portalId: "p", variante: "A", empresaId: "otra" };
    await guardarElPortalDeLaEmpresa(pedido);
    expect(mundo.pedidos).toHaveLength(1);
    expect(mundo.pedidos[0]?.[0]).toBe("guardar");
    expect(mundo.pedidos[0]?.[2]).toEqual({ empresaId: "e1" });
    expect(mundo.pedidos[0]?.[3]).toBe(pedido);
  });

  it("cargar pide el portal con el contexto de la página", async () => {
    const contexto = { empresaId: "e9" } as never;
    expect(await cargarElPortal(contexto)).toEqual({ ok: true, dato: null });
    expect(mundo.pedidos[0]?.[2]).toBe(contexto);
  });
});

describe("la imagen guardada del portal para la vista previa", () => {
  it("la pide con el contexto que resolvió el servidor (sesión y empresa) y la versión de la ruta, y devuelve los bytes", async () => {
    expect(await cargarLaImagenDelPortal("1700000000.webp")).toEqual(new Uint8Array([1, 2, 3]));
    expect(mundo.pedidos[0]?.[0]).toBe("imagen");
    expect(mundo.pedidos[0]?.[2]).toEqual({ empresaId: "e1" });
    expect(mundo.pedidos[0]?.[3]).toBe("1700000000.webp");
  });

  it("sin sesión (o sin empresa elegida) es null y no se pide nada: el mismo 404 de una imagen que no existe", async () => {
    mundo.sinSesion = true;
    expect(await cargarLaImagenDelPortal("1700000000.webp")).toBeNull();
    expect(mundo.pedidos).toEqual([]);
  });
});

describe("la respuesta de la imagen guardada del portal", () => {
  it("con los bytes: 200 image/webp, `nosniff` y solo para ese navegador (private); sin bytes (sin sesión, sin permiso, versión vieja): 404 plano que nadie guarda", async () => {
    const r = await atenderLaImagenDelPortal("1700000000.webp");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/webp");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("cache-control")).toBe("private, max-age=86400");
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    mundo.sinSesion = true;
    const n = await atenderLaImagenDelPortal("1700000000.webp");
    expect(n.status).toBe(404);
    expect(n.headers.get("cache-control")).toBe("private, no-store");
    expect((await n.arrayBuffer()).byteLength).toBe(0);
  });
});

describe("guardar el aspecto del portal", () => {
  const formulario = (campos: Record<string, string>) => {
    const datos = new FormData();
    for (const [k, v] of Object.entries(campos)) datos.set(k, v);
    return datos;
  };
  const ligado = { portalId: "p-1", versionEsperada: 3 };

  it("arma el pedido con lo ligado por la página y los campos del formulario; la empresa y la persona no viajan; lo que no vino queda sin definir", async () => {
    const datos = formulario({
      variante: "B",
      lineaSuperior: "Nuestros locales",
      titulo: "",
      colorEncabezado: "#1f4e79",
      colorPagina: "",
      colorDetras: "#abc123",
      logoVisible: "false",
      imagen: "https://res.cloudinary.com/demo/image/upload/v1700000000/portal/fondo.jpg",
      empresaId: "otra",
    });
    expect(await guardarElAspectoDelPortal(ligado, datos)).toEqual({ error: null });
    expect(mundo.pedidos[0]?.[3]).toEqual({
      portalId: "p-1",
      versionEsperada: 3,
      variante: "B",
      lineaSuperior: "Nuestros locales",
      titulo: "",
      colorEncabezado: "#1f4e79",
      colorPagina: "",
      colorDetras: "#abc123",
      logoVisible: false,
      imagen: "https://res.cloudinary.com/demo/image/upload/v1700000000/portal/fondo.jpg",
    });
    expect(JSON.stringify(mundo.pedidos[0]?.[3])).not.toContain("otra");
  });

  it("sin imagen en el formulario (la A) no manda la imagen: se conserva la que tiene el portal", async () => {
    await guardarElAspectoDelPortal(ligado, formulario({ variante: "A", logoVisible: "true" }));
    const pedido = mundo.pedidos[0]?.[3] as Record<string, unknown>;
    expect(pedido["imagen"]).toBeUndefined();
    expect(pedido["logoVisible"]).toBe(true);
  });

  it("las tarjetas y las zonas viajan como lista (JSON); lo que no es una lista, o es enorme, no es un valor y lo rechaza la composición; sin ellas no se mandan", async () => {
    const tarjetas = [{ sucursalId: "s-1", orden: 0, visible: true }];
    await guardarElAspectoDelPortal(
      ligado,
      formulario({
        variante: "A",
        logoVisible: "true",
        tarjetas: JSON.stringify(tarjetas),
        zonas: "[]",
      }),
    );
    const primero = mundo.pedidos[0]?.[3] as Record<string, unknown>;
    expect(primero["tarjetas"]).toEqual(tarjetas);
    expect(primero["zonas"]).toEqual([]);
    await guardarElAspectoDelPortal(
      ligado,
      formulario({
        variante: "A",
        logoVisible: "true",
        tarjetas: "{no es json",
        zonas: "x".repeat(100_001),
      }),
    );
    const segundo = mundo.pedidos[1]?.[3] as Record<string, unknown>;
    expect(segundo["tarjetas"]).toBeNull();
    expect(segundo["zonas"]).toBeNull();
    await guardarElAspectoDelPortal(ligado, formulario({ variante: "A", logoVisible: "true" }));
    const tercero = mundo.pedidos[2]?.[3] as Record<string, unknown>;
    expect(tercero["tarjetas"]).toBeUndefined();
    expect(tercero["zonas"]).toBeUndefined();
  });

  it("un logoVisible que no es «true» ni «false», o un archivo en vez de texto, no es un valor (lo rechaza la composición)", async () => {
    await guardarElAspectoDelPortal(ligado, formulario({ variante: "A", logoVisible: "quizás" }));
    expect((mundo.pedidos[0]?.[3] as Record<string, unknown>)["logoVisible"]).toBeUndefined();
    const conArchivo = new FormData();
    conArchivo.set("titulo", new Blob(["x"]), "x.txt");
    await guardarElAspectoDelPortal(ligado, conArchivo);
    expect((mundo.pedidos[1]?.[3] as Record<string, unknown>)["titulo"]).toBeUndefined();
  });

  it("tras CUALQUIER resultado vuelve a pedir la página; un error sale tal cual", async () => {
    await guardarElAspectoDelPortal(ligado, formulario({ variante: "A" }));
    expect(revalidar).toHaveBeenCalledWith("/catalogo/portal");
    mundo.error = { codigo: "CATALOGO_ACCION_NO_PERMITIDA" };
    expect(await guardarElAspectoDelPortal(ligado, formulario({ variante: "A" }))).toEqual({
      error: { codigo: "CATALOGO_ACCION_NO_PERMITIDA" },
    });
    expect(revalidar).toHaveBeenCalledTimes(2);
  });

  it("la clave del gesto es nueva en cada llamada y con forma de UUID", () => {
    const a = nuevaClaveDePortal();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(nuevaClaveDePortal()).not.toBe(a);
  });
});
