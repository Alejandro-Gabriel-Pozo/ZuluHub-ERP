import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import { errorDeCodigo, type Respuesta } from "../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import {
  cambiarElEstadoDelTipo,
  cambiarLaCapacidad,
  crearElTipo,
  crearLaHabitacion,
  darDeBajaLaHabitacion,
  editarElTipo,
  editarLaHabitacion,
  moverLaHabitacionDeTipo,
  reactivarLaHabitacion,
  verLasHabitaciones,
  verLosTiposDeHabitacion,
  type DependenciasDeReservasWeb,
} from "../../src/composicion/reservas-web";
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
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { nombreUnico } from "./unicos";

/**
 * Las pantallas «Tipos de habitación» y «Habitaciones» de la web (`reservas-web.ts`, PR-RES-1) contra una base real y los roles reales: lo que la pantalla recibe (lista blanca), que
 * guardar dos veces es una sola alta y una sola auditoría, que dos pestañas no se pisan (versión vieja rechazada; el mismo nombre a la vez lo frena la única de la base con su texto
 * propio), los textos propios de la capacidad y de «ya cargado», el genérico para lo demás, que la sucursal la fija el servidor (vacía cierra; lo de otra sucursal o de otra empresa no
 * existe) y que el operador solo mira.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";
const ACCIONES_DE_RESERVAS = [
  "tipos_de_habitacion.ver",
  "tipos_de_habitacion.crear",
  "tipos_de_habitacion.editar",
  "tipos_de_habitacion.desactivar",
  "tipos_de_habitacion.reactivar",
  "habitaciones.ver",
  "habitaciones.crear",
  "habitaciones.editar",
  "habitaciones.dar_de_baja",
  "habitaciones.reactivar",
];
const DOBLE = {
  maximoAdultos: "2",
  maximoMenores: "1",
  plazas: "2",
  plazasEnCamaCompartida: "2",
  maximoCamasExtra: "1",
  maximoCunas: "1",
};

describe.skipIf(base === null)("reservas de la web: tipos de habitación y habitaciones", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let d: DependenciasDeReservasWeb;
  let registrados: string[];
  let a: MundoDeReservas;
  let b: MundoDeReservas;
  let norte: string;
  let operador: () => ContextoOperativo;
  let deNorte: () => ContextoOperativo;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 6);
    const casos = armarCasosDeReservas(entorno);
    const consultas = armarConsultasDeReservas(entorno);
    registrados = [];
    d = {
      casosDeUso: () => casos,
      consultas: () => consultas,
      respuesta: { registrar: (detalle) => registrados.push(detalle) },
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
    const contexto = await personaConRolPropio(dueno, {
      empresa: a.empresa,
      sucursal: norte,
      acciones: ACCIONES_DE_RESERVAS,
      ahora: ahoraDeLaCorrida(),
    });
    deNorte = () => ({ ...contexto, ahora: ahoraDeLaCorrida() });
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const dia = (desplazamiento: number): string => {
    const r = sumarDiasCiviles(hoyDeNegocio(), desplazamiento);
    if (!r.ok) throw new Error(r.error);
    return r.valor;
  };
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
  const tiposDe = (sucursal: string) =>
    contar("select count(*) as n from categoria_de_recurso where sucursal_id = $1", [sucursal]);
  const recursosDe = (sucursal: string) =>
    contar("select count(*) as n from recurso where sucursal_id = $1", [sucursal]);
  const nuevoTipo = async (
    ctx: () => ContextoOperativo = a.ctx,
    sucursal: string = a.sucursal,
  ): Promise<string> =>
    dato(
      await crearElTipo(d, ctx(), sucursal, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        ...DOBLE,
      }),
    ).tipoId;
  const nuevaHabitacion = async (
    tipoId: string,
    ctx: () => ContextoOperativo = a.ctx,
    sucursal: string = a.sucursal,
  ): Promise<string> =>
    dato(
      await crearLaHabitacion(d, ctx(), sucursal, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Hab"),
        tipoId,
        horaEntrada: "14:00",
        horaSalida: "10:00",
      }),
    ).habitacionId;
  const tipoEnLaLista = async (tipoId: string, sucursal = a.sucursal) =>
    dato(await verLosTiposDeHabitacion(d, a.ctx(), sucursal)).tipos.find((t) => t.id === tipoId);
  const habitacionEnLaLista = async (habitacionId: string) =>
    dato(await verLasHabitaciones(d, a.ctx(), a.sucursal)).habitaciones.find(
      (h) => h.id === habitacionId,
    );

  it("LISTA DE TIPOS: solo lo declarado, con el día de negocio, la capacidad de hoy, la próxima y cuántas habitaciones", async () => {
    const tipoId = await nuevoTipo();
    await nuevaHabitacion(tipoId);
    dato(
      await cambiarLaCapacidad(d, a.ctx(), a.sucursal, {
        claveDeCreacion: randomUUID(),
        tipoId,
        vigenteDesde: dia(5),
        ...DOBLE,
        maximoAdultos: "3",
      }),
    );
    const lista = dato(await verLosTiposDeHabitacion(d, a.ctx(), a.sucursal));
    expect(Object.keys(lista).sort()).toEqual(["hoy", "tipos", "tiposDeEmpresa"]);
    expect(lista.hoy).toBe(hoyDeNegocio());
    const tipo = lista.tipos.find((t) => t.id === tipoId);
    expect(Object.keys(tipo ?? {}).sort()).toEqual(
      [
        "activo",
        "capacidad",
        "encuadre",
        "habitaciones",
        "id",
        "nombre",
        "proximaCapacidad",
        "tipoDeEmpresaId",
        "version",
      ].sort(),
    );
    expect(tipo).toMatchObject({
      encuadre: "HOSPEDAJE",
      activo: true,
      habitaciones: 1,
      capacidad: { maximoAdultos: 2, maximoMenores: 1, plazas: 2, maximoCunas: 1 },
      proximaCapacidad: { vigenteDesde: dia(5), capacidad: { maximoAdultos: 3 } },
    });
    expect(Object.keys(tipo?.capacidad ?? {}).sort()).toEqual(
      [
        "maximoAdultos",
        "maximoCamasExtra",
        "maximoCunas",
        "maximoMenores",
        "plazas",
        "plazasEnCamaCompartida",
      ].sort(),
    );
  });

  it("LISTA DE HABITACIONES: solo lo declarado, con el nombre del tipo de hoy, el próximo tipo, la baja programada y las dadas de baja", async () => {
    const tipoId = await nuevoTipo();
    const otroTipo = await nuevoTipo();
    const habitacionId = await nuevaHabitacion(tipoId);
    dato(
      await moverLaHabitacionDeTipo(d, a.ctx(), a.sucursal, {
        claveDeCreacion: randomUUID(),
        habitacionId,
        tipoId: otroTipo,
        vigenteDesde: dia(4),
      }),
    );
    const vista = await habitacionEnLaLista(habitacionId);
    const tipo = await tipoEnLaLista(tipoId);
    const otro = await tipoEnLaLista(otroTipo);
    expect(Object.keys(vista ?? {}).sort()).toEqual(
      [
        "bajaProgramada",
        "dadaDeBaja",
        "horaEntrada",
        "horaSalida",
        "id",
        "nombre",
        "proximoTipo",
        "tipo",
        "version",
      ].sort(),
    );
    expect(vista).toMatchObject({
      horaEntrada: "14:00",
      horaSalida: "10:00",
      dadaDeBaja: false,
      bajaProgramada: null,
      tipo: { id: tipoId, nombre: tipo?.nombre },
      proximoTipo: { id: otroTipo, nombre: otro?.nombre, vigenteDesde: dia(4) },
    });
    const lista = dato(await verLasHabitaciones(d, a.ctx(), a.sucursal));
    expect(Object.keys(lista).sort()).toEqual(["habitaciones", "hoy", "tipos"]);
    expect(lista.hoy).toBe(hoyDeNegocio());
    expect(lista.tipos.find((t) => t.id === tipoId)).toEqual({
      id: tipoId,
      nombre: tipo?.nombre,
      activo: true,
    });

    dato(
      await darDeBajaLaHabitacion(d, a.ctx(), a.sucursal, {
        habitacionId,
        versionEsperada: vista?.version,
        desde: dia(6),
      }),
    );
    expect(await habitacionEnLaLista(habitacionId)).toMatchObject({
      dadaDeBaja: false,
      bajaProgramada: dia(6),
    });
    const enUnaSemana = new Date(ahoraDeLaCorrida().getTime() + 7 * 24 * 60 * 60 * 1000);
    const despues = dato(await verLasHabitaciones(d, a.ctx(enUnaSemana), a.sucursal));
    expect(despues.hoy).toBe(dia(7));
    expect(despues.habitaciones.find((h) => h.id === habitacionId)).toMatchObject({
      dadaDeBaja: true,
      bajaProgramada: null,
    });
  });

  it("IDEMPOTENCIA: el mismo alta de un tipo dos veces (y dos a la vez) es un solo tipo y una sola auditoría", async () => {
    const clave = randomUUID();
    const pedido = {
      claveDeCreacion: clave,
      nombre: nombreUnico("Doble"),
      encuadre: "HOSPEDAJE",
      ...DOBLE,
    };
    const antes = await tiposDe(a.sucursal);
    const [x, y] = await Promise.all([
      crearElTipo(d, a.ctx(), a.sucursal, pedido),
      crearElTipo(d, a.ctx(), a.sucursal, pedido),
    ]);
    const z = await crearElTipo(d, a.ctx(), a.sucursal, pedido);
    expect([x, y, z].filter((r) => r.ok).length).toBeGreaterThanOrEqual(2);
    expect(z).toEqual({ ok: true, dato: { tipoId: clave, yaExistia: true } });
    expect(await tiposDe(a.sucursal)).toBe(antes + 1);
    expect(await auditadas(clave, "TIPO_DE_HABITACION_CREADO")).toBe(1);
  });

  it("IDEMPOTENCIA: la misma alta de una habitación y el mismo cambio de tipo dos veces dejan uno solo", async () => {
    const tipoId = await nuevoTipo();
    const otroTipo = await nuevoTipo();
    const clave = randomUUID();
    const pedido = {
      claveDeCreacion: clave,
      nombre: nombreUnico("Hab"),
      tipoId,
      horaEntrada: "15:00",
      horaSalida: "11:00",
    };
    const antes = await recursosDe(a.sucursal);
    expect(await crearLaHabitacion(d, a.ctx(), a.sucursal, pedido)).toEqual({
      ok: true,
      dato: { habitacionId: clave, yaExistia: false },
    });
    expect(await crearLaHabitacion(d, a.ctx(), a.sucursal, pedido)).toEqual({
      ok: true,
      dato: { habitacionId: clave, yaExistia: true },
    });
    expect(await recursosDe(a.sucursal)).toBe(antes + 1);
    expect(await auditadas(clave, "HABITACION_CREADA")).toBe(1);
    const mover = {
      claveDeCreacion: randomUUID(),
      habitacionId: clave,
      tipoId: otroTipo,
      vigenteDesde: dia(2),
    };
    expect(await moverLaHabitacionDeTipo(d, a.ctx(), a.sucursal, mover)).toEqual({
      ok: true,
      dato: { habitacionId: clave },
    });
    expect(await moverLaHabitacionDeTipo(d, a.ctx(), a.sucursal, mover)).toMatchObject({
      ok: true,
    });
    expect(await auditadas(clave, "HABITACION_CAMBIADA_DE_TIPO")).toBe(1);
  });

  it("DOS PESTAÑAS: editar con la versión vieja no escribe; desactivar y reactivar repetidos devuelven yaEstaba", async () => {
    const tipoId = await nuevoTipo();
    const visto = await tipoEnLaLista(tipoId);
    const primera = dato(
      await editarElTipo(d, a.ctx(), a.sucursal, {
        tipoId,
        versionEsperada: visto?.version,
        nombre: nombreUnico("Primera"),
        encuadre: "LOCACION",
      }),
    );
    expect(Object.keys(primera).sort()).toEqual(["tipoId", "version"]);
    const segunda = await editarElTipo(d, a.ctx(), a.sucursal, {
      tipoId,
      versionEsperada: visto?.version,
      nombre: nombreUnico("Segunda"),
      encuadre: "HOSPEDAJE",
    });
    expect(segunda.ok).toBe(false);
    expect(await tipoEnLaLista(tipoId)).toMatchObject({
      encuadre: "LOCACION",
      version: primera.version,
    });
    expect(await auditadas(tipoId, "TIPO_DE_HABITACION_EDITADO")).toBe(1);

    const pedido = { tipoId, versionEsperada: primera.version };
    expect(await cambiarElEstadoDelTipo(d, a.ctx(), a.sucursal, pedido, false)).toEqual({
      ok: true,
      dato: { tipoId, yaEstaba: false },
    });
    expect((await tipoEnLaLista(tipoId))?.activo).toBe(false);
    const desactivado = await tipoEnLaLista(tipoId);
    const otra = await cambiarElEstadoDelTipo(
      d,
      a.ctx(),
      a.sucursal,
      { tipoId, versionEsperada: desactivado?.version },
      false,
    );
    expect(otra).toEqual({ ok: true, dato: { tipoId, yaEstaba: true } });
    expect(await auditadas(tipoId, "TIPO_DE_HABITACION_DESACTIVADO")).toBe(1);
    expect(
      await cambiarElEstadoDelTipo(
        d,
        a.ctx(),
        a.sucursal,
        { tipoId, versionEsperada: desactivado?.version },
        true,
      ),
    ).toEqual({ ok: true, dato: { tipoId, yaEstaba: false } });
  });

  it("DOS PESTAÑAS: la habitación con la versión vieja no se edita ni se da de baja; reactivar la vuelve a ofrecer", async () => {
    const habitacionId = await nuevaHabitacion(await nuevoTipo());
    const vista = await habitacionEnLaLista(habitacionId);
    const editada = dato(
      await editarLaHabitacion(d, a.ctx(), a.sucursal, {
        habitacionId,
        versionEsperada: vista?.version,
        nombre: nombreUnico("Editada"),
        horaEntrada: "13:00",
        horaSalida: "09:30",
      }),
    );
    expect(Object.keys(editada).sort()).toEqual(["habitacionId", "version"]);
    expect(
      (
        await darDeBajaLaHabitacion(d, a.ctx(), a.sucursal, {
          habitacionId,
          versionEsperada: vista?.version,
          desde: dia(3),
        })
      ).ok,
    ).toBe(false);
    expect(await habitacionEnLaLista(habitacionId)).toMatchObject({
      horaEntrada: "13:00",
      horaSalida: "09:30",
      bajaProgramada: null,
    });
    dato(
      await darDeBajaLaHabitacion(d, a.ctx(), a.sucursal, {
        habitacionId,
        versionEsperada: editada.version,
        desde: dia(3),
      }),
    );
    const dadaDeBaja = await habitacionEnLaLista(habitacionId);
    expect(dadaDeBaja?.bajaProgramada).toBe(dia(3));
    expect(
      await reactivarLaHabitacion(d, a.ctx(), a.sucursal, {
        habitacionId,
        versionEsperada: dadaDeBaja?.version,
      }),
    ).toEqual({ ok: true, dato: { habitacionId } });
    expect(await habitacionEnLaLista(habitacionId)).toMatchObject({
      bajaProgramada: null,
      dadaDeBaja: false,
    });
    expect(await auditadas(habitacionId, "HABITACION_REACTIVADA")).toBe(1);
  });

  it("DOS PESTAÑAS: el mismo nombre a la vez con claves distintas deja uno; el otro sale con su texto propio", async () => {
    const nombre = nombreUnico("Gemelo");
    const pedido = () => ({
      claveDeCreacion: randomUUID(),
      nombre,
      encuadre: "HOSPEDAJE",
      ...DOBLE,
    });
    const antes = await tiposDe(a.sucursal);
    const [x, y] = await Promise.all([
      crearElTipo(d, a.ctx(), a.sucursal, pedido()),
      crearElTipo(d, a.ctx(), a.sucursal, pedido()),
    ]);
    expect([x.ok, y.ok].sort()).toEqual([false, true]);
    expect([codigo(x), codigo(y)]).toContain("RESERVAS_TIPO_YA_EXISTE");
    expect(await tiposDe(a.sucursal)).toBe(antes + 1);

    const tipoId = await nuevoTipo();
    const habitacion = nombreUnico("Gemela");
    const deHabitacion = () => ({
      claveDeCreacion: randomUUID(),
      nombre: habitacion,
      tipoId,
      horaEntrada: "14:00",
      horaSalida: "10:00",
    });
    const [h1, h2] = await Promise.all([
      crearLaHabitacion(d, a.ctx(), a.sucursal, deHabitacion()),
      crearLaHabitacion(d, a.ctx(), a.sucursal, deHabitacion()),
    ]);
    expect([h1.ok, h2.ok].sort()).toEqual([false, true]);
    expect([codigo(h1), codigo(h2)]).toContain("RESERVAS_HABITACION_YA_EXISTE");
  });

  it("CAPACIDAD: un número sin forma o fuera de rango sale con su texto propio y no escribe", async () => {
    const antes = await tiposDe(a.sucursal);
    for (const malo of ["", "abc", "123", "-1", "1.5"]) {
      expect(
        codigo(
          await crearElTipo(d, a.ctx(), a.sucursal, {
            claveDeCreacion: randomUUID(),
            nombre: nombreUnico("Malo"),
            encuadre: "HOSPEDAJE",
            ...DOBLE,
            plazas: malo,
          }),
        ),
      ).toBe("RESERVAS_CAPACIDAD_INVALIDA");
    }
    expect(
      codigo(
        await crearElTipo(d, a.ctx(), a.sucursal, {
          claveDeCreacion: randomUUID(),
          nombre: nombreUnico("SinAdultos"),
          encuadre: "HOSPEDAJE",
          ...DOBLE,
          maximoAdultos: "0",
        }),
      ),
    ).toBe("RESERVAS_CAPACIDAD_INVALIDA");
    expect(await tiposDe(a.sucursal)).toBe(antes);
  });

  it("YA CARGADO: una capacidad o un cambio de tipo en un día que ya tiene uno salen con su texto propio", async () => {
    const tipoId = await nuevoTipo();
    expect(
      codigo(
        await cambiarLaCapacidad(d, a.ctx(), a.sucursal, {
          claveDeCreacion: randomUUID(),
          tipoId,
          vigenteDesde: dia(0),
          ...DOBLE,
        }),
      ),
    ).toBe("RESERVAS_YA_CARGADO");
    const otroTipo = await nuevoTipo();
    const habitacionId = await nuevaHabitacion(tipoId);
    const mover = () => ({
      claveDeCreacion: randomUUID(),
      habitacionId,
      tipoId: otroTipo,
      vigenteDesde: dia(2),
    });
    dato(await moverLaHabitacionDeTipo(d, a.ctx(), a.sucursal, mover()));
    expect(codigo(await moverLaHabitacionDeTipo(d, a.ctx(), a.sucursal, mover()))).toBe(
      "RESERVAS_YA_CARGADO",
    );
  });

  it("lo que no tiene texto propio sale con el genérico y sin detalle", async () => {
    const tipoId = await nuevoTipo();
    const genericos = [
      await crearElTipo(d, a.ctx(), a.sucursal, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Raro"),
        encuadre: "CAMPING",
        ...DOBLE,
      }),
      await crearElTipo(d, a.ctx(), a.sucursal, { nombre: "Sin clave" }),
      await crearLaHabitacion(d, a.ctx(), a.sucursal, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Hora"),
        tipoId,
        horaEntrada: "25:00",
        horaSalida: "10:00",
      }),
      await cambiarLaCapacidad(d, a.ctx(), a.sucursal, {
        claveDeCreacion: randomUUID(),
        tipoId,
        vigenteDesde: dia(-1),
        ...DOBLE,
      }),
    ];
    for (const r of genericos) expect(r).toEqual({ ok: false, error: errorDeCodigo(GENERICO) });
  });

  it("SUCURSAL: la fija el servidor; vacía cierra (nunca «todas») y no escribe", async () => {
    const tipoId = await nuevoTipo();
    const antes = await tiposDe(a.sucursal);
    expect(codigo(await verLosTiposDeHabitacion(d, a.ctx(), ""))).toBe(GENERICO);
    expect(codigo(await verLasHabitaciones(d, a.ctx(), ""))).toBe(GENERICO);
    expect(
      codigo(
        await crearElTipo(d, a.ctx(), "", {
          claveDeCreacion: randomUUID(),
          nombre: nombreUnico("Vacia"),
          encuadre: "HOSPEDAJE",
          ...DOBLE,
        }),
      ),
    ).toBe(GENERICO);
    expect(
      codigo(
        await crearLaHabitacion(d, a.ctx(), "", {
          claveDeCreacion: randomUUID(),
          nombre: nombreUnico("Vacia"),
          tipoId,
          horaEntrada: "14:00",
          horaSalida: "10:00",
        }),
      ),
    ).toBe(GENERICO);
    expect(await tiposDe(a.sucursal)).toBe(antes);
  });

  it("SUCURSAL: la lista es de la sucursal pedida; un tipo o una habitación de otra sucursal no existe, tampoco como destino", async () => {
    const delCentro = await nuevoTipo();
    const habitacionDelCentro = await nuevaHabitacion(delCentro);
    const deNorteTipo = await nuevoTipo(a.ctx, norte);
    const tiposDelNorte = dato(await verLosTiposDeHabitacion(d, a.ctx(), norte)).tipos;
    expect(tiposDelNorte.some((t) => t.id === deNorteTipo)).toBe(true);
    expect(tiposDelNorte.some((t) => t.id === delCentro)).toBe(false);
    const delNorte = dato(await verLasHabitaciones(d, a.ctx(), norte));
    expect(delNorte.habitaciones.some((h) => h.id === habitacionDelCentro)).toBe(false);
    expect(delNorte.tipos.some((t) => t.id === delCentro)).toBe(false);

    const visto = await tipoEnLaLista(delCentro);
    const vista = await habitacionEnLaLista(habitacionDelCentro);
    const intentos = [
      await editarElTipo(d, a.ctx(), norte, {
        tipoId: delCentro,
        versionEsperada: visto?.version,
        nombre: nombreUnico("Ajeno"),
        encuadre: "HOSPEDAJE",
      }),
      await cambiarElEstadoDelTipo(
        d,
        a.ctx(),
        norte,
        { tipoId: delCentro, versionEsperada: visto?.version },
        false,
      ),
      await cambiarLaCapacidad(d, a.ctx(), norte, {
        claveDeCreacion: randomUUID(),
        tipoId: delCentro,
        vigenteDesde: dia(3),
        ...DOBLE,
      }),
      await crearLaHabitacion(d, a.ctx(), norte, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Cruzada"),
        tipoId: delCentro,
        horaEntrada: "14:00",
        horaSalida: "10:00",
      }),
      await editarLaHabitacion(d, a.ctx(), norte, {
        habitacionId: habitacionDelCentro,
        versionEsperada: vista?.version,
        nombre: nombreUnico("Ajena"),
        horaEntrada: "14:00",
        horaSalida: "10:00",
      }),
      await darDeBajaLaHabitacion(d, a.ctx(), norte, {
        habitacionId: habitacionDelCentro,
        versionEsperada: vista?.version,
        desde: dia(3),
      }),
      await reactivarLaHabitacion(d, a.ctx(), norte, {
        habitacionId: habitacionDelCentro,
        versionEsperada: vista?.version,
      }),
      await moverLaHabitacionDeTipo(d, a.ctx(), a.sucursal, {
        claveDeCreacion: randomUUID(),
        habitacionId: habitacionDelCentro,
        tipoId: deNorteTipo,
        vigenteDesde: dia(3),
      }),
    ];
    for (const r of intentos) expect(r).toEqual({ ok: false, error: errorDeCodigo(GENERICO) });
    expect(await tipoEnLaLista(delCentro)).toEqual(visto);
    expect(await habitacionEnLaLista(habitacionDelCentro)).toEqual(vista);
  });

  it("SUCURSAL: quien trabaja en una sola no ve ni toca la otra, aunque la pida", async () => {
    const delCentro = await nuevoTipo();
    const lectura = await verLosTiposDeHabitacion(d, deNorte(), a.sucursal);
    expect(lectura.ok).toBe(false);
    expect(Object.keys(lectura)).toEqual(["ok", "error"]);
    expect((await verLasHabitaciones(d, deNorte(), a.sucursal)).ok).toBe(false);
    const antes = await tiposDe(a.sucursal);
    expect(
      (
        await crearElTipo(d, deNorte(), a.sucursal, {
          claveDeCreacion: randomUUID(),
          nombre: nombreUnico("Cruzado"),
          encuadre: "HOSPEDAJE",
          ...DOBLE,
        })
      ).ok,
    ).toBe(false);
    expect(await tiposDe(a.sucursal)).toBe(antes);
    expect(
      dato(await verLosTiposDeHabitacion(d, deNorte(), norte)).tipos.some(
        (t) => t.id === delCentro,
      ),
    ).toBe(false);
  });

  it("EMPRESAS: lo de otra empresa no se ve ni se toca, ni con su sucursal ni con la propia", async () => {
    const deA = await nuevoTipo();
    const visto = await tipoEnLaLista(deA);
    const conLaSucursalAjena = await verLosTiposDeHabitacion(d, b.ctx(), a.sucursal);
    expect(conLaSucursalAjena.ok ? conLaSucursalAjena.dato.tipos : []).toEqual([]);
    expect(
      dato(await verLosTiposDeHabitacion(d, b.ctx(), b.sucursal)).tipos.some((t) => t.id === deA),
    ).toBe(false);
    const intentos = [
      await editarElTipo(d, b.ctx(), b.sucursal, {
        tipoId: deA,
        versionEsperada: visto?.version,
        nombre: nombreUnico("Ajeno"),
        encuadre: "HOSPEDAJE",
      }),
      await crearLaHabitacion(d, b.ctx(), b.sucursal, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Ajena"),
        tipoId: deA,
        horaEntrada: "14:00",
        horaSalida: "10:00",
      }),
    ];
    for (const r of intentos) expect(r).toEqual({ ok: false, error: errorDeCodigo(GENERICO) });
    expect(
      (
        await editarElTipo(d, b.ctx(), a.sucursal, {
          tipoId: deA,
          versionEsperada: visto?.version,
          nombre: nombreUnico("Ajeno"),
          encuadre: "HOSPEDAJE",
        })
      ).ok,
    ).toBe(false);
    expect(await tipoEnLaLista(deA)).toEqual(visto);
  });

  it("PERMISOS: el operador mira las listas y no crea, cambia ni da de baja nada", async () => {
    const tipoId = await nuevoTipo();
    const habitacionId = await nuevaHabitacion(tipoId);
    expect(
      dato(await verLosTiposDeHabitacion(d, operador(), a.sucursal)).tipos.some(
        (t) => t.id === tipoId,
      ),
    ).toBe(true);
    expect(
      dato(await verLasHabitaciones(d, operador(), a.sucursal)).habitaciones.some(
        (h) => h.id === habitacionId,
      ),
    ).toBe(true);
    const visto = await tipoEnLaLista(tipoId);
    const vista = await habitacionEnLaLista(habitacionId);
    const antes = await tiposDe(a.sucursal);
    const intentos = [
      await crearElTipo(d, operador(), a.sucursal, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Operador"),
        encuadre: "HOSPEDAJE",
        ...DOBLE,
      }),
      await editarElTipo(d, operador(), a.sucursal, {
        tipoId,
        versionEsperada: visto?.version,
        nombre: nombreUnico("Operador"),
        encuadre: "HOSPEDAJE",
      }),
      await cambiarElEstadoDelTipo(
        d,
        operador(),
        a.sucursal,
        { tipoId, versionEsperada: visto?.version },
        false,
      ),
      await darDeBajaLaHabitacion(d, operador(), a.sucursal, {
        habitacionId,
        versionEsperada: vista?.version,
        desde: dia(3),
      }),
    ];
    for (const r of intentos) expect(r.ok).toBe(false);
    expect(await tiposDe(a.sucursal)).toBe(antes);
    expect(await tipoEnLaLista(tipoId)).toEqual(visto);
    expect(await habitacionEnLaLista(habitacionId)).toEqual(vista);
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
    const lista = await verLosTiposDeHabitacion(cerrado, a.ctx(), a.sucursal);
    expect(lista.ok).toBe(false);
    expect(Object.keys(lista)).toEqual(["ok", "error"]);
    expect((await verLasHabitaciones(cerrado, a.ctx(), a.sucursal)).ok).toBe(false);
  });
});
