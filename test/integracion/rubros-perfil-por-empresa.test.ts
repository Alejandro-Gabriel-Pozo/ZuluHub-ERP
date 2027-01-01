import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import type { Contexto } from "../../src/contexto/contexto";
import type { EmpresaId } from "../../src/primitivas/identificadores/marca";
import {
  LARGO_MAXIMO_DEL_NOMBRE_DE_PERFIL,
  nombreDePerfilDesdeTexto,
} from "../../src/modulos/planes/dominio/nombre-de-perfil";
import {
  comoEmpresa,
  comoPlataforma,
  crearBaseAparte,
  crearEmpresaActiva,
  crearEntornoDePrueba,
} from "./entorno";

/**
 * Perfil por empresa (0450), en la base: la aplicación solo LEE y solo lo de su empresa; escribe la plataforma,
 * sin editar ni borrar; dos asignaciones a la vez no pueden quedar las dos con el mismo número.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("perfil por empresa: la base", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entorno: ReturnType<typeof crearEntornoDePrueba>;
  let a: EmpresaId;
  let b: EmpresaId;

  /** Corre una sentencia en una transacción del contexto dado y devuelve sus filas (o lanza el error de la base). */
  async function correr(contexto: Contexto, consulta: ReturnType<typeof sql>) {
    let filas: unknown[] = [];
    const resultado = await entorno.ejecutar(
      { contexto, aislamiento: "read committed" },
      async ({ db }) => {
        filas = (await consulta.execute(db)).rows;
        return { ok: true as const, valor: null };
      },
    );
    // El adaptador devuelve el error como resultado, sin lanzar: acá se lanza con todo lo que trae.
    if (!resultado.ok) throw new Error(JSON.stringify(resultado.error));
    return filas;
  }
  const publicar = (codigo: string, numero: number) =>
    correr(
      comoPlataforma(),
      sql`insert into perfil_de_rubro (codigo, numero, nombre, vocabulario, modulos, motivo, creado_por)
          values (${codigo}, ${numero}, ${"Perfil " + codigo}, '{"catalogo.seccion.titulo":"Grupos"}', '{ventas}', 'prueba', app_actor_plataforma())`,
    );
  const asignar = (empresa: EmpresaId, numero: number, perfiles: string) =>
    correr(
      comoPlataforma(),
      sql`insert into perfil_de_empresa (empresa_id, numero, perfiles, motivo, asignado_por)
          values (${empresa}, ${numero}, ${perfiles}::text[], 'prueba', app_actor_plataforma())`,
    );
  const codigosQueVe = async (empresa: EmpresaId) =>
    (
      await correr(comoEmpresa(empresa), sql`select codigo from perfil_de_rubro order by codigo`)
    ).map((f) => (f as { codigo: string }).codigo);

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entorno = crearEntornoDePrueba(propia.base);
    a = (await crearEmpresaActiva(entorno)).empresa;
    b = (await crearEmpresaActiva(entorno)).empresa;
    await publicar("barberia", 1);
    await publicar("bar", 1);
    await publicar("spa", 1);
    await asignar(a, 1, "{barberia,bar}");
    await asignar(b, 1, "{spa}");
  });
  afterAll(async () => {
    await entorno.cerrar();
    await propia.destruir();
  });

  it("cada empresa lee solo su asignación y los perfiles que tiene", async () => {
    expect(await codigosQueVe(a)).toEqual(["bar", "barberia"]);
    expect(await codigosQueVe(b)).toEqual(["spa"]);
    const deA = await correr(comoEmpresa(a), sql`select empresa_id from perfil_de_empresa`);
    expect(deA).toEqual([{ empresa_id: a }]);
  });

  it("la aplicación no escribe, y no ve quién lo cargó ni por qué", async () => {
    await expect(
      correr(
        comoEmpresa(a),
        sql`insert into perfil_de_empresa (empresa_id, numero, perfiles, motivo, asignado_por)
            values (${a}, 2, '{spa}', 'x', 'x')`,
      ),
    ).rejects.toThrow(/AccesoDenegado/);
    await expect(
      correr(comoEmpresa(a), sql`select motivo, creado_por from perfil_de_rubro`),
    ).rejects.toThrow(/AccesoDenegado/);
  });

  it("no se edita ni se borra, y el número es el siguiente", async () => {
    await expect(publicar("barberia", 3)).rejects.toThrow(/perfil_de_rubro_numero_invalido/);
    await expect(asignar(a, 1, "{spa}")).rejects.toThrow(/perfil_de_empresa_numero_invalido/);
    await expect(asignar(a, 2, "{no_existe}")).rejects.toThrow(
      /perfil_de_empresa_perfil_inexistente/,
    );
    await expect(publicar("Con Espacios", 1)).rejects.toThrow();
    await expect(
      correr(comoPlataforma(), sql`update perfil_de_rubro set nombre = 'otro'`),
    ).rejects.toThrow();
    await expect(correr(comoPlataforma(), sql`delete from perfil_de_empresa`)).rejects.toThrow();
  });

  it("un código repetido en la lista no entra", async () => {
    await expect(asignar(a, 2, "{spa,spa}")).rejects.toThrow(/perfil_de_empresa_perfiles_ck/);
  });

  it("la base y la primitiva aceptan y rechazan los mismos nombres", async () => {
    const tope = LARGO_MAXIMO_DEL_NOMBRE_DE_PERFIL;
    const muestras = [
      "Barbería",
      "Bar & Café",
      "Spa + Salón-2",
      "Ñandú",
      "a".repeat(tope),
      "a".repeat(tope + 1),
      "",
      " Bar",
      "-Bar",
      "Bar\n",
      "Bar\tCafé",
      "<b>",
      "Café_1",
      "Peluquería ✂",
      "Hôtel",
    ];
    for (const muestra of muestras) {
      const filas = await correr(
        comoPlataforma(),
        sql`select (${muestra} ~ substring(pg_get_constraintdef(oid) from '~ ''(.*)''::text')) as entra
              from pg_constraint where conname = 'perfil_de_rubro_nombre_ck'`,
      );
      expect(filas, JSON.stringify(muestra)).toEqual([
        { entra: nombreDePerfilDesdeTexto(muestra).ok },
      ]);
    }
  });

  it("dos asignaciones a la vez a la misma empresa: queda una sola", async () => {
    const resultados = await Promise.allSettled([
      asignar(b, 2, "{barberia}"),
      asignar(b, 2, "{bar}"),
    ]);
    expect(resultados.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const filas = await correr(
      comoEmpresa(b),
      sql`select numero from perfil_de_empresa order by numero`,
    );
    expect(filas).toEqual([{ numero: 1 }, { numero: 2 }]);
  });
});
