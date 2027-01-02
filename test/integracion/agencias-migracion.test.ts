import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte } from "./entorno";
import { acepta, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import { crearParte, crearEstadia } from "./reservas-estadia-cliente-apoyo";
import type { Intento, SesionDePrueba } from "./sesiones";

/**
 * Migraciones 0510 a 0512 (agencias, DEC-RES-221): SQL directo con el rol de la aplicación, que es quien dispara los controles. Previene: borrar o reescribir una comisión, ponerle agencia a una
 * habitación dos veces, ver la agencia de otra empresa, una base de comisión inventada y una reversión que descarta datos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });
const AHORA = "2027-01-01T12:00:00Z";

const REVERSIONES = [
  "0512_revertir_liquidaciones_de_agencia",
  "0511_revertir_agencia_en_reservas",
  "0510_revertir_agencias",
] as const;
const reversion = (nombre: string) =>
  readFile(new URL(`../../migraciones/reversiones/${nombre}.sql`, import.meta.url), "utf8");

const restriccion = (r: Intento) => (r.ok ? "ok" : (r.restriccion ?? r.codigo));

describe.skipIf(base === null)("migraciones 0510 a 0512: agencias (SQL directo)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let otra: Mundo;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    otra = await crearMundo(dueno);
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  const altaDeAgencia = async (s: SesionDePrueba, parte: string, id = randomUUID()) => ({
    id,
    r: await s.intentar(
      "insert into agencia (id, empresa_id, parte_id, porcentaje, creada_por, dada_de_alta_en) values ($1, $2, $3, 10, $4, $5)",
      [id, m.empresa, parte, m.persona, AHORA],
    ),
  });
  const poner = (s: SesionDePrueba, agencia: string, estadia: string, porcentaje = 10) =>
    s.intentar(
      `insert into agencia_en_reserva (id, empresa_id, sucursal_id, agencia_id, estadia_id, porcentaje, asignada_por, asignada_en)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [randomUUID(), m.empresa, m.sucursal, agencia, estadia, porcentaje, m.persona, AHORA],
    );
  /** Con una habitación y una agencia puesta, en una transacción de la aplicación que se deshace al terminar. */
  const conAgenciaPuesta = async (
    trabajo: (s: SesionDePrueba, datos: { agencia: string; estadia: string }) => Promise<void>,
  ) => {
    const parte = await crearParte(dueno, m);
    await conAppDe(propia.base, m, async (s) => {
      const estadia = await crearEstadia(s, m);
      const { id: agencia, r } = await altaDeAgencia(s, parte);
      acepta(r);
      acepta(await poner(s, agencia, estadia));
      await trabajo(s, { agencia, estadia });
    });
  };

  it("una parte es agencia una sola vez y una habitación tiene una sola agencia vigente", async () => {
    await conAgenciaPuesta(async (s, { agencia, estadia }) => {
      expect(restriccion(await poner(s, agencia, estadia))).toBe("agencia_en_reserva_estadia_uk");
      expect(restriccion(await poner(s, agencia, estadia, 20))).toBe(
        "agencia_en_reserva_de_la_agencia",
      );
    });
  });

  it("la aplicación no borra ni reescribe, y desde otra empresa no se ve nada", async () => {
    await conAgenciaPuesta(async (s, { agencia }) => {
      for (const sentencia of [
        "delete from agencia_en_reserva",
        "delete from agencia",
        "update agencia_en_reserva set porcentaje = 50",
        "update agencia set parte_id = gen_random_uuid()",
      ]) {
        expect((await s.intentar(sentencia)).ok).toBe(false);
      }
      expect(
        restriccion(
          await s.intentar("update agencia set porcentaje = 11, version = 5 where id = $1", [
            agencia,
          ]),
        ),
      ).toBe("agencia_version");
    });
    await conAppDe(propia.base, otra, async (s) => {
      const r = await s.intentar("select id from agencia");
      expect(r.ok && r.filas).toBe(0);
    });
  });

  it("no se liquida una habitación que no salió ni con una base que no sea la pactada", async () => {
    await conAgenciaPuesta(async (s, { agencia, estadia }) => {
      const liquidacion = randomUUID();
      acepta(
        await s.intentar(
          `insert into liquidacion_de_agencia (id, empresa_id, sucursal_id, agencia_id, importe_calculado, importe, huella, liquidada_por, liquidada_en)
           values ($1, $2, $3, $4, 150, 150, $5, $6, $7)`,
          [liquidacion, m.empresa, m.sucursal, agencia, "a".repeat(64), m.persona, AHORA],
        ),
      );
      const renglon = (valor: number) =>
        s.intentar(
          `insert into renglon_de_liquidacion_de_agencia (empresa_id, sucursal_id, liquidacion_id, asignacion_id, estadia_id, base, porcentaje, comision_calculada)
           select $1, $2, $3, id, $4, $5, 10, $5 / 10.0 from agencia_en_reserva where estadia_id = $4`,
          [m.empresa, m.sucursal, liquidacion, estadia, valor],
        );
      expect(restriccion(await renglon(1500))).toBe("renglon_liq_agencia_estadia_finalizada");
      for (const set of [
        "estado = 'EN_CASA', entrada_registrada_por = $2, entrada_registrada_en = $3",
        "estado = 'FINALIZADA', salida_registrada_por = $2, salida_registrada_en = $3",
      ]) {
        acepta(
          await s.intentar(`update estadia set ${set} where id = $1`, [estadia, m.persona, AHORA]),
        );
      }
      expect(restriccion(await renglon(9000))).toBe("renglon_liq_agencia_base");
      acepta(await renglon(1500));
      // Ya liquidada: no se puede sacar la agencia.
      expect(
        restriccion(
          await s.intentar(
            "update agencia_en_reserva set quitada_por = $2, quitada_en = $3 where estadia_id = $1",
            [estadia, m.persona, AHORA],
          ),
        ),
      ).toBe("agencia_en_reserva_liquidada");
    });
  });

  it("la reversión frena con datos y en desorden avisa qué va primero; sin datos revierte todo", async () => {
    const aparte = await crearBaseAparte(base as never);
    const otroDueno = new pg.Client({ connectionString: aparte.base.dueno });
    await otroDueno.connect();
    const correr = async (nombre: string): Promise<string> => {
      await otroDueno.query("begin");
      try {
        await otroDueno.query(await reversion(nombre));
        await otroDueno.query("commit");
        return "ok";
      } catch (error) {
        await otroDueno.query("rollback");
        return error instanceof Error ? error.message : String(error);
      }
    };
    try {
      const mundo = await crearMundo(otroDueno);
      const parte = await crearParte(otroDueno, mundo);
      await conAppDe(aparte.base, mundo, async (s) => {
        acepta(
          await s.intentar(
            "insert into agencia (id, empresa_id, parte_id, porcentaje, creada_por, dada_de_alta_en) values ($1, $2, $3, 10, $4, $5)",
            [randomUUID(), mundo.empresa, parte, mundo.persona, AHORA],
          ),
        );
        acepta(await s.confirmar());
      });
      expect(await correr("0511_revertir_agencia_en_reservas")).toContain(
        "primero hay que revertir 0512",
      );
      expect(await correr("0512_revertir_liquidaciones_de_agencia")).toBe("ok");
      expect(await correr("0511_revertir_agencia_en_reservas")).toBe("ok");
      expect(await correr("0510_revertir_agencias")).toContain("hay filas en agencia");
    } finally {
      await otroDueno.end();
      await aparte.destruir();
    }
    const vacia = await crearBaseAparte(base as never);
    const limpio = new pg.Client({ connectionString: vacia.base.dueno });
    await limpio.connect();
    try {
      for (const nombre of REVERSIONES) {
        await limpio.query("begin");
        await limpio.query(await reversion(nombre));
        await limpio.query("commit");
      }
      const r = await limpio.query("select to_regclass('public.agencia') as t");
      expect(r.rows[0]).toEqual({ t: null });
    } finally {
      await limpio.end();
      await vacia.destruir();
    }
  });
});
