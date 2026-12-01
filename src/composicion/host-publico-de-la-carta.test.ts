import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { armarWebDeCatalogo } from "./web-de-catalogo";
import type { BaseDeWeb } from "./web-base";

/**
 * El host PÚBLICO de la carta (`hostPublicoDeLaCarta`): el único lugar que lo decide. Con la lectura simulada se prueba el orden (propio de la empresa, después el canónico CARTA de SU marca, si no
 * null; nunca el de la aplicación) y que sin marca de entrada no se mira ninguna marca. La lectura real con el rol de la app, en `test/integracion/dominios-lectura-propia.test.ts`.
 */

const contextoCon = (marcaDeEntrada: string | null) =>
  ({ tipo: "OPERATIVO", empresaId: "e1", marcaDeEntrada }) as unknown as ContextoOperativo;

function montar(propio: string | null, canonicos: Readonly<Record<string, string>>) {
  const pedidos: string[] = [];
  const tx = {
    hostsPropios: {
      activoDe: (superficie: string) => {
        pedidos.push(`propio:${superficie}`);
        return Promise.resolve(propio);
      },
      canonicoDeLaCartaDeLaMarca: (marca: string) => {
        pedidos.push(`canonico:${marca}`);
        return Promise.resolve(canonicos[marca] ?? null);
      },
    },
  };
  const conexiones = {
    transaccionesDeApp: () => ({
      ejecutar: async (_o: unknown, trabajo: (t: typeof tx) => Promise<unknown>) => trabajo(tx),
    }),
  };
  const web = armarWebDeCatalogo({
    conexiones,
    reglas: {},
    reloj: { ahora: () => new Date(0) },
  } as unknown as BaseDeWeb);
  return { leer: web.hostPublicoDeLaCarta(), pedidos };
}

describe("hostPublicoDeLaCarta", () => {
  it("con host propio activo de la empresa, ese: ni se mira la marca", async () => {
    const { leer, pedidos } = montar("carta.propia.test", { m1: "carta.marca.test" });
    expect(await leer(contextoCon("m1"))).toBe("carta.propia.test");
    expect(pedidos).toEqual(["propio:CARTA"]);
  });

  it("sin propio, el canónico CARTA de SU marca; la marca del contexto, nunca otra", async () => {
    const { leer, pedidos } = montar(null, { m1: "carta.hotel.test", m2: "carta.otra.test" });
    expect(await leer(contextoCon("m1"))).toBe("carta.hotel.test");
    expect(await leer(contextoCon("m2"))).toBe("carta.otra.test");
    expect(pedidos).toEqual(["propio:CARTA", "canonico:m1", "propio:CARTA", "canonico:m2"]);
  });

  it("sin propio ni canónico, o sin marca de entrada: null (nunca el host de la aplicación)", async () => {
    const sin = montar(null, {});
    expect(await sin.leer(contextoCon("m1"))).toBeNull();
    const sinMarca = montar(null, { m1: "carta.hotel.test" });
    expect(await sinMarca.leer(contextoCon(null))).toBeNull();
    expect(sinMarca.pedidos).toEqual(["propio:CARTA"]);
  });
});
