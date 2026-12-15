import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { ok, type Resultado } from "../../src/primitivas/resultado/resultado";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import { cuitUnico } from "./unicos";
import {
  armarCasosDeVentaSinEmision,
  crearCobrosDePrueba,
  crearEntornoDeVentaSinEmision,
  crearMundoDeVentaSinEmision,
  type CobrosDePrueba,
  type MundoDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";

/**
 * Vincular un cobro y anularlo en caja a la vez (CVC-4a-1; decisión del dueño 08/12/2026: no se anula un cobro vinculado). Vincular toma la SESIÓN de caja del cobro `FOR SHARE` y recién después mira si el cobro
 * ya está anulado; caja toma esa misma sesión `FOR UPDATE` para anular (acá simulada con otra conexión que toma la sesión e inserta la anulación). Se prueba en las dos órdenes y que vincular no se trabe
 * (deadlock) con otras operaciones de la misma sesión, como cerrarla o sacar efectivo.
 * Previene: un cobro vinculado y anulado a la vez, sin que ninguno de los dos lo vea, y un bloqueo mutuo entre vincular y caja.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

const clave = (): string => randomUUID();
const HOY = hoyDeNegocio();
const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

describe.skipIf(base === null)("venta sin emisión: vincular contra la sesión de caja", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
  let dueno: pg.Client;
  let cajaSimulada: pg.Client;
  let casos: ReturnType<typeof armarCasosDeVentaSinEmision>;
  let m: MundoDeVentaSinEmision;
  let puntoId: string;
  let conceptoId: string;
  let primerosCobros: CobrosDePrueba;
  let numeroSiguiente = 12000;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeVentaSinEmision(propia.base, 8);
    casos = armarCasosDeVentaSinEmision(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    cajaSimulada = new pg.Client({ connectionString: propia.base.dueno });
    await cajaSimulada.connect();
    m = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    puntoId = valor(
      await casos.altaDePuntoDeVentaExterno(m.ctx(), {
        clave: clave(),
        emisorId: m.emisor,
        sucursalId: m.sucursal,
        numero: 3,
        numerosIniciales: [],
      }),
    ).punto.id;
    conceptoId = valor(
      await casos.crearConceptoDeVentaCargada(m.ctx(), {
        clave: clave(),
        nombre: "Alojamiento",
        alicuotaPorDefecto: "21",
      }),
    ).concepto.id;
    primerosCobros = await crearCobrosDePrueba(propia.base, dueno, m, ["1.00"]);
  });
  afterAll(async () => {
    await cajaSimulada.end();
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  function valor<T, E>(r: Resultado<T, E>): T {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  }
  const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);
  const cobros = async (...importes: string[]): Promise<readonly string[]> =>
    (
      await crearCobrosDePrueba(propia.base, dueno, m, importes, {
        escenario: primerosCobros.escenario,
        sesion: primerosCobros.sesion,
      })
    ).cobros;
  const comprobante = async () =>
    valor(
      await casos.cargarComprobante(m.ctx(), {
        clave: clave(),
        puntoId,
        tipo: "FACTURA_A",
        numero: numeroSiguiente++,
        fecha: HOY,
        receptorDocumento: cuitUnico(),
        lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
        total: "1210.00",
        cobro: { tipo: "A_CUENTA" },
      }),
    ).comprobante;
  const vincular = (comprobanteId: string, cobroId: string, importe: string) =>
    casos.vincularCobrosAlComprobante(m.ctx(), {
      comprobanteId,
      cobros: [{ cobroId, importeCubierto: importe }],
    });
  const vigentesDelCobro = async (cobroId: string) =>
    Number(
      (
        await dueno.query<{ n: string }>(
          "select count(*) as n from vinculo_de_cobro_de_venta_cargada where cobro_id = $1 and vigente",
          [cobroId],
        )
      ).rows[0]?.n,
    );
  /** La conexión de «caja»: toma la sesión FOR UPDATE (como anular o sacar efectivo) y NO confirma hasta que se lo pida. */
  async function cajaTomaLaSesion(): Promise<void> {
    await cajaSimulada.query("begin isolation level serializable");
    // Las comprobaciones propias de caja (el cobro de un ticket no se anula desde la caja) no son lo que se prueba acá.
    await cajaSimulada.query("set local session_replication_role = replica");
    await cajaSimulada.query("select id from sesion_caja where id = $1 for update", [
      primerosCobros.sesion,
    ]);
  }
  /** Como CCB-1: mira si el cobro tiene un vínculo vigente (lectura de la misma transacción) y recién entonces escribe la anulación. */
  const cajaAnula = async (cobroId: string, importe: string) => {
    const vinculos = await cajaSimulada.query<{ n: string }>(
      "select count(*) as n from vinculo_de_cobro_de_venta_cargada where cobro_id = $1 and vigente",
      [cobroId],
    );
    if (Number(vinculos.rows[0]?.n) > 0) throw new Error("el cobro está vinculado: no se anula");
    return cajaSimulada.query(
      `insert into movimiento_caja (empresa_id, sesion_id, clase, medio_de_pago_id, importe, motivo, anula_a, registrado_en, registrado_por, clave_idempotencia, huella)
       values ($1, $2, 'ANULACION', $3, $4, 'Prueba', $5, now(), $6, $7, $8)`,
      [
        m.empresa,
        primerosCobros.sesion,
        primerosCobros.escenario.medios.EFECTIVO,
        `-${importe}`,
        cobroId,
        m.persona,
        randomUUID(),
        "a".repeat(64),
      ],
    );
  };

  it("caja anula PRIMERO (todavía sin confirmar): vincular espera la sesión y, al confirmar caja, rechaza con COBRO_ANULADO", async () => {
    const [a] = await cobros("50.00");
    const c = await comprobante();
    await cajaTomaLaSesion();
    await cajaAnula(a as string, "50.00");
    let termino = false;
    const pedido = vincular(c.id, a as string, "50.00").then((r) => {
      termino = true;
      return r;
    });
    await esperar(500);
    expect(termino, "vincular tendría que esperar a caja").toBe(false);
    await cajaSimulada.query("commit");
    // El vínculo retoma con su vista anterior a la anulación: la base lo aborta (serializable) y la repetición ve el cobro anulado.
    expect(error(await pedido)).toBe("COBRO_ANULADO");
    expect(await vigentesDelCobro(a as string)).toBe(0);
  });

  it("el vínculo gana PRIMERO (todavía sin confirmar): caja espera la sesión y, cuando entra, ve el vínculo vigente", async () => {
    const [a] = await cobros("60.00");
    const c = await comprobante();
    let soltar: () => void = () => undefined;
    const confirmar = new Promise<void>((r) => {
      soltar = r;
    });
    let vinculado: () => void = () => undefined;
    const yaVinculo = new Promise<void>((r) => {
      vinculado = r;
    });
    // La transacción del vínculo queda abierta (con la sesión tomada FOR SHARE) hasta que se la suelte.
    const retenida = entorno.ejecutar({ contexto: m.ctx() }, async (tx) => {
      const creado = await tx.vinculosDeCobros.insertar(m.empresa, {
        comprobanteId: c.id,
        cobroId: a as string,
        importeCubierto: "60.00",
        vinculadoPor: m.persona,
      });
      expect(creado).toBeDefined();
      vinculado();
      await confirmar;
      return ok(undefined);
    });
    await yaVinculo;
    await cajaSimulada.query("begin isolation level serializable");
    await cajaSimulada.query("set local session_replication_role = replica");
    let cajaEntro = false;
    const tomando = cajaSimulada
      .query("select id from sesion_caja where id = $1 for update", [primerosCobros.sesion])
      .then(() => {
        cajaEntro = true;
      });
    await esperar(500);
    expect(cajaEntro, "caja tendría que esperar al vínculo").toBe(false);
    soltar();
    valor(await retenida);
    await tomando;
    expect(cajaEntro).toBe(true);
    // Caja entra con su vista anterior al vínculo: no lo ve, anula... y la base no la deja seguir (serializable: 40001); al repetir, ve el vínculo y se niega.
    await expect(cajaAnula(a as string, "60.00")).rejects.toMatchObject({ code: "40001" });
    await cajaSimulada.query("rollback");
    expect(await vigentesDelCobro(a as string)).toBe(1);
    expect(
      (
        await dueno.query<{ n: string }>(
          "select count(*) as n from movimiento_caja where anula_a = $1",
          [a],
        )
      ).rows[0]?.n,
    ).toBe("0");
    await cajaSimulada.query("begin isolation level serializable");
    await expect(cajaAnula(a as string, "60.00")).rejects.toThrow("vinculado");
    await cajaSimulada.query("rollback");
  });

  it("vincular a la vez que otra operación de la MISMA sesión (cerrarla o sacar efectivo) no se traba: todo termina, sin deadlock", async () => {
    const lista = await cobros("10.00", "11.00", "12.00", "13.00");
    const comprobantes = await Promise.all(lista.map(() => comprobante()));
    await cajaTomaLaSesion();
    const pedidos = lista.map((cobroId, i) =>
      vincular(comprobantes[i]?.id as string, cobroId, `${String(10 + i)}.00`),
    );
    await esperar(300);
    // Caja hace su trabajo con la sesión tomada y confirma: los vínculos pendientes retoman.
    await cajaSimulada.query("commit");
    const resultados = await Promise.all(pedidos);
    expect(resultados.map(error)).toEqual([null, null, null, null]);
    for (const cobroId of lista) expect(await vigentesDelCobro(cobroId)).toBe(1);
  });
});
