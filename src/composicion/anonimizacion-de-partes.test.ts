import type { SaldadoDelTicket } from "../modulos/ventas/publico";
import { describe, expect, it } from "vitest";
import { empresaId } from "../primitivas/identificadores/marca";
import { importeDesdeTexto } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  ANONIMIZACION_DISPONIBLE,
  REGISTRO_DE_FUENTES,
  anonimizacionDisponible,
  type ModulosDeLasFuentes,
  FUENTES_EXIGIDAS_PARA_ANONIMIZAR,
  FUENTES_REGISTRADAS,
  armarAnonimizacionDePartesEnTx,
  crearCopiasDePartes,
  crearImpedimentosDeAnonimizacion,
  fuenteDeCajaAbiertaConElCliente,
  fuenteDeDiferenciasDeConciliacion,
  fuenteDeCuentaDelCliente,
  fuenteDeOrdenesDeCompra,
  fuenteDeSaldoDelLibro,
  fuenteDeTicketsAbiertos,
  fuentesExigidasQueFaltan,
  type PasoDeCopiaDeParte,
} from "./anonimizacion-de-partes";

const EMPRESA = empresaId("11111111-1111-4111-8111-111111111111");
const PARTE = "22222222-2222-4222-8222-222222222222";
const AHORA = new Date("2026-11-25T15:00:00Z");

type Sentido = "A_COBRAR" | "A_PAGAR";
type Fila = Partial<Record<Sentido, string>>;
/** Un libro de mentira: el saldo total y el desglose por centro de cada sentido; anota qué se le preguntó. */
const libroDe = (
  total: Fila,
  centros: Partial<Record<Sentido, readonly string[]>> = {},
  llamadas: string[] = [],
  sinSaldar = false,
) => ({
  hayFacturasOPagosSinSaldar: (empresa: string, parte: string, sentido: Sentido) => {
    llamadas.push(`sin-saldar|${empresa}|${parte}|${sentido}`);
    return Promise.resolve(sinSaldar);
  },
  saldoDeParte: (empresa: string, parte: string, sentido: Sentido) => {
    llamadas.push(`total|${empresa}|${parte}|${sentido}`);
    return Promise.resolve(importeDesdeTexto(ARS, total[sentido] ?? "0.00"));
  },
  saldoPorCentroDeCosto: (empresa: string, parte: string, sentido: Sentido) => {
    llamadas.push(`centros|${empresa}|${parte}|${sentido}`);
    return Promise.resolve(
      (centros[sentido] ?? []).map((importe, i) => ({
        centroDeCosto: `centro-${i}`,
        importe: importeDesdeTexto(ARS, importe),
      })),
    );
  },
});

const SALDO = { modulo: "saldos_de_partes", motivo: "SALDO_DISTINTO_DE_CERO" } as const;
const roto = new Error("tabla ilegible");

