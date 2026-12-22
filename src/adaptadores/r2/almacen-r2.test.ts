import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { TAMANO_MAXIMO_DE_ARCHIVO_EN_BYTES } from "../../puertos/almacen-de-archivos";
import { contenidoDeDescarga, crearAlmacenR2 } from "./almacen-r2";

const configuracion = {
  cuentaId: "0123456789abcdef0123456789abcdef",
  bucket: "pedernal-archivos",
  accessKeyId: "clavedepruebaalmacen",
  secretAccessKey: "secreto-de-prueba-del-almacen",
};
const reloj = () => new Date("2026-12-16T12:00:00Z");
type Llamada = { url: string; metodo: string; cabeceras: Record<string, string>; cuerpo: unknown };

function armar(respuestas: Array<Response | Error>) {
  const llamadas: Llamada[] = [];
  const f = ((url: string, init: RequestInit) => {
    llamadas.push({
      url,
      metodo: String(init.method),
      cabeceras: init.headers as Record<string, string>,
      cuerpo: init.body,
    });
    const r = respuestas.shift();
    if (r === undefined) throw new Error("sin respuesta programada");
    return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
  }) as unknown as typeof fetch;
  return { llamadas, almacen: crearAlmacenR2({ configuracion, fetch: f, reloj }) };
}
const cabeza = (tam: number, etag = '"e1"') =>
  new Response(null, { status: 200, headers: { etag, "content-length": String(tam) } });

