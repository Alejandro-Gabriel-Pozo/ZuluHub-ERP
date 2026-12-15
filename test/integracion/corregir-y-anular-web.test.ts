import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { leerElDetalleDelComprobanteCargado } from "../../src/composicion/comprobantes-cargados-web";
import {
  anularUnComprobante,
  corregirUnComprobante,
} from "../../src/composicion/corregir-y-anular-web";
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
 * La frontera web de ANULAR y CORREGIR un comprobante cargado (CVC-3d-1) con una base real y los roles reales. Cubre: anular (versión, repetición sin duplicar ni auditar de nuevo, número liberado, motivo, clave de
 * más, operador sin permiso, otra empresa «no existe»), la factura con notas vigentes (no se anula ni se corrige; con su código propio), corregir (anula el anterior y crea el nuevo, repetición por clave, misma clave con otro
 * contenido, uno ya anulado, dos correcciones a la vez dejan UNA) y que el detalle trae lo que corregir necesita (versión, punto y concepto de cada línea).
 * Previene: anular con una versión que ya cambió, un doble clic que duplica, una nota sobre una factura anulada y una corrección que deja al comprobante sin su reemplazo.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });
const GENERICO = { ok: false, error: { codigo: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA" } };
const HOY = hoyDeNegocio();

describe.skipIf(base === null)("venta sin emisión: frontera web de anular y corregir", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
  let dueno: pg.Client;
  let m: MundoDeVentaSinEmision;
  let otra: MundoDeVentaSinEmision;
  let d: DependenciasDeVentaSinEmisionWeb;
  let casos: ReturnType<typeof armarCasosDeVentaSinEmision>;
  let consultas: ReturnType<typeof armarConsultasDeVentaSinEmision>;
  let puntoId: string;
  let conceptoId: string;
  let numero = 9000;
  let numeroDePunto = 10;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeVentaSinEmision(propia.base, 8);
    casos = armarCasosDeVentaSinEmision(entorno);
    consultas = armarConsultasDeVentaSinEmision(entorno);
    d = {
      casosDeUso: () => casos,
      consultas: () => consultas,
      respuesta: { registrar: () => undefined },
    };
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    otra = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    puntoId = await nuevoPunto(m);
    conceptoId = await nuevoConcepto(m);
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  async function nuevoPunto(mundo: MundoDeVentaSinEmision): Promise<string> {
    const r = await casos.altaDePuntoDeVentaExterno(mundo.ctx(), {
      clave: randomUUID(),
      emisorId: mundo.emisor,
      sucursalId: mundo.sucursal,
      numero: numeroDePunto++,
      numerosIniciales: [],
    });
    if (!r.ok) throw new Error(`no se pudo crear el punto: ${JSON.stringify(r.error)}`);
    return r.valor.punto.id;
  }
  async function nuevoConcepto(mundo: MundoDeVentaSinEmision): Promise<string> {
    const r = await casos.crearConceptoDeVentaCargada(mundo.ctx(), {
      clave: randomUUID(),
      nombre: "Alojamiento",
      alicuotaPorDefecto: "21",
    });
    if (!r.ok) throw new Error(`no se pudo crear el concepto: ${JSON.stringify(r.error)}`);
    return r.valor.concepto.id;
  }
  const cargar = async (
    parcial: Record<string, unknown> = {},
    mundo = m,
    punto = puntoId,
    concepto = conceptoId,
  ) => {
    const r = await casos.cargarComprobante(mundo.ctx(), {
      clave: randomUUID(),
      puntoId: punto,
      tipo: "FACTURA_A",
      numero: numero++,
      fecha: HOY,
      receptorDocumento: cuitUnico(),
      lineas: [{ conceptoId: concepto, alicuota: "21", importe: "1000.00" }],
      total: "1210.00",
      cobro: { tipo: "A_CUENTA" },
      ...parcial,
    });
    if (!r.ok) throw new Error(`no se pudo cargar: ${JSON.stringify(r.error)}`);
    return r.valor.comprobante;
  };
  const enBase = async (texto: string, p: unknown[] = []) =>
    (await dueno.query<Record<string, unknown>>(texto, p)).rows;
  const auditorias = async (accion: string, id: string) =>
    Number(
      (
        await enBase(
          "select count(*)::int as n from auditoria_empresa where empresa_id = $1 and accion = $2 and entidad_id = $3",
          [m.empresa, accion, id],
        )
      )[0]?.n,
    );
  const estado = async (id: string) =>
    (await enBase("select estado from comprobante_de_venta_cargado where id = $1", [id]))[0]
      ?.estado;
  const anular = (
    c: { id: string; version: number },
    parcial: Record<string, unknown> = {},
    ctx = m,
  ) =>
    anularUnComprobante(d, ctx.ctx(), {
      comprobanteId: c.id,
      versionEsperada: c.version,
      motivo: "Error de carga",
      ...parcial,
    });
  /** Lo corregido: lo mismo que el papel, con otro número. */
  const corregir = (
    c: { id: string; version: number },
    corregido: Record<string, unknown> = {},
    parcial: Record<string, unknown> = {},
    ctx = m,
  ) =>
    corregirUnComprobante(d, ctx.ctx(), {
      clave: randomUUID(),
      comprobanteId: c.id,
      versionEsperada: c.version,
      motivo: "El número del papel es otro",
      corregido: {
        puntoId,
        tipo: "FACTURA_A",
        numero: numero++,
        fecha: HOY,
        receptorDocumento: cuitUnico(),
        lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
        total: "1210.00",
        cobro: { tipo: "CONSERVAR" },
        ...corregido,
      },
      ...parcial,
    });

  it("anular: pasa a ANULADO con motivo y su número queda libre; repetir (aunque la versión sea vieja) es éxito sin escribir ni auditar de nuevo", async () => {
    const c = await cargar();
    const r = await anular(c);
    expect(r).toMatchObject({ ok: true, dato: { id: c.id, yaEstaba: false } });
    expect(await estado(c.id)).toBe("ANULADO");
    const dos = await anular(c);
    expect(dos).toMatchObject({ ok: true, dato: { yaEstaba: true } });
    expect(await auditorias("COMPROBANTE_DE_VENTA_CARGADO_ANULADO", c.id)).toBe(1);
    // El número anulado queda libre.
    const mismoNumero = await cargar({ numero: c.numero });
    expect(mismoNumero.numero).toBe(c.numero);
  });

  it("anular con una versión que ya cambió sale con el aviso de Fiscal y no cambia nada", async () => {
    const c = await cargar();
    const r = await anular(c, { versionEsperada: c.version + 7 });
    expect(r).toMatchObject({ ok: false, error: { codigo: "FISCAL_VERSION_DESACTUALIZADA" } });
    expect(await estado(c.id)).toBe("REGISTRADO");
  });

  it("anular valida la entrada: motivo vacío o largo, una clave de más (empresa), un id mal formado: el genérico", async () => {
    const c = await cargar();
    expect(await anular(c, { motivo: "   " })).toMatchObject(GENERICO);
    expect(await anular(c, { motivo: "x".repeat(501) })).toMatchObject(GENERICO);
    expect(await anular(c, { empresaId: otra.empresa })).toMatchObject(GENERICO);
    expect(await anular({ id: "x", version: 1 })).toMatchObject(GENERICO);
    expect(await estado(c.id)).toBe("REGISTRADO");
  });

  it("el operador no anula ni corrige; un comprobante de otra empresa «no existe» (el genérico)", async () => {
    const c = await cargar();
    const operador = await sumarPersonaDeVentaSinEmision(dueno, m, "OPERADOR");
    const comoOperador = { ...m, ctx: operador } as MundoDeVentaSinEmision;
    expect(await anular(c, {}, comoOperador)).toMatchObject({
      ok: false,
      error: { codigo: "SIN_PERMISO" },
    });
    expect(await corregir(c, {}, {}, comoOperador)).toMatchObject({
      ok: false,
      error: { codigo: "SIN_PERMISO" },
    });
    expect(await anular(c, {}, otra)).toMatchObject(GENERICO);
    expect(await corregir(c, {}, {}, otra)).toMatchObject(GENERICO);
    expect(await estado(c.id)).toBe("REGISTRADO");
  });

  it("una factura con notas vigentes no se anula ni se corrige (código propio); anulada la nota, sí se anula", async () => {
    const factura = await cargar();
    const nota = await cargar({
      tipo: "NOTA_CREDITO_A",
      numero: numero++,
      facturaAsociadaId: factura.id,
      lineas: [{ conceptoId, alicuota: "21", importe: "100.00" }],
      total: "121.00",
    });
    const propio = { ok: false, error: { codigo: "VENTA_SIN_EMISION_FACTURA_CON_NOTAS" } };
    expect(await anular(factura)).toMatchObject(propio);
    expect(await corregir(factura)).toMatchObject(propio);
    expect(await estado(factura.id)).toBe("REGISTRADO");
    expect(await anular(nota)).toMatchObject({ ok: true });
    expect(await anular(factura)).toMatchObject({ ok: true, dato: { yaEstaba: false } });
  });

  it("corregir: anula el anterior y crea el nuevo (con reemplaza_a); repetir con la misma clave devuelve lo ya corregido sin duplicar; la misma clave con otro contenido se rechaza", async () => {
    const c = await cargar();
    const clave = randomUUID();
    const pedido = { clave };
    const nuevoNumero = numero++;
    const uno = await corregir(
      c,
      { numero: nuevoNumero, receptorDocumento: "20123456786" },
      pedido,
    );
    expect(uno).toMatchObject({ ok: true, dato: { yaExistia: false } });
    const nuevoId = (uno as { dato: { id: string } }).dato.id;
    expect(await estado(c.id)).toBe("ANULADO");
    expect(await estado(nuevoId)).toBe("REGISTRADO");
    const [fila] = await enBase(
      "select reemplaza_a, numero from comprobante_de_venta_cargado where id = $1",
      [nuevoId],
    );
    expect(fila).toMatchObject({ reemplaza_a: c.id, numero: nuevoNumero });
    const dos = await corregir(
      c,
      { numero: nuevoNumero, receptorDocumento: "20123456786" },
      pedido,
    );
    expect(dos).toMatchObject({ ok: true, dato: { id: nuevoId, yaExistia: true } });
    expect(
      Number(
        (
          await enBase(
            "select count(*)::int as n from comprobante_de_venta_cargado where reemplaza_a = $1",
            [c.id],
          )
        )[0]?.n,
      ),
    ).toBe(1);
    const otroContenido = await corregir(
      c,
      { numero: nuevoNumero + 1000, receptorDocumento: "20123456786" },
      pedido,
    );
    expect(otroContenido.ok).toBe(false);
  });

  it("corregir uno ya anulado sale con su código propio y no crea nada", async () => {
    const c = await cargar();
    expect(await anular(c)).toMatchObject({ ok: true });
    const r = await corregir(c);
    expect(r).toMatchObject({ ok: false, error: { codigo: "VENTA_SIN_EMISION_YA_ANULADO" } });
    expect(
      Number(
        (
          await enBase(
            "select count(*)::int as n from comprobante_de_venta_cargado where reemplaza_a = $1",
            [c.id],
          )
        )[0]?.n,
      ),
    ).toBe(0);
  });

  it("CONCURRENCIA: dos correcciones del mismo comprobante a la vez dejan UN comprobante nuevo; la otra ve el aviso", async () => {
    const c = await cargar();
    const [a, b] = await Promise.all([corregir(c), corregir(c)]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    const perdedora = a.ok ? b : a;
    expect(perdedora).toMatchObject({ ok: false });
    expect(
      Number(
        (
          await enBase(
            "select count(*)::int as n from comprobante_de_venta_cargado where reemplaza_a = $1",
            [c.id],
          )
        )[0]?.n,
      ),
    ).toBe(1);
    expect(await estado(c.id)).toBe("ANULADO");
  });

  it("el detalle trae lo que corregir necesita: la versión, el punto y el concepto de cada línea", async () => {
    const c = await cargar();
    const r = await leerElDetalleDelComprobanteCargado(
      {
        consultas: () => consultas,
        consultasDeIdentidad: () =>
          ({
            personasParaMostrar: () => Promise.resolve({ ok: false, error: "SIN_PERMISO" }),
          }) as never,
        respuesta: d.respuesta,
      },
      m.ctx(),
      { comprobanteId: c.id },
    );
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    expect(r.dato.version).toBe(c.version);
    expect(r.dato.puntoId).toBe(puntoId);
    expect(r.dato.lineas.map((l) => l.conceptoId)).toEqual([conceptoId]);
  });
});
