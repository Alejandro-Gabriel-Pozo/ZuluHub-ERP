import { describe, expect, it, vi } from "vitest";
import {
  crearLectorDeAdjuntosRecibidos,
  esDireccionDeDescargaPermitida,
} from "./adjuntos-recibidos";

const EMAIL = "0190a000-0000-7000-8000-000000000001";
const URL_BUENA = "https://cdn.resend.app/x/attachments/y?signature=z";
const json = (cuerpo: unknown, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado });
const armar = (respuesta: () => Promise<Response>) => {
  const llamar = vi.fn<(url: string, opciones?: RequestInit) => Promise<Response>>(() =>
    respuesta(),
  );
  return {
    llamar,
    lector: crearLectorDeAdjuntosRecibidos({
      claveDeApi: "clave-de-prueba",
      fetch: llamar as unknown as typeof fetch,
    }),
  };
};
const anunciado = (urlDeDescarga: string) => ({
  idExterno: "a1",
  nombre: null,
  tamanoAnunciado: null,
  incrustado: false,
  urlDeDescarga,
});

describe("los adjuntos de un correo recibido (Resend)", () => {
  it("solo se baja de https y de un dominio de Resend", () => {
    expect(esDireccionDeDescargaPermitida(URL_BUENA)).toBe(true);
    for (const mala of [
      "http://cdn.resend.app/x",
      "https://resend.app.otro.com/x",
      "https://otro.com/cdn.resend.app",
      "https://usuario@cdn.resend.app/x",
      "file:///etc/passwd",
      "no es una dirección",
    ]) {
      expect(esDireccionDeDescargaPermitida(mala), mala).toBe(false);
    }
  });

  it("la lista toma solo lo necesario y pide con la clave", async () => {
    const { lector, llamar } = armar(() =>
      Promise.resolve(
        json({
          data: [
            {
              id: "a1",
              filename: "f.pdf",
              size: 10,
              content_disposition: "inline",
              download_url: URL_BUENA,
              otra: "cosa",
            },
          ],
        }),
      ),
    );
    const r = await lector.listar(EMAIL);
    expect(r).toStrictEqual({
      ok: true,
      valor: [
        {
          idExterno: "a1",
          nombre: "f.pdf",
          tamanoAnunciado: 10,
          incrustado: true,
          urlDeDescarga: URL_BUENA,
        },
      ],
    });
    expect(llamar.mock.calls[0]?.[0]).toBe(
      `https://api.resend.com/emails/receiving/${EMAIL}/attachments?limit=100`,
    );
  });

  it("404 es definitivo; una respuesta que no se entiende NO es «sin adjuntos»", async () => {
    expect(await armar(() => Promise.resolve(json({}, 404))).lector.listar(EMAIL)).toEqual({
      ok: false,
      error: "NO_ENCONTRADO",
    });
    for (const respuesta of [
      () => Promise.resolve(json({}, 500)),
      () => Promise.resolve(json({ otra: 1 })),
      () => Promise.resolve(json({ data: [{ sin: "id" }] })),
      () => Promise.resolve(new Response("no es json")),
      () => Promise.reject(new Error("red")),
    ]) {
      expect(await armar(respuesta).lector.listar(EMAIL)).toEqual({
        ok: false,
        error: "NO_DISPONIBLE",
      });
    }
  });

  it("la descarga no lleva la clave, corta al pasar el tope y no llama a una dirección ajena", async () => {
    const { lector, llamar } = armar(() => Promise.resolve(new Response("0123456789")));
    expect(await lector.bajar(anunciado(URL_BUENA), 4)).toEqual({
      ok: false,
      error: "DEMASIADO_GRANDE",
    });
    expect(llamar.mock.calls[0]?.[1]?.headers).toBeUndefined();
    expect(llamar.mock.calls[0]?.[1]?.redirect).toBe("error");
    llamar.mockClear();
    expect(await lector.bajar(anunciado("https://otro.com/x"), 100)).toEqual({
      ok: false,
      error: "NO_DISPONIBLE",
    });
    expect(llamar).not.toHaveBeenCalled();
  });
});
