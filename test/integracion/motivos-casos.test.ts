import { randomUUID } from "node:crypto";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { aplicarMigraciones } from "../../src/adaptadores/postgres/migraciones";
import { REGLAS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import {
  crearCasosDeUsoDeMotivos,
  crearRepositorioDeMotivos,
  type DependenciasDeMotivos,
  type MotivosDb,
  type TxDeMotivos,
} from "../../src/modulos/listas/publico";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import { comoEmpresa, crearBaseAparte, crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import { crearMembresiaDeBase, crearPersonaDeBase } from "./fixtures-identidad";

/**
 * Los casos de uso de los motivos (0290) con la transacción real y el rol de la aplicación: repetir no duplica, dos personas a la vez no dejan un estado inválido, administran solo gerente y administrador,
 * una empresa no toca lo de otra y cada cambio queda auditado en la misma transacción.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });
const LISTA = "ANULAR_ENVIADO";

describe.skipIf(base === null)("motivos por empresa: casos de uso", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entorno: ReturnType<typeof crearEntornoDePrueba>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof crearCasosDeUsoDeMotivos>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    // Como al desplegar: las plantillas de rol de la base reciben la acción nueva (sin esto el administrador no la tiene).
    await aplicarMigraciones(propia.base.dueno, join(import.meta.dirname, "../../migraciones"), {
      sincronizarPlantillas: true,
    });
    entorno = crearEntornoDePrueba(propia.base, 4);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    const transacciones: DependenciasDeMotivos["transacciones"] = {
      ejecutar: (opciones, trabajo) =>
        entorno.ejecutar(opciones, (tx) =>
          trabajo({
            ...tx,
            motivos: crearRepositorioDeMotivos(tx.db.withTables<MotivosDb>()),
          } as unknown as TxDeMotivos),
        ),
    };
    casos = crearCasosDeUsoDeMotivos({ transacciones, reglas: REGLAS_DE_EMPRESA });
  });
  afterAll(async () => {
    if (base === null) return;
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  const escenario = async () => {
    const e = await crearEmpresaActiva(entorno);
    const de = async (
      rol: "GERENTE" | "ADMINISTRADOR" | "OPERADOR",
    ): Promise<ContextoOperativo> => {
      const p = await crearPersonaDeBase(dueno);
      await crearMembresiaDeBase(dueno, e.empresa, p.id, rol);
      return comoEmpresa(empresaId(e.empresa), personaId(p.id));
    };
    return {
      empresa: e.empresa,
      gerente: await de("GERENTE"),
      administrador: await de("ADMINISTRADOR"),
      operador: await de("OPERADOR"),
    };
  };
  const crear = (
    quien: ContextoOperativo,
    texto: string,
    id: string = randomUUID(),
    tipo = "VOLVIO",
  ) =>
    casos.crearMotivo(quien, {
      id,
      lista: LISTA,
      tipo: tipo === "VOLVIO" ? "NO_SE_PREPARO_O_VOLVIO" : tipo,
      texto,
    });
  const creado = async (quien: ContextoOperativo, texto: string, tipo?: string) => {
    const r = await crear(quien, texto, randomUUID(), tipo);
    if (!r.ok) throw new Error(`tenía que crearse: ${JSON.stringify(r.error)}`);
    return r.valor.motivo;
  };
  const lista = async (quien: ContextoOperativo) => {
    const r = await casos.listarMotivos(quien, { lista: LISTA });
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    return r.valor;
  };
  const auditorias = async (empresa: string, accion: string) =>
    (
      await dueno.query<{ n: string }>(
        "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = $2",
        [empresa, accion],
      )
    ).rows[0]?.n;

  it("crear dos veces el mismo motivo deja una fila y una auditoría; el mismo id con otro texto es CLAVE_REUTILIZADA", async () => {
    const e = await escenario();
    const id = randomUUID();
    expect(await crear(e.gerente, "  Se  enfrió ", id)).toMatchObject({
      ok: true,
      valor: { yaExistia: false, motivo: { texto: "Se enfrió", activo: true, fijo: false } },
    });
    expect(await crear(e.gerente, "Se enfrió", id)).toMatchObject({
      ok: true,
      valor: { yaExistia: true },
    });
    expect(await crear(e.gerente, "Otra cosa", id)).toEqual({
      ok: false,
      error: "CLAVE_REUTILIZADA",
    });
    expect((await lista(e.gerente)).map((m) => m.texto)).toEqual(["Otro", "Se enfrió"]);
    expect(await auditorias(e.empresa, "MOTIVO_CREADO")).toBe("1");
  });

  it("dos altas con el mismo texto a la vez dejan una sola", async () => {
    const e = await escenario();
    const rs = await Promise.all([crear(e.gerente, "Frío"), crear(e.administrador, "FRIO")]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.find((r) => !r.ok)).toEqual({ ok: false, error: "MOTIVO_YA_EXISTE" });
    expect(await lista(e.gerente)).toHaveLength(2);
    expect(await auditorias(e.empresa, "MOTIVO_CREADO")).toBe("1");
  });

  it("corregir dos veces con el mismo texto escribe una sola vez", async () => {
    const e = await escenario();
    const m = await creado(e.gerente, "Se quemo");
    const pedido = { motivoId: m.id, texto: "Se quemó", versionEsperada: m.version };
    expect(await casos.corregirMotivo(e.gerente, pedido)).toMatchObject({ ok: true });
    expect(await casos.corregirMotivo(e.gerente, pedido)).toMatchObject({
      ok: true,
      valor: { texto: "Se quemó", version: m.version + 1 },
    });
    expect(await casos.corregirMotivo(e.gerente, { ...pedido, texto: "Quemado" })).toEqual({
      ok: false,
      error: "VERSION_DESACTUALIZADA",
    });
    expect(await auditorias(e.empresa, "MOTIVO_CORREGIDO")).toBe("1");
  });

  it("desactivar dos veces escribe una sola vez", async () => {
    const e = await escenario();
    const a = await creado(e.gerente, "Uno");
    await creado(e.gerente, "Dos");
    const pedido = { motivoId: a.id, activo: false, versionEsperada: a.version };
    expect(await casos.activarMotivo(e.gerente, pedido)).toMatchObject({ ok: true });
    expect(await casos.activarMotivo(e.gerente, pedido)).toMatchObject({
      ok: true,
      valor: { activo: false },
    });
    expect(await auditorias(e.empresa, "MOTIVO_DESACTIVADO")).toBe("1");
  });

  it("dos personas desactivando los dos últimos de un tipo a la vez: queda uno", async () => {
    const e = await escenario();
    const a = await creado(e.gerente, "Uno", "CORRECCION_DE_CARGA");
    const b = await creado(e.gerente, "Dos", "CORRECCION_DE_CARGA");
    const apagar = (quien: ContextoOperativo, m: typeof a) =>
      casos.activarMotivo(quien, { motivoId: m.id, activo: false, versionEsperada: m.version });
    const rs = await Promise.all([apagar(e.gerente, a), apagar(e.administrador, b)]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.find((r) => !r.ok)).toEqual({ ok: false, error: "MOTIVO_ULTIMO_DEL_TIPO" });
    const activos = (await lista(e.gerente)).filter(
      (m) => m.tipo === "CORRECCION_DE_CARGA" && m.activo,
    );
    expect(activos).toHaveLength(1);
  });

  it("repetir el mismo orden no escribe ni audita", async () => {
    const e = await escenario();
    await creado(e.gerente, "Uno");
    await creado(e.gerente, "Dos");
    const ids = (await lista(e.gerente)).map((m) => m.id).reverse();
    expect(await casos.ordenarMotivos(e.gerente, { lista: LISTA, ids })).toMatchObject({
      ok: true,
    });
    expect(await casos.ordenarMotivos(e.gerente, { lista: LISTA, ids })).toMatchObject({
      ok: true,
    });
    expect((await lista(e.gerente)).map((m) => m.id)).toEqual(ids);
    expect(await auditorias(e.empresa, "MOTIVOS_ORDENADOS")).toBe("1");
    expect(await casos.ordenarMotivos(e.gerente, { lista: LISTA, ids: ids.slice(1) })).toEqual({
      ok: false,
      error: "VERSION_DESACTUALIZADA",
    });
  });

  it("«Otro» no se corrige ni se desactiva, y lo que no es de la lista se rechaza", async () => {
    const e = await escenario();
    const [otro] = await lista(e.gerente);
    const id = otro?.id as string;
    expect(
      await casos.corregirMotivo(e.gerente, { motivoId: id, texto: "Varios", versionEsperada: 1 }),
    ).toEqual({ ok: false, error: "MOTIVO_FIJO" });
    expect(
      await casos.activarMotivo(e.gerente, { motivoId: id, activo: false, versionEsperada: 1 }),
    ).toEqual({ ok: false, error: "MOTIVO_FIJO" });
    expect(await crear(e.gerente, "Uno", randomUUID(), "PERDIDA")).toEqual({
      ok: false,
      error: "TIPO_INVALIDO",
    });
    expect(await crear(e.gerente, "<b>")).toEqual({ ok: false, error: "MOTIVO_TEXTO_INVALIDO" });
    expect(await crear(e.gerente, "x".repeat(61))).toEqual({
      ok: false,
      error: "MOTIVO_TEXTO_INVALIDO",
    });
    expect(await casos.listarMotivos(e.gerente, { lista: "INVENTADA" })).toEqual({
      ok: false,
      error: "LISTA_INVALIDA",
    });
  });

  it("el operador no administra, y una empresa no ve ni toca lo de otra", async () => {
    const a = await escenario();
    const b = await escenario();
    expect((await crear(a.operador, "Uno")).ok).toBe(false);
    expect((await casos.listarMotivos(a.operador, { lista: LISTA })).ok).toBe(false);
    const deA = await creado(a.gerente, "Solo de A");
    expect((await lista(b.gerente)).map((m) => m.texto)).toEqual(["Otro"]);
    expect(
      await casos.activarMotivo(b.gerente, {
        motivoId: deA.id,
        activo: false,
        versionEsperada: 1,
      }),
    ).toEqual({ ok: false, error: "MOTIVO_NO_ENCONTRADO" });
    // El mismo id en otra empresa es otra fila (la clave es empresa + id): no pisa ni revela nada de A.
    expect((await crear(b.gerente, "Otro texto", deA.id)).ok).toBe(true);
    expect((await lista(a.gerente)).find((m) => m.id === deA.id)?.texto).toBe("Solo de A");
  });
});
