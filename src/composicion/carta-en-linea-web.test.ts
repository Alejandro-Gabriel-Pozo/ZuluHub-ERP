import { describe, expect, it } from "vitest";
import { crearMemoriaDeLogos } from "../capacidades/activos/memoria-de-logos";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  cambiarElEstadoDeLaCartaEnLinea,
  direccionPublicaDeLaCarta,
  guardarLaCartaEnLinea,
  verLaCartaEnLinea,
  type DependenciasDeCartaEnLineaWeb,
} from "./carta-en-linea-web";

/**
 * La pantalla «Carta en línea» (C1) con el módulo simulado: qué lee y qué pide la composición, y qué sale hacia la pantalla en cada resultado. Contra la base real,
 * `test/integracion/carta-en-linea-web.test.ts`.
 */
const CARTA = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const SUCURSAL = "5c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
const OTRA = "7d2e1f00-1111-4222-8333-944455556666";
const CODIGO = "AbCdEfGhIjKlMnOpQrStUv";
const contexto = { empresaId: "e1" } as unknown as ContextoOperativo;

const VIGENTE = {
  id: CARTA,
  codigo: CODIGO,
  rutaPublica: `/s/carta/${CODIGO}`,
  nombre: "Parador",
  rubro: "Parrilla",
  lugar: null,
  mensajeDePortada: "Desliza para ver el menú",
  estado: "FUERA_DE_LINEA",
  modelo: "LISTA",
  cara: "BOLICHE",
  colorPropio: "#1f4e79",
  logo: {
    proveedor: "CLOUDINARY",
    cuenta: "demo",
    idPublico: "logos/parador",
    version: "1700000000",
    extension: "png",
  },
  nombreDeDireccion: null,
  portada: {
    proveedor: "CLOUDINARY",
    cuenta: "demo",
    idPublico: "portadas/parador",
    version: "1700000001",
    extension: "jpg",
  },
  redes: {
    instagram: "https://www.instagram.com/parador",
    whatsapp: "542991234567",
    ubicacion: null,
    facebook: null,
  },
  version: 3,
};
const PORTADA_DIRECCION =
  "https://res.cloudinary.com/demo/image/upload/v1700000001/portadas/parador.jpg";
const LOGO_DIRECCION = "https://res.cloudinary.com/demo/image/upload/v1700000000/logos/parador.png";
const VISIBILIDAD = {
  salen: 12,
  faltan: { desactivados: 1, ocultos: 2, sinSeccion: 3, sinPrecio: 4 },
};

type Montaje = {
  vista: () => unknown;
  guardar: () => unknown;
  /** Lo que devuelve el traedor del logo: por defecto no pudo (el QR sale común). */
  logo: () => unknown;
  /** Lo que devuelve la consulta del portal (su logo es el de la empresa): por defecto, sin portal. */
  portal: () => unknown;
  llamadas: { que: string; entrada: unknown }[];
  registrados: string[];
};
const montar = (
  cambios: Partial<Pick<Montaje, "vista" | "guardar" | "logo" | "portal">> = {},
  hostPropio: string | null = null,
) => {
  const m: Montaje = {
    vista: () =>
      ok({
        carta: VIGENTE,
        sucursalActiva: true,
        visibilidad: VISIBILIDAD,
        cuentasDeImagen: ["demo"],
      }),
    guardar: () =>
      ok({ cartaId: CARTA, codigo: CODIGO, estado: "EN_LINEA", version: 4, yaExistia: false }),
    logo: () => err("SIN_CONEXION"),
    portal: () => ok(null),
    llamadas: [],
    registrados: [],
    ...cambios,
  };
  // Una memoria por montaje: un fallo recordado de una prueba no se hereda en la siguiente.
  const memoria = crearMemoriaDeLogos(() => 0);
  const d = {
    casosDeUso: () => ({
      guardarCartaPublica: (_c: unknown, entrada: unknown) => {
        m.llamadas.push({ que: "guardar", entrada });
        return Promise.resolve(m.guardar());
      },
    }),
    consultas: () => ({
      verCartaPublica: (_c: unknown, entrada: unknown) => {
        m.llamadas.push({ que: "ver", entrada });
        return Promise.resolve(m.vista());
      },
    }),
    hostPublicoDeLaCarta: () => () => Promise.resolve(hostPropio),
    respuesta: { registrar: (detalle: string) => m.registrados.push(detalle) },
    traedorDeLogo: () => ({
      traerLogo: (destino: unknown) => {
        m.llamadas.push({ que: "traerLogo", entrada: destino });
        return Promise.resolve(m.logo());
      },
    }),
    memoriaDeLogo: () => memoria,
    portal: () => ({
      verPortalDeLaVidriera: () => {
        m.llamadas.push({ que: "portal", entrada: null });
        return Promise.resolve(m.portal());
      },
    }),
  } as unknown as DependenciasDeCartaEnLineaWeb;
  return { m, d };
};
const GENERICO = {
  ok: false,
  error: {
    codigo: "CATALOGO_ACCION_NO_PERMITIDA",
    clave: "catalogo.error.accion_no_permitida",
    presentacion: "AVISO",
  },
};
const queLlamo = (m: Montaje) => m.llamadas.map((l) => l.que);

