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
  sumarPersonaDeReservas,
  type MundoDeReservas,
  type TxDeReservasDePrueba,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";

/**
 * Estadías de Reservas (migración 0173) con una base real y los roles reales: el guard primero, la validación, la idempotencia (clave y contenido, `YA_ESTABA`, `SIN_CAMBIOS`), el ciclo
 * (entrada, salida —también anticipada—, cancelación, no se presentó, reprogramación y cambio de habitación con el huésped adentro), el choque contra otra estadía o un bloqueo, la
 * auditoría en la misma transacción, el aislamiento entre empresas, el alcance de sucursales y la concurrencia con DOS actores a la vez.
 * Previene: dos huéspedes en la misma habitación la misma noche, un doble clic que carga dos estadías o dos check-in, una estadía sin sus noches (o al revés) si algo falla a mitad, una salida
 * anticipada que deja la habitación bloqueada para siempre y datos de una empresa que se ven o se cambian desde otra.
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
const DIA_EN_MS = 86_400_000;

const DOBLE: Capacidad = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 2,
  maximoCamasExtra: 1,
  maximoCunas: 1,
};

describe.skipIf(base === null)("reservas: estadías", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let consultas: ReturnType<typeof armarConsultasDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let sucursalNorte: string;
  const fallos = { auditoria: false };

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8, (tx): TxDeReservasDePrueba => ({
      ...tx,
      auditoria: {
        registrar: (e) => {
          if (fallos.auditoria) return Promise.reject(new Error("falla de la auditoría"));
          return tx.auditoria.registrar(e);
        },
      },
    }));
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
  const ocupaciones = (estadiaId: string, soloVigentes = true) =>
    filas<{ noches: string; vigente: boolean; motivo: string | null }>(
      `select noches::text as noches, vigente, motivo_de_liberacion as motivo from ocupacion_de_agenda where estadia_id = $1
        ${soloVigentes ? "and vigente" : ""} order by lower(noches), vigente desc`,
      [estadiaId],
    );
  const estadoDe = async (estadiaId: string) =>
    (await filas<{ estado: string }>("select estado from estadia where id = $1", [estadiaId]))[0]
      ?.estado;
  const valor = <T, E>(r: Resultado<T, E>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  };
  const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);

  /** Una habitación con su tipo, de la sucursal pedida. */
  const habitacion = async (
    mundo: MundoDeReservas = m,
    sucursal = mundo.sucursal,
  ): Promise<string> => {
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
  type PedidoDeCrear = Parameters<typeof casos.crearEstadia>[1];
  const crear = (
    hab: string,
    parcial: Partial<PedidoDeCrear> = {},
    ctx: () => ReturnType<MundoDeReservas["ctx"]> = m.ctx,
  ) =>
    casos.crearEstadia(ctx(), {
      id: id(),
      habitacionId: hab,
      entrada: dia(5),
      salida: dia(8),
      titular: "Ana Pérez",
      adultos: 2,
      menores: 0,
      ...parcial,
    });
  /** El contexto de dentro de `dias` días: para registrar entradas y salidas en su día (las fechas pasadas y futuras se cargan sin problema). */
  const dentroDe = (dias: number) => () =>
    m.ctx(new Date(ahoraDeLaCorrida().getTime() + dias * DIA_EN_MS));

  describe("el guard primero", () => {
    it("un operador hace todo el ciclo (delegable); una empresa sin el módulo en su plan ni carga ni ve", async () => {
      const hab = await habitacion();
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      const e = valor(await crear(hab, { entrada: dia(0), salida: dia(3) }, operador)).estadia;
      expect(
        error(
          await casos.editarEstadia(operador(), {
            estadiaId: e.id,
            versionEsperada: e.version,
            titular: "Ana Gómez",
            adultos: 2,
            menores: 0,
          }),
        ),
      ).toBeNull();
      expect(error(await casos.registrarEntrada(operador(), { estadiaId: e.id }))).toBeNull();
      expect(error(await casos.registrarSalida(operador(), { estadiaId: e.id }))).toBeNull();
      expect(valor(await consultas.listarEstadias(operador())).length).toBeGreaterThan(0);
      const sinModulo = await crearMundoDeReservas(entornoBase, dueno, { plan: [], activados: [] });
      expect(error(await crear(hab, {}, sinModulo.ctx))).not.toBeNull();
      expect(error(await consultas.listarEstadias(sinModulo.ctx()))).not.toBeNull();
    });
  });

  describe("crear", () => {
    it("ocupa las noches [entrada, salida): una ocupación vigente, la estadía confirmada y una auditoría sin datos de contacto", async () => {
      const hab = await habitacion();
      const { estadia, yaExistia } = valor(
        await crear(hab, {
          entrada: dia(5),
          salida: dia(8),
          titular: "  Ana Pérez ",
          telefono: "+54 299 123-4567",
          email: "Ana@Ejemplo.com",
          documentoTipo: "DNI",
          documentoNumero: "30.123.456",
          importePactado: "240000.5",
          nota: "Llega tarde",
        }),
      );
      expect(yaExistia).toBe(false);
      expect(estadia).toMatchObject({
        habitacionId: hab,
        entrada: dia(5),
        salida: dia(8),
        titular: "Ana Pérez",
        telefono: "+54 299 123-4567",
        email: "ana@ejemplo.com",
        documentoTipo: "DNI",
        documentoNumero: "30123456",
        adultos: 2,
        menores: 0,
        importePactado: "240000.50",
        nota: "Llega tarde",
        estado: "CONFIRMADA",
      });
      expect(await ocupaciones(estadia.id)).toEqual([
        { noches: `[${dia(5)},${dia(8)})`, vigente: true, motivo: null },
      ]);
      expect(await auditorias(m, "ESTADIA_CREADA", estadia.id)).toBe(1);
      const constancia = (
        await filas<{ despues: Record<string, unknown> }>(
          "select despues from auditoria_empresa where entidad_id = $1 and accion = 'ESTADIA_CREADA'",
          [estadia.id],
        )
      )[0]?.despues;
      expect(Object.keys(constancia ?? {}).sort()).toEqual(
        [
          "adultos",
          "armadoId",
          "camaId",
          "entrada",
          "estado",
          "habitacionId",
          "importePactado",
          "menores",
          "salida",
          "sucursalId",
        ].sort(),
      );
    });

    it("lo que no está en la lista de permitido se rechaza y no escribe nada", async () => {
      const hab = await habitacion();
      const antes = await contar("select count(*) as n from estadia where empresa_id = $1", [
        m.empresa,
      ]);
      const casosMalos: [string, Partial<PedidoDeCrear>][] = [
        ["IDENTIFICADOR_INVALIDO", { id: "no-es-un-id" }],
        ["IDENTIFICADOR_INVALIDO", { habitacionId: "no-es-un-id" }],
        ["TITULAR_INVALIDO", { titular: "" }],
        ["TITULAR_INVALIDO", { titular: "x".repeat(121) }],
        ["TITULAR_INVALIDO", { titular: "<script>" }],
        ["TITULAR_INVALIDO", { titular: "con\nsalto" }],
        ["CONTACTO_INVALIDO", { telefono: "   " }],
        ["CONTACTO_INVALIDO", { email: "sin-arroba" }],
        ["NOTA_INVALIDA", { nota: "<b>" }],
        ["NOTA_INVALIDA", { nota: "x".repeat(501) }],
        ["DOCUMENTO_INVALIDO", { documentoTipo: "DNI" }],
        ["DOCUMENTO_INVALIDO", { documentoNumero: "30123456" }],
        ["DOCUMENTO_INVALIDO", { documentoTipo: "DNI", documentoNumero: "012" }],
        ["DOCUMENTO_INVALIDO", { documentoTipo: "LC", documentoNumero: "123" }],
        ["PERSONAS_INVALIDAS", { adultos: 0 }],
        ["PERSONAS_INVALIDAS", { menores: -1 }],
        ["PERSONAS_INVALIDAS", { adultos: 1.5 }],
        ["IMPORTE_INVALIDO", { importePactado: "-1" }],
        ["IMPORTE_INVALIDO", { importePactado: "1,5" }],
        ["IMPORTE_INVALIDO", { importePactado: "1.234" }],
        ["FECHA_INVALIDA", { entrada: "2026-02-30" }],
        ["FECHA_INVALIDA", { salida: "mañana" }],
        ["RANGO_DE_NOCHES_INVALIDO", { entrada: dia(5), salida: dia(5) }],
        ["RANGO_DE_NOCHES_INVALIDO", { entrada: dia(8), salida: dia(5) }],
        ["RANGO_DE_NOCHES_INVALIDO", { entrada: dia(5), salida: dia(5 + 367) }],
      ];
      for (const [esperado, parcial] of casosMalos) {
        expect(error(await crear(hab, parcial)), JSON.stringify(parcial)).toBe(esperado);
      }
      expect(
        await contar("select count(*) as n from estadia where empresa_id = $1", [m.empresa]),
      ).toBe(antes);
    });

    it("crear una estadía dos veces con el mismo id deja una sola, una ocupación y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
      const hab = await habitacion();
      const pedido = {
        id: id(),
        habitacionId: hab,
        entrada: dia(10),
        salida: dia(12),
        titular: "Ana Pérez",
        adultos: 2,
        menores: 0,
        importePactado: "100000.00",
      };
      const primero = valor(await casos.crearEstadia(m.ctx(), pedido));
      const segundo = valor(
        await casos.crearEstadia(m.ctx(), { ...pedido, importePactado: "100000" }),
      );
      expect(primero.yaExistia).toBe(false);
      expect(segundo.yaExistia).toBe(true);
      expect(segundo.estadia.id).toBe(pedido.id);
      expect(await contar("select count(*) as n from estadia where id = $1", [pedido.id])).toBe(1);
      expect(await ocupaciones(pedido.id, false)).toHaveLength(1);
      expect(await auditorias(m, "ESTADIA_CREADA", pedido.id)).toBe(1);
      for (const otro of [
        { titular: "Otra Persona" },
        { salida: dia(13) },
        { entrada: dia(9) },
        { adultos: 1 },
        { importePactado: "100000.01" },
        { habitacionId: await habitacion() },
      ]) {
        expect(
          error(await casos.crearEstadia(m.ctx(), { ...pedido, ...otro })),
          JSON.stringify(otro),
        ).toBe("CLAVE_REUTILIZADA");
      }
      expect(await auditorias(m, "ESTADIA_CREADA", pedido.id)).toBe(1);
    });

    it("dos pedidos a la vez con el mismo id (doble clic) dejan una sola estadía y los dos reciben la estadía", async () => {
      const hab = await habitacion();
      const pedido = {
        id: id(),
        habitacionId: hab,
        entrada: dia(20),
        salida: dia(22),
        titular: "Ana Pérez",
        adultos: 2,
        menores: 0,
      };
      const [a, b] = await Promise.all([
        casos.crearEstadia(m.ctx(), pedido),
        casos.crearEstadia(m.ctx(), pedido),
      ]);
      expect([valor(a).yaExistia, valor(b).yaExistia].sort()).toEqual([false, true]);
      expect(await ocupaciones(pedido.id, false)).toHaveLength(1);
      expect(await auditorias(m, "ESTADIA_CREADA", pedido.id)).toBe(1);
    });

    it("una habitación ocupada esas noches no se carga (RECURSO_OCUPADO) y no queda nada a medias; la contigua sí; también contra un bloqueo", async () => {
      const hab = await habitacion();
      valor(await crear(hab, { entrada: dia(5), salida: dia(8) }));
      const choques: [string, string][] = [
        [dia(5), dia(8)],
        [dia(7), dia(9)],
        [dia(4), dia(6)],
        [dia(1), dia(30)],
      ];
      for (const [entrada, salida] of choques) {
        const pedido = id();
        expect(
          error(await crear(hab, { id: pedido, entrada, salida })),
          `${entrada} ${salida}`,
        ).toBe("RECURSO_OCUPADO");
        expect(await contar("select count(*) as n from estadia where id = $1", [pedido])).toBe(0);
        expect(await auditorias(m, "ESTADIA_CREADA", pedido)).toBe(0);
      }
      valor(await crear(hab, { entrada: dia(8), salida: dia(9) }));
      valor(await crear(hab, { entrada: dia(3), salida: dia(5) }));
      // Contra un bloqueo, en los dos sentidos.
      const bloqueada = await habitacion();
      valor(
        await casos.crearBloqueo(m.ctx(), {
          id: id(),
          habitacionId: bloqueada,
          desde: dia(5),
          hasta: dia(8),
          motivo: "Pintura",
        }),
      );
      expect(error(await crear(bloqueada, { entrada: dia(6), salida: dia(9) }))).toBe(
        "RECURSO_OCUPADO",
      );
      const alquilada = await habitacion();
      valor(await crear(alquilada, { entrada: dia(5), salida: dia(8) }));
      expect(
        error(
          await casos.crearBloqueo(m.ctx(), {
            id: id(),
            habitacionId: alquilada,
            desde: dia(7),
            hasta: dia(9),
            motivo: "Pintura",
          }),
        ),
      ).toBe("RECURSO_OCUPADO");
    });

    it("dos estadías distintas a la vez sobre las mismas noches: entra una y la otra recibe RECURSO_OCUPADO; dos habitaciones distintas no se estorban", async () => {
      const hab = await habitacion();
      const [a, b] = await Promise.all([
        crear(hab, { entrada: dia(40), salida: dia(44) }),
        crear(hab, { entrada: dia(42), salida: dia(46) }),
      ]);
      expect([error(a), error(b)].sort()).toEqual(["RECURSO_OCUPADO", null].sort());
      expect(
        await contar(
          "select count(*) as n from ocupacion_de_agenda where recurso_id = $1 and vigente",
          [hab],
        ),
      ).toBe(1);
      expect(await contar("select count(*) as n from estadia where recurso_id = $1", [hab])).toBe(
        1,
      );
      const [h1, h2] = [await habitacion(), await habitacion()];
      const [x, y] = await Promise.all([
        crear(h1, { entrada: dia(40), salida: dia(44) }),
        crear(h2, { entrada: dia(40), salida: dia(44) }),
      ]);
      expect([error(x), error(y)]).toEqual([null, null]);
    });

    it("una habitación dada de baja a esas noches, o que todavía no existía, no se carga; con la baja más adelante, las noches anteriores sí", async () => {
      const hab = await habitacion();
      const h = (
        await filas<{ version: number }>("select version from recurso where id = $1", [hab])
      )[0];
      valor(
        await casos.darDeBajaHabitacion(m.ctx(), {
          habitacionId: hab,
          versionEsperada: h?.version ?? 0,
          desde: dia(10),
        }),
      );
      expect(error(await crear(hab, { entrada: dia(9), salida: dia(12) }))).toBe(
        "HABITACION_DADA_DE_BAJA",
      );
      expect(error(await crear(hab, { entrada: dia(10), salida: dia(12) }))).toBe(
        "HABITACION_DADA_DE_BAJA",
      );
      expect(error(await crear(hab, { entrada: dia(8), salida: dia(10) }))).toBeNull();
      expect(
        error(await crear(await habitacion(), { entrada: dia(-400), salida: dia(-398) })),
      ).toBe("HABITACION_AUN_NO_ACTIVA");
    });

    it("una habitación de otra sucursal fuera del alcance, o de otra empresa, no existe para quien carga", async () => {
      const norte = await habitacion(m, sucursalNorte);
      const operadorDelCentro = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      expect(error(await crear(norte, {}, operadorDelCentro))).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      expect(error(await crear(await habitacion(otra), {}, m.ctx))).toBe(
        "HABITACION_NO_ENCONTRADA",
      );
      expect(await contar("select count(*) as n from estadia where recurso_id = $1", [norte])).toBe(
        0,
      );
    });

    it("si falla la auditoría no queda ni la estadía ni su ocupación (todo o nada)", async () => {
      const hab = await habitacion();
      const pedido = id();
      fallos.auditoria = true;
      try {
        await expect(crear(hab, { id: pedido })).rejects.toThrow("falla de la auditoría");
      } finally {
        fallos.auditoria = false;
      }
      expect(await contar("select count(*) as n from estadia where id = $1", [pedido])).toBe(0);
      expect(
        await contar("select count(*) as n from ocupacion_de_agenda where recurso_id = $1", [hab]),
      ).toBe(0);
      valor(await crear(hab, { id: pedido }));
    });
  });

  describe("editar", () => {
    it("corrige los datos con control de versión; lo mismo que ya tiene es yaEstaba aunque la versión sea vieja; una estadía cerrada no se edita", async () => {
      const hab = await habitacion();
      const e = valor(await crear(hab, { entrada: dia(5), salida: dia(8) })).estadia;
      const nuevo = {
        estadiaId: e.id,
        versionEsperada: e.version,
        titular: "Ana Gómez",
        email: "ana@ejemplo.com",
        adultos: 1,
        menores: 1,
        importePactado: "50000",
        nota: "Cuna",
      };
      const editada = valor(await casos.editarEstadia(m.ctx(), nuevo));
      expect(editada.yaEstaba).toBe(false);
      expect(editada.estadia).toMatchObject({
        titular: "Ana Gómez",
        email: "ana@ejemplo.com",
        adultos: 1,
        menores: 1,
        importePactado: "50000.00",
        nota: "Cuna",
        version: e.version + 1,
      });
      expect(await auditorias(m, "ESTADIA_EDITADA", e.id)).toBe(1);
      // Repetido (clic doble, reintento): no escribe ni audita, aunque la versión sea la vieja.
      const repetida = valor(await casos.editarEstadia(m.ctx(), nuevo));
      expect(repetida.yaEstaba).toBe(true);
      expect(await auditorias(m, "ESTADIA_EDITADA", e.id)).toBe(1);
      // Otra edición con la versión vieja no pisa.
      expect(error(await casos.editarEstadia(m.ctx(), { ...nuevo, titular: "Otra Persona" }))).toBe(
        "VERSION_DESACTUALIZADA",
      );
      expect(
        error(await casos.editarEstadia(m.ctx(), { ...nuevo, titular: "<x>", versionEsperada: 2 })),
      ).toBe("TITULAR_INVALIDO");
      valor(
        await casos.cancelarEstadia(m.ctx(), { estadiaId: e.id, motivo: "Lo pidió el huésped" }),
      );
      expect(
        error(
          await casos.editarEstadia(m.ctx(), {
            ...nuevo,
            titular: "Otra Persona",
            versionEsperada: 99,
          }),
        ),
      ).toBe("ESTADIA_CERRADA");
    });

    it("dos ediciones distintas a la vez con la misma versión: una gana y la otra recibe VERSION_DESACTUALIZADA", async () => {
      const hab = await habitacion();
      const e = valor(await crear(hab)).estadia;
      const [a, b] = await Promise.all([
        casos.editarEstadia(m.ctx(), {
          estadiaId: e.id,
          versionEsperada: e.version,
          titular: "Primera Persona",
          adultos: 2,
          menores: 0,
        }),
        casos.editarEstadia(m.ctx(), {
          estadiaId: e.id,
          versionEsperada: e.version,
          titular: "Segunda Persona",
          adultos: 2,
          menores: 0,
        }),
      ]);
      expect([error(a), error(b)].sort()).toEqual([null, "VERSION_DESACTUALIZADA"].sort());
      expect(await auditorias(m, "ESTADIA_EDITADA", e.id)).toBe(1);
    });
  });

  describe("entrada y salida", () => {
    it("la entrada rige desde el día de la entrada hasta la noche anterior a la salida; registrarla dos veces es yaEstaba (una sola auditoría, también a la vez)", async () => {
      const hab = await habitacion();
      const e = valor(await crear(hab, { entrada: dia(2), salida: dia(4) })).estadia;
      expect(error(await casos.registrarEntrada(m.ctx(), { estadiaId: e.id }))).toBe(
        "ENTRADA_ANTES_DE_FECHA",
      );
      expect(error(await casos.registrarEntrada(dentroDe(4)(), { estadiaId: e.id }))).toBe(
        "ESTADIA_VENCIDA",
      );
      expect(await estadoDe(e.id)).toBe("CONFIRMADA");
      const [x, y] = await Promise.all([
        casos.registrarEntrada(dentroDe(2)(), { estadiaId: e.id }),
        casos.registrarEntrada(dentroDe(2)(), { estadiaId: e.id }),
      ]);
      expect([valor(x).yaEstaba, valor(y).yaEstaba].sort()).toEqual([false, true]);
      expect(await estadoDe(e.id)).toBe("EN_CASA");
      expect(await auditorias(m, "ESTADIA_ENTRADA_REGISTRADA", e.id)).toBe(1);
      expect(
        (await filas("select entrada_registrada_por from estadia where id = $1", [e.id]))[0]?.[
          "entrada_registrada_por"
        ],
      ).toBe(m.persona);
      // Con el huésped adentro ya no se cancela ni se marca que no se presentó.
      expect(
        error(await casos.cancelarEstadia(dentroDe(2)(), { estadiaId: e.id, motivo: "Prueba" })),
      ).toBe("TRANSICION_NO_PERMITIDA");
      expect(error(await casos.marcarNoShow(dentroDe(2)(), { estadiaId: e.id }))).toBe(
        "TRANSICION_NO_PERMITIDA",
      );
    });

    it("registrar la salida dos veces: la segunda devuelve yaEstaba y no escribe ni audita; sin haber entrado no se puede", async () => {
      const hab = await habitacion();
      const e = valor(await crear(hab, { entrada: dia(0), salida: dia(3) })).estadia;
      expect(error(await casos.registrarSalida(m.ctx(), { estadiaId: e.id }))).toBe(
        "TRANSICION_NO_PERMITIDA",
      );
      valor(await casos.registrarEntrada(m.ctx(), { estadiaId: e.id }));
      const hasta = dentroDe(3);
      const primera = valor(await casos.registrarSalida(hasta(), { estadiaId: e.id }));
      const segunda = valor(await casos.registrarSalida(hasta(), { estadiaId: e.id }));
      expect(primera).toMatchObject({ yaEstaba: false, nochesLiberadas: 0 });
      expect(segunda.yaEstaba).toBe(true);
      expect(await estadoDe(e.id)).toBe("FINALIZADA");
      expect(await auditorias(m, "ESTADIA_SALIDA_REGISTRADA", e.id)).toBe(1);
      // Salir a término no libera nada: las tres noches quedan ocupadas (la historia de la estadía).
      expect(await ocupaciones(e.id)).toEqual([
        { noches: `[${dia(0)},${dia(3)})`, vigente: true, motivo: null },
      ]);
    });

    it("la salida anticipada acorta la estadía hasta hoy y libera las noches que sobran para vender; salir el día de la entrada cuenta la primera noche", async () => {
      const hab = await habitacion();
      const e = valor(await crear(hab, { entrada: dia(0), salida: dia(5) })).estadia;
      valor(await casos.registrarEntrada(m.ctx(), { estadiaId: e.id }));
      const salida = valor(await casos.registrarSalida(dentroDe(2)(), { estadiaId: e.id }));
      expect(salida.nochesLiberadas).toBe(3);
      expect(salida.estadia).toMatchObject({
        estado: "FINALIZADA",
        entrada: dia(0),
        salida: dia(2),
      });
      expect(await ocupaciones(e.id)).toEqual([
        { noches: `[${dia(0)},${dia(2)})`, vigente: true, motivo: null },
      ]);
      expect(
        (await ocupaciones(e.id, false)).filter((o) => !o.vigente).map((o) => o.motivo),
      ).toEqual(["SALIDA_ANTICIPADA"]);
      // Las noches liberadas se pueden volver a vender; las vividas, no.
      valor(await crear(hab, { entrada: dia(2), salida: dia(5) }));
      expect(error(await crear(hab, { entrada: dia(1), salida: dia(3) }))).toBe("RECURSO_OCUPADO");
      // Salir el mismo día de la entrada: queda la primera noche.
      const h2 = await habitacion();
      const e2 = valor(await crear(h2, { entrada: dia(0), salida: dia(4) })).estadia;
      valor(await casos.registrarEntrada(m.ctx(), { estadiaId: e2.id }));
      const s2 = valor(await casos.registrarSalida(m.ctx(), { estadiaId: e2.id }));
      expect(s2.estadia.salida).toBe(dia(1));
      expect(s2.nochesLiberadas).toBe(3);
    });
  });

  describe("cancelar y no se presentó", () => {
    it("cancelar libera todas las noches (se pueden volver a vender), exige motivo y repetirlo es yaEstaba", async () => {
      const hab = await habitacion();
      const e = valor(await crear(hab, { entrada: dia(5), salida: dia(8) })).estadia;
      expect(error(await casos.cancelarEstadia(m.ctx(), { estadiaId: e.id, motivo: "" }))).toBe(
        "MOTIVO_INVALIDO",
      );
      expect(error(await casos.cancelarEstadia(m.ctx(), { estadiaId: e.id, motivo: "<x>" }))).toBe(
        "MOTIVO_INVALIDO",
      );
      expect(await estadoDe(e.id)).toBe("CONFIRMADA");
      const primera = valor(
        await casos.cancelarEstadia(m.ctx(), { estadiaId: e.id, motivo: "Lo pidió el huésped" }),
      );
      const segunda = valor(
        await casos.cancelarEstadia(m.ctx(), { estadiaId: e.id, motivo: "Lo pidió el huésped" }),
      );
      expect(primera.yaEstaba).toBe(false);
      expect(segunda.yaEstaba).toBe(true);
      expect(primera.estadia.motivoDeCancelacion).toBe("Lo pidió el huésped");
      expect(await ocupaciones(e.id)).toEqual([]);
      expect(await auditorias(m, "ESTADIA_CANCELADA", e.id)).toBe(1);
      valor(await crear(hab, { entrada: dia(5), salida: dia(8) }));
      // Una cancelada es final: no entra, no sale, no se reprograma.
      expect(error(await casos.registrarEntrada(dentroDe(5)(), { estadiaId: e.id }))).toBe(
        "TRANSICION_NO_PERMITIDA",
      );
    });

    it("dos cancelaciones a la vez: una escribe y la otra ve lo hecho", async () => {
      const hab = await habitacion();
      const e = valor(await crear(hab)).estadia;
      const [a, b] = await Promise.all([
        casos.cancelarEstadia(m.ctx(), { estadiaId: e.id, motivo: "Prueba" }),
        casos.cancelarEstadia(m.ctx(), { estadiaId: e.id, motivo: "Prueba" }),
      ]);
      expect([valor(a).yaEstaba, valor(b).yaEstaba].sort()).toEqual([false, true]);
      expect(await auditorias(m, "ESTADIA_CANCELADA", e.id)).toBe(1);
    });

    it("«no se presentó» recién desde el día de la entrada; libera todas las noches; repetirlo es yaEstaba", async () => {
      const hab = await habitacion();
      const e = valor(await crear(hab, { entrada: dia(2), salida: dia(4) })).estadia;
      expect(error(await casos.marcarNoShow(m.ctx(), { estadiaId: e.id }))).toBe(
        "NO_SHOW_ANTICIPADO",
      );
      const primera = valor(await casos.marcarNoShow(dentroDe(2)(), { estadiaId: e.id }));
      const segunda = valor(await casos.marcarNoShow(dentroDe(2)(), { estadiaId: e.id }));
      expect([primera.yaEstaba, segunda.yaEstaba]).toEqual([false, true]);
      expect(await estadoDe(e.id)).toBe("NO_SHOW");
      expect(await ocupaciones(e.id)).toEqual([]);
      expect(await auditorias(m, "ESTADIA_NO_SHOW", e.id)).toBe(1);
      valor(await crear(hab, { entrada: dia(2), salida: dia(4) }));
    });

    it("«no se presentó» con corte 04:00: hasta las 03:59 del día siguiente solo el gerente; desde las 04:00 también recepción, y dos a la vez dejan una marca", async () => {
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      const administrador = await sumarPersonaDeReservas(dueno, m, "ADMINISTRADOR");
      const corte = (hora: string) =>
        dueno.query("update sucursal set hora_de_corte = $2 where id = $1", [m.sucursal, hora]);
      const local = (d: number, hora: string) => new Date(`${dia(d)}T${hora}:00-03:00`);
      await corte("04:00");
      try {
        const hab = await habitacion();
        const e = valor(await crear(hab, { entrada: dia(2), salida: dia(4) })).estadia;
        const marcar = (quien: typeof operador, ahora: Date) =>
          casos.marcarNoShow(quien(ahora), { estadiaId: e.id });
        // 02:00 del día de la entrada todavía es la jornada anterior: ni gerencia.
        expect(error(await marcar(m.ctx, local(2, "02:00")))).toBe("NO_SHOW_ANTICIPADO");
        for (const ahora of [local(2, "12:00"), local(3, "03:59")]) {
          expect(error(await marcar(operador, ahora))).toBe("SIN_PERMISO");
          expect(error(await marcar(administrador, ahora))).toBe("SIN_PERMISO");
        }
        expect(await estadoDe(e.id)).toBe("CONFIRMADA");
        const [a, b] = await Promise.all([
          marcar(operador, local(3, "04:00")),
          marcar(m.ctx, local(3, "04:00")),
        ]);
        expect([valor(a).yaEstaba, valor(b).yaEstaba].sort()).toEqual([false, true]);
        expect(await auditorias(m, "ESTADIA_NO_SHOW", e.id)).toBe(1);

        const otra = valor(await crear(hab, { entrada: dia(2), salida: dia(4) })).estadia;
        valor(await casos.marcarNoShow(m.ctx(local(3, "03:59")), { estadiaId: otra.id }));
        expect(await estadoDe(otra.id)).toBe("NO_SHOW");
      } finally {
        await corte("00:00");
      }
    });
  });

  describe("reprogramar", () => {
    it("confirmada: cambia fechas y habitación, libera lo anterior y ocupa lo nuevo; pedir lo mismo es yaEstaba aunque la versión sea vieja", async () => {
      const h1 = await habitacion();
      const h2 = await habitacion();
      const e = valor(await crear(h1, { entrada: dia(5), salida: dia(8) })).estadia;
      const pedido = {
        estadiaId: e.id,
        versionEsperada: e.version,
        habitacionId: h2,
        entrada: dia(6),
        salida: dia(10),
      };
      const r = valor(await casos.reprogramarEstadia(m.ctx(), pedido));
      expect(r.yaEstaba).toBe(false);
      expect(r.estadia).toMatchObject({
        habitacionId: h2,
        entrada: dia(6),
        salida: dia(10),
        version: e.version + 1,
      });
      expect(await ocupaciones(e.id)).toEqual([
        { noches: `[${dia(6)},${dia(10)})`, vigente: true, motivo: null },
      ]);
      expect(
        (
          await filas<{ recurso_id: string }>(
            "select recurso_id from ocupacion_de_agenda where estadia_id = $1 and vigente",
            [e.id],
          )
        )[0]?.recurso_id,
      ).toBe(h2);
      expect(
        (await ocupaciones(e.id, false)).filter((o) => !o.vigente).map((o) => o.motivo),
      ).toEqual(["ESTADIA_REPROGRAMADA"]);
      expect(await auditorias(m, "ESTADIA_REPROGRAMADA", e.id)).toBe(1);
      expect(valor(await casos.reprogramarEstadia(m.ctx(), pedido)).yaEstaba).toBe(true);
      expect(await auditorias(m, "ESTADIA_REPROGRAMADA", e.id)).toBe(1);
      // La habitación vieja quedó libre.
      valor(await crear(h1, { entrada: dia(5), salida: dia(8) }));
      expect(
        error(
          await casos.reprogramarEstadia(m.ctx(), {
            ...pedido,
            versionEsperada: 1,
            salida: dia(11),
          }),
        ),
      ).toBe("VERSION_DESACTUALIZADA");
    });

    it("si la habitación nueva está ocupada esas noches, RECURSO_OCUPADO y la estadía queda como estaba (todo o nada)", async () => {
      const h1 = await habitacion();
      const h2 = await habitacion();
      const e = valor(await crear(h1, { entrada: dia(5), salida: dia(8) })).estadia;
      valor(await crear(h2, { entrada: dia(7), salida: dia(9) }));
      expect(
        error(
          await casos.reprogramarEstadia(m.ctx(), {
            estadiaId: e.id,
            versionEsperada: e.version,
            habitacionId: h2,
            entrada: dia(5),
            salida: dia(8),
          }),
        ),
      ).toBe("RECURSO_OCUPADO");
      expect(await ocupaciones(e.id)).toEqual([
        { noches: `[${dia(5)},${dia(8)})`, vigente: true, motivo: null },
      ]);
      expect(await auditorias(m, "ESTADIA_REPROGRAMADA", e.id)).toBe(0);
      expect(
        (await filas("select recurso_id, version from estadia where id = $1", [e.id]))[0],
      ).toMatchObject({ recurso_id: h1, version: e.version });
      // Correr dentro de sus mismas noches (alargar la salida en la misma habitación) no choca con ella misma.
      valor(
        await casos.reprogramarEstadia(m.ctx(), {
          estadiaId: e.id,
          versionEsperada: e.version,
          habitacionId: h1,
          entrada: dia(5),
          salida: dia(9),
        }),
      );
    });

    it("una habitación de otra sucursal, o de otra empresa, no sirve; una estadía cerrada no se reprograma", async () => {
      const h1 = await habitacion();
      const e = valor(await crear(h1)).estadia;
      const pedido = {
        estadiaId: e.id,
        versionEsperada: e.version,
        entrada: dia(5),
        salida: dia(8),
      };
      expect(
        error(
          await casos.reprogramarEstadia(m.ctx(), {
            ...pedido,
            habitacionId: await habitacion(m, sucursalNorte),
          }),
        ),
      ).toBe("HABITACION_DE_OTRA_SUCURSAL");
      expect(
        error(
          await casos.reprogramarEstadia(m.ctx(), {
            ...pedido,
            habitacionId: await habitacion(otra),
          }),
        ),
      ).toBe("HABITACION_NO_ENCONTRADA");
      valor(await casos.cancelarEstadia(m.ctx(), { estadiaId: e.id, motivo: "Prueba" }));
      expect(
        error(
          await casos.reprogramarEstadia(m.ctx(), {
            ...pedido,
            habitacionId: h1,
            salida: dia(9),
            versionEsperada: 99,
          }),
        ),
      ).toBe("ESTADIA_CERRADA");
    });

    it("mudado y se va el mismo día: la salida entra, la estadía queda en la habitación donde durmió, y repetirla o hacerla dos a la vez no duplica", async () => {
      for (const [diaDeMudanza, salidaQueQueda] of [
        [0, 1],
        [2, 2],
      ] as const) {
        const vieja = await habitacion();
        const nueva = await habitacion();
        const e = valor(await crear(vieja, { entrada: dia(0), salida: dia(5) })).estadia;
        const enCasa = valor(await casos.registrarEntrada(m.ctx(), { estadiaId: e.id })).estadia;
        const ahora = dentroDe(diaDeMudanza);
        valor(
          await casos.reprogramarEstadia(ahora(), {
            estadiaId: e.id,
            versionEsperada: enCasa.version,
            habitacionId: nueva,
            entrada: dia(0),
            salida: dia(5),
          }),
        );
        // El día de la entrada la primera noche se cobra en la habitación nueva; después, la última dormida es la de la vieja.
        const donde = diaDeMudanza === 0 ? nueva : vieja;
        const dos = await Promise.all(
          [0, 1].map(async () => casos.registrarSalida(ahora(), { estadiaId: e.id })),
        );
        const hechas = dos.map((r) => valor(r));
        expect(hechas.map((r) => r.yaEstaba).sort()).toEqual([false, true]);
        const repetida = valor(await casos.registrarSalida(ahora(), { estadiaId: e.id }));
        expect(repetida.yaEstaba).toBe(true);
        expect(repetida.estadia).toMatchObject({
          estado: "FINALIZADA",
          habitacionId: donde,
          salida: dia(salidaQueQueda),
        });
        expect(
          await filas(
            "select recurso_id from ocupacion_de_agenda where estadia_id = $1 and vigente",
            [e.id],
          ),
        ).toEqual([{ recurso_id: donde }]);
        expect(
          await filas("select 1 from auditoria_empresa where accion = $1 and entidad_id = $2", [
            "ESTADIA_SALIDA_REGISTRADA",
            e.id,
          ]),
        ).toHaveLength(1);
      }
    });

    it("con el huésped adentro: la entrada no se mueve; se alarga la salida y se cambia de habitación DESDE HOY (las noches vividas quedan donde se vivieron)", async () => {
      const vieja = await habitacion();
      const nueva = await habitacion();
      const e = valor(await crear(vieja, { entrada: dia(0), salida: dia(5) })).estadia;
      const enCasa = valor(await casos.registrarEntrada(m.ctx(), { estadiaId: e.id })).estadia;
      const ahora = dentroDe(2);
      const base = { estadiaId: e.id, versionEsperada: enCasa.version, habitacionId: nueva };
      expect(
        error(
          await casos.reprogramarEstadia(ahora(), { ...base, entrada: dia(1), salida: dia(6) }),
        ),
      ).toBe("ENTRADA_YA_REGISTRADA");
      // Salir antes de hoy no es reprogramar: es registrar la salida.
      expect(
        error(
          await casos.reprogramarEstadia(ahora(), { ...base, entrada: dia(0), salida: dia(2) }),
        ),
      ).toBe("RANGO_DE_NOCHES_INVALIDO");
      const r = valor(
        await casos.reprogramarEstadia(ahora(), { ...base, entrada: dia(0), salida: dia(6) }),
      );
      expect(r.estadia).toMatchObject({
        estado: "EN_CASA",
        habitacionId: nueva,
        entrada: dia(0),
        salida: dia(6),
      });
      const tramos = await filas<{ recurso_id: string; noches: string }>(
        "select recurso_id, noches::text as noches from ocupacion_de_agenda where estadia_id = $1 and vigente order by lower(noches)",
        [e.id],
      );
      expect(tramos).toEqual([
        { recurso_id: vieja, noches: `[${dia(0)},${dia(2)})` },
        { recurso_id: nueva, noches: `[${dia(2)},${dia(6)})` },
      ]);
      const ficha = valor(await consultas.verEstadia(m.ctx(), { estadiaId: e.id }));
      expect(ficha.tramos.map((t) => t.habitacionId)).toEqual([vieja, nueva]);
      // La habitación vieja queda libre desde hoy; las noches vividas, no.
      valor(await crear(vieja, { entrada: dia(2), salida: dia(5) }));
      expect(error(await crear(vieja, { entrada: dia(1), salida: dia(3) }))).toBe(
        "RECURSO_OCUPADO",
      );
      // Y al salir a término, las noches de las dos habitaciones siguen siendo de la estadía.
      const fin = valor(await casos.registrarSalida(dentroDe(6)(), { estadiaId: e.id }));
      expect(fin.estadia.estado).toBe("FINALIZADA");
      expect(await ocupaciones(e.id)).toHaveLength(2);
    });
  });

  describe("las consultas", () => {
    it("la lista filtra por estados y por noches, trae la habitación y no mezcla empresas ni sucursales fuera del alcance", async () => {
      const mundo = await crearMundoDeReservas(entornoBase, dueno);
      const hab = await habitacion(mundo);
      const ctx = mundo.ctx;
      const c = (entrada: string, salida: string) =>
        casos.crearEstadia(ctx(), {
          id: id(),
          habitacionId: hab,
          entrada,
          salida,
          titular: "Ana Pérez",
          adultos: 2,
          menores: 0,
        });
      const a = valor(await c(dia(5), dia(7))).estadia;
      const b = valor(await c(dia(7), dia(9))).estadia;
      valor(await casos.cancelarEstadia(ctx(), { estadiaId: b.id, motivo: "Prueba" }));
      const todas = valor(await consultas.listarEstadias(ctx())).map((f) => f.estadia);
      expect(todas.map((e) => e.id)).toEqual([a.id, b.id]);
      expect(todas[0]).toMatchObject({ noches: 2, estado: "CONFIRMADA" });
      expect(typeof todas[0]?.habitacion).toBe("string");
      expect(
        valor(await consultas.listarEstadias(ctx(), { estados: ["CANCELADA"] })).map(
          (f) => f.estadia.id,
        ),
      ).toEqual([b.id]);
      expect(
        valor(await consultas.listarEstadias(ctx(), { desde: dia(7), hasta: dia(8) })).map(
          (f) => f.estadia.id,
        ),
      ).toEqual([b.id]);
      expect(
        valor(await consultas.listarEstadias(ctx(), { desde: dia(6), hasta: dia(7) })).map(
          (f) => f.estadia.id,
        ),
      ).toEqual([a.id]);
      expect(error(await consultas.listarEstadias(ctx(), { estados: ["OTRA"] }))).toBe(
        "FILTRO_INVALIDO",
      );
      expect(error(await consultas.listarEstadias(ctx(), { desde: "ayer" }))).toBe(
        "FILTRO_INVALIDO",
      );
      expect(error(await consultas.listarEstadias(ctx(), { sucursalId: "x" }))).toBe(
        "IDENTIFICADOR_INVALIDO",
      );
      // Otra empresa no ve nada de ésta, ni la ficha.
      expect(
        valor(await consultas.listarEstadias(otra.ctx())).map((f) => f.estadia.id),
      ).not.toContain(a.id);
      expect(error(await consultas.verEstadia(otra.ctx(), { estadiaId: a.id }))).toBe(
        "ESTADIA_NO_ENCONTRADA",
      );
      expect(error(await consultas.verEstadia(ctx(), { estadiaId: "x" }))).toBe(
        "IDENTIFICADOR_INVALIDO",
      );
      // Una sucursal fuera del alcance del operador.
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      expect(error(await consultas.listarEstadias(operador(), { sucursalId: sucursalNorte }))).toBe(
        "SUCURSAL_FUERA_DE_ALCANCE",
      );
    });
  });

  describe("aislamiento entre empresas", () => {
    it("otra empresa no puede cambiar el ciclo de una estadía ajena (ESTADIA_NO_ENCONTRADA) y no queda ningún cambio", async () => {
      const hab = await habitacion();
      const e = valor(await crear(hab, { entrada: dia(0), salida: dia(3) })).estadia;
      const intrusa = otra.ctx();
      expect(error(await casos.registrarEntrada(intrusa, { estadiaId: e.id }))).toBe(
        "ESTADIA_NO_ENCONTRADA",
      );
      expect(
        error(await casos.cancelarEstadia(intrusa, { estadiaId: e.id, motivo: "Prueba" })),
      ).toBe("ESTADIA_NO_ENCONTRADA");
      expect(error(await casos.marcarNoShow(intrusa, { estadiaId: e.id }))).toBe(
        "ESTADIA_NO_ENCONTRADA",
      );
      expect(error(await casos.registrarSalida(intrusa, { estadiaId: e.id }))).toBe(
        "ESTADIA_NO_ENCONTRADA",
      );
      expect(
        error(
          await casos.editarEstadia(intrusa, {
            estadiaId: e.id,
            versionEsperada: e.version,
            titular: "Intrusa",
            adultos: 1,
            menores: 0,
          }),
        ),
      ).toBe("ESTADIA_NO_ENCONTRADA");
      expect(
        error(
          await casos.reprogramarEstadia(intrusa, {
            estadiaId: e.id,
            versionEsperada: e.version,
            habitacionId: hab,
            entrada: dia(1),
            salida: dia(4),
          }),
        ),
      ).toBe("ESTADIA_NO_ENCONTRADA");
      expect(await estadoDe(e.id)).toBe("CONFIRMADA");
    });
  });
});
