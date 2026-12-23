import { EventEmitter } from "node:events";
import { request as pedirPorHttp, type IncomingMessage, type ServerResponse } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { servidorFalso, type ServidorFalso } from "../../../test/utilidades/arca-servidor";
import {
  ascii,
  bytesDe,
  construirJpeg,
  construirPng,
  EOI,
  escaneo,
  segmentoJpeg,
  SOI,
  sof,
  webpVp8,
} from "../../../test/utilidades/imagenes";
import {
  armarDestinoDeLogo,
  armarDestinoDeLogoParaPdf,
  type DestinoValidado,
  type PartesDeDireccion,
} from "../../capacidades/activos/direccion-externa";
import { crearTraedor, DEPENDENCIAS_DE_PRODUCCION, type DependenciasDelTraedor } from "./traedor";

/**
 * El perfil del logo del PDF (DEC-FIS-054) del traedor seguro, contra servidores de bucle local: las mismas puertas que el logo WebP (S1 a S9) con otro formato. Una violación inyectada por cada
 * regla: destino, redirecciones y estados, tipo declarado, forma del JPEG, lados, progresivo y CMYK, metadatos, peso por lo que llega, tiempo, dirección de red y pedidos a la vez.
 * Nada sale de la máquina: la guarda de red real queda ACTIVA solo en «dirección no permitida».
 */
const PARTES: PartesDeDireccion = {
  proveedor: "CLOUDINARY",
  cuenta: "demo",
  idPublico: "logo",
  version: "1700000000",
  extension: "png",
};
const destino: DestinoValidado = (() => {
  const armado = armarDestinoDeLogoParaPdf(PARTES, ["demo"]);
  if (!armado.ok) throw new Error("destino de prueba inválido");
  return armado.valor;
})();

const abiertos: (() => Promise<void>)[] = [];
afterEach(async () => {
  await Promise.all(abiertos.splice(0).map((cerrar) => cerrar()));
});
const servidor = async (
  manejador: (p: unknown, r: ServerResponse, q: IncomingMessage) => void,
): Promise<ServidorFalso & Readonly<{ puerto: number }>> => {
  const s = await servidorFalso(manejador);
  abiertos.push(s.cerrar);
  return { ...s, puerto: Number(new URL(s.url).port) };
};

const LIMITES = { pesoMaximo: 100_000, conexionMs: 150, totalMs: 500, simultaneas: 8 };
const enBucleLocal = (
  puerto: number,
  cambios: Partial<DependenciasDelTraedor> = {},
): DependenciasDelTraedor => ({
  resolver: () => Promise.resolve(["127.0.0.1"]),
  direccionPermitida: () => true,
  solicitar: pedirPorHttp,
  puerto,
  limites: { ...LIMITES },
  ...cambios,
});
const traer = (puerto: number, cambios: Partial<DependenciasDelTraedor> = {}) =>
  crearTraedor(enBucleLocal(puerto, cambios)).traerLogoParaPdf(destino);

const DQT = segmentoJpeg(0xdb, [0, ...Array.from({ length: 64 }, () => 16)]);
const DHT = segmentoJpeg(0xc4, [0x00, ...Array.from({ length: 16 }, () => 0), 0]);
const jpeg = (
  o: { ancho?: number; alto?: number; antes?: readonly number[]; cola?: readonly number[] } = {},
): Uint8Array =>
  construirJpeg({ ancho: 100, alto: 80, ...o, antes: [...DQT, ...(o.antes ?? []), ...DHT] });
const JPEG = jpeg();
const enviar = (r: ServerResponse, cuerpo: Uint8Array, tipo = "image/jpeg"): void => {
  r.writeHead(200, { "Content-Type": tipo, "Content-Length": String(cuerpo.length) });
  r.end(Buffer.from(cuerpo));
};
/** Un servidor que contesta siempre lo mismo. */
const contesta = (cuerpo: Uint8Array, tipo = "image/jpeg") =>
  servidor((_p, r) => enviar(r, cuerpo, tipo));