describe("direccionPublicaDeLaCarta", () => {
  it("con host: https y el camino del código; sin host: solo el camino", () => {
    expect(direccionPublicaDeLaCarta("app.ejemplo.test", CODIGO)).toBe(
      `https://app.ejemplo.test/${CODIGO}`,
    );
    expect(direccionPublicaDeLaCarta(null, CODIGO)).toBe(`/${CODIGO}`);
  });
});

describe("verLaCartaEnLinea: el host público de la carta", () => {
  it("la dirección sale con el host público de la carta que entrega la dependencia (propio o de la marca); sin host, solo el camino y sin QR: nunca el host de la aplicación", async () => {
    const con = montar({}, "carta.cliente.test");
    const r1 = await verLaCartaEnLinea(con.d, contexto, { sucursalId: SUCURSAL });
    expect(r1.ok && r1.dato.direccion).toBe(`https://carta.cliente.test/${CODIGO}`);
    const sin = montar();
    const r2 = await verLaCartaEnLinea(sin.d, contexto, { sucursalId: SUCURSAL });
    expect(r2.ok && r2.dato.direccion).toBe(`/${CODIGO}`);
    expect(r2.ok && r2.dato.qrSvg).toBeNull();
    // La entrada ya no trae ningún host: lo que mande el pedido no cambia la dirección.
    const r3 = await verLaCartaEnLinea(con.d, contexto, {
      sucursalId: SUCURSAL,
      hostDeApp: "app.ejemplo.test",
    } as never);
    expect(r3.ok && r3.dato.direccion).toBe(`https://carta.cliente.test/${CODIGO}`);
  });
});

