import { describe, expect, it } from "vitest";
import { pistaDeBot } from "./bot";

describe("pistas de bot", () => {
  const ahora = new Date("2027-01-02T12:00:00.000Z");
  const hace = (ms: number): Date => new Date(ahora.getTime() - ms);

  it("el campo invisible lleno gana sobre todo", () => {
    expect(pistaDeBot("x", hace(48 * 3_600_000), ahora)).toBe("BOT_HONEYPOT");
    expect(pistaDeBot(" ", hace(10_000), ahora)).toBe("BOT_HONEYPOT");
  });

  it("los bordes del tiempo de llenado", () => {
    expect(pistaDeBot("", hace(1_999), ahora)).toBe("BOT_TIEMPO_MINIMO");
    expect(pistaDeBot("", hace(-1), ahora)).toBe("BOT_TIEMPO_MINIMO");
    expect(pistaDeBot("", hace(2_000), ahora)).toBe("HUMANO");
    expect(pistaDeBot("", hace(24 * 3_600_000), ahora)).toBe("HUMANO");
    expect(pistaDeBot("", hace(24 * 3_600_000 + 1), ahora)).toBe("PAGINA_VENCIDA");
  });
});
