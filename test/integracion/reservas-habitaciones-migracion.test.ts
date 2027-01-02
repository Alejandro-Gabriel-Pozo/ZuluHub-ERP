import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { LARGO_MAXIMO_DEL_NOMBRE_DE_TIPO_DE_HABITACION } from "../../src/primitivas/texto/nombre-de-tipo-de-habitacion";
import { crearBaseAparte } from "./entorno";
import { aplicarLosRecursosDeAgenda, revertirLosRecursosDeAgenda } from "./turnos-apoyo";
import { aplicarLosPresupuestos, revertirLosPresupuestos } from "./presupuestos-apoyo";
import { acepta, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import {
  aplicarLosRenglones,
  revertirLosRenglones,
  aplicarLaCompartida,
  revertirLaCompartida,
} from "./reservas-renglones-apoyo";
import { esperarBloqueo, type Intento, type SesionDePrueba } from "./sesiones";
import { nombreUnico } from "./unicos";

/**
 * Migración 0168 (Reservas, PR-1): tipos de habitación, su capacidad con vigencia, habitaciones y el tipo de cada habitación con vigencia. SQL directo con el rol de la aplicación sobre una
 * base propia; cada caso corre en una transacción que se deshace (`conAppDe`) y fuerza los disparadores diferidos con `SET CONSTRAINTS ALL IMMEDIATE`. Previene: un tipo sin capacidad o con un
 * encuadre fuera de la lista, una habitación sin tipo, dos nombres iguales en la sucursal (también a la vez), un tipo de otra sucursal o inactivo, cambiar la sucursal, el modelo o el día de alta
 * de una habitación, reescribir la historia de la capacidad o del tipo, ver o escribir desde otra empresa y una reversión que borra datos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const AHORA = "2026-12-11T12:00:00Z";
const ALTA = "2026-12-11";

type Capacidad = {
  adultos: number;
  menores: number;
  plazas: number;
  compartida: number;
  extra: number;
  cunas: number;
};
const CAPACIDAD: Capacidad = {
  adultos: 2,
  menores: 1,
  plazas: 2,
  compartida: 2,
  extra: 1,
  cunas: 1,
};

describe.skipIf(base === null)(
  "migración 0168: tipos de habitación y habitaciones (SQL directo)",
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let dueno: pg.Client;
    let m: Mundo;
    let otra: Mundo;
    let sucursalB = "";

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
      m = await crearMundo(dueno);
      otra = await crearMundo(dueno);
      sucursalB = (
        await dueno.query<{ id: string }>(
          "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
          [m.empresa],
        )
      ).rows[0]?.id as string;
    });
    afterAll(async () => {
      await dueno.end();
      await propia.destruir();
    });

    const b = () => propia.base;
    const nombreNuevo = (prefijo: string) => nombreUnico(prefijo);
    const diferidos = (s: SesionDePrueba) => s.intentar("set constraints all immediate");

    const altaTipo = (
      s: SesionDePrueba,
      d: Partial<{
        id: string;
        nombre: string;
        encuadre: string | null;
        sucursal: string;
        por: string;
        empresa: string;
      }> = {},
    ): Promise<Intento> =>
      s.intentar(
        `insert into categoria_de_recurso (id, empresa_id, sucursal_id, nombre, encuadre, creada_en, creada_por)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
        [
          d.id ?? randomUUID(),
          d.empresa ?? m.empresa,
          d.sucursal ?? m.sucursal,
          d.nombre ?? nombreNuevo("Doble"),
          d.encuadre === undefined ? "HOSPEDAJE" : d.encuadre,
          AHORA,
          d.por ?? m.persona,
        ],
      );
    const cargarCapacidad = (
      s: SesionDePrueba,
      tipo: string,
      c: Partial<Capacidad> = {},
      desde = ALTA,
      empresa = m.empresa,
    ): Promise<Intento> => {
      const k = { ...CAPACIDAD, ...c };
      return s.intentar(
        `insert into capacidad_de_categoria (id, empresa_id, categoria_id, vigente_desde, maximo_adultos, maximo_menores, plazas, plazas_en_cama_compartida,
         maximo_camas_extra, maximo_cunas, cargada_en, cargada_por)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          randomUUID(),
          empresa,
          tipo,
          desde,
          k.adultos,
          k.menores,
          k.plazas,
          k.compartida,
          k.extra,
          k.cunas,
          AHORA,
          m.persona,
        ],
      );
    };
    const altaHabitacion = (
      s: SesionDePrueba,
      d: Partial<{
        id: string;
        nombre: string;
        sucursal: string;
        entrada: string;
        desde: string;
      }> = {},
    ): Promise<Intento> =>
      s.intentar(
        `insert into recurso (id, empresa_id, sucursal_id, nombre, hora_entrada, activo_desde, creado_por, dado_de_alta_en)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
        [
          d.id ?? randomUUID(),
          m.empresa,
          d.sucursal ?? m.sucursal,
          d.nombre ?? nombreNuevo("Hab"),
          d.entrada ?? "14:00",
          d.desde ?? ALTA,
          m.persona,
          AHORA,
        ],
      );
    const asignar = (
      s: SesionDePrueba,
      habitacion: string,
      tipo: string,
      d: Partial<{ desde: string; sucursal: string; por: string }> = {},
    ): Promise<Intento> =>
      s.intentar(
        `insert into categoria_del_recurso (id, empresa_id, sucursal_id, recurso_id, categoria_id, vigente_desde, asignada_en, asignada_por)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          randomUUID(),
          m.empresa,
          d.sucursal ?? m.sucursal,
          habitacion,
          tipo,
          d.desde ?? ALTA,
          AHORA,
          d.por ?? m.persona,
        ],
      );
    const idDe = (r: Intento): string => {
      acepta(r);
      return r.ok ? String(r.rows[0]?.["id"]) : "";
    };
    /** Un tipo con su capacidad, listo para confirmar. */
    const tipoCompleto = async (
      s: SesionDePrueba,
      d: Parameters<typeof altaTipo>[1] = {},
    ): Promise<string> => {
      const tipo = idDe(await altaTipo(s, d));
      acepta(await cargarCapacidad(s, tipo));
      return tipo;
    };
    /** Una habitación con su tipo desde el día de alta, lista para confirmar. */
    const habitacionCompleta = async (s: SesionDePrueba, tipo: string): Promise<string> => {
      const habitacion = idDe(await altaHabitacion(s));
      acepta(await asignar(s, habitacion, tipo));
      return habitacion;
    };

    it("alta completa: tipo con capacidad y habitación con su tipo pasan los diferidos; horas por defecto 14:00 y 10:00", async () => {
      await conAppDe(b(), m, async (s) => {
        const tipo = await tipoCompleto(s);
        const habitacion = await habitacionCompleta(s, tipo);
        acepta(await diferidos(s));
        const lectura = await s.intentar(
          "select modelo, hora_entrada::text as entrada, hora_salida::text as salida, inactivo_desde from recurso where id = $1",
          [habitacion],
        );
        expect(lectura.ok && lectura.rows[0]).toEqual({
          modelo: "NOCHE",
          entrada: "14:00:00",
          salida: "10:00:00",
          inactivo_desde: null,
        });
      });
    });

    it("H5: un tipo sin capacidad y una habitación sin tipo vigente desde su alta no se confirman", async () => {
      await conAppDe(b(), m, async (s) => {
        acepta(await altaTipo(s));
        const r = await diferidos(s);
        expect(!r.ok && r.restriccion).toBe("categoria_con_capacidad");
      });
      await conAppDe(b(), m, async (s) => {
        acepta(await altaHabitacion(s));
        const r = await diferidos(s);
        expect(!r.ok && r.restriccion).toBe("recurso_con_tipo");
      });
      await conAppDe(b(), m, async (s) => {
        const tipo = await tipoCompleto(s);
        const habitacion = idDe(await altaHabitacion(s));
        acepta(await asignar(s, habitacion, tipo, { desde: "2026-12-12" }));
        const r = await diferidos(s);
        expect(!r.ok && r.restriccion).toBe("recurso_con_tipo");
      });
    });

    it("H2: el encuadre es obligatorio y de la lista cerrada (HOSPEDAJE, LOCACION)", async () => {
      await conAppDe(b(), m, async (s) => {
        acepta(await altaTipo(s, { encuadre: "LOCACION" }));
        const otro = await altaTipo(s, { encuadre: "OTRO" });
        expect(!otro.ok && otro.restriccion).toBe("categoria_encuadre_ck");
      });
      await conAppDe(b(), m, async (s) => {
        const sin = await altaTipo(s, { encuadre: null });
        expect(!sin.ok && sin.codigo).toBe("23502");
      });
    });

    it("H1: el nombre es único por sucursal sin distinguir mayúsculas; en otra sucursal no choca; se valida con la lista de permitidos", async () => {
      await conAppDe(b(), m, async (s) => {
        const nombre = nombreNuevo("Suite");
        acepta(await altaTipo(s, { nombre }));
        const repetido = await altaTipo(s, { nombre: nombre.toUpperCase() });
        expect(!repetido.ok && repetido.restriccion).toBe("categoria_nombre_uk");
      });
      await conAppDe(b(), m, async (s) => {
        const nombre = nombreNuevo("Suite");
        acepta(await altaTipo(s, { nombre }));
        acepta(await altaTipo(s, { nombre, sucursal: sucursalB }));
        const conEspacios = await altaTipo(s, { nombre: ` ${nombreNuevo("Suite")}` });
        expect(!conEspacios.ok && conEspacios.restriccion).toBe("categoria_nombre_ck");
        const largo = await altaTipo(s, {
          nombre: "a".repeat(LARGO_MAXIMO_DEL_NOMBRE_DE_TIPO_DE_HABITACION + 1),
        });
        expect(!largo.ok && largo.restriccion).toBe("categoria_nombre_ck");
      });
      await conAppDe(b(), m, async (s) => {
        const nombre = nombreNuevo("Hab");
        acepta(await altaHabitacion(s, { nombre }));
        const repetida = await altaHabitacion(s, { nombre: nombre.toLowerCase() });
        expect(!repetida.ok && repetida.restriccion).toBe("recurso_nombre_uk");
      });
    });

    it("H4: las cotas de la capacidad", async () => {
      const casos: Array<[Partial<Capacidad>, string]> = [
        [{ adultos: 0 }, "capacidad_cotas_ck"],
        [{ menores: -1 }, "capacidad_cotas_ck"],
        [{ plazas: 100 }, "capacidad_cotas_ck"],
        [{ compartida: 3, plazas: 2 }, "capacidad_cotas_ck"],
        [{ extra: 10 }, "capacidad_cotas_ck"],
        [{ cunas: 10 }, "capacidad_cotas_ck"],
        [{ adultos: 4, plazas: 2, extra: 1 }, "capacidad_personas_ck"],
        [{ menores: 4, plazas: 2, extra: 1 }, "capacidad_personas_ck"],
      ];
      for (const [cambio, restriccion] of casos) {
        await conAppDe(b(), m, async (s) => {
          const tipo = idDe(await altaTipo(s));
          const r = await cargarCapacidad(s, tipo, cambio);
          expect(!r.ok && r.restriccion, JSON.stringify(cambio)).toBe(restriccion);
        });
      }
      await conAppDe(b(), m, async (s) => {
        const tipo = idDe(await altaTipo(s));
        acepta(
          await cargarCapacidad(s, tipo, {
            adultos: 3,
            plazas: 2,
            extra: 1,
            cunas: 0,
            compartida: 0,
          }),
        );
      });
    });

    it("H3: la capacidad es de solo inserción con vigencia; una fecha por tipo", async () => {
      await conAppDe(b(), m, async (s) => {
        const tipo = await tipoCompleto(s);
        acepta(await cargarCapacidad(s, tipo, { plazas: 3 }, "2027-01-01"));
        const misma = await cargarCapacidad(s, tipo, { plazas: 4 }, "2027-01-01");
        expect(!misma.ok && misma.restriccion).toBe("capacidad_vigencia_uk");
      });
      await conAppDe(b(), m, async (s) => {
        const tipo = await tipoCompleto(s);
        const cambiar = await s.intentar(
          "update capacidad_de_categoria set plazas = 3 where categoria_id = $1",
          [tipo],
        );
        expect(!cambiar.ok && cambiar.codigo).toBe("42501");
        const borrar = await s.intentar(
          "delete from capacidad_de_categoria where categoria_id = $1",
          [tipo],
        );
        expect(!borrar.ok && borrar.codigo).toBe("42501");
      });
    });

    it("H6: la habitación toma un tipo activo de su misma sucursal, a nombre de la persona del contexto; la historia no se reescribe", async () => {
      await conAppDe(b(), m, async (s) => {
        const tipoNorte = await tipoCompleto(s, { sucursal: sucursalB });
        const habitacion = idDe(await altaHabitacion(s));
        const deOtra = await asignar(s, habitacion, tipoNorte);
        expect(!deOtra.ok && deOtra.restriccion).toBe("categoria_del_recurso_categoria_fkey");
      });
      await conAppDe(b(), m, async (s) => {
        const tipo = await tipoCompleto(s);
        acepta(
          await s.intentar("update categoria_de_recurso set activa = false where id = $1", [tipo]),
        );
        const habitacion = idDe(await altaHabitacion(s));
        const inactivo = await asignar(s, habitacion, tipo);
        expect(!inactivo.ok && inactivo.restriccion).toBe("categoria_del_recurso_tipo_activo");
      });
      await conAppDe(b(), m, async (s) => {
        const tipo = await tipoCompleto(s);
        const habitacion = idDe(await altaHabitacion(s));
        const ajena = await asignar(s, habitacion, tipo, { por: otra.persona });
        expect(!ajena.ok && ajena.restriccion).toBe("categoria_del_recurso_persona_del_contexto");
      });
      await conAppDe(b(), m, async (s) => {
        const tipo = await tipoCompleto(s);
        const otroTipo = await tipoCompleto(s);
        const habitacion = await habitacionCompleta(s, tipo);
        // Mover de tipo agrega una fila con su fecha; la misma fecha dos veces choca.
        acepta(await asignar(s, habitacion, otroTipo, { desde: "2027-01-01" }));
        const misma = await asignar(s, habitacion, tipo, { desde: "2027-01-01" });
        expect(!misma.ok && misma.restriccion).toBe("categoria_del_recurso_vigencia_uk");
      });
      await conAppDe(b(), m, async (s) => {
        const tipo = await tipoCompleto(s);
        const habitacion = await habitacionCompleta(s, tipo);
        const cambiar = await s.intentar(
          "update categoria_del_recurso set vigente_desde = '2027-01-01' where recurso_id = $1",
          [habitacion],
        );
        expect(!cambiar.ok && cambiar.codigo).toBe("42501");
      });
    });

    it("H7 y H8: de la habitación cambian nombre, horas y baja; no la sucursal, el modelo ni el día de alta; horas en minutos y baja posterior al alta", async () => {
      await conAppDe(b(), m, async (s) => {
        const tipo = await tipoCompleto(s);
        const habitacion = await habitacionCompleta(s, tipo);
        acepta(
          await s.intentar(
            "update recurso set nombre = $2, hora_entrada = '15:00', hora_salida = '11:00', inactivo_desde = '2027-03-01' where id = $1",
            [habitacion, nombreNuevo("Hab")],
          ),
        );
        acepta(
          await s.intentar("update recurso set inactivo_desde = null where id = $1", [habitacion]),
        );
        for (const columna of [
          "sucursal_id = $2",
          "modelo = 'NOCHE'",
          "activo_desde = '2026-12-01'",
        ]) {
          const r = await s.intentar(
            `update recurso set ${columna} where id = $1`,
            columna.includes("$2") ? [habitacion, sucursalB] : [habitacion],
          );
          expect(!r.ok && r.codigo, columna).toBe("42501");
        }
        const antes = await s.intentar("update recurso set inactivo_desde = $2 where id = $1", [
          habitacion,
          ALTA,
        ]);
        expect(!antes.ok && antes.restriccion).toBe("recurso_fechas_ck");
        const borrar = await s.intentar("delete from recurso where id = $1", [habitacion]);
        expect(!borrar.ok && borrar.codigo).toBe("42501");
      });
      await conAppDe(b(), m, async (s) => {
        const conSegundos = await altaHabitacion(s, { entrada: "14:00:30" });
        expect(!conSegundos.ok && conSegundos.restriccion).toBe("recurso_horas_ck");
      });
    });

    it("el dueño de la base tampoco cambia la identidad de una habitación ni borra un tipo", async () => {
      let tipo = "";
      let habitacion = "";
      await conAppDe(b(), m, async (s) => {
        tipo = await tipoCompleto(s);
        habitacion = await habitacionCompleta(s, tipo);
        expect((await s.confirmar()).ok).toBe(true);
      });
      const error = (p: Promise<unknown>) =>
        p.then(
          () => null,
          (e: unknown) => e as { constraint?: string; code?: string },
        );
      await dueno.query("begin");
      try {
        await dueno.query("savepoint x");
        expect(
          (
            await error(
              dueno.query("update recurso set sucursal_id = $2 where id = $1", [
                habitacion,
                sucursalB,
              ]),
            )
          )?.constraint,
        ).toBe("recurso_inmutable");
        await dueno.query("rollback to savepoint x");
        expect(
          (
            await error(
              dueno.query("update categoria_de_recurso set sucursal_id = $2 where id = $1", [
                tipo,
                sucursalB,
              ]),
            )
          )?.constraint,
        ).toBe("categoria_inmutable");
        await dueno.query("rollback to savepoint x");
        expect(
          (
            await error(
              dueno.query("delete from categoria_del_recurso where recurso_id = $1", [habitacion]),
            )
          )?.code,
        ).toBe("42501");
        await dueno.query("rollback to savepoint x");
        expect(
          (await error(dueno.query("delete from recurso where id = $1", [habitacion])))?.code,
        ).toBe("42501");
        await dueno.query("rollback to savepoint x");
        expect((await error(dueno.query("truncate categoria_de_recurso cascade")))?.code).toBe(
          "42501",
        );
      } finally {
        await dueno.query("rollback");
      }
    });

    it("aislamiento: otra empresa no ve los tipos ni las habitaciones, no escribe ni cambia los de esta", async () => {
      let tipo = "";
      let habitacion = "";
      await conAppDe(b(), m, async (s) => {
        tipo = await tipoCompleto(s);
        habitacion = await habitacionCompleta(s, tipo);
        expect((await s.confirmar()).ok).toBe(true);
      });
      await conAppDe(b(), otra, async (s) => {
        for (const [tabla, columna, id] of [
          ["categoria_de_recurso", "id", tipo],
          ["capacidad_de_categoria", "categoria_id", tipo],
          ["recurso", "id", habitacion],
          ["categoria_del_recurso", "recurso_id", habitacion],
        ] as const) {
          const ve = await s.intentar(
            `select count(*)::int as n from ${tabla} where ${columna} = $1`,
            [id],
          );
          expect(ve.ok && ve.rows[0]?.["n"], tabla).toBe(0);
        }
        const escribe = await altaTipo(s, { empresa: m.empresa, por: otra.persona });
        expect(escribe.ok).toBe(false);
        const cambia = await s.intentar("update recurso set nombre = 'X' where id = $1", [
          habitacion,
        ]);
        expect(cambia.ok && cambia.filas).toBe(0);
        const capacidad = await cargarCapacidad(s, tipo, {}, "2027-02-01", otra.empresa);
        expect(capacidad.ok).toBe(false);
      });
    });

    it("concurrencia: dos altas a la vez con el mismo nombre de tipo, pasa una sola", async () => {
      const nombre = nombreNuevo("Triple");
      await conAppDe(b(), m, async (s1) => {
        await conAppDe(b(), m, async (s2) => {
          await tipoCompleto(s1, { nombre });
          const segunda = altaTipo(s2, { nombre: nombre.toLowerCase() });
          expect(await esperarBloqueo(dueno, s2.pid)).toBe(true);
          expect((await s1.confirmar()).ok).toBe(true);
          const r = await segunda;
          expect(!r.ok && r.restriccion).toBe("categoria_nombre_uk");
        });
      });
    });

    it("concurrencia: quien desactiva un tipo espera a quien le asigna una habitación (FOR SHARE) y después la ve", async () => {
      let tipo = "";
      await conAppDe(b(), m, async (s) => {
        tipo = await tipoCompleto(s);
        expect((await s.confirmar()).ok).toBe(true);
      });
      await conAppDe(b(), m, async (s1) => {
        await conAppDe(b(), m, async (s2) => {
          await habitacionCompleta(s1, tipo);
          const desactivar = s2.intentar(
            "update categoria_de_recurso set activa = false where id = $1",
            [tipo],
          );
          expect(await esperarBloqueo(dueno, s2.pid)).toBe(true);
          expect((await s1.confirmar()).ok).toBe(true);
          acepta(await desactivar);
          const asignadas = await s2.intentar(
            "select count(*)::int as n from categoria_del_recurso where categoria_id = $1",
            [tipo],
          );
          expect(asignadas.ok && asignadas.rows[0]?.["n"]).toBe(1);
        });
      });
    });

    describe("reversión", () => {
      const REVERSION = "reversiones/0168_revertir_tipos_de_habitacion_y_habitaciones.sql";
      const MIGRACION = "0168_tipos_de_habitacion_y_habitaciones.sql";
      const TABLAS = [
        "categoria_de_recurso",
        "capacidad_de_categoria",
        "recurso",
        "categoria_del_recurso",
      ];
      const FUNCIONES = [
        "categoria_validar_alta",
        "capacidad_validar_alta",
        "recurso_validar_alta",
        "categoria_del_recurso_validar_alta",
        "categoria_validar_cambio",
        "recurso_validar_cambio",
        "categoria_verificar_capacidad",
        "recurso_verificar_tipo",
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
          // Los bloqueos (0172) cuelgan de las habitaciones: se revierten antes y se vuelven a aplicar al final.
          const reversionDeBloqueos = await readFile(
            join(CARPETA_DE_MIGRACIONES, "reversiones/0172_revertir_bloqueos_de_habitacion.sql"),
            "utf8",
          );
          const bloqueos = await readFile(
            join(CARPETA_DE_MIGRACIONES, "0172_bloqueos_de_habitacion.sql"),
            "utf8",
          );
          // Las estadías (0173) cuelgan de los bloqueos y de las habitaciones: se revierten antes de todo.
          const reversionDeEstadias = await readFile(
            join(CARPETA_DE_MIGRACIONES, "reversiones/0173_revertir_estadias.sql"),
            "utf8",
          );
          const estadias = await readFile(
            join(CARPETA_DE_MIGRACIONES, "0173_estadias.sql"),
            "utf8",
          );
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
          // Las tarifas (0191) apuntan a los tipos de habitación: se revierten antes de todo y se vuelven a aplicar al final.
          const reversionDeTarifas = await readFile(
            join(CARPETA_DE_MIGRACIONES, "reversiones/0191_revertir_tarifas.sql"),
            "utf8",
          );
          const tarifas = await readFile(join(CARPETA_DE_MIGRACIONES, "0191_tarifas.sql"), "utf8");
          // Los tipos de la empresa (0234) agregan una columna a los tipos de habitación: se revierten antes de todo.
          const reversionDeTiposDeEmpresa = await readFile(
            join(
              CARPETA_DE_MIGRACIONES,
              "reversiones/0234_revertir_tipos_de_habitacion_de_empresa.sql",
            ),
            "utf8",
          );
          const tiposDeEmpresa = await readFile(
            join(CARPETA_DE_MIGRACIONES, "0234_tipos_de_habitacion_de_empresa.sql"),
            "utf8",
          );
          const deLasMarcas = (archivo: string) =>
            readFile(join(CARPETA_DE_MIGRACIONES, archivo), "utf8");
          // Las marcas de bloqueo (0314) cuelgan de los bloqueos y de las estadías: se revierten primero y se vuelven a aplicar al final.
          // La lectura pública del alojamiento (0483) tiene políticas sobre estas tablas: es la última y se revierte primero.
          await c.query(
            await deLasMarcas("reversiones/0483_revertir_lectura_publica_del_alojamiento.sql"),
          );
          await c.query(await revertirLosRecursosDeAgenda());
          await c.query(await deLasMarcas("reversiones/0315_revertir_deshacer_de_estadia.sql"));
          await c.query(await deLasMarcas("reversiones/0314_revertir_bloqueo_con_reservas.sql"));
          await c.query(await revertirLaCompartida());
          await c.query(reversionDeTiposDeEmpresa);
          // Los presupuestos (0218) también apuntan a tarifas y tipos de habitación.
          await c.query(await revertirLosPresupuestos());
          await c.query(await revertirLosRenglones());
          await c.query(reversionDeTarifas);
          await c.query(reversionDeCabecera);
          await c.query(reversionDeArmados);
          await c.query(reversionDeEstadias);
          await c.query(reversionDeBloqueos);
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
          await c.query(bloqueos);
          await c.query(estadias);
          await c.query(armados);
          await c.query(cabecera);
          await c.query(tarifas);
          await c.query(await aplicarLosRenglones());
          await c.query(await aplicarLosPresupuestos());
          await c.query(tiposDeEmpresa);
          await c.query(await aplicarLaCompartida());
          await c.query(await deLasMarcas("0314_bloqueo_con_reservas.sql"));
          await c.query(await deLasMarcas("0315_deshacer_de_estadia.sql"));
          await c.query(await aplicarLosRecursosDeAgenda());
          await c.query(await deLasMarcas("0483_lectura_publica_del_alojamiento.sql"));
        } finally {
          await c.end();
          await aparte.destruir();
        }
      });

      it("con un tipo FRENA (55000) y no cambia nada", async () => {
        const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
        const c = new pg.Client({ connectionString: aparte.base.dueno });
        await c.connect();
        try {
          const mundo = await crearMundo(c);
          await conAppDe(aparte.base, mundo, async (s) => {
            const tipo = randomUUID();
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
          expect(
            (await c.query("select 1 from public.migracion where nombre = $1", [MIGRACION]))
              .rowCount,
          ).toBe(1);
        } finally {
          await c.end();
          await aparte.destruir();
        }
      });
    });
  },
);
