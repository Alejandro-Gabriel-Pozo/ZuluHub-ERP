import { describe, expect, it } from "vitest";
import {
  crearLectorDeCorreoRecibido,
  esIdDeCorreoDeResend,
  fechaDeResend,
  interpretarElCorreoRecibido,
  TOPE_DE_LA_RESPUESTA_EN_BYTES,
} from "./correo-recibido";

// La forma del correo real de muestra (16/12/2026), sin datos personales: `from` es la dirección sola, `created_at` es texto de Postgres,
// no hay objeto `authentication` (solo el encabezado) y `text` puede ser nulo.
const CORREO = {
  object: "email",
  id: "11111111-2222-3333-4444-555555555555",
  to: ["p-0123456789abcdef0123456789abcdef@respuestas.ejemplo.test"],
  from: "administracion@proveedor.test",
  created_at: "2026-12-16 15:24:08.705633+00",
  subject: "Re: Pedido de pago",
  html: "<p>no se usa</p>",
  text: "Listo, se paga hoy.",
  headers: {
    "authentication-results": "receptor.ejemplo.test; dmarc=pass header.from=proveedor.test",
    "message-id": "<x@proveedor.test>",
  },
  bcc: [],
  cc: [],
  reply_to: [],
  attachments: [],
};

describe("el correo recibido de Resend", () => {
  it("extrae lo que necesita la recepción: remitente, destinatarios, asunto, cuerpo de texto, fecha y encabezado de autenticación", () => {
    const r = interpretarElCorreoRecibido(CORREO);
    expect(r).toEqual({
      ok: true,
      valor: {
        de: "administracion@proveedor.test",
        para: ["p-0123456789abcdef0123456789abcdef@respuestas.ejemplo.test"],
        asunto: "Re: Pedido de pago",
        cuerpo: "Listo, se paga hoy.",
        recibidaEn: new Date("2026-12-16T15:24:08.705Z"),
        encabezadosDeAutenticacion: [
          "receptor.ejemplo.test; dmarc=pass header.from=proveedor.test",
        ],
      },
    });
  });
  it("el cuerpo es SOLO `text` (puede ser nulo) y el asunto puede faltar", () => {
    const sinTexto = interpretarElCorreoRecibido({ ...CORREO, text: null, subject: undefined });
    expect(sinTexto.ok && sinTexto.valor.cuerpo).toBeNull();
    expect(sinTexto.ok && sinTexto.valor.asunto).toBeNull();
    const soloHtml = interpretarElCorreoRecibido({ ...CORREO, text: undefined });
    expect(soloHtml.ok && soloHtml.valor.cuerpo).toBeNull();
  });
  it("busca el token en `to` y en `cc`, también con nombre entre <>, y acepta un texto suelto", () => {
    const r = interpretarElCorreoRecibido({
      ...CORREO,
      to: ["Alguien <otro@x.test>"],
      cc: ["Administración <p-aaaa@respuestas.ejemplo.test>"],
    });
    expect(r.ok && r.valor.para).toEqual(["otro@x.test", "p-aaaa@respuestas.ejemplo.test"]);
    const suelto = interpretarElCorreoRecibido({ ...CORREO, to: "uno@x.test", cc: undefined });
    expect(suelto.ok && suelto.valor.para).toEqual(["uno@x.test"]);
    const raro = interpretarElCorreoRecibido({ ...CORREO, to: [1, null, "ok@x.test"], cc: {} });
    expect(raro.ok && raro.valor.para).toEqual(["ok@x.test"]);
    const sinCierre = interpretarElCorreoRecibido({
      ...CORREO,
      to: ["Nombre <sin@cierre.test"],
      cc: [],
    });
    expect(sinCierre.ok && sinCierre.valor.para).toEqual(["Nombre <sin@cierre.test"]);
  });
  it("lee el encabezado de autenticación con cualquier mayúscula y como texto o lista; los demás no cuentan", () => {
    const lista = interpretarElCorreoRecibido({
      ...CORREO,
      headers: { "Authentication-Results": ["a; dmarc=pass", "b; dmarc=fail", 3], otro: "x" },
    });
    expect(lista.ok && lista.valor.encabezadosDeAutenticacion).toEqual([
      "a; dmarc=pass",
      "b; dmarc=fail",
    ]);
    for (const headers of [undefined, null, [], "texto", {}, { "x-authentication-results": "a" }]) {
      const r = interpretarElCorreoRecibido({ ...CORREO, headers });
      expect(r.ok && r.valor.encabezadosDeAutenticacion, JSON.stringify(headers)).toEqual([]);
    }
  });
  it("acota lo de afuera: hasta 50 direcciones y 20 encabezados", () => {
    const muchas = Array.from({ length: 80 }, (_, i) => `a${i}@x.test`);
    const r = interpretarElCorreoRecibido({
      ...CORREO,
      to: muchas,
      cc: [],
      headers: { "authentication-results": muchas },
    });
    expect(r.ok && r.valor.para).toHaveLength(50);
    expect(r.ok && r.valor.encabezadosDeAutenticacion).toHaveLength(20);
  });
  it("sin remitente, o con algo que no es un objeto, es ilegible", () => {
    for (const malo of [
      null,
      "texto",
      3,
      [],
      { ...CORREO, from: undefined },
      { ...CORREO, from: "  " },
      { ...CORREO, from: 7 },
    ]) {
      expect(interpretarElCorreoRecibido(malo), JSON.stringify(malo)).toEqual({
        ok: false,
        error: "ILEGIBLE",
      });
    }
  });
  it("una fecha que no se entiende queda en null (la recepción usa la hora del servidor)", () => {
    const r = interpretarElCorreoRecibido({ ...CORREO, created_at: "ayer a la tarde" });
    expect(r.ok && r.valor.recibidaEn).toBeNull();
    const sin = interpretarElCorreoRecibido({ ...CORREO, created_at: undefined });
    expect(sin.ok && sin.valor.recibidaEn).toBeNull();
  });
});

