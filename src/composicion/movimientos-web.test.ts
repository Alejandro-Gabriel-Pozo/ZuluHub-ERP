import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { CONTROL_DE_LOTE_VENCIDO } from "../modulos/stock/publico";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  ajustarElStock,
  anularElMovimiento,
  opcionesParaMover,
  registrarElMovimiento,
  transferirElStock,
  type DependenciasDeMovimientosWeb,
} from "./movimientos-web";

/** Los movimientos a mano con el módulo simulado: qué resuelve la composición (depósitos de la sucursal, artículo y unidad del servidor) y qué pide al caso de uso. Contra la base real, `test/integracion/stock-movimientos-web.test.ts`. */
const SUC = "11111111-1111-4111-8111-111111111111";
const D1 = "22222222-2222-4222-8222-222222222222";
const D2 = "33333333-3333-4333-8333-333333333333";
const AJENO = "44444444-4444-4444-8444-444444444444";
const ART = "55555555-5555-4555-8555-555555555555";
const PROD = "66666666-6666-4666-8666-666666666666";
const CLAVE = "77777777-7777-4777-8777-777777777777";
const MOV = "88888888-8888-4888-8888-888888888888";
const contexto = { empresaId: "e1" } as unknown as ContextoOperativo;
const GENERICO = "STOCK_ACCION_NO_PERMITIDA";

const montar = (
  cambios: {
    caso?: () => unknown;
    depositos?: unknown[];
    fallaDepositos?: boolean;
    fallaArticulos?: boolean;
    controlDeLote?: "LOTE" | "LOTE_Y_VENCIMIENTO";
  } = {},
) => {
  const llamadas: { que: string; entrada: unknown }[] = [];
  const lecturas: unknown[] = [];
  const registrados: string[] = [];
  const caso = (que: string) => (_c: unknown, entrada: unknown) => {
    llamadas.push({ que, entrada });
    return Promise.resolve(
      cambios.caso?.() ?? ok({ movimientoId: MOV, yaExistia: false, anulacionId: MOV }),
    );
  };
  const d = {
    casosDeUso: () => ({
      registrarEntrada: caso("entrada"),
      registrarSalida: caso("salida"),
      transferir: caso("transferir"),
      ajustar: caso("ajustar"),
      anularMovimiento: caso("anular"),
    }),
    consultas: () => ({
      listarDepositos: (_c: unknown, entrada: unknown) => {
        lecturas.push(entrada);
        if (cambios.fallaDepositos === true) return Promise.resolve(err({ tipo: "ERROR_DE_BASE" }));
        return Promise.resolve(
          ok(
            cambios.depositos ?? [
              { id: D1, nombre: "Salón", uso: "NORMAL", activo: true },
              { id: D2, nombre: "Cuarentena", uso: "CUARENTENA", activo: true },
              { id: AJENO, nombre: "Viejo", uso: "NORMAL", activo: false },
            ],
          ),
        );
      },
      articulosControlados: () =>
        cambios.fallaArticulos === true
          ? Promise.resolve(err({ tipo: "ERROR_DE_BASE" }))
          : Promise.resolve(
              ok([
                {
                  articuloId: ART,
                  productoId: PROD,
                  nombre: "Harina",
                  unidadId: "KILOGRAMO",
                  controlDeLote: cambios.controlDeLote ?? null,
                },
              ]),
            ),
    }),
    respuesta: { registrar: (x: string) => registrados.push(x) },
  } as unknown as DependenciasDeMovimientosWeb;
  return { d, llamadas, lecturas, registrados };
};
const codigoDe = (r: { ok: boolean; error?: { codigo: string } }) =>
  r.ok ? "OK" : (r.error?.codigo ?? "?");
const pedido = { clave: CLAVE, depositoId: D1, articuloId: ART, cantidad: "2.5", motivo: "COMPRA" };

describe("opcionesParaMover", () => {
  it("ofrece los depósitos activos, los artículos y los motivos manuales (sin «Carga inicial»)", async () => {
    const { d } = montar();
    const r = await opcionesParaMover(d, contexto, SUC);
    expect(r.ok && r.dato.depositos.map((x) => x.id)).toEqual([D1, D2]);
    expect(r.ok && r.dato.articulos).toEqual([
      { id: ART, nombre: "Harina", unidadId: "KILOGRAMO", controlDeLote: null },
    ]);
    expect(r.ok && r.dato.motivosDeEntrada).toEqual([
      "COMPRA",
      "DEVOLUCION_DE_CLIENTE",
      "OTRA_ENTRADA",
    ]);
    expect(r.ok && r.dato.motivosDeSalida).toEqual([
      "CONSUMO_INTERNO",
      "MERMA",
      "ROTURA",
      "VENCIMIENTO",
      "OTRA_SALIDA",
    ]);
  });
});

