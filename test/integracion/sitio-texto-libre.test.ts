import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { textoDelSitioDesdeTexto } from "../../src/primitivas/texto/datos-de-sitio";
import { montarPortal, type Montaje } from "./portal-apoyo";

/** La lista de permitidos del texto libre del sitio está copiada en la base (0481): lo que la aplicación acepta, la base lo tiene que guardar; lo peligroso, ninguna. */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("el texto del sitio en la aplicación y en la base", () => {
  let c: Montaje;
  beforeAll(async () => {
    if (base !== null) c = await montarPortal(base);
  });
  afterAll(async () => {
    await c?.cerrar();
  });

  const rechazados = async (textos: readonly string[]): Promise<string[]> =>
    (
      await c.dueno.query<{ t: string }>(
        "select t from unnest($1::text[]) as x(t) where not texto_de_parrafos_valido(t, 1500)",
        [textos],
      )
    ).rows.map((r) => r.t);

  it("todo carácter que la aplicación acepta, la base también", async () => {
    const aceptados: string[] = [];
    for (let n = 1; n < 0x30000; n++) {
      if (n >= 0xd800 && n <= 0xdfff) continue;
      const leido = textoDelSitioDesdeTexto(`a${String.fromCodePoint(n)}a`);
      if (leido.ok) aceptados.push(leido.valor);
    }
    expect(aceptados.length).toBeGreaterThan(1000);
    expect(await rechazados(aceptados)).toEqual([]);
  });

  it("los emojis compuestos, las viñetas y el mail entran en la base", async () => {
    const textos = [
      "hola@posada.com “acá” ‘allá’ — – -",
      "- Uno\n• Dos\n\n◦ Tres",
      "👨‍👩‍👧 👋🏽 ❤️ 🇦🇷 🌲 ☎️ ✔️ 1️⃣ …",
    ];
    expect(textos.map((t) => textoDelSitioDesdeTexto(t).ok)).toEqual([true, true, true]);
    expect(await rechazados(textos)).toEqual([]);
  });

  it("lo que no entra en la aplicación tampoco entra en la base", async () => {
    const textos = [
      "<b>",
      "a > b",
      "uni\u200Dor",
      "bi\u202Edi",
      "tab\tulado",
      "+54",
      "-5",
      "a = b",
      "a\u200B",
      "👨\u200D",
      "a\uFE0F",
    ];
    expect(textos.filter((t) => textoDelSitioDesdeTexto(t).ok)).toEqual([]);
    expect(await rechazados(textos)).toEqual(textos);
  });
});