describe("el nombre de la dirección (DEC-CAT-017)", () => {
  it("con nombre elegido la dirección y el QR salen con `/<nombre>`; sin nombre, con el código; el QR de uno y otro difieren", async () => {
    const conNombre = montar(
      {
        vista: () =>
          ok({
            carta: { ...VIGENTE, nombreDeDireccion: "mi-parador" },
            sucursalActiva: true,
            visibilidad: VISIBILIDAD,
          }),
      },
      "carta.cliente.test",
    );
    const r = await verLaCartaEnLinea(conNombre.d, contexto, { sucursalId: SUCURSAL });
    expect(r.ok && r.dato.direccion).toBe("https://carta.cliente.test/mi-parador");
    const sinNombre = await verLaCartaEnLinea(montar({}, "carta.cliente.test").d, contexto, {
      sucursalId: SUCURSAL,
    });
    expect(r.ok && sinNombre.ok && r.dato.qrSvg !== sinNombre.dato.qrSvg).toBe(true);
    expect(direccionPublicaDeLaCarta("carta.cliente.test", CODIGO, "mi-parador")).toBe(
      "https://carta.cliente.test/mi-parador",
    );
  });

  it("guardar: lo que el pedido no trae (nombre, portada, redes) conserva lo vigente; lo que trae lo reemplaza; vacío lo quita; una red sola no toca las otras", async () => {
    const { m, d } = montar();
    const pedido = (extra: Record<string, unknown>) => ({
      cartaId: CARTA,
      sucursalId: SUCURSAL,
      versionEsperada: 3,
      nombre: "Parador",
      rubro: "",
      lugar: "",
      ...extra,
    });
    await guardarLaCartaEnLinea(d, contexto, pedido({}), SUCURSAL);
    expect(m.llamadas[1]?.entrada).toMatchObject({
      nombreDeDireccion: null,
      portada: VIGENTE.portada,
      redes: VIGENTE.redes,
    });
    await guardarLaCartaEnLinea(
      d,
      contexto,
      pedido({
        nombreDeDireccion: "otro-nombre",
        portada: PORTADA_DIRECCION.replace("parador", "nueva"),
        facebook: "https://www.facebook.com/parador",
      }),
      SUCURSAL,
    );
    expect(m.llamadas[3]?.entrada).toMatchObject({
      nombreDeDireccion: "otro-nombre",
      portada: { ...VIGENTE.portada, idPublico: "portadas/nueva" },
      redes: { ...VIGENTE.redes, facebook: "https://www.facebook.com/parador" },
    });
    await guardarLaCartaEnLinea(
      d,
      contexto,
      pedido({ nombreDeDireccion: "", portada: "", instagram: "", whatsapp: "" }),
      SUCURSAL,
    );
    expect(m.llamadas[5]?.entrada).toMatchObject({
      nombreDeDireccion: null,
      portada: null,
      redes: { instagram: null, whatsapp: null, ubicacion: null, facebook: null },
    });
    // Una portada que no es una dirección de un proveedor permitido no es un pedido.
    expect(
      await guardarLaCartaEnLinea(
        d,
        contexto,
        pedido({ portada: "https://otro.sitio/x.png" }),
        SUCURSAL,
      ),
    ).toEqual(GENERICO);
  });

  it("un nombre que ya tiene otra carta de la marca sale con su texto propio («Ese nombre ya está en uso»), sobre el campo del nombre", async () => {
    const { d } = montar({ guardar: () => err("NOMBRE_DE_DIRECCION_EN_USO") });
    const r = await guardarLaCartaEnLinea(
      d,
      contexto,
      {
        cartaId: CARTA,
        sucursalId: SUCURSAL,
        versionEsperada: 3,
        nombre: "Parador",
        rubro: "",
        lugar: "",
        nombreDeDireccion: "mi-parador",
      },
      SUCURSAL,
    );
    expect(r).toMatchObject({
      ok: false,
      error: {
        codigo: "CATALOGO_NOMBRE_DE_DIRECCION_EN_USO",
        clave: "catalogo.error.nombre_de_direccion_en_uso",
        campo: "nombreDeDireccion",
      },
    });
  });

  it("poner en línea o sacar de línea conserva el nombre, la portada y las redes vigentes (si no, un clic las borraría)", async () => {
    const { m, d } = montar({
      vista: () =>
        ok({
          carta: { ...VIGENTE, nombreDeDireccion: "mi-parador" },
          sucursalActiva: true,
          visibilidad: VISIBILIDAD,
        }),
    });
    await cambiarElEstadoDeLaCartaEnLinea(
      d,
      contexto,
      { cartaId: CARTA, sucursalId: SUCURSAL, versionEsperada: 3, estado: "EN_LINEA" },
      SUCURSAL,
    );
    expect(m.llamadas[1]?.entrada).toMatchObject({
      nombreDeDireccion: "mi-parador",
      portada: VIGENTE.portada,
      redes: VIGENTE.redes,
    });
  });
});