describe("registrarElMovimiento", () => {
  it("la entrada lleva el producto y la unidad del servidor, la clave de la página y el costo; un costo en blanco es «sin costo»", async () => {
    const { d, llamadas } = montar();
    const r = await registrarElMovimiento(d, contexto, SUC, true, {
      ...pedido,
      costoUnitario: "10.5",
      detalle: "  ",
    });
    expect(r).toEqual({ ok: true, dato: { movimientoId: MOV, yaExistia: false } });
    expect(llamadas).toEqual([
      {
        que: "entrada",
        entrada: {
          clave: CLAVE,
          depositoId: D1,
          avisarParecida: true,
          confirmaFechaPasada: false,
          confirmaParecida: false,
          motivo: "COMPRA",
          detalle: undefined,
          renglones: [
            { productoId: PROD, cantidad: "2.5", unidadId: "KILOGRAMO", costoUnitario: "10.5" },
          ],
        },
      },
    ]);
    const b = montar();
    await registrarElMovimiento(b.d, contexto, SUC, true, { ...pedido, costoUnitario: "" });
    expect(
      (b.llamadas[0]?.entrada as { renglones: { costoUnitario?: string }[] }).renglones[0]
        ?.costoUnitario,
    ).toBeUndefined();
  });

  it("la salida usa el caso de salida y no inventa costo; si la persona manda uno, se lo pasa al servidor para que lo rechace", async () => {
    const a = montar();
    await registrarElMovimiento(a.d, contexto, SUC, false, { ...pedido, motivo: "MERMA" });
    expect(a.llamadas.map((l) => l.que)).toEqual(["salida"]);
    expect(JSON.stringify(a.llamadas[0]?.entrada)).not.toContain("costoUnitario");
    const b = montar();
    await registrarElMovimiento(b.d, contexto, SUC, false, {
      ...pedido,
      motivo: "MERMA",
      costoUnitario: "1",
    });
    expect(JSON.stringify(b.llamadas[0]?.entrada)).toContain('"costoUnitario":"1"');
  });

  it("un depósito que no es de la sucursal o está desactivado, o un artículo que no se puede mover, es el genérico y no llama al caso de uso", async () => {
    const { d, llamadas } = montar();
    for (const malo of [
      { depositoId: "99999999-9999-4999-8999-999999999999" },
      { depositoId: AJENO },
      { articuloId: "99999999-9999-4999-8999-999999999999" },
    ]) {
      expect(
        codigoDe(await registrarElMovimiento(d, contexto, SUC, true, { ...pedido, ...malo })),
      ).toBe(GENERICO);
    }
    expect(llamadas).toEqual([]);
  });

  it("un pedido mal formado es el genérico; un error del caso de uso sale traducido; una excepción sale con referencia", async () => {
    const a = montar();
    for (const malo of [
      {},
      { ...pedido, clave: "x" },
      { ...pedido, cantidad: 3 },
      { ...pedido, articuloId: undefined },
    ]) {
      expect(codigoDe(await registrarElMovimiento(a.d, contexto, SUC, true, malo))).toBe(GENERICO);
    }
    expect(a.llamadas).toEqual([]);
    const b = montar({ caso: () => err("CANTIDAD_INVALIDA") });
    expect(codigoDe(await registrarElMovimiento(b.d, contexto, SUC, true, pedido))).toBe(
      "STOCK_CANTIDAD_INVALIDA",
    );
    const c = montar({
      caso: () => {
        throw new Error("la base no responde");
      },
    });
    expect(codigoDe(await registrarElMovimiento(c.d, contexto, SUC, true, pedido))).not.toBe(
      GENERICO,
    );
    expect(c.registrados).toHaveLength(1);
  });

  it("repetir con la misma clave devuelve lo ya hecho (yaExistia)", async () => {
    const { d } = montar({ caso: () => ok({ movimientoId: MOV, yaExistia: true }) });
    expect(await registrarElMovimiento(d, contexto, SUC, true, pedido)).toEqual({
      ok: true,
      dato: { movimientoId: MOV, yaExistia: true },
    });
  });
});

