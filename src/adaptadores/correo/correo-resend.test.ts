import { describe, expect, it } from "vitest";
import { TOPE_DE_ADJUNTOS_DE_CORREO_EN_BYTES, type MensajeDeCorreo } from "../../puertos/correo";
import { ErrorDeConfiguracion } from "../postgres/errores";
import { crearCorreoResend } from "./correo-resend";

/** `fetch` inventado: estas pruebas no hacen ninguna llamada de red. */
const CLAVE_DE_API = "re_clave_inventada_para_pruebas";
const CONFIGURACION = {
  claveDeApi: CLAVE_DE_API,
  remitente: "Pedernal <no-responder@ejemplo.test>",
};
const MENSAJE: MensajeDeCorreo = {
  para: "ana@ejemplo.test",
  asunto: "Te invitaron",
  texto: "Entrá a https://app.ejemplo.test/invitacion?t=abc",
};

type Llamada = { url: string; init: RequestInit };

function fetchFalso(responder: (llamada: Llamada) => Response | Promise<Response>) {
  const llamadas: Llamada[] = [];
  const falso = (async (url: string, init?: RequestInit) => {
    const llamada = { url, init: init ?? {} };
    llamadas.push(llamada);
    return await responder(llamada);
  }) as unknown as typeof fetch;
  return { fetch: falso, llamadas };
}

const json = (estado: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { "Content-Type": "application/json" },
  });