describe("verLaCartaEnLinea", () => {
  it("trae la carta con su mensaje de portada pero sin el código, la dirección, un QR que no lleva el texto de la dirección y la cuenta de productos", async () => {
    const { d } = montar({}, "carta.ejemplo.test");
    const r = await verLaCartaEnLinea(d, contexto, { sucursalId: SUCURSAL });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.dato.carta).toEqual({
      id: CARTA,
      nombre: "Parador",
      rubro: "Parrilla",
      lugar: null,
      mensajeDePortada: "Desliza para ver el menú",
      modelo: "LISTA",
      estado: "FUERA_DE_LINEA",
      version: 3,
      cara: "BOLICHE",
      colorPropio: "#1f4e79",
      logo: LOGO_DIRECCION,
      nombreDeDireccion: null,
      portada: PORTADA_DIRECCION,
      redes: VIGENTE.redes,
    });
    expect(r.dato.direccion).toBe(`https://carta.ejemplo.test/${CODIGO}`);
    expect(r.dato.qrSvg).toMatch(/^<svg /);
    expect(r.dato.qrSvg).not.toContain(CODIGO);
    expect(r.dato.salen).toBe(12);
    expect(r.dato.faltan).toEqual({ sinPrecio: 4, sinSeccion: 3, desactivados: 1, ocultos: 2 });
    expect(JSON.stringify(r.dato.carta)).not.toContain(CODIGO);
  });

  it("sin carta: sin dirección ni QR, pero con la cuenta; sin host: la dirección es el camino y no hay QR", async () => {
    const sin = montar({
      vista: () =>
        ok({ carta: null, sucursalActiva: true, visibilidad: VISIBILIDAD, cuentasDeImagen: [] }),
    });
    expect(await verLaCartaEnLinea(sin.d, contexto, { sucursalId: SUCURSAL })).toMatchObject({
      ok: true,
      dato: { carta: null, direccion: null, qrSvg: null, salen: 12 },
    });
    const { d } = montar();
    expect(await verLaCartaEnLinea(d, contexto, { sucursalId: SUCURSAL })).toMatchObject({
      ok: true,
      dato: { direccion: `/${CODIGO}`, qrSvg: null },
    });
  });

  it("el motivo del guard sale tal cual y una excepción sale sin detalle, con referencia", async () => {
    const guard = montar({ vista: () => err("MODULO_EN_DESARROLLO") });
    const r = await verLaCartaEnLinea(guard.d, contexto, { sucursalId: SUCURSAL });
    expect(!r.ok && r.error.codigo).toBe("MODULO_EN_DESARROLLO");
    const rota = montar({
      vista: () => {
        throw new Error("la base no responde");
      },
    });
    const e = await verLaCartaEnLinea(rota.d, contexto, { sucursalId: SUCURSAL });
    expect(e.ok).toBe(false);
    expect(JSON.stringify(e)).not.toContain("la base no responde");
    expect(rota.m.registrados.join(" ")).toContain("la base no responde");
  });
});

