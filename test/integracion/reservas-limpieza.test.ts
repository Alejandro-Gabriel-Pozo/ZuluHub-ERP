import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { sql } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { CLAVES_DE_INTERRUPTOR } from "../../src/capacidades/planes/interruptores-del-negocio";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import type { Capacidad } from "../../src/modulos/reservas/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { crearConfiguracionDeLaEmpresa } from "../../src/modulos/empresas/publico";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import {
  armarCasosDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  REGLAS_DE_RESERVAS,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";

/**
 * La limpieza de habitaciones (migración 0470) con una base real y los roles reales: apagada no escribe nada; encender deja todo listo; lo nuevo nace sucio; marcar es idempotente y no tapa
 * cambios ajenos; un bloqueo que vence solo ensucia sin escribir; la historia no se edita ni se cruza entre empresas.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const id = (): string => randomUUID();
const HORA_EN_MS = 3_600_000;
const DOBLE: Capacidad = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 2,
  maximoCamasExtra: 1,
  maximoCunas: 1,
};

describe.skipIf(base === null)("reservas: limpieza de habitaciones", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8);
    casos = armarCasosDeReservas(entorno);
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
  const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);
  const contar = async (texto: string, parametros: unknown[] = []) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const mundo = () => crearMundoDeReservas(entornoBase, dueno);

  const habitacion = async (m: MundoDeReservas): Promise<string> => {
    const tipo = valor(
      await casos.crearTipoDeHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      }),
    ).tipo.id;
    return valor(
      await casos.crearHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Hab"),
        tipoId: tipo,
      }),
    ).habitacion.id;
  };

  /** Lo que hace «Configuración» en la base: una fila más del interruptor, con el rol de la aplicación. */
  const interruptor = async (ctx: ContextoOperativo, encendido: boolean, numero: number) => {
    const r = await entorno.ejecutar({ contexto: ctx }, async (tx) => {
      await sql`insert into interruptor_de_empresa (empresa_id, clave, numero, encendido, cambiado_por)
        values (${ctx.empresaId}, 'limpieza_de_habitaciones', ${numero}, ${encendido}, ${ctx.personaId})`.execute(
        tx.db,
      );
      return { ok: true as const, valor: null };
    });
    valor(r);
  };

  const eventos = async (habitacionId: string) =>
    (
      await dueno.query<{ estado: string; origen: string }>(
        "select estado, origen from evento_de_preparacion where recurso_id = $1 order by numero",
        [habitacionId],
      )
    ).rows;
  const estado = async (m: MundoDeReservas, habitacionId: string, ahora: Date) =>
    (
      await dueno.query<{ e: string }>("select estado_de_preparacion($1, $2, $3) as e", [
        m.empresa,
        habitacionId,
        ahora,
      ])
    ).rows[0]?.e;

  const marcar = (
    ctx: ContextoOperativo,
    habitacionId: string,
    nuevo: "SUCIA" | "EN_LIMPIEZA" | "LISTA",
    numeroVisto: number,
    claveIdempotencia = id(),
  ) =>
    casos.marcarLimpieza(ctx, {
      claveIdempotencia,
      habitacionId,
      estado: nuevo,
      armadoId: null,
      numeroVisto,
    });

  const dia = (m: MundoDeReservas, despues: number) =>
    new Date(m.ctx().ahora.getTime() + despues * 24 * HORA_EN_MS).toLocaleDateString("en-CA", {
      timeZone: "America/Argentina/Buenos_Aires",
    });
  const estadiaDeHoy = async (m: MundoDeReservas, habitacionId: string) => {
    const { estadia } = valor(
      await casos.crearEstadia(m.ctx(), {
        id: id(),
        habitacionId,
        entrada: dia(m, 0),
        salida: dia(m, 1),
        titular: "Ana Pérez",
        adultos: 2,
        menores: 0,
      }),
    );
    return { estadia: estadia.id, version: estadia.version };
  };

  const encendida = async () => {
    const m = await mundo();
    const hab = await habitacion(m);
    await interruptor(m.ctx(), true, 1);
    return { m, hab };
  };

  it("apagada no existe: no se escribe nada y marcar se rechaza", async () => {
    const m = await mundo();
    const hab = await habitacion(m);
    expect(error(await marcar(m.ctx(), hab, "LISTA", 0))).toBe("LIMPIEZA_APAGADA");
    expect(await eventos(hab)).toEqual([]);
  });

  it("encender deja listas las que ya existen y lo nuevo nace sucio; apagar y reencender las deja listas otra vez", async () => {
    const { m, hab } = await encendida();
    expect(await eventos(hab)).toEqual([{ estado: "LISTA", origen: "ENCENDIDO" }]);
    const nueva = await habitacion(m);
    expect(await eventos(nueva)).toEqual([{ estado: "SUCIA", origen: "ALTA" }]);
    await interruptor(m.ctx(), false, 2);
    const apagada = await habitacion(m);
    expect(await eventos(apagada)).toEqual([]);
    await interruptor(m.ctx(), true, 3);
    expect(await estado(m, nueva, m.ctx().ahora)).toBe("LISTA");
    expect(await estado(m, apagada, m.ctx().ahora)).toBe("LISTA");
  });

  it("encender no toca un recurso que no es una habitación (modelo FRANJA) ni las de otra empresa", async () => {
    const m = await mundo();
    const otra = await mundo();
    const hab = await habitacion(m);
    const cancha = await habitacion(m);
    const ajena = await habitacion(otra);
    // Turnos (0420) amplía `recurso` con FRANJA: acá se simula saltando la lista cerrada de hoy.
    await dueno.query("alter table recurso drop constraint if exists recurso_modelo_ck");
    await dueno.query("set session_replication_role = replica");
    await dueno.query("update recurso set modelo = 'FRANJA' where id = $1", [cancha]);
    await dueno.query("set session_replication_role = origin");
    await interruptor(m.ctx(), true, 1);
    expect(await eventos(hab)).toHaveLength(1);
    expect(await eventos(cancha)).toEqual([]);
    expect(await eventos(ajena)).toEqual([]);
  });

  it("marcar dos veces con la misma clave deja un solo evento y una auditoría; con otro pedido, CLAVE_REUTILIZADA", async () => {
    const { m, hab } = await encendida();
    const clave = id();
    expect(valor(await marcar(m.ctx(), hab, "SUCIA", 1, clave))).toMatchObject({
      numero: 2,
      yaEstaba: false,
    });
    expect(valor(await marcar(m.ctx(), hab, "SUCIA", 1, clave))).toMatchObject({
      numero: 2,
      yaEstaba: true,
    });
    expect(error(await marcar(m.ctx(), hab, "LISTA", 2, clave))).toBe("CLAVE_REUTILIZADA");
    expect(await eventos(hab)).toHaveLength(2);
    expect(
      await contar(
        "select count(*) as n from auditoria_empresa where entidad_id = $1 and accion = 'HABITACION_LIMPIEZA_MARCADA'",
        [hab],
      ),
    ).toBe(1);
  });

  it("dos personas marcándola lista a la vez: entra una sola y la otra ve que ya estaba", async () => {
    const { m, hab } = await encendida();
    valor(await marcar(m.ctx(), hab, "SUCIA", 1));
    const otra = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    const dos = await Promise.all([
      marcar(m.ctx(), hab, "LISTA", 2),
      marcar(otra(), hab, "LISTA", 2),
    ]);
    expect(dos.map((r) => valor(r).yaEstaba).sort()).toEqual([false, true]);
    expect(await eventos(hab)).toHaveLength(3);
  });

  it("una limpieza vieja no tapa un cambio posterior, y no se salta la matriz", async () => {
    const { m, hab } = await encendida();
    valor(await marcar(m.ctx(), hab, "SUCIA", 1));
    expect(error(await marcar(m.ctx(), hab, "LISTA", 1))).toBe("VERSION_DESACTUALIZADA");
    valor(await marcar(m.ctx(), hab, "LISTA", 2));
    expect(error(await marcar(m.ctx(), hab, "EN_LIMPIEZA", 3))).toBe("TRANSICION_NO_PERMITIDA");
    expect(await eventos(hab)).toHaveLength(3);
  });

  it("un bloqueo por horas que vence solo la deja sucia sin escribir; el primer cambio lo deja anotado", async () => {
    const { m, hab } = await encendida();
    const ahora = m.ctx().ahora;
    const a = new Date(ahora.getTime() - 3 * HORA_EN_MS); // Argentina
    const en = (horas: number) =>
      new Date(a.getTime() + horas * HORA_EN_MS).toISOString().slice(0, 16);
    const [dia, desde] = en(1).split("T");
    const [diaFin, hasta] = en(2).split("T");
    valor(
      await casos.crearBloqueo(m.ctx(), {
        id: id(),
        habitacionId: hab,
        desde: dia as string,
        hasta: diaFin,
        horaDesde: desde,
        horaHasta: hasta,
        sinFin: false,
        motivo: "Pintura",
      }),
    );
    const despues = new Date(ahora.getTime() + 3 * HORA_EN_MS);
    expect(await estado(m, hab, new Date(ahora.getTime() + 1.5 * HORA_EN_MS))).toBe("LISTA");
    expect(await estado(m, hab, despues)).toBe("SUCIA");
    expect(await eventos(hab)).toHaveLength(1);
    expect(valor(await marcar(m.ctx(despues), hab, "LISTA", 1))).toMatchObject({ numero: 3 });
    expect((await eventos(hab)).map((x) => x.origen)).toEqual(["ENCENDIDO", "BLOQUEO", "MANUAL"]);
    expect(await estado(m, hab, despues)).toBe("LISTA");
  });

  it("la historia no se edita ni se borra, y otra empresa no la ve ni la toca", async () => {
    const { m, hab } = await encendida();
    const otra = await mundo();
    await interruptor(otra.ctx(), true, 1);
    expect(error(await marcar(otra.ctx(), hab, "SUCIA", 1))).toBe("HABITACION_NO_ENCONTRADA");
    await expect(
      dueno.query("update evento_de_preparacion set estado = 'SUCIA' where recurso_id = $1", [hab]),
    ).rejects.toThrow();
    await expect(
      dueno.query("delete from evento_de_preparacion where recurso_id = $1", [hab]),
    ).rejects.toThrow();
    expect(await estado(m, hab, m.ctx().ahora)).toBe("LISTA");
  });

  it("encender dos veces, seguidas o a la vez, deja listas las habitaciones una sola vez: las sucias siguen sucias", async () => {
    const { m, hab } = await encendida();
    valor(await marcar(m.ctx(), hab, "SUCIA", 1));
    await interruptor(m.ctx(), true, 2);
    expect(await estado(m, hab, m.ctx().ahora)).toBe("SUCIA");
    const dos = await Promise.allSettled([
      interruptor(m.ctx(), true, 3),
      interruptor(m.ctx(), true, 3),
    ]);
    expect(dos.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((await eventos(hab)).filter((x) => x.origen === "ENCENDIDO")).toHaveLength(1);
    expect(await estado(m, hab, m.ctx().ahora)).toBe("SUCIA");
  });

  it("nadie la puede encender todavía desde la configuración, ni con el plan que la incluye", async () => {
    const m = await mundo();
    await dueno.query(
      `insert into ajuste_de_perilla (tenant_id, empresa_id, perilla, numero, valor, vigente_desde, motivo, asignado_por, creado_en)
       select tenant_id, id, 'limpieza_de_habitaciones', 1, '1', $2, 'prueba', 'prueba', $2 from empresa where id = $1`,
      [m.empresa, "2020-01-01T00:00:00Z"],
    );
    const config = crearConfiguracionDeLaEmpresa({
      transacciones: entorno as never,
      reglas: REGLAS_DE_RESERVAS,
    });
    const r = await config.cambiarInterruptor(m.ctx(), {
      clave: "limpieza_de_habitaciones",
      encendido: true,
      numeroVisto: 0,
    });
    expect(error(r)).toBe("INTERRUPTOR_DESCONOCIDO");
    expect(
      await contar("select count(*) as n from interruptor_de_empresa where empresa_id = $1", [
        m.empresa,
      ]),
    ).toBe(0);
  });

  it("con la habitación ya sucia, la salida y su deshacer se completan y no escriben eventos; tampoco un bloqueo que termina", async () => {
    const { m } = await encendida();
    const hab = await habitacion(m);
    const { estadia } = await estadiaDeHoy(m, hab);
    valor(await marcar(m.ctx(), hab, "LISTA", 1));
    valor(await casos.registrarEntrada(m.ctx(), { estadiaId: estadia }));
    valor(await marcar(m.ctx(), hab, "SUCIA", 2));
    const antes = await eventos(hab);
    const salio = valor(await casos.registrarSalida(m.ctx(), { estadiaId: estadia }));
    valor(
      await casos.deshacerCambioDeEstadia(m.ctx(), {
        id: id(),
        estadiaId: estadia,
        versionEsperada: salio.estadia.version,
        motivo: "",
      }),
    );
    expect(await eventos(hab)).toEqual(antes);
    await dueno.query("select anotar_preparacion($1, $2, $3, 'SUCIA', 'BLOQUEO', now())", [
      m.empresa,
      m.sucursal,
      hab,
    ]);
    expect(await eventos(hab)).toEqual(antes);
  });

  it("registrar la entrada a la vez que cancelar, reprogramar o bloquear no se traba: gana uno y el estado queda coherente", async () => {
    const { m } = await encendida();
    const contrarios = ["cancelar", "reprogramar", "bloquear"] as const;
    for (const contrario of [...contrarios, ...contrarios, ...contrarios]) {
      const hab = await habitacion(m);
      const otraHab = await habitacion(m);
      const { estadia, version } = await estadiaDeHoy(m, hab);
      valor(await marcar(m.ctx(), hab, "LISTA", 1));
      const otro = {
        cancelar: () => casos.cancelarEstadia(m.ctx(), { estadiaId: estadia, motivo: "No viene" }),
        reprogramar: () =>
          casos.reprogramarEstadia(m.ctx(), {
            estadiaId: estadia,
            versionEsperada: version,
            habitacionId: otraHab,
            entrada: dia(m, 0),
            salida: dia(m, 1),
          }),
        bloquear: () =>
          casos.crearBloqueo(m.ctx(), {
            id: id(),
            habitacionId: hab,
            desde: dia(m, 0),
            hasta: dia(m, 1),
            motivo: "Pintura",
          }),
      }[contrario];
      const [entrada, segundo] = await Promise.all([
        casos.registrarEntrada(m.ctx(), { estadiaId: estadia }),
        otro(),
      ]);
      // Ningún resultado es un error de la base (interbloqueo o restricción sin traducir): son errores de negocio con nombre.
      for (const r of [entrada, segundo]) if (!r.ok) expect(typeof r.error).toBe("string");
      const quedo = (
        await dueno.query<{ estado: string; recurso_id: string }>(
          "select estado, recurso_id from estadia where id = $1",
          [estadia],
        )
      ).rows[0];
      if (contrario === "cancelar") {
        expect([entrada.ok, segundo.ok].filter(Boolean)).toHaveLength(1);
        expect(quedo?.estado).toBe(entrada.ok ? "EN_CASA" : "CANCELADA");
      } else {
        expect(entrada.ok || segundo.ok).toBe(true);
        // Si se entró, fue en una habitación lista: la nueva (recién creada, sucia) no se puede haber ocupado por la entrada.
        if (entrada.ok) expect(quedo?.estado).toBe("EN_CASA");
      }
    }
  });

  it("la base no deja registrar la entrada en una habitación sin limpiar; lista, entra; apagada, no mira", async () => {
    const { m } = await encendida();
    const hab = await habitacion(m);
    const { estadia } = await estadiaDeHoy(m, hab);
    const entrar = () => casos.registrarEntrada(m.ctx(), { estadiaId: estadia });
    expect(error(await entrar())).toBe("HABITACION_NO_LISTA");
    const sigue = await dueno.query<{ estado: string }>(
      "select estado from estadia where id = $1",
      [estadia],
    );
    expect(sigue.rows[0]?.estado).toBe("CONFIRMADA");
    valor(await marcar(m.ctx(), hab, "LISTA", 1));
    expect(valor(await entrar()).estadia.estado).toBe("EN_CASA");
  });

  it("el candado cierra ante una duda: sin hora de entrada responde como sucia, y una estadía sin habitación no puede existir", async () => {
    const { m } = await encendida();
    const hab = await habitacion(m);
    const { estadia } = await estadiaDeHoy(m, hab);
    valor(await marcar(m.ctx(), hab, "SUCIA", 1));
    await expect(
      dueno.query(
        "update estadia set estado = 'EN_CASA', entrada_registrada_en = null where id = $1",
        [estadia],
      ),
    ).rejects.toMatchObject({ constraint: "estadia_habitacion_lista" });
    // `recurso_id` es obligatoria: no hay forma de llegar a la entrada sin habitación, ni de quitársela al entrar.
    const columna = await dueno.query<{ is_nullable: string }>(
      "select is_nullable from information_schema.columns where table_name = 'estadia' and column_name = 'recurso_id'",
    );
    expect(columna.rows[0]?.is_nullable).toBe("NO");
    await expect(
      dueno.query("update estadia set estado = 'EN_CASA', recurso_id = null where id = $1", [
        estadia,
      ]),
    ).rejects.toMatchObject({ constraint: "estadia_transicion_pura" });
  });

  it("las reversiones frenan con historia y, sin ella, dejan la base como antes y se pueden repetir", async () => {
    const leer = (nombre: string) =>
      readFile(new URL(`../../migraciones/${nombre}`, import.meta.url), "utf8");
    const vuelta71 = await leer("reversiones/0471_revertir_candado_de_ingreso_sin_limpieza.sql");
    const vuelta70 = await leer("reversiones/0470_revertir_limpieza_de_habitaciones.sql");
    // La base de esta prueba ya tiene empresas con la función encendida.
    await expect(dueno.query(vuelta71)).rejects.toThrow(/encendida/);
    await expect(dueno.query(vuelta70)).rejects.toThrow(/decisión del dueño/);
    const limpia = await crearBaseAparte(base as NonNullable<typeof base>);
    const otroDueno = new pg.Client({ connectionString: limpia.base.dueno });
    await otroDueno.connect();
    try {
      for (const texto of [vuelta71, vuelta71, vuelta70, vuelta70]) await otroDueno.query(texto);
      const quedo = await otroDueno.query<{ t: string | null }>(
        "select to_regclass('public.evento_de_preparacion')::text as t",
      );
      expect(quedo.rows[0]?.t).toBeNull();
      await otroDueno.query(await leer("0470_limpieza_de_habitaciones.sql"));
      await otroDueno.query(await leer("0471_candado_de_ingreso_sin_limpieza.sql"));
    } finally {
      await otroDueno.end();
      await limpia.destruir();
    }
  });

  it("la base acepta todas las claves de interruptor que declara el código (una clave nueva de otra rama no se pierde)", async () => {
    const politica = (
      await dueno.query<{ with_check: string }>(
        "select with_check from pg_policies where policyname = 'interruptor_de_empresa_app_alta'",
      )
    ).rows[0]?.with_check;
    for (const clave of CLAVES_DE_INTERRUPTOR) expect(politica).toContain(`'${clave}'`);
  });
});
