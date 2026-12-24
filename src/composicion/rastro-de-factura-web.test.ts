import { describe, expect, it, vi } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  rastroDeLaFacturaParaLaPantalla,
  type DependenciasDeRastroWeb,
} from "./rastro-de-factura-web";

const CONTEXTO = {} as ContextoOperativo;
const FACTURA = "0190a000-0000-7000-8000-000000000001";
const P1 = "0190a000-0000-7000-8000-0000000000a1";
const P2 = "0190a000-0000-7000-8000-0000000000a2";
const AJENA = "0190a000-0000-7000-8000-0000000000ff";

const HECHOS = [
  {
    tipo: "PAGO_DECLARADO",
    cuando: "2026-12-17T15:00:00.000Z",
    persona: P1,
    fechaDePago: "2026-12-17",
  },
  { tipo: "PEDIDO_DE_PAGO", cuando: "2026-12-16T15:00:00.000Z", persona: P2, numeroDelPedido: 7 },
  {
    tipo: "PEDIDO_ANULADO",
    cuando: "2026-12-16T16:00:00.000Z",
    persona: AJENA,
    numeroDelPedido: 7,
  },
  { tipo: "CONCILIACION", cuando: "2026-12-15T15:00:00.000Z" },
] as const;

function armar(
  identidad: (ids: readonly string[]) => unknown,
  hechos: readonly unknown[] = HECHOS,
) {
  const personasParaMostrar = vi.fn((_c: unknown, entrada: { ids: readonly string[] }) =>
    Promise.resolve(identidad(entrada.ids)),
  );
  const dependencias = {
    consultas: () => ({
      rastroDeLaFactura: () => Promise.resolve(ok({ vista: "COMPLETA", hechos })),
    }),
    consultasDeIdentidad: () => ({ personasParaMostrar }),
    respuesta: { registrar: () => undefined },
  } as unknown as DependenciasDeRastroWeb;
  return { dependencias, personasParaMostrar };
}
const correos = (ids: readonly string[]) =>
  ok(
    new Map(
      ids.flatMap((id) => (id === AJENA ? [] : [[id, `${id.slice(-2)}@hotel.test`] as const])),
    ),
  );

describe("el historial de una factura para la pantalla", () => {
  it("la persona sale como correo (nunca el id), un id que identidad no conoce sale sin persona, y cada hecho trae exactamente sus claves", async () => {
    const { dependencias, personasParaMostrar } = armar(correos);
    const r = await rastroDeLaFacturaParaLaPantalla(dependencias, CONTEXTO, FACTURA);
    expect(r).toStrictEqual({
      ok: true,
      dato: {
        hechos: [
          {
            tipo: "PAGO_DECLARADO",
            cuando: HECHOS[0].cuando,
            persona: "a1@hotel.test",
            numeroDelPedido: null,
            pedidoParaAnular: null,
            fechaDePago: "2026-12-17",
          },
          {
            tipo: "PEDIDO_DE_PAGO",
            cuando: HECHOS[1].cuando,
            persona: "a2@hotel.test",
            numeroDelPedido: 7,
            pedidoParaAnular: null,
            fechaDePago: null,
          },
          {
            tipo: "PEDIDO_ANULADO",
            cuando: HECHOS[2].cuando,
            persona: null,
            numeroDelPedido: 7,
            pedidoParaAnular: null,
            fechaDePago: null,
          },
          {
            tipo: "CONCILIACION",
            cuando: HECHOS[3].cuando,
            persona: null,
            numeroDelPedido: null,
            pedidoParaAnular: null,
            fechaDePago: null,
          },
        ],
      },
    });
    // Se pide una sola vez, sin repetidos.
    expect(personasParaMostrar).toHaveBeenCalledTimes(1);
    expect(personasParaMostrar.mock.calls[0]?.[1]).toStrictEqual({ ids: [P1, P2, AJENA] });
  });

  it.each(["SIN_PERMISO", "SIN_CAPACIDAD", "MODULO_NO_ACTIVO"])(
    "si identidad rechaza por %s, todos los hechos salen con persona null (sin «quién») y la lista no se pierde",
    async (motivo) => {
      const { dependencias } = armar(() => err(motivo));
      const r = await rastroDeLaFacturaParaLaPantalla(dependencias, CONTEXTO, FACTURA);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.dato.hechos.map((h) => h.persona)).toEqual([null, null, null, null]);
      expect(r.dato.hechos.map((h) => h.tipo)).toEqual(HECHOS.map((h) => h.tipo));
    },
  );

  it("cualquier otro error de identidad NO se esconde: el pedido falla", async () => {
    const { dependencias } = armar(() => err("ERROR_DE_BASE"));
    const r = await rastroDeLaFacturaParaLaPantalla(dependencias, CONTEXTO, FACTURA);
    expect(r.ok).toBe(false);
  });

  it("una lista sin personas no llama a identidad", async () => {
    const { dependencias, personasParaMostrar } = armar(correos, [
      { tipo: "CONCILIACION", cuando: "2026-12-15T15:00:00.000Z" },
    ]);
    const r = await rastroDeLaFacturaParaLaPantalla(dependencias, CONTEXTO, FACTURA);
    expect(r.ok).toBe(true);
    expect(personasParaMostrar).not.toHaveBeenCalled();
  });

  it("un id de factura mal formado no llega a la consulta", async () => {
    const { dependencias, personasParaMostrar } = armar(correos);
    const r = await rastroDeLaFacturaParaLaPantalla(dependencias, CONTEXTO, "no-es-un-id");
    expect(r.ok).toBe(false);
    expect(personasParaMostrar).not.toHaveBeenCalled();
  });
});
