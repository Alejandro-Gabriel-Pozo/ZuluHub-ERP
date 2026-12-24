import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearCasosDeUsoDeTarifas,
  ERRORES_DE_TARIFAS_POR_RESTRICCION,
} from "../../src/modulos/tarifas/publico";
import { sucursalId } from "../../src/primitivas/identificadores/marca";
import type { SucursalId } from "../../src/primitivas/identificadores/marca";
import { fechaCivilDesdeTexto, sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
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
import { aplicarLaCompartida } from "./reservas-renglones-apoyo";
import { conAppDe } from "./fiscal-apoyo";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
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
  let alcanceForzado: readonly SucursalId[] | null = null;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    // `alcanceForzado` simula a quien solo alcanza algunas sucursales (hoy `tarifas.editar` es de roles que alcanzan todas).
    entorno = crearEntornoDeReservas(propia.base, 8, (tx) => ({
      ...tx,
      autorizacion: {
        delActor: (c) => tx.autorizacion.delActor(c),
        sucursalesDelActor: (c) =>
          alcanceForzado === null
            ? tx.autorizacion.sucursalesDelActor(c)
            : Promise.resolve(alcanceForzado),
      },
    }));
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

  /** Una tarifa vinculada entre la principal y otra sucursal, y su versión de hoy. */
  const vinculada = async () => {
    const e = await escena();
    const p = pedido(e.tarifa, [e.sucursal]);
    valor(await tarifas.vincularTarifa(m.ctx(), p));
    const otraTarifa = p.destinos[0]!.tarifaId;
    return { ...e, otraTarifa, base: await actualDe(e.tarifa.id) };
  };
  const actualDe = async (tarifaId: string) => ({
    tarifaId,
    versionEsperada: (
      await dueno.query<{ version: number }>("select version from tarifa where id = $1", [tarifaId])
    ).rows[0]!.version,
  });
  /** Lo que P1 obliga a que sea igual, tarifa por tarifa (más los precios, para ver que no se tocan). */
  const foto = async (tarifaId: string) =>
    (
      await dueno.query<{ f: string }>(
        `select concat_ws(';', t.nombre, t.redondeo, t.estado, t.version,
           (select string_agg(p.noches::text, ',' order by p.noches) from periodo_de_tarifa p where p.tarifa_id = t.id and p.vigente),
           (select string_agg(v.importe::text, ',' order by v.importe) from valor_de_tarifa v where v.tarifa_id = t.id)) as f
         from tarifa t where t.id = $1`,
        [tarifaId],
      )
    ).rows[0]!.f;
  const sinVersion = async (tarifaId: string) => {
    const partes = (await foto(tarifaId)).split(";");
    partes.splice(3, 1);
    return partes.join(";");
  };
  const auditorias = (accion: string, ids: readonly string[]) =>
    contar(
      "select count(*) as n from auditoria_empresa where accion = $1 and entidad_id = any($2)",
      [accion, ids],
    );

  it("nombre, redondeo, pausa y temporadas llegan a todas, desde cualquiera, y repetir no duplica", async () => {
    const e = await vinculada();
    const par = [e.tarifa.id, e.otraTarifa];
    const iguales = async () =>
      expect(await sinVersion(e.otraTarifa)).toBe(await sinVersion(par[0]!));

    const nombre = nombreUnico("Nuevo");
    const editar = { ...e.base, nombre, redondeo: "10" as const };
    expect(valor(await tarifas.editarTarifa(m.ctx(), editar)).yaEstaba).toBe(false);
    expect(valor(await tarifas.editarTarifa(m.ctx(), editar)).yaEstaba).toBe(true);
    expect(await auditorias("TARIFA_EDITADA", par)).toBe(2);
    await iguales();

    // Desde la OTRA sucursal.
    const alta = {
      ...(await actualDe(e.otraTarifa)),
      id: id(),
      desde: "2027-03-01",
      hasta: "2027-04-01",
    };
    const primera = valor(await tarifas.agregarPeriodo(m.ctx(), alta));
    expect(valor(await tarifas.agregarPeriodo(m.ctx(), alta)).yaExistia).toBe(true);
    expect(await filasDe("periodo_de_tarifa", e.tarifa.id)).toBe(2);
    expect(await filasDe("periodo_de_tarifa", e.otraTarifa)).toBe(2);
    await iguales();

    const baja = { ...(await actualDe(e.otraTarifa)), periodoId: primera.periodo.id };
    expect(valor(await tarifas.darDeBajaPeriodo(m.ctx(), baja)).yaEstaba).toBe(false);
    expect(valor(await tarifas.darDeBajaPeriodo(m.ctx(), baja)).yaEstaba).toBe(true);
    await iguales();

    const pausa = await actualDe(e.tarifa.id);
    expect(valor(await tarifas.pausarTarifa(m.ctx(), pausa)).yaEstaba).toBe(false);
    expect(valor(await tarifas.pausarTarifa(m.ctx(), pausa)).yaEstaba).toBe(true);
    expect(await auditorias("TARIFA_PAUSADA", par)).toBe(2);
    await iguales();
    valor(await tarifas.reactivarTarifa(m.ctx(), await actualDe(e.otraTarifa)));
    await iguales();
    // Quien miraba la versión vieja de la otra se entera.
    expect(error(await tarifas.pausarTarifa(m.ctx(), { ...pausa, tarifaId: e.otraTarifa }))).toBe(
      "VERSION_DESACTUALIZADA",
    );
  });

  it("si en una sucursal el nombre ya existe o una no está en el alcance, no cambia ninguna", async () => {
    const e = await vinculada();
    const antes = [await foto(e.tarifa.id), await foto(e.otraTarifa)];
    const ajena = valor(
      await tarifas.crearTarifa(m.ctx(), {
        id: id(),
        sucursalId: e.sucursal,
        nombre: nombreUnico("Ocupado"),
        unidadDeCobro: "UNIDAD_NOCHE",
        redondeo: "100",
        conceptoBase: { id: id(), productoId: alojamiento, cobro: "POR_CANTIDAD_DE_ADULTOS" },
      }),
    ).tarifa;
    expect(
      error(
        await tarifas.editarTarifa(m.ctx(), { ...e.base, nombre: ajena.nombre, redondeo: "100" }),
      ),
    ).toBe("TARIFA_YA_EXISTE");

    alcanceForzado = [sucursalId(m.sucursal)];
    try {
      const intentos = [
        await tarifas.editarTarifa(m.ctx(), {
          ...e.base,
          nombre: nombreUnico("X"),
          redondeo: "10",
        }),
        await tarifas.pausarTarifa(m.ctx(), e.base),
        await tarifas.agregarPeriodo(m.ctx(), {
          ...e.base,
          id: id(),
          desde: "2027-05-01",
          hasta: "2027-06-01",
        }),
        await tarifas.darDeBajaPeriodo(m.ctx(), { ...e.base, periodoId: e.periodoId }),
        await tarifas.cargarValores(m.ctx(), {
          ...e.base,
          valores: [unValor(e.periodoId, e.origen.id, "1")],
        }),
        await tarifas.cargarRegla(m.ctx(), {
          ...e.base,
          id: id(),
          periodoId: e.periodoId,
          cuando: "DIA_DE_SEMANA",
          diaDeSemana: 2,
          productoId: alojamiento,
          categoriaId: e.origen.id,
          clave: "ADULTOS",
          adultos: 2,
          armadoId: null,
          tipo: "PORCENTAJE",
          valor: "5",
        }),
        await tarifas.agregarConcepto(m.ctx(), {
          ...e.base,
          id: id(),
          productoId: alojamiento,
          rol: "ADICIONAL",
          cobro: "POR_MENOR",
          incluido: false,
        }),
      ];
      for (const r of intentos)
        expect(r).toMatchObject({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
    } finally {
      alcanceForzado = null;
    }
    expect(error(await tarifas.pausarTarifa(otra.ctx(), e.base))).toBe("TARIFA_NO_ENCONTRADA");
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    expect(error(await tarifas.pausarTarifa(operador(), e.base))).toBe("SIN_PERMISO");
    expect([await foto(e.tarifa.id), await foto(e.otraTarifa)]).toEqual(antes);
  });

  /** El precio y la regla vigentes de una tarifa, por tipo de la empresa. */
  const preciosDe = async (tarifaId: string) =>
    (
      await dueno.query<{ f: string }>(
        `select concat_ws('|', x.que, c.tipo_de_empresa_id, x.producto_id, x.adultos, x.rige) as f from (
           select distinct on (periodo_id, categoria_id, producto_id, adultos) 'V' as que, categoria_id, producto_id, adultos, coalesce(importe::text, '-') as rige
             from valor_de_tarifa where tarifa_id = $1 order by periodo_id, categoria_id, producto_id, adultos, vigente_desde desc) x
           join categoria_de_recurso c on c.id = x.categoria_id
         union all
         select concat_ws('|', 'R', c.tipo_de_empresa_id, y.producto_id, y.adultos, y.rige) from (
           select distinct on (periodo_id, categoria_id, producto_id, adultos, cuando, dia_de_semana) categoria_id, producto_id, adultos, coalesce(valor::text, '-') as rige
             from regla_de_tarifa where tarifa_id = $1 order by periodo_id, categoria_id, producto_id, adultos, cuando, dia_de_semana, vigente_desde desc) y
           left join categoria_de_recurso c on c.id = y.categoria_id
         order by 1`,
        [tarifaId],
      )
    ).rows.map((r) => r.f);
  const unValor = (
    periodoId: string,
    categoriaId: string,
    importe: string | null,
    adultos = 2,
  ) => ({
    id: id(),
    periodoId,
    categoriaId,
    productoId: alojamiento,
    clave: "ADULTOS" as const,
    adultos,
    armadoId: null,
    importe,
  });
  const periodoDe = async (tarifaId: string) =>
    (
      await dueno.query<{ id: string }>(
        "select id from periodo_de_tarifa where tarifa_id = $1 and vigente order by noches limit 1",
        [tarifaId],
      )
    ).rows[0]!.id;

  it("precios, reglas y conceptos llegan a todas, desde cualquiera, y repetir no duplica", async () => {
    const e = await vinculada();
    const iguales = async () => {
      expect(await preciosDe(e.otraTarifa)).toEqual(await preciosDe(e.tarifa.id));
    };
    const carga = { ...e.base, valores: [unValor(e.periodoId, e.origen.id, "61000")] };
    valor(await tarifas.cargarValores(m.ctx(), carga));
    const filas = await filasDe("valor_de_tarifa", e.otraTarifa);
    expect(valor(await tarifas.cargarValores(m.ctx(), carga)).yaExistia).toBe(true);
    expect(await filasDe("valor_de_tarifa", e.otraTarifa)).toBe(filas);
    expect((await preciosDe(e.otraTarifa)).join()).toContain("61000");
    await iguales();

    // Desde la OTRA sucursal, con su tipo y su período.
    const periodoAjeno = await periodoDe(e.otraTarifa);
    const regla = {
      ...(await actualDe(e.otraTarifa)),
      id: id(),
      periodoId: periodoAjeno,
      cuando: "DIA_DE_SEMANA" as const,
      diaDeSemana: 5,
      productoId: alojamiento,
      categoriaId: e.destino.id,
      clave: "ADULTOS" as const,
      adultos: 2,
      armadoId: null,
      tipo: "PORCENTAJE" as const,
      valor: "15",
    };
    valor(await tarifas.cargarRegla(m.ctx(), regla));
    expect(valor(await tarifas.cargarRegla(m.ctx(), regla)).yaExistia).toBe(true);
    await iguales();

    const producto = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Desayuno") });
    const alta = {
      ...(await actualDe(e.tarifa.id)),
      id: id(),
      productoId: producto,
      rol: "ADICIONAL",
      cobro: "POR_CANTIDAD_DE_ADULTOS",
      incluido: false,
    };
    const agregado = valor(await tarifas.agregarConcepto(m.ctx(), alta));
    expect(valor(await tarifas.agregarConcepto(m.ctx(), alta)).yaExistia).toBe(true);
    expect(await filasDe("concepto_de_tarifa", e.otraTarifa)).toBe(2);
    valor(
      await tarifas.cargarValores(m.ctx(), {
        ...(await actualDe(e.tarifa.id)),
        valores: [{ ...unValor(e.periodoId, e.origen.id, "9000"), productoId: producto }],
      }),
    );
    await iguales();

    const quitar = { ...(await actualDe(e.tarifa.id)), conceptoId: agregado.concepto.id };
    expect(valor(await tarifas.quitarConcepto(m.ctx(), quitar)).yaEstaba).toBe(false);
    expect(valor(await tarifas.quitarConcepto(m.ctx(), quitar)).yaEstaba).toBe(true);
    await iguales();
    expect(
      await contar(
        "select count(*) as n from concepto_de_tarifa where tarifa_id = $1 and vigente",
        [e.otraTarifa],
      ),
    ).toBe(1);
  });

  it("un tipo asignado después de vincular no cotiza hasta que se le carga; uno sin asignar no admite precio", async () => {
    const e = await vinculada();
    const tarde = await deEmpresa();
    const origen = await tipo(m.sucursal, tarde.id);
    // La otra sucursal todavía no tiene ese tipo: el precio queda solo donde existe.
    valor(
      await tarifas.cargarValores(m.ctx(), {
        ...(await actualDe(e.tarifa.id)),
        valores: [unValor(e.periodoId, origen.id, "30000")],
      }),
    );
    await tipo(e.sucursal, tarde.id);
    expect((await preciosDe(e.otraTarifa)).join()).not.toContain("30000");
    // La tarifa se sigue pudiendo editar y vincular a otra sucursal.
    valor(
      await tarifas.editarTarifa(m.ctx(), {
        ...(await actualDe(e.tarifa.id)),
        nombre: nombreUnico("Z"),
        redondeo: "10",
      }),
    );
    const tercera = await sucursalNueva();
    await tipo(tercera, tarde.id);
    const actual = await actualDe(e.tarifa.id);
    valor(
      await tarifas.vincularTarifa(
        m.ctx(),
        pedido({ id: e.tarifa.id, version: actual.versionEsperada }, [tercera]),
      ),
    );
    // Volver a guardar el mismo precio lo completa donde faltaba.
    valor(
      await tarifas.cargarValores(m.ctx(), {
        ...(await actualDe(e.tarifa.id)),
        valores: [unValor(e.periodoId, origen.id, "30000")],
      }),
    );
    expect((await preciosDe(e.otraTarifa)).join()).toContain("30000");

    const suelto = await tipo(m.sucursal, null);
    expect(
      error(
        await tarifas.cargarValores(m.ctx(), {
          ...(await actualDe(e.tarifa.id)),
          valores: [unValor(e.periodoId, suelto.id, "1000")],
        }),
      ),
    ).toBe("TIPOS_SIN_ASIGNAR");
  });

  it("la base no confirma un precio, una regla ni un concepto distinto en una sola", async () => {
    const e = await vinculada();
    const comunes = [e.tarifa.id, m.persona];
    const sentencias: readonly string[] = [
      `insert into valor_de_tarifa (empresa_id, sucursal_id, tarifa_id, periodo_id, categoria_id, producto_id, clave_de_ocupacion, adultos, importe, cargado_por)
         select empresa_id, sucursal_id, tarifa_id, periodo_id, categoria_id, producto_id, clave_de_ocupacion, adultos, 1, $2 from valor_de_tarifa where tarifa_id = $1 limit 1`,
      `insert into regla_de_tarifa (empresa_id, sucursal_id, tarifa_id, periodo_id, cuando, dia_de_semana, producto_id, categoria_id, clave_de_ocupacion, adultos, tipo_de_regla, valor, cargada_por)
         select empresa_id, sucursal_id, tarifa_id, periodo_id, cuando, dia_de_semana, producto_id, categoria_id, clave_de_ocupacion, adultos, 'PORCENTAJE', 99, $2 from regla_de_tarifa where tarifa_id = $1 limit 1`,
      `update concepto_de_tarifa set vigente = false, dado_de_baja_en = now(), dado_de_baja_por = $2 where tarifa_id = $1`,
    ];
    for (const sentencia of sentencias) {
      await conAppDe(propia.base, m, async (s) => {
        expect(await s.intentar(sentencia, comunes), sentencia).toMatchObject({ ok: true });
        expect(await s.intentar("set constraints all immediate"), sentencia).toMatchObject({
          ok: false,
        });
      });
    }
  });

  it("dos precios a la vez desde sucursales distintas: nunca quedan distintas", async () => {
    for (let vuelta = 0; vuelta < 5; vuelta++) {
      const e = await vinculada();
      const ajeno = await periodoDe(e.otraTarifa);
      const [a, b] = await Promise.all([
        tarifas.cargarValores(m.ctx(), {
          ...e.base,
          valores: [unValor(e.periodoId, e.origen.id, "70000")],
        }),
        tarifas.cargarValores(m.ctx(), {
          ...(await actualDe(e.otraTarifa)),
          valores: [unValor(ajeno, e.destino.id, "80000")],
        }),
      ]);
      expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
      expect(error(a.ok ? b : a)).toBe("VERSION_DESACTUALIZADA");
      expect(await preciosDe(e.otraTarifa)).toEqual(await preciosDe(e.tarifa.id));
    }
  });

  it("vincular que copiaría 5001 precios se rechaza entero, sin crear nada", async () => {
    const e = await escena();
    let actual = await actualDe(e.tarifa.id);
    // La escena ya tiene 1 precio y 1 regla: con 1665 más son 1667, y por 3 sucursales, 5001.
    const periodos: string[] = [];
    const inicio = fechaCivilDesdeTexto("2027-03-01");
    if (!inicio.ok) throw new Error("fecha inválida");
    for (let semana = 0; semana < 19; semana++) {
      const desde = sumarDiasCiviles(inicio.valor, semana * 7);
      const hasta = sumarDiasCiviles(inicio.valor, semana * 7 + 7);
      if (!desde.ok || !hasta.ok) throw new Error("fecha inválida");
      periodos.push(
        valor(
          await tarifas.agregarPeriodo(m.ctx(), {
            ...actual,
            id: id(),
            desde: desde.valor,
            hasta: hasta.valor,
          }),
        ).periodo.id,
      );
      actual = await actualDe(e.tarifa.id);
    }
    const valores = periodos
      .flatMap((p) => Array.from({ length: 90 }, (_, k) => unValor(p, e.origen.id, "1000", k + 3)))
      .slice(0, 1665);
    for (let desde = 0; desde < valores.length; desde += 500) {
      valor(
        await tarifas.cargarValores(m.ctx(), {
          ...(await actualDe(e.tarifa.id)),
          valores: valores.slice(desde, desde + 500),
        }),
      );
    }
    const sucursales = [e.sucursal, await sucursalNueva(), await sucursalNueva()];
    const ahora = await actualDe(e.tarifa.id);
    const p = pedido({ id: e.tarifa.id, version: ahora.versionEsperada }, sucursales);
    expect(error(await tarifas.vincularTarifa(m.ctx(), p))).toBe("DEMASIADOS_PRECIOS");
    expect(
      await contar("select count(*) as n from tarifa where id = any($1)", [
        p.destinos.map((d) => d.tarifaId),
      ]),
    ).toBe(0);
    expect(
      await contar("select count(*) as n from tarifa where id = $1 and compartida_id is not null", [
        e.tarifa.id,
      ]),
    ).toBe(0);
  }, 240_000);

  it("de a UNA sucursal entra entera aunque pase los 5000 precios y lo que admite una sola sentencia; todo o nada, sin duplicar; y el concepto se puede quitar", async () => {
    const e = await escena();
    const extra = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Extra") });
    let actual = await actualDe(e.tarifa.id);
    const concepto = valor(
      await tarifas.agregarConcepto(m.ctx(), {
        ...actual,
        id: id(),
        productoId: extra,
        rol: "ADICIONAL",
        cobro: "POR_CANTIDAD_DE_ADULTOS",
        incluido: false,
      }),
    ).concepto;
    const inicio = fechaCivilDesdeTexto("2027-03-01");
    if (!inicio.ok) throw new Error("fecha inválida");
    const periodos: string[] = [];
    for (let semana = 0; semana < 67; semana++) {
      const desde = sumarDiasCiviles(inicio.valor, semana * 7);
      const hasta = sumarDiasCiviles(inicio.valor, semana * 7 + 7);
      if (!desde.ok || !hasta.ok) throw new Error("fecha inválida");
      actual = await actualDe(e.tarifa.id);
      periodos.push(
        valor(
          await tarifas.agregarPeriodo(m.ctx(), {
            ...actual,
            id: id(),
            desde: desde.valor,
            hasta: hasta.valor,
          }),
        ).periodo.id,
      );
    }
    // 6030 precios: más de lo que entra en un solo INSERT (65.535 parámetros / 11 columnas).
    const valores = periodos.flatMap((p) =>
      Array.from({ length: 90 }, (_, k) => ({
        ...unValor(p, e.origen.id, "1000", k + 1),
        productoId: extra,
      })),
    );
    for (let desde = 0; desde < valores.length; desde += 500) {
      valor(
        await tarifas.cargarValores(m.ctx(), {
          ...(await actualDe(e.tarifa.id)),
          valores: valores.slice(desde, desde + 500),
        }),
      );
    }
    const preciosDeLaTarifa = (tarifaId: string) => filasDe("valor_de_tarifa", tarifaId);
    const [uno, dos] = [e.sucursal, await sucursalNueva()];
    await tipo(dos, e.comun.id);
    const version = (await actualDe(e.tarifa.id)).versionEsperada;
    const origen = { id: e.tarifa.id, version };

    // Dos sucursales juntas pasan el tope: no se crea nada.
    const juntas = pedido(origen, [uno, dos]);
    expect(error(await tarifas.vincularTarifa(m.ctx(), juntas))).toBe("DEMASIADOS_PRECIOS");
    const tarifasCreadas = (ids: readonly string[]) =>
      contar("select count(*) as n from tarifa where id = any($1)", [ids]);
    expect(await tarifasCreadas(juntas.destinos.map((d) => d.tarifaId))).toBe(0);

    // De a una, dos personas a la vez: entra una sola y entera.
    const pedidos = [pedido(origen, [uno]), pedido(origen, [dos])];
    const hechos = await Promise.all(pedidos.map((p) => tarifas.vincularTarifa(m.ctx(), p)));
    expect(hechos.filter((h) => h.ok)).toHaveLength(1);
    const gana = hechos[0]!.ok ? 0 : 1;
    const p = pedidos[gana]!;
    const nueva = p.destinos[0]!.tarifaId;
    expect(await preciosDeLaTarifa(nueva)).toBe(6031);
    expect(await tarifasCreadas([pedidos[1 - gana]!.destinos[0]!.tarifaId])).toBe(0);
    // El doble clic no duplica.
    expect(valor(await tarifas.vincularTarifa(m.ctx(), p)).yaExistia).toBe(true);
    expect(await preciosDeLaTarifa(nueva)).toBe(6031);

    // Quitar el concepto retira sus precios en las dos, y repetirlo no escribe.
    const quitar = { ...(await actualDe(e.tarifa.id)), conceptoId: concepto.id };
    expect(valor(await tarifas.quitarConcepto(m.ctx(), quitar)).yaEstaba).toBe(false);
    expect(valor(await tarifas.quitarConcepto(m.ctx(), quitar)).yaEstaba).toBe(true);
    for (const tarifaId of [e.tarifa.id, nueva]) {
      expect(
        await contar(
          "select count(*) as n from valor_de_tarifa where tarifa_id = $1 and producto_id = $2 and importe is null",
          [tarifaId, extra],
        ),
      ).toBe(6030);
    }
  }, 400_000);

  // 5000 filas con su auditoría, una por una: tarda decenas de segundos y con la máquina cargada pasa del tope común.
  it("la carga más grande (500 precios) entra entera en diez sucursales: el tope de 5000 no la alcanza", async () => {
    const e = await escena();
    const sucursales = [e.sucursal];
    for (let k = 0; k < 8; k++) {
      const s = await sucursalNueva();
      await tipo(s, e.comun.id);
      sucursales.push(s);
    }
    valor(await tarifas.vincularTarifa(m.ctx(), pedido(e.tarifa, sucursales)));
    let actual = await actualDe(e.tarifa.id);
    const periodos = [e.periodoId];
    for (let mes = 3; mes <= 7; mes++) {
      periodos.push(
        valor(
          await tarifas.agregarPeriodo(m.ctx(), {
            ...actual,
            id: id(),
            desde: `2027-0${mes}-01`,
            hasta: `2027-0${mes}-20`,
          }),
        ).periodo.id,
      );
      actual = await actualDe(e.tarifa.id);
    }
    const valores = periodos
      .flatMap((p) => Array.from({ length: 90 }, (_, k) => unValor(p, e.origen.id, "12345", k + 3)))
      .slice(0, 500);
    expect(
      valor(await tarifas.cargarValores(m.ctx(), { ...actual, valores })).cargados,
    ).toHaveLength(500);
    expect(
      await contar(
        "select count(*) as n from valor_de_tarifa v join tarifa t on t.id = v.tarifa_id where v.importe = 12345 and t.compartida_id = (select compartida_id from tarifa where id = $1)",
        [e.tarifa.id],
      ),
    ).toBe(5000);
  }, 240_000);

  it("la base no confirma una propagación a medias, ni con el rol de la aplicación ni con el dueño", async () => {
    const e = await vinculada();
    const antes = [await foto(e.tarifa.id), await foto(e.otraTarifa)];
    const aMedias = [
      `update tarifa set redondeo = 1000 where id = '${e.tarifa.id}'`,
      `update tarifa set estado = 'PAUSADA' where id = '${e.tarifa.id}'`,
    ];
    for (const sentencia of aMedias) {
      await expect(dueno.query(sentencia), sentencia).rejects.toMatchObject({
        constraint: "tarifa_compartida_dispareja",
      });
    }
    await conAppDe(propia.base, m, async (s) => {
      expect((await s.intentar(aMedias[0]!)).ok).toBe(true);
      expect(await s.intentar("set constraints all immediate")).toMatchObject({
        ok: false,
        restriccion: "tarifa_compartida_dispareja",
      });
    });
    // Cargar o dar de baja una temporada exige la persona del contexto: se prueba con el rol de la aplicación.
    const deTemporada: readonly [string, unknown[]][] = [
      [
        "update periodo_de_tarifa set vigente = false, dado_de_baja_en = now(), dado_de_baja_por = $2 where tarifa_id = $1",
        [e.tarifa.id, m.persona],
      ],
      [
        `insert into periodo_de_tarifa (empresa_id, sucursal_id, tarifa_id, noches, cargado_en, cargado_por)
           select empresa_id, sucursal_id, id, daterange('2028-01-01', '2028-02-01'), now(), $2 from tarifa where id = $1`,
        [e.tarifa.id, m.persona],
      ],
    ];
    for (const [sentencia, parametros] of deTemporada) {
      await conAppDe(propia.base, m, async (s) => {
        expect((await s.intentar(sentencia, parametros)).ok, sentencia).toBe(true);
        expect(await s.intentar("set constraints all immediate")).toMatchObject({
          ok: false,
          restriccion: "tarifa_compartida_dispareja",
        });
      });
    }
    expect([await foto(e.tarifa.id), await foto(e.otraTarifa)]).toEqual(antes);
  });

  it("editar contra pausar a la vez, desde sucursales distintas: nunca quedan distintas", async () => {
    for (let vuelta = 0; vuelta < 5; vuelta++) {
      const e = await vinculada();
      const [a, b] = await Promise.all([
        tarifas.editarTarifa(m.ctx(), { ...e.base, nombre: nombreUnico("Y"), redondeo: "10" }),
        tarifas.pausarTarifa(m.ctx(), await actualDe(e.otraTarifa)),
      ]);
      expect([a.ok, b.ok].filter(Boolean).length).toBeGreaterThanOrEqual(1);
      expect(await sinVersion(e.otraTarifa)).toBe(await sinVersion(e.tarifa.id));
    }
  });

  it("agregar una temporada contra desvincular a la vez: o la reciben las dos o queda solo en la editada", async () => {
    for (let vuelta = 0; vuelta < 5; vuelta++) {
      const e = await vinculada();
      const [alta, suelta] = await Promise.all([
        tarifas.agregarPeriodo(m.ctx(), {
          ...e.base,
          id: id(),
          desde: "2027-03-01",
          hasta: "2027-04-01",
        }),
        tarifas.desvincularTarifa(m.ctx(), await actualDe(e.otraTarifa)),
      ]);
      expect([alta.ok, suelta.ok].filter(Boolean).length).toBeGreaterThanOrEqual(1);
      const [propias, ajenas] = [
        await filasDe("periodo_de_tarifa", e.tarifa.id),
        await filasDe("periodo_de_tarifa", e.otraTarifa),
      ];
      if (alta.ok && !suelta.ok) expect([propias, ajenas]).toEqual([2, 2]);
      if (!alta.ok) expect([propias, ajenas]).toEqual([1, 1]);
      if (alta.ok && suelta.ok) expect(propias).toBe(2);
    }
  });

  it("desvincular conserva los precios, las temporadas y las reglas de cada sucursal", async () => {
    const e = await vinculada();
    const tablas = [
      "concepto_de_tarifa",
      "periodo_de_tarifa",
      "valor_de_tarifa",
      "regla_de_tarifa",
    ];
    const cuenta = async () =>
      Promise.all([
        ...tablas.map((t) => filasDe(t, e.tarifa.id)),
        ...tablas.map((t) => filasDe(t, e.otraTarifa)),
      ]);
    const antes = [await cuenta(), await sinVersion(e.tarifa.id), await sinVersion(e.otraTarifa)];
    valor(await tarifas.desvincularTarifa(m.ctx(), await actualDe(e.otraTarifa)));
    valor(await tarifas.desvincularTarifa(m.ctx(), await actualDe(e.otraTarifa)));
    expect([await cuenta(), await sinVersion(e.tarifa.id), await sinVersion(e.otraTarifa)]).toEqual(
      antes,
    );
    expect(antes[0]).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
  });

  it("una reserva hecha conserva su precio cuando la tarifa vinculada cambia", async () => {
    const dia = (n: number) => {
      const r = sumarDiasCiviles(hoyDeNegocio(), n);
      if (!r.ok) throw new Error(r.error);
      return r.valor;
    };
    const comun = await deEmpresa();
    const origen = await tipo(m.sucursal, comun.id);
    const sucursal = await sucursalNueva();
    await tipo(sucursal, comun.id);
    let t = valor(
      await tarifas.crearTarifa(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Vigente"),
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
        desde: dia(0),
        hasta: dia(60),
      }),
    );
    t = valor(
      await tarifas.cargarValores(m.ctx(), {
        tarifaId: t.id,
        versionEsperada: periodo.tarifa.version,
        valores: [
          {
            id: id(),
            periodoId: periodo.periodo.id,
            categoriaId: origen.id,
            productoId: alojamiento,
            clave: "ADULTOS",
            adultos: 2,
            armadoId: null,
            importe: "70000",
          },
        ],
      }),
    ).tarifa;
    valor(await tarifas.vincularTarifa(m.ctx(), pedido(t, [sucursal])));
    const habitacion = valor(
      await reservas.crearHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("H"),
        tipoId: origen.id,
      }),
    ).habitacion;
    const estadia = valor(
      await reservas.crearEstadia(m.ctx(), {
        id: id(),
        habitacionId: habitacion.id,
        entrada: dia(5),
        salida: dia(7),
        titular: "Ana Pérez",
        adultos: 2,
        menores: 0,
      }),
    ).estadia;
    valor(
      await reservas.pactarPrecio(m.ctx(), { id: id(), estadiaId: estadia.id, tarifaId: t.id }),
    );
    const pactado = async () =>
      (
        await dueno.query<{ noche: string; importe: string; estado: string }>(
          "select noche::text, importe::text, estado from renglon_pactado where estadia_id = $1 order by noche",
          [estadia.id],
        )
      ).rows;
    const antes = await pactado();
    expect(antes).toHaveLength(2);
    valor(
      await tarifas.cargarValores(m.ctx(), {
        ...(await actualDe(t.id)),
        valores: [unValor(periodo.periodo.id, origen.id, "99000")],
      }),
    );
    valor(
      await tarifas.editarTarifa(m.ctx(), {
        ...(await actualDe(t.id)),
        nombre: t.nombre,
        redondeo: "1000",
      }),
    );
    valor(
      await tarifas.darDeBajaPeriodo(m.ctx(), {
        ...(await actualDe(t.id)),
        periodoId: periodo.periodo.id,
      }),
    );
    valor(await tarifas.pausarTarifa(m.ctx(), await actualDe(t.id)));
    expect(await pactado()).toEqual(antes);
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
      expect([v.ok, ed.ok].filter(Boolean).length).toBeGreaterThanOrEqual(1);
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
          from pg_proc p where p.proname in ('tarifa_compartida_validar_alta', 'tarifa_vinculada_sin_edicion', 'tarifa_vinculada_sin_partes_nuevas', 'tarifa_compartida_pareja', 'tarifa_compartida_precio_parejo')`,
    );
    for (const { nombre } of rows) {
      expect(Object.keys(ERRORES_DE_TARIFAS_POR_RESTRICCION)).toContain(nombre);
    }
    const leer = (ruta: string) => readFile(join(CARPETA_DE_MIGRACIONES, ruta), "utf8");
    const reversion = await leer("reversiones/0237_revertir_tarifa_compartida.sql");
    const propagacion =
      (await leer("reversiones/0240_revertir_precios_en_tarifas_compartidas.sql")) +
      (await leer("reversiones/0239_revertir_propagacion_de_tarifa_compartida.sql"));
    await expect(dueno.query(reversion)).rejects.toMatchObject({ code: "55000" });
    await dueno.query("rollback");
    // Revertida solo 0240 (confirmada, y vuelta a aplicar al final), la aplicación no puede editar precios ni conceptos de una vinculada.
    const v = await vinculada();
    await dueno.query(await leer("reversiones/0240_revertir_precios_en_tarifas_compartidas.sql"));
    try {
      for (const sentencia of [
        "update concepto_de_tarifa set vigente = false, dado_de_baja_en = now(), dado_de_baja_por = $2 where tarifa_id = $1",
        `insert into valor_de_tarifa (empresa_id, sucursal_id, tarifa_id, periodo_id, categoria_id, producto_id, clave_de_ocupacion, adultos, importe, cargado_por)
           select empresa_id, sucursal_id, tarifa_id, periodo_id, categoria_id, producto_id, clave_de_ocupacion, adultos, 1, $2 from valor_de_tarifa where tarifa_id = $1 limit 1`,
      ]) {
        await conAppDe(propia.base, m, async (sesion) => {
          expect(await sesion.intentar(sentencia, [v.tarifa.id, m.persona])).toMatchObject({
            ok: false,
            restriccion: "tarifa_vinculada_sin_edicion",
          });
        });
      }
    } finally {
      await dueno.query(await leer("0240_precios_en_tarifas_compartidas.sql"));
    }
    // Revertida 0239 (dentro de una transacción que se deshace), una vinculada vuelve a no editarse.
    const e = await vinculada();
    await dueno.query("begin");
    try {
      await dueno.query(propagacion);
      await expect(
        dueno.query("update tarifa set nombre = $2 where id = $1", [
          e.tarifa.id,
          nombreUnico("Rev"),
        ]),
      ).rejects.toMatchObject({ constraint: "tarifa_vinculada_sin_edicion" });
    } finally {
      await dueno.query("rollback");
    }
    const aparte = await crearBaseAparte(base!);
    const cliente = new pg.Client({ connectionString: aparte.base.dueno });
    await cliente.connect();
    try {
      await cliente.query(propagacion);
      await cliente.query(reversion);
      await cliente.query(await aplicarLaCompartida());
      expect(
        (await cliente.query("select to_regclass('public.tarifa_compartida') as t")).rowCount,
      ).toBe(1);
    } finally {
      await cliente.end();
      await aparte.destruir();
    }
  });
});