describe("guardarLaCartaEnLinea", () => {
  const pedido = (extra: Record<string, unknown> = {}) => ({
    cartaId: CARTA,
    sucursalId: SUCURSAL,
    versionEsperada: 3,
    nombre: "Nuevo",
    rubro: "",
    lugar: "Huinganco",
    ...extra,
  });

  it("pide al caso de uso los textos nuevos con el estado y el mensaje VIGENTES y la versión vista; la empresa y la persona no viajan", async () => {
    const { m, d } = montar();
    const r = await guardarLaCartaEnLinea(
      d,
      contexto,
      { ...pedido(), empresaId: "otra", estado: "EN_LINEA" },
      SUCURSAL,
    );
    expect(r).toEqual({
      ok: true,
      dato: { cartaId: CARTA, estado: "EN_LINEA", version: 4, yaExistia: false },
    });
    expect(queLlamo(m)).toEqual(["ver", "guardar"]);
    expect(m.llamadas[1]?.entrada).toEqual({
      id: CARTA,
      sucursalId: SUCURSAL,
      nombre: "Nuevo",
      rubro: "",
      lugar: "Huinganco",
      mensajeDePortada: "Desliza para ver el menú",
      estado: "FUERA_DE_LINEA",
      modelo: "LISTA",
      cara: "BOLICHE",
      colorPropio: "#1f4e79",
      logo: VIGENTE.logo,
      nombreDeDireccion: VIGENTE.nombreDeDireccion,
      portada: VIGENTE.portada,
      redes: VIGENTE.redes,
      versionEsperada: 3,
    });
  });

  it("la identidad del pedido reemplaza a la vigente: la cara, la paleta o «otro» color y el logo como PARTES; vacío es «sin elegir»; el modelo es el del pedido o, si no lo trae, el vigente", async () => {
    const { m, d } = montar();
    await guardarLaCartaEnLinea(
      d,
      contexto,
      pedido({
        cara: "NOCHE",
        paleta: "otro",
        colorPropio: "#0e7490",
        logo: LOGO_DIRECCION.replace("parador", "nuevo"),
        modelo: "LIBRO",
      }),
      SUCURSAL,
    );
    expect(m.llamadas[1]?.entrada).toMatchObject({
      modelo: "LIBRO",
      cara: "NOCHE",
      colorPropio: "#0e7490",
      logo: { ...VIGENTE.logo, idPublico: "logos/nuevo" },
    });
    await guardarLaCartaEnLinea(d, contexto, pedido({ cara: "", paleta: "", logo: "" }), SUCURSAL);
    expect(m.llamadas[3]?.entrada).toMatchObject({ cara: null, colorPropio: null, logo: null });
    // Sin modelo en el pedido queda el vigente (otra pantalla, un reintento viejo).
    expect(m.llamadas[3]?.entrada).toMatchObject({ modelo: "LISTA" });
    await guardarLaCartaEnLinea(d, contexto, pedido({ paleta: "#17562f" }), SUCURSAL);
    expect(m.llamadas[5]?.entrada).toMatchObject({ colorPropio: "#17562f" });
    // El mensaje de portada: sin él en el pedido queda el vigente; el del pedido lo reemplaza y vacío lo borra.
    expect(m.llamadas[5]?.entrada).toMatchObject({ mensajeDePortada: "Desliza para ver el menú" });
    await guardarLaCartaEnLinea(d, contexto, pedido({ mensaje: "Bienvenidos" }), SUCURSAL);
    expect(m.llamadas[7]?.entrada).toMatchObject({ mensajeDePortada: "Bienvenidos" });
    await guardarLaCartaEnLinea(d, contexto, pedido({ mensaje: "" }), SUCURSAL);
    expect(m.llamadas[9]?.entrada).toMatchObject({ mensajeDePortada: "" });
  });

  it("valores fuera de la lista: cara «X», color «#12345», «otro» sin color, un script en el color y un logo de otro proveedor son el genérico y no se llama a nada", async () => {
    const { m, d } = montar();
    for (const malo of [
      { cara: "X" },
      { paleta: "#12345" },
      { paleta: "otro", colorPropio: "#12345" },
      { paleta: "otro" },
      { paleta: "otro", colorPropio: "<script>" },
      { paleta: "<script>alert(1)</script>" },
      { logo: "https://ejemplo.com/logo.png" },
      { logo: "javascript:alert(1)" },
    ]) {
      expect(
        await guardarLaCartaEnLinea(d, contexto, pedido(malo), SUCURSAL),
        JSON.stringify(malo),
      ).toEqual(GENERICO);
    }
    expect(m.llamadas).toEqual([]);
  });

  it("un color de bajo contraste se guarda como se eligió (el ajuste se calcula al mostrar)", async () => {
    const { m, d } = montar();
    await guardarLaCartaEnLinea(
      d,
      contexto,
      pedido({ paleta: "otro", colorPropio: "#808080" }),
      SUCURSAL,
    );
    expect(m.llamadas[1]?.entrada).toMatchObject({ colorPropio: "#808080" });
  });

  it("una carta nueva se pide fuera de línea y sin versión", async () => {
    const { m, d } = montar({
      vista: () =>
        ok({ carta: null, sucursalActiva: true, visibilidad: VISIBILIDAD, cuentasDeImagen: [] }),
    });
    await guardarLaCartaEnLinea(d, contexto, pedido({ versionEsperada: null }), SUCURSAL);
    expect(m.llamadas[1]?.entrada).toEqual({
      id: CARTA,
      sucursalId: SUCURSAL,
      nombre: "Nuevo",
      rubro: "",
      lugar: "Huinganco",
      mensajeDePortada: null,
      estado: "FUERA_DE_LINEA",
      modelo: null,
      cara: null,
      colorPropio: null,
      logo: null,
      nombreDeDireccion: null,
      portada: null,
      redes: { instagram: null, whatsapp: null, ubicacion: null, facebook: null },
    });
  });

  it("la sucursal que se mostró tiene que ser la del servidor: si no, el genérico y no se llama a nada", async () => {
    const { m, d } = montar();
    expect(
      await guardarLaCartaEnLinea(d, contexto, pedido({ sucursalId: OTRA }), SUCURSAL),
    ).toEqual(GENERICO);
    expect(m.llamadas).toEqual([]);
  });

  it("un pedido mal formado es el genérico; el nombre vacío tiene su texto aprobado, sobre el campo", async () => {
    const { m, d } = montar();
    expect(await guardarLaCartaEnLinea(d, contexto, { nada: 1 }, SUCURSAL)).toEqual(GENERICO);
    const vacio = await guardarLaCartaEnLinea(d, contexto, pedido({ nombre: "   " }), SUCURSAL);
    expect(!vacio.ok && vacio.error).toMatchObject({
      codigo: "CATALOGO_FALTA_EL_NOMBRE",
      campo: "nombre",
    });
    expect(m.llamadas).toEqual([]);
  });

  it("los errores de negocio salen como el genérico y los del guard, tal cual", async () => {
    for (const interno of [
      "NOMBRE_DE_CARTA_INVALIDO",
      "VERSION_DESACTUALIZADA",
      "CARTA_DE_LA_SUCURSAL_YA_EXISTE",
      "ID_REUTILIZADO",
    ]) {
      const { d } = montar({ guardar: () => err(interno) });
      expect(await guardarLaCartaEnLinea(d, contexto, pedido(), SUCURSAL)).toEqual(GENERICO);
    }
    const { d } = montar({ guardar: () => err("SIN_PERMISO") });
    const r = await guardarLaCartaEnLinea(d, contexto, pedido(), SUCURSAL);
    expect(!r.ok && r.error.codigo).toBe("SIN_PERMISO");
  });
});

