import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import {
  armarCaja,
  crearEntornoDeCaja,
  sumarPersona,
  type TxDeCajaDePrueba,
} from "./caja-configuracion-apoyo";
import { crearMundoDeCobro, type MundoDeCobro } from "./caja-cobrar-apoyo";
import { claveNueva, conAhora, instanteLocal, pesos } from "./caja-operacion-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";

/**
 * El ingreso de dinero a la caja sin ticket (PR-E1) con una base real: `registrarIngresoDeDinero` y `anularIngresoDeDinero`. Cubre: el feliz (uno y dos medios), la idempotencia (la misma
 * clave, otro contenido, tras el cierre), la concurrencia (la misma clave a la vez, ingreso contra inicio del cierre, dos anulaciones, anular contra un egreso que agota el efectivo), el
 * control de «sin identificar», la atomicidad con falla inyectada, el aislamiento por empresa, los permisos (el operador anula solo lo suyo) y la anulación (todo o nada, el piso de cero,
 * la sesión en cierre, la anulación genérica que sigue rechazando cobros).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

type Fila = Record<string, unknown>;

describe.skipIf(base === null)("caja: ingreso de dinero sin ticket", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeCaja>;
  let dueno: pg.Client;
  let caja: ReturnType<typeof armarCaja>;
  let falla: "NINGUNA" | "EN_EL_2DO_COBRO" | "EN_LA_AUDITORIA" = "NINGUNA";

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    const conFallas = (tx: TxDeCajaDePrueba): TxDeCajaDePrueba => {
      let cobros = 0;
      return {
        ...tx,
        cobros: {
          ...tx.cobros,
          insertar: async (...a: Parameters<typeof tx.cobros.insertar>) => {
            cobros += 1;
            if (falla === "EN_EL_2DO_COBRO" && cobros === 2) {
              throw new Error("falla inyectada al insertar el segundo cobro");
            }
            return tx.cobros.insertar(...a);
          },
        },
        auditoria: {
          registrar: async (registro) => {
            if (falla === "EN_LA_AUDITORIA" && registro.accion === "INGRESO_DE_DINERO_REGISTRADO") {
              throw new Error("falla inyectada en la auditoría del ingreso");
            }
            await tx.auditoria.registrar(registro);
          },
        },
      };
    };
    entorno = crearEntornoDeCaja(propia.base, 8, conFallas);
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

  const casos = () => caja.casos;
  const filas = async <T extends Fila = Fila>(texto: string, parametros: unknown[] = []) =>
    (await dueno.query<T>(texto, parametros)).rows;
  const contar = async (texto: string, parametros: unknown[] = []) =>
    Number((await filas<{ n: string }>(texto, parametros))[0]?.n);
  const mundo = () => crearMundoDeCobro(entornoBase, dueno, caja, { rol: "GERENTE" });
  const en = (minutos = 0) => new Date(instanteLocal(1, "10:00").getTime() + minutos * 60_000);
  const ctxEn = (m: MundoDeCobro, minutos = 5) => conAhora(m.ctx(), en(minutos));
  const abrir = async (m: MundoDeCobro, fondo = "1000.00"): Promise<string> => {
    const r = await casos().abrirSesion(ctxEn(m, 0), {
      claveDeIdempotencia: claveNueva(),
      sucursalId: m.sucursal,
      cajaId: m.cajaId,
      fondoInicial: pesos(fondo),
    });
    if (!r.ok) throw new Error(`no se pudo abrir la sesión: ${JSON.stringify(r.error)}`);
    return r.valor.sesionId;
  };
  const auditorias = (m: MundoDeCobro, accion: string) =>
    contar("select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = $2", [
      m.empresa,
      accion,
    ]);
  const actos = (m: MundoDeCobro) =>
    filas(
      "select id, sentido, importe::text as importe, tercero_nombre, sesion_id from movimiento_de_dinero where empresa_id = $1 order by registrado_en, id",
      [m.empresa],
    );
  const cobros = (m: MundoDeCobro) =>
    filas(
      `select c.origen_tipo, c.origen_orden, mc.id as movimiento_id, mc.importe::text as importe, mc.medio_de_pago_id
         from cobro c join movimiento_caja mc on mc.id = c.movimiento_id and mc.empresa_id = c.empresa_id
        where c.empresa_id = $1 order by c.origen_orden`,
      [m.empresa],
    );
  const anulaciones = (m: MundoDeCobro) =>
    contar(
      "select count(*) as n from movimiento_caja where empresa_id = $1 and clase = 'ANULACION'",
      [m.empresa],
    );
  const foto = async (m: MundoDeCobro) =>
    JSON.stringify({
      movimientos: await filas("select * from movimiento_caja where empresa_id = $1 order by id", [
        m.empresa,
      ]),
      actos: await filas("select * from movimiento_de_dinero where empresa_id = $1 order by id", [
        m.empresa,
      ]),
      auditoria: await contar("select count(*) as n from auditoria_empresa where empresa_id = $1", [
        m.empresa,
      ]),
    });
  const ingresar = (
    m: MundoDeCobro,
    resto: Partial<Parameters<ReturnType<typeof casos>["registrarIngresoDeDinero"]>[1]> = {},
    ctx = ctxEn(m),
  ) =>
    casos().registrarIngresoDeDinero(ctx, {
      claveDeIdempotencia: claveNueva(),
      cajaId: m.cajaId,
      concepto: "Seña",
      tercero: { nombre: "Pérez" },
      cobros: [
        { medioDePagoId: m.medios.EFECTIVO, cuentaDeCobroId: null, importe: pesos("500.00") },
      ],
      ...resto,
    });
  const dosMedios = (m: MundoDeCobro) => [
    { medioDePagoId: m.medios.EFECTIVO, cuentaDeCobroId: null, importe: pesos("500.00") },
    {
      medioDePagoId: m.medios.TRANSFERENCIA,
      cuentaDeCobroId: m.cuentas.banco,
      importe: pesos("700.00"),
    },
  ];
  /** Sin efectivo: lo anula quien lo cargó (DEC-CAJ-143 pide el permiso de devolver solo para el efectivo). */
  const porTransferencia = (m: MundoDeCobro) => ({
    cobros: [
      {
        medioDePagoId: m.medios.TRANSFERENCIA,
        cuentaDeCobroId: m.cuentas.banco,
        importe: pesos("500.00"),
      },
    ],
  });
  const exito = async <T>(
    promesa: Promise<{ ok: boolean; valor?: T; error?: unknown }>,
  ): Promise<T> => {
    const r = await promesa;
    if (!r.ok) throw new Error(`se esperaba éxito: ${JSON.stringify(r.error)}`);
    return r.valor as T;
  };
  const anular = (
    m: MundoDeCobro,
    movimientoDeDineroId: string,
    resto: Partial<Parameters<ReturnType<typeof casos>["anularIngresoDeDinero"]>[1]> = {},
    ctx = ctxEn(m, 10),
  ) =>
    casos().anularIngresoDeDinero(ctx, {
      claveDeIdempotencia: claveNueva(),
      movimientoDeDineroId,
      motivo: "Se cargó por error",
      ...resto,
    });

  it("FELIZ: un ingreso en dos medios deja un acto ENTRADA por el total, un cobro por medio (orden 1 y 2) y una auditoría sin el nombre", async () => {
    const m = await mundo();
    const sesion = await abrir(m);
    const r = await exito<{
      movimientoDeDineroId: string;
      yaExistia: boolean;
      sinIdentificar: boolean;
    }>(ingresar(m, { cobros: dosMedios(m) }));
    expect(r.yaExistia).toBe(false);
    expect(r.sinIdentificar).toBe(false);
    const a = await actos(m);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ sentido: "ENTRADA", importe: "1200.00", sesion_id: sesion });
    const c = await cobros(m);
    expect(c.map((x) => [x.origen_tipo, x.origen_orden, x.importe])).toEqual([
      ["caja.movimiento_de_dinero", 1, "500.00"],
      ["caja.movimiento_de_dinero", 2, "700.00"],
    ]);
    expect(await auditorias(m, "INGRESO_DE_DINERO_REGISTRADO")).toBe(1);
    const detalle = JSON.stringify(
      await filas(
        "select * from auditoria_empresa where empresa_id = $1 and accion = 'INGRESO_DE_DINERO_REGISTRADO'",
        [m.empresa],
      ),
    );
    expect(detalle).not.toContain("Pérez");
  });

  it("IDEMPOTENCIA: repetir el pedido (misma clave y mismo contenido) devuelve yaExistia: un solo acto y sus cobros, una sola constancia; con otro contenido da CLAVE_REUTILIZADA, también tras iniciar el cierre", async () => {
    const m = await mundo();
    const sesion = await abrir(m);
    const clave = claveNueva();
    const primero = await exito<{ movimientoDeDineroId: string }>(
      ingresar(m, { claveDeIdempotencia: clave, cobros: dosMedios(m) }),
    );
    const antes = await foto(m);
    const otra = await exito<{ movimientoDeDineroId: string; yaExistia: boolean }>(
      ingresar(m, { claveDeIdempotencia: clave, cobros: dosMedios(m) }),
    );
    expect(otra.yaExistia).toBe(true);
    expect(otra.movimientoDeDineroId).toBe(primero.movimientoDeDineroId);
    expect(await foto(m)).toBe(antes);
    expect(
      await ingresar(m, {
        claveDeIdempotencia: clave,
        cobros: [
          { medioDePagoId: m.medios.EFECTIVO, cuentaDeCobroId: null, importe: pesos("1.00") },
        ],
      }),
    ).toEqual({ ok: false, error: "CLAVE_REUTILIZADA" });
    expect((await casos().iniciarCierre(ctxEn(m, 20), { sesionId: sesion })).ok).toBe(true);
    const repetido = await exito<{ yaExistia: boolean }>(
      ingresar(m, { claveDeIdempotencia: clave, cobros: dosMedios(m) }, ctxEn(m, 21)),
    );
    expect(repetido.yaExistia).toBe(true);
    expect(await actos(m)).toHaveLength(1);
    expect(await cobros(m)).toHaveLength(2);
    expect(await auditorias(m, "INGRESO_DE_DINERO_REGISTRADO")).toBe(1);
  });

  it("CONCURRENCIA: la misma clave a la vez deja UN acto y sus cobros; ninguna de las dos falla", async () => {
    const m = await mundo();
    await abrir(m);
    const clave = claveNueva();
    const pedir = () => ingresar(m, { claveDeIdempotencia: clave, cobros: dosMedios(m) });
    const [x, y] = await Promise.all([pedir(), pedir()]);
    expect(x.ok, JSON.stringify(x)).toBe(true);
    expect(y.ok, JSON.stringify(y)).toBe(true);
    expect(await actos(m)).toHaveLength(1);
    expect(await cobros(m)).toHaveLength(2);
    expect(await auditorias(m, "INGRESO_DE_DINERO_REGISTRADO")).toBe(1);
  });

  it("CONCURRENCIA: ingresar contra iniciar el cierre, en los dos órdenes: el ingreso entra entero o se rechaza entero", async () => {
    for (const ingresaPrimero of [true, false]) {
      const m = await mundo();
      const sesion = await abrir(m);
      const i = () => ingresar(m, { cobros: dosMedios(m) });
      const cierre = () => casos().iniciarCierre(ctxEn(m, 20), { sesionId: sesion });
      let pi: ReturnType<typeof i>;
      let pc: ReturnType<typeof cierre>;
      if (ingresaPrimero) {
        pi = i();
        pc = cierre();
      } else {
        pc = cierre();
        pi = i();
      }
      const [ri, rc] = await Promise.all([pi, pc]);
      expect(rc.ok, JSON.stringify(rc)).toBe(true);
      expect((await actos(m)).length).toBe(ri.ok ? 1 : 0);
      expect((await cobros(m)).length).toBe(ri.ok ? 2 : 0);
      if (!ri.ok)
        expect(JSON.stringify(ri.error)).toMatch(
          /CAJA_EN_CIERRE|SIN_SESION_ABIERTA|SESION_EN_CIERRE/,
        );
    }
  });

  it("CONTROL: sin decir quién pagó pide confirmación y no escribe; confirmado entra, queda marcado y con la excepción auditada; con nombre no se evalúa", async () => {
    const m = await mundo();
    await abrir(m);
    const antes = await foto(m);
    const clave = claveNueva();
    expect(await ingresar(m, { claveDeIdempotencia: clave, tercero: null })).toEqual({
      ok: false,
      error: { codigo: "CONTROL_REQUIERE_CONFIRMACION", control: "caja.ingreso_sin_identificar" },
    });
    expect(await foto(m)).toBe(antes);
    const confirmado = await exito<{ sinIdentificar: boolean; yaExistia: boolean }>(
      ingresar(m, {
        claveDeIdempotencia: clave,
        tercero: null,
        confirmaciones: ["caja.ingreso_sin_identificar"],
      }),
    );
    expect(confirmado).toMatchObject({ sinIdentificar: true, yaExistia: false });
    expect(await auditorias(m, "CONTROL_EXCEPCION")).toBe(1);
    expect((await ingresar(m, { tercero: { nombre: "Gómez" } })).ok).toBe(true);
    expect(await auditorias(m, "CONTROL_EXCEPCION")).toBe(1);
  });

  it("VALIDACIÓN: sin cobros, con más de 50, con importe cero o negativo, con un nombre vacío o una clave inválida no escribe nada", async () => {
    const m = await mundo();
    await abrir(m);
    const antes = await foto(m);
    const uno = { medioDePagoId: m.medios.EFECTIVO, cuentaDeCobroId: null, importe: pesos("1.00") };
    const invalidos = [
      { cobros: [] },
      { cobros: Array.from({ length: 51 }, () => uno) },
      { cobros: [{ ...uno, importe: pesos("0.00") }] },
      { cobros: [{ ...uno, importe: pesos("-5.00") }] },
      { tercero: { nombre: "   " } },
      { claveDeIdempotencia: "x" },
    ];
    for (const resto of invalidos) {
      const r = await ingresar(m, resto);
      expect(r.ok, JSON.stringify(resto).slice(0, 80)).toBe(false);
    }
    expect(await foto(m)).toBe(antes);
  });

  it("ATOMICIDAD: una falla en el segundo cobro o en la auditoría no deja acto, cobros ni auditoría", async () => {
    const m = await mundo();
    await abrir(m);
    const antes = await foto(m);
    for (const modo of ["EN_EL_2DO_COBRO", "EN_LA_AUDITORIA"] as const) {
      falla = modo;
      try {
        await expect(ingresar(m, { cobros: dosMedios(m) })).rejects.toThrow(/falla inyectada/);
      } finally {
        falla = "NINGUNA";
      }
      expect(await foto(m)).toBe(antes);
    }
    expect((await ingresar(m, { cobros: dosMedios(m) })).ok).toBe(true);
  });

  it("AISLAMIENTO Y PERMISOS: la caja de otra empresa no existe; sin persona o sin alcance no escribe; el operador con alcance ingresa", async () => {
    const m = await mundo();
    const ajena = await mundo();
    await abrir(m);
    await abrir(ajena);
    const antes = await foto(m);
    const antesAjena = await foto(ajena);
    expect(await ingresar(m, { cajaId: ajena.cajaId })).toEqual({
      ok: false,
      error: "CAJA_NO_ENCONTRADA",
    });
    expect((await ingresar(m, {}, { ...ctxEn(m), personaId: null })).ok).toBe(false);
    const sinAlcance = await sumarPersona(dueno, m, "OPERADOR", false);
    expect((await ingresar(m, {}, conAhora(sinAlcance(), en(5)))).ok).toBe(false);
    expect(await foto(m)).toBe(antes);
    expect(await foto(ajena)).toBe(antesAjena);
    const operador = await sumarPersona(dueno, m, "OPERADOR", true);
    expect((await ingresar(m, {}, conAhora(operador(), en(5)))).ok).toBe(true);
  });

  it("ANULAR: anula todos los cobros con un espejo cada uno y deja el acto; anular el mismo ingreso dos veces con la misma clave: la segunda devuelve yaExistia y no escribe ni audita", async () => {
    const m = await mundo();
    await abrir(m);
    const r = await exito<{ movimientoDeDineroId: string }>(ingresar(m, { cobros: dosMedios(m) }));
    const clave = claveNueva();
    const a = await exito<{ anulaciones: readonly string[]; yaExistia: boolean }>(
      anular(m, r.movimientoDeDineroId, { claveDeIdempotencia: clave }),
    );
    expect(a.yaExistia).toBe(false);
    expect(a.anulaciones).toHaveLength(2);
    expect(await anulaciones(m)).toBe(2);
    expect(await actos(m)).toHaveLength(1);
    expect(await auditorias(m, "INGRESO_DE_DINERO_ANULADO")).toBe(1);
    const antes = await foto(m);
    const otra = await exito<{ anulaciones: readonly string[]; yaExistia: boolean }>(
      anular(m, r.movimientoDeDineroId, { claveDeIdempotencia: clave }),
    );
    expect(otra.yaExistia).toBe(true);
    expect(otra.anulaciones).toEqual(a.anulaciones);
    expect(await foto(m)).toBe(antes);
    // Con otra clave: ya está anulado. Con la misma clave y otro motivo: la clave no se reutiliza.
    expect(await anular(m, r.movimientoDeDineroId)).toEqual({
      ok: false,
      error: "INGRESO_YA_ANULADO",
    });
    expect(
      await anular(m, r.movimientoDeDineroId, {
        claveDeIdempotencia: clave,
        motivo: "Otro motivo",
      }),
    ).toEqual({ ok: false, error: "CLAVE_REUTILIZADA" });
    expect(await foto(m)).toBe(antes);
    // La repetición se reconoce ANTES de mirar permisos (DEC-CAJ-143): un operador, que no puede devolver, recibe lo ya hecho y no escribe.
    const operador = await sumarPersona(dueno, m, "OPERADOR", true);
    const repetida = await exito<{ yaExistia: boolean }>(
      anular(
        m,
        r.movimientoDeDineroId,
        { claveDeIdempotencia: clave },
        conAhora(operador(), en(10)),
      ),
    );
    expect(repetida.yaExistia).toBe(true);
    expect(await foto(m)).toBe(antes);
  });

  it("ANULAR: dos anulaciones a la vez dejan UNA (la otra recibe lo hecho o INGRESO_YA_ANULADO)", async () => {
    const m = await mundo();
    await abrir(m);
    const r = await exito<{ movimientoDeDineroId: string }>(ingresar(m, { cobros: dosMedios(m) }));
    const [x, y] = await Promise.all([
      anular(m, r.movimientoDeDineroId),
      anular(m, r.movimientoDeDineroId),
    ]);
    expect([x.ok, y.ok].filter(Boolean)).toHaveLength(1);
    const perdedora = x.ok ? y : x;
    expect(perdedora).toEqual({ ok: false, error: "INGRESO_YA_ANULADO" });
    expect(await anulaciones(m)).toBe(2);
    expect(await auditorias(m, "INGRESO_DE_DINERO_ANULADO")).toBe(1);
  });

  it("ANULAR: con efectivo, el piso de cero impide anular si ya salió esa plata, sin dejar nada a medias; con el mismo ingreso sin efectivo gastado sí", async () => {
    const m = await mundo();
    await abrir(m, "100.00");
    const r = await exito<{ movimientoDeDineroId: string }>(ingresar(m, { cobros: dosMedios(m) }));
    // Sale casi todo el efectivo (100 de fondo + 500 del ingreso): queda 1.
    const salida = await casos().registrarSalidaDeDinero(ctxEn(m, 6), {
      claveDeIdempotencia: claveNueva(),
      cajaId: m.cajaId,
      medioDePagoId: m.medios.EFECTIVO,
      cuentaDeCobroId: null,
      categoria: "RETIRO_DEL_DUENO",
      importe: pesos("599.00"),
      motivo: "Retiro",
      tercero: { nombre: "Dueño" },
    });
    expect(salida.ok, JSON.stringify(salida)).toBe(true);
    const antes = await foto(m);
    expect(await anular(m, r.movimientoDeDineroId)).toEqual({
      ok: false,
      error: "CAJA_SIN_EFECTIVO_SUFICIENTE",
    });
    // Nada a medias: ni el espejo de la transferencia (que sí se podía anular) quedó escrito.
    expect(await foto(m)).toBe(antes);
    expect(await anulaciones(m)).toBe(0);
  });

  it("ANULAR: con la sesión en cierre no se anula, y la anulación genérica de un movimiento sigue rechazando el cobro de un ingreso", async () => {
    const m = await mundo();
    const sesion = await abrir(m);
    const r = await exito<{ movimientoDeDineroId: string }>(ingresar(m));
    const [cobro] = await cobros(m);
    const generica = await casos().anularMovimientoDeCaja(ctxEn(m, 8), {
      claveDeIdempotencia: claveNueva(),
      movimientoId: cobro?.movimiento_id as string,
      motivo: "Intento genérico",
    });
    expect(generica).toMatchObject({
      ok: false,
      error: { codigo: "MOVIMIENTO_CON_ORIGEN", origenTipo: "caja.movimiento_de_dinero" },
    });
    expect(await anulaciones(m)).toBe(0);
    expect((await casos().iniciarCierre(ctxEn(m, 20), { sesionId: sesion })).ok).toBe(true);
    expect(await anular(m, r.movimientoDeDineroId)).toEqual({
      ok: false,
      error: "SESION_EN_CIERRE",
    });
    expect(await anulaciones(m)).toBe(0);
  });

  it("ANULAR · PERMISOS: el operador anula solo lo que ingresó él; el gerente, cualquiera; un id que no es de un ingreso o de otra empresa da INGRESO_NO_ENCONTRADO", async () => {
    const m = await mundo();
    const ajena = await mundo();
    await abrir(m);
    await abrir(ajena);
    const operadorA = await sumarPersona(dueno, m, "OPERADOR", true);
    const operadorB = await sumarPersona(dueno, m, "OPERADOR", true);
    const deA = await exito<{ movimientoDeDineroId: string }>(
      ingresar(m, porTransferencia(m), conAhora(operadorA(), en(5))),
    );
    const deB = await exito<{ movimientoDeDineroId: string }>(
      ingresar(m, porTransferencia(m), conAhora(operadorA(), en(5))),
    );
    const antes = await foto(m);
    const otro = await anular(m, deA.movimientoDeDineroId, {}, conAhora(operadorB(), en(10)));
    expect(otro.ok).toBe(false);
    expect(JSON.stringify(otro)).toContain("MOVIMIENTO_DE_OTRA_PERSONA");
    expect(await foto(m)).toBe(antes);
    expect((await anular(m, deA.movimientoDeDineroId, {}, conAhora(operadorA(), en(10)))).ok).toBe(
      true,
    );
    expect((await anular(m, deB.movimientoDeDineroId)).ok).toBe(true);
    const ajeno = await exito<{ movimientoDeDineroId: string }>(ingresar(ajena));
    expect(await anular(m, ajeno.movimientoDeDineroId)).toEqual({
      ok: false,
      error: "INGRESO_NO_ENCONTRADO",
    });
    expect(await anular(m, "99999999-9999-4999-8999-999999999999")).toEqual({
      ok: false,
      error: "INGRESO_NO_ENCONTRADO",
    });
  });

  it("DEC-CAJ-160: el operador anula SOLO lo suyo en efectivo y en el día, aunque no pueda devolver; lo de otro o lo de ayer pide el permiso de devolver y no escribe (DEC-CAJ-143)", async () => {
    const m = await mundo();
    await abrir(m);
    const uno = await sumarPersona(dueno, m, "OPERADOR", true);
    const otro = await sumarPersona(dueno, m, "OPERADOR", true);
    const como = (quien: typeof uno, minutos: number) => conAhora(quien(), en(minutos));
    const propio = await exito<{ movimientoDeDineroId: string }>(ingresar(m, {}, como(uno, 5)));
    const mixto = await exito<{ movimientoDeDineroId: string }>(
      ingresar(m, { cobros: dosMedios(m) }, como(uno, 5)),
    );
    const antes = await foto(m);
    expect(await anular(m, propio.movimientoDeDineroId, {}, como(otro, 10))).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    // La misma sesión sigue abierta al día siguiente: lo de ayer ya no es «del día».
    const manana = conAhora(uno(), en(10 + 24 * 60));
    expect(await anular(m, propio.movimientoDeDineroId, {}, manana)).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(await foto(m)).toBe(antes);
    // Lo propio de hoy sí; repetido con la misma clave devuelve lo hecho.
    const pedido = { claveDeIdempotencia: claveNueva() };
    expect((await anular(m, propio.movimientoDeDineroId, pedido, como(uno, 11))).ok).toBe(true);
    expect(await anular(m, propio.movimientoDeDineroId, pedido, como(uno, 12))).toMatchObject({
      ok: true,
      valor: { yaExistia: true },
    });
    // El que puede devolver anula el de otra persona, también al día siguiente.
    expect(
      (await anular(m, mixto.movimientoDeDineroId, {}, conAhora(m.ctx(), en(24 * 60)))).ok,
    ).toBe(true);
  });

  it("DEC-CAJ-143: el permiso es delegable: un rol propio con anular y devolver anula el ingreso en efectivo de ayer; sin devolver, no (DEC-CAJ-160: el propio de hoy no lo pide)", async () => {
    const m = await mundo();
    await abrir(m);
    const empleado = (acciones: readonly string[]) =>
      personaConRolPropio(dueno, {
        empresa: m.empresa,
        sucursal: m.sucursal,
        acciones: [
          "cajas.ver",
          "ingresos_de_dinero.registrar",
          "movimientos_caja.anular",
          ...acciones,
        ],
        ahora: en(5),
      });
    const sin = await empleado([]);
    const con = await empleado(["devoluciones.registrar"]);
    const deSin = await exito<{ movimientoDeDineroId: string }>(ingresar(m, {}, sin));
    const deCon = await exito<{ movimientoDeDineroId: string }>(ingresar(m, {}, con));
    const antes = await foto(m);
    const alDiaSiguiente = (quien: typeof sin) => conAhora(quien, en(24 * 60));
    expect(await anular(m, deSin.movimientoDeDineroId, {}, alDiaSiguiente(sin))).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(await foto(m)).toBe(antes);
    expect((await anular(m, deCon.movimientoDeDineroId, {}, alDiaSiguiente(con))).ok).toBe(true);
  });

  it("CONCURRENCIA (DEC-CAJ-143): anular y devolver el mismo ingreso a la vez, en los dos órdenes: entra una sola", async () => {
    for (const invertido of [false, true]) {
      const m = await mundo();
      await abrir(m);
      const ingreso = await exito<{ movimientoDeDineroId: string }>(ingresar(m));
      const a = () => anular(m, ingreso.movimientoDeDineroId);
      const d = () =>
        casos().devolverIngresoDeDinero(ctxEn(m, 10), {
          claveDeIdempotencia: claveNueva(),
          cajaId: m.cajaId,
          ingresoId: ingreso.movimientoDeDineroId,
          medioDePagoId: m.medios.EFECTIVO,
          cuentaDeCobroId: null,
          importe: pesos("100.00"),
          motivo: "Se cancela",
        });
      const r = await Promise.all(invertido ? [d(), a()] : [a(), d()]);
      expect(r.filter((x) => x.ok)).toHaveLength(1);
    }
  });
});
