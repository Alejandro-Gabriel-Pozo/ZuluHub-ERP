import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte } from "./entorno";
import { acepta, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { aplicarLosRenglones, revertirLosRenglones } from "./reservas-renglones-apoyo";
import { esperarBloqueo, type Intento, type SesionDePrueba } from "./sesiones";
import { nombreUnico } from "./unicos";
import { aplicarLaLimpieza, revertirLaLimpieza } from "./reservas-limpieza-reversion";

/**
 * Migración 0173 (Reservas): estadías sobre la ocupación de agenda. SQL directo con el rol de la aplicación sobre una base propia; cada caso corre en una transacción que se deshace
 * (`conAppDe`) y fuerza los disparadores diferidos con `SET CONSTRAINTS ALL IMMEDIATE`. Previene: dos huéspedes (o un huésped y un bloqueo) en la misma habitación la misma noche, también
 * pedidos a la vez; una estadía sin sus noches ocupadas o con otras; transiciones de estado imposibles; reescribir una estadía cerrada o el rastro de quién la movió; datos del huésped
 * mal formados; una estadía de otra empresa o sucursal; y una reversión que descarta datos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const AHORA = "2026-12-11T12:00:00Z";
const ALTA = "2026-12-01";

describe.skipIf(base === null)("migración 0173: estadías (SQL directo)", () => {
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

  const estadia = (
    s: SesionDePrueba,
    recurso: string,
    d: Partial<{
      id: string;
      entrada: string;
      salida: string;
      titular: string;
      documentoTipo: string | null;
      documentoNumero: string | null;
      adultos: number;
      importe: string | null;
      mundo: Mundo;
      por: string;
    }> = {},
  ): Promise<Intento> => {
    const mundo = d.mundo ?? m;
    return s.intentar(
      `insert into estadia (id, empresa_id, sucursal_id, recurso_id, entrada, salida, titular, documento_tipo, documento_numero, adultos, importe_pactado, creada_por, dado_de_alta_en)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) returning id`,
      [
        d.id ?? randomUUID(),
        mundo.empresa,
        mundo.sucursal,
        recurso,
        d.entrada ?? "2026-12-20",
        d.salida ?? "2026-12-23",
        d.titular ?? "Ana Pérez",
        d.documentoTipo ?? null,
        d.documentoNumero ?? null,
        d.adultos ?? 2,
        d.importe ?? null,
        d.por ?? mundo.persona,
        AHORA,
      ],
    );
  };
  const ocuparEstadia = (
    s: SesionDePrueba,
    estadiaId: string,
    recurso: string,
    desde: string,
    hasta: string,
    mundo: Mundo = m,
  ): Promise<Intento> =>
    s.intentar(
      `insert into ocupacion_de_agenda (id, empresa_id, sucursal_id, recurso_id, noches, estadia_id, creada_en)
       values ($1, $2, $3, $4, daterange($5::date, $6::date, '[)'), $7, $8)`,
      [randomUUID(), mundo.empresa, mundo.sucursal, recurso, desde, hasta, estadiaId, AHORA],
    );
  /** Una estadía con su ocupación completa. */
  const estadiaCompleta = async (
    s: SesionDePrueba,
    recurso: string,
    entrada = "2026-12-20",
    salida = "2026-12-23",
  ): Promise<string> => {
    const id = idDe(await estadia(s, recurso, { entrada, salida }));
    acepta(await ocuparEstadia(s, id, recurso, entrada, salida));
    return id;
  };
  const cambiar = (s: SesionDePrueba, id: string, set: string, valores: unknown[] = []) =>
    s.intentar(`update estadia set ${set} where id = $1`, [id, ...valores]);
  const liberar = (s: SesionDePrueba, id: string, motivo: string) =>
    s.intentar(
      `update ocupacion_de_agenda set vigente = false, liberada_en = $2, motivo_de_liberacion = $3 where estadia_id = $1 and vigente`,
      [id, AHORA, motivo],
    );
  const fallo = (r: Intento) => (r.ok ? "ok" : (r.restriccion ?? r.codigo));

  it("E1 y E4: una estadía con sus noches pasa los diferidos; la noche de salida queda libre para la siguiente", async () => {
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const id = await estadiaCompleta(s, hab);
      acepta(await diferidos(s));
      acepta(await s.intentar("set constraints all deferred"));
      const otra2 = idDe(await estadia(s, hab, { entrada: "2026-12-23", salida: "2026-12-25" }));
      acepta(await ocuparEstadia(s, otra2, hab, "2026-12-23", "2026-12-25"));
      acepta(await diferidos(s));
      const lectura = await s.intentar(
        "select noches::text as noches from ocupacion_de_agenda where estadia_id = $1",
        [id],
      );
      expect(lectura.ok && lectura.rows[0]).toEqual({ noches: "[2026-12-20,2026-12-23)" });
    });
  });

  it("E1: las fechas se validan (al menos una noche, hasta 366, entre 2000 y 2200)", async () => {
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      for (const [entrada, salida] of [
        ["2026-12-20", "2026-12-20"],
        ["2026-12-23", "2026-12-20"],
        ["2026-12-20", "2028-01-01"],
        ["1999-12-31", "2000-01-02"],
      ] as const) {
        await s.intentar("savepoint a");
        expect(fallo(await estadia(s, hab, { entrada, salida }))).toBe("estadia_fechas_ck");
        await s.intentar("rollback to savepoint a");
      }
    });
  });

  it("E4 (a la vez, a nivel de ocupación): dos estadías o una estadía y un bloqueo en la misma habitación y noche no entran", async () => {
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      await estadiaCompleta(s, hab, "2026-12-20", "2026-12-23");
      const otra2 = idDe(await estadia(s, hab, { entrada: "2026-12-22", salida: "2026-12-25" }));
      expect(fallo(await ocuparEstadia(s, otra2, hab, "2026-12-22", "2026-12-25"))).toBe(
        "ocupacion_de_agenda_sin_superposicion",
      );
    });
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      await estadiaCompleta(s, hab, "2026-12-20", "2026-12-23");
      const bloqueo = idDe(
        await s.intentar(
          `insert into bloqueo (id, empresa_id, sucursal_id, recurso_id, desde, hasta, motivo, creado_por, dado_de_alta_en)
             values ($1, $2, $3, $4, '2026-12-22', '2026-12-24', 'Pintura', $5, $6) returning id`,
          [randomUUID(), m.empresa, m.sucursal, hab, m.persona, AHORA],
        ),
      );
      expect(
        fallo(
          await s.intentar(
            `insert into ocupacion_de_agenda (id, empresa_id, sucursal_id, recurso_id, noches, bloqueo_id, creada_en)
               values ($1, $2, $3, $4, daterange('2026-12-22','2026-12-24'), $5, $6)`,
            [randomUUID(), m.empresa, m.sucursal, hab, bloqueo, AHORA],
          ),
        ),
      ).toBe("ocupacion_de_agenda_sin_superposicion");
    });
  });

  it("E4: la estadía y sus ocupaciones se verifican al confirmar: sin ocupación, con otras noches o en otra habitación no pasa", async () => {
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      idDe(await estadia(s, hab));
      expect(fallo(await diferidos(s))).toBe("estadia_con_ocupacion");
    });
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const id = idDe(await estadia(s, hab, { entrada: "2026-12-20", salida: "2026-12-23" }));
      acepta(await ocuparEstadia(s, id, hab, "2026-12-20", "2026-12-22"));
      expect(fallo(await diferidos(s))).toMatch(/^(estadia_con_ocupacion|ocupacion_con_estadia)$/);
    });
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const otra2 = await habitacion(s);
      const id = idDe(await estadia(s, hab, { entrada: "2026-12-20", salida: "2026-12-23" }));
      acepta(await ocuparEstadia(s, id, otra2, "2026-12-20", "2026-12-23"));
      expect(fallo(await diferidos(s))).toMatch(/^(estadia_con_ocupacion|ocupacion_con_estadia)$/);
    });
  });

  it("E4: cambio de habitación con el huésped adentro: las noches se parten entre dos habitaciones y la última es de la actual", async () => {
    await conAppDe(b(), m, async (s) => {
      const vieja = await habitacion(s);
      const nueva = await habitacion(s);
      const id = idDe(await estadia(s, vieja, { entrada: "2026-12-20", salida: "2026-12-25" }));
      acepta(await ocuparEstadia(s, id, vieja, "2026-12-20", "2026-12-22"));
      acepta(await ocuparEstadia(s, id, nueva, "2026-12-22", "2026-12-25"));
      acepta(await cambiar(s, id, "recurso_id = $2", [nueva]));
      acepta(await diferidos(s));
    });
  });

  it("E2: transiciones permitidas e imposibles; lo cerrado no cambia más", async () => {
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const id = await estadiaCompleta(s, hab);
      // De confirmada no se pasa a finalizada sin entrar.
      await s.intentar("savepoint a");
      expect(
        fallo(
          await cambiar(
            s,
            id,
            "estado = 'FINALIZADA', entrada_registrada_por = $2, entrada_registrada_en = $3, salida_registrada_por = $2, salida_registrada_en = $3",
            [m.persona, AHORA],
          ),
        ),
      ).toBe("estadia_transicion");
      await s.intentar("rollback to savepoint a");
      acepta(
        await cambiar(
          s,
          id,
          "estado = 'EN_CASA', entrada_registrada_por = $2, entrada_registrada_en = $3",
          [m.persona, AHORA],
        ),
      );
      // No hay vuelta atrás ni salto a cancelada desde en casa.
      await s.intentar("savepoint b");
      expect(
        fallo(
          await cambiar(
            s,
            id,
            "estado = 'CANCELADA', cancelada_por = $2, cancelada_en = $3, motivo_de_cancelacion = 'x'",
            [m.persona, AHORA],
          ),
        ),
      ).toBe("estadia_transicion");
      await s.intentar("rollback to savepoint b");
      acepta(
        await cambiar(
          s,
          id,
          "estado = 'FINALIZADA', salida_registrada_por = $2, salida_registrada_en = $3",
          [m.persona, AHORA],
        ),
      );
      await s.intentar("savepoint c");
      expect(fallo(await cambiar(s, id, "titular = 'Otra'"))).toBe("estadia_cerrada");
      await s.intentar("rollback to savepoint c");
    });
  });

  it("E2: cada estado lleva sus columnas; cancelar exige motivo; la persona es la del contexto", async () => {
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const id = await estadiaCompleta(s, hab);
      await s.intentar("savepoint a");
      expect(
        fallo(
          await cambiar(s, id, "estado = 'CANCELADA', cancelada_por = $2, cancelada_en = $3", [
            m.persona,
            AHORA,
          ]),
        ),
      ).toBe("estadia_estado_columnas_ck");
      await s.intentar("rollback to savepoint a");
      await s.intentar("savepoint b");
      expect(
        fallo(
          await cambiar(s, id, "estado = 'NO_SHOW', no_show_por = $2, no_show_en = $3", [
            otra.persona,
            AHORA,
          ]),
        ),
      ).toBe("estadia_persona_del_contexto");
      await s.intentar("rollback to savepoint b");
      await s.intentar("savepoint c");
      expect(
        fallo(
          await estadia(s, hab, { entrada: "2027-01-02", salida: "2027-01-04", por: otra.persona }),
        ),
      ).toBe("estadia_persona_del_contexto");
      await s.intentar("rollback to savepoint c");
    });
  });

  it("E2: cancelar o no presentarse exige liberar las noches; con las noches liberadas pasa los diferidos y la habitación queda libre", async () => {
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const id = await estadiaCompleta(s, hab);
      acepta(
        await cambiar(
          s,
          id,
          "estado = 'CANCELADA', cancelada_por = $2, cancelada_en = $3, motivo_de_cancelacion = 'Pidió cancelar'",
          [m.persona, AHORA],
        ),
      );
      expect(fallo(await diferidos(s))).toMatch(/^(estadia_con_ocupacion|ocupacion_con_estadia)$/);
    });
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const id = await estadiaCompleta(s, hab);
      acepta(
        await cambiar(s, id, "estado = 'NO_SHOW', no_show_por = $2, no_show_en = $3", [
          m.persona,
          AHORA,
        ]),
      );
      acepta(await liberar(s, id, "NO_SHOW"));
      acepta(await diferidos(s));
      acepta(await s.intentar("set constraints all deferred"));
      const otra2 = await estadiaCompleta(s, hab);
      acepta(await diferidos(s));
      expect(otra2).not.toBe(id);
    });
  });

  it("E2 y E5: salida anticipada: se libera lo que sobra con su motivo (antes de cerrar) y la estadía queda con la salida nueva", async () => {
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const id = await estadiaCompleta(s, hab, "2026-12-20", "2026-12-25");
      acepta(
        await cambiar(
          s,
          id,
          "estado = 'EN_CASA', entrada_registrada_por = $2, entrada_registrada_en = $3",
          [m.persona, AHORA],
        ),
      );
      acepta(await liberar(s, id, "SALIDA_ANTICIPADA"));
      acepta(await ocuparEstadia(s, id, hab, "2026-12-20", "2026-12-22"));
      acepta(
        await cambiar(
          s,
          id,
          "estado = 'FINALIZADA', salida = '2026-12-22', salida_registrada_por = $2, salida_registrada_en = $3",
          [m.persona, AHORA],
        ),
      );
      acepta(await diferidos(s));
      // Con la estadía cerrada ya no se le ocupa nada.
      await s.intentar("savepoint z");
      expect(fallo(await ocuparEstadia(s, id, hab, "2026-12-22", "2026-12-24"))).toBe(
        "ocupacion_de_la_estadia",
      );
      await s.intentar("rollback to savepoint z");
      // Y no puede alargar la salida al finalizar: ya salió.
    });
  });

  it("E5: el motivo de liberación es de su origen: un bloqueo no se libera por «NO_SHOW» ni una estadía por «BLOQUEO_LEVANTADO»", async () => {
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const id = await estadiaCompleta(s, hab);
      await s.intentar("savepoint a");
      expect(fallo(await liberar(s, id, "BLOQUEO_LEVANTADO"))).toBe("ocupacion_liberacion_ck");
      await s.intentar("rollback to savepoint a");
      await s.intentar("savepoint b");
      expect(
        fallo(
          await s.intentar(
            `insert into ocupacion_de_agenda (id, empresa_id, sucursal_id, recurso_id, noches, creada_en) values ($1, $2, $3, $4, daterange('2027-02-01','2027-02-02'), $5)`,
            [randomUUID(), m.empresa, m.sucursal, hab, AHORA],
          ),
        ),
      ).toBe("ocupacion_de_la_estadia");
      await s.intentar("rollback to savepoint b");
    });
  });

  it("E3: los datos del huésped se validan y se corrigen solo mientras está abierta; la entrada registrada no se mueve", async () => {
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      for (const [d, restriccion] of [
        [{ documentoTipo: "DNI" }, "estadia_documento_ck"],
        [{ documentoTipo: "CUIT", documentoNumero: "20123456789" }, "estadia_documento_ck"],
        [{ documentoTipo: "LC", documentoNumero: "123" }, "estadia_documento_ck"],
        [{ titular: "<b>" }, "estadia_titular_ck"],
        [{ titular: "" }, "estadia_titular_ck"],
        [{ adultos: 0 }, "estadia_personas_ck"],
        [{ importe: "-1" }, "estadia_importe_ck"],
      ] as const) {
        await s.intentar("savepoint a");
        expect(fallo(await estadia(s, hab, d))).toBe(restriccion);
        await s.intentar("rollback to savepoint a");
      }
      acepta(
        await estadia(s, hab, {
          documentoTipo: "DNI",
          documentoNumero: "30123456",
          importe: "240000.50",
          entrada: "2027-03-01",
          salida: "2027-03-02",
        }),
      );
      const id = await estadiaCompleta(s, hab, "2027-04-01", "2027-04-03");
      acepta(
        await cambiar(
          s,
          id,
          "estado = 'EN_CASA', entrada_registrada_por = $2, entrada_registrada_en = $3",
          [m.persona, AHORA],
        ),
      );
      await s.intentar("savepoint b");
      expect(fallo(await cambiar(s, id, "entrada = '2027-04-02'"))).toBe(
        "estadia_entrada_ya_registrada",
      );
      await s.intentar("rollback to savepoint b");
      await s.intentar("savepoint c");
      expect(
        fallo(await cambiar(s, id, "entrada_registrada_en = $2", ["2026-12-20T13:00:00Z"])),
      ).toBe("estadia_rastro_inmutable");
      await s.intentar("rollback to savepoint c");
    });
  });

  it("la estadía no se borra ni se vacía, su identidad no cambia y la versión sube sola", async () => {
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const id = await estadiaCompleta(s, hab);
      await s.intentar("savepoint a");
      expect((await s.intentar("delete from estadia where id = $1", [id])).ok).toBe(false);
      await s.intentar("rollback to savepoint a");
      await s.intentar("savepoint b");
      expect((await s.intentar("truncate estadia")).ok).toBe(false);
      await s.intentar("rollback to savepoint b");
      await s.intentar("savepoint c");
      expect(fallo(await cambiar(s, id, "empresa_id = $2", [otra.empresa]))).not.toBe("ok");
      await s.intentar("rollback to savepoint c");
      acepta(await cambiar(s, id, "nota = 'Llega tarde'"));
      const v = await s.intentar("select version from estadia where id = $1", [id]);
      expect(v.ok && v.rows[0]?.["version"]).toBe(2);
    });
  });

  it("aislamiento: otra empresa no ve las estadías ni sus ocupaciones, no cambia las de esta, y su habitación no se puede usar con otra empresa", async () => {
    let hab = "";
    let estadiaId = "";
    await conAppDe(b(), m, async (s) => {
      hab = await habitacion(s);
      estadiaId = await estadiaCompleta(s, hab);
      expect((await s.confirmar()).ok).toBe(true);
    });
    await conAppDe(b(), otra, async (s) => {
      for (const [tabla, columna] of [
        ["estadia", "id"],
        ["ocupacion_de_agenda", "estadia_id"],
      ] as const) {
        const ve = await s.intentar(
          `select count(*)::int as n from ${tabla} where ${columna} = $1`,
          [estadiaId],
        );
        expect(ve.ok && ve.rows[0]?.["n"], tabla).toBe(0);
      }
      const cambia = await s.intentar("update estadia set nota = 'x' where id = $1", [estadiaId]);
      expect(cambia.ok && cambia.filas).toBe(0);
    });
    await conAppDe(b(), otra, async (s) => {
      const r = await estadia(s, hab, { mundo: otra });
      expect(!r.ok && r.restriccion).toBe("estadia_recurso_fkey");
    });
  });

  it("concurrencia: dos estadías a la vez sobre las mismas noches, entra una sola (la segunda espera y recibe la exclusión)", async () => {
    let hab = "";
    await conAppDe(b(), m, async (s) => {
      hab = await habitacion(s);
      expect((await s.confirmar()).ok).toBe(true);
    });
    await conAppDe(b(), m, async (s1) => {
      await conAppDe(b(), m, async (s2) => {
        await estadiaCompleta(s1, hab, "2026-12-20", "2026-12-23");
        const otro = idDe(await estadia(s2, hab, { entrada: "2026-12-22", salida: "2026-12-25" }));
        const segunda = ocuparEstadia(s2, otro, hab, "2026-12-22", "2026-12-25");
        expect(await esperarBloqueo(dueno, s2.pid)).toBe(true);
        expect((await s1.confirmar()).ok).toBe(true);
        const r = await segunda;
        expect(!r.ok && r.restriccion).toBe("ocupacion_de_agenda_sin_superposicion");
      });
    });
  });

  it("idempotencia: la misma estadía (mismo id) dos veces es una sola fila", async () => {
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const id = randomUUID();
      acepta(await estadia(s, hab, { id }));
      const otra2 = await estadia(s, hab, { id });
      expect(!otra2.ok && otra2.restriccion).toBe("estadia_pkey");
    });
  });

  describe("reversión", () => {
    const REVERSION = "reversiones/0173_revertir_estadias.sql";
    const MIGRACION = "0173_estadias.sql";
    const foto = async (c: pg.Client): Promise<string> => {
      const tablas = await c.query(
        "select table_name from information_schema.tables where table_schema = 'public' and table_name = 'estadia'",
      );
      const columnas = await c.query(
        "select column_name, is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'ocupacion_de_agenda' order by 1",
      );
      const restricciones = await c.query(
        "select conname from pg_constraint where conrelid = 'public.ocupacion_de_agenda'::regclass order by 1",
      );
      const funciones = await c.query(
        "select p.proname, md5(p.prosrc) as h from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like any (array['estadia%','ocupacion_validar%','bloqueo_verificar%']) order by 1",
      );
      return JSON.stringify([tablas.rows, columnas.rows, restricciones.rows, funciones.rows]);
    };

    it("sin datos revierte y deja `ocupacion_de_agenda` como en 0172; la migración se puede volver a aplicar con el mismo resultado", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
        const migracion = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
        // Los armados y las camas (0175) cuelgan de la estadía: se revierten antes y se vuelven a aplicar al final.
        const reversionDeArmados = await readFile(
          join(CARPETA_DE_MIGRACIONES, "reversiones/0175_revertir_armados_y_camas.sql"),
          "utf8",
        );
        const armados = await readFile(
          join(CARPETA_DE_MIGRACIONES, "0175_armados_y_camas.sql"),
          "utf8",
        );
        const reversionDeCabecera = await readFile(
          join(CARPETA_DE_MIGRACIONES, "reversiones/0176_revertir_reserva_cabecera.sql"),
          "utf8",
        );
        const cabecera = await readFile(
          join(CARPETA_DE_MIGRACIONES, "0176_reserva_cabecera.sql"),
          "utf8",
        );
        // Las marcas de bloqueo (0314) cuelgan de la columna de la estadía: se revierten antes y se vuelven a aplicar al final.
        const de0314 = async (archivo: string) =>
          readFile(join(CARPETA_DE_MIGRACIONES, archivo), "utf8");
        await revertirLaLimpieza(c);
        await c.query(await de0314("reversiones/0315_revertir_deshacer_de_estadia.sql"));
        await c.query(await de0314("reversiones/0314_revertir_bloqueo_con_reservas.sql"));
        await c.query(await revertirLosRenglones());
        await c.query(reversionDeCabecera);
        await c.query(reversionDeArmados);
        const con = await foto(c);
        await c.query(reversion);
        const sin = JSON.parse(await foto(c)) as unknown[][];
        expect(sin[0]).toEqual([]);
        expect(JSON.stringify(sin[1])).not.toContain("estadia_id");
        expect(
          (await c.query("select 1 from public.migracion where nombre = $1", [MIGRACION])).rowCount,
        ).toBe(0);
        await c.query(reversion).then(
          () => expect.unreachable("revertir sin la tabla tiene que avisar"),
          (error: unknown) => expect((error as { code?: string }).code).toBe("55000"),
        );
        await c.query(migracion);
        expect(await foto(c)).toBe(con);
        await c.query(armados);
        await c.query(cabecera);
        await c.query(await aplicarLosRenglones());
        await c.query(await de0314("0314_bloqueo_con_reservas.sql"));
        await c.query(await de0314("0315_deshacer_de_estadia.sql"));
        await aplicarLaLimpieza(c);
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });

    it("con una estadía FRENA (55000) y no cambia nada", async () => {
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
              `insert into capacidad_de_categoria (id, empresa_id, categoria_id, vigente_desde, maximo_adultos, maximo_menores, plazas, plazas_en_cama_compartida, maximo_camas_extra, maximo_cunas, cargada_en, cargada_por) values ($1, $2, $3, $4, 2, 0, 2, 0, 0, 0, $5, $6)`,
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
              `insert into categoria_del_recurso (id, empresa_id, sucursal_id, recurso_id, categoria_id, vigente_desde, asignada_en, asignada_por) values ($1, $2, $3, $4, $5, $6, $7, $8)`,
              [randomUUID(), mundo.empresa, mundo.sucursal, hab, tipo, ALTA, AHORA, mundo.persona],
            ),
          );
          const e = randomUUID();
          acepta(
            await s.intentar(
              `insert into estadia (id, empresa_id, sucursal_id, recurso_id, entrada, salida, titular, adultos, creada_por, dado_de_alta_en) values ($1, $2, $3, $4, '2026-12-20', '2026-12-23', 'Ana', 2, $5, $6)`,
              [e, mundo.empresa, mundo.sucursal, hab, mundo.persona, AHORA],
            ),
          );
          acepta(
            await s.intentar(
              `insert into ocupacion_de_agenda (id, empresa_id, sucursal_id, recurso_id, noches, estadia_id, creada_en) values ($1, $2, $3, $4, daterange('2026-12-20','2026-12-23'), $5, $6)`,
              [randomUUID(), mundo.empresa, mundo.sucursal, hab, e, AHORA],
            ),
          );
          expect((await s.confirmar()).ok).toBe(true);
        });
        const antes = await foto(c);
        const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
        const error = await c.query(reversion).then(
          () => null,
          (e: unknown) => e as { code?: string; message?: string },
        );
        expect(error?.code).toBe("55000");
        expect(error?.message).toContain("no se revierte sin decisión del dueño");
        expect(await foto(c)).toBe(antes);
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });
  });
});
