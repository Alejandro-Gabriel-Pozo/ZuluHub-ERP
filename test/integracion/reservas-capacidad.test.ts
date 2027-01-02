import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Capacidad } from "../../src/modulos/reservas/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";

/**
 * El aviso por capacidad y la recomendación de tipo con una base real y el rol `pedernal_app`.
 * Previene: un grupo que no entra guardado sin dejar rastro, un aviso que bloquea, una repetición que duplica, dos altas a la vez sobre la misma habitación y una recomendación de algo ocupado o
 * de otra empresa.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const id = (): string => randomUUID();
const dia = (desplazamiento: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), desplazamiento);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};
const capacidad = (plazas: number): Capacidad => ({
  maximoAdultos: plazas,
  maximoMenores: 1,
  plazas,
  plazasEnCamaCompartida: 0,
  maximoCamasExtra: 1,
  maximoCunas: 0,
});

describe.skipIf(base === null)("reservas: capacidad y recomendación de tipo", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let consultas: ReturnType<typeof armarConsultasDeReservas>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8);
    casos = armarCasosDeReservas(entorno);
    consultas = armarConsultasDeReservas(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const valor = <T, E>(r: Resultado<T, E>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  };
  const mundo = () => crearMundoDeReservas(entornoBase, dueno);
  const tipo = async (m: MundoDeReservas, plazas: number) =>
    valor(
      await casos.crearTipoDeHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico(`Tipo ${plazas}`),
        encuadre: "HOSPEDAJE",
        capacidad: capacidad(plazas),
      }),
    ).tipo.id;
  const habitacion = async (m: MundoDeReservas, tipoId: string) =>
    valor(
      await casos.crearHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Hab"),
        tipoId,
      }),
    ).habitacion.id;
  const alta = (habitacionId: string, adultos: number) => ({
    id: id(),
    habitacionId,
    entrada: dia(1),
    salida: dia(3),
    titular: "Ana Pérez",
    adultos,
    menores: 0,
  });
  const constancias = async (entidadId: string) =>
    (
      await dueno.query<{ accion: string; antes: unknown; despues: Record<string, unknown> }>(
        "select accion, antes, despues from auditoria_empresa where entidad_id = $1 order by creado_en",
        [entidadId],
      )
    ).rows;

  it("guarda el grupo que no entra y deja el aviso con la capacidad en la misma constancia, una sola vez", async () => {
    const m = await mundo();
    const doble = await tipo(m, 2);
    const pedido = alta(await habitacion(m, doble), 4);
    valor(await casos.crearEstadia(m.ctx(), pedido));
    expect(valor(await casos.crearEstadia(m.ctx(), pedido)).yaExistia).toBe(true);
    const todas = await constancias(pedido.id);
    expect(todas).toHaveLength(1);
    expect(todas[0]?.despues).toMatchObject({
      adultos: 4,
      menores: 0,
      excesoDeCapacidad: {
        noche: dia(1),
        tipoId: doble,
        maximoAdultos: 2,
        maximoMenores: 1,
        plazas: 2,
      },
    });
  });

  it("sin exceso no hay aviso; al editar quedan el antes y el después", async () => {
    const m = await mundo();
    const pedido = alta(await habitacion(m, await tipo(m, 2)), 2);
    const { estadia } = valor(await casos.crearEstadia(m.ctx(), pedido));
    const edicion = {
      estadiaId: estadia.id,
      versionEsperada: estadia.version,
      titular: pedido.titular,
      adultos: 3,
      menores: 0,
    };
    valor(await casos.editarEstadia(m.ctx(), edicion));
    expect(valor(await casos.editarEstadia(m.ctx(), edicion)).yaEstaba).toBe(true);
    const todas = await constancias(estadia.id);
    expect(todas.map((c) => c.accion)).toEqual(["ESTADIA_CREADA", "ESTADIA_EDITADA"]);
    expect(todas[0]?.despues).not.toHaveProperty("excesoDeCapacidad");
    expect(todas[1]?.antes).not.toHaveProperty("excesoDeCapacidad");
    expect(todas[1]?.despues).toMatchObject({ adultos: 3, excesoDeCapacidad: { plazas: 2 } });
  });

  it("dos altas a la vez sobre la misma habitación dejan una sola, con un solo aviso", async () => {
    const m = await mundo();
    const h = await habitacion(m, await tipo(m, 2));
    const [a, b] = [alta(h, 4), alta(h, 4)];
    const resultados = await Promise.all([
      casos.crearEstadia(m.ctx(), a),
      casos.crearEstadia(m.ctx(), b),
    ]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect([...(await constancias(a.id)), ...(await constancias(b.id))]).toHaveLength(1);
  });

  it("recomienda el tipo libre con menos sobrante, avisa el exceso y no ofrece lo ocupado ni lo ajeno", async () => {
    const m = await mundo();
    const doble = await tipo(m, 2);
    const triple = await tipo(m, 3);
    const quintuple = await tipo(m, 5);
    const enDoble = await habitacion(m, doble);
    const enTriple = await habitacion(m, triple);
    const enQuintuple = await habitacion(m, quintuple);
    const otra = await mundo();
    await habitacion(otra, await tipo(otra, 3));
    const pedido = (habitacionId?: string) => ({
      sucursalId: m.sucursal,
      entrada: dia(1),
      salida: dia(3),
      adultos: 3,
      menores: 0,
      habitacionId,
    });

    const libre = valor(await consultas.tiposParaElGrupo(m.ctx(), pedido(enDoble)));
    expect(libre.exceso).toMatchObject({ tipoId: doble, plazas: 2 });
    expect(libre.tipos?.map((t) => [t.tipoId, t.habitacionesNecesarias, t.recomendado])).toEqual([
      [triple, 1, true],
      [quintuple, 1, false],
      // Dos dobles harían falta y hay una sola libre.
      [doble, null, false],
    ]);
    expect(libre.tipos?.[0]?.habitacionesLibres).toEqual([enTriple]);

    // Una noche ocupada saca a la habitación de todo el rango.
    valor(await casos.crearEstadia(m.ctx(), { ...alta(enTriple, 1), entrada: dia(2) }));
    const despues = valor(await consultas.tiposParaElGrupo(m.ctx(), pedido(enQuintuple)));
    expect(despues.exceso).toBeNull();
    expect(despues.tipos?.map((t) => t.tipoId)).toEqual([quintuple, doble]);

    const ajena = await consultas.tiposParaElGrupo(otra.ctx(), pedido());
    // Otra empresa pidiendo la sucursal ajena no ve nada.
    expect(valor(ajena).tipos).toEqual([]);
  });

  it("una retención vencida no le saca el tipo al recomendado; una vigente sí", async () => {
    const m = await mundo();
    const triple = await tipo(m, 3);
    const hab = await habitacion(m, triple);
    const consultaId = id();
    valor(
      await casos.cargarConsulta(m.ctx(), {
        id: consultaId,
        sucursalId: m.sucursal,
        nombre: "Ana Pérez",
        telefono: "299 123",
        entrada: dia(1),
        salida: dia(3),
        adultos: 3,
        menores: 0,
      }),
    );
    /** `creadaHace`: la base libera lo vencido contra la `creada_en` de la fila nueva, como con el «ahora» del pedido. */
    const retener = (venceEnHoras: number, creadaHace: number) =>
      dueno.query(
        `insert into ocupacion_de_agenda (empresa_id, sucursal_id, recurso_id, noches, consulta_id, vence_en, creada_en)
         values ($1, $2, $3, daterange($4::date, $5::date), $6, $7, $8)`,
        [
          m.empresa,
          m.sucursal,
          hab,
          dia(1),
          dia(3),
          consultaId,
          new Date(ahoraDeLaCorrida().getTime() + venceEnHoras * 3_600_000),
          new Date(ahoraDeLaCorrida().getTime() - creadaHace * 3_600_000),
        ],
      );
    const recomendados = async () =>
      valor(
        await consultas.tiposParaElGrupo(m.ctx(), {
          sucursalId: m.sucursal,
          entrada: dia(1),
          salida: dia(3),
          adultos: 3,
          menores: 0,
        }),
      ).tipos?.map((t) => t.tipoId);

    await retener(-1, 2);
    expect(await recomendados()).toEqual([triple]);
    // La vencida la libera la base al entrar la vigente.
    await retener(5, 0);
    expect(await recomendados()).toEqual([]);
  });
});