describe("cambiarElEstadoDeLaCartaEnLinea", () => {
  const pedido = (extra: Record<string, unknown> = {}) => ({
    cartaId: CARTA,
    sucursalId: SUCURSAL,
    versionEsperada: 3,
    estado: "EN_LINEA",
    ...extra,
  });

  it("pide el ESTADO con los datos vigentes (solo cambia el estado) y la versión vista", async () => {
    const { m, d } = montar();
    const r = await cambiarElEstadoDeLaCartaEnLinea(d, contexto, pedido(), SUCURSAL);
    expect(r).toMatchObject({ ok: true, dato: { estado: "EN_LINEA" } });
    expect(m.llamadas[1]?.entrada).toEqual({
      id: CARTA,
      sucursalId: SUCURSAL,
      nombre: "Parador",
      rubro: "Parrilla",
      lugar: null,
      mensajeDePortada: "Desliza para ver el menú",
      estado: "EN_LINEA",
      modelo: "LISTA",
      cara: "BOLICHE",
      colorPropio: "#1f4e79",
      logo: VIGENTE.logo,
      nombreDeDireccion: VIGENTE.nombreDeDireccion,
      portada: VIGENTE.portada,
      redes: VIGENTE.redes,
      versionEsperada: 3,
    });
  });

  it("una carta que no existe o no es la pedida, una sucursal que no es la del servidor o un estado que no existe: el genérico, sin llamar al caso de uso", async () => {
    const sin = montar({
      vista: () =>
        ok({ carta: null, sucursalActiva: true, visibilidad: VISIBILIDAD, cuentasDeImagen: [] }),
    });
    expect(await cambiarElEstadoDeLaCartaEnLinea(sin.d, contexto, pedido(), SUCURSAL)).toEqual(
      GENERICO,
    );
    const { m, d } = montar();
    expect(
      await cambiarElEstadoDeLaCartaEnLinea(d, contexto, pedido({ cartaId: OTRA }), SUCURSAL),
    ).toEqual(GENERICO);
    expect(
      await cambiarElEstadoDeLaCartaEnLinea(d, contexto, pedido({ sucursalId: OTRA }), SUCURSAL),
    ).toEqual(GENERICO);
    expect(
      await cambiarElEstadoDeLaCartaEnLinea(d, contexto, pedido({ estado: "ALTERNAR" }), SUCURSAL),
    ).toEqual(GENERICO);
    expect(queLlamo(m)).toEqual(["ver"]);
    expect(queLlamo(sin.m)).toEqual(["ver"]);
  });

  it("el error de la perilla del QR apagada sale como el genérico, no como un fallo inesperado; CARTA_SIN_PRODUCTOS_VISIBLES también", async () => {
    for (const error of [
      { codigo: "FUNCION_NO_INCLUIDA", perilla: "vidriera_por_qr" },
      "CARTA_SIN_PRODUCTOS_VISIBLES",
      "SUCURSAL_INACTIVA",
    ]) {
      const { d } = montar({ guardar: () => err(error) });
      expect(await cambiarElEstadoDeLaCartaEnLinea(d, contexto, pedido(), SUCURSAL)).toEqual(
        GENERICO,
      );
    }
  });
});

