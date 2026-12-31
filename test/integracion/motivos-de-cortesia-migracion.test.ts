import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import pg from "pg";
import { describe, expect, inject, it, vi } from "vitest";
import { aplicarMigraciones } from "../../src/adaptadores/postgres/migraciones";
import { crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import { baseConMigraciones, carpetaCon } from "./marcas-apoyo";
import { sembrarMarcaPrincipalDePrueba } from "./marcas-de-prueba";
import { sufijoUnico } from "./unicos";

/**
 * La 0361: la lista de motivos de cortesía para las empresas que ya existen y las nuevas, sin repetir; la reversión frena si una empresa la tocó, se puede repetir y deja la 0290 como estaba.
 */
const base = inject("baseDePruebas");
const MIA = "0361_motivos_de_cortesia.sql";
const REVERSION = new URL(
  "../../migraciones/reversiones/0361_revertir_motivos_de_cortesia.sql",
  import.meta.url,
);
const DE_PARTIDA = [
  "Comida de personal",
  "Compensación",
  "Invitación de la casa",
  "Otro",
  "Promoción",
];
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("0361: motivos de cortesía por empresa", () => {
  it("siembra a la que existe y a la nueva, dos altas iguales a la vez dejan una, y se revierte solo si nadie la tocó", async () => {
    const todas = (await readdir(new URL("../../migraciones/", import.meta.url)))
      .filter((n) => n.endsWith(".sql"))
      .sort();
    const previas = todas.filter((n) => n < MIA);
    const previa = await baseConMigraciones(base!, previas);
    const sana = await carpetaCon([...previas, MIA]);
    const entorno = crearEntornoDePrueba(previa.aparte.base);
    const otro = new pg.Client({ connectionString: previa.aparte.base.dueno });
    await otro.connect();
    try {
      await sembrarMarcaPrincipalDePrueba(previa.aparte.base.dueno);
      const vieja = (await crearEmpresaActiva(entorno)).empresa;
      await aplicarMigraciones(previa.aparte.base.dueno, sana);
      const nueva = (await crearEmpresaActiva(entorno)).empresa;
      const textos = async (empresa: string) =>
        (
          await previa.cliente.query<{ texto: string }>(
            "select texto from motivo where empresa_id = $1 and lista = 'CORTESIA' order by texto collate \"C\"",
            [empresa],
          )
        ).rows.map((f) => f.texto);
      expect(await textos(vieja)).toEqual(DE_PARTIDA);
      expect(await textos(nueva)).toEqual(DE_PARTIDA);

      // Dos personas cargan el mismo motivo a la vez: queda uno.
      const alta = (c: pg.Client) =>
        c.query(
          "insert into motivo (id, empresa_id, lista, tipo, texto, creado_por) values ($1, $2, 'CORTESIA', 'CORTESIA', 'Cumpleaños', $3)",
          [randomUUID(), vieja, randomUUID()],
        );
      const dos = await Promise.allSettled([alta(previa.cliente), alta(otro)]);
      expect(dos.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);

      const revertir = async () => {
        await previa.cliente.query("begin");
        try {
          await previa.cliente.query(await readFile(REVERSION, "utf8"));
          await previa.cliente.query("commit");
        } catch (error) {
          await previa.cliente.query("rollback");
          throw error;
        }
      };
      await expect(revertir()).rejects.toThrow(/cargados o cambiados/);
      expect(await textos(vieja)).toHaveLength(6);
      // Sin lo que cargó una persona (acá se saca a mano, como dueño de la base de prueba), revierte y se puede repetir.
      await previa.cliente.query("alter table motivo disable trigger motivo_sin_borrado");
      await previa.cliente.query("delete from motivo where texto = 'Cumpleaños'");
      await previa.cliente.query("alter table motivo enable trigger motivo_sin_borrado");
      await revertir();
      await revertir();
      expect(await textos(vieja)).toEqual([]);
      const despues = (await crearEmpresaActiva(entorno)).empresa;
      expect(await textos(despues)).toEqual([]);
      expect(
        (await previa.cliente.query("select 1 from migracion where nombre = $1", [MIA])).rowCount,
      ).toBe(0);
    } finally {
      await otro.end();
      await entorno.cerrar();
      await previa.cerrar();
    }
  });

  // En Neon el dueño de la base NO evade RLS: sin soltar la fuerza, la siembra no vería ninguna empresa y no haría nada, sin error.
  it("corrida por un dueño que no evade RLS, siembra igual y deja la fuerza como estaba", async () => {
    const todas = (await readdir(new URL("../../migraciones/", import.meta.url)))
      .filter((n) => n.endsWith(".sql"))
      .sort();
    const previa = await baseConMigraciones(
      base!,
      todas.filter((n) => n < MIA),
    );
    const entorno = crearEntornoDePrueba(previa.aparte.base);
    const sinEvadir = `duenio_${sufijoUnico()}`;
    const c = previa.cliente;
    try {
      await sembrarMarcaPrincipalDePrueba(previa.aparte.base.dueno);
      const empresa = (await crearEmpresaActiva(entorno)).empresa;
      await c.query(`create role ${sinEvadir} nosuperuser nobypassrls`);
      for (const tabla of ["empresa", "motivo", "motivo_tipo", "ticket"]) {
        await c.query(`alter table ${tabla} owner to ${sinEvadir}`);
      }
      await c.query(`alter function motivo_sembrar_otro() owner to ${sinEvadir}`);
      await c.query(`grant usage, create on schema public to ${sinEvadir}`);
      // En Neon todo es del mismo dueño; acá se le da lo que ese dueño tendría.
      await c.query(`grant execute on all functions in schema public to ${sinEvadir}`);
      await c.query("begin");
      await c.query(`set local role ${sinEvadir}`);
      await c.query(await readFile(new URL(`../../migraciones/${MIA}`, import.meta.url), "utf8"));
      await c.query("reset role");
      await c.query("commit");
      expect(
        (
          await c.query("select 1 from motivo where empresa_id = $1 and lista = 'CORTESIA'", [
            empresa,
          ])
        ).rowCount,
      ).toBe(5);
      expect(
        (
          await c.query(
            "select 1 from pg_class where relname in ('empresa', 'motivo', 'motivo_tipo', 'cortesia_de_ticket') and relforcerowsecurity",
          )
        ).rowCount,
      ).toBe(4);
    } finally {
      await entorno.cerrar();
      await previa.cerrar();
      const admin = new pg.Client({ connectionString: base!.admin });
      await admin.connect();
      await admin.query(`drop role if exists ${sinEvadir}`);
      await admin.end();
    }
  });
});