describe("transferirElStock", () => {
  it("pide origen, destino y un renglón con el producto y la unidad del servidor; ambos depósitos tienen que ser de la sucursal", async () => {
    const { d, llamadas } = montar();
    await transferirElStock(d, contexto, SUC, {
      clave: CLAVE,
      origenId: D1,
      destinoId: D2,
      articuloId: ART,
      cantidad: "1",
    });
    expect(llamadas).toEqual([
      {
        que: "transferir",
        entrada: {
          clave: CLAVE,
          origenId: D1,
          destinoId: D2,
          renglones: [{ productoId: PROD, cantidad: "1", unidadId: "KILOGRAMO" }],
        },
      },
    ]);
    const b = montar();
    expect(
      codigoDe(
        await transferirElStock(b.d, contexto, SUC, {
          clave: CLAVE,
          origenId: D1,
          destinoId: AJENO,
          articuloId: ART,
          cantidad: "1",
        }),
      ),
    ).toBe(GENERICO);
    expect(b.llamadas).toEqual([]);
  });
});

describe("ajustarElStock", () => {
  it("lleva el sentido y el detalle; sin detalle manda vacío para que el servidor diga que falta; un sentido raro es el genérico", async () => {
    const { d, llamadas } = montar();
    await ajustarElStock(d, contexto, SUC, {
      clave: CLAVE,
      depositoId: D1,
      articuloId: ART,
      sentido: "RESTA",
      cantidad: "1",
      detalle: "Se rompió",
    });
    expect(llamadas[0]).toEqual({
      que: "ajustar",
      entrada: {
        clave: CLAVE,
        depositoId: D1,
        detalle: "Se rompió",
        renglones: [{ productoId: PROD, cantidad: "1", unidadId: "KILOGRAMO", sentido: "RESTA" }],
      },
    });
    await ajustarElStock(d, contexto, SUC, {
      clave: CLAVE,
      depositoId: D1,
      articuloId: ART,
      sentido: "SUMA",
      cantidad: "1",
    });
    expect((llamadas[1]?.entrada as { detalle: string }).detalle).toBe("");
    expect(
      codigoDe(
        await ajustarElStock(d, contexto, SUC, {
          clave: CLAVE,
          depositoId: D1,
          articuloId: ART,
          sentido: "OTRO",
          cantidad: "1",
        }),
      ),
    ).toBe(GENERICO);
    expect(llamadas).toHaveLength(2);
  });
});

describe("anularElMovimiento", () => {
  it("anula con la clave de la página y el detalle; repetir devuelve yaExistia; un pedido mal formado es el genérico", async () => {
    const { d, llamadas } = montar({
      caso: () => ok({ anulacionId: MOV, depositoId: CLAVE, yaExistia: true }),
    });
    expect(
      await anularElMovimiento(d, contexto, {
        clave: CLAVE,
        movimientoId: MOV,
        detalle: "Error de carga",
      }),
    ).toEqual({
      ok: true,
      dato: { yaExistia: true, anulacionId: MOV, depositoId: CLAVE },
    });
    expect(llamadas[0]).toEqual({
      que: "anular",
      entrada: { clave: CLAVE, movimientoId: MOV, detalle: "Error de carga" },
    });
    expect(
      codigoDe(await anularElMovimiento(d, contexto, { clave: CLAVE, movimientoId: "x" })),
    ).toBe(GENERICO);
    expect(llamadas).toHaveLength(1);
  });
});