describe("la fuente del libro de saldos (decisión del dueño, 25/11/2026)", () => {
  it("sin saldo en ningún sentido ni centro no impide; mira total y centros de los dos sentidos, de esta empresa y esta parte", async () => {
    const llamadas: string[] = [];
    expect(await fuenteDeSaldoDelLibro(libroDe({}, {}, llamadas))(EMPRESA, PARTE)).toEqual([]);
    expect(llamadas).toEqual([
      ...["A_COBRAR", "A_PAGAR"].flatMap((s) => [
        `total|${EMPRESA}|${PARTE}|${s}`,
        `centros|${EMPRESA}|${PARTE}|${s}`,
      ]),
      `sin-saldar|${EMPRESA}|${PARTE}|A_PAGAR`,
    ]);
    expect(
      await fuenteDeSaldoDelLibro(libroDe({}, { A_COBRAR: ["0.00", "0.00"] }))(EMPRESA, PARTE),
    ).toEqual([]);
  });

  it.each([
    [{ A_COBRAR: "10.00" }, {}],
    [{ A_PAGAR: "-0.01" }, {}],
    [{ A_COBRAR: "5.00", A_PAGAR: "-3.00" }, {}],
    [{}, { A_COBRAR: ["10.00", "-10.00"] }],
    [{}, { A_PAGAR: ["10.00", "-10.00"] }],
  ] as const)(
    "el saldo %j o el de un centro %j lo impide, con un solo impedimento",
    async (total, centros) => {
      expect(await fuenteDeSaldoDelLibro(libroDe(total, centros))(EMPRESA, PARTE)).toEqual([SALDO]);
    },
  );

  it("con saldo cero, una factura o un pago sin saldar del proveedor impide como operación pendiente", async () => {
    expect(await fuenteDeSaldoDelLibro(libroDe({}, {}, [], true))(EMPRESA, PARTE)).toEqual([
      { modulo: "saldos_de_partes", motivo: "OPERACIONES_PENDIENTES" },
    ]);
  });

  it("falla CERRADO: si no puede leer el total o el desglose, la excepción sale", async () => {
    const sinTotal = { ...libroDe({}), saldoDeParte: () => Promise.reject(roto) };
    const sinDesglose = { ...libroDe({}), saldoPorCentroDeCosto: () => Promise.reject(roto) };
    await expect(fuenteDeSaldoDelLibro(sinTotal)(EMPRESA, PARTE)).rejects.toBe(roto);
    await expect(fuenteDeSaldoDelLibro(sinDesglose)(EMPRESA, PARTE)).rejects.toBe(roto);
    const sinPartidas = { ...libroDe({}), hayFacturasOPagosSinSaldar: () => Promise.reject(roto) };
    await expect(fuenteDeSaldoDelLibro(sinPartidas)(EMPRESA, PARTE)).rejects.toBe(roto);
  });
});

describe("la fuente de la cuenta corriente del cliente (CC-1)", () => {
  const CUENTA = { modulo: "cuenta_corriente", motivo: "CUENTA_CORRIENTE_DEL_CLIENTE" } as const;
  const conFicha = (ficha: object | null, vistas: string[] = []) => ({
    obtenerPorParte: (empresa: string, parte: string) => {
      vistas.push(`${empresa}|${parte}`);
      return Promise.resolve(ficha as never);
    },
  });

  it("sin ficha no impide; con una ficha, habilitada o suspendida, impide; pregunta por esta empresa y esta parte", async () => {
    const vistas: string[] = [];
    expect(await fuenteDeCuentaDelCliente(conFicha(null, vistas))(EMPRESA, PARTE)).toEqual([]);
    for (const estado of ["HABILITADA", "SUSPENDIDA"]) {
      expect(await fuenteDeCuentaDelCliente(conFicha({ estado }, vistas))(EMPRESA, PARTE)).toEqual([
        CUENTA,
      ]);
    }
    expect(vistas).toEqual(Array(3).fill(`${EMPRESA}|${PARTE}`));
  });

  it("falla cerrado: si no puede leer la ficha, la excepción sale", async () => {
    const roto = new Error("tabla ilegible");
    const lectura = { obtenerPorParte: () => Promise.reject(roto) };
    await expect(fuenteDeCuentaDelCliente(lectura)(EMPRESA, PARTE)).rejects.toBe(roto);
  });
});