describe("almacén R2", () => {
  it("firma la subida con el tipo de contenido firmado, host de la cuenta y ruta con el bucket", () => {
    const { almacen } = armar([]);
    const s = almacen.firmarSubida({
      clave: "pendientes/e/s",
      tipoDeContenido: "application/pdf",
      tamanoEnBytes: 10,
    });
    expect(
      s.url.startsWith(
        `https://${configuracion.cuentaId}.r2.cloudflarestorage.com/pedernal-archivos/pendientes/e/s?`,
      ),
    ).toBe(true);
    expect(s.url).toContain("X-Amz-SignedHeaders=content-type%3Bhost");
    expect(s.url).toContain("X-Amz-Expires=600");
    expect(s.url).toContain("%2Fauto%2Fs3%2Faws4_request");
    expect(s.cabeceras).toEqual({ "content-type": "application/pdf" });
    expect(s.url).not.toContain(configuracion.secretAccessKey);
  });

  it("firma la descarga por 60 s con tipo y attachment fijados por nosotros", () => {
    const { almacen } = armar([]);
    const u = new URL(
      almacen.firmarDescarga({
        clave: "archivos/e/a",
        tipoDeContenido: "application/pdf",
        nombreParaMostrar: 'Factura "1".pdf',
      }),
    );
    expect(u.searchParams.get("X-Amz-Expires")).toBe("60");
    expect(u.searchParams.get("response-content-type")).toBe("application/pdf");
    expect(u.searchParams.get("response-content-disposition")).toBe(
      contenidoDeDescarga('Factura "1".pdf'),
    );
  });

  it("el nombre de descarga no deja pasar comillas, saltos de línea ni barras", () => {
    const d = contenidoDeDescarga('a"b\r\nc/d\\e;ñ.pdf');
    expect(d).toBe(
      "attachment; filename=\"a_b__c_d_e__.pdf\"; filename*=UTF-8''a_b__c_d_e_%C3%B1.pdf",
    );
    expect(contenidoDeDescarga("")).toContain('filename="archivo"');
    expect(contenidoDeDescarga("x".repeat(400)).length).toBeLessThan(500);
  });

  it("verifica: tamaño real, etiqueta y SHA-256 de lo guardado, leyéndolo con If-Match", async () => {
    const cuerpo = Buffer.from("contenido");
    const { almacen, llamadas } = armar([
      cabeza(cuerpo.length),
      new Response(cuerpo, { status: 200 }),
    ]);
    const r = await almacen.verificar({ clave: "pendientes/e/s", maximoEnBytes: 100 });
    expect(r).toEqual({
      tipo: "EXISTE",
      tamanoEnBytes: 9,
      etag: '"e1"',
      sha256: createHash("sha256").update(cuerpo).digest("hex"),
    });
    expect(llamadas.map((l) => l.metodo)).toEqual(["HEAD", "GET"]);
    expect(llamadas[1]!.cabeceras["if-match"]).toBe('"e1"');
    expect(llamadas[0]!.cabeceras.authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=clavedepruebaalmacen\/20261216\/auto\/s3\/aws4_request/,
    );
    expect(JSON.stringify(llamadas)).not.toContain(configuracion.secretAccessKey);
  });

  it("verifica: ausente, demasiado grande (sin leer el cuerpo), cambiado en el medio y respuestas raras", async () => {
    expect(
      await armar([new Response(null, { status: 404 })]).almacen.verificar({
        clave: "k",
        maximoEnBytes: 9,
      }),
    ).toEqual({ tipo: "NO_EXISTE" });
    const grande = armar([cabeza(10)]);
    expect(await grande.almacen.verificar({ clave: "k", maximoEnBytes: 9 })).toEqual({
      tipo: "DEMASIADO_GRANDE",
      tamanoEnBytes: 10,
    });
    expect(grande.llamadas).toHaveLength(1);
    const pisado = await armar([cabeza(3), new Response(null, { status: 412 })]).almacen.verificar({
      clave: "k",
      maximoEnBytes: 9,
    });
    expect(pisado).toMatchObject({ tipo: "FALLO", definitivo: false });
    expect(
      await armar([cabeza(3), new Response(null, { status: 404 })]).almacen.verificar({
        clave: "k",
        maximoEnBytes: 9,
      }),
    ).toEqual({ tipo: "NO_EXISTE" });
    expect(
      await armar([new Response(null, { status: 200 })]).almacen.verificar({
        clave: "k",
        maximoEnBytes: 9,
      }),
    ).toMatchObject({ tipo: "FALLO" });
    expect(
      await armar([cabeza(3), new Response("ab", { status: 200 })]).almacen.verificar({
        clave: "k",
        maximoEnBytes: 9,
      }),
    ).toMatchObject({ tipo: "FALLO" });
    expect(
      await armar([cabeza(3), new Response("abcdefghijk", { status: 200 })]).almacen.verificar({
        clave: "k",
        maximoEnBytes: 9,
      }),
    ).toEqual({ tipo: "DEMASIADO_GRANDE", tamanoEnBytes: 11 });
  });

  it("clasifica los fallos: 400 definitivo; 403, 429 y 5xx se reintentan; la red caída también", async () => {
    const f = async (r: Response | Error) =>
      armar([r]).almacen.verificar({ clave: "k", maximoEnBytes: 9 });
    expect(await f(new Response(null, { status: 400 }))).toMatchObject({
      tipo: "FALLO",
      definitivo: true,
      motivo: "el almacén de archivos respondió 400",
    });
    expect(await f(new Response(null, { status: 403 }))).toMatchObject({ definitivo: false });
    expect(await f(new Response(null, { status: 429 }))).toMatchObject({ definitivo: false });
    expect(await f(new Response(null, { status: 503 }))).toMatchObject({ definitivo: false });
    const red = await f(new Error("ECONNRESET https://x?X-Amz-Signature=secreto"));
    expect(red).toMatchObject({ tipo: "FALLO", definitivo: false });
    expect(JSON.stringify(red)).not.toContain("secreto");
  });

  it("copia con x-amz-copy-source-if-match y mapea 200, 412, 404 y el 200 con <Error>", async () => {
    const ok = armar([new Response("<CopyObjectResult/>", { status: 200 })]);
    expect(
      await ok.almacen.copiarSiCoincide({
        origen: "pendientes/e/s",
        destino: "archivos/e/a",
        etag: '"e1"',
      }),
    ).toEqual({ tipo: "COPIADO" });
    expect(ok.llamadas[0]).toMatchObject({ metodo: "PUT" });
    expect(ok.llamadas[0]!.url).toBe(
      `https://${configuracion.cuentaId}.r2.cloudflarestorage.com/pedernal-archivos/archivos/e/a`,
    );
    expect(ok.llamadas[0]!.cabeceras["x-amz-copy-source"]).toBe(
      "/pedernal-archivos/pendientes/e/s",
    );
    expect(ok.llamadas[0]!.cabeceras["x-amz-copy-source-if-match"]).toBe('"e1"');
    expect(ok.llamadas[0]!.cabeceras.authorization).toContain("x-amz-copy-source-if-match");
    const c = (r: Response | Error) =>
      armar([r]).almacen.copiarSiCoincide({ origen: "o", destino: "d", etag: '"e"' });
    expect(await c(new Response(null, { status: 412 }))).toEqual({ tipo: "CAMBIO_EL_ORIGEN" });
    expect(await c(new Response(null, { status: 404 }))).toEqual({ tipo: "ORIGEN_AUSENTE" });
    expect(
      await c(new Response("<Error><Code>InternalError</Code></Error>", { status: 200 })),
    ).toMatchObject({ tipo: "FALLO", definitivo: false });
    expect(await c(new Response(null, { status: 500 }))).toMatchObject({
      tipo: "FALLO",
      definitivo: false,
    });
    expect(await c(new Error("red"))).toMatchObject({ tipo: "FALLO", definitivo: false });
  });

  it("lee el objeto firmando un GET, y distingue lo ausente, lo grande (sin bajarlo) y los fallos", async () => {
    const ok = armar([new Response("contenido", { status: 200 })]);
    const r = await ok.almacen.leer({ clave: "archivos/e/a", maximoEnBytes: 100 });
    expect(r.tipo === "LEIDO" && new TextDecoder().decode(r.bytes)).toBe("contenido");
    expect(ok.llamadas[0]).toMatchObject({ metodo: "GET" });
    expect(ok.llamadas[0]?.cabeceras.authorization).toMatch(/^AWS4-HMAC-SHA256 /);
    const l = (r: Response | Error, max = 100) =>
      armar([r]).almacen.leer({ clave: "k", maximoEnBytes: max });
    expect(await l(new Response(null, { status: 404 }))).toEqual({ tipo: "NO_EXISTE" });
    expect(
      await l(new Response("0123456789", { status: 200, headers: { "content-length": "10" } }), 5),
    ).toEqual({ tipo: "DEMASIADO_GRANDE", tamanoEnBytes: 10 });
    expect(await l(new Response("0123456789", { status: 200 }), 5)).toEqual({
      tipo: "DEMASIADO_GRANDE",
      tamanoEnBytes: 10,
    });
    expect(await l(new Response(null, { status: 503 }))).toMatchObject({
      tipo: "FALLO",
      definitivo: false,
    });
    expect(await l(new Error("red"))).toMatchObject({ tipo: "FALLO", definitivo: false });
  });

  const pdf = { clave: "archivos/e/p", tipoDeContenido: "application/pdf" };
  const bytes = new TextEncoder().encode("%PDF-1");

  it("guarda solo si la clave no existe, firmando el cuerpo y la condición", async () => {
    const { almacen, llamadas } = armar([new Response(null, { status: 200 })]);
    expect(await almacen.guardar({ ...pdf, bytes })).toEqual({ tipo: "GUARDADO", yaEstaba: false });
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]).toMatchObject({ metodo: "PUT", cuerpo: bytes });
    expect(llamadas[0]!.url).toBe(
      `https://${configuracion.cuentaId}.r2.cloudflarestorage.com/pedernal-archivos/archivos/e/p`,
    );
    expect(llamadas[0]!.cabeceras["if-none-match"]).toBe("*");
    expect(llamadas[0]!.cabeceras["content-type"]).toBe("application/pdf");
    expect(llamadas[0]!.cabeceras["x-amz-content-sha256"]).toBe(
      createHash("sha256").update(bytes).digest("hex"),
    );
    expect(llamadas[0]!.cabeceras.authorization).toContain("content-type;host;if-none-match;");
  });

  it("clave ocupada: los mismos bytes son un reintento; otros, no se pisan", async () => {
    const ocupada = () => new Response(null, { status: 412 });
    const g = (lectura: Response | Error) =>
      armar([ocupada(), lectura]).almacen.guardar({ ...pdf, bytes });
    expect(await g(new Response("%PDF-1"))).toEqual({ tipo: "GUARDADO", yaEstaba: true });
    expect(await g(new Response("%PDF-2"))).toEqual({ tipo: "OTRO_CONTENIDO" });
    expect(await g(new Response("%PDF-10"))).toEqual({ tipo: "OTRO_CONTENIDO" });
    expect(await g(new Response(null, { status: 404 }))).toMatchObject({
      tipo: "FALLO",
      definitivo: false,
    });
    expect(await g(new Error("red"))).toMatchObject({ tipo: "FALLO", definitivo: false });
  });

  it("no habla con el almacén ante un tipo o un tamaño no admitidos, y clasifica los fallos", async () => {
    const { almacen, llamadas } = armar([]);
    for (const pedido of [
      { ...pdf, tipoDeContenido: "text/html", bytes },
      { ...pdf, bytes: new Uint8Array(0) },
      { ...pdf, bytes: new Uint8Array(TAMANO_MAXIMO_DE_ARCHIVO_EN_BYTES + 1) },
    ]) {
      expect(await almacen.guardar(pedido)).toMatchObject({ tipo: "FALLO", definitivo: true });
    }
    expect(llamadas).toHaveLength(0);
    const g = (r: Response | Error) => armar([r]).almacen.guardar({ ...pdf, bytes });
    expect(await g(new Response(null, { status: 409 }))).toMatchObject({ definitivo: false });
    expect(await g(new Response(null, { status: 400 }))).toMatchObject({ definitivo: true });
    expect(await g(new Error("red"))).toMatchObject({ tipo: "FALLO", definitivo: false });
  });
});
