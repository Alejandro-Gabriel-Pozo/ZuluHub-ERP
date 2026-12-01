import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  direccionPublicaDelPortal,
  guardarElPortal,
  verElPortal,
  type DependenciasDePortalWeb,
} from "./portal-web";

/** El portal de la vidriera con el módulo simulado: qué pide la composición y qué sale hacia la pantalla. Contra la base real, `test/integracion/portal-web.test.ts`. */
const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const SUC = "5c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
const CODIGO = "AbCdEfGhIjKlMnOpQrStUv";
const contexto = { empresaId: "e1" } as unknown as ContextoOperativo;
const GENERICO = {
  ok: false,
  error: {
    codigo: "CATALOGO_ACCION_NO_PERMITIDA",
    clave: "catalogo.error.accion_no_permitida",
    presentacion: "AVISO",
  },
};

const PORTAL = {
  id: ID,
  empresaId: "e1",
  codigo: CODIGO,
  version: 3,
  datos: {
    variante: "B",
    lineaSuperior: "Nuestros locales",
    titulo: "Elegí dónde ir",
    colorEncabezado: "#1f4e79",
    colorPagina: null,
    colorDetras: null,
    logoVisible: true,
    imagen: {
      proveedor: "CLOUDINARY",
      cuenta: "demo",
      idPublico: "portal/fondo",
      version: "1700000000",
      extension: "jpg",
    },
    logo: null,
  },
  tarjetas: [
    { sucursalId: SUC, orden: 0, visible: true, nombre: null, telefono: null, foto: null },
  ],
  zonas: [{ id: ID, sucursalId: SUC, x: 1250, y: 0, ancho: 5000, alto: 10000, visible: true }],
};

const montar = (
  cambios: Partial<{ ver: () => unknown; guardar: () => unknown }> = {},
  hostPropio: string | null = null,
) => {
  const llamadas: { que: string; entrada: unknown }[] = [];
  const registrados: string[] = [];
  const m = {
    ver: () =>
      ok({
        portal: PORTAL,
        rutaPublica: `/s/portal/${CODIGO}`,
        sucursales: [
          { id: SUC, nombre: "Casa central", cartaEnLinea: true },
          { id: ID, nombre: "Norte", cartaEnLinea: false },
        ],
      }),
    guardar: () => ok({ portalId: ID, codigo: CODIGO, version: 4, yaExistia: false }),
    ...cambios,
  };
  const d = {
    casosDeUso: () => ({
      guardarPortalDeLaVidriera: (_c: unknown, entrada: unknown) => {
        llamadas.push({ que: "guardar", entrada });
        return Promise.resolve(m.guardar());
      },
    }),
    consultas: () => ({
      verPortalDeLaVidriera: () => {
        llamadas.push({ que: "ver", entrada: null });
        return Promise.resolve(m.ver());
      },
    }),
    respuesta: { registrar: (detalle: string) => registrados.push(detalle) },
    hostPropioDeLaCarta: () => () => Promise.resolve(hostPropio),
  } as unknown as DependenciasDePortalWeb;
  return { d, llamadas, registrados };
};
const pedido = { portalId: ID, versionEsperada: 3, variante: "B", logoVisible: true };

describe("verElPortal", () => {
  it("sin portal: null; con portal: sin el código ni la empresa, con la ruta pública, la imagen armada de sus partes y los porcentajes como texto", async () => {
    expect(await verElPortal(montar({ ver: () => ok(null) }).d, contexto, null)).toEqual({
      ok: true,
      dato: null,
    });
    const r = await verElPortal(montar().d, contexto, null);
    expect(r).toMatchObject({ ok: true });
    if (!r.ok || r.dato === null) return;
    expect(r.dato.imagen).toBe(
      "https://res.cloudinary.com/demo/image/upload/v1700000000/portal/fondo.jpg",
    );
    expect(r.dato.rutaPublica).toBe(`/s/portal/${CODIGO}`);
    expect(r.dato.sucursales).toEqual([
      { id: SUC, nombre: "Casa central", cartaEnLinea: true },
      { id: ID, nombre: "Norte", cartaEnLinea: false },
    ]);
    expect(r.dato.zonas).toEqual([
      {
        id: ID,
        sucursalId: SUC,
        x: "12.50",
        y: "0.00",
        ancho: "50.00",
        alto: "100.00",
        visible: true,
      },
    ]);
    expect(JSON.stringify(r.dato)).not.toContain("empresaId");
    expect(Object.keys(r.dato)).not.toContain("codigo");
  });

  it("sin permiso sale SIN_PERMISO; un fallo inesperado sale sin detalle y con referencia", async () => {
    const sin = await verElPortal(montar({ ver: () => err("SIN_PERMISO") }).d, contexto, null);
    expect(sin).toMatchObject({ ok: false, error: { codigo: "SIN_PERMISO" } });
    const { d, registrados } = montar({
      ver: () => {
        throw new Error("se cayó la base con datos de la empresa");
      },
    });
    const r = await verElPortal(d, contexto, null);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("se cayó");
    expect(registrados).toHaveLength(1);
  });
});

