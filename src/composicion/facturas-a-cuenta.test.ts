import { describe, expect, it, vi } from "vitest";
import type { ValorEfectivo } from "../capacidades/planes/valores";
import { empresaId } from "../primitivas/identificadores/marca";
import {
  FACTURAS_POR_EMPRESA_Y_PASADA,
  TRABAJO_CARGAR_FACTURA_A_CUENTA,
  barrerLasFacturasDeUnaEmpresa,
  claveDelTrabajoDeFactura,
  corteDeFacturas,
  type TxDelBarridoDeFacturas,
} from "./barrido-de-facturas-a-cuenta";

const EMPRESA = empresaId("3f0c4a52-6d58-4f7e-8d57-0f7a2f5f0a11");
const AHORA = new Date("2026-12-18T15:00:00.000Z");
const ids = (n: number) =>
  Array.from({ length: n }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);

function armar(
  opciones: Readonly<{
    encendida?: boolean;
    corte?: number | "ILIMITADO";
    facturas?: readonly string[];
    marcadas?: readonly string[];
    /** Estados de los trabajos ya encolados de cada factura. */
    previos?: readonly string[];
    constancias?: readonly Readonly<Record<string, string>>[];
  }>,
) {
  const registrar = vi.fn<(registro: unknown) => Promise<void>>(() => Promise.resolve());
  const encolar = vi.fn<(nuevo: unknown) => Promise<"ENCOLADO" | "YA_ENCOLADO">>(() =>
    Promise.resolve("ENCOLADO"),
  );
  const pedir = vi.fn((_e: unknown, _d: Date, limite: number, despues: string | null) =>
    Promise.resolve(
      despues === null
        ? (opciones.facturas ?? []).slice(0, limite).map((id) => ({ id, cursor: id }))
        : [],
    ),
  );
  const perillas = new Map<string, ValorEfectivo>([
    [
      "cargar_facturas_a_cuenta",
      { tipo: "INTERRUPTOR", encendida: opciones.encendida ?? true, origen: "AJUSTE" },
    ],
    [
      "corte_de_cargo_de_facturas",
      { tipo: "LIMITE", limite: opciones.corte ?? 20_261_218, origen: "AJUSTE" },
    ],
  ]);
  const tx = {
    derechos: { deLaEmpresa: () => Promise.resolve({ empresaId: EMPRESA, perillas }) },
    lecturasDeFacturasParaCargar: { autorizadasParaCargarDesde: pedir },
    facturasCargadas: {
      yaMarcadas: () =>
        Promise.resolve(new Set((opciones.marcadas ?? []).map((m) => m.toLowerCase()))),
    },
    trabajos: {
      encolar,
      conPrefijo: () =>
        Promise.resolve(
          (opciones.facturas ?? []).flatMap((id) =>
            (opciones.previos ?? []).map((estado) => ({
              claveDeIdempotencia: claveDelTrabajoDeFactura(id),
              estado,
            })),
          ),
        ),
    },
    constancias: { deLaEntidad: () => Promise.resolve(opciones.constancias ?? []) },
    auditoria: { registrar },
  } as unknown as TxDelBarridoDeFacturas;
  return { tx, encolar, pedir, registrar };
}

describe("corteDeFacturas", () => {
  it("convierte AAAAMMDD en la medianoche de Argentina", () => {
    expect(corteDeFacturas(20_261_218)?.toISOString()).toBe("2026-12-18T03:00:00.000Z");
  });
  it.each([0, 1, 20_261_332, 20_260_230, 2_026_121, 202_612_189, -5, 1.5, "ILIMITADO" as const])(
    "%s no es un corte: no se carga nada",
    (valor) => {
      expect(corteDeFacturas(valor)).toBeNull();
    },
  );
});