/** Un WebP mínimo (los bytes importan poco: el adaptador solo exige el `data:` en base64). */
const BYTES_DE_LOGO = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
const PORTAL_CON_LOGO = {
  portal: {
    codigo: "CodigoDelPortal0123456789",
    datos: {
      logoVisible: true,
      logo: {
        proveedor: "CLOUDINARY",
        cuenta: "demo",
        idPublico: "logos/empresa",
        version: "1700000009",
        extension: "png",
      },
    },
  },
  cuentasDeImagen: ["demo"],
};
const CON_HOST = "carta.cliente.test";
/** El QR sin el centro del logo (el respaldo blanco y la imagen que se suman al final del SVG). */
const sinElLogo = (svg: string): string =>
  svg.replace(/<rect [^>]*fill="#ffffff"\/><image [^>]*\/><\/svg>$/, "</svg>");
const qrDe = async (m: ReturnType<typeof montar>) => {
  const r = await verLaCartaEnLinea(m.d, contexto, { sucursalId: SUCURSAL });
  if (!r.ok) throw new Error("la carta no salió");
  return r.dato.qrSvg ?? "";
};

describe("verLaCartaEnLinea: el QR lleva el logo de la sucursal (DDD:60)", () => {
  it("con logo de la sucursal y su cuenta declarada: el QR trae el logo en el centro y codifica la MISMA dirección", async () => {
    const con = montar({ logo: () => ok(BYTES_DE_LOGO) }, CON_HOST);
    const sin = montar({}, CON_HOST);
    const qrCon = await qrDe(con);
    const qrSin = await qrDe(sin);
    expect(qrCon).toContain("<image ");
    expect(qrSin).not.toContain("<image ");
    expect(sinElLogo(qrCon)).toBe(qrSin);
    // No se mira el portal: la sucursal tiene su logo.
    expect(queLlamo(con.m)).not.toContain("portal");
  });

  it("sin logo propio usa el de la empresa (el del portal); sin ninguno, QR común", async () => {
    const sinLogoPropio = { carta: { ...VIGENTE, logo: null }, sucursalActiva: true };
    const vista = () =>
      ok({ ...sinLogoPropio, visibilidad: VISIBILIDAD, cuentasDeImagen: ["demo"] });
    const conEmpresa = montar(
      { vista, portal: () => ok(PORTAL_CON_LOGO), logo: () => ok(BYTES_DE_LOGO) },
      CON_HOST,
    );
    expect(await qrDe(conEmpresa)).toContain("<image ");
    const sinNinguno = montar(
      { vista, portal: () => ok(null), logo: () => ok(BYTES_DE_LOGO) },
      CON_HOST,
    );
    expect(await qrDe(sinNinguno)).not.toContain("<image ");
    expect(queLlamo(sinNinguno.m)).not.toContain("traerLogo");
    const oculto = montar(
      {
        vista,
        portal: () =>
          ok({
            ...PORTAL_CON_LOGO,
            portal: {
              ...PORTAL_CON_LOGO.portal,
              datos: { ...PORTAL_CON_LOGO.portal.datos, logoVisible: false },
            },
          }),
        logo: () => ok(BYTES_DE_LOGO),
      },
      CON_HOST,
    );
    expect(await qrDe(oculto)).not.toContain("<image ");
  });

  it("falla cerrado: si el logo no se puede traer, la cuenta no está declarada o el portal no se puede leer, el QR sale común y la pantalla no falla", async () => {
    const sinTraer = montar({ logo: () => err("TIEMPO_AGOTADO") }, CON_HOST);
    expect(await qrDe(sinTraer)).not.toContain("<image ");
    const cuentaNoDeclarada = montar(
      {
        vista: () =>
          ok({
            carta: VIGENTE,
            sucursalActiva: true,
            visibilidad: VISIBILIDAD,
            cuentasDeImagen: [],
          }),
        logo: () => ok(BYTES_DE_LOGO),
      },
      CON_HOST,
    );
    expect(await qrDe(cuentaNoDeclarada)).not.toContain("<image ");
    expect(queLlamo(cuentaNoDeclarada.m)).not.toContain("traerLogo");
    const portalCaido = montar(
      {
        vista: () =>
          ok({
            carta: { ...VIGENTE, logo: null },
            sucursalActiva: true,
            visibilidad: VISIBILIDAD,
            cuentasDeImagen: ["demo"],
          }),
        portal: () => err("SIN_PERMISO"),
        logo: () => ok(BYTES_DE_LOGO),
      },
      CON_HOST,
    );
    expect(await qrDe(portalCaido)).not.toContain("<image ");
    const portalQueLanza = montar(
      {
        vista: () =>
          ok({
            carta: { ...VIGENTE, logo: null },
            sucursalActiva: true,
            visibilidad: VISIBILIDAD,
            cuentasDeImagen: ["demo"],
          }),
        portal: () => {
          throw new Error("portal caído");
        },
      },
      CON_HOST,
    );
    const r = await verLaCartaEnLinea(portalQueLanza.d, contexto, { sucursalId: SUCURSAL });
    expect(r.ok && r.dato.qrSvg).toMatch(/^<svg /);
  });

  it("sin host no hay QR ni se trae el logo en vano", async () => {
    const sinHost = montar({ logo: () => ok(BYTES_DE_LOGO) });
    const r = await verLaCartaEnLinea(sinHost.d, contexto, { sucursalId: SUCURSAL });
    expect(r.ok && r.dato.qrSvg).toBeNull();
    expect(queLlamo(sinHost.m)).not.toContain("traerLogo");
  });

  it("lecturas repetidas y a la vez traen el logo UNA vez (memoria compartida)", async () => {
    const otraMemoria = crearMemoriaDeLogos(() => 0);
    const m = montar({ logo: () => ok(BYTES_DE_LOGO) }, CON_HOST);
    const d = { ...m.d, memoriaDeLogo: () => otraMemoria } as DependenciasDeCartaEnLineaWeb;
    const lecturas = await Promise.all([
      verLaCartaEnLinea(d, contexto, { sucursalId: SUCURSAL }),
      verLaCartaEnLinea(d, contexto, { sucursalId: SUCURSAL }),
      verLaCartaEnLinea(d, contexto, { sucursalId: SUCURSAL }),
    ]);
    await verLaCartaEnLinea(d, contexto, { sucursalId: SUCURSAL });
    expect(lecturas.every((l) => l.ok && (l.dato.qrSvg ?? "").includes("<image "))).toBe(true);
    expect(queLlamo(m.m).filter((q) => q === "traerLogo")).toHaveLength(1);
  });
});
