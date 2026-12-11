import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Capacidad } from "../../src/modulos/reservas/publico";
import { LARGO_MAXIMO_DEL_NOMBRE_DE_HABITACION } from "../../src/primitivas/texto/nombre-de-habitacion";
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
  type TxDeReservasDePrueba,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";

/**
 * Habitaciones de Reservas (PR-RES-1) con una base real y los roles reales: el guard primero, la validación, la idempotencia de cada caso (clave y contenido, `SIN_CAMBIOS`,
 * `YA_ESTABA`), el control de versión, el cambio de tipo con su día, la baja con su día, la auditoría en la misma transacción, el aislamiento entre empresas, el alcance y la
 * concurrencia con DOS actores a la vez.
 * Previene: dos habitaciones con el mismo nombre por un doble clic, una habitación sin tipo o con un tipo inactivo, un cambio de tipo que reescribe días pasados y datos de una
 * empresa que se ven desde otra.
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

describe.skipIf(base === null)("reservas: habitaciones", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let consultas: ReturnType<typeof armarConsultasDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let otraSucursal: string;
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
    otraSucursal = (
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
  const tipo = async (mundo: MundoDeReservas = m, sucursal = mundo.sucursal) =>
    valor(
      await casos.crearTipoDeHabitacion(mundo.ctx(), {
        id: id(),
        sucursalId: sucursal,
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      }),
    ).tipo.id;
  const crear = (
    tipoId: string,
    parcial: Partial<Parameters<typeof casos.crearHabitacion>[1]> = {},
    ctx: () => ReturnType<MundoDeReservas["ctx"]> = m.ctx,
  ) =>
    casos.crearHabitacion(ctx(), {
      id: id(),
      sucursalId: m.sucursal,
      nombre: nombreUnico("Hab"),
      tipoId,
      ...parcial,
    });

  describe("el guard primero", () => {
    it("un operador no crea, edita, cambia de tipo, da de baja ni reactiva (SIN_PERMISO), pero ve la lista", async () => {
      const t = await tipo();
      const h = valor(await crear(t)).habitacion;
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      expect(error(await crear(t, {}, operador))).toBe("SIN_PERMISO");
      expect(
        error(
          await casos.editarHabitacion(operador(), {
            habitacionId: h.id,
            versionEsperada: h.version,
            nombre: nombreUnico("Otra"),
            horaEntrada: "13:00",
            horaSalida: "11:00",
          }),
        ),
      ).toBe("SIN_PERMISO");
      expect(
        error(
          await casos.moverHabitacionDeTipo(operador(), {
            id: id(),
            habitacionId: h.id,
            tipoId: await tipo(),
            vigenteDesde: dia(3),
          }),
        ),
      ).toBe("SIN_PERMISO");
      expect(
        error(
          await casos.darDeBajaHabitacion(operador(), {
            habitacionId: h.id,
            versionEsperada: h.version,
            desde: dia(5),
          }),
        ),
      ).toBe("SIN_PERMISO");
      expect(
        error(
          await casos.reactivarHabitacion(operador(), {
            habitacionId: h.id,
            versionEsperada: h.version,
          }),
        ),
      ).toBe("SIN_PERMISO");
      const lista = valor(await consultas.listarHabitaciones(operador(), {}));
      expect(lista.some((x) => x.habitacion.id === h.id)).toBe(true);
    });
  });

  describe("crear", () => {
    it("crea la habitación desde hoy con su tipo, las horas por defecto y una auditoría", async () => {
      const t = await tipo();
      const nombre = "101";
      const r = valor(await crear(t, { nombre }));
      expect(r.yaExistia).toBe(false);
      expect(r.habitacion).toMatchObject({
        nombre,
        horaEntrada: "14:00",
        horaSalida: "10:00",
        activoDesde: dia(0),
        inactivoDesde: null,
      });
      expect(r.tipo).toMatchObject({
        habitacionId: r.habitacion.id,
        tipoId: t,
        vigenteDesde: dia(0),
      });
      expect(await auditorias(m, "HABITACION_CREADA", r.habitacion.id)).toBe(1);
      const conHoras = valor(await crear(t, { horaEntrada: "15:30", horaSalida: "09:00" }));
      expect(conHoras.habitacion).toMatchObject({ horaEntrada: "15:30", horaSalida: "09:00" });
    });

    it("rechaza los datos inválidos antes de escribir", async () => {
      const t = await tipo();
      expect(error(await crear(t, { id: "x" }))).toBe("IDENTIFICADOR_INVALIDO");
      expect(error(await crear("x"))).toBe("IDENTIFICADOR_INVALIDO");
      expect(error(await crear(t, { nombre: " " }))).toBe("NOMBRE_INVALIDO");
      expect(
        error(await crear(t, { nombre: "9".repeat(LARGO_MAXIMO_DEL_NOMBRE_DE_HABITACION + 1) })),
      ).toBe("NOMBRE_INVALIDO");
      expect(error(await crear(t, { horaEntrada: "25:00" }))).toBe("HORA_INVALIDA");
      expect(error(await crear(t, { horaSalida: "9" }))).toBe("HORA_INVALIDA");
      expect(error(await crear(randomUUID()))).toBe("TIPO_NO_ENCONTRADO");
      expect(error(await crear(await tipo(m, otraSucursal)))).toBe("TIPO_NO_ENCONTRADO");
    });

    it("el nombre es único en la sucursal sin distinguir mayúsculas", async () => {
      const t = await tipo();
      const nombre = nombreUnico("Cabaña");
      valor(await crear(t, { nombre }));
      expect(error(await crear(t, { nombre: nombre.toUpperCase() }))).toBe("HABITACION_YA_EXISTE");
      expect(
        valor(await crear(t, { nombre: nombre.replace("ñ", "n") })).habitacion.nombre,
      ).not.toBe(nombre);
      const enOtra = await tipo(m, otraSucursal);
      expect(
        valor(await crear(enOtra, { nombre, sucursalId: otraSucursal })).habitacion.nombre,
      ).toBe(nombre);
    });

    it("crear una habitación dos veces con el mismo id deja una sola, con un tipo y una auditoría, y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
      const t = await tipo();
      const pedido = { id: id(), sucursalId: m.sucursal, nombre: nombreUnico("Hab"), tipoId: t };
      const primera = valor(await casos.crearHabitacion(m.ctx(), pedido));
      const segunda = valor(await casos.crearHabitacion(m.ctx(), pedido));
      expect(segunda.yaExistia).toBe(true);
      expect(segunda.habitacion).toEqual(primera.habitacion);
      expect(await contar("select count(*) as n from recurso where id = $1", [pedido.id])).toBe(1);
      expect(
        await contar("select count(*) as n from categoria_del_recurso where recurso_id = $1", [
          pedido.id,
        ]),
      ).toBe(1);
      expect(await auditorias(m, "HABITACION_CREADA", pedido.id)).toBe(1);
      expect(error(await casos.crearHabitacion(m.ctx(), { ...pedido, horaEntrada: "12:00" }))).toBe(
        "CLAVE_REUTILIZADA",
      );
    });

    it("si la auditoría falla no queda nada: ni la habitación ni su tipo", async () => {
      const t = await tipo();
      const pedidoId = id();
      fallos.auditoria = true;
      try {
        await expect(crear(t, { id: pedidoId })).rejects.toThrow("falla de la auditoría");
      } finally {
        fallos.auditoria = false;
      }
      expect(await contar("select count(*) as n from recurso where id = $1", [pedidoId])).toBe(0);
      expect(
        await contar("select count(*) as n from categoria_del_recurso where recurso_id = $1", [
          pedidoId,
        ]),
      ).toBe(0);
    });

    it("dos altas a la vez con el mismo nombre dejan una habitación; la otra recibe HABITACION_YA_EXISTE", async () => {
      const t = await tipo();
      const nombre = nombreUnico("Carrera");
      const [a, b] = await Promise.all([crear(t, { nombre }), crear(t, { nombre })]);
      expect([error(a), error(b)].sort()).toEqual(["HABITACION_YA_EXISTE", null].sort());
      expect(
        await contar(
          "select count(*) as n from recurso where empresa_id = $1 and lower(nombre) = lower($2)",
          [m.empresa, nombre],
        ),
      ).toBe(1);
    });
    it("«CABAÑA 1» y «cabaña 1» a la vez: una sola habitación; la otra alta recibe HABITACION_YA_EXISTE", async () => {
      const t = await tipo();
      const nombre = nombreUnico("Cabaña");
      const [a, b] = await Promise.all([
        crear(t, { nombre: nombre.toLocaleUpperCase("es-AR") }),
        crear(t, { nombre: nombre.toLocaleLowerCase("es-AR") }),
      ]);
      expect([error(a), error(b)].sort()).toEqual(["HABITACION_YA_EXISTE", null].sort());
      expect(
        await contar(
          "select count(*) as n from recurso where empresa_id = $1 and nombre COLLATE sucursal_nombre_ci = $2",
          [m.empresa, nombre],
        ),
      ).toBe(1);
    });

    it("el mismo pedido dos veces a la vez deja una habitación, con un tipo y una auditoría", async () => {
      const pedido = {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Doble clic"),
        tipoId: await tipo(),
      };
      const [a, b] = await Promise.all([
        casos.crearHabitacion(m.ctx(), pedido),
        casos.crearHabitacion(m.ctx(), pedido),
      ]);
      expect(a.ok || b.ok).toBe(true);
      expect(await contar("select count(*) as n from recurso where id = $1", [pedido.id])).toBe(1);
      expect(
        await contar("select count(*) as n from categoria_del_recurso where recurso_id = $1", [
          pedido.id,
        ]),
      ).toBe(1);
      expect(await auditorias(m, "HABITACION_CREADA", pedido.id)).toBe(1);
    });
  });

  describe("editar", () => {
    it("edita nombre y horas con la versión esperada; con una versión vieja, VERSION_DESACTUALIZADA", async () => {
      const h = valor(await crear(await tipo())).habitacion;
      const r = valor(
        await casos.editarHabitacion(m.ctx(), {
          habitacionId: h.id,
          versionEsperada: h.version,
          nombre: nombreUnico("Renombrada"),
          horaEntrada: "12:00",
          horaSalida: "11:00",
        }),
      );
      expect(r).toMatchObject({
        yaEstaba: false,
        habitacion: { horaEntrada: "12:00", version: h.version + 1 },
      });
      expect(await auditorias(m, "HABITACION_EDITADA", h.id)).toBe(1);
      expect(
        error(
          await casos.editarHabitacion(m.ctx(), {
            habitacionId: h.id,
            versionEsperada: h.version,
            nombre: nombreUnico("Vieja"),
            horaEntrada: "12:00",
            horaSalida: "11:00",
          }),
        ),
      ).toBe("VERSION_DESACTUALIZADA");
    });

    it("editar una habitación con lo que ya tiene devuelve yaEstaba sin escribir ni auditar, aunque la versión sea vieja", async () => {
      const h = valor(await crear(await tipo())).habitacion;
      const pedido = {
        habitacionId: h.id,
        versionEsperada: h.version,
        nombre: nombreUnico("Una vez"),
        horaEntrada: "13:00",
        horaSalida: "10:00",
      };
      const editada = valor(await casos.editarHabitacion(m.ctx(), pedido)).habitacion;
      const otraVez = valor(await casos.editarHabitacion(m.ctx(), pedido));
      expect(otraVez.yaEstaba).toBe(true);
      expect(otraVez.habitacion).toEqual(editada);
      expect(await auditorias(m, "HABITACION_EDITADA", h.id)).toBe(1);
    });
  });

  describe("cambiar de tipo", () => {
    it("el tipo nuevo rige desde su día; el de hoy sigue y la lista muestra los dos", async () => {
      const t1 = await tipo();
      const t2 = await tipo();
      const h = valor(await crear(t1)).habitacion;
      const r = valor(
        await casos.moverHabitacionDeTipo(m.ctx(), {
          id: id(),
          habitacionId: h.id,
          tipoId: t2,
          vigenteDesde: dia(4),
        }),
      );
      expect(r).toMatchObject({ yaExistia: false, tipo: { tipoId: t2, vigenteDesde: dia(4) } });
      const fila = valor(await consultas.listarHabitaciones(m.ctx(), {})).find(
        (x) => x.habitacion.id === h.id,
      );
      expect(fila?.tipo?.tipoId).toBe(t1);
      expect(fila?.proximoTipo?.tipoId).toBe(t2);
      expect(await auditorias(m, "HABITACION_CAMBIADA_DE_TIPO", h.id)).toBe(1);
    });

    it("no se cambia hacia atrás, al mismo tipo, ni a un tipo inactivo o de otra sucursal", async () => {
      const t1 = await tipo();
      const h = valor(await crear(t1)).habitacion;
      const mover = (tipoId: string, vigenteDesde: string) =>
        casos.moverHabitacionDeTipo(m.ctx(), {
          id: id(),
          habitacionId: h.id,
          tipoId,
          vigenteDesde,
        });
      expect(error(await mover(await tipo(), dia(-1)))).toBe("FECHA_EN_EL_PASADO");
      expect(error(await mover(t1, dia(2)))).toBe("TIPO_YA_ASIGNADO");
      expect(error(await mover(await tipo(m, otraSucursal), dia(2)))).toBe("TIPO_NO_ENCONTRADO");
      const inactivo = await tipo();
      valor(
        await casos.desactivarTipoDeHabitacion(m.ctx(), { tipoId: inactivo, versionEsperada: 1 }),
      );
      expect(error(await mover(inactivo, dia(2)))).toBe("TIPO_INACTIVO");
    });

    it("cambiar el tipo dos veces con el mismo id deja una sola asignación nueva y una auditoría; con otro contenido, CLAVE_REUTILIZADA", async () => {
      const h = valor(await crear(await tipo())).habitacion;
      const pedido = { id: id(), habitacionId: h.id, tipoId: await tipo(), vigenteDesde: dia(6) };
      valor(await casos.moverHabitacionDeTipo(m.ctx(), pedido));
      const otraVez = valor(await casos.moverHabitacionDeTipo(m.ctx(), pedido));
      expect(otraVez.yaExistia).toBe(true);
      expect(
        await contar("select count(*) as n from categoria_del_recurso where recurso_id = $1", [
          h.id,
        ]),
      ).toBe(2);
      expect(await auditorias(m, "HABITACION_CAMBIADA_DE_TIPO", h.id)).toBe(1);
      expect(
        error(await casos.moverHabitacionDeTipo(m.ctx(), { ...pedido, vigenteDesde: dia(7) })),
      ).toBe("CLAVE_REUTILIZADA");
    });

    it("dos cambios a la vez para el mismo día: uno entra y el otro recibe TIPO_YA_ASIGNADO", async () => {
      const h = valor(await crear(await tipo())).habitacion;
      const [a, b] = await Promise.all([
        casos.moverHabitacionDeTipo(m.ctx(), {
          id: id(),
          habitacionId: h.id,
          tipoId: await tipo(),
          vigenteDesde: dia(9),
        }),
        casos.moverHabitacionDeTipo(m.ctx(), {
          id: id(),
          habitacionId: h.id,
          tipoId: await tipo(),
          vigenteDesde: dia(9),
        }),
      ]);
      expect([error(a), error(b)].sort()).toEqual(["TIPO_YA_ASIGNADO", null].sort());
      expect(await auditorias(m, "HABITACION_CAMBIADA_DE_TIPO", h.id)).toBe(1);
    });
  });

  describe("dar de baja y reactivar", () => {
    it("la baja es desde un día posterior al alta y no hacia atrás; hasta ese día la lista la muestra", async () => {
      const h = valor(await crear(await tipo())).habitacion;
      const baja = (desde: string) =>
        casos.darDeBajaHabitacion(m.ctx(), {
          habitacionId: h.id,
          versionEsperada: h.version,
          desde,
        });
      expect(error(await baja(dia(-1)))).toBe("FECHA_EN_EL_PASADO");
      expect(error(await baja(dia(0)))).toBe("FECHA_INVALIDA");
      const r = valor(await baja(dia(3)));
      expect(r.habitacion.inactivoDesde).toBe(dia(3));
      const lista = valor(await consultas.listarHabitaciones(m.ctx(), {}));
      expect(lista.some((x) => x.habitacion.id === h.id)).toBe(true);
    });

    it("dar de baja una habitación dos veces: la segunda devuelve yaEstaba y no escribe ni audita", async () => {
      const h = valor(await crear(await tipo())).habitacion;
      const pedido = { habitacionId: h.id, versionEsperada: h.version, desde: dia(2) };
      const primera = valor(await casos.darDeBajaHabitacion(m.ctx(), pedido));
      const segunda = valor(await casos.darDeBajaHabitacion(m.ctx(), { ...pedido, desde: dia(8) }));
      expect(segunda.yaEstaba).toBe(true);
      expect(segunda.habitacion).toEqual(primera.habitacion);
      expect(await auditorias(m, "HABITACION_DADA_DE_BAJA", h.id)).toBe(1);
    });

    it("reactivar una habitación dos veces: la segunda devuelve yaEstaba y no escribe ni audita", async () => {
      const h = valor(await crear(await tipo())).habitacion;
      const dada = valor(
        await casos.darDeBajaHabitacion(m.ctx(), {
          habitacionId: h.id,
          versionEsperada: h.version,
          desde: dia(2),
        }),
      ).habitacion;
      const primera = valor(
        await casos.reactivarHabitacion(m.ctx(), {
          habitacionId: h.id,
          versionEsperada: dada.version,
        }),
      );
      expect(primera).toMatchObject({ yaEstaba: false, habitacion: { inactivoDesde: null } });
      const segunda = valor(
        await casos.reactivarHabitacion(m.ctx(), {
          habitacionId: h.id,
          versionEsperada: dada.version,
        }),
      );
      expect(segunda.yaEstaba).toBe(true);
      expect(await auditorias(m, "HABITACION_REACTIVADA", h.id)).toBe(1);
    });

    it("una habitación dada de baja ya no se lista salvo que se pida; con un tipo inactivo no se reactiva", async () => {
      const t = valor(
        await casos.crearTipoDeHabitacion(m.ctx(), {
          id: id(),
          sucursalId: m.sucursal,
          nombre: nombreUnico("Viejo"),
          encuadre: "HOSPEDAJE",
          capacidad: DOBLE,
        }),
      ).tipo;
      const h = valor(await crear(t.id)).habitacion;
      // El paso del tiempo, simulado por el dueño de la base sin disparadores: la habitación se dio de alta hace 5 días y se dio de baja desde hoy; después se desactivó su tipo.
      await dueno.query("set session_replication_role = replica");
      try {
        await dueno.query(
          "update categoria_del_recurso set vigente_desde = $2::date where recurso_id = $1",
          [h.id, dia(-5)],
        );
        await dueno.query(
          "update recurso set activo_desde = $2::date, inactivo_desde = $3::date where id = $1",
          [h.id, dia(-5), dia(0)],
        );
        await dueno.query("update categoria_de_recurso set activa = false where id = $1", [t.id]);
      } finally {
        await dueno.query("set session_replication_role = origin");
      }
      const listada = async (incluirDadasDeBaja: boolean) =>
        valor(await consultas.listarHabitaciones(m.ctx(), { incluirDadasDeBaja })).some(
          (x) => x.habitacion.id === h.id,
        );
      expect(await listada(false)).toBe(false);
      expect(await listada(true)).toBe(true);
      expect(
        error(
          await casos.reactivarHabitacion(m.ctx(), {
            habitacionId: h.id,
            versionEsperada: h.version,
          }),
        ),
      ).toBe("TIPO_INACTIVO");
      expect(await auditorias(m, "HABITACION_REACTIVADA", h.id)).toBe(0);
    });
  });

  describe("aislamiento y alcance", () => {
    it("otra empresa no ve ni toca las habitaciones de esta", async () => {
      const h = valor(await crear(await tipo())).habitacion;
      expect(
        error(
          await casos.editarHabitacion(otra.ctx(), {
            habitacionId: h.id,
            versionEsperada: h.version,
            nombre: nombreUnico("Ajena"),
            horaEntrada: "14:00",
            horaSalida: "10:00",
          }),
        ),
      ).toBe("HABITACION_NO_ENCONTRADA");
      expect(
        error(
          await casos.darDeBajaHabitacion(otra.ctx(), {
            habitacionId: h.id,
            versionEsperada: h.version,
            desde: dia(3),
          }),
        ),
      ).toBe("HABITACION_NO_ENCONTRADA");
      const lista = valor(
        await consultas.listarHabitaciones(otra.ctx(), { incluirDadasDeBaja: true }),
      );
      expect(lista.some((x) => x.habitacion.id === h.id)).toBe(false);
    });

    it("otra empresa no asigna los tipos de esta ni esta los de otra: para cada una el tipo ajeno no existe", async () => {
      const deAca = await tipo();
      const deAlla = await tipo(otra);
      expect(error(await crear(deAca, { sucursalId: otra.sucursal }, otra.ctx))).toBe(
        "TIPO_NO_ENCONTRADO",
      );
      expect(error(await crear(deAlla))).toBe("TIPO_NO_ENCONTRADO");
      const h = valor(await crear(deAca)).habitacion;
      expect(
        error(
          await casos.moverHabitacionDeTipo(m.ctx(), {
            id: id(),
            habitacionId: h.id,
            tipoId: deAlla,
            vigenteDesde: dia(2),
          }),
        ),
      ).toBe("TIPO_NO_ENCONTRADO");
      expect(
        await contar("select count(*) as n from categoria_del_recurso where categoria_id = $1", [
          deAlla,
        ]),
      ).toBe(0);
    });

    it("un operador de una sucursal solo ve las habitaciones de su sucursal", async () => {
      const aca = valor(await crear(await tipo())).habitacion;
      const alla = valor(
        await crear(await tipo(m, otraSucursal), { sucursalId: otraSucursal }),
      ).habitacion;
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR", otraSucursal);
      const lista = valor(await consultas.listarHabitaciones(operador(), {}));
      expect(lista.some((x) => x.habitacion.id === alla.id)).toBe(true);
      expect(lista.some((x) => x.habitacion.id === aca.id)).toBe(false);
      expect(
        error(
          await consultas.listarHabitaciones(operador(), {
            incluirDadasDeBaja: 1 as unknown as boolean,
          }),
        ),
      ).toBe("FILTRO_INVALIDO");
    });
  });
});
