import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { sucursalId } from "../../src/primitivas/identificadores/marca";
import type { ExcepcionDeNegativo } from "../../src/modulos/stock/publico";
import {
  firme,
  montarStock,
  nuevoId,
  valorDe,
  type EscenarioDeStock,
  type MontajeDeStock,
} from "./stock-casos-apoyo";
import { conReloj, hace } from "./stock-conteo-hora-apoyo";

/**
 * Las excepciones de existencia negativa (DEC-STK-025) contra una base real: el reporte diario de la sucursal (qué artículo, en qué depósito, cuánto quedó), el día de negocio (corte de la jornada, no la
 * hora de registro), el permiso `stock.ver` decidido en el servidor, el aislamiento entre empresas y sucursales, que la consulta NO escribe nada y que repetir o hacer a la vez la misma salida deja UNA
 * excepción. El reloj de cada paso es `hace(minutos)` desde `AHORA_DE_PRUEBA` (09:00 en Argentina del 11/10/2026, jornada del 11).
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const NEGATIVA = "stock.existencia_negativa";
const HOY = "2026-10-11";
const MANANA = "2026-10-12";

describe.skipIf(base === null)("stock: excepciones de existencia negativa", () => {
  let c: MontajeDeStock;
  let e: EscenarioDeStock;
  let otra: EscenarioDeStock;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarStock(base);
    e = await c.escenario();
    otra = await c.escenario();
    // PERMITIR explícito: sin fila el control nace en AVISAR (DEC-STK-011).
    await c.fijarNivel(e.empresa, "PERMITIR");
    await c.fijarNivel(otra.empresa, "PERMITIR");
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const renglon = (producto: string, cantidad: string) => ({
    productoId: producto,
    cantidad,
    unidadId: "UNIDAD",
  });
  /** Un depósito con un artículo que tiene `cantidad` de existencia, por el caso de uso real. */
  const conExistencia = async (m: EscenarioDeStock, cantidad: string) => {
    const dep = await c.deposito(m);
    const a = await c.articulo(m);
    valorDe(
      await c.casos.registrarEntrada(m.gerente, {
        clave: nuevoId(),
        depositoId: dep,
        motivo: "CARGA_INICIAL",
        renglones: [renglon(a.producto, cantidad)],
      }),
    );
    return { dep, ...a };
  };
  const salir = (
    m: EscenarioDeStock,
    dep: string,
    producto: string,
    cantidad: string,
    opciones: Readonly<{ minutos?: number; clave?: string; confirma?: boolean }> = {},
  ) =>
    c.casos.registrarSalida(conReloj(m.gerente, hace(opciones.minutos ?? 0)), {
      clave: opciones.clave ?? nuevoId(),
      depositoId: dep,
      motivo: "MERMA",
      renglones: [renglon(producto, cantidad)],
      ...(opciones.confirma === true ? { confirmaciones: [NEGATIVA] } : {}),
    });
  const delDia = async (
    m: EscenarioDeStock,
    fecha?: string,
    sucursal = m.sucursal as string,
    quien = m.gerente,
  ) =>
    c.consultas.excepcionesDeNegativoDelDia(quien, {
      sucursalId: sucursal,
      ...(fecha === undefined ? {} : { fecha }),
    });
  const filasDe = async (
    m: EscenarioDeStock,
    fecha?: string,
  ): Promise<readonly ExcepcionDeNegativo[]> => {
    const r = valorDe(await delDia(m, fecha));
    if (r.estado !== "LISTA") throw new Error("debía ser una lista");
    return r.filas;
  };
  const auditadas = (m: EscenarioDeStock) =>
    c.contar(
      `select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'CONTROL_EXCEPCION'`,
      [m.empresa],
    );

  it("dado una salida que deja un artículo en negativo con el control en PERMITIR, cuando se pide el reporte de hoy, entonces figura con su nombre, su depósito, la existencia exacta y la persona; otro día y otra sucursal no la ven", async () => {
    const a = await conExistencia(e, "2");
    valorDe(await salir(e, a.dep, a.producto, "5"));
    const filas = await filasDe(e);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      fechaDeNegocio: HOY,
      sucursalId: e.sucursal,
      depositoId: a.dep,
      productoId: a.producto,
      existenciaResultante: "-3.0000",
      nivel: "PERMITIR",
      avisoAceptado: false,
      actorPersonaId: e.personaDelGerente,
      origenTipo: "MANUAL",
    });
    expect(filas[0]?.nombre).toEqual(expect.any(String));
    expect(filas[0]?.nombre).not.toBe("");
    // El día pedido tiene que ser ese: ni el de mañana ni el de ayer la ven.
    expect(await filasDe(e, MANANA)).toEqual([]);
    expect(await filasDe(e, "2026-10-10")).toEqual([]);
    // La otra sucursal de la misma empresa no la ve (la pide la persona con alcance de las dos: la fila es de la sucursal del depósito).
    const deLaOtra = valorDe(await delDia(e, HOY, e.otraSucursal));
    expect(deLaOtra).toMatchObject({ estado: "LISTA", filas: [] });
  });

  it("dado el control en AVISAR y la confirmación de la persona, cuando se pide el reporte, entonces la excepción dice que el aviso se aceptó", async () => {
    const m = await c.escenario();
    await c.fijarNivel(m.empresa, "AVISAR");
    const a = await conExistencia(m, "1");
    valorDe(await salir(m, a.dep, a.producto, "3", { confirma: true }));
    const filas = await filasDe(m);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      nivel: "AVISAR",
      avisoAceptado: true,
      existenciaResultante: "-2.0000",
    });
  });

  it("dado una salida que NO deja nada en negativo, cuando se pide el reporte, entonces no hay excepción", async () => {
    const m = await c.escenario();
    await c.fijarNivel(m.empresa, "PERMITIR");
    const a = await conExistencia(m, "10");
    valorDe(await salir(m, a.dep, a.producto, "4"));
    expect(await filasDe(m)).toEqual([]);
  });

  /** Los productos de las excepciones, por jornada, de movimientos hechos a `minutos` de las 09:00 del 11/10 en Argentina: 23:59 = +899, 00:00 del 12 = +900, 03:59 = +1139, 04:00 = +1140. */
  const porJornada = async (m: EscenarioDeStock, minutos: readonly number[]) => {
    const productos = new Map<number, string>();
    for (const n of minutos) {
      const a = await conExistencia(m, "0.0001");
      valorDe(await salir(m, a.dep, a.producto, "1", { minutos: n }));
      productos.set(n, a.producto);
    }
    return {
      hoy: (await filasDe(m, HOY)).map((f) => f.productoId).sort(),
      manana: (await filasDe(m, MANANA)).map((f) => f.productoId).sort(),
      de: (n: number) => productos.get(n) as string,
    };
  };

  it("dado movimientos cerca de la medianoche con el corte de la jornada en 00:00 (el de siempre), cuando se piden por día, entonces 23:59 es de hoy y 00:00 ya es de mañana (día de Argentina, no de UTC)", async () => {
    const m = await c.escenario();
    await c.fijarNivel(m.empresa, "PERMITIR");
    const r = await porJornada(m, [899, 900]);
    expect(r.hoy).toEqual([r.de(899)]);
    expect(r.manana).toEqual([r.de(900)]);
  });

  it("dado una sucursal con el corte en 04:00, cuando se piden por día, entonces la madrugada todavía es de la jornada anterior y desde las 04:00 es la nueva", async () => {
    const m = await c.escenario();
    await c.fijarNivel(m.empresa, "PERMITIR");
    await c.dueno.query("update sucursal set hora_de_corte = '04:00' where empresa_id = $1", [
      m.empresa,
    ]);
    const r = await porJornada(m, [899, 900, 1139, 1140]);
    expect(r.hoy).toEqual([r.de(899), r.de(900), r.de(1139)].sort());
    expect(r.manana).toEqual([r.de(1140)]);
  });

  it("sin día pedido, el reporte mira la jornada de HOY de la sucursal (la del reloj de quien pide, con su corte)", async () => {
    const m = await c.escenario();
    await c.fijarNivel(m.empresa, "PERMITIR");
    await c.dueno.query("update sucursal set hora_de_corte = '04:00' where empresa_id = $1", [
      m.empresa,
    ]);
    const a = await conExistencia(m, "1");
    valorDe(await salir(m, a.dep, a.producto, "2"));
    const r = valorDe(await delDia(m));
    expect(r).toMatchObject({ estado: "LISTA", fecha: HOY });
    expect(r.estado === "LISTA" ? r.filas.map((f) => f.productoId) : []).toEqual([a.producto]);
    // A las 03:00 del día siguiente todavía rige la jornada de ayer (corte 04:00): el reporte «de hoy» sigue mostrando esa excepción.
    const madrugada = valorDe(
      await c.consultas.excepcionesDeNegativoDelDia(conReloj(m.gerente, hace(1080)), {
        sucursalId: m.sucursal,
      }),
    );
    expect(madrugada).toMatchObject({ estado: "LISTA", fecha: HOY });
    // Y desde las 04:00 ya es la jornada nueva (sin excepciones).
    const nueva = valorDe(
      await c.consultas.excepcionesDeNegativoDelDia(conReloj(m.gerente, hace(1140)), {
        sucursalId: m.sucursal,
      }),
    );
    expect(nueva).toMatchObject({ estado: "LISTA", fecha: MANANA, filas: [] });
  });

  it("aislamiento: otra empresa no ve nunca estas excepciones, ni con el mismo día y la misma sucursal pedida", async () => {
    const a = await conExistencia(otra, "1");
    valorDe(await salir(otra, a.dep, a.producto, "2"));
    const deLaOtra = await filasDe(otra);
    expect(deLaOtra.length).toBeGreaterThan(0);
    const mias = (await filasDe(e)).map((f) => f.productoId);
    expect(mias).not.toContain(a.producto);
    // Pedir con el id de la sucursal de la otra empresa no deja pasar nada (la base filtra por empresa).
    const cruzado = valorDe(await delDia(e, HOY, otra.sucursal));
    expect(cruzado).toMatchObject({ estado: "LISTA", filas: [] });
  });

  it("alcance: quien solo trabaja en otra sucursal ve el reporte vacío; quien trabaja en la sucursal lo ve", async () => {
    const m = await c.escenario();
    await c.fijarNivel(m.empresa, "PERMITIR");
    const a = await conExistencia(m, "1");
    valorDe(await salir(m, a.dep, a.producto, "2"));
    const propio = valorDe(await delDia(m, HOY, m.sucursal, m.administradorDeUnaSucursal));
    expect(propio.estado === "LISTA" ? propio.filas : []).toHaveLength(1);
    c.alcances.set(m.administrador.personaId as string, [sucursalId(m.otraSucursal)]);
    const ajeno = valorDe(await delDia(m, HOY, m.sucursal, m.administrador));
    expect(ajeno).toMatchObject({ estado: "LISTA", filas: [] });
  });

  it("permiso: con el módulo apagado, o sin persona, el servidor rechaza y no devuelve nada", async () => {
    const m = await c.escenario();
    await c.fijarNivel(m.empresa, "PERMITIR");
    const a = await conExistencia(m, "1");
    valorDe(await salir(m, a.dep, a.producto, "2"));
    expect((await delDia(m, HOY, m.sucursal, { ...m.gerente, personaId: null })).ok).toBe(false);
    c.apagarModulo("stock");
    try {
      expect((await delDia(m)).ok).toBe(false);
    } finally {
      c.encenderModulos();
    }
    expect((await delDia(m)).ok).toBe(true);
  });

  it("entrada inválida: una fecha que no existe o un id mal formado se rechazan sin leer nada", async () => {
    for (const entrada of [
      { sucursalId: e.sucursal, fecha: "2026-02-30" },
      { sucursalId: e.sucursal, fecha: "ayer" },
      { sucursalId: "no-es-un-id", fecha: HOY },
    ]) {
      const r = valorDe(await c.consultas.excepcionesDeNegativoDelDia(e.gerente, entrada));
      expect(r).toEqual({ estado: "RECHAZADA", motivo: "ENTRADA_INVALIDA" });
    }
  });

  it("la consulta SOLO LEE: pedirla muchas veces no cambia el libro ni la auditoría", async () => {
    const antes = {
      movimientos: await c.contar(
        "select count(*) as n from movimiento_de_stock where empresa_id = $1",
        [e.empresa],
      ),
      auditoria: await c.contar(
        "select count(*) as n from auditoria_empresa where empresa_id = $1",
        [e.empresa],
      ),
    };
    for (let i = 0; i < 3; i += 1) await filasDe(e);
    expect({
      movimientos: await c.contar(
        "select count(*) as n from movimiento_de_stock where empresa_id = $1",
        [e.empresa],
      ),
      auditoria: await c.contar(
        "select count(*) as n from auditoria_empresa where empresa_id = $1",
        [e.empresa],
      ),
    }).toEqual(antes);
  });

  it("idempotencia: repetir la MISMA salida (misma clave) no duplica el movimiento ni la excepción", async () => {
    const m = await c.escenario();
    await c.fijarNivel(m.empresa, "PERMITIR");
    const a = await conExistencia(m, "1");
    const clave = nuevoId();
    const primera = valorDe(await salir(m, a.dep, a.producto, "3", { clave }));
    const segunda = valorDe(await salir(m, a.dep, a.producto, "3", { clave }));
    expect(segunda.yaExistia).toBe(true);
    expect(segunda.movimientoId).toBe(primera.movimientoId);
    expect(await auditadas(m)).toBe(1);
    expect(await filasDe(m)).toHaveLength(1);
  });

  it("concurrencia: dos pedidos a la vez de la MISMA salida dejan un solo movimiento y una sola excepción", async () => {
    const m = await c.escenario();
    await c.fijarNivel(m.empresa, "PERMITIR");
    const a = await conExistencia(m, "1");
    const clave = nuevoId();
    const resultados = await Promise.all([
      firme(() => salir(m, a.dep, a.producto, "3", { clave })),
      firme(() => salir(m, a.dep, a.producto, "3", { clave })),
    ]);
    expect(resultados.every((r) => r.ok)).toBe(true);
    expect(await auditadas(m)).toBe(1);
    expect(await filasDe(m)).toHaveLength(1);
    expect(await c.existencia(a.dep, a.articulo)).toBe("-2.0000");
  });

  it("concurrencia: dos salidas DISTINTAS a la vez dejan cada una su excepción y el libro cuadra (nunca una perdida)", async () => {
    const m = await c.escenario();
    await c.fijarNivel(m.empresa, "PERMITIR");
    const a = await conExistencia(m, "1");
    const resultados = await Promise.all([
      firme(() => salir(m, a.dep, a.producto, "1")),
      firme(() => salir(m, a.dep, a.producto, "1")),
    ]);
    expect(resultados.every((r) => r.ok)).toBe(true);
    expect(await c.existencia(a.dep, a.articulo)).toBe("-1.0000");
    // La primera deja 0 (sin excepción), la segunda deja -1 (excepción): el total de excepciones es exacto.
    const filas = await filasDe(m);
    expect(filas).toHaveLength(1);
    expect(filas[0]?.existenciaResultante).toBe("-1.0000");
  });
});
