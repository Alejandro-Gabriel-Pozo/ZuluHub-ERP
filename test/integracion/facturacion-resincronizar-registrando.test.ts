import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ComprobanteId } from "../../src/modulos/fiscal/publico";
import { puntoDeVentaId } from "../../src/modulos/fiscal/publico";
import { EmisionFalsa } from "../utilidades/emision-falsa";
import { crearBaseAparte } from "./entorno";
import {
  RelojDePrueba,
  casosDeFacturacion,
  crearEntornoDeFacturacion,
  crearEscenarioDeCasos,
  facturaManual,
} from "./facturacion-casos-apoyo";

/**
 * Resincronizar pregunta primero por los números ya intentados (dueño, 29/12/2026: «si es nuestro, lo registra; no emite otro»). El caso que
 * previene: ARCA procesa tarde un pedido que se había perdido, la serie quedó bloqueada por desfase y al resincronizar se reenviaba con otro
 * número: dos comprobantes por la misma venta. Contra una base real, con ARCA falsa.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("facturación: resincronizar registra lo que ARCA ya tiene", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let entorno: ReturnType<typeof crearEntornoDeFacturacion>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entorno = crearEntornoDeFacturacion(propia.base, 8);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  const exito = <T>(r: { ok: true; valor: T } | { ok: false; error: unknown }): T => {
    if (!r.ok) throw new Error(`tenía que ser un éxito: ${JSON.stringify(r.error)}`);
    return r.valor;
  };

  /**
   * Un pedido perdido y una serie bloqueada. `CONFLICTO`: ARCA informa ese número con datos de otro. `DESFASE`: ARCA quedó atrás de la serie y no
   * tiene ese número (el comprobante vuelve a pendiente). Con `llego`, ARCA termina procesando aquel pedido después.
   */
  async function bloqueada(camino: "CONFLICTO" | "DESFASE", llego: boolean) {
    const e = await crearEscenarioDeCasos(dueno, propia.base, { rol: "GERENTE" });
    const reloj = new RelojDePrueba(new Date());
    const falsa = new EmisionFalsa();
    const casos = casosDeFacturacion(
      entorno,
      { HOMOLOGACION: falsa, PRODUCCION: new EmisionFalsa() },
      reloj,
    );
    const como = () => e.como(reloj.ahora());
    const emitir = async (): Promise<ComprobanteId> =>
      exito(await casos.emitirComprobanteManual(como(), facturaManual(e))).comprobanteId;
    const validar = async (id: ComprobanteId) =>
      exito(await casos.validarComprobante(e.sistema(reloj.ahora()), { comprobanteId: id }));
    // En el desfase ya hubo un comprobante autorizado (el número 1), así ARCA puede informar menos que la serie.
    if (camino === "DESFASE") await validar(await emitir());
    const perdida = await emitir();
    falsa.programar("INCIERTO");
    await validar(perdida);
    const pedido = falsa.pedidos.at(-1);
    if (pedido === undefined) throw new Error("no salió el pedido");
    const { puntoDeVenta, tipo } = pedido;
    const anterior = pedido.numero - 1n;
    falsa.fijarUltimo(puntoDeVenta, tipo, camino === "CONFLICTO" ? 7n : 0n);
    reloj.avanzar(6);
    exito(await casos.reconciliarComprobantes(e.sistema(reloj.ahora())));
    if (llego || camino === "DESFASE") falsa.fijarUltimo(puntoDeVenta, tipo, anterior);
    if (llego) await falsa.autorizar(pedido);
    const resincronizar = () =>
      casos.resincronizarSerie(como(), {
        puntoDeVentaId: puntoDeVentaId(e.pv),
        tipo,
        ambiente: "HOMOLOGACION",
      });
    const laPerdida = async () =>
      (
        await dueno.query<{ estado: string; numero: string | null }>(
          "select estado, numero::text as numero from comprobante where id = $1",
          [perdida],
        )
      ).rows[0];
    const serie = async () =>
      (
        await dueno.query<{ estado: string; ultimo: string }>(
          "select estado, ultimo_numero::text as ultimo from serie_comprobante where empresa_id = $1",
          [e.empresa],
        )
      ).rows[0];
    const autorizaciones = async () =>
      (
        await dueno.query(
          "select 1 from auditoria_empresa where empresa_id = $1 and accion = 'COMPROBANTE_AUTORIZADO' and entidad_id = $2",
          [e.empresa, perdida],
        )
      ).rowCount;
    return { falsa, pedido, resincronizar, laPerdida, serie, autorizaciones };
  }

  it.each(["CONFLICTO", "DESFASE"] as const)(
    "desde %s: si ARCA ya lo tiene, lo registra con su número y no sale otro pedido",
    async (camino) => {
      const p = await bloqueada(camino, true);
      const enviados = p.falsa.pedidos.length;
      const n = p.pedido.numero;
      expect(exito(await p.resincronizar())).toEqual({
        ultimoNumero: n,
        reencolados: 0,
        registrados: 1,
      });
      expect(await p.laPerdida()).toEqual({ estado: "AUTORIZADO", numero: n.toString() });
      expect(await p.serie()).toEqual({ estado: "LIBRE", ultimo: n.toString() });
      expect(p.falsa.pedidos).toHaveLength(enviados);
    },
  );

  it("si ARCA no lo tiene, resincroniza como antes: el pendiente vuelve a la cola y el conflicto sigue", async () => {
    const pendiente = await bloqueada("DESFASE", false);
    expect(exito(await pendiente.resincronizar())).toMatchObject({ registrados: 0 });
    expect(await pendiente.laPerdida()).toEqual({ estado: "PENDIENTE", numero: null });
    expect(await pendiente.serie()).toEqual({ estado: "LIBRE", ultimo: "1" });
    const conflicto = await bloqueada("CONFLICTO", false);
    expect(exito(await conflicto.resincronizar())).toMatchObject({ registrados: 0 });
    expect(await conflicto.laPerdida()).toEqual({ estado: "CONFLICTO", numero: null });
  });

  it("dos veces a la vez: se registra una sola vez y la otra no escribe nada", async () => {
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      const p = await bloqueada("DESFASE", true);
      const n = p.pedido.numero;
      const resultados = await Promise.all([p.resincronizar(), p.resincronizar()]);
      expect(resultados.filter((r) => r.ok)).toHaveLength(1);
      expect(await p.autorizaciones()).toBe(1);
      expect((await p.resincronizar()).ok).toBe(false);
    }
  });

  it("si ARCA no contesta la consulta, no resincroniza ni cambia nada", async () => {
    const p = await bloqueada("DESFASE", true);
    const consultar = vi
      .spyOn(p.falsa, "consultar")
      .mockResolvedValue({ tipo: "CONSULTA_FALLIDA", detalle: "sin respuesta" });
    expect(await p.resincronizar()).toEqual({
      ok: false,
      error: { codigo: "SERVICIO_NO_DISPONIBLE", detalle: "sin respuesta" },
    });
    consultar.mockRestore();
    expect(await p.laPerdida()).toEqual({ estado: "PENDIENTE", numero: null });
    expect(await p.serie()).toEqual({ estado: "BLOQUEADA", ultimo: "1" });
  });

  it("el proceso muere a mitad del envío: queda solo la consulta de la reconciliación y con ella se encuentra lo que ARCA procesó tarde, sin volver a enviar", async () => {
    const e = await crearEscenarioDeCasos(dueno, propia.base, { rol: "GERENTE" });
    const reloj = new RelojDePrueba(new Date());
    const falsa = new EmisionFalsa();
    // El proceso muere apenas sale el pedido: nada de lo que venía después se escribe.
    let muerto = false;
    const autorizar = falsa.autorizar.bind(falsa);
    let pedido: Parameters<typeof autorizar>[0] | undefined;
    falsa.autorizar = (...args: Parameters<typeof autorizar>) => {
      pedido = args[0];
      muerto = true;
      return Promise.reject(new Error("proceso muerto"));
    };
    const casos = casosDeFacturacion(
      {
        ...entorno,
        ejecutar: ((...args: Parameters<typeof entorno.ejecutar>) =>
          muerto
            ? Promise.reject(new Error("proceso muerto"))
            : entorno.ejecutar(...args)) as typeof entorno.ejecutar,
      },
      { HOMOLOGACION: falsa, PRODUCCION: new EmisionFalsa() },
      reloj,
    );
    const emitido = exito(
      await casos.emitirComprobanteManual(e.como(reloj.ahora()), facturaManual(e)),
    );
    const validar = () =>
      casos.validarComprobante(e.sistema(reloj.ahora()), {
        comprobanteId: emitido.comprobanteId,
      });
    await expect(validar()).rejects.toThrow("proceso muerto");
    muerto = false;
    falsa.autorizar = autorizar;
    if (pedido === undefined) throw new Error("no salió el pedido");
    const intentos = async () =>
      (
        await dueno.query<{ operacion: string }>(
          "select operacion from intento_arca where comprobante_id = $1",
          [emitido.comprobanteId],
        )
      ).rows.map((f) => f.operacion);
    expect(await intentos()).toEqual([]);

    // La reconciliación pregunta, ARCA todavía no lo tiene y vuelve a pendiente. Después ARCA lo procesa.
    reloj.avanzar(6);
    exito(await casos.reconciliarComprobantes(e.sistema(reloj.ahora())));
    expect(await intentos()).toEqual(["CONSULTAR"]);
    await autorizar(pedido);
    const enviados = falsa.pedidos.length;

    exito(await validar());
    expect(falsa.pedidos).toHaveLength(enviados);
    const { rows } = await dueno.query<{ estado: string; numero: string }>(
      "select estado, numero::text as numero from comprobante where id = $1",
      [emitido.comprobanteId],
    );
    expect(rows).toEqual([{ estado: "AUTORIZADO", numero: pedido.numero.toString() }]);
  });

  it("el número que ya tiene OTRO comprobante nuestro no se reclama, aunque las dos facturas sean idénticas", async () => {
    const e = await crearEscenarioDeCasos(dueno, propia.base, { rol: "GERENTE" });
    const reloj = new RelojDePrueba(new Date());
    const falsa = new EmisionFalsa();
    const casos = casosDeFacturacion(
      entorno,
      { HOMOLOGACION: falsa, PRODUCCION: new EmisionFalsa() },
      reloj,
    );
    const como = () => e.como(reloj.ahora());
    const emitir = async () =>
      exito(await casos.emitirComprobanteManual(como(), facturaManual(e))).comprobanteId;
    const validar = async (id: ComprobanteId) =>
      exito(await casos.validarComprobante(e.sistema(reloj.ahora()), { comprobanteId: id }));
    // El primero se pierde y vuelve a pendiente; su gemelo sale con ese número.
    const perdida = await emitir();
    falsa.programar("INCIERTO");
    await validar(perdida);
    reloj.avanzar(6);
    exito(await casos.reconciliarComprobantes(e.sistema(reloj.ahora())));
    const gemela = await emitir();
    await validar(gemela);
    // Un tercero se rechaza por fuera de secuencia con ARCA en otro número: la serie queda bloqueada.
    const tercera = await emitir();
    const pedido = falsa.pedidos.at(-1);
    if (pedido === undefined) throw new Error("no salió el pedido");
    falsa.fijarUltimo(pedido.puntoDeVenta, pedido.tipo, 5n);
    await validar(tercera);
    expect(
      exito(
        await casos.resincronizarSerie(como(), {
          puntoDeVentaId: puntoDeVentaId(e.pv),
          tipo: pedido.tipo,
          ambiente: "HOMOLOGACION",
        }),
      ),
    ).toMatchObject({ registrados: 0 });
    const { rows } = await dueno.query<{ estado: string }>(
      "select estado from comprobante where id = $1",
      [perdida],
    );
    expect(rows).toEqual([{ estado: "PENDIENTE" }]);
  });
});
