import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import type { TransaccionesDePostgres } from "../../src/adaptadores/postgres/transacciones";
import type { CasosDeUsoDeMarcasYPlanes } from "../../src/plataforma/casos-de-uso/marcas-y-planes";
import { crearBaseAparte } from "./entorno";
import { crearMundoDeMarca } from "./marcas-apoyo";
import {
  auditoriaDeEmpresaDe,
  clave,
  comoAdminAhora,
  crearCasosDeMarcasYPlanes,
  crearEntornoDeMarcasYPlanes,
  exito,
  falla,
  type TxDeMarcasYPlanesDePrueba,
} from "./marcas-y-planes-apoyo";

/**
 * Publicar un perfil de rubro y asignarlo a una empresa contra Postgres real (0450): repetir la clave no
 * duplica ni audita de nuevo, dos administradores a la vez (uno gana y el otro recibe el motivo de
 * negocio), y la asignación de una empresa no toca a otra. Base propia.
 */
const base = inject("baseDePruebas");
const INEXISTENTE = "00000000-0000-4000-8000-00000000dead";

/** El perdedor de una carrera recibe el motivo solo (lo frenó la base) o con el número vigente (lo vio el reintento). */
const codigoDe = (error: unknown) =>
  typeof error === "string" ? error : (error as { codigo: string }).codigo;

