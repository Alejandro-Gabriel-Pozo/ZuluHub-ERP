import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, describe, expect, inject, it, vi } from "vitest";
import { leerIdentidadDeCarga } from "../../src/adaptadores/postgres/identidad-de-carga";
import {
  crearBaseAparte,
  crearEmpresaActiva,
  crearEmpresaEnAlta,
  crearEntornoDePrueba,
} from "./entorno";
import { crearMembresiaDeBase, crearPersonaDeBase } from "./fixtures-identidad";

/**
 * Lo que la carga de la carta lee de la base del cliente con la cadena del dueño (solo lectura): la única empresa, que opere, y a quién se le firma el contexto (GERENTE, si no ADMINISTRADOR, con el
 * usuario ya vinculado y la membresía vigente).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("identidad de la carga contra una base real", () => {
  const abiertas: Array<() => Promise<void>> = [];
  afterAll(async () => {
    for (const cerrar of abiertas) await cerrar();
  });

  /** Una base propia y vacía para cada caso (las empresas no se pueden borrar: tienen emisores, auditoría…). */
  const nueva = async () => {
    if (base === null) throw new Error("sin base");
    const propia = await crearBaseAparte(base);
    const dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    const entorno = crearEntornoDePrueba(propia.base, 4);
    abiertas.push(async () => {
      await dueno.end();
      await entorno.cerrar();
      await propia.destruir();
    });
    const conUsuario = (persona: string) =>
      dueno.query("update persona set usuario_auth_id = $2 where id = $1", [persona, randomUUID()]);
    return { cadena: propia.base.dueno, dueno, entorno, conUsuario };
  };

  it("sin empresa: SIN_EMPRESA", async () => {
    const { cadena } = await nueva();
    expect(await leerIdentidadDeCarga(cadena)).toEqual({ ok: false, problema: "SIN_EMPRESA" });
  });

  it("una empresa en alta (que todavía no opera): EMPRESA_NO_OPERA", async () => {
    const { cadena, entorno } = await nueva();
    await crearEmpresaEnAlta(entorno);
    expect(await leerIdentidadDeCarga(cadena)).toEqual({ ok: false, problema: "EMPRESA_NO_OPERA" });
  });

  it("más de una empresa: se frena (la carga es de UN cliente)", async () => {
    const { cadena, entorno } = await nueva();
    await crearEmpresaActiva(entorno);
    await crearEmpresaActiva(entorno);
    expect(await leerIdentidadDeCarga(cadena)).toEqual({
      ok: false,
      problema: "MAS_DE_UNA_EMPRESA",
    });
  });

  it("sin nadie que pueda cargar: sin membresía, sin usuario vinculado, inactiva u OPERADOR", async () => {
    const { cadena, dueno, entorno, conUsuario } = await nueva();
    const { empresa } = await crearEmpresaActiva(entorno);
    expect(await leerIdentidadDeCarga(cadena)).toEqual({
      ok: false,
      problema: "SIN_PERSONA_QUE_PUEDA_CARGAR",
    });
    const sinUsuario = await crearPersonaDeBase(dueno);
    await crearMembresiaDeBase(dueno, empresa, sinUsuario.id, "GERENTE");
    const inactiva = await crearPersonaDeBase(dueno);
    await conUsuario(inactiva.id);
    await crearMembresiaDeBase(dueno, empresa, inactiva.id, "ADMINISTRADOR", false);
    const operador = await crearPersonaDeBase(dueno);
    await conUsuario(operador.id);
    await crearMembresiaDeBase(dueno, empresa, operador.id, "OPERADOR");
    expect(await leerIdentidadDeCarga(cadena)).toEqual({
      ok: false,
      problema: "SIN_PERSONA_QUE_PUEDA_CARGAR",
    });
  });

  it("elige al GERENTE con usuario vinculado; si no hay, al ADMINISTRADOR; trae la marca y las sucursales", async () => {
    const { cadena, dueno, entorno, conUsuario } = await nueva();
    const { empresa, tenant } = await crearEmpresaActiva(entorno);
    const admin = await crearPersonaDeBase(dueno);
    await conUsuario(admin.id);
    await crearMembresiaDeBase(dueno, empresa, admin.id, "ADMINISTRADOR");
    const soloAdmin = await leerIdentidadDeCarga(cadena);
    expect(soloAdmin.ok && soloAdmin.identidad.persona).toEqual({
      id: admin.id,
      rol: "ADMINISTRADOR",
    });
    const gerente = await crearPersonaDeBase(dueno);
    await conUsuario(gerente.id);
    await crearMembresiaDeBase(dueno, empresa, gerente.id, "GERENTE");
    const marca = (
      await dueno.query<{ marca_id: string }>("select marca_id from tenant where id = $1", [tenant])
    ).rows[0]?.marca_id;
    const r = await leerIdentidadDeCarga(cadena);
    if (!r.ok) throw new Error(r.problema);
    expect(r.identidad.persona).toEqual({ id: gerente.id, rol: "GERENTE" });
    expect(r.identidad.empresaId).toBe(empresa);
    expect(r.identidad.tenantId).toBe(tenant);
    expect(r.identidad.marcaId).toBe(marca);
    expect(r.identidad.sucursales.map((s) => s.nombre)).toEqual(["Casa central"]);
  });

  it("es de solo lectura: no cambia ninguna fila", async () => {
    const { cadena, dueno, entorno, conUsuario } = await nueva();
    const { empresa } = await crearEmpresaActiva(entorno);
    const g = await crearPersonaDeBase(dueno);
    await conUsuario(g.id);
    await crearMembresiaDeBase(dueno, empresa, g.id, "GERENTE");
    const contar = async () =>
      (
        await dueno.query<{ n: string }>(
          "select (select count(*) from persona) + (select count(*) from membresia) + (select count(*) from empresa) + (select count(*) from auditoria_empresa) as n",
        )
      ).rows[0]?.n;
    const antes = await contar();
    await leerIdentidadDeCarga(cadena);
    expect(await contar()).toBe(antes);
  });

  it("rechaza una cadena de pooler (la carga usa la directa)", async () => {
    await expect(
      leerIdentidadDeCarga("postgres://u:p@ep-x-pooler.sa-east-1.aws.neon.tech/db"),
    ).rejects.toThrow(/pooler/);
  });
});
