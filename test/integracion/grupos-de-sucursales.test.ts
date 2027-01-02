import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { REGLAS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import {
  crearCasosDeUsoDeGrupos,
  crearConsultasDeGrupos,
  type CasosDeUsoDeGrupos,
  type ConsultasDeGrupos,
} from "../../src/modulos/empresas/publico";
import { personaId, type PersonaId } from "../../src/primitivas/identificadores/marca";
import { comoEmpresa, crearBaseAparte, crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import {
  crearAsignacionDeBase,
  crearMembresiaDeBase,
  crearPersonaDeBase,
  sucursalDe,
  type RolDePrueba,
} from "./fixtures-identidad";
import { asignarPlan, crearPlanPublicado } from "./marcas-apoyo";

/**
 * Los grupos de sucursales (0500) contra una base real y con los roles limitados: idempotencia, dos personas a la vez, aislamiento entre empresas, permiso, alcance, auditoría y la
 * reversión de la migración.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("grupos de sucursales", { timeout: 60_000 }, () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entorno: ReturnType<typeof crearEntornoDePrueba>;
  let dueno: pg.Client;
  let casos: CasosDeUsoDeGrupos;
  let consultas: ConsultasDeGrupos;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entorno = crearEntornoDePrueba(propia.base, 10);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    casos = crearCasosDeUsoDeGrupos({ transacciones: entorno, reglas: REGLAS_DE_EMPRESA });
    consultas = crearConsultasDeGrupos({ transacciones: entorno, reglas: REGLAS_DE_EMPRESA });
  }, 60_000);
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  }, 60_000);

  const filas = async <T extends Record<string, unknown>>(sql: string, p: unknown[] = []) =>
    (await dueno.query<T>(sql, p)).rows;

  const persona = async (empresa: string, rol: RolDePrueba) => {
    const p = await crearPersonaDeBase(dueno);
    await crearMembresiaDeBase(dueno, empresa, p.id, rol);
    return personaId(p.id);
  };

  /** Una empresa con «Casa central» y las sucursales extra, y su gerente. */
  const escenario = async (extra: number = 2) => {
    const e = await crearEmpresaActiva(entorno);
    const ids = [await sucursalDe(dueno, e.empresa)];
    for (let i = 1; i <= extra; i += 1) {
      const r = await filas<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, $2) returning id",
        [e.empresa, `Sucursal ${i}`],
      );
      ids.push(r[0]!.id);
    }
    const gerente = await persona(e.empresa, "GERENTE");
    return { empresa: e.empresa, ids, gerente, ctx: comoEmpresa(e.empresa, gerente) };
  };
  const como = (empresa: Parameters<typeof comoEmpresa>[0], quien: PersonaId) =>
    comoEmpresa(empresa, quien);

  const auditoria = (empresa: string) =>
    filas<{ accion: string; antes: unknown; despues: unknown }>(
      "select accion, antes, despues from auditoria_empresa where empresa_id = $1 and entidad = 'grupo_de_sucursales' order by id",
      [empresa],
    );
  const miembros = async (grupo: string) =>
    (
      await filas<{ sucursal_id: string }>(
        "select sucursal_id from grupo_de_sucursales_miembro where grupo_id = $1 and activo order by 1",
        [grupo],
      )
    ).map((f) => f.sucursal_id);

  const grupoNuevo = async (
    e: Awaited<ReturnType<typeof escenario>>,
    nombre = "Hosterías",
    sucursalIds = e.ids.slice(0, 2),
  ) => {
    const grupoId = randomUUID();
    const r = await casos.crearGrupoDeSucursales(e.ctx, { grupoId, nombre, sucursalIds });
    expect(r).toEqual({ ok: true, valor: { yaExistia: false } });
    return grupoId;
  };

  it("crear dos veces con el mismo id deja un solo grupo y una auditoría; con otro contenido, CLAVE_REUTILIZADA", async () => {
    const e = await escenario();
    const entrada = { grupoId: randomUUID(), nombre: "Lago", sucursalIds: e.ids.slice(0, 2) };
    const [a, b] = await Promise.all([
      casos.crearGrupoDeSucursales(e.ctx, entrada),
      casos.crearGrupoDeSucursales(e.ctx, entrada),
    ]);
    expect([a, b].map((r) => r.ok && r.valor.yaExistia).sort()).toEqual([false, true]);
    expect(await casos.crearGrupoDeSucursales(e.ctx, { ...entrada, nombre: "Otro" })).toEqual({
      ok: false,
      error: "CLAVE_REUTILIZADA",
    });
    expect(
      await filas("select id from grupo_de_sucursales where empresa_id = $1", [e.empresa]),
    ).toHaveLength(1);
    expect(await auditoria(e.empresa)).toHaveLength(1);
  });

  it("el nombre no se repite entre los activos; después de la baja se puede volver a usar", async () => {
    const e = await escenario();
    const grupoId = await grupoNuevo(e, "Lago");
    const otro = { nombre: "LAGO", sucursalIds: e.ids.slice(1) };
    expect(await casos.crearGrupoDeSucursales(e.ctx, { grupoId: randomUUID(), ...otro })).toEqual({
      ok: false,
      error: "GRUPO_DUPLICADO",
    });
    await casos.darDeBajaGrupoDeSucursales(e.ctx, { grupoId, versionEsperada: 1 });
    expect((await casos.crearGrupoDeSucursales(e.ctx, { grupoId: randomUUID(), ...otro })).ok).toBe(
      true,
    );
  });

  it("editar con lo que ya tiene devuelve yaEstaba sin escribir ni auditar", async () => {
    const e = await escenario();
    const grupoId = await grupoNuevo(e);
    const r = await casos.editarGrupoDeSucursales(e.ctx, {
      grupoId,
      versionEsperada: 99,
      nombre: "Hosterías",
      sucursalIds: e.ids.slice(0, 2),
    });
    expect(r).toEqual({ ok: true, valor: { yaEstaba: true } });
    expect(await auditoria(e.empresa)).toHaveLength(1);
  });

  it("editar cambia nombre y sucursales, sube la versión y deja el antes y el después", async () => {
    const e = await escenario();
    const grupoId = await grupoNuevo(e);
    const nuevas = [e.ids[1]!, e.ids[2]!];
    const r = await casos.editarGrupoDeSucursales(e.ctx, {
      grupoId,
      versionEsperada: 1,
      nombre: "Del norte",
      sucursalIds: nuevas,
    });
    expect(r).toEqual({ ok: true, valor: { yaEstaba: false } });
    expect(await miembros(grupoId)).toEqual([...nuevas].sort());
    expect((await auditoria(e.empresa))[1]).toMatchObject({
      accion: "GRUPO_DE_SUCURSALES_EDITADO",
      antes: { nombre: "Hosterías" },
      despues: { nombre: "Del norte" },
    });
  });

  it("una sucursal que salió puede volver a entrar", async () => {
    const e = await escenario();
    const grupoId = await grupoNuevo(e);
    const editar = (versionEsperada: number, sucursalIds: string[]) =>
      casos.editarGrupoDeSucursales(e.ctx, {
        grupoId,
        versionEsperada,
        nombre: "Hosterías",
        sucursalIds,
      });
    expect((await editar(1, e.ids.slice(1))).ok).toBe(true);
    expect((await editar(2, e.ids.slice(0, 2))).ok).toBe(true);
    expect(await miembros(grupoId)).toEqual(e.ids.slice(0, 2).sort());
  });

  it("dos personas a la vez sobre un grupo de 99: entra un solo cambio y no se pasa el tope de 100", async () => {
    const e = await escenario(100);
    const grupoId = await grupoNuevo(e, "Cadena", e.ids.slice(0, 99));
    const otra = como(e.empresa, await persona(e.empresa, "ADMINISTRADOR"));
    const editar = (ctx: typeof e.ctx, sumada: string) =>
      casos.editarGrupoDeSucursales(ctx, {
        grupoId,
        versionEsperada: 1,
        nombre: "Cadena",
        sucursalIds: [...e.ids.slice(0, 99), sumada],
      });
    const resultados = await Promise.all([editar(e.ctx, e.ids[99]!), editar(otra, e.ids[100]!)]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(resultados.find((r) => !r.ok)).toEqual({ ok: false, error: "VERSION_DESACTUALIZADA" });
    expect(await miembros(grupoId)).toHaveLength(100);
    expect(
      await casos.editarGrupoDeSucursales(e.ctx, {
        grupoId,
        versionEsperada: 2,
        nombre: "Cadena",
        sucursalIds: e.ids,
      }),
    ).toEqual({ ok: false, error: "DEMASIADAS_SUCURSALES_EN_GRUPO" });
  });

  it("una sucursal cerrada que ya estaba se puede dejar; sumar una cerrada se rechaza", async () => {
    const e = await escenario();
    const grupoId = await grupoNuevo(e);
    await filas("update sucursal set activa = false where id = any($1::uuid[])", [
      [e.ids[1], e.ids[2]],
    ]);
    const editar = (versionEsperada: number, sucursalIds: string[]) =>
      casos.editarGrupoDeSucursales(e.ctx, {
        grupoId,
        versionEsperada,
        nombre: "Con cerrada",
        sucursalIds,
      });
    expect((await editar(1, e.ids.slice(0, 2))).ok).toBe(true);
    expect(await miembros(grupoId)).toEqual(e.ids.slice(0, 2).sort());
    expect(await editar(2, e.ids)).toEqual({ ok: false, error: "SUCURSAL_DE_GRUPO_CERRADA" });
  });

  it("dar de baja dos veces: la segunda devuelve yaEstaba sin escribir ni auditar", async () => {
    const e = await escenario();
    const grupoId = await grupoNuevo(e);
    const baja = () => casos.darDeBajaGrupoDeSucursales(e.ctx, { grupoId, versionEsperada: 1 });
    expect(await baja()).toEqual({ ok: true, valor: { yaEstaba: false } });
    expect(await baja()).toEqual({ ok: true, valor: { yaEstaba: true } });
    expect(await auditoria(e.empresa)).toHaveLength(2);
    expect(await consultas.listarGruposDeSucursales(e.ctx)).toEqual({ ok: true, valor: [] });
  });

  it("la base no deja cambiar las sucursales de un grupo dado de baja", async () => {
    const e = await escenario();
    const grupoId = await grupoNuevo(e);
    await casos.darDeBajaGrupoDeSucursales(e.ctx, { grupoId, versionEsperada: 1 });
    const r = await entorno.ejecutar({ contexto: e.ctx }, async (tx) => {
      await tx.grupos.fijarSucursales(e.empresa, grupoId, e.ids);
      return { ok: true as const, valor: null };
    });
    expect(r).toMatchObject({
      ok: false,
      error: { restriccion: "grupo_de_sucursales_miembro_de_baja" },
    });
    expect(await miembros(grupoId)).toHaveLength(2);
  });

  it("dos empresas: no se mete una sucursal ajena (ni por el caso de uso ni contra la base) ni se ve ni se toca un grupo ajeno", async () => {
    const a = await escenario();
    const b = await escenario();
    const ajena = [a.ids[0]!, b.ids[0]!];
    expect(
      await casos.crearGrupoDeSucursales(a.ctx, {
        grupoId: randomUUID(),
        nombre: "Mezcla",
        sucursalIds: ajena,
      }),
    ).toEqual({ ok: false, error: "SUCURSAL_DE_GRUPO_CERRADA" });
    const directo = await entorno.ejecutar({ contexto: a.ctx }, async (tx) => {
      await tx.grupos.crear(a.empresa, {
        id: randomUUID(),
        nombre: "Mezcla",
        creadoPor: a.gerente,
        sucursalIds: ajena,
      });
      return { ok: true as const, valor: null };
    });
    expect(directo).toMatchObject({
      ok: false,
      error: { restriccion: "grupo_de_sucursales_miembro_sucursal_fkey" },
    });
    const deB = await grupoNuevo(b);
    expect(await consultas.listarGruposDeSucursales(a.ctx)).toEqual({ ok: true, valor: [] });
    expect(
      await casos.darDeBajaGrupoDeSucursales(a.ctx, { grupoId: deB, versionEsperada: 1 }),
    ).toEqual({ ok: false, error: "GRUPO_NO_ENCONTRADO" });
    const leido = await entorno.ejecutar({ contexto: a.ctx }, async (tx) => ({
      ok: true as const,
      valor: await tx.grupos.obtener(b.empresa, deB),
    }));
    expect(leido).toEqual({ ok: true, valor: null });
    // El id de un grupo de otra empresa no se puede reusar ni pisar.
    expect(
      await casos.crearGrupoDeSucursales(a.ctx, {
        grupoId: deB,
        nombre: "Propio",
        sucursalIds: a.ids.slice(0, 2),
      }),
    ).toEqual({ ok: false, error: "CLAVE_REUTILIZADA" });
  });

  it("un operador no crea ni lista grupos", async () => {
    const e = await escenario();
    const operador = como(e.empresa, await persona(e.empresa, "OPERADOR"));
    expect(
      await casos.crearGrupoDeSucursales(operador, {
        grupoId: randomUUID(),
        nombre: "Lago",
        sucursalIds: e.ids.slice(0, 2),
      }),
    ).toMatchObject({ ok: false });
    expect(await consultas.listarGruposDeSucursales(operador)).toMatchObject({ ok: false });
    expect(await consultas.gruposParaVincular(operador)).toMatchObject({ ok: false });
  });

  it("la ventana de vincular la sirve a quien puede editar tarifas, solo con Reservas activo", async () => {
    const e = await crearEmpresaActiva(entorno);
    const principal = await sucursalDe(dueno, e.empresa);
    const lago = (
      await filas<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Lago') returning id",
        [e.empresa],
      )
    )[0]!.id;
    const ctx = {
      ...como(e.empresa, await persona(e.empresa, "GERENTE")),
      ahora: new Date(),
    };
    const grupoId = randomUUID();
    await casos.crearGrupoDeSucursales(ctx, {
      grupoId,
      nombre: "Del lago",
      sucursalIds: [principal, lago],
    });
    expect(await consultas.gruposParaVincular(ctx)).toEqual({
      ok: false,
      error: "MODULO_NO_ACTIVO",
    });
    const { version } = await crearPlanPublicado(dueno, { modulos: ["reservas"], perillas: {} });
    await asignarPlan(dueno, e.tenant, version, { desdeSegundos: -30 });
    await filas("insert into modulo_de_empresa (empresa_id, modulo) values ($1, 'reservas')", [
      e.empresa,
    ]);
    expect(await consultas.gruposParaVincular(ctx)).toMatchObject({
      ok: true,
      valor: [{ id: grupoId, nombre: "Del lago", fueraDeAlcance: 0 }],
    });
  });

  it("con alcance parcial: no ve las sucursales ajenas (solo cuántas son) ni crea, edita o da de baja un grupo que las tenga", async () => {
    const e = await escenario();
    const grupoId = await grupoNuevo(e, "Todas", e.ids);
    const parcial = await crearPersonaDeBase(dueno);
    await crearMembresiaDeBase(dueno, e.empresa, parcial.id, "OPERADOR");
    const rol = randomUUID();
    await filas(
      "insert into rol_de_empresa (id, empresa_id, nombre, nombre_clave) values ($1, $2, $3, $3)",
      [rol, e.empresa, `r-${rol}`],
    );
    await filas(
      "insert into version_de_rol (empresa_id, rol_id, numero, acciones, creado_por, creado_en) values ($1, $2, 1, $3::text[], $4, now())",
      [
        e.empresa,
        rol,
        [
          "gerencia.aceptar_traspaso",
          "gerencia.rechazar_traspaso",
          "gerencia.ver_traspaso",
          "permisos.ver_propios",
          "sucursales.ver",
          "sucursales.editar",
        ],
        e.gerente,
      ],
    );
    await filas("alter table membresia disable trigger membresia_cambio");
    await filas(
      "update membresia set rol = 'PROPIO', rol_propio_id = $3 where empresa_id = $1 and persona_id = $2",
      [e.empresa, parcial.id, rol],
    );
    await filas("alter table membresia enable trigger membresia_cambio");
    for (const s of e.ids.slice(0, 2)) {
      await crearAsignacionDeBase(dueno, e.empresa, parcial.id, s);
    }
    const ctx = como(e.empresa, personaId(parcial.id));

    expect(await consultas.listarGruposDeSucursales(ctx)).toEqual({
      ok: true,
      valor: [
        {
          id: grupoId,
          nombre: "Todas",
          version: 1,
          sucursalIds: e.ids.slice(0, 2).sort(),
          fueraDeAlcance: 1,
        },
      ],
    });
    const fuera = { ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" };
    const editar = { grupoId, versionEsperada: 1, nombre: "Todas" };
    expect(
      await casos.editarGrupoDeSucursales(ctx, { ...editar, sucursalIds: e.ids.slice(0, 2) }),
    ).toEqual(fuera);
    expect(await casos.darDeBajaGrupoDeSucursales(ctx, { grupoId, versionEsperada: 1 })).toEqual(
      fuera,
    );
    expect(
      await casos.crearGrupoDeSucursales(ctx, {
        grupoId: randomUUID(),
        nombre: "Otro",
        sucursalIds: e.ids.slice(1),
      }),
    ).toEqual(fuera);
    expect(
      (
        await casos.crearGrupoDeSucursales(ctx, {
          grupoId: randomUUID(),
          nombre: "Mías",
          sucursalIds: e.ids.slice(0, 2),
        })
      ).ok,
    ).toBe(true);
    expect(await miembros(grupoId)).toHaveLength(3);
  });

  it("la reversión de 0500 frena con datos y, sin datos, deja la base sin las tablas", async () => {
    const aparte = await crearBaseAparte(propia.base);
    const c = new pg.Client({ connectionString: aparte.base.dueno });
    await c.connect();
    try {
      const reversion = readFileSync(
        join(
          import.meta.dirname,
          "../../migraciones/reversiones/0500_revertir_grupo_de_sucursales.sql",
        ),
        "utf8",
      );
      const otro = crearEntornoDePrueba(aparte.base, 2);
      const { empresa } = await crearEmpresaActiva(otro);
      await otro.cerrar();
      const p = await crearPersonaDeBase(c);
      await c.query("begin");
      await c.query("select set_config('app.persona_id', $1, true)", [p.id]);
      await c.query("alter table grupo_de_sucursales disable trigger grupo_de_sucursales_reglas");
      await c.query(
        "insert into grupo_de_sucursales (empresa_id, nombre, creado_por) values ($1, 'Lago', $2)",
        [empresa, p.id],
      );
      await c.query("alter table grupo_de_sucursales enable trigger grupo_de_sucursales_reglas");
      await c.query("commit");
      await expect(c.query(reversion)).rejects.toMatchObject({ code: "55000" });
      await c.query("truncate table grupo_de_sucursales_miembro").catch(() => undefined);
      await c.query(
        "alter table grupo_de_sucursales disable trigger grupo_de_sucursales_sin_borrado",
      );
      await c.query("delete from grupo_de_sucursales");
      await c.query(reversion);
      const queda = await c.query("select to_regclass('public.grupo_de_sucursales') as t");
      expect(queda.rows).toEqual([{ t: null }]);
      await expect(c.query(reversion)).rejects.toMatchObject({ code: "55000" });
    } finally {
      await c.end();
      await aparte.destruir();
    }
  });
});
