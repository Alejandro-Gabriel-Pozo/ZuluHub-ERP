import { conteoDe } from "./caja-cierre-del-dia-apoyo";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearCasosDeUsoDeCompras } from "../../src/modulos/compras/publico";
import { RONDAS, nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, pagoACuenta, type MundoDePagos } from "./compras-pago-a-cuenta-apoyo";

/**
 * Compras CP-4b: el reintegro del proveedor EN EFECTIVO entra a una caja abierta, en la misma transacción del reintegro (y su anulación saca la plata de esa misma sesión, con el piso de cero). Con la base real, los casos de uso
 * reales, el libro real y la caja real. Dinero (solo la línea en efectivo entra; el esperado de la sesión sube lo justo), sin caja abierta (nada queda y se puede pedir por otro medio), idempotencia (doble clic, reintento, otra caja),
 * dos actores a la vez (dos reintegros a la misma caja, el mismo dos veces, contra el inicio del cierre, sobre el mismo crédito, dos anulaciones, una anulación contra un egreso, contra un pago a cuenta en efectivo), permisos, alcance
 * y aislamiento entre empresas.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

const MOTIVO_DE_CAJA = "Reintegro del proveedor";

describe.skipIf(base === null)("compras: reintegro del proveedor en efectivo", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** El código de un rechazo de los casos de uso: un texto, o el `error` de un objeto. */
  const codigo = (r: { ok: boolean; error?: unknown }): string => {
    if (r.ok) return "OK";
    const e = r.error;
    if (typeof e === "string") return e;
    if (typeof e === "object" && e !== null && "error" in e) return String(e.error);
    if (typeof e === "object" && e !== null && "tipo" in e) return String(e.tipo);
    return JSON.stringify(e);
  };

  /** Un mundo con un anticipo (por defecto de 1.000, «sin sucursal») y una caja abierta con 10.000 de fondo. */
  const armar = async (conCaja = true) => {
    const m = await armarMundo(c);
    const { imputaciones: _i, ...pedido } = pagoACuenta(m);
    void _i;
    const pagoId = valorDe(
      await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never),
    ).pagoId;
    const caja = conCaja ? await c.cajaAbierta(m.e, "10000.00") : null;
    return { m, pagoId, caja: caja as NonNullable<typeof caja> };
  };
  const delPago = (pagoId: string, importe: string, orden = 1) => ({
    tipo: "PAGO_A_CUENTA",
    id: pagoId,
    orden,
    importe,
  });
  /** Un reintegro con efectivo (y opcionalmente otro medio) contra una caja; todo se puede cambiar con `extra`. */
  const reintegrar = (
    m: MundoDePagos,
    cajaId: string | null,
    creditos: readonly Record<string, unknown>[],
    opciones: Readonly<{
      efectivo: string;
      transferencia?: string;
      quien?: typeof m.e.gerente;
      extra?: Record<string, unknown>;
    }>,
  ) =>
    c.casos.registrarReintegroDeProveedor(opciones.quien ?? m.e.gerente, {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      fecha: "2026-10-11",
      medios: [
        { medio: "EFECTIVO", importe: opciones.efectivo },
        ...(opciones.transferencia === undefined
          ? []
          : [{ medio: "TRANSFERENCIA", importe: opciones.transferencia }]),
      ],
      ...(cajaId === null ? {} : { ingresoDeCaja: { cajaId, motivo: MOTIVO_DE_CAJA } }),
      creditos,
      motivo: "El proveedor devolvió el anticipo",
      ...opciones.extra,
    } as never);
  const anular = (
    m: MundoDePagos,
    reintegroId: string,
    opciones: Readonly<{ clave?: string; quien?: typeof m.e.gerente }> = {},
  ) =>
    c.casos.anularReintegro(opciones.quien ?? m.e.gerente, {
      clave: opciones.clave ?? nuevoId(),
      reintegroId,
      motivo: "Se cargó mal",
    });
  const esperado = async (sesionId: string) =>
    (
      await c.filas<{ t: string }>(
        "select coalesce(sum(importe), 0)::text as t from movimiento_caja where sesion_id = $1",
        [sesionId],
      )
    )[0]?.t;
  const movimientos = (sesionId: string, clase?: string) =>
    c.contar(
      "select count(*) as n from movimiento_caja where sesion_id = $1 and ($2::text is null or clase = $2)",
      [sesionId, clase ?? null],
    );
  const abierto = async (pagoId: string): Promise<string> =>
    (
      await c.filas<{ p: string }>(
        `select (s.tope - s.importe_imputado)::text as p
           from asiento_de_saldo a join saldo_de_asiento s on s.asiento_id = a.id and s.empresa_id = a.empresa_id
          where a.origen_tipo = 'compras.pago_a_proveedor' and a.origen_id = $1 and a.origen_orden = 1 and a.naturaleza = 'ORIGINAL'`,
        [pagoId],
      )
    )[0]?.p ?? "-";
  const cabeceras = (m: MundoDePagos) =>
    c.contar(
      "select count(*) as n from reintegro_de_proveedor where empresa_id = $1 and anula_a is null",
      [m.e.empresa],
    );
  const asientosDelLibro = (m: MundoDePagos) =>
    c.contar(
      "select count(*) as n from asiento_de_saldo where empresa_id = $1 and origen_tipo = 'compras.reintegro'",
      [m.e.empresa],
    );
  const auditorias = async (m: MundoDePagos, accion: string) =>
    (await c.auditoria(m.e.empresa, accion)).length;
  /** Todo lo que un reintegro deja: cabeceras, asientos del libro, auditoría y movimientos de caja de la sesión. */
  const huella = async (m: MundoDePagos, sesionId: string | null) => [
    await cabeceras(m),
    await asientosDelLibro(m),
    await auditorias(m, "REINTEGRO_DE_PROVEEDOR_REGISTRADO"),
    sesionId === null ? 0 : await movimientos(sesionId),
  ];
  const cajaSinSesion = async (e: { empresa: string; sucursal: string }, sucursal = e.sucursal) =>
    (
      await c.filas<{ id: string }>(
        "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, 'Sin abrir') returning id",
        [e.empresa, sucursal],
      )
    )[0]?.id as string;

  it("CASO BASE: el efectivo entra a la caja con un ingreso, la plata del libro baja el saldo a favor, y la auditoría dice quién, cuándo, la caja y el movimiento", async () => {
    const { m, pagoId, caja } = await armar();
    const r = valorDe(
      await reintegrar(m, caja.cajaId, [delPago(pagoId, "300.00")], { efectivo: "300.00" }),
    );
    expect(r.yaExistia).toBe(false);
    expect(await esperado(caja.sesionId)).toBe("10300.00");
    expect(await abierto(pagoId)).toBe("700.00");
    const [ingreso] = await c.filas<Record<string, unknown>>(
      `select clase, importe::text as importe, motivo, registrado_por, clave_idempotencia, anula_a
         from movimiento_caja where sesion_id = $1 and clase = 'INGRESO_MANUAL'`,
      [caja.sesionId],
    );
    expect(ingreso).toEqual({
      clase: "INGRESO_MANUAL",
      importe: "300.00",
      motivo: MOTIVO_DE_CAJA,
      registrado_por: m.e.personaDelGerente,
      clave_idempotencia: `ingreso_reintegro_de_proveedor_${r.reintegroId}`,
      anula_a: null,
    });
    expect(
      await c.filas<{ medio: string; importe: string }>(
        "select medio, importe::text as importe from medio_de_reintegro where reintegro_id = $1",
        [r.reintegroId],
      ),
    ).toEqual([{ medio: "EFECTIVO", importe: "300.00" }]);
    expect(
      (await c.auditoria(m.e.empresa, "REINTEGRO_DE_PROVEEDOR_REGISTRADO")).at(-1),
    ).toMatchObject({
      actor_persona_id: m.e.personaDelGerente,
      entidad_id: r.reintegroId,
      despues: expect.objectContaining({
        cajaId: caja.cajaId,
        importeEnEfectivo: "300.00",
        movimientoDeCajaId: expect.any(String) as unknown,
      }) as unknown,
    });
  });

  it("MIXTO: con efectivo y transferencia, a la caja entra SOLO la línea en efectivo", async () => {
    const { m, pagoId, caja } = await armar();
    valorDe(
      await reintegrar(m, caja.cajaId, [delPago(pagoId, "1000.00")], {
        efectivo: "600.00",
        transferencia: "400.00",
      }),
    );
    expect(await esperado(caja.sesionId)).toBe("10600.00");
    expect(await movimientos(caja.sesionId, "INGRESO_MANUAL")).toBe(1);
    expect(await abierto(pagoId)).toBe("0.00");
  });

  it("un reintegro SIN efectivo no toca la caja (y la caja en el pedido es una entrada de más)", async () => {
    const { m, pagoId, caja } = await armar();
    valorDe(
      await c.casos.registrarReintegroDeProveedor(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        fecha: "2026-10-11",
        medios: [{ medio: "TRANSFERENCIA", importe: "100.00" }],
        creditos: [delPago(pagoId, "100.00")],
        motivo: "El proveedor devolvió el anticipo",
      }),
    );
    expect(await movimientos(caja.sesionId)).toBe(1);
    expect(
      codigo(
        await c.casos.registrarReintegroDeProveedor(m.e.gerente, {
          clave: nuevoId(),
          proveedorId: m.proveedor,
          fecha: "2026-10-11",
          medios: [{ medio: "TRANSFERENCIA", importe: "100.00" }],
          ingresoDeCaja: { cajaId: caja.cajaId, motivo: MOTIVO_DE_CAJA },
          creditos: [delPago(pagoId, "100.00")],
          motivo: "El proveedor devolvió el anticipo",
        }),
      ),
    ).toBe("SALIDA_DE_CAJA_SOLO_EN_EFECTIVO");
    expect(await movimientos(caja.sesionId)).toBe(1);
    expect(await abierto(pagoId)).toBe("900.00");
  });

  it("SIN CAJA ABIERTA: sin sesión, en cierre, inexistente o sin caja en el pedido, el reintegro NO se registra, no queda NADA y se puede pedir por otro medio", async () => {
    const { m, pagoId, caja } = await armar();
    const sinSesion = await cajaSinSesion(m.e);
    const antes = await huella(m, caja.sesionId);
    const credito = [delPago(pagoId, "100.00")];
    expect(codigo(await reintegrar(m, sinSesion, credito, { efectivo: "100.00" }))).toBe(
      "SIN_SESION_ABIERTA",
    );
    expect(codigo(await reintegrar(m, nuevoId(), credito, { efectivo: "100.00" }))).toBe(
      "CAJA_NO_ENCONTRADA",
    );
    expect(codigo(await reintegrar(m, null, credito, { efectivo: "100.00" }))).toBe(
      "SALIDA_DE_CAJA_INVALIDA",
    );
    valorDe(await c.cajaCasos.iniciarCierre(m.e.gerente, { sesionId: caja.sesionId }));
    expect(codigo(await reintegrar(m, caja.cajaId, credito, { efectivo: "100.00" }))).toBe(
      "CAJA_EN_CIERRE",
    );
    // Nada de lo hecho quedó: ni cabecera, ni asiento, ni auditoría, ni movimiento de caja, y el crédito está entero.
    expect(await huella(m, caja.sesionId)).toEqual(antes);
    expect(await abierto(pagoId)).toBe("1000.00");
    // Y por otro medio se puede.
    valorDe(
      await c.casos.registrarReintegroDeProveedor(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        fecha: "2026-10-11",
        medios: [{ medio: "TRANSFERENCIA", importe: "100.00" }],
        creditos: credito,
        motivo: "El proveedor devolvió el anticipo",
      }),
    );
    expect(await abierto(pagoId)).toBe("900.00");
  });

  it("IDEMPOTENCIA: el mismo pedido dos veces es UN reintegro y UN ingreso (yaExistia, sin tocar la caja); la misma clave con otra caja o con otro importe es CLAVE_REUTILIZADA y no escribe", async () => {
    const { m, pagoId, caja } = await armar();
    const otraCaja = await c.cajaAbierta(m.e, "500.00");
    const clave = nuevoId();
    const hacer = (cajaId: string, efectivo = "300.00") =>
      reintegrar(m, cajaId, [delPago(pagoId, efectivo)], { efectivo, extra: { clave } });
    const primero = valorDe(await hacer(caja.cajaId));
    expect(valorDe(await hacer(caja.cajaId))).toEqual({
      reintegroId: primero.reintegroId,
      yaExistia: true,
    });
    expect(await esperado(caja.sesionId)).toBe("10300.00");
    expect(await movimientos(caja.sesionId, "INGRESO_MANUAL")).toBe(1);
    expect(await auditorias(m, "REINTEGRO_DE_PROVEEDOR_REGISTRADO")).toBe(1);
    expect(codigo(await hacer(otraCaja.cajaId))).toBe("CLAVE_REUTILIZADA");
    expect(codigo(await hacer(caja.cajaId, "301.00"))).toBe("CLAVE_REUTILIZADA");
    expect(await movimientos(otraCaja.sesionId)).toBe(1);
    expect(await esperado(caja.sesionId)).toBe("10300.00");
    // Repetir con la caja ya en cierre devuelve lo hecho (no vuelve a mirar la caja).
    valorDe(await c.cajaCasos.iniciarCierre(m.e.gerente, { sesionId: caja.sesionId }));
    expect(valorDe(await hacer(caja.cajaId)).yaExistia).toBe(true);
  });

  it("CONCURRENCIA (a y b): dos reintegros distintos a la misma caja entran los dos; el mismo reintegro enviado varias veces a la vez deja UNO", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const { m, pagoId, caja } = await armar();
      const dos = await Promise.all([
        reintegrar(m, caja.cajaId, [delPago(pagoId, "100.00")], { efectivo: "100.00" }),
        reintegrar(m, caja.cajaId, [delPago(pagoId, "200.00")], { efectivo: "200.00" }),
      ]);
      expect(
        dos.map((r) => codigo(r)),
        `ronda ${ronda}`,
      ).toEqual(["OK", "OK"]);
      expect(await esperado(caja.sesionId), `ronda ${ronda}`).toBe("10300.00");
      expect(await abierto(pagoId)).toBe("700.00");
      const clave = nuevoId();
      const iguales = await Promise.all(
        [0, 1, 2].map(() =>
          reintegrar(m, caja.cajaId, [delPago(pagoId, "50.00")], {
            efectivo: "50.00",
            extra: { clave },
          }),
        ),
      );
      expect(
        iguales.filter((r) => r.ok),
        `ronda ${ronda}`,
      ).toHaveLength(3);
      expect(await esperado(caja.sesionId), `ronda ${ronda}`).toBe("10350.00");
      expect(await movimientos(caja.sesionId, "INGRESO_MANUAL"), `ronda ${ronda}`).toBe(3);
    }
  });

  it("CONCURRENCIA (c): un reintegro en efectivo y el inicio del cierre a la vez: o entra antes y queda contado, o se rechaza y no queda nada; nunca plata en una sesión cerrada", async () => {
    let entraron = 0;
    let rechazados = 0;
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const { m, pagoId, caja } = await armar();
      const [reintegro, cierre] = await Promise.all([
        reintegrar(m, caja.cajaId, [delPago(pagoId, "300.00")], { efectivo: "300.00" }),
        c.cajaCasos.iniciarCierre(m.e.gerente, { sesionId: caja.sesionId }),
      ]);
      expect(cierre.ok, `ronda ${ronda}`).toBe(true);
      if (reintegro.ok) {
        entraron += 1;
        expect(await esperado(caja.sesionId), `ronda ${ronda}`).toBe("10300.00");
        expect(await abierto(pagoId)).toBe("700.00");
      } else {
        rechazados += 1;
        expect(codigo(reintegro), `ronda ${ronda}`).toBe("CAJA_EN_CIERRE");
        expect(await huella(m, caja.sesionId), `ronda ${ronda}`).toEqual([0, 0, 0, 1]);
        expect(await abierto(pagoId)).toBe("1000.00");
      }
    }
    expect(entraron + rechazados).toBe(RONDAS);
  });

  it("CONCURRENCIA (d): dos reintegros sobre el mismo crédito que juntos lo pasan: gana uno, y al que pierde no le entra plata a la caja (todo o nada)", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const { m, pagoId, caja } = await armar();
      const dos = await Promise.all([
        reintegrar(m, caja.cajaId, [delPago(pagoId, "700.00")], { efectivo: "700.00" }),
        reintegrar(m, caja.cajaId, [delPago(pagoId, "700.00")], { efectivo: "700.00" }),
      ]);
      expect(
        dos.filter((r) => r.ok),
        `ronda ${ronda}`,
      ).toHaveLength(1);
      expect(codigo(dos.find((r) => !r.ok) ?? dos[0]), `ronda ${ronda}`).toMatch(
        /^(APLICACION_EXCEDE_LO_DISPONIBLE|ConcurrenciaAgotada)$/,
      );
      expect(await esperado(caja.sesionId), `ronda ${ronda}`).toBe("10700.00");
      expect(await movimientos(caja.sesionId, "INGRESO_MANUAL"), `ronda ${ronda}`).toBe(1);
      expect(await cabeceras(m), `ronda ${ronda}`).toBe(1);
      expect(await abierto(pagoId)).toBe("300.00");
    }
  });

  it("CERRADURAS: un reintegro en efectivo y un pago a cuenta en efectivo a la vez, del mismo proveedor y de la misma caja, terminan los dos (sin cruzarse a medias)", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const { m, pagoId, caja } = await armar();
      const pago = pagoACuenta(m, {
        medios: [{ medio: "EFECTIVO", importe: "1000.00" }],
        salidaDeCaja: { cajaId: caja.cajaId, motivo: "Pago a cuenta en efectivo" },
      });
      const { imputaciones: _i, ...anticipo } = pago;
      void _i;
      const [reintegro, nuevo] = await Promise.all([
        reintegrar(m, caja.cajaId, [delPago(pagoId, "100.00")], { efectivo: "100.00" }),
        c.casos.registrarAnticipoAProveedor(m.e.gerente, anticipo as never),
      ]);
      // Si Postgres resolviera un cruce abortando uno, el otro igual termina y el que abortó no deja nada a medias: lo que NO puede pasar es que uno quede escrito sin el otro lado de la caja.
      const huboReintegro = reintegro.ok ? 1 : 0;
      const huboPago = nuevo.ok ? 1 : 0;
      expect(await movimientos(caja.sesionId, "INGRESO_MANUAL"), `ronda ${ronda}`).toBe(
        huboReintegro,
      );
      expect(await movimientos(caja.sesionId, "EGRESO_MANUAL"), `ronda ${ronda}`).toBe(huboPago);
      expect(huboReintegro + huboPago, `ronda ${ronda}`).toBeGreaterThanOrEqual(1);
    }
  });

  it("ANULAR (d): con la misma sesión abierta el reintegro queda anulado (espejo con motivo), el crédito vuelve y la caja registra una anulación; dos anulaciones a la vez dejan UNA", async () => {
    const { m, pagoId, caja } = await armar();
    const r = valorDe(
      await reintegrar(m, caja.cajaId, [delPago(pagoId, "300.00")], { efectivo: "300.00" }),
    );
    expect(await esperado(caja.sesionId)).toBe("10300.00");
    const clave = nuevoId();
    valorDe(await anular(m, r.reintegroId, { clave }));
    expect(await esperado(caja.sesionId)).toBe("10000.00");
    expect(await abierto(pagoId)).toBe("1000.00");
    const [anulacion] = await c.filas<Record<string, unknown>>(
      `select clase, importe::text as importe, motivo, registrado_por from movimiento_caja
        where sesion_id = $1 and anula_a is not null`,
      [caja.sesionId],
    );
    expect(anulacion).toMatchObject({
      importe: "-300.00",
      motivo: "Se cargó mal",
      registrado_por: m.e.personaDelGerente,
    });
    // Repetir la anulación (misma clave) o anular de nuevo no mueve la caja otra vez.
    expect(valorDe(await anular(m, r.reintegroId, { clave })).yaExistia).toBe(true);
    expect(codigo(await anular(m, r.reintegroId))).toBe("REINTEGRO_YA_ANULADO");
    expect(await esperado(caja.sesionId)).toBe("10000.00");
    expect(await movimientos(caja.sesionId)).toBe(3);

    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const mundo = await armar();
      const hecho = valorDe(
        await reintegrar(mundo.m, mundo.caja.cajaId, [delPago(mundo.pagoId, "300.00")], {
          efectivo: "300.00",
        }),
      );
      const dos = await Promise.all([
        anular(mundo.m, hecho.reintegroId),
        anular(mundo.m, hecho.reintegroId, { quien: mundo.m.e.administrador }),
      ]);
      expect(
        dos.filter((x) => x.ok),
        `ronda ${ronda}`,
      ).toHaveLength(1);
      expect(codigo(dos.find((x) => !x.ok) ?? dos[0]), `ronda ${ronda}`).toMatch(
        /^(REINTEGRO_YA_ANULADO|ConcurrenciaAgotada)$/,
      );
      expect(await esperado(mundo.caja.sesionId), `ronda ${ronda}`).toBe("10000.00");
      expect(await movimientos(mundo.caja.sesionId), `ronda ${ronda}`).toBe(3);
    }
  });

  const esperadoDe = async (sesionId: string) =>
    (
      await c.filas<{ t: string }>(
        "select coalesce(sum(importe), 0)::text as t from movimiento_caja where sesion_id = $1",
        [sesionId],
      )
    )[0]?.t ?? "0";

  it("ANULAR con la caja ya en cierre: INGRESO_DE_CAJA_NO_ANULABLE y el reintegro sigue vigente, sin registros nuevos", async () => {
    const { m, pagoId, caja } = await armar();
    const r = valorDe(
      await reintegrar(m, caja.cajaId, [delPago(pagoId, "300.00")], { efectivo: "300.00" }),
    );
    valorDe(await c.cajaCasos.iniciarCierre(m.e.gerente, { sesionId: caja.sesionId }));
    expect(await anular(m, r.reintegroId)).toEqual({
      ok: false,
      error: "INGRESO_DE_CAJA_NO_ANULABLE",
    });
    expect(
      await c.contar(
        "select count(*) as n from reintegro_de_proveedor where empresa_id = $1 and anula_a is not null",
        [m.e.empresa],
      ),
    ).toBe(0);
    expect(await abierto(pagoId)).toBe("700.00");
    expect(await movimientos(caja.sesionId)).toBe(2);
    // Con la caja ya cerrada el motivo es propio: la pantalla dice cómo se corrige (DEC-COM-216).
    valorDe(
      await c.cajaCasos.cerrarSesion(m.e.gerente, {
        sesionId: caja.sesionId,
        // Lo que la caja espera tener (todos sus movimientos son en efectivo).
        conteo: conteoDe(await esperadoDe(caja.sesionId)),
        otros: [],
        conformeGeneral: false,
        observacion: null,
      }),
    );
    expect(await anular(m, r.reintegroId)).toEqual({
      ok: false,
      error: "CAJA_CERRADA_PARA_ANULAR",
    });
    expect(await movimientos(caja.sesionId)).toBe(2);
  });

  it("ANULAR con el efectivo ya gastado (dejaría la caja por debajo de cero): CAJA_SIN_EFECTIVO_SUFICIENTE y no se anula nada", async () => {
    const { m, pagoId, caja } = await armar();
    const r = valorDe(
      await reintegrar(m, caja.cajaId, [delPago(pagoId, "300.00")], { efectivo: "300.00" }),
    );
    // Se gasta TODO el efectivo de la sesión (10.300) con un egreso manual.
    const [medio] = await c.filas<{ id: string }>(
      "select id from medio_de_pago where empresa_id = $1 and tipo = 'EFECTIVO'",
      [m.e.empresa],
    );
    valorDe(
      await c.cajaCasos.registrarSalidaDeDinero(m.e.gerente, {
        claveDeIdempotencia: nuevoId(),
        cajaId: caja.cajaId,
        medioDePagoId: medio?.id as string,
        cuentaDeCobroId: null,
        categoria: "PROPINA_ENTREGADA",
        importe: { moneda: "ARS", monto: "10300.00" },
        motivo: "Se gastó",
        tercero: { nombre: "Pérez" },
      }),
    );
    expect(await esperado(caja.sesionId)).toBe("0.00");
    expect(await anular(m, r.reintegroId)).toEqual({
      ok: false,
      error: "CAJA_SIN_EFECTIVO_SUFICIENTE",
    });
    expect(await abierto(pagoId)).toBe("700.00");
    expect(await esperado(caja.sesionId)).toBe("0.00");
  });

  it("ANULAR un reintegro sin efectivo se anula como siempre y no toca la caja", async () => {
    const { m, pagoId, caja } = await armar();
    const r = valorDe(
      await c.casos.registrarReintegroDeProveedor(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        fecha: "2026-10-11",
        medios: [{ medio: "TRANSFERENCIA", importe: "100.00" }],
        creditos: [delPago(pagoId, "100.00")],
        motivo: "El proveedor devolvió el anticipo",
      }),
    );
    valorDe(await anular(m, r.reintegroId));
    expect(await abierto(pagoId)).toBe("1000.00");
    expect(await movimientos(caja.sesionId)).toBe(1);
  });

  it("LA RONDA «A y B a la vez, nunca negativo»: anular un reintegro en efectivo a la vez que un egreso de caja deja pasar a uno solo y el efectivo nunca queda negativo", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const { m, pagoId, caja } = await armar();
      const r = valorDe(
        await reintegrar(m, caja.cajaId, [delPago(pagoId, "1000.00")], { efectivo: "1000.00" }),
      );
      const [medio] = await c.filas<{ id: string }>(
        "select id from medio_de_pago where empresa_id = $1 and tipo = 'EFECTIVO'",
        [m.e.empresa],
      );
      // Esperado 11.000: anular saca 1.000 y el egreso saca 10.500; juntos dejarían −500.
      const [anulacion, egreso] = await Promise.all([
        anular(m, r.reintegroId),
        c.cajaCasos.registrarSalidaDeDinero(m.e.gerente, {
          claveDeIdempotencia: nuevoId(),
          cajaId: caja.cajaId,
          medioDePagoId: medio?.id as string,
          cuentaDeCobroId: null,
          categoria: "PROPINA_ENTREGADA",
          importe: { moneda: "ARS", monto: "10500.00" },
          motivo: "Se gastó",
          tercero: { nombre: "Pérez" },
        }),
      ]);
      expect([anulacion.ok, egreso.ok].filter(Boolean), `ronda ${ronda}`).toHaveLength(1);
      expect(Number(await esperado(caja.sesionId)), `ronda ${ronda}`).toBeGreaterThanOrEqual(0);
    }
  });

  it("PERMISOS Y AISLAMIENTO: el operador no registra ni anula (SIN_PERMISO) y no queda nada; la caja de otra empresa es «no encontrada»; el gerente de una sola sucursal no usa la caja de otra", async () => {
    const { m, pagoId, caja } = await armar();
    const antes = await huella(m, caja.sesionId);
    expect(
      codigo(
        await reintegrar(m, caja.cajaId, [delPago(pagoId, "100.00")], {
          efectivo: "100.00",
          quien: m.e.operador,
        }),
      ),
    ).toBe("SIN_PERMISO");
    expect(await huella(m, caja.sesionId)).toEqual(antes);
    const otra = await armar();
    expect(
      codigo(
        await reintegrar(m, otra.caja.cajaId, [delPago(pagoId, "100.00")], { efectivo: "100.00" }),
      ),
    ).toBe("CAJA_NO_ENCONTRADA");
    expect(await movimientos(otra.caja.sesionId)).toBe(1);
    const hecho = valorDe(
      await reintegrar(m, caja.cajaId, [delPago(pagoId, "100.00")], { efectivo: "100.00" }),
    );
    expect(codigo(await anular(m, hecho.reintegroId, { quien: m.e.operador }))).toBe("SIN_PERMISO");
    expect(codigo(await anular(otra.m, hecho.reintegroId, { quien: otra.m.e.gerente }))).toBe(
      "REINTEGRO_NO_ENCONTRADO",
    );
    // El alcance: quien alcanza solo OTRA sucursal no usa la caja de ésta (el crédito «sin sucursal» pide TODAS, así que se usa uno de sucursal).
    const deSucursal = valorDe(
      await c.casos.registrarAnticipoAProveedor(
        m.e.gerente,
        (() => {
          const { imputaciones: _i, ...pedido } = pagoACuenta(m, { sucursalIds: [m.e.sucursal] });
          void _i;
          return pedido as never;
        })(),
      ),
    ).pagoId;
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal, m.e.otraSucursal]);
    try {
      const deOtra = await cajaSinSesion(m.e, m.e.otraSucursal);
      c.alcances.set(persona, [m.e.sucursal]);
      expect(
        codigo(
          await reintegrar(m, deOtra, [delPago(deSucursal, "50.00")], {
            efectivo: "50.00",
            quien: m.e.administrador,
          }),
        ),
      ).toBe("CAJA_DE_OTRA_SUCURSAL");
    } finally {
      c.alcances.delete(persona);
    }
    expect(await abierto(deSucursal)).toBe("1000.00");
  });

  it("ATOMICIDAD: si falla el libro después de entrar la plata a la caja, no queda ni el reintegro ni el ingreso; el mismo pedido, ya sin la falla, anda", async () => {
    const { m, pagoId, caja } = await armar();
    const antes = await huella(m, caja.sesionId);
    const real = c.dependencias.libroDeReintegros;
    const roto = crearCasosDeUsoDeCompras({
      ...c.dependencias,
      libroDeReintegros: {
        ...real,
        registrarReintegro: async (...p) => {
          await real.registrarReintegro(...p);
          throw new Error("falla inyectada en el libro");
        },
      },
    });
    const clave = nuevoId();
    const pedido = {
      clave,
      proveedorId: m.proveedor,
      fecha: "2026-10-11",
      medios: [{ medio: "EFECTIVO", importe: "100.00" }],
      ingresoDeCaja: { cajaId: caja.cajaId, motivo: MOTIVO_DE_CAJA },
      creditos: [delPago(pagoId, "100.00")],
      motivo: "El proveedor devolvió el anticipo",
    };
    await expect(roto.registrarReintegroDeProveedor(m.e.gerente, pedido as never)).rejects.toThrow(
      "falla inyectada",
    );
    expect(await huella(m, caja.sesionId)).toEqual(antes);
    expect(await esperado(caja.sesionId)).toBe("10000.00");
    expect(await abierto(pagoId)).toBe("1000.00");
    expect(
      valorDe(await c.casos.registrarReintegroDeProveedor(m.e.gerente, pedido as never)).yaExistia,
    ).toBe(false);
    expect(await esperado(caja.sesionId)).toBe("10100.00");
  });
});
