import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { aplicarMigraciones } from "../../src/adaptadores/postgres/migraciones";
import { crearBaseAparte } from "./entorno";
import { acepta, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { revertirLosRecursosDeAgenda, aplicarLosRecursosDeAgenda } from "./turnos-apoyo";
import { revertirPosteriores } from "./reaplicar-migraciones";
import { aplicarLosRenglones, revertirLosRenglones } from "./reservas-renglones-apoyo";
import { esperarBloqueo, type Intento, type SesionDePrueba } from "./sesiones";
import { nombreUnico } from "./unicos";

/**
 * Migración 0172 (Reservas): bloqueos de habitación y ocupación de agenda. SQL directo con el rol de la aplicación sobre una base propia; cada caso corre en una transacción que se deshace
 * (`conAppDe`) y fuerza los disparadores diferidos con `SET CONSTRAINTS ALL IMMEDIATE`. Previene: dos cosas en la misma habitación la misma noche (también pedidas a la vez), un bloqueo con
 * noches mal formadas o de otra empresa o sucursal, reescribir un bloqueo ya cargado, levantarlo dos veces, una ocupación que no coincide con las noches del bloqueo, borrar el rastro y una
 * reversión que descarta datos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const AHORA = "2026-12-11T12:00:00Z";
const ALTA = "2026-12-01";

describe.skipIf(base === null)(
  "migración 0172: bloqueos y ocupación de agenda (SQL directo)",
  () => {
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

    const b = () => propia.base;
    const diferidos = (s: SesionDePrueba) => s.intentar("set constraints all immediate");
    const idDe = (r: Intento): string => {
      acepta(r);
      return r.ok ? String(r.rows[0]?.["id"]) : "";
    };

    /** Una habitación completa (tipo con capacidad, habitación y su tipo desde el alta) dentro de la sesión. */
    const habitacion = async (s: SesionDePrueba, mundo: Mundo = m): Promise<string> => {
      const tipo = randomUUID();
      acepta(
        await s.intentar(
          `insert into categoria_de_recurso (id, empresa_id, sucursal_id, nombre, encuadre, creada_en, creada_por)
         values ($1, $2, $3, $4, 'HOSPEDAJE', $5, $6)`,
          [tipo, mundo.empresa, mundo.sucursal, nombreUnico("Tipo"), AHORA, mundo.persona],
        ),
      );
      acepta(
        await s.intentar(
          `insert into capacidad_de_categoria (id, empresa_id, categoria_id, vigente_desde, maximo_adultos, maximo_menores, plazas, plazas_en_cama_compartida,
           maximo_camas_extra, maximo_cunas, cargada_en, cargada_por) values ($1, $2, $3, $4, 2, 0, 2, 0, 0, 0, $5, $6)`,
          [randomUUID(), mundo.empresa, tipo, ALTA, AHORA, mundo.persona],
        ),
      );
      const id = idDe(
        await s.intentar(
          `insert into recurso (id, empresa_id, sucursal_id, nombre, activo_desde, creado_por, dado_de_alta_en)
         values ($1, $2, $3, $4, $5, $6, $7) returning id`,
          [
            randomUUID(),
            mundo.empresa,
            mundo.sucursal,
            nombreUnico("Hab"),
            ALTA,
            mundo.persona,
            AHORA,
          ],
        ),
      );
      acepta(
        await s.intentar(
          `insert into categoria_del_recurso (id, empresa_id, sucursal_id, recurso_id, categoria_id, vigente_desde, asignada_en, asignada_por)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [randomUUID(), mundo.empresa, mundo.sucursal, id, tipo, ALTA, AHORA, mundo.persona],
        ),
      );
      return id;
    };

    const bloquear = (
      s: SesionDePrueba,
      recurso: string,
      d: Partial<{
        id: string;
        desde: string;
        hasta: string;
        motivo: string;
        mundo: Mundo;
        por: string;
      }> = {},
    ): Promise<Intento> => {
      const mundo = d.mundo ?? m;
      return s.intentar(
        `insert into bloqueo (id, empresa_id, sucursal_id, recurso_id, desde, hasta, motivo, creado_por, dado_de_alta_en)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
        [
          d.id ?? randomUUID(),
          mundo.empresa,
          mundo.sucursal,
          recurso,
          d.desde ?? "2026-12-20",
          d.hasta ?? "2026-12-23",
          d.motivo ?? "Pintura",
          d.por ?? mundo.persona,
          AHORA,
        ],
      );
    };
    const ocupar = (
      s: SesionDePrueba,
      bloqueo: string,
      recurso: string,
      desde: string,
      hasta: string,
      mundo: Mundo = m,
    ): Promise<Intento> =>
      s.intentar(
        `insert into ocupacion_de_agenda (id, empresa_id, sucursal_id, recurso_id, noches, bloqueo_id, creada_en)
       values ($1, $2, $3, $4, daterange($5::date, $6::date, '[)'), $7, $8)`,
        [randomUUID(), mundo.empresa, mundo.sucursal, recurso, desde, hasta, bloqueo, AHORA],
      );
    /** Un bloqueo con su ocupación completa. */
    const bloqueoCompleto = async (
      s: SesionDePrueba,
      recurso: string,
      desde = "2026-12-20",
      hasta = "2026-12-23",
    ): Promise<string> => {
      const id = idDe(await bloquear(s, recurso, { desde, hasta }));
      acepta(await ocupar(s, id, recurso, desde, hasta));
      return id;
    };

    it("B1 y B2: un bloqueo con su ocupación pasa los diferidos; la noche del día «hasta» queda libre", async () => {
      await conAppDe(b(), m, async (s) => {
        const hab = await habitacion(s);
        const bloqueo = await bloqueoCompleto(s, hab);
        acepta(await diferidos(s));
        acepta(await s.intentar("set constraints all deferred"));
        const lectura = await s.intentar(
          "select noches::text as noches, vigente from ocupacion_de_agenda where bloqueo_id = $1",
          [bloqueo],
        );
        expect(lectura.ok && lectura.rows[0]).toEqual({
          noches: "[2026-12-20,2026-12-23)",
          vigente: true,
        });
        // La noche del 23 (el «hasta») es libre: otro bloqueo que empieza ese día entra.
        const otro = idDe(await bloquear(s, hab, { desde: "2026-12-23", hasta: "2026-12-25" }));
        acepta(await ocupar(s, otro, hab, "2026-12-23", "2026-12-25"));
        acepta(await diferidos(s));
      });
    });

    it("B1: dos ocupaciones vigentes de la misma habitación no se superponen; liberada una, las mismas noches se pueden volver a ocupar", async () => {
      await conAppDe(b(), m, async (s) => {
        const hab = await habitacion(s);
        await bloqueoCompleto(s, hab, "2026-12-20", "2026-12-23");
        const otro = idDe(await bloquear(s, hab, { desde: "2026-12-22", hasta: "2026-12-25" }));
        const r = await ocupar(s, otro, hab, "2026-12-22", "2026-12-25");
        expect(!r.ok && r.restriccion).toBe("ocupacion_de_agenda_sin_superposicion");
      });
      await conAppDe(b(), m, async (s) => {
        const hab = await habitacion(s);
        const bloqueo = await bloqueoCompleto(s, hab, "2026-12-20", "2026-12-23");
        acepta(
          await s.intentar(
            `update ocupacion_de_agenda set vigente = false, liberada_en = $2, motivo_de_liberacion = 'BLOQUEO_LEVANTADO' where bloqueo_id = $1`,
            [bloqueo, AHORA],
          ),
        );
        const otro = idDe(await bloquear(s, hab, { desde: "2026-12-20", hasta: "2026-12-23" }));
        acepta(await ocupar(s, otro, hab, "2026-12-20", "2026-12-23"));
      });
    });

    it("B2 y B4: las noches y el motivo se validan; la ocupación es de la habitación y de las noches del bloqueo", async () => {
      await conAppDe(b(), m, async (s) => {
        const hab = await habitacion(s);
        for (const [desde, hasta, restriccion] of [
          ["2026-12-20", "2026-12-20", "bloqueo_fechas_ck"],
          ["2026-12-23", "2026-12-20", "bloqueo_fechas_ck"],
          ["2026-12-20", "2028-01-01", "bloqueo_fechas_ck"],
          ["1999-12-31", "2000-01-02", "bloqueo_fechas_ck"],
        ] as const) {
          await s.intentar("savepoint a");
          const r = await bloquear(s, hab, { desde, hasta });
          expect(!r.ok && r.restriccion, `${desde} ${hasta}`).toBe(restriccion);
          await s.intentar("rollback to savepoint a");
        }
        for (const motivo of [
          "",
          " Pintura",
          "Pintura ",
          "a".repeat(201),
          "<b>x</b>",
          "Con\nsalto",
        ]) {
          await s.intentar("savepoint a");
          const r = await bloquear(s, hab, { motivo });
          expect(!r.ok && r.restriccion, JSON.stringify(motivo)).toBe("bloqueo_motivo_ck");
          await s.intentar("rollback to savepoint a");
        }
        acepta(await bloquear(s, hab, { motivo: "a".repeat(200) }));
        const bloqueo = idDe(await bloquear(s, hab, { desde: "2026-12-26", hasta: "2026-12-28" }));
        await s.intentar("savepoint a");
        const fuera = await ocupar(s, bloqueo, hab, "2026-12-26", "2026-12-29");
        expect(!fuera.ok && fuera.restriccion).toBe("ocupacion_del_bloqueo");
        await s.intentar("rollback to savepoint a");
        const otraHab = await habitacion(s);
        const ajena = await ocupar(s, bloqueo, otraHab, "2026-12-26", "2026-12-28");
        expect(!ajena.ok && ajena.restriccion).toBe("ocupacion_del_bloqueo");
        await s.intentar("rollback to savepoint a").catch(() => undefined);
      });
      await conAppDe(b(), m, async (s) => {
        const hab = await habitacion(s);
        const bloqueo = idDe(await bloquear(s, hab));
        for (const rango of [
          "empty",
          "[2026-12-20,)",
          "(,2026-12-23)",
          "[1999-01-01,1999-01-05)",
        ]) {
          await s.intentar("savepoint a");
          const r = await s.intentar(
            `insert into ocupacion_de_agenda (id, empresa_id, sucursal_id, recurso_id, noches, bloqueo_id, creada_en)
           values ($1, $2, $3, $4, $5::daterange, $6, $7)`,
            [randomUUID(), m.empresa, m.sucursal, hab, rango, bloqueo, AHORA],
          );
          // El disparador de alta (BEFORE) corre antes que el CHECK: cualquiera de los dos frena un rango mal formado.
          expect(
            !r.ok && ["ocupacion_del_bloqueo", "ocupacion_noches_ck"].includes(r.restriccion ?? ""),
            rango,
          ).toBe(true);
          await s.intentar("rollback to savepoint a");
        }
      });
    });

    it("B6: las noches ocupadas de un bloqueo son sus noches efectivas; sin ocupación o con otras no se confirma", async () => {
      await conAppDe(b(), m, async (s) => {
        const hab = await habitacion(s);
        acepta(await bloquear(s, hab));
        const r = await diferidos(s);
        expect(!r.ok && r.restriccion).toBe("bloqueo_con_ocupacion");
      });
      await conAppDe(b(), m, async (s) => {
        const hab = await habitacion(s);
        const bloqueo = idDe(await bloquear(s, hab, { desde: "2026-12-20", hasta: "2026-12-23" }));
        acepta(await ocupar(s, bloqueo, hab, "2026-12-20", "2026-12-22"));
        const r = await diferidos(s);
        expect(!r.ok && r.restriccion).toBe("bloqueo_con_ocupacion");
      });
    });

    it("B6: tocar solo la ocupación (liberarla o sumar otra) sin tocar el bloqueo tampoco se confirma: la habitación no queda libre con el bloqueo vigente", async () => {
      await conAppDe(b(), m, async (s) => {
        const hab = await habitacion(s);
        const bloqueo = await bloqueoCompleto(s, hab);
        acepta(await diferidos(s));
        acepta(await s.intentar("set constraints all deferred"));
        acepta(
          await s.intentar(
            "update ocupacion_de_agenda set vigente = false, liberada_en = $2, motivo_de_liberacion = 'BLOQUEO_LEVANTADO' where bloqueo_id = $1",
            [bloqueo, AHORA],
          ),
        );
        const r = await diferidos(s);
        expect(!r.ok && r.restriccion).toBe("ocupacion_con_bloqueo");
      });
      await conAppDe(b(), m, async (s) => {
        const hab = await habitacion(s);
        const bloqueo = await bloqueoCompleto(s, hab, "2026-12-20", "2026-12-23");
        acepta(await diferidos(s));
        acepta(await s.intentar("set constraints all deferred"));
        // Una ocupación de más dentro del bloqueo, ya cubierto por la vigente: la exclusión la frena en el acto, así que se libera la vigente y se la reemplaza por una más corta.
        acepta(
          await s.intentar(
            "update ocupacion_de_agenda set vigente = false, liberada_en = $2, motivo_de_liberacion = 'BLOQUEO_LEVANTADO' where bloqueo_id = $1",
            [bloqueo, AHORA],
          ),
        );
        acepta(await ocupar(s, bloqueo, hab, "2026-12-20", "2026-12-22"));
        const r = await diferidos(s);
        expect(!r.ok && r.restriccion).toBe("ocupacion_con_bloqueo");
      });
    });

    it("B3: la ocupación nace vigente y pasa UNA sola vez a liberada, con motivo de la lista; nada más cambia", async () => {
      await conAppDe(b(), m, async (s) => {
        const hab = await habitacion(s);
        const bloqueo = await bloqueoCompleto(s, hab);
        await s.intentar("savepoint a");
        const nace = await s.intentar(
          `insert into ocupacion_de_agenda (id, empresa_id, sucursal_id, recurso_id, noches, bloqueo_id, creada_en, vigente, liberada_en, motivo_de_liberacion)
         values ($1, $2, $3, $4, daterange('2026-12-30','2026-12-31'), $5, $6, false, $6, 'BLOQUEO_LEVANTADO')`,
          [randomUUID(), m.empresa, m.sucursal, hab, bloqueo, AHORA],
        );
        expect(nace.ok).toBe(false);
        await s.intentar("rollback to savepoint a");
        await s.intentar("savepoint a");
        const cambiaNoches = await s.intentar(
          "update ocupacion_de_agenda set noches = daterange('2026-12-21','2026-12-23') where bloqueo_id = $1",
          [bloqueo],
        );
        expect(cambiaNoches.ok).toBe(false);
        await s.intentar("rollback to savepoint a");
        await s.intentar("savepoint a");
        const motivoFuera = await s.intentar(
          "update ocupacion_de_agenda set vigente = false, liberada_en = $2, motivo_de_liberacion = 'OTRO' where bloqueo_id = $1",
          [bloqueo, AHORA],
        );
        expect(!motivoFuera.ok && motivoFuera.restriccion).toBe("ocupacion_liberacion_ck");
        await s.intentar("rollback to savepoint a");
        acepta(
          await s.intentar(
            "update ocupacion_de_agenda set vigente = false, liberada_en = $2, motivo_de_liberacion = 'BLOQUEO_LEVANTADO' where bloqueo_id = $1",
            [bloqueo, AHORA],
          ),
        );
        const otraVez = await s.intentar(
          "update ocupacion_de_agenda set liberada_en = $2 where bloqueo_id = $1",
          [bloqueo, AHORA],
        );
        expect(!otraVez.ok && otraVez.restriccion).toBe("ocupacion_una_sola_liberacion");
      });
    });

    it("B5: levantar fija desde cuándo, una sola vez y a nombre de la persona del contexto; el resto del bloqueo no cambia", async () => {
      await conAppDe(b(), m, async (s) => {
        const hab = await habitacion(s);
        const bloqueo = await bloqueoCompleto(s, hab, "2026-12-08", "2026-12-14");
        // Los privilegios por columna ya impiden que la aplicación cambie otra cosa que el levantamiento (el disparador cubre al dueño: ver «nadie borra»).
        for (const sql of [
          "update bloqueo set motivo = 'Otro' where id = $1",
          "update bloqueo set hasta = '2026-12-30' where id = $1",
          "update ocupacion_de_agenda set noches = daterange('2026-12-09','2026-12-14') where bloqueo_id = $1",
        ]) {
          await s.intentar("savepoint a");
          expect((await s.intentar(sql, [bloqueo])).ok, sql).toBe(false);
          await s.intentar("rollback to savepoint a");
        }
        for (const [sql, restriccion, quien] of [
          [
            "update bloqueo set levantado_desde = '2026-12-14', levantado_por = $2, levantado_en = $3 where id = $1",
            "bloqueo_levantado_ck",
            m.persona,
          ],
          [
            "update bloqueo set levantado_desde = '2026-12-10', levantado_por = $2, levantado_en = $3 where id = $1",
            "bloqueo_persona_del_contexto",
            otra.persona,
          ],
        ] as const) {
          await s.intentar("savepoint a");
          const r = await s.intentar(sql, [bloqueo, quien, AHORA]);
          expect(!r.ok && r.restriccion, sql).toBe(restriccion);
          await s.intentar("rollback to savepoint a");
        }
        // Levantar desde el 10: libera la ocupación entera y deja las noches ya pasadas (8 y 9) como ocupación nueva.
        acepta(
          await s.intentar(
            "update bloqueo set levantado_desde = '2026-12-10', levantado_por = $2, levantado_en = $3 where id = $1",
            [bloqueo, m.persona, AHORA],
          ),
        );
        acepta(
          await s.intentar(
            "update ocupacion_de_agenda set vigente = false, liberada_en = $2, motivo_de_liberacion = 'BLOQUEO_LEVANTADO' where bloqueo_id = $1",
            [bloqueo, AHORA],
          ),
        );
        acepta(await ocupar(s, bloqueo, hab, "2026-12-08", "2026-12-10"));
        acepta(await diferidos(s));
        const otraVez = await s.intentar(
          "update bloqueo set levantado_desde = '2026-12-11', levantado_por = $2, levantado_en = $3 where id = $1",
          [bloqueo, m.persona, AHORA],
        );
        expect(!otraVez.ok && otraVez.restriccion).toBe("bloqueo_ya_levantado");
      });
    });

    it("un bloqueo nace sin levantar y a nombre de la persona del contexto", async () => {
      await conAppDe(b(), m, async (s) => {
        const hab = await habitacion(s);
        const r = await bloquear(s, hab, { por: otra.persona });
        expect(!r.ok && r.restriccion).toBe("bloqueo_persona_del_contexto");
      });
      await conAppDe(b(), m, async (s) => {
        const hab = await habitacion(s);
        const r = await s.intentar(
          `insert into bloqueo (id, empresa_id, sucursal_id, recurso_id, desde, hasta, motivo, creado_por, dado_de_alta_en, levantado_desde, levantado_por, levantado_en)
         values ($1, $2, $3, $4, '2026-12-20', '2026-12-23', 'x', $5, $6, '2026-12-21', $5, $6)`,
          [randomUUID(), m.empresa, m.sucursal, hab, m.persona, AHORA],
        );
        expect(r.ok).toBe(false);
      });
    });

    it("nadie borra ni vacía: ni la aplicación ni el dueño de la base", async () => {
      let bloqueo = "";
      await conAppDe(b(), m, async (s) => {
        const hab = await habitacion(s);
        bloqueo = await bloqueoCompleto(s, hab);
        expect((await s.confirmar()).ok).toBe(true);
      });
      await conAppDe(b(), m, async (s) => {
        for (const tabla of ["bloqueo", "ocupacion_de_agenda"]) {
          await s.intentar("savepoint a");
          expect((await s.intentar(`delete from ${tabla}`)).ok, tabla).toBe(false);
          await s.intentar("rollback to savepoint a");
        }
      });
      const error = (p: Promise<unknown>) =>
        p.then(
          () => null,
          (e: unknown) => e as { constraint?: string; code?: string },
        );
      for (const sql of [
        "delete from bloqueo where id = $1",
        "delete from ocupacion_de_agenda where bloqueo_id = $1",
      ]) {
        await dueno.query("begin");
        expect((await error(dueno.query(sql, [bloqueo])))?.code, sql).toBeDefined();
        await dueno.query("rollback");
      }
      for (const tabla of ["bloqueo", "ocupacion_de_agenda"]) {
        await dueno.query("begin");
        expect((await error(dueno.query(`truncate ${tabla}`)))?.code, tabla).toBeDefined();
        await dueno.query("rollback");
      }
      for (const [sql, restriccion] of [
        ["update bloqueo set motivo = 'Otro' where id = $1", "bloqueo_inmutable"],
        ["update bloqueo set hasta = hasta + 1 where id = $1", "bloqueo_inmutable"],
        [
          "update ocupacion_de_agenda set noches = daterange('2026-12-21','2026-12-23') where bloqueo_id = $1",
          "ocupacion_inmutable",
        ],
      ] as const) {
        await dueno.query("begin");
        expect((await error(dueno.query(sql, [bloqueo])))?.constraint, sql).toBe(restriccion);
        await dueno.query("rollback");
      }
    });

    it("aislamiento: otra empresa no ve los bloqueos ni las ocupaciones, no escribe ni cambia los de esta", async () => {
      let hab = "";
      let bloqueo = "";
      await conAppDe(b(), m, async (s) => {
        hab = await habitacion(s);
        bloqueo = await bloqueoCompleto(s, hab);
        expect((await s.confirmar()).ok).toBe(true);
      });
      await conAppDe(b(), otra, async (s) => {
        for (const [tabla, columna] of [
          ["bloqueo", "id"],
          ["ocupacion_de_agenda", "bloqueo_id"],
        ] as const) {
          const ve = await s.intentar(
            `select count(*)::int as n from ${tabla} where ${columna} = $1`,
            [bloqueo],
          );
          expect(ve.ok && ve.rows[0]?.["n"], tabla).toBe(0);
        }
        const escribe = await bloquear(s, hab, { mundo: m, por: otra.persona });
        expect(escribe.ok).toBe(false);
        const levanta = await s.intentar(
          "update bloqueo set levantado_desde = '2026-12-21', levantado_por = $2, levantado_en = $3 where id = $1",
          [bloqueo, otra.persona, AHORA],
        );
        expect(levanta.ok && levanta.filas).toBe(0);
      });
      // La habitación de esta empresa no se puede bloquear con la empresa de la otra (clave foránea compuesta).
      await conAppDe(b(), otra, async (s) => {
        const r = await s.intentar(
          `insert into bloqueo (id, empresa_id, sucursal_id, recurso_id, desde, hasta, motivo, creado_por, dado_de_alta_en)
         values ($1, $2, $3, $4, '2026-12-20', '2026-12-23', 'x', $5, $6)`,
          [randomUUID(), otra.empresa, otra.sucursal, hab, otra.persona, AHORA],
        );
        expect(!r.ok && r.restriccion).toBe("bloqueo_recurso_fkey");
      });
    });

    it("concurrencia: dos bloqueos a la vez sobre las mismas noches, entra uno solo (la segunda espera y recibe la exclusión)", async () => {
      let hab = "";
      await conAppDe(b(), m, async (s) => {
        hab = await habitacion(s);
        expect((await s.confirmar()).ok).toBe(true);
      });
      await conAppDe(b(), m, async (s1) => {
        await conAppDe(b(), m, async (s2) => {
          await bloqueoCompleto(s1, hab, "2026-12-20", "2026-12-23");
          const otro = idDe(await bloquear(s2, hab, { desde: "2026-12-22", hasta: "2026-12-25" }));
          const segunda = ocupar(s2, otro, hab, "2026-12-22", "2026-12-25");
          expect(await esperarBloqueo(dueno, s2.pid)).toBe(true);
          expect((await s1.confirmar()).ok).toBe(true);
          const r = await segunda;
          expect(!r.ok && r.restriccion).toBe("ocupacion_de_agenda_sin_superposicion");
        });
      });
    });

    describe("reversión", () => {
      const REVERSION = "reversiones/0172_revertir_bloqueos_de_habitacion.sql";
      const MIGRACION = "0172_bloqueos_de_habitacion.sql";
      const TABLAS = ["bloqueo", "ocupacion_de_agenda"];
      const FUNCIONES = [
        "bloqueo_validar_alta",
        "bloqueo_validar_cambio",
        "ocupacion_validar_alta",
        "ocupacion_validar_cambio",
        "bloqueo_verificar_ocupacion",
      ];
      const foto = async (c: pg.Client): Promise<string> => {
        const tablas = await c.query(
          "select table_name from information_schema.tables where table_schema = 'public' and table_name = any($1) order by 1",
          [TABLAS],
        );
        const funciones = await c.query(
          "select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = any($1) order by 1",
          [FUNCIONES],
        );
        return JSON.stringify([tablas.rows, funciones.rows]);
      };

      it("sin datos revierte (sin tablas ni funciones) y la migración se puede volver a aplicar con el mismo resultado", async () => {
        const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
        const c = new pg.Client({ connectionString: aparte.base.dueno });
        await c.connect();
        try {
          const con = await foto(c);
          const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
          const migracion = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
          // Las estadías (0173) y los armados (0175) cuelgan de los bloqueos: se revierten antes y se vuelven a aplicar al final.
          const posteriores = ["0176_reserva_cabecera", "0175_armados_y_camas", "0173_estadias"];
          const reversionesPosteriores = [
            "reversiones/0176_revertir_reserva_cabecera.sql",
            "reversiones/0175_revertir_armados_y_camas.sql",
            "reversiones/0173_revertir_estadias.sql",
          ];
          const deLasMarcas = (archivo: string) =>
            readFile(join(CARPETA_DE_MIGRACIONES, archivo), "utf8");
          // Las marcas de bloqueo (0314) cuelgan de los bloqueos y de las estadías: se revierten primero y se vuelven a aplicar al final.
          await c.query(await revertirLosRecursosDeAgenda());
          await c.query(await deLasMarcas("reversiones/0315_revertir_deshacer_de_estadia.sql"));
          await c.query(await deLasMarcas("reversiones/0314_revertir_bloqueo_con_reservas.sql"));
          await c.query(await revertirLosRenglones());
          for (const r of reversionesPosteriores) {
            await c.query(await readFile(join(CARPETA_DE_MIGRACIONES, r), "utf8"));
          }
          await c.query(reversion);
          expect(await foto(c)).toBe("[[],[]]");
          expect(
            (await c.query("select 1 from public.migracion where nombre = $1", [MIGRACION]))
              .rowCount,
          ).toBe(0);
          await c.query(reversion).then(
            () => expect.unreachable("revertir sin las tablas tiene que avisar"),
            (error: unknown) => expect((error as { code?: string }).code).toBe("55000"),
          );
          await c.query(migracion);
          expect(await foto(c)).toBe(con);
          for (const n of [...posteriores].reverse()) {
            await c.query(await readFile(join(CARPETA_DE_MIGRACIONES, `${n}.sql`), "utf8"));
          }
          await c.query(await aplicarLosRenglones());
          await c.query(await deLasMarcas("0314_bloqueo_con_reservas.sql"));
          await c.query(await deLasMarcas("0315_deshacer_de_estadia.sql"));
          await c.query(await aplicarLosRecursosDeAgenda());
        } finally {
          await c.end();
          await aparte.destruir();
        }
      });

      it("con un bloqueo FRENA (55000) y no cambia nada", async () => {
        const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
        const c = new pg.Client({ connectionString: aparte.base.dueno });
        await c.connect();
        try {
          const mundo = await crearMundo(c);
          await conAppDe(aparte.base, mundo, async (s) => {
            const tipo = randomUUID();
            const hab = randomUUID();
            acepta(
              await s.intentar(
                `insert into categoria_de_recurso (id, empresa_id, sucursal_id, nombre, encuadre, creada_en, creada_por) values ($1, $2, $3, 'Doble', 'HOSPEDAJE', $4, $5)`,
                [tipo, mundo.empresa, mundo.sucursal, AHORA, mundo.persona],
              ),
            );
            acepta(
              await s.intentar(
                `insert into capacidad_de_categoria (id, empresa_id, categoria_id, vigente_desde, maximo_adultos, maximo_menores, plazas, plazas_en_cama_compartida,
               maximo_camas_extra, maximo_cunas, cargada_en, cargada_por) values ($1, $2, $3, $4, 2, 0, 2, 0, 0, 0, $5, $6)`,
                [randomUUID(), mundo.empresa, tipo, ALTA, AHORA, mundo.persona],
              ),
            );
            acepta(
              await s.intentar(
                `insert into recurso (id, empresa_id, sucursal_id, nombre, activo_desde, creado_por, dado_de_alta_en) values ($1, $2, $3, '101', $4, $5, $6)`,
                [hab, mundo.empresa, mundo.sucursal, ALTA, mundo.persona, AHORA],
              ),
            );
            acepta(
              await s.intentar(
                `insert into categoria_del_recurso (id, empresa_id, sucursal_id, recurso_id, categoria_id, vigente_desde, asignada_en, asignada_por)
               values ($1, $2, $3, $4, $5, $6, $7, $8)`,
                [
                  randomUUID(),
                  mundo.empresa,
                  mundo.sucursal,
                  hab,
                  tipo,
                  ALTA,
                  AHORA,
                  mundo.persona,
                ],
              ),
            );
            const bloqueo = randomUUID();
            acepta(
              await s.intentar(
                `insert into bloqueo (id, empresa_id, sucursal_id, recurso_id, desde, hasta, motivo, creado_por, dado_de_alta_en)
               values ($1, $2, $3, $4, '2026-12-20', '2026-12-23', 'Pintura', $5, $6)`,
                [bloqueo, mundo.empresa, mundo.sucursal, hab, mundo.persona, AHORA],
              ),
            );
            acepta(
              await s.intentar(
                `insert into ocupacion_de_agenda (id, empresa_id, sucursal_id, recurso_id, noches, bloqueo_id, creada_en)
               values ($1, $2, $3, $4, daterange('2026-12-20','2026-12-23'), $5, $6)`,
                [randomUUID(), mundo.empresa, mundo.sucursal, hab, bloqueo, AHORA],
              ),
            );
            expect((await s.confirmar()).ok).toBe(true);
          });
          const antes = await foto(c);
          const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
          const fallo = await c.query(reversion).then(
            () => null,
            (error: unknown) => error as { code?: string; message?: string },
          );
          expect(fallo?.code).toBe("55000");
          expect(fallo?.message).toContain("no se revierte sin decisión del dueño");
          expect(await foto(c)).toBe(antes);
        } finally {
          await c.end();
          await aparte.destruir();
        }
      });
    });
  },
);