describe("lo que se lee del servidor", () => {
  it("los depósitos se piden de la sucursal elegida, en las opciones y al resolver cada movimiento", async () => {
    const a = montar();
    await opcionesParaMover(a.d, contexto, SUC);
    expect(a.lecturas).toEqual([{ sucursalId: SUC }]);
    const b = montar();
    await registrarElMovimiento(b.d, contexto, SUC, true, pedido);
    expect(b.lecturas).toEqual([{ sucursalId: SUC }]);
  });

  it.each([
    ["los depósitos", { fallaDepositos: true }],
    ["los artículos", { fallaArticulos: true }],
  ])(
    "si falla la lectura de %s, no se esconde y no se llama al caso de uso",
    async (_cual, falla) => {
      const llamar = [
        (m: ReturnType<typeof montar>) => opcionesParaMover(m.d, contexto, SUC),
        (m: ReturnType<typeof montar>) => registrarElMovimiento(m.d, contexto, SUC, true, pedido),
        (m: ReturnType<typeof montar>) =>
          transferirElStock(m.d, contexto, SUC, {
            clave: CLAVE,
            origenId: D1,
            destinoId: D2,
            articuloId: ART,
            cantidad: "1",
          }),
        (m: ReturnType<typeof montar>) =>
          ajustarElStock(m.d, contexto, SUC, {
            clave: CLAVE,
            depositoId: D1,
            articuloId: ART,
            sentido: "SUMA",
            cantidad: "1",
            detalle: "x",
          }),
      ];
      for (const f of llamar) {
        const m = montar(falla);
        expect(codigoDe(await f(m))).not.toBe(GENERICO);
        expect(m.registrados[0]).toContain("ERROR_DE_BASE");
        expect(m.llamadas).toEqual([]);
      }
    },
  );

  it("ajustar con un depósito que no es de la sucursal o un artículo que no se puede mover es el genérico y no llama al caso de uso", async () => {
    const { d, llamadas } = montar();
    const ajuste = { clave: CLAVE, sentido: "SUMA", cantidad: "1", detalle: "x" };
    expect(
      codigoDe(
        await ajustarElStock(d, contexto, SUC, { ...ajuste, depositoId: AJENO, articuloId: ART }),
      ),
    ).toBe(GENERICO);
    expect(
      codigoDe(
        await ajustarElStock(d, contexto, SUC, {
          ...ajuste,
          depositoId: D1,
          articuloId: "99999999-9999-4999-8999-999999999999",
        }),
      ),
    ).toBe(GENERICO);
    expect(llamadas.some((l) => l.que === "ajustar")).toBe(false);
  });

  it("anular sin detalle manda vacío para que el servidor diga que falta", async () => {
    const { d, llamadas } = montar();
    await anularElMovimiento(d, contexto, { clave: CLAVE, movimientoId: MOV });
    expect(llamadas[0]).toEqual({
      que: "anular",
      entrada: { clave: CLAVE, movimientoId: MOV, detalle: "" },
    });
  });
});

describe("la confirmación del aviso de negativo", () => {
  const CONFIRMA = { confirmaciones: ["stock.existencia_negativa"] };
  const tiene = (llamada: { entrada: unknown } | undefined) =>
    "confirmaciones" in (llamada?.entrada as object);

  it("una salida confirmada manda la confirmación del control y una sin confirmar no", async () => {
    const a = montar();
    await registrarElMovimiento(a.d, contexto, SUC, false, {
      ...pedido,
      motivo: "MERMA",
      confirmar: "1",
    });
    expect(a.llamadas[0]?.entrada).toMatchObject(CONFIRMA);
    const b = montar();
    await registrarElMovimiento(b.d, contexto, SUC, false, { ...pedido, motivo: "MERMA" });
    expect(tiene(b.llamadas[0])).toBe(false);
  });

  it("una transferencia igual", async () => {
    const t = { clave: CLAVE, origenId: D1, destinoId: D2, articuloId: ART, cantidad: "1" };
    const a = montar();
    await transferirElStock(a.d, contexto, SUC, { ...t, confirmar: "1" });
    expect(a.llamadas[0]?.entrada).toMatchObject(CONFIRMA);
    const b = montar();
    await transferirElStock(b.d, contexto, SUC, t);
    expect(tiene(b.llamadas[0])).toBe(false);
  });

  it("una entrada no manda confirmaciones aunque le pasen la marca (no resta nada)", async () => {
    const { d, llamadas } = montar();
    await registrarElMovimiento(d, contexto, SUC, true, { ...pedido, confirmar: "1" });
    expect(tiene(llamadas[0])).toBe(false);
  });

  it("el aviso del servidor sale con su código propio para que la pantalla lo muestre", async () => {
    const { d } = montar({
      caso: () => err({ error: "CONTROL_REQUIERE_CONFIRMACION", detalle: [] }),
    });
    expect(
      codigoDe(
        await registrarElMovimiento(d, contexto, SUC, false, { ...pedido, motivo: "MERMA" }),
      ),
    ).toBe("STOCK_CONTROL_AVISA");
  });
});

