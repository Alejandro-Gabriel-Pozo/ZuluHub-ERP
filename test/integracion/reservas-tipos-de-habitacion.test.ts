import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  ENCUADRES_DE_TIPO,
  ERRORES_DE_RESERVAS_POR_RESTRICCION,
  HORA_DE_ENTRADA_POR_DEFECTO,
  HORA_DE_SALIDA_POR_DEFECTO,
  type Capacidad,
} from "../../src/modulos/reservas/publico";
import { LARGO_MAXIMO_DEL_NOMBRE_DE_HABITACION } from "../../src/primitivas/texto/nombre-de-habitacion";
import { LARGO_MAXIMO_DEL_NOMBRE_DE_TIPO_DE_HABITACION } from "../../src/primitivas/texto/nombre-de-tipo-de-habitacion";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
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
  REGLAS_CON_RESERVAS_EN_DESARROLLO,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";

/**
 * Tipos de habitación de Reservas (PR-RES-1) con una base real y los roles reales: el guard primero, la validación, la idempotencia de cada caso (clave y contenido, `SIN_CAMBIOS`,
 * `YA_ESTABA`), el control de versión, la auditoría en la misma transacción, el aislamiento entre empresas, el alcance de sucursales, la concurrencia con DOS actores a la vez, la
 * lista y el mapa de restricciones completo.
 * Previene: dos tipos con el mismo nombre por un doble clic, un tipo desactivado mientras se le asigna una habitación, una capacidad reescrita hacia atrás y datos de una empresa
 * que se ven desde otra.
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
const TRIPLE: Capacidad = { ...DOBLE, maximoAdultos: 3, plazas: 3 };

describe.skipIf(base === null)("reservas: tipos de habitación", () => {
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
  const crearTipo = (
    mundo: MundoDeReservas = m,
    parcial: Partial<Parameters<typeof casos.crearTipoDeHabitacion>[1]> = {},
    ctx = mundo.ctx,
  ) =>
    casos.crearTipoDeHabitacion(ctx(), {
      id: id(),
      sucursalId: mundo.sucursal,
      nombre: nombreUnico("Doble"),
      encuadre: "HOSPEDAJE",
      capacidad: DOBLE,
      ...parcial,
    });
  const crearHabitacion = (tipoId: string, mundo: MundoDeReservas = m, sucursal = mundo.sucursal) =>
    casos.crearHabitacion(mundo.ctx(), {
      id: id(),
      sucursalId: sucursal,
      nombre: nombreUnico("Hab"),
      tipoId,
    });

  describe("el guard primero", () => {
    it("un operador no crea, edita, desactiva ni reactiva tipos (SIN_PERMISO), pero los ve", async () => {
      const t = valor(await crearTipo()).tipo;
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      expect(error(await crearTipo(m, {}, operador))).toBe("SIN_PERMISO");
      expect(
        error(
          await casos.editarTipoDeHabitacion(operador(), {
            tipoId: t.id,
            versionEsperada: t.version,
            nombre: nombreUnico("Otro"),
            encuadre: "HOSPEDAJE",
          }),
        ),
      ).toBe("SIN_PERMISO");
      expect(
        error(
          await casos.cambiarCapacidadDelTipo(operador(), {
            id: id(),
            tipoId: t.id,
            vigenteDesde: dia(5),
            capacidad: TRIPLE,
          }),
        ),
      ).toBe("SIN_PERMISO");
      for (const caso of [casos.desactivarTipoDeHabitacion, casos.reactivarTipoDeHabitacion]) {
        expect(error(await caso(operador(), { tipoId: t.id, versionEsperada: t.version }))).toBe(
          "SIN_PERMISO",
        );
      }
      const lista = valor(await consultas.listarTiposDeHabitacion(operador(), {}));
      expect(lista.some((x) => x.tipo.id === t.id)).toBe(true);
      expect(await auditorias(m, "TIPO_DE_HABITACION_EDITADO", t.id)).toBe(0);
    });

    it("con el módulo en desarrollo, el guard rechaza todo, también al gerente", async () => {
      const cerrado = armarCasosDeReservas(entorno, REGLAS_CON_RESERVAS_EN_DESARROLLO);
      const r = await cerrado.crearTipoDeHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Doble"),
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      });
      expect(error(r)).toBe("MODULO_EN_DESARROLLO");
      const lista = await armarConsultasDeReservas(
        entorno,
        REGLAS_CON_RESERVAS_EN_DESARROLLO,
      ).listarTiposDeHabitacion(m.ctx(), {});
      expect(error(lista)).toBe("MODULO_EN_DESARROLLO");
    });

    it("una empresa que no activó el módulo no opera (MODULO_NO_ACTIVO) aunque esté en su plan", async () => {
      const sinActivar = await crearMundoDeReservas(entornoBase, dueno, { activados: [] });
      expect(error(await crearTipo(sinActivar))).toBe("MODULO_NO_ACTIVO");
    });
  });

  describe("crear", () => {
    it("crea el tipo con su capacidad desde hoy y una auditoría del cambio", async () => {
      const nombre = nombreUnico("Matrimonial");
      const r = valor(await crearTipo(m, { nombre, encuadre: "LOCACION" }));
      expect(r.yaExistia).toBe(false);
      expect(r.tipo).toMatchObject({
        nombre,
        encuadre: "LOCACION",
        activa: true,
        sucursalId: m.sucursal,
      });
      expect(r.capacidad).toMatchObject({
        tipoId: r.tipo.id,
        vigenteDesde: dia(0),
        capacidad: DOBLE,
      });
      expect(await auditorias(m, "TIPO_DE_HABITACION_CREADO", r.tipo.id)).toBe(1);
      const [fila] = await filas<{ creada_por: string }>(
        "select creada_por from categoria_de_recurso where id = $1",
        [r.tipo.id],
      );
      expect(fila?.creada_por).toBe(m.persona);
    });

    it("rechaza los datos inválidos antes de escribir", async () => {
      expect(error(await crearTipo(m, { id: "no-es-un-id" }))).toBe("IDENTIFICADOR_INVALIDO");
      expect(error(await crearTipo(m, { nombre: "  " }))).toBe("NOMBRE_INVALIDO");
      expect(error(await crearTipo(m, { nombre: "123" }))).toBe("NOMBRE_INVALIDO");
      expect(
        error(
          await crearTipo(m, {
            nombre: "D".repeat(LARGO_MAXIMO_DEL_NOMBRE_DE_TIPO_DE_HABITACION + 1),
          }),
        ),
      ).toBe("NOMBRE_INVALIDO");
      expect(error(await crearTipo(m, { encuadre: "FISCAL" }))).toBe("ENCUADRE_INVALIDO");
      expect(error(await crearTipo(m, { capacidad: { ...DOBLE, plazas: 0 } }))).toBe(
        "CAPACIDAD_INVALIDA",
      );
      expect(error(await crearTipo(m, { capacidad: { ...DOBLE, maximoAdultos: 9 } }))).toBe(
        "CAPACIDAD_INVALIDA",
      );
      expect(error(await crearTipo(m, { sucursalId: randomUUID() }))).not.toBeNull();
    });

    it("el nombre es único en la sucursal sin distinguir mayúsculas; en otra sucursal se puede repetir", async () => {
      const nombre = nombreUnico("Suite");
      valor(await crearTipo(m, { nombre }));
      expect(error(await crearTipo(m, { nombre: nombre.toUpperCase() }))).toBe("TIPO_YA_EXISTE");
      expect(valor(await crearTipo(m, { nombre, sucursalId: otraSucursal })).tipo.sucursalId).toBe(
        otraSucursal,
      );
    });

    it("crear un tipo dos veces con el mismo id deja uno solo, una capacidad y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
      const pedido = {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Twin"),
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      };
      const primero = valor(await casos.crearTipoDeHabitacion(m.ctx(), pedido));
      const segundo = valor(await casos.crearTipoDeHabitacion(m.ctx(), pedido));
      expect(segundo.yaExistia).toBe(true);
      expect(segundo.tipo).toEqual(primero.tipo);
      expect(
        await contar("select count(*) as n from categoria_de_recurso where id = $1", [pedido.id]),
      ).toBe(1);
      expect(
        await contar("select count(*) as n from capacidad_de_categoria where categoria_id = $1", [
          pedido.id,
        ]),
      ).toBe(1);
      expect(await auditorias(m, "TIPO_DE_HABITACION_CREADO", pedido.id)).toBe(1);
      expect(
        error(await casos.crearTipoDeHabitacion(m.ctx(), { ...pedido, capacidad: TRIPLE })),
      ).toBe("CLAVE_REUTILIZADA");
      expect(
        error(await casos.crearTipoDeHabitacion(m.ctx(), { ...pedido, nombre: nombreUnico("X") })),
      ).toBe("CLAVE_REUTILIZADA");
    });

    it("si la auditoría falla no queda nada: ni el tipo ni su capacidad", async () => {
      const pedidoId = id();
      fallos.auditoria = true;
      try {
        await expect(crearTipo(m, { id: pedidoId })).rejects.toThrow("falla de la auditoría");
      } finally {
        fallos.auditoria = false;
      }
      expect(
        await contar("select count(*) as n from categoria_de_recurso where id = $1", [pedidoId]),
      ).toBe(0);
      expect(
        await contar("select count(*) as n from capacidad_de_categoria where categoria_id = $1", [
          pedidoId,
        ]),
      ).toBe(0);
    });

    it("dos altas a la vez con el mismo nombre dejan un tipo; la otra recibe TIPO_YA_EXISTE", async () => {
      const nombre = nombreUnico("Carrera");
      const [a, b] = await Promise.all([crearTipo(m, { nombre }), crearTipo(m, { nombre })]);
      const errores = [error(a), error(b)].sort();
      expect(errores).toEqual(["TIPO_YA_EXISTE", null].sort());
      expect(
        await contar(
          "select count(*) as n from categoria_de_recurso where empresa_id = $1 and lower(nombre) = lower($2)",
          [m.empresa, nombre],
        ),
      ).toBe(1);
    });

    it("«CABAÑA» y «cabaña» a la vez: un solo tipo; la otra alta recibe TIPO_YA_EXISTE", async () => {
      const nombre = nombreUnico("Cabaña");
      const [a, b] = await Promise.all([
        crearTipo(m, { nombre: nombre.toLocaleUpperCase("es-AR") }),
        crearTipo(m, { nombre: nombre.toLocaleLowerCase("es-AR") }),
      ]);
      expect([error(a), error(b)].sort()).toEqual(["TIPO_YA_EXISTE", null].sort());
      expect(
        await contar(
          "select count(*) as n from categoria_de_recurso where empresa_id = $1 and nombre COLLATE sucursal_nombre_ci = $2",
          [m.empresa, nombre],
        ),
      ).toBe(1);
    });

    it("el mismo pedido dos veces a la vez deja un tipo y una auditoría", async () => {
      const pedido = {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Doble clic"),
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      };
      const [a, b] = await Promise.all([
        casos.crearTipoDeHabitacion(m.ctx(), pedido),
        casos.crearTipoDeHabitacion(m.ctx(), pedido),
      ]);
      expect(a.ok || b.ok).toBe(true);
      expect(
        await contar("select count(*) as n from categoria_de_recurso where id = $1", [pedido.id]),
      ).toBe(1);
      expect(await auditorias(m, "TIPO_DE_HABITACION_CREADO", pedido.id)).toBe(1);
    });
  });

  describe("editar y cambiar la capacidad", () => {
    it("edita nombre y encuadre con la versión esperada; con una versión vieja, VERSION_DESACTUALIZADA", async () => {
      const t = valor(await crearTipo()).tipo;
      const nombre = nombreUnico("Renombrado");
      const r = valor(
        await casos.editarTipoDeHabitacion(m.ctx(), {
          tipoId: t.id,
          versionEsperada: t.version,
          nombre,
          encuadre: "LOCACION",
        }),
      );
      expect(r.yaEstaba).toBe(false);
      expect(r.tipo).toMatchObject({ nombre, encuadre: "LOCACION", version: t.version + 1 });
      expect(await auditorias(m, "TIPO_DE_HABITACION_EDITADO", t.id)).toBe(1);
      expect(
        error(
          await casos.editarTipoDeHabitacion(m.ctx(), {
            tipoId: t.id,
            versionEsperada: t.version,
            nombre: nombreUnico("Otro"),
            encuadre: "LOCACION",
          }),
        ),
      ).toBe("VERSION_DESACTUALIZADA");
    });

    it("editar un tipo con lo que ya tiene devuelve yaEstaba sin escribir ni auditar, aunque la versión sea vieja", async () => {
      const t = valor(await crearTipo()).tipo;
      const editado = valor(
        await casos.editarTipoDeHabitacion(m.ctx(), {
          tipoId: t.id,
          versionEsperada: t.version,
          nombre: nombreUnico("Una vez"),
          encuadre: "HOSPEDAJE",
        }),
      ).tipo;
      const otraVez = valor(
        await casos.editarTipoDeHabitacion(m.ctx(), {
          tipoId: t.id,
          versionEsperada: t.version,
          nombre: editado.nombre,
          encuadre: editado.encuadre,
        }),
      );
      expect(otraVez.yaEstaba).toBe(true);
      expect(otraVez.tipo).toEqual(editado);
      expect(await auditorias(m, "TIPO_DE_HABITACION_EDITADO", t.id)).toBe(1);
    });

    it("dos ediciones a la vez con la misma versión: una gana y la otra recibe VERSION_DESACTUALIZADA", async () => {
      const t = valor(await crearTipo()).tipo;
      const editar = (nombre: string) =>
        casos.editarTipoDeHabitacion(m.ctx(), {
          tipoId: t.id,
          versionEsperada: t.version,
          nombre,
          encuadre: "HOSPEDAJE",
        });
      const [a, b] = await Promise.all([editar(nombreUnico("A")), editar(nombreUnico("B"))]);
      expect([error(a), error(b)].sort()).toEqual(["VERSION_DESACTUALIZADA", null].sort());
      expect(await auditorias(m, "TIPO_DE_HABITACION_EDITADO", t.id)).toBe(1);
    });

    it("la capacidad nueva rige desde su día; la de hoy sigue y la lista muestra las dos", async () => {
      const t = valor(await crearTipo()).tipo;
      const r = valor(
        await casos.cambiarCapacidadDelTipo(m.ctx(), {
          id: id(),
          tipoId: t.id,
          vigenteDesde: dia(10),
          capacidad: TRIPLE,
        }),
      );
      expect(r.yaExistia).toBe(false);
      expect(r.capacidad).toMatchObject({ vigenteDesde: dia(10), capacidad: TRIPLE });
      const fila = valor(await consultas.listarTiposDeHabitacion(m.ctx(), {})).find(
        (x) => x.tipo.id === t.id,
      );
      expect(fila?.capacidad?.capacidad).toEqual(DOBLE);
      expect(fila?.proximaCapacidad?.capacidad).toEqual(TRIPLE);
      expect(await auditorias(m, "CAPACIDAD_DE_TIPO_CAMBIADA", t.id)).toBe(1);
    });

    it("no se cambia la capacidad hacia atrás ni dos veces el mismo día", async () => {
      const t = valor(await crearTipo()).tipo;
      const cambiar = (vigenteDesde: string) =>
        casos.cambiarCapacidadDelTipo(m.ctx(), {
          id: id(),
          tipoId: t.id,
          vigenteDesde,
          capacidad: TRIPLE,
        });
      expect(error(await cambiar(dia(-1)))).toBe("FECHA_EN_EL_PASADO");
      expect(error(await cambiar(dia(0)))).toBe("CAPACIDAD_YA_CARGADA");
      valor(await cambiar(dia(3)));
      expect(error(await cambiar(dia(3)))).toBe("CAPACIDAD_YA_CARGADA");
      expect(error(await cambiar("2026-02-30"))).toBe("FECHA_INVALIDA");
    });

    it("cambiar la capacidad dos veces con el mismo id deja una sola fila nueva y una auditoría; con otro contenido, CLAVE_REUTILIZADA", async () => {
      const t = valor(await crearTipo()).tipo;
      const pedido = { id: id(), tipoId: t.id, vigenteDesde: dia(7), capacidad: TRIPLE };
      valor(await casos.cambiarCapacidadDelTipo(m.ctx(), pedido));
      const otraVez = valor(await casos.cambiarCapacidadDelTipo(m.ctx(), pedido));
      expect(otraVez.yaExistia).toBe(true);
      expect(
        await contar("select count(*) as n from capacidad_de_categoria where categoria_id = $1", [
          t.id,
        ]),
      ).toBe(2);
      expect(await auditorias(m, "CAPACIDAD_DE_TIPO_CAMBIADA", t.id)).toBe(1);
      expect(
        error(await casos.cambiarCapacidadDelTipo(m.ctx(), { ...pedido, vigenteDesde: dia(8) })),
      ).toBe("CLAVE_REUTILIZADA");
    });
  });

  describe("desactivar y reactivar", () => {
    it("desactivar un tipo dos veces: la segunda devuelve yaEstaba y no escribe ni audita", async () => {
      const t = valor(await crearTipo()).tipo;
      const primero = valor(
        await casos.desactivarTipoDeHabitacion(m.ctx(), {
          tipoId: t.id,
          versionEsperada: t.version,
        }),
      );
      expect(primero).toMatchObject({ yaEstaba: false, tipo: { activa: false } });
      const segundo = valor(
        await casos.desactivarTipoDeHabitacion(m.ctx(), {
          tipoId: t.id,
          versionEsperada: t.version,
        }),
      );
      expect(segundo.yaEstaba).toBe(true);
      expect(segundo.tipo).toEqual(primero.tipo);
      expect(await auditorias(m, "TIPO_DE_HABITACION_DESACTIVADO", t.id)).toBe(1);
    });

    it("reactivar un tipo dos veces: la segunda devuelve yaEstaba y no escribe ni audita", async () => {
      const t = valor(await crearTipo()).tipo;
      const inactivo = valor(
        await casos.desactivarTipoDeHabitacion(m.ctx(), {
          tipoId: t.id,
          versionEsperada: t.version,
        }),
      ).tipo;
      const primero = valor(
        await casos.reactivarTipoDeHabitacion(m.ctx(), {
          tipoId: t.id,
          versionEsperada: inactivo.version,
        }),
      );
      expect(primero).toMatchObject({ yaEstaba: false, tipo: { activa: true } });
      const segundo = valor(
        await casos.reactivarTipoDeHabitacion(m.ctx(), {
          tipoId: t.id,
          versionEsperada: inactivo.version,
        }),
      );
      expect(segundo.yaEstaba).toBe(true);
      expect(await auditorias(m, "TIPO_DE_HABITACION_REACTIVADO", t.id)).toBe(1);
    });

    it("un tipo con habitaciones se desactiva: sus habitaciones siguen con él y se pueden pasar a otro; a un tipo inactivo no se asigna ninguna", async () => {
      const t = valor(await crearTipo()).tipo;
      const h = valor(await crearHabitacion(t.id)).habitacion;
      const desactivado = valor(
        await casos.desactivarTipoDeHabitacion(m.ctx(), {
          tipoId: t.id,
          versionEsperada: t.version,
        }),
      );
      expect(desactivado.tipo.activa).toBe(false);
      const lista = valor(await consultas.listarHabitaciones(m.ctx(), {}));
      expect(lista.find((x) => x.habitacion.id === h.id)?.tipo?.tipoId).toBe(t.id);
      expect(error(await crearHabitacion(t.id))).toBe("TIPO_INACTIVO");
      const otro = valor(await crearTipo()).tipo;
      valor(
        await casos.moverHabitacionDeTipo(m.ctx(), {
          id: id(),
          habitacionId: h.id,
          tipoId: otro.id,
          vigenteDesde: dia(1),
        }),
      );
    });

    it("desactivar el tipo y crearle una habitación a la vez: o la habitación entró antes o recibe TIPO_INACTIVO; nunca nace una asignación a un tipo inactivo", async () => {
      for (let vuelta = 0; vuelta < 3; vuelta++) {
        const t = valor(await crearTipo()).tipo;
        const [baja, alta] = await Promise.all([
          casos.desactivarTipoDeHabitacion(m.ctx(), { tipoId: t.id, versionEsperada: t.version }),
          crearHabitacion(t.id),
        ]);
        expect(baja.ok).toBe(true);
        if (!alta.ok) {
          expect(error(alta)).toBe("TIPO_INACTIVO");
          continue;
        }
        // La alta tomó el tipo FOR SHARE: quien desactiva esperó a que confirme, así que su constancia es posterior.
        const orden = await filas<{ accion: string }>(
          `select accion from auditoria_empresa
            where empresa_id = $1 and ((accion = 'HABITACION_CREADA' and entidad_id = $2) or (accion = 'TIPO_DE_HABITACION_DESACTIVADO' and entidad_id = $3))
            order by id`,
          [m.empresa, alta.valor.habitacion.id, t.id],
        );
        expect(orden.map((f) => f.accion)).toEqual([
          "HABITACION_CREADA",
          "TIPO_DE_HABITACION_DESACTIVADO",
        ]);
      }
    });

    it("dos desactivaciones a la vez dejan una sola auditoría", async () => {
      const t = valor(await crearTipo()).tipo;
      const pedido = { tipoId: t.id, versionEsperada: t.version };
      const [a, b] = await Promise.all([
        casos.desactivarTipoDeHabitacion(m.ctx(), pedido),
        casos.desactivarTipoDeHabitacion(m.ctx(), pedido),
      ]);
      expect(a.ok && b.ok).toBe(true);
      expect(await auditorias(m, "TIPO_DE_HABITACION_DESACTIVADO", t.id)).toBe(1);
    });
  });

  describe("aislamiento y alcance", () => {
    it("otra empresa no ve ni toca los tipos de esta: para ella no existen", async () => {
      const t = valor(await crearTipo()).tipo;
      expect(
        error(
          await casos.editarTipoDeHabitacion(otra.ctx(), {
            tipoId: t.id,
            versionEsperada: t.version,
            nombre: nombreUnico("Ajeno"),
            encuadre: "HOSPEDAJE",
          }),
        ),
      ).toBe("TIPO_NO_ENCONTRADO");
      expect(
        error(
          await casos.desactivarTipoDeHabitacion(otra.ctx(), {
            tipoId: t.id,
            versionEsperada: t.version,
          }),
        ),
      ).toBe("TIPO_NO_ENCONTRADO");
      expect(error(await crearHabitacion(t.id, otra))).toBe("TIPO_NO_ENCONTRADO");
      expect(error(await crearTipo(otra, { sucursalId: m.sucursal }))).not.toBeNull();
      const lista = valor(
        await consultas.listarTiposDeHabitacion(otra.ctx(), { incluirInactivos: true }),
      );
      expect(lista.some((x) => x.tipo.id === t.id)).toBe(false);
    });

    it("un operador de una sucursal solo ve los tipos de su sucursal", async () => {
      const aca = valor(await crearTipo()).tipo;
      const alla = valor(await crearTipo(m, { sucursalId: otraSucursal })).tipo;
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR", otraSucursal);
      const lista = valor(await consultas.listarTiposDeHabitacion(operador(), {}));
      expect(lista.some((x) => x.tipo.id === alla.id)).toBe(true);
      expect(lista.some((x) => x.tipo.id === aca.id)).toBe(false);
    });

    it("la lista oculta los inactivos salvo que se pidan y rechaza un filtro que no es booleano", async () => {
      const t = valor(await crearTipo()).tipo;
      valor(
        await casos.desactivarTipoDeHabitacion(m.ctx(), {
          tipoId: t.id,
          versionEsperada: t.version,
        }),
      );
      const activos = valor(await consultas.listarTiposDeHabitacion(m.ctx(), {}));
      expect(activos.some((x) => x.tipo.id === t.id)).toBe(false);
      const todos = valor(
        await consultas.listarTiposDeHabitacion(m.ctx(), { incluirInactivos: true }),
      );
      expect(todos.some((x) => x.tipo.id === t.id)).toBe(true);
      expect(
        error(
          await consultas.listarTiposDeHabitacion(m.ctx(), {
            incluirInactivos: "si" as unknown as boolean,
          }),
        ),
      ).toBe("FILTRO_INVALIDO");
    });
  });

  describe("el mapa de restricciones y el espejo con la base", () => {
    const TABLAS = [
      "consulta", // 0490
      "categoria_de_recurso",
      "capacidad_de_categoria",
      "recurso",
      "categoria_del_recurso",
      "bloqueo",
      "ocupacion_de_agenda",
      "estadia",
      "deshacer_de_estadia",
      "armado",
      "cama",
      "armado_cama",
      "habitacion_armado",
      "reserva",
      "contador_de_reserva",
      "pacto_de_precio",
      "renglon_pactado",
      "folio",
      "vinculo_folio_estadia",
      "liquidacion",
      "cargo_de_folio",
      "facturacion_de_estadia",
      "cargo_facturado",
      "cobro_de_reserva",
      "factura_t_de_estadia",
      "noche_en_factura_t",
      "quita_de_factura_t",
      "anulacion_de_cobro_de_reserva",
      "factura_de_sena",
      "sena_descontada",
      "devolucion_de_cobro_de_reserva",
      "resolucion_de_sena",
      "anulacion_de_resolucion_de_sena",
      "factura_de_retencion",
      "politica_de_cancelacion",
      "tramo_de_cancelacion",
      "tipo_de_habitacion_de_empresa",
      "recurso_de_agenda",
      "turno",
      "ocupacion_de_franja",
      "servicio_de_turno",
      "profesional_de_servicio",
      "reserva_de_mesa",
      "reserva_de_mesa_estado",
      "configuracion_de_reserva_de_mesa",
    ];
    const DE_LOS_DISPARADORES = [
      // La retención de una consulta (0491).
      "ocupacion_de_la_consulta",
      "consulta_cerrada_sin_retencion",
      // Los de los recursos por franja y los turnos (0420, 0421).
      "recurso_solo_por_noches",
      "recurso_solo_por_franja",
      "recurso_de_agenda_persona_del_contexto",
      "recurso_de_agenda_por_franja",
      "recurso_de_agenda_mesa_de_la_sucursal",
      "recurso_de_agenda_inmutable",
      "recurso_con_clase",
      "turno_persona_del_contexto",
      "turno_nace_reservado",
      "turno_inmutable",
      "ocupacion_de_franja_nace_vigente",
      "ocupacion_de_franja_inmutable",
      "servicio_de_turno_persona_del_contexto",
      "servicio_de_turno_inmutable",
      "servicio_de_turno_producto_vendible",
      "profesional_de_servicio_persona_del_contexto",
      "profesional_de_servicio_nace_con_su_alta",
      "profesional_de_servicio_solo_profesional",
      "profesional_de_servicio_inmutable",
      // Los de la reserva de mesa (0430).
      "reserva_de_mesa_persona_del_contexto",
      "reserva_de_mesa_nace_confirmada",
      "reserva_de_mesa_inmutable",
      "reserva_de_mesa_paso",
      "reserva_de_mesa_editar",
      "reserva_de_mesa_recurso_mesa",
      "reserva_de_mesa_cuenta_de_la_mesa",
      // Los de los tipos de la empresa y su asignación (0234).
      "tipo_empresa_persona_del_contexto",
      "tipo_empresa_nace_activo",
      "tipo_empresa_inmutable",
      "tipo_empresa_sin_uso",
      "categoria_tipo_de_empresa_activo",
      "categoria_precios_compartidos",
      // Los de los bloqueos y su ocupación (0172).
      "bloqueo_persona_del_contexto",
      "bloqueo_nace_vigente",
      "bloqueo_inmutable",
      "bloqueo_ya_levantado",
      "ocupacion_nace_vigente",
      "ocupacion_del_bloqueo",
      "ocupacion_bajo_bloqueo_sin_noche_previa",
      "ocupacion_inmutable",
      "ocupacion_una_sola_liberacion",
      // Los de las estadías (0173).
      "estadia_persona_del_contexto",
      "estadia_nace_confirmada",
      "estadia_inmutable",
      "estadia_cerrada",
      "estadia_rastro_inmutable",
      "estadia_entrada_ya_registrada",
      // Deshacer (0315).
      "deshacer_de_estadia_estado",
      "deshacer_de_estadia_persona",
      "deshacer_de_estadia_anonimizada",
      "deshacer_de_estadia_cuenta_cerrada",
      "deshacer_de_estadia_sena_resuelta",
      "deshacer_de_estadia_salida",
      "deshacer_de_estadia_sin_efecto",
      "estadia_transicion",
      "estadia_transicion_pura",
      // Los de los armados y las camas (0175).
      "armado_persona_del_contexto",
      "armado_nace_activo",
      "armado_inmutable",
      "cama_persona_del_contexto",
      "cama_nace_activa",
      "cama_inmutable",
      "armado_cama_persona_del_contexto",
      "armado_cama_nace_activa",
      "armado_cama_inmutable",
      "habitacion_armado_persona_del_contexto",
      "habitacion_armado_inmutable",
      "habitacion_armado_plazas",
      "habitacion_armado_armado_activo",
      "habitacion_armado_en_uso",
      "armado_cama_armado_activo",
      "armado_cama_cama_activa",
      "estadia_armado_activo",
      "estadia_cama_activa",
      "capacidad_bajo_armados",
      // Los de la cabecera de la reserva (0176).
      "contador_de_reserva_nace_en_cero",
      "contador_de_reserva_sube_de_a_uno",
      "reserva_persona_del_contexto",
      "reserva_numero_correlativo",
      "ocupacion_de_la_estadia",
      // El cliente de la estadía y su anonimización (0178).
      "estadia_cliente_fijo",
      "estadia_anonimizacion_acotada",
      "estadia_cliente_anonimizado",
      "categoria_persona_del_contexto",
      "categoria_nace_activa",
      "capacidad_persona_del_contexto",
      "recurso_persona_del_contexto",
      "recurso_nace_activo",
      "categoria_del_recurso_persona_del_contexto",
      "categoria_del_recurso_tipo_activo",
      "categoria_inmutable",
      "recurso_inmutable",
      // Los del precio pactado por noche.
      "pacto_persona_del_contexto",
      "renglon_nace_vigente",
      "renglon_estadia_sin_efecto",
      "renglon_producto_vendible",
      "renglon_valor_de_su_tarifa",
      "renglon_inmutable",
      "renglon_marca_de_no_dormida",
      // Los de la cuenta de la estadía.
      "folio_persona_del_contexto",
      "folio_nace_abierto",
      "folio_responsable_identificado",
      "folio_inmutable",
      "folio_cerrado",
      "folio_noches_sin_pasar",
      "folio_noches_sin_precio",
      "folio_con_saldo",
      "liquidacion_persona_del_contexto",
      "cargo_persona_del_contexto",
      "cargo_nace_vivo",
      "cargo_cuenta_cerrada",
      "cargo_de_su_renglon",
      "cargo_inverso_exacto",
      "cargo_inmutable",
      // Los de los consumos a la habitación (0254).
      "cargo_estadia_no_en_casa",
      "cargo_de_su_ticket",
      // Los de las noches facturadas (0301).
      "facturacion_persona_del_contexto",
      "facturacion_de_su_comprobante",
      "cargo_facturado_aislamiento",
      "cargo_facturado_de_su_noche",
      "facturacion_total_de_sus_noches",
      "cargo_facturado_no_se_anula",
      // Los de la factura T de una estadía (0302).
      "factura_t_aislamiento",
      "factura_t_persona_del_contexto",
      "factura_t_de_su_comprobante",
      "noche_en_factura_t_de_su_vinculo",
      "noche_en_factura_t_de_su_estadia",
      "factura_t_con_noches",
      "cobro_de_reserva_aislamiento",
      "cobro_de_reserva_persona_del_contexto",
      "cobro_de_reserva_estadia_viva",
      "cobro_de_reserva_cliente_de_la_estadia",
      "cobro_de_reserva_ingreso_de_la_sucursal",
      "cobro_de_reserva_sena_de_su_ingreso",
      "cobro_de_reserva_tope",
      "anulacion_de_cobro_de_reserva_aislamiento",
      "anulacion_de_cobro_de_reserva_persona_del_contexto",
      "anulacion_de_cobro_de_reserva_caja",
      "anulacion_de_cobro_de_reserva_libro",
      "anulacion_de_cobro_de_reserva_con_factura",
      // 0303: la factura de la seña, su descuento y la nota de crédito de esa factura.
      "factura_de_sena_aislamiento",
      "factura_de_sena_persona_del_contexto",
      "factura_de_sena_de_su_cobro",
      "sena_descontada_aislamiento",
      "sena_descontada_hasta_lo_facturado",
      "sena_descontada_mismo_receptor",
      "factura_de_sena_cobro_anulado",
      "devolucion_de_cobro_de_reserva_aislamiento",
      "devolucion_de_cobro_de_reserva_persona_del_contexto",
      "devolucion_de_cobro_de_reserva_cobro_anulado",
      "devolucion_de_cobro_de_reserva_caja",
      "devolucion_de_cobro_de_reserva_libro",
      "devolucion_de_cobro_de_reserva_con_factura",
      "factura_de_sena_cobro_devuelto",
      "anulacion_de_cobro_de_reserva_con_devoluciones",
      "factura_de_sena_de_un_pago",
      "sena_descontada_de_un_pago",
      "devolucion_de_cobro_de_reserva_de_un_pago",
      // 0323: la factura de la penalidad retenida.
      "factura_de_retencion_aislamiento",
      "factura_de_retencion_persona_del_contexto",
      "factura_de_retencion_de_una_vigente",
      "factura_de_retencion_sena_facturada",
      "factura_de_retencion_de_su_importe",
      "anulacion_de_resolucion_de_sena_facturada",
      "factura_de_sena_con_retencion_facturada",
      // 0313: la política de cancelación.
      "politica_de_cancelacion_persona_del_contexto",
      "politica_de_cancelacion_momento",
      "tramo_de_cancelacion_politica_cerrada",
      // 0312: retener la seña o dejarla a favor.
      "resolucion_de_sena_aislamiento",
      "resolucion_de_sena_persona_del_contexto",
      "resolucion_de_sena_estado",
      "resolucion_de_sena_cobro",
      "resolucion_de_sena_una_vigente",
      "resolucion_de_sena_libro",
      "resolucion_de_sena_tope",
      "anulacion_de_resolucion_de_sena_aislamiento",
      "anulacion_de_resolucion_de_sena_persona",
      "anulacion_de_resolucion_de_sena_libro",
      "anulacion_de_cobro_de_reserva_resuelta",
      "devolucion_de_cobro_de_reserva_a_favor",
    ];

    it("el mapa tiene exactamente las restricciones, índices únicos y nombres de los disparadores de las tablas de reservas", async () => {
      const restricciones = (
        await filas<{ conname: string }>(
          `select conname from pg_constraint where conrelid = any($1::regclass[]) and contype <> 'n'`,
          [TABLAS],
        )
      ).map((f) => f.conname);
      const indices = (
        await filas<{ indexname: string }>(
          `select indexname from pg_indexes where tablename = any($1) and indexdef ilike 'create unique%'`,
          [TABLAS],
        )
      ).map((f) => f.indexname);
      const enLaBase = [...new Set([...restricciones, ...indices, ...DE_LOS_DISPARADORES])].sort();
      expect(Object.keys(ERRORES_DE_RESERVAS_POR_RESTRICCION).sort()).toEqual(enLaBase);
    });

    it("cada nombre de los disparadores sale de verdad del código de una función de la base", async () => {
      const cuerpos = (
        await filas<{ prosrc: string }>(
          `select p.prosrc from pg_trigger t join pg_proc p on p.oid = t.tgfoid
            where t.tgrelid = any($1::regclass[]) and not t.tgisinternal`,
          [TABLAS],
        )
      )
        .map((f) => f.prosrc)
        .join("\n");
      for (const nombre of DE_LOS_DISPARADORES) expect(cuerpos, nombre).toContain(`'${nombre}'`);
    });

    it("las constantes del módulo coinciden con la base: largos, horas por defecto y encuadres", async () => {
      const [nombres] = await filas<{ tipo: string; habitacion: string }>(
        `select
           (select pg_get_constraintdef(oid) from pg_constraint where conname = 'categoria_nombre_ck') as tipo,
           (select pg_get_constraintdef(oid) from pg_constraint where conname = 'recurso_nombre_ck') as habitacion`,
      );
      expect(nombres?.tipo).toContain(String(LARGO_MAXIMO_DEL_NOMBRE_DE_TIPO_DE_HABITACION));
      expect(nombres?.habitacion).toContain(String(LARGO_MAXIMO_DEL_NOMBRE_DE_HABITACION));
      const horas = await filas<{ column_name: string; column_default: string }>(
        `select column_name, column_default from information_schema.columns
          where table_name = 'recurso' and column_name in ('hora_entrada', 'hora_salida')`,
      );
      const porColumna = Object.fromEntries(horas.map((h) => [h.column_name, h.column_default]));
      expect(porColumna["hora_entrada"]).toContain(HORA_DE_ENTRADA_POR_DEFECTO);
      expect(porColumna["hora_salida"]).toContain(HORA_DE_SALIDA_POR_DEFECTO);
      const [encuadre] = await filas<{ def: string }>(
        "select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'categoria_encuadre_ck'",
      );
      const enLaBase = [...(encuadre?.def ?? "").matchAll(/'([A-Z_]+)'/g)].map((x) => x[1]).sort();
      expect(enLaBase).toEqual([...ENCUADRES_DE_TIPO].sort());
    });
  });
});
