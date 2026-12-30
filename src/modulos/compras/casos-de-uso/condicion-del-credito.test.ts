import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { CondicionDeIvaDeLaEmpresa } from "../dominio/comprobante";
import { auditoriaDelControl, resolverLaCondicionDelCredito } from "./condicion-del-credito";
import type { TxDeCompras } from "./contrato";
import type { VigenciaDeLosDatosFiscales } from "./iva-de-la-empresa";

/**
 * La regla única del crédito fiscal por fecha y de su control (COM-03b): qué instantes pide al puerto, con qué condición se calcula, cuándo pide motivo y qué queda para la auditoría. Con un puerto falso que
 * responde según el instante pedido.
 */
const contexto = {} as unknown as ContextoOperativo;
const tx = {} as unknown as TxDeCompras;

/** Una empresa inscripta hasta febrero y monotributista desde marzo (hora de Argentina). */
const enMarzo = new Date("2026-03-01T03:00:00Z").getTime();
function puerto(
  respuesta?: (instante: Date) => CondicionDeIvaDeLaEmpresa | null,
  vigencia: VigenciaDeLosDatosFiscales = { tipo: "SIN_EMISOR" },
) {
  const pedidos: string[] = [];
  return {
    pedidos,
    dependencias: {
      ivaDeLaEmpresa: {
        condicion: () => Promise.reject(new Error("la de hoy no se usa para el crédito")),
        vigenciaDeLosDatos: () => Promise.resolve(vigencia),
        condicionEn: (_tx: unknown, _c: unknown, instante: Date) => {
          pedidos.push(instante.toISOString());
          return Promise.resolve(
            (
              respuesta ??
              ((i) => (i.getTime() < enMarzo ? "RESPONSABLE_INSCRIPTO" : "MONOTRIBUTO"))
            )(instante),
          );
        },
      },
    },
  };
}
const pedido = (extra: Record<string, unknown> = {}) => ({
  tipo: "NOTA_CREDITO_A" as const,
  fecha: "2026-01-20",
  periodo: null as string | null,
  motivo: null as string | null,
  ...extra,
});

