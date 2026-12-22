import { describe, expect, it } from "vitest";
import { entradaDeConfigurarDestinatario } from "./entradas-de-destinatario-de-pedidos";

describe("la frontera de «Elegir a quién se piden los pagos»", () => {
  it("toma solo la dirección; que sea válida lo decide el dominio", () => {
    expect(entradaDeConfigurarDestinatario({ direccion: "pagos@hotel.test" })).toEqual({
      ok: true,
      valor: { direccion: "pagos@hotel.test" },
    });
    expect(entradaDeConfigurarDestinatario({ direccion: "no es un correo" })).toMatchObject({
      ok: true,
    });
  });

  it("rechaza lo que no es la forma y toda clave de más (empresa, versión, quién)", () => {
    for (const malo of [
      {},
      { direccion: 5 },
      { direccion: "a".repeat(1001) },
      { direccion: "a@b.test", empresaId: "x" },
      { direccion: "a@b.test", version: 3 },
      null,
      "a@b.test",
    ]) {
      expect(entradaDeConfigurarDestinatario(malo).ok).toBe(false);
    }
  });
});
