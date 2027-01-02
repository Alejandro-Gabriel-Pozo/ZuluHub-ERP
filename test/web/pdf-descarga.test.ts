import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TOPE_DE_PRUEBAS_LARGAS_MS } from "../integracion/topes";
import { texto } from "../../src/capacidades/vocabulario/vocabulario";
import {
  errorDeCodigo,
  type ErrorPublico,
  type Respuesta,
} from "../../src/capacidades/experiencia/respuesta";
import { modeloDeImpresion } from "../../src/modulos/fiscal/dominio/modelo-de-impresion";
import {
  consumidorFinal,
  facturaArmada,
  imprimibleDe,
  receptorInscripto,
  renglon,
} from "../utilidades/facturacion";
import {
  bytesDe,
  construirJpeg,
  EOI,
  escaneo,
  segmentoJpeg,
  SOI,
  sof,
} from "../utilidades/imagenes";
import { imagenesDelPdf, leerElPdf } from "../utilidades/pdf";
import { leerLaPaginaDeRechazo } from "../utilidades/pagina-de-rechazo";

/**
 * La descarga del PDF (`.../comprobantes/[id]/pdf`): misma autorización que la vista de impresión (la pide con `verElModeloDeImpresion` y,
 * si no hay modelo, no se genera nada), sin caché, nombre de archivo seguro, errores genéricos con referencia y sin que el texto del
 * cliente llegue a una respuesta de error ni al registro. Corre el generador REAL; solo se reemplaza la lectura del servidor.
 */
vi.mock("next/headers", () => ({ headers: () => Promise.resolve({ get: () => null }) }));
vi.mock("server-only", () => ({}));
const registro = vi.hoisted((): { detalles: string[] } => ({ detalles: [] }));
vi.mock("../../apps/web/servidor/sesion", () => ({
  dependenciasDeSesion: {
    respuesta: {
      registrar: (detalle: string) => registro.detalles.push(detalle),
      azar: () => new Uint8Array([1, 2, 3, 4]),
    },
  },
}));
const lectura = vi.hoisted(
  (): { llamadas: unknown[]; formatos: unknown[]; respuesta: unknown } => ({
    llamadas: [],
    formatos: [],
    respuesta: null,
  }),
);
vi.mock("../../apps/web/servidor/facturacion", () => ({
  verElModeloDeImpresion: (entrada: unknown, formato?: unknown) => {
    lectura.llamadas.push(entrada);
    lectura.formatos.push(formato);
    return Promise.resolve(lectura.respuesta);
  },
}));

const DQT = segmentoJpeg(0xdb, [0, ...Array.from({ length: 64 }, () => 16)]);
const DHT = segmentoJpeg(0xc4, [0x00, ...Array.from({ length: 16 }, () => 0), 0]);
const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const RUTA = "../../apps/web/app/s/app/(operacion)/facturacion/comprobantes/[id]/pdf/route";
type Ruta = {
  GET: (p: Request, c: { params: Promise<{ id: string }> }) => Promise<Response>;
} & Record<string, unknown>;
const cargar = (): Promise<Ruta> => import(/* @vite-ignore */ RUTA);
const pedir = async (id: string): Promise<Response> =>
  (await cargar()).GET(new Request(`https://app.test/facturacion/comprobantes/${id}/pdf`), {
    params: Promise.resolve({ id }),
  });

/**
 * El modelo de un comprobante de prueba. Con `nombre`, el nombre del cliente se PISA después de armar el modelo: la primitiva de nombres
 * (`nombre-o-razon-social.ts`) ya rechaza emojis y similares al armar el comprobante, pero el PDF no confía en eso (un comprobante viejo,
 * guardado antes de la primitiva, puede traerlos): la guarda del PDF se prueba con un nombre que la primitiva no dejaría pasar.
 */
function modeloDe(nombre?: string) {
  const c = facturaArmada(
    nombre === undefined ? consumidorFinal : { ...receptorInscripto, nombre: "Cliente de prueba" },
    [renglon("1210.00", "1", "21", null, "Torta")],
  );
  const r = modeloDeImpresion(imprimibleDe(c), {
    nombreDeFantasia: null,
    logoUrl: null,
    colorPrincipal: null,
  });
  if (!r.ok) throw new Error(r.error);
  return nombre === undefined ? r.valor : { ...r.valor, receptor: { ...r.valor.receptor, nombre } };
}
const conModelo = (
  modelo: ReturnType<typeof modeloDe>,
  logo: string | null = null,
): Respuesta<unknown> => ({
  ok: true,
  dato: { modelo, qrSvg: "<svg/>", logo },
});
const conError = (error: ErrorPublico): Respuesta<never> => ({ ok: false, error });

