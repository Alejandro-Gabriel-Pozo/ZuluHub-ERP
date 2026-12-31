import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { fechaDeNegocio } from "../../src/primitivas/tiempo/fecha-de-negocio";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import { sucursalDeBase } from "./stock-apoyo";
import {
  montarStock,
  nuevoId,
  valorDe,
  type EscenarioDeStock,
  type MontajeDeStock,
} from "./stock-casos-apoyo";
import { abrirConteoDe, contarEn } from "./stock-conteo-hora-apoyo";

/**
 * Carga a mano con fecha pasada (DEC-STK-042) y aviso de entrada parecida (DEC-STK-036), contra la base real: avisan sin escribir, confirmados escriben UNA vez (también con doble envío y dos a la vez), y
 * no miran datos de otra sucursal ni de otra empresa.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

/** Cerca del reloj real: la base fecha `registrado_en` con el suyo, y la marca de «fecha pasada» compara contra eso. */
const AHORA = ahoraDeLaCorrida();
const diaDe = (instante: Date): string => {
  const dia = fechaDeNegocio(instante, "America/Argentina/Buenos_Aires", "04:00");
  return dia.ok ? dia.valor : "";
};
const DIA_EN_MS = 24 * 60 * 60 * 1000;
const HOY = diaDe(AHORA);
const AYER_PASADO = diaDe(new Date(AHORA.getTime() - 3 * DIA_EN_MS));

