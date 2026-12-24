import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { REGLAS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import {
  abrirElServicio,
  cerrarElServicio,
  detalleDelServicioParaLaPantalla,
  servicioAbiertoParaLaPantalla,
  serviciosParaLaPantalla,
  type DependenciasDeServiciosWeb,
} from "../../src/composicion/servicios-web";
import { ok } from "../../src/primitivas/resultado/resultado";
import { crearConsultasDeIdentidad } from "../../src/modulos/identidad/publico";
import { crearConsultasDeServicio } from "../../src/modulos/ventas/publico";
import {
  montarVentas,
  nuevaClave,
  nuevoId,
  REGLAS_DE_PRUEBA,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * La composición web de los SERVICIOS (SAL-SRV) con una base real: abrir con la clave del intento (un doble toque es un solo servicio), la sucursal la pone el servidor y no el pedido, ningún id de
 * persona sale (el correo en su lugar), cerrar con mesas abiertas devuelve la LISTA de mesas, el detalle trae SOLO los tickets del servicio con el total cobrado que calcula el servidor (sin
 * tickets anulados y sin descontar devoluciones), la paginación por cursor no repite ni saltea, y un error de negocio sale como el genérico.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });
const CODIGO_GENERICO: unknown = expect.objectContaining({ codigo: "VENTAS_ACCION_NO_PERMITIDA" });
const GENERICO: unknown = expect.objectContaining({ ok: false, error: CODIGO_GENERICO });

