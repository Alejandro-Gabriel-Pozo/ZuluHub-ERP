import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  armarTxPublicaDeSitio,
  crearSitioPublico,
} from "../../src/adaptadores/postgres/sitio-publico";
import {
  crearTransaccionesPublicas,
  type TransaccionesPublicasDePostgres,
} from "../../src/adaptadores/postgres/transacciones-publicas";
import type { AlcanceDelHost } from "../../src/capacidades/experiencia/puerta";
import type { SitioPublico } from "../../src/puertos/sitio-publico";
import { CATALOGOS_DE_PRUEBA_DE_LA_CARTA, MARCA_DEL_HOST } from "./carta-publica-lectura-apoyo";
import { valorDe } from "./catalogo-apoyo";
import type { BaseDePruebas } from "./global";
import { crearDominioDeEmpresa } from "./marcas-apoyo";
import { empresaConPortal, montarPortal, nuevoId, type Montaje } from "./portal-apoyo";

/**
 * Los tipos de habitación en el sitio (0483) contra una base real y con el rol público: dos empresas sin mezcla, sucursal inactiva o tarjeta oculta no muestran nada,
 * sin ids de habitación en lo que sale, sin escritura, y la reversión frena con el alojamiento prendido.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const TABLAS = [
  "categoria_de_recurso",
  "capacidad_de_categoria",
  "recurso",
  "categoria_del_recurso",
] as const;

describe.skipIf(base === null)("alojamiento en el sitio (0483)", () => {
  let c: Montaje;
  let publicas: TransaccionesPublicasDePostgres<ReturnType<typeof armarTxPublicaDeSitio>>;
  let sitioPublico: SitioPublico;

  beforeAll(async () => {
    c = await montarPortal(base as BaseDePruebas);
    publicas = crearTransaccionesPublicas({
      url: c.propia.base.publico,
      armar: armarTxPublicaDeSitio,
      maximoDeConexiones: 1,
    });
    // El plan y la activación de Reservas se prueban aparte: acá se sirve con el módulo puesto.
    sitioPublico = crearSitioPublico(
      publicas,
      { ahora: () => new Date(Date.now() + 120_000) },
      CATALOGOS_DE_PRUEBA_DE_LA_CARTA,
    );
  });
  afterAll(async () => {
    await publicas.cerrar();
    await c.cerrar();
  });

  /** Una empresa con sitio publicado, alojamiento prendido y un tipo con una habitación en su primera sucursal. */
  const armar = async (tipo: string) => {
    const m = await empresaConPortal(c);
    const { empresa, sucursal } = m.e;
    valorDe(
      await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
        id: nuevoId(),
        variante: "A",
        logoVisible: true,
        tarjetas: [
          {
            sucursalId: sucursal,
            orden: 0,
            visible: true,
            nombre: `Casa ${tipo}`,
            telefono: "1143210000",
          },
        ],
      }),
    );
    valorDe(await c.casos.guardarSitio(m.e.gerente, { id: nuevoId(), encabezado: tipo }));
    valorDe(await c.casos.publicarSitio(m.e.gerente, { publicado: true, versionEsperada: 1 }));
    valorDe(await c.casos.mostrarAlojamiento(m.e.gerente, { mostrar: true, versionEsperada: 2 }));
    await crearDominioDeEmpresa(c.dueno, empresa, { superficie: "SITIO" });
    const ids = { tipo: randomUUID(), habitacion: randomUUID() };
    const persona = m.e.personaDelGerente;
    await c.dueno.query("begin");
    await c.dueno.query("set local session_replication_role = replica");
    await c.dueno.query(
      "insert into categoria_de_recurso (id, empresa_id, sucursal_id, nombre, encuadre, creada_en, creada_por) values ($1, $2, $3, $4, 'HOSPEDAJE', now(), $5)",
      [ids.tipo, empresa, sucursal, tipo, persona],
    );
    await c.dueno.query(
      `insert into capacidad_de_categoria (empresa_id, categoria_id, vigente_desde, maximo_adultos, maximo_menores, plazas, plazas_en_cama_compartida,
         maximo_camas_extra, maximo_cunas, cargada_en, cargada_por) values ($1, $2, '2026-01-01', 2, 0, 2, 0, 0, 0, now(), $3)`,
      [empresa, ids.tipo, persona],
    );
    await c.dueno.query(
      "insert into recurso (id, empresa_id, sucursal_id, nombre, activo_desde, creado_por, dado_de_alta_en) values ($1, $2, $3, 'Habitación 101', '2026-01-01', $4, now())",
      [ids.habitacion, empresa, sucursal, persona],
    );
    await c.dueno.query(
      "insert into categoria_del_recurso (empresa_id, sucursal_id, recurso_id, categoria_id, vigente_desde, asignada_en, asignada_por) values ($1, $2, $3, $4, '2026-01-01', now(), $5)",
      [empresa, sucursal, ids.habitacion, ids.tipo, persona],
    );
    await c.dueno.query(
      "insert into modulo_de_empresa (empresa_id, modulo) values ($1, 'reservas') on conflict do nothing",
      [empresa],
    );
    // El plan de la carta de las pruebas no trae Reservas: se suma a su versión.
    await c.dueno.query(
      "update version_de_plan set modulos = modulos || '{reservas}' where id = $1 and not 'reservas' = any(modulos)",
      [m.plan.version],
    );
    await c.dueno.query("commit");
    return { ...m, ids };
  };

  const hostDe = (empresaId: string): AlcanceDelHost => ({
    marcaId: MARCA_DEL_HOST,
    duenio: { tipo: "EMPRESA", empresaId },
  });

  /** Las filas de cada tabla que ve el rol público con la variable de esa empresa. */
  const filasVistas = async (empresa: string): Promise<number[]> => {
    const publico = new pg.Client({ connectionString: c.propia.base.publico });
    await publico.connect();
    try {
      await publico.query("begin read only");
      await publico.query("select set_config('app.empresa_del_sitio', $1, true)", [empresa]);
      const cuantas: number[] = [];
      for (const tabla of TABLAS) {
        const r = await publico.query<{ n: string }>(`select count(empresa_id) as n from ${tabla}`);
        cuantas.push(Number(r.rows[0]?.n));
      }
      await publico.query("rollback");
      return cuantas;
    } finally {
      await publico.end();
    }
  };

  it("cada host ve lo suyo y nada de la otra, aunque la otra lo tenga prendido", async () => {
    const a = await armar("Cabaña A");
    const b = await armar("Suite B");
    expect(await filasVistas(a.e.empresa)).toEqual([1, 1, 1, 1]);
    await c.dueno.query(
      "update sitio_de_empresa set mostrar_alojamiento = false where empresa_id = $1",
      [a.e.empresa],
    );
    expect(await filasVistas(a.e.empresa)).toEqual([0, 0, 0, 0]);
    expect(await filasVistas(b.e.empresa)).toEqual([1, 1, 1, 1]);
  });

  it("una sucursal inactiva o una tarjeta oculta no muestran sus tipos", async () => {
    const inactiva = await armar("Cerrada");
    await c.dueno.query("update sucursal set activa = false where id = $1", [inactiva.e.sucursal]);
    expect(await filasVistas(inactiva.e.empresa)).toEqual([0, 0, 0, 0]);
    const oculta = await armar("Oculta");
    await c.dueno.query("update portal_tarjeta set visible = false where empresa_id = $1", [
      oculta.e.empresa,
    ]);
    expect(await filasVistas(oculta.e.empresa)).toEqual([0, 0, 0, 0]);
  });

  it("lo que sale trae nombre y capacidad, sin ids ni nombres de habitación", async () => {
    const m = await armar("Departamento");
    const sitio = await sitioPublico.delHost(hostDe(m.e.empresa));
    const salida = JSON.stringify(sitio?.alojamiento);
    expect(sitio?.alojamiento).toEqual([
      {
        nombre: "Casa Departamento",
        telefono: "1143210000",
        tipos: [{ nombre: "Departamento", plazas: 2 }],
      },
    ]);
    expect(salida).not.toContain(m.ids.habitacion);
    expect(salida).not.toContain(m.ids.tipo);
    expect(JSON.stringify(sitio)).not.toContain("Habitación 101");
  });

  it("sin el módulo Reservas no se muestran los tipos, y el resto del sitio sigue", async () => {
    const m = await armar("Sin módulo");
    await c.dueno.query(
      "update modulo_de_empresa set activo = false where empresa_id = $1 and modulo = 'reservas'",
      [m.e.empresa],
    );
    const sitio = await sitioPublico.delHost(hostDe(m.e.empresa));
    expect(sitio?.encabezado).toBe("Sin módulo");
    expect(sitio?.alojamiento).toEqual([]);
  });

  it("el rol público no puede escribir en ninguna de las cuatro tablas", async () => {
    const publico = new pg.Client({ connectionString: c.propia.base.publico });
    await publico.connect();
    try {
      for (const tabla of TABLAS) {
        for (const consulta of [
          `insert into ${tabla} default values`,
          `update ${tabla} set empresa_id = empresa_id`,
          `delete from ${tabla}`,
        ]) {
          await expect(publico.query(consulta), consulta).rejects.toMatchObject({ code: "42501" });
        }
      }
    } finally {
      await publico.end();
    }
  });

  it("la reversión de 0483 frena si algún sitio tiene el alojamiento prendido y no cambia nada", async () => {
    await armar("Prendido");
    const sql = readFileSync(
      "migraciones/reversiones/0483_revertir_lectura_publica_del_alojamiento.sql",
      "utf8",
    );
    await expect(c.dueno.query(sql)).rejects.toMatchObject({ code: "55000" });
    await c.dueno.query("rollback");
    const r = await c.dueno.query(
      "select 1 from pg_policies where policyname = 'categoria_de_recurso_publico_de_sitio'",
    );
    expect(r.rowCount).toBe(1);
  });
});