const NOMBRE_0367 = "0367_bloqueo_con_hora_y_sin_fin.sql";
/** Todo lo de `bloqueo` que 0367 toca: columnas, restricciones, índices, la función que vigila los cambios y los privilegios. */
const ESQUEMA_DEL_BLOQUEO = `
  select 'columna ' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull || ' ' || coalesce(a.attacl::text, '') as linea
    from pg_attribute a where a.attrelid = 'public.bloqueo'::regclass and a.attnum > 0 and not a.attisdropped
  union all select 'restriccion ' || conname || ' ' || pg_get_constraintdef(oid) || ' ' || convalidated from pg_constraint where conrelid = 'public.bloqueo'::regclass
  union all select 'indice ' || indexdef from pg_indexes where schemaname = 'public' and tablename = 'bloqueo'
  union all select 'funcion ' || pg_get_functiondef(oid) || ' ' || coalesce(proacl::text, '') from pg_proc where proname = 'bloqueo_validar_cambio'
  union all select 'tabla ' || coalesce(relacl::text, '') from pg_class where oid = 'public.bloqueo'::regclass
  order by 1`;

describe.skipIf(base === null)("migración 0367: bloqueo con hora y sin fin", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;

  beforeAll(async () => {
    propia = await crearBaseAparte(base as NonNullable<typeof base>);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  const esquema = async () =>
    (await dueno.query<{ linea: string }>(ESQUEMA_DEL_BLOQUEO)).rows.map((f) => f.linea);
  const archivo = (ruta: string) => readFile(join(CARPETA_DE_MIGRACIONES, ruta), "utf8");
  /** Un bloqueo cargado salteando disparadores y claves foráneas: acá interesan las columnas, no cómo se cargó. */
  const cargar = async (hora: string | null): Promise<string> => {
    const id = randomUUID();
    await dueno.query("set session_replication_role = replica");
    await dueno.query(
      `insert into bloqueo (id, empresa_id, sucursal_id, recurso_id, desde, hasta, motivo, creado_por, dado_de_alta_en${hora === null ? "" : ", hora_desde, hora_hasta"})
       values ($1, $2, $3, $4, '2027-01-10', '2027-01-12', 'Pintura', $5, now()${hora === null ? "" : ", '10:00', $6"})`,
      [id, m.empresa, m.sucursal, randomUUID(), m.persona, ...(hora === null ? [] : [hora])],
    );
    await dueno.query("reset session_replication_role");
    return id;
  };

  it("frena la reversión con un bloqueo con hora; sin él, deja el esquema como antes, sin tocar los que había, y se vuelve a aplicar igual", async () => {
    const porNoches = await cargar(null);
    const filas = async () =>
      (
        await dueno.query<Record<string, unknown>>(
          "select id, desde::text, hasta::text, motivo, version from bloqueo where id = $1",
          [porNoches],
        )
      ).rows;
    const antes = await filas();
    const conTodas = await esquema();
    // El migrador no aplica un número menor que el último aplicado: las posteriores a 0367 se revierten antes y vuelven a aplicarse juntas.
    const posteriores = await revertirPosteriores(dueno, CARPETA_DE_MIGRACIONES, NOMBRE_0367);
    const conLaMigracion = await esquema();
    const reversion = await archivo("reversiones/0367_revertir_bloqueo_con_hora_y_sin_fin.sql");

    const conHora = await cargar("16:00");
    await expect(dueno.query(reversion)).rejects.toMatchObject({ code: "55000" });
    expect(await esquema()).toEqual(conLaMigracion);
    await dueno.query("set session_replication_role = replica");
    await dueno.query("delete from bloqueo where id = $1", [conHora]);
    await dueno.query("reset session_replication_role");

    await dueno.query(reversion);
    const sinLaMigracion = await esquema();
    expect(sinLaMigracion.join("\n")).not.toMatch(/hora_desde|sin_fin|por_hora/);
    // La función vuelve a ser la de 0172, y la de 0367 solo le suma las tres columnas.
    const cuerpo = (lineas: readonly string[]) =>
      lineas.find((l) => l.startsWith("funcion ")) as string;
    expect(await archivo("0172_bloqueos_de_habitacion.sql")).toContain(
      cuerpo(sinLaMigracion).split("$function$")[1]?.trim(),
    );
    const sinLoNuevo = cuerpo(conLaMigracion).replace(
      /\s+OR NEW\.hora_desde IS DISTINCT FROM OLD\.hora_desde[^\n]*?OLD\.sin_fin/,
      "",
    );
    expect(sinLoNuevo).toBe(cuerpo(sinLaMigracion));
    expect(await filas()).toEqual(antes);
    await expect(dueno.query(reversion)).rejects.toThrow(/0367 no está aplicada/);

    const { aplicadas } = await aplicarMigraciones(propia.base.dueno, CARPETA_DE_MIGRACIONES);
    expect(aplicadas).toEqual([NOMBRE_0367, ...posteriores]);
    expect(await esquema()).toEqual(conTodas);
    expect(await filas()).toEqual(antes);
  });

  it("«levantado desde» igual a «hasta» solo vale con hora: por noches se sigue rechazando", async () => {
    const levantar = async (id: string) => {
      await dueno.query("set session_replication_role = replica");
      try {
        await dueno.query(
          "update bloqueo set levantado_desde = hasta, levantado_por = $2, levantado_en = now() where id = $1",
          [id, m.persona],
        );
      } finally {
        await dueno.query("reset session_replication_role");
      }
    };
    await expect(levantar(await cargar(null))).rejects.toMatchObject({
      constraint: "bloqueo_levantado_ck",
    });
    const conHora = await cargar("16:00");
    await levantar(conHora);
    await dueno.query("set session_replication_role = replica");
    await dueno.query("delete from bloqueo where id = $1", [conHora]);
    await dueno.query("reset session_replication_role");
  });

  it("ni el dueño de la base cambia la hora o el «sin fin» de un bloqueo cargado", async () => {
    const id = await cargar(null);
    for (const cambio of ["hora_desde = '08:00'", "hora_hasta = '09:00'", "sin_fin = true"]) {
      await expect(
        dueno.query(`update bloqueo set ${cambio} where id = $1`, [id]),
      ).rejects.toMatchObject({ constraint: "bloqueo_inmutable" });
    }
  });
});
