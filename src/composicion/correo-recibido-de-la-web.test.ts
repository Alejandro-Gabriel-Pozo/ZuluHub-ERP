import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { Conexiones } from "./conexiones";
import { armarCorreoRecibido } from "./correo-recibido-de-la-web";

// Valores de prueba cortos y sin forma de credencial real.
const CLAVE = Buffer.from("clave-de-prueba-del-webhook");
const SECRETO = `whsec${"_"}${CLAVE.toString("base64")}`;
const AHORA = new Date("2026-12-18T12:00:00.000Z");
const SEGUNDOS = String(Math.floor(AHORA.getTime() / 1000));
const CUERPO = JSON.stringify({ type: "email.sent", data: {} });
// Las conexiones no se tocan en estos caminos (la firma o el entorno cortan antes): si se tocaran, la prueba fallaría.
const SIN_CONEXIONES = new Proxy(
  {},
  {
    get: () => {
      throw new Error("no se tenía que tocar la base");
    },
  },
) as unknown as Conexiones;

const ENTORNO = {
  PEDERNAL_RESEND_API_KEY: "clave-de-prueba",
  PEDERNAL_RESEND_WEBHOOK_SECRET: SECRETO,
  PEDERNAL_DOMINIO_DE_RESPUESTAS: "respuestas.ejemplo.test",
};
const pedido = (firma?: string): Request =>
  new Request("https://app.ejemplo.test/api/correo/recibido", {
    method: "POST",
    headers: {
      "svix-id": "msg_prueba",
      "svix-timestamp": SEGUNDOS,
      "svix-signature":
        firma ??
        `v1,${createHmac("sha256", CLAVE).update(`msg_prueba.${SEGUNDOS}.${CUERPO}`).digest("base64")}`,
    },
    body: CUERPO,
  });

describe("la recepción de correo armada para la web", () => {
  it("sin sus variables contesta 503 y deja en el registro los NOMBRES que faltan, nunca un valor", async () => {
    const registros: string[] = [];
    const correo = armarCorreoRecibido(SIN_CONEXIONES, {
      fuente: () => ({ PEDERNAL_RESEND_API_KEY: "clave-de-prueba" }),
      registrar: (d) => registros.push(d),
      ahora: () => AHORA,
    });
    const r = await correo.atender(pedido());
    expect(r.status).toBe(503);
    const registro = registros.join("\n");
    expect(registro).toContain("PEDERNAL_RESEND_WEBHOOK_SECRET");
    expect(registro).toContain("PEDERNAL_DOMINIO_DE_RESPUESTAS");
    expect(registro).not.toContain("clave-de-prueba");
  });

  it("con sus variables verifica la firma: una firma mala es 401 y un evento firmado de otro tipo es 200, sin tocar la base", async () => {
    const correo = armarCorreoRecibido(SIN_CONEXIONES, {
      fuente: () => ENTORNO,
      registrar: () => undefined,
      ahora: () => AHORA,
    });
    expect((await correo.atender(pedido("v1,AAAA"))).status).toBe(401);
    expect((await correo.atender(pedido())).status).toBe(200);
  });

  it("el servidor de autenticación es opcional: sin él (y aun con una variable que no sirve) se recibe igual", async () => {
    for (const extra of [{}, { PEDERNAL_SERVIDOR_DE_AUTENTICACION: "no es un servidor" }]) {
      const correo = armarCorreoRecibido(SIN_CONEXIONES, {
        fuente: () => ({ ...ENTORNO, ...extra }),
        ahora: () => AHORA,
      });
      expect((await correo.atender(pedido())).status).toBe(200);
    }
  });
});
