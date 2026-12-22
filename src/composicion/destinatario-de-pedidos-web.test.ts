import { describe, expect, it, vi } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  configurarElDestinatarioDePedidos,
  leerElDestinatarioDePedidos,
  type DependenciasDeDestinatarioDePedidosWeb,
} from "./destinatario-de-pedidos-web";

const contexto = { empresaId: "e" } as unknown as ContextoOperativo;
const montar = (vigente: unknown, configurado: unknown = ok({ direccion: "b@hotel.test" })) => {
  const configurar = vi.fn(() => Promise.resolve(configurado));
  const d = {
    casosDeUso: () => ({ configurarDestinatarioDePedidos: configurar }),
    consultas: () => ({ destinatarioDePedidos: () => Promise.resolve(vigente) }),
    respuesta: { registrar: () => undefined },
  } as unknown as DependenciasDeDestinatarioDePedidosWeb;
  return { d, configurar };
};

describe("«Elegir a quién se piden los pagos» en la composición web", () => {
  it("leer da la dirección vigente, y la cadena vacía si todavía no se configuró; nada de la versión sale", async () => {
    const con = montar(ok({ version: 3, direccion: "a@hotel.test" }));
    expect(await leerElDestinatarioDePedidos(con.d, contexto)).toEqual({
      ok: true,
      dato: { direccion: "a@hotel.test" },
    });
    expect(await leerElDestinatarioDePedidos(montar(ok(null)).d, contexto)).toEqual({
      ok: true,
      dato: { direccion: "" },
    });
    expect(con.configurar).not.toHaveBeenCalled();
  });

  it("guardar pasa solo la dirección al caso de uso con el contexto del servidor", async () => {
    const { d, configurar } = montar(ok(null));
    expect(
      await configurarElDestinatarioDePedidos(d, contexto, { direccion: "b@hotel.test" }),
    ).toEqual({ ok: true, dato: { direccion: "b@hotel.test" } });
    expect(configurar).toHaveBeenCalledExactlyOnceWith(contexto, { direccion: "b@hotel.test" });
  });

  it("un pedido con claves de más no llega al caso de uso; un rechazo sale traducido", async () => {
    const de_mas = montar(ok(null));
    expect(
      (
        await configurarElDestinatarioDePedidos(de_mas.d, contexto, {
          direccion: "b@hotel.test",
          empresaId: "otra",
        })
      ).ok,
    ).toBe(false);
    expect(de_mas.configurar).not.toHaveBeenCalled();
    const rechazo = montar(ok(null), err("DESTINATARIO_INVALIDO"));
    expect(
      await configurarElDestinatarioDePedidos(rechazo.d, contexto, { direccion: "x" }),
    ).toMatchObject({ ok: false, error: { codigo: "COMPRAS_ACCION_NO_PERMITIDA" } });
  });
});
