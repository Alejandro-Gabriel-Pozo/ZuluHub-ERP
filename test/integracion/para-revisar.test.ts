import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearConsultasDeRevision, FILAS_POR_PAGINA } from "../../src/modulos/revision/publico";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { nuevaClave, nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * «Para revisar» contra una base real. Previene: una bandeja que muestre lo de otra empresa o de una sucursal sin permiso, que la vea quien no
 * puede, o que deje afuera una excepción porque no supo de qué sucursal es.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

describe.skipIf(base === null)("Para revisar", () => {
  let m: MundoDeSalon;
  let e: EscenarioDeVentas;
  let otraEmpresa: EscenarioDeVentas;
  let consultas: ReturnType<typeof crearConsultasDeRevision>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base, {});
    e = await m.escenario();
    otraEmpresa = await m.escenario();
    await m.cajaAbierta(e);
    consultas = crearConsultasDeRevision({
      transacciones: m.entorno,
      reglas: m.reglas,
    });
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  const auditar = async (
    empresa: string,
    accion: string,
    entidad: string,
    entidadId: string,
    despues: Readonly<Record<string, unknown>>,
  ) => {
    await m.dueno.query(
      `insert into auditoria_empresa (empresa_id, accion, entidad, entidad_id, despues) values ($1, $2, $3, $4, $5::jsonb)`,
      [empresa, accion, entidad, entidadId, JSON.stringify(despues)],
    );
  };

  const uno = async (sql: string, valores: unknown[]) => {
    const [fila] = await m.filas<{ id: string }>(sql, valores);
    if (fila === undefined) throw new Error("la prueba esperaba una fila");
    return fila.id;
  };

  it("muestra cada excepción con su tipo, solo de la sucursal pedida y de la empresa del contexto", async () => {
    // Un ticket anulado que estaba a cuenta corriente y uno que no: se anota el hecho sobre el ticket real.
    const mesaId = nuevoId();
    valorDe(
      await m.salon.crearMesa(e.gerente, {
        mesaId,
        sucursalId: e.sucursal,
        numero: 1,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 1,
        fila: 1,
      }),
    );
    const { cuentaId } = valorDe(
      await m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
    );
    const lineaId = nuevoId();
    valorDe(
      await m.salon.agregarAlPedido(e.gerente, {
        cuentaId,
        lineaId,
        productoId: e.producto,
        opcionIds: [],
        cantidad: "1",
      }),
    );
    valorDe(
      await m.salon.registrarCuentaMostrada(e.gerente, {
        cuentaId,
        sucursalDeTrabajo: e.sucursal,
      }),
    );
    const despues = { ...e.gerente, ahora: new Date(e.gerente.ahora.getTime() + 60_000) };
    valorDe(await m.casos.anularLinea(despues, { cuentaId, lineaId, motivo: "Se arrepintió" }));
    // Un cobro en efectivo pasado a otro medio: la corrección se siembra sin disparadores (su caso de uso se prueba en caja).
    const efectivo = await uno(
      "select id from medio_de_pago where empresa_id = $1 and tipo = 'EFECTIVO' limit 1",
      [e.empresa],
    );
    const correccion = randomUUID();
    await m.dueno.query("begin");
    await m.dueno.query("set local session_replication_role = replica");
    await m.dueno.query(
      `insert into correccion_de_medio (id, empresa_id, cobro_id, secuencia, sucursal_id, fecha_negocio, medio_antes_id, medio_despues_id,
         motivo, corregido_en, corregido_por, clave_idempotencia, huella)
       values ($1, $2, gen_random_uuid(), 1, $3, current_date, $4, gen_random_uuid(), 'Era con tarjeta', now(), $5, $6, $7)`,
      [
        correccion,
        e.empresa,
        e.sucursal,
        efectivo,
        e.gerente.personaId,
        nuevaClave(),
        "a".repeat(64),
      ],
    );
    await m.dueno.query("commit");
    await auditar(
      e.empresa,
      "CORRECCION_DE_MEDIO_REGISTRADA",
      "correccion_de_medio",
      correccion,
      {},
    );

    // Un registro cuyo documento no existe no se muestra: no se puede saber de qué sucursal es.
    await auditar(e.empresa, "CONTROL_EXCEPCION", "movimiento_de_dinero", randomUUID(), {
      control: "caja.salida_sin_identificar",
    });

    const pagina = valorDe(await consultas.paraRevisar(e.gerente, { sucursalId: e.sucursal }));
    expect(pagina.filas.map((f) => f.tipo)).toEqual(["MEDIO_CORREGIDO", "CUENTA_MOSTRADA"]);
    expect(pagina.filas[1]?.actorPersonaId).toBe(e.gerente.personaId);
    expect(pagina.siguiente).toBeNull();

    const enLaOtra = valorDe(
      await consultas.paraRevisar(e.gerente, { sucursalId: e.otraSucursal }),
    );
    expect(enLaOtra.filas).toEqual([]);

    // Desde otra empresa, con la sucursal de esta, no sale nada de esta.
    const ajena = await consultas.paraRevisar(otraEmpresa.gerente, { sucursalId: e.sucursal });
    expect(ajena.ok ? ajena.valor.filas : []).toEqual([]);
    const propia = valorDe(
      await consultas.paraRevisar(otraEmpresa.gerente, { sucursalId: otraEmpresa.sucursal }),
    );
    expect(propia.filas).toEqual([]);
  });

  it("una excepción de plata dice de qué caja es y por cuánto", async () => {
    const [movimiento] = await m.filas<{ id: string; caja: string; importe: string }>(
      `select m.id, c.nombre as caja, abs(m.importe)::text as importe from movimiento_caja m
         join sesion_caja s on s.empresa_id = m.empresa_id and s.id = m.sesion_id
         join caja c on c.empresa_id = s.empresa_id and c.id = s.caja_id
        where m.empresa_id = $1 limit 1`,
      [e.empresa],
    );
    await auditar(e.empresa, "CONTROL_EXCEPCION", "movimiento_caja", movimiento?.id as string, {
      control: "caja.efectivo_negativo",
    });
    const pagina = valorDe(await consultas.paraRevisar(e.gerente, { sucursalId: e.sucursal }));
    expect(pagina.filas[0]).toMatchObject({
      tipo: "EFECTIVO_NEGATIVO",
      detalle: movimiento?.caja,
      importe: movimiento?.importe,
    });
  });

  it("una venta o un comprobante que pasa el límite de crédito aparece en su sucursal", async () => {
    await auditar(e.empresa, "CONTROL_EXCEPCION", "comprobante_cargado_a_cuenta", randomUUID(), {
      control: "ventas.limite_de_credito",
      sucursalId: e.otraSucursal,
    });
    const pagina = valorDe(await consultas.paraRevisar(e.gerente, { sucursalId: e.otraSucursal }));
    expect(pagina.filas.map((f) => f.tipo)).toEqual(["LIMITE_SUPERADO"]);
  });

  it("el operador no la ve, y una sucursal fuera del alcance se rechaza", async () => {
    expect(await consultas.paraRevisar(e.operador, { sucursalId: e.sucursal })).toMatchObject({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(
      await consultas.paraRevisar(e.gerente, { sucursalId: e.sucursal, antesDe: "1 or 1=1" }),
    ).toMatchObject({ ok: false, error: "IDENTIFICADOR_INVALIDO" });
  });

  it("pagina de a tope, sin repetir ni saltear", async () => {
    // El fondo inicial de la caja abierta: un movimiento real de la sucursal principal.
    const movimiento = await uno("select id from movimiento_caja where empresa_id = $1 limit 1", [
      e.empresa,
    ]);
    for (let i = 0; i < FILAS_POR_PAGINA; i += 1) {
      await auditar(e.empresa, "CONTROL_EXCEPCION", "movimiento_caja", movimiento, {
        control: "caja.efectivo_negativo",
      });
    }

    const primera = valorDe(await consultas.paraRevisar(e.gerente, { sucursalId: e.sucursal }));
    expect(primera.filas).toHaveLength(FILAS_POR_PAGINA);
    expect(primera.filas.every((f) => f.tipo === "EFECTIVO_NEGATIVO")).toBe(true);
    const segunda = valorDe(
      await consultas.paraRevisar(e.gerente, {
        sucursalId: e.sucursal,
        antesDe: primera.siguiente as string,
      }),
    );
    expect(segunda.filas.map((f) => f.tipo)).toEqual([
      "EFECTIVO_NEGATIVO",
      "MEDIO_CORREGIDO",
      "CUENTA_MOSTRADA",
    ]);
    expect(segunda.siguiente).toBeNull();
  });

  /** Un comprobante de venta cargado (sin disparadores: su alta se prueba en `comprobante-cargado-a-cuenta.test.ts`). */
  const comprobanteDe = async (quien: EscenarioDeVentas, numero: number, anulado: boolean) => {
    const id = randomUUID();
    const punto = randomUUID();
    await m.dueno.query("begin");
    await m.dueno.query("set local session_replication_role = replica");
    await m.dueno.query(
      `insert into punto_de_venta_externo (id, empresa_id, emisor_id, sucursal_id, numero, clave_idempotencia, creado_por)
       values ($1, $2, gen_random_uuid(), $3, 7, $4, $5)`,
      [punto, quien.empresa, quien.sucursal, nuevaClave(), quien.gerente.personaId],
    );
    await m.dueno.query(
      `insert into comprobante_de_venta_cargado (id, empresa_id, punto_de_venta_externo_id, sucursal_id, clase, tipo, numero, fecha_del_comprobante,
         neto_gravado, no_gravado, exento, iva, total, a_cuenta, estado, fecha_negocio, registrado_por, clave_idempotencia, huella,
         anulado_por, anulado_en, motivo_de_anulacion)
       values ($1, $2, $3, $4, 'FACTURA', 'FACTURA_A', $5, current_date, 1000, 0, 0, 210, 1210, true, $6, current_date, $7, $8, $9,
         $10, $11, $12)`,
      [
        id,
        quien.empresa,
        punto,
        quien.sucursal,
        numero,
        anulado ? "ANULADO" : "REGISTRADO",
        quien.gerente.personaId,
        nuevaClave(),
        "a".repeat(64),
        anulado ? quien.gerente.personaId : null,
        anulado ? new Date() : null,
        anulado ? "Mal cargado" : null,
      ],
    );
    await m.dueno.query("commit");
    return id;
  };

  it("dice cuál es el comprobante (también anulado) y nunca el de otra empresa; si no existe, queda el importe", async () => {
    const vigente = await comprobanteDe(e, 123, false);
    const anulado = await comprobanteDe(e, 124, true);
    const ajeno = await comprobanteDe(otraEmpresa, 999, false);
    const excedio = (empresa: EscenarioDeVentas, id: string) =>
      auditar(empresa.empresa, "CONTROL_EXCEPCION", "comprobante_cargado_a_cuenta", id, {
        control: "ventas.limite_de_credito",
        sucursalId: empresa.sucursal,
        exceso: "25.00",
      });
    for (const id of [vigente, anulado, ajeno, randomUUID()]) await excedio(e, id);
    await excedio(otraEmpresa, ajeno);

    const vistos = async (quien: EscenarioDeVentas) =>
      valorDe(await consultas.paraRevisar(quien.gerente, { sucursalId: quien.sucursal }))
        .filas.filter((f) => f.tipo === "LIMITE_SUPERADO")
        .map((f) => [f.comprobante?.numero ?? null, f.importe]);
    // De la más nueva a la más vieja: la que no existe, la que apunta a otra empresa, la anulada y la vigente.
    expect(await vistos(e)).toEqual([
      [null, "25.00"],
      [null, "25.00"],
      [124, "25.00"],
      [123, "25.00"],
    ]);
    expect(await vistos(otraEmpresa)).toEqual([[999, "25.00"]]);
  });
});
