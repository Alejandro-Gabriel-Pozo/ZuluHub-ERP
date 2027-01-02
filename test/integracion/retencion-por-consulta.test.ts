import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Capacidad } from "../../src/modulos/reservas/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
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
 * La retención de una habitación por una consulta (0491): vencida no ocupa aunque nadie la haya liberado, viva sí, y
 * dos pedidos a la vez sobre lo vencido dan siempre un ganador y un perdedor. El «ahora» es el del pedido, nunca el de la base.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const HORA = 3_600_000;
const REPETICIONES = 50;
const id = (): string => randomUUID();
const dia = (n: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), n);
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

describe.skipIf(base === null)("retención por consulta", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let consultas: ReturnType<typeof armarConsultasDeReservas>;
  let m: MundoDeReservas;
  let consultaId: string;
  let tipoId: string;

  const valor = <T, E>(r: Resultado<T, E>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  };
  const codigo = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);

  beforeAll(async () => {
    propia = await crearBaseAparte(base as NonNullable<typeof base>);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8);
    casos = armarCasosDeReservas(entorno);
    consultas = armarConsultasDeReservas(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno);
    tipoId = valor(
      await casos.crearTipoDeHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      }),
    ).tipo.id;
    consultaId = await cargarConsulta();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const cargarConsulta = async (): Promise<string> => {
    const consulta = id();
    valor(
      await casos.cargarConsulta(m.ctx(), {
        id: consulta,
        sucursalId: m.sucursal,
        nombre: "Ana Pérez",
        telefono: "299 123",
        entrada: dia(3),
        salida: dia(5),
        adultos: 2,
        menores: 0,
      }),
    );
    return consulta;
  };
  const habitacion = async (): Promise<string> =>
    valor(
      await casos.crearHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Hab"),
        tipoId,
      }),
    ).habitacion.id;
  /** Una retención que vence `horas` desde el «ahora» de la corrida (negativo: ya venció). */
  const retener = async (hab: string, desde: number, horas: number, consulta = consultaId) => {
    const ahora = ahoraDeLaCorrida().getTime();
    const creada = new Date(ahora + Math.min(horas, 0) * HORA - HORA);
    const r = await dueno.query<{ id: string }>(
      `insert into ocupacion_de_agenda (empresa_id, sucursal_id, recurso_id, noches, consulta_id, vence_en, creada_en)
       values ($1, $2, $3, daterange($4::date, $5::date, '[)'), $6, $7, $8) returning id`,
      [
        m.empresa,
        m.sucursal,
        hab,
        dia(desde),
        dia(desde + 2),
        consulta,
        new Date(ahora + horas * HORA),
        creada,
      ],
    );
    return r.rows[0]?.id as string;
  };
  const fila = async (ocupacion: string) =>
    (
      await dueno.query<{ vigente: boolean; motivo_de_liberacion: string | null }>(
        "select vigente, motivo_de_liberacion from ocupacion_de_agenda where id = $1",
        [ocupacion],
      )
    ).rows[0];
  const pedido = (hab: string, desde: number) => ({
    id: id(),
    habitacionId: hab,
    entrada: dia(desde),
    salida: dia(desde + 2),
    titular: "Luis Gómez",
    adultos: 2,
    menores: 0,
  });
  const vigentes = async (hab: string, desde: number) =>
    Number(
      (
        await dueno.query<{ n: string }>(
          "select count(*) as n from ocupacion_de_agenda where recurso_id = $1 and vigente and noches && daterange($2::date, $3::date)",
          [hab, dia(desde), dia(desde + 2)],
        )
      ).rows[0]?.n,
    );
  const libres = async (desde: number, ahora?: Date): Promise<number> => {
    const r = valor(
      await consultas.disponibilidad(m.ctx(ahora), {
        sucursalId: m.sucursal,
        desde: dia(desde),
        hasta: dia(desde + 1),
        tipoId,
      }),
    );
    return r.tipos[0]?.porNoche[0]?.libres ?? 0;
  };

  it("la disponibilidad cuenta libre lo vencido sin liberar y ocupado lo vigente", async () => {
    const [a, b] = [await habitacion(), await habitacion()];
    const antes = await libres(10);
    await retener(a, 10, -1);
    expect(await libres(10)).toBe(antes);
    await retener(b, 10, 5);
    expect(await libres(10)).toBe(antes - 1);
  });

  it("reservar sobre una retención viva se rechaza; sobre una vencida entra y la deja liberada como VENCIDA", async () => {
    const [a, b] = [await habitacion(), await habitacion()];
    const viva = await retener(a, 20, 5);
    expect(codigo(await casos.crearEstadia(m.ctx(), pedido(a, 20)))).toBe("RECURSO_OCUPADO");
    expect(await fila(viva)).toMatchObject({ vigente: true });
    const vencida = await retener(b, 20, -1);
    valor(await casos.crearEstadia(m.ctx(), pedido(b, 20)));
    expect(await fila(vencida)).toEqual({ vigente: false, motivo_de_liberacion: "VENCIDA" });
  });

  it("manda el «ahora» del pedido, igual para leer y para escribir: uno una hora atrás todavía la ve viva", async () => {
    const hab = await habitacion();
    const ocupacion = await retener(hab, 30, -0.5);
    const atrasado = new Date(ahoraDeLaCorrida().getTime() - HORA);
    const conElDeAhora = await libres(30);
    expect(await libres(30, atrasado)).toBe(conElDeAhora - 1);
    expect(codigo(await casos.crearEstadia(m.ctx(atrasado), pedido(hab, 30)))).toBe(
      "RECURSO_OCUPADO",
    );
    expect(await fila(ocupacion)).toMatchObject({ vigente: true });
    valor(await casos.crearEstadia(m.ctx(), pedido(hab, 30)));
  });

  it(`dos altas a la vez sobre una retención vencida (${REPETICIONES} veces): una entra y la otra ve ocupado, nunca pierden las dos`, async () => {
    const hab = await habitacion();
    const resultados: string[] = [];
    for (let i = 0; i < REPETICIONES; i++) {
      const desde = 40 + i * 2;
      const vencida = await retener(hab, desde, -1);
      const dos = await Promise.all([
        casos.crearEstadia(m.ctx(), pedido(hab, desde)),
        casos.crearEstadia(m.ctx(), pedido(hab, desde)),
      ]);
      resultados.push(
        dos
          .map((r) =>
            r.ok ? "entra" : typeof r.error === "string" ? r.error : JSON.stringify(r.error),
          )
          .sort()
          .join("+"),
      );
      expect(await vigentes(hab, desde)).toBe(1);
      expect((await fila(vencida))?.motivo_de_liberacion).toBe("VENCIDA");
    }
    expect([...new Set(resultados)]).toEqual(["RECURSO_OCUPADO+entra"]);
  });

  it(`dos reservas de dos habitaciones en orden cruzado sobre retenciones vencidas (${REPETICIONES} veces): entra una entera y la otra nada`, async () => {
    const [a, b] = [await habitacion(), await habitacion()];
    const resultados: string[] = [];
    for (let i = 0; i < REPETICIONES; i++) {
      const desde = 150 + i * 2;
      await retener(a, desde, -1);
      await retener(b, desde, -1);
      const alta = (habitaciones: string[]) =>
        casos.crearReserva(m.ctx(), {
          id: id(),
          habitaciones: habitaciones.map((h) => pedido(h, desde)),
        });
      const dos = await Promise.all([alta([a, b]), alta([b, a])]);
      resultados.push(
        dos
          .map((r) =>
            r.ok ? "entra" : typeof r.error === "string" ? r.error : JSON.stringify(r.error),
          )
          .sort()
          .join("+"),
      );
      expect([await vigentes(a, desde), await vigentes(b, desde)]).toEqual([1, 1]);
    }
    expect([...new Set(resultados)]).toEqual(["RECURSO_OCUPADO+entra"]);
  });

  it("sin el candado de la habitación, el disparador y la exclusión alcanzan: la segunda transacción espera y choca", async () => {
    const hab = await habitacion();
    const vencida = await retener(hab, 300, -1);
    const otra = new pg.Client({ connectionString: propia.base.dueno });
    await otra.connect();
    const insertar = (c: pg.Client) =>
      c.query(
        `insert into ocupacion_de_agenda (empresa_id, sucursal_id, recurso_id, noches, consulta_id, vence_en, creada_en)
         values ($1, $2, $3, daterange($4::date, $5::date, '[)'), $6, $7, $8)`,
        [
          m.empresa,
          m.sucursal,
          hab,
          dia(300),
          dia(302),
          consultaId,
          new Date(ahoraDeLaCorrida().getTime() + HORA),
          ahoraDeLaCorrida(),
        ],
      );
    try {
      await dueno.query("begin");
      await otra.query("begin");
      await insertar(dueno);
      const segunda = insertar(otra).then(
        () => "entra",
        (error: unknown) => (error as { constraint?: string }).constraint,
      );
      await dueno.query("commit");
      expect(await segunda).toBe("ocupacion_de_agenda_sin_superposicion");
      await otra.query("rollback");
    } finally {
      await otra.end();
    }
    expect(await vigentes(hab, 300)).toBe(1);
    expect((await fila(vencida))?.motivo_de_liberacion).toBe("VENCIDA");
  });

  it("un bloqueo libera lo vencido y se rechaza sobre lo vivo (SUPUESTO, DEC-RES-224)", async () => {
    const [a, b] = [await habitacion(), await habitacion()];
    const bloquear = (hab: string) =>
      casos.crearBloqueo(m.ctx(), {
        id: id(),
        habitacionId: hab,
        desde: dia(270),
        hasta: dia(272),
        motivo: "Pintura",
      });
    const vencida = await retener(a, 270, -1);
    valor(await bloquear(a));
    expect(await fila(vencida)).toMatchObject({ motivo_de_liberacion: "VENCIDA" });
    const viva = await retener(b, 270, 5);
    expect((await bloquear(b)).ok).toBe(false);
    expect(await fila(viva)).toMatchObject({ vigente: true });
  });

  it("la base impide retener más de 168 horas, retener desde una consulta cerrada y cerrar una que retiene", async () => {
    const hab = await habitacion();
    await expect(retener(hab, 280, 168)).rejects.toMatchObject({
      constraint: "ocupacion_vencimiento_ck",
    });
    const cerrada = await cargarConsulta();
    valor(await casos.descartarConsulta(m.ctx(), { consultaId: cerrada, version: 1 }));
    await expect(retener(hab, 280, 5, cerrada)).rejects.toMatchObject({
      constraint: "ocupacion_de_la_consulta",
    });
    const abierta = await cargarConsulta();
    await retener(hab, 280, 5, abierta);
    await expect(
      dueno.query("update consulta set estado = 'DESCARTADA' where id = $1", [abierta]),
    ).rejects.toMatchObject({ constraint: "consulta_cerrada_sin_retencion" });
  });

  it("la reversión FRENA (55000) si hubo retenciones, y no cambia nada", async () => {
    const reversion = await readFile(
      join(CARPETA_DE_MIGRACIONES, "reversiones/0491_revertir_retencion_por_consulta.sql"),
      "utf8",
    );
    await expect(dueno.query(reversion)).rejects.toMatchObject({ code: "55000" });
    await dueno.query("rollback");
    await retener(await habitacion(), 290, 5);
  });
});
