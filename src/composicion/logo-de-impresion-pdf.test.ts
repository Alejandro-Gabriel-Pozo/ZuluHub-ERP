import { describe, expect, it } from "vitest";
import { crearMemoriaDeLogos } from "../capacidades/activos/memoria-de-logos";
import { empresaId } from "../primitivas/identificadores/marca";
import { err, ok } from "../primitivas/resultado/resultado";
import type { ErrorDeTraida } from "../puertos/imagenes-externas";
import { logoDeImpresion, type DependenciasDelLogo } from "./logo-de-impresion";

/**
 * El logo del PDF (DEC-FIS-054): mismo camino que el de la hoja pero con el formato del PDF. Se trae SOLO el formato que se pide (sin viaje doble), con su propio destino (JPEG sobre fondo blanco) y
 * su propia clave de memoria; cualquier falla da `null` y deja una línea en el registro con un motivo de lista cerrada, sin dirección, empresa ni datos del cliente.
 */
const URL_DEL_LOGO = "https://res.cloudinary.com/mi-cuenta/image/upload/v1700000000/logo.webp";
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
const A = empresaId("empresa-a");
const B = empresaId("empresa-b");

type Resultados = Readonly<{
  webp?: () => Promise<ReturnType<typeof ok<Uint8Array>> | ReturnType<typeof err<ErrorDeTraida>>>;
  jpeg?: () => Promise<ReturnType<typeof ok<Uint8Array>> | ReturnType<typeof err<ErrorDeTraida>>>;
}>;

function armar(r: Resultados = {}) {
  const pedidos: { formato: "WEBP" | "JPEG"; ruta: string }[] = [];
  const registro: string[] = [];
  const d: DependenciasDelLogo = {
    traedor: {
      traerLogo: (destino) => {
        pedidos.push({ formato: "WEBP", ruta: destino.ruta });
        return (r.webp ?? (() => Promise.resolve(ok(WEBP))))();
      },
      traerLogoParaPdf: (destino) => {
        pedidos.push({ formato: "JPEG", ruta: destino.ruta });
        return (r.jpeg ?? (() => Promise.resolve(ok(JPEG))))();
      },
    },
    memoria: crearMemoriaDeLogos(() => 0),
    registrar: (detalle) => registro.push(detalle),
  };
  return { d, pedidos, registro };
}

describe("logoDeImpresion para el PDF", () => {
  it("trae SOLO el JPEG (sin viaje doble) y sale como data: JPEG en base64", async () => {
    const { d, pedidos, registro } = armar();
    expect(await logoDeImpresion(d, A, URL_DEL_LOGO, "PDF")).toBe(
      `data:image/jpeg;base64,${Buffer.from(JPEG).toString("base64")}`,
    );
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]?.formato).toBe("JPEG");
    expect(pedidos[0]?.ruta).toContain("b_white,f_jpg");
    expect(registro).toEqual([]);
  });

  it("la hoja en pantalla sigue pidiendo solo el WebP, y es el formato por defecto", async () => {
    const { d, pedidos } = armar();
    const porDefecto = await logoDeImpresion(d, A, URL_DEL_LOGO);
    expect(porDefecto).toBe(`data:image/webp;base64,${Buffer.from(WEBP).toString("base64")}`);
    expect(pedidos.map((p) => p.formato)).toEqual(["WEBP"]);
  });

  it("el WebP de la pantalla y el JPEG del PDF no comparten memoria: cada formato hace su viaje, una sola vez", async () => {
    const { d, pedidos } = armar();
    const pdf = await logoDeImpresion(d, A, URL_DEL_LOGO, "PDF");
    const pantalla = await logoDeImpresion(d, A, URL_DEL_LOGO, "PANTALLA");
    expect(pdf).toContain("image/jpeg");
    expect(pantalla).toContain("image/webp");
    await logoDeImpresion(d, A, URL_DEL_LOGO, "PDF");
    await logoDeImpresion(d, A, URL_DEL_LOGO, "PANTALLA");
    expect(pedidos.map((p) => p.formato)).toEqual(["JPEG", "WEBP"]);
  });

  it("pedidos a la vez del mismo logo son UN solo viaje; otra empresa no comparte lo traído", async () => {
    const { d, pedidos } = armar();
    const [uno, dos] = await Promise.all([
      logoDeImpresion(d, A, URL_DEL_LOGO, "PDF"),
      logoDeImpresion(d, A, URL_DEL_LOGO, "PDF"),
    ]);
    expect(uno).toBe(dos);
    expect(pedidos).toHaveLength(1);
    await logoDeImpresion(d, B, URL_DEL_LOGO, "PDF");
    expect(pedidos).toHaveLength(2);
  });

  it("sin dirección no sale a ninguna parte ni se avisa nada", async () => {
    const { d, pedidos, registro } = armar();
    expect(await logoDeImpresion(d, A, null, "PDF")).toBeNull();
    expect(pedidos).toHaveLength(0);
    expect(registro).toEqual([]);
  });

  it.each([
    "http://evil.test/mi-cuenta/image/upload/v1/logo.webp",
    "https://res.cloudinary.com.evil.test/mi-cuenta/image/upload/v1/logo.webp",
    "https://res.cloudinary.com/mi-cuenta/video/upload/v1/logo.webp",
    "no es una dirección",
  ])("una dirección que el proveedor no admite (%s) no se pide y se avisa", async (direccion) => {
    const { d, pedidos, registro } = armar();
    expect(await logoDeImpresion(d, A, direccion, "PDF")).toBeNull();
    expect(pedidos).toHaveLength(0);
    expect(registro).toHaveLength(1);
    expect(registro[0]).toMatch(/^LOGO_DE_IMPRESION formato=PDF motivo=[A-Z_]+$/);
  });
});