describe("un logo JPEG bueno", () => {
  it("se devuelve igual, con el destino exacto del PDF y solo las cabeceras fijas (Accept: image/jpeg)", async () => {
    const s = await contesta(JPEG);
    expect(await traer(s.puerto)).toEqual({ ok: true, valor: JPEG });
    const [pedido] = s.pedidos;
    expect(pedido?.ruta).toBe(
      "/demo/image/upload/c_limit,w_240,h_240,b_white,f_jpg,q_80/v1700000000/logo.png",
    );
    expect(pedido?.cabeceras).toEqual({
      host: "res.cloudinary.com",
      accept: "image/jpeg",
      "accept-encoding": "identity",
      "user-agent": "pedernal-carta/1",
      connection: "close",
    });
  });

  it("acepta 240 por 240 y el tipo en mayúsculas", async () => {
    const s = await contesta(jpeg({ ancho: 240, alto: 240 }), "IMAGE/JPEG");
    expect((await traer(s.puerto)).ok).toBe(true);
  });

  it("el pedido del WebP sigue siendo el de siempre (accept: image/webp), sin cambios", async () => {
    const webp = webpVp8(100, 80);
    const s = await servidor((_p, r) => enviar(r, webp, "image/webp"));
    const logo = armarDestinoDeLogo(PARTES, ["demo"]);
    if (!logo.ok) throw new Error("destino");
    expect(await crearTraedor(enBucleLocal(s.puerto)).traerLogo(logo.valor)).toEqual({
      ok: true,
      valor: webp,
    });
    expect(s.pedidos[0]?.cabeceras["accept"]).toBe("image/webp");
  });
});

describe("el logo JPEG sale sin metadatos (lista de permitidos)", () => {
  it.each([
    ["EXIF con ubicación", segmentoJpeg(0xe1, [...ascii("Exif"), 0, 0, 0x47, 0x50, 0x53])],
    ["XMP", segmentoJpeg(0xe1, [...ascii("http://ns.adobe.com/xap/1.0/"), 0, 1])],
    ["perfil ICC", segmentoJpeg(0xe2, [...ascii("ICC_PROFILE"), 0, 1, 1, 9])],
    ["IPTC de Photoshop", segmentoJpeg(0xed, [...ascii("Photoshop 3.0"), 0, 8, 4])],
    ["JFIF con miniatura", segmentoJpeg(0xe0, [...ascii("JFXX"), 0, 0x10, 1, 2, 3])],
    ["comentario", segmentoJpeg(0xfe, ascii("de Fulano"))],
  ])("%s no llega", async (_nombre, segmento) => {
    const s = await contesta(jpeg({ antes: segmento, cola: [1, 2, 3] }));
    const r = await traer(s.puerto);
    expect(r).toEqual({ ok: true, valor: JPEG });
  });
});

describe("no hay redirecciones ni otros estados", () => {
  it.each([301, 302, 307, 308])(
    "un %i no se sigue: el otro servidor no recibe nada",
    async (estado) => {
      const otro = await contesta(JPEG);
      const s = await servidor((_p, r) => {
        r.writeHead(estado, { Location: otro.url });
        r.end();
      });
      expect(await traer(s.puerto)).toEqual({ ok: false, error: "ESTADO_INESPERADO" });
      expect(otro.pedidos).toHaveLength(0);
    },
  );

  it.each([204, 206, 404, 500])("un %i corta", async (estado) => {
    const s = await servidor((_p, r) => {
      r.writeHead(estado, { "Content-Type": "image/jpeg" });
      r.end(Buffer.from(JPEG));
    });
    expect(await traer(s.puerto)).toEqual({ ok: false, error: "ESTADO_INESPERADO" });
  });
});