describe("la fecha de Resend", () => {
  it.each([
    ["2026-12-16 15:24:08.705633+00", "2026-12-16T15:24:08.705Z"],
    ["2026-12-16T15:24:08.705Z", "2026-12-16T15:24:08.705Z"],
    ["2026-12-16T15:24:08Z", "2026-12-16T15:24:08.000Z"],
    ["2026-12-16 15:24:08", "2026-12-16T15:24:08.000Z"],
    ["2026-12-16T12:24:08-03:00", "2026-12-16T15:24:08.000Z"],
    ["2026-12-16T12:24:08-0300", "2026-12-16T15:24:08.000Z"],
    ["2026-12-16T12:24:08-03", "2026-12-16T15:24:08.000Z"],
    ["2026-12-16T18:54:08+03:30", "2026-12-16T15:24:08.000Z"],
    ["2026-12-16T15:24:08.5Z", "2026-12-16T15:24:08.500Z"],
    ["  2026-12-16T15:24:08.123456789Z  ", "2026-12-16T15:24:08.123Z"],
  ])("%s se entiende", (texto, esperado) => {
    expect(fechaDeResend(texto)?.toISOString()).toBe(esperado);
  });
  it.each([
    "",
    "hoy",
    "2026-12-16",
    "2026-12-16T15:24",
    "16/12/2026 15:24:08",
    "2026-02-31T10:00:00Z",
    "2026-12-16T15:24:08+ab",
    "2026-12-16T15:24:08.Z",
  ])("%j no se entiende", (texto) => {
    expect(fechaDeResend(texto)).toBeNull();
  });
});

describe("el id del correo", () => {
  it("solo letras, dígitos, guion y guion bajo, de 1 a 100", () => {
    expect(esIdDeCorreoDeResend("11111111-2222-3333-4444-555555555555")).toBe(true);
    expect(esIdDeCorreoDeResend("a_B-9")).toBe(true);
    expect(esIdDeCorreoDeResend("a".repeat(100))).toBe(true);
    for (const malo of [
      "",
      "a".repeat(101),
      "a/b",
      "a b",
      "a.b",
      "..",
      "a?x=1",
      "a%2f",
      "ñ",
      "a\nb",
      "@",
      "`",
      "{",
      "[",
      "Z{",
    ]) {
      expect(esIdDeCorreoDeResend(malo), malo).toBe(false);
    }
  });
});