describe("la dirección y el QR del portal", () => {
  it("con dominio propio activo, el QR apunta ahí; sin él, al host de la marca; sin ninguno, solo el camino y sin QR", async () => {
    const propio = await verElPortal(
      montar({}, "carta.hotel.com.ar").d,
      contexto,
      "marca.pedernal.app",
    );
    const marca = await verElPortal(montar().d, contexto, "marca.pedernal.app");
    const ninguno = await verElPortal(montar().d, contexto, null);
    for (const r of [propio, marca, ninguno]) expect(r.ok).toBe(true);
    const dato = (r: typeof propio) => (r.ok ? r.dato : null);
    expect(dato(propio)?.direccion).toBe(`https://carta.hotel.com.ar/portal/${CODIGO}`);
    expect(dato(marca)?.direccion).toBe(`https://marca.pedernal.app/portal/${CODIGO}`);
    expect(dato(ninguno)?.direccion).toBe(`/portal/${CODIGO}`);
    expect(dato(propio)?.qrSvg).toMatch(/^<svg\b/);
    expect(dato(marca)?.qrSvg).toMatch(/^<svg\b/);
    expect(dato(ninguno)?.qrSvg).toBeNull();
    // El QR no lleva el texto codificado en ningún atributo (el adaptador dibuja solo formas): la dirección no se filtra al HTML.
    expect(dato(marca)?.qrSvg).not.toContain("pedernal.app");
  });

  it("la dirección se arma en un solo lugar: el código se codifica para el camino", () => {
    expect(direccionPublicaDelPortal("h.test", "a b")).toBe("https://h.test/portal/a%20b");
    expect(direccionPublicaDelPortal(null, "x")).toBe("/portal/x");
  });
});

describe("guardarElPortal", () => {
  it("lo malformado es el genérico y no llega al caso de uso", async () => {
    const { d, llamadas } = montar();
    expect(await guardarElPortal(d, contexto, { ...pedido, variante: "Z" })).toEqual(GENERICO);
    expect(await guardarElPortal(d, contexto, null)).toEqual(GENERICO);
    expect(llamadas).toEqual([]);
  });

  it("manda al caso de uso la clave del gesto como id y la versión vista; sin versión no manda ninguna; no trae empresa ni persona", async () => {
    const { d, llamadas } = montar();
    const r = await guardarElPortal(d, contexto, { ...pedido, empresaId: "otra" });
    expect(r).toEqual({
      ok: true,
      dato: { portalId: ID, codigo: CODIGO, version: 4, yaExistia: false },
    });
    expect(llamadas[0]?.entrada).toEqual({
      id: ID,
      versionEsperada: 3,
      variante: "B",
      logoVisible: true,
    });
    await guardarElPortal(d, contexto, { ...pedido, versionEsperada: null });
    expect(llamadas[1]?.entrada).toEqual({ id: ID, variante: "B", logoVisible: true });
  });

  it("todo error de datos es el genérico; la falta de permiso sale como SIN_PERMISO", async () => {
    for (const error of [
      "VERSION_DESACTUALIZADA",
      "CUENTA_DE_IMAGEN_TOPE",
      "IMAGEN_DEL_PORTAL_INVALIDA",
    ])
      expect(
        await guardarElPortal(montar({ guardar: () => err(error) }).d, contexto, pedido),
      ).toEqual(GENERICO);
    expect(
      await guardarElPortal(montar({ guardar: () => err("SIN_PERMISO") }).d, contexto, pedido),
    ).toMatchObject({ ok: false, error: { codigo: "SIN_PERMISO" } });
  });

  it("un fallo inesperado sale sin detalle", async () => {
    const { d, registrados } = montar({
      guardar: () => {
        throw new Error("secreto");
      },
    });
    const r = await guardarElPortal(d, contexto, pedido);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("secreto");
    expect(registrados).toHaveLength(1);
  });
});
