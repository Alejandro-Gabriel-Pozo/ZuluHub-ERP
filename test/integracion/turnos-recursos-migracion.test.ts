import { randomUUID } from "node:crypto";
import { cp, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { aplicarMigraciones } from "../../src/adaptadores/postgres/migraciones";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { reaplicarMigraciones } from "./reaplicar-migraciones";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";

/**
 * 0420: los recursos por franja (profesionales y mesas). Previene: que uno aparezca como habitación (listas, disponibilidad, reservar, bloquear) o que la base lo acepte donde va una habitación.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const dia = (n: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), n);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};

describe.skipIf(base === null)("migración 0420: recursos por franja", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let m: MundoDeReservas;
  let profesional: string;
  let habitacion: string;

  beforeAll(async () => {
    propia = await crearBaseAparte(base as NonNullable<typeof base>);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 4);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno);
    const casos = armarCasosDeReservas(entorno);
    const tipo = await casos.crearTipoDeHabitacion(m.ctx(), {
      id: randomUUID(),
      sucursalId: m.sucursal,
      nombre: nombreUnico("Tipo"),
      encuadre: "HOSPEDAJE",
      capacidad: {
        maximoAdultos: 2,
        maximoMenores: 0,
        plazas: 2,
        plazasEnCamaCompartida: 0,
        maximoCamasExtra: 0,
        maximoCunas: 0,
      },
    });
    if (!tipo.ok) throw new Error(JSON.stringify(tipo.error));
    // Con el MISMO nombre que el profesional: conviven, uno por modelo.
    const creada = await casos.crearHabitacion(m.ctx(), {
      id: randomUUID(),
      sucursalId: m.sucursal,
      nombre: "Sol",
      tipoId: tipo.valor.tipo.id,
    });
    if (!creada.ok) throw new Error(JSON.stringify(creada.error));
    habitacion = creada.valor.habitacion.id;
    profesional = randomUUID();
    // Todavía no hay caso de uso que lo cargue (llega con los turnos): se siembra sin disparadores.
    await dueno.query("set session_replication_role = replica");
    await dueno.query(
      `insert into recurso (id, empresa_id, sucursal_id, modelo, nombre, activo_desde, creado_por, dado_de_alta_en)
       values ($1, $2, $3, 'FRANJA', 'Sol', current_date - 1, $4, now())`,
      [profesional, m.empresa, m.sucursal, randomUUID()],
    );
    await dueno.query("reset session_replication_role");
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  it("no sale en la lista de habitaciones ni en la disponibilidad", async () => {
    const consultas = armarConsultasDeReservas(entorno);
    const lista = await consultas.listarHabitaciones(m.ctx(), { sucursalId: m.sucursal });
    expect(lista.ok ? lista.valor.map((h) => h.habitacion.id) : null).toEqual([habitacion]);
    const libres = await consultas.disponibilidad(m.ctx(), {
      sucursalId: m.sucursal,
      desde: dia(1),
      hasta: dia(3),
    });
    const porNoche = libres.ok ? libres.valor.tipos.flatMap((t) => t.porNoche) : [];
    expect(porNoche.map((n) => [n.total, n.libres])).toEqual([
      [1, 1],
      [1, 1],
    ]);
  });

  it("no se reserva ni se bloquea: para el sistema de habitaciones no existe", async () => {
    const casos = armarCasosDeReservas(entorno);
    const reserva = await casos.crearEstadia(m.ctx(), {
      id: randomUUID(),
      habitacionId: profesional,
      entrada: dia(1),
      salida: dia(2),
      titular: "Ana Pérez",
      adultos: 1,
      menores: 0,
    });
    const bloqueo = await casos.crearBloqueo(m.ctx(), {
      id: randomUUID(),
      habitacionId: profesional,
      desde: dia(1),
      hasta: dia(2),
      motivo: "Obra",
    });
    expect([reserva.ok ? null : reserva.error, bloqueo.ok ? null : bloqueo.error]).toEqual([
      "HABITACION_NO_ENCONTRADA",
      "HABITACION_NO_ENCONTRADA",
    ]);
  });

  it.each([
    [
      "categoria_del_recurso",
      "insert into categoria_del_recurso (empresa_id, sucursal_id, recurso_id, categoria_id, vigente_desde, asignada_en, asignada_por) values ($1,$2,$3,gen_random_uuid(),current_date,now(),gen_random_uuid())",
    ],
    [
      "bloqueo",
      "insert into bloqueo (empresa_id, sucursal_id, recurso_id, desde, hasta, motivo, creado_por, dado_de_alta_en) values ($1,$2,$3,current_date,current_date+1,'Obra',gen_random_uuid(),now())",
    ],
    [
      "ocupacion_de_agenda",
      "insert into ocupacion_de_agenda (empresa_id, sucursal_id, recurso_id, noches, bloqueo_id, creada_en) values ($1,$2,$3,daterange(current_date,current_date+1),gen_random_uuid(),now())",
    ],
  ])("la base rechaza un recurso por franja en %s", async (tabla, sentencia) => {
    // Los demás disparadores de la tabla piden el contexto de una persona: acá se prueba solo el de 0420.
    const otros = (
      await dueno.query<{ n: string }>(
        `select tgname as n from pg_trigger where tgrelid = $1::regclass and not tgisinternal and tgname not like '%solo_noches'`,
        [tabla],
      )
    ).rows;
    await dueno.query("begin");
    try {
      for (const { n } of otros) await dueno.query(`alter table ${tabla} disable trigger ${n}`);
      await expect(
        dueno.query(sentencia, [m.empresa, m.sucursal, profesional]),
      ).rejects.toMatchObject({ constraint: "recurso_solo_por_noches" });
    } finally {
      await dueno.query("rollback");
    }
  });

  it("el modelo de un recurso no cambia (ni el dueño de la base) y de la mesa de la agenda la aplicación solo da altas", async () => {
    await expect(
      dueno.query("update recurso set modelo = 'FRANJA' where id = $1", [habitacion]),
    ).rejects.toMatchObject({ constraint: "recurso_inmutable" });
    const { rows } = await dueno.query<{ n: string }>(
      `select privilege_type || ' ' || table_name || '.' || column_name as n from information_schema.column_privileges
        where grantee = 'pedernal_app' and privilege_type <> 'SELECT'
          and table_name = 'recurso_de_agenda' and (column_name = 'mesa_id' or privilege_type = 'DELETE')`,
    );
    // 0431 abre el alta, no el cambio (las reglas de esa alta: `reservas-de-mesa.test.ts`).
    expect(rows.map((r) => r.n.split(" ")[0])).toEqual(rows.map(() => "INSERT"));
  });

  /** Siembra sin disparadores (los CHECK y la exclusión siguen): acá se prueban las reglas de 0421, no el caso de uso. */
  const sembrar = async (sentencia: string, valores: unknown[]) => {
    await dueno.query("set session_replication_role = replica");
    try {
      await dueno.query(sentencia, valores);
    } finally {
      await dueno.query("reset session_replication_role");
    }
  };
  const SERVICIO = randomUUID();
  const TURNO = `insert into turno (id, empresa_id, sucursal_id, recurso_id, inicio, fin, cliente, creado_por, dado_de_alta_en, servicio_id)
    values ($1, $2, $3, $4, '2030-01-01 13:00+00', '2030-01-01 14:00+00', 'Ana', $5, now(), '${SERVICIO}')`;
  /** El servicio y quién lo atiende (0422), para poder sembrar turnos. */
  const sembrarElServicio = async () => {
    await sembrar(
      `insert into servicio_de_turno (id, empresa_id, sucursal_id, nombre, duracion_minutos, creado_por, dado_de_alta_en)
       values ($1, $2, $3, 'Corte', 60, $4, now())`,
      [SERVICIO, m.empresa, m.sucursal, m.persona],
    );
    await sembrar(
      `insert into profesional_de_servicio (empresa_id, sucursal_id, servicio_id, recurso_id, orden, ultima_asignacion_en, creado_por, dado_de_alta_en)
       values ($1, $2, $3, $4, 1, now(), $5, now())`,
      [m.empresa, m.sucursal, SERVICIO, profesional, m.persona],
    );
  };
  const OCUPACION = `insert into ocupacion_de_franja (empresa_id, sucursal_id, recurso_id, turno_id, tramo, tipo, creada_en, vigente, liberada_en, motivo_de_liberacion)
    values ($1, $2, $3, $4, tstzrange('2030-01-01 13:00+00', '2030-01-01 14:00+00', '[)'), 'TURNO', now(), $5, $6, $7)`;

  it("0421: una habitación no recibe turnos, una retenida sin vencimiento no se libera como vencida y dos vigentes no se superponen", async () => {
    await expect(
      dueno.query(
        "insert into ocupacion_de_franja (empresa_id, sucursal_id, recurso_id, tramo, tipo, creada_en) values ($1,$2,$3,tstzrange(now(), now() + interval '1 hour'),'TURNO',now())",
        [m.empresa, m.sucursal, habitacion],
      ),
    ).rejects.toMatchObject({ constraint: "recurso_solo_por_franja" });
    const id = randomUUID();
    await sembrarElServicio();
    await sembrar(TURNO, [id, m.empresa, m.sucursal, profesional, m.persona]);
    const fila = [m.empresa, m.sucursal, profesional, id];
    await expect(sembrar(OCUPACION, [...fila, false, new Date(), "VENCIDA"])).rejects.toMatchObject(
      { constraint: "ocupacion_de_franja_liberacion_ck" },
    );
    await sembrar(OCUPACION, [...fila, true, null, null]);
    await expect(sembrar(OCUPACION, [...fila, true, null, null])).rejects.toMatchObject({
      constraint: "ocupacion_de_franja_sin_superposicion",
    });
  });

  it("0421: de una ocupación solo cambia que se libera, una vez (ni tramo, ni recurso, ni turno)", async () => {
    // Con los disparadores puestos: acá se prueban ellos (la ocupación vigente es la del caso anterior).
    for (const cambio of [
      "tramo = tstzrange('2031-01-01 13:00+00', '2031-01-01 14:00+00', '[)')",
      "recurso_id = gen_random_uuid()",
      "turno_id = gen_random_uuid()",
    ]) {
      await expect(
        dueno.query(
          `update ocupacion_de_franja set ${cambio}, vigente = false, liberada_en = now(), motivo_de_liberacion = 'TURNO_CANCELADO' where recurso_id = $1`,
          [profesional],
        ),
        cambio,
      ).rejects.toMatchObject({ constraint: "ocupacion_de_franja_inmutable" });
    }
    await dueno.query("begin");
    try {
      const liberar =
        "update ocupacion_de_franja set vigente = false, liberada_en = now(), motivo_de_liberacion = 'TURNO_CANCELADO' where recurso_id = $1";
      await dueno.query(liberar, [profesional]);
      await expect(dueno.query(liberar, [profesional])).rejects.toMatchObject({
        constraint: "ocupacion_de_franja_inmutable",
      });
    } finally {
      // Liberarla sin cancelar el turno no llega al COMMIT (la regla diferida): se deshace.
      await dueno.query("rollback");
    }
  });

  it("0422: cada tabla con RLS forzada, sin DELETE para la aplicación, sin SECURITY DEFINER; frena la reversión con datos", async () => {
    const tablas = ["servicio_de_turno", "profesional_de_servicio", "turno", "ocupacion_de_franja"];
    const rls = await dueno.query<{ n: string }>(
      "select relname as n from pg_class where relname = any($1) and relrowsecurity and relforcerowsecurity",
      [tablas],
    );
    expect(rls.rows.map((r) => r.n).sort()).toEqual([...tablas].sort());
    const borrar = await dueno.query(
      `select 1 from information_schema.role_table_grants where grantee = 'pedernal_app'
        and table_name = any($1) and privilege_type in ('DELETE', 'TRUNCATE')`,
      [tablas],
    );
    expect(borrar.rowCount).toBe(0);
    const definer = await dueno.query(
      `select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid
        where t.tgrelid = any($1::regclass[]) and p.prosecdef`,
      [tablas],
    );
    expect(definer.rowCount).toBe(0);
    // Las reversiones van de la última a la primera: 0431, 0430 y 0425 antes.
    for (const n of [
      "0431_revertir_configuracion_y_mesas_reservables",
      "0430_revertir_reserva_de_mesa",
      "0425_revertir_alta_de_profesionales",
    ]) {
      await dueno.query(
        await readFile(join(CARPETA_DE_MIGRACIONES, `reversiones/${n}.sql`), "utf8"),
      );
    }
    const reversion = await readFile(
      join(CARPETA_DE_MIGRACIONES, "reversiones/0422_revertir_servicios_de_turno.sql"),
      "utf8",
    );
    await expect(dueno.query(reversion)).rejects.toThrow(/hay servicios o turnos cargados/);
    await sembrar("delete from ocupacion_de_franja", []);
    await sembrar("delete from turno", []);
    await sembrar("delete from profesional_de_servicio", []);
    await sembrar("delete from servicio_de_turno", []);
    await dueno.query(reversion);
    await expect(dueno.query(reversion)).rejects.toThrow(/0422 no está aplicada/);
    // `turno_validar` vuelve a quedar igual que como la deja 0421: se compara con una base migrada solo hasta ahí.
    const hasta0421 = await mkdtemp(join(tmpdir(), "hasta-0421-"));
    await cp(CARPETA_DE_MIGRACIONES, hasta0421, { recursive: true });
    for (const n of await readdir(hasta0421)) {
      if (/^\d{4}_.*\.sql$/.test(n) && n > "0421_z") await rm(join(hasta0421, n));
    }
    const antes = await crearBaseAparte(base as NonNullable<typeof base>, { migrar: false });
    await aplicarMigraciones(antes.base.dueno, hasta0421);
    const c = new pg.Client({ connectionString: antes.base.dueno });
    await c.connect();
    try {
      const definicion = `select pg_get_functiondef('public.turno_validar()'::regprocedure) || pg_get_functiondef('public.turno_verificar_ocupacion()'::regprocedure)
        || (select string_agg(pg_get_constraintdef(oid), ' ' order by conname) from pg_constraint where conname in ('turno_estado_ck', 'ocupacion_de_franja_liberacion_ck')) as d`;
      const esperada = (await c.query<{ d: string }>(definicion)).rows[0]?.d;
      expect(esperada).toContain("turno_inmutable");
      expect((await dueno.query<{ d: string }>(definicion)).rows[0]?.d).toBe(esperada);
    } finally {
      await c.end();
      await antes.destruir();
      await rm(hasta0421, { recursive: true, force: true });
    }
  });

  it("0421 frena la reversión con turnos cargados; sin ellos, revierte y no revierte dos veces", async () => {
    const reversion = await readFile(
      join(CARPETA_DE_MIGRACIONES, "reversiones/0421_revertir_turnos_y_ocupacion_de_franja.sql"),
      "utf8",
    );
    await sembrar(
      `insert into turno (id, empresa_id, sucursal_id, recurso_id, inicio, fin, cliente, creado_por, dado_de_alta_en)
       values (gen_random_uuid(), $1, $2, $3, '2030-02-01 13:00+00', '2030-02-01 14:00+00', 'Ana', $4, now())`,
      [m.empresa, m.sucursal, profesional, m.persona],
    );
    await expect(dueno.query(reversion)).rejects.toThrow(/hay turnos cargados/);
    await sembrar("delete from ocupacion_de_franja", []);
    await sembrar("delete from turno", []);
    await dueno.query(reversion);
    await expect(dueno.query(reversion)).rejects.toThrow(/0421 no está aplicada/);
  });

  it("frena la reversión con un recurso por franja; sin él, revierte y se vuelve a aplicar", async () => {
    const reversion = await readFile(
      join(CARPETA_DE_MIGRACIONES, "reversiones/0420_revertir_recursos_de_agenda.sql"),
      "utf8",
    );
    await expect(dueno.query(reversion)).rejects.toThrow(/hay recursos por franja/);
    await dueno.query("set session_replication_role = replica");
    await dueno.query("delete from recurso where id = $1", [profesional]);
    await dueno.query("reset session_replication_role");
    await dueno.query(reversion);
    await expect(dueno.query(reversion)).rejects.toThrow(/0420 no está aplicada/);
    // La función vuelve a ser la de 0168, que es la única definición anterior.
    const de0168 = await readFile(
      join(CARPETA_DE_MIGRACIONES, "0168_tipos_de_habitacion_y_habitaciones.sql"),
      "utf8",
    );
    const cuerpo = /CREATE FUNCTION recurso_verificar_tipo\(\)[^$]*\$\$([\s\S]*?)\$\$;/.exec(
      de0168,
    )?.[1];
    const vigente = await dueno.query<{ prosrc: string }>(
      "select prosrc from pg_proc where proname = 'recurso_verificar_tipo'",
    );
    expect(cuerpo).toBeDefined();
    expect(vigente.rows[0]?.prosrc.trim()).toBe(cuerpo?.trim());
    // Con migraciones posteriores registradas el ejecutor la rechazaría por retrasada: se reaplica a mano.
    const aplicadas = await reaplicarMigraciones(propia.base.dueno, CARPETA_DE_MIGRACIONES);
    expect(aplicadas).toEqual([
      "0420_recursos_de_agenda.sql",
      "0421_turnos_y_ocupacion_de_franja.sql",
      "0422_servicios_de_turno.sql",
      "0425_alta_de_profesionales.sql",
      "0430_reserva_de_mesa.sql",
      "0431_configuracion_y_mesas_reservables.sql",
    ]);
  });
});