// La ruta se carga una vez antes de las pruebas: la primera importación (Next y el generador de PDF) puede pasar los 5 s de una prueba con la
// máquina cargada, y la pagaba la primera de la lista (fallaba por tiempo, no por lo que mide).
beforeAll(async () => {
  await cargar();
}, TOPE_DE_PRUEBAS_LARGAS_MS);

beforeEach(() => {
  lectura.llamadas = [];
  lectura.formatos = [];
  lectura.respuesta = conModelo(modeloDe());
  registro.detalles = [];
});

describe("la descarga del PDF", () => {
  it("entrega el PDF del comprobante con cabeceras de descarga privada, sin caché y con nombre seguro", async () => {
    const respuesta = await pedir(ID);
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("Content-Type")).toBe("application/pdf");
    expect(respuesta.headers.get("Content-Disposition")).toBe(
      'attachment; filename="Factura-B-00001-00000011.pdf"',
    );
    expect(respuesta.headers.get("Cache-Control")).toBe("private, no-store");
    expect(respuesta.headers.get("X-Content-Type-Options")).toBe("nosniff");
    const bytes = new Uint8Array(await respuesta.arrayBuffer());
    expect(respuesta.headers.get("Content-Length")).toBe(String(bytes.length));
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    expect((await leerElPdf(bytes))[0]?.texto).toContain("00001-00000011");
  });

  it("descargar dos veces el mismo comprobante da el mismo PDF byte a byte, aunque pase tiempo entre una descarga y otra (la fecha de creación es la de emisión, no la hora)", async () => {
    const primera = Buffer.from(await (await pedir(ID)).arrayBuffer());
    // La fecha de creación de los metadatos tiene resolución de segundos: si dependiera del reloj, 1,1 s alcanza para que cambie.
    await new Promise((resolver) => setTimeout(resolver, 1100));
    const segunda = Buffer.from(await (await pedir(ID)).arrayBuffer());
    expect(primera.length).toBeGreaterThan(1000);
    expect(segunda.equals(primera)).toBe(true);
  });

  it("pide el modelo solo con el id de la URL: la empresa, el permiso y la sucursal los decide el servidor", async () => {
    await pedir(ID);
    expect(lectura.llamadas).toEqual([{ comprobanteId: ID }]);
  });

  it("pide el logo SOLO en el formato del PDF (JPEG), no el de la pantalla", async () => {
    await pedir(ID);
    expect(lectura.formatos).toEqual(["PDF"]);
  });

  it("el logo que trae la lectura sale en el PDF (una imagen); sin logo, ninguna", async () => {
    const jpeg = construirJpeg({ ancho: 100, alto: 60, antes: [...DQT, ...DHT] });
    const conLogo = `data:image/jpeg;base64,${Buffer.from(jpeg).toString("base64")}`;
    const imagenes = async (): Promise<number> =>
      (await imagenesDelPdf(new Uint8Array(await (await pedir(ID)).arrayBuffer()))).flat().length;
    lectura.respuesta = conModelo(modeloDe(), conLogo);
    expect(await imagenes()).toBe(1);
    lectura.respuesta = conModelo(modeloDe(), null);
    expect(await imagenes()).toBe(0);
    expect(registro.detalles).toEqual([]);
  });

  it("un logo que no sirve (otro formato, progresivo, con forma rara) no frena la descarga: PDF 200 sin logo, igual byte a byte, y el aviso queda en el registro sin datos del cliente", async () => {
    const sinLogo = Buffer.from(await (await pedir(ID)).arrayBuffer());
    for (const logo of [
      "data:image/webp;base64,UklGRg==",
      "https://res.cloudinary.com/x/image/upload/v1/logo.jpg",
      `data:image/jpeg;base64,${Buffer.from(bytesDe(SOI, DQT, sof(10, 10, { marcador: 0xc2 }), escaneo(), EOI)).toString("base64")}`,
    ]) {
      registro.detalles = [];
      lectura.respuesta = conModelo(modeloDe(), logo);
      const respuesta = await pedir(ID);
      expect(respuesta.status).toBe(200);
      expect(Buffer.from(await respuesta.arrayBuffer()).equals(sinLogo)).toBe(true);
      expect(registro.detalles).toEqual(["LOGO_DE_IMPRESION formato=PDF motivo=LOGO_INVALIDO"]);
    }
  });

  it("el nombre del archivo no lleva el CUIT, el nombre del cliente ni el id", async () => {
    lectura.respuesta = conModelo(modeloDe("Ana Pérez"));
    const disposicion = (await pedir(ID)).headers.get("Content-Disposition") ?? "";
    for (const dato of ["Ana", "Pérez", "30-", "0b9f6a1e", "Zulu"])
      expect(disposicion).not.toContain(dato);
  });

  it.each([
    "123",
    "no-es-un-id",
    "../../etc/passwd",
    "0B9F6A1E-2C3D-4E5F-8A7B-9C0D1E2F3A4B",
    `${ID}/..`,
    "<script>",
  ])(
    "un id con otra forma (%s) es «no encontrado»: ni se pregunta, ni se genera nada",
    async (id) => {
      const respuesta = await pedir(id);
      expect(respuesta.status).toBe(422);
      expect(await leerLaPaginaDeRechazo(respuesta)).toMatchObject({
        parrafos: [texto({}, errorDeCodigo("FISCAL_COMPROBANTE_NO_ENCONTRADO").clave)],
        // Con un id que no lo es, «Volver» va a la lista y no escribe nada de lo pedido.
        volver: "/facturacion/comprobantes",
      });
      expect(respuesta.headers.get("Cache-Control")).toBe("private, no-store");
      expect(lectura.llamadas).toEqual([]);
    },
  );

  it.each([
    ["sin sesión", "SESION_VENCIDA", 401],
    ["sin permiso (o fuera de su sucursal)", "SIN_PERMISO", 403],
    ["un comprobante que no existe o no es de la empresa", "FISCAL_COMPROBANTE_NO_ENCONTRADO", 422],
  ] as const)(
    "%s: si no hay modelo no hay PDF, y el error sale como el texto de su motivo, sin código",
    async (_n, codigo, estado) => {
      lectura.respuesta = conError(errorDeCodigo(codigo));
      const respuesta = await pedir(ID);
      expect(respuesta.status).toBe(estado);
      expect(respuesta.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
      expect(respuesta.headers.get("Content-Disposition")).toBeNull();
      expect(respuesta.headers.get("Cache-Control")).toBe("private, no-store");
      expect(respuesta.headers.get("X-Content-Type-Options")).toBe("nosniff");
      const pagina = await leerLaPaginaDeRechazo(respuesta);
      expect(pagina).toMatchObject({
        titulo: texto({}, "fiscal.pantalla.titulo"),
        parrafos: [texto({}, errorDeCodigo(codigo).clave)],
        volver: `/facturacion/comprobantes/${ID}`,
      });
      expect(pagina.html).not.toContain(codigo);
    },
  );

  it("un error inesperado de la lectura sale genérico, con su referencia PD-… y sin detalle", async () => {
    lectura.respuesta = conError({ ...errorDeCodigo("ERROR_INTERNO"), referencia: "PD-ABCD-1234" });
    const respuesta = await pedir(ID);
    expect(respuesta.status).toBe(500);
    expect((await leerLaPaginaDeRechazo(respuesta)).parrafos).toEqual([
      texto({}, errorDeCodigo("ERROR_INTERNO").clave),
      "Referencia: PD-ABCD-1234",
    ]);
  });

  it("un carácter que la tipografía no tiene falla cerrado: error genérico con referencia, y el texto del cliente no sale ni al registro", async () => {
    lectura.respuesta = conModelo(modeloDe("Cliente Secreto 😀"));
    const respuesta = await pedir(ID);
    expect(respuesta.status).toBe(500);
    expect(respuesta.headers.get("Cache-Control")).toBe("private, no-store");
    const { parrafos } = await leerLaPaginaDeRechazo(respuesta);
    const referencia = /PD-[A-Z0-9-]+/.exec(parrafos[1] ?? "")?.[0] ?? "";
    expect(parrafos).toEqual([
      texto({}, errorDeCodigo("ERROR_INTERNO").clave),
      `Referencia: ${referencia}`,
    ]);
    expect(referencia).toMatch(/^PD-/);
    expect(registro.detalles).toHaveLength(1);
    expect(registro.detalles[0]).toContain(referencia);
    expect(registro.detalles[0]).toContain("U+1F600");
    expect(registro.detalles[0]).not.toContain("Secreto");
  });

  it("la ruta solo atiende GET (Next deriva HEAD de él, con la misma autorización y sin cuerpo): cualquier otro método no existe", async () => {
    const ruta = await cargar();
    expect(Object.keys(ruta).sort()).toEqual(["GET", "dynamic", "maxDuration", "runtime"]);
    expect(ruta["runtime"]).toBe("nodejs");
    // El tope de duración (10 s; su motivo y su chequeo, en `max-duration.test.ts`).
    expect(ruta["maxDuration"]).toBe(10);
    // Nunca se genera al compilar ni se sirve de una copia guardada.
    expect(ruta["dynamic"]).toBe("force-dynamic");
  });
});
