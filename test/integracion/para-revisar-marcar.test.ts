import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  armarMarcarRevisada,
  crearConsultasDeRevision,
  type EntradaDeMarcarRevisada,
} from "../../src/modulos/revision/publico";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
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

  it("la base no deja editar ni borrar una marca, ni saltear un número", async () => {
    const id = await excepcion(null);
    valorDe(await marcar(e.gerente, pedido(id)));
    for (const sql of [
      "update revision_de_excepcion set revisada = false where auditoria_id = $1",
      "delete from revision_de_excepcion where auditoria_id = $1",
    ]) {
      await expect(m.dueno.query(sql, [id])).rejects.toMatchObject({ code: "42501" });
    }
    await expect(
      m.dueno.query(
        `insert into revision_de_excepcion (empresa_id, auditoria_id, numero, revisada, hecha_por, clave_idempotencia, huella)
         values ($1, $2, 3, true, $3, $4, $5)`,
        [e.empresa, id, e.gerente.personaId, nuevaClave(), "a".repeat(64)],
      ),
    ).rejects.toMatchObject({ code: "23514" });
  });
});