describe("el tipo declarado tiene que ser image/jpeg", () => {
  it.each([
    ["image/webp", JPEG],
    ["image/png", JPEG],
    ["image/svg+xml", Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")],
    ["text/html", Buffer.from("<html></html>")],
    ["image/jpeg; charset=utf-8", JPEG],
    ["image/jpg", JPEG],
    ["", JPEG],
  ])("«%s» no pasa", async (tipo, cuerpo) => {
    const s = await servidor((_p, r) => {
      r.writeHead(200, tipo === "" ? {} : { "Content-Type": tipo });
      r.end(Buffer.from(cuerpo));
    });
    expect(await traer(s.puerto)).toEqual({ ok: false, error: "TIPO_NO_PERMITIDO" });
  });
});

describe("lo que dice ser JPEG y no lo es, o no sirve para el PDF", () => {
  const noEsUnaImagen = [
    ["un WebP con tipo de JPEG", webpVp8(100, 80)],
    ["un PNG con tipo de JPEG", construirPng()],
    ["un cuerpo vacío", new Uint8Array(0)],
    ["una firma falsa (FFD8 y basura)", bytesDe(SOI, [1, 2, 3, 4, 5, 6])],
    ["un JPEG cortado a la mitad", JPEG.subarray(0, JPEG.length - 12)],
    [
      "un JPEG de 12 bits (la cabecera no es de las que se leen)",
      bytesDe(SOI, DQT, sof(100, 80, { precision: 12 }), escaneo(), EOI),
    ],
    ["un JPEG sin escaneo", bytesDe(SOI, DQT, sof(10, 10), EOI)],
  ] as const;
  it.each(noEsUnaImagen)("%s", async (_nombre, cuerpo) => {
    const s = await contesta(cuerpo);
    const r = await traer(s.puerto);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("NO_ES_UNA_IMAGEN");
  });

  const noPermitida = [
    [
      "un JPEG progresivo (SOF2)",
      bytesDe(SOI, DQT, sof(100, 80, { marcador: 0xc2 }), escaneo(), EOI),
    ],
    [
      "un JPEG CMYK (4 componentes)",
      bytesDe(SOI, DQT, sof(100, 80, { componentes: 4 }), escaneo(), EOI),
    ],
    [
      "un JPEG de 2 componentes",
      bytesDe(SOI, DQT, sof(100, 80, { componentes: 2 }), escaneo(), EOI),
    ],
    [
      "un JPEG sin pérdida (SOF3)",
      bytesDe(SOI, DQT, sof(100, 80, { marcador: 0xc3 }), escaneo(), EOI),
    ],
    ["más de 240 de ancho", jpeg({ ancho: 241, alto: 10 })],
    ["más de 240 de alto", jpeg({ ancho: 10, alto: 241 })],
    ["un marcador fuera de la lista (DNL)", jpeg({ antes: segmentoJpeg(0xdc, [0, 1, 2, 3]) })],
  ] as const;
  it.each(noPermitida)("%s", async (_nombre, cuerpo) => {
    const s = await contesta(cuerpo);
    expect(await traer(s.puerto)).toEqual({ ok: false, error: "IMAGEN_NO_PERMITIDA" });
  });
});

describe("el tamaño se mide por lo que llega", () => {
  it("un Content-Length enorme se corta antes de leer nada", async () => {
    const s = await servidor((_p, r) => {
      r.writeHead(200, { "Content-Type": "image/jpeg", "Content-Length": "5000000" });
      r.write("x");
    });
    expect(await traer(s.puerto)).toEqual({ ok: false, error: "DEMASIADO_GRANDE" });
  });

  it("un cuerpo por trozos (sin Content-Length) se corta cuando pasa el tope", async () => {
    const s = await servidor((_p, r) => {
      r.writeHead(200, { "Content-Type": "image/jpeg" });
      r.write(Buffer.alloc(60_000, 1));
      r.write(Buffer.alloc(60_000, 1));
      r.end();
    });
    expect(await traer(s.puerto)).toEqual({ ok: false, error: "DEMASIADO_GRANDE" });
  });

  it("un Content-Length que miente (dice 1 KB y manda mucho más) no entrega nada", async () => {
    const s = await servidor((_p, r) => {
      r.writeHead(200, { "Content-Type": "image/jpeg", "Content-Length": "1000" });
      r.write(Buffer.alloc(150_000, 1));
    });
    const r = await traer(s.puerto);
    expect(r.ok).toBe(false);
  });
});

describe("el tiempo", () => {
  it("una respuesta que se cuelga después de los encabezados se corta en el tiempo total", async () => {
    const s = await servidor((_p, r) => {
      r.writeHead(200, { "Content-Type": "image/jpeg" });
      r.write(Buffer.from(JPEG.subarray(0, 10)));
    });
    expect(await traer(s.puerto)).toEqual({ ok: false, error: "TIEMPO_AGOTADO" });
  });

  it("un servidor que no contesta nunca se corta en el tiempo total", async () => {
    const s = await servidor(() => undefined);
    expect(await traer(s.puerto)).toEqual({ ok: false, error: "TIEMPO_AGOTADO" });
  });
});

describe("el destino y la red", () => {
  it("no se arma un destino para una cuenta no declarada ni para partes inválidas", () => {
    expect(armarDestinoDeLogoParaPdf(PARTES, ["otra"])).toEqual({
      ok: false,
      error: "CUENTA_NO_DECLARADA",
    });
    expect(armarDestinoDeLogoParaPdf({ ...PARTES, cuenta: "../x" }, ["../x"])).toEqual({
      ok: false,
      error: "PARTES_INVALIDAS",
    });
    expect(armarDestinoDeLogoParaPdf({ ...PARTES, idPublico: "a?b" }, ["demo"]).ok).toBe(false);
  });

  it("el host es el literal del proveedor y la ruta no admite nada del comerciante fuera de las partes", () => {
    expect(destino.host).toBe("res.cloudinary.com");
    expect(destino.variante).toBe("LOGO_PDF");
    expect(destino.url).toBe(
      "https://res.cloudinary.com/demo/image/upload/c_limit,w_240,h_240,b_white,f_jpg,q_80/v1700000000/logo.png",
    );
  });

  it.each(["127.0.0.1", "10.0.0.1", "169.254.169.254", "::1", "::ffff:127.0.0.1"])(
    "%s no se pide jamás (con la guarda de producción)",
    async (ip) => {
      const llamadas: unknown[] = [];
      const solicitar = ((opciones: unknown) => {
        llamadas.push(opciones);
        return Object.assign(new EventEmitter(), { destroy: vi.fn(), end: vi.fn() });
      }) as unknown as DependenciasDelTraedor["solicitar"];
      const r = await crearTraedor({
        ...DEPENDENCIAS_DE_PRODUCCION,
        resolver: () => Promise.resolve([ip]),
        solicitar,
      }).traerLogoParaPdf(destino);
      expect(r).toEqual({ ok: false, error: "DIRECCION_NO_PERMITIDA" });
      expect(llamadas).toHaveLength(0);
    },
  );
});

describe("los pedidos a la vez", () => {
  it("con un solo lugar, el segundo pedido se rechaza sin conectar y después todo vuelve a andar", async () => {
    const s = await servidor((_p, r) => setTimeout(() => enviar(r, JPEG), 80));
    const traedor = crearTraedor(
      enBucleLocal(s.puerto, { limites: { ...LIMITES, simultaneas: 1, totalMs: 1000 } }),
    );
    const [uno, dos] = await Promise.all([
      traedor.traerLogoParaPdf(destino),
      traedor.traerLogoParaPdf(destino),
    ]);
    expect([uno.ok, dos.ok].sort()).toEqual([false, true]);
    const rechazado = uno.ok ? dos : uno;
    expect(rechazado).toEqual({ ok: false, error: "OCUPADO" });
    expect(s.pedidos).toHaveLength(1);
    expect((await traedor.traerLogoParaPdf(destino)).ok).toBe(true);
  });
});