describe.skipIf(base === null)("perfiles de rubro: casos de uso contra Postgres", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let entorno: TransaccionesDePostgres<TxDeMarcasYPlanesDePrueba>;
  let casos: CasosDeUsoDeMarcasYPlanes;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    entorno = crearEntornoDeMarcasYPlanes(propia.base);
    casos = crearCasosDeMarcasYPlanes(entorno);
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  const publicar = (
    codigo: string,
    numeroEsperado: number | null,
    cambios: Partial<Parameters<CasosDeUsoDeMarcasYPlanes["publicarPerfilDeRubro"]>[1]> = {},
  ) =>
    casos.publicarPerfilDeRubro(comoAdminAhora(), {
      claveDeIdempotencia: clave(),
      codigo,
      nombre: "Barbería",
      vocabulario: { "catalogo.seccion.titulo": "Grupos" },
      modulos: ["ventas"],
      motivo: "alta",
      numeroEsperado,
      ...cambios,
    });
  const asignar = (
    empresaId: string,
    perfiles: readonly string[],
    numeroEsperado: number | null,
    claveDeIdempotencia = clave(),
  ) =>
    casos.asignarPerfilesDeEmpresa(comoAdminAhora(), {
      claveDeIdempotencia,
      empresaId,
      perfiles,
      motivo: "alta",
      numeroEsperado,
    });
  const asignaciones = async (empresa: string) =>
    (
      await dueno.query<{ numero: number; perfiles: string[] }>(
        "select numero, perfiles from perfil_de_empresa where empresa_id = $1 order by numero",
        [empresa],
      )
    ).rows;
  const versiones = async (codigo: string) =>
    (
      await dueno.query<{ numero: number }>(
        "select numero from perfil_de_rubro where codigo = $1 order by numero",
        [codigo],
      )
    ).rows.map((f) => f.numero);

  it("publica la primera versión y la siguiente; rechaza lo inválido sin escribir", async () => {
    expect(exito(await publicar("uno", null))).toMatchObject({ numero: 1 });
    expect(exito(await publicar("uno", 1))).toMatchObject({ numero: 2 });
    expect(falla(await publicar("uno", 1))).toEqual({
      codigo: "VERSION_DESACTUALIZADA",
      vigente: 2,
    });
    expect(falla(await publicar("uno", 2, { modulos: ["cocheras"] }))).toEqual({
      codigo: "MODULO_DESCONOCIDO",
      modulo: "cocheras",
    });
    expect(falla(await publicar("uno", 2, { nombre: "<b>" }))).toBe("NOMBRE_DE_PERFIL_INVALIDO");
    expect(falla(await publicar("uno", 2, { vocabulario: { "no.existe": "x" } }))).toMatchObject({
      codigo: "CLAVE_DE_TEXTO_DESCONOCIDA",
    });
    expect(await versiones("uno")).toEqual([1, 2]);
  });

  it("repetir la clave de publicación no duplica", async () => {
    const claveDeIdempotencia = clave();
    const primera = await publicar("dos", null, { claveDeIdempotencia });
    const repetida = await publicar("dos", null, { claveDeIdempotencia });
    expect(exito(repetida)).toEqual(exito(primera));
    expect(await versiones("dos")).toEqual([1]);
  });

  it("dos publicaciones a la vez: una gana y la otra recibe VERSION_DESACTUALIZADA", async () => {
    const r = await Promise.all([publicar("tres", null), publicar("tres", null)]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(r.filter((x) => !x.ok).map((x) => codigoDe(falla(x)))).toEqual([
      "VERSION_DESACTUALIZADA",
    ]);
    expect(await versiones("tres")).toEqual([1]);
  });

  it("asigna a una empresa y no toca a la otra; deja la constancia en la empresa", async () => {
    exito(await publicar("cuatro", null));
    const a = (await crearMundoDeMarca(dueno)).empresa;
    const b = (await crearMundoDeMarca(dueno)).empresa;
    expect(exito(await asignar(a, ["cuatro"], null))).toEqual({ numero: 1 });
    expect(await asignaciones(a)).toEqual([{ numero: 1, perfiles: ["cuatro"] }]);
    expect(await asignaciones(b)).toEqual([]);
    const [constancia] = await auditoriaDeEmpresaDe(dueno, a, "PERFILES_ASIGNADOS");
    expect(constancia).toMatchObject({ actor_persona_id: null, despues: { numero: 1 } });
    expect(await auditoriaDeEmpresaDe(dueno, b, "PERFILES_ASIGNADOS")).toEqual([]);
    // Quitar el perfil es otra asignación, con la lista vacía: lo anterior queda.
    expect(exito(await asignar(a, [], 1))).toEqual({ numero: 2 });
    expect(await asignaciones(a)).toHaveLength(2);
  });

  it("repetir la clave de asignación no duplica ni audita de nuevo", async () => {
    exito(await publicar("cinco", null));
    const empresa = (await crearMundoDeMarca(dueno)).empresa;
    const claveDeIdempotencia = clave();
    const primera = await asignar(empresa, ["cinco"], null, claveDeIdempotencia);
    const repetida = await asignar(empresa, ["cinco"], null, claveDeIdempotencia);
    expect(exito(repetida)).toEqual(exito(primera));
    expect(await asignaciones(empresa)).toHaveLength(1);
    expect(await auditoriaDeEmpresaDe(dueno, empresa, "PERFILES_ASIGNADOS")).toHaveLength(1);
  });

  it("dos asignaciones a la vez: una gana y la otra recibe VERSION_DESACTUALIZADA", async () => {
    exito(await publicar("seis", null));
    exito(await publicar("siete", null));
    const empresa = (await crearMundoDeMarca(dueno)).empresa;
    const r = await Promise.all([
      asignar(empresa, ["seis"], null),
      asignar(empresa, ["siete"], null),
    ]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(r.filter((x) => !x.ok).map((x) => codigoDe(falla(x)))).toEqual([
      "VERSION_DESACTUALIZADA",
    ]);
    expect(await asignaciones(empresa)).toHaveLength(1);
  });

  it("publicar dice a cuántas empresas alcanza: cuenta la última asignación de cada una", async () => {
    expect(exito(await publicar("ocho", null))).toMatchObject({ alcanzaAEmpresas: 0 });
    const a = (await crearMundoDeMarca(dueno)).empresa;
    const b = (await crearMundoDeMarca(dueno)).empresa;
    exito(await asignar(a, ["ocho"], null));
    exito(await asignar(b, ["ocho"], null));
    // A `b` se le saca: ya no cuenta.
    exito(await asignar(b, [], 1));
    expect(exito(await publicar("ocho", 1))).toEqual({ numero: 2, alcanzaAEmpresas: 1 });
  });

  it("rechaza una empresa o un perfil que no existen", async () => {
    const empresa = (await crearMundoDeMarca(dueno)).empresa;
    expect(falla(await asignar(INEXISTENTE, [], null))).toBe("EMPRESA_NO_ENCONTRADA");
    expect(falla(await asignar(empresa, ["no_existe"], null))).toBe("PERFIL_NO_ENCONTRADO");
    expect(await asignaciones(empresa)).toEqual([]);
  });
});
