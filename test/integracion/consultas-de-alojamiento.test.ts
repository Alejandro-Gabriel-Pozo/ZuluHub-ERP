import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { firmarCarga } from "../../src/adaptadores/postgres/contexto-firmado";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { SesionDePrueba } from "./sesiones";
import { nombreUnico } from "./unicos";

/**
 * Consultas de alojamiento (0490) con una base real y los roles reales: repetir no duplica, dos personas a la vez no se
 * pisan, nada cruza de empresa y el rol del formulario público solo puede dejar consultas en su empresa.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const dia = (n: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), n);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};

describe.skipIf(base === null)("consultas de alojamiento", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let consultas: ReturnType<typeof armarConsultasDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;

  beforeAll(async () => {
    propia = await crearBaseAparte(base as NonNullable<typeof base>);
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

  const pedido = (extra: Record<string, unknown> = {}) => ({
    id: randomUUID(),
    sucursalId: m.sucursal,
    nombre: "Ana Pérez",
    telefono: "299 123",
    entrada: dia(3),
    salida: dia(5),
    adultos: 2,
    menores: 0,
    ...extra,
  });
  const cargar = async (extra: Record<string, unknown> = {}) => {
    const p = pedido(extra);
    const r = await casos.cargarConsulta(m.ctx(), p);
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    return p.id;
  };
  const versionDe = async (consultaId: string) =>
    contar("select version as n from consulta where id = $1", [consultaId]);
  const codigo = (r: { ok: true } | { ok: false; error: unknown }) => (r.ok ? null : r.error);
  const contar = async (sql: string, p: unknown[]) =>
    Number((await dueno.query<{ n: string }>(sql, p)).rows[0]?.n);
  const auditorias = (accion: string, id: string) =>
    contar("select count(*) as n from auditoria_empresa where accion = $1 and entidad_id = $2", [
      accion,
      id,
    ]);

  it("cargar dos veces con el mismo id (a la vez o después) deja una sola consulta y una auditoría; con otro contenido, CLAVE_REUTILIZADA", async () => {
    const p = pedido();
    const pedir = (extra = {}) => casos.cargarConsulta(m.ctx(), { ...p, ...extra });
    const dos = await Promise.all([pedir(), pedir()]);
    expect(dos.map((r) => (r.ok ? r.valor.yaExistia : r.error)).sort()).toEqual([false, true]);
    const otraVez = await pedir();
    expect(otraVez.ok && otraVez.valor.yaExistia).toBe(true);
    expect(codigo(await pedir({ adultos: 3 }))).toBe("CLAVE_REUTILIZADA");
    expect(await contar("select count(*) as n from consulta where id = $1", [p.id])).toBe(1);
    expect(await auditorias("CONSULTA_CARGADA", p.id)).toBe(1);
  });

  it("una pregunta entra por el mostrador tal cual", async () => {
    const id = await cargar({ mensaje: "¿Aceptan mascotas?" });
    const r = await consultas.verConsulta(m.ctx(), { consultaId: id });
    expect(r.ok && r.valor.mensaje).toBe("¿Aceptan mascotas?");
  });

  it("la auditoría no guarda datos de la persona", async () => {
    const id = await cargar({ nombre: "Rosa Quiroga", email: "rosa@ejemplo.test" });
    const filas = await dueno.query<{ despues: Record<string, unknown> }>(
      "select despues from auditoria_empresa where entidad_id = $1",
      [id],
    );
    expect(Object.keys(filas.rows[0]?.despues ?? {}).sort()).toEqual([
      "adultos",
      "entrada",
      "estado",
      "menores",
      "salida",
      "sucursalId",
    ]);
  });

  it("pasar a seguimiento dos veces (a la vez o después): una cambia y la otra ve que ya estaba, sin auditar de nuevo", async () => {
    const id = await cargar();
    const seguir = () => casos.seguirConsulta(m.ctx(), { consultaId: id, version: 1 });
    const dos = await Promise.all([seguir(), seguir()]);
    expect(dos.map((r) => (r.ok ? r.valor.yaEstaba : r.error)).sort()).toEqual([false, true]);
    expect(await auditorias("CONSULTA_EN_SEGUIMIENTO", id)).toBe(1);
  });

  it("descartar dos veces (a la vez o después): una descarta y la otra ve que ya estaba, sin auditar de nuevo", async () => {
    const id = await cargar();
    const descartar = () =>
      casos.descartarConsulta(m.ctx(), { consultaId: id, version: 1, motivo: "Sin lugar" });
    const dos = await Promise.all([descartar(), descartar()]);
    expect(dos.map((r) => (r.ok ? r.valor.yaEstaba : r.error)).sort()).toEqual([false, true]);
    expect(await auditorias("CONSULTA_DESCARTADA", id)).toBe(1);
    const retomada = await casos.seguirConsulta(m.ctx(), {
      consultaId: id,
      version: await versionDe(id),
    });
    expect(retomada.ok && retomada.valor.consulta.motivoDeDescarte).toBeNull();
  });

  it("la bandeja muestra las abiertas de la sucursal y filtra por estado", async () => {
    const abierta = await cargar();
    const descartada = await cargar();
    await casos.descartarConsulta(m.ctx(), { consultaId: descartada, version: 1 });
    const ids = async (estados?: string[]) => {
      const r = await consultas.listarConsultas(m.ctx(), { sucursalId: m.sucursal, estados });
      if (!r.ok) throw new Error(JSON.stringify(r.error));
      return r.valor.consultas.map((c) => c.id);
    };
    expect(await ids()).toContain(abierta);
    expect(await ids()).not.toContain(descartada);
    expect(await ids(["DESCARTADA"])).toContain(descartada);
    expect(codigo(await consultas.listarConsultas(m.ctx(), { estados: ["OTRA"] }))).toBe(
      "FILTRO_INVALIDO",
    );
  });

  it("con una pantalla vieja no se revive una descartada ni se reserva sobre lo que hizo otra persona", async () => {
    const id = await cargar();
    const vista = await versionDe(id);
    await casos.descartarConsulta(m.ctx(), { consultaId: id, version: vista, motivo: "Sin lugar" });
    expect(codigo(await casos.seguirConsulta(m.ctx(), { consultaId: id, version: vista }))).toBe(
      "CONSULTA_CAMBIADA",
    );
    const leida = await consultas.verConsulta(m.ctx(), { consultaId: id });
    expect(leida.ok && [leida.valor.estado, leida.valor.motivoDeDescarte]).toEqual([
      "DESCARTADA",
      "Sin lugar",
    ]);
  });

  it("atender y descartar a la vez desde la misma pantalla: gana una y la otra ve que cambió", async () => {
    for (let i = 0; i < 20; i++) {
      const id = await cargar();
      const dos = await Promise.all([
        casos.seguirConsulta(m.ctx(), { consultaId: id, version: 1 }),
        casos.descartarConsulta(m.ctx(), { consultaId: id, version: 1 }),
      ]);
      expect(dos.filter((r) => r.ok)).toHaveLength(1);
      expect(dos.map(codigo)).toContain("CONSULTA_CAMBIADA");
    }
  });

  it("la bandeja corta en 200 y avisa que hay más", async () => {
    const sucursal = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, $2) returning id",
        [m.empresa, nombreUnico("Suc")],
      )
    ).rows[0]?.id as string;
    await dueno.query("set session_replication_role = replica");
    await dueno.query(
      `insert into consulta (empresa_id, sucursal_id, origen, nombre, telefono, entrada, salida, adultos, recibida_en)
       select $1, $2, 'FORMULARIO', 'Ana', '1', current_date + 1, current_date + 2, 1, now() from generate_series(1, 200)`,
      [m.empresa, sucursal],
    );
    const ver = async () => {
      const r = await consultas.listarConsultas(m.ctx(), { sucursalId: sucursal });
      if (!r.ok) throw new Error(JSON.stringify(r.error));
      return [r.valor.consultas.length, r.valor.hayMas];
    };
    expect(await ver()).toEqual([200, false]);
    await dueno.query(
      `insert into consulta (empresa_id, sucursal_id, origen, nombre, telefono, entrada, salida, adultos, recibida_en)
       values ($1, $2, 'FORMULARIO', 'Ana', '1', current_date + 1, current_date + 2, 1, now())`,
      [m.empresa, sucursal],
    );
    await dueno.query("set session_replication_role = origin");
    expect(await ver()).toEqual([200, true]);
  });

  it("entre empresas no se ve ni se toca nada, ni se puede reutilizar su id", async () => {
    const id = await cargar();
    expect(codigo(await consultas.verConsulta(otra.ctx(), { consultaId: id }))).toBe(
      "CONSULTA_NO_ENCONTRADA",
    );
    expect(codigo(await casos.descartarConsulta(otra.ctx(), { consultaId: id, version: 1 }))).toBe(
      "CONSULTA_NO_ENCONTRADA",
    );
    const ajena = await casos.cargarConsulta(otra.ctx(), {
      ...pedido({ id }),
      sucursalId: otra.sucursal,
    });
    expect(codigo(ajena)).toBe("CLAVE_REUTILIZADA");
    const enSucursalAjena = await casos.cargarConsulta(otra.ctx(), pedido());
    expect(enSucursalAjena.ok).toBe(false);
  });

  it("el operador solo atiende las de su sucursal", async () => {
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    const id = await cargar();
    const r = await casos.seguirConsulta(operador(), { consultaId: id, version: 1 });
    expect(r).toMatchObject({ ok: true });
  });

  describe("el rol del formulario público", () => {
    const token = (empresa: string) =>
      firmarCarga((base as NonNullable<typeof base>).clave, {
        u: "pedernal_formulario",
        e: empresa,
        t: null,
        p: null,
        i: null,
        x: Math.floor(Date.now() / 1000) + 300,
        a: null,
        s: null,
      });
    const abrir = (empresa: string | null = m.empresa) =>
      SesionDePrueba.abrirConToken(
        propia.base,
        "pedernal_formulario",
        empresa === null ? null : token(empresa),
      );
    const alta = (
      s: SesionDePrueba,
      mundo: MundoDeReservas,
      extra: Record<string, unknown> = {},
    ) => {
      const fila: Record<string, unknown> = {
        id: randomUUID(),
        empresa_id: mundo.empresa,
        sucursal_id: mundo.sucursal,
        origen: "FORMULARIO",
        nombre: "Ana Pérez",
        telefono: "299 123",
        entrada: dia(3),
        salida: dia(5),
        adultos: 2,
        recibida_en: new Date(),
        ...extra,
      };
      const columnas = Object.keys(fila);
      return s.intentar(
        `insert into consulta (${columnas.join(", ")}) values (${columnas.map((_, i) => `$${i + 1}`).join(", ")})`,
        Object.values(fila),
      );
    };
    const en = async <T>(empresa: string | null, trabajo: (s: SesionDePrueba) => Promise<T>) => {
      const s = await abrir(empresa);
      try {
        return await trabajo(s);
      } finally {
        await s.cerrar();
      }
    };
    const rechazada = { ok: false, codigo: "42501" };

    it("deja una consulta y su constancia en su empresa, y nada más", async () => {
      await en(m.empresa, async (s) => {
        const id = randomUUID();
        expect(await alta(s, m, { id, mensaje: "¿Aceptan mascotas?" })).toMatchObject({
          ok: true,
          filas: 1,
        });
        const constancia = (accion: string) =>
          s.intentar(
            "insert into auditoria_empresa (empresa_id, accion, entidad, entidad_id) values ($1, $2, 'consulta', $3)",
            [m.empresa, accion, id],
          );
        expect(await constancia("consulta.recibida")).toMatchObject({ ok: true });
        expect(await constancia("CONSULTA_CARGADA")).toMatchObject(rechazada);
        for (const sentencia of [
          "select 1 from consulta",
          "select 1 from ocupacion_de_agenda",
          "update consulta set estado = 'DESCARTADA'",
          "delete from consulta",
          "select 1 from auditoria_empresa",
          "select 1 from parte",
          "select razon_social from empresa",
        ]) {
          expect(await s.intentar(sentencia), sentencia).toMatchObject(rechazada);
        }
      });
    });

    it("no entra a otra empresa, ni como mostrador, ni sin contexto", async () => {
      await en(m.empresa, async (s) => {
        expect(await alta(s, otra)).toMatchObject(rechazada);
        expect(await alta(s, m, { origen: "MOSTRADOR" })).toMatchObject({ ok: false });
        // No puede decir quién la cargó: la columna no está entre las que puede escribir.
        expect(await alta(s, m, { creada_por: randomUUID() })).toMatchObject(rechazada);
      });
      await en(null, async (s) => {
        expect(await alta(s, m)).toMatchObject({ ok: false });
      });
    });

    it("una empresa suspendida no recibe consultas aunque falle el servidor", async () => {
      await dueno.query(
        "update empresa set estado = 'SUSPENDED', motivo_estado = 'prueba' where id = $1",
        [otra.empresa],
      );
      try {
        await en(otra.empresa, async (s) => {
          expect(await alta(s, otra)).toMatchObject(rechazada);
        });
      } finally {
        await dueno.query(
          "update empresa set estado = 'ACTIVE', motivo_estado = null where id = $1",
          [otra.empresa],
        );
      }
    });

    it("el contador de abuso solo sube de a uno y es de su empresa", async () => {
      await en(m.empresa, async (s) => {
        const sumar = (empresa: string) =>
          s.intentar(
            `insert into limite_de_consulta as l (empresa_id, clave, ventana, ventana_inicio, cuenta)
             values ($1, 'global:consultas', 'HORA', date_trunc('hour', now()), 1)
             on conflict (empresa_id, clave, ventana, ventana_inicio) do update set cuenta = l.cuenta + 1 returning cuenta`,
            [empresa],
          );
        expect(await sumar(m.empresa)).toMatchObject({ rows: [{ cuenta: 1 }] });
        expect(await sumar(m.empresa)).toMatchObject({ rows: [{ cuenta: 2 }] });
        expect(await s.intentar("update limite_de_consulta set cuenta = 1")).toMatchObject({
          ok: false,
          restriccion: "limite_de_consulta_solo_sube",
        });
        expect(await sumar(otra.empresa)).toMatchObject(rechazada);
      });
    });
  });

  it("anonimizada: sin datos ni motivo, y no cambia más", async () => {
    const id = await cargar();
    await casos.descartarConsulta(m.ctx(), {
      consultaId: id,
      version: 1,
      motivo: "Llamó su hermana",
    });
    const anonimizar = (motivo: string) =>
      dueno.query(
        `update consulta set nombre = 'Anonimizada', telefono = null, email = null, mensaje = null,
           motivo_de_descarte = ${motivo}, anonimizada_en = now() where id = $1`,
        [id],
      );
    await expect(anonimizar("motivo_de_descarte")).rejects.toMatchObject({
      constraint: "consulta_anonimizada_ck",
    });
    await anonimizar("null");
    await expect(
      dueno.query("update consulta set estado = 'EN_SEGUIMIENTO' where id = $1", [id]),
    ).rejects.toMatchObject({ constraint: "consulta_anonimizada_cerrada" });
  });

  it("0490 fuerza RLS, no da DELETE de consultas a nadie y no agrega funciones SECURITY DEFINER", async () => {
    const tablas = await dueno.query<{ relname: string; f: boolean }>(
      "select relname, relrowsecurity and relforcerowsecurity as f from pg_class where relname in ('consulta', 'limite_de_consulta') and relkind = 'r' order by 1",
    );
    expect(tablas.rows).toEqual([
      { relname: "consulta", f: true },
      { relname: "limite_de_consulta", f: true },
    ]);
    const borran = await dueno.query(
      "select grantee from information_schema.role_table_grants where table_name = 'consulta' and privilege_type in ('DELETE', 'TRUNCATE') and grantee like 'pedernal\\_%'",
    );
    expect(borran.rows).toEqual([]);
    expect(
      await contar(
        "select count(*) as n from pg_proc where prosecdef and proname like any (array['consulta%', 'limite_de_consulta%'])",
        [],
      ),
    ).toBe(0);
  });

  describe("pasar a cliente", () => {
    const fichas = (nombre: string) =>
      contar("select count(*) as n from parte where empresa_id = $1 and nombre = $2", [
        m.empresa,
        nombre,
      ]);
    const crear = (consultaId: string, eleccion?: string, ctx = m.ctx) =>
      casos.crearClienteDeConsulta(ctx(), { consultaId, eleccion });

    it("crear el cliente dos veces (a la vez o después) deja una sola ficha y la segunda ve que ya estaba", async () => {
      const consulta = await cargar({ nombre: "Marta Sosa", telefono: "299 555 0101" });
      const dos = await Promise.all([crear(consulta), crear(consulta)]);
      expect(dos.map((r) => (r.ok ? r.valor.yaEstaba : r.error)).sort()).toEqual([false, true]);
      const otraVez = await crear(consulta);
      expect(otraVez.ok && otraVez.valor.yaEstaba).toBe(true);
      expect(await fichas("Marta Sosa")).toBe(1);
      expect(await auditorias("CONSULTA_VINCULADA_CON_CLIENTE", consulta)).toBe(1);
    });

    it("con una ficha parecida avisa y no escribe; se puede vincular esa o crear una nueva, nunca una ajena", async () => {
      const primera = await cargar({ nombre: "Juan Ríos", telefono: "299 555 0202" });
      const alta = await crear(primera);
      if (!alta.ok) throw new Error(JSON.stringify(alta.error));
      const segunda = await cargar({ nombre: "Juan Ríos", telefono: "299 555 0202" });
      expect(codigo(await crear(segunda))).toBe("HAY_FICHAS_PARECIDAS");
      expect(await fichas("Juan Ríos")).toBe(1);
      const avisadas = await consultas.fichasParecidasDeConsulta(m.ctx(), { consultaId: segunda });
      expect(avisadas.ok && avisadas.valor.map((f) => f.parteId)).toEqual([alta.valor.parteId]);
      expect(codigo(await crear(segunda, randomUUID()))).toBe("FICHA_ELEGIDA_NO_DISPONIBLE");
      const vinculada = await crear(segunda, alta.valor.parteId);
      expect(vinculada.ok && vinculada.valor.parteId).toBe(alta.valor.parteId);
      expect(await fichas("Juan Ríos")).toBe(1);
      const tercera = await cargar({ nombre: "Juan Ríos", telefono: "299 555 0202" });
      expect((await crear(tercera, "NUEVA")).ok).toBe(true);
      expect(await fichas("Juan Ríos")).toBe(2);

      // Dos homónimos con el mismo teléfono: vienen marcados y con su alta; se vincula exactamente el elegido.
      const cuarta = await cargar({ nombre: "Juan Ríos", telefono: "299 555 0202" });
      const dos = await consultas.fichasParecidasDeConsulta(m.ctx(), { consultaId: cuarta });
      if (!dos.ok) throw new Error(JSON.stringify(dos.error));
      expect(dos.valor.map((f) => f.indistinguible)).toEqual([true, true]);
      expect(dos.valor.every((f) => f.altaEn instanceof Date)).toBe(true);
      const elegida = dos.valor[1]?.parteId as string;
      expect((await crear(cuarta, elegida)).ok).toBe(true);
      expect(
        await contar("select count(*) as n from consulta where id = $1 and parte_id = $2", [
          cuarta,
          elegida,
        ]),
      ).toBe(1);

      // La ficha de un homónimo de OTRA empresa no se puede elegir.
      const ajena = await casos.cargarConsulta(otra.ctx(), {
        ...pedido({ nombre: "Juan Ríos", telefono: "299 555 0202" }),
        sucursalId: otra.sucursal,
      });
      expect(ajena.ok).toBe(true);
      const deAfuera = await casos.crearClienteDeConsulta(otra.ctx(), {
        consultaId: ajena.ok ? ajena.valor.consulta.id : "",
      });
      if (!deAfuera.ok) throw new Error(JSON.stringify(deAfuera.error));
      const quinta = await cargar({ nombre: "Juan Ríos", telefono: "299 555 0202" });
      expect(codigo(await crear(quinta, deAfuera.valor.parteId))).toBe(
        "FICHA_ELEGIDA_NO_DISPONIBLE",
      );
    });

    it("otra empresa no ve ni convierte la consulta", async () => {
      const consulta = await cargar();
      expect(codigo(await crear(consulta, undefined, otra.ctx))).toBe("CONSULTA_NO_ENCONTRADA");
      expect(
        codigo(await consultas.fichasParecidasDeConsulta(otra.ctx(), { consultaId: consulta })),
      ).toBe("CONSULTA_NO_ENCONTRADA");
    });
  });

  describe("retener, liberar y reservar", () => {
    let tipoId = "";
    const habitacion = async (): Promise<string> => {
      if (tipoId === "") {
        const t = await casos.crearTipoDeHabitacion(m.ctx(), {
          id: randomUUID(),
          sucursalId: m.sucursal,
          nombre: nombreUnico("Tipo"),
          encuadre: "HOSPEDAJE",
          capacidad: {
            maximoAdultos: 2,
            maximoMenores: 1,
            plazas: 2,
            plazasEnCamaCompartida: 2,
            maximoCamasExtra: 1,
            maximoCunas: 1,
          },
        });
        if (!t.ok) throw new Error(JSON.stringify(t.error));
        tipoId = t.valor.tipo.id;
      }
      const h = await casos.crearHabitacion(m.ctx(), {
        id: randomUUID(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Hab"),
        tipoId,
      });
      if (!h.ok) throw new Error(JSON.stringify(h.error));
      return h.valor.habitacion.id;
    };
    const retener = (consultaId: string, habitacionId: string, id: string = randomUUID()) =>
      casos.retenerHabitacion(m.ctx(), { id, consultaId, habitacionId });
    const vigentes = (consultaId: string) =>
      contar("select count(*) as n from ocupacion_de_agenda where consulta_id = $1 and vigente", [
        consultaId,
      ]);
    /** Una retención ya vencida que nadie liberó todavía. */
    const vencida = (consultaId: string, hab: string) =>
      dueno.query(
        `insert into ocupacion_de_agenda (empresa_id, sucursal_id, recurso_id, noches, consulta_id, vence_en, creada_en)
         values ($1, $2, $3, daterange($4::date, $5::date), $6, $7, $8)`,
        [
          m.empresa,
          m.sucursal,
          hab,
          dia(3),
          dia(5),
          consultaId,
          new Date(ahoraDeLaCorrida().getTime() - 3_600_000),
          new Date(ahoraDeLaCorrida().getTime() - 7_200_000),
        ],
      );
    const reserva = (consultaId: string, habitacionId: string, id: string = randomUUID()) => ({
      id,
      consultaId,
      versionDeLaConsulta: 1,
      habitaciones: [
        {
          id: randomUUID(),
          habitacionId,
          entrada: dia(3),
          salida: dia(5),
          titular: "Ana Pérez",
          adultos: 2,
          menores: 0,
        },
      ],
    });

    it("retener dos veces con el mismo id (a la vez o después) deja una sola retención", async () => {
      const [consulta, hab, id] = [await cargar(), await habitacion(), randomUUID()];
      const dos = await Promise.all([retener(consulta, hab, id), retener(consulta, hab, id)]);
      expect(dos.map((r) => (r.ok ? r.valor.yaExistia : r.error)).sort()).toEqual([false, true]);
      expect(await vigentes(consulta)).toBe(1);
      expect(await auditorias("HABITACION_RETENIDA", consulta)).toBe(1);
    });

    it("dos consultas a la vez por la misma habitación: una retiene y la otra ve ocupado", async () => {
      const [a, b, hab] = [await cargar(), await cargar(), await habitacion()];
      const dos = await Promise.all([retener(a, hab), retener(b, hab)]);
      expect(dos.filter((r) => r.ok)).toHaveLength(1);
      expect(dos.map(codigo)).toContain("RECURSO_OCUPADO");
    });

    it("liberar dos veces (a la vez o después): una libera y la otra ve que ya estaba", async () => {
      const [consulta, hab] = [await cargar(), await habitacion()];
      await retener(consulta, hab);
      const liberar = () => casos.liberarRetencion(m.ctx(), { consultaId: consulta });
      const dos = await Promise.all([liberar(), liberar()]);
      expect(dos.map((r) => (r.ok ? r.valor.yaEstaba : r.error)).sort()).toEqual([false, true]);
      expect(await vigentes(consulta)).toBe(0);
    });

    it("descartar con una retención vencida sin liberar, o viva, la suelta y no falla", async () => {
      for (const viva of [false, true]) {
        const [consulta, hab] = [await cargar(), await habitacion()];
        if (viva) await retener(consulta, hab);
        else await vencida(consulta, hab);
        const r = await casos.descartarConsulta(m.ctx(), {
          consultaId: consulta,
          version: await versionDe(consulta),
        });
        expect(codigo(r)).toBeNull();
        expect(await vigentes(consulta)).toBe(0);
        const motivos = await dueno.query<{ motivo_de_liberacion: string }>(
          "select motivo_de_liberacion from ocupacion_de_agenda where consulta_id = $1",
          [consulta],
        );
        expect(motivos.rows[0]?.motivo_de_liberacion).toBe(viva ? "RETENCION_LIBERADA" : "VENCIDA");
      }
    });

    it("reservar desde la consulta (con retención viva o vencida) la suelta, la marca reservada y repetirlo no duplica", async () => {
      for (const viva of [false, true]) {
        const [consulta, hab] = [await cargar(), await habitacion()];
        if (viva) await retener(consulta, hab);
        else await vencida(consulta, hab);
        const pedido = reserva(consulta, hab);
        const dos = await Promise.all([
          casos.crearReserva(m.ctx(), pedido),
          casos.crearReserva(m.ctx(), pedido),
        ]);
        expect(dos.map((r) => (r.ok ? r.valor.yaExistia : r.error)).sort()).toEqual([false, true]);
        expect(await vigentes(consulta)).toBe(0);
        const vista = await consultas.verConsulta(m.ctx(), { consultaId: consulta });
        expect(vista.ok && [vista.valor.estado, vista.valor.reservaId]).toEqual([
          "RESERVADA",
          pedido.id,
        ]);
        expect(await auditorias("CONSULTA_RESERVADA", consulta)).toBe(1);
        expect(
          codigo(
            await casos.crearReserva(m.ctx(), {
              ...reserva(consulta, await habitacion()),
              versionDeLaConsulta: await versionDe(consulta),
            }),
          ),
        ).toBe("TRANSICION_NO_PERMITIDA");
      }
    });

    it("si la reserva no entra, la retención y la consulta quedan como estaban", async () => {
      const [consulta, otraConsulta] = [await cargar(), await cargar()];
      const [propia_, ajena] = [await habitacion(), await habitacion()];
      await retener(consulta, propia_);
      await retener(otraConsulta, ajena);
      const r = await casos.crearReserva(m.ctx(), reserva(consulta, ajena));
      expect(codigo(r)).toBe("RECURSO_OCUPADO");
      expect(await vigentes(consulta)).toBe(1);
      const vista = await consultas.verConsulta(m.ctx(), { consultaId: consulta });
      expect(vista.ok && vista.valor.estado).toBe("NUEVA");
    });

    it("bloquear sobre una retención viva se rechaza con RECURSO_RETENIDO; vencida, entra", async () => {
      const bloquear = (hab: string) =>
        casos.crearBloqueo(m.ctx(), {
          id: randomUUID(),
          habitacionId: hab,
          desde: dia(3),
          hasta: dia(5),
          motivo: "Pintura",
        });
      const [consulta, viva, libre] = [await cargar(), await habitacion(), await habitacion()];
      await retener(consulta, viva);
      expect(codigo(await bloquear(viva))).toBe("RECURSO_RETENIDO");
      await vencida(consulta, libre);
      expect(codigo(await bloquear(libre))).toBeNull();
    });
  });

  it("cerrado por defecto: con el catálogo real, ni el gerente puede ver, cargar ni reservar desde una consulta", async () => {
    const reales = { catalogo: CATALOGO_DE_MODULOS, permisos: PERMISOS_DE_EMPRESA };
    const lectura = armarConsultasDeReservas(entorno, reales);
    const uso = armarCasosDeReservas(entorno, reales);
    expect(codigo(await lectura.listarConsultas(m.ctx()))).toBe("MODULO_EN_DESARROLLO");
    expect(codigo(await uso.cargarConsulta(m.ctx(), pedido()))).toBe("MODULO_EN_DESARROLLO");
  });

  it("la reversión frena con datos; sin datos deja todo como estaba y se vuelve a aplicar igual", async () => {
    const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
    const c = new pg.Client({ connectionString: aparte.base.dueno });
    await c.connect();
    try {
      const leer = (archivo: string) => readFile(join(CARPETA_DE_MIGRACIONES, archivo), "utf8");
      const reversion = await leer("reversiones/0490_revertir_consultas_de_alojamiento.sql");
      const foto = async () =>
        JSON.stringify(
          (
            await c.query(`
              select 'tabla' as q, relname || ':' || coalesce(relacl::text, '') as v from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
              union all select 'columna', c.relname || '.' || a.attname || ':' || a.attacl::text from pg_attribute a join pg_class c on c.oid = a.attrelid where c.relnamespace = 'public'::regnamespace and a.attacl is not null
              union all select 'politica', tablename || '.' || policyname from pg_policies where schemaname = 'public'
              union all select 'funcion', proname || ':' || coalesce(proacl::text, '') from pg_proc where pronamespace = 'public'::regnamespace
              union all select 'esquema', coalesce(nspacl::text, '') from pg_namespace where nspname = 'public'
              order by 1, 2`)
          ).rows,
        );
      const con = await foto();
      // La retención (0491) cuelga de la consulta: 0490 no se revierte con ella aplicada.
      await expect(c.query(reversion)).rejects.toMatchObject({ code: "55000" });
      await c.query("rollback");
      await c.query(await leer("reversiones/0491_revertir_retencion_por_consulta.sql"));
      await c.query(reversion);
      expect(await foto()).not.toMatch(/pedernal_formulario|consulta_app|limite_de_consulta/);
      await c.query(await leer("0490_consultas_de_alojamiento.sql"));
      await c.query(await leer("0491_retencion_por_consulta.sql"));
      expect(await foto()).toBe(con);
      await c.query("set session_replication_role = replica");
      await c.query(
        `insert into consulta (empresa_id, sucursal_id, origen, nombre, telefono, entrada, salida, adultos, recibida_en)
         values (gen_random_uuid(), gen_random_uuid(), 'FORMULARIO', 'Ana', '1', current_date, current_date + 1, 1, now())`,
      );
      await expect(c.query(reversion)).rejects.toMatchObject({ code: "55000" });
    } finally {
      await c.end();
      await aparte.destruir();
    }
  });
});