describe("el lector del correo recibido", () => {
  const ID = "11111111-2222-3333-4444-555555555555";
  const respuestaJson = (cuerpo: unknown, estado = 200): Response =>
    new Response(JSON.stringify(cuerpo), {
      status: estado,
      headers: { "content-type": "application/json" },
    });
  const lector = (llamar: typeof fetch) =>
    crearLectorDeCorreoRecibido({
      claveDeApi: "clave-de-prueba",
      fetch: llamar,
      urlDeLaApi: "https://api.ejemplo.test/recibidos/",
    });

  it("pide el correo por su id con la credencial en el encabezado y devuelve lo extraído", async () => {
    const pedidos: { url: string; init: RequestInit | undefined }[] = [];
    const r = await lector((url, init) => {
      pedidos.push({
        url: typeof url === "string" ? url : url instanceof URL ? url.href : url.url,
        init,
      });
      return Promise.resolve(respuestaJson(CORREO));
    }).leer(ID);
    expect(r.ok && r.valor.de).toBe("administracion@proveedor.test");
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]?.url).toBe(`https://api.ejemplo.test/recibidos/${ID}`);
    expect(pedidos[0]?.init?.method).toBe("GET");
    expect(pedidos[0]?.init?.headers).toMatchObject({ Authorization: "Bearer clave-de-prueba" });
    expect(pedidos[0]?.init?.signal).toBeInstanceOf(AbortSignal);
  });
  it("un id que no sirve no llama a nadie", async () => {
    let llamadas = 0;
    const r = await lector(() => {
      llamadas += 1;
      return Promise.resolve(respuestaJson(CORREO));
    }).leer("../otro");
    expect(r).toEqual({ ok: false, error: "ILEGIBLE" });
    expect(llamadas).toBe(0);
  });
  it("404 es NO_ENCONTRADO (definitivo); red, tiempo, 401, 429 y 5xx son NO_DISPONIBLE (se reintenta)", async () => {
    expect(await lector(() => Promise.resolve(respuestaJson({}, 404))).leer(ID)).toEqual({
      ok: false,
      error: "NO_ENCONTRADO",
    });
    for (const estado of [401, 403, 429, 500, 502, 503]) {
      expect(
        await lector(() => Promise.resolve(respuestaJson({}, estado))).leer(ID),
        String(estado),
      ).toEqual({ ok: false, error: "NO_DISPONIBLE" });
    }
    expect(await lector(() => Promise.reject(new TypeError("fallo de red"))).leer(ID)).toEqual({
      ok: false,
      error: "NO_DISPONIBLE",
    });
  });
  it("un cuerpo que no es JSON o no tiene la forma del correo es ILEGIBLE", async () => {
    expect(
      await lector(() => Promise.resolve(new Response("no es json", { status: 200 }))).leer(ID),
    ).toEqual({ ok: false, error: "ILEGIBLE" });
    expect(
      await lector(() => Promise.resolve(respuestaJson({ sin: "remitente" }))).leer(ID),
    ).toEqual({ ok: false, error: "ILEGIBLE" });
  });
  it("una lectura que se corta a mitad es NO_DISPONIBLE", async () => {
    const roto = new ReadableStream<Uint8Array>({
      start(controlador) {
        controlador.error(new Error("corte"));
      },
    });
    expect(
      await lector(() => Promise.resolve(new Response(roto, { status: 200 }))).leer(ID),
    ).toEqual({ ok: false, error: "NO_DISPONIBLE" });
  });
  it("la respuesta de más de 10 MB es ILEGIBLE, por el largo declarado o contando lo leído, y no se sigue leyendo", async () => {
    const declarado = new Response("{}", {
      status: 200,
      headers: { "content-length": String(TOPE_DE_LA_RESPUESTA_EN_BYTES + 1) },
    });
    expect(await lector(() => Promise.resolve(declarado)).leer(ID)).toEqual({
      ok: false,
      error: "ILEGIBLE",
    });
    let leidos = 0;
    const infinito = new ReadableStream<Uint8Array>({
      pull(controlador) {
        leidos += 1;
        // Finita a propósito: si un mutante le quita el tope a la lectura, la prueba termina (y falla) en vez de acumular sin fin y agotar la memoria.
        if (leidos > 14) controlador.close();
        else controlador.enqueue(new Uint8Array(1024 * 1024));
      },
    });
    expect(
      await lector(() => Promise.resolve(new Response(infinito, { status: 200 }))).leer(ID),
    ).toEqual({ ok: false, error: "ILEGIBLE" });
    expect(leidos).toBeLessThanOrEqual(12);
  });
  it("sin clave de API no se arma el lector", () => {
    expect(() => crearLectorDeCorreoRecibido({ claveDeApi: "  " })).toThrow(RangeError);
  });
});
