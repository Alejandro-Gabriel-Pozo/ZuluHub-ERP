import { randomUUID } from "node:crypto";
import { sql, type Kysely } from "kysely";
import pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearAuditoriaDePostgres,
  type AuditoriaDb,
} from "../../src/adaptadores/postgres/auditoria";
import {
  crearAutorizacionDeLecturaDePostgres,
  crearAutorizacionDePostgres,
  type AutorizacionDb,
} from "../../src/adaptadores/postgres/autorizacion";
import {
  crearTransacciones,
  type SinTablas,
  type TransaccionesDePostgres,
} from "../../src/adaptadores/postgres/transacciones";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import {
  crearRepositorioDeProductos,
  type CatalogoDb,
  type RepositorioDeProductos,
} from "../../src/modulos/catalogo/publico";
import { crearRepositorioDeEmpresas, type EmpresasDb } from "../../src/modulos/empresas/publico";
import type { Capacidad } from "../../src/modulos/reservas/publico";
import {
  crearCasosDeUsoDeTarifas,
  crearConsultasDeTarifas,
  crearRepositoriosDeTarifas,
  ERRORES_DE_TARIFAS_POR_RESTRICCION,
  type TxDeTarifas,
} from "../../src/modulos/tarifas/publico";
import { crearRepositoriosDeReservas } from "../../src/modulos/reservas/publico";
import { crearRepositorioDeTenants, type TenantsDb } from "../../src/modulos/tenants/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { productoDeBase } from "./catalogo-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import type { BaseDePruebas } from "./global";
import {
  armarCasosDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";

/**
 * Tarifas (T2 de Reservas, migración 0191) con una base real y los roles reales: el guard primero (el operador mira y cotiza, no carga), la validación, la idempotencia de cada caso, la
 * concurrencia con DOS actores a la vez sobre la MISMA tarifa (una pasa y la otra recibe `VERSION_DESACTUALIZADA` sin dejar nada), la atomicidad (si la auditoría falla no queda nada), el
 * aislamiento entre empresas y entre sucursales, y la cotización de punta a punta sobre lo vigente (feriado, día de la semana y un valor que cambia).
 * Previene: un doble clic que carga dos veces, dos personas que editan la misma tarifa y una pisa a la otra sin saberlo, un precio a medias si algo falla, y la tarifa de una empresa o de
 * otra sucursal vista o cambiada desde otra.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const REGLAS: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    reservas: { ...CATALOGO_DE_MODULOS.reservas, estado: "disponible" },
  },
  permisos: PERMISOS_DE_EMPRESA,
};

const DOBLE: Capacidad = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 0,
  maximoCamasExtra: 1,
  maximoCunas: 1,
};

type TxDePrueba = TxDeTarifas &
  Readonly<{ db: Kysely<SinTablas>; productos: RepositorioDeProductos }>;

function crearEntornoDeTarifas(
  b: BaseDePruebas,
  ajustar: (tx: TxDePrueba) => TxDePrueba,
): TransaccionesDePostgres<TxDePrueba> {
  const armarTx = (db: Kysely<SinTablas>, autorizacion: TxDePrueba["autorizacion"]): TxDePrueba =>
    ajustar({
      db,
      tenants: crearRepositorioDeTenants(db.withTables<TenantsDb>()),
      empresas: crearRepositorioDeEmpresas(db.withTables<EmpresasDb>()),
      ...crearRepositoriosDeTarifas(db),
      tiposPorSucursal: crearRepositoriosDeReservas(db).tiposDeHabitacion,
      productos: crearRepositorioDeProductos(db.withTables<CatalogoDb>()),
      auditoria: crearAuditoriaDePostgres(db.withTables<AuditoriaDb>()),
      autorizacion,
    });
  return crearTransacciones<TxDePrueba>({
    urls: { OPERATIVO: b.app },
    armar: (db) => armarTx(db, crearAutorizacionDePostgres(db.withTables<AutorizacionDb>())),
    armarDeLectura: (db) =>
      armarTx(db, crearAutorizacionDeLecturaDePostgres(db.withTables<AutorizacionDb>())),
    maximoDeConexiones: 8,
    clave: b.clave,
  });
}

const id = (): string => randomUUID();
const valor = <T, E>(r: Resultado<T, E>): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
  return r.valor;
};
const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);

describe.skipIf(base === null)("tarifas: casos de uso y consultas", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entornoDeReservas: ReturnType<typeof crearEntornoDeReservas>;
  let entorno: ReturnType<typeof crearEntornoDeTarifas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof crearCasosDeUsoDeTarifas>;
  let consultas: ReturnType<typeof crearConsultasDeTarifas>;
  let reservas: ReturnType<typeof armarCasosDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let alojamiento: string;
  let suplemento: string;
  let insumo: string;
  const fallos = { auditoria: false };
  /** Algo que pasa ENTRE las lecturas de una consulta (después de leer los valores, antes de las reglas): una vez, o en cada intento con `siempre`. */
  const entreLecturas: {
    accion: ((db: Kysely<SinTablas>) => Promise<void>) | null;
    siempre: boolean;
  } = { accion: null, siempre: false };

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entornoDeReservas = crearEntornoDeReservas(propia.base, 4);
    entorno = crearEntornoDeTarifas(propia.base, (tx) => ({
      ...tx,
      tarifas: {
        ...tx.tarifas,
        valoresVigentes: async (empresa, tarifaId) => {
          const valores = await tx.tarifas.valoresVigentes(empresa, tarifaId);
          const accion = entreLecturas.accion;
          if (accion !== null) {
            // Se apaga mientras corre: lo que la acción guarda también lee los valores.
            entreLecturas.accion = null;
            try {
              await accion(tx.db);
            } finally {
              if (entreLecturas.siempre) entreLecturas.accion = accion;
            }
          }
          return valores;
        },
      },
      auditoria: {
        registrar: (e) => {
          if (fallos.auditoria) return Promise.reject(new Error("falla de la auditoría"));
          return tx.auditoria.registrar(e);
        },
      },
    }));
    casos = crearCasosDeUsoDeTarifas({ transacciones: entorno, reglas: REGLAS });
    consultas = crearConsultasDeTarifas({ transacciones: entorno, reglas: REGLAS });
    reservas = armarCasosDeReservas(entornoDeReservas);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno);
    otra = await crearMundoDeReservas(entornoBase, dueno);
    alojamiento = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Alojamiento") });
    suplemento = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Suplemento") });
    insumo = await productoDeBase(dueno, m.empresa, { clase: "INSUMO" });
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoDeReservas.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const contar = async (texto: string, parametros: unknown[] = []) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const auditorias = (accion: string, entidadId: string) =>
    contar(
      "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = $2 and entidad_id = $3",
      [m.empresa, accion, entidadId],
    );
  const valoresDe = (tarifaId: string) =>
    contar("select count(*) as n from valor_de_tarifa where tarifa_id = $1", [tarifaId]);

  /** Un tipo de habitación de la sucursal pedida (con el caso de uso de reservas). */
  const tipo = async (sucursal = m.sucursal): Promise<string> =>
    valor(
      await reservas.crearTipoDeHabitacion(m.ctx(), {
        id: id(),
        sucursalId: sucursal,
        nombre: nombreUnico("Doble"),
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      }),
    ).tipo.id;
  const crear = (parcial: Partial<Parameters<typeof casos.crearTarifa>[1]> = {}, ctx = m.ctx) =>
    casos.crearTarifa(ctx(), {
      id: id(),
      sucursalId: m.sucursal,
      nombre: nombreUnico("Rack"),
      unidadDeCobro: "UNIDAD_NOCHE",
      redondeo: "100",
      conceptoBase: conceptoBase(),
      ...parcial,
    });
  /** El concepto base con el que nace una tarifa: el alojamiento, un total según la cantidad de adultos. */
  const conceptoBase = () => ({
    id: id(),
    productoId: alojamiento,
    cobro: "POR_CANTIDAD_DE_ADULTOS",
  });
  /** Un concepto más en una tarifa; devuelve la tarifa con su versión nueva. */
  const agregar = async (
    t: Readonly<{ id: string; version: number }>,
    parcial: Partial<Parameters<typeof casos.agregarConcepto>[1]> = {},
  ) =>
    valor(
      await casos.agregarConcepto(m.ctx(), {
        id: id(),
        tarifaId: t.id,
        versionEsperada: t.version,
        productoId: suplemento,
        rol: "BASE",
        cobro: "POR_MENOR",
        incluido: false,
        ...parcial,
      }),
    );
  /** Una tarifa con un período de enero de 2027 y un tipo: lo que necesita casi toda prueba. */
  const armado = async () => {
    const creada = valor(await crear()).tarifa;
    const t = (await agregar(creada)).tarifa;
    const p = valor(
      await casos.agregarPeriodo(m.ctx(), {
        id: id(),
        tarifaId: t.id,
        versionEsperada: t.version,
        desde: "2027-01-01",
        hasta: "2027-02-01",
      }),
    );
    return { tarifa: p.tarifa, periodo: p.periodo, categoria: await tipo() };
  };
  const filaDeValor = (
    periodoId: string,
    categoriaId: string,
    parcial: Partial<Parameters<typeof casos.cargarValores>[1]["valores"][number]> = {},
  ) => ({
    id: id(),
    periodoId,
    categoriaId,
    productoId: alojamiento,
    clave: "ADULTOS",
    adultos: 2,
    importe: "70000",
    ...parcial,
  });

  describe("el guard primero", () => {
    it("un operador mira y cotiza pero no crea ni carga (SIN_PERMISO); sin el módulo, nada", async () => {
      const { tarifa, periodo, categoria } = await armado();
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      expect(error(await crear({}, operador))).toBe("SIN_PERMISO");
      expect(
        error(
          await casos.cargarValores(operador(), {
            tarifaId: tarifa.id,
            versionEsperada: tarifa.version,
            valores: [filaDeValor(periodo.id, categoria)],
          }),
        ),
      ).toBe("SIN_PERMISO");
      expect(valor(await consultas.verTarifa(operador(), { tarifaId: tarifa.id })).tarifa.id).toBe(
        tarifa.id,
      );
      const sinModulo = await crearMundoDeReservas(entornoBase, dueno, { plan: [], activados: [] });
      expect(error(await crear({ sucursalId: sinModulo.sucursal }, sinModulo.ctx))).not.toBeNull();
      expect(error(await consultas.listarTarifas(sinModulo.ctx()))).not.toBeNull();
    });
  });

  describe("crear y editar", () => {
    it("crear una tarifa dos veces con el mismo id deja una sola y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
      const pedido = {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Rack"),
        unidadDeCobro: "UNIDAD_NOCHE",
        redondeo: "1000",
        conceptoBase: conceptoBase(),
      };
      const primera = valor(await casos.crearTarifa(m.ctx(), pedido));
      expect(primera).toMatchObject({
        yaExistia: false,
        tarifa: { estado: "ACTIVA", redondeo: "1000" },
      });
      const segunda = valor(await casos.crearTarifa(m.ctx(), pedido));
      expect(segunda).toEqual({ tarifa: primera.tarifa, yaExistia: true });
      expect(await contar("select count(*) as n from tarifa where id = $1", [pedido.id])).toBe(1);
      expect(await auditorias("TARIFA_CREADA", pedido.id)).toBe(1);
      expect(error(await casos.crearTarifa(m.ctx(), { ...pedido, redondeo: "1" }))).toBe(
        "CLAVE_REUTILIZADA",
      );
    });

    it("lo que no está en la lista de permitidos se rechaza sin escribir; el nombre es único por sucursal sin mayúsculas", async () => {
      expect(error(await crear({ id: "x" }))).toBe("IDENTIFICADOR_INVALIDO");
      expect(error(await crear({ nombre: " " }))).toBe("NOMBRE_INVALIDO");
      expect(error(await crear({ unidadDeCobro: "MES" }))).toBe("UNIDAD_DE_COBRO_INVALIDA");
      expect(error(await crear({ redondeo: "50" }))).toBe("REDONDEO_INVALIDO");
      expect(error(await crear({ redondeo: "100.00" }))).toBe("REDONDEO_INVALIDO");
      const nombre = nombreUnico("Rack");
      valor(await crear({ nombre }));
      expect(error(await crear({ nombre: nombre.toUpperCase() }))).toBe("TARIFA_YA_EXISTE");
    });

    it("editar una tarifa con lo que ya tiene devuelve yaEstaba sin escribir ni auditar, aunque la versión sea vieja", async () => {
      const t = valor(await crear({ redondeo: "100" })).tarifa;
      const editada = valor(
        await casos.editarTarifa(m.ctx(), {
          tarifaId: t.id,
          versionEsperada: t.version,
          nombre: `${t.nombre} alta`,
          redondeo: "1000",
        }),
      );
      expect(editada).toMatchObject({
        yaEstaba: false,
        tarifa: { redondeo: "1000", version: t.version + 1 },
      });
      const otra = valor(
        await casos.editarTarifa(m.ctx(), {
          tarifaId: t.id,
          versionEsperada: t.version,
          nombre: `${t.nombre} alta`,
          redondeo: "1000",
        }),
      );
      expect(otra).toEqual({ tarifa: editada.tarifa, yaEstaba: true });
      expect(await auditorias("TARIFA_EDITADA", t.id)).toBe(1);
      expect(
        error(
          await casos.editarTarifa(m.ctx(), {
            tarifaId: t.id,
            versionEsperada: t.version,
            nombre: "Otro nombre",
            redondeo: "1000",
          }),
        ),
      ).toBe("VERSION_DESACTUALIZADA");
    });

    it("pausar y reactivar dos veces: la segunda devuelve yaEstaba sin escribir ni auditar", async () => {
      const t = valor(await crear()).tarifa;
      const pausada = valor(
        await casos.pausarTarifa(m.ctx(), { tarifaId: t.id, versionEsperada: t.version }),
      );
      expect(pausada).toMatchObject({ yaEstaba: false, tarifa: { estado: "PAUSADA" } });
      expect(
        valor(await casos.pausarTarifa(m.ctx(), { tarifaId: t.id, versionEsperada: t.version }))
          .yaEstaba,
      ).toBe(true);
      const activa = valor(
        await casos.reactivarTarifa(m.ctx(), {
          tarifaId: t.id,
          versionEsperada: pausada.tarifa.version,
        }),
      );
      expect(activa).toMatchObject({ yaEstaba: false, tarifa: { estado: "ACTIVA" } });
      expect(
        valor(await casos.reactivarTarifa(m.ctx(), { tarifaId: t.id, versionEsperada: 1 }))
          .yaEstaba,
      ).toBe(true);
      expect(await auditorias("TARIFA_PAUSADA", t.id)).toBe(1);
      expect(await auditorias("TARIFA_REACTIVADA", t.id)).toBe(1);
    });
  });

  describe("períodos", () => {
    it("agregar un período dos veces con el mismo id deja uno solo y una auditoría, aunque la versión haya cambiado; con otro contenido, CLAVE_REUTILIZADA", async () => {
      const t = valor(await crear()).tarifa;
      const pedido = {
        id: id(),
        tarifaId: t.id,
        versionEsperada: t.version,
        desde: "2027-01-01",
        hasta: "2027-02-01",
      };
      const primera = valor(await casos.agregarPeriodo(m.ctx(), pedido));
      expect(primera).toMatchObject({
        yaExistia: false,
        periodo: { desde: "2027-01-01", hasta: "2027-02-01", vigente: true },
      });
      // El reintento manda la misma versión vieja: se reconoce como repetición, no como un conflicto.
      const segunda = valor(await casos.agregarPeriodo(m.ctx(), pedido));
      expect(segunda.yaExistia).toBe(true);
      expect(segunda.periodo).toEqual(primera.periodo);
      expect(
        await contar("select count(*) as n from periodo_de_tarifa where id = $1", [pedido.id]),
      ).toBe(1);
      expect(await auditorias("PERIODO_DE_TARIFA_AGREGADO", pedido.id)).toBe(1);
      expect(error(await casos.agregarPeriodo(m.ctx(), { ...pedido, hasta: "2027-03-01" }))).toBe(
        "CLAVE_REUTILIZADA",
      );
    });

    it("dos períodos que se pisan: PERIODO_SUPERPUESTO; noches inválidas: RANGO_DE_NOCHES_INVALIDO", async () => {
      const { tarifa } = await armado();
      const pedir = (desde: string, hasta: string) =>
        casos.agregarPeriodo(m.ctx(), {
          id: id(),
          tarifaId: tarifa.id,
          versionEsperada: tarifa.version,
          desde,
          hasta,
        });
      expect(error(await pedir("2027-01-31", "2027-02-10"))).toBe("PERIODO_SUPERPUESTO");
      expect(error(await pedir("2027-02-10", "2027-02-10"))).toBe("RANGO_DE_NOCHES_INVALIDO");
      expect(error(await pedir("2027-02-01", "2028-02-03"))).toBe("RANGO_DE_NOCHES_INVALIDO");
    });

    it("dar de baja un período dos veces: la segunda devuelve yaEstaba sin escribir ni auditar", async () => {
      const { tarifa, periodo } = await armado();
      const baja = valor(
        await casos.darDeBajaPeriodo(m.ctx(), {
          tarifaId: tarifa.id,
          periodoId: periodo.id,
          versionEsperada: tarifa.version,
        }),
      );
      expect(baja).toMatchObject({ yaEstaba: false, periodo: { vigente: false } });
      const otra = valor(
        await casos.darDeBajaPeriodo(m.ctx(), {
          tarifaId: tarifa.id,
          periodoId: periodo.id,
          versionEsperada: tarifa.version,
        }),
      );
      expect(otra.yaEstaba).toBe(true);
      expect(await auditorias("PERIODO_DE_TARIFA_DADO_DE_BAJA", periodo.id)).toBe(1);
    });
  });

  describe("valores y reglas", () => {
    it("cargar los mismos valores dos veces con los mismos ids deja una fila por valor y una auditoría por valor; con otro contenido, CLAVE_REUTILIZADA", async () => {
      const { tarifa, periodo, categoria } = await armado();
      const valores = [
        filaDeValor(periodo.id, categoria),
        filaDeValor(periodo.id, categoria, { adultos: 1, importe: "60000.5" }),
        filaDeValor(periodo.id, categoria, {
          productoId: suplemento,
          clave: "MENOR",
          adultos: null,
          importe: "15000",
        }),
      ];
      const pedido = { tarifaId: tarifa.id, versionEsperada: tarifa.version, valores };
      const primera = valor(await casos.cargarValores(m.ctx(), pedido));
      expect(primera.yaExistia).toBe(false);
      expect(primera.cargados.map((v) => v.importe)).toEqual(["70000.00", "60000.50", "15000.00"]);
      const segunda = valor(await casos.cargarValores(m.ctx(), pedido));
      expect(segunda.yaExistia).toBe(true);
      expect(await valoresDe(tarifa.id)).toBe(3);
      for (const v of valores) expect(await auditorias("VALOR_DE_TARIFA_CARGADO", v.id)).toBe(1);
      const cambiado = { ...pedido, valores: [{ ...valores[0], importe: "71000" }] };
      expect(error(await casos.cargarValores(m.ctx(), cambiado as typeof pedido))).toBe(
        "CLAVE_REUTILIZADA",
      );
    });

    it("lo que ya rige igual no se escribe; retirar deja de cotizar; el valor más reciente es el que rige", async () => {
      const { tarifa, periodo, categoria } = await armado();
      const t1 = valor(
        await casos.cargarValores(m.ctx(), {
          tarifaId: tarifa.id,
          versionEsperada: tarifa.version,
          valores: [filaDeValor(periodo.id, categoria)],
        }),
      ).tarifa;
      const igual = valor(
        await casos.cargarValores(m.ctx(), {
          tarifaId: tarifa.id,
          versionEsperada: t1.version,
          valores: [filaDeValor(periodo.id, categoria, { importe: "70000.00" })],
        }),
      );
      expect(igual).toMatchObject({ cargados: [], sinCambios: 1, yaExistia: false });
      expect(igual.tarifa.version).toBe(t1.version);
      const cotizar = () =>
        consultas.cotizar(m.ctx(), {
          tarifaId: tarifa.id,
          categoriaId: categoria,
          entrada: "2027-01-04",
          salida: "2027-01-06",
          adultos: 2,
          menores: 0,
        });
      expect(valor(await cotizar())).toMatchObject({
        estado: "COTIZADA",
        cotizacion: { total: "140000.00" },
      });
      const t2 = valor(
        await casos.cargarValores(m.ctx(), {
          tarifaId: tarifa.id,
          versionEsperada: t1.version,
          valores: [filaDeValor(periodo.id, categoria, { importe: "80000" })],
        }),
      ).tarifa;
      expect(valor(await cotizar())).toMatchObject({
        estado: "COTIZADA",
        cotizacion: { total: "160000.00" },
      });
      valor(
        await casos.cargarValores(m.ctx(), {
          tarifaId: tarifa.id,
          versionEsperada: t2.version,
          valores: [filaDeValor(periodo.id, categoria, { importe: null })],
        }),
      );
      expect(valor(await cotizar())).toEqual({
        estado: "SIN_VALOR",
        noches: [
          { noche: "2027-01-04", motivo: "SIN_VALOR_PARA_EL_TIPO" },
          { noche: "2027-01-05", motivo: "SIN_VALOR_PARA_EL_TIPO" },
        ],
      });
      // Nada se borró: las tres filas quedan como historia.
      expect(await valoresDe(tarifa.id)).toBe(3);
    });

    it("la base rechaza un producto que no se vende, un tipo de otra sucursal y un período dado de baja", async () => {
      const { tarifa, periodo, categoria } = await armado();
      const cargar = (v: ReturnType<typeof filaDeValor>, version = tarifa.version) =>
        casos.cargarValores(m.ctx(), {
          tarifaId: tarifa.id,
          versionEsperada: version,
          valores: [v],
        });
      expect(error(await cargar(filaDeValor(periodo.id, categoria, { productoId: insumo })))).toBe(
        "PRODUCTO_NO_VENDIBLE",
      );
      const norte = (
        await dueno.query<{ id: string }>(
          "insert into sucursal (empresa_id, nombre) values ($1, $2) returning id",
          [m.empresa, nombreUnico("Norte")],
        )
      ).rows[0]?.id as string;
      expect(error(await cargar(filaDeValor(periodo.id, await tipo(norte))))).toBe(
        "TIPO_NO_ENCONTRADO",
      );
      const baja = valor(
        await casos.darDeBajaPeriodo(m.ctx(), {
          tarifaId: tarifa.id,
          periodoId: periodo.id,
          versionEsperada: tarifa.version,
        }),
      );
      expect(error(await cargar(filaDeValor(periodo.id, categoria), baja.tarifa.version))).toBe(
        "PERIODO_DADO_DE_BAJA",
      );
      expect(await valoresDe(tarifa.id)).toBe(0);
    });

    it("una carga mal armada se rechaza entera antes de escribir", async () => {
      const { tarifa, periodo, categoria } = await armado();
      const cargar = (valores: ReturnType<typeof filaDeValor>[]) =>
        casos.cargarValores(m.ctx(), {
          tarifaId: tarifa.id,
          versionEsperada: tarifa.version,
          valores,
        });
      const fila = filaDeValor(periodo.id, categoria);
      expect(error(await cargar([]))).toBe("VALORES_INVALIDOS");
      expect(error(await cargar([fila, { ...fila, id: id() }]))).toBe("VALORES_INVALIDOS");
      expect(error(await cargar([fila, { ...fila, adultos: 1 }]))).toBe("VALORES_INVALIDOS");
      expect(error(await cargar([{ ...fila, clave: "NINIO" }]))).toBe("OCUPACION_INVALIDA");
      expect(error(await cargar([{ ...fila, adultos: null }]))).toBe("OCUPACION_INVALIDA");
      expect(error(await cargar([{ ...fila, clave: "MENOR", adultos: 1 }]))).toBe(
        "OCUPACION_INVALIDA",
      );
      expect(error(await cargar([{ ...fila, importe: "-1" }]))).toBe("IMPORTE_INVALIDO");
      expect(error(await cargar([{ ...fila, importe: "1.234" }]))).toBe("IMPORTE_INVALIDO");
      expect(await valoresDe(tarifa.id)).toBe(0);
    });

    it("cargar una regla dos veces con el mismo id deja una sola fila y una auditoría; con otro contenido, CLAVE_REUTILIZADA", async () => {
      const { tarifa, periodo } = await armado();
      const pedido = {
        id: id(),
        tarifaId: tarifa.id,
        versionEsperada: tarifa.version,
        periodoId: periodo.id,
        cuando: "DIA_DE_SEMANA",
        diaDeSemana: 6,
        productoId: alojamiento,
        categoriaId: null,
        clave: null,
        adultos: null,
        tipo: "PORCENTAJE",
        valor: "15",
      };
      const primera = valor(await casos.cargarRegla(m.ctx(), pedido));
      expect(primera).toMatchObject({
        yaExistia: false,
        sinCambios: false,
        regla: { valor: "15.00", tipo: "PORCENTAJE" },
      });
      expect(valor(await casos.cargarRegla(m.ctx(), pedido)).yaExistia).toBe(true);
      expect(
        await contar("select count(*) as n from regla_de_tarifa where id = $1", [pedido.id]),
      ).toBe(1);
      expect(await auditorias("REGLA_DE_TARIFA_CARGADA", pedido.id)).toBe(1);
      expect(error(await casos.cargarRegla(m.ctx(), { ...pedido, valor: "20" }))).toBe(
        "CLAVE_REUTILIZADA",
      );
      // La misma regla con otro id ya rige igual: no se escribe.
      expect(
        valor(
          await casos.cargarRegla(m.ctx(), {
            ...pedido,
            id: id(),
            versionEsperada: primera.tarifa.version,
          }),
        ).sinCambios,
      ).toBe(true);
      // Un reemplazo sin tipo de habitación no tiene sentido.
      expect(
        error(
          await casos.cargarRegla(m.ctx(), {
            ...pedido,
            id: id(),
            tipo: "REEMPLAZO",
            valor: "50000",
          }),
        ),
      ).toBe("TIPO_DE_REGLA_INVALIDO");
    });

    it("cargar un feriado dos veces con el mismo id deja uno solo y una auditoría; con otro contenido, CLAVE_REUTILIZADA", async () => {
      const pedido = {
        id: id(),
        sucursalId: m.sucursal,
        fecha: "2027-05-25",
        nombre: "Revolución de Mayo",
      };
      const primero = valor(await casos.cargarFeriado(m.ctx(), pedido));
      expect(primero).toMatchObject({
        yaExistia: false,
        feriado: { fecha: "2027-05-25", vigente: true },
      });
      expect(valor(await casos.cargarFeriado(m.ctx(), pedido)).yaExistia).toBe(true);
      expect(await auditorias("FERIADO_CARGADO", pedido.id)).toBe(1);
      expect(error(await casos.cargarFeriado(m.ctx(), { ...pedido, nombre: "Otro" }))).toBe(
        "CLAVE_REUTILIZADA",
      );
      expect(error(await casos.cargarFeriado(m.ctx(), { ...pedido, id: id() }))).toBe(
        "FERIADO_YA_EXISTE",
      );
    });

    it("dar de baja un feriado dos veces: la segunda devuelve yaEstaba sin escribir ni auditar", async () => {
      const f = valor(
        await casos.cargarFeriado(m.ctx(), {
          id: id(),
          sucursalId: m.sucursal,
          fecha: "2027-07-09",
          nombre: "Independencia",
        }),
      ).feriado;
      expect(valor(await casos.darDeBajaFeriado(m.ctx(), { feriadoId: f.id })).yaEstaba).toBe(
        false,
      );
      expect(valor(await casos.darDeBajaFeriado(m.ctx(), { feriadoId: f.id })).yaEstaba).toBe(true);
      expect(
        await contar(
          "select count(*) as n from auditoria_empresa where entidad_id = $1 and accion = 'FERIADO_DADO_DE_BAJA'",
          [f.id],
        ),
      ).toBe(1);
    });
  });

  describe("cotizar de punta a punta", () => {
    it("feriado > sábado > base, el menor por noche y el redondeo de la tarifa, sobre lo vigente", async () => {
      const { tarifa, periodo, categoria } = await armado();
      const t1 = valor(
        await casos.cargarValores(m.ctx(), {
          tarifaId: tarifa.id,
          versionEsperada: tarifa.version,
          valores: [
            filaDeValor(periodo.id, categoria),
            filaDeValor(periodo.id, categoria, {
              productoId: suplemento,
              clave: "MENOR",
              adultos: null,
              importe: "10000",
            }),
          ],
        }),
      ).tarifa;
      const regla = (parcial: Record<string, unknown>, version: number) =>
        casos.cargarRegla(m.ctx(), {
          id: id(),
          tarifaId: tarifa.id,
          versionEsperada: version,
          periodoId: periodo.id,
          cuando: "DIA_DE_SEMANA",
          diaDeSemana: 6,
          productoId: alojamiento,
          categoriaId: null,
          clave: null,
          adultos: null,
          tipo: "PORCENTAJE",
          valor: "15.33",
          ...parcial,
        });
      const t2 = valor(await regla({}, t1.version)).tarifa;
      valor(
        await regla(
          { cuando: "FERIADO", diaDeSemana: null, tipo: "SUMA_FIJA", valor: "5000" },
          t2.version,
        ),
      );
      // El viernes 1 de enero de 2027 es feriado en esta sucursal (y no en otra).
      valor(
        await casos.cargarFeriado(m.ctx(), {
          id: id(),
          sucursalId: m.sucursal,
          fecha: "2027-01-01",
          nombre: "Año nuevo",
        }),
      );
      const r = valor(
        await consultas.cotizar(m.ctx(), {
          tarifaId: tarifa.id,
          categoriaId: categoria,
          entrada: "2027-01-01",
          salida: "2027-01-04",
          adultos: 2,
          menores: 1,
        }),
      );
      expect(r.estado).toBe("COTIZADA");
      if (r.estado !== "COTIZADA") return;
      expect(r.cotizacion.renglones.map((x) => [x.noche, x.importe, x.origen])).toEqual([
        ["2027-01-01", "75000.00", "FERIADO"],
        ["2027-01-01", "10000.00", "BASE"],
        // 70.000 + 15,33 % = 80.731 → a $ 100, mitad hacia arriba: 80.700.
        ["2027-01-02", "80700.00", "DIA_DE_SEMANA"],
        ["2027-01-02", "10000.00", "BASE"],
        ["2027-01-03", "70000.00", "BASE"],
        ["2027-01-03", "10000.00", "BASE"],
      ]);
      expect(r.cotizacion.total).toBe("255700.00");
      // Pausada no cotiza.
      const actual = valor(await consultas.verTarifa(m.ctx(), { tarifaId: tarifa.id })).tarifa;
      valor(
        await casos.pausarTarifa(m.ctx(), { tarifaId: tarifa.id, versionEsperada: actual.version }),
      );
      expect(
        error(
          await consultas.cotizar(m.ctx(), {
            tarifaId: tarifa.id,
            categoriaId: categoria,
            entrada: "2027-01-01",
            salida: "2027-01-04",
            adultos: 2,
            menores: 0,
          }),
        ),
      ).toBe("TARIFA_PAUSADA");
    });
  });

  describe("conceptos", () => {
    it("una tarifa que quedó sin conceptos no cotiza ninguna noche (SIN_CONCEPTO_BASE)", async () => {
      const { tarifa, periodo, categoria } = await armado();
      valor(
        await casos.cargarValores(m.ctx(), {
          tarifaId: tarifa.id,
          versionEsperada: tarifa.version,
          valores: [filaDeValor(periodo.id, categoria)],
        }),
      );
      // Como la deja la migración si no tenía precios: sin filas (el dueño de la base, saltando los disparadores, es la única forma de llegar acá).
      await dueno.query("begin");
      await dueno.query("set local session_replication_role = replica");
      await dueno.query("delete from concepto_de_tarifa where tarifa_id = $1", [tarifa.id]);
      await dueno.query("commit");
      expect(
        valor(
          await consultas.cotizar(m.ctx(), {
            tarifaId: tarifa.id,
            categoriaId: categoria,
            entrada: "2027-01-04",
            salida: "2027-01-05",
            adultos: 2,
            menores: 0,
          }),
        ),
      ).toEqual({
        estado: "SIN_VALOR",
        noches: [{ noche: "2027-01-04", motivo: "SIN_CONCEPTO_BASE" }],
      });
    });

    it("la base rechaza al confirmar una tarifa dada de alta sin concepto base", async () => {
      const r = await entorno.ejecutar({ contexto: m.ctx() }, async (tx) => {
        const creada = await tx.tarifas.insertarTarifa(m.empresa, {
          id: id(),
          sucursalId: m.sucursal,
          nombre: nombreUnico("Sin base"),
          unidadDeCobro: "UNIDAD_NOCHE",
          redondeo: "100",
          creadaEn: new Date(),
          creadaPor: m.persona,
        });
        return { ok: true as const, valor: creada };
      });
      expect(error(r)).toMatchObject({ tipo: "Check", restriccion: "tarifa_sin_concepto_base" });
    });

    it("una regla sin ocupación vale para los dos lados de un producto: quitar uno solo no la retira", async () => {
      const { tarifa, periodo } = await armado();
      const extra = await agregar(tarifa, { rol: "ADICIONAL", cobro: "POR_PERSONA_ADULTA" });
      const conRegla = valor(
        await casos.cargarRegla(m.ctx(), {
          id: id(),
          tarifaId: tarifa.id,
          versionEsperada: extra.tarifa.version,
          periodoId: periodo.id,
          cuando: "DIA_DE_SEMANA",
          diaDeSemana: 6,
          productoId: suplemento,
          categoriaId: null,
          clave: null,
          adultos: null,
          tipo: "PORCENTAJE",
          valor: "10",
        }),
      ).tarifa;
      valor(
        await casos.quitarConcepto(m.ctx(), {
          tarifaId: tarifa.id,
          conceptoId: extra.concepto.id,
          versionEsperada: conRegla.version,
        }),
      );
      expect(
        valor(await consultas.verTarifa(m.ctx(), { tarifaId: tarifa.id })).reglas,
      ).toHaveLength(1);
    });

    const vigentesDe = (tarifaId: string) =>
      contar("select count(*) as n from concepto_de_tarifa where tarifa_id = $1 and vigente", [
        tarifaId,
      ]);

    it("agregar un concepto dos veces con el mismo id deja uno solo y una auditoría; con otro contenido, CLAVE_REUTILIZADA", async () => {
      const t = valor(await crear()).tarifa;
      const pedido = {
        id: id(),
        tarifaId: t.id,
        versionEsperada: t.version,
        productoId: suplemento,
        rol: "ADICIONAL",
        cobro: "POR_PERSONA_ADULTA",
        incluido: false,
      };
      expect(valor(await casos.agregarConcepto(m.ctx(), pedido)).yaExistia).toBe(false);
      expect(valor(await casos.agregarConcepto(m.ctx(), pedido)).yaExistia).toBe(true);
      expect(await vigentesDe(t.id)).toBe(2);
      expect(await auditorias("CONCEPTO_DE_TARIFA_AGREGADO", pedido.id)).toBe(1);
      expect(error(await casos.agregarConcepto(m.ctx(), { ...pedido, rol: "BASE" }))).toBe(
        "CLAVE_REUTILIZADA",
      );
    });

    it("lo que no está permitido se rechaza: base incluido, forma desconocida, producto que no se vende, el mismo producto dos veces del mismo lado", async () => {
      const t = valor(await crear()).tarifa;
      const agregarCon = (parcial: Partial<Parameters<typeof casos.agregarConcepto>[1]>) =>
        casos.agregarConcepto(m.ctx(), {
          id: id(),
          tarifaId: t.id,
          versionEsperada: t.version,
          productoId: suplemento,
          rol: "ADICIONAL",
          cobro: "POR_ARMADO",
          incluido: false,
          ...parcial,
        });
      expect(error(await agregarCon({ rol: "BASE", incluido: true }))).toBe("CONCEPTO_INVALIDO");
      expect(error(await agregarCon({ cobro: "POR_MES" }))).toBe("CONCEPTO_INVALIDO");
      expect(error(await agregarCon({ productoId: insumo }))).toBe("PRODUCTO_NO_VENDIBLE");
      expect(error(await agregarCon({ productoId: alojamiento }))).toBe("CONCEPTO_YA_ESTA");
      expect(error(await crear({ conceptoBase: { ...conceptoBase(), cobro: "POR_MENOR" } }))).toBe(
        "CONCEPTO_INVALIDO",
      );
      expect(await vigentesDe(t.id)).toBe(1);
    });

    it("quitar un concepto dos veces: la segunda devuelve yaEstaba sin escribir ni auditar", async () => {
      const { tarifa } = await armado();
      const extra = await agregar(tarifa, {
        productoId: suplemento,
        rol: "ADICIONAL",
        cobro: "POR_PERSONA_ADULTA",
      });
      const pedido = {
        tarifaId: tarifa.id,
        conceptoId: extra.concepto.id,
        versionEsperada: extra.tarifa.version,
      };
      expect(valor(await casos.quitarConcepto(m.ctx(), pedido)).yaEstaba).toBe(false);
      expect(valor(await casos.quitarConcepto(m.ctx(), pedido)).yaEstaba).toBe(true);
      expect(await auditorias("CONCEPTO_DE_TARIFA_QUITADO", extra.concepto.id)).toBe(1);
    });

    it("quitar un concepto retira sus precios y sus reglas; volver a agregarlo no los recupera", async () => {
      const { tarifa, periodo, categoria } = await armado();
      // Un producto que solo está del lado de los adultos (el suplemento ya es concepto por menor de `armado`).
      const desayuno = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Desayuno") });
      const extra = await agregar(tarifa, {
        productoId: desayuno,
        rol: "ADICIONAL",
        cobro: "POR_PERSONA_ADULTA",
      });
      const conPrecios = valor(
        await casos.cargarValores(m.ctx(), {
          tarifaId: tarifa.id,
          versionEsperada: extra.tarifa.version,
          valores: [
            filaDeValor(periodo.id, categoria),
            filaDeValor(periodo.id, categoria, {
              productoId: desayuno,
              clave: "ADULTO",
              adultos: null,
              importe: "5000",
            }),
          ],
        }),
      ).tarifa;
      const conRegla = valor(
        await casos.cargarRegla(m.ctx(), {
          id: id(),
          tarifaId: tarifa.id,
          versionEsperada: conPrecios.version,
          periodoId: periodo.id,
          cuando: "DIA_DE_SEMANA",
          diaDeSemana: 6,
          productoId: desayuno,
          categoriaId: null,
          clave: null,
          adultos: null,
          tipo: "PORCENTAJE",
          valor: "10",
        }),
      ).tarifa;
      const sinEl = valor(
        await casos.quitarConcepto(m.ctx(), {
          tarifaId: tarifa.id,
          conceptoId: extra.concepto.id,
          versionEsperada: conRegla.version,
        }),
      ).tarifa;
      let ficha = valor(await consultas.verTarifa(m.ctx(), { tarifaId: tarifa.id }));
      expect(ficha.valores.map((v) => v.productoId)).toEqual([alojamiento]);
      expect(ficha.reglas).toEqual([]);
      await agregar(sinEl, {
        productoId: desayuno,
        rol: "ADICIONAL",
        cobro: "POR_PERSONA_ADULTA",
      });
      ficha = valor(await consultas.verTarifa(m.ctx(), { tarifaId: tarifa.id }));
      expect(ficha.valores.map((v) => v.productoId)).toEqual([alojamiento]);
      expect(ficha.reglas).toEqual([]);
      // La historia queda: el precio cargado y su retiro.
      expect(await valoresDe(tarifa.id)).toBe(3);
    });

    it("el último concepto base no se quita, ni siquiera pidiendo dos a la vez", async () => {
      const creada = valor(await crear()).tarifa;
      const primero = valor(await consultas.verTarifa(m.ctx(), { tarifaId: creada.id }))
        .conceptos[0]!;
      expect(
        error(
          await casos.quitarConcepto(m.ctx(), {
            tarifaId: creada.id,
            conceptoId: primero.id,
            versionEsperada: creada.version,
          }),
        ),
      ).toBe("ULTIMO_CONCEPTO_BASE");
      const segundo = await agregar(creada, {
        productoId: suplemento,
        cobro: "POR_CANTIDAD_DE_ADULTOS",
      });
      const quitar = (conceptoId: string) =>
        casos.quitarConcepto(m.ctx(), {
          tarifaId: creada.id,
          conceptoId,
          versionEsperada: segundo.tarifa.version,
        });
      const [a, b] = await Promise.all([quitar(primero.id), quitar(segundo.concepto.id)]);
      expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
      expect(await vigentesDe(creada.id)).toBe(1);
    });

    it("no se carga un precio de algo que la tarifa no cobra así, ni se quita un concepto por fuera", async () => {
      const { tarifa, periodo, categoria } = await armado();
      expect(
        error(
          await casos.cargarValores(m.ctx(), {
            tarifaId: tarifa.id,
            versionEsperada: tarifa.version,
            valores: [filaDeValor(periodo.id, categoria, { clave: "ADULTO", adultos: null })],
          }),
        ),
      ).toBe("CONCEPTO_NO_ESTA_EN_LA_TARIFA");
      // El dueño de la base tampoco la deja sin base: la baja exige la persona del contexto.
      await expect(
        dueno.query(
          "update concepto_de_tarifa set vigente = false, dado_de_baja_en = now(), dado_de_baja_por = $2 where tarifa_id = $1",
          [tarifa.id, m.persona],
        ),
      ).rejects.toMatchObject({ constraint: "concepto_persona_del_contexto" });
    });
  });

  describe("la cotización y la ficha leen una sola foto de la base", () => {
    afterEach(() => {
      entreLecturas.accion = null;
    });

    /** Una tarifa con su precio base cargado y el pedido de cotizar la noche del sábado 2 de enero de 2027. */
    const conPrecio = async () => {
      const { tarifa, periodo, categoria } = await armado();
      const t = valor(
        await casos.cargarValores(m.ctx(), {
          tarifaId: tarifa.id,
          versionEsperada: tarifa.version,
          valores: [filaDeValor(periodo.id, categoria)],
        }),
      ).tarifa;
      const pedido = {
        tarifaId: t.id,
        categoriaId: categoria,
        entrada: "2027-01-02",
        salida: "2027-01-03",
        adultos: 2,
        menores: 0,
      };
      return { tarifa: t, periodo, categoria, pedido };
    };
    /** Otro guardado, confirmado: sube el precio a 90.000 y agrega un 10 % los sábados. */
    const cambiarTodo = async (a: Awaited<ReturnType<typeof conPrecio>>) => {
      const t = valor(
        await casos.cargarValores(m.ctx(), {
          tarifaId: a.tarifa.id,
          versionEsperada: a.tarifa.version,
          valores: [filaDeValor(a.periodo.id, a.categoria, { importe: "90000" })],
        }),
      ).tarifa;
      valor(
        await casos.cargarRegla(m.ctx(), {
          id: id(),
          tarifaId: t.id,
          versionEsperada: t.version,
          periodoId: a.periodo.id,
          cuando: "DIA_DE_SEMANA",
          diaDeSemana: 6,
          productoId: alojamiento,
          categoriaId: null,
          clave: null,
          adultos: null,
          tipo: "PORCENTAJE",
          valor: "10",
        }),
      );
    };
    const total = async (pedido: Awaited<ReturnType<typeof conPrecio>>["pedido"]) => {
      const r = valor(await consultas.cotizar(m.ctx(), pedido));
      return r.estado === "COTIZADA" ? r.cotizacion.total : r.estado;
    };

    it("un guardado entre dos lecturas de cotizar no se mezcla: sale entera con lo de antes", async () => {
      const a = await conPrecio();
      entreLecturas.accion = () => cambiarTodo(a);
      // Con la regla nueva y el precio viejo daría 77.000, un precio que nunca existió.
      expect(await total(a.pedido)).toBe("70000.00");
      expect(await total(a.pedido)).toBe("99000.00");
    });

    it("un guardado entre dos lecturas de la ficha no se mezcla: la versión y los precios son del mismo momento", async () => {
      const a = await conPrecio();
      entreLecturas.accion = () => cambiarTodo(a);
      const ficha = valor(await consultas.verTarifa(m.ctx(), { tarifaId: a.tarifa.id }));
      expect(ficha.tarifa.version).toBe(a.tarifa.version);
      expect(ficha.valores.map((v) => v.importe)).toEqual(["70000.00"]);
      expect(ficha.reglas).toEqual([]);
    });

    it("dos cotizaciones a la vez no se interfieren", async () => {
      const a = await conPrecio();
      expect(await Promise.all([total(a.pedido), total(a.pedido)])).toEqual([
        "70000.00",
        "70000.00",
      ]);
    });

    it("un aborto por serialización (40001) se reintenta y cotiza; si no cede, sale el error tipado y no la excepción", async () => {
      const a = await conPrecio();
      let intentos = 0;
      // El 40001 lo levanta Postgres de verdad, adentro de la transacción de la lectura.
      const abortar = async (db: Kysely<SinTablas>) => {
        intentos += 1;
        await sql`do $$ begin raise sqlstate '40001'; end $$`.execute(db);
      };
      entreLecturas.accion = abortar;
      expect(await total(a.pedido)).toBe("70000.00");
      expect(intentos).toBe(1);

      intentos = 0;
      entreLecturas.accion = abortar;
      entreLecturas.siempre = true;
      expect(error(await consultas.cotizar(m.ctx(), a.pedido))).toEqual({
        tipo: "ConcurrenciaAgotada",
      });
      expect(intentos).toBeGreaterThan(1);
      entreLecturas.siempre = false;
    });
  });

  describe("concurrencia con dos actores sobre la misma tarifa", () => {
    it("dos cargas de valores a la vez con la misma versión: una pasa y la otra recibe VERSION_DESACTUALIZADA sin dejar nada", async () => {
      const { tarifa, periodo, categoria } = await armado();
      const administrador = await sumarPersonaDeReservas(dueno, m, "ADMINISTRADOR");
      const [a, b] = await Promise.all([
        casos.cargarValores(m.ctx(), {
          tarifaId: tarifa.id,
          versionEsperada: tarifa.version,
          valores: [filaDeValor(periodo.id, categoria, { importe: "70000" })],
        }),
        casos.cargarValores(administrador(), {
          tarifaId: tarifa.id,
          versionEsperada: tarifa.version,
          valores: [filaDeValor(periodo.id, categoria, { importe: "90000" })],
        }),
      ]);
      const errores = [error(a), error(b)];
      expect(errores.filter((e) => e === null)).toHaveLength(1);
      expect(errores.filter((e) => e === "VERSION_DESACTUALIZADA")).toHaveLength(1);
      expect(await valoresDe(tarifa.id)).toBe(1);
      const ganadora = a.ok ? "70000.00" : "90000.00";
      expect(
        valor(await consultas.verTarifa(m.ctx(), { tarifaId: tarifa.id })).valores.map(
          (v) => v.importe,
        ),
      ).toEqual([ganadora]);
    });

    it("dos ediciones del nombre a la vez: una pasa, la otra VERSION_DESACTUALIZADA; dos períodos que se pisan a la vez: uno solo", async () => {
      const t = valor(await crear()).tarifa;
      const [a, b] = await Promise.all([
        casos.editarTarifa(m.ctx(), {
          tarifaId: t.id,
          versionEsperada: t.version,
          nombre: nombreUnico("Alta"),
          redondeo: "100",
        }),
        casos.editarTarifa(m.ctx(), {
          tarifaId: t.id,
          versionEsperada: t.version,
          nombre: nombreUnico("Baja"),
          redondeo: "100",
        }),
      ]);
      expect([error(a), error(b)].sort()).toEqual(["VERSION_DESACTUALIZADA", null].sort());
      expect(await auditorias("TARIFA_EDITADA", t.id)).toBe(1);
      const actual = valor(await consultas.verTarifa(m.ctx(), { tarifaId: t.id })).tarifa;
      const [p, q] = await Promise.all([
        casos.agregarPeriodo(m.ctx(), {
          id: id(),
          tarifaId: t.id,
          versionEsperada: actual.version,
          desde: "2027-01-01",
          hasta: "2027-02-01",
        }),
        casos.agregarPeriodo(m.ctx(), {
          id: id(),
          tarifaId: t.id,
          versionEsperada: actual.version,
          desde: "2027-01-15",
          hasta: "2027-02-15",
        }),
      ]);
      expect([p.ok, q.ok].filter(Boolean)).toHaveLength(1);
      expect(
        await contar("select count(*) as n from periodo_de_tarifa where tarifa_id = $1", [t.id]),
      ).toBe(1);
    });
  });

  describe("carreras al agregar un concepto (30 vueltas)", () => {
    const pedidoDe = (t: Readonly<{ id: string; version: number }>, conceptoId: string) => ({
      id: conceptoId,
      tarifaId: t.id,
      versionEsperada: t.version,
      productoId: suplemento,
      rol: "ADICIONAL",
      cobro: "POR_PERSONA_ADULTA",
      incluido: false,
    });

    const vigentes = (tarifaId: string) =>
      contar("select count(*) as n from concepto_de_tarifa where tarifa_id = $1 and vigente", [
        tarifaId,
      ]);

    it("el mismo pedido dos veces a la vez: los dos reciben el mismo concepto y queda uno solo", async () => {
      for (let vuelta = 0; vuelta < 30; vuelta += 1) {
        const t = valor(await crear()).tarifa;
        const pedido = pedidoDe(t, id());
        const [a, b] = await Promise.all([
          casos.agregarConcepto(m.ctx(), pedido),
          casos.agregarConcepto(m.ctx(), pedido),
        ]);
        expect([valor(a).yaExistia, valor(b).yaExistia].sort()).toEqual([false, true]);
        expect(await vigentes(t.id)).toBe(2);
        expect(await auditorias("CONCEPTO_DE_TARIFA_AGREGADO", pedido.id)).toBe(1);
      }
    });

    it("el mismo producto con dos ids a la vez: entra uno, el otro VERSION_DESACTUALIZADA", async () => {
      for (let vuelta = 0; vuelta < 30; vuelta += 1) {
        const t = valor(await crear()).tarifa;
        const resultados = await Promise.all([
          casos.agregarConcepto(m.ctx(), pedidoDe(t, id())),
          casos.agregarConcepto(m.ctx(), pedidoDe(t, id())),
        ]);
        expect(resultados.filter((r) => r.ok)).toHaveLength(1);
        expect(resultados.map(error).filter((e) => e !== null)).toEqual(["VERSION_DESACTUALIZADA"]);
        expect(await vigentes(t.id)).toBe(2);
      }
    });
  });

  describe("atomicidad y aislamiento", () => {
    it("si la auditoría falla no queda nada escrito (ni la tarifa, ni los valores, ni la versión)", async () => {
      const { tarifa, periodo, categoria } = await armado();
      fallos.auditoria = true;
      try {
        await expect(crear()).rejects.toThrow("falla de la auditoría");
        await expect(
          casos.cargarValores(m.ctx(), {
            tarifaId: tarifa.id,
            versionEsperada: tarifa.version,
            valores: [filaDeValor(periodo.id, categoria)],
          }),
        ).rejects.toThrow("falla de la auditoría");
      } finally {
        fallos.auditoria = false;
      }
      expect(await valoresDe(tarifa.id)).toBe(0);
      expect(
        valor(await consultas.verTarifa(m.ctx(), { tarifaId: tarifa.id })).tarifa.version,
      ).toBe(tarifa.version);
    });

    it("la tarifa de otra empresa no se ve ni se cambia; la de otra sucursal, tampoco para un operador de esta", async () => {
      const { tarifa } = await armado();
      expect(error(await consultas.verTarifa(otra.ctx(), { tarifaId: tarifa.id }))).toBe(
        "TARIFA_NO_ENCONTRADA",
      );
      expect(
        error(
          await casos.pausarTarifa(otra.ctx(), {
            tarifaId: tarifa.id,
            versionEsperada: tarifa.version,
          }),
        ),
      ).toBe("TARIFA_NO_ENCONTRADA");
      // La sucursal de otra empresa no existe para ella (la clave foránea compuesta con la empresa).
      expect(error(await crear({ sucursalId: m.sucursal }, otra.ctx))).toBe(
        "SUCURSAL_NO_ENCONTRADA",
      );
      const norte = (
        await dueno.query<{ id: string }>(
          "insert into sucursal (empresa_id, nombre) values ($1, $2) returning id",
          [m.empresa, nombreUnico("Norte")],
        )
      ).rows[0]?.id as string;
      const operadorDelNorte = await sumarPersonaDeReservas(dueno, m, "OPERADOR", norte);
      expect(error(await consultas.verTarifa(operadorDelNorte(), { tarifaId: tarifa.id }))).toBe(
        "SUCURSAL_FUERA_DE_ALCANCE",
      );
      expect(
        valor(await consultas.listarTarifas(operadorDelNorte())).map((t) => t.id),
      ).not.toContain(tarifa.id);
    });

    it("el mapa de restricciones a errores tiene exactamente las restricciones de las siete tablas y de sus disparadores", async () => {
      const enLaBase = (
        await dueno.query<{ nombre: string }>(
          `select conname as nombre from pg_constraint
             where conrelid in ('tarifa'::regclass, 'periodo_de_tarifa'::regclass, 'valor_de_tarifa'::regclass, 'regla_de_tarifa'::regclass, 'feriado'::regclass, 'concepto_de_tarifa'::regclass, 'tarifa_compartida'::regclass)
               and contype in ('p', 'u', 'c', 'f', 'x')
           union select indexname from pg_indexes where tablename in ('tarifa', 'feriado', 'concepto_de_tarifa', 'tarifa_compartida') and indexdef like 'CREATE UNIQUE INDEX%' and indexname like '%_uk'
           union select (regexp_matches(pg_get_functiondef(p.oid), 'CONSTRAINT = ''([a-z_]+)''', 'g'))[1]
             from pg_proc p where p.proname in ('tarifa_validar_alta', 'tarifa_validar_cambio', 'periodo_validar_alta', 'periodo_validar_cambio',
               'valor_validar_alta', 'regla_validar_alta', 'feriado_validar_alta', 'feriado_validar_cambio',
               'concepto_validar_alta', 'concepto_validar_cambio', 'tarifa_verificar_base',
               'tarifa_compartida_validar_alta', 'tarifa_vinculada_sin_edicion', 'tarifa_vinculada_sin_partes_nuevas', 'tarifa_compartida_pareja', 'tarifa_compartida_precio_parejo')`,
        )
      ).rows
        .map((f) => f.nombre)
        .sort();
      expect(Object.keys(ERRORES_DE_TARIFAS_POR_RESTRICCION).sort()).toEqual(enLaBase);
    });
  });
});