describe("correo de Resend", () => {
  it("envía POST a /emails con la clave, el remitente, el destinatario y la clave de idempotencia", async () => {
    const { fetch, llamadas } = fetchFalso(() => json(200, { id: "abc-123" }));
    const r = await crearCorreoResend({ configuracion: CONFIGURACION, fetch }).enviar(
      MENSAJE,
      "invitacion:x:envio",
    );
    expect(r).toEqual({ tipo: "ENVIADO", idDelProveedor: "abc-123" });
    expect(llamadas).toHaveLength(1);
    const { url, init } = llamadas[0] as Llamada;
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      Authorization: `Bearer ${CLAVE_DE_API}`,
      "Content-Type": "application/json",
      "Idempotency-Key": "invitacion:x:envio",
      "User-Agent": "pedernal-erp",
    });
    expect(JSON.parse(init.body as string)).toEqual({
      from: "Pedernal <no-responder@ejemplo.test>",
      to: ["ana@ejemplo.test"],
      subject: "Te invitaron",
      text: MENSAJE.texto,
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("usa la URL de la API que se le indique", async () => {
    const { fetch, llamadas } = fetchFalso(() => json(200, { id: "1" }));
    await crearCorreoResend({
      configuracion: CONFIGURACION,
      fetch,
      urlDeLaApi: "https://api.prueba.test/emails",
    }).enviar(MENSAJE, "k");
    expect(llamadas[0]?.url).toBe("https://api.prueba.test/emails");
  });

  it("sin id en la respuesta, igual es un envío correcto", async () => {
    const { fetch } = fetchFalso(() => json(200, {}));
    const r = await crearCorreoResend({ configuracion: CONFIGURACION, fetch }).enviar(MENSAJE, "k");
    expect(r).toEqual({ tipo: "ENVIADO", idDelProveedor: null });
    const { fetch: f2 } = fetchFalso(() => new Response("no es json", { status: 200 }));
    expect(
      await crearCorreoResend({ configuracion: CONFIGURACION, fetch: f2 }).enviar(MENSAJE, "k"),
    ).toEqual({ tipo: "ENVIADO", idDelProveedor: null });
    const { fetch: f3 } = fetchFalso(() => json(200, { id: 5 }));
    expect(
      await crearCorreoResend({ configuracion: CONFIGURACION, fetch: f3 }).enviar(MENSAJE, "k"),
    ).toEqual({ tipo: "ENVIADO", idDelProveedor: null });
  });

  it.each([400, 404, 422])("un %s es un fallo definitivo", async (estado) => {
    const { fetch } = fetchFalso(() => json(estado, { name: "validation_error", message: "mal" }));
    const r = await crearCorreoResend({ configuracion: CONFIGURACION, fetch }).enviar(MENSAJE, "k");
    expect(r).toEqual({
      tipo: "FALLO",
      definitivo: true,
      motivo: `el proveedor respondió ${estado} (validation_error)`,
    });
  });

  it.each([401, 403, 408, 409, 429, 500, 502, 503])("un %s se puede reintentar", async (estado) => {
    const { fetch } = fetchFalso(() => json(estado, {}));
    const r = await crearCorreoResend({ configuracion: CONFIGURACION, fetch }).enviar(MENSAJE, "k");
    expect(r).toEqual({
      tipo: "FALLO",
      definitivo: false,
      motivo: `el proveedor respondió ${estado}`,
    });
  });

  it("un cuerpo de error que no es JSON o no tiene `name` solo informa el estado", async () => {
    const { fetch } = fetchFalso(() => new Response("<html>", { status: 502 }));
    const r = await crearCorreoResend({ configuracion: CONFIGURACION, fetch }).enviar(MENSAJE, "k");
    expect(r).toEqual({ tipo: "FALLO", definitivo: false, motivo: "el proveedor respondió 502" });
    const { fetch: f2 } = fetchFalso(() => json(500, ["x"]));
    expect(
      await crearCorreoResend({ configuracion: CONFIGURACION, fetch: f2 }).enviar(MENSAJE, "k"),
    ).toEqual({ tipo: "FALLO", definitivo: false, motivo: "el proveedor respondió 500" });
    const { fetch: f3 } = fetchFalso(() => json(500, { name: 7 }));
    expect(
      await crearCorreoResend({ configuracion: CONFIGURACION, fetch: f3 }).enviar(MENSAJE, "k"),
    ).toEqual({ tipo: "FALLO", definitivo: false, motivo: "el proveedor respondió 500" });
  });

  it("recorta el nombre del error que informa el proveedor", async () => {
    const { fetch } = fetchFalso(() => json(500, { name: "x".repeat(200) }));
    const r = await crearCorreoResend({ configuracion: CONFIGURACION, fetch }).enviar(MENSAJE, "k");
    expect(r).toEqual({
      tipo: "FALLO",
      definitivo: false,
      motivo: `el proveedor respondió 500 (${"x".repeat(60)})`,
    });
  });

  it("un fallo de red es reintentable y su motivo no repite la URL ni el mensaje del error", async () => {
    const { fetch } = fetchFalso(() => {
      throw new TypeError("fetch failed: https://api.resend.com/emails con Bearer secreto");
    });
    const r = await crearCorreoResend({ configuracion: CONFIGURACION, fetch }).enviar(MENSAJE, "k");
    expect(r).toEqual({
      tipo: "FALLO",
      definitivo: false,
      motivo: "no se pudo llamar al proveedor (TypeError)",
    });
  });

  it("algo lanzado que no es un Error igual se informa sin detalle", async () => {
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- justamente se prueba qué pasa con algo que no es un Error
    const { fetch } = fetchFalso(() => Promise.reject("texto suelto con secreto"));
    const r = await crearCorreoResend({ configuracion: CONFIGURACION, fetch }).enviar(MENSAJE, "k");
    expect(r).toEqual({
      tipo: "FALLO",
      definitivo: false,
      motivo: "no se pudo llamar al proveedor (desconocido)",
    });
  });

  it("ningún motivo de fallo incluye la clave de API, el cuerpo ni el enlace", async () => {
    const casos = [
      () => json(500, { name: "internal", message: `eco ${CLAVE_DE_API} ${MENSAJE.texto}` }),
      () => {
        throw new Error(`falló con ${CLAVE_DE_API}`);
      },
    ];
    for (const caso of casos) {
      const { fetch } = fetchFalso(caso);
      const r = await crearCorreoResend({ configuracion: CONFIGURACION, fetch }).enviar(
        MENSAJE,
        "k",
      );
      expect(JSON.stringify(r)).not.toContain(CLAVE_DE_API);
      expect(JSON.stringify(r)).not.toContain("invitaciones");
    }
  });

  it("una clave de idempotencia vacía lanza, sin llamar", async () => {
    const { fetch, llamadas } = fetchFalso(() => json(200, { id: "1" }));
    const correo = crearCorreoResend({ configuracion: CONFIGURACION, fetch });
    await expect(correo.enviar(MENSAJE, "")).rejects.toBeInstanceOf(RangeError);
    await expect(correo.enviar(MENSAJE, "  ")).rejects.toBeInstanceOf(RangeError);
    expect(llamadas).toEqual([]);
  });

  it("falla cerrado si falta la clave de API o el remitente", () => {
    expect(() =>
      crearCorreoResend({ configuracion: { claveDeApi: "", remitente: "a@b.test" } }),
    ).toThrow(ErrorDeConfiguracion);
    expect(() =>
      crearCorreoResend({ configuracion: { claveDeApi: CLAVE_DE_API, remitente: " " } }),
    ).toThrow(ErrorDeConfiguracion);
    expect(() =>
      crearCorreoResend({ configuracion: { claveDeApi: " ", remitente: "a@b.test" } }),
    ).toThrow(ErrorDeConfiguracion);
  });

  it("el tiempo máximo corta una llamada colgada y se informa como reintentable", async () => {
    const { fetch } = fetchFalso(
      ({ init }) =>
        new Promise<Response>((_resolver, rechazar) => {
          init.signal?.addEventListener("abort", () => {
            rechazar(init.signal?.reason as Error);
          });
        }),
    );
    const r = await crearCorreoResend({
      configuracion: CONFIGURACION,
      fetch,
      tiempoMaximoEnMs: 20,
    }).enviar(MENSAJE, "k");
    expect(r).toEqual({
      tipo: "FALLO",
      definitivo: false,
      motivo: "no se pudo llamar al proveedor (TimeoutError)",
    });
  });

  describe("respuesta y adjuntos", () => {
    const cuerpoDe = (l: Llamada) => JSON.parse(l.init.body as string) as Record<string, unknown>;

    it("sin respondeA ni adjuntos el cuerpo es el de siempre (ni reply_to ni attachments)", async () => {
      const { fetch, llamadas } = fetchFalso(() => json(200, { id: "a" }));
      await crearCorreoResend({ configuracion: CONFIGURACION, fetch }).enviar(MENSAJE, "k1");
      expect(Object.keys(cuerpoDe(llamadas[0] as Llamada)).sort()).toEqual([
        "from",
        "subject",
        "text",
        "to",
      ]);
    });

    it("manda cc solo cuando el mensaje trae copiaA", async () => {
      const { fetch, llamadas } = fetchFalso(() => json(200, { id: "a" }));
      const correo = crearCorreoResend({ configuracion: CONFIGURACION, fetch });
      await correo.enviar({ ...MENSAJE, copiaA: "quien-pidio@hotel.test" }, "k-cc");
      expect(cuerpoDe(llamadas[0] as Llamada)["cc"]).toEqual(["quien-pidio@hotel.test"]);
      await correo.enviar(MENSAJE, "k-sin-cc");
      expect(Object.keys(cuerpoDe(llamadas[1] as Llamada))).not.toContain("cc");
    });

    it("manda reply_to y los adjuntos en Base64 con su nombre y su tipo", async () => {
      const { fetch, llamadas } = fetchFalso(() => json(200, { id: "a" }));
      const r = await crearCorreoResend({ configuracion: CONFIGURACION, fetch }).enviar(
        {
          ...MENSAJE,
          respondeA: "p-0123@respuestas.ejemplo.test",
          adjuntos: [
            {
              nombre: "Factura 1.pdf",
              tipoDeContenido: "application/pdf",
              contenido: new TextEncoder().encode("hola"),
            },
            {
              nombre: "Foto.jpg",
              tipoDeContenido: "image/jpeg",
              contenido: new Uint8Array([0xff, 0xd8, 0xff]),
            },
          ],
        },
        "k2",
      );
      expect(r.tipo).toBe("ENVIADO");
      const cuerpo = cuerpoDe(llamadas[0] as Llamada);
      expect(cuerpo["reply_to"]).toEqual(["p-0123@respuestas.ejemplo.test"]);
      expect(cuerpo["attachments"]).toEqual([
        { filename: "Factura 1.pdf", content: "aG9sYQ==", content_type: "application/pdf" },
        { filename: "Foto.jpg", content: "/9j/", content_type: "image/jpeg" },
      ]);
    });

    it("los adjuntos que pasan el tope se rechazan ANTES de llamar al proveedor (definitivo); justo en el tope pasan", async () => {
      const { fetch, llamadas } = fetchFalso(() => json(200, { id: "a" }));
      const correo = crearCorreoResend({ configuracion: CONFIGURACION, fetch });
      const grande = (bytes: number) => [
        { nombre: "x.pdf", tipoDeContenido: "application/pdf", contenido: new Uint8Array(bytes) },
      ];
      const r = await correo.enviar(
        { ...MENSAJE, adjuntos: grande(TOPE_DE_ADJUNTOS_DE_CORREO_EN_BYTES + 1) },
        "k3",
      );
      expect(r).toEqual({
        tipo: "FALLO",
        definitivo: true,
        motivo: "los adjuntos pasan el tope del mail",
      });
      expect(llamadas).toHaveLength(0);
      const justo = await correo.enviar(
        { ...MENSAJE, adjuntos: grande(TOPE_DE_ADJUNTOS_DE_CORREO_EN_BYTES) },
        "k4",
      );
      expect(justo.tipo).toBe("ENVIADO");
      // La suma de varios cuenta: dos archivos que juntos pasan el tope también se rechazan.
      const dos = [
        ...grande(TOPE_DE_ADJUNTOS_DE_CORREO_EN_BYTES / 2),
        ...grande(TOPE_DE_ADJUNTOS_DE_CORREO_EN_BYTES / 2 + 1),
      ];
      expect((await correo.enviar({ ...MENSAJE, adjuntos: dos }, "k5")).tipo).toBe("FALLO");
    });

    it("el contenido de un adjunto nunca queda en el motivo de un fallo", async () => {
      const { fetch } = fetchFalso(() => json(422, { name: "validation_error" }));
      const r = await crearCorreoResend({ configuracion: CONFIGURACION, fetch }).enviar(
        {
          ...MENSAJE,
          adjuntos: [
            {
              nombre: "x.pdf",
              tipoDeContenido: "application/pdf",
              contenido: new TextEncoder().encode("SECRETO-DEL-ARCHIVO"),
            },
          ],
        },
        "k6",
      );
      expect(r.tipo).toBe("FALLO");
      expect(JSON.stringify(r)).not.toContain("SECRETO-DEL-ARCHIVO");
      expect(JSON.stringify(r)).not.toContain(
        Buffer.from("SECRETO-DEL-ARCHIVO").toString("base64"),
      );
    });
  });
});
