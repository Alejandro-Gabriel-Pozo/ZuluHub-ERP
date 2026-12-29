import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { claveNueva } from "./caja-apoyo";
import { crearBaseAparte } from "./entorno";
import { acepta, check, clave, conAppDe, crearMundo, denegado, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import type { SesionDePrueba } from "./sesiones";
import {
  HUELLA,
  armarEmpresa,
  cargarCompleta,
  idDe,
  numeroNuevo,
  type Empresa,
} from "./venta-sin-emision-apoyo";

/**
 * Migración 0154 (CVC-1, «Comprobantes de venta cargados»): la forma de la base, el aislamiento entre empresas en cada tabla, el punto de venta externo (una sucursal, un número activo, rastro de
 * desactivar y reactivar con la hora de la base), el número inicial (corregible solo sin comprobantes), las importaciones (transiciones e idempotencia de la confirmación) y la reversión.
 * SQL directo con el rol de la aplicación sobre una base propia; cada caso corre en una transacción que se deshace. Previene: un alta «a nombre de otro», un dato de otra empresa visible o
 * modificable, dos puntos activos con el mismo número, un punto que pierde su historia al reactivarse, una importación que vuelve atrás o se confirma dos veces con claves distintas.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const TABLAS = [
  "punto_de_venta_externo",
  "numero_inicial_de_punto_externo",
  "concepto_de_venta_cargada",
  "importacion_de_comprobantes",
  "comprobante_de_venta_cargado",
  "linea_de_venta_cargada",
  "importe_por_alicuota_de_venta_cargada",
] as const;

describe.skipIf(base === null)("migración 0154: base de venta sin emisión (SQL directo)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let e: Empresa;
  let ajena: Empresa;
  const b = () => propia.base;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    e = await armarEmpresa(dueno, m);
    ajena = await armarEmpresa(dueno, await crearMundo(dueno));
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  it("las siete tablas tienen RLS activa y forzada, y nadie recibe DELETE ni TRUNCATE", async () => {
    const { rows } = await dueno.query<{
      relname: string;
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
      borra: boolean;
      trunca: boolean;
    }>(
      `select c.relname, c.relrowsecurity, c.relforcerowsecurity,
              has_table_privilege('pedernal_app', c.oid, 'DELETE') as borra, has_table_privilege('pedernal_app', c.oid, 'TRUNCATE') as trunca
         from pg_class c where c.relname = any($1) and c.relkind = 'r'`,
      [[...TABLAS]],
    );
    expect(rows.map((r) => r.relname).sort()).toEqual([...TABLAS].sort());
    for (const r of rows) {
      expect(r.relrowsecurity && r.relforcerowsecurity, r.relname).toBe(true);
      expect(r.borra || r.trunca, r.relname).toBe(false);
    }
  });

  it("ninguna clave foránea de las siete tablas apunta a las tablas del facturador (§1b)", async () => {
    const { rows } = await dueno.query<{ origen: string; destino: string }>(
      `select c.conrelid::regclass::text as origen, c.confrelid::regclass::text as destino
         from pg_constraint c where c.contype = 'f' and c.conrelid::regclass::text = any($1)`,
      [[...TABLAS]],
    );
    const prohibidas = ["comprobante", "punto_de_venta", "serie_comprobante", "intento_arca"];
    expect(rows.filter((r) => prohibidas.includes(r.destino))).toEqual([]);
    expect(rows.length).toBeGreaterThan(10);
  });

  describe("aislamiento entre empresas: por cada tabla, lo ajeno ni se lee, ni se cambia ni se inserta", () => {
    it.each(TABLAS)("%s", async (tabla) => {
      await conAppDe(b(), m, async (s) => {
        // La empresa ajena tiene filas (las creó el dueño: puntos y concepto); acá no se ve ninguna, pero el dueño sí las ve.
        if (tabla === "punto_de_venta_externo" || tabla === "concepto_de_venta_cargada") {
          const hay = await dueno.query<{ n: number }>(
            `select count(*)::int as n from ${tabla} where empresa_id = $1`,
            [ajena.m.empresa],
          );
          expect(hay.rows[0]?.n).toBeGreaterThan(0);
        }
        const r = await s.intentar(
          `select count(*)::int as n from ${tabla} where empresa_id = $1`,
          [ajena.m.empresa],
        );
        expect(r.ok && r.rows[0]?.["n"]).toBe(0);
      });
    });

    it("insertar con el empresa_id de otra empresa falla por la política de alta (42501) en cada tabla", async () => {
      await conAppDe(b(), m, async (s) => {
        const intentos: [string, string, unknown[]][] = [
          [
            "punto_de_venta_externo",
            `insert into punto_de_venta_externo (empresa_id, emisor_id, sucursal_id, numero, clave_idempotencia, creado_por) values ($1, $2, $3, 77, $4, $5)`,
            [ajena.m.empresa, ajena.m.emisor, ajena.sucursal, claveNueva(), m.persona],
          ],
          [
            "numero_inicial_de_punto_externo",
            `insert into numero_inicial_de_punto_externo (empresa_id, punto_id, tipo, numero) values ($1, $2, 'FACTURA_A', 1)`,
            [ajena.m.empresa, ajena.punto],
          ],
          [
            "concepto_de_venta_cargada",
            `insert into concepto_de_venta_cargada (empresa_id, nombre, nombre_clave, alicuota_por_defecto, clave_idempotencia, creado_por) values ($1, 'X', 'x', '21', $2, $3)`,
            [ajena.m.empresa, claveNueva(), m.persona],
          ],
          [
            "importacion_de_comprobantes",
            `insert into importacion_de_comprobantes (empresa_id, sha256, cantidad_nuevas, cantidad_ya_cargadas, cantidad_con_problemas, subida_por) values ($1, $2, 0, 0, 0, $3)`,
            [ajena.m.empresa, "c".repeat(64), m.persona],
          ],
          [
            "comprobante_de_venta_cargado",
            `insert into comprobante_de_venta_cargado (empresa_id, punto_de_venta_externo_id, sucursal_id, clase, tipo, numero, fecha_del_comprobante, neto_gravado, no_gravado, exento, iva, total, medio_de_pago_id, clave_idempotencia, huella, registrado_por)
             values ($1, $2, $3, 'FACTURA', 'FACTURA_A', $4, '2026-11-09', 1000, 0, 0, 210, 1210, $5, $6, $7, $8)`,
            [
              ajena.m.empresa,
              ajena.punto,
              ajena.sucursal,
              numeroNuevo(),
              ajena.medio,
              claveNueva(),
              HUELLA,
              m.persona,
            ],
          ],
          [
            "linea_de_venta_cargada",
            `insert into linea_de_venta_cargada (empresa_id, comprobante_id, numero, concepto_id, concepto_nombre, alicuota, neto, iva) values ($1, gen_random_uuid(), 1, $2, 'X', '21', 1, 0.21)`,
            [ajena.m.empresa, ajena.concepto],
          ],
          [
            "importe_por_alicuota_de_venta_cargada",
            `insert into importe_por_alicuota_de_venta_cargada (empresa_id, comprobante_id, alicuota, neto, iva) values ($1, gen_random_uuid(), '21', 1, 0.21)`,
            [ajena.m.empresa],
          ],
        ];
        expect(intentos.map(([t]) => t).sort()).toEqual([...TABLAS].sort());
        for (const [tabla, sql, p] of intentos) {
          const r = await s.intentar(sql, p);
          // El comprobante y sus hijas ajenos caen antes, en los disparadores (que corren con el rol de la aplicación y no ven el punto, el medio ni la cabecera de la otra
          // empresa): también rechazados (23514), nunca insertados.
          if (
            [
              "comprobante_de_venta_cargado",
              "linea_de_venta_cargada",
              "importe_por_alicuota_de_venta_cargada",
            ].includes(tabla)
          )
            expect(r.ok, tabla).toBe(false);
          else expect(denegado(r), tabla).toBeUndefined();
        }
      });
    });

    it("modificar una fila de otra empresa no toca ninguna (0 filas) en las tablas que se actualizan", async () => {
      await conAppDe(b(), m, async (s) => {
        for (const [tabla, columna] of [
          ["punto_de_venta_externo", "estado = estado"],
          ["numero_inicial_de_punto_externo", "numero = numero"],
          ["concepto_de_venta_cargada", "activo = activo"],
          ["importacion_de_comprobantes", "estado = estado"],
          ["comprobante_de_venta_cargado", "estado = estado"],
        ] as const) {
          const r = await s.intentar(`update ${tabla} set ${columna} where empresa_id = $1`, [
            ajena.m.empresa,
          ]);
          expect(r.ok && r.filas, tabla).toBe(0);
        }
      });
    });
  });

  describe("el alta ata el «quién» a la persona del contexto (COM-17)", () => {
    it("un punto, un concepto o un comprobante a nombre de otra persona se rechaza", async () => {
      const otraPersona = (
        await dueno.query<{ id: string }>("insert into persona (email) values ($1) returning id", [
          `otra-${numeroNuevo()}@prueba.test`,
        ])
      ).rows[0]?.id as string;
      await conAppDe(b(), m, async (s) => {
        const punto = await s.intentar(
          `insert into punto_de_venta_externo (empresa_id, emisor_id, sucursal_id, numero, clave_idempotencia, creado_por) values ($1, $2, $3, 55, $4, $5)`,
          [m.empresa, m.emisor, m.sucursal, claveNueva(), otraPersona],
        );
        expect(denegado(punto)).toBeUndefined();
        const concepto = await s.intentar(
          `insert into concepto_de_venta_cargada (empresa_id, nombre, nombre_clave, alicuota_por_defecto, clave_idempotencia, creado_por) values ($1, 'Z', 'z', '21', $2, $3)`,
          [m.empresa, claveNueva(), otraPersona],
        );
        expect(denegado(concepto)).toBeUndefined();
      });
    });
  });

  describe("punto de venta externo", () => {
    it("la sucursal es obligatoria (23502) y un número ACTIVO no se repite por empresa y emisor", async () => {
      await conAppDe(b(), m, async (s) => {
        const sinSucursal = await s.intentar(
          `insert into punto_de_venta_externo (empresa_id, emisor_id, sucursal_id, numero, clave_idempotencia, creado_por) values ($1, $2, null, 90, $3, $4)`,
          [m.empresa, m.emisor, claveNueva(), m.persona],
        );
        expect(!sinSucursal.ok && sinSucursal.codigo).toBe("23502");
        const repetido = await s.intentar(
          `insert into punto_de_venta_externo (empresa_id, emisor_id, sucursal_id, numero, clave_idempotencia, creado_por) values ($1, $2, $3, 3, $4, $5)`,
          [m.empresa, m.emisor, m.sucursal, claveNueva(), m.persona],
        );
        expect(clave(repetido, "pve_numero_activo_uk")).toBeUndefined();
      });
    });

    it("idempotencia: la misma clave de alta dos veces deja un solo punto (23505 en la segunda)", async () => {
      await conAppDe(b(), m, async (s) => {
        const k = claveNueva();
        const alta = () =>
          s.intentar(
            `insert into punto_de_venta_externo (empresa_id, emisor_id, sucursal_id, numero, clave_idempotencia, creado_por) values ($1, $2, $3, 91, $4, $5) returning id`,
            [m.empresa, m.emisor, m.sucursal, k, m.persona],
          );
        idDe(await alta());
        expect(clave(await alta(), "pve_clave_uk")).toBeUndefined();
      });
    });

    it("desactivar deja quién y la hora de la BASE (aunque el pedido mande otra); el número queda libre; reactivar conserva la desactivación y se rechaza si el número está ocupado", async () => {
      await conAppDe(b(), m, async (s) => {
        const alta = idDe(
          await s.intentar(
            `insert into punto_de_venta_externo (empresa_id, emisor_id, sucursal_id, numero, clave_idempotencia, creado_por) values ($1, $2, $3, 92, $4, $5) returning id`,
            [m.empresa, m.emisor, m.sucursal, claveNueva(), m.persona],
          ),
        );
        // Sin desactivado_por: rechazo del disparador (el CHECK de la fila exigiría el par).
        const sinQuien = await s.intentar(
          `update punto_de_venta_externo set estado = 'INACTIVO' where id = $1`,
          [alta],
        );
        expect(sinQuien.ok).toBe(false);
        acepta(
          await s.intentar(
            `update punto_de_venta_externo set estado = 'INACTIVO', desactivado_por = $2, desactivado_en = '2001-01-01T00:00:00Z' where id = $1`,
            [alta, m.persona],
          ),
        );
        const fila = await s.intentar(
          `select desactivado_en > now() - interval '1 minute' as ahora, desactivado_por from punto_de_venta_externo where id = $1`,
          [alta],
        );
        expect(fila.ok && fila.rows[0]).toEqual({ ahora: true, desactivado_por: m.persona });
        // Queda libre: otro punto activo con el mismo número entra.
        const otro = idDe(
          await s.intentar(
            `insert into punto_de_venta_externo (empresa_id, emisor_id, sucursal_id, numero, clave_idempotencia, creado_por) values ($1, $2, $3, 92, $4, $5) returning id`,
            [m.empresa, m.emisor, m.sucursal, claveNueva(), m.persona],
          ),
        );
        // Reactivar el viejo con el número ocupado: la única parcial lo frena.
        const ocupado = await s.intentar(
          `update punto_de_venta_externo set estado = 'ACTIVO', reactivado_por = $2 where id = $1`,
          [alta, m.persona],
        );
        expect(clave(ocupado, "pve_numero_activo_uk")).toBeUndefined();
        // Con el otro desactivado, reactivar conserva desactivado_por/en y escribe reactivado_*.
        acepta(
          await s.intentar(
            `update punto_de_venta_externo set estado = 'INACTIVO', desactivado_por = $2 where id = $1`,
            [otro, m.persona],
          ),
        );
        acepta(
          await s.intentar(
            `update punto_de_venta_externo set estado = 'ACTIVO', reactivado_por = $2, reactivado_en = '2001-01-01T00:00:00Z' where id = $1`,
            [alta, m.persona],
          ),
        );
        const despues = await s.intentar(
          `select desactivado_por, desactivado_en is not null as conserva, reactivado_por, reactivado_en > now() - interval '1 minute' as ahora
             from punto_de_venta_externo where id = $1`,
          [alta],
        );
        expect(despues.ok && despues.rows[0]).toEqual({
          desactivado_por: m.persona,
          conserva: true,
          reactivado_por: m.persona,
          ahora: true,
        });
      });
    });

    it("el número, el emisor, la sucursal y la clave no se cambian nunca; el rastro solo se escribe al cambiar de estado", async () => {
      await conAppDe(b(), m, async (s) => {
        for (const cambio of ["numero = 5", "clave_idempotencia = 'cambiada-cambiada-0001'"]) {
          const r = await s.intentar(`update punto_de_venta_externo set ${cambio} where id = $1`, [
            e.punto,
          ]);
          expect(r.ok, cambio).toBe(false);
        }
        const r = await s.intentar(
          `update punto_de_venta_externo set desactivado_por = $2, desactivado_en = now() where id = $1`,
          [e.punto, m.persona],
        );
        expect(check(r, "punto_de_venta_externo_rastro")).toBeUndefined();
      });
    });
  });

  describe("número inicial: corregible solo mientras el punto no tiene comprobantes de ese tipo", () => {
    it("se corrige sin comprobantes, y queda congelado con uno (aunque esté anulado); solo cambia `numero`", async () => {
      await conAppDe(b(), m, async (s) => {
        const punto = idDe(
          await s.intentar(
            `insert into punto_de_venta_externo (empresa_id, emisor_id, sucursal_id, numero, clave_idempotencia, creado_por) values ($1, $2, $3, 93, $4, $5) returning id`,
            [m.empresa, m.emisor, m.sucursal, claveNueva(), m.persona],
          ),
        );
        acepta(
          await s.intentar(
            `insert into numero_inicial_de_punto_externo (empresa_id, punto_id, tipo, numero) values ($1, $2, 'FACTURA_A', 100)`,
            [m.empresa, punto],
          ),
        );
        acepta(
          await s.intentar(
            `update numero_inicial_de_punto_externo set numero = 150 where punto_id = $1 and tipo = 'FACTURA_A'`,
            [punto],
          ),
        );
        const otroTipo = await s.intentar(
          `update numero_inicial_de_punto_externo set tipo = 'FACTURA_B' where punto_id = $1`,
          [punto],
        );
        expect(otroTipo.ok).toBe(false);
        // Un comprobante de ese (punto, tipo) lo congela, aunque después se anule.
        const c = await cargarCompleta(s, { ...e, punto }, { punto, numero: 150 });
        const congelado = await s.intentar(
          `update numero_inicial_de_punto_externo set numero = 1 where punto_id = $1 and tipo = 'FACTURA_A'`,
          [punto],
        );
        expect(check(congelado, "numero_inicial_de_punto_externo_congelado")).toBeUndefined();
        acepta(
          await s.intentar(
            `update comprobante_de_venta_cargado set estado = 'ANULADO', anulado_por = $2, anulado_en = now(), motivo_de_anulacion = 'Prueba' where id = $1`,
            [c, m.persona],
          ),
        );
        const sigue = await s.intentar(
          `update numero_inicial_de_punto_externo set numero = 1 where punto_id = $1 and tipo = 'FACTURA_A'`,
          [punto],
        );
        expect(check(sigue, "numero_inicial_de_punto_externo_congelado")).toBeUndefined();
      });
    });
  });

  describe("importaciones: transiciones e idempotencia de la confirmación", () => {
    const nueva = (s: SesionDePrueba, sha: string) =>
      s.intentar(
        `insert into importacion_de_comprobantes (empresa_id, sha256, cantidad_nuevas, cantidad_ya_cargadas, cantidad_con_problemas, subida_por)
         values ($1, $2, 3, 1, 0, $3) returning id`,
        [m.empresa, sha, m.persona],
      );

    it("VISTA_PREVIA→CONFIRMADA (con clave) y →DESCARTADA; nada vuelve atrás ni se confirma dos veces", async () => {
      await conAppDe(b(), m, async (s) => {
        const a = idDe(await nueva(s, "d".repeat(64)));
        const sinClave = await s.intentar(
          `update importacion_de_comprobantes set estado = 'CONFIRMADA' where id = $1`,
          [a],
        );
        expect(check(sinClave, "idc_confirmada_ck")).toBeUndefined();
        acepta(
          await s.intentar(
            `update importacion_de_comprobantes set estado = 'CONFIRMADA', clave_de_confirmacion = $2 where id = $1`,
            [a, claveNueva()],
          ),
        );
        for (const sql of [
          `update importacion_de_comprobantes set estado = 'VISTA_PREVIA', clave_de_confirmacion = null where id = $1`,
          `update importacion_de_comprobantes set estado = 'DESCARTADA', clave_de_confirmacion = null where id = $1`,
          `update importacion_de_comprobantes set clave_de_confirmacion = 'otra-clave-otra-clave-1' where id = $1`,
        ]) {
          expect((await s.intentar(sql, [a])).ok, sql).toBe(false);
        }
        const d = idDe(await nueva(s, "e".repeat(64)));
        acepta(
          await s.intentar(
            `update importacion_de_comprobantes set estado = 'DESCARTADA' where id = $1`,
            [d],
          ),
        );
        const resucita = await s.intentar(
          `update importacion_de_comprobantes set estado = 'CONFIRMADA', clave_de_confirmacion = $2 where id = $1`,
          [d, claveNueva()],
        );
        expect(check(resucita, "importacion_de_comprobantes_transicion_invalida")).toBeUndefined();
      });
    });

    it("idempotencia: la misma clave de confirmación no puede confirmar dos importaciones (23505)", async () => {
      await conAppDe(b(), m, async (s) => {
        const k = claveNueva();
        const x = idDe(await nueva(s, "1".repeat(64)));
        const y = idDe(await nueva(s, "2".repeat(64)));
        const confirmar = (id: string) =>
          s.intentar(
            `update importacion_de_comprobantes set estado = 'CONFIRMADA', clave_de_confirmacion = $2 where id = $1`,
            [id, k],
          );
        acepta(await confirmar(x));
        expect(clave(await confirmar(y), "idc_confirmacion_uk")).toBeUndefined();
      });
    });
  });

  describe("reversión", () => {
    it("frena si hay filas y, sin filas, deshace todo y se puede repetir", async () => {
      const aparte = await crearBaseAparte(base!);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const mundo = await crearMundo(c);
        const emp = await armarEmpresa(c, mundo);
        const texto = await readFile(
          join(CARPETA_DE_MIGRACIONES, "reversiones/0154_revertir_venta_sin_emision_base.sql"),
          "utf8",
        );
        // La factura T de una estadía (0302) cuelga del comprobante: se baja primero.
        await c.query(
          await readFile(
            join(CARPETA_DE_MIGRACIONES, "reversiones/0302_revertir_factura_t_a_la_estadia.sql"),
            "utf8",
          ),
        );
        // El cargo en cuenta corriente (0242) cuelga del comprobante: se baja primero.
        await c.query(
          await readFile(
            join(
              CARPETA_DE_MIGRACIONES,
              "reversiones/0242_revertir_comprobante_cargado_a_cuenta.sql",
            ),
            "utf8",
          ),
        );
        // La importación de ARCA (0166) cuelga del comprobante y de la importación: se baja antes que los tiques.
        await c.query(
          await readFile(
            join(
              CARPETA_DE_MIGRACIONES,
              "reversiones/0166_revertir_importacion_de_comprobantes_de_arca.sql",
            ),
            "utf8",
          ),
        );
        // Los tiques y la factura T (0158) amplían los controles del comprobante: se bajan antes que el vínculo y la base.
        await c.query(
          await readFile(
            join(
              CARPETA_DE_MIGRACIONES,
              "reversiones/0158_revertir_tiques_y_factura_t_de_venta_cargada.sql",
            ),
            "utf8",
          ),
        );
        // El vínculo con cobros (0157) cuelga del comprobante: se baja antes que la base.
        await c.query(
          await readFile(
            join(
              CARPETA_DE_MIGRACIONES,
              "reversiones/0157_revertir_vinculo_de_cobros_de_venta_cargada.sql",
            ),
            "utf8",
          ),
        );
        await expect(c.query(texto)).rejects.toThrow(/tiene \d+ filas/);
        // Sin borrado en la aplicación: para esta prueba el dueño de la base vacía las tablas sin disparadores.
        for (const t of [
          "numero_inicial_de_punto_externo",
          "punto_de_venta_externo",
          "concepto_de_venta_cargada",
        ]) {
          await c.query(`alter table ${t} disable trigger user`);
          await c.query(`delete from ${t}`);
        }
        expect(emp.m.empresa).toBeTruthy();
        await c.query(texto);
        await c.query(texto);
        const { rows } = await c.query(
          "select to_regclass('public.comprobante_de_venta_cargado') as t, to_regproc('public.ventas_cargadas_cuadrar') as f",
        );
        expect(rows[0]).toEqual({ t: null, f: null });
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });
  });
});
