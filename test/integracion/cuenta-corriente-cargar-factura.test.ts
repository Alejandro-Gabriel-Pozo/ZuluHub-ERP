import { randomUUID } from "node:crypto";
import { Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import { armarTxDeSaldos } from "../../src/composicion/libro-de-saldos";
import {
  cargarFacturaEnTx,
  repetirSiLaFacturaYaSeCargo,
  type EntradaDeCargarFactura,
  type TxDeFacturaACuenta,
} from "../../src/modulos/cuenta_corriente/publico";
import { crearLecturasDeFacturasParaCargar, type FiscalDb } from "../../src/modulos/fiscal/publico";
import { importeATexto, importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import { fechaCivilDesdeTexto } from "../../src/primitivas/tiempo/fecha-civil";
import {
  armarCuentaCorriente,
  crearEntornoDeCuentaCorriente,
  type TxDeCuentaCorrienteDePrueba,
} from "./cuenta-corriente-apoyo";
import { comoEmpresa, crearBaseAparte } from "./entorno";
import {
  asegurarSerie,
  cerrarSerie,
  crearEscenario,
  datosDeComprobante,
  entrarEnValidacion,
  insertarComprobante,
  marcarAutorizado,
  reservarSerie,
  serieDe,
  viaDueno,
} from "./facturacion-apoyo";
import { acepta } from "./fiscal-apoyo";
import { crearMembresiaDeBase } from "./fixtures-identidad";
import { asignarPlan, crearPlanPublicado } from "./marcas-apoyo";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import { cuitUnico, sufijoUnico } from "./unicos";

/**
 * A (DEC-CCL-021; dueño, 18/12/2026: «Un cargo en cuenta corriente»): el caso de uso `cargarFacturaEnTx` contra una base real y con el rol real de la aplicación. Cubre: la carga (asiento A_COBRAR por el total, marca, auditoría,
 * vencimiento = emisión + plazo), la IDEMPOTENCIA (la misma factura dos veces y a la vez: un solo asiento), el cliente sin cuenta o con la cuenta suspendida (no se escribe nada), el límite que no frena y queda en la
 * auditoría, la ATOMICIDAD (si falla la marca no queda el asiento) y el módulo apagado. NO corre sin Postgres 18 (`uuidv7()`).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

const ars = (t: string) => importeDesdeTexto(ARS, t);
const REGLAS: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    cuenta_corriente: { ...CATALOGO_DE_MODULOS.cuenta_corriente, estado: "disponible" },
  },
  permisos: PERMISOS_DE_EMPRESA,
};

describe.skipIf(base === null)("cuenta corriente: cargar la factura a la cuenta (A)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let fallaLaMarca = false;
  let entorno: ReturnType<typeof crearEntornoDeCuentaCorriente>;

  type Mundo = Awaited<ReturnType<typeof crearEscenario>>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    entorno = crearEntornoDeCuentaCorriente(propia.base, 8, (tx): TxDeCuentaCorrienteDePrueba => {
      // Los repositorios del módulo ya traen la marca; el tipo de la prueba (el del contrato de los casos de uso) no la declara.
      const marcas = (tx as unknown as TxDeFacturaACuenta).facturasCargadas;
      return {
        ...tx,
        ...armarTxDeSaldos(tx.db),
        facturasCargadas: {
          ...marcas,
          insertarCargada: (nueva: Parameters<typeof marcas.insertarCargada>[0]) => {
            if (fallaLaMarca) throw new Error("falla inyectada al guardar la marca");
            return marcas.insertarCargada(nueva);
          },
        },
      } as TxDeCuentaCorrienteDePrueba;
    });
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  /** Una empresa con su gerente, el módulo `cuenta_corriente` en el plan y activado. */
  const mundo = async (conModulo = true): Promise<Mundo> => {
    const e = await crearEscenario(dueno);
    await crearMembresiaDeBase(dueno, e.empresa, e.persona, "GERENTE");
    const { version } = await crearPlanPublicado(dueno, {
      modulos: ["cuenta_corriente"],
      perillas: {},
    });
    await asignarPlan(dueno, e.tenant, version, { desdeSegundos: -30 });
    if (conModulo) {
      await dueno.query("insert into modulo_de_empresa (empresa_id, modulo) values ($1, $2)", [
        e.empresa,
        "cuenta_corriente",
      ]);
    }
    return e;
  };
  const ctx = (m: Mundo) => ({
    ...comoEmpresa(empresaId(m.empresa), personaId(m.persona)),
    ahora: ahoraDeLaCorrida(),
  });
  const cliente = async (m: Mundo, cuenta: { limite?: string; plazoDias?: number } | null) => {
    const { rows } = await dueno.query<{ id: string }>(
      `insert into parte (empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, gen_random_uuid(), 'JURIDICA', $2, 'CUIT', $3, $4) returning id`,
      [m.empresa, `Cliente ${sufijoUnico()}`, cuitUnico(), m.persona],
    );
    const id = rows[0]?.id as string;
    await dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol) values ($1, $2, 'CUSTOMER')",
      [m.empresa, id],
    );
    if (cuenta !== null) {
      const r = await armarCuentaCorriente(entorno, REGLAS).casos.habilitarCuentaDelCliente(
        ctx(m),
        {
          claveDeIdempotencia: randomUUID(),
          parteId: id,
          plazoDias: cuenta.plazoDias ?? 30,
          limite: cuenta.limite ?? "1000000.00",
        },
      );
      if (!r.ok) throw new Error(`no se pudo habilitar: ${JSON.stringify(r.error)}`);
    }
    return id;
  };
  const numeros = new Map<string, number>();
  const factura = async (
    m: Mundo,
    parte: string,
    cambios: Record<string, unknown> = {},
  ): Promise<string> => {
    const ej = viaDueno(dueno);
    const datos = datosDeComprobante(m, {
      receptor_parte_id: parte,
      condicion_de_venta: ["CUENTA_CORRIENTE"],
      ...cambios,
    });
    const id = datos["id"] as string;
    const numero = (numeros.get(m.empresa) ?? 0) + 1;
    numeros.set(m.empresa, numero);
    const serie = serieDe(m, datos["tipo_comprobante"] as string);
    await dueno.query("begin");
    acepta(await insertarComprobante(ej, datos));
    acepta(await asegurarSerie(ej, serie));
    acepta(await reservarSerie(ej, serie, id));
    acepta(await entrarEnValidacion(ej, id, String(numero)));
    acepta(await marcarAutorizado(ej, id));
    acepta(await cerrarSerie(ej, serie, true));
    await dueno.query("commit");
    return id;
  };
  const entrada = (
    m: Mundo,
    parte: string,
    comprobanteId: string,
    total = "121.00",
  ): EntradaDeCargarFactura => {
    const fecha = fechaCivilDesdeTexto("2026-12-18");
    if (!fecha.ok) throw new Error("fecha");
    return {
      comprobanteId,
      clienteId: parte,
      total: ars(total),
      sucursalId: m.sucursal,
      fechaDeEmision: fecha.valor,
      vencimientoDePago: null,
    };
  };
  const cargar = (m: Mundo, e: EntradaDeCargarFactura) =>
    repetirSiLaFacturaYaSeCargo(() =>
      entorno.ejecutar({ contexto: ctx(m) }, (tx) =>
        cargarFacturaEnTx(tx as unknown as TxDeFacturaACuenta, ctx(m), REGLAS, e),
      ),
    );
  const contar = async (tabla: string, m: Mundo, donde = "true"): Promise<number> =>
    Number(
      (
        await dueno.query<{ n: string }>(
          `select count(*) as n from ${tabla} where empresa_id = $1 and ${donde}`,
          [m.empresa],
        )
      ).rows[0]?.n,
    );

  it("0276: la lectura dice cuánto deja en la cuenta cada factura: a mano o de estadía y a cuenta corriente; nunca la de un ticket ni la de contado", async () => {
    const m = await mundo();
    const parte = await cliente(m, null);
    const pool = new pg.Pool({ connectionString: propia.base.dueno, max: 1 });
    const db = new Kysely<FiscalDb>({ dialect: new PostgresDialect({ pool }) });
    const lecturas = crearLecturasDeFacturasParaCargar(db);
    const aCuenta = async (cambios: Record<string, unknown> = {}) => {
      const id = await factura(m, parte, cambios);
      const leida = await lecturas.deLaFactura(empresaId(m.empresa), id);
      const valor = leida?.aCuenta;
      return valor == null ? null : importeATexto(valor);
    };
    try {
      expect(await aCuenta()).toBe("121.00");
      expect(await aCuenta({ origen_tipo: "ESTADIA", importe_a_cuenta: "21.00" })).toBe("21.00");
      expect(await aCuenta({ origen_tipo: "EJEMPLAR_DE_TICKET" })).toBeNull();
      expect(await aCuenta({ condicion_de_venta: ["CONTADO"] })).toBeNull();
    } finally {
      await db.destroy();
    }
  });

  it("carga la factura: un asiento A_COBRAR por el total, la marca y la auditoría; vence a emisión + plazo", async () => {
    const m = await mundo();
    const parte = await cliente(m, { plazoDias: 30 });
    const f = await factura(m, parte);
    const r = await cargar(m, entrada(m, parte, f));
    expect(r.ok && r.valor.yaExistia).toBe(false);
    const { rows } = await dueno.query(
      "select sentido, clase, importe::text as importe, vence_el::text as vence_el, parte_id from asiento_de_saldo where empresa_id = $1 and clase = 'CARGO_DE_FACTURA_A_CUENTA'",
      [m.empresa],
    );
    expect(rows).toEqual([
      {
        sentido: "A_COBRAR",
        clase: "CARGO_DE_FACTURA_A_CUENTA",
        importe: "121.00",
        vence_el: "2027-01-17",
        parte_id: parte,
      },
    ]);
    expect(await contar("factura_cargada_a_cuenta", m, "resultado = 'CARGADA'")).toBe(1);
    expect(
      await contar("auditoria_empresa", m, "accion = 'cuenta_corriente.factura_cargada'"),
    ).toBe(1);
  });

  it("IDEMPOTENCIA: cargar la misma factura otra vez no escribe nada", async () => {
    const m = await mundo();
    const parte = await cliente(m, {});
    const f = await factura(m, parte);
    const primera = await cargar(m, entrada(m, parte, f));
    const segunda = await cargar(m, entrada(m, parte, f));
    expect(primera.ok && segunda.ok && segunda.valor.yaExistia).toBe(true);
    expect(primera.ok && segunda.ok && segunda.valor.asientoId).toBe(
      primera.ok ? primera.valor.asientoId : null,
    );
    expect(await contar("asiento_de_saldo", m, "clase = 'CARGO_DE_FACTURA_A_CUENTA'")).toBe(1);
    expect(
      await contar("auditoria_empresa", m, "accion = 'cuenta_corriente.factura_cargada'"),
    ).toBe(1);
  });

  it("CONCURRENCIA: dos cargas a la vez de la misma factura dejan un solo asiento y los dos ven el mismo", async () => {
    const m = await mundo();
    const parte = await cliente(m, {});
    const f = await factura(m, parte);
    const [a, b] = await Promise.all([
      cargar(m, entrada(m, parte, f)),
      cargar(m, entrada(m, parte, f)),
    ]);
    expect(a.ok && b.ok).toBe(true);
    expect(a.ok && b.ok && a.valor.asientoId === b.valor.asientoId).toBe(true);
    expect(await contar("asiento_de_saldo", m, "clase = 'CARGO_DE_FACTURA_A_CUENTA'")).toBe(1);
    expect(await contar("factura_cargada_a_cuenta", m)).toBe(1);
  });

  it("sin cuenta habilitada: error y no se escribe nada (ni marca, para poder cargarla después)", async () => {
    const m = await mundo();
    const parte = await cliente(m, null);
    const f = await factura(m, parte);
    const r = await cargar(m, entrada(m, parte, f));
    expect(!r.ok && r.error).toBe("CLIENTE_SIN_CUENTA_HABILITADA");
    expect(await contar("asiento_de_saldo", m)).toBe(0);
    expect(await contar("factura_cargada_a_cuenta", m)).toBe(0);
  });

  it("cuenta suspendida: error y no se escribe nada", async () => {
    const m = await mundo();
    const parte = await cliente(m, {});
    await dueno.query(
      "update cuenta_del_cliente set estado = 'SUSPENDIDA', motivo_de_suspension = 'prueba' where empresa_id = $1 and parte_id = $2",
      [m.empresa, parte],
    );
    const f = await factura(m, parte);
    const r = await cargar(m, entrada(m, parte, f));
    expect(!r.ok && r.error).toBe("CUENTA_SUSPENDIDA");
    expect(await contar("asiento_de_saldo", m)).toBe(0);
    expect(await contar("factura_cargada_a_cuenta", m)).toBe(0);
  });

  it("el límite de crédito NO frena una factura ya autorizada; el exceso queda en la auditoría", async () => {
    const m = await mundo();
    const parte = await cliente(m, { limite: "100.00" });
    const f = await factura(m, parte);
    const r = await cargar(m, entrada(m, parte, f, "121.00"));
    expect(r.ok).toBe(true);
    expect(await contar("asiento_de_saldo", m, "clase = 'CARGO_DE_FACTURA_A_CUENTA'")).toBe(1);
    const { rows } = await dueno.query<{ despues: string }>(
      "select despues::text as despues from auditoria_empresa where empresa_id = $1 and accion = 'cuenta_corriente.factura_cargada'",
      [m.empresa],
    );
    const despues = JSON.parse(rows[0]?.despues ?? "{}") as Record<string, unknown>;
    expect(despues["excedeElLimite"]).toBe(true);
    expect(despues["exceso"]).toBe("21.00");
    expect(despues["limite"]).toBe("100.00");
  });

  it("ATOMICIDAD: si falla la marca no queda el asiento, y se puede reintentar", async () => {
    const m = await mundo();
    const parte = await cliente(m, {});
    const f = await factura(m, parte);
    fallaLaMarca = true;
    try {
      await expect(cargar(m, entrada(m, parte, f))).rejects.toThrow(/falla inyectada/);
    } finally {
      fallaLaMarca = false;
    }
    expect(await contar("asiento_de_saldo", m)).toBe(0);
    expect(await contar("factura_cargada_a_cuenta", m)).toBe(0);
    const r = await cargar(m, entrada(m, parte, f));
    expect(r.ok).toBe(true);
    expect(await contar("asiento_de_saldo", m, "clase = 'CARGO_DE_FACTURA_A_CUENTA'")).toBe(1);
  });

  it("un operador sin esa sucursal en su alcance no carga nada", async () => {
    const m = await mundo();
    const parte = await cliente(m, {});
    const f = await factura(m, parte);
    const { rows } = await dueno.query<{ id: string }>(
      "insert into persona (email) values ($1) returning id",
      [`${sufijoUnico()}@prueba.test`],
    );
    const operador = rows[0]?.id as string;
    await crearMembresiaDeBase(dueno, m.empresa, operador, "OPERADOR");
    const contexto = {
      ...comoEmpresa(empresaId(m.empresa), personaId(operador)),
      ahora: ahoraDeLaCorrida(),
    };
    const r = await entorno.ejecutar({ contexto }, (tx) =>
      cargarFacturaEnTx(
        tx as unknown as TxDeFacturaACuenta,
        contexto,
        REGLAS,
        entrada(m, parte, f),
      ),
    );
    expect(!r.ok && r.error).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    expect(await contar("asiento_de_saldo", m)).toBe(0);
    expect(await contar("factura_cargada_a_cuenta", m)).toBe(0);
  });

  it("con el módulo de cuenta corriente apagado en la empresa no se carga nada", async () => {
    const m = await mundo(false);
    const parte = await cliente(m, null);
    const f = await factura(m, parte);
    const r = await cargar(m, entrada(m, parte, f));
    expect(r.ok).toBe(false);
    expect(await contar("asiento_de_saldo", m)).toBe(0);
    expect(await contar("factura_cargada_a_cuenta", m)).toBe(0);
  });
});