describe("la lista de fuentes de impedimentos y los pasos de copia", () => {
  it("junta los impedimentos de todas las fuentes en orden, con la empresa y la parte; sin fuentes, nada; falla cerrado y corta", async () => {
    const vistos: string[] = [];
    const fuente = (n: string, d: readonly (typeof SALDO)[]) => (e: string, p: string) => {
      vistos.push(`${n}|${e}|${p}`);
      return Promise.resolve(d);
    };
    expect(await crearImpedimentosDeAnonimizacion([]).impedimentos(EMPRESA, PARTE)).toEqual([]);
    const todas = crearImpedimentosDeAnonimizacion([
      fuente("a", [SALDO]),
      fuente("b", []),
      fuente("c", [SALDO]),
    ]);
    expect(await todas.impedimentos(EMPRESA, PARTE)).toEqual([SALDO, SALDO]);
    expect(vistos).toEqual(["a", "b", "c"].map((n) => `${n}|${EMPRESA}|${PARTE}`));
    let corrio = false;
    const cortada = crearImpedimentosDeAnonimizacion([
      () => Promise.reject(roto),
      () => ((corrio = true), Promise.resolve([])),
    ]);
    await expect(cortada.impedimentos(EMPRESA, PARTE)).rejects.toBe(roto);
    expect(corrio).toBe(false);
  });

  it("las copias: sin pasos ok; corre los pasos en orden con empresa, parte y hora; el primero que falla corta", async () => {
    expect(await crearCopiasDePartes().anonimizarCopiasEnTx(EMPRESA, PARTE, AHORA)).toEqual(
      ok(null),
    );
    const vistos: string[] = [];
    const paso =
      (
        n: string,
        r = ok(null) as ReturnType<PasoDeCopiaDeParte> extends Promise<infer R> ? R : never,
      ): PasoDeCopiaDeParte =>
      (e, p, h) => (vistos.push(`${n}|${e}|${p}|${h.toISOString()}`), Promise.resolve(r));
    const falla = { tipo: "Check", restriccion: "alguna" } as const;
    expect(
      await crearCopiasDePartes([paso("a"), paso("b")]).anonimizarCopiasEnTx(EMPRESA, PARTE, AHORA),
    ).toEqual(ok(null));
    expect(
      await crearCopiasDePartes([paso("c", err(falla)), paso("d")]).anonimizarCopiasEnTx(
        EMPRESA,
        PARTE,
        AHORA,
      ),
    ).toEqual(err(falla));
    expect(vistos).toEqual(
      ["a", "b", "c"].map((n) => `${n}|${EMPRESA}|${PARTE}|${AHORA.toISOString()}`),
    );
  });

  it("lo armado sobre la conexión lee el libro de saldos Y la ficha de cuenta corriente (las dos fuentes), y trae las copias (el paso de reservas corre sobre la misma conexión: ok)", async () => {
    const tablasLeidas: string[] = [];
    const consulta: object = new Proxy(
      {},
      {
        get: (_, propiedad) =>
          propiedad === "executeTakeFirst"
            ? () => Promise.resolve(undefined)
            : propiedad === "execute"
              ? () => Promise.resolve([])
              : () => consulta,
      },
    );
    const tablasActualizadas: string[] = [];
    const tablas = {
      selectFrom: (tabla: string) => {
        tablasLeidas.push(tabla);
        return consulta;
      },
      updateTable: (tabla: string) => {
        tablasActualizadas.push(tabla);
        return consulta;
      },
    };
    const conexion = { withTables: () => tablas } as unknown as Parameters<
      typeof armarAnonimizacionDePartesEnTx
    >[0];
    const { anonimizacionDePartes } = armarAnonimizacionDePartesEnTx(conexion, {
      saldado: { deLosTickets: () => Promise.resolve(new Map()) },
      emitidos: () => Promise.resolve(new Set()),
    });
    expect(await anonimizacionDePartes.impedimentos.impedimentos(EMPRESA, PARTE)).toEqual([]);
    expect(tablasLeidas).toContain("cuenta_del_cliente");
    expect(tablasLeidas.some((t) => t.startsWith("saldo_de_parte"))).toBe(true);
    expect(await anonimizacionDePartes.copias.anonimizarCopiasEnTx(EMPRESA, PARTE, AHORA)).toEqual(
      ok(null),
    );
    // El paso de reservas vacía las estadías de la parte, sobre la misma conexión.
    expect(tablasActualizadas).toEqual(["estadia"]);
  });
});

