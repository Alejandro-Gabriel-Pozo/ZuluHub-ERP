import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearConfiguracionDeLaEmpresa } from "../../src/modulos/empresas/publico";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import {
  REGLAS_DE_CAJA,
  armarCaja,
  crearEntornoDeCaja,
  sumarPersona,
  type OpcionesDeMundoDeCaja,
} from "./caja-configuracion-apoyo";
import {
  CERO,
  claveNueva,
  conAhora,
  crearMundoDeOperacion,
  instanteLocal,
  pesos,
  type MundoDeOperacion,
} from "./caja-operacion-apoyo";
import type { ContextoOperativo } from "../../src/contexto/contexto";

/**
 * Conteo ciego (DEC-AUD-015, DEC-AUD-017) sobre base real: con el interruptor encendido nadie ve lo esperado antes de confirmar lo contado, el primer conteo queda registrado y se cierra exactamente lo
 * confirmado. Con el interruptor apagado, todo como siempre.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

const billetes = (mil: number) => ({
  billetes: [{ denominacion: 1000, cantidad: mil }],
  monedas: CERO,
});

describe.skipIf(base === null)("conteo ciego de la caja", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeCaja>;
  let dueno: pg.Client;
  let caja: ReturnType<typeof armarCaja>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeCaja(propia.base, 8);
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
  const consultas = () => caja.consultas;
  const mundo = (opciones: OpcionesDeMundoDeCaja = {}) =>
    crearMundoDeOperacion(entornoBase, dueno, caja, opciones);
  const ctxEn = (ctx: ContextoOperativo, minutos = 0) =>
    conAhora(ctx, new Date(instanteLocal(1, "10:00").getTime() + minutos * 60_000));

  const configuracion = () =>
    crearConfiguracionDeLaEmpresa({ transacciones: entorno, reglas: REGLAS_DE_CAJA });
  /** El interruptor, por donde lo cambia la pantalla «Configuración». `numero` es el del cambio que se va a escribir. */
  const interruptor = async (m: MundoDeOperacion, encendido: boolean, numero = 1) => {
    const r = await configuracion().cambiarInterruptor(m.ctx(), {
      clave: "conteo_ciego",
      encendido,
      numeroVisto: numero - 1,
    });
    if (!r.ok) throw new Error(JSON.stringify(r.error));
  };

  const abrirEnCierre = async (m: MundoDeOperacion, ctx = m.ctx()) => {
    const abierta = await casos().abrirSesion(ctxEn(ctx), {
      claveDeIdempotencia: claveNueva(),
      sucursalId: m.sucursal,
      cajaId: m.cajaId,
      fondoInicial: pesos("1000.00"),
    });
    if (!abierta.ok) throw new Error(JSON.stringify(abierta.error));
    const sesionId = abierta.valor.sesionId;
    const cierre = await casos().iniciarCierre(ctxEn(ctx, 1), { sesionId });
    if (!cierre.ok) throw new Error(JSON.stringify(cierre.error));
    return sesionId;
  };

  const declarar = (
    ctx: ContextoOperativo,
    sesionId: string,
    mil: number,
    opciones: { intento?: string; vistas?: number } = {},
  ) =>
    casos().declararConteo(ctxEn(ctx, 2), {
      sesionId,
      intento: opciones.intento ?? claveNueva(),
      declaracionesVistas: opciones.vistas ?? 0,
      conteo: billetes(mil),
      otros: [],
    });

  const cerrar = (
    ctx: ContextoOperativo,
    sesionId: string,
    mil: number,
    observacion: string | null = null,
  ) =>
    casos().cerrarSesion(ctxEn(ctx, 3), {
      sesionId,
      conteo: billetes(mil),
      otros: [],
      conformeGeneral: true,
      observacion,
    });

  const declarados = async (m: MundoDeOperacion) =>
    (
      await dueno.query<{ actor_persona_id: string; despues: { conDiferencia: boolean } }>(
        "select actor_persona_id, despues from auditoria_empresa where empresa_id = $1 and accion = 'SESION_CAJA_CONTEO_DECLARADO' order by id",
        [m.empresa],
      )
    ).rows;

  const esperados = async (m: MundoDeOperacion, sesionId: string, ctx = m.ctx()) => {
    const resumen = await consultas().resumenDeSesion(ctx, { sesionId });
    const preparado = await consultas().prepararCierre(ctx, { sesionId });
    if (!resumen.ok || !preparado.ok) throw new Error("no se pudo consultar");
    return [
      ...resumen.valor.lineas.map((l) => l.esperado),
      ...preparado.valor.lineas.map((l) => l.esperado),
    ];
  };

  it("apagado (sin fila): lo esperado se ve y se cierra como siempre, sin confirmar nada", async () => {
    const m = await mundo();
    const sesion = await abrirEnCierre(m);
    expect(await esperados(m, sesion)).toEqual([pesos("1000.00"), pesos("1000.00")]);
    expect((await cerrar(m.ctx(), sesion, 1)).ok).toBe(true);
    expect(await declarados(m)).toHaveLength(0);
  });

  it("apagado después de encendido vuelve a lo de siempre", async () => {
    const m = await mundo();
    await interruptor(m, true, 1);
    await interruptor(m, false, 2);
    const sesion = await abrirEnCierre(m);
    expect(await esperados(m, sesion)).toEqual([pesos("1000.00"), pesos("1000.00")]);
  });

  it("encendido: no se ve lo esperado hasta confirmar, y al confirmar se ve con la diferencia", async () => {
    const m = await mundo();
    await interruptor(m, true);
    const sesion = await abrirEnCierre(m);
    expect(await esperados(m, sesion)).toEqual([null, null]);
    const confirmado = await declarar(m.ctx(), sesion, 2);
    expect(confirmado.ok && confirmado.valor.arqueo[0]).toMatchObject({
      esperado: pesos("1000.00"),
      diferencia: pesos("1000.00"),
    });
    expect(await esperados(m, sesion)).toEqual([pesos("1000.00"), pesos("1000.00")]);
  });

  it("cerrar sin confirmar el conteo se rechaza y no escribe", async () => {
    const m = await mundo();
    await interruptor(m, true);
    const sesion = await abrirEnCierre(m);
    expect(await cerrar(m.ctx(), sesion, 1)).toEqual({
      ok: false,
      error: "FALTA_CONFIRMAR_EL_CONTEO",
    });
    const sesiones = await dueno.query("select estado from sesion_caja where id = $1", [sesion]);
    expect(sesiones.rows).toEqual([{ estado: "EN_CIERRE" }]);
  });

  it("se cierra lo confirmado: otro número pide volver a confirmar, y el primer conteo queda", async () => {
    const m = await mundo();
    await interruptor(m, true);
    const sesion = await abrirEnCierre(m);
    expect((await declarar(m.ctx(), sesion, 2)).ok).toBe(true);
    expect(await cerrar(m.ctx(), sesion, 1)).toEqual({ ok: false, error: "CONTEO_CAMBIO" });
    expect((await declarar(m.ctx(), sesion, 1, { vistas: 1 })).ok).toBe(true);
    expect((await cerrar(m.ctx(), sesion, 1)).ok).toBe(true);
    expect((await declarados(m)).map((d) => d.despues.conDiferencia)).toEqual([true, false]);
  });

  it("con diferencia sigue pidiendo explicarla, después de confirmar", async () => {
    const m = await mundo();
    await interruptor(m, true);
    const sesion = await abrirEnCierre(m);
    expect((await declarar(m.ctx(), sesion, 2)).ok).toBe(true);
    expect(await cerrar(m.ctx(), sesion, 2)).toEqual({
      ok: false,
      error: "FALTA_EXPLICAR_LA_DIFERENCIA",
    });
    expect((await cerrar(m.ctx(), sesion, 2, "No sé de dónde sale")).ok).toBe(true);
    // Cerrada: se ve sin volver a confirmar.
    expect(await esperados(m, sesion)).toEqual([pesos("1000.00"), pesos("1000.00")]);
  });

  it("el doble toque en «Confirmar conteo» deja un solo conteo", async () => {
    const m = await mundo();
    await interruptor(m, true);
    const sesion = await abrirEnCierre(m);
    const intento = claveNueva();
    const [uno, dos] = await Promise.all([
      declarar(m.ctx(), sesion, 1, { intento }),
      declarar(m.ctx(), sesion, 1, { intento }),
    ]);
    expect(uno.ok && dos.ok).toBe(true);
    expect([uno, dos].map((r) => r.ok && r.valor.yaEstabaDeclarado).sort()).toEqual([false, true]);
    expect(await declarados(m)).toHaveLength(1);
  });

  it("dos personas confirman a la vez: una es la primera y la otra recibe que los datos cambiaron", async () => {
    const m = await mundo();
    await interruptor(m, true);
    const sesion = await abrirEnCierre(m);
    const otra = await sumarPersona(dueno, m, "ADMINISTRADOR");
    const [uno, dos] = await Promise.all([
      declarar(m.ctx(), sesion, 1),
      declarar(otra(), sesion, 2),
    ]);
    expect([uno.ok, dos.ok].sort()).toEqual([false, true]);
    expect(uno.ok ? dos : uno).toEqual({ ok: false, error: "CONTEO_CAMBIO" });
    expect(await declarados(m)).toHaveLength(1);
  });

  it("cerrar mientras otro confirma: nunca se cierra un conteo que no es el último confirmado", async () => {
    for (let ronda = 0; ronda < 4; ronda++) {
      const m = await mundo();
      await interruptor(m, true);
      const sesion = await abrirEnCierre(m);
      expect((await declarar(m.ctx(), sesion, 1)).ok).toBe(true);
      const [cierre, nuevo] = await Promise.all([
        cerrar(m.ctx(), sesion, 1),
        declarar(m.ctx(), sesion, 2, { vistas: 1 }),
      ]);
      const hay = await declarados(m);
      if (cierre.ok) {
        expect(nuevo).toEqual({ ok: false, error: "SESION_CERRADA" });
        expect(hay).toHaveLength(1);
      } else {
        expect(cierre).toEqual({ ok: false, error: "CONTEO_CAMBIO" });
        expect(nuevo.ok).toBe(true);
        expect(hay).toHaveLength(2);
      }
    }
  });

  it("repetir el cierre ya hecho devuelve lo mismo, y confirmar después de cerrar avisa que está cerrada", async () => {
    const m = await mundo();
    await interruptor(m, true);
    const sesion = await abrirEnCierre(m);
    expect((await declarar(m.ctx(), sesion, 1)).ok).toBe(true);
    expect((await cerrar(m.ctx(), sesion, 1)).ok).toBe(true);
    const repetido = await cerrar(m.ctx(), sesion, 1);
    expect(repetido.ok && repetido.valor.yaEstabaCerrada).toBe(true);
    expect(await declarar(m.ctx(), sesion, 1, { vistas: 1 })).toEqual({
      ok: false,
      error: "SESION_CERRADA",
    });
  });

  it("cancelar y volver a contar pide confirmar otra vez; lo ya confirmado queda", async () => {
    const m = await mundo();
    await interruptor(m, true);
    const sesion = await abrirEnCierre(m);
    expect((await declarar(m.ctx(), sesion, 2)).ok).toBe(true);
    expect((await casos().cancelarCierre(ctxEn(m.ctx(), 4), { sesionId: sesion })).ok).toBe(true);
    expect(await esperados(m, sesion)).toEqual([null, null]);
    expect((await casos().iniciarCierre(ctxEn(m.ctx(), 5), { sesionId: sesion })).ok).toBe(true);
    expect(await cerrar(m.ctx(), sesion, 1)).toEqual({
      ok: false,
      error: "FALTA_CONFIRMAR_EL_CONTEO",
    });
    expect(await declarados(m)).toHaveLength(1);
  });

  it("encenderlo con alguien contando: no se cierra sin confirmar; apagarlo: confirmar avisa que cambió y se cierra como siempre", async () => {
    const m = await mundo();
    const sesion = await abrirEnCierre(m);
    await interruptor(m, true, 1);
    expect(await cerrar(m.ctx(), sesion, 1)).toEqual({
      ok: false,
      error: "FALTA_CONFIRMAR_EL_CONTEO",
    });
    await interruptor(m, false, 2);
    expect(await declarar(m.ctx(), sesion, 1)).toEqual({ ok: false, error: "CONTEO_CAMBIO" });
    expect((await cerrar(m.ctx(), sesion, 1)).ok).toBe(true);
    expect(await declarados(m)).toHaveLength(0);
  });

  it("solo el gerente lo enciende; sin el plan no importa; repetirlo no suma filas y otra empresa no lo ve", async () => {
    const m = await mundo();
    const ajena = await mundo();
    const administrador = await sumarPersona(dueno, m, "ADMINISTRADOR");
    const pedido = { clave: "conteo_ciego", encendido: true, numeroVisto: 0 };
    expect(await configuracion().cambiarInterruptor(administrador(), pedido)).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    const [uno, dos] = await Promise.all([
      configuracion().cambiarInterruptor(m.ctx(), pedido),
      configuracion().cambiarInterruptor(m.ctx(), pedido),
    ]);
    expect(uno.ok && dos.ok).toBe(true);
    const filas = await dueno.query(
      "select encendido from interruptor_de_empresa where empresa_id = $1",
      [m.empresa],
    );
    expect(filas.rows).toEqual([{ encendido: true }]);
    const deLaAjena = await abrirEnCierre(ajena);
    expect(await esperados(ajena, deLaAjena)).toEqual([pesos("1000.00"), pesos("1000.00")]);
  });

  it("no se confirma la caja de otra empresa ni sin permiso", async () => {
    const m = await mundo();
    const ajena = await mundo();
    await interruptor(m, true);
    await interruptor(ajena, true);
    const sesion = await abrirEnCierre(m);
    expect(await declarar(ajena.ctx(), sesion, 1)).toEqual({
      ok: false,
      error: "SESION_NO_ENCONTRADA",
    });
    // El operador de la sucursal puede cerrar su caja, no la que abrió otra persona.
    const sinPermiso = await sumarPersona(dueno, m, "OPERADOR", true);
    expect(await declarar(sinPermiso(), sesion, 1)).toEqual({ ok: false, error: "SIN_PERMISO" });
    expect(await declarados(m)).toHaveLength(0);
  });
});
