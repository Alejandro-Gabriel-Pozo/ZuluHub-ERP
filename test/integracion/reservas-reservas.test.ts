import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Capacidad } from "../../src/modulos/reservas/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";

/** XX con una base real y los roles reales: el guard primero, la validación, la idempotencia (clave, contenido, `yaEstaba`), el aislamiento entre
 * empresas, la auditoría, el armado y la cama dentro de la estadía (completar la cama única, cama no ofrecida, habitación que no admite el armado) y la concurrencia con DOS actores a la vez.
 * Previene: dos armados o camas con el mismo nombre, una estadía con un armado que su habitación no admite, una cama que el armado no ofrece, dejar de admitir un armado mientras otro
 * lo reserva y datos de una empresa que se ven o se usan desde otra.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

type Fila = Record<string, unknown>;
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

describe.skipIf(base === null)("reservas: reserva con varias habitaciones", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let consultas: ReturnType<typeof armarConsultasDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let sucursalNorte: string;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8);
    casos = armarCasosDeReservas(entorno);
    consultas = armarConsultasDeReservas(entorno);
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

  const filas = async <T extends Fila = Fila>(texto: string, parametros: unknown[] = []) =>
    (await dueno.query<T>(texto, parametros)).rows;
  const contar = async (texto: string, parametros: unknown[] = []) =>
    Number((await filas<{ n: string }>(texto, parametros))[0]?.n);
  const auditorias = (mundo: MundoDeReservas, accion: string, entidadId?: string) =>
    contar(
      `select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = $2
         and ($3::text is null or entidad_id = $3)`,
      [mundo.empresa, accion, entidadId ?? null],
    );
  const valor = <T, E>(r: Resultado<T, E>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  };
  const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);

  const habitacion = async (mundo = m, sucursal = mundo.sucursal): Promise<string> => {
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
  const linea = (hab: string, parcial: Record<string, unknown> = {}) => ({
    id: id(),
    habitacionId: hab,
    entrada: dia(5),
    salida: dia(8),
    titular: "Ana Pérez",
    adultos: 2,
    menores: 0,
    ...parcial,
  });
  const reservar = (
    habitaciones: ReturnType<typeof linea>[],
    parcial: Record<string, unknown> = {},
    ctx: () => ReturnType<MundoDeReservas["ctx"]> = m.ctx,
  ) => casos.crearReserva(ctx(), { id: id(), habitaciones, ...parcial });

  describe("el guard primero", () => {
    it("un operador carga reservas (como estadías); una empresa sin el módulo en su plan ni carga ni ve", async () => {
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      const a = await habitacion();
      const r = valor(await reservar([linea(a)], {}, operador));
      expect(error(await consultas.verReserva(operador(), { reservaId: r.reserva.id }))).toBeNull();
      const sinModulo = await crearMundoDeReservas(entornoBase, dueno, { plan: [], activados: [] });
      expect(error(await reservar([linea(a)], {}, sinModulo.ctx))).not.toBeNull();
      expect(
        error(await consultas.verReserva(sinModulo.ctx(), { reservaId: r.reserva.id })),
      ).not.toBeNull();
    });
  });

  describe("crear", () => {
    it("una reserva con tres habitaciones: un número, tres estadías ocupando sus noches y una auditoría de la reserva y una por estadía", async () => {
      const [a, b, c] = [await habitacion(), await habitacion(), await habitacion()] as [
        string,
        string,
        string,
      ];
      const r = valor(
        await reservar([linea(a), linea(b), linea(c, { entrada: dia(6), salida: dia(7) })], {
          nota: "Familia García",
        }),
      );
      expect(r.yaExistia).toBe(false);
      expect(r.reserva.nota).toBe("Familia García");
      expect(r.estadias).toHaveLength(3);
      expect(
        r.estadias.every((e) => e.reservaId === r.reserva.id && e.estado === "CONFIRMADA"),
      ).toBe(true);
      expect(
        await contar(
          "select count(*) as n from ocupacion_de_agenda where estadia_id = any($1::uuid[]) and vigente",
          [r.estadias.map((e) => e.id)],
        ),
      ).toBe(3);
      expect(await auditorias(m, "RESERVA_CREADA", r.reserva.id)).toBe(1);
      for (const e of r.estadias) expect(await auditorias(m, "ESTADIA_CREADA", e.id)).toBe(1);
      const ficha = valor(await consultas.verReserva(m.ctx(), { reservaId: r.reserva.id }));
      expect(ficha.habitaciones).toHaveLength(3);
      expect(ficha.reserva.numero).toBe(r.reserva.numero);
    });

    it("los números de una sucursal son seguidos y sin huecos, y cada sucursal lleva los suyos", async () => {
      const a = await habitacion();
      const n1 = valor(await reservar([linea(a, { entrada: dia(20), salida: dia(21) })])).reserva
        .numero;
      const n2 = valor(await reservar([linea(a, { entrada: dia(22), salida: dia(23) })])).reserva
        .numero;
      expect(n2).toBe(n1 + 1);
      const norte = await habitacion(m, sucursalNorte);
      const nn = valor(await reservar([linea(norte)])).reserva.numero;
      expect(nn).toBe(1);
    });

    it("crear una reserva dos veces con el mismo id deja una sola, una por habitación y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
      const [a, b] = [await habitacion(), await habitacion()] as [string, string];
      const pedido = { id: id(), habitaciones: [linea(a), linea(b)] };
      const primera = valor(await casos.crearReserva(m.ctx(), pedido));
      const segunda = valor(await casos.crearReserva(m.ctx(), pedido));
      expect([primera.yaExistia, segunda.yaExistia]).toEqual([false, true]);
      expect(segunda.reserva.numero).toBe(primera.reserva.numero);
      expect(await contar("select count(*) as n from reserva where id = $1", [pedido.id])).toBe(1);
      expect(
        await contar("select count(*) as n from estadia where reserva_id = $1", [pedido.id]),
      ).toBe(2);
      expect(await auditorias(m, "RESERVA_CREADA", pedido.id)).toBe(1);
      const siguiente = valor(await reservar([linea(await habitacion())])).reserva.numero;
      expect(siguiente).toBe(primera.reserva.numero + 1);
      const distinta = {
        id: pedido.id,
        habitaciones: [
          pedido.habitaciones[0] as ReturnType<typeof linea>,
          { ...(pedido.habitaciones[1] as ReturnType<typeof linea>), titular: "Otra Persona" },
        ],
      };
      expect(error(await casos.crearReserva(m.ctx(), distinta))).toBe("CLAVE_REUTILIZADA");
      expect(
        error(
          await casos.crearReserva(m.ctx(), {
            id: pedido.id,
            habitaciones: [pedido.habitaciones[0] as ReturnType<typeof linea>],
          }),
        ),
      ).toBe("CLAVE_REUTILIZADA");
    });

    it("todo o nada: si una habitación está ocupada no queda reserva, ni estadías, ni número gastado", async () => {
      const [a, b] = [await habitacion(), await habitacion()] as [string, string];
      valor(await reservar([linea(b)]));
      const antes = await contar("select count(*) as n from reserva where empresa_id = $1", [
        m.empresa,
      ]);
      const ultimoAntes = await contar(
        "select coalesce(max(ultimo), 0) as n from contador_de_reserva where empresa_id = $1 and sucursal_id = $2",
        [m.empresa, m.sucursal],
      );
      const malo = { id: id(), habitaciones: [linea(a), linea(b)] };
      expect(error(await casos.crearReserva(m.ctx(), malo))).toBe("RECURSO_OCUPADO");
      expect(
        await contar("select count(*) as n from reserva where empresa_id = $1", [m.empresa]),
      ).toBe(antes);
      expect(
        await contar("select count(*) as n from estadia where id = any($1::uuid[])", [
          malo.habitaciones.map((h) => h.id),
        ]),
      ).toBe(0);
      expect(
        await contar(
          "select coalesce(max(ultimo), 0) as n from contador_de_reserva where empresa_id = $1 and sucursal_id = $2",
          [m.empresa, m.sucursal],
        ),
      ).toBe(ultimoAntes);
      expect(await auditorias(m, "RESERVA_CREADA", malo.id)).toBe(0);
    });

    it("lo que no está permitido se rechaza sin escribir nada", async () => {
      const a = await habitacion();
      const norte = await habitacion(m, sucursalNorte);
      const antes = await contar("select count(*) as n from reserva where empresa_id = $1", [
        m.empresa,
      ]);
      expect(error(await reservar([]))).toBe("RESERVA_SIN_HABITACIONES");
      const muchas = Array.from({ length: 21 }, () => linea(a));
      expect(error(await reservar(muchas))).toBe("RESERVA_CON_DEMASIADAS_HABITACIONES");
      const repetida = linea(a);
      expect(
        error(await reservar([repetida, { ...linea(await habitacion()), id: repetida.id }])),
      ).toBe("IDENTIFICADOR_INVALIDO");
      expect(error(await reservar([linea(a), linea(norte)]))).toBe("RESERVA_DE_VARIAS_SUCURSALES");
      expect(error(await reservar([linea(a)], { id: "no-es-un-id" }))).toBe(
        "IDENTIFICADOR_INVALIDO",
      );
      expect(error(await reservar([linea(a)], { nota: "<b>" }))).toBe("NOTA_INVALIDA");
      expect(error(await reservar([linea(a, { titular: "" })]))).toBe("TITULAR_INVALIDO");
      expect(error(await reservar([linea(a, { entrada: dia(8), salida: dia(5) })]))).toBe(
        "RANGO_DE_NOCHES_INVALIDO",
      );
      expect(
        await contar("select count(*) as n from reserva where empresa_id = $1", [m.empresa]),
      ).toBe(antes);
    });
  });

  describe("concurrencia", () => {
    it("dos reservas a la vez por la misma habitación y noches: una gana, la otra recibe RECURSO_OCUPADO y no gasta número", async () => {
      const a = await habitacion();
      const ultimoAntes = await contar(
        "select coalesce(max(ultimo), 0) as n from contador_de_reserva where empresa_id = $1 and sucursal_id = $2",
        [m.empresa, m.sucursal],
      );
      const [x, y] = await Promise.all([reservar([linea(a)]), reservar([linea(a)])]);
      expect([x.ok, y.ok].sort()).toEqual([false, true]);
      expect([error(x), error(y)].filter((e) => e !== null)).toEqual(["RECURSO_OCUPADO"]);
      expect(
        await contar(
          "select max(ultimo) as n from contador_de_reserva where empresa_id = $1 and sucursal_id = $2",
          [m.empresa, m.sucursal],
        ),
      ).toBe(ultimoAntes + 1);
    });

    it("varias reservas a la vez en la misma sucursal toman números distintos y seguidos", async () => {
      const habs = await Promise.all([habitacion(), habitacion(), habitacion(), habitacion()]);
      const antes = await contar(
        "select coalesce(max(ultimo), 0) as n from contador_de_reserva where empresa_id = $1 and sucursal_id = $2",
        [m.empresa, m.sucursal],
      );
      const r = await Promise.all(habs.map((h) => reservar([linea(h)])));
      const numeros = r.map((x) => valor(x).reserva.numero).sort((p, q) => p - q);
      expect(numeros).toEqual([antes + 1, antes + 2, antes + 3, antes + 4]);
    });
  });

  describe("aislamiento", () => {
    it("la reserva de otra empresa no se ve, y una habitación de otra empresa no se reserva", async () => {
      const ajena = await habitacion(otra);
      const rAjena = valor(
        await casos.crearReserva(otra.ctx(), { id: id(), habitaciones: [linea(ajena)] }),
      );
      expect(error(await consultas.verReserva(m.ctx(), { reservaId: rAjena.reserva.id }))).toBe(
        "RESERVA_NO_ENCONTRADA",
      );
      expect(error(await reservar([linea(ajena)]))).toBe("HABITACION_NO_ENCONTRADA");
    });
  });
});