describe("las fuentes de operaciones pendientes (DEC-CLI-001, 06/12/2026)", () => {
  const PENDIENTES = "OPERACIONES_PENDIENTES";
  const respuesta = (hay: boolean, vistas: string[] = []) => ({
    hayOrdenEnEstado: (empresa: string, parte: string, estado: string) => {
      vistas.push(`${empresa}|${parte}|${estado}`);
      return Promise.resolve(hay);
    },
  });

  it("órdenes de compra: pregunta por esta empresa, esta parte y el estado pedido; con una orden impide con UN motivo y sin ella no", async () => {
    const vistas: string[] = [];
    expect(
      await fuenteDeOrdenesDeCompra(respuesta(true, vistas), "PEDIDA")(EMPRESA, PARTE),
    ).toEqual([{ modulo: "compras", motivo: PENDIENTES }]);
    expect(
      await fuenteDeOrdenesDeCompra(respuesta(false, vistas), "BORRADOR")(EMPRESA, PARTE),
    ).toEqual([]);
    expect(vistas).toEqual([`${EMPRESA}|${PARTE}|PEDIDA`, `${EMPRESA}|${PARTE}|BORRADOR`]);
  });

  it("tickets abiertos y caja abierta con el cliente: la caja se pregunta con lo que Ventas dice y solo impide si alguna sesión no se cerró", async () => {
    const pendientes = (emitido: boolean) => ({
      ticketsEmitidos: () => Promise.resolve(emitido ? ["t1"] : []),
      cajaDeSusTickets: () => Promise.resolve({ sesiones: ["s1"], cobros: ["c1", "c2"] }),
    });
    // La venta saldada deja de trabar solo si no le falta factura: saldada solo con nota de crédito, o con su factura ya emitida.
    const venta = (saldado: SaldadoDelTicket | null, salio = false) => ({
      saldado: {
        deLosTickets: () => Promise.resolve(new Map(saldado === null ? [] : [["t1", saldado]])),
      },
      emitidos: (_empresa: string, ids: readonly string[]) =>
        Promise.resolve(new Set(salio ? ids : [])),
    });
    const documentos = (conFactura: boolean) => ({
      vigentesDe: () =>
        Promise.resolve((conFactura ? [{ ticketId: "t1", comprobanteId: "c1" }] : []) as never[]),
    });
    const de = (pendiente: string, cobrado: string, notaDeCredito: string, compensado: string) => ({
      pendiente: importeDesdeTexto(ARS, pendiente),
      cobrado: importeDesdeTexto(ARS, cobrado),
      notaDeCredito: importeDesdeTexto(ARS, notaDeCredito),
      compensado: importeDesdeTexto(ARS, compensado),
    });
    const soloNota = de("0.00", "0.00", "10.00", "0.00");
    const compensada = de("0.00", "0.00", "0.00", "10.00");
    const pagada = de("0.00", "10.00", "0.00", "0.00");
    const mezcla = de("0.00", "1.00", "9.00", "0.00");
    // [caso, saldado, hay documento de factura, esa factura ya salió, traba]
    const casos = [
      ["sin cargo en la cuenta", null, false, false, true],
      ["con algo por saldar", de("0.01", "9.99", "0.00", "0.00"), true, true, true],
      ["solo nota de crédito", soloNota, false, false, false],
      ["nota de crédito y plata, sin factura", mezcla, false, false, true],
      ["compensada sin factura", compensada, false, false, true],
      ["compensada con factura en camino", compensada, true, false, true],
      ["compensada con factura emitida", compensada, true, true, false],
      ["pagada desde la cuenta sin factura", pagada, false, false, true],
      ["pagada desde la cuenta con factura emitida", pagada, true, true, false],
    ] as const;
    for (const [nombre, saldado, conFactura, salio, traba] of casos) {
      const fuente = fuenteDeTicketsAbiertos(
        pendientes(true),
        documentos(conFactura),
        venta(saldado, salio),
      );
      expect(await fuente(EMPRESA, PARTE), nombre).toEqual(
        traba ? [{ modulo: "ventas", motivo: PENDIENTES }] : [],
      );
    }
    const sinVentas = fuenteDeTicketsAbiertos(pendientes(false), documentos(false), venta(null));
    expect(await sinVentas(EMPRESA, PARTE)).toEqual([]);
    const vistas: string[] = [];
    const caja = (hay: boolean) => ({
      hayNoCerradaEntre: (
        empresa: string,
        sesiones: readonly string[],
        movimientos: readonly string[],
      ) => {
        vistas.push(`${empresa}|${sesiones.join(",")}|${movimientos.join(",")}`);
        return Promise.resolve(hay);
      },
    });
    expect(
      await fuenteDeCajaAbiertaConElCliente(pendientes(false), caja(true))(EMPRESA, PARTE),
    ).toEqual([{ modulo: "caja", motivo: PENDIENTES }]);
    expect(
      await fuenteDeCajaAbiertaConElCliente(pendientes(false), caja(false))(EMPRESA, PARTE),
    ).toEqual([]);
    expect(vistas).toEqual(Array(2).fill(`${EMPRESA}|s1|c1,c2`));
  });

  it("diferencias de conciliación: pregunta por esta empresa y este proveedor; con una sin cerrar impide con UN motivo y sin ella no; falla cerrado", async () => {
    const vistas: string[] = [];
    const diferencias = (hay: boolean) => ({
      hayDiferenciaSinCerrar: (empresa: string, parte: string) => {
        vistas.push(`${empresa}|${parte}`);
        return Promise.resolve(hay);
      },
    });
    expect(await fuenteDeDiferenciasDeConciliacion(diferencias(true))(EMPRESA, PARTE)).toEqual([
      { modulo: "compras", motivo: PENDIENTES },
    ]);
    expect(await fuenteDeDiferenciasDeConciliacion(diferencias(false))(EMPRESA, PARTE)).toEqual([]);
    expect(vistas).toEqual(Array(2).fill(`${EMPRESA}|${PARTE}`));
    await expect(
      fuenteDeDiferenciasDeConciliacion({ hayDiferenciaSinCerrar: () => Promise.reject(roto) })(
        EMPRESA,
        PARTE,
      ),
    ).rejects.toBe(roto);
  });

  it("falla CERRADO: si una fuente no puede leer, la excepción sale y la lista no sigue", async () => {
    const rota = { hayOrdenEnEstado: () => Promise.reject(roto) };
    await expect(fuenteDeOrdenesDeCompra(rota, "PEDIDA")(EMPRESA, PARTE)).rejects.toBe(roto);
    await expect(
      fuenteDeTicketsAbiertos(
        { ticketsEmitidos: () => Promise.reject(roto) },
        { vigentesDe: () => Promise.resolve([]) },
        {
          saldado: { deLosTickets: () => Promise.resolve(new Map()) },
          emitidos: () => Promise.resolve(new Set()),
        },
      )(EMPRESA, PARTE),
    ).rejects.toBe(roto);
    await expect(
      fuenteDeCajaAbiertaConElCliente(
        { cajaDeSusTickets: () => Promise.reject(roto) },
        { hayNoCerradaEntre: () => Promise.resolve(false) },
      )(EMPRESA, PARTE),
    ).rejects.toBe(roto);
  });
});

