import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import {
  armarCaja,
  crearEntornoDeCaja,
  otraSucursalDeCaja,
  sumarPersona,
  type TxDeCajaDePrueba,
} from "./caja-configuracion-apoyo";
import {
  claveNueva,
  conAhora,
  crearMundoDeOperacion,
  instanteLocal,
  pesos,
  type MundoDeOperacion,
} from "./caja-operacion-apoyo";

/**
 * La caja fuerte (E1a, 0215) con una base real: libro aparte de la caja, saldo nunca negativo y traspasos como par atómico con un movimiento de efectivo de la caja. Cubre: la repetición de cada caso de uso,
 * la concurrencia (dos pedidos a la vez sobre la misma fuerte o la misma caja), la atomicidad con falla inyectada, los permisos, el aislamiento por empresa y sucursal, las defensas de la base y la reversión.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(base === null)("caja fuerte", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeCaja>;
  let dueno: pg.Client;
  let caja: ReturnType<typeof armarCaja>;
  let falla: "NINGUNA" | "EN_EL_LIBRO" | "EN_LA_AUDITORIA" | "SIN_LIBRO" = "NINGUNA";

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    const conFalla = (tx: TxDeCajaDePrueba): TxDeCajaDePrueba => ({
      ...tx,
      cajasFuertes: {
        ...tx.cajasFuertes,
        insertar: async (nuevo) => {
          if (falla === "EN_EL_LIBRO") throw new Error("falla inyectada en el libro");
          // Se saltea la fila del libro sin avisar: tiene que frenarlo la base al confirmar.
          if (falla === "SIN_LIBRO") return claveNueva();
          return tx.cajasFuertes.insertar(nuevo);
        },
      },
      auditoria: {
        registrar: async (registro) => {
          if (falla === "EN_LA_AUDITORIA" && registro.accion.startsWith("CAJA_FUERTE_")) {
            throw new Error("falla inyectada en la auditoría");
          }
          await tx.auditoria.registrar(registro);
        },
      },
    });
    entorno = crearEntornoDeCaja(propia.base, 8, conFalla);
    caja = armarCaja(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const casos = () => caja.casos;
  const filas = async <T extends Record<string, unknown> = Record<string, unknown>>(
    texto: string,
    parametros: unknown[] = [],
  ) => (await dueno.query<T>(texto, parametros)).rows;
  const en = (minutos = 0) => new Date(instanteLocal(1, "10:00").getTime() + minutos * 60_000);
  const ctxEn = (m: MundoDeOperacion, minutos = 5) => conAhora(m.ctx(), en(minutos));

  const mundo = () =>
    crearMundoDeOperacion(entornoBase, dueno, caja, { rol: "GERENTE", plan: ["caja", "cierre"] });

  function valorDe<T>(r: { ok: true; valor: T } | { ok: false; error: unknown }): T {
    if (!r.ok) throw new Error(`se esperaba ok: ${JSON.stringify(r.error)}`);
    return r.valor;
  }

  const abrir = async (m: MundoDeOperacion, fondo = "1000.00") =>
    valorDe(
      await casos().abrirSesion(ctxEn(m, 0), {
        claveDeIdempotencia: claveNueva(),
        sucursalId: m.sucursal,
        cajaId: m.cajaId,
        fondoInicial: pesos(fondo),
      }),
    ).sesionId;

  const crearFuerte = async (m: MundoDeOperacion, nombre = "Caja grande", sucursal = m.sucursal) =>
    valorDe(await casos().crearCajaFuerte(ctxEn(m), { sucursalId: sucursal, nombre })).cajaFuerteId;

  const arrancar = async (m: MundoDeOperacion, cajaFuerteId: string, monto = "0.00") =>
    casos().arrancarCajaFuerte(ctxEn(m), {
      claveDeIdempotencia: claveNueva(),
      cajaFuerteId,
      importe: pesos(monto),
      motivo: "Saldo inicial",
    });

  /** Caja abierta con `fondo` y una fuerte arrancada con `saldo`. */
  const preparado = async (fondo = "1000.00", saldo = "0.00") => {
    const m = await mundo();
    await abrir(m, fondo);
    const fuerte = await crearFuerte(m);
    valorDe(await arrancar(m, fuerte, saldo));
    return { m, fuerte };
  };

  const entradaDeTraspaso = (
    m: MundoDeOperacion,
    cajaFuerteId: string,
    sentido: "A_LA_FUERTE" | "A_LA_CAJA",
    monto: string,
    clave = claveNueva(),
  ) => ({
    claveDeIdempotencia: clave,
    cajaFuerteId,
    cajaId: m.cajaId,
    sentido,
    importe: pesos(monto),
    motivo: "Guardado",
  });
  const traspasar = (
    m: MundoDeOperacion,
    fuerte: string,
    sentido: "A_LA_FUERTE" | "A_LA_CAJA",
    monto: string,
    clave = claveNueva(),
  ) => casos().traspasarCajaFuerte(ctxEn(m), entradaDeTraspaso(m, fuerte, sentido, monto, clave));

  const contar = (
    m: MundoDeOperacion,
    cajaFuerteId: string,
    contado: string,
    saldoVisto: string,
    motivo: string | null = "Diferencia",
    clave = claveNueva(),
  ) =>
    casos().contarCajaFuerte(ctxEn(m), {
      claveDeIdempotencia: clave,
      cajaFuerteId,
      contado: pesos(contado),
      saldoVisto: pesos(saldoVisto),
      motivo,
    });

  const saldoFuerte = async (fuerte: string) =>
    (
      await filas<{ s: string }>(
        "select coalesce(sum(importe), 0)::numeric(18,2)::text as s from movimiento_de_caja_fuerte where caja_fuerte_id = $1",
        [fuerte],
      )
    )[0]?.s;
  const efectivoEnCaja = async (m: MundoDeOperacion) =>
    (
      await filas<{ s: string }>(
        "select coalesce(sum(importe), 0)::numeric(18,2)::text as s from movimiento_caja where empresa_id = $1",
        [m.empresa],
      )
    )[0]?.s;
  /** Todo lo que escribe la caja fuerte en una empresa, para comparar «no se escribió nada». */
  const foto = async (m: MundoDeOperacion) =>
    JSON.stringify([
      await filas("select * from movimiento_caja where empresa_id = $1 order by id", [m.empresa]),
      await filas("select * from caja_fuerte where empresa_id = $1 order by id", [m.empresa]),
      await filas("select * from movimiento_de_caja_fuerte where empresa_id = $1 order by id", [
        m.empresa,
      ]),
      await filas("select count(*) as n from auditoria_empresa where empresa_id = $1", [m.empresa]),
    ]);

  it("el recorrido completo: saldo inicial, guardar, sacar y anular dejan la caja y la fuerte cuadradas", async () => {
    const { m, fuerte } = await preparado("1000.00", "500.00");
    const guardado = valorDe(await traspasar(m, fuerte, "A_LA_FUERTE", "300.10"));
    expect([await saldoFuerte(fuerte), await efectivoEnCaja(m)]).toEqual(["800.10", "699.90"]);
    valorDe(await traspasar(m, fuerte, "A_LA_CAJA", "0.10"));
    expect([await saldoFuerte(fuerte), await efectivoEnCaja(m)]).toEqual(["800.00", "700.00"]);
    valorDe(
      await casos().anularTraspasoDeCajaFuerte(ctxEn(m), {
        movimientoId: guardado.movimientoId,
        motivo: "Error de carga",
      }),
    );
    expect([await saldoFuerte(fuerte), await efectivoEnCaja(m)]).toEqual(["499.90", "1000.10"]);
    const lista = valorDe(
      await caja.consultas.listarCajasFuertes(ctxEn(m), { sucursalId: m.sucursal }),
    );
    expect(lista.cajasFuertes).toEqual([
      {
        id: fuerte,
        sucursalId: m.sucursal,
        nombre: "Caja grande",
        saldo: { moneda: "ARS", monto: "499.90" },
        arrancada: true,
      },
    ]);
  });

  it("crear la misma caja fuerte dos veces: la segunda devuelve yaExistia y no escribe ni audita", async () => {
    const m = await mundo();
    const id = await crearFuerte(m);
    const antes = await foto(m);
    const r = await casos().crearCajaFuerte(ctxEn(m), {
      sucursalId: m.sucursal,
      nombre: "CAJA GRANDE",
    });
    expect(valorDe(r)).toEqual({ cajaFuerteId: id, yaExistia: true });
    expect(await foto(m)).toBe(antes);
  });

  it("poner el saldo inicial dos veces con la misma clave: la segunda devuelve yaExistia y no escribe ni audita", async () => {
    const m = await mundo();
    const fuerte = await crearFuerte(m);
    const entrada = {
      claveDeIdempotencia: claveNueva(),
      cajaFuerteId: fuerte,
      importe: pesos("10.00"),
      motivo: "Saldo inicial",
    };
    const primera = valorDe(await casos().arrancarCajaFuerte(ctxEn(m), entrada));
    const antes = await foto(m);
    const segunda = valorDe(await casos().arrancarCajaFuerte(ctxEn(m), entrada));
    expect(segunda).toEqual({ movimientoId: primera.movimientoId, yaExistia: true });
    expect(
      await casos().arrancarCajaFuerte(ctxEn(m), { ...entrada, importe: pesos("11.00") }),
    ).toEqual({ ok: false, error: "CLAVE_REUTILIZADA" });
    expect(await arrancar(m, fuerte, "1.00")).toEqual({
      ok: false,
      error: "CAJA_FUERTE_YA_ARRANCADA",
    });
    expect(await foto(m)).toBe(antes);
  });

  it("dos saldos iniciales a la vez con claves distintas: queda uno", async () => {
    const m = await mundo();
    const fuerte = await crearFuerte(m);
    const r = await Promise.all([arrancar(m, fuerte, "10.00"), arrancar(m, fuerte, "20.00")]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(r.find((x) => !x.ok)).toEqual({ ok: false, error: "CAJA_FUERTE_YA_ARRANCADA" });
  });

  it("traspasar dos veces con la misma clave: la segunda devuelve yaExistia y no escribe ni audita", async () => {
    const { m, fuerte } = await preparado();
    const clave = claveNueva();
    const primera = valorDe(await traspasar(m, fuerte, "A_LA_FUERTE", "100.00", clave));
    const antes = await foto(m);
    const segunda = valorDe(await traspasar(m, fuerte, "A_LA_FUERTE", "100.00", clave));
    expect(segunda).toEqual({ ...primera, yaExistia: true });
    expect(await traspasar(m, fuerte, "A_LA_FUERTE", "101.00", clave)).toEqual({
      ok: false,
      error: "CLAVE_REUTILIZADA",
    });
    expect(await foto(m)).toBe(antes);
  });

  it("el mismo traspaso enviado dos veces a la vez se asienta una sola vez", async () => {
    const { m, fuerte } = await preparado();
    const clave = claveNueva();
    const r = await Promise.all([
      traspasar(m, fuerte, "A_LA_FUERTE", "100.00", clave),
      traspasar(m, fuerte, "A_LA_FUERTE", "100.00", clave),
    ]);
    expect(r.map((x) => valorDe(x).yaExistia).sort()).toEqual([false, true]);
    expect([await saldoFuerte(fuerte), await efectivoEnCaja(m)]).toEqual(["100.00", "900.00"]);
  });

  it("dos guardados a la vez que superan el efectivo de la caja: entra uno y la caja no queda negativa", async () => {
    const { m, fuerte } = await preparado("100.00");
    const r = await Promise.all([
      traspasar(m, fuerte, "A_LA_FUERTE", "80.00"),
      traspasar(m, fuerte, "A_LA_FUERTE", "80.00"),
    ]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(r.find((x) => !x.ok)).toEqual({ ok: false, error: "CAJA_SIN_EFECTIVO_SUFICIENTE" });
    expect([await saldoFuerte(fuerte), await efectivoEnCaja(m)]).toEqual(["80.00", "20.00"]);
  });

  it("dos retiros a la vez que superan el saldo de la fuerte: sale uno y nunca queda negativa", async () => {
    const { m, fuerte } = await preparado("0.00", "100.00");
    const r = await Promise.all([
      traspasar(m, fuerte, "A_LA_CAJA", "80.00"),
      traspasar(m, fuerte, "A_LA_CAJA", "80.00"),
    ]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(r.find((x) => !x.ok)).toEqual({
      ok: false,
      error: "CAJA_FUERTE_SIN_SALDO_SUFICIENTE",
    });
    expect([await saldoFuerte(fuerte), await efectivoEnCaja(m)]).toEqual(["20.00", "80.00"]);
  });

  it("sin saldo inicial no hay traspaso ni conteo", async () => {
    const m = await mundo();
    await abrir(m);
    const fuerte = await crearFuerte(m);
    const antes = await foto(m);
    const sin = { ok: false, error: "CAJA_FUERTE_SIN_SALDO_INICIAL" };
    expect(await traspasar(m, fuerte, "A_LA_FUERTE", "1.00")).toEqual(sin);
    expect(await contar(m, fuerte, "0.00", "0.00", null)).toEqual(sin);
    expect(await foto(m)).toBe(antes);
  });

  it("anular el mismo traspaso dos veces: la segunda devuelve yaExistia y no escribe ni audita", async () => {
    const { m, fuerte } = await preparado();
    const t = valorDe(await traspasar(m, fuerte, "A_LA_FUERTE", "100.00"));
    const anular = () =>
      casos().anularTraspasoDeCajaFuerte(ctxEn(m), {
        movimientoId: t.movimientoId,
        motivo: "Error",
      });
    const r = await Promise.all([anular(), anular()]);
    expect(r.map((x) => valorDe(x).yaExistia).sort()).toEqual([false, true]);
    const antes = await foto(m);
    expect(valorDe(await anular()).yaExistia).toBe(true);
    expect(await foto(m)).toBe(antes);
    expect([await saldoFuerte(fuerte), await efectivoEnCaja(m)]).toEqual(["0.00", "1000.00"]);
  });

  it("no se anula dejando la fuerte en negativo, ni un saldo inicial, ni desde la pantalla de movimientos de caja", async () => {
    const { m, fuerte } = await preparado("1000.00", "0.00");
    const t = valorDe(await traspasar(m, fuerte, "A_LA_FUERTE", "100.00"));
    const vuelta = valorDe(await traspasar(m, fuerte, "A_LA_CAJA", "60.00"));
    const antes = await foto(m);
    expect(
      await casos().anularTraspasoDeCajaFuerte(ctxEn(m), {
        movimientoId: t.movimientoId,
        motivo: "Error",
      }),
    ).toEqual({ ok: false, error: "CAJA_FUERTE_SIN_SALDO_SUFICIENTE" });
    // La pata de caja no se puede anular sola: rompería el par (nació en la caja fuerte).
    expect(
      await casos().anularMovimientoDeCaja(ctxEn(m), {
        claveDeIdempotencia: claveNueva(),
        movimientoId: t.movimientoDeCajaId,
        motivo: "Error",
      }),
    ).toMatchObject({
      ok: false,
      error: { codigo: "MOVIMIENTO_CON_ORIGEN", origenTipo: "CAJA_FUERTE" },
    });
    // Tampoco la pata que ENTRÓ a la caja.
    expect(
      await casos().anularMovimientoDeCaja(ctxEn(m), {
        claveDeIdempotencia: claveNueva(),
        movimientoId: vuelta.movimientoDeCajaId,
        motivo: "Error",
      }),
    ).toMatchObject({
      ok: false,
      error: { codigo: "MOVIMIENTO_CON_ORIGEN", origenTipo: "CAJA_FUERTE" },
    });
    const [inicial] = await filas<{ id: string }>(
      "select id from movimiento_de_caja_fuerte where caja_fuerte_id = $1 and clase = 'SALDO_INICIAL'",
      [fuerte],
    );
    expect(
      await casos().anularTraspasoDeCajaFuerte(ctxEn(m), {
        movimientoId: inicial?.id as string,
        motivo: "Error",
      }),
    ).toEqual({ ok: false, error: "MOVIMIENTO_NO_ANULABLE" });
    expect(await foto(m)).toBe(antes);
  });

  it("contar dos veces con la misma clave: la segunda devuelve yaExistia y no escribe ni audita", async () => {
    const { m, fuerte } = await preparado("0.00", "100.00");
    const clave = claveNueva();
    const primera = valorDe(
      await contar(m, fuerte, "99.50", "100.00", "Faltan 50 centavos", clave),
    );
    expect(primera.diferencia).toBe("-0.50");
    const antes = await foto(m);
    const segunda = valorDe(
      await contar(m, fuerte, "99.50", "100.00", "Faltan 50 centavos", clave),
    );
    expect(segunda).toEqual({ ...primera, yaExistia: true });
    expect(await foto(m)).toBe(antes);
    expect(await saldoFuerte(fuerte)).toBe("99.50");
  });

  it("un conteo que coincide también queda asentado; uno sobre un saldo viejo no escribe nada", async () => {
    const { m, fuerte } = await preparado("0.00", "100.00");
    expect(valorDe(await contar(m, fuerte, "100.00", "100.00", null)).diferencia).toBe("0.00");
    const [asentado] = await filas(
      "select motivo, contado::text as contado, importe::text as importe from movimiento_de_caja_fuerte where caja_fuerte_id = $1 and clase = 'CONTEO'",
      [fuerte],
    );
    expect(asentado).toEqual({ motivo: null, contado: "100.00", importe: "0.00" });
    const antes = await foto(m);
    expect(await contar(m, fuerte, "90.00", "80.00")).toEqual({
      ok: false,
      error: "CAJA_FUERTE_SALDO_CAMBIO",
    });
    expect(await foto(m)).toBe(antes);
  });

  it("un traspaso y un conteo a la vez: el saldo final es coherente con lo que se asentó", async () => {
    const { m, fuerte } = await preparado("100.00", "100.00");
    const [t, c] = await Promise.all([
      traspasar(m, fuerte, "A_LA_FUERTE", "50.00"),
      contar(m, fuerte, "90.00", "100.00"),
    ]);
    expect(t.ok).toBe(true);
    // O el conteo entró antes del traspaso (90 + 50) o el traspaso se adelantó y el conteo pide volver a contar (150).
    if (c.ok) expect(await saldoFuerte(fuerte)).toBe("140.00");
    else {
      expect(c.error).toBe("CAJA_FUERTE_SALDO_CAMBIO");
      expect(await saldoFuerte(fuerte)).toBe("150.00");
    }
  });

  it("con la caja en cierre no se traspasa ni se anula, y una repetición devuelve lo hecho", async () => {
    const m = await mundo();
    const sesionId = await abrir(m);
    const fuerte = await crearFuerte(m);
    valorDe(await arrancar(m, fuerte));
    const clave = claveNueva();
    const t = valorDe(await traspasar(m, fuerte, "A_LA_FUERTE", "100.00", clave));
    valorDe(await casos().iniciarCierre(ctxEn(m, 6), { sesionId }));
    const antes = await foto(m);
    const nuevo = await traspasar(m, fuerte, "A_LA_FUERTE", "1.00");
    expect(nuevo).toMatchObject({ ok: false, error: { codigo: "CAJA_EN_CIERRE" } });
    const anulacion = await casos().anularTraspasoDeCajaFuerte(ctxEn(m, 7), {
      movimientoId: t.movimientoId,
      motivo: "Error",
    });
    expect(anulacion).toEqual({ ok: false, error: "SESION_EN_CIERRE" });
    expect(valorDe(await traspasar(m, fuerte, "A_LA_FUERTE", "100.00", clave)).yaExistia).toBe(
      true,
    );
    expect(await foto(m)).toBe(antes);
  });

  it("iniciar el cierre y guardar a la vez: nunca queda un traspaso fuera del esperado", async () => {
    const m = await mundo();
    const sesionId = await abrir(m);
    const fuerte = await crearFuerte(m);
    valorDe(await arrancar(m, fuerte));
    const [cierre, t] = await Promise.all([
      casos().iniciarCierre(ctxEn(m, 6), { sesionId }),
      traspasar(m, fuerte, "A_LA_FUERTE", "100.00"),
    ]);
    expect(cierre.ok).toBe(true);
    if (!t.ok) expect(t.error).toMatchObject({ codigo: "CAJA_EN_CIERRE" });
    expect(await efectivoEnCaja(m)).toBe(t.ok ? "900.00" : "1000.00");
    expect(await saldoFuerte(fuerte)).toBe(t.ok ? "100.00" : "0.00");
  });

  it.each(["EN_EL_LIBRO", "EN_LA_AUDITORIA"] as const)(
    "una falla %s no deja ni la pata de caja ni la fila de la fuerte",
    async (donde) => {
      const { m, fuerte } = await preparado();
      const antes = await foto(m);
      falla = donde;
      try {
        const r = await traspasar(m, fuerte, "A_LA_FUERTE", "100.00").catch((e: unknown) => e);
        expect(r).not.toMatchObject({ ok: true });
      } finally {
        falla = "NINGUNA";
      }
      expect(await foto(m)).toBe(antes);
    },
  );

  it("historial: del más nuevo al más viejo, el saldo corrido cierra con el de la tarjeta, «anular» solo lo anulable y el conteo sin diferencia no figura", async () => {
    const { m, fuerte } = await preparado("1000.00", "500.00");
    const mover = (sentido: "A_LA_FUERTE" | "A_LA_CAJA", monto: string, minuto: number) =>
      casos().traspasarCajaFuerte(ctxEn(m, minuto), entradaDeTraspaso(m, fuerte, sentido, monto));
    const anulado = valorDe(await mover("A_LA_FUERTE", "300.00", 6));
    valorDe(await mover("A_LA_CAJA", "100.00", 7));
    valorDe(
      await casos().anularTraspasoDeCajaFuerte(ctxEn(m, 8), {
        movimientoId: anulado.movimientoId,
        motivo: "Error",
      }),
    );
    const conteo = (contado: string, saldo: string, minuto: number) =>
      casos().contarCajaFuerte(ctxEn(m, minuto), {
        claveDeIdempotencia: claveNueva(),
        cajaFuerteId: fuerte,
        contado: pesos(contado),
        saldoVisto: pesos(saldo),
        motivo: "Conteo",
      });
    valorDe(await conteo("390.00", "400.00", 9));
    valorDe(await conteo("390.00", "390.00", 10));

    const historial = valorDe(
      await caja.consultas.historialDeCajaFuerte(ctxEn(m, 11), { cajaFuerteId: fuerte }),
    );
    expect(
      historial.filas.map((f) => [f.clase, f.importe.monto, f.saldo.monto, f.anulado, f.anulable]),
    ).toEqual([
      ["CONTEO", "-10.00", "390.00", false, false],
      ["ANULACION", "-300.00", "400.00", false, false],
      ["HACIA_LA_CAJA", "-100.00", "700.00", false, true],
      ["DESDE_LA_CAJA", "300.00", "800.00", true, false],
      ["SALDO_INICIAL", "500.00", "500.00", false, false],
    ]);
    expect(historial.siguiente).toBeNull();
    expect(historial.filas[0]?.saldo.monto).toBe(await saldoFuerte(fuerte));
    const cursor = historial.filas[2] as { registradoEn: string; id: string };
    const despues = valorDe(
      await caja.consultas.historialDeCajaFuerte(ctxEn(m, 11), {
        cajaFuerteId: fuerte,
        antesDe: { registradoEn: cursor.registradoEn, id: cursor.id },
      }),
    );
    // El saldo corrido no cambia al pedir desde más atrás.
    expect(despues.filas.map((f) => f.saldo.monto)).toEqual(["800.00", "500.00"]);
  });

  it("historial: no mezcla fuertes ni empresas; otra empresa no la ve y el operador no tiene permiso; con la caja en cierre nada es anulable", async () => {
    const { m, fuerte } = await preparado("1000.00", "100.00");
    const otraFuerte = await crearFuerte(m, "Segunda");
    valorDe(await arrancar(m, otraFuerte, "77.00"));
    valorDe(await traspasar(m, fuerte, "A_LA_FUERTE", "1.00"));
    const ver = (ctx: ReturnType<typeof ctxEn>, cajaFuerteId: string) =>
      caja.consultas.historialDeCajaFuerte(ctx, { cajaFuerteId });
    const deLaSegunda = valorDe(await ver(ctxEn(m), otraFuerte));
    expect(deLaSegunda.filas.map((f) => f.importe.monto)).toEqual(["77.00"]);
    const otro = await mundo();
    expect(await ver(ctxEn(otro), fuerte)).toEqual({
      ok: false,
      error: "CAJA_FUERTE_NO_ENCONTRADA",
    });
    const movimiento = valorDe(await ver(ctxEn(m), fuerte)).filas.find((f) => f.anulable);
    expect(
      await casos().anularTraspasoDeCajaFuerte(ctxEn(otro), {
        movimientoId: movimiento?.id as string,
        motivo: "Ajena",
      }),
    ).toMatchObject({ ok: false });
    const operador = await sumarPersona(dueno, m, "OPERADOR", true);
    expect(await ver(conAhora(operador(), en(5)), fuerte)).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    const sesion = (
      await filas<{ id: string }>("select id from sesion_caja where empresa_id = $1", [m.empresa])
    )[0]?.id as string;
    valorDe(await casos().iniciarCierre(ctxEn(m, 20), { sesionId: sesion }));
    expect(valorDe(await ver(ctxEn(m), fuerte)).filas.some((f) => f.anulable)).toBe(false);
  });

  it("historial paginado: con movimientos dentro del mismo milisegundo no saltea ni repite ninguno entre páginas", async () => {
    const { m, fuerte } = await preparado("1000.00", "0.00");
    // 120 movimientos separados por un microsegundo: todos caen en el mismo milisegundo y el corte de página cae en el medio. Los escribe el dueño, sin disparadores (la app sella en milisegundos).
    await dueno.query("set session_replication_role = replica");
    try {
      await dueno.query(
        `insert into movimiento_de_caja_fuerte (empresa_id, sucursal_id, caja_fuerte_id, clase, importe, contado, motivo, clave, huella, registrado_por, registrado_en, fecha_negocio)
         select $1, $2, $3, 'CONTEO', 1, n, 'Prueba', 'clave-de-paginado-' || n, repeat('a', 64), $4, timestamptz '2027-01-05 13:00:00+00' + n * interval '1 microsecond', date '2027-01-05'
           from generate_series(1, 120) as n`,
        [m.empresa, m.sucursal, fuerte, m.persona],
      );
    } finally {
      await dueno.query("set session_replication_role = origin");
    }
    const pagina = async (antesDe: Readonly<{ registradoEn: string; id: string }> | null) =>
      valorDe(
        await caja.consultas.historialDeCajaFuerte(ctxEn(m), { cajaFuerteId: fuerte, antesDe }),
      );
    const primera = await pagina(null);
    const segunda = await pagina(primera.siguiente);
    const vistas = [...primera.filas, ...segunda.filas];
    expect(primera.filas).toHaveLength(100);
    // 120 ajustes más el saldo inicial, cada uno una sola vez.
    expect(new Set(vistas.map((f) => f.id)).size).toBe(121);
    expect(vistas).toHaveLength(121);
    expect(segunda.siguiente).toBeNull();
  });

  it("historial: un cursor inventado se rechaza sin llegar a la base", async () => {
    const { m, fuerte } = await preparado("1000.00", "0.00");
    for (const registradoEn of ["ayer", "2027-02-30T10:00:00.000Z", "2027-01-05 13:00:00+00"]) {
      expect(
        await caja.consultas.historialDeCajaFuerte(ctxEn(m), {
          cajaFuerteId: fuerte,
          antesDe: { registradoEn, id: fuerte },
        }),
      ).toEqual({ ok: false, error: "CURSOR_INVALIDO" });
    }
  });

  it("anular dos veces a la vez el mismo traspaso deja un solo registro", async () => {
    const { m, fuerte } = await preparado("1000.00", "100.00");
    const guardado = valorDe(await traspasar(m, fuerte, "A_LA_FUERTE", "50.00"));
    const anular = () =>
      casos().anularTraspasoDeCajaFuerte(ctxEn(m), {
        movimientoId: guardado.movimientoId,
        motivo: "Error",
      });
    const [a, b] = await Promise.all([anular(), anular()]);
    expect([a.ok, b.ok]).toEqual([true, true]);
    expect([await saldoFuerte(fuerte), await efectivoEnCaja(m)]).toEqual(["100.00", "1000.00"]);
    expect(
      await filas(
        "select 1 from movimiento_de_caja_fuerte where caja_fuerte_id = $1 and clase = 'ANULACION'",
        [fuerte],
      ),
    ).toHaveLength(1);
  });

  it("permisos: el operador no puede nada; la fuerte y la caja de otra sucursal se rechazan", async () => {
    const { m, fuerte } = await preparado("100.00", "100.00");
    const operador = await sumarPersona(dueno, m, "OPERADOR", true);
    const otra = await otraSucursalDeCaja(dueno, m.empresa, "Centro");
    const fuerteDeOtra = await crearFuerte(m, "Otra fuerte", otra);
    valorDe(await arrancar(m, fuerteDeOtra, "100.00"));
    const antes = await foto(m);
    const ctxOperador = () => conAhora(operador(), en(5));
    const sinPermiso = { ok: false, error: "SIN_PERMISO" };
    expect(
      await casos().traspasarCajaFuerte(
        ctxOperador(),
        entradaDeTraspaso(m, fuerte, "A_LA_FUERTE", "1.00"),
      ),
    ).toEqual(sinPermiso);
    expect(
      await caja.consultas.listarCajasFuertes(ctxOperador(), { sucursalId: m.sucursal }),
    ).toEqual(sinPermiso);
    // La caja es de la sucursal principal y la fuerte de otra: no se cruzan.
    expect(await traspasar(m, fuerteDeOtra, "A_LA_FUERTE", "1.00")).toEqual({
      ok: false,
      error: "CAJA_DE_OTRA_SUCURSAL",
    });
    expect(await traspasar(m, fuerteDeOtra, "A_LA_CAJA", "1.00")).toEqual({
      ok: false,
      error: "CAJA_DE_OTRA_SUCURSAL",
    });
    expect(await foto(m)).toBe(antes);
  });

  it("aislamiento: otra empresa no ve ni mueve la fuerte", async () => {
    const { m, fuerte } = await preparado("100.00", "100.00");
    const otro = await mundo();
    await abrir(otro);
    const antes = await foto(m);
    const noExiste = { ok: false, error: "CAJA_FUERTE_NO_ENCONTRADA" };
    expect(await traspasar(otro, fuerte, "A_LA_CAJA", "1.00")).toEqual(noExiste);
    expect(await contar(otro, fuerte, "0.00", "100.00")).toEqual(noExiste);
    const lista = valorDe(
      await caja.consultas.listarCajasFuertes(ctxEn(otro), { sucursalId: otro.sucursal }),
    );
    expect(lista.cajasFuertes).toEqual([]);
    expect(await foto(m)).toBe(antes);
  });

  it("la base no deja corregir ni borrar, ni una pata sin su fila, ni un saldo negativo", async () => {
    const { m, fuerte } = await preparado("100.00", "100.00");
    valorDe(await traspasar(m, fuerte, "A_LA_FUERTE", "10.00"));
    for (const sentencia of [
      "update movimiento_de_caja_fuerte set importe = 0 where caja_fuerte_id = $1",
      "delete from movimiento_de_caja_fuerte where caja_fuerte_id = $1",
      "delete from caja_fuerte where id = $1",
    ]) {
      await expect(dueno.query(sentencia, [fuerte])).rejects.toThrow();
    }
    await expect(
      dueno.query(
        `insert into movimiento_de_caja_fuerte (empresa_id, sucursal_id, caja_fuerte_id, clase, importe, contado, motivo, clave, huella, registrado_por, registrado_en)
         values ($1, $2, $3, 'CONTEO', -110.01, 0, 'x', $4, $5, $6, now())`,
        [m.empresa, m.sucursal, fuerte, claveNueva(), "a".repeat(64), m.persona],
      ),
    ).rejects.toMatchObject({ constraint: "movimiento_de_caja_fuerte_saldo_insuficiente" });
    // Sin motivo solo entra un conteo que coincide: con diferencia la base lo rechaza.
    await expect(
      dueno.query(
        `insert into movimiento_de_caja_fuerte (empresa_id, sucursal_id, caja_fuerte_id, clase, importe, contado, clave, huella, registrado_por, registrado_en)
         values ($1, $2, $3, 'CONTEO', -1, 109, $4, $5, $6, now())`,
        [m.empresa, m.sucursal, fuerte, claveNueva(), "a".repeat(64), m.persona],
      ),
    ).rejects.toMatchObject({ constraint: "movimiento_de_caja_fuerte_motivo_ck" });
  });

  it("una pata de caja sin su fila en la fuerte no confirma: la frena la base", async () => {
    const { m, fuerte } = await preparado();
    const antes = await foto(m);
    falla = "SIN_LIBRO";
    try {
      // Con la auditoría de la fuerte apuntando a una fila que no existe, lo único que impide la pata suelta es el disparador diferido.
      expect(await traspasar(m, fuerte, "A_LA_FUERTE", "100.00")).toMatchObject({
        ok: false,
        error: { restriccion: "movimiento_caja_par_de_caja_fuerte" },
      });
    } finally {
      falla = "NINGUNA";
    }
    expect(await foto(m)).toBe(antes);
  });

  it("la base no deja asentar un movimiento de la fuerte a nombre de otra persona", async () => {
    const { m, fuerte } = await preparado("100.00", "100.00");
    const otro = await sumarPersona(dueno, m, "ADMINISTRADOR");
    const alta = (registradoPor: ReturnType<typeof otro>["personaId"]) =>
      entorno.ejecutar({ contexto: ctxEn(m) }, async (tx) => ({
        ok: true as const,
        valor: await tx.cajasFuertes.insertar({
          empresa: m.empresa,
          sucursalId: m.sucursal,
          cajaFuerteId: fuerte,
          clase: "CONTEO",
          importe: importeDesdeTexto(ARS, "0.00"),
          contado: importeDesdeTexto(ARS, "100.00"),
          motivo: null,
          sesionId: null,
          movimientoCajaId: null,
          anulaA: null,
          clave: claveNueva(),
          huella: "a".repeat(64),
          registradoPor: registradoPor as NonNullable<typeof registradoPor>,
          registradoEn: en(5),
        }),
      }));
    const antes = await foto(m);
    const ajeno = await alta(otro().personaId).then(
      (r) => r,
      (e: unknown) => e,
    );
    expect(ajeno).not.toMatchObject({ ok: true });
    expect(await foto(m)).toBe(antes);
    // Control: con la persona que actúa, el mismo alta entra.
    expect(await alta(m.persona)).toMatchObject({ ok: true });
  });

  it("la reversión frena si hay movimientos; sin movimientos revierte, borra su registro y se puede volver a aplicar", async () => {
    if (base === null) return;
    const reversion = readFileSync("migraciones/reversiones/0215_revertir_caja_fuerte.sql", "utf8");
    await preparado();
    await expect(dueno.query(reversion)).rejects.toMatchObject({ code: "55000" });
    const limpia = await crearBaseAparte(base);
    const cliente = new pg.Client({ connectionString: limpia.base.dueno });
    await cliente.connect();
    try {
      await cliente.query(reversion);
      const quedan = await cliente.query(
        "select to_regclass('public.caja_fuerte') as t, to_regclass('public.movimiento_de_caja_fuerte') as m",
      );
      expect(quedan.rows).toEqual([{ t: null, m: null }]);
      await expect(cliente.query(reversion)).rejects.toMatchObject({ code: "55000" });
      await cliente.query(readFileSync("migraciones/0215_caja_fuerte.sql", "utf8"));
    } finally {
      await cliente.end();
      await limpia.destruir();
    }
  });
});
