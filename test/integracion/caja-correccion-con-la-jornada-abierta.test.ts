import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  armarCierreConCaja,
  conteoDe,
  jornadaConCobros,
  ticketsFalsos,
  type CobroDePrueba,
} from "./caja-cierre-del-dia-apoyo";
import { REGLAS_DE_CAJA, armarCaja, crearEntornoDeCaja } from "./caja-configuracion-apoyo";
import { crearMundoDeCobro, type MundoDeCobro } from "./caja-cobrar-apoyo";
import { claveNueva } from "./caja-operacion-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { conAppDe } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";

/**
 * 0267: corregir el medio de un cobro con la jornada abierta. Previene: un faltante que no existe (lo esperado siguiendo el medio viejo), una corrección que cambia lo esperado mientras se
 * cuenta, un arqueo que no cuadra con la base, una caja cerrada que cambia, y que otra empresa vea la vista nueva.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const REVERSION = "reversiones/0267_revertir_corregir_medio_con_la_jornada_abierta.sql";

describe.skipIf(base === null)("corregir el medio con la jornada abierta", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeCaja>;
  let dueno: pg.Client;
  let caja: ReturnType<typeof armarCaja>;
  const tickets = ticketsFalsos();

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeCaja(propia.base, 8);
    caja = armarCaja(entorno, REGLAS_DE_CAJA, tickets);
    armarCierreConCaja(entorno, tickets);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  /** Fondo de $1.000 y una venta de $2.500 en efectivo, con la caja todavía abierta. */
  const escena = async () => {
    const m: MundoDeCobro = await crearMundoDeCobro(entornoBase, dueno, caja);
    const cobros: CobroDePrueba[] = [{ medio: "EFECTIVO", importe: "2500.00" }];
    const j = await jornadaConCobros(entorno, caja, m, cobros, { sinCerrar: true, tickets });
    const cobroId = j.cobroIds[0] as string;
    const corregir = (minutos = 12, clave = claveNueva()) =>
      caja.casos.corregirMedioDeCobro(j.ctx(minutos), {
        claveDeIdempotencia: clave,
        cobroId,
        medioDestinoId: m.medios.TRANSFERENCIA,
        cuentaDestinoId: m.cuentas.banco,
        motivo: "Era transferencia",
      });
    /** `transferencia: null`: la caja no tiene nada por transferencia (una línea de más es un arqueo que no cuadra). */
    const cerrar = (efectivo: string, transferencia: string | null, minutos = 30) =>
      caja.casos.cerrarSesion(j.ctx(minutos), {
        sesionId: j.sesionId,
        conteo: conteoDe(efectivo),
        otros:
          transferencia === null
            ? []
            : [
                {
                  medioDePagoId: m.medios.TRANSFERENCIA,
                  cuentaDeCobroId: m.cuentas.banco,
                  contado: { moneda: "ARS", monto: transferencia },
                },
              ],
        conformeGeneral: false,
        observacion: null,
      });
    /** Lo esperado por (tipo de medio), como lo lee la aplicación y la base. */
    const esperado = async () =>
      (
        await dueno.query<{ tipo: string; total: string }>(
          `select md.tipo, sum(i.importe)::numeric(18,2)::text as total from importe_de_sesion_por_medio i
             join medio_de_pago md on md.id = i.medio_de_pago_id where i.sesion_id = $1 group by md.tipo order by md.tipo`,
          [j.sesionId],
        )
      ).rows;
    const arqueo = async () =>
      (
        await dueno.query<{ tipo: string; esperado: string; contado: string }>(
          `select md.tipo, a.esperado::text, a.contado::text from arqueo_caja a join medio_de_pago md on md.id = a.medio_de_pago_id
            where a.sesion_id = $1 order by md.tipo`,
          [j.sesionId],
        )
      ).rows;
    return { m, j, cobroId, corregir, cerrar, esperado, arqueo };
  };

  const DESPUES_DE_CORREGIR = [
    { tipo: "EFECTIVO", total: "1000.00" },
    { tipo: "TRANSFERENCIA", total: "2500.00" },
  ];

  const resumen = async (x: Awaited<ReturnType<typeof escena>>) => {
    const r = await caja.consultas.resumenDeSesion(x.j.ctx(50), { sesionId: x.j.sesionId });
    if (!r.ok) throw new Error(`no hay resumen: ${JSON.stringify(r.error)}`);
    return r.valor.lineas.map((l) => [l.medioTipo, l.esperado?.monto]).sort();
  };

  it("con correcciones hechas antes (en auditoría, caja cerrada), aplicar la 0267 no cambia ningún arqueo ni lo que muestra", async () => {
    // Va primero: la reversión exige una base sin correcciones en cajas abiertas, que las demás pruebas dejan.
    const x = await escena();
    expect((await x.cerrar("3500.00", null)).ok).toBe(true);
    expect((await x.corregir(40)).ok).toBe(true);
    const antes = { arqueo: await x.arqueo(), resumen: await resumen(x) };
    const leer = (archivo: string) => readFile(join(CARPETA_DE_MIGRACIONES, archivo), "utf8");
    // Se baja y se vuelve a aplicar sobre esos datos: la reversión deja porque ningún arqueo las contó.
    await dueno.query(await leer(REVERSION));
    await dueno.query("begin");
    await dueno.query(await leer("0267_corregir_medio_con_la_jornada_abierta.sql"));
    await dueno.query("commit");
    expect({ arqueo: await x.arqueo(), resumen: await resumen(x) }).toEqual(antes);
  });

  it("con la caja abierta, lo esperado sigue al medio corregido y el arqueo cierra sin diferencia; repetir la clave no lo mueve dos veces", async () => {
    const x = await escena();
    const clave = claveNueva();
    const [a, b] = await Promise.all([x.corregir(12, clave), x.corregir(12, clave)]);
    expect([a.ok, b.ok]).toEqual([true, true]);
    expect((await x.corregir(13, clave)).ok).toBe(true);
    expect(await x.esperado()).toEqual(DESPUES_DE_CORREGIR);
    const preparado = await caja.consultas.prepararCierre(x.j.ctx(20), { sesionId: x.j.sesionId });
    expect(preparado.ok).toBe(true);
    expect((await x.cerrar("1000.00", "2500.00")).ok).toBe(true);
    expect(await x.arqueo()).toEqual([
      { tipo: "EFECTIVO", esperado: "1000.00", contado: "1000.00" },
      { tipo: "TRANSFERENCIA", esperado: "2500.00", contado: "2500.00" },
    ]);
  });

  it("con la caja contándose se rechaza sin escribir; al cancelar el cierre se puede", async () => {
    const x = await escena();
    expect((await caja.casos.iniciarCierre(x.j.ctx(11), { sesionId: x.j.sesionId })).ok).toBe(true);
    const rechazada = await x.corregir();
    expect(rechazada).toEqual({ ok: false, error: "CAJA_DEL_COBRO_EN_CIERRE" });
    expect(
      (await dueno.query("select 1 from correccion_de_medio where cobro_id = $1", [x.cobroId]))
        .rowCount,
    ).toBe(0);
    expect((await caja.casos.cancelarCierre(x.j.ctx(13), { sesionId: x.j.sesionId })).ok).toBe(
      true,
    );
    expect((await x.corregir(14)).ok).toBe(true);
  });

  it("corregir y cerrar la caja a la vez: o la corrección entra en el arqueo, o el cierre ve que no cuadra lo contado; nunca un arqueo que no la cuente", async () => {
    for (let ronda = 0; ronda < 4; ronda += 1) {
      const x = await escena();
      const [corregida, cerrada] = await Promise.all([x.corregir(), x.cerrar("3500.00", null)]);
      const filas = await x.arqueo();
      if (cerrada.ok) {
        // El arqueo quedó igual que lo esperado de la base en ese momento (lo verifica además el disparador diferido).
        const efectivo = filas.find((f) => f.tipo === "EFECTIVO")?.esperado;
        expect(efectivo).toBe(corregida.ok && filas.length === 2 ? "1000.00" : "3500.00");
      } else {
        expect(filas).toEqual([]);
      }
    }
  });

  it("después de cerrada la caja y con la jornada abierta, se corrige y el arqueo no cambia", async () => {
    const x = await escena();
    expect((await x.cerrar("3500.00", null)).ok).toBe(true);
    const antes = await x.arqueo();
    expect((await x.corregir(40)).ok).toBe(true);
    expect(await x.arqueo()).toEqual(antes);
  });

  it("una caja ya cerrada no cambia lo que muestra: corregir después no toca el resumen ni lo preparado", async () => {
    const x = await escena();
    expect((await x.cerrar("3500.00", null)).ok).toBe(true);
    const antes = await resumen(x);
    expect(antes).toEqual([["EFECTIVO", "3500.00"]]);
    expect((await x.corregir(40)).ok).toBe(true);
    expect(await resumen(x)).toEqual(antes);
  });

  it("cadena de correcciones: lo esperado sigue siempre a la última, y volver al medio original deja todo como al principio", async () => {
    const x = await escena();
    const corregirA = (medio: "TARJETA_DEBITO" | "EFECTIVO", minutos: number) =>
      caja.casos.corregirMedioDeCobro(x.j.ctx(minutos), {
        claveDeIdempotencia: claveNueva(),
        cobroId: x.cobroId,
        medioDestinoId: x.m.medios[medio],
        cuentaDestinoId: medio === "EFECTIVO" ? null : x.m.cuentas.terminal,
        motivo: "Otra vez",
      });
    expect((await x.corregir(12)).ok).toBe(true);
    expect((await corregirA("TARJETA_DEBITO", 13)).ok).toBe(true);
    expect(await x.esperado()).toEqual([
      { tipo: "EFECTIVO", total: "1000.00" },
      { tipo: "TARJETA_DEBITO", total: "2500.00" },
      { tipo: "TRANSFERENCIA", total: "0.00" },
    ]);
    expect((await corregirA("EFECTIVO", 14)).ok).toBe(true);
    expect((await x.esperado()).map((f) => [f.tipo, f.total])).toEqual([
      ["EFECTIVO", "3500.00"],
      ["TARJETA_DEBITO", "0.00"],
      ["TRANSFERENCIA", "0.00"],
    ]);
  });

  it("sacar el efectivo de la caja por debajo de cero no se traba: queda la excepción «efectivo negativo» para revisar, una sola vez", async () => {
    const x = await escena();
    const egreso = await caja.casos.registrarMovimientoManual(x.j.ctx(11), {
      claveDeIdempotencia: claveNueva(),
      sesionId: x.j.sesionId,
      sentido: "EGRESO",
      importe: { moneda: "ARS", monto: "3000.00" },
      motivo: "Retiro",
    });
    expect(egreso.ok).toBe(true);
    const excepciones = async () =>
      (
        await dueno.query<{ control: string; aceptado: string }>(
          `select despues->>'control' as control, despues->>'avisoAceptado' as aceptado from auditoria_empresa
            where empresa_id = $1 and accion = 'CONTROL_EXCEPCION' and entidad = 'correccion_de_medio'`,
          [x.m.empresa],
        )
      ).rows;
    const clave = claveNueva();
    expect((await x.corregir(12, clave)).ok).toBe(true);
    expect((await x.corregir(13, clave)).ok).toBe(true);
    expect(await excepciones()).toEqual([{ control: "caja.efectivo_negativo", aceptado: "false" }]);
  });

  /** Un ingreso de $600 con tarjeta de crédito, que se puede anular desde la caja. */
  const conIngreso = async () => {
    const x = await escena();
    const ingreso = await caja.casos.registrarIngresoDeDinero(x.j.ctx(10), {
      claveDeIdempotencia: claveNueva(),
      cajaId: x.m.cajaId,
      tercero: { nombre: "Persona de ejemplo" },
      cobros: [
        {
          medioDePagoId: x.m.medios.TARJETA_CREDITO,
          cuentaDeCobroId: x.m.cuentas.terminal,
          importe: { moneda: "ARS", monto: "600.00" },
        },
      ],
    });
    if (!ingreso.ok) throw new Error(`no ingresó: ${JSON.stringify(ingreso.error)}`);
    const cobroId = (
      await dueno.query<{ movimiento_id: string }>(
        "select movimiento_id from cobro where origen_id = $1",
        [ingreso.valor.movimientoDeDineroId],
      )
    ).rows[0]?.movimiento_id as string;
    const corregir = () =>
      caja.casos.corregirMedioDeCobro(x.j.ctx(12), {
        claveDeIdempotencia: claveNueva(),
        cobroId,
        medioDestinoId: x.m.medios.TARJETA_DEBITO,
        cuentaDestinoId: x.m.cuentas.terminal,
        motivo: "Era débito",
      });
    const anular = () =>
      caja.casos.anularIngresoDeDinero(x.j.ctx(14), {
        claveDeIdempotencia: claveNueva(),
        movimientoDeDineroId: ingreso.valor.movimientoDeDineroId,
        motivo: "Error de carga",
      });
    const deTarjetas = async () =>
      (await x.esperado()).filter((f) => f.tipo.startsWith("TARJETA")).map((f) => f.total);
    return { ...x, corregir, anular, deTarjetas };
  };

  it("anular un cobro ya corregido revierte también el traslado, y el arqueo cierra sin él", async () => {
    const x = await conIngreso();
    expect((await x.corregir()).ok).toBe(true);
    expect(await x.deTarjetas()).toEqual(["0.00", "600.00"]);
    expect((await x.anular()).ok).toBe(true);
    expect(await x.deTarjetas()).toEqual(["0.00"]);
  });

  it("corregir y anular a la vez: en cualquier orden no queda plata en ninguna tarjeta", async () => {
    for (let ronda = 0; ronda < 4; ronda += 1) {
      const x = await conIngreso();
      const [, anulada] = await Promise.all([x.corregir(), x.anular()]);
      expect(anulada.ok).toBe(true);
      expect((await x.deTarjetas()).every((t) => t === "0.00")).toBe(true);
    }
  });

  it("dos personas viendo el mismo medio corrigen a la vez: una sola entra y la otra recibe que cambió; la lista de movimientos nombra el medio corregido", async () => {
    const x = await escena();
    const visto = { medioDePagoId: x.m.medios.EFECTIVO, cuentaDeCobroId: null };
    const pedir = (medio: "TARJETA_DEBITO" | "TARJETA_CREDITO") =>
      caja.casos.corregirMedioDeCobro(x.j.ctx(12), {
        claveDeIdempotencia: claveNueva(),
        cobroId: x.cobroId,
        medioDestinoId: x.m.medios[medio],
        cuentaDestinoId: x.m.cuentas.terminal,
        medioVisto: visto,
        motivo: "Era tarjeta",
      });
    const salidas = await Promise.all([pedir("TARJETA_DEBITO"), pedir("TARJETA_CREDITO")]);
    expect(salidas.filter((r) => r.ok)).toHaveLength(1);
    expect(salidas.find((r) => !r.ok)).toMatchObject({
      error: { codigo: "MEDIO_DEL_COBRO_CAMBIO" },
    });
    expect((await x.corregir(13)).ok).toBe(true);
    const lista = await caja.consultas.movimientosDeSesion(x.j.ctx(14), {
      sesionId: x.j.sesionId,
    });
    if (!lista.ok) throw new Error(`no hay lista: ${JSON.stringify(lista.error)}`);
    expect(
      lista.valor.movimientos.filter((m) => m.clase === "COBRO").map((m) => m.medioTipo),
    ).toEqual(["TRANSFERENCIA"]);
  });

  it("la vista respeta el aislamiento: otra empresa no ve ninguna fila de esta", async () => {
    const x = await escena();
    const otra = await escena();
    const ver = (m: MundoDeCobro) =>
      conAppDe(propia.base, m, async (s) => {
        const r = await s.intentar(
          "select 1 from importe_de_sesion_por_medio where sesion_id = $1",
          [x.j.sesionId],
        );
        return r.ok ? r.filas : null;
      });
    expect(await ver(x.m)).toBeGreaterThan(0);
    expect(await ver(otra.m)).toBe(0);
  });

  it("la reversión frena con una corrección hecha con la caja abierta; sin ninguna, deja la regla vieja y se puede volver a aplicar", async () => {
    const x = await escena();
    expect((await x.corregir()).ok).toBe(true);
    const sql = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
    await expect(dueno.query(sql)).rejects.toThrow(/correcciones que cuentan/);
    await dueno.query("rollback").catch(() => undefined);

    const limpia = await crearBaseAparte(base!);
    const c = new pg.Client({ connectionString: limpia.base.dueno });
    await c.connect();
    try {
      await c.query(sql);
      const vista = await c.query("select to_regclass('public.importe_de_sesion_por_medio') as v");
      expect(vista.rows[0]).toEqual({ v: null });
      await c.query(
        await readFile(
          join(CARPETA_DE_MIGRACIONES, "0267_corregir_medio_con_la_jornada_abierta.sql"),
          "utf8",
        ),
      );
    } finally {
      await c.end();
      await limpia.destruir();
    }
  });
});