describe("registrarElMovimiento con lote (STK-E2b)", () => {
  const lote = { loteCodigo: "L-1", loteVence: "2099-06-01" };
  const renglonesDe = (llamadas: readonly { entrada: unknown }[]) =>
    (llamadas[0]?.entrada as { renglones: Record<string, unknown>[] }).renglones;

  it("una ENTRADA con lote manda UN lote con la cantidad del renglón y su vencimiento; sin vencimiento, `null`", async () => {
    const { d, llamadas } = montar();
    expect((await registrarElMovimiento(d, contexto, SUC, true, { ...pedido, ...lote })).ok).toBe(
      true,
    );
    expect(renglonesDe(llamadas)[0]).toEqual({
      productoId: PROD,
      cantidad: "2.5",
      unidadId: "KILOGRAMO",
      costoUnitario: undefined,
      lotes: [{ codigo: "L-1", fechaDeVencimiento: "2099-06-01", cantidad: "2.5" }],
    });
    const b = montar();
    await registrarElMovimiento(b.d, contexto, SUC, true, { ...pedido, loteCodigo: "L-1" });
    expect(renglonesDe(b.llamadas)[0]?.["lotes"]).toEqual([
      { codigo: "L-1", fechaDeVencimiento: null, cantidad: "2.5" },
    ]);
  });

  it("sin lote el renglón no lleva `lotes` (entra al «Sin asignar» como siempre)", async () => {
    const { d, llamadas } = montar();
    await registrarElMovimiento(d, contexto, SUC, true, pedido);
    expect(Object.keys(renglonesDe(llamadas)[0] ?? {})).not.toContain("lotes");
  });

  it("campos de lote en una SALIDA, o un vencimiento sin código, son un pedido mal formado: genérico y no llega al caso de uso", async () => {
    const { d, llamadas } = montar();
    expect(
      codigoDe(await registrarElMovimiento(d, contexto, SUC, false, { ...pedido, ...lote })),
    ).toBe("STOCK_ACCION_NO_PERMITIDA");
    expect(
      codigoDe(
        await registrarElMovimiento(d, contexto, SUC, false, { ...pedido, loteCodigo: "L-1" }),
      ),
    ).toBe("STOCK_ACCION_NO_PERMITIDA");
    expect(
      codigoDe(
        await registrarElMovimiento(d, contexto, SUC, true, { ...pedido, loteVence: "2099-06-01" }),
      ),
    ).toBe("STOCK_ACCION_NO_PERMITIDA");
    expect(llamadas).toEqual([]);
  });

  it("las opciones traen cómo se controla cada artículo por lote (ayuda para la pantalla)", async () => {
    const { d } = montar({ controlDeLote: "LOTE_Y_VENCIMIENTO" });
    const r = await opcionesParaMover(d, contexto, SUC);
    expect(r.ok && r.dato.articulos[0]?.controlDeLote).toBe("LOTE_Y_VENCIMIENTO");
  });
});

describe("la entrada y la salida: la fecha y lo que la persona confirmó", () => {
  const enviar = async (entrada: boolean, cambios: Record<string, unknown>) => {
    const { d, llamadas } = montar();
    const r = await registrarElMovimiento(d, contexto, SUC, entrada, { ...pedido, ...cambios });
    expect(r.ok).toBe(true);
    return llamadas[0]!.entrada as Record<string, unknown>;
  };

  it("la fecha viaja solo si la persona escribió una", async () => {
    expect(await enviar(true, { fecha: "2026-03-09" })).toMatchObject({ fecha: "2026-03-09" });
    expect(Object.keys(await enviar(true, { fecha: "" }))).not.toContain("fecha");
    expect(Object.keys(await enviar(true, {}))).not.toContain("fecha");
  });

  it("confirmar la fecha pasada vale en la entrada y en la salida, y nada más", async () => {
    for (const entrada of [true, false]) {
      expect((await enviar(entrada, { confirmarFecha: "1" })).confirmaFechaPasada).toBe(true);
      expect((await enviar(entrada, {})).confirmaFechaPasada).toBe(false);
    }
  });

  it("confirmar la entrada parecida llega como confirmación de esa, no de las otras", async () => {
    expect(await enviar(true, { confirmarParecida: "1" })).toMatchObject({
      confirmaParecida: true,
      confirmaFechaPasada: false,
    });
    expect((await enviar(true, {})).confirmaParecida).toBe(false);
  });

  it("«Cargar igual» del lote vencido manda la confirmación del control en la entrada; sin tocarlo no manda ninguna", async () => {
    expect((await enviar(true, { confirmarVencido: "1" })).confirmaciones).toStrictEqual([
      CONTROL_DE_LOTE_VENCIDO,
    ]);
    expect(Object.keys(await enviar(true, {}))).not.toContain("confirmaciones");
  });
});
