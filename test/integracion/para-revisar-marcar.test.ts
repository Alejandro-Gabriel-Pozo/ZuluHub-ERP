import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  armarMarcarRevisada,
  crearConsultasDeRevision,
  type EntradaDeMarcarRevisada,
} from "../../src/modulos/revision/publico";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { esperarBloqueo, SesionDePrueba } from "./sesiones";
import { nuevaClave, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * Marcar y desmarcar en «Para revisar» contra una base real. Previene: que el doble clic o dos personas a la vez dejen dos marcas, que alguien
 * revise lo suyo, que la revise quien no puede o desde otra empresa, y que una marca se edite o se borre.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

describe.skipIf(base === null)("Para revisar: marcar y desmarcar", () => {
  let m: MundoDeSalon;
  let e: EscenarioDeVentas;
  let ajena: EscenarioDeVentas;
  let marcar: ReturnType<typeof armarMarcarRevisada>;
  let consultas: ReturnType<typeof crearConsultasDeRevision>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base, {});
    e = await m.escenario();
    ajena = await m.escenario();
    await m.cajaAbierta(e);
    const dependencias = { transacciones: m.entorno, reglas: m.reglas };
    marcar = armarMarcarRevisada(dependencias);
    consultas = crearConsultasDeRevision(dependencias);
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  /** Una excepción hecha por la persona dada (o por el sistema) sobre el fondo inicial de la caja. */
  const excepcion = async (actor: string | null): Promise<string> => {
    const [movimiento] = await m.filas<{ id: string }>(
      "select id from movimiento_caja where empresa_id = $1 limit 1",
      [e.empresa],
    );
    const [fila] = await m.filas<{ id: string }>(
      `insert into auditoria_empresa (empresa_id, actor_persona_id, accion, entidad, entidad_id, despues)
       values ($1, $2, 'CONTROL_EXCEPCION', 'movimiento_caja', $3, '{"control":"caja.efectivo_negativo"}') returning id::text as id`,
      [e.empresa, actor, movimiento?.id],
    );
    return fila?.id as string;
  };
  const pedido = (id: string, cambios: Partial<EntradaDeMarcarRevisada> = {}) => ({
    sucursalId: e.sucursal,
    id,
    revisada: true,
    numeroVisto: 0,
    claveIdempotencia: nuevaClave(),
    ...cambios,
  });
  const contar = async (id: string) => ({
    marcas: await m.contar("select count(*) n from revision_de_excepcion where auditoria_id = $1", [
      id,
    ]),
    constancias: await m.contar(
      "select count(*) n from auditoria_empresa where entidad = 'revision_de_excepcion' and entidad_id = $1",
      [id],
    ),
  });
  const estado = async (id: string) =>
    valorDe(await consultas.paraRevisar(e.gerente, { sucursalId: e.sucursal })).filas.find(
      (f) => f.id === id,
    );

  it("repetir con la misma clave no suma filas ni auditoría", async () => {
    const id = await excepcion(e.operador.personaId);
    const mismo = pedido(id);
    const [a, b] = await Promise.all([marcar(e.gerente, mismo), marcar(e.gerente, mismo)]);
    expect([valorDe(a).yaExistia, valorDe(b).yaExistia].sort()).toEqual([false, true]);
    expect(valorDe(await marcar(e.gerente, mismo))).toEqual({ yaExistia: true });
    expect(await contar(id)).toEqual({ marcas: 1, constancias: 1 });
    expect(await estado(id)).toMatchObject({
      numeroDeRevision: 1,
      revisadaPor: e.gerente.personaId,
    });
    expect(await marcar(e.gerente, { ...mismo, revisada: false, numeroVisto: 1 })).toMatchObject({
      ok: false,
      error: "CLAVE_REUTILIZADA",
    });
  });

  it("dos a la vez dejan una sola marca y la otra recibe un error claro; desmarcar y volver a marcar queda registrado", async () => {
    const id = await excepcion(null);
    const dos = await Promise.all([marcar(e.gerente, pedido(id)), marcar(e.gerente, pedido(id))]);
    expect(dos.filter((r) => r.ok)).toHaveLength(1);
    expect(dos.find((r) => !r.ok)).toMatchObject({ error: "LA_MARCA_CAMBIO" });
    expect(await contar(id)).toEqual({ marcas: 1, constancias: 1 });

    valorDe(await marcar(e.gerente, pedido(id, { revisada: false, numeroVisto: 1 })));
    expect(await estado(id)).toMatchObject({ numeroDeRevision: 2, revisadaPor: null });
    valorDe(await marcar(e.gerente, pedido(id, { numeroVisto: 2 })));
    expect(await contar(id)).toEqual({ marcas: 3, constancias: 3 });
  });

  it("no la revisa quien la hizo, ni quien no tiene permiso, ni desde otra empresa o sucursal", async () => {
    const propia = await excepcion(e.gerente.personaId);
    expect(await marcar(e.gerente, pedido(propia))).toMatchObject({
      error: "NO_PODES_REVISAR_LO_PROPIO",
    });
    const id = await excepcion(null);
    expect(await marcar(e.operador, pedido(id))).toMatchObject({ error: "SIN_PERMISO" });
    expect(await marcar(ajena.gerente, pedido(id))).toMatchObject({ ok: false });
    expect(await marcar(ajena.gerente, pedido(id, { sucursalId: ajena.sucursal }))).toMatchObject({
      error: "EXCEPCION_NO_ENCONTRADA",
    });
    expect(await marcar(e.gerente, pedido(id, { sucursalId: e.otraSucursal }))).toMatchObject({
      error: "EXCEPCION_NO_ENCONTRADA",
    });
    expect(await contar(id)).toEqual({ marcas: 0, constancias: 0 });
  });

  it("los dos registros del límite de crédito (venta y comprobante) se ven con su importe, antes y después de marcarlos", async () => {
    const ticket = randomUUID();
    await m.dueno.query("begin");
    await m.dueno.query("set local session_replication_role = replica");
    await m.dueno.query(
      `insert into ticket (id, empresa_id, sucursal_id, cuenta_id, numero, fecha_negocio, estado, total, ejemplar_vigente, emitido_por, emitido_en)
       values ($1, $2, $3, gen_random_uuid(), 91, current_date, 'ANULADO', 800, 1, $4, now())`,
      [ticket, e.empresa, e.sucursal, e.operador.personaId],
    );
    await m.dueno.query("commit");
    const registrar = async (entidad: string, entidadId: string, despues: object) => {
      const [fila] = await m.filas<{ id: string }>(
        `insert into auditoria_empresa (empresa_id, accion, entidad, entidad_id, despues)
         values ($1, 'CONTROL_EXCEPCION', $2, $3, $4::jsonb) returning id::text as id`,
        [e.empresa, entidad, entidadId, JSON.stringify(despues)],
      );
      return fila?.id as string;
    };
    const venta = await registrar("ticket", ticket, {
      control: "ventas.limite_de_credito",
      exceso: "10.00",
    });
    const comprobante = await registrar("comprobante_cargado_a_cuenta", randomUUID(), {
      control: "ventas.limite_de_credito",
      sucursalId: e.sucursal,
      exceso: "25.00",
    });
    expect(await estado(venta)).toMatchObject({
      tipo: "LIMITE_SUPERADO",
      ticket: 91,
      importe: "10.00",
      revisadaPor: null,
    });
    expect(await estado(comprobante)).toMatchObject({
      tipo: "LIMITE_SUPERADO",
      importe: "25.00",
      revisadaPor: null,
    });
    for (const id of [venta, comprobante]) {
      valorDe(await marcar(e.gerente, pedido(id)));
      expect(await estado(id)).toMatchObject({
        tipo: "LIMITE_SUPERADO",
        revisadaPor: e.gerente.personaId,
      });
    }
  });

  it("lo propio se muestra y se cuenta aparte; lo revisado deja de contar", async () => {
    const pendientes = async () =>
      valorDe(await consultas.paraRevisar(e.gerente, { sucursalId: e.sucursal })).pendientes;
    const antes = await pendientes();
    const propia = await excepcion(e.gerente.personaId);
    const otra = await excepcion(null);
    expect(await pendientes()).toEqual({
      deOtros: antes.deOtros + 1,
      propias: antes.propias + 1,
      hayMas: false,
    });
    expect(await estado(propia)).toMatchObject({ revisadaPor: null });
    valorDe(await marcar(e.gerente, pedido(otra)));
    expect(await pendientes()).toEqual({ ...antes, propias: antes.propias + 1 });
  });

  // Las pruebas de abajo van con el rol real de la aplicación y su contexto firmado: es lo que puede llegar a la base si el servidor se equivoca.
  const conSesion = async <T>(
    quien: ContextoOperativo,
    trabajo: (s: SesionDePrueba) => Promise<T>,
  ): Promise<T> => {
    const sesion = await SesionDePrueba.abrir(m.propia.base, "pedernal_app", quien);
    try {
      return await trabajo(sesion);
    } finally {
      await sesion.cerrar();
    }
  };
  const ALTA = `insert into revision_de_excepcion (empresa_id, auditoria_id, numero, revisada, hecha_por, clave_idempotencia, huella)
    values ($1, $2, $3, $4, $5, $6, $7)`;
  const fila = (
    id: string,
    cambios: Partial<{
      empresa: string;
      numero: number;
      persona: string;
      clave: string;
      huella: string;
    }> = {},
  ): unknown[] => {
    const numero = cambios.numero ?? 1;
    return [
      cambios.empresa ?? e.empresa,
      id,
      numero,
      numero % 2 === 1,
      cambios.persona ?? e.gerente.personaId,
      cambios.clave ?? nuevaClave(),
      cambios.huella ?? "a".repeat(64),
    ];
  };

  it("la base no deja editar, borrar ni truncar una marca", async () => {
    const id = await excepcion(null);
    valorDe(await marcar(e.gerente, pedido(id)));
    await conSesion(e.gerente, async (s) => {
      for (const sql of [
        "update revision_de_excepcion set revisada = false",
        "delete from revision_de_excepcion",
        "truncate revision_de_excepcion",
      ]) {
        expect(await s.intentar(sql)).toMatchObject({ ok: false, codigo: "42501" });
      }
    });
    // Ni el dueño de la base, que sí tiene el privilegio: lo frenan los disparadores.
    for (const sql of [
      "update revision_de_excepcion set revisada = false",
      "delete from revision_de_excepcion",
      "truncate revision_de_excepcion",
    ]) {
      await expect(m.dueno.query(sql)).rejects.toMatchObject({ code: "42501" });
    }
    expect(await contar(id)).toEqual({ marcas: 1, constancias: 1 });
  });

  it("la base frena el salto de número, lo propio, la persona ajena al contexto y lo que no es una excepción", async () => {
    const id = await excepcion(null);
    const propia = await excepcion(e.gerente.personaId);
    const [ajenaId] = await m.filas<{ id: string }>(
      `insert into auditoria_empresa (empresa_id, accion, entidad, entidad_id) values ($1, 'CONTROL_EXCEPCION', 'movimiento_caja', $2) returning id::text as id`,
      [ajena.empresa, id],
    );
    const [comun] = await m.filas<{ id: string }>(
      `insert into auditoria_empresa (empresa_id, accion, entidad, entidad_id) values ($1, 'ALTA_COMUN', 'movimiento_caja', $2) returning id::text as id`,
      [e.empresa, id],
    );
    await conSesion(e.gerente, async (s) => {
      for (const [parametros, restriccion] of [
        [fila(id, { numero: 3 }), "revision_de_excepcion_correlativa"],
        [fila(propia), "revision_de_excepcion_propia"],
        [
          fila(id, { persona: e.operador.personaId as string }),
          "revision_de_excepcion_persona_del_contexto",
        ],
        [fila(ajenaId?.id as string), "revision_de_excepcion_de_la_empresa"],
        [fila(comun?.id as string), "revision_de_excepcion_de_la_empresa"],
      ] as const) {
        expect(await s.intentar(ALTA, [...parametros])).toMatchObject({
          ok: false,
          codigo: "23514",
          restriccion,
        });
      }
      // Con el identificador de la otra empresa la frena la base también: o el disparador o la política.
      expect(
        await s.intentar(ALTA, fila(ajenaId?.id as string, { empresa: ajena.empresa })),
      ).toMatchObject({ ok: false });
      expect(await s.intentar(ALTA, fila(id))).toMatchObject({ ok: true });
      expect(await s.intentar(ALTA, fila(id))).toMatchObject({
        ok: false,
        codigo: "23505",
        restriccion: "revision_de_excepcion_pkey",
      });
    });
  });

  it("la misma clave con otro contenido no entra, ni repetida ni a la vez", async () => {
    const uno = await excepcion(null);
    const dos = await excepcion(null);
    const clave = nuevaClave();
    const primera = await SesionDePrueba.abrir(m.propia.base, "pedernal_app", e.gerente);
    const segunda = await SesionDePrueba.abrir(m.propia.base, "pedernal_app", e.gerente);
    try {
      expect(await primera.intentar(ALTA, fila(uno, { clave }))).toMatchObject({ ok: true });
      const esperando = segunda.directo(ALTA, fila(dos, { clave, huella: "b".repeat(64) }));
      expect(await esperarBloqueo(m.dueno, segunda.pid)).toBe(true);
      expect(await primera.confirmar()).toMatchObject({ ok: true });
      expect(await esperando).toMatchObject({
        ok: false,
        codigo: "23505",
        restriccion: "revision_de_excepcion_clave_uk",
      });
    } finally {
      await primera.cerrar();
      await segunda.cerrar();
    }
    expect((await contar(uno)).marcas + (await contar(dos)).marcas).toBe(1);
  });

  it("marcar y desmarcar a la vez, con claves distintas: entra uno solo y queda la marca coherente", async () => {
    const id = await excepcion(null);
    valorDe(await marcar(e.gerente, pedido(id)));
    const dos = await Promise.all([
      marcar(e.gerente, pedido(id, { revisada: false, numeroVisto: 1 })),
      marcar(e.gerente, pedido(id, { revisada: true, numeroVisto: 0 })),
    ]);
    expect(dos.map((r) => r.ok)).toEqual([true, false]);
    expect(dos[1]).toMatchObject({ error: "LA_MARCA_CAMBIO" });
    expect(await estado(id)).toMatchObject({ numeroDeRevision: 2, revisadaPor: null });
    expect(await contar(id)).toEqual({ marcas: 2, constancias: 2 });
  });

  it("el cambio 1001 se rechaza con un motivo, sin escribir nada", async () => {
    const id = await excepcion(null);
    // Sin los disparadores, para no hacer mil idas: `set local` solo dura esta transacción.
    await m.dueno.query("begin");
    await m.dueno.query("set local session_replication_role = replica");
    await m.dueno.query(
      `insert into revision_de_excepcion (empresa_id, auditoria_id, numero, revisada, hecha_por, clave_idempotencia, huella)
       select $1::uuid, $2::bigint, n, n % 2 = 1, $3::uuid, 'clave-de-carga-' || $2::bigint || '-' || n, repeat('a', 64) from generate_series(1, 1000) n`,
      [e.empresa, id, e.gerente.personaId],
    );
    await m.dueno.query("commit");
    expect(await marcar(e.gerente, pedido(id, { numeroVisto: 1000 }))).toMatchObject({
      ok: false,
      error: "SIN_MAS_CAMBIOS",
    });
    expect(await contar(id)).toEqual({ marcas: 1000, constancias: 0 });
  });
});
