import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import { guardarElConsumoDeUnGrupo, type DependenciasDeConsumoWeb } from "./consumo-web";

/** El aviso «no descuenta stock al vender» al guardar el consumo de una opción (DEC-STK-026) con los módulos simulados: el guardado manda, el aviso solo informa. Contra la base real: `test/integracion/stock-cobertura-de-consumo.test.ts`. */
const contexto = { empresaId: "e1" } as unknown as ContextoOperativo;
const P = "11111111-1111-4111-8111-111111111111";
const G = "22222222-2222-4222-8222-222222222222";
const O1 = "33333333-3333-4333-8333-333333333333";
const O2 = "44444444-4444-4444-8444-444444444444";
const SALSA = "55555555-5555-4555-8555-555555555555";
const PAPAS = "66666666-6666-4666-8666-666666666666";

const linea = (insumoId: string) => ({ insumoId, cantidad: "1", escalaConTamano: false });
const pedido = (opciones = [{ opcionId: O1, lineas: [linea(SALSA)] }]) => ({
  productoId: P,
  grupoId: G,
  versionDeOpciones: 3,
  opciones,
});

const montar = (
  cambios: Readonly<{
    guardado?: unknown;
    sinCobertura?: unknown;
    elegibles?: unknown;
    sinAviso?: boolean;
  }> = {},
) => {
  const llamadas: { que: string; entrada: unknown }[] = [];
  const d = {
    casosDeUso: () => ({
      guardarConsumoDeGrupo: (_c: unknown, entrada: unknown) => {
        llamadas.push({ que: "guardar", entrada });
        return Promise.resolve(cambios.guardado ?? ok({ versionDeOpciones: 4, yaEstaba: false }));
      },
    }),
    consultas: () => ({
      productosParaConsumo: () => {
        llamadas.push({ que: "elegibles", entrada: null });
        return Promise.resolve(
          cambios.elegibles ??
            ok([
              { id: SALSA, nombre: "Salsa casera" },
              { id: PAPAS, nombre: "Papas" },
            ]),
        );
      },
    }),
    respuesta: { registrar: () => undefined },
    ...(cambios.sinAviso === true
      ? {}
      : {
          avisoDeCobertura: {
            consultas: () => ({
              coberturaDeInsumos: (_c: unknown, entrada: unknown) => {
                llamadas.push({ que: "cobertura", entrada });
                return Promise.resolve(cambios.sinCobertura ?? ok([SALSA]));
              },
            }),
          },
        }),
  } as unknown as DependenciasDeConsumoWeb;
  return { d, llamadas };
};

describe("guardarElConsumoDeUnGrupo: el aviso de cobertura", () => {
  it("dado un guardado con un insumo sin artículo ni receta, cuando se guarda, entonces devuelve su nombre y consulta por los insumos guardados (sin repetir)", async () => {
    const { d, llamadas } = montar();
    const r = await guardarElConsumoDeUnGrupo(
      d,
      contexto,
      pedido([
        { opcionId: O1, lineas: [linea(SALSA), linea(PAPAS)] },
        { opcionId: O2, lineas: [linea(SALSA)] },
      ]),
    );
    expect(r).toEqual({ ok: true, dato: { productoId: P, sinCobertura: ["Salsa casera"] } });
    expect(llamadas.find((x) => x.que === "cobertura")?.entrada).toEqual({
      productoIds: [SALSA, PAPAS],
    });
  });

  it("dado un guardado rechazado, cuando se guarda, entonces sale el error y no se consulta la cobertura", async () => {
    const { d, llamadas } = montar({ guardado: err("OPCIONES_DESACTUALIZADAS") });
    const r = await guardarElConsumoDeUnGrupo(d, contexto, pedido());
    expect(r.ok).toBe(false);
    expect(llamadas.map((x) => x.que)).toEqual(["guardar"]);
  });

  it("dado un guardado sin líneas (se quitó todo), cuando se guarda, entonces no hay aviso y no se consulta nada", async () => {
    const { d, llamadas } = montar();
    const r = await guardarElConsumoDeUnGrupo(d, contexto, pedido([{ opcionId: O1, lineas: [] }]));
    expect(r).toEqual({ ok: true, dato: { productoId: P, sinCobertura: [] } });
    expect(llamadas.map((x) => x.que)).toEqual(["guardar"]);
  });

  it("dado que no hay aviso cableado, cuando se guarda, entonces el guardado sale sin aviso y sin consultar stock", async () => {
    const { d, llamadas } = montar({ sinAviso: true });
    const r = await guardarElConsumoDeUnGrupo(d, contexto, pedido());
    expect(r).toEqual({ ok: true, dato: { productoId: P, sinCobertura: [] } });
    expect(llamadas.map((x) => x.que)).toEqual(["guardar"]);
  });

  it("dado que no se puede leer el listado de insumos o que stock rechaza, cuando se guarda, entonces el guardado sale igual y sin aviso", async () => {
    for (const cambios of [
      { elegibles: err("SIN_PERMISO") },
      { sinCobertura: err("SIN_PERMISO") },
    ]) {
      const { d } = montar(cambios);
      expect(await guardarElConsumoDeUnGrupo(d, contexto, pedido())).toEqual({
        ok: true,
        dato: { productoId: P, sinCobertura: [] },
      });
    }
  });

  it("dado un pedido mal formado, cuando se guarda, entonces sale el genérico sin guardar ni consultar", async () => {
    const { d, llamadas } = montar();
    const r = await guardarElConsumoDeUnGrupo(d, contexto, { productoId: "x" });
    expect(r.ok).toBe(false);
    expect(llamadas).toEqual([]);
  });
});
