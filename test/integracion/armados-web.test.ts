import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { errorDeCodigo, type Respuesta } from "../../src/capacidades/experiencia/respuesta";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import {
  cambiarElEstadoDeLaCama,
  cambiarElEstadoDelArmado,
  crearElArmado,
  crearLaCama,
  definirLosArmadosDeLaHabitacion,
  editarElArmado,
  editarLaCama,
  verLasCamas,
  verLosArmados,
  verLosArmadosDeLasHabitaciones,
} from "../../src/composicion/armados-web";
import {
  crearElTipo,
  crearLaHabitacion,
  type DependenciasDeReservasWeb,
} from "../../src/composicion/reservas-web";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { nombreUnico } from "./unicos";

/**
 * Las pantallas «Armados» y «Camas» y el botón «Armados» de «Habitaciones» (`armados-web.ts`, maqueta v3 del dueño; DEC-RES-040) contra una base real y los roles reales: lo que la pantalla recibe
 * (lista blanca), que crear dos veces es uno solo y una sola auditoría (también con las camas), que editar, activar y definir no escriben de nuevo, que los errores del módulo salen con el genérico,
 * que el catálogo es de la empresa (no hay sucursal) y lo de una habitación sí, que el operador mira pero no cambia y que con el módulo en desarrollo no sale ningún dato.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";
const DOBLE = {
  maximoAdultos: "2",
  maximoMenores: "1",
  plazas: "2",
  plazasEnCamaCompartida: "2",
  maximoCamasExtra: "1",
  maximoCunas: "1",
};

describe.skipIf(base === null)("armados y camas de la web", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let d: DependenciasDeReservasWeb;
  let a: MundoDeReservas;
  let b: MundoDeReservas;
  let norte: string;
  let operador: () => ContextoOperativo;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 6);
    const casos = armarCasosDeReservas(entorno);
    const consultas = armarConsultasDeReservas(entorno);
    d = {
      casosDeUso: () => casos,
      consultas: () => consultas,
      respuesta: { registrar: () => undefined },
    };
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    a = await crearMundoDeReservas(entornoBase, dueno);
    b = await crearMundoDeReservas(entornoBase, dueno);
    norte = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [a.empresa],
      )
    ).rows[0]?.id as string;
    const deOperador = await sumarPersonaDeReservas(dueno, a, "OPERADOR");
    operador = () => deOperador();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const codigo = (r: Respuesta<unknown>) => (r.ok ? null : r.error.codigo);
  const dato = <T>(r: Respuesta<T>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${r.error.codigo}`);
    return r.dato;
  };
  const contar = async (texto: string, parametros: unknown[]) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const auditadas = (entidad: string, accion: string) =>
    contar("select count(*) as n from auditoria_empresa where entidad_id = $1 and accion = $2", [
      entidad,
      accion,
    ]);
  const nuevaCama = async (mundo: MundoDeReservas = a, descripcion = "2 camas individuales") =>
    dato(
      await crearLaCama(d, mundo.ctx(), {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Cama"),
        descripcion,
      }),
    ).camaId;
  const nuevoArmado = async (
    mundo: MundoDeReservas = a,
    parcial: Record<string, unknown> = {},
  ): Promise<string> =>
    dato(
      await crearElArmado(d, mundo.ctx(), {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Armado"),
        plazas: "2",
        camaIds: [],
        ...parcial,
      }),
    ).armadoId;
  const versionDeArmado = async (id: string) =>
    (
      await verLosArmados(d, a.ctx())
        .then(dato)
        .then((l) => l.armados.find((x) => x.id === id))
    )?.version ?? 0;
  const habitacion = async (mundo: MundoDeReservas = a, sucursal: string = mundo.sucursal) => {
    const tipoId = dato(
      await crearElTipo(d, mundo.ctx(), sucursal, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        ...DOBLE,
      }),
    ).tipoId;
    return dato(
      await crearLaHabitacion(d, mundo.ctx(), sucursal, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Hab"),
        tipoId,
        horaEntrada: "14:00",
        horaSalida: "10:00",
      }),
    ).habitacionId;
  };

  it("CREAR ARMADO: guardar dos veces con la misma clave es un solo armado, con sus camas y una sola auditoría", async () => {
    const camaId = await nuevaCama();
    const pedido = {
      claveDeCreacion: randomUUID(),
      nombre: nombreUnico("Doble twin"),
      plazas: "2",
      camaIds: [camaId],
    };
    const primero = dato(await crearElArmado(d, a.ctx(), pedido));
    const segundo = dato(await crearElArmado(d, a.ctx(), pedido));
    expect(primero).toEqual({ armadoId: pedido.claveDeCreacion, yaExistia: false });
    expect(segundo).toEqual({ armadoId: pedido.claveDeCreacion, yaExistia: true });
    expect(
      await contar("select count(*) as n from armado where id = $1", [pedido.claveDeCreacion]),
    ).toBe(1);
    expect(await auditadas(pedido.claveDeCreacion, "ARMADO_CREADO")).toBe(1);
    expect(await auditadas(pedido.claveDeCreacion, "CAMAS_DEL_ARMADO_DEFINIDAS")).toBe(1);
    const lista = dato(await verLosArmados(d, a.ctx()));
    expect(
      lista.armados.find((x) => x.id === pedido.claveDeCreacion)?.camas.map((c) => c.id),
    ).toEqual([camaId]);
    // La misma clave con otro contenido no es una repetición: sale el genérico y no escribe.
    expect(codigo(await crearElArmado(d, a.ctx(), { ...pedido, plazas: "3" }))).toBe(GENERICO);
  });

  it("CREAR ARMADO: sin camas no define nada; lo inválido o repetido es el genérico y no escribe", async () => {
    const id = await nuevoArmado();
    expect(await auditadas(id, "CAMAS_DEL_ARMADO_DEFINIDAS")).toBe(0);
    const antes = await contar("select count(*) as n from armado where empresa_id = $1", [
      a.empresa,
    ]);
    const nombre = nombreUnico("Repetido");
    dato(
      await crearElArmado(d, a.ctx(), {
        claveDeCreacion: randomUUID(),
        nombre,
        plazas: "1",
        camaIds: [],
      }),
    );
    for (const malo of [
      { nombre: nombre.toUpperCase() },
      { nombre: "" },
      { nombre: "<b>" },
      { plazas: "0" },
      { plazas: "100" },
      { plazas: "dos" },
      { plazas: "" },
      { camaIds: ["x"] },
      { claveDeCreacion: "x" },
    ]) {
      const r = await crearElArmado(d, a.ctx(), {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Nuevo"),
        plazas: "2",
        camaIds: [],
        ...malo,
      });
      expect(codigo(r), JSON.stringify(malo)).toBe(GENERICO);
    }
    expect(
      await contar("select count(*) as n from armado where empresa_id = $1", [a.empresa]),
    ).toBe(antes + 1);
  });

  it("CREAR ARMADO: si las camas se rechazan, el armado ya quedó y repetir con la misma clave lo retoma sin duplicar", async () => {
    const desactivada = await nuevaCama();
    const v = (
      await dueno.query<{ version: number }>("select version from cama where id = $1", [
        desactivada,
      ])
    ).rows[0]?.version as number;
    dato(
      await cambiarElEstadoDeLaCama(d, a.ctx(), { camaId: desactivada, versionEsperada: v }, false),
    );
    const buena = await nuevaCama();
    const pedido = {
      claveDeCreacion: randomUUID(),
      nombre: nombreUnico("Retomado"),
      plazas: "2",
      camaIds: [desactivada],
    };
    expect(codigo(await crearElArmado(d, a.ctx(), pedido))).toBe(GENERICO);
    // Una cama que no existe, igual: el armado queda y las camas no.
    const inexistente = {
      ...pedido,
      claveDeCreacion: randomUUID(),
      nombre: nombreUnico("Sin cama"),
      camaIds: [randomUUID()],
    };
    expect(codigo(await crearElArmado(d, a.ctx(), inexistente))).toBe(GENERICO);
    expect(
      await contar("select count(*) as n from armado_cama where armado_id = $1", [
        inexistente.claveDeCreacion,
      ]),
    ).toBe(0);
    expect(
      await contar("select count(*) as n from armado where id = $1", [pedido.claveDeCreacion]),
    ).toBe(1);
    const retomado = dato(await crearElArmado(d, a.ctx(), { ...pedido, camaIds: [buena] }));
    expect(retomado).toEqual({ armadoId: pedido.claveDeCreacion, yaExistia: true });
    expect(
      await contar("select count(*) as n from armado where id = $1", [pedido.claveDeCreacion]),
    ).toBe(1);
    expect(await auditadas(pedido.claveDeCreacion, "ARMADO_CREADO")).toBe(1);
  });

  it("LISTA DE ARMADOS: solo lo declarado, con las camas que ofrece y en cuántas habitaciones se admite", async () => {
    const camaId = await nuevaCama();
    const armadoId = await nuevoArmado(a, { camaIds: [camaId] });
    const hab = await habitacion();
    dato(
      await definirLosArmadosDeLaHabitacion(d, a.ctx(), a.sucursal, {
        habitacionId: hab,
        armadoIds: [armadoId],
      }),
    );
    const lista = dato(await verLosArmados(d, a.ctx()));
    expect(Object.keys(lista).sort()).toEqual(["armados", "camas"]);
    const fila = lista.armados.find((x) => x.id === armadoId);
    expect(Object.keys(fila ?? {}).sort()).toEqual(
      ["activo", "camas", "habitaciones", "id", "nombre", "plazas", "version"].sort(),
    );
    expect(fila).toMatchObject({ plazas: 2, activo: true, habitaciones: 1 });
    expect(fila?.camas.map((c) => Object.keys(c).sort())).toEqual([
      ["descripcion", "id", "nombre"],
    ]);
    expect(Object.keys(lista.camas[0] ?? {}).sort()).toEqual(
      ["activa", "descripcion", "id", "nombre", "version"].sort(),
    );
    // Otra empresa no ve nada de esta.
    expect(dato(await verLosArmados(d, b.ctx())).armados.some((x) => x.id === armadoId)).toBe(
      false,
    );
  });

  it("EDITAR ARMADO: cambia el nombre y las camas; repetirlo no escribe ni audita de nuevo; una versión vieja es el genérico", async () => {
    const c1 = await nuevaCama();
    const c2 = await nuevaCama();
    const armadoId = await nuevoArmado(a, { camaIds: [c1] });
    const version = await versionDeArmado(armadoId);
    const pedido = {
      armadoId,
      versionEsperada: version,
      nombre: nombreUnico("Renombrado"),
      camaIds: [c2],
    };
    expect(dato(await editarElArmado(d, a.ctx(), pedido))).toEqual({ armadoId, yaEstaba: false });
    expect(dato(await editarElArmado(d, a.ctx(), pedido))).toEqual({ armadoId, yaEstaba: true });
    expect(await auditadas(armadoId, "ARMADO_EDITADO")).toBe(1);
    expect(await auditadas(armadoId, "CAMAS_DEL_ARMADO_DEFINIDAS")).toBe(2);
    const fila = dato(await verLosArmados(d, a.ctx())).armados.find((x) => x.id === armadoId);
    expect(fila?.camas.map((c) => c.id)).toEqual([c2]);
    // Dejar todas sin marcar: ninguna cama.
    const sin = { ...pedido, versionEsperada: await versionDeArmado(armadoId), camaIds: [] };
    expect(dato(await editarElArmado(d, a.ctx(), sin)).yaEstaba).toBe(false);
    expect(
      dato(await verLosArmados(d, a.ctx())).armados.find((x) => x.id === armadoId)?.camas,
    ).toEqual([]);
    // La versión que se vio ya no es la vigente y el nombre cambia: no escribe.
    const vieja = { armadoId, versionEsperada: version, nombre: nombreUnico("Otro"), camaIds: [] };
    expect(codigo(await editarElArmado(d, a.ctx(), vieja))).toBe(GENERICO);
    expect(codigo(await editarElArmado(d, b.ctx(), { ...vieja, versionEsperada: 1 }))).toBe(
      GENERICO,
    );
  });

  it("ACTIVAR Y DESACTIVAR ARMADO: repetirlo es éxito sin escribir ni auditar", async () => {
    const armadoId = await nuevoArmado();
    const version = await versionDeArmado(armadoId);
    const pedido = { armadoId, versionEsperada: version };
    expect(dato(await cambiarElEstadoDelArmado(d, a.ctx(), pedido, false))).toEqual({
      armadoId,
      yaEstaba: false,
    });
    expect(dato(await cambiarElEstadoDelArmado(d, a.ctx(), pedido, false)).yaEstaba).toBe(true);
    expect(await auditadas(armadoId, "ARMADO_DESACTIVADO")).toBe(1);
    const nueva = { armadoId, versionEsperada: await versionDeArmado(armadoId) };
    expect(dato(await cambiarElEstadoDelArmado(d, a.ctx(), nueva, true)).yaEstaba).toBe(false);
    expect(dato(await cambiarElEstadoDelArmado(d, a.ctx(), nueva, true)).yaEstaba).toBe(true);
    expect(await auditadas(armadoId, "ARMADO_REACTIVADO")).toBe(1);
    expect(codigo(await cambiarElEstadoDelArmado(d, b.ctx(), nueva, false))).toBe(GENERICO);
    expect(
      codigo(
        await cambiarElEstadoDelArmado(d, a.ctx(), { armadoId: "x", versionEsperada: 1 }, false),
      ),
    ).toBe(GENERICO);
  });

  it("CAMAS: crear dos veces es una sola; editar y activar no escriben de nuevo; lo repetido o inválido es el genérico", async () => {
    const pedido = {
      claveDeCreacion: randomUUID(),
      nombre: nombreUnico("Twin"),
      descripcion: "2 camas individuales",
    };
    expect(dato(await crearLaCama(d, a.ctx(), pedido))).toEqual({
      camaId: pedido.claveDeCreacion,
      yaExistia: false,
    });
    expect(dato(await crearLaCama(d, a.ctx(), pedido)).yaExistia).toBe(true);
    expect(await auditadas(pedido.claveDeCreacion, "CAMA_CREADA")).toBe(1);
    expect(codigo(await crearLaCama(d, a.ctx(), { ...pedido, descripcion: "otra" }))).toBe(
      GENERICO,
    );
    for (const malo of [
      { nombre: pedido.nombre.toLowerCase() },
      { nombre: "" },
      { descripcion: "" },
      { descripcion: "<b>" },
    ]) {
      expect(
        codigo(
          await crearLaCama(d, a.ctx(), { ...pedido, claveDeCreacion: randomUUID(), ...malo }),
        ),
        JSON.stringify(malo),
      ).toBe(GENERICO);
    }
    const lista = dato(await verLasCamas(d, a.ctx()));
    expect(Object.keys(lista)).toEqual(["camas"]);
    const fila = lista.camas.find((x) => x.id === pedido.claveDeCreacion);
    expect(fila).toMatchObject({
      nombre: pedido.nombre,
      descripcion: pedido.descripcion,
      activa: true,
    });
    const cambio = {
      camaId: pedido.claveDeCreacion,
      versionEsperada: fila?.version ?? 0,
      nombre: nombreUnico("Twin nueva"),
      descripcion: "Una cama",
    };
    expect(dato(await editarLaCama(d, a.ctx(), cambio)).yaEstaba).toBe(false);
    expect(dato(await editarLaCama(d, a.ctx(), cambio)).yaEstaba).toBe(true);
    expect(await auditadas(pedido.claveDeCreacion, "CAMA_EDITADA")).toBe(1);
    const v =
      dato(await verLasCamas(d, a.ctx())).camas.find((x) => x.id === pedido.claveDeCreacion)
        ?.version ?? 0;
    expect(
      dato(
        await cambiarElEstadoDeLaCama(
          d,
          a.ctx(),
          { camaId: pedido.claveDeCreacion, versionEsperada: v },
          false,
        ),
      ).yaEstaba,
    ).toBe(false);
    expect(
      dato(
        await cambiarElEstadoDeLaCama(
          d,
          a.ctx(),
          { camaId: pedido.claveDeCreacion, versionEsperada: v },
          false,
        ),
      ).yaEstaba,
    ).toBe(true);
    expect(
      dato(await verLasCamas(d, a.ctx())).camas.find((x) => x.id === pedido.claveDeCreacion)
        ?.activa,
    ).toBe(false);
    expect(
      dato(await verLasCamas(d, b.ctx())).camas.some((x) => x.id === pedido.claveDeCreacion),
    ).toBe(false);
    expect(codigo(await editarLaCama(d, b.ctx(), cambio))).toBe(GENERICO);
  });

  it("ARMADOS DE LA HABITACIÓN: define el conjunto final; repetirlo no escribe; los de la sucursal de trabajo salen en la lista", async () => {
    const hab = await habitacion();
    const x = await nuevoArmado();
    const y = await nuevoArmado();
    const pedido = { habitacionId: hab, armadoIds: [x, y] };
    expect(
      dato(await definirLosArmadosDeLaHabitacion(d, a.ctx(), a.sucursal, pedido)).yaEstaba,
    ).toBe(false);
    expect(
      dato(await definirLosArmadosDeLaHabitacion(d, a.ctx(), a.sucursal, pedido)).yaEstaba,
    ).toBe(true);
    expect(await auditadas(hab, "ARMADOS_DE_LA_HABITACION_DEFINIDOS")).toBe(1);
    const lista = dato(await verLosArmadosDeLasHabitaciones(d, a.ctx(), a.sucursal));
    expect(Object.keys(lista).sort()).toEqual(["admitidos", "armados"]);
    expect(
      lista.admitidos
        .filter((p) => p.habitacionId === hab)
        .map((p) => p.armadoId)
        .sort(),
    ).toEqual([x, y].sort());
    expect(Object.keys(lista.armados[0] ?? {}).sort()).toEqual([
      "activo",
      "id",
      "nombre",
      "plazas",
    ]);
    // Dejar de admitir uno y dejar todos sin marcar.
    expect(
      dato(
        await definirLosArmadosDeLaHabitacion(d, a.ctx(), a.sucursal, {
          habitacionId: hab,
          armadoIds: [y],
        }),
      ).yaEstaba,
    ).toBe(false);
    dato(
      await definirLosArmadosDeLaHabitacion(d, a.ctx(), a.sucursal, {
        habitacionId: hab,
        armadoIds: [],
      }),
    );
    expect(
      dato(await verLosArmadosDeLasHabitaciones(d, a.ctx(), a.sucursal)).admitidos.some(
        (p) => p.habitacionId === hab,
      ),
    ).toBe(false);
  });

  it("ARMADOS DE LA HABITACIÓN: sin sucursal, de otra sucursal, de otra empresa o sin forma es el genérico y no cambia nada; uno que excede el tipo, también", async () => {
    const hab = await habitacion();
    const grande = await nuevoArmado(a, { plazas: "5" });
    const chico = await nuevoArmado();
    expect(
      codigo(
        await definirLosArmadosDeLaHabitacion(d, a.ctx(), "", {
          habitacionId: hab,
          armadoIds: [chico],
        }),
      ),
    ).toBe(GENERICO);
    expect(codigo(await verLosArmadosDeLasHabitaciones(d, a.ctx(), ""))).toBe(GENERICO);
    const deNorte = await habitacion(a, norte);
    expect(
      codigo(
        await definirLosArmadosDeLaHabitacion(d, a.ctx(), a.sucursal, {
          habitacionId: deNorte,
          armadoIds: [chico],
        }),
      ),
    ).toBe(GENERICO);
    expect(
      codigo(
        await definirLosArmadosDeLaHabitacion(d, b.ctx(), b.sucursal, {
          habitacionId: hab,
          armadoIds: [chico],
        }),
      ),
    ).toBe(GENERICO);
    for (const malo of [
      { habitacionId: "x" },
      { armadoIds: ["x"] },
      { armadoIds: [randomUUID()] },
      { armadoIds: [grande] },
    ]) {
      expect(
        codigo(
          await definirLosArmadosDeLaHabitacion(d, a.ctx(), a.sucursal, {
            habitacionId: hab,
            armadoIds: [],
            ...malo,
          }),
        ),
        JSON.stringify(malo),
      ).toBe(GENERICO);
    }
    expect(
      await contar("select count(*) as n from habitacion_armado where recurso_id = any($1)", [
        [hab, deNorte],
      ]),
    ).toBe(0);
  });

  it("PERMISOS: el operador ve las listas pero no cambia nada; un rol propio con las acciones puede lo suyo", async () => {
    const camaId = await nuevaCama();
    const armadoId = await nuevoArmado();
    expect(dato(await verLosArmados(d, operador())).armados.some((x) => x.id === armadoId)).toBe(
      true,
    );
    expect(dato(await verLasCamas(d, operador())).camas.some((x) => x.id === camaId)).toBe(true);
    expect(
      codigo(
        await crearElArmado(d, operador(), {
          claveDeCreacion: randomUUID(),
          nombre: nombreUnico("Op"),
          plazas: "1",
          camaIds: [],
        }),
      ),
    ).not.toBeNull();
    expect(
      codigo(
        await crearLaCama(d, operador(), {
          claveDeCreacion: randomUUID(),
          nombre: nombreUnico("Op"),
          descripcion: "x",
        }),
      ),
    ).not.toBeNull();
    expect(
      codigo(
        await cambiarElEstadoDelArmado(
          d,
          operador(),
          { armadoId, versionEsperada: await versionDeArmado(armadoId) },
          false,
        ),
      ),
    ).not.toBeNull();
    expect(
      codigo(
        await definirLosArmadosDeLaHabitacion(d, operador(), a.sucursal, {
          habitacionId: await habitacion(),
          armadoIds: [],
        }),
      ),
    ).not.toBeNull();
    const soloArmados = await personaConRolPropio(dueno, {
      empresa: a.empresa,
      sucursal: a.sucursal,
      acciones: ["armados.ver", "armados.crear"],
      ahora: ahoraDeLaCorrida(),
    });
    // Ver armados cuenta las habitaciones (otra acción): sin `habitaciones.ver` la lista se rechaza con el motivo del guard.
    expect(codigo(await verLosArmados(d, soloArmados))).not.toBeNull();
    const delegado = await personaConRolPropio(dueno, {
      empresa: a.empresa,
      sucursal: a.sucursal,
      acciones: ["armados.ver", "armados.crear", "armados.editar", "camas.ver", "habitaciones.ver"],
      ahora: ahoraDeLaCorrida(),
    });
    expect(dato(await verLosArmados(d, delegado)).armados.length).toBeGreaterThan(0);
    const propio = await crearElArmado(d, delegado, {
      claveDeCreacion: randomUUID(),
      nombre: nombreUnico("Del"),
      plazas: "1",
      camaIds: [],
    });
    expect(propio.ok).toBe(true);
  });

  it("PERMISOS: con el módulo en desarrollo (el catálogo real de hoy) no sale ningún dato", async () => {
    const reales = { catalogo: CATALOGO_DE_MODULOS, permisos: PERMISOS_DE_EMPRESA };
    const consultas = armarConsultasDeReservas(entorno, reales);
    const casos = armarCasosDeReservas(entorno, reales);
    const cerrado: DependenciasDeReservasWeb = {
      casosDeUso: () => casos,
      consultas: () => consultas,
      respuesta: d.respuesta,
    };
    for (const lista of [
      await verLosArmados(cerrado, a.ctx()),
      await verLasCamas(cerrado, a.ctx()),
    ]) {
      expect(lista.ok).toBe(false);
      expect(Object.keys(lista)).toEqual(["ok", "error"]);
    }
    expect(
      (
        await crearLaCama(cerrado, a.ctx(), {
          claveDeCreacion: randomUUID(),
          nombre: nombreUnico("X"),
          descripcion: "x",
        })
      ).ok,
    ).toBe(false);
  });

  it("el genérico es el de siempre", () => {
    expect(errorDeCodigo(GENERICO).codigo).toBe(GENERICO);
  });
});