describe.skipIf(base === null)("composición web: servicios de la sucursal", () => {
  let m: MundoDeVentas;
  let d: DependenciasDeServiciosWeb;
  let consultas: ReturnType<typeof crearConsultasDeServicio>;
  const registrados: string[] = [];

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base);
    consultas = crearConsultasDeServicio({ transacciones: m.entorno, reglas: REGLAS_DE_PRUEBA });
    const identidad = crearConsultasDeIdentidad({
      transacciones: m.entorno,
      reglas: REGLAS_DE_EMPRESA,
    });
    d = {
      consultas: () => consultas,
      casosDeUso: () => m.casos,
      consultasDeIdentidad: () => identidad,
      consultasDeSalon: () => ({ numerosDeMesaDeCuentas: () => Promise.resolve(ok([])) }),
      respuesta: { registrar: (x) => registrados.push(x) },
    };
  });
  afterAll(async () => {
    await m.cerrar();
  });

  const correoDe = async (persona: string) =>
    (await m.filas<{ email: string }>("select email from persona where id = $1", [persona]))[0]
      ?.email;

  /** Vende un ticket de $1000 cobrado en efectivo con una caja abierta. */
  async function vender(
    e: EscenarioDeVentas,
    caja: Awaited<ReturnType<MundoDeVentas["cajaAbierta"]>>,
  ) {
    const r = valorDe(
      await m.casos.venderYCobrar(e.gerente, {
        claveIdempotencia: nuevaClave(),
        cuentaId: nuevoId(),
        ejemplarId: nuevoId(),
        sucursalId: e.sucursal,
        lineas: [{ lineaId: nuevoId(), productoId: e.producto, opcionIds: [], cantidad: "1" }],
        totalEsperado: { moneda: "ARS", monto: "1000.00" },
        cobro: {
          cajaId: caja.cajaId,
          cobros: [
            {
              medioDePagoId: caja.medios["EFECTIVO"] as string,
              cuentaDeCobroId: null,
              importe: { moneda: "ARS", monto: "1000.00" },
            },
          ],
        },
      }),
    );
    return r;
  }

  it("abrir con la clave del intento: un doble toque es un solo servicio; la sucursal la pone el servidor, no el pedido", async () => {
    const e = await m.escenario();
    const clave = nuevoId();
    const primera = await abrirElServicio(d, e.operador, e.sucursal, {
      claveDeIdempotencia: clave,
      // Lo que el navegador mande de más no cuenta: ni otra sucursal ni otro id de servicio.
      sucursalId: e.otraSucursal,
      servicioId: nuevoId(),
    });
    expect(primera).toEqual({ ok: true, dato: { servicioId: clave, numero: 1, yaExistia: false } });
    const repetida = await abrirElServicio(d, e.operador, e.sucursal, {
      claveDeIdempotencia: clave,
    });
    expect(repetida).toEqual({ ok: true, dato: { servicioId: clave, numero: 1, yaExistia: true } });
    const filas = await m.filas<{ sucursal_id: string }>(
      "select sucursal_id from servicio_de_sucursal where empresa_id = $1",
      [e.empresa],
    );
    expect(filas).toEqual([{ sucursal_id: e.sucursal }]);
    expect(await abrirElServicio(d, e.operador, e.sucursal, { claveDeIdempotencia: "x" })).toEqual(
      GENERICO,
    );
  });

  it("el servicio abierto sale campo por campo, con el correo de quien lo abrió y sin su id de persona", async () => {
    const e = await m.escenario();
    expect(await servicioAbiertoParaLaPantalla(d, e.operador, e.sucursal)).toEqual({
      ok: true,
      dato: null,
    });
    valorDe(
      await m.casos.abrirServicio(e.operador, { servicioId: nuevoId(), sucursalId: e.sucursal }),
    );
    const r = await servicioAbiertoParaLaPantalla(d, e.gerente, e.sucursal);
    if (!r.ok || r.dato === null) throw new Error("tenía que salir");
    expect(Object.keys(r.dato).sort()).toEqual(
      ["abiertoEn", "abiertoPor", "fechaNegocio", "numero", "servicioId"].sort(),
    );
    expect(r.dato.abiertoPor).toBe(await correoDe(e.personaDelOperador));
    expect(JSON.stringify(r)).not.toContain(e.personaDelOperador);
  });

  it("cerrar con mesas abiertas devuelve la lista de mesas y no cambia nada; resueltas, cierra y repetirlo es yaCerrado", async () => {
    const e = await m.escenario();
    const { servicioId } = valorDe(
      await m.casos.abrirServicio(e.gerente, { servicioId: nuevoId(), sucursalId: e.sucursal }),
    );
    const cuentaId = nuevoId();
    valorDe(
      await m.casos.abrirCuenta(e.gerente, {
        cuentaId,
        sucursalId: e.sucursal,
        ancla: { tipo: "salon.prueba", id: nuevoId() },
        etiqueta: "Mesa 12",
      }),
    );
    expect(await cerrarElServicio(d, e.operador, { servicioId })).toEqual({
      ok: true,
      dato: { cerrado: false, mesas: ["Mesa 12"] },
    });
    valorDe(await m.casos.anularCuenta(e.gerente, { cuentaId, motivo: "Se fueron" }));
    expect(await cerrarElServicio(d, e.operador, { servicioId })).toEqual({
      ok: true,
      dato: { cerrado: true, yaCerrado: false },
    });
    expect(await cerrarElServicio(d, e.operador, { servicioId })).toEqual({
      ok: true,
      dato: { cerrado: true, yaCerrado: true },
    });
    // Un servicio de otra empresa o un id mal formado: el genérico.
    const otra = await m.escenario();
    expect(await cerrarElServicio(d, otra.gerente, { servicioId })).toEqual(GENERICO);
    expect(await cerrarElServicio(d, e.gerente, { servicioId: "no" })).toEqual(GENERICO);
  });

  it("el detalle trae SOLO los tickets del servicio y el total cobrado: sin tickets anulados y sin descontar devoluciones", async () => {
    const e = await m.escenario();
    const caja = await m.cajaAbierta(e);
    const primero = valorDe(
      await m.casos.abrirServicio(e.gerente, { servicioId: nuevoId(), sucursalId: e.sucursal }),
    );
    const t1 = await vender(e, caja);
    const t2 = await vender(e, caja);
    const t3 = await vender(e, caja);
    valorDe(
      await m.casos.anularTicket(e.gerente, {
        claveIdempotencia: nuevaClave(),
        ticketId: t3.ticketId,
        ejemplarBaseId: t3.ejemplarId,
        ejemplarNuevoId: nuevoId(),
        motivo: "Error del cajero",
        cajaId: await m.cajaDelCobro(t3.ticketId),
        sucursalDeTrabajo: e.sucursal,
      }),
    );
    valorDe(await m.casos.cerrarServicio(e.gerente, { servicioId: primero.servicioId }));
    // Un segundo servicio con su propio ticket: no se mezcla con el primero.
    const segundo = valorDe(
      await m.casos.abrirServicio(e.gerente, { servicioId: nuevoId(), sucursalId: e.sucursal }),
    );
    const t4 = await vender(e, caja);

    const r = await detalleDelServicioParaLaPantalla(d, e.operador, {
      servicioId: primero.servicioId,
    });
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    expect(r.dato.servicio).toMatchObject({
      servicioId: primero.servicioId,
      numero: 1,
      estado: "CERRADO",
    });
    expect(r.dato.servicio.abiertoPor).toBe(await correoDe(e.gerente.personaId as string));
    expect(r.dato.tickets.map((t) => t.ticketId).sort()).toEqual(
      [t1.ticketId, t2.ticketId, t3.ticketId].sort(),
    );
    // Lo cobrado de los dos tickets no anulados; el anulado no cuenta.
    expect(r.dato.totalCobrado).toEqual({ moneda: "ARS", monto: "2000.00" });
    expect(r.dato.siguiente).toBeNull();
    const anulado = r.dato.tickets.find((t) => t.ticketId === t3.ticketId);
    expect(anulado).toMatchObject({ estado: "ANULADO", totalVigente: { monto: "0.00" } });

    const otro = await detalleDelServicioParaLaPantalla(d, e.gerente, {
      servicioId: segundo.servicioId,
    });
    if (!otro.ok) throw new Error("tenía que salir");
    expect(otro.dato.tickets.map((t) => t.ticketId)).toEqual([t4.ticketId]);
    expect(otro.dato.totalCobrado).toEqual({ moneda: "ARS", monto: "1000.00" });
    expect(Object.keys(otro.dato.tickets[0] ?? {}).sort()).toEqual(
      ["emitidoEn", "estado", "numero", "ticketId", "totalCobrado", "totalVigente"].sort(),
    );
  });

  it("la lista pagina por cursor sin repetir ni saltear (el más reciente primero) y rechaza un cursor o un límite inválidos", async () => {
    const e = await m.escenario();
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const { servicioId } = valorDe(
        await m.casos.abrirServicio(e.gerente, { servicioId: nuevoId(), sucursalId: e.sucursal }),
      );
      ids.push(servicioId);
      valorDe(await m.casos.cerrarServicio(e.gerente, { servicioId }));
    }
    const vistos: string[] = [];
    let despuesDe: { abiertoEn: string; id: string } | undefined;
    let paginas = 0;
    do {
      const pagina = valorDe(
        await consultas.serviciosDeLaSucursal(e.operador, {
          sucursalId: e.sucursal,
          despuesDe,
          limite: 2,
        }),
      );
      vistos.push(...pagina.servicios.map((s) => s.servicioId));
      despuesDe = pagina.siguiente ?? undefined;
      paginas++;
    } while (despuesDe !== undefined && paginas < 10);
    expect(paginas).toBe(3);
    // En la prueba el reloj es fijo: todos abren en el mismo instante y el desempate es el id, de mayor a menor (sin repetir ni saltear).
    expect(new Set(vistos).size).toBe(5);
    expect([...vistos].sort()).toEqual([...ids].sort());
    expect(vistos).toEqual([...vistos].sort().reverse());
    expect(
      await consultas.serviciosDeLaSucursal(e.operador, {
        sucursalId: e.sucursal,
        despuesDe: { abiertoEn: "ayer", id: ids[0] as string },
      }),
    ).toEqual({ ok: false, error: "CURSOR_INVALIDO" });
    expect(
      await consultas.serviciosDeLaSucursal(e.operador, { sucursalId: e.sucursal, limite: 0 }),
    ).toEqual({ ok: false, error: "LIMITE_INVALIDO" });
    // La web: una página con los 5 (el límite por defecto es 20), sin ids de persona.
    const web = await serviciosParaLaPantalla(d, e.operador, e.sucursal, {});
    if (!web.ok) throw new Error("tenía que salir");
    expect(web.dato.servicios).toHaveLength(5);
    expect(web.dato.siguiente).toBeNull();
    expect(JSON.stringify(web)).not.toContain(e.personaDelOperador);
  });

  it("el detalle pagina sus tickets por cursor sin repetir ni saltear", async () => {
    const e = await m.escenario();
    const caja = await m.cajaAbierta(e);
    const { servicioId } = valorDe(
      await m.casos.abrirServicio(e.gerente, { servicioId: nuevoId(), sucursalId: e.sucursal }),
    );
    const tickets: string[] = [];
    for (let i = 0; i < 5; i++) tickets.push((await vender(e, caja)).ticketId);
    const vistos: string[] = [];
    let despuesDe: { emitidoEn: string; id: string } | undefined;
    let paginas = 0;
    do {
      const pagina = valorDe(
        await consultas.detalleDelServicio(e.operador, { servicioId, despuesDe, limite: 2 }),
      );
      expect(pagina.totalCobrado).toEqual({ moneda: "ARS", monto: "5000.00" });
      vistos.push(...pagina.tickets.map((t) => t.ticketId));
      despuesDe = pagina.siguiente ?? undefined;
      paginas++;
    } while (despuesDe !== undefined && paginas < 10);
    expect(paginas).toBe(3);
    expect([...vistos].sort()).toEqual([...tickets].sort());
    expect(new Set(vistos).size).toBe(5);
  });

  it("sin permiso o sin sucursal en el alcance, el genérico: el operador no ve los servicios de otra sucursal", async () => {
    const e = await m.escenario();
    expect(await serviciosParaLaPantalla(d, e.operador, e.otraSucursal, {})).toEqual(GENERICO);
    expect(await servicioAbiertoParaLaPantalla(d, e.operador, e.otraSucursal)).toEqual(GENERICO);
    expect(
      await abrirElServicio(d, e.operador, e.otraSucursal, { claveDeIdempotencia: nuevoId() }),
    ).toEqual(GENERICO);
  });
});