describe("barrerLasFacturasDeUnaEmpresa", () => {
  const contexto = {
    tipo: "OPERATIVO" as const,
    empresaId: EMPRESA,
    personaId: null,
    marcaDeEntrada: null,
    ahora: AHORA,
  };

  it("con la perilla apagada no mira ni encola nada", async () => {
    const { tx, encolar, pedir } = armar({ encendida: false, facturas: ids(3) });
    expect(await barrerLasFacturasDeUnaEmpresa(tx, contexto, EMPRESA)).toEqual({
      encoladas: 0,
      apagada: true,
    });
    expect(pedir).not.toHaveBeenCalled();
    expect(encolar).not.toHaveBeenCalled();
  });

  it.each([0, "ILIMITADO" as const, 20_261_399])(
    "sin corte válido (%s) no encola nada",
    async (corte) => {
      const { tx, encolar } = armar({ corte, facturas: ids(3) });
      expect((await barrerLasFacturasDeUnaEmpresa(tx, contexto, EMPRESA)).apagada).toBe(true);
      expect(encolar).not.toHaveBeenCalled();
    },
  );

  it("encola una tarea por factura sin marca, con clave determinista, y saltea las marcadas", async () => {
    const [a, b, c] = ids(3) as [string, string, string];
    const { tx, encolar, pedir } = armar({ facturas: [a, b, c], marcadas: [b] });
    expect(await barrerLasFacturasDeUnaEmpresa(tx, contexto, EMPRESA)).toEqual({
      encoladas: 2,
      apagada: false,
    });
    expect(pedir.mock.calls[0]?.[1]?.toISOString()).toBe("2026-12-18T03:00:00.000Z");
    expect(encolar.mock.calls.map((x) => x[0])).toEqual([
      {
        empresaId: EMPRESA,
        tipo: TRABAJO_CARGAR_FACTURA_A_CUENTA,
        datos: { comprobanteId: a },
        claveDeIdempotencia: claveDelTrabajoDeFactura(a),
      },
      {
        empresaId: EMPRESA,
        tipo: TRABAJO_CARGAR_FACTURA_A_CUENTA,
        datos: { comprobanteId: c },
        claveDeIdempotencia: claveDelTrabajoDeFactura(c),
      },
    ]);
  });

  it("no encola más del tope por pasada", async () => {
    const { tx, encolar } = armar({ facturas: ids(FACTURAS_POR_EMPRESA_Y_PASADA + 10) });
    const r = await barrerLasFacturasDeUnaEmpresa(tx, contexto, EMPRESA);
    expect(r.encoladas).toBe(FACTURAS_POR_EMPRESA_Y_PASADA);
    expect(encolar).toHaveBeenCalledTimes(FACTURAS_POR_EMPRESA_Y_PASADA);
  });

  it("una tarea ya encolada antes (misma clave) no cuenta como nueva", async () => {
    const { tx, encolar } = armar({ facturas: ids(2) });
    encolar.mockResolvedValue("YA_ENCOLADO");
    expect((await barrerLasFacturasDeUnaEmpresa(tx, contexto, EMPRESA)).encoladas).toBe(0);
  });

  it.each([
    ["sin terminar", ["FALLIDO", "PENDIENTE"], 0, 0],
    ["terminado bien", ["HECHO"], 0, 0],
    ["fallido", ["FALLIDO"], 1, 1],
  ] as const)("trabajo anterior %s", async (_caso, previos, encoladas, excepciones) => {
    const { tx, encolar, registrar } = armar({ facturas: ids(1), previos });
    encolar.mockImplementation((nuevo) =>
      Promise.resolve(
        (nuevo as { claveDeIdempotencia: string }).claveDeIdempotencia.endsWith(":2026-12-18")
          ? "ENCOLADO"
          : "YA_ENCOLADO",
      ),
    );
    expect((await barrerLasFacturasDeUnaEmpresa(tx, contexto, EMPRESA)).encoladas).toBe(encoladas);
    expect(registrar).toHaveBeenCalledTimes(excepciones);
  });

  it("la excepción ya asentada no se repite en el reintento de otro día", async () => {
    const { tx, encolar, registrar } = armar({
      facturas: ids(1),
      previos: ["FALLIDO"],
      constancias: [{ control: "cuenta_corriente.factura_sin_cargar" }],
    });
    encolar.mockResolvedValueOnce("YA_ENCOLADO");
    expect((await barrerLasFacturasDeUnaEmpresa(tx, contexto, EMPRESA)).encoladas).toBe(1);
    expect(registrar).not.toHaveBeenCalled();
  });
});
