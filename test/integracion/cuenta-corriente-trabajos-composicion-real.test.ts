import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { armarConexiones, type Conexiones } from "../../src/composicion/conexiones";
import { crearManejadorDeCargarFacturaACuenta } from "../../src/composicion/facturas-a-cuenta";
import { crearManejadorDeAplicarNotaDeCredito } from "../../src/composicion/notas-de-credito-a-cuenta";
import { casosDeNotaSinCargo } from "./cuenta-corriente-nota-sin-cargo-casos";
import { casosDeReintentoDiario } from "./cuenta-corriente-reintento-diario-casos";
import type { ComprobanteId } from "../../src/modulos/fiscal/publico";
import { EmisionFalsa } from "../utilidades/emision-falsa";
import { renglon } from "../utilidades/facturacion";
import { crearBaseAparte } from "./entorno";
import {
  RelojDePrueba,
  casosDeFacturacion,
  crearEntornoDeFacturacion,
  crearEscenarioDeCasos,
  facturaManual,
  notaManual,
} from "./facturacion-casos-apoyo";
import { asignarPlan, crearPlanPublicado } from "./marcas-apoyo";

/**
 * Los dos trabajos que llevan un comprobante autorizado a la cuenta del cliente, con la composición REAL (permisos, plan y módulos leídos de la base): actúan a nombre de quien emitió y con la marca de su empresa.
 * Previene: que una prueba con permisos simulados dé verde mientras en la aplicación real no se carga nada. La emisión usa el entorno de las pruebas de facturación; ARCA es siempre falsa.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

/** Lo que todo rol propio tiene que llevar (la base lo exige). */
const PISOS_DE_LA_PLATAFORMA = [
  "gerencia.aceptar_traspaso",
  "gerencia.rechazar_traspaso",
  "gerencia.ver_traspaso",
  "permisos.ver_propios",
];
const MODULOS = ["cuenta_corriente", "facturacion", "clientes"];

