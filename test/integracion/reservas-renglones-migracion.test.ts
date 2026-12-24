import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { TOPE_DE_CARACTERES_DEL_MOTIVO_DE_PRECIO } from "../../src/primitivas/texto/motivo-de-precio";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import { productoDeBase } from "./catalogo-apoyo";
import { comoEmpresa, crearBaseAparte } from "./entorno";
import { acepta, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import { crearEstadia, fallo } from "./reservas-estadia-cliente-apoyo";
import {
  aplicarLaNocheSinCargo,
  aplicarLosIncluidosCopiados,
  aplicarLosRenglones,
  revertirLaNocheSinCargo,
  revertirLosIncluidosCopiados,
  revertirLosRenglones,
  aplicarLaCompartida,
  revertirLaCompartida,
} from "./reservas-renglones-apoyo";
import { SesionDePrueba } from "./sesiones";

/**
 * La migración de los renglones pactados, por SQL directo con los roles reales: cada restricción y disparador, los permisos por columna, el aislamiento, que nada se borra y la reversión.
 * Previene: un precio que contradice a la estadía, una noche gratis sin motivo, dos precios vivos iguales, un renglón editado, datos de otra empresa a la vista y una reversión que descarta
 * precios acordados.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const HUELLA = "a".repeat(64);
const AHORA = "2026-12-11T12:00:00Z";

const fotoDelCatalogo = async (c: pg.Client): Promise<string> => {
  const consultas = [
    "select table_name, column_name, data_type, column_default from information_schema.columns where table_schema = 'public' order by 1, 2",
    "select tablename, indexdef from pg_indexes where schemaname = 'public' order by 1, 2",
    "select conrelid::regclass::text as t, conname, pg_get_constraintdef(oid) as d from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2",
    "select tgrelid::regclass::text as t, tgname, pg_get_triggerdef(oid) as d from pg_trigger where not tgisinternal order by 1, 2",
    "select p.proname, md5(p.prosrc) as h, p.proconfig::text as c, p.prosecdef from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1, 2",
    "select table_name, column_name, grantee, privilege_type from information_schema.column_privileges where table_schema = 'public' and grantee <> 'postgres' order by 1, 2, 3, 4",
  ];
  const r: unknown[] = [];
  for (const q of consultas) r.push((await c.query(q)).rows);
  return JSON.stringify(r);
};

describe.skipIf(base === null)("migración de renglones pactados (SQL directo)", () => {
  let aparte: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let mundo: Mundo;
  let otro: Mundo;
  let producto: string;
  let insumo: string;

  beforeAll(async () => {
    if (base === null) return;
    aparte = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: aparte.base.dueno });
    await dueno.connect();
    mundo = await crearMundo(dueno);
    otro = await crearMundo(dueno);
    producto = await productoDeBase(dueno, mundo.empresa);
    insumo = await productoDeBase(dueno, mundo.empresa, { clase: "INSUMO" });
  });
  afterAll(async () => {
    await dueno.end();
    await aparte.destruir();
  });

  type Renglon = Readonly<Record<string, unknown>>;
  const insertarPacto = (s: SesionDePrueba, estadiaId: string, extra: Renglon = {}) => {
    const fila = {
      id: randomUUID(),
      empresa_id: mundo.empresa,
      sucursal_id: mundo.sucursal,
      estadia_id: estadiaId,
      tipo: "PACTAR",
      huella: HUELLA,
      hecho_por: mundo.persona,
      hecho_en: AHORA,
      ...extra,
    };
    const columnas = Object.keys(fila);
    return s.intentar(
      `insert into pacto_de_precio (${columnas.join(",")}) values (${columnas.map((_, i) => `$${i + 1}`).join(",")}) returning id`,
      Object.values(fila),
    );
  };
  const insertarRenglon = (
    s: SesionDePrueba,
    estadiaId: string,
    pactoId: string,
    extra: Renglon = {},
  ) => {
    const fila = {
      empresa_id: mundo.empresa,
      sucursal_id: mundo.sucursal,
      estadia_id: estadiaId,
      pacto_id: pactoId,
      noche: "2026-12-20",
      producto_id: producto,
      cantidad: 1,
      importe: "100.00",
      origen: "MANUAL",
      ...extra,
    };
    const columnas = Object.keys(fila);
    return s.intentar(
      `insert into renglon_pactado (${columnas.join(",")}) values (${columnas.map((_, i) => `$${i + 1}`).join(",")}) returning id`,
      Object.values(fila),
    );
  };
  const idDe = (r: Awaited<ReturnType<SesionDePrueba["intentar"]>>): string => {
    acepta(r);
    return r.ok ? String(r.rows[0]?.["id"]) : "";
  };

  /** Una estadía con un pacto, todo en una transacción que se deshace al terminar. */
  const enUnaEstadia = (
    trabajo: (s: SesionDePrueba, estadiaId: string, pactoId: string) => Promise<void>,
  ) =>
    conAppDe(aparte.base, mundo, async (s) => {
      const estadiaId = await crearEstadia(s, mundo);
      acepta(
        await s.intentar("update estadia set importe_pactado = null where id = $1", [estadiaId]),
      );
      await trabajo(s, estadiaId, idDe(await insertarPacto(s, estadiaId)));
    });
  const alConfirmar = (s: SesionDePrueba) => s.intentar("set constraints all immediate");

  it("acepta un renglón coherente con la estadía", async () => {
    await enUnaEstadia(async (s, e, p) => {
      acepta(await insertarRenglon(s, e, p));
      acepta(await alConfirmar(s));
    });
  });

  it.each([
    ["importe negativo", { importe: "-1" }, "renglon_importe_ck"],
    [
      "motivo de cortesía con importe",
      { motivo_de_cortesia: "Prueba" },
      "renglon_cortesia_solo_en_cero_ck",
    ],
    ["cantidad cero", { cantidad: 0 }, "renglon_cantidad_ck"],
    ["clave desconocida", { clave_de_ocupacion: "BEBE" }, "renglon_clave_ck"],
    ["gratis sin motivo", { importe: "0" }, "renglon_gratis_con_motivo_ck"],
    ["tarifa sin valor", { origen: "TARIFA" }, "renglon_origen_ck"],
    ["origen desconocido", { origen: "OTRO" }, "renglon_origen_ck"],
  ])("rechaza %s", async (_nombre, extra, restriccion) => {
    await enUnaEstadia(async (s, e, p) => {
      expect(fallo(await insertarRenglon(s, e, p, extra))).toBe(restriccion);
    });
  });

  it("una noche en cero con motivo pasa; el concepto tiene que venderse; el motivo tiene el largo de la primitiva", async () => {
    await enUnaEstadia(async (s, e, p) => {
      acepta(await insertarRenglon(s, e, p, { importe: "0", motivo_de_cortesia: "Aniversario" }));
      expect(
        fallo(await insertarRenglon(s, e, p, { noche: "2026-12-21", producto_id: insumo })),
      ).toBe("renglon_producto_vendible");
      const largo = TOPE_DE_CARACTERES_DEL_MOTIVO_DE_PRECIO;
      acepta(
        await insertarRenglon(s, e, p, {
          noche: "2026-12-21",
          importe: "0",
          motivo_de_cortesia: "a".repeat(largo),
        }),
      );
      expect(
        fallo(
          await insertarRenglon(s, e, p, {
            noche: "2026-12-22",
            importe: "0",
            motivo_de_cortesia: "a".repeat(largo + 1),
          }),
        ),
      ).toBe("renglon_cortesia_ck");
      expect(fallo(await insertarPacto(s, e, { motivo: "a".repeat(largo + 1) }))).toBe(
        "pacto_motivo_ck",
      );
    });
  });

  it("dos renglones vigentes iguales no entran; anulado el primero, sí", async () => {
    await enUnaEstadia(async (s, e, p) => {
      const primero = idDe(await insertarRenglon(s, e, p));
      expect(fallo(await insertarRenglon(s, e, p))).toBe("renglon_vigente_uk");
      acepta(
        await s.intentar(
          "update renglon_pactado set estado = 'ANULADO', anulado_por_pacto_id = $2, motivo_de_anulacion = 'AJUSTE' where id = $1",
          [primero, p],
        ),
      );
      acepta(await insertarRenglon(s, e, p));
      expect(
        fallo(
          await s.intentar(
            "update renglon_pactado set motivo_de_anulacion = 'QUITADO' where id = $1",
            [primero],
          ),
        ),
      ).toBe("renglon_inmutable");
    });
  });

  it.each([
    ["una noche fuera de la estadía", { noche: "2026-12-23" }],
    ["una noche anterior a la entrada", { noche: "2026-12-19" }],
  ])("al confirmar rechaza %s", async (_nombre, extra) => {
    await enUnaEstadia(async (s, e, p) => {
      acepta(await insertarRenglon(s, e, p, extra));
      expect(fallo(await alConfirmar(s))).toMatch(/^(renglon|estadia)_precio_coherente$/);
    });
  });

  it("al confirmar rechaza un importe suelto junto a renglones, y renglones vivos en una estadía cancelada", async () => {
    await enUnaEstadia(async (s, e, p) => {
      acepta(await insertarRenglon(s, e, p));
      acepta(await s.intentar("update estadia set importe_pactado = '5' where id = $1", [e]));
      expect(fallo(await alConfirmar(s))).toMatch(/^(renglon|estadia)_precio_coherente$/);
    });
    await enUnaEstadia(async (s, e, p) => {
      acepta(await insertarRenglon(s, e, p));
      acepta(
        await s.intentar(
          "update estadia set estado = 'CANCELADA', cancelada_por = $2, cancelada_en = $3, motivo_de_cancelacion = 'x' where id = $1",
          [e, mundo.persona, AHORA],
        ),
      );
      acepta(
        await s.intentar(
          "update ocupacion_de_agenda set vigente = false, liberada_en = $2, motivo_de_liberacion = 'ESTADIA_CANCELADA' where estadia_id = $1",
          [e, AHORA],
        ),
      );
      expect(fallo(await alConfirmar(s))).toMatch(/^(renglon|estadia)_precio_coherente$/);
    });
  });

  it("la marca de «no dormida» solo vale desde la salida y con el huésped llegado, y se pone una vez", async () => {
    const marcar = (s: SesionDePrueba, renglonId: string, pactoId: string) =>
      s.intentar("update renglon_pactado set no_dormida_por_pacto_id = $2 where id = $1", [
        renglonId,
        pactoId,
      ]);
    const marcador = async (s: SesionDePrueba, estadiaId: string) =>
      idDe(
        await insertarPacto(s, estadiaId, {
          tipo: "NOCHES_NO_DORMIDAS",
          motivo: "Salida anticipada",
        }),
      );
    // Con un pacto de otro tipo no se marca ni nace marcada: la marca tiene que decir quién, cuándo y por qué.
    await enUnaEstadia(async (s, e, p) => {
      const r = idDe(await insertarRenglon(s, e, p));
      expect(fallo(await marcar(s, r, p))).toBe("renglon_marca_de_no_dormida");
      expect(
        fallo(await insertarRenglon(s, e, p, { noche: "2026-12-21", no_dormida_por_pacto_id: p })),
      ).toBe("renglon_marca_de_no_dormida");
    });
    // Reservada (no llegó): ninguna noche puede estar marcada.
    await enUnaEstadia(async (s, e, p) => {
      const r = idDe(await insertarRenglon(s, e, p));
      acepta(await marcar(s, r, await marcador(s, e)));
      expect(fallo(await alConfirmar(s))).toMatch(/^(renglon|estadia)_precio_coherente$/);
    });
    // Ya marcada: no se marca de nuevo ni se desmarca.
    await enUnaEstadia(async (s, e, p) => {
      const r = idDe(await insertarRenglon(s, e, p));
      acepta(await marcar(s, r, await marcador(s, e)));
      const otroPacto = await marcador(s, e);
      expect(fallo(await marcar(s, r, otroPacto))).toBe("renglon_inmutable");
      expect(
        fallo(
          await s.intentar(
            "update renglon_pactado set no_dormida_por_pacto_id = null where id = $1",
            [r],
          ),
        ),
      ).toBe("renglon_inmutable");
    });
  });

  it("la persona es la del contexto; la huella tiene forma y ajustar o quitar exigen motivo", async () => {
    await enUnaEstadia(async (s, e) => {
      expect(fallo(await insertarPacto(s, e, { hecho_por: otro.persona }))).toBe(
        "pacto_persona_del_contexto",
      );
      expect(fallo(await insertarPacto(s, e, { huella: "x" }))).toBe("pacto_huella_ck");
      expect(fallo(await insertarPacto(s, e, { tipo: "AJUSTAR" }))).toBe(
        "pacto_motivo_obligatorio_ck",
      );
    });
  });

  it("los permisos son por columna: ni estado al insertar, ni marca de cuenta, ni editar el importe, ni borrar", async () => {
    await enUnaEstadia(async (s, e, p) => {
      expect(fallo(await insertarRenglon(s, e, p, { estado: "VIGENTE" }))).toBe("42501");
      expect(fallo(await insertarRenglon(s, e, p, { liquidacion_id: randomUUID() }))).toBe("42501");
      const r = idDe(await insertarRenglon(s, e, p));
      expect(
        fallo(await s.intentar("update renglon_pactado set importe = 1 where id = $1", [r])),
      ).toBe("42501");
      expect(
        fallo(await s.intentar("update pacto_de_precio set motivo = 'x' where id = $1", [p])),
      ).toBe("42501");
      expect(fallo(await s.intentar("delete from renglon_pactado where id = $1", [r]))).toBe(
        "42501",
      );
    });
  });

  it("un cero sin motivo solo entra en la copia de un concepto incluido", async () => {
    await enUnaEstadia(async (s, e, p) => {
      const cero = (extra: Renglon) =>
        insertarRenglon(s, e, p, { importe: "0", origen: "PACTADO", ...extra });
      for (const extra of [
        { clave_de_ocupacion: null },
        { clave_de_ocupacion: "ADULTOS" },
        { clave_de_ocupacion: "INCLUIDO", origen: "MANUAL" },
      ]) {
        expect(fallo(await cero(extra))).toBe("renglon_gratis_con_motivo_ck");
      }
      // El incluido acompaña a algo que cobra: sola, la noche quedaría gratis (0247).
      acepta(await insertarRenglon(s, e, p, { clave_de_ocupacion: "ARMADO" }));
      acepta(await cero({ clave_de_ocupacion: "INCLUIDO" }));
      acepta(await cero({ clave_de_ocupacion: "MENOR_INCLUIDO" }));
      acepta(await alConfirmar(s));
    });
  });

  it("sobre una base con renglones la 0227 no invalida ninguno, y no se revierte si ya hay incluidos copiados", async () => {
    const conDatos = await crearBaseAparte(base as NonNullable<typeof base>);
    const c = new pg.Client({ connectionString: conDatos.base.dueno });
    await c.connect();
    try {
      const m = await crearMundo(c);
      const concepto = await productoDeBase(c, m.empresa);
      // Se vuelve a la base de antes de la 0227 y se cargan filas como las que ya podrían existir.
      await c.query(await revertirLosIncluidosCopiados());
      const s = await SesionDePrueba.abrir(
        conDatos.base,
        "pedernal_app",
        comoEmpresa(empresaId(m.empresa), personaId(m.persona)),
      );
      const fila = {
        empresa_id: m.empresa,
        sucursal_id: m.sucursal,
        producto_id: concepto,
        hecho_por: m.persona,
      };
      let estadiaId = "";
      let pactoId = "";
      const cargar = async (noche: string, extra: Renglon) =>
        insertarRenglon(s, estadiaId, pactoId, {
          empresa_id: fila.empresa_id,
          sucursal_id: fila.sucursal_id,
          producto_id: concepto,
          noche,
          ...extra,
        });
      try {
        estadiaId = await crearEstadia(s, m);
        acepta(
          await s.intentar("update estadia set importe_pactado = null where id = $1", [estadiaId]),
        );
        pactoId = idDe(
          await insertarPacto(s, estadiaId, {
            empresa_id: fila.empresa_id,
            sucursal_id: fila.sucursal_id,
            hecho_por: fila.hecho_por,
          }),
        );
        acepta(await cargar("2026-12-20", {}));
        acepta(await cargar("2026-12-21", { importe: "0", motivo_de_cortesia: "Aniversario" }));
        expect((await s.confirmar()).ok).toBe(true);
      } finally {
        await s.cerrar();
      }
      const contar = async () =>
        (await c.query<{ n: string }>("select count(*) as n from renglon_pactado")).rows[0]?.n;
      await c.query(await aplicarLosIncluidosCopiados());
      expect(await contar()).toBe("2");
      await expect(c.query(await aplicarLosIncluidosCopiados())).rejects.toThrow(
        "ya está aplicada",
      );
      // Con una copia de un incluido, volver atrás frena.
      await c.query(
        `insert into renglon_pactado (empresa_id, sucursal_id, estadia_id, pacto_id, noche, producto_id, clave_de_ocupacion, cantidad, importe, origen)
         values ($1, $2, $3, $4, '2026-12-20', $5, 'INCLUIDO', 1, 0, 'PACTADO')`,
        [m.empresa, m.sucursal, estadiaId, pactoId, concepto],
      );
      await expect(c.query(await revertirLosIncluidosCopiados())).rejects.toThrow("no se revierte");
      expect(await contar()).toBe("3");
    } finally {
      await c.end();
      await conDatos.destruir();
    }
  });

  describe("0247: ninguna noche queda en cero sin motivo de cortesía", () => {
    const REGLA = "renglon_noche_sin_cargo";
    const incluido = { importe: "0", origen: "PACTADO", clave_de_ocupacion: "INCLUIDO" };
    const anular = (s: SesionDePrueba, renglonId: string, pactoId: string) =>
      s.intentar(
        "update renglon_pactado set estado = 'ANULADO', anulado_por_pacto_id = $2, motivo_de_anulacion = 'QUITADO' where id = $1",
        [renglonId, pactoId],
      );

    it("un alta directa de solo el incluido no confirma", async () => {
      await enUnaEstadia(async (s, e, p) => {
        acepta(await insertarRenglon(s, e, p, incluido));
        expect(fallo(await alConfirmar(s))).toBe(REGLA);
      });
    });

    it("anular directo lo cobrado y dejar el incluido no confirma; anular los dos, sí", async () => {
      await enUnaEstadia(async (s, e, p) => {
        const cobrado = idDe(await insertarRenglon(s, e, p));
        const gratis = idDe(await insertarRenglon(s, e, p, incluido));
        acepta(await alConfirmar(s));
        acepta(await s.intentar("set constraints all deferred"));
        acepta(await anular(s, cobrado, p));
        acepta(await anular(s, gratis, p));
        acepta(await alConfirmar(s));
      });
      await enUnaEstadia(async (s, e, p) => {
        const cobrado = idDe(await insertarRenglon(s, e, p));
        acepta(await insertarRenglon(s, e, p, incluido));
        acepta(await anular(s, cobrado, p));
        expect(fallo(await alConfirmar(s))).toBe(REGLA);
      });
    });

    it("con la cortesía dada la noche en cero confirma, aunque además tenga el incluido", async () => {
      await enUnaEstadia(async (s, e, p) => {
        acepta(await insertarRenglon(s, e, p, { importe: "0", motivo_de_cortesia: "Aniversario" }));
        acepta(await insertarRenglon(s, e, p, incluido));
        acepta(await alConfirmar(s));
      });
    });

    it("dos personas a la vez, cada una anulando un cobrado distinto: la segunda no deja la noche en cero", async () => {
      const propia = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: propia.base.dueno });
      await c.connect();
      const abrir = (m: Mundo) =>
        SesionDePrueba.abrir(
          propia.base,
          "pedernal_app",
          comoEmpresa(empresaId(m.empresa), personaId(m.persona)),
        );
      try {
        const m = await crearMundo(c);
        const concepto = await productoDeBase(c, m.empresa);
        const comun = {
          empresa_id: m.empresa,
          sucursal_id: m.sucursal,
          producto_id: concepto,
        };
        const carga = await abrir(m);
        const estadiaId = await crearEstadia(carga, m);
        acepta(
          await carga.intentar("update estadia set importe_pactado = null where id = $1", [
            estadiaId,
          ]),
        );
        const pactoId = idDe(
          await insertarPacto(carga, estadiaId, {
            empresa_id: m.empresa,
            sucursal_id: m.sucursal,
            hecho_por: m.persona,
          }),
        );
        const poner = async (extra: Renglon) =>
          idDe(await insertarRenglon(carga, estadiaId, pactoId, { ...comun, ...extra }));
        const uno = await poner({ clave_de_ocupacion: "ADULTOS" });
        const dos = await poner({ clave_de_ocupacion: "MENOR" });
        await poner(incluido);
        expect((await carga.confirmar()).ok).toBe(true);
        await carga.cerrar();
        const a = await abrir(m);
        const b = await abrir(m);
        try {
          acepta(await anular(a, uno, pactoId));
          acepta(await anular(b, dos, pactoId));
          const resultados = await Promise.all([a.confirmar(), b.confirmar()]);
          expect(resultados.filter((r) => r.ok)).toHaveLength(1);
        } finally {
          await a.cerrar();
          await b.cerrar();
        }
        const vivos = await c.query<{ n: string }>(
          "select count(*) as n from renglon_pactado where estado = 'VIGENTE' and importe > 0",
        );
        expect(vivos.rows[0]?.n).toBe("1");
      } finally {
        await c.end();
        await propia.destruir();
      }
    });

    it("se revierte sin tocar datos, y no se aplica sobre una base que ya tiene una noche así", async () => {
      const propia = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: propia.base.dueno });
      await c.connect();
      try {
        const antes = await fotoDelCatalogo(c);
        await c.query(await revertirLaNocheSinCargo());
        await expect(c.query(await revertirLaNocheSinCargo())).rejects.toThrow("no está aplicada");
        const m = await crearMundo(c);
        const concepto = await productoDeBase(c, m.empresa);
        const s = await SesionDePrueba.abrir(
          propia.base,
          "pedernal_app",
          comoEmpresa(empresaId(m.empresa), personaId(m.persona)),
        );
        try {
          const estadiaId = await crearEstadia(s, m);
          acepta(
            await s.intentar("update estadia set importe_pactado = null where id = $1", [
              estadiaId,
            ]),
          );
          const de = { empresa_id: m.empresa, sucursal_id: m.sucursal };
          const pactoId = idDe(await insertarPacto(s, estadiaId, { ...de, hecho_por: m.persona }));
          acepta(
            await insertarRenglon(s, estadiaId, pactoId, {
              ...de,
              producto_id: concepto,
              ...incluido,
            }),
          );
          expect((await s.confirmar()).ok).toBe(true);
        } finally {
          await s.cerrar();
        }
        await expect(c.query(await aplicarLaNocheSinCargo())).rejects.toThrow("no se aplica");
        await c.query("set session_replication_role = replica");
        await c.query("delete from renglon_pactado");
        await c.query("set session_replication_role = origin");
        await c.query(await aplicarLaNocheSinCargo());
        await expect(c.query(await aplicarLaNocheSinCargo())).rejects.toThrow("ya está aplicada");
        // La reversión borra la fila del registro: se vuelve a comparar el catálogo, no el registro.
        expect(await fotoDelCatalogo(c)).toBe(antes);
      } finally {
        await c.end();
        await propia.destruir();
      }
    });
  });

  it("ningún otro rol lee las tablas, y la RLS está activa y forzada", async () => {
    const roles = await dueno.query<{ rol: string; tabla: string }>(
      `select grantee as rol, table_name as tabla from information_schema.role_table_grants
        where table_name in ('pacto_de_precio', 'renglon_pactado') and grantee <> current_user and grantee not in ('pedernal_app', 'pedernal_respaldo')`,
    );
    expect(roles.rows).toEqual([]);
    const rls = await dueno.query<{ n: string }>(
      "select count(*) as n from pg_class where relname in ('pacto_de_precio', 'renglon_pactado') and relrowsecurity and relforcerowsecurity",
    );
    expect(rls.rows[0]?.n).toBe("2");
  });

  it("otra empresa no ve ni escribe los renglones, y ni el dueño los borra", async () => {
    const s = await SesionDePrueba.abrir(
      aparte.base,
      "pedernal_app",
      comoEmpresa(empresaId(mundo.empresa), personaId(mundo.persona)),
    );
    let e = "";
    try {
      e = await crearEstadia(s, mundo);
      acepta(await s.intentar("update estadia set importe_pactado = null where id = $1", [e]));
      acepta(await insertarRenglon(s, e, idDe(await insertarPacto(s, e))));
      expect((await s.confirmar()).ok).toBe(true);
    } finally {
      await s.cerrar();
    }
    await conAppDe(aparte.base, otro, async (ajena) => {
      const visto = await ajena.intentar("select id from renglon_pactado where estadia_id = $1", [
        e,
      ]);
      acepta(visto);
      expect(visto.ok && visto.rows).toEqual([]);
      expect((await insertarPacto(ajena, e)).ok).toBe(false);
    });
    await expect(dueno.query("delete from renglon_pactado")).rejects.toThrow();
    await expect(dueno.query("truncate renglon_pactado")).rejects.toThrow();
    await expect(dueno.query("delete from pacto_de_precio")).rejects.toThrow();

    // Con datos, la reversión FRENA y no cambia nada.
    const antes = await fotoDelCatalogo(dueno);
    const reversion = await revertirLosRenglones();
    await expect(dueno.query(reversion)).rejects.toThrow("no se revierte sin decisión del dueño");
    expect(await fotoDelCatalogo(dueno)).toBe(antes);
  });

  it("sin datos la reversión quita todo y la migración se puede volver a aplicar; repetirla avisa", async () => {
    const limpia = await crearBaseAparte(base as NonNullable<typeof base>);
    const c = new pg.Client({ connectionString: limpia.base.dueno });
    await c.connect();
    try {
      const conTodo = await fotoDelCatalogo(c);
      const reversion = await revertirLosRenglones();
      await c.query(await revertirLaCompartida());
      await c.query(reversion);
      const sin = await c.query<{ t: string | null }>("select to_regclass('renglon_pactado') as t");
      expect(sin.rows[0]?.t).toBeNull();
      await expect(c.query(reversion)).rejects.toThrow("no está aplicada");
      await c.query(await aplicarLosRenglones());
      await c.query(await aplicarLaCompartida());
      expect(await fotoDelCatalogo(c)).toBe(conTodo);
    } finally {
      await c.end();
      await limpia.destruir();
    }
  });
});
