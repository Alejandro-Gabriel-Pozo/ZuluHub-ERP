import { randomUUID } from "node:crypto";
import { aplicarLosRecursosDeAgenda, revertirLosRecursosDeAgenda } from "./turnos-apoyo";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte } from "./entorno";
import { acepta, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import {
  aplicarLosConceptos,
  revertirLosConceptos,
  aplicarLaCompartida,
  revertirLaCompartida,
} from "./reservas-renglones-apoyo";
import { esperarBloqueo, type Intento, type SesionDePrueba } from "./sesiones";
import { nombreUnico } from "./unicos";

/**
 * Migración 0175 (Reservas): armados y camas. SQL directo con el rol de la aplicación sobre una base propia; cada caso corre en una transacción que se deshace (`conAppDe`) y fuerza los
 * disparadores diferidos con `SET CONSTRAINTS ALL IMMEDIATE`. Previene: un armado repetido (también con otras mayúsculas), plazas que cambian bajo lo ya admitido, un armado con más plazas que el
 * tipo de la habitación, una cama que el armado no ofrece, una estadía en una habitación que no admite su armado, cambiar armado o cama en una transición, datos de otra empresa y una reversión
 * que descarta datos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const AHORA = "2026-12-11T12:00:00Z";
const ALTA = "2026-12-01";

describe.skipIf(base === null)("migración 0175: armados y camas (SQL directo)", () => {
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

  const armado = (
    s: SesionDePrueba,
    d: Partial<{ id: string; nombre: string; plazas: number; mundo: Mundo; por: string }> = {},
  ) => {
    const mundo = d.mundo ?? m;
    return s.intentar(
      `insert into armado (id, empresa_id, nombre, plazas, creado_por, dado_de_alta_en) values ($1, $2, $3, $4, $5, $6) returning id`,
      [
        d.id ?? randomUUID(),
        mundo.empresa,
        d.nombre ?? nombreUnico("Armado"),
        d.plazas ?? 2,
        d.por ?? mundo.persona,
        AHORA,
      ],
    );
  };
  const cama = (s: SesionDePrueba, d: Partial<{ nombre: string; mundo: Mundo }> = {}) => {
    const mundo = d.mundo ?? m;
    return s.intentar(
      `insert into cama (id, empresa_id, nombre, descripcion, creada_por, dada_de_alta_en) values ($1, $2, $3, 'Una descripción', $4, $5) returning id`,
      [randomUUID(), mundo.empresa, d.nombre ?? nombreUnico("Cama"), mundo.persona, AHORA],
    );
  };
  const ofrece = (s: SesionDePrueba, armadoId: string, camaId: string, mundo: Mundo = m) =>
    s.intentar(
      `insert into armado_cama (id, empresa_id, armado_id, cama_id, creada_por, dada_de_alta_en) values ($1, $2, $3, $4, $5, $6)`,
      [randomUUID(), mundo.empresa, armadoId, camaId, mundo.persona, AHORA],
    );
  const admite = (s: SesionDePrueba, recurso: string, armadoId: string, mundo: Mundo = m) =>
    s.intentar(
      `insert into habitacion_armado (id, empresa_id, sucursal_id, recurso_id, armado_id, creada_por, dada_de_alta_en) values ($1, $2, $3, $4, $5, $6, $7)`,
      [randomUUID(), mundo.empresa, mundo.sucursal, recurso, armadoId, mundo.persona, AHORA],
    );
  const estadia = (
    s: SesionDePrueba,
    recurso: string,
    d: Partial<{
      armadoId: string | null;
      camaId: string | null;
      entrada: string;
      salida: string;
      mundo: Mundo;
    }> = {},
  ) => {
    const mundo = d.mundo ?? m;
    return s.intentar(
      `insert into estadia (id, empresa_id, sucursal_id, recurso_id, entrada, salida, titular, adultos, armado_id, cama_id, creada_por, dado_de_alta_en)
       values ($1, $2, $3, $4, $5, $6, 'Ana Pérez', 2, $7, $8, $9, $10) returning id`,
      [
        randomUUID(),
        mundo.empresa,
        mundo.sucursal,
        recurso,
        d.entrada ?? "2026-12-20",
        d.salida ?? "2026-12-23",
        d.armadoId ?? null,
        d.camaId ?? null,
        mundo.persona,
        AHORA,
      ],
    );
  };
  const ocupar = (
    s: SesionDePrueba,
    estadiaId: string,
    recurso: string,
    desde = "2026-12-20",
    hasta = "2026-12-23",
  ) =>
    s.intentar(
      `insert into ocupacion_de_agenda (id, empresa_id, sucursal_id, recurso_id, noches, estadia_id, creada_en) values ($1, $2, $3, $4, daterange($5::date, $6::date, '[)'), $7, $8)`,
      [randomUUID(), m.empresa, m.sucursal, recurso, desde, hasta, estadiaId, AHORA],
    );
  /** Un armado y una cama de OTRA empresa, ya confirmados (se cargan con la sesión de esa empresa). */
  let ajenosCache: { armado: string; cama: string } | null = null;
  const ajenos = async () => {
    if (ajenosCache !== null) return ajenosCache;
    const r = { armado: "", cama: "" };
    await conAppDe(b(), otra, async (s) => {
      r.armado = idDe(await armado(s, { mundo: otra }));
      r.cama = idDe(await cama(s, { mundo: otra }));
      expect((await s.confirmar()).ok).toBe(true);
    });
    ajenosCache = r;
    return r;
  };
  const fallo = (r: Intento) => (r.ok ? "ok" : (r.restriccion ?? r.codigo));

  it("A1: el nombre es único por empresa sin distinguir mayúsculas (armados y camas), y otra empresa puede repetirlo", async () => {
    await conAppDe(b(), m, async (s) => {
      idDe(await armado(s, { nombre: "Doble Prueba" }));
      expect(fallo(await armado(s, { nombre: "doble prueba" }))).toBe("armado_nombre_uk");
      idDe(await cama(s, { nombre: "Cama Prueba" }));
      expect(fallo(await cama(s, { nombre: "CAMA PRUEBA" }))).toBe("cama_nombre_uk");
    });
    await conAppDe(b(), otra, async (s) => {
      acepta(await armado(s, { nombre: "Doble Prueba", mundo: otra }));
    });
  });

  it("A1 y A2: nace activo y de la persona del contexto; las plazas van de 1 a 99 y no cambian nunca; nada se borra", async () => {
    await conAppDe(b(), m, async (s) => {
      expect(fallo(await armado(s, { plazas: 0 }))).toBe("armado_plazas_ck");
      expect(fallo(await armado(s, { plazas: 100 }))).toBe("armado_plazas_ck");
      expect(fallo(await armado(s, { nombre: "" }))).toBe("armado_nombre_ck");
      expect(fallo(await armado(s, { por: otra.persona }))).toBe("armado_persona_del_contexto");
      const id = idDe(await armado(s, { plazas: 2 }));
      expect(fallo(await s.intentar("update armado set plazas = 3 where id = $1", [id]))).toBe(
        "42501",
      );
      acepta(
        await s.intentar("update armado set nombre = 'Otro nombre', activo = false where id = $1", [
          id,
        ]),
      );
      const v = await s.intentar("select version from armado where id = $1", [id]);
      expect(v.ok && v.rows[0]?.["version"]).toBe(2);
      expect((await s.intentar("delete from armado where id = $1", [id])).ok).toBe(false);
      expect((await s.intentar("truncate armado")).ok).toBe(false);
    });
  });

  it("A3: una cama ofrecida por un armado es única por par; armado y cama de otra empresa no se combinan", async () => {
    await conAppDe(b(), m, async (s) => {
      const a = idDe(await armado(s));
      const c = idDe(await cama(s));
      acepta(await ofrece(s, a, c));
      expect(fallo(await ofrece(s, a, c))).toBe("armado_cama_par_uk");
      const deOtra = (await ajenos()).cama;
      expect(fallo(await ofrece(s, a, deOtra))).toBe("armado_cama_cama_fkey");
    });
  });

  it("A4: una habitación admite armados cuyas plazas no superan las de su tipo; el armado de otra empresa no", async () => {
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const doble = idDe(await armado(s, { plazas: 2 }));
      const triple = idDe(await armado(s, { plazas: 3 }));
      acepta(await admite(s, hab, doble));
      expect(fallo(await admite(s, hab, triple))).toBe("habitacion_armado_plazas");
      expect(fallo(await admite(s, hab, doble))).toBe("habitacion_armado_par_uk");
      const ajeno = (await ajenos()).armado;
      expect(fallo(await admite(s, hab, ajeno))).toBe("habitacion_armado_armado_fkey");
      acepta(
        await s.intentar(
          "update habitacion_armado set activa = false where recurso_id = $1 and armado_id = $2",
          [hab, doble],
        ),
      );
      expect(
        fallo(
          await s.intentar("update habitacion_armado set recurso_id = $1 where armado_id = $2", [
            hab,
            doble,
          ]),
        ),
      ).toBe("42501");
    });
  });

  it("A5: la estadía lleva armado y cama; la cama tiene que estar ofrecida por ese armado, y sin armado no hay cama", async () => {
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const a = idDe(await armado(s));
      const otroArmado = idDe(await armado(s));
      const c = idDe(await cama(s));
      acepta(await ofrece(s, a, c));
      acepta(await admite(s, hab, a));
      expect(fallo(await estadia(s, hab, { armadoId: a, camaId: c }))).toBe("ok");
      expect(fallo(await estadia(s, hab, { armadoId: otroArmado, camaId: c }))).toBe(
        "estadia_cama_ofrecida_fkey",
      );
      expect(fallo(await estadia(s, hab, { armadoId: null, camaId: c }))).toBe(
        "estadia_cama_con_armado_ck",
      );
      expect(fallo(await estadia(s, hab, { armadoId: randomUUID() }))).toBe("estadia_armado_fkey");
      acepta(
        await s.intentar(
          "update armado_cama set activa = false where armado_id = $1 and cama_id = $2",
          [a, c],
        ),
      );
      expect(
        fallo(await s.intentar("update armado_cama set cama_id = $1 where armado_id = $2", [c, a])),
      ).toBe("42501");
    });
  });

  it("A6: una estadía con armado solo ocupa habitaciones que lo admiten; sin armado, cualquiera; cambiar el armado revisa lo ocupado", async () => {
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const sinArmado = idDe(await estadia(s, hab));
      acepta(await ocupar(s, sinArmado, hab));
      acepta(await s.intentar("set constraints all immediate"));
    });
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const a = idDe(await armado(s));
      const e = idDe(await estadia(s, hab, { armadoId: a }));
      acepta(await ocupar(s, e, hab));
      expect(fallo(await s.intentar("set constraints all immediate"))).toMatch(
        /^(estadia_con_armado_admitido|ocupacion_con_armado_admitido)$/,
      );
    });
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const a = idDe(await armado(s));
      acepta(await admite(s, hab, a));
      const e = idDe(await estadia(s, hab, { armadoId: a }));
      acepta(await ocupar(s, e, hab));
      acepta(await s.intentar("set constraints all immediate"));
      acepta(await s.intentar("set constraints all deferred"));
      const otro = idDe(await armado(s));
      acepta(await s.intentar("update estadia set armado_id = $2 where id = $1", [e, otro]));
      expect(fallo(await s.intentar("set constraints all immediate"))).toBe(
        "estadia_con_armado_admitido",
      );
    });
  });

  it("A7: en una transición de estado no cambian el armado ni la cama; en una estadía abierta sí; una cerrada no cambia", async () => {
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const a = idDe(await armado(s));
      const otro = idDe(await armado(s));
      acepta(await admite(s, hab, a));
      acepta(await admite(s, hab, otro));
      const e = idDe(await estadia(s, hab, { armadoId: a }));
      acepta(await ocupar(s, e, hab));
      acepta(await s.intentar("update estadia set armado_id = $2 where id = $1", [e, otro]));
      await s.intentar("savepoint t");
      expect(
        fallo(
          await s.intentar(
            "update estadia set estado = 'NO_SHOW', no_show_por = $2, no_show_en = $3, armado_id = $4 where id = $1",
            [e, m.persona, AHORA, a],
          ),
        ),
      ).toBe("estadia_transicion_pura");
      await s.intentar("rollback to savepoint t");
      acepta(
        await s.intentar(
          "update estadia set estado = 'NO_SHOW', no_show_por = $2, no_show_en = $3 where id = $1",
          [e, m.persona, AHORA],
        ),
      );
      expect(
        fallo(await s.intentar("update estadia set armado_id = $2 where id = $1", [e, a])),
      ).toBe("estadia_cerrada");
    });
  });

  it("aislamiento: otra empresa no ve ni cambia los catálogos", async () => {
    let a = "";
    await conAppDe(b(), m, async (s) => {
      a = idDe(await armado(s));
      expect((await s.confirmar()).ok).toBe(true);
    });
    await conAppDe(b(), otra, async (s) => {
      const ve = await s.intentar("select count(*)::int as n from armado where id = $1", [a]);
      expect(ve.ok && ve.rows[0]?.["n"]).toBe(0);
      const cambia = await s.intentar("update armado set nombre = 'Intruso' where id = $1", [a]);
      expect(cambia.ok && cambia.filas).toBe(0);
    });
  });

  it("concurrencia: dos altas del mismo nombre a la vez (otras mayúsculas): entra una y la otra recibe la unicidad", async () => {
    const nombre = nombreUnico("Simultaneo");
    await conAppDe(b(), m, async (s1) => {
      await conAppDe(b(), m, async (s2) => {
        idDe(await armado(s1, { nombre }));
        const segunda = armado(s2, { nombre: nombre.toUpperCase() });
        expect(await esperarBloqueo(dueno, s2.pid)).toBe(true);
        expect((await s1.confirmar()).ok).toBe(true);
        expect(fallo(await segunda)).toBe("armado_nombre_uk");
      });
    });
  });

  it("idempotencia: el mismo id dos veces es una sola fila", async () => {
    await conAppDe(b(), m, async (s) => {
      const id = randomUUID();
      acepta(await armado(s, { id }));
      const otra2 = await armado(s, { id });
      expect(!otra2.ok && otra2.restriccion).toBe("armado_pkey");
    });
  });

  it("activos al nacer: admitir o reactivar con un armado inactivo, ofrecer o reactivar con armado o cama inactivos, y una estadía con armado o cama inactivos, se rechazan; lo ya cargado no se invalida", async () => {
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const a = idDe(await armado(s));
      const c = idDe(await cama(s));
      acepta(await ofrece(s, a, c));
      acepta(await admite(s, hab, a));
      const e = idDe(await estadia(s, hab, { armadoId: a, camaId: c }));
      // lo ya cargado no se invalida al desactivar después
      acepta(await s.intentar("update armado_cama set activa = false where armado_id = $1", [a]));
      acepta(await s.intentar("update cama set activa = false where id = $1", [c]));
      acepta(await s.intentar("update armado set activo = false where id = $1", [a]));
      acepta(await s.intentar("update estadia set nota = 'cambió algo' where id = $1", [e]));
      // pero no entra ni vuelve a entrar nada inactivo
      expect(fallo(await estadia(s, hab, { armadoId: a }))).toBe("estadia_armado_activo");
      expect(fallo(await admite(s, await habitacion(s), a))).toBe(
        "habitacion_armado_armado_activo",
      );
      expect(
        fallo(await s.intentar("update armado_cama set activa = true where armado_id = $1", [a])),
      ).toBe("armado_cama_armado_activo");
    });
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const a = idDe(await armado(s));
      const c = idDe(await cama(s));
      const otraCama = idDe(await cama(s));
      acepta(await ofrece(s, a, c));
      acepta(await admite(s, hab, a));
      expect(fallo(await estadia(s, hab, { armadoId: a, camaId: otraCama }))).toBe(
        "estadia_cama_ofrecida_fkey",
      );
      acepta(await s.intentar("update cama set activa = false where id = $1", [c]));
      expect(fallo(await estadia(s, hab, { armadoId: a, camaId: c }))).toBe("estadia_cama_activa");
      const inactiva = idDe(await cama(s));
      acepta(await s.intentar("update cama set activa = false where id = $1", [inactiva]));
      expect(fallo(await ofrece(s, a, inactiva))).toBe("armado_cama_cama_activa");
      acepta(await s.intentar("update armado_cama set activa = false where cama_id = $1", [c]));
      expect(
        fallo(await s.intentar("update armado_cama set activa = true where cama_id = $1", [c])),
      ).toBe("armado_cama_cama_activa");
    });
  });

  it("dejar de admitir un armado con una estadía abierta en esa habitación lo frena la base; con la estadía cancelada se puede", async () => {
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const a = idDe(await armado(s));
      acepta(await admite(s, hab, a));
      const e = idDe(await estadia(s, hab, { armadoId: a }));
      acepta(await ocupar(s, e, hab));
      expect(
        fallo(
          await s.intentar(
            "update habitacion_armado set activa = false where recurso_id = $1 and armado_id = $2",
            [hab, a],
          ),
        ),
      ).toBe("habitacion_armado_en_uso");
    });
  });

  it("concurrencia con dos conexiones reales, alta de estadía contra dejar de admitir, en las dos órdenes: nunca queda una estadía en una habitación que no admite su armado", async () => {
    const preparar = async () => {
      const r = { hab: "", a: "" };
      await conAppDe(b(), m, async (s) => {
        r.hab = await habitacion(s);
        r.a = idDe(await armado(s));
        acepta(await admite(s, r.hab, r.a));
        expect((await s.confirmar()).ok).toBe(true);
      });
      return r;
    };
    const baja = (hab: string, a: string) =>
      "update habitacion_armado set activa = false where recurso_id = '" +
      hab +
      "' and armado_id = '" +
      a +
      "'";
    // Orden 1: la estadía llega primero (verifica al COMMIT y toma FOR SHARE); dejar de admitir espera y después la ve.
    {
      const { hab, a } = await preparar();
      await conAppDe(b(), m, async (alta) => {
        await conAppDe(b(), m, async (quita) => {
          const e = idDe(await estadia(alta, hab, { armadoId: a }));
          acepta(await ocupar(alta, e, hab));
          acepta(await diferidos(alta));
          const pedido = quita.intentar(baja(hab, a));
          expect(await esperarBloqueo(dueno, quita.pid)).toBe(true);
          expect((await alta.confirmar()).ok).toBe(true);
          expect(fallo(await pedido)).toBe("habitacion_armado_en_uso");
        });
      });
    }
    // Orden 2: dejar de admitir llega primero; la verificación de la estadía espera su COMMIT y entonces ve que ya no se admite.
    {
      const { hab, a } = await preparar();
      await conAppDe(b(), m, async (quita) => {
        await conAppDe(b(), m, async (alta) => {
          acepta(await quita.intentar(baja(hab, a)));
          const e = idDe(await estadia(alta, hab, { armadoId: a }));
          acepta(await ocupar(alta, e, hab));
          const verificacion = diferidos(alta);
          expect(await esperarBloqueo(dueno, alta.pid)).toBe(true);
          expect((await quita.confirmar()).ok).toBe(true);
          expect(fallo(await verificacion)).toMatch(
            /^(estadia_con_armado_admitido|ocupacion_con_armado_admitido)$/,
          );
        });
      });
    }
    expect(
      Number(
        (
          await dueno.query<{ n: string }>(
            `select count(*) as n from estadia e
               join ocupacion_de_agenda o on o.estadia_id = e.id and o.vigente
               left join habitacion_armado h on h.recurso_id = o.recurso_id and h.armado_id = e.armado_id and h.activa
              where e.empresa_id = $1 and e.armado_id is not null and h.id is null`,
            [m.empresa],
          )
        ).rows[0]?.n,
      ),
    ).toBe(0);
  });

  it("A4 sostenida: no se baja la capacidad de un tipo, ni se cambia la habitación a otro tipo, por debajo de un armado que admite; subirla o armados que caben, sí", async () => {
    await conAppDe(b(), m, async (s) => {
      const hab = await habitacion(s);
      const a = idDe(await armado(s, { plazas: 2 }));
      acepta(await admite(s, hab, a));
      const categoria = String(
        (
          (await s.intentar(
            "select categoria_id as id from categoria_del_recurso where recurso_id = $1",
            [hab],
          )) as Extract<Intento, { ok: true }>
        ).rows[0]?.["id"],
      );
      const capacidad = (plazas: number, desde: string) =>
        s.intentar(
          `insert into capacidad_de_categoria (id, empresa_id, categoria_id, vigente_desde, maximo_adultos, maximo_menores, plazas, plazas_en_cama_compartida,
             maximo_camas_extra, maximo_cunas, cargada_en, cargada_por) values ($1, $2, $3, $4, $5, 0, $5, 0, 0, 0, $6, $7)`,
          [randomUUID(), m.empresa, categoria, desde, plazas, AHORA, m.persona],
        );
      expect(fallo(await capacidad(1, "2026-12-05"))).toBe("capacidad_bajo_armados");
      acepta(await capacidad(3, "2026-12-06"));
      acepta(await capacidad(2, "2026-12-07"));
    });
  });

  describe("reversión", () => {
    const REVERSION = "reversiones/0175_revertir_armados_y_camas.sql";
    const MIGRACION = "0175_armados_y_camas.sql";
    const foto = async (c: pg.Client): Promise<string> => {
      const tablas = await c.query(
        "select table_name from information_schema.tables where table_schema = 'public' and table_name in ('armado', 'cama', 'armado_cama', 'habitacion_armado') order by 1",
      );
      const columnas = await c.query(
        "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'estadia' order by 1",
      );
      const restricciones = await c.query(
        "select conname from pg_constraint where conrelid = 'public.estadia'::regclass order by 1",
      );
      const funciones = await c.query(
        "select p.proname, md5(p.prosrc) as h from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and (p.proname like 'estadia_%' or p.proname like 'armado%' or p.proname like 'cama%' or p.proname like 'habitacion_armado%') order by 1",
      );
      return JSON.stringify([tablas.rows, columnas.rows, restricciones.rows, funciones.rows]);
    };

    /** El catálogo completo de `public`: columnas, índices, restricciones, disparadores, funciones (con su código) y privilegios por columna. */
    const fotoCompleta = async (c: pg.Client): Promise<string> => {
      const consultas = [
        "select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' order by 1, 2",
        "select tablename, indexname, indexdef from pg_indexes where schemaname = 'public' order by 1, 2",
        "select conrelid::regclass::text as t, conname, pg_get_constraintdef(oid) as d from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2",
        "select tgrelid::regclass::text as t, tgname, pg_get_triggerdef(oid) as d from pg_trigger where not tgisinternal order by 1, 2",
        "select p.proname, pg_get_function_identity_arguments(p.oid) as a, md5(p.prosrc) as h, p.proconfig::text as c from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1, 2",
        "select table_name, column_name, grantee, privilege_type from information_schema.column_privileges where table_schema = 'public' and grantee not in ('postgres') order by 1, 2, 3, 4",
        "select tablename, policyname, cmd, qual, with_check from pg_policies where schemaname = 'public' order by 1, 2",
      ];
      const r: unknown[] = [];
      for (const q of consultas) r.push((await c.query(q)).rows);
      return JSON.stringify(r);
    };

    it("sin datos revierte y deja `estadia` como en 0173 (misma función de cambio); la migración se puede volver a aplicar con el mismo resultado", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const con = await foto(c);
        const completaCon = await fotoCompleta(c);
        const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
        const migracion = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
        // 0178 redefine la función de cambio de la estadía y 0175 no la guarda: se revierte 0178 antes y se vuelve a aplicar después (si no, re-aplicar 0175 deja la función de 0175)
        const de0178 = await readFile(
          join(CARPETA_DE_MIGRACIONES, "0178_estadia_cliente_y_anonimizacion.sql"),
          "utf8",
        );
        // Los precios por armado de las tarifas cuelgan de `armado`: se quitan antes y se vuelven a poner al final.
        await c.query(await revertirLosRecursosDeAgenda());
        await c.query(await revertirLaCompartida());
        await c.query(await revertirLosConceptos());
        await c.query(
          await readFile(
            join(
              CARPETA_DE_MIGRACIONES,
              "reversiones/0178_revertir_estadia_cliente_y_anonimizacion.sql",
            ),
            "utf8",
          ),
        );
        await c.query(reversion);
        const sin = JSON.parse(await foto(c)) as unknown[][];
        expect(sin[0]).toEqual([]);
        expect(JSON.stringify(sin[1])).not.toContain("armado_id");
        expect(
          (await c.query("select 1 from public.migracion where nombre = $1", [MIGRACION])).rowCount,
        ).toBe(0);
        // Nada de 0175 queda en el catálogo, y la función de cambio de la estadía es EXACTAMENTE la de 0173.
        const restos = await fotoCompleta(c);
        expect(restos).not.toMatch(/armado|habitacion_armado|"cama"|cama_id|capacidad_verifica/);
        const de0173 = await readFile(join(CARPETA_DE_MIGRACIONES, "0173_estadias.sql"), "utf8");
        const cuerpo = /CREATE FUNCTION estadia_validar_cambio\(\)[^$]*\$\$([\s\S]*?)\$\$;/.exec(
          de0173,
        )?.[1];
        const vigente =
          (
            await c.query<{ prosrc: string }>(
              "select prosrc from pg_proc where proname = 'estadia_validar_cambio' and pronamespace = 'public'::regnamespace",
            )
          ).rows[0]?.prosrc ?? "";
        expect(cuerpo).toBeDefined();
        expect(vigente.trim()).toBe((cuerpo ?? "").trim());
        await c.query(reversion).then(
          () => expect.unreachable("revertir sin las tablas tiene que avisar"),
          (error: unknown) => expect((error as { code?: string }).code).toBe("55000"),
        );
        await c.query(migracion);
        await c.query(de0178);
        await c.query(await aplicarLosConceptos());
        await c.query(await aplicarLaCompartida());
        await c.query(await aplicarLosRecursosDeAgenda());
        expect(await foto(c)).toBe(con);
        expect(await fotoCompleta(c)).toBe(completaCon);
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });

    it("con un armado FRENA (55000) y no cambia nada", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const mundo = await crearMundo(c);
        await conAppDe(aparte.base, mundo, async (s) => {
          acepta(
            await s.intentar(
              `insert into armado (id, empresa_id, nombre, plazas, creado_por, dado_de_alta_en) values ($1, $2, 'Doble', 2, $3, $4)`,
              [randomUUID(), mundo.empresa, mundo.persona, AHORA],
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
