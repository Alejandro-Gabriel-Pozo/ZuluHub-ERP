import { describe, expect, it } from "vitest";
import { crearMemoriaDeLogos } from "../capacidades/activos/memoria-de-logos";
import { leerElQrDelSvg } from "../../test/utilidades/qr-svg";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  direccionPublicaDelPortal,
  guardarElPortal,
  imagenDelPortalParaAdministrar,
  rutaDeLaImagenParaAdministrar,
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

const LOGO = {
  proveedor: "CLOUDINARY",
  cuenta: "demo",
  idPublico: "logos/h",
  version: "1700000001",
  extension: "png",
};

const montar = (
  cambios: Partial<{ ver: () => unknown; guardar: () => unknown }> = {},
  hostPropio: string | null = null,
  traedor: (() => unknown) | null = null,
  raiz: string | null = null,
) => {
  const llamadas: { que: string; entrada: unknown }[] = [];
  const registrados: string[] = [];
  // Una memoria por montaje (compartida por todas sus lecturas): la imagen traída una vez no se vuelve a pedir.
  const memoria = crearMemoriaDeLogos(() => 0);
  const m = {
    ver: () =>
      ok({
        portal: PORTAL,
        rutaPublica: `/s/portal/${CODIGO}`,
        sucursales: [
          { id: SUC, nombre: "Casa central", cartaEnLinea: true },
          { id: ID, nombre: "Norte", cartaEnLinea: false },
        ],
        cuentasDeImagen: ["demo"],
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
    raizPublicaDelPortal: () => () =>
      Promise.resolve(hostPropio === null ? null : { host: hostPropio, codigoDelPortal: raiz }),
    traedorDeLogo: () => ({
      traerLogo: () => {
        llamadas.push({ que: "traerLogo", entrada: null });
        return Promise.resolve(traedor === null ? err("SIN_CONEXION") : traedor());
      },
      traerImagenDelPortal: () => {
        llamadas.push({ que: "traerImagen", entrada: null });
        return Promise.resolve(traedor === null ? err("SIN_CONEXION") : traedor());
      },
    }),
    memoriaDeLogo: () => memoria,
  } as unknown as DependenciasDePortalWeb;
  return { d, llamadas, registrados };
};
const pedido = { portalId: ID, versionEsperada: 3, variante: "B", logoVisible: true };

describe("verElPortal", () => {
  it("sin portal: null; con portal: sin el código ni la empresa, con la ruta pública, la imagen armada de sus partes y los porcentajes como texto", async () => {
    expect(await verElPortal(montar({ ver: () => ok(null) }).d, contexto)).toEqual({
      ok: true,
      dato: null,
    });
    const r = await verElPortal(montar().d, contexto);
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
    const sin = await verElPortal(montar({ ver: () => err("SIN_PERMISO") }).d, contexto);
    expect(sin).toMatchObject({ ok: false, error: { codigo: "SIN_PERMISO" } });
    const { d, registrados } = montar({
      ver: () => {
        throw new Error("se cayó la base con datos de la empresa");
      },
    });
    const r = await verElPortal(d, contexto);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("se cayó");
    expect(registrados).toHaveLength(1);
  });
});

describe("la dirección y el QR del portal", () => {
  it("la dirección y el QR salen con el host público de la carta que entrega la dependencia (propio o de la marca); sin host, solo el camino y sin QR; la dirección nunca lleva el host de la app", async () => {
    const con = await verElPortal(montar({}, "carta.hotel.com.ar").d, contexto);
    const ninguno = await verElPortal(montar().d, contexto);
    for (const r of [con, ninguno]) expect(r.ok).toBe(true);
    const dato = (r: typeof con) => (r.ok ? r.dato : null);
    expect(dato(con)?.direccion).toBe(`https://carta.hotel.com.ar/portal/${CODIGO}`);
    expect(dato(ninguno)?.direccion).toBe(`/portal/${CODIGO}`);
    expect(dato(con)?.qrSvg).toMatch(/^<svg\b/);
    expect(dato(ninguno)?.qrSvg).toBeNull();
    // El QR no lleva el texto codificado en ningún atributo (el adaptador dibuja solo formas): la dirección no se filtra al HTML.
    expect(dato(con)?.qrSvg).not.toContain("hotel.com.ar");
    // Ninguna entrada de la pantalla puede traer otro host: la firma ya no lo recibe.
    expect(verElPortal.length).toBe(2);
  });

  it("la dirección corta (el host solo) cuando la raíz de ese host muestra ESTE portal; con otro portal en la raíz, o ninguno, queda /portal/<código>", async () => {
    const dir = async (raiz: string | null) => {
      const r = await verElPortal(montar({}, "carta.hotel.com.ar", null, raiz).d, contexto);
      return r.ok ? r.dato : null;
    };
    expect((await dir(CODIGO))?.direccion).toBe("https://carta.hotel.com.ar");
    expect((await dir(null))?.direccion).toBe(`https://carta.hotel.com.ar/portal/${CODIGO}`);
    expect((await dir("otro-portal-xxxxxxxxxxxxxxxxxxxxxxxx"))?.direccion).toBe(
      `https://carta.hotel.com.ar/portal/${CODIGO}`,
    );
    // El QR codifica la MISMA dirección que se ve (la corta): se lee con un lector.
    expect(leerElQrDelSvg((await dir(CODIGO))?.qrSvg ?? "")).toBe("https://carta.hotel.com.ar");
  });

  it("con logo cargado, visible y de una cuenta activa, el QR lleva el logo y se lee igual; en cualquier otro caso sale sin logo y no se sale a pedir nada", async () => {
    const conLogo = (extra: Record<string, unknown>, cuentas: string[]) =>
      ok({
        portal: { ...PORTAL, datos: { ...PORTAL.datos, logo: LOGO, ...extra } },
        rutaPublica: `/s/portal/${CODIGO}`,
        sucursales: [],
        cuentasDeImagen: cuentas,
      });
    const bytes = () => ok(new Uint8Array([82, 73, 70, 70, 1, 2, 3]));
    const caso = async (ver: () => unknown, traedor: (() => unknown) | null) => {
      const m = montar({ ver }, "carta.hotel.test", traedor);
      const r = await verElPortal(m.d, contexto);
      return { r, pedidos: m.llamadas.filter((l) => l.que === "traerLogo").length };
    };
    const bueno = await caso(() => conLogo({}, ["demo"]), bytes);
    const svg = bueno.r.ok ? (bueno.r.dato?.qrSvg ?? "") : "";
    expect(svg).toContain("<image");
    expect(bueno.pedidos).toBe(1);
    expect(leerElQrDelSvg(svg)).toBe(`https://carta.hotel.test/portal/${CODIGO}`);
    for (const [ver, traedor, pedidos] of [
      [() => conLogo({ logoVisible: false }, ["demo"]), bytes, 0],
      [() => conLogo({}, ["otra"]), bytes, 0],
      [() => conLogo({ logo: null }, ["demo"]), bytes, 0],
      [() => conLogo({}, ["demo"]), null, 1],
    ] as const) {
      const r = await caso(ver, traedor);
      expect(r.r.ok && r.r.dato?.qrSvg).toMatch(/^<svg\b/);
      expect(r.r.ok && r.r.dato?.qrSvg).not.toContain("<image");
      expect(r.pedidos).toBe(pedidos);
    }
    // Sin host no hay QR ni se trae el logo.
    const m = montar({ ver: () => conLogo({}, ["demo"]) }, null, bytes);
    await verElPortal(m.d, contexto);
    expect(m.llamadas.some((l) => l.que === "traerLogo")).toBe(false);
  });

  it("la dirección se arma en un solo lugar: el código se codifica para el camino", () => {
    expect(direccionPublicaDelPortal("h.test", "a b")).toBe("https://h.test/portal/a%20b");
    expect(direccionPublicaDelPortal(null, "x")).toBe("/portal/x");
    expect(direccionPublicaDelPortal("h.test", "x", true)).toBe("https://h.test");
    // Sin host no hay raíz: solo el camino, aunque se diga que es la raíz.
    expect(direccionPublicaDelPortal(null, "x", true)).toBe("/portal/x");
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

describe("imagenDelPortalParaAdministrar (la imagen guardada en la vista previa de la app)", () => {
  const BYTES = new Uint8Array([82, 73, 70, 70, 1, 2, 3]);
  const bueno = () => ok(BYTES);
  const pedidos = (m: ReturnType<typeof montar>) =>
    m.llamadas.filter((l) => l.que === "traerImagen").length;

  it("la ruta que arma la lectura es la del host de la app, con la versión guardada; sin imagen guardada, sin ruta", async () => {
    expect(rutaDeLaImagenParaAdministrar("1700000000")).toBe(
      "/catalogo/portal/imagen/1700000000.webp",
    );
    const r = await verElPortal(montar().d, contexto);
    expect(r.ok && r.dato?.rutaDeLaImagen).toBe("/catalogo/portal/imagen/1700000000.webp");
    const sin = await verElPortal(
      montar({
        ver: () =>
          ok({
            portal: { ...PORTAL, datos: { ...PORTAL.datos, imagen: null } },
            rutaPublica: `/s/portal/${CODIGO}`,
            sucursales: [],
            cuentasDeImagen: ["demo"],
          }),
      }).d,
      contexto,
    );
    expect(sin.ok && sin.dato?.rutaDeLaImagen).toBeNull();
  });

  it("con la versión guardada y la cuenta declarada entrega los bytes y sale a pedir UNA vez, aunque la pidan varios a la vez (idempotente)", async () => {
    const m = montar({}, null, bueno);
    const lecturas = await Promise.all(
      [1, 2, 3].map(() => imagenDelPortalParaAdministrar(m.d, contexto, "1700000000.webp")),
    );
    expect(lecturas.every((b) => b !== null && b.length === BYTES.length)).toBe(true);
    await imagenDelPortalParaAdministrar(m.d, contexto, "1700000000.webp");
    expect(pedidos(m)).toBe(1);
  });

  it("todo lo demás es null y no cuesta un pedido al proveedor: versión que no es la guardada o mal escrita, sin portal, sin imagen, cuenta no declarada, sin permiso", async () => {
    const caso = async (tramo: string, cambios: Parameters<typeof montar>[0] = {}) => {
      const m = montar(cambios, null, bueno);
      return { r: await imagenDelPortalParaAdministrar(m.d, contexto, tramo), m };
    };
    for (const tramo of ["1699999999.webp", "1700000000", "1700000000.png", ".webp", ""]) {
      const { r, m } = await caso(tramo);
      expect(r, tramo).toBeNull();
      expect(pedidos(m), tramo).toBe(0);
    }
    for (const cambios of [
      { ver: () => ok(null) },
      { ver: () => err("SIN_PERMISO") },
      {
        ver: () =>
          ok({
            portal: { ...PORTAL, datos: { ...PORTAL.datos, imagen: null } },
            rutaPublica: "",
            sucursales: [],
            cuentasDeImagen: ["demo"],
          }),
      },
      {
        ver: () =>
          ok({ portal: PORTAL, rutaPublica: "", sucursales: [], cuentasDeImagen: ["otra"] }),
      },
    ]) {
      const { r, m } = await caso("1700000000.webp", cambios);
      expect(r).toBeNull();
      expect(pedidos(m)).toBe(0);
    }
  });

  it("falla cerrado: si el traedor no puede, es null (nunca un error en la pantalla)", async () => {
    const m = montar({}, null, null);
    expect(await imagenDelPortalParaAdministrar(m.d, contexto, "1700000000.webp")).toBeNull();
    expect(pedidos(m)).toBe(1);
  });
});
