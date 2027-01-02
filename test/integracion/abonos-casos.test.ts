import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearAuditoriaDePostgres,
  type AuditoriaDb,
} from "../../src/adaptadores/postgres/auditoria";
import {
  crearAutorizacionDePostgres,
  type AutorizacionDb,
} from "../../src/adaptadores/postgres/autorizacion";
import { crearTransacciones, type SinTablas } from "../../src/adaptadores/postgres/transacciones";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import {
  crearCasosDeUsoDeAbonos,
  crearRepositoriosDeAbonos,
  type TxDeAbonos,
} from "../../src/modulos/abonos/publico";
import { crearRepositoriosDeCatalogo } from "../../src/modulos/catalogo/publico";
import { crearRepositoriosDeClientes } from "../../src/modulos/clientes/publico";
import { crearRepositorioDeEmpresas, type EmpresasDb } from "../../src/modulos/empresas/publico";
import { crearRepositorioDeTenants, type TenantsDb } from "../../src/modulos/tenants/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { precioDeBase, productoDeBase } from "./catalogo-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { crearCliente } from "./presupuestos-apoyo";
import {
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";

/**
 * Los casos de uso de Abonos (alta y baja) con una base real y los roles reales. Previene: dos abonos que cobren el mismo mes (también pedidos a la vez), un doble clic que audita dos veces,
 * una baja sin permiso, desde otra sucursal o empresa, o que deje afuera un mes ya cobrado.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const ABIERTO: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    abonos: { ...CATALOGO_DE_MODULOS.abonos, estado: "disponible" },
  },
  permisos: PERMISOS_DE_EMPRESA,
};
const valor = <T, E>(r: Resultado<T, E>): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
  return r.valor;
};
const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);

describe.skipIf(base === null)("abonos: alta y baja", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearTransacciones<TxDeAbonos>>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof crearCasosDeUsoDeAbonos>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  const fallos = { auditoria: false };

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearTransacciones<TxDeAbonos>({
      urls: { OPERATIVO: propia.base.app },
      armar: (db: Kysely<SinTablas>) => {
        const auditoria = crearAuditoriaDePostgres(db.withTables<AuditoriaDb>());
        return {
          tenants: crearRepositorioDeTenants(db.withTables<TenantsDb>()),
          empresas: crearRepositorioDeEmpresas(db.withTables<EmpresasDb>()),
          ...crearRepositoriosDeAbonos(db),
          partes: crearRepositoriosDeClientes(db).partes,
          productos: crearRepositoriosDeCatalogo(db).productos,
          precios: crearRepositoriosDeCatalogo(db).precios,
          auditoria: {
            registrar: (e) =>
              fallos.auditoria
                ? Promise.reject(new Error("falla de la auditoría"))
                : auditoria.registrar(e),
          },
          autorizacion: crearAutorizacionDePostgres(db.withTables<AutorizacionDb>()),
        };
      },
      maximoDeConexiones: 8,
      clave: propia.base.clave,
    });
    casos = crearCasosDeUsoDeAbonos({ transacciones: entorno, reglas: ABIERTO });
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno, { plan: ["abonos"] });
    otra = await crearMundoDeReservas(entornoBase, dueno, { plan: ["abonos"] });
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const contar = async (texto: string, parametros: unknown[]) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const abonosDe = (parteId: string) =>
    contar("select count(*) as n from abono where parte_id = $1", [parteId]);
  const auditorias = (accion: string, entidadId: string) =>
    contar("select count(*) as n from auditoria_empresa where accion = $1 and entidad_id = $2", [
      accion,
      entidadId,
    ]);

  const pedido = async (mundo: MundoDeReservas = m) => ({
    id: randomUUID(),
    sucursalId: mundo.sucursal,
    parteId: await crearCliente(dueno, mundo),
    productoId: await productoDeBase(dueno, mundo.empresa, { nombre: nombreUnico("Cuota") }),
    desdeMes: mesDeHoy(),
  });
  const mesDeHoy = () => m.ctx().ahora.toISOString().slice(0, 7);

  it("cargar dos veces el mismo abono deja uno solo y una auditoría; el mismo id con otros datos es CLAVE_REUTILIZADA", async () => {
    const p = await pedido();
    expect(valor(await casos.darDeAltaAbono(m.ctx(), p)).yaExistia).toBe(false);
    expect(valor(await casos.darDeAltaAbono(m.ctx(), p)).yaExistia).toBe(true);
    const otroCliente = { ...p, parteId: await crearCliente(dueno, m) };
    expect(error(await casos.darDeAltaAbono(m.ctx(), otroCliente))).toBe("CLAVE_REUTILIZADA");
    expect(await abonosDe(p.parteId)).toBe(1);
    expect(await auditorias("ABONO_CARGADO", p.id)).toBe(1);
  });

  it("dos altas a la vez del mismo cliente y plan dejan una sola, con error de negocio en la otra", async () => {
    const p = await pedido();
    const dos = await Promise.all([
      casos.darDeAltaAbono(m.ctx(), p),
      casos.darDeAltaAbono(m.ctx(), { ...p, id: randomUUID() }),
    ]);
    expect(dos.map(error).sort()).toEqual(["ABONO_REPETIDO", null]);
    expect(await abonosDe(p.parteId)).toBe(1);
  });

  it("valida el mes, el cliente, el plan y el alcance; sin permiso o con el módulo cerrado no escribe", async () => {
    const p = await pedido();
    const probar = async (cambio: Partial<typeof p>) =>
      error(await casos.darDeAltaAbono(m.ctx(), { ...p, ...cambio }));
    expect(await probar({ desdeMes: "1999-12" })).toBe("MES_INVALIDO");
    expect(await probar({ parteId: (await pedido(otra)).parteId })).toBe("CLIENTE_INVALIDO");
    expect(await probar({ productoId: randomUUID() })).toBe("PLAN_INVALIDO");
    expect(await probar({ sucursalId: otra.sucursal })).toBe("SUCURSAL_NO_ENCONTRADA");
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    expect(error(await casos.darDeAltaAbono(operador(), p))).toBe("SIN_PERMISO");
    const cerrado = crearCasosDeUsoDeAbonos({
      transacciones: entorno,
      reglas: { catalogo: CATALOGO_DE_MODULOS, permisos: PERMISOS_DE_EMPRESA },
    });
    expect(error(await cerrado.darDeAltaAbono(m.ctx(), p))).not.toBeNull();
    expect(await abonosDe(p.parteId)).toBe(0);
  });

  it("un abono puede empezar en un mes pasado; la baja corta desde el mes que sigue al de hoy", async () => {
    const p = { ...(await pedido()), desdeMes: "2020-01" };
    valor(await casos.darDeAltaAbono(m.ctx(), p));
    const baja = valor(await casos.darDeBajaAbono(m.ctx(), { abonoId: p.id, versionEsperada: 1 }));
    expect(baja.abono.hastaMes).toBe(mesDeHoy());
  });

  it("si la auditoría falla no queda el abono", async () => {
    const p = await pedido();
    fallos.auditoria = true;
    try {
      await expect(casos.darDeAltaAbono(m.ctx(), p)).rejects.toThrow(/auditoría/);
    } finally {
      fallos.auditoria = false;
    }
    expect(await abonosDe(p.parteId)).toBe(0);
  });

  it("dar de baja dos veces: la segunda devuelve yaEstaba sin escribir ni auditar", async () => {
    const p = await pedido();
    valor(await casos.darDeAltaAbono(m.ctx(), p));
    const baja = { abonoId: p.id, versionEsperada: 1 };
    expect(valor(await casos.darDeBajaAbono(m.ctx(), baja)).abono.hastaMes).toBe(p.desdeMes);
    expect(valor(await casos.darDeBajaAbono(m.ctx(), baja)).yaEstaba).toBe(true);
    expect(await auditorias("ABONO_DADO_DE_BAJA", p.id)).toBe(1);
  });

  it("la baja pide la versión vista y no se ve desde otra empresa", async () => {
    const p = await pedido();
    valor(await casos.darDeAltaAbono(m.ctx(), p));
    expect(error(await casos.darDeBajaAbono(m.ctx(), { abonoId: p.id, versionEsperada: 9 }))).toBe(
      "VERSION_DESACTUALIZADA",
    );
    expect(
      error(await casos.darDeBajaAbono(otra.ctx(), { abonoId: p.id, versionEsperada: 1 })),
    ).toBe("ABONO_NO_ENCONTRADO");
  });

  it("no deja dar de baja dejando afuera un mes ya cobrado", async () => {
    const p = await pedido();
    valor(await casos.darDeAltaAbono(m.ctx(), p));
    const [anio, mes] = p.desdeMes.split("-").map(Number) as [number, number];
    const siguiente = new Date(Date.UTC(anio, mes, 1)).toISOString().slice(0, 10);
    const cuota = randomUUID();
    // Un mes adelantado ya cobrado (el cobro llega con A2: acá se carga salteando sus reglas).
    await dueno.query("set session_replication_role = replica");
    await dueno.query(
      `insert into cuota_de_abono (id, empresa_id, sucursal_id, abono_id, mes, importe, generada_por, generada_en)
       values ($1, $2, $3, $4, $5, '100.00', $6, now())`,
      [cuota, m.empresa, m.sucursal, p.id, siguiente, m.persona],
    );
    await dueno.query(
      `insert into cobro_de_cuota (empresa_id, cuota_id, ticket_id, cobrado_por, cobrado_en) values ($1, $2, $3, $4, now())`,
      [m.empresa, cuota, randomUUID(), m.persona],
    );
    await dueno.query("reset session_replication_role");
    expect(error(await casos.darDeBajaAbono(m.ctx(), { abonoId: p.id, versionEsperada: 1 }))).toBe(
      "ABONO_CON_MES_COBRADO",
    );
    expect(await auditorias("ABONO_DADO_DE_BAJA", p.id)).toBe(0);
  });

  /** Un abono en una sucursal propia de la prueba (así cada caso genera solo lo suyo), con el plan a ese precio (`null`: sin precio). */
  const conPrecio = async (precio: string | null) => {
    const p = await pedido();
    valor(await casos.darDeAltaAbono(m.ctx(), p));
    if (precio !== null) await ponerPrecio(p.productoId, precio);
    return p;
  };
  /** Cada precio rige desde un poco después que el anterior, antes de «ahora». */
  let cargas = 0;
  const ponerPrecio = (producto: string, precio: string) => {
    cargas += 1;
    return precioDeBase(dueno, {
      empresa: m.empresa,
      producto,
      precio,
      desde: new Date(m.ctx().ahora.getTime() - 3_600_000 + cargas * 1000).toISOString(),
    });
  };
  const cuotasDe = async (abonoId: string) =>
    (
      await dueno.query<{ importe: string }>(
        "select importe::text as importe from cuota_de_abono where abono_id = $1",
        [abonoId],
      )
    ).rows.map((f) => f.importe);
  const generar = (mes = mesDeHoy()) =>
    casos.generarCuotasDelMes(m.ctx(), { sucursalId: m.sucursal, mes });

  it("generar dos veces el mismo mes no duplica cuotas ni auditorías, y conserva el importe aunque el precio cambie", async () => {
    const p = await conPrecio("100.005");
    const sinPlan = await conPrecio(null);
    const primera = valor(await generar());
    expect(primera.generadas).toBeGreaterThan(0);
    expect(primera.sinPrecio).toContain(sinPlan.id);
    await ponerPrecio(p.productoId, "250");
    const segunda = valor(await generar());
    expect(segunda.generadas).toBe(0);
    expect(segunda.yaEstaban).toBe(primera.generadas + primera.yaEstaban);
    expect(await cuotasDe(p.id)).toEqual(["100.01"]);
    expect(await cuotasDe(sinPlan.id)).toEqual([]);
    expect(
      await contar(
        "select count(*) as n from auditoria_empresa a join cuota_de_abono q on q.id::text = a.entidad_id::text where a.accion = $1 and q.abono_id = $2",
        ["CUOTA_GENERADA", p.id],
      ),
    ).toBe(1);
  });

  it("dos generaciones a la vez dejan una sola cuota por abono", async () => {
    const p = await conPrecio("80");
    const dos = await Promise.all([generar(), generar()]);
    expect(dos.map(error)).toEqual([null, null]);
    expect(await cuotasDe(p.id)).toEqual(["80.00"]);
  });

  it("no genera meses que el abono no cobra, ni sin permiso, ni desde otra empresa", async () => {
    const p = await conPrecio("80");
    valor(await generar("2000-01"));
    expect(await cuotasDe(p.id)).toEqual([]);
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    const pedidoDeGenerar = { sucursalId: m.sucursal, mes: mesDeHoy() };
    expect(error(await casos.generarCuotasDelMes(operador(), pedidoDeGenerar))).toBe("SIN_PERMISO");
    // Otra empresa pidiendo esa sucursal no ve ningún abono: no genera nada.
    expect(valor(await casos.generarCuotasDelMes(otra.ctx(), pedidoDeGenerar)).generadas).toBe(0);
    expect(await cuotasDe(p.id)).toEqual([]);
  });
});