describe("el botón nunca va primero (condición del dueño, 06/12/2026)", () => {
  it("la lista exigida son las siete fuentes propias (las otras cuatro del dueño las cubre el saldo del libro), sin repetir", () => {
    expect([...FUENTES_EXIGIDAS_PARA_ANONIMIZAR].sort()).toEqual(
      [
        "CAJA_ABIERTA_CON_EL_CLIENTE",
        "CUENTA_CORRIENTE_DEL_CLIENTE",
        "DIFERENCIAS_DE_CONCILIACION",
        "ORDENES_DE_COMPRA_EN_BORRADOR",
        "ORDENES_DE_COMPRA_PEDIDAS",
        "SALDO_DEL_LIBRO",
        "TICKETS_ABIERTOS",
      ].sort(),
    );
    expect(new Set(FUENTES_EXIGIDAS_PARA_ANONIMIZAR).size).toBe(
      FUENTES_EXIGIDAS_PARA_ANONIMIZAR.length,
    );
  });

  it("sin todas las fuentes registradas no hay botón; con todas, sí", () => {
    expect(fuentesExigidasQueFaltan([])).toEqual([...FUENTES_EXIGIDAS_PARA_ANONIMIZAR]);
    const sinUna = FUENTES_EXIGIDAS_PARA_ANONIMIZAR.filter((id) => id !== "TICKETS_ABIERTOS");
    expect(fuentesExigidasQueFaltan(sinUna)).toEqual(["TICKETS_ABIERTOS"]);
    expect(fuentesExigidasQueFaltan(FUENTES_EXIGIDAS_PARA_ANONIMIZAR)).toEqual([]);
  });

  it("lo registrado hoy: todas las fuentes exigidas y la base ya rechaza las altas sobre una persona anonimizada (migración 0151): la pantalla ofrece «Anonimizar»", () => {
    expect(fuentesExigidasQueFaltan(FUENTES_REGISTRADAS)).toEqual([]);
    expect(ANONIMIZACION_DISPONIBLE).toBe(true);
  });

  it("el botón se ofrece solo con TODAS las fuentes exigidas Y la base protegida: cada condición sola no alcanza", () => {
    const todas = [...FUENTES_EXIGIDAS_PARA_ANONIMIZAR];
    const sinUna = todas.filter((id) => id !== "CAJA_ABIERTA_CON_EL_CLIENTE");
    expect(anonimizacionDisponible(todas, true)).toBe(true);
    expect(anonimizacionDisponible(todas, false)).toBe(false);
    expect(anonimizacionDisponible(sinUna, true)).toBe(false);
    expect(anonimizacionDisponible(sinUna, false)).toBe(false);
    expect(anonimizacionDisponible([], true)).toBe(false);
  });

  it("el registro arma cada orden de compra con SU estado: la pedida pregunta por «PEDIDA» y la de borrador por «BORRADOR», y solo impide la que corresponde", async () => {
    const vistas: string[] = [];
    // Hay una orden solo en el estado que se diga: cualquier otro estado no impide.
    const hayEn = (estadoConOrden: string) => ({
      hayOrdenEnEstado: (_e: string, _p: string, estado: string) => {
        vistas.push(estado);
        return Promise.resolve(estado === estadoConOrden);
      },
    });
    const armar = (id: string, m: ModulosDeLasFuentes) =>
      REGISTRO_DE_FUENTES.find((r) => r.id === id)!.armar(m);
    const modulos = (estadoConOrden: string) =>
      ({ compras: { ordenesPorEstado: hayEn(estadoConOrden) } }) as unknown as ModulosDeLasFuentes;

    const pedida = armar("ORDENES_DE_COMPRA_PEDIDAS", modulos("PEDIDA"));
    const borrador = armar("ORDENES_DE_COMPRA_EN_BORRADOR", modulos("BORRADOR"));
    const pedidaSinOrden = armar("ORDENES_DE_COMPRA_PEDIDAS", modulos("BORRADOR"));
    const borradorSinOrden = armar("ORDENES_DE_COMPRA_EN_BORRADOR", modulos("PEDIDA"));

    expect(await pedida(EMPRESA, PARTE)).toEqual([
      { modulo: "compras", motivo: "OPERACIONES_PENDIENTES" },
    ]);
    expect(await borrador(EMPRESA, PARTE)).toEqual([
      { modulo: "compras", motivo: "OPERACIONES_PENDIENTES" },
    ]);
    expect(await pedidaSinOrden(EMPRESA, PARTE)).toEqual([]);
    expect(await borradorSinOrden(EMPRESA, PARTE)).toEqual([]);
    expect(vistas).toEqual(["PEDIDA", "BORRADOR", "PEDIDA", "BORRADOR"]);
  });
});
