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

/**
 * Armados y camas de Reservas (migración 0175) con una base real y los roles reales: el guard primero, la validación, la idempotencia (clave, contenido, `yaEstaba`), el aislamiento entre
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

describe.skipIf(base === null)("reservas: armados y camas", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let consultas: ReturnType<typeof armarConsultasDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;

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

  const armado = async (mundo = m, plazas = 2, nombre = nombreUnico("Armado")) =>
    valor(await casos.crearArmado(mundo.ctx(), { id: id(), nombre, plazas })).armado;
  const cama = async (mundo = m, nombre = nombreUnico("Cama")) =>
    valor(await casos.crearCama(mundo.ctx(), { id: id(), nombre, descripcion: "2 camas" })).cama;
  /** Una habitación con su tipo (2 plazas). */
  const habitacion = async (mundo = m): Promise<string> => {
    const t = valor(
      await casos.crearTipoDeHabitacion(mundo.ctx(), {
        id: id(),
        sucursalId: mundo.sucursal,
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      }),
    ).tipo.id;
    return valor(
      await casos.crearHabitacion(mundo.ctx(), {
        id: id(),
        sucursalId: mundo.sucursal,
        nombre: nombreUnico("Hab"),
        tipoId: t,
      }),
    ).habitacion.id;
  };
  const admitir = async (hab: string, ...armadoIds: string[]) =>
    valor(await casos.definirArmadosDeLaHabitacion(m.ctx(), { habitacionId: hab, armadoIds }));
  const ofrecer = async (a: string, ...camaIds: string[]) =>
    valor(await casos.definirCamasDelArmado(m.ctx(), { armadoId: a, camaIds }));
  const estadia = (hab: string, parcial: Record<string, unknown> = {}) =>
    casos.crearEstadia(m.ctx(), {
      id: id(),
      habitacionId: hab,
      entrada: dia(5),
      salida: dia(8),
      titular: "Ana Pérez",
      adultos: 2,
      menores: 0,
      ...parcial,
    });

  describe("el guard primero", () => {
    it("un operador solo mira; un gerente administra; una empresa sin el módulo ni mira", async () => {
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      expect(
        error(await casos.crearArmado(operador(), { id: id(), nombre: "Z", plazas: 1 })),
      ).not.toBeNull();
      expect(
        error(await casos.crearCama(operador(), { id: id(), nombre: "Z", descripcion: "" })),
      ).not.toBeNull();
      expect(error(await consultas.listarArmados(operador()))).toBeNull();
      expect(error(await consultas.listarCamas(operador()))).toBeNull();
      const sinModulo = await crearMundoDeReservas(entornoBase, dueno, { plan: [], activados: [] });
      expect(error(await consultas.listarArmados(sinModulo.ctx()))).not.toBeNull();
    });
  });

  describe("armados", () => {
    it("crear un armado dos veces con el mismo id deja uno solo y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
      const pedido = { id: id(), nombre: nombreUnico("Doble"), plazas: 2 };
      const primero = valor(await casos.crearArmado(m.ctx(), pedido));
      const segundo = valor(await casos.crearArmado(m.ctx(), pedido));
      expect([primero.yaExistia, segundo.yaExistia]).toEqual([false, true]);
      expect(await contar("select count(*) as n from armado where id = $1", [pedido.id])).toBe(1);
      expect(await auditorias(m, "ARMADO_CREADO", pedido.id)).toBe(1);
      expect(error(await casos.crearArmado(m.ctx(), { ...pedido, plazas: 3 }))).toBe(
        "CLAVE_REUTILIZADA",
      );
    });

    it("dos altas a la vez con el mismo nombre dejan un solo armado; el nombre no distingue mayúsculas", async () => {
      const nombre = nombreUnico("Triple");
      const r = await Promise.all([
        casos.crearArmado(m.ctx(), { id: id(), nombre, plazas: 3 }),
        casos.crearArmado(m.ctx(), { id: id(), nombre: nombre.toUpperCase(), plazas: 3 }),
      ]);
      expect(r.filter((x) => x.ok)).toHaveLength(1);
      expect(r.map(error).filter((e) => e !== null)).toEqual(["ARMADO_YA_EXISTE"]);
      expect(
        await contar(
          "select count(*) as n from armado where empresa_id = $1 and lower(nombre) = lower($2)",
          [m.empresa, nombre],
        ),
      ).toBe(1);
    });

    it("valida nombre y plazas sin escribir", async () => {
      expect(error(await casos.crearArmado(m.ctx(), { id: id(), nombre: "", plazas: 2 }))).toBe(
        "NOMBRE_INVALIDO",
      );
      expect(error(await casos.crearArmado(m.ctx(), { id: id(), nombre: "<b>", plazas: 2 }))).toBe(
        "NOMBRE_INVALIDO",
      );
      for (const plazas of [0, 100, 1.5, -1]) {
        expect(
          error(await casos.crearArmado(m.ctx(), { id: id(), nombre: nombreUnico("X"), plazas })),
        ).toBe("PLAZAS_INVALIDAS");
      }
      expect(
        error(await casos.crearArmado(m.ctx(), { id: "no-es-id", nombre: "X", plazas: 2 })),
      ).toBe("IDENTIFICADOR_INVALIDO");
    });

    it("editar un armado con el nombre que ya tiene devuelve yaEstaba sin escribir ni auditar, aunque la versión sea vieja", async () => {
      const a = await armado();
      const antes = await auditorias(m, "ARMADO_EDITADO", a.id);
      const r = valor(
        await casos.editarArmado(m.ctx(), {
          armadoId: a.id,
          versionEsperada: 99,
          nombre: a.nombre,
        }),
      );
      expect(r.yaEstaba).toBe(true);
      expect(await auditorias(m, "ARMADO_EDITADO", a.id)).toBe(antes);
      const nuevo = nombreUnico("Otro");
      const editado = valor(
        await casos.editarArmado(m.ctx(), {
          armadoId: a.id,
          versionEsperada: a.version,
          nombre: nuevo,
        }),
      );
      expect(editado.armado.nombre).toBe(nuevo);
      expect(
        error(
          await casos.editarArmado(m.ctx(), {
            armadoId: a.id,
            versionEsperada: a.version,
            nombre: nombreUnico("Viejo"),
          }),
        ),
      ).toBe("VERSION_DESACTUALIZADA");
      expect(await auditorias(m, "ARMADO_EDITADO", a.id)).toBe(antes + 1);
    });

    it("desactivar un armado dos veces: la segunda devuelve yaEstaba y no escribe ni audita", async () => {
      const a = await armado();
      const uno = valor(
        await casos.desactivarArmado(m.ctx(), { armadoId: a.id, versionEsperada: a.version }),
      );
      const dos = valor(
        await casos.desactivarArmado(m.ctx(), { armadoId: a.id, versionEsperada: a.version }),
      );
      expect([uno.yaEstaba, dos.yaEstaba, dos.armado.activo]).toEqual([false, true, false]);
      expect(await auditorias(m, "ARMADO_DESACTIVADO", a.id)).toBe(1);
    });

    it("reactivar un armado dos veces: la segunda devuelve yaEstaba y no escribe ni audita", async () => {
      const a = await armado();
      const off = valor(
        await casos.desactivarArmado(m.ctx(), { armadoId: a.id, versionEsperada: a.version }),
      ).armado;
      const uno = valor(
        await casos.reactivarArmado(m.ctx(), { armadoId: a.id, versionEsperada: off.version }),
      );
      const dos = valor(
        await casos.reactivarArmado(m.ctx(), { armadoId: a.id, versionEsperada: off.version }),
      );
      expect([uno.yaEstaba, dos.yaEstaba, dos.armado.activo]).toEqual([false, true, true]);
      expect(await auditorias(m, "ARMADO_REACTIVADO", a.id)).toBe(1);
    });

    it("un armado de otra empresa no se ve ni se toca", async () => {
      const ajeno = await armado(otra);
      expect(
        error(
          await casos.editarArmado(m.ctx(), {
            armadoId: ajeno.id,
            versionEsperada: 1,
            nombre: "Nuevo",
          }),
        ),
      ).toBe("ARMADO_NO_ENCONTRADO");
      expect(
        error(await casos.desactivarArmado(m.ctx(), { armadoId: ajeno.id, versionEsperada: 1 })),
      ).toBe("ARMADO_NO_ENCONTRADO");
      const lista = valor(await consultas.listarArmados(m.ctx(), { incluirInactivos: true }));
      expect(lista.some((x) => x.armado.id === ajeno.id)).toBe(false);
    });
  });

  describe("camas", () => {
    it("crear una cama dos veces con el mismo id deja una sola y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
      const pedido = { id: id(), nombre: nombreUnico("Queen"), descripcion: "1 cama grande" };
      const a = valor(await casos.crearCama(m.ctx(), pedido));
      const b = valor(await casos.crearCama(m.ctx(), pedido));
      expect([a.yaExistia, b.yaExistia]).toEqual([false, true]);
      expect(await contar("select count(*) as n from cama where id = $1", [pedido.id])).toBe(1);
      expect(await auditorias(m, "CAMA_CREADA", pedido.id)).toBe(1);
      expect(error(await casos.crearCama(m.ctx(), { ...pedido, descripcion: "otra" }))).toBe(
        "CLAVE_REUTILIZADA",
      );
    });

    it("editar una cama con lo que ya tiene devuelve yaEstaba sin escribir ni auditar, aunque la versión sea vieja", async () => {
      const c = await cama();
      const r = valor(
        await casos.editarCama(m.ctx(), {
          camaId: c.id,
          versionEsperada: 99,
          nombre: c.nombre,
          descripcion: c.descripcion,
        }),
      );
      expect(r.yaEstaba).toBe(true);
      expect(await auditorias(m, "CAMA_EDITADA", c.id)).toBe(0);
    });

    it("desactivar una cama dos veces: la segunda devuelve yaEstaba y no escribe ni audita", async () => {
      const c = await cama();
      const uno = valor(
        await casos.desactivarCama(m.ctx(), { camaId: c.id, versionEsperada: c.version }),
      );
      const dos = valor(
        await casos.desactivarCama(m.ctx(), { camaId: c.id, versionEsperada: c.version }),
      );
      expect([uno.yaEstaba, dos.yaEstaba]).toEqual([false, true]);
      expect(await auditorias(m, "CAMA_DESACTIVADA", c.id)).toBe(1);
    });

    it("reactivar una cama dos veces: la segunda devuelve yaEstaba y no escribe ni audita", async () => {
      const c = await cama();
      const off = valor(
        await casos.desactivarCama(m.ctx(), { camaId: c.id, versionEsperada: c.version }),
      ).cama;
      const uno = valor(
        await casos.reactivarCama(m.ctx(), { camaId: c.id, versionEsperada: off.version }),
      );
      const dos = valor(
        await casos.reactivarCama(m.ctx(), { camaId: c.id, versionEsperada: off.version }),
      );
      expect([uno.yaEstaba, dos.yaEstaba]).toEqual([false, true]);
      expect(await auditorias(m, "CAMA_REACTIVADA", c.id)).toBe(1);
    });
  });

  describe("qué camas ofrece un armado y qué armados admite una habitación", () => {
    it("definir las camas de un armado con las que ya ofrece devuelve yaEstaba sin escribir ni auditar", async () => {
      const a = await armado();
      const c1 = await cama();
      const c2 = await cama();
      const primero = await ofrecer(a.id, c1.id, c2.id);
      expect(primero.yaEstaba).toBe(false);
      const antes = await auditorias(m, "ARMADO_CAMAS_DEFINIDAS", a.id);
      const otra2 = await ofrecer(a.id, c2.id, c1.id, c1.id);
      expect(otra2.yaEstaba).toBe(true);
      expect(await auditorias(m, "ARMADO_CAMAS_DEFINIDAS", a.id)).toBe(antes);
      const quitada = await ofrecer(a.id, c1.id);
      expect(quitada.camasQueOfrece).toEqual([c1.id]);
      expect(
        await contar("select count(*) as n from armado_cama where armado_id = $1", [a.id]),
      ).toBe(2);
    });

    it("una cama inactiva o de otra empresa no se puede sumar", async () => {
      const a = await armado();
      const c = await cama();
      valor(await casos.desactivarCama(m.ctx(), { camaId: c.id, versionEsperada: c.version }));
      expect(
        error(await casos.definirCamasDelArmado(m.ctx(), { armadoId: a.id, camaIds: [c.id] })),
      ).not.toBeNull();
      const ajena = await cama(otra);
      expect(
        error(await casos.definirCamasDelArmado(m.ctx(), { armadoId: a.id, camaIds: [ajena.id] })),
      ).toBe("CAMA_NO_ENCONTRADA");
    });

    it("definir los armados de una habitación con los que ya admite devuelve yaEstaba sin escribir ni auditar", async () => {
      const hab = await habitacion();
      const a = await armado();
      expect((await admitir(hab, a.id)).yaEstaba).toBe(false);
      const antes = await auditorias(m, "HABITACION_ARMADOS_DEFINIDOS", hab);
      expect((await admitir(hab, a.id, a.id)).yaEstaba).toBe(true);
      expect(await auditorias(m, "HABITACION_ARMADOS_DEFINIDOS", hab)).toBe(antes);
      const lista = valor(await consultas.armadosDeLasHabitaciones(m.ctx()));
      expect(
        lista.filter((x) => x.habitacionId === hab && x.activa).map((x) => x.armadoId),
      ).toEqual([a.id]);
    });

    it("un armado con más plazas que el tipo de la habitación no se admite", async () => {
      const hab = await habitacion();
      const grande = await armado(m, 4);
      expect(
        error(
          await casos.definirArmadosDeLaHabitacion(m.ctx(), {
            habitacionId: hab,
            armadoIds: [grande.id],
          }),
        ),
      ).toBe("ARMADO_EXCEDE_EL_TIPO");
    });
  });

  describe("el armado y la cama dentro de la estadía", () => {
    it("con un armado que ofrece una sola cama, la cama se completa sola; con varias, queda sin elegir", async () => {
      const hab = await habitacion();
      const unico = await armado();
      const c = await cama();
      await ofrecer(unico.id, c.id);
      const varios = await armado();
      await ofrecer(varios.id, c.id, (await cama()).id);
      await admitir(hab, unico.id, varios.id);
      const a = valor(await estadia(hab, { armadoId: unico.id })).estadia;
      expect([a.armadoId, a.camaId]).toEqual([unico.id, c.id]);
      const b = valor(
        await estadia(hab, { entrada: dia(10), salida: dia(12), armadoId: varios.id }),
      ).estadia;
      expect([b.armadoId, b.camaId]).toEqual([varios.id, null]);
    });

    it("rechaza una cama que el armado no ofrece, un armado que la habitación no admite o inactivo, y una cama sin armado", async () => {
      const hab = await habitacion();
      const a = await armado();
      const c = await cama();
      const otraCama = await cama();
      await ofrecer(a.id, c.id);
      expect(error(await estadia(hab, { armadoId: a.id }))).toBe("HABITACION_NO_ADMITE_ARMADO");
      await admitir(hab, a.id);
      expect(error(await estadia(hab, { armadoId: a.id, camaId: otraCama.id }))).toBe(
        "CAMA_NO_OFRECIDA",
      );
      expect(error(await estadia(hab, { camaId: c.id }))).toBe("CAMA_NO_OFRECIDA");
      expect(error(await estadia(hab, { armadoId: id() }))).toBe("ARMADO_NO_ENCONTRADO");
      valor(await casos.desactivarArmado(m.ctx(), { armadoId: a.id, versionEsperada: a.version }));
      expect(error(await estadia(hab, { armadoId: a.id }))).toBe("ARMADO_INACTIVO");
      expect(
        await contar("select count(*) as n from ocupacion_de_agenda where recurso_id = $1", [hab]),
      ).toBe(0);
    });

    it("repetir el alta con el mismo id y armado devuelve la misma estadía; con otro armado, CLAVE_REUTILIZADA", async () => {
      const hab = await habitacion();
      const a = await armado();
      const c = await cama();
      await ofrecer(a.id, c.id);
      const b = await armado();
      await ofrecer(b.id, c.id);
      await admitir(hab, a.id, b.id);
      const pedido = { id: id(), armadoId: a.id };
      const uno = valor(await estadia(hab, pedido));
      const dos = valor(await estadia(hab, pedido));
      expect([uno.yaExistia, dos.yaExistia]).toEqual([false, true]);
      expect(await contar("select count(*) as n from estadia where id = $1", [pedido.id])).toBe(1);
      expect(error(await estadia(hab, { id: pedido.id, armadoId: b.id }))).toBe(
        "CLAVE_REUTILIZADA",
      );
    });

    it("cambiar el armado y la cama de una estadía a lo que ya tiene devuelve yaEstaba sin escribir ni auditar, aunque la versión sea vieja", async () => {
      const hab = await habitacion();
      const a = await armado();
      const c = await cama();
      await ofrecer(a.id, c.id);
      const b = await armado();
      await ofrecer(b.id, c.id);
      await admitir(hab, a.id, b.id);
      const e = valor(await estadia(hab, { armadoId: a.id })).estadia;
      const igual = valor(
        await casos.cambiarArmadoDeLaEstadia(m.ctx(), {
          estadiaId: e.id,
          versionEsperada: 99,
          armadoId: a.id,
          camaId: c.id,
        }),
      );
      expect(igual.yaEstaba).toBe(true);
      expect(await auditorias(m, "ESTADIA_ARMADO_CAMBIADO", e.id)).toBe(0);
      const cambiada = valor(
        await casos.cambiarArmadoDeLaEstadia(m.ctx(), {
          estadiaId: e.id,
          versionEsperada: e.version,
          armadoId: b.id,
        }),
      );
      expect([cambiada.yaEstaba, cambiada.estadia.armadoId]).toEqual([false, b.id]);
      expect(await auditorias(m, "ESTADIA_ARMADO_CAMBIADO", e.id)).toBe(1);
      expect(
        error(
          await casos.cambiarArmadoDeLaEstadia(m.ctx(), {
            estadiaId: e.id,
            versionEsperada: e.version,
            armadoId: a.id,
          }),
        ),
      ).toBe("VERSION_DESACTUALIZADA");
      const sin = valor(
        await casos.cambiarArmadoDeLaEstadia(m.ctx(), {
          estadiaId: e.id,
          versionEsperada: cambiada.estadia.version,
          armadoId: null,
        }),
      );
      expect([sin.estadia.armadoId, sin.estadia.camaId]).toEqual([null, null]);
    });

    it("no se baja la capacidad de un tipo por debajo de un armado que sus habitaciones admiten; subirla sí", async () => {
      const tipo = valor(
        await casos.crearTipoDeHabitacion(m.ctx(), {
          id: id(),
          sucursalId: m.sucursal,
          nombre: nombreUnico("Tipo"),
          encuadre: "HOSPEDAJE",
          capacidad: DOBLE,
        }),
      ).tipo.id;
      const hab = valor(
        await casos.crearHabitacion(m.ctx(), {
          id: id(),
          sucursalId: m.sucursal,
          nombre: nombreUnico("Hab"),
          tipoId: tipo,
        }),
      ).habitacion.id;
      await admitir(hab, (await armado(m, 2)).id);
      const baja = await casos.cambiarCapacidadDelTipo(m.ctx(), {
        id: id(),
        tipoId: tipo,
        vigenteDesde: dia(30),
        capacidad: { ...DOBLE, plazas: 1, plazasEnCamaCompartida: 1, maximoAdultos: 1 },
      });
      expect(error(baja)).toBe("CAPACIDAD_BAJO_ARMADOS");
      expect(
        error(
          await casos.cambiarCapacidadDelTipo(m.ctx(), {
            id: id(),
            tipoId: tipo,
            vigenteDesde: dia(31),
            capacidad: { ...DOBLE, plazas: 3, maximoAdultos: 3 },
          }),
        ),
      ).toBeNull();
    });

    it("dejar de admitir un armado con una estadía abierta se rechaza, y con estadía cerrada se permite", async () => {
      const hab = await habitacion();
      const a = await armado();
      await admitir(hab, a.id);
      const e = valor(await estadia(hab, { armadoId: a.id })).estadia;
      expect(
        error(
          await casos.definirArmadosDeLaHabitacion(m.ctx(), { habitacionId: hab, armadoIds: [] }),
        ),
      ).toBe("ARMADO_EN_USO_EN_LA_HABITACION");
      valor(await casos.cancelarEstadia(m.ctx(), { estadiaId: e.id, motivo: "se cayó" }));
      expect((await admitir(hab)).armadosQueAdmite).toEqual([]);
    });

    it("concurrencia: cargar una estadía con un armado y dejar de admitirlo a la vez nunca dejan una estadía con un armado no admitido", async () => {
      for (let vuelta = 0; vuelta < 4; vuelta += 1) {
        const hab = await habitacion();
        const a = await armado();
        await admitir(hab, a.id);
        const [alta, baja] = await Promise.all([
          estadia(hab, { armadoId: a.id }),
          casos.definirArmadosDeLaHabitacion(m.ctx(), { habitacionId: hab, armadoIds: [] }),
        ]);
        const huboEstadia = alta.ok;
        const admite = (
          await filas<{ activa: boolean }>(
            "select activa from habitacion_armado where recurso_id = $1 and armado_id = $2",
            [hab, a.id],
          )
        )[0]?.activa;
        if (huboEstadia) {
          // Si la estadía se cargó, la baja o llegó después y se rechazó, o se serializó antes y la estadía no pudo cargarse.
          expect(admite).toBe(true);
          expect(error(baja)).toBe("ARMADO_EN_USO_EN_LA_HABITACION");
        } else {
          expect(error(alta)).toBe("HABITACION_NO_ADMITE_ARMADO");
          expect(admite).toBe(false);
        }
        expect(
          await contar(
            `select count(*) as n from estadia e
               join ocupacion_de_agenda o on o.estadia_id = e.id and o.vigente
               left join habitacion_armado h on h.recurso_id = o.recurso_id and h.armado_id = e.armado_id
              where o.recurso_id = $1 and e.armado_id is not null and coalesce(h.activa, false) = false`,
            [hab],
          ),
        ).toBe(0);
      }
    });
  });

  describe("aislamiento", () => {
    it("el armado o la cama de otra empresa no se usa en una estadía", async () => {
      const hab = await habitacion();
      const ajeno = await armado(otra);
      expect(error(await estadia(hab, { armadoId: ajeno.id }))).toBe("ARMADO_NO_ENCONTRADO");
      expect(
        error(
          await casos.definirArmadosDeLaHabitacion(m.ctx(), {
            habitacionId: hab,
            armadoIds: [ajeno.id],
          }),
        ),
      ).not.toBeNull();
    });
  });
});
