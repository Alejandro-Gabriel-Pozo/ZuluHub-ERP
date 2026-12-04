import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { personaId } from "../../src/primitivas/identificadores/marca";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * Compras GS-MARCA, «Esa salida ya tiene factura»: con la base real y los casos de uso reales de Compras y de Caja. Cubre: las candidatas (importe exacto, sucursal del gasto, ±15 días, no anulada, sin marca vigente, con
 * rubro), marcar y anular la marca (espejo con motivo; nada se borra), la idempotencia (misma clave y mismo contenido, también a la vez), la concurrencia (la misma salida contra dos gastos a la vez; marcar contra anular la
 * marca; dos anulaciones), la atomicidad (si falla lo último no queda marca, derivada ni auditoría), la autorización (el operador no; marcar pide `gastos.registrar` y anular la marca `gastos.anular`), el alcance y que anular el gasto
 * no toca la marca. La base (solo inserción, derivada escrita solo por disparador, salida o gasto de otra empresa) se prueba con SQL directo en `compras-salida-con-gasto-migracion.test.ts`.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: marcar una salida de caja con su gasto (GS-MARCA)", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** Una empresa con proveedor, un rubro «Limpieza» activo, una caja abierta en Casa central y la fecha de negocio de su sesión (la de las salidas). */
  const armar = async () => {
    const e: EscenarioDeCompras = await c.escenario();
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const rubro = valorDe(
      await c.casos.crearRubroDeGasto(e.gerente, { id: randomUUID(), nombre: "Limpieza" }),
    ).rubro.id;
    const { cajaId, sesionId } = await c.cajaAbierta(e, "100000.00");
    const medioDePagoId = (
      await c.filas<{ id: string }>(
        "select id from medio_de_pago where empresa_id = $1 and tipo = 'EFECTIVO'",
        [e.empresa],
      )
    )[0]?.id as string;
    const fecha = (
      await c.filas<{ f: string }>(
        "select fecha_negocio::text as f from sesion_caja where id = $1",
        [sesionId],
      )
    )[0]?.f as string;
    return { e, proveedor, rubro, cajaId, medioDePagoId, fecha, cuit: cuitUnico() };
  };
  type M = Awaited<ReturnType<typeof armar>>;

  const diasAntes = async (fecha: string, dias: number): Promise<string> =>
    (await c.filas<{ f: string }>("select (($1::date) - $2::int)::text as f", [fecha, dias]))[0]
      ?.f as string;

  /** Una salida de Caja (gasto menor, 12.100,00, rubro «Limpieza», imputada a la sucursal de la caja); `resto` pisa lo que haga falta. Devuelve el id del acto y el del egreso. */
  const salida = async (m: M, resto: Record<string, unknown> = {}) => {
    const r = valorDe(
      await c.cajaCasos.registrarSalidaDeDinero(m.e.gerente, {
        claveDeIdempotencia: nuevoId(),
        cajaId: m.cajaId,
        medioDePagoId: m.medioDePagoId,
        cuentaDeCobroId: null,
        categoria: "GASTO_MENOR",
        importe: { moneda: "ARS", monto: "12100.00" },
        motivo: "Limpieza general",
        tercero: { nombre: "Pérez" },
        rubroId: m.rubro,
        ...resto,
      }),
    );
    return { id: r.movimientoDeDineroId, movimientoId: r.movimientoId };
  };

  /** Un gasto de 12.100,00 (neto 10.000 + IVA 21 %) con la fecha y la imputación dadas (por defecto, la fecha de la sesión y 100 % Casa central). */
  const gasto = async (m: M, extra: Record<string, unknown> = {}): Promise<string> =>
    valorDe(
      await c.casos.registrarGasto(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        gasto: {
          tipo: "FACTURA_A",
          puntoDeVenta: 5,
          numero: numeroUnico(),
          fecha: m.fecha,
          vencimientoDePago: null,
          renglones: [{ rubroId: m.rubro, neto: "10000", alicuota: "21" }],
          percepciones: null,
          totalSegunFactura: "12100.00",
          cuitDelProveedor: m.cuit,
          imputaciones: [{ sucursalId: m.e.sucursal, porcentaje: "100" }],
          ...extra,
        },
      }),
    ).comprobanteId;

  const marcar = (
    m: M,
    salidaId: string,
    comprobanteId: string,
    extra: Record<string, unknown> = {},
    quien: ContextoOperativo = m.e.gerente,
  ) =>
    c.casos.marcarSalidaConGasto(quien, {
      clave: nuevoId(),
      salidaId,
      comprobanteId,
      motivo: "Ya llegó la factura",
      ...extra,
    });
  const anularMarca = (
    m: M,
    marcaId: string,
    extra: Record<string, unknown> = {},
    quien: ContextoOperativo = m.e.gerente,
  ) =>
    c.casos.anularMarcaDeSalida(quien, {
      clave: nuevoId(),
      marcaId,
      motivo: "Se marcó la salida equivocada",
      ...extra,
    });
  const candidatas = async (
    m: M,
    comprobanteId: string,
    quien: ContextoOperativo = m.e.gerente,
  ) => {
    const r = await c.consultas.salidasCandidatasParaUnGasto(quien, { comprobanteId });
    if (!r.ok || r.valor === null)
      throw new Error(`la consulta tenía que salir: ${JSON.stringify(r)}`);
    return r.valor;
  };

  const cuenta = (m: M, sql: string) => c.contar(`select count(*) as n from ${sql}`, [m.e.empresa]);
  const actos = (m: M) => cuenta(m, "salida_de_dinero_con_gasto where empresa_id = $1");
  const vigentes = (m: M) => cuenta(m, "salida_marcada where empresa_id = $1 and vigente");
  const auditorias = async (m: M, accion: string) =>
    (await c.auditoria(m.e.empresa, accion)).length;
  const nada = async (m: M) => {
    expect([await actos(m), await vigentes(m)]).toEqual([0, 0]);
    expect(await auditorias(m, "SALIDA_MARCADA_CON_GASTO")).toBe(0);
  };

  // ---------------------------------------------------------------------------------------------
  // Candidatas
  // ---------------------------------------------------------------------------------------------
  it("CANDIDATAS: aparece la salida exacta; no aparecen la de otro importe, la de otra sucursal, la anulada, la sin rubro ni la que ya tiene marca; ninguna lleva importes ni el nombre del tercero", async () => {
    const m = await armar();
    const g = await gasto(m);
    const exacta = await salida(m);
    await salida(m, { importe: { moneda: "ARS", monto: "12100.01" } });
    await salida(m, { sucursalImputadaId: m.e.otraSucursal });
    const anulada = await salida(m);
    valorDe(
      await c.cajaCasos.anularMovimientoDeCaja(m.e.gerente, {
        claveDeIdempotencia: nuevoId(),
        movimientoId: anulada.movimientoId,
        motivo: "Se cargó mal",
      }),
    );
    await salida(m, { categoria: "RETIRO_DEL_DUENO", rubroId: undefined });
    const yaMarcada = await salida(m);
    valorDe(await marcar(m, yaMarcada.id, await gasto(m)));

    const r = await candidatas(m, g);
    expect(r.candidatas.map((s) => s.salidaId)).toEqual([exacta.id]);
    expect(r.candidatas[0]).toEqual({
      salidaId: exacta.id,
      fechaNegocio: m.fecha,
      motivo: "Limpieza general",
    });
    expect(JSON.stringify(r)).not.toContain("Pérez");
    expect(Object.keys(r.candidatas[0] ?? {}).sort()).toEqual([
      "fechaNegocio",
      "motivo",
      "salidaId",
    ]);
  });

  it("CANDIDATAS: la ventana es de ±15 días respecto de la fecha del comprobante (15 entra, 16 no); un gasto anulado no ofrece ninguna; otra empresa no ve nada", async () => {
    const m = await armar();
    const s = await salida(m);
    const g15 = await gasto(m, { fecha: await diasAntes(m.fecha, 15) });
    const g16 = await gasto(m, { fecha: await diasAntes(m.fecha, 16) });
    expect((await candidatas(m, g15)).candidatas.map((x) => x.salidaId)).toEqual([s.id]);
    expect((await candidatas(m, g16)).candidatas).toEqual([]);
    valorDe(
      await c.casos.anularGasto(m.e.gerente, { comprobanteId: g15, motivo: "Cargado por error" }),
    );
    expect((await candidatas(m, g15)).candidatas).toEqual([]);
    const otra = await armar();
    expect(
      await c.consultas.salidasCandidatasParaUnGasto(otra.e.gerente, { comprobanteId: g16 }),
    ).toEqual({
      ok: true,
      valor: null,
    });
  });

  // ---------------------------------------------------------------------------------------------
  // Marcar y anular la marca
  // ---------------------------------------------------------------------------------------------
  it("MARCAR: la salida queda marcada con quién y cuándo, deja su auditoría (sin el nombre del tercero) y sale de las candidatas; el gasto la lista como marcada", async () => {
    const m = await armar();
    const g = await gasto(m);
    const s = await salida(m);
    const r = valorDe(await marcar(m, s.id, g));
    expect(r.yaExistia).toBe(false);
    expect(
      await c.filas(
        "select acto, salida_id, comprobante_id, anula_a, motivo, registrado_por from salida_de_dinero_con_gasto where id = $1",
        [r.marcaId],
      ),
    ).toEqual([
      {
        acto: "MARCA",
        salida_id: s.id,
        comprobante_id: g,
        anula_a: null,
        motivo: "Ya llegó la factura",
        registrado_por: m.e.personaDelGerente,
      },
    ]);
    expect(await vigentes(m)).toBe(1);
    const auditoria = await c.auditoria(m.e.empresa, "SALIDA_MARCADA_CON_GASTO");
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]).toMatchObject({
      actor_persona_id: m.e.personaDelGerente,
      entidad_id: g,
      despues: { marcaId: r.marcaId, salidaId: s.id, motivo: "Ya llegó la factura" },
    });
    expect(JSON.stringify(auditoria)).not.toContain("Pérez");
    const despues = await candidatas(m, g);
    expect(despues.candidatas).toEqual([]);
    expect(despues.marcadas).toMatchObject([
      { marcaId: r.marcaId, salidaId: s.id, motivoDeLaMarca: "Ya llegó la factura" },
    ]);
  });

  it("I1: marcar dos veces la misma salida (misma clave) deja una sola marca y una sola auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA; marcar de nuevo tras anular la marca entra como marca nueva", async () => {
    const m = await armar();
    const g = await gasto(m);
    const otroGasto = await gasto(m);
    const s = await salida(m);
    const clave = nuevoId();
    const primera = valorDe(await marcar(m, s.id, g, { clave }));
    const segunda = valorDe(await marcar(m, s.id, g, { clave }));
    expect(segunda).toEqual({ marcaId: primera.marcaId, yaExistia: true });
    expect(await actos(m)).toBe(1);
    expect(await auditorias(m, "SALIDA_MARCADA_CON_GASTO")).toBe(1);
    for (const otro of [
      { motivo: "Otro motivo" },
      { comprobanteId: otroGasto },
      { salidaId: (await salida(m)).id },
    ]) {
      expect(await marcar(m, s.id, g, { clave, ...otro }), JSON.stringify(otro)).toEqual({
        ok: false,
        error: "CLAVE_REUTILIZADA",
      });
    }
    expect(await actos(m)).toBe(1);
    // Anular la marca y marcar de nuevo (contra otro gasto): entra como marca nueva; la vieja queda anulada, no borrada.
    valorDe(await anularMarca(m, primera.marcaId));
    const nueva = valorDe(await marcar(m, s.id, otroGasto));
    expect(nueva.marcaId).not.toBe(primera.marcaId);
    expect(nueva.yaExistia).toBe(false);
    expect(await actos(m)).toBe(3);
    expect(await vigentes(m)).toBe(1);
  });

  it("MARCAR: una salida que ya tiene marca vigente es SALIDA_YA_MARCADA con el id de la ganadora, también contra otro gasto; no escribe nada más", async () => {
    const m = await armar();
    const s = await salida(m);
    const g1 = await gasto(m);
    const g2 = await gasto(m);
    const ganadora = valorDe(await marcar(m, s.id, g1));
    const antes = await actos(m);
    for (const g of [g1, g2]) {
      expect(await marcar(m, s.id, g)).toEqual({
        ok: false,
        error: { error: "SALIDA_YA_MARCADA", marcaId: ganadora.marcaId },
      });
    }
    expect(await actos(m)).toBe(antes);
    expect(await auditorias(m, "SALIDA_MARCADA_CON_GASTO")).toBe(1);
  });

  it("MARCAR: una salida que no es candidata (otro importe, otra sucursal, anulada, fuera de la ventana, sin rubro) o que no existe se rechaza y no escribe nada; el gasto anulado, también", async () => {
    const m = await armar();
    const g = await gasto(m);
    const otroImporte = await salida(m, { importe: { moneda: "ARS", monto: "12100.01" } });
    const otraSucursal = await salida(m, { sucursalImputadaId: m.e.otraSucursal });
    const anulada = await salida(m);
    valorDe(
      await c.cajaCasos.anularMovimientoDeCaja(m.e.gerente, {
        claveDeIdempotencia: nuevoId(),
        movimientoId: anulada.movimientoId,
        motivo: "Se cargó mal",
      }),
    );
    const sinRubro = await salida(m, { categoria: "RETIRO_DEL_DUENO", rubroId: undefined });
    const lejano = await gasto(m, { fecha: await diasAntes(m.fecha, 16) });
    const buena = await salida(m);
    for (const s of [otroImporte, otraSucursal, anulada]) {
      expect(await marcar(m, s.id, g), s.id).toEqual({ ok: false, error: "SALIDA_NO_CANDIDATA" });
    }
    // Sin rubro la salida ni se lee para marcar: es como si no existiera.
    expect(await marcar(m, sinRubro.id, g)).toEqual({ ok: false, error: "SALIDA_NO_ENCONTRADA" });
    expect(await marcar(m, buena.id, lejano)).toEqual({ ok: false, error: "SALIDA_NO_CANDIDATA" });
    expect(await marcar(m, randomUUID(), g)).toEqual({ ok: false, error: "SALIDA_NO_ENCONTRADA" });
    expect(await marcar(m, buena.id, randomUUID())).toEqual({
      ok: false,
      error: "COMPROBANTE_NO_ENCONTRADO",
    });
    expect(await marcar(m, "no-es-un-id", g)).toEqual({
      ok: false,
      error: "IDENTIFICADOR_INVALIDO",
    });
    expect(await marcar(m, buena.id, g, { motivo: "   " })).toEqual({
      ok: false,
      error: "MOTIVO_REQUERIDO",
    });
    valorDe(
      await c.casos.anularGasto(m.e.gerente, { comprobanteId: g, motivo: "Cargado por error" }),
    );
    expect(await marcar(m, buena.id, g)).toEqual({ ok: false, error: "COMPROBANTE_ANULADO" });
    await nada(m);
  });

  it("I2: anular la marca dos veces (misma clave) deja una sola anulación y una sola auditoría y devuelve yaExistia; con otra clave, MARCA_YA_ANULADA; con otro contenido, CLAVE_REUTILIZADA", async () => {
    const m = await armar();
    const g = await gasto(m);
    const s = await salida(m);
    const marca = valorDe(await marcar(m, s.id, g));
    const clave = nuevoId();
    const primera = valorDe(await anularMarca(m, marca.marcaId, { clave }));
    expect(primera.yaExistia).toBe(false);
    expect(valorDe(await anularMarca(m, marca.marcaId, { clave }))).toEqual({
      anulacionId: primera.anulacionId,
      yaExistia: true,
    });
    expect(await auditorias(m, "MARCA_DE_SALIDA_ANULADA")).toBe(1);
    expect(await anularMarca(m, marca.marcaId)).toEqual({ ok: false, error: "MARCA_YA_ANULADA" });
    expect(await anularMarca(m, marca.marcaId, { clave, motivo: "Otro motivo" })).toEqual({
      ok: false,
      error: "CLAVE_REUTILIZADA",
    });
    expect(await actos(m)).toBe(2);
    // Nada se borra: la marca y su espejo siguen; la salida volvió a ser candidata y ya no está marcada.
    expect(await vigentes(m)).toBe(0);
    expect((await candidatas(m, g)).candidatas.map((x) => x.salidaId)).toEqual([s.id]);
    // Una anulación no es una marca; un id que no existe tampoco.
    expect(await anularMarca(m, primera.anulacionId)).toEqual({
      ok: false,
      error: "MARCA_NO_ENCONTRADA",
    });
    expect(await anularMarca(m, randomUUID())).toEqual({ ok: false, error: "MARCA_NO_ENCONTRADA" });
    expect(await anularMarca(m, marca.marcaId, { motivo: " " })).toEqual({
      ok: false,
      error: "MOTIVO_REQUERIDO",
    });
  });

  it("ANULAR EL GASTO no toca la marca (la regla de lectura es del informe): la marca vigente sigue y se puede anular después", async () => {
    const m = await armar();
    const g = await gasto(m);
    const s = await salida(m);
    const marca = valorDe(await marcar(m, s.id, g));
    valorDe(
      await c.casos.anularGasto(m.e.gerente, { comprobanteId: g, motivo: "Cargado por error" }),
    );
    expect(await vigentes(m)).toBe(1);
    expect(await actos(m)).toBe(1);
    const r = await candidatas(m, g);
    expect(r.candidatas).toEqual([]);
    expect(r.marcadas.map((x) => x.marcaId)).toEqual([marca.marcaId]);
    valorDe(await anularMarca(m, marca.marcaId));
    expect(await vigentes(m)).toBe(0);
  });

  // ---------------------------------------------------------------------------------------------
  // Concurrencia
  // ---------------------------------------------------------------------------------------------
  it("CONCURRENCIA: la misma salida contra dos gastos a la vez: gana una marca y la otra recibe SALIDA_YA_MARCADA; una sola marca vigente", async () => {
    const m = await armar();
    const s = await salida(m);
    const g1 = await gasto(m);
    const g2 = await gasto(m);
    const [a, b] = await Promise.all([marcar(m, s.id, g1), marcar(m, s.id, g2)]);
    const ganadoras = [a, b].filter((r) => r.ok);
    const perdedoras = [a, b].filter((r) => !r.ok);
    expect(ganadoras).toHaveLength(1);
    expect(perdedoras[0]).toMatchObject({ ok: false, error: { error: "SALIDA_YA_MARCADA" } });
    expect(await vigentes(m)).toBe(1);
    expect(await actos(m)).toBe(1);
    expect(await auditorias(m, "SALIDA_MARCADA_CON_GASTO")).toBe(1);
  });

  it("CONCURRENCIA: la misma marca (misma clave) pedida dos veces a la vez deja UNA marca y UNA auditoría; las dos responden bien", async () => {
    const m = await armar();
    const g = await gasto(m);
    const s = await salida(m);
    const clave = nuevoId();
    const [a, b] = await Promise.all([
      marcar(m, s.id, g, { clave }),
      marcar(m, s.id, g, { clave }),
    ]);
    expect(a.ok && b.ok).toBe(true);
    expect([a, b].filter((r) => r.ok && r.valor.yaExistia)).toHaveLength(1);
    expect(await actos(m)).toBe(1);
    expect(await auditorias(m, "SALIDA_MARCADA_CON_GASTO")).toBe(1);
  });

  it("CONCURRENCIA: anular la marca y marcar de nuevo la misma salida a la vez se serializan: la anulación entra siempre y la nueva marca entra o recibe SALIDA_YA_MARCADA; nunca dos vigentes", async () => {
    const m = await armar();
    const g1 = await gasto(m);
    const g2 = await gasto(m);
    for (let ronda = 0; ronda < 4; ronda++) {
      const s = await salida(m);
      const primera = valorDe(await marcar(m, s.id, g1));
      const [anulacion, nueva] = await Promise.all([
        anularMarca(m, primera.marcaId),
        marcar(m, s.id, g2),
      ]);
      expect(anulacion.ok, `ronda ${String(ronda)}`).toBe(true);
      if (nueva.ok) {
        expect(
          await c.contar(
            "select count(*) as n from salida_marcada where salida_id = $1 and vigente",
            [s.id],
          ),
        ).toBe(1);
      } else {
        expect(nueva.error).toMatchObject({ error: "SALIDA_YA_MARCADA" });
        expect(
          await c.contar(
            "select count(*) as n from salida_marcada where salida_id = $1 and vigente",
            [s.id],
          ),
        ).toBe(0);
      }
    }
  });

  it("CONCURRENCIA: dos anulaciones de la misma marca a la vez (claves distintas): una entra y la otra es MARCA_YA_ANULADA; una sola anulación", async () => {
    const m = await armar();
    const g = await gasto(m);
    const s = await salida(m);
    const marca = valorDe(await marcar(m, s.id, g));
    const [a, b] = await Promise.all([
      anularMarca(m, marca.marcaId),
      anularMarca(m, marca.marcaId),
    ]);
    expect([a, b].filter((r) => r.ok)).toHaveLength(1);
    expect([a, b].find((r) => !r.ok)).toEqual({ ok: false, error: "MARCA_YA_ANULADA" });
    expect(await actos(m)).toBe(2);
    expect(await auditorias(m, "MARCA_DE_SALIDA_ANULADA")).toBe(1);
  });

  // ---------------------------------------------------------------------------------------------
  // Atomicidad, autorización y alcance
  // ---------------------------------------------------------------------------------------------
  it("ATOMICIDAD: si falla lo último de marcar no queda la marca, su derivada ni la auditoría; sin la falla, el mismo pedido entra una vez", async () => {
    const m = await armar();
    const g = await gasto(m);
    const s = await salida(m);
    const clave = nuevoId();
    c.inyectarFalla("marca");
    try {
      await expect(marcar(m, s.id, g, { clave })).rejects.toThrow(/falla inyectada en la marca/);
    } finally {
      c.inyectarFalla(null);
    }
    await nada(m);
    const r = valorDe(await marcar(m, s.id, g, { clave }));
    expect(r.yaExistia).toBe(false);
    expect(await actos(m)).toBe(1);
    expect(await auditorias(m, "SALIDA_MARCADA_CON_GASTO")).toBe(1);
  });

  it("AUTORIZACIÓN: el operador no ve candidatas ni marca ni anula la marca; marcar pide `gastos.registrar` y anular la marca `gastos.anular` (el administrador puede las dos); sin persona que actúe, nada", async () => {
    const m = await armar();
    const g = await gasto(m);
    const s = await salida(m);
    expect(
      await c.consultas.salidasCandidatasParaUnGasto(m.e.operador, { comprobanteId: g }),
    ).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(await marcar(m, s.id, g, {}, m.e.operador)).toEqual({ ok: false, error: "SIN_PERMISO" });
    const sistema = { ...m.e.gerente, personaId: null } as ContextoOperativo;
    expect(await marcar(m, s.id, g, {}, sistema)).toEqual({ ok: false, error: "SIN_PERMISO" });
    await nada(m);
    const marca = valorDe(await marcar(m, s.id, g, {}, m.e.administrador));
    expect(await anularMarca(m, marca.marcaId, {}, m.e.operador)).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(await anularMarca(m, marca.marcaId, {}, sistema)).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(await vigentes(m)).toBe(1);
    valorDe(await anularMarca(m, marca.marcaId, {}, m.e.administrador));
    expect(await vigentes(m)).toBe(0);
  });

  it("ALCANCE: quien no alcanza todas las sucursales del gasto no ve las candidatas ni marca ni anula; con alcance sobre la del gasto, sí", async () => {
    const m = await armar();
    const g = await gasto(m, {
      imputaciones: [
        { sucursalId: m.e.sucursal, porcentaje: "60" },
        { sucursalId: m.e.otraSucursal, porcentaje: "40" },
      ],
    });
    const s = await salida(m);
    const soloNorte = personaId(m.e.personaDelGerente);
    c.alcances.set(soloNorte, [m.e.otraSucursal]);
    try {
      expect(
        await c.consultas.salidasCandidatasParaUnGasto(m.e.gerente, { comprobanteId: g }),
      ).toEqual({
        ok: false,
        error: "SUCURSAL_FUERA_DE_ALCANCE",
      });
      expect(await marcar(m, s.id, g)).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
      await nada(m);
    } finally {
      c.alcances.delete(soloNorte);
    }
    const marca = valorDe(await marcar(m, s.id, g));
    c.alcances.set(soloNorte, [m.e.sucursal]);
    try {
      expect(await anularMarca(m, marca.marcaId)).toEqual({
        ok: false,
        error: "SUCURSAL_FUERA_DE_ALCANCE",
      });
    } finally {
      c.alcances.delete(soloNorte);
    }
    expect(await vigentes(m)).toBe(1);
  });

  it("AISLAMIENTO: una salida o un gasto de otra empresa no se marca (no existen para quien pide)", async () => {
    const m = await armar();
    const otra = await armar();
    const g = await gasto(m);
    const s = await salida(m);
    const deOtra = await salida(otra);
    const gDeOtra = await gasto(otra);
    expect(await marcar(m, deOtra.id, g)).toEqual({ ok: false, error: "SALIDA_NO_ENCONTRADA" });
    expect(await marcar(m, s.id, gDeOtra)).toEqual({
      ok: false,
      error: "COMPROBANTE_NO_ENCONTRADO",
    });
    const marcaDeOtra = valorDe(await marcar(otra, deOtra.id, gDeOtra));
    expect(await anularMarca(m, marcaDeOtra.marcaId)).toEqual({
      ok: false,
      error: "MARCA_NO_ENCONTRADA",
    });
    expect(await vigentes(m)).toBe(0);
    expect(await vigentes(otra)).toBe(1);
  });
});
