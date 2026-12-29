import { describe, expect, it } from "vitest";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  conAvisoDeCobertura,
  insumosSinCoberturaAlCargar,
  type DependenciasDelAvisoAlCargar,
  type DependenciasDelAvisoDeCobertura,
} from "./cobertura-de-consumo-web";

/** Los avisos de «sin artículo ni receta» con el módulo simulado (DEC-STK-026): qué pide la composición, qué sale hacia la pantalla y que el aviso nunca rompe una venta ni un guardado. Contra la base real: `test/integracion/stock-cobertura-de-consumo.test.ts`. */
const contexto = { empresaId: "e1" } as unknown as ContextoOperativo;
const EJEMPLAR = "55555555-5555-4555-8555-555555555555";

type Venta = Readonly<{ ejemplarId: string; yaExistia: boolean; numero: number }>;
const venta = (cambios: Partial<Venta> = {}): Respuesta<Venta> => ({
  ok: true,
  dato: { ejemplarId: EJEMPLAR, yaExistia: false, numero: 7, ...cambios },
});

const alVender = (resultado: () => unknown, noDescontado: () => unknown = () => ok([])) => {
  const pedidos: unknown[] = [];
  const d = {
    consultas: () => ({
      coberturaDeUnaVenta: (_c: unknown, entrada: unknown) => {
        pedidos.push(entrada);
        return Promise.resolve(resultado());
      },
    }),
    noDescontado: () => ({
      stockNoDescontadoDeUnaVenta: () => Promise.resolve(noDescontado()),
    }),
  } as unknown as DependenciasDelAvisoDeCobertura;
  return { d, pedidos };
};

describe("conAvisoDeCobertura", () => {
  it("dado quien cobra sin permiso de stock, cuando la venta no descontó, entonces igual recibe los nombres (DEC-STK-034)", async () => {
    const { d } = alVender(
      () => err({ error: "PERMISO_DENEGADO" }),
      () => ok(["Milanesa"]),
    );
    const r = await conAvisoDeCobertura(d, contexto, venta());
    expect(r).toMatchObject({ ok: true, dato: { stockNoDescontado: ["Milanesa"] } });
    expect(r.ok && "consumoSinCobertura" in r.dato).toBe(false);
  });

  it("dado una venta nueva con dos insumos sin cobertura (uno repetido), cuando se cobra, entonces suma sus nombres sin repetir y por orden, y pide por el ejemplar", async () => {
    const { d, pedidos } = alVender(() =>
      ok([{ nombre: "Salsa" }, { nombre: "Guarnición" }, { nombre: "Salsa" }]),
    );
    const r = await conAvisoDeCobertura(d, contexto, venta());
    expect(r).toEqual({
      ok: true,
      dato: {
        ejemplarId: EJEMPLAR,
        yaExistia: false,
        numero: 7,
        consumoSinCobertura: ["Salsa", "Guarnición"],
      },
    });
    expect(pedidos).toEqual([{ ejemplarId: EJEMPLAR }]);
  });

  it("dado el mismo cobro repetido (yaExistia), cuando se cobra, entonces no avisa de nuevo ni consulta", async () => {
    const { d, pedidos } = alVender(() => ok([{ nombre: "Salsa" }]));
    const original = venta({ yaExistia: true });
    expect(await conAvisoDeCobertura(d, contexto, original)).toBe(original);
    expect(pedidos).toEqual([]);
  });

  it("dado una venta rechazada, cuando se cobra, entonces pasa tal cual sin consultar", async () => {
    const { d, pedidos } = alVender(() => ok([{ nombre: "Salsa" }]));
    const rechazada: Respuesta<Venta> = {
      ok: false,
      error: { codigo: "X", mensaje: "x" } as never,
    };
    expect(await conAvisoDeCobertura(d, contexto, rechazada)).toBe(rechazada);
    expect(pedidos).toEqual([]);
  });

  it("dado quien cobra sin permiso para ver el aviso (la consulta lo rechaza), cuando se cobra, entonces la venta sale igual y sin el campo", async () => {
    const { d } = alVender(() => err("SIN_PERMISO"));
    const original = venta();
    expect(await conAvisoDeCobertura(d, contexto, original)).toBe(original);
  });

  it("dado que no quedó nada sin cobertura o un nombre vacío, cuando se cobra, entonces no agrega el campo", async () => {
    for (const lista of [[], [{ nombre: null }, { nombre: "" }]]) {
      const { d } = alVender(() => ok(lista));
      const original = venta();
      expect(await conAvisoDeCobertura(d, contexto, original)).toBe(original);
    }
  });

  it("dado que leer el aviso falla (rechaza o lanza), cuando se cobra, entonces la venta ya hecha sale intacta", async () => {
    const original = venta();
    for (const falla of [
      () => Promise.reject(new Error("se cayó")),
      () => {
        throw new Error("se cayó");
      },
    ]) {
      const d = {
        consultas: () => ({ coberturaDeUnaVenta: falla }),
        noDescontado: () => ({ stockNoDescontadoDeUnaVenta: falla }),
      } as unknown as DependenciasDelAvisoDeCobertura;
      expect(await conAvisoDeCobertura(d, contexto, original)).toBe(original);
    }
  });
});

const alCargar = (resultado: () => unknown) => {
  const pedidos: unknown[] = [];
  const d = {
    consultas: () => ({
      coberturaDeInsumos: (_c: unknown, entrada: unknown) => {
        pedidos.push(entrada);
        return Promise.resolve(resultado());
      },
    }),
  } as unknown as DependenciasDelAvisoAlCargar;
  return { d, pedidos };
};
const NOMBRES = new Map([
  ["i1", "Salsa"],
  ["i2", "Papas"],
]);

describe("insumosSinCoberturaAlCargar", () => {
  it("dado insumos sin cobertura, cuando se guarda, entonces devuelve los nombres que la pantalla conoce, sin repetir, y pide por los ids guardados", async () => {
    const { d, pedidos } = alCargar(() => ok(["i1", "i2", "i1"]));
    const r = await insumosSinCoberturaAlCargar(d, contexto, ["i1", "i2"], NOMBRES);
    expect(r).toEqual(["Salsa", "Papas"]);
    expect(pedidos).toEqual([{ productoIds: ["i1", "i2"] }]);
  });

  it("dado un insumo sin nombre conocido, cuando se guarda, entonces no se nombra", async () => {
    const { d } = alCargar(() => ok(["i1", "desconocido"]));
    expect(await insumosSinCoberturaAlCargar(d, contexto, ["i1"], NOMBRES)).toEqual(["Salsa"]);
  });

  it("dado que nada falta o que la consulta rechaza o falla, cuando se guarda, entonces no hay aviso y el guardado no se toca", async () => {
    for (const resultado of [() => ok([]), () => err("SIN_PERMISO")]) {
      const { d } = alCargar(resultado);
      expect(await insumosSinCoberturaAlCargar(d, contexto, ["i1"], NOMBRES)).toEqual([]);
    }
    for (const falla of [
      () => Promise.reject(new Error("x")),
      () => {
        throw new Error("x");
      },
    ]) {
      const d = {
        consultas: () => ({ coberturaDeInsumos: falla }),
      } as unknown as DependenciasDelAvisoAlCargar;
      expect(await insumosSinCoberturaAlCargar(d, contexto, ["i1"], NOMBRES)).toEqual([]);
    }
  });
});