describe.skipIf(base === null)("stock: carga a mano con avisos", () => {
  let c: MontajeDeStock;
  let e: EscenarioDeStock;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarStock(base);
    e = await c.escenario();
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const nuevo = async () => {
    const sucursal = await sucursalDeBase(c.dueno, e.empresa, { corte: "04:00" });
    return {
      dep: await c.deposito(e, { sucursal }),
      ...(await c.articulo(e)),
      quien: { ...e.gerente, ahora: AHORA },
    };
  };
  type Nuevo = Awaited<ReturnType<typeof nuevo>>;
  const entrar = (n: Nuevo, extra: Record<string, unknown> = {}) =>
    c.casos.registrarEntrada(n.quien, {
      clave: nuevoId(),
      depositoId: n.dep,
      motivo: "COMPRA",
      renglones: [{ productoId: n.producto, cantidad: "6", unidadId: "UNIDAD" }],
      ...extra,
    });
  const movimientosDe = (dep: string) =>
    c.contar("select count(*) as n from movimiento_de_stock where deposito_id = $1", [dep]);

  /**
   * La marca compara el `hecho_en` del renglón con el `registrado_en` que pone la BASE: si el corte cae entre los dos relojes, el resultado depende de la hora de la corrida. Acá los dos instantes se fijan a mano (el libro
   * es inmutable: solo el dueño de la base de pruebas, con los disparadores apagados).
   */
  const fijarInstantes = async (movimientoId: string, registradoEn: string, hechoEn?: string) => {
    await c.dueno.query("begin");
    await c.dueno.query("set local session_replication_role = replica");
    if (hechoEn !== undefined) {
      await c.dueno.query(
        "update renglon_de_movimiento set hecho_en = $2 where movimiento_id = $1",
        [movimientoId, hechoEn],
      );
    }
    await c.dueno.query("update movimiento_de_stock set registrado_en = $2 where id = $1", [
      movimientoId,
      registradoEn,
    ]);
    await c.dueno.query("commit");
  };
  const marcasConCorte = async (n: Nuevo, corte: string) => {
    await c.dueno.query(
      "update sucursal set hora_de_corte = $2 where id = (select sucursal_id from deposito where id = $1)",
      [n.dep, corte],
    );
    return valorDe(await c.consultas.movimientosDelDeposito(n.quien, { depositoId: n.dep }))
      .movimientos.map((m) => m.fechaPasada)
      .sort();
  };

  it("un día anterior avisa sin escribir; confirmado entra con ese día de negocio y la lista lo marca con las dos fechas", async () => {
    const n = await nuevo();
    expect(await entrar(n, { fecha: AYER_PASADO })).toEqual({
      ok: false,
      error: { error: "FECHA_PASADA_SIN_CONFIRMAR", conteo: null },
    });
    expect(await movimientosDe(n.dep)).toBe(0);
    const r = valorDe(await entrar(n, { fecha: AYER_PASADO, confirmaFechaPasada: true }));
    const fila = (
      await c.filas<{ f: string }>(
        "select fecha_negocio::text as f from movimiento_de_stock where id = $1",
        [r.movimientoId],
      )
    )[0];
    expect(fila).toEqual({ f: AYER_PASADO });
    const lista = valorDe(await c.consultas.movimientosDelDeposito(n.quien, { depositoId: n.dep }));
    expect(lista.movimientos.map((m) => m.fechaPasada)).toEqual([true]);
  });

  it("el día de hoy no avisa; uno futuro, anterior al 2000 o mal escrito se rechaza sin escribir", async () => {
    const n = await nuevo();
    const deHoy = valorDe(await entrar(n, { fecha: HOY }));
    for (const fecha of [diaDe(new Date(AHORA.getTime() + 2 * DIA_EN_MS)), "1999-12-31"]) {
      expect(await entrar(n, { fecha }), fecha).toEqual({
        ok: false,
        error: { error: "FECHA_DE_CARGA_FUERA_DE_RANGO", desde: "2000-01-01", hasta: HOY },
      });
    }
    expect(await entrar(n, { fecha: "20/11/2026" })).toEqual({
      ok: false,
      error: "FECHA_PASADA_NO_ADMITIDA",
    });
    expect(await movimientosDe(n.dep)).toBe(1);
    // `registrado_en` lo pone la base con su reloj: se fija al «ahora» de la prueba para que la marca no dependa de la hora de la corrida.
    await fijarInstantes(deHoy.movimientoId, AHORA.toISOString());
    expect(await marcasConCorte(n, "04:00")).toEqual([false]);
  });

  it("con un conteo aplicado desde ese día, el aviso dice su fecha; el conteo no cambia", async () => {
    const n = await nuevo();
    valorDe(await entrar(n));
    const conteo = await abrirConteoDe(c, e, n.dep, n.quien);
    valorDe(await contarEn(c, n.quien, conteo, n.producto, "6"));
    valorDe(await c.aplicarConteo(n.quien, conteo));
    const diferencias = () =>
      c.filas("select * from conteo_diferencia where conteo_id = $1", [conteo]);
    const antes = await diferencias();
    expect(await entrar(n, { fecha: AYER_PASADO })).toEqual({
      ok: false,
      error: { error: "FECHA_PASADA_SIN_CONFIRMAR", conteo: HOY },
    });
    valorDe(await entrar(n, { fecha: AYER_PASADO, confirmaFechaPasada: true }));
    expect(await diferencias()).toEqual(antes);
  });

  it("doble envío y dos a la vez con la misma clave y la confirmación: un solo movimiento", async () => {
    const n = await nuevo();
    const clave = nuevoId();
    const pedido = { clave, fecha: AYER_PASADO, confirmaFechaPasada: true };
    const [a, b] = await Promise.all([entrar(n, pedido), entrar(n, pedido)]);
    const otra = valorDe(await entrar(n, pedido));
    expect(otra.yaExistia).toBe(true);
    for (const r of [a, b]) if (r.ok) expect(r.valor.movimientoId).toBe(otra.movimientoId);
    expect(await movimientosDe(n.dep)).toBe(1);
  });

  it("una entrada parecida reciente avisa solo si se pide; confirmada entra; la anulada y la salida no cuentan", async () => {
    const n = await nuevo();
    const primera = valorDe(await entrar(n, { avisarParecida: true }));
    expect(await entrar(n, { avisarParecida: true })).toEqual({
      ok: false,
      error: { error: "ENTRADA_PARECIDA", cantidad: "6.0000", fecha: HOY },
    });
    expect(await movimientosDe(n.dep)).toBe(1);
    valorDe(await entrar(n, { avisarParecida: true, confirmaParecida: true }));
    expect(await movimientosDe(n.dep)).toBe(2);

    const m = await nuevo();
    const unica = valorDe(await entrar(m, { avisarParecida: true }));
    valorDe(
      await c.casos.anularMovimiento(m.quien, {
        clave: nuevoId(),
        movimientoId: unica.movimientoId,
        detalle: "Mal cargada",
      }),
    );
    valorDe(await entrar(m, { avisarParecida: true }));
    expect(primera.movimientoId).not.toBe(unica.movimientoId);
  });

  it("la entrada parecida de otra sucursal o de otra empresa no se muestra", async () => {
    const n = await nuevo();
    const otraSucursal = await sucursalDeBase(c.dueno, e.empresa, { corte: "04:00" });
    const dep = await c.deposito(e, { sucursal: otraSucursal });
    valorDe(await entrar({ ...n, dep }, {}));
    valorDe(await entrar(n, { avisarParecida: true }));

    const ajena = await c.escenario();
    const art = await c.articulo(ajena);
    const depAjeno = await c.deposito(ajena);
    valorDe(
      await c.casos.registrarEntrada(ajena.gerente, {
        clave: nuevoId(),
        depositoId: depAjeno,
        motivo: "COMPRA",
        renglones: [{ productoId: art.producto, cantidad: "6", unidadId: "UNIDAD" }],
        avisarParecida: true,
      }),
    );
  });

  it("cargar atrasado no recalcula: los renglones anteriores, su costo y el costo promedio quedan idénticos (DEC-STK-042)", async () => {
    const n = await nuevo();
    const primera = valorDe(
      await entrar(n, {
        renglones: [
          { productoId: n.producto, cantidad: "6", unidadId: "UNIDAD", costoUnitario: "10.5" },
        ],
      }),
    );
    const anteriores = () =>
      c.filas("select * from renglon_de_movimiento where movimiento_id = $1", [
        primera.movimientoId,
      ]);
    const promedio = () =>
      c.filas(
        "select costo_unitario::text as costo from costo_de_articulo where deposito_id = $1",
        [n.dep],
      );
    const antes = { renglones: await anteriores(), promedio: await promedio() };
    valorDe(await entrar(n, { fecha: AYER_PASADO, confirmaFechaPasada: true }));
    expect({ renglones: await anteriores(), promedio: await promedio() }).toEqual(antes);
  });

  it("dos personas a la vez cargan atrasado lo mismo: entran las dos y la existencia es la suma exacta", async () => {
    const n = await nuevo();
    const pedido = { fecha: AYER_PASADO, confirmaFechaPasada: true };
    const [a, b] = await Promise.all([entrar(n, pedido), entrar(n, pedido)]);
    valorDe(a);
    valorDe(b);
    expect(await movimientosDe(n.dep)).toBe(2);
    expect(await c.existencia(n.dep, n.articulo)).toBe("12.0000");
  });

  it("con el corte tarde, el día calendario de hoy todavía no empezó: se rechaza diciendo hasta qué día se puede", async () => {
    const sucursal = await sucursalDeBase(c.dueno, e.empresa, { corte: "19:00" });
    const dep = await c.deposito(e, { sucursal });
    const a = await c.articulo(e);
    // 18:52 en Buenos Aires del 20: la jornada en curso es la del 19.
    const quien = { ...e.gerente, ahora: new Date("2026-11-20T21:52:00Z") };
    const cargar = (fecha: string) =>
      c.casos.registrarEntrada(quien, {
        clave: nuevoId(),
        depositoId: dep,
        motivo: "COMPRA",
        fecha,
        renglones: [{ productoId: a.producto, cantidad: "1", unidadId: "UNIDAD" }],
      });
    expect(await cargar("2026-11-20")).toEqual({
      ok: false,
      error: { error: "FECHA_DE_CARGA_FUERA_DE_RANGO", desde: "2000-01-01", hasta: "2026-11-19" },
    });
    valorDe(await cargar("2026-11-19"));
  });

  it("cambiar el corte de la sucursal no marca como atrasado un movimiento normal ni le quita la marca al atrasado", async () => {
    const n = await nuevo();
    const normal = valorDe(await entrar(n));
    const atrasado = valorDe(await entrar(n, { fecha: AYER_PASADO, confirmaFechaPasada: true }));
    // 23:58:59 de Argentina, a medio segundo del corte 23:59.
    const registrado = "2026-11-19T02:58:59.500Z";
    await fijarInstantes(normal.movimientoId, registrado, "2026-11-19T02:58:59.000Z");
    await fijarInstantes(atrasado.movimientoId, registrado, "2026-11-16T02:58:59.000Z");
    for (const corte of ["04:00", "23:59", "00:00"]) {
      expect(await marcasConCorte(n, corte), corte).toEqual([false, true]);
    }
  });

  it("el corte de día decide la marca: hecho a las 23:30 y registrado a las 00:30 es atrasado con corte 00:00 y no con corte 04:00", async () => {
    const n = await nuevo();
    const r = valorDe(await entrar(n));
    await fijarInstantes(r.movimientoId, "2026-11-19T03:30:00.000Z", "2026-11-19T02:30:00.000Z");
    expect(await marcasConCorte(n, "00:00")).toEqual([true]);
    expect(await marcasConCorte(n, "04:00")).toEqual([false]);
  });
});
