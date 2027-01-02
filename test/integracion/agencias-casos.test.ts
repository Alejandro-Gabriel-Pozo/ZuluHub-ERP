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
  crearCasosDeUsoDeAgencias,
  crearConsultasDeAgencias,
  crearRepositoriosDeAgencias,
  type TxDeAgencias,
} from "../../src/modulos/agencias/publico";
import { crearRepositoriosDeClientes } from "../../src/modulos/clientes/publico";
import { crearRepositorioDeEmpresas, type EmpresasDb } from "../../src/modulos/empresas/publico";
import { crearRepositoriosDeReservas } from "../../src/modulos/reservas/publico";
import { crearRepositorioDeTenants, type TenantsDb } from "../../src/modulos/tenants/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { productoDeBase } from "./catalogo-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { crearPlanPublicado } from "./marcas-apoyo";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import { acepta, conAppDe } from "./fiscal-apoyo";
import { crearCliente } from "./presupuestos-apoyo";
import { nombreUnico } from "./unicos";
import {
  armarCasosDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  salirIgual,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { cerrarEstadia, crearEstadia, type Cierre } from "./reservas-estadia-cliente-apoyo";

/**
 * Los casos de uso de Agencias con una base real y los roles reales. Previene: una agencia o una comisión duplicada por un doble clic, dos personas liquidando la misma habitación, liquidar antes de la
 * salida, quitar la agencia de algo ya liquidado y ver o tocar lo de otra empresa.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const ABIERTO: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    agencias: { ...CATALOGO_DE_MODULOS.agencias, estado: "disponible" },
  },
  permisos: PERMISOS_DE_EMPRESA,
};
const valor = <T, E>(r: Resultado<T, E>): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
  return r.valor;
};
const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);

describe.skipIf(base === null)("agencias y comisiones", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearTransacciones<TxDeAgencias>>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof crearCasosDeUsoDeAgencias>;
  let consultas: ReturnType<typeof crearConsultasDeAgencias>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  const fallos = { auditoria: false };

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearTransacciones<TxDeAgencias>({
      urls: { OPERATIVO: propia.base.app },
      armar: (db: Kysely<SinTablas>) => {
        const auditoria = crearAuditoriaDePostgres(db.withTables<AuditoriaDb>());
        const reservas = crearRepositoriosDeReservas(db);
        return {
          tenants: crearRepositorioDeTenants(db.withTables<TenantsDb>()),
          empresas: crearRepositorioDeEmpresas(db.withTables<EmpresasDb>()),
          ...crearRepositoriosDeAgencias(db),
          partes: crearRepositoriosDeClientes(db).partes,
          estadias: reservas.estadias,
          renglonesPactados: reservas.renglonesPactados,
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
    casos = crearCasosDeUsoDeAgencias({ transacciones: entorno, reglas: ABIERTO });
    consultas = crearConsultasDeAgencias({ transacciones: entorno, reglas: ABIERTO });
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno, { plan: ["agencias", "reservas"] });
    otra = await crearMundoDeReservas(entornoBase, dueno, { plan: ["agencias", "reservas"] });
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const contar = async (texto: string, parametros: unknown[]) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const auditorias = (accion: string, entidadId: string) =>
    contar("select count(*) as n from auditoria_empresa where accion = $1 and entidad_id = $2", [
      accion,
      entidadId,
    ]);

  const agencia = async (porcentaje = "10", mundo: MundoDeReservas = m) => {
    const pedido = { id: randomUUID(), parteId: await crearCliente(dueno, mundo), porcentaje };
    valor(await casos.darDeAltaAgencia(mundo.ctx(), pedido));
    return pedido;
  };
  /** Una habitación reservada de $ 1.500,00. */
  const habitacion = async (como?: Cierre, mundo: MundoDeReservas = m) => {
    if (base === null) throw new Error("sin base");
    const duenoDelMundo = {
      empresa: mundo.empresa,
      persona: mundo.persona,
      sucursal: mundo.sucursal,
    };
    return conAppDe(propia.base, duenoDelMundo, async (s) => {
      const completo = { ...duenoDelMundo, tenant: mundo.tenant, cuit: "", emisor: "" };
      const id = await crearEstadia(s, completo);
      if (como !== undefined) await cerrarEstadia(s, completo, id, como);
      acepta(await s.confirmar());
      return id;
    });
  };
  const poner = (agenciaId: string, estadiaId: string, ctx = m.ctx()) =>
    casos.ponerAgencia(ctx, { agenciaId, donde: { estadiaId, todaLaReserva: false } });
  const quitar = (estadiaId: string) =>
    casos.quitarAgencia(m.ctx(), { donde: { estadiaId, todaLaReserva: false } });
  const liquidacion = (agenciaId: string, estadiaIds: string[], calculado = "150.00") => ({
    id: randomUUID(),
    agenciaId,
    sucursalId: m.sucursal,
    estadiaIds,
    calculadoVisto: calculado,
    importe: calculado,
    motivo: null,
  });
  /** Una agencia con una habitación que ya salió. */
  const lista = async () => {
    const a = await agencia();
    const estadia = await habitacion("FINALIZADA");
    valor(await poner(a.id, estadia));
    return { a, estadia };
  };

  it("cargar dos veces la misma agencia deja una sola y una auditoría; el mismo id con otros datos es CLAVE_REUTILIZADA", async () => {
    const p = await agencia();
    expect(valor(await casos.darDeAltaAgencia(m.ctx(), p)).yaExistia).toBe(true);
    expect(error(await casos.darDeAltaAgencia(m.ctx(), { ...p, porcentaje: "12" }))).toBe(
      "CLAVE_REUTILIZADA",
    );
    expect(error(await casos.darDeAltaAgencia(m.ctx(), { ...p, id: randomUUID() }))).toBe(
      "AGENCIA_REPETIDA",
    );
    expect(await auditorias("AGENCIA_CARGADA", p.id)).toBe(1);
  });

  it("cambiar dos veces lo mismo no escribe ni audita de nuevo", async () => {
    const p = await agencia();
    const cambio = { id: p.id, version: 1, porcentaje: "12.5", activa: true };
    expect(valor(await casos.cambiarAgencia(m.ctx(), cambio)).agencia.porcentaje).toBe("12.50");
    expect(valor(await casos.cambiarAgencia(m.ctx(), cambio)).yaEstaba).toBe(true);
    expect(error(await casos.cambiarAgencia(m.ctx(), { ...cambio, porcentaje: "9" }))).toBe(
      "VERSION_DESACTUALIZADA",
    );
    expect(await auditorias("AGENCIA_CAMBIADA", p.id)).toBe(1);
  });

  it("sin permiso, con el módulo cerrado o desde otra empresa no escribe nada", async () => {
    const p = { id: randomUUID(), parteId: await crearCliente(dueno, m), porcentaje: "10" };
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    expect(error(await casos.darDeAltaAgencia(operador(), p))).toBe("SIN_PERMISO");
    const cerrado = crearCasosDeUsoDeAgencias({
      transacciones: entorno,
      reglas: { catalogo: CATALOGO_DE_MODULOS, permisos: PERMISOS_DE_EMPRESA },
    });
    expect(error(await cerrado.darDeAltaAgencia(m.ctx(), p))).not.toBeNull();
    expect(error(await casos.darDeAltaAgencia(otra.ctx(), p))).toBe("CLIENTE_INVALIDO");
    expect(await contar("select count(*) as n from agencia where parte_id = $1", [p.parteId])).toBe(
      0,
    );
    const ajena = await agencia("10", otra);
    const propiaEstadia = await habitacion();
    expect(error(await poner(ajena.id, propiaEstadia))).toBe("AGENCIA_NO_ENCONTRADA");
    const ajenaEstadia = await habitacion(undefined, otra);
    const mia = await agencia();
    expect(error(await poner(mia.id, ajenaEstadia))).toBe("ESTADIA_NO_ENCONTRADA");
  });

  it("poner dos veces la misma agencia no duplica ni audita", async () => {
    const a = await agencia();
    const estadia = await habitacion();
    expect(valor(await poner(a.id, estadia)).cambiadas).toBe(1);
    expect(valor(await poner(a.id, estadia)).yaEstaba).toBe(true);
    expect(await auditorias("AGENCIA_PUESTA_EN_RESERVA", estadia)).toBe(1);
  });

  it("dos agencias a la vez sobre la misma habitación dejan una sola vigente", async () => {
    const [a, b] = [await agencia(), await agencia("15")];
    const estadia = await habitacion();
    const dos = await Promise.all([poner(a.id, estadia), poner(b.id, estadia)]);
    expect(dos.map(error)).toEqual([null, null]);
    expect(
      await contar(
        "select count(*) as n from agencia_en_reserva where estadia_id = $1 and quitada_en is null",
        [estadia],
      ),
    ).toBe(1);
  });

  it("una cancelada no lleva agencia y una agencia dada de baja no se pone", async () => {
    const a = await agencia();
    const cancelada = await habitacion();
    const reservas = crearEntornoDeReservas(propia.base);
    valor(
      await armarCasosDeReservas(reservas).cancelarEstadia(m.ctx(), {
        estadiaId: cancelada,
        motivo: "No viaja",
      }),
    );
    await reservas.cerrar();
    expect(error(await poner(a.id, cancelada))).toBe("RESERVA_NO_VIGENTE");
    valor(
      await casos.cambiarAgencia(m.ctx(), {
        id: a.id,
        version: 1,
        porcentaje: "10",
        activa: false,
      }),
    );
    expect(error(await poner(a.id, await habitacion()))).toBe("AGENCIA_INACTIVA");
  });

  it("quitar dos veces: la segunda no escribe ni audita", async () => {
    const a = await agencia();
    const estadia = await habitacion();
    valor(await poner(a.id, estadia));
    expect(valor(await quitar(estadia)).cambiadas).toBe(1);
    expect(valor(await quitar(estadia)).yaEstaba).toBe(true);
    expect(await auditorias("AGENCIA_QUITADA_DE_RESERVA", estadia)).toBe(1);
  });

  it("liquidar dos veces con el mismo id registra una sola liquidación", async () => {
    const { a, estadia } = await lista();
    const pedido = liquidacion(a.id, [estadia]);
    const primera = valor(await casos.liquidar(m.ctx(), pedido));
    expect(primera.liquidacion.importe).toBe("150.00");
    expect(valor(await casos.liquidar(m.ctx(), pedido)).yaExistia).toBe(true);
    expect(
      error(await casos.liquidar(m.ctx(), { ...pedido, importe: "140.00", motivo: "Acordado" })),
    ).toBe("CLAVE_REUTILIZADA");
    expect(await auditorias("COMISION_DE_AGENCIA_LIQUIDADA", pedido.id)).toBe(1);
  });

  const pactado = (estadiaId: string, importe: string) =>
    dueno.query("update estadia set importe_pactado = $2 where id = $1", [estadiaId, importe]);
  const renglones = (liquidacionId: string) =>
    dueno
      .query<{ base: string; comision: string }>(
        "select base::text, comision_calculada::text as comision from renglon_de_liquidacion_de_agencia where liquidacion_id = $1 order by comision_calculada desc",
        [liquidacionId],
      )
      .then((r) => r.rows);

  const salir = (estadiaId: string) => {
    const duenoDelMundo = { empresa: m.empresa, persona: m.persona, sucursal: m.sucursal };
    return conAppDe(propia.base, duenoDelMundo, async (sesion) => {
      const completo = { ...duenoDelMundo, tenant: m.tenant, cuit: "", emisor: "" };
      await cerrarEstadia(sesion, completo, estadiaId, "FINALIZADA");
      acepta(await sesion.confirmar());
    });
  };

  it("tres habitaciones con restos: los renglones suman exactamente el total redondeado una sola vez", async () => {
    const a = await agencia();
    const estadias: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const estadia = await habitacion();
      await pactado(estadia, "100.05");
      await salir(estadia);
      valor(await poner(a.id, estadia));
      estadias.push(estadia);
    }
    // El total se redondea una sola vez y el centavo se reparte: redondear habitación por habitación daría otro.
    const pedido = liquidacion(a.id, estadias, "30.02");
    expect(valor(await casos.liquidar(m.ctx(), pedido)).liquidacion.importe).toBe("30.02");
    expect(await renglones(pedido.id)).toEqual([
      { base: "100.05", comision: "10.01" },
      { base: "100.05", comision: "10.01" },
      { base: "100.05", comision: "10.00" },
    ]);
  });

  /** Una habitación que salió con precio por noche pactado y después quitado entero: le quedan renglones, ninguno vigente. */
  const conRenglonesAnulados = async (
    suelto: string | null,
  ): Promise<Readonly<{ estadia: string }>> => {
    const reservas = crearEntornoDeReservas(propia.base, 4);
    try {
      const deReservas = armarCasosDeReservas(reservas);
      const dia = (desplazamiento: number): string =>
        valor(sumarDiasCiviles(hoyDeNegocio(), desplazamiento));
      const tipo = valor(
        await deReservas.crearTipoDeHabitacion(m.ctx(), {
          id: randomUUID(),
          sucursalId: m.sucursal,
          nombre: nombreUnico("Tipo"),
          encuadre: "HOSPEDAJE",
          capacidad: {
            maximoAdultos: 2,
            maximoMenores: 0,
            plazas: 2,
            plazasEnCamaCompartida: 0,
            maximoCamasExtra: 0,
            maximoCunas: 0,
          },
        }),
      ).tipo.id;
      const cuarto = valor(
        await deReservas.crearHabitacion(m.ctx(), {
          id: randomUUID(),
          sucursalId: m.sucursal,
          nombre: nombreUnico("Hab"),
          tipoId: tipo,
        }),
      ).habitacion.id;
      const estadia = valor(
        await deReservas.crearEstadia(m.ctx(), {
          id: randomUUID(),
          habitacionId: cuarto,
          entrada: dia(0),
          salida: dia(2),
          titular: "Ana Pérez",
          adultos: 2,
          menores: 0,
        }),
      ).estadia.id;
      const { renglones: puestos } = valor(
        await deReservas.pactarPrecio(m.ctx(), {
          id: randomUUID(),
          estadiaId: estadia,
          productoId: await productoDeBase(dueno, m.empresa, {
            nombre: nombreUnico("Alojamiento"),
          }),
          total: "200",
        }),
      );
      valor(
        await deReservas.quitarRenglones(m.ctx(), {
          id: randomUUID(),
          estadiaId: estadia,
          renglonIds: puestos.map((r) => r.id),
          motivo: "Se cargó de más",
        }),
      );
      if (suelto !== null) await pactado(estadia, suelto);
      valor(await deReservas.registrarEntrada(m.ctx(), { estadiaId: estadia }));
      const despues = m.ctx(new Date(ahoraDeLaCorrida().getTime() + 2 * 86_400_000));
      valor(await salirIgual(deReservas, despues, estadia));
      return { estadia };
    } finally {
      await reservas.cerrar();
    }
  };

  it("con todos los renglones anulados la base es el importe suelto, no cero", async () => {
    const a = await agencia();
    const { estadia } = await conRenglonesAnulados("1500.00");
    expect(
      await contar(
        "select count(*) as n from renglon_pactado where estadia_id = $1 and estado <> 'VIGENTE'",
        [estadia],
      ),
    ).toBeGreaterThan(0);
    valor(await poner(a.id, estadia));
    const pedido = liquidacion(a.id, [estadia]);
    expect(valor(await casos.liquidar(m.ctx(), pedido)).liquidacion.importe).toBe("150.00");
    expect(await renglones(pedido.id)).toEqual([{ base: "1500.00", comision: "150.00" }]);
  });

  it("una habitación sin precio no se liquida; se le vuelve a cargar y entonces sí", async () => {
    const a = await agencia();
    const { estadia } = await conRenglonesAnulados(null);
    valor(await poner(a.id, estadia));
    const propuesto = valor(
      await consultas.pendientesDeLiquidar(m.ctx(), { agenciaId: a.id, sucursalId: m.sucursal }),
    );
    expect(propuesto.habitaciones.map((h) => [h.conPrecio, h.sePuedeCargar])).toEqual([
      [false, true],
    ]);
    expect(error(await casos.liquidar(m.ctx(), liquidacion(a.id, [estadia], "0.00")))).toBe(
      "ESTADIA_SIN_PRECIO",
    );
    const reservas = crearEntornoDeReservas(propia.base, 4);
    try {
      valor(
        await armarCasosDeReservas(reservas).pactarPrecio(m.ctx(), {
          id: randomUUID(),
          estadiaId: estadia,
          total: "1500",
          motivo: "Faltaba cargarla",
        }),
      );
    } finally {
      await reservas.cerrar();
    }
    const pedido = liquidacion(a.id, [estadia]);
    expect(valor(await casos.liquidar(m.ctx(), pedido)).liquidacion.importe).toBe("150.00");
  });

  it("una que nunca tuvo precio se rechaza y se le puede quitar la agencia", async () => {
    const a = await agencia();
    const estadia = await habitacion();
    await dueno.query("update estadia set importe_pactado = null where id = $1", [estadia]);
    await salir(estadia);
    valor(await poner(a.id, estadia));
    expect(error(await casos.liquidar(m.ctx(), liquidacion(a.id, [estadia], "0.00")))).toBe(
      "ESTADIA_SIN_PRECIO",
    );
    const antes = valor(
      await consultas.pendientesDeLiquidar(m.ctx(), { agenciaId: a.id, sucursalId: m.sucursal }),
    );
    expect(antes.habitaciones.map((h) => h.sePuedeCargar)).toEqual([false]);
    valor(await quitar(estadia));
    const propuesto = valor(
      await consultas.pendientesDeLiquidar(m.ctx(), { agenciaId: a.id, sucursalId: m.sucursal }),
    );
    expect(propuesto.habitaciones).toEqual([]);
  });

  it("solo liquida lo que vino en el pedido y cuenta como pendientes las que ya salieron", async () => {
    const a = await agencia();
    const elegida = await habitacion("FINALIZADA");
    const afuera = await habitacion("FINALIZADA");
    const sinSalir = await habitacion();
    for (const estadia of [elegida, afuera, sinSalir]) valor(await poner(a.id, estadia));
    const pendientes = async () =>
      valor(await consultas.listarAgencias(m.ctx())).find((x) => x.id === a.id)?.sinLiquidar;
    expect(await pendientes()).toBe(2);
    const pedido = liquidacion(a.id, [elegida]);
    valor(await casos.liquidar(m.ctx(), pedido));
    valor(await casos.liquidar(m.ctx(), pedido));
    expect(await pendientes()).toBe(1);
    const resto = valor(
      await consultas.pendientesDeLiquidar(m.ctx(), { agenciaId: a.id, sucursalId: m.sucursal }),
    );
    expect(resto.habitaciones.map((h) => h.estadiaId)).toEqual([afuera]);
    const anotada = valor(await consultas.listarLiquidaciones(m.ctx())).find(
      (l) => l.id === pedido.id,
    );
    expect(anotada).toMatchObject({ liquidadaPor: m.persona, anuladaPor: null, habitaciones: 1 });
  });

  it("dos liquidaciones a la vez de la misma habitación registran una sola", async () => {
    const { a, estadia } = await lista();
    const dos = await Promise.all([
      casos.liquidar(m.ctx(), liquidacion(a.id, [estadia])),
      casos.liquidar(m.ctx(), liquidacion(a.id, [estadia])),
    ]);
    expect(dos.map(error).sort()).toEqual(["ESTADIA_YA_LIQUIDADA", null]);
  });

  it("no liquida antes de la salida, ni con otro calculado, ni un importe distinto sin motivo", async () => {
    const a = await agencia();
    const sinSalir = await habitacion();
    valor(await poner(a.id, sinSalir));
    expect(error(await casos.liquidar(m.ctx(), liquidacion(a.id, [sinSalir])))).toBe(
      "ESTADIA_SIN_SALIDA",
    );
    const { a: b, estadia } = await lista();
    expect(error(await casos.liquidar(m.ctx(), liquidacion(b.id, [estadia], "149.00")))).toBe(
      "IMPORTE_CAMBIO",
    );
    expect(
      error(await casos.liquidar(m.ctx(), { ...liquidacion(b.id, [estadia]), importe: "100" })),
    ).toBe("MOTIVO_INVALIDO");
  });

  it("lo liquidado no cambia de agencia; al anular vuelve a quedar libre", async () => {
    const { a, estadia } = await lista();
    const pedido = { ...liquidacion(a.id, [estadia]), importe: "100", motivo: "Acordado" };
    expect(valor(await casos.liquidar(m.ctx(), pedido)).liquidacion.importe).toBe("100.00");
    expect(error(await quitar(estadia))).toBe("AGENCIA_LIQUIDADA");
    expect(error(await poner((await agencia()).id, estadia))).toBe("AGENCIA_LIQUIDADA");
    valor(await casos.anularLiquidacion(m.ctx(), { id: pedido.id, motivo: "Se cargó mal" }));
    valor(await casos.liquidar(m.ctx(), liquidacion(a.id, [estadia])));
  });

  it("anular dos veces: la segunda no escribe ni audita", async () => {
    const { a, estadia } = await lista();
    const pedido = liquidacion(a.id, [estadia]);
    valor(await casos.liquidar(m.ctx(), pedido));
    const anular = () => casos.anularLiquidacion(m.ctx(), { id: pedido.id, motivo: "Error" });
    const dos = await Promise.all([anular(), anular()]);
    expect(dos.map((r) => valor(r).yaEstaba).sort()).toEqual([false, true]);
    expect(await auditorias("LIQUIDACION_DE_AGENCIA_ANULADA", pedido.id)).toBe(1);
  });

  it("si la auditoría falla no queda la liquidación ni sus renglones", async () => {
    const { a, estadia } = await lista();
    const pedido = liquidacion(a.id, [estadia]);
    fallos.auditoria = true;
    try {
      await expect(casos.liquidar(m.ctx(), pedido)).rejects.toThrow(/auditoría/);
    } finally {
      fallos.auditoria = false;
    }
    expect(
      await contar(
        "select count(*) as n from renglon_de_liquidacion_de_agencia where estadia_id = $1",
        [estadia],
      ),
    ).toBe(0);
  });

  it("dos altas iguales a la vez con el mismo id dejan una sola agencia", async () => {
    const p = { id: randomUUID(), parteId: await crearCliente(dueno, m), porcentaje: "10" };
    const dos = await Promise.all([
      casos.darDeAltaAgencia(m.ctx(), p),
      casos.darDeAltaAgencia(m.ctx(), p),
    ]);
    expect(dos.map((r) => valor(r).yaExistia).sort()).toEqual([false, true]);
    expect(await auditorias("AGENCIA_CARGADA", p.id)).toBe(1);
  });

  it("la misma liquidación pedida dos veces a la vez se registra una sola", async () => {
    const { a, estadia } = await lista();
    const pedido = liquidacion(a.id, [estadia]);
    const dos = await Promise.all([
      casos.liquidar(m.ctx(), pedido),
      casos.liquidar(m.ctx(), pedido),
    ]);
    expect(dos.map((r) => valor(r).yaExistia).sort()).toEqual([false, true]);
  });

  it("liquidar contra quitar la agencia a la vez: nunca quedan las dos cosas", async () => {
    for (let i = 0; i < 5; i += 1) {
      const { a, estadia } = await lista();
      const dos = await Promise.all([
        casos.liquidar(m.ctx(), liquidacion(a.id, [estadia])),
        quitar(estadia),
      ]);
      expect(dos.filter((r) => r.ok)).toHaveLength(1);
      const cuantas = await contar(
        `select count(*) as n from renglon_de_liquidacion_de_agencia r join agencia_en_reserva a on a.id = r.asignacion_id
         where r.estadia_id = $1 and r.vigente and a.quitada_en is not null`,
        [estadia],
      );
      expect(cuantas).toBe(0);
    }
  });

  it("liquidar contra deshacer la salida a la vez: o no se liquida, o queda avisado que cambió", async () => {
    // La habitación es del 20 al 23/12: la entrada, la salida y el deshacer se hacen en su primer día, con un plan que ya regía entonces.
    const v = await crearMundoDeReservas(entornoBase, dueno, { plan: ["agencias", "reservas"] });
    const { version } = await crearPlanPublicado(dueno, {
      modulos: ["agencias", "reservas"],
      perillas: {},
    });
    await dueno.query(
      `insert into plan_de_tenant (tenant_id, numero, version_de_plan_id, vigente_desde, origen, motivo, asignado_por, creado_en)
       select tenant_id, max(numero) + 1, $2, now() - interval '60 days', 'CAMBIO', 'prueba', max(asignado_por), now() - interval '60 days'
         from plan_de_tenant where tenant_id = $1 group by tenant_id`,
      [v.tenant, version],
    );
    const enEsaFecha = () => v.ctx(new Date("2026-12-20T18:00:00Z"));
    const reservas = crearEntornoDeReservas(propia.base);
    const casosDeReservas = armarCasosDeReservas(reservas);
    for (let i = 0; i < 4; i += 1) {
      const a = await agencia("10", v);
      const estadia = await habitacion(undefined, v);
      valor(await poner(a.id, estadia, v.ctx()));
      valor(await casosDeReservas.registrarEntrada(enEsaFecha(), { estadiaId: estadia }));
      valor(await salirIgual(casosDeReservas, enEsaFecha(), estadia));
      const actual = await contar("select version as n from estadia where id = $1", [estadia]);
      const [liquidada, deshecha] = await Promise.all([
        casos.liquidar(v.ctx(), { ...liquidacion(a.id, [estadia]), sucursalId: v.sucursal }),
        casosDeReservas.deshacerCambioDeEstadia(enEsaFecha(), {
          id: randomUUID(),
          estadiaId: estadia,
          versionEsperada: actual,
          motivo: "Se marcó por error",
        }),
      ]);
      valor(deshecha);
      const mia = valor(await consultas.listarLiquidaciones(v.ctx())).find(
        (l) => l.agenciaId === a.id,
      );
      if (liquidada.ok) expect(mia?.calculadoHoy).toBe("0.00");
      else {
        expect(error(liquidada)).toBe("ESTADIA_SIN_SALIDA");
        expect(mia).toBeUndefined();
      }
    }
    await reservas.cerrar();
  });

  it("el operador ve qué agencia es, pero el servidor no le manda porcentaje ni comisión", async () => {
    const a = await agencia();
    const estadia = await habitacion();
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    valor(await poner(a.id, estadia, operador()));
    const del = valor(await consultas.agenciasDeLaReserva(operador(), { estadiaId: estadia }));
    expect(del).toHaveLength(1);
    expect(Object.keys(del[0] ?? {}).sort()).toEqual(["agencia", "estadiaId", "liquidada"]);
    const gerente = valor(await consultas.agenciasDeLaReserva(m.ctx(), { estadiaId: estadia }));
    expect(gerente[0]?.comision).toEqual({ porcentaje: "10.00", estimada: "150.00" });
    const elegir = valor(await consultas.agenciasParaElegir(operador()));
    expect(Object.keys(elegir[0] ?? {}).sort()).toEqual(["id", "nombre"]);
    expect(error(await consultas.listarAgencias(operador()))).toBe("SIN_PERMISO");
    expect(error(await consultas.listarLiquidaciones(operador()))).toBe("SIN_PERMISO");
    expect(
      error(
        await consultas.pendientesDeLiquidar(operador(), {
          agenciaId: a.id,
          sucursalId: m.sucursal,
        }),
      ),
    ).toBe("SIN_PERMISO");
  });

  it("lo pendiente propone el total que después se registra y no muestra lo de otra empresa", async () => {
    const { a, estadia } = await lista();
    const pendiente = valor(
      await consultas.pendientesDeLiquidar(m.ctx(), { agenciaId: a.id, sucursalId: m.sucursal }),
    );
    expect(pendiente.total).toBe("150.00");
    expect(pendiente.habitaciones.map((h) => h.estadiaId)).toEqual([estadia]);
    expect(valor(await consultas.listarAgencias(otra.ctx())).map((x) => x.id)).not.toContain(a.id);
  });

  it("en otra empresa no se ve la liquidación ni se puede anular", async () => {
    const { a, estadia } = await lista();
    const pedido = liquidacion(a.id, [estadia]);
    valor(await casos.liquidar(m.ctx(), pedido));
    expect(
      error(await casos.anularLiquidacion(otra.ctx(), { id: pedido.id, motivo: "Ajena" })),
    ).toBe("LIQUIDACION_NO_ENCONTRADA");
  });
});