describe("cada falla del logo del PDF queda en el registro (sin datos del cliente)", () => {
  it.each([
    "TIEMPO_AGOTADO",
    "NO_ES_UNA_IMAGEN",
    "IMAGEN_NO_PERMITIDA",
    "TIPO_NO_PERMITIDO",
    "DEMASIADO_GRANDE",
    "ESTADO_INESPERADO",
    "DIRECCION_NO_PERMITIDA",
    "SIN_CONEXION",
    "OCUPADO",
  ] as const)("%s: da null y avisa con ese motivo", async (motivo) => {
    const { d, registro } = armar({ jpeg: () => Promise.resolve(err<ErrorDeTraida>(motivo)) });
    expect(await logoDeImpresion(d, A, URL_DEL_LOGO, "PDF")).toBeNull();
    expect(registro).toEqual([`LOGO_DE_IMPRESION formato=PDF motivo=${motivo}`]);
  });

  it("una excepción del traedor da null y avisa EXCEPCION, sin el mensaje de la excepción", async () => {
    const { d, registro } = armar({ jpeg: () => Promise.reject(new Error("clave secreta 123")) });
    expect(await logoDeImpresion(d, A, URL_DEL_LOGO, "PDF")).toBeNull();
    expect(registro).toEqual(["LOGO_DE_IMPRESION formato=PDF motivo=EXCEPCION"]);
  });

  it("el aviso no lleva la dirección, la empresa ni la cuenta del proveedor", async () => {
    const { d, registro } = armar({
      jpeg: () => Promise.resolve(err<ErrorDeTraida>("SIN_CONEXION")),
    });
    await logoDeImpresion(d, A, URL_DEL_LOGO, "PDF");
    const texto = registro.join("\n");
    for (const dato of ["mi-cuenta", "cloudinary", "empresa-a", "logo.webp", "1700000000"]) {
      expect(texto).not.toContain(dato);
    }
  });

  it("un registro que lanza no cambia el resultado: sigue siendo null", async () => {
    const { d } = armar({ jpeg: () => Promise.resolve(err<ErrorDeTraida>("TIEMPO_AGOTADO")) });
    const roto: DependenciasDelLogo = {
      ...d,
      registrar: () => {
        throw new Error("el registro se cayó");
      },
    };
    expect(await logoDeImpresion(roto, A, URL_DEL_LOGO, "PDF")).toBeNull();
  });

  it("sin registro configurado, la falla da null igual", async () => {
    const { d } = armar({ jpeg: () => Promise.resolve(err<ErrorDeTraida>("TIEMPO_AGOTADO")) });
    const sinRegistro: DependenciasDelLogo = { traedor: d.traedor, memoria: d.memoria };
    expect(await logoDeImpresion(sinRegistro, A, URL_DEL_LOGO, "PDF")).toBeNull();
  });

  it("un fallo definitivo se recuerda (no se vuelve a pedir en cada descarga) y el aviso sale una vez", async () => {
    const { d, pedidos, registro } = armar({
      jpeg: () => Promise.resolve(err<ErrorDeTraida>("NO_ES_UNA_IMAGEN")),
    });
    await logoDeImpresion(d, A, URL_DEL_LOGO, "PDF");
    await logoDeImpresion(d, A, URL_DEL_LOGO, "PDF");
    expect(pedidos).toHaveLength(1);
    expect(registro).toHaveLength(1);
  });
});
