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
} from "../../src/composicion/armados-web";
import { bloquearLaHabitacion } from "../../src/composicion/bloqueos-web";
import { crearLaReserva, verLaCargaDeReserva } from "../../src/composicion/cargar-reserva-web";
import {
  crearElTipo,
  crearLaHabitacion,
  type DependenciasDeReservasWeb,
} from "../../src/composicion/reservas-web";
import type { ContextoOperativo } from "../../src/contexto/contexto";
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
 * La pantalla «Cargar reserva» de la web (`cargar-reserva-web.ts`, maqueta v1; DEC-RES-043) contra una base real y los roles reales: lo que el formulario ofrece (solo habitaciones con un armado activo, con
 * sus camas activas), crear UNA reserva con dos habitaciones con su armado y su cama, que el mismo pedido dos veces es una sola reserva con un solo número y una sola auditoría, que una habitación ocupada
 * o un dato inválido no dejan nada (ni el número), que la sucursal la fija el servidor (lo de otra sucursal o de otra empresa no existe), que el operador carga reservas y que sin el permiso o con el módulo
 * en desarrollo sale el motivo del guard.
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

describe.skipIf(base === null)("cargar reserva de la web", () => {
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
    operador = await sumarPersonaDeReservas(dueno, a, "OPERADOR");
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
  const ultimoNumero = (mundo: MundoDeReservas = a) =>
    contar(
      "select coalesce(max(ultimo), 0) as n from contador_de_reserva where empresa_id = $1 and sucursal_id = $2",
      [mundo.empresa, mundo.sucursal],
    );
  const reservasDe = (mundo: MundoDeReservas = a) =>
    contar("select count(*) as n from reserva where empresa_id = $1", [mundo.empresa]);

  const nuevaCama = async (mundo: MundoDeReservas = a, nombre = nombreUnico("Cama")) =>
    dato(
      await crearLaCama(d, mundo.ctx(), {
        claveDeCreacion: randomUUID(),
        nombre,
        descripcion: "2 camas individuales",
      }),
    ).camaId;
  const nuevoArmado = async (camaIds: string[], mundo: MundoDeReservas = a, plazas = "2") =>
    dato(
      await crearElArmado(d, mundo.ctx(), {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Armado"),
        plazas,
        camaIds,
      }),
    ).armadoId;
  const nuevaHabitacion = async (
    armadoIds: string[],
    mundo: MundoDeReservas = a,
    sucursal: string = mundo.sucursal,
  ): Promise<string> => {
    const tipoId = dato(
      await crearElTipo(d, mundo.ctx(), sucursal, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        ...DOBLE,
      }),
    ).tipoId;
    const habitacionId = dato(
      await crearLaHabitacion(d, mundo.ctx(), sucursal, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Hab"),
        tipoId,
        horaEntrada: "14:00",
        horaSalida: "10:00",
      }),
    ).habitacionId;
    if (armadoIds.length > 0) {
      dato(
        await definirLosArmadosDeLaHabitacion(d, mundo.ctx(), sucursal, {
          habitacionId,
          armadoIds,
        }),
      );
    }
    return habitacionId;
  };

  /** Una habitación lista para reservar: un armado con dos camas (hay que elegir) y otro con una sola (se completa sola). */
  const escenario = async (mundo: MundoDeReservas = a) => {
    const twin = await nuevaCama(mundo);
    const matri = await nuevaCama(mundo);
    const unica = await nuevaCama(mundo);
    const conVarias = await nuevoArmado([twin, matri], mundo);
    const conUna = await nuevoArmado([unica], mundo, "1");
    const habitaciones = [
      await nuevaHabitacion([conVarias, conUna], mundo),
      await nuevaHabitacion([conVarias], mundo),
    ] as const;
    return { twin, matri, unica, conVarias, conUna, habitaciones };
  };
  let semilla = 40;
  /** Desplaza cada pedido a otras noches: las habitaciones se reusan entre pruebas sin chocar. */
  const noches = () => {
    semilla += 10;
    return { entrada: dia(semilla), salida: dia(semilla + 2) };
  };
  const habitacionDelPedido = (
    habitacionId: string,
    armadoId: string,
    resto: Record<string, unknown> = {},
  ) => ({
    id: randomUUID(),
    habitacionId,
    armadoId,
    adultos: "2",
    menores: "0",
    ...resto,
  });
  const reservar = (
    habitaciones: Record<string, unknown>[],
    parcial: Record<string, unknown> = {},
    ctx: () => ContextoOperativo = a.ctx,
    sucursal: string = a.sucursal,
    dependencias: DependenciasDeReservasWeb = d,
  ) => {
    const n = noches();
    return crearLaReserva(dependencias, ctx(), sucursal, {
      claveDeCreacion: randomUUID(),
      titular: "Pérez, Ana",
      habitaciones: habitaciones.map((h) => ({ ...n, ...h })),
      ...parcial,
    });
  };

  it("LECTURA: ofrece solo habitaciones con un armado ACTIVO, con los armados que ESA habitación admite y sus camas activas; nada de más", async () => {
    const mundo = await crearMundoDeReservas(entornoBase, dueno);
    const e = await escenario(mundo);
    await nuevaHabitacion([], mundo); // admite ningún armado: no se ofrece
    const lista = dato(await verLaCargaDeReserva(d, mundo.ctx(), mundo.sucursal));
    expect(Object.keys(lista).sort()).toEqual([
      "faltaAsignarArmado",
      "habitaciones",
      "hoy",
      "maximoDeHabitaciones",
    ]);
    expect(lista.faltaAsignarArmado).toBe(false);
    expect(lista.hoy).toBe(hoyDeNegocio());
    expect(lista.maximoDeHabitaciones).toBe(20);
    expect(lista.habitaciones.map((h) => h.id).sort()).toEqual([...e.habitaciones].sort());
    const primera = lista.habitaciones.find((h) => h.id === e.habitaciones[0]);
    const segunda = lista.habitaciones.find((h) => h.id === e.habitaciones[1]);
    expect(Object.keys(primera ?? {}).sort()).toEqual(["id", "nombre", "productos", "tipo"]);
    expect(Object.keys(primera?.productos[0] ?? {}).sort()).toEqual([
      "camas",
      "id",
      "nombre",
      "plazas",
    ]);
    expect(primera?.productos.map((p) => p.id).sort()).toEqual([e.conUna, e.conVarias].sort());
    expect(segunda?.productos.map((p) => p.id)).toEqual([e.conVarias]);
    const varias = primera?.productos.find((p) => p.id === e.conVarias);
    expect(varias?.camas.map((c) => c.id).sort()).toEqual([e.matri, e.twin].sort());
    expect(Object.keys(varias?.camas[0] ?? {}).sort()).toEqual(["descripcion", "id", "nombre"]);
    expect(varias?.plazas).toBe(2);

    // Un armado desactivado y una cama desactivada dejan de ofrecerse.
    const armados = await dueno.query<{ version: number }>(
      "select version from armado where id = $1",
      [e.conUna],
    );
    dato(
      await cambiarElEstadoDelArmado(
        d,
        mundo.ctx(),
        { armadoId: e.conUna, versionEsperada: armados.rows[0]?.version },
        false,
      ),
    );
    const camas = await dueno.query<{ version: number }>("select version from cama where id = $1", [
      e.twin,
    ]);
    dato(
      await cambiarElEstadoDeLaCama(
        d,
        mundo.ctx(),
        { camaId: e.twin, versionEsperada: camas.rows[0]?.version },
        false,
      ),
    );
    const despues = dato(await verLaCargaDeReserva(d, mundo.ctx(), mundo.sucursal));
    const productos = despues.habitaciones.find((h) => h.id === e.habitaciones[0])?.productos;
    expect(productos?.map((p) => p.id)).toEqual([e.conVarias]);
    expect(productos?.[0]?.camas.map((c) => c.id)).toEqual([e.matri]);
  });

  it("LECTURA: un armado sin camas no se ofrece; falta asignar armado solo si ninguna habitación lo tiene", async () => {
    const mundo = await crearMundoDeReservas(entornoBase, dueno);
    const leer = async () => dato(await verLaCargaDeReserva(d, mundo.ctx(), mundo.sucursal));
    // Sin habitaciones no hay nada que asignar.
    expect(await leer()).toMatchObject({ habitaciones: [], faltaAsignarArmado: false });
    await nuevaHabitacion([], mundo);
    expect(await leer()).toMatchObject({ habitaciones: [], faltaAsignarArmado: true });
    // Con un armado asignado pero sin camas: no se ofrece, y el aviso de «sin armado» no sería cierto.
    const sinCamas = await nuevoArmado([], mundo);
    const conSoloSinCamas = await nuevaHabitacion([sinCamas], mundo);
    expect(await leer()).toMatchObject({ habitaciones: [], faltaAsignarArmado: false });
    // Con otro armado que sí tiene cama, la habitación entra solo con ese.
    const conCama = await nuevoArmado([await nuevaCama(mundo)], mundo, "1");
    const mixta = await nuevaHabitacion([sinCamas, conCama], mundo);
    const lista = await leer();
    expect(lista.habitaciones.map((h) => h.id)).toEqual([mixta]);
    expect(lista.habitaciones[0]?.productos.map((p) => p.id)).toEqual([conCama]);
    expect(lista.habitaciones.map((h) => h.id)).not.toContain(conSoloSinCamas);
  });

  it("LECTURA: la sucursal la fija el servidor; sin sucursal cierra y lo de otra sucursal u otra empresa no se ofrece", async () => {
    const mundo = await crearMundoDeReservas(entornoBase, dueno);
    const e = await escenario(mundo);
    const propias = dato(await verLaCargaDeReserva(d, mundo.ctx(), mundo.sucursal));
    expect(propias.habitaciones.length).toBe(e.habitaciones.length);
    expect(codigo(await verLaCargaDeReserva(d, mundo.ctx(), ""))).toBe(GENERICO);
    const otraSucursal = await dueno.query<{ id: string }>(
      "insert into sucursal (empresa_id, nombre) values ($1, 'Sur') returning id",
      [mundo.empresa],
    );
    const sur = otraSucursal.rows[0]?.id as string;
    expect(dato(await verLaCargaDeReserva(d, mundo.ctx(), sur)).habitaciones).toEqual([]);
    expect(dato(await verLaCargaDeReserva(d, b.ctx(), b.sucursal)).habitaciones).toEqual([]);
  });

  it("CREAR: una reserva con dos habitaciones, cada una con su armado y su cama, es UNA reserva con un número, dos estadías, el huésped copiado y la nota", async () => {
    const e = await escenario();
    const antes = await ultimoNumero();
    const idDeLaReserva = randomUUID();
    const [h1, h2] = e.habitaciones;
    const r = dato(
      await reservar(
        [
          habitacionDelPedido(h1, e.conVarias, {
            camaId: e.twin,
            adultos: "2",
            menores: "1",
            importePactado: "150000.5",
          }),
          habitacionDelPedido(h2, e.conVarias, { camaId: e.matri }),
        ],
        {
          claveDeCreacion: idDeLaReserva,
          telefono: "+54 299 4001234",
          email: "ana@ejemplo.com",
          documentoTipo: "DNI",
          documentoNumero: "12.345.678",
          nota: "Llega tarde",
        },
      ),
    );
    expect(r).toEqual({
      reservaId: idDeLaReserva,
      numero: antes + 1,
      habitaciones: 2,
      yaExistia: false,
    });
    expect(await contar("select count(*) as n from reserva where id = $1", [idDeLaReserva])).toBe(
      1,
    );
    const estadias = await dueno.query<{
      habitacion: string;
      titular: string;
      telefono: string;
      email: string;
      documento_tipo: string;
      documento_numero: string;
      adultos: number;
      menores: number;
      importe: string | null;
      armado_id: string;
      cama_id: string;
    }>(
      `select recurso_id as habitacion, titular, telefono, email, documento_tipo, documento_numero, adultos, menores,
              importe_pactado::text as importe, armado_id, cama_id
         from estadia where reserva_id = $1 order by recurso_id`,
      [idDeLaReserva],
    );
    expect(estadias.rows).toHaveLength(2);
    const primera = estadias.rows.find((x) => x.habitacion === h1);
    const segunda = estadias.rows.find((x) => x.habitacion === h2);
    expect(primera).toMatchObject({
      titular: "Pérez, Ana",
      telefono: "+54 299 4001234",
      email: "ana@ejemplo.com",
      documento_tipo: "DNI",
      documento_numero: "12345678",
      adultos: 2,
      menores: 1,
      importe: "150000.50",
      armado_id: e.conVarias,
      cama_id: e.twin,
    });
    expect(segunda).toMatchObject({
      titular: "Pérez, Ana",
      armado_id: e.conVarias,
      cama_id: e.matri,
      importe: null,
    });
    expect(
      await contar("select count(*) as n from reserva where id = $1 and nota = 'Llega tarde'", [
        idDeLaReserva,
      ]),
    ).toBe(1);
    expect(await auditadas(idDeLaReserva, "RESERVA_CREADA")).toBe(1);
  });

  it("CREAR: si el armado ofrece UNA cama y no se manda, el servidor la completa", async () => {
    const e = await escenario();
    const r = dato(
      await reservar([habitacionDelPedido(e.habitaciones[0], e.conUna, { adultos: "1" })]),
    );
    const fila = await dueno.query<{ cama_id: string }>(
      "select cama_id from estadia where reserva_id = $1",
      [r.reservaId],
    );
    expect(fila.rows[0]?.cama_id).toBe(e.unica);
  });

  it("CREAR: el mismo pedido dos veces (doble clic o reintento) es UNA reserva con un solo número, sus estadías y una sola auditoría", async () => {
    const e = await escenario();
    const antes = await ultimoNumero();
    const n = noches();
    const pedido = {
      claveDeCreacion: randomUUID(),
      titular: "Ríos, Familia",
      habitaciones: [
        { ...n, ...habitacionDelPedido(e.habitaciones[0], e.conVarias, { camaId: e.twin }) },
        { ...n, ...habitacionDelPedido(e.habitaciones[1], e.conVarias, { camaId: e.matri }) },
      ],
    };
    const primero = dato(await crearLaReserva(d, a.ctx(), a.sucursal, pedido));
    const segundo = dato(await crearLaReserva(d, a.ctx(), a.sucursal, pedido));
    expect(primero).toMatchObject({ numero: antes + 1, yaExistia: false, habitaciones: 2 });
    expect(segundo).toEqual({ ...primero, yaExistia: true });
    expect(await ultimoNumero()).toBe(antes + 1);
    expect(
      await contar("select count(*) as n from reserva where id = $1", [pedido.claveDeCreacion]),
    ).toBe(1);
    expect(
      await contar("select count(*) as n from estadia where reserva_id = $1", [
        pedido.claveDeCreacion,
      ]),
    ).toBe(2);
    expect(await auditadas(pedido.claveDeCreacion, "RESERVA_CREADA")).toBe(1);
    // Dos a la vez: el mismo pedido sigue siendo una sola reserva.
    const concurrente = { ...pedido, claveDeCreacion: randomUUID() };
    const otras = noches();
    concurrente.habitaciones = concurrente.habitaciones.map((h) => ({
      ...h,
      ...otras,
      id: randomUUID(),
    }));
    const [x, y] = await Promise.all([
      crearLaReserva(d, a.ctx(), a.sucursal, concurrente),
      crearLaReserva(d, a.ctx(), a.sucursal, concurrente),
    ]);
    expect([codigo(x), codigo(y)]).toEqual([null, null]);
    expect(
      await contar("select count(*) as n from reserva where id = $1", [
        concurrente.claveDeCreacion,
      ]),
    ).toBe(1);
    expect(await ultimoNumero()).toBe(antes + 2);
    // El mismo id con otro contenido no es una repetición: el genérico y no cambia nada.
    expect(
      codigo(await crearLaReserva(d, a.ctx(), a.sucursal, { ...pedido, titular: "Otro, Nombre" })),
    ).toBe(GENERICO);
  });

  it("CREAR: todo o nada: una habitación ocupada esas noches (con su texto propio) no deja reserva, ni estadías, ni gasta el número", async () => {
    const e = await escenario();
    const n = noches();
    dato(
      await bloquearLaHabitacion(d, a.ctx(), a.sucursal, {
        claveDeCreacion: randomUUID(),
        habitacionId: e.habitaciones[1],
        desde: n.entrada,
        hasta: n.salida,
        motivo: "Pintura",
      }),
    );
    const antes = await ultimoNumero();
    const reservas = await reservasDe();
    const clave = randomUUID();
    const ids = [randomUUID(), randomUUID()];
    const pedido = {
      claveDeCreacion: clave,
      titular: "Pérez, Ana",
      habitaciones: [
        {
          ...n,
          ...habitacionDelPedido(e.habitaciones[0], e.conVarias, { id: ids[0], camaId: e.twin }),
        },
        {
          ...n,
          ...habitacionDelPedido(e.habitaciones[1], e.conVarias, { id: ids[1], camaId: e.twin }),
        },
      ],
    };
    expect(codigo(await crearLaReserva(d, a.ctx(), a.sucursal, pedido))).toBe(
      "RESERVAS_HABITACION_OCUPADA",
    );
    expect(await contar("select count(*) as n from reserva where id = $1", [clave])).toBe(0);
    expect(
      await contar("select count(*) as n from estadia where id = any($1::uuid[])", [ids]),
    ).toBe(0);
    expect(await reservasDe()).toBe(reservas);
    expect(await ultimoNumero()).toBe(antes);
    expect(await auditadas(clave, "RESERVA_CREADA")).toBe(0);
    // La primera habitación quedó libre: la misma reserva sin la ocupada entra, con el número siguiente.
    const libre = dato(
      await crearLaReserva(d, a.ctx(), a.sucursal, {
        ...pedido,
        habitaciones: [pedido.habitaciones[0]],
      }),
    );
    expect(libre.numero).toBe(antes + 1);
  });

  it("CREAR: lo inválido es el genérico y no escribe: sin titular, sin habitaciones, armado que la habitación no admite, importe inválido, cama de otro armado, sin adultos y noches mal", async () => {
    const e = await escenario();
    const otra = await nuevaHabitacion([e.conUna]); // solo admite el armado de una cama
    const [h1] = e.habitaciones;
    const antes = await reservasDe();
    const numero = await ultimoNumero();
    const casos: [string, Record<string, unknown>[], Record<string, unknown>][] = [
      ["sin titular", [habitacionDelPedido(h1, e.conVarias, { camaId: e.twin })], { titular: "" }],
      [
        "titular con signos de más",
        [habitacionDelPedido(h1, e.conVarias, { camaId: e.twin })],
        { titular: "<b>Ana</b>" },
      ],
      ["sin habitaciones", [], {}],
      [
        "armado que la habitación no admite",
        [habitacionDelPedido(otra, e.conVarias, { camaId: e.twin })],
        {},
      ],
      ["armado inexistente", [habitacionDelPedido(h1, randomUUID())], {}],
      [
        "importe con letras",
        [habitacionDelPedido(h1, e.conVarias, { camaId: e.twin, importePactado: "abc" })],
        {},
      ],
      [
        "importe con coma",
        [habitacionDelPedido(h1, e.conVarias, { camaId: e.twin, importePactado: "1500,50" })],
        {},
      ],
      [
        "importe negativo",
        [habitacionDelPedido(h1, e.conVarias, { camaId: e.twin, importePactado: "-5" })],
        {},
      ],
      [
        "importe como número de JavaScript",
        [habitacionDelPedido(h1, e.conVarias, { camaId: e.twin, importePactado: 1500.5 })],
        {},
      ],
      ["cama de otro armado", [habitacionDelPedido(h1, e.conVarias, { camaId: e.unica })], {}],
      ["sin adultos", [habitacionDelPedido(h1, e.conVarias, { camaId: e.twin, adultos: "0" })], {}],
      [
        "documento con tipo y sin número",
        [habitacionDelPedido(h1, e.conVarias, { camaId: e.twin })],
        { documentoTipo: "DNI" },
      ],
      [
        "email inválido",
        [habitacionDelPedido(h1, e.conVarias, { camaId: e.twin })],
        { email: "no-es-un-email" },
      ],
      [
        "salida igual a la entrada",
        [habitacionDelPedido(h1, e.conVarias, { camaId: e.twin, salida: dia(1), entrada: dia(1) })],
        {},
      ],
      [
        "entrada sin forma de fecha",
        [habitacionDelPedido(h1, e.conVarias, { camaId: e.twin, entrada: "12/12/2026" })],
        {},
      ],
      [
        "una misma habitación dos veces en las mismas noches",
        [
          habitacionDelPedido(h1, e.conVarias, { camaId: e.twin }),
          habitacionDelPedido(h1, e.conVarias, { camaId: e.twin }),
        ],
        {},
      ],
      [
        "más de veinte habitaciones",
        Array.from({ length: 21 }, () => habitacionDelPedido(h1, e.conVarias, { camaId: e.twin })),
        {},
      ],
    ];
    for (const [nombre, habitaciones, parcial] of casos) {
      // Una misma habitación dos veces en las mismas noches choca consigo misma: sale «ocupada», con su texto propio.
      const esperado = nombre.startsWith("una misma habitación")
        ? "RESERVAS_HABITACION_OCUPADA"
        : GENERICO;
      expect(codigo(await reservar(habitaciones, parcial)), nombre).toBe(esperado);
    }
    expect(await reservasDe()).toBe(antes);
    expect(await ultimoNumero()).toBe(numero);
  });

  it("CREAR: la sucursal la fija el servidor: sin sucursal cierra, y una habitación de otra sucursal o de otra empresa no existe", async () => {
    const e = await escenario();
    const antes = await reservasDe();
    const pedido = (habitacion: string, armado: string) => [
      habitacionDelPedido(habitacion, armado, { camaId: e.twin }),
    ];
    expect(codigo(await reservar(pedido(e.habitaciones[0], e.conVarias), {}, a.ctx, ""))).toBe(
      GENERICO,
    );
    const deNorte = await nuevaHabitacion([e.conVarias], a, norte);
    expect(codigo(await reservar(pedido(deNorte, e.conVarias)))).toBe(GENERICO);
    const eB = await escenario(b);
    expect(codigo(await reservar(pedido(eB.habitaciones[0], eB.conVarias)))).toBe(GENERICO);
    // Y al revés: la empresa B no puede usar lo de A.
    expect(
      codigo(await reservar(pedido(e.habitaciones[0], e.conVarias), {}, b.ctx, b.sucursal)),
    ).toBe(GENERICO);
    // Una habitación de la sucursal propia mezclada con una ajena: nada se guarda.
    expect(
      codigo(
        await reservar([
          ...pedido(e.habitaciones[0], e.conVarias),
          ...pedido(deNorte, e.conVarias),
        ]),
      ),
    ).toBe(GENERICO);
    expect(await reservasDe()).toBe(antes);
    // La empresa y la persona las pone el servidor: lo que el pedido traiga de más no cuenta.
    const r = dato(
      await reservar(pedido(e.habitaciones[1], e.conVarias), {
        empresaId: b.empresa,
        sucursalId: norte,
        personaId: b.persona,
      }),
    );
    expect(
      await contar(
        "select count(*) as n from reserva where id = $1 and empresa_id = $2 and sucursal_id = $3",
        [r.reservaId, a.empresa, a.sucursal],
      ),
    ).toBe(1);
  });

  it("PERMISOS: el operador carga reservas; con un rol propio sin «crear estadías» no, y sin leer habitaciones, tipos o armados no se ofrece nada", async () => {
    const e = await escenario();
    const lista = dato(await verLaCargaDeReserva(d, operador(), a.sucursal));
    expect(lista.habitaciones.some((h) => h.id === e.habitaciones[0])).toBe(true);
    const propia = dato(
      await reservar(
        [habitacionDelPedido(e.habitaciones[0], e.conVarias, { camaId: e.twin })],
        {},
        operador,
      ),
    );
    expect(
      await contar("select count(*) as n from reserva where id = $1", [propia.reservaId]),
    ).toBe(1);

    const sinCrear = await personaConRolPropio(dueno, {
      empresa: a.empresa,
      sucursal: a.sucursal,
      acciones: ["estadias.ver", "habitaciones.ver", "tipos_de_habitacion.ver", "armados.ver"],
      ahora: ahoraDeLaCorrida(),
    });
    expect(
      codigo(
        await reservar(
          [habitacionDelPedido(e.habitaciones[1], e.conVarias, { camaId: e.twin })],
          {},
          () => sinCrear,
        ),
      ),
    ).not.toBeNull();
    for (const falta of ["habitaciones.ver", "tipos_de_habitacion.ver", "armados.ver"]) {
      const persona = await personaConRolPropio(dueno, {
        empresa: a.empresa,
        sucursal: a.sucursal,
        acciones: [
          "estadias.crear",
          ...["habitaciones.ver", "tipos_de_habitacion.ver", "armados.ver"].filter(
            (x) => x !== falta,
          ),
        ],
        ahora: ahoraDeLaCorrida(),
      });
      const vista = await verLaCargaDeReserva(d, persona, a.sucursal);
      expect(vista.ok, falta).toBe(false);
      expect(Object.keys(vista), falta).toEqual(["ok", "error"]);
    }
  });

  it("PERMISOS: con el módulo en desarrollo (el catálogo real de hoy) no sale ningún dato y no se crea nada", async () => {
    const reales = { catalogo: CATALOGO_DE_MODULOS, permisos: PERMISOS_DE_EMPRESA };
    const consultas = armarConsultasDeReservas(entorno, reales);
    const casos = armarCasosDeReservas(entorno, reales);
    const cerrado: DependenciasDeReservasWeb = {
      casosDeUso: () => casos,
      consultas: () => consultas,
      respuesta: d.respuesta,
    };
    const e = await escenario();
    const lista = await verLaCargaDeReserva(cerrado, a.ctx(), a.sucursal);
    expect(lista.ok).toBe(false);
    expect(Object.keys(lista)).toEqual(["ok", "error"]);
    const antes = await reservasDe();
    const r = await reservar(
      [habitacionDelPedido(e.habitaciones[0], e.conVarias, { camaId: e.twin })],
      {},
      a.ctx,
      a.sucursal,
      cerrado,
    );
    expect(r.ok).toBe(false);
    expect(await reservasDe()).toBe(antes);
  });

  it("el genérico es el de siempre", () => {
    expect(errorDeCodigo(GENERICO).codigo).toBe(GENERICO);
  });
});