describe("resolverLaCondicionDelCredito", () => {
  it("pide la condición al fin del día del comprobante y al fin del mes del período, en hora de Argentina", async () => {
    const { dependencias, pedidos } = puerto();
    await resolverLaCondicionDelCredito(
      tx,
      contexto,
      dependencias,
      pedido({ periodo: "2026-04-01" }),
    );
    expect(pedidos).toEqual(["2026-01-21T02:59:59.999Z", "2026-05-01T02:59:59.999Z"]);
  });

  it("sin período elegido, el período es el mes de la fecha", async () => {
    const { dependencias, pedidos } = puerto();
    await resolverLaCondicionDelCredito(tx, contexto, dependencias, pedido());
    expect(pedidos).toEqual(["2026-01-21T02:59:59.999Z", "2026-02-01T02:59:59.999Z"]);
  });

  it("sin diferencia: calcula con la de la fecha, no guarda motivo y la auditoría no suma nada", async () => {
    const { dependencias } = puerto();
    const r = await resolverLaCondicionDelCredito(tx, contexto, dependencias, pedido());
    expect(r).toEqual({
      ok: true,
      valor: {
        condicion: "RESPONSABLE_INSCRIPTO",
        condicionALaFecha: "RESPONSABLE_INSCRIPTO",
        motivoDeCondicionDistinta: null,
        condicionDelPeriodo: "RESPONSABLE_INSCRIPTO",
      },
    });
    expect(auditoriaDelControl(r.ok ? r.valor : (undefined as never))).toEqual({});
  });

  it("con diferencia y sin motivo: MOTIVO_DE_CONDICION_REQUERIDO", async () => {
    const { dependencias } = puerto();
    expect(
      await resolverLaCondicionDelCredito(
        tx,
        contexto,
        dependencias,
        pedido({ periodo: "2026-04-01" }),
      ),
    ).toEqual({ ok: false, error: "MOTIVO_DE_CONDICION_REQUERIDO" });
  });

  it("con diferencia y con motivo: calcula con la de la fecha y guarda el motivo; la auditoría suma las dos condiciones y el motivo", async () => {
    const { dependencias } = puerto();
    const r = await resolverLaCondicionDelCredito(
      tx,
      contexto,
      dependencias,
      pedido({ periodo: "2026-04-01", motivo: "Pasó a monotributo en marzo" }),
    );
    expect(r).toEqual({
      ok: true,
      valor: {
        condicion: "RESPONSABLE_INSCRIPTO",
        condicionALaFecha: "RESPONSABLE_INSCRIPTO",
        motivoDeCondicionDistinta: "Pasó a monotributo en marzo",
        condicionDelPeriodo: "MONOTRIBUTO",
      },
    });
    expect(auditoriaDelControl(r.ok ? r.valor : (undefined as never))).toEqual({
      condicionALaFecha: "RESPONSABLE_INSCRIPTO",
      condicionDelPeriodo: "MONOTRIBUTO",
      motivoDeCondicionDistinta: "Pasó a monotributo en marzo",
    });
  });

  it("sin diferencia y con motivo: MOTIVO_DE_CONDICION_NO_CORRESPONDE", async () => {
    const { dependencias } = puerto();
    expect(
      await resolverLaCondicionDelCredito(
        tx,
        contexto,
        dependencias,
        pedido({ motivo: "De adorno" }),
      ),
    ).toEqual({ ok: false, error: "MOTIVO_DE_CONDICION_NO_CORRESPONDE" });
  });

  it("la condición a la fecha indeterminable es CONDICION_DE_IVA_NO_DISPONIBLE y no mira el período", async () => {
    const { dependencias, pedidos } = puerto(() => null);
    expect(await resolverLaCondicionDelCredito(tx, contexto, dependencias, pedido())).toEqual({
      ok: false,
      error: "CONDICION_DE_IVA_NO_DISPONIBLE",
    });
    expect(pedidos).toHaveLength(1);
  });

  describe("el motivo de que no haya condición a la fecha", () => {
    const sinCondicion = () => null;
    const desde = new Date("2026-03-01T03:00:00Z"); // 01/03/2026 00:00 en Argentina
    const rechazo = async (fecha: string, vigencia: VigenciaDeLosDatosFiscales) => {
      const { dependencias } = puerto(sinCondicion, vigencia);
      return resolverLaCondicionDelCredito(tx, contexto, dependencias, pedido({ fecha }));
    };

    const MARCADA = {
      ok: true,
      valor: {
        condicion: "SIN_CONFIRMAR",
        sinConfirmar: true,
        condicionALaFecha: null,
        motivoDeCondicionDistinta: null,
        condicionDelPeriodo: null,
      },
    };

    it("sin ninguna versión confirmada: se carga marcada «sin confirmar» (DEC-COM-272)", async () => {
      expect(await rechazo("2026-01-20", { tipo: "SIN_VERSIONES" })).toEqual(MARCADA);
    });

    it("fecha anterior a la versión más antigua: también se carga marcada", async () => {
      expect(await rechazo("2026-02-28", { tipo: "DESDE", desde })).toEqual(MARCADA);
    });

    it("el mismo día en que rigen los datos ya no es «anterior»: sigue el genérico", async () => {
      expect(await rechazo("2026-03-01", { tipo: "DESDE", desde })).toEqual({
        ok: false,
        error: "CONDICION_DE_IVA_NO_DISPONIBLE",
      });
    });

    it("sin emisor principal: sigue el genérico", async () => {
      expect(await rechazo("2026-01-20", { tipo: "SIN_EMISOR" })).toEqual({
        ok: false,
        error: "CONDICION_DE_IVA_NO_DISPONIBLE",
      });
    });
  });

  it("la condición del período indeterminable falla cerrado: pide motivo", async () => {
    const { dependencias } = puerto((instante) =>
      instante.toISOString().startsWith("2026-01-21") ? "EXENTO" : null,
    );
    expect(
      await resolverLaCondicionDelCredito(
        tx,
        contexto,
        dependencias,
        pedido({ periodo: "2026-04-01" }),
      ),
    ).toEqual({ ok: false, error: "MOTIVO_DE_CONDICION_REQUERIDO" });
  });

  it("una B o C no discrimina IVA: no pide condición; un motivo que venga se rechaza", async () => {
    const { dependencias, pedidos } = puerto();
    for (const tipo of ["FACTURA_B", "FACTURA_C", "NOTA_CREDITO_B", "NOTA_DEBITO_C"] as const) {
      expect(
        await resolverLaCondicionDelCredito(tx, contexto, dependencias, pedido({ tipo })),
      ).toEqual({
        ok: true,
        valor: {
          condicion: null,
          condicionALaFecha: null,
          motivoDeCondicionDistinta: null,
          condicionDelPeriodo: null,
        },
      });
      expect(
        await resolverLaCondicionDelCredito(
          tx,
          contexto,
          dependencias,
          pedido({ tipo, motivo: "x1" }),
        ),
      ).toEqual({ ok: false, error: "MOTIVO_DE_CONDICION_NO_CORRESPONDE" });
    }
    expect(pedidos).toEqual([]);
  });
});
