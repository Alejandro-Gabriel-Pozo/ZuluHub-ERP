import { describe, expect, it } from "vitest";
import type { ValorEfectivo } from "../capacidades/planes/valores";
import type { ContextoOperativo } from "../contexto/contexto";
import { empresaId } from "../primitivas/identificadores/marca";
import { rutaDeLaNotaSobreFactura } from "./ruta-de-nota-sobre-factura";

const EMPRESA = empresaId("3f0c4a52-6d58-4f7e-8d57-0f7a2f5f0a11");
const FACTURA = "00000000-0000-4000-8000-000000000001";
const CONTEXTO: ContextoOperativo = {
  tipo: "OPERATIVO",
  empresaId: EMPRESA,
  personaId: null,
  marcaDeEntrada: null,
  ahora: new Date("2026-12-19T12:00:00.000Z"),
};

type Caso = Readonly<{
  marca?: "CARGADA" | "SIN_EFECTO" | null;
  origen?: string;
  cliente?: string | null;
  aCuenta?: null;
  encendida?: boolean;
  corte?: number | "ILIMITADO";
  creadoEn?: string;
}>;

const armar = (c: Caso) => {
  const perillas = new Map<string, ValorEfectivo>([
    [
      "cargar_facturas_a_cuenta",
      { tipo: "INTERRUPTOR", encendida: c.encendida ?? true, origen: "AJUSTE" },
    ],
    [
      "corte_de_cargo_de_facturas",
      { tipo: "LIMITE", limite: c.corte ?? 20_261_218, origen: "AJUSTE" },
    ],
  ]);
  return {
    facturasCargadas: {
      deLaFactura: () => Promise.resolve(c.marca == null ? null : { resultado: c.marca }),
    },
    lecturasDeFacturasParaCargar: {
      deLaFactura: () =>
        Promise.resolve({
          origenTipo: c.origen ?? "MANUAL",
          aCuenta: c.aCuenta === undefined ? "a cuenta" : c.aCuenta,
          clienteId: c.cliente === undefined ? "cliente" : c.cliente,
          creadoEn: new Date(c.creadoEn ?? "2026-12-19T10:00:00.000Z"),
        }),
    },
    derechos: { deLaEmpresa: () => Promise.resolve({ empresaId: EMPRESA, perillas }) },
  } as unknown as Parameters<typeof rutaDeLaNotaSobreFactura>[0];
};
const ruta = (c: Caso) => rutaDeLaNotaSobreFactura(armar(c), CONTEXTO, EMPRESA, FACTURA);

describe("rutaDeLaNotaSobreFactura", () => {
  it("con el cargo hecho, la nota lo baja", async () => {
    expect(await ruta({ marca: "CARGADA" })).toBe("CARGADA");
  });
  it("una marca sin efecto no tiene cargo ni lo tendrá", async () => {
    expect(await ruta({ marca: "SIN_EFECTO" })).toBe("NINGUNA");
  });
  it("una factura que se va a cargar y todavía no se cargó hace esperar a la nota", async () => {
    expect(await ruta({})).toBe("PENDIENTE");
  });
  it("la factura de una estadía a cuenta corriente también hace esperar a la nota (0276)", async () => {
    expect(await ruta({ origen: "ESTADIA" })).toBe("PENDIENTE");
  });
  it.each([
    ["la perilla apagada", { encendida: false }],
    ["sin corte (0)", { corte: 0 }],
    ["sin corte (ILIMITADO)", { corte: "ILIMITADO" as const }],
    ["una factura anterior al corte", { creadoEn: "2026-12-17T10:00:00.000Z" }],
    ["una factura de otro origen", { origen: "EJEMPLAR_DE_VENTA" }],
    ["una factura sin cliente", { cliente: null }],
    ["una factura que no es a cuenta corriente", { aCuenta: null }],
  ] as const)("%s: no hay cargo ni lo habrá, la nota sigue su camino", async (_n, caso) => {
    expect(await ruta(caso)).toBe("NINGUNA");
  });
});
