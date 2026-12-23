import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { productoDeBase } from "./catalogo-apoyo";
import { crearBaseAparte } from "./entorno";
import { aplicarLosPresupuestos, revertirLosPresupuestos } from "./presupuestos-apoyo";
import { acepta, conAppDe, crearMundo, denegado, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import {
  aplicarLosConceptos,
  aplicarLosRenglones,
  revertirLosConceptos,
  revertirLosRenglones,
  aplicarLaCompartida,
  revertirLaCompartida,
} from "./reservas-renglones-apoyo";
import { esperarBloqueo, type Intento, type SesionDePrueba } from "./sesiones";
import { nombreUnico } from "./unicos";

/**
 * Migración 0191 (tarifas, tramo T2 de Reservas): tarifa, períodos, valores, reglas y feriados. SQL directo con el rol de la aplicación sobre una base propia; cada caso corre en una transacción
 * que se deshace (`conAppDe`). Previene: dos períodos de una tarifa que se pisan (también pedidos a la vez), un precio con fecha elegida por la app (reescribir qué regía un día), editar o borrar un
 * valor ya cargado, una tarifa que cambia de unidad de cobro, un concepto que no es un producto vendible, un tipo de habitación de otra sucursal o un producto de otra empresa, cargar en un
 * período dado de baja (también a la vez que se da de baja) y una reversión que descarta datos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const AHORA = "2026-12-14T12:00:00Z";
const ALTA = "2026-12-01";

describe.skipIf(base === null)("migración 0191: tarifas (SQL directo)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let otra: Mundo;
  let alojamiento: string;
  let menor: string;
  let insumo: string;
  let deOtraEmpresa: string;
  let otraSucursal: string;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    otra = await crearMundo(dueno);
    alojamiento = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Alojamiento") });
    menor = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Suplemento") });
    insumo = await productoDeBase(dueno, m.empresa, { clase: "INSUMO" });
    deOtraEmpresa = await productoDeBase(dueno, otra.empresa);
    otraSucursal = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, $2) returning id",
        [m.empresa, nombreUnico("Sucursal")],
      )
    ).rows[0]?.id as string;
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  const b = () => propia.base;
  const idDe = (r: Intento): string => {
    acepta(r);
    return r.ok ? String(r.rows[0]?.["id"]) : "";
  };
  const restriccion = (r: Intento) => (r.ok ? "aceptado" : r.restriccion);

  /** Un tipo de habitación con su capacidad en la sucursal dada. */
  const tipo = async (s: SesionDePrueba, sucursal: string = m.sucursal): Promise<string> => {
    const id = randomUUID();
    acepta(
      await s.intentar(
        `insert into categoria_de_recurso (id, empresa_id, sucursal_id, nombre, encuadre, creada_en, creada_por)
         values ($1, $2, $3, $4, 'HOSPEDAJE', $5, $6)`,
        [id, m.empresa, sucursal, nombreUnico("Tipo"), AHORA, m.persona],
      ),
    );
    acepta(
      await s.intentar(
        `insert into capacidad_de_categoria (id, empresa_id, categoria_id, vigente_desde, maximo_adultos, maximo_menores, plazas, plazas_en_cama_compartida,
         maximo_camas_extra, maximo_cunas, cargada_en, cargada_por) values ($1, $2, $3, $4, 2, 1, 2, 0, 1, 0, $5, $6)`,
        [randomUUID(), m.empresa, id, ALTA, AHORA, m.persona],
      ),
    );
    return id;
  };
  /** Los conceptos que 0219 le exige a una tarifa para que las pruebas de 0191 sigan cargando precios. */
  const conceptos = async (s: SesionDePrueba, tarifaId: string) => {
    for (const [producto, cobro] of [
      [alojamiento, "POR_CANTIDAD_DE_ADULTOS"],
      [menor, "POR_MENOR"],
    ]) {
      acepta(
        await s.intentar(
          `insert into concepto_de_tarifa (id, empresa_id, sucursal_id, tarifa_id, producto_id, rol, cobro, incluido, cargado_en, cargado_por)
           select $1, empresa_id, sucursal_id, id, $2, 'BASE', $3, false, $4, $5 from tarifa where id = $6`,
          [randomUUID(), producto, cobro, AHORA, m.persona, tarifaId],
        ),
      );
    }
  };
  /** Una tarifa (con sus conceptos) como la da de alta la aplicación. */
  const tarifa = async (
    s: SesionDePrueba,
    d: Partial<{ nombre: string; redondeo: string; unidad: string; sucursal: string }> = {},
  ): Promise<Intento> => {
    const r = await s.intentar(
      `insert into tarifa (id, empresa_id, sucursal_id, nombre, unidad_de_cobro, redondeo, creada_en, creada_por)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
      [
        randomUUID(),
        m.empresa,
        d.sucursal ?? m.sucursal,
        d.nombre ?? nombreUnico("Rack"),
        d.unidad ?? "UNIDAD_NOCHE",
        d.redondeo ?? "100",
        AHORA,
        m.persona,
      ],
    );
    if (r.ok) await conceptos(s, idDe(r));
    return r;
  };
  const periodo = (
    s: SesionDePrueba,
    tarifaId: string,
    desde: string,
    hasta: string,
    sucursal: string = m.sucursal,
  ): Promise<Intento> =>
    s.intentar(
      `insert into periodo_de_tarifa (id, empresa_id, sucursal_id, tarifa_id, noches, cargado_en, cargado_por)
       values ($1, $2, $3, $4, daterange($5::date, $6::date, '[)'), $7, $8) returning id`,
      [randomUUID(), m.empresa, sucursal, tarifaId, desde, hasta, AHORA, m.persona],
    );
  const valor = (
    s: SesionDePrueba,
    t: string,
    p: string,
    categoria: string,
    d: Partial<{
      producto: string;
      clave: string;
      adultos: number | null;
      importe: string | null;
      sucursal: string;
    }> = {},
  ): Promise<Intento> =>
    s.intentar(
      `insert into valor_de_tarifa (id, empresa_id, sucursal_id, tarifa_id, periodo_id, categoria_id, producto_id, clave_de_ocupacion, adultos, importe, cargado_por)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id, vigente_desde`,
      [
        randomUUID(),
        m.empresa,
        d.sucursal ?? m.sucursal,
        t,
        p,
        categoria,
        d.producto ?? alojamiento,
        d.clave ?? "ADULTOS",
        d.adultos === undefined ? 2 : d.adultos,
        d.importe === undefined ? "70000.00" : d.importe,
        m.persona,
      ],
    );
  const regla = (
    s: SesionDePrueba,
    t: string,
    p: string,
    d: Partial<{
      cuando: string;
      dia: number | null;
      categoria: string | null;
      clave: string | null;
      adultos: number | null;
      tipo: string | null;
      valor: string | null;
    }> = {},
  ): Promise<Intento> =>
    s.intentar(
      `insert into regla_de_tarifa (id, empresa_id, sucursal_id, tarifa_id, periodo_id, cuando, dia_de_semana, producto_id, categoria_id, clave_de_ocupacion, adultos,
       tipo_de_regla, valor, cargada_por) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) returning id`,
      [
        randomUUID(),
        m.empresa,
        m.sucursal,
        t,
        p,
        d.cuando ?? "DIA_DE_SEMANA",
        d.dia === undefined ? 6 : d.dia,
        alojamiento,
        d.categoria ?? null,
        d.clave ?? null,
        d.adultos ?? null,
        d.tipo === undefined ? "PORCENTAJE" : d.tipo,
        d.valor === undefined ? "20" : d.valor,
        m.persona,
      ],
    );
  const darDeBaja = (s: SesionDePrueba, periodoId: string, por: string = m.persona) =>
    s.intentar(
      "update periodo_de_tarifa set vigente = false, dado_de_baja_en = $2, dado_de_baja_por = $3 where id = $1",
      [periodoId, AHORA, por],
    );
  /** Tarifa con un período de enero y un tipo de habitación, dentro de la sesión. */
  const armado = async (s: SesionDePrueba) => {
    const t = idDe(await tarifa(s));
    const p = idDe(await periodo(s, t, "2027-01-01", "2027-02-01"));
    const categoria = await tipo(s);
    return { t, p, categoria };
  };

  it("T1 a T7: una tarifa con período, valores, regla y feriado entra; vigente_desde la pone la base", async () => {
    await conAppDe(b(), m, async (s) => {
      const { t, p, categoria } = await armado(s);
      const v = await valor(s, t, p, categoria);
      acepta(v);
      expect(v.ok && v.rows[0]?.["vigente_desde"]).toBeInstanceOf(Date);
      acepta(await valor(s, t, p, categoria, { producto: menor, clave: "MENOR", adultos: null }));
      acepta(await valor(s, t, p, categoria, { adultos: 1, importe: null }));
      acepta(await regla(s, t, p));
      acepta(
        await s.intentar(
          `insert into feriado (id, empresa_id, sucursal_id, fecha, nombre, cargado_en, cargado_por) values ($1, $2, $3, '2027-01-01', 'Año nuevo', $4, $5)`,
          [randomUUID(), m.empresa, m.sucursal, AHORA, m.persona],
        ),
      );
    });
  });

  it("T12: la app no elige vigente_desde de un valor ni de una regla (privilegio)", async () => {
    await conAppDe(b(), m, async (s) => {
      const { t, p, categoria } = await armado(s);
      denegado(
        await s.intentar(
          `insert into valor_de_tarifa (id, empresa_id, sucursal_id, tarifa_id, periodo_id, categoria_id, producto_id, clave_de_ocupacion, adultos, importe, vigente_desde, cargado_por)
           values ($1, $2, $3, $4, $5, $6, $7, 'ADULTOS', 2, '1', '2020-01-01', $8)`,
          [randomUUID(), m.empresa, m.sucursal, t, p, categoria, alojamiento, m.persona],
        ),
      );
      denegado(
        await s.intentar(
          `insert into regla_de_tarifa (id, empresa_id, sucursal_id, tarifa_id, periodo_id, cuando, dia_de_semana, producto_id, tipo_de_regla, valor, vigente_desde, cargada_por)
           values ($1, $2, $3, $4, $5, 'DIA_DE_SEMANA', 6, $6, 'PORCENTAJE', '10', '2020-01-01', $7)`,
          [randomUUID(), m.empresa, m.sucursal, t, p, alojamiento, m.persona],
        ),
      );
    });
  });

  it("T1, T2 y T3: nombre único sin mayúsculas, unidad y redondeo de listas cerradas; la unidad no cambia y la tarifa nace activa", async () => {
    await conAppDe(b(), m, async (s) => {
      const nombre = nombreUnico("Rack");
      acepta(await tarifa(s, { nombre }));
      expect(restriccion(await tarifa(s, { nombre: nombre.toUpperCase() }))).toBe(
        "tarifa_nombre_uk",
      );
      expect(restriccion(await tarifa(s, { unidad: "PERSONA_NOCHE" }))).toBe("tarifa_unidad_ck");
      expect(restriccion(await tarifa(s, { redondeo: "50" }))).toBe("tarifa_redondeo_ck");
      const t = idDe(await tarifa(s));
      // La unidad no está en el GRANT de UPDATE: la app no la puede tocar.
      denegado(await s.intentar("update tarifa set unidad_de_cobro = 'MES' where id = $1", [t]));
      acepta(await s.intentar("update tarifa set estado = 'PAUSADA' where id = $1", [t]));
      const r = await s.intentar(
        `insert into tarifa (id, empresa_id, sucursal_id, nombre, unidad_de_cobro, redondeo, creada_en, creada_por)
         values ($1, $2, $3, $4, 'UNIDAD_NOCHE', 1, $5, $6)`,
        [randomUUID(), m.empresa, m.sucursal, nombreUnico("Rack"), AHORA, otra.persona],
      );
      expect(restriccion(r)).toBe("tarifa_persona_del_contexto");
    });
    // El dueño de la base tampoco cambia la unidad: lo frena el disparador.
    await conAppDe(b(), m, async (s) => {
      const t = idDe(await tarifa(s));
      expect((await s.confirmar()).ok).toBe(true);
      const r = await dueno
        .query("update tarifa set unidad_de_cobro = 'MES' where id = $1", [t])
        .then(
          () => null,
          (e: { constraint?: string }) => e.constraint,
        );
      expect(r).toBe("tarifa_unidad_inmutable");
    });
  });

  it("T4: dos períodos vigentes de una tarifa no se pisan; dado de baja uno, las mismas noches se pueden volver a cargar", async () => {
    await conAppDe(b(), m, async (s) => {
      const t = idDe(await tarifa(s));
      const p = idDe(await periodo(s, t, "2027-01-01", "2027-02-01"));
      expect(restriccion(await periodo(s, t, "2027-01-31", "2027-03-01"))).toBe(
        "periodo_sin_superposicion",
      );
      // El día de salida del primero es la primera noche del siguiente: no se pisan.
      acepta(await periodo(s, t, "2027-02-01", "2027-03-01"));
      // Otra tarifa sí puede tener las mismas noches.
      const t2 = idDe(await tarifa(s));
      acepta(await periodo(s, t2, "2027-01-01", "2027-02-01"));
      acepta(await darDeBaja(s, p));
      acepta(await periodo(s, t, "2027-01-01", "2027-02-01"));
    });
  });

  it("T4 y T11: las noches del período se validan; la baja es una sola vez, por la persona del contexto, y nada más cambia", async () => {
    await conAppDe(b(), m, async (s) => {
      const t = idDe(await tarifa(s));
      for (const [desde, hasta] of [
        ["2027-01-01", "2027-01-01"],
        ["2027-01-01", "2028-01-03"],
        ["1999-12-31", "2000-01-02"],
      ] as const) {
        expect(restriccion(await periodo(s, t, desde, hasta))).toBe("periodo_noches_ck");
      }
      const p = idDe(await periodo(s, t, "2027-01-01", "2027-02-01"));
      expect(restriccion(await darDeBaja(s, p, otra.persona))).toBe("periodo_persona_del_contexto");
      acepta(await darDeBaja(s, p));
      expect(restriccion(await darDeBaja(s, p))).toBe("periodo_baja_una_vez");
      denegado(
        await s.intentar(
          "update periodo_de_tarifa set noches = daterange('2027-03-01', '2027-04-01') where id = $1",
          [p],
        ),
      );
    });
  });

  it("T5 y T6: un valor es de solo inserción; la clave de ocupación y el importe se validan", async () => {
    await conAppDe(b(), m, async (s) => {
      const { t, p, categoria } = await armado(s);
      const v = idDe(await valor(s, t, p, categoria));
      expect(
        restriccion(
          await valor(s, t, p, categoria, { producto: menor, clave: "MENOR", adultos: 2 }),
        ),
      ).toBe("valor_clave_ck");
      expect(restriccion(await valor(s, t, p, categoria, { adultos: null }))).toBe(
        "valor_clave_ck",
      );
      expect(restriccion(await valor(s, t, p, categoria, { adultos: 100 }))).toBe("valor_clave_ck");
      expect(restriccion(await valor(s, t, p, categoria, { importe: "-1" }))).toBe(
        "valor_importe_ck",
      );
      expect(restriccion(await valor(s, t, p, categoria, { importe: "1000000000" }))).toBe(
        "valor_importe_ck",
      );
      denegado(await s.intentar("update valor_de_tarifa set importe = 1 where id = $1", [v]));
      denegado(await s.intentar("delete from valor_de_tarifa where id = $1", [v]));
      // Dos cargas de la misma combinación en la misma transacción tienen la misma hora: la única lo impide.
      expect(restriccion(await valor(s, t, p, categoria))).toBe("valor_vigencia_uk");
    });
  });

  it("T7 y aislamiento: el concepto es un producto vendible de la empresa y el tipo es de la sucursal de la tarifa", async () => {
    await conAppDe(b(), m, async (s) => {
      const { t, p, categoria } = await armado(s);
      expect(restriccion(await valor(s, t, p, categoria, { producto: insumo }))).toBe(
        "valor_producto_vendible",
      );
      // El disparador mira el producto en la empresa de la tarifa antes que la clave foránea: de otra empresa, tampoco es vendible acá.
      expect(restriccion(await valor(s, t, p, categoria, { producto: deOtraEmpresa }))).toBe(
        "valor_producto_vendible",
      );
      const deOtraSucursal = await tipo(s, otraSucursal);
      expect(restriccion(await valor(s, t, p, deOtraSucursal))).toBe("valor_categoria_fkey");
      // Un período de otra tarifa no sirve aunque sea de la misma empresa.
      const t2 = idDe(await tarifa(s));
      const p2 = idDe(await periodo(s, t2, "2027-01-01", "2027-02-01"));
      expect(restriccion(await valor(s, t, p2, categoria))).toBe("valor_periodo_fkey");
    });
    await conAppDe(b(), otra, async (s) => {
      const r = await s.intentar("select count(*)::int as n from tarifa where empresa_id = $1", [
        m.empresa,
      ]);
      expect(r.ok && r.rows[0]?.["n"]).toBe(0);
    });
  });

  it("T10: no se cargan valores ni reglas en un período dado de baja", async () => {
    await conAppDe(b(), m, async (s) => {
      const { t, p, categoria } = await armado(s);
      acepta(await darDeBaja(s, p));
      expect(restriccion(await valor(s, t, p, categoria))).toBe("valor_periodo_vigente");
      expect(restriccion(await regla(s, t, p))).toBe("regla_periodo_vigente");
    });
  });

  it("T8: la regla valida cuándo, ocupación y tipo; el reemplazo exige tipo y ocupación; es de solo inserción", async () => {
    await conAppDe(b(), m, async (s) => {
      const { t, p, categoria } = await armado(s);
      expect(restriccion(await regla(s, t, p, { dia: 8 }))).toBe("regla_cuando_ck");
      expect(restriccion(await regla(s, t, p, { cuando: "FERIADO", dia: 6 }))).toBe(
        "regla_cuando_ck",
      );
      expect(restriccion(await regla(s, t, p, { adultos: 2 }))).toBe("regla_ocupacion_ck");
      expect(restriccion(await regla(s, t, p, { dia: null }))).toBe("regla_cuando_ck");
      expect(restriccion(await regla(s, t, p, { valor: "-100.01" }))).toBe("regla_tipo_ck");
      expect(restriccion(await regla(s, t, p, { valor: "1000.01" }))).toBe("regla_tipo_ck");
      expect(restriccion(await regla(s, t, p, { tipo: "SUMA_FIJA", valor: "0" }))).toBe(
        "regla_tipo_ck",
      );
      expect(restriccion(await regla(s, t, p, { tipo: "REEMPLAZO", valor: "50000" }))).toBe(
        "regla_tipo_ck",
      );
      expect(restriccion(await regla(s, t, p, { tipo: null, valor: "1" }))).toBe("regla_tipo_ck");
      acepta(await regla(s, t, p, { tipo: "SUMA_FIJA", valor: "-5000", dia: 1 }));
      const r = idDe(
        await regla(s, t, p, {
          cuando: "FERIADO",
          dia: null,
          tipo: "REEMPLAZO",
          valor: "90000",
          categoria,
          clave: "ADULTOS",
          adultos: 2,
        }),
      );
      acepta(await regla(s, t, p, { tipo: null, valor: null, dia: 2 }));
      denegado(await s.intentar("update regla_de_tarifa set valor = 1 where id = $1", [r]));
    });
  });

  it("T9: un feriado vigente por sucursal y fecha; se da de baja una vez y libera la fecha", async () => {
    await conAppDe(b(), m, async (s) => {
      const feriado = (sucursal: string = m.sucursal) =>
        s.intentar(
          `insert into feriado (id, empresa_id, sucursal_id, fecha, nombre, cargado_en, cargado_por) values ($1, $2, $3, '2027-05-25', 'Revolución de Mayo', $4, $5) returning id`,
          [randomUUID(), m.empresa, sucursal, AHORA, m.persona],
        );
      const f = idDe(await feriado());
      expect(restriccion(await feriado())).toBe("feriado_vigente_uk");
      acepta(await feriado(otraSucursal));
      const baja = () =>
        s.intentar(
          "update feriado set vigente = false, dado_de_baja_en = $2, dado_de_baja_por = $3 where id = $1",
          [f, AHORA, m.persona],
        );
      acepta(await baja());
      expect(restriccion(await baja())).toBe("feriado_baja_una_vez");
      acepta(await feriado());
    });
  });

  it("nada se borra: la app no tiene DELETE y el dueño de la base lo tiene frenado", async () => {
    let t = "";
    let p = "";
    await conAppDe(b(), m, async (s) => {
      t = idDe(await tarifa(s));
      p = idDe(await periodo(s, t, "2027-01-01", "2027-02-01"));
      denegado(await s.intentar("delete from tarifa where id = $1", [t]));
      denegado(await s.intentar("delete from periodo_de_tarifa where id = $1", [p]));
      expect((await s.confirmar()).ok).toBe(true);
    });
    for (const [tabla, id] of [
      ["periodo_de_tarifa", p],
      ["tarifa", t],
    ] as const) {
      const r = await dueno.query(`delete from ${tabla} where id = $1`, [id]).then(
        () => "borrado",
        () => "frenado",
      );
      expect(r).toBe("frenado");
    }
  });

  it("concurrencia: dos períodos que se pisan pedidos a la vez, entra uno solo (el segundo espera y recibe la exclusión)", async () => {
    let t = "";
    await conAppDe(b(), m, async (s) => {
      t = idDe(await tarifa(s));
      expect((await s.confirmar()).ok).toBe(true);
    });
    await conAppDe(b(), m, async (s1) => {
      await conAppDe(b(), m, async (s2) => {
        acepta(await periodo(s1, t, "2027-01-01", "2027-02-01"));
        const segunda = periodo(s2, t, "2027-01-15", "2027-02-15");
        expect(await esperarBloqueo(dueno, s2.pid)).toBe(true);
        expect((await s1.confirmar()).ok).toBe(true);
        expect(restriccion(await segunda)).toBe("periodo_sin_superposicion");
      });
    });
  });

  it("T10 a la vez: la baja de un período y la carga de un valor en él se serializan (FOR SHARE): o el valor entra antes o falla después", async () => {
    let t = "";
    let p = "";
    let categoria = "";
    const preparar = async () => {
      await conAppDe(b(), m, async (s) => {
        const a = await armado(s);
        t = a.t;
        p = a.p;
        categoria = a.categoria;
        expect((await s.confirmar()).ok).toBe(true);
      });
    };
    // Primero la baja: la carga espera y, confirmada la baja, falla.
    await preparar();
    await conAppDe(b(), m, async (s1) => {
      await conAppDe(b(), m, async (s2) => {
        acepta(await darDeBaja(s1, p));
        const carga = valor(s2, t, p, categoria);
        expect(await esperarBloqueo(dueno, s2.pid)).toBe(true);
        expect((await s1.confirmar()).ok).toBe(true);
        expect(restriccion(await carga)).toBe("valor_periodo_vigente");
      });
    });
    // Primero la carga: la baja espera a que el valor se confirme y después entra (el valor queda como historia del período).
    await preparar();
    await conAppDe(b(), m, async (s1) => {
      await conAppDe(b(), m, async (s2) => {
        acepta(await valor(s1, t, p, categoria));
        const baja = darDeBaja(s2, p);
        expect(await esperarBloqueo(dueno, s2.pid)).toBe(true);
        expect((await s1.confirmar()).ok).toBe(true);
        acepta(await baja);
      });
    });
  });

  describe("0219 sobre tarifas que ya existen (relleno de conceptos)", () => {
    it("cada producto con precio vigente queda como concepto BASE de su forma; lo retirado no; repetir el relleno no duplica", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        await c.query(await revertirLaCompartida());
        await c.query(await revertirLosConceptos());
        const mundo = await crearMundo(c);
        const [habitacion, porMenor, retirado] = [
          await productoDeBase(c, mundo.empresa, { nombre: nombreUnico("Alojamiento") }),
          await productoDeBase(c, mundo.empresa, { nombre: nombreUnico("Suplemento") }),
          await productoDeBase(c, mundo.empresa, { nombre: nombreUnico("Retirado") }),
        ];
        const t = randomUUID();
        const p = randomUUID();
        await conAppDe(aparte.base, mundo, async (s) => {
          const tipoId = randomUUID();
          acepta(
            await s.intentar(
              `insert into categoria_de_recurso (id, empresa_id, sucursal_id, nombre, encuadre, creada_en, creada_por) values ($1, $2, $3, 'Doble', 'HOSPEDAJE', $4, $5)`,
              [tipoId, mundo.empresa, mundo.sucursal, AHORA, mundo.persona],
            ),
          );
          acepta(
            await s.intentar(
              `insert into capacidad_de_categoria (id, empresa_id, categoria_id, vigente_desde, maximo_adultos, maximo_menores, plazas, plazas_en_cama_compartida,
               maximo_camas_extra, maximo_cunas, cargada_en, cargada_por) values ($1, $2, $3, $4, 2, 1, 2, 0, 1, 0, $5, $6)`,
              [randomUUID(), mundo.empresa, tipoId, ALTA, AHORA, mundo.persona],
            ),
          );
          acepta(
            await s.intentar(
              `insert into tarifa (id, empresa_id, sucursal_id, nombre, unidad_de_cobro, redondeo, creada_en, creada_por)
               values ($1, $2, $3, 'Rack', 'UNIDAD_NOCHE', 100, $4, $5)`,
              [t, mundo.empresa, mundo.sucursal, AHORA, mundo.persona],
            ),
          );
          acepta(
            await s.intentar(
              `insert into periodo_de_tarifa (id, empresa_id, sucursal_id, tarifa_id, noches, cargado_en, cargado_por)
               values ($1, $2, $3, $4, daterange('2027-01-01', '2027-02-01'), $5, $6)`,
              [p, mundo.empresa, mundo.sucursal, t, AHORA, mundo.persona],
            ),
          );
          for (const [producto, clave, adultos, importe] of [
            [habitacion, "ADULTOS", 1, "60000"],
            [habitacion, "ADULTOS", 2, "70000"],
            [porMenor, "MENOR", null, "0"],
            [retirado, "ADULTOS", 2, null],
          ] as const) {
            acepta(
              await s.intentar(
                `insert into valor_de_tarifa (id, empresa_id, sucursal_id, tarifa_id, periodo_id, categoria_id, producto_id, clave_de_ocupacion, adultos, importe, cargado_por)
                 values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
                [
                  randomUUID(),
                  mundo.empresa,
                  mundo.sucursal,
                  t,
                  p,
                  tipoId,
                  producto,
                  clave,
                  adultos,
                  importe,
                  mundo.persona,
                ],
              ),
            );
          }
          expect((await s.confirmar()).ok).toBe(true);
        });
        const migracion = await aplicarLosConceptos();
        await c.query(migracion);
        await c.query(await aplicarLaCompartida());
        const conceptos = async () =>
          (
            await c.query<{ producto_id: string; rol: string; cobro: string; cargado_por: string }>(
              "select producto_id, rol, cobro, cargado_por from concepto_de_tarifa where tarifa_id = $1 order by cobro",
              [t],
            )
          ).rows;
        const esperados = [
          {
            producto_id: habitacion,
            rol: "BASE",
            cobro: "POR_CANTIDAD_DE_ADULTOS",
            cargado_por: mundo.persona,
          },
          { producto_id: porMenor, rol: "BASE", cobro: "POR_MENOR", cargado_por: mundo.persona },
        ];
        expect(await conceptos()).toEqual(esperados);
        const relleno = /INSERT INTO concepto_de_tarifa [\s\S]*?;\n/.exec(migracion)?.[0];
        expect(relleno).toBeDefined();
        await c.query("begin");
        await c.query("set local session_replication_role = replica");
        expect((await c.query(relleno as string)).rowCount).toBe(0);
        await c.query("commit");
        expect(await conceptos()).toEqual(esperados);
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });
  });

  describe("reversión", () => {
    const REVERSION = "reversiones/0191_revertir_tarifas.sql";
    const MIGRACION = "0191_tarifas.sql";
    const TABLAS = ["tarifa", "periodo_de_tarifa", "valor_de_tarifa", "regla_de_tarifa", "feriado"];
    const FUNCIONES = [
      "tarifa_validar_alta",
      "tarifa_validar_cambio",
      "periodo_validar_alta",
      "periodo_validar_cambio",
      "valor_validar_alta",
      "regla_validar_alta",
      "feriado_validar_alta",
      "feriado_validar_cambio",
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
        // Los renglones pactados apuntan a las tarifas: se quitan antes y se vuelven a poner al final.
        // Los presupuestos (0218) también apuntan a tarifas y tipos de habitación.
        await c.query(await revertirLosPresupuestos());
        await c.query(await revertirLosRenglones());
        await c.query(await revertirLaCompartida());
        await c.query(reversion);
        expect(await foto(c)).toBe("[[],[]]");
        expect(
          (await c.query("select 1 from public.migracion where nombre = $1", [MIGRACION])).rowCount,
        ).toBe(0);
        await c.query(reversion).then(
          () => expect.unreachable("revertir sin las tablas tiene que avisar"),
          (error: unknown) => expect((error as { code?: string }).code).toBe("55000"),
        );
        await c.query(migracion);
        await c.query(await aplicarLaCompartida());
        expect(await foto(c)).toBe(con);
        await c.query(await aplicarLosRenglones());
        await c.query(await aplicarLosPresupuestos());
        await c.query(await aplicarLaCompartida());
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });

    it("con una tarifa FRENA (55000) y no cambia nada", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const mundo = await crearMundo(c);
        const producto = await productoDeBase(c, mundo.empresa);
        await conAppDe(aparte.base, mundo, async (s) => {
          const t = randomUUID();
          acepta(
            await s.intentar(
              `insert into tarifa (id, empresa_id, sucursal_id, nombre, unidad_de_cobro, redondeo, creada_en, creada_por)
               values ($1, $2, $3, 'Rack', 'UNIDAD_NOCHE', 100, $4, $5)`,
              [t, mundo.empresa, mundo.sucursal, AHORA, mundo.persona],
            ),
          );
          acepta(
            await s.intentar(
              `insert into concepto_de_tarifa (id, empresa_id, sucursal_id, tarifa_id, producto_id, rol, cobro, incluido, cargado_en, cargado_por)
               values ($1, $2, $3, $4, $5, 'BASE', 'POR_ARMADO', false, $6, $7)`,
              [randomUUID(), mundo.empresa, mundo.sucursal, t, producto, AHORA, mundo.persona],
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
});
