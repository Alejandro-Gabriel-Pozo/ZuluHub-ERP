import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearCasosDeUsoDeTarifas,
  ERRORES_DE_TARIFAS_POR_RESTRICCION,
} from "../../src/modulos/tarifas/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import {
  armarCasosDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  REGLAS_DE_RESERVAS,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { productoDeBase } from "./catalogo-apoyo";
import { nombreUnico } from "./unicos";

/**
 * Tarifas compartidas (0237, plan B' de Tarifas, B2) con una base real y los roles reales: copia al vincular, bloqueo de toda edición mientras está vinculada (caso de uso y base),
 * repetición, permisos sobre todas las sucursales, aislamiento y concurrencia con DOS conexiones.
 * Previene: sucursales que divergen, una vinculación a medias, una copia duplicada por un reintento y un tipo reasignado que deja precios compartidos apuntando a otro.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

const id = (): string => randomUUID();
const valor = <T, E>(r: Resultado<T, E>): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
  return r.valor;
};
const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);
const CAPACIDAD = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 0,
  maximoCamasExtra: 1,
  maximoCunas: 1,
};

describe.skipIf(base === null)("tarifas compartidas", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let tarifas: ReturnType<typeof crearCasosDeUsoDeTarifas>;
  let reservas: ReturnType<typeof armarCasosDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let alojamiento: string;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8);
    tarifas = crearCasosDeUsoDeTarifas({ transacciones: entorno, reglas: REGLAS_DE_RESERVAS });
    reservas = armarCasosDeReservas(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno);
    otra = await crearMundoDeReservas(entornoBase, dueno);
    alojamiento = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Alojamiento") });
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const contar = async (texto: string, parametros: unknown[] = []) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const sucursalNueva = async () =>
    (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, $2) returning id",
        [m.empresa, nombreUnico("Suc")],
      )
    ).rows[0]?.id as string;
  const deEmpresa = async () =>
    valor(await reservas.crearTipoDeEmpresa(m.ctx(), { id: id(), nombre: nombreUnico("Tipo") }))
      .tipo;
  /** Un tipo de habitación de la sucursal, asignado al tipo de la empresa (o sin asignar). */
  const tipo = async (sucursal: string, tipoDeEmpresaId: string | null) => {
    const creado = valor(
      await reservas.crearTipoDeHabitacion(m.ctx(), {
        id: id(),
        sucursalId: sucursal,
        nombre: nombreUnico("Hab"),
        encuadre: "HOSPEDAJE",
        capacidad: CAPACIDAD,
      }),
    ).tipo;
    if (tipoDeEmpresaId === null) return creado;
    return valor(
      await reservas.editarTipoDeHabitacion(m.ctx(), {
        tipoId: creado.id,
        versionEsperada: creado.version,
        nombre: creado.nombre,
        encuadre: creado.encuadre,
        tipoDeEmpresaId,
      }),
    ).tipo;
  };
  /** Una tarifa de `m.sucursal` con enero de 2027, un precio para el tipo dado y una regla de sábado. */
  const tarifaCargada = async (categoriaId: string, sucursal = m.sucursal) => {
    let t = valor(
      await tarifas.crearTarifa(m.ctx(), {
        id: id(),
        sucursalId: sucursal,
        nombre: nombreUnico("Rack"),
        unidadDeCobro: "UNIDAD_NOCHE",
        redondeo: "100",
        conceptoBase: { id: id(), productoId: alojamiento, cobro: "POR_CANTIDAD_DE_ADULTOS" },
      }),
    ).tarifa;
    const periodo = valor(
      await tarifas.agregarPeriodo(m.ctx(), {
        id: id(),
        tarifaId: t.id,
        versionEsperada: t.version,
        desde: "2027-01-01",
        hasta: "2027-02-01",
      }),
    );
    t = periodo.tarifa;
    t = valor(
      await tarifas.cargarValores(m.ctx(), {
        tarifaId: t.id,
        versionEsperada: t.version,
        valores: [
          {
            id: id(),
            periodoId: periodo.periodo.id,
            categoriaId,
            productoId: alojamiento,
            clave: "ADULTOS",
            adultos: 2,
            armadoId: null,
            importe: "50000",
          },
        ],
      }),
    ).tarifa;
    t = valor(
      await tarifas.cargarRegla(m.ctx(), {
        id: id(),
        tarifaId: t.id,
        versionEsperada: t.version,
        periodoId: periodo.periodo.id,
        cuando: "DIA_DE_SEMANA",
        diaDeSemana: 6,
        productoId: alojamiento,
        categoriaId,
        clave: "ADULTOS",
        adultos: 2,
        armadoId: null,
        tipo: "PORCENTAJE",
        valor: "20",
      }),
    ).tarifa;
    return { tarifa: t, periodoId: periodo.periodo.id };
  };
  /** Origen cargado en la sucursal principal y un destino con el mismo tipo de la empresa. */
  const escena = async () => {
    const comun = await deEmpresa();
    const origen = await tipo(m.sucursal, comun.id);
    const sucursal = await sucursalNueva();
    const destino = await tipo(sucursal, comun.id);
    const { tarifa, periodoId } = await tarifaCargada(origen.id);
    return { comun, origen, destino, sucursal, tarifa, periodoId };
  };
  const pedido = (tarifa: { id: string; version: number }, sucursales: readonly string[]) => ({
    tarifaId: tarifa.id,
    versionEsperada: tarifa.version,
    compartidaId: id(),
    destinos: sucursales.map((sucursalId) => ({ sucursalId, tarifaId: id() })),
  });
  const filasDe = (tabla: string, tarifaId: string) =>
    contar(`select count(*) as n from ${tabla} where tarifa_id = $1`, [tarifaId]);
  const vinculadas = (compartidaId: string) =>
    contar("select count(*) as n from tarifa where compartida_id = $1", [compartidaId]);

  it("copia conceptos, temporadas, precios y reglas traduciendo el tipo, y vincula las dos", async () => {
    const e = await escena();
    const p = pedido(e.tarifa, [e.sucursal]);
    const hecha = valor(await tarifas.vincularTarifa(m.ctx(), p));
    expect(hecha.yaExistia).toBe(false);
    const nueva = p.destinos[0]!.tarifaId;
    expect(await vinculadas(hecha.compartidaId)).toBe(2);
    for (const tabla of [
      "concepto_de_tarifa",
      "periodo_de_tarifa",
      "valor_de_tarifa",
      "regla_de_tarifa",
    ]) {
      expect(await filasDe(tabla, nueva), tabla).toBe(1);
    }
    expect(
      await contar(
        "select count(*) as n from valor_de_tarifa where tarifa_id = $1 and categoria_id = $2 and importe = 50000",
        [nueva, e.destino.id],
      ),
    ).toBe(1);
  });

  it("un destino sin ese tipo de la empresa queda sin esos precios; un tipo de origen sin asignar impide vincular", async () => {
    const e = await escena();
    const vacia = await sucursalNueva();
    const p = pedido(e.tarifa, [vacia]);
    valor(await tarifas.vincularTarifa(m.ctx(), p));
    expect(await filasDe("valor_de_tarifa", p.destinos[0]!.tarifaId)).toBe(0);
    expect(await filasDe("periodo_de_tarifa", p.destinos[0]!.tarifaId)).toBe(1);

    const suelto = await tipo(m.sucursal, null);
    const { tarifa } = await tarifaCargada(suelto.id);
    const q = pedido(tarifa, [vacia]);
    expect(error(await tarifas.vincularTarifa(m.ctx(), q))).toBe("TIPOS_SIN_ASIGNAR");
    expect(
      await contar("select count(*) as n from tarifa where id = $1", [q.destinos[0]!.tarifaId]),
    ).toBe(0);
  });

  it("si un destino ya tiene una tarifa con ese nombre no queda nada a medias", async () => {
    const e = await escena();
    const b = await sucursalNueva();
    valor(
      await tarifas.crearTarifa(m.ctx(), {
        id: id(),
        sucursalId: b,
        nombre: e.tarifa.nombre,
        unidadDeCobro: "UNIDAD_NOCHE",
        redondeo: "100",
        conceptoBase: { id: id(), productoId: alojamiento, cobro: "POR_CANTIDAD_DE_ADULTOS" },
      }),
    );
    const p = pedido(e.tarifa, [e.sucursal, b]);
    expect(error(await tarifas.vincularTarifa(m.ctx(), p))).toBe("TARIFA_YA_EXISTE");
    expect(
      await contar("select count(*) as n from tarifa where id = $1", [p.destinos[0]!.tarifaId]),
    ).toBe(0);
    expect(
      await contar("select count(*) as n from tarifa where id = $1 and compartida_id is not null", [
        e.tarifa.id,
      ]),
    ).toBe(0);
  });

  it("vincular dos veces con las mismas claves deja una sola copia y una auditoría por tarifa; con otro pedido, CLAVE_REUTILIZADA", async () => {
    const e = await escena();
    const p = pedido(e.tarifa, [e.sucursal]);
    const primera = valor(await tarifas.vincularTarifa(m.ctx(), p));
    const segunda = valor(await tarifas.vincularTarifa(m.ctx(), p));
    expect(segunda).toMatchObject({ yaExistia: true, compartidaId: primera.compartidaId });
    expect(await filasDe("valor_de_tarifa", p.destinos[0]!.tarifaId)).toBe(1);
    expect(
      await contar(
        "select count(*) as n from auditoria_empresa where accion = 'TARIFA_VINCULADA' and entidad_id = any($1)",
        [[e.tarifa.id, p.destinos[0]!.tarifaId]],
      ),
    ).toBe(2);
    const otroPedido = {
      ...p,
      destinos: [{ sucursalId: await sucursalNueva(), tarifaId: p.destinos[0]!.tarifaId }],
    };
    expect(error(await tarifas.vincularTarifa(m.ctx(), otroPedido))).toBe("CLAVE_REUTILIZADA");
  });

  it("mientras está vinculada ninguna edición entra, ni por el caso de uso ni por la base", async () => {
    const e = await escena();
    valor(await tarifas.vincularTarifa(m.ctx(), pedido(e.tarifa, [e.sucursal])));
    const actual = (
      await dueno.query<{ version: number }>("select version from tarifa where id = $1", [
        e.tarifa.id,
      ])
    ).rows[0]!.version;
    const base = { tarifaId: e.tarifa.id, versionEsperada: actual };
    const intentos = [
      tarifas.editarTarifa(m.ctx(), { ...base, nombre: nombreUnico("X"), redondeo: "10" }),
      tarifas.pausarTarifa(m.ctx(), base),
      tarifas.agregarPeriodo(m.ctx(), {
        ...base,
        id: id(),
        desde: "2027-03-01",
        hasta: "2027-04-01",
      }),
      tarifas.darDeBajaPeriodo(m.ctx(), { ...base, periodoId: e.periodoId }),
    ];
    for (const r of await Promise.all(intentos))
      expect(r).toMatchObject({ ok: false, error: "TARIFA_COMPARTIDA" });
    await expect(
      dueno.query("update tarifa set redondeo = 1000 where id = $1", [e.tarifa.id]),
    ).rejects.toMatchObject({ constraint: "tarifa_vinculada_sin_edicion" });
    await expect(
      dueno.query(
        `insert into periodo_de_tarifa (empresa_id, sucursal_id, tarifa_id, noches, cargado_en, cargado_por)
         select empresa_id, sucursal_id, id, daterange('2028-01-01', '2028-02-01'), now(), creada_por from tarifa where id = $1`,
        [e.tarifa.id],
      ),
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("un tipo con precios en una tarifa compartida no cambia ni pierde su tipo de la empresa", async () => {
    const e = await escena();
    valor(await tarifas.vincularTarifa(m.ctx(), pedido(e.tarifa, [e.sucursal])));
    const otro = await deEmpresa();
    for (const tipoDeEmpresaId of [otro.id, null]) {
      expect(
        error(
          await reservas.editarTipoDeHabitacion(m.ctx(), {
            tipoId: e.origen.id,
            versionEsperada: e.origen.version,
            nombre: e.origen.nombre,
            encuadre: e.origen.encuadre,
            tipoDeEmpresaId,
          }),
        ),
      ).toBe("TIPO_CON_PRECIOS_COMPARTIDOS");
    }
  });

  it("desvincular dos veces devuelve yaEstaba la segunda sin escribir ni auditar de nuevo", async () => {
    const e = await escena();
    const tercera = await sucursalNueva();
    const p = pedido(e.tarifa, [e.sucursal, tercera]);
    const hecha = valor(await tarifas.vincularTarifa(m.ctx(), p));
    const version = async (tarifaId: string) =>
      (
        await dueno.query<{ version: number }>("select version from tarifa where id = $1", [
          tarifaId,
        ])
      ).rows[0]!.version;
    const desvincular = async (tarifaId: string, v?: number) =>
      tarifas.desvincularTarifa(m.ctx(), {
        tarifaId,
        versionEsperada: v ?? (await version(tarifaId)),
      });
    const vieja = await version(p.destinos[0]!.tarifaId);
    expect(valor(await desvincular(p.destinos[0]!.tarifaId))).toMatchObject({ yaEstaba: false });
    expect(valor(await desvincular(p.destinos[0]!.tarifaId, vieja))).toMatchObject({
      yaEstaba: true,
    });
    expect(await vinculadas(hecha.compartidaId)).toBe(2);
    // Quedando dos, sacar una deja suelta también a la otra.
    valor(await desvincular(e.tarifa.id));
    expect(await vinculadas(hecha.compartidaId)).toBe(0);
    expect(
      await contar(
        "select count(*) as n from auditoria_empresa where accion = 'TARIFA_DESVINCULADA' and entidad_id = $1",
        [p.destinos[0]!.tarifaId],
      ),
    ).toBe(1);
  });

  it("pide tarifas.editar y alcance sobre todas; otra empresa no la ve; límites de sucursales", async () => {
    const e = await escena();
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    expect(error(await tarifas.vincularTarifa(operador(), pedido(e.tarifa, [e.sucursal])))).toBe(
      "SIN_PERMISO",
    );
    expect(error(await tarifas.vincularTarifa(otra.ctx(), pedido(e.tarifa, [e.sucursal])))).toBe(
      "TARIFA_NO_ENCONTRADA",
    );
    expect(error(await tarifas.vincularTarifa(m.ctx(), pedido(e.tarifa, [m.sucursal])))).toBe(
      "DESTINOS_INVALIDOS",
    );
    const once = await Promise.all(Array.from({ length: 10 }, sucursalNueva));
    expect(error(await tarifas.vincularTarifa(m.ctx(), pedido(e.tarifa, once)))).toBe(
      "DEMASIADAS_SUCURSALES",
    );
  });

  it("dos vinculaciones a la vez del mismo origen: entra una sola", async () => {
    const e = await escena();
    const b = await sucursalNueva();
    const [x, y] = await Promise.all([
      tarifas.vincularTarifa(m.ctx(), pedido(e.tarifa, [e.sucursal])),
      tarifas.vincularTarifa(m.ctx(), pedido(e.tarifa, [b])),
    ]);
    expect([x.ok, y.ok].filter(Boolean)).toHaveLength(1);
    expect(error(x.ok ? y : x)).toBe("VERSION_DESACTUALIZADA");
  });

  it("vincular contra editar el origen a la vez: nunca queda vinculada con un cambio que no se copió", async () => {
    for (let vuelta = 0; vuelta < 5; vuelta++) {
      const e = await escena();
      const p = pedido(e.tarifa, [e.sucursal]);
      const [v, ed] = await Promise.all([
        tarifas.vincularTarifa(m.ctx(), p),
        tarifas.editarTarifa(m.ctx(), {
          tarifaId: e.tarifa.id,
          versionEsperada: e.tarifa.version,
          nombre: e.tarifa.nombre,
          redondeo: "10",
        }),
      ]);
      expect([v.ok, ed.ok].filter(Boolean)).toHaveLength(1);
      expect(
        await contar(
          `select count(*) as n from tarifa a join tarifa b on a.compartida_id = b.compartida_id and a.id < b.id
            where a.redondeo <> b.redondeo or a.nombre <> b.nombre`,
        ),
      ).toBe(0);
    }
  });

  it("vincular contra reasignar el tipo a la vez: los precios copiados siguen al mismo tipo de la empresa", async () => {
    for (let vuelta = 0; vuelta < 5; vuelta++) {
      const e = await escena();
      const otroTipo = await deEmpresa();
      await Promise.all([
        tarifas.vincularTarifa(m.ctx(), pedido(e.tarifa, [e.sucursal])),
        reservas.editarTipoDeHabitacion(m.ctx(), {
          tipoId: e.origen.id,
          versionEsperada: e.origen.version,
          nombre: e.origen.nombre,
          encuadre: e.origen.encuadre,
          tipoDeEmpresaId: otroTipo.id,
        }),
      ]);
      expect(
        await contar(
          `select count(*) as n from valor_de_tarifa vo join tarifa o on o.id = vo.tarifa_id
             join tarifa d on d.compartida_id = o.compartida_id and d.id <> o.id
             join valor_de_tarifa vd on vd.tarifa_id = d.id
             join categoria_de_recurso co on co.id = vo.categoria_id
             join categoria_de_recurso cd on cd.id = vd.categoria_id
            where o.id = $1 and co.tipo_de_empresa_id is distinct from cd.tipo_de_empresa_id`,
          [e.tarifa.id],
        ),
      ).toBe(0);
    }
  });

  it("el mapa tiene las restricciones nuevas y la reversión frena con datos y sin datos revierte", async () => {
    const { rows } = await dueno.query<{ nombre: string }>(
      `select conname as nombre from pg_constraint where conrelid = 'tarifa_compartida'::regclass and contype in ('p', 'u', 'f')
        union select 'tarifa_compartida_fkey' union select 'tarifa_compartida_sucursal_uk'
        union select (regexp_matches(pg_get_functiondef(p.oid), 'CONSTRAINT = ''([a-z_]+)''', 'g'))[1]
          from pg_proc p where p.proname in ('tarifa_compartida_validar_alta', 'tarifa_vinculada_sin_edicion', 'tarifa_vinculada_sin_partes_nuevas')`,
    );
    for (const { nombre } of rows) {
      expect(Object.keys(ERRORES_DE_TARIFAS_POR_RESTRICCION)).toContain(nombre);
    }
    const leer = (ruta: string) => readFile(join(CARPETA_DE_MIGRACIONES, ruta), "utf8");
    const reversion = await leer("reversiones/0237_revertir_tarifa_compartida.sql");
    const migracion = await leer("0237_tarifa_compartida.sql");
    await expect(dueno.query(reversion)).rejects.toMatchObject({ code: "55000" });
    await dueno.query("rollback");
    const aparte = await crearBaseAparte(base!);
    const cliente = new pg.Client({ connectionString: aparte.base.dueno });
    await cliente.connect();
    try {
      await cliente.query(reversion);
      await cliente.query(migracion);
      expect(
        (await cliente.query("select to_regclass('public.tarifa_compartida') as t")).rowCount,
      ).toBe(1);
    } finally {
      await cliente.end();
      await aparte.destruir();
    }
  });
});