describe.skipIf(base === null)("trabajos de cuenta corriente con la composición real", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let entorno: ReturnType<typeof crearEntornoDeFacturacion>;
  let conexiones: Conexiones;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entorno = crearEntornoDeFacturacion(propia.base, 8);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    const fuente = {
      PEDERNAL_CLAVE_CONTEXTO: `${propia.base.clave.kid}:${propia.base.clave.secreto.toString("hex")}`,
      PEDERNAL_DB_APP: propia.base.app,
      PEDERNAL_DB_TRABAJOS: propia.base.trabajos,
    };
    conexiones = armarConexiones({ fuente: () => fuente, registrar: () => undefined });
  });
  afterAll(async () => {
    if (base === null) return;
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  const filas = async (texto: string, p: unknown[] = []) =>
    (await dueno.query<Record<string, unknown>>(texto, p)).rows;

  /** Una empresa con el plan y los módulos de verdad, un cliente con cuenta habilitada y una factura manual autorizada a su cuenta. */
  async function preparar() {
    const e = await crearEscenarioDeCasos(dueno, propia.base);
    const reloj = new RelojDePrueba(new Date());
    const casos = casosDeFacturacion(
      entorno,
      { HOMOLOGACION: new EmisionFalsa(), PRODUCCION: new EmisionFalsa() },
      reloj,
    );
    const [empresa] = await filas("select tenant_id from empresa where id = $1", [e.empresa]);
    const { version } = await crearPlanPublicado(dueno, { modulos: MODULOS, perillas: {} });
    await asignarPlan(dueno, empresa?.["tenant_id"] as string, version, { desdeSegundos: -30 });
    for (const modulo of MODULOS) {
      await dueno.query(
        "insert into modulo_de_empresa (empresa_id, modulo) values ($1, $2) on conflict do nothing",
        [e.empresa, modulo],
      );
    }
    const persona = e.como(reloj.ahora()).personaId as string;
    const [parte] = await filas(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, creado_por)
       values (gen_random_uuid(), $1, gen_random_uuid(), 'JURIDICA', 'Agencia', $2) returning id`,
      [e.empresa, persona],
    );
    const cliente = parte?.["id"] as string;
    await dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
      [e.empresa, cliente],
    );
    await dueno.query("begin");
    await dueno.query("set local session_replication_role = replica");
    await dueno.query(
      `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, clave_idempotencia, huella, habilitada_por)
       values ($1, $2, 30, '1000000.00', gen_random_uuid(), repeat('a', 64), $3)`,
      [e.empresa, cliente, persona],
    );
    await dueno.query("commit");

    const autorizar = async (id: ComprobanteId) => {
      const r = await casos.validarComprobante(e.sistema(reloj.ahora()), { comprobanteId: id });
      expect(r.ok).toBe(true);
    };
    const emitida = await casos.emitirComprobanteManual(
      e.como(reloj.ahora()),
      facturaManual(e, { receptorParteId: cliente, condicionDeVenta: ["CUENTA_CORRIENTE"] }),
    );
    if (!emitida.ok) throw new Error(JSON.stringify(emitida.error));
    const factura = emitida.valor.comprobanteId;
    await autorizar(factura);

    const trabajo = (comprobanteId: string, deEmpresa: string = e.empresa) =>
      ({ empresaId: deEmpresa, datos: { comprobanteId } }) as never;
    const cargar = (comprobanteId: string = factura, deEmpresa?: string) =>
      crearManejadorDeCargarFacturaACuenta(conexiones)(
        trabajo(comprobanteId, deEmpresa),
        reloj.ahora(),
      );
    const aplicarNota = (comprobanteId: string) =>
      crearManejadorDeAplicarNotaDeCredito(conexiones)(trabajo(comprobanteId), reloj.ahora());
    const cargos = () =>
      filas(
        `select s.tope::text as total, s.importe_imputado::text as aplicado from asiento_de_saldo a
           join saldo_de_asiento s on s.asiento_id = a.id where a.parte_id = $1 and a.clase = 'CARGO_DE_FACTURA_A_CUENTA'`,
        [cliente],
      );
    const notaAutorizada = async () => {
      const r = await casos.emitirNotaDeCredito(
        e.como(reloj.ahora()),
        notaManual(factura, { renglones: [renglon("21.00", "1", "21")] }),
      );
      if (!r.ok) throw new Error(JSON.stringify(r.error));
      await autorizar(r.valor.comprobanteId);
      return r.valor.comprobanteId;
    };
    return { e, persona, factura, cargar, aplicarNota, notaAutorizada, cargos };
  }

  it("la factura se carga una sola vez aunque el trabajo corra dos veces a la vez y se repita", async () => {
    const p = await preparar();
    const dos = await Promise.all([p.cargar(), p.cargar()]);
    expect(dos.map((r) => r.tipo)).toEqual(["HECHO", "HECHO"]);
    expect(await p.cargar()).toMatchObject({ tipo: "HECHO", nota: "YA_CARGADA" });
    expect(await p.cargos()).toEqual([{ total: "121.00", aplicado: "0.00" }]);
  });

  it("la nota de crédito baja la deuda una sola vez aunque el trabajo corra dos veces a la vez", async () => {
    const p = await preparar();
    await p.cargar();
    const nota = await p.notaAutorizada();
    const dos = await Promise.all([p.aplicarNota(nota), p.aplicarNota(nota)]);
    expect(dos.map((r) => r.tipo)).toEqual(["HECHO", "HECHO"]);
    expect(await p.aplicarNota(nota)).toMatchObject({ tipo: "HECHO" });
    expect(await p.cargos()).toEqual([{ total: "121.00", aplicado: "21.00" }]);
  });

  it("con el módulo apagado para esa empresa no carga y lo dice", async () => {
    const p = await preparar();
    await dueno.query(
      "update modulo_de_empresa set activo = false, version = version + 1 where empresa_id = $1 and modulo = 'cuenta_corriente'",
      [p.e.empresa],
    );
    expect(await p.cargar()).toMatchObject({ tipo: "ERROR", error: "MODULO_NO_ACTIVO" });
    expect(await p.cargos()).toEqual([]);
  });

  it("si quien emitió no puede cargar a cuenta, el trabajo falla en forma definitiva y no carga", async () => {
    const p = await preparar();
    const rol = randomUUID();
    await dueno.query(
      "insert into rol_de_empresa (id, empresa_id, nombre, nombre_clave) values ($1, $2, $3, $3)",
      [rol, p.e.empresa, `sin-cuenta ${rol}`],
    );
    await dueno.query(
      "insert into version_de_rol (empresa_id, rol_id, numero, acciones, creado_por, creado_en) values ($1, $2, 1, $3::text[], $4, now())",
      [p.e.empresa, rol, [...PISOS_DE_LA_PLATAFORMA, "comprobantes.emitir_manual"], p.persona],
    );
    await dueno.query("alter table membresia disable trigger membresia_cambio");
    await dueno.query(
      "update membresia set rol = 'PROPIO', rol_propio_id = $3 where empresa_id = $1 and persona_id = $2",
      [p.e.empresa, p.persona, rol],
    );
    await dueno.query("alter table membresia enable trigger membresia_cambio");
    expect(await p.cargar()).toEqual({ tipo: "ERROR", error: "SIN_PERMISO", definitivo: true });
    expect(await p.cargos()).toEqual([]);
  });

  it("un trabajo de otra empresa no ve ni carga el comprobante", async () => {
    const p = await preparar();
    const otra = await preparar();
    expect(await p.cargar(p.factura, otra.e.empresa)).toMatchObject({
      tipo: "HECHO",
      nota: "FACTURA_INEXISTENTE",
    });
    expect(await p.cargos()).toEqual([]);
  });
});

casosDeNotaSinCargo();
casosDeReintentoDiario();
