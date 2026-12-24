import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { cargarUnComprobante } from "../../src/composicion/carga-manual-de-comprobantes-web";
import type { DependenciasDeVentaSinEmisionWeb } from "../../src/composicion/venta-sin-emision-web";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import { cuitUnico } from "./unicos";
import {
  armarCasosDeVentaSinEmision,
  armarConsultasDeVentaSinEmision,
  crearEntornoDeVentaSinEmision,
  crearMundoDeVentaSinEmision,
  sumarPersonaDeVentaSinEmision,
  type MundoDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";

/**
 * La frontera web de la CARGA MANUAL de un comprobante (CVC-3c) con una base real y los roles reales: de lo que manda el formulario al comprobante guardado. Cubre lo que esta frontera agrega al caso de uso: la sucursal ACTIVA (el punto tiene
 * que ser de la sucursal en la que trabaja la persona), la lista de permitidos, la idempotencia por clave (doble clic y reintento), la concurrencia (dos cargas del mismo número a la vez), el permiso (el operador no carga) y el aislamiento entre empresas.
 * Previene: un comprobante cargado en una sucursal que no es la activa, un total que el navegador «arregla», un doble clic que duplica, dos cargas del mismo número y datos de otra empresa.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });
const GENERICO = { ok: false, error: { codigo: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA" } };
const HOY = hoyDeNegocio();

describe.skipIf(base === null)("venta sin emisión: frontera web de la carga manual", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
  let dueno: pg.Client;
  let m: MundoDeVentaSinEmision;
  let otra: MundoDeVentaSinEmision;
  let d: DependenciasDeVentaSinEmisionWeb;
  let casos: ReturnType<typeof armarCasosDeVentaSinEmision>;
  let puntoId: string;
  let puntoDeOtraSucursal: string;
  let otraSucursal: string;
  let conceptoId: string;
  let medioId: string;
  let numero = 5000;
  let numeroDePunto = 10;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeVentaSinEmision(propia.base, 8);
    casos = armarCasosDeVentaSinEmision(entorno);
    const consultas = armarConsultasDeVentaSinEmision(entorno);
    d = {
      casosDeUso: () => casos,
      consultas: () => consultas,
      respuesta: { registrar: () => undefined },
    };
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    otra = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    otraSucursal = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [m.empresa],
      )
    ).rows[0]?.id as string;
    puntoId = await nuevoPunto(m, m.sucursal);
    puntoDeOtraSucursal = await nuevoPunto(m, otraSucursal);
    conceptoId = (
      await casos.crearConceptoDeVentaCargada(m.ctx(), {
        clave: randomUUID(),
        nombre: "Alojamiento",
        alicuotaPorDefecto: "21",
      })
    ).ok
      ? ((
          await dueno.query<{ id: string }>(
            "select id from concepto_de_venta_cargada where empresa_id = $1",
            [m.empresa],
          )
        ).rows[0]?.id as string)
      : "";
    medioId = (
      await dueno.query<{ id: string }>(
        "insert into medio_de_pago (empresa_id, tipo) values ($1, 'EFECTIVO') returning id",
        [m.empresa],
      )
    ).rows[0]?.id as string;
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  async function nuevoPunto(mundo: MundoDeVentaSinEmision, sucursal: string): Promise<string> {
    const r = await casos.altaDePuntoDeVentaExterno(mundo.ctx(), {
      clave: randomUUID(),
      emisorId: mundo.emisor,
      sucursalId: sucursal,
      numero: numeroDePunto++,
      numerosIniciales: [],
    });
    if (!r.ok) throw new Error(`no se pudo crear el punto: ${JSON.stringify(r.error)}`);
    return r.valor.punto.id;
  }

  /** Lo que manda el formulario por una factura A de $ 1.210,00 (neto 1.000,00 + IVA 210,00). */
  const pedido = (parcial: Record<string, unknown> = {}) => ({
    clave: randomUUID(),
    sucursalElegida: m.sucursal,
    puntoId,
    tipo: "FACTURA_A",
    numero: numero++,
    fecha: HOY,
    receptorDocumento: cuitUnico(),
    receptorNombre: "Servicios del Norte SA",
    lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
    total: "1210.00",
    cobro: { tipo: "MEDIO", medioDePagoId: medioId },
    ...parcial,
  });
  const enBase = async (texto: string, p: unknown[] = []) =>
    (await dueno.query<Record<string, unknown>>(texto, p)).rows;
  const cuenta = async (empresa: string) =>
    Number(
      (
        await enBase(
          "select count(*)::int as n from comprobante_de_venta_cargado where empresa_id = $1",
          [empresa],
        )
      )[0]?.n,
    );

  it("carga el comprobante con el desglose recalculado y devuelve su id", async () => {
    const r = await cargarUnComprobante(d, m.ctx(), pedido());
    expect(r).toMatchObject({ ok: true, dato: { yaExistia: false } });
    const id = (r as { dato: { id: string } }).dato.id;
    const [fila] = await enBase(
      "select estado, neto_gravado, iva, total, sucursal_id, origen from comprobante_de_venta_cargado where id = $1",
      [id],
    );
    expect(fila).toMatchObject({
      estado: "REGISTRADO",
      neto_gravado: "1000.00",
      iva: "210.00",
      total: "1210.00",
      sucursal_id: m.sucursal,
      origen: "MANUAL",
    });
  });

  it("IDEMPOTENCIA: el doble clic (misma clave, mismo contenido) devuelve el mismo comprobante y no duplica; la misma clave con otro contenido se rechaza", async () => {
    const p = pedido();
    const antes = await cuenta(m.empresa);
    const uno = await cargarUnComprobante(d, m.ctx(), p);
    const dos = await cargarUnComprobante(d, m.ctx(), p);
    expect(uno).toMatchObject({ ok: true, dato: { yaExistia: false } });
    expect(dos).toMatchObject({ ok: true, dato: { yaExistia: true } });
    expect((dos as { dato: { id: string } }).dato.id).toBe(
      (uno as { dato: { id: string } }).dato.id,
    );
    expect(await cuenta(m.empresa)).toBe(antes + 1);
    expect(
      (await cargarUnComprobante(d, m.ctx(), { ...p, total: "1210.00", receptorNombre: "Otro SA" }))
        .ok,
    ).toBe(false);
    expect(await cuenta(m.empresa)).toBe(antes + 1);
  });

  it("CONCURRENCIA: dos cargas del mismo número a la vez dejan UN solo comprobante vigente; la otra recibe el rechazo", async () => {
    const n = numero++;
    const antes = await cuenta(m.empresa);
    const [a, b] = await Promise.all([
      cargarUnComprobante(d, m.ctx(), pedido({ numero: n })),
      cargarUnComprobante(d, m.ctx(), pedido({ numero: n })),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect(await cuenta(m.empresa)).toBe(antes + 1);
  });

  it("el total del papel tiene que cerrar EXACTO con las líneas: el servidor recalcula y no confía en el navegador", async () => {
    const antes = await cuenta(m.empresa);
    const r = await cargarUnComprobante(d, m.ctx(), pedido({ total: "1210.01" }));
    expect(r.ok).toBe(false);
    expect(await cuenta(m.empresa)).toBe(antes);
  });

  it("SUCURSAL ACTIVA: un punto de otra sucursal (aunque sea de la misma empresa y esté a su alcance) se rechaza como uno inexistente; la sucursal elegida tiene que ser la del punto", async () => {
    const antes = await cuenta(m.empresa);
    expect(
      await cargarUnComprobante(d, m.ctx(), pedido({ puntoId: puntoDeOtraSucursal })),
    ).toMatchObject(GENERICO);
    expect(
      await cargarUnComprobante(d, m.ctx(), pedido({ sucursalElegida: otraSucursal })),
    ).toMatchObject(GENERICO);
    expect(
      await cargarUnComprobante(
        d,
        m.ctx(),
        pedido({ puntoId: puntoDeOtraSucursal, sucursalElegida: otraSucursal }),
      ),
    ).toMatchObject({ ok: true });
    expect(await cuenta(m.empresa)).toBe(antes + 1);
  });

  it("lista de permitidos: ninguna clave de más (empresa, quién carga, estado, CONSERVAR) y sin sucursal elegida no se carga", async () => {
    const antes = await cuenta(m.empresa);
    for (const extra of [
      { empresaId: otra.empresa },
      { registradoPor: "alguien" },
      { estado: "ANULADO" },
      { cobro: { tipo: "CONSERVAR" } },
    ]) {
      expect(await cargarUnComprobante(d, m.ctx(), pedido(extra))).toMatchObject(GENERICO);
    }
    const sinSucursal = { ...pedido() } as Record<string, unknown>;
    delete sinSucursal["sucursalElegida"];
    expect(await cargarUnComprobante(d, m.ctx(), sinSucursal)).toMatchObject(GENERICO);
    expect(await cuenta(m.empresa)).toBe(antes);
  });

  it("PERMISO Y ALCANCE: el operador carga (tiene `ventas_cargadas.cargar`) solo en la sucursal que tiene asignada; en otra, aunque sea de la empresa, se rechaza", async () => {
    const operador = await sumarPersonaDeVentaSinEmision(dueno, m, "OPERADOR");
    const antes = await cuenta(m.empresa);
    expect(await cargarUnComprobante(d, operador(), pedido())).toMatchObject({ ok: true });
    expect(
      await cargarUnComprobante(
        d,
        operador(),
        pedido({ puntoId: puntoDeOtraSucursal, sucursalElegida: otraSucursal }),
      ),
    ).toMatchObject(GENERICO);
    expect(await cuenta(m.empresa)).toBe(antes + 1);
  });

  it("el módulo tiene que estar activo en la empresa: sin activar no se carga nada", async () => {
    const sinModulo = await crearMundoDeVentaSinEmision(entornoBase, dueno, { activados: [] });
    const antes = await cuenta(sinModulo.empresa);
    expect(
      await cargarUnComprobante(
        d,
        sinModulo.ctx(),
        pedido({ sucursalElegida: sinModulo.sucursal }),
      ),
    ).toMatchObject({ ok: false, error: { codigo: "MODULO_NO_ACTIVO" } });
    expect(await cuenta(sinModulo.empresa)).toBe(antes);
  });

  it("AISLAMIENTO: una empresa no carga con el punto, el concepto ni el medio de otra, y no ve ni toca lo de la otra", async () => {
    const antes = await cuenta(m.empresa);
    const antesOtra = await cuenta(otra.empresa);
    expect(
      await cargarUnComprobante(d, otra.ctx(), pedido({ sucursalElegida: otra.sucursal })),
    ).toMatchObject(GENERICO);
    expect(await cuenta(m.empresa)).toBe(antes);
    expect(await cuenta(otra.empresa)).toBe(antesOtra);
  });

  /** Un cliente de la empresa; `ficha` es el estado de su cuenta (`null`: sin cuenta). */
  async function cliente(mundo: MundoDeVentaSinEmision, ficha: string | null): Promise<string> {
    const parte = randomUUID();
    await dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', 'Organismo Inventado', 'CUIT', $3, $4)`,
      [parte, mundo.empresa, cuitUnico(), mundo.persona],
    );
    await dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol) values ($1, $2, 'CUSTOMER')",
      [mundo.empresa, parte],
    );
    if (ficha !== null) {
      await dueno.query(
        `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, estado, motivo_de_suspension, clave_idempotencia, huella, habilitada_por)
         values ($1, $2, 30, '100000.00', $3, case when $3 = 'SUSPENDIDA' then 'Prueba' end, $4, $5, $6)`,
        [mundo.empresa, parte, ficha, randomUUID(), "a".repeat(64), mundo.persona],
      );
    }
    return parte;
  }
  const aCuenta = (clienteId: string) => pedido({ clienteId, cobro: { tipo: "A_CUENTA" } });

  it("con la perilla apagada el cliente queda registrado en el comprobante y no se asienta ninguna deuda", async () => {
    const clienteId = await cliente(m, "HABILITADA");
    const r = await cargarUnComprobante(d, m.ctx(), aCuenta(clienteId));
    expect(r).toMatchObject({ ok: true });
    const id = (r as { dato: { id: string } }).dato.id;
    expect(
      await enBase("select cliente_id, a_cuenta from comprobante_de_venta_cargado where id = $1", [
        id,
      ]),
    ).toEqual([{ cliente_id: clienteId, a_cuenta: true }]);
    expect(await enBase("select 1 from asiento_de_saldo where parte_id = $1", [clienteId])).toEqual(
      [],
    );
    expect(
      await enBase("select 1 from comprobante_cargado_a_cuenta where comprobante_id = $1", [id]),
    ).toEqual([]);
  });

  it("el cliente del formulario se comprueba en el servidor: de otra empresa, sin cuenta, suspendido o con otro cobro no se carga nada", async () => {
    const antes = await cuenta(m.empresa);
    for (const clienteId of [
      await cliente(otra, "HABILITADA"),
      await cliente(m, null),
      await cliente(m, "SUSPENDIDA"),
      randomUUID(),
    ]) {
      expect(await cargarUnComprobante(d, m.ctx(), aCuenta(clienteId))).toMatchObject(GENERICO);
    }
    const conMedio = pedido({ clienteId: await cliente(m, "HABILITADA") });
    expect(await cargarUnComprobante(d, m.ctx(), conMedio)).toMatchObject(GENERICO);
    expect(await cuenta(m.empresa)).toBe(antes);
  });

  it("la búsqueda de clientes trae solo los de la empresa con cuenta habilitada, sin saldos, y nada sin texto", async () => {
    const habilitado = await cliente(m, "HABILITADA");
    await cliente(m, "SUSPENDIDA");
    const consultas = armarConsultasDeVentaSinEmision(entorno);
    const r = await consultas.clientesParaCargar(m.ctx(), { texto: "Inventado" });
    expect(r.ok && r.valor.map((c) => c.id)).toContain(habilitado);
    expect(r.ok && Object.keys(r.valor[0] ?? {}).sort()).toEqual(["documento", "id", "nombre"]);
    expect(await consultas.clientesParaCargar(m.ctx(), { texto: "  " })).toEqual({
      ok: true,
      valor: [],
    });
    const ajena = await consultas.clientesParaCargar(otra.ctx(), { texto: "Inventado" });
    expect(ajena.ok && ajena.valor.map((c) => c.id)).not.toContain(habilitado);
  });
});
