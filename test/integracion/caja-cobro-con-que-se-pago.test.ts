import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { armarCaja, crearEntornoDeCaja } from "./caja-configuracion-apoyo";
import {
  cobrarComoVentas,
  crearMundoDeCobro,
  entradaDeCobro,
  type MundoDeCobro,
} from "./caja-cobrar-apoyo";
import { claveNueva, conAhora, instanteLocal, pesos } from "./caja-operacion-apoyo";

/**
 * QR con «con qué se pagó» (DEC-CAJ-124; dueño, 17/12/2026): un cobro por QR puede registrar si lo pagado salió de crédito, débito o transferencia, sin pedir ningún dato. Con una base real: cada opción se guarda, sin elegir es
 * válido, una opción con un medio que no es QR se rechaza por el servidor Y por la base, una opción inventada se rechaza, la misma clave con otra selección es otra huella, repetir no escribe dos veces, dos cobros iguales a la vez
 * dejan uno solo, la selección se muestra solo mientras el medio vigente es QR y no cruza empresas. NO corre sin Postgres 18.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("caja: QR con «con qué se pagó»", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeCaja>;
  let dueno: pg.Client;
  let caja: ReturnType<typeof armarCaja>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeCaja(propia.base, 8);
    caja = armarCaja(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const mundo = () => crearMundoDeCobro(entornoBase, dueno, caja, { rol: "GERENTE" });
  const en = (minutos = 0) => new Date(instanteLocal(1, "10:00").getTime() + minutos * 60_000);
  const ctxEn = (m: MundoDeCobro, minutos = 5) => conAhora(m.ctx(), en(minutos));
  const abrir = async (m: MundoDeCobro): Promise<void> => {
    const r = await caja.casos.abrirSesion(ctxEn(m, 0), {
      claveDeIdempotencia: claveNueva(),
      sucursalId: m.sucursal,
      cajaId: m.cajaId,
      fondoInicial: pesos("1000.00"),
    });
    if (!r.ok) throw new Error(`no se pudo abrir la sesión: ${JSON.stringify(r.error)}`);
  };
  const cobrar = (
    m: MundoDeCobro,
    tipo: keyof MundoDeCobro["medios"],
    conQueSePago: string | undefined,
    cambios: Parameters<typeof entradaDeCobro>[1] = {},
  ) =>
    cobrarComoVentas(
      entorno,
      ctxEn(m, 1),
      entradaDeCobro(m, {
        medioDePagoId: m.medios[tipo],
        datos: conQueSePago === undefined ? {} : { conQueSePago },
        ...cambios,
      }),
    );
  const guardado = async (m: MundoDeCobro) =>
    (
      await dueno.query<{ con_que_se_pago: string | null }>(
        `select c.con_que_se_pago from cobro c where c.empresa_id = $1 order by c.creado_en, c.movimiento_id`,
        [m.empresa],
      )
    ).rows.map((f) => f.con_que_se_pago);

  it("cada opción se guarda en un cobro por QR, sin habilitar ni pedir ningún dato", async () => {
    const m = await mundo();
    await abrir(m);
    for (const opcion of ["TARJETA_CREDITO", "TARJETA_DEBITO", "TRANSFERENCIA"]) {
      expect((await cobrar(m, "QR", opcion)).ok, opcion).toBe(true);
    }
    expect(await guardado(m)).toEqual(["TARJETA_CREDITO", "TARJETA_DEBITO", "TRANSFERENCIA"]);
    const pendientes = await dueno.query(
      "select 1 from cobro where empresa_id = $1 and cardinality(datos_pendientes) > 0",
      [m.empresa],
    );
    expect(pendientes.rowCount).toBe(0);
  });

  it("sin elegir es válido (la selección es opcional) y queda null", async () => {
    const m = await mundo();
    await abrir(m);
    expect((await cobrar(m, "QR", undefined)).ok).toBe(true);
    expect(await guardado(m)).toEqual([null]);
  });

  it("una opción con un medio que NO es QR se rechaza y no escribe nada", async () => {
    const m = await mundo();
    await abrir(m);
    const antes = await dueno.query(
      "select count(*) as n from movimiento_caja where empresa_id = $1",
      [m.empresa],
    );
    for (const tipo of ["EFECTIVO", "TRANSFERENCIA"] as const) {
      const r = await cobrar(m, tipo, "TARJETA_DEBITO");
      expect(r).toEqual({ ok: false, error: { codigo: "CON_QUE_SE_PAGO_NO_ADMITIDO" } });
    }
    const despues = await dueno.query(
      "select count(*) as n from movimiento_caja where empresa_id = $1",
      [m.empresa],
    );
    expect(despues.rows).toEqual(antes.rows);
  });

  it("una opción inventada se rechaza por el servidor", async () => {
    const m = await mundo();
    await abrir(m);
    expect(await cobrar(m, "QR", "EFECTIVO")).toEqual({
      ok: false,
      error: { codigo: "CON_QUE_SE_PAGO_INVALIDO" },
    });
  });

  it("la BASE también lo impone: un cobro con opción y un medio que no es QR, o una opción fuera de la lista, no se inserta", async () => {
    const m = await mundo();
    await abrir(m);
    await cobrar(m, "EFECTIVO", undefined);
    const fila = (
      await dueno.query<{ movimiento_id: string }>(
        "select movimiento_id from cobro where empresa_id = $1 limit 1",
        [m.empresa],
      )
    ).rows[0];
    expect(fila).toBeDefined();
    await expect(
      dueno.query(
        `insert into cobro (movimiento_id, empresa_id, origen_tipo, origen_id, origen_orden, con_que_se_pago)
         select movimiento_id, empresa_id, 'ventas.cobranza_de_ticket', gen_random_uuid(), 1, 'TARJETA_DEBITO' from cobro where movimiento_id = $1`,
        [fila?.movimiento_id],
      ),
    ).rejects.toThrow();
    await expect(
      dueno.query("update cobro set con_que_se_pago = 'EFECTIVO' where empresa_id = $1", [
        m.empresa,
      ]),
    ).rejects.toThrow();
  });

  it("IDEMPOTENCIA: repetir el mismo cobro no escribe dos veces; la misma clave con otra selección es otra huella", async () => {
    const m = await mundo();
    await abrir(m);
    const origen = entradaDeCobro(m).origen;
    const pedido = { origen, medioDePagoId: m.medios.QR, datos: { conQueSePago: "TRANSFERENCIA" } };
    const primero = await cobrarComoVentas(entorno, ctxEn(m, 1), entradaDeCobro(m, pedido));
    expect(primero.ok).toBe(true);
    const repetido = await cobrarComoVentas(entorno, ctxEn(m, 1), entradaDeCobro(m, pedido));
    expect(repetido.ok && repetido.valor.yaExistia).toBe(true);
    expect(await guardado(m)).toEqual(["TRANSFERENCIA"]);
    const otra = await cobrarComoVentas(
      entorno,
      ctxEn(m, 1),
      entradaDeCobro(m, { ...pedido, datos: { conQueSePago: "TARJETA_DEBITO" } }),
    );
    expect(otra).toEqual({ ok: false, error: "CLAVE_REUTILIZADA" });
    expect(await guardado(m)).toEqual(["TRANSFERENCIA"]);
  });

  it("CONCURRENCIA: dos cobros iguales a la vez dejan un solo cobro y una sola selección", async () => {
    const m = await mundo();
    await abrir(m);
    const origen = entradaDeCobro(m).origen;
    const pedido = {
      origen,
      medioDePagoId: m.medios.QR,
      datos: { conQueSePago: "TARJETA_CREDITO" },
    };
    const [a, b] = await Promise.all([
      cobrarComoVentas(entorno, ctxEn(m, 1), entradaDeCobro(m, pedido)),
      cobrarComoVentas(entorno, ctxEn(m, 1), entradaDeCobro(m, pedido)),
    ]);
    expect(a.ok && b.ok).toBe(true);
    expect(await guardado(m)).toEqual(["TARJETA_CREDITO"]);
  });

  it("AISLAMIENTO: la selección de una empresa no se ve desde otra", async () => {
    const a = await mundo();
    const b = await mundo();
    await abrir(a);
    await cobrar(a, "QR", "TARJETA_DEBITO");
    expect(await guardado(a)).toEqual(["TARJETA_DEBITO"]);
    expect(await guardado(b)).toEqual([]);
  });
});
