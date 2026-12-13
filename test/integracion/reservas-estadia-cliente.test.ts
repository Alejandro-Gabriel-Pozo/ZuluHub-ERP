import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { REGLAS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import type { Capacidad } from "../../src/modulos/reservas/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { crearPersonaDeBase } from "./fixtures-identidad";
import { comoEmpresa } from "./entorno";
import { personaId } from "../../src/primitivas/identificadores/marca";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import { ANONIMIZAR_PARTE, crearParte } from "./reservas-estadia-cliente-apoyo";
import {
  armarCasosDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";

/**
 * Vincular una estadía con un cliente (Reservas, migración 0178) con una base real y los roles reales: el guard primero, la idempotencia (`YA_ESTABA`: el mismo vínculo no escribe ni audita
 * de nuevo), que el vínculo no se pisa (otra parte: error y nada cambia), el aislamiento entre empresas y el alcance de sucursales (sin filtrar si algo existe), la auditoría sin datos
 * personales y la concurrencia con DOS actores a la vez. Previene: una estadía con dos clientes, un vínculo con un cliente de otra empresa y una constancia que filtre el nombre o el documento.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const id = (): string => randomUUID();
const dia = (desplazamiento: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), desplazamiento);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};
const DOBLE: Capacidad = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 2,
  maximoCamasExtra: 1,
  maximoCunas: 1,
};

describe.skipIf(base === null)("reservas: cliente de la estadía", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let sucursalNorte: string;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8);
    casos = armarCasosDeReservas(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno);
    otra = await crearMundoDeReservas(entornoBase, dueno);
    sucursalNorte = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [m.empresa],
      )
    ).rows[0]?.id as string;
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const filas = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await dueno.query<T>(texto, p)).rows;
  const parteDe = async (estadiaId: string) =>
    (
      await filas<{ parte_id: string | null }>("select parte_id from estadia where id = $1", [
        estadiaId,
      ])
    )[0]?.parte_id;
  const filaDe = async (estadiaId: string) =>
    JSON.stringify((await filas("select * from estadia where id = $1", [estadiaId]))[0]);
  const auditorias = async (estadiaId: string) =>
    Number(
      (
        await filas<{ n: string }>(
          "select count(*) as n from auditoria_empresa where entidad_id = $1 and accion = 'ESTADIA_VINCULADA_CON_CLIENTE'",
          [estadiaId],
        )
      )[0]?.n,
    );
  const valor = <T, E>(r: Resultado<T, E>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  };
  const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);

  const habitacion = async (mundo: MundoDeReservas = m, sucursal = mundo.sucursal) => {
    const t = valor(
      await casos.crearTipoDeHabitacion(mundo.ctx(), {
        id: id(),
        sucursalId: sucursal,
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      }),
    ).tipo.id;
    return valor(
      await casos.crearHabitacion(mundo.ctx(), {
        id: id(),
        sucursalId: sucursal,
        nombre: nombreUnico("Hab"),
        tipoId: t,
      }),
    ).habitacion.id;
  };
  const estadia = async (mundo: MundoDeReservas = m, sucursal = mundo.sucursal) =>
    valor(
      await casos.crearEstadia(mundo.ctx(), {
        id: id(),
        habitacionId: await habitacion(mundo, sucursal),
        entrada: dia(5),
        salida: dia(8),
        titular: "Ana Pérez",
        telefono: "+54 299 123-4567",
        email: "ana@ejemplo.com",
        documentoTipo: "DNI",
        documentoNumero: "30123456",
        adultos: 2,
        menores: 0,
      }),
    ).estadia;
  const vincular = (estadiaId: string, parteId: string, mundo: MundoDeReservas = m) =>
    casos.vincularEstadiaConCliente(mundo.ctx(), { estadiaId, parteId });

  it("vincula una estadía abierta y una cerrada: el cliente queda fijado y la constancia lleva solo identificadores", async () => {
    const abierta = await estadia();
    const cerrada = await estadia();
    valor(await casos.cancelarEstadia(m.ctx(), { estadiaId: cerrada.id, motivo: "Prueba" }));
    const parte = await crearParte(dueno, m);
    expect(valor(await vincular(abierta.id, parte))).toEqual({
      estadiaId: abierta.id,
      yaEstaba: false,
    });
    expect(valor(await vincular(cerrada.id, parte))).toEqual({
      estadiaId: cerrada.id,
      yaEstaba: false,
    });
    expect(await parteDe(abierta.id)).toBe(parte);
    expect(await parteDe(cerrada.id)).toBe(parte);
    const [constancia] = await filas<{
      antes: unknown;
      despues: unknown;
      actor_persona_id: string;
    }>(
      "select antes, despues, actor_persona_id from auditoria_empresa where entidad_id = $1 and accion = 'ESTADIA_VINCULADA_CON_CLIENTE'",
      [abierta.id],
    );
    expect(constancia?.actor_persona_id).toBe(m.persona);
    expect(constancia?.antes).toEqual({ parteId: null });
    expect(constancia?.despues).toEqual({ parteId: parte, sucursalId: m.sucursal });
    // Los datos de la estadía siguen igual: el vínculo no toca nada más.
    const [datos] = await filas<{ titular: string; telefono: string }>(
      "select titular, telefono from estadia where id = $1",
      [abierta.id],
    );
    expect(datos).toEqual({ titular: "Ana Pérez", telefono: "+54 299 123-4567" });
  });

  it("repetir el mismo vínculo devuelve yaEstaba sin escribir ni auditar de nuevo", async () => {
    const e = await estadia();
    const parte = await crearParte(dueno, m);
    valor(await vincular(e.id, parte));
    const antes = await filaDe(e.id);
    expect(valor(await vincular(e.id, parte.toUpperCase()))).toEqual({
      estadiaId: e.id,
      yaEstaba: true,
    });
    expect(valor(await vincular(e.id, parte))).toEqual({ estadiaId: e.id, yaEstaba: true });
    expect(await filaDe(e.id)).toBe(antes);
    expect(await auditorias(e.id)).toBe(1);
  });

  it("vincular con OTRA parte es ESTADIA_CON_OTRO_CLIENTE y no cambia nada", async () => {
    const e = await estadia();
    const una = await crearParte(dueno, m);
    const otraParte = await crearParte(dueno, m);
    valor(await vincular(e.id, una));
    const antes = await filaDe(e.id);
    expect(error(await vincular(e.id, otraParte))).toBe("ESTADIA_CON_OTRO_CLIENTE");
    expect(await filaDe(e.id)).toBe(antes);
    expect(await parteDe(e.id)).toBe(una);
    expect(await auditorias(e.id)).toBe(1);
  });

  it("una parte de otra empresa o inexistente es PARTE_NO_ENCONTRADA, igual para las dos, y la estadía queda sin vincular", async () => {
    const e = await estadia();
    const ajena = await crearParte(dueno, otra);
    expect(error(await vincular(e.id, ajena))).toBe("PARTE_NO_ENCONTRADA");
    expect(error(await vincular(e.id, id()))).toBe("PARTE_NO_ENCONTRADA");
    expect(await parteDe(e.id)).toBeNull();
    expect(await auditorias(e.id)).toBe(0);
  });

  it("una parte ya anonimizada es PARTE_NO_ENCONTRADA: la estadía no se ata a un cliente sin datos (la carrera con la anonimización la cierra la base)", async () => {
    const e = await estadia();
    const anonimizada = await crearParte(dueno, m);
    await dueno.query(ANONIMIZAR_PARTE, [anonimizada]);
    expect(error(await vincular(e.id, anonimizada))).toBe("PARTE_NO_ENCONTRADA");
    expect(await parteDe(e.id)).toBeNull();
    expect(await auditorias(e.id)).toBe(0);
  });

  it("identificadores inválidos; estadía de otra empresa o inexistente: ESTADIA_NO_ENCONTRADA sin filtrar nada", async () => {
    const e = await estadia();
    const parte = await crearParte(dueno, m);
    expect(error(await vincular("x", parte))).toBe("IDENTIFICADOR_INVALIDO");
    expect(error(await vincular(e.id, "x"))).toBe("IDENTIFICADOR_INVALIDO");
    expect(error(await vincular(id(), parte))).toBe("ESTADIA_NO_ENCONTRADA");
    // Otra empresa, con una parte propia: no ve la estadía ajena.
    const parteDeOtra = await crearParte(dueno, otra);
    expect(error(await vincular(e.id, parteDeOtra, otra))).toBe("ESTADIA_NO_ENCONTRADA");
    expect(error(await vincular(e.id, parte, otra))).toBe("ESTADIA_NO_ENCONTRADA");
    expect(await parteDe(e.id)).toBeNull();
    expect(await auditorias(e.id)).toBe(0);
  });

  it("una estadía de una sucursal fuera del alcance de quien la pide no se vincula", async () => {
    const e = await estadia(m, sucursalNorte);
    const parte = await crearParte(dueno, m);
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    expect(
      error(await casos.vincularEstadiaConCliente(operador(), { estadiaId: e.id, parteId: parte })),
    ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    expect(await parteDe(e.id)).toBeNull();
    // Un operador de la sucursal sí puede.
    const propio = await sumarPersonaDeReservas(dueno, m, "OPERADOR", sucursalNorte);
    expect(
      valor(await casos.vincularEstadiaConCliente(propio(), { estadiaId: e.id, parteId: parte }))
        .yaEstaba,
    ).toBe(false);
  });

  it("sin permiso (persona sin rol en la empresa) o con el módulo en desarrollo se rechaza con el motivo del guard y no cambia nada", async () => {
    const e = await estadia();
    const parte = await crearParte(dueno, m);
    // Una persona sin rol en la empresa.
    const sinRol = await crearPersonaDeBase(dueno);
    const contextoSinRol = {
      ...comoEmpresa(m.empresa, personaId(sinRol.id)),
      ahora: ahoraDeLaCorrida(),
    };
    const sinPermiso = await casos.vincularEstadiaConCliente(contextoSinRol, {
      estadiaId: e.id,
      parteId: parte,
    });
    expect(error(sinPermiso)).toBe("MODULO_NO_ACTIVO");
    // El catálogo real tiene `reservas` en desarrollo: nadie opera.
    const enDesarrollo = armarCasosDeReservas(entorno, REGLAS_DE_EMPRESA);
    const rechazo = await enDesarrollo.vincularEstadiaConCliente(m.ctx(), {
      estadiaId: e.id,
      parteId: parte,
    });
    expect(rechazo.ok).toBe(false);
    expect(error(rechazo)).toBe("MODULO_EN_DESARROLLO");
    expect(await parteDe(e.id)).toBeNull();
    expect(await auditorias(e.id)).toBe(0);
  });

  it("dos vínculos a la vez con dos partes distintas: uno gana, el otro recibe el error, queda una sola parte y una sola constancia", async () => {
    for (let ronda = 0; ronda < 3; ronda += 1) {
      const e = await estadia();
      const a = await crearParte(dueno, m);
      const b = await crearParte(dueno, m);
      const [x, y] = await Promise.all([vincular(e.id, a), vincular(e.id, b)]);
      const resultados = [x, y];
      expect(resultados.filter((r) => r.ok)).toHaveLength(1);
      expect(resultados.filter((r) => !r.ok).map(error)).toEqual(["ESTADIA_CON_OTRO_CLIENTE"]);
      const ganadora = x.ok ? a : b;
      expect(await parteDe(e.id)).toBe(ganadora);
      expect(await auditorias(e.id)).toBe(1);
    }
  });

  it("dos vínculos a la vez con la MISMA parte: uno escribe y el otro es yaEstaba, una sola constancia", async () => {
    const e = await estadia();
    const parte = await crearParte(dueno, m);
    const [x, y] = await Promise.all([vincular(e.id, parte), vincular(e.id, parte)]);
    expect([valor(x).yaEstaba, valor(y).yaEstaba].sort()).toEqual([false, true]);
    expect(await auditorias(e.id)).toBe(1);
  });
});
