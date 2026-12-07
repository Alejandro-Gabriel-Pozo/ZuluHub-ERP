import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import {
  REGLAS_DE_CAJA,
  armarCaja,
  crearEntornoDeCaja,
  sumarPersona,
  type TxDeCajaDePrueba,
} from "./caja-configuracion-apoyo";
import { crearMundoDeCobro, type MundoDeCobro } from "./caja-cobrar-apoyo";
import {
  armarCierreConCaja,
  cerrarElDia,
  empezarElCierre,
  jornadaConCobros,
  ticketsFalsos,
  type JornadaLista,
  type OpcionesDeJornada,
} from "./caja-cierre-del-dia-apoyo";
import { claveNueva, conAhora, fechaLocal, instanteLocal, pesos } from "./caja-operacion-apoyo";

/**
 * PR-CAJ-8a (DEC-CAJ-115 y DEC-CAJ-116): la «diferencia de jornada cerrada» con una base real. Cubre: que entra sin mover el efectivo de ninguna sesión (−500 con 100 en la caja de hoy), que
 * la jornada original queda intacta, la idempotencia (también después del cierre de hoy) y dos pedidos iguales a la vez, las validaciones, los permisos, el aislamiento entre empresas, la
 * atomicidad, la jornada en la que entra (hoy, o la siguiente si hoy ya cerró; también si la sucursal no opera al día siguiente) y el control del cierre «Diferencias de jornadas cerradas»,
 * que solo informa y aparece en UN solo cierre. La base (la migración) tiene su prueba aparte: `diferencia-de-jornada-cerrada-migracion`.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const CLAVE_DEL_CONTROL = "caja.diferencias_de_jornadas_cerradas";

describe.skipIf(base === null)("cierre del día: la diferencia de jornada cerrada", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeCaja>;
  let dueno: pg.Client;
  let caja: ReturnType<typeof armarCaja>;
  let cierre: ReturnType<typeof armarCierreConCaja>;
  let fallaEnLaAuditoria = false;
  const tickets = ticketsFalsos();

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeCaja(propia.base, 12, (tx): TxDeCajaDePrueba => ({
      ...tx,
      auditoria: {
        registrar: async (registro) => {
          if (fallaEnLaAuditoria && registro.accion === "DIFERENCIA_DE_JORNADA_REGISTRADA") {
            throw new Error("falla inyectada en la auditoría");
          }
          await tx.auditoria.registrar(registro);
        },
      },
    }));
    caja = armarCaja(entorno, REGLAS_DE_CAJA, tickets);
    cierre = armarCierreConCaja(entorno, tickets);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const filas = async <T extends Record<string, unknown>>(
    texto: string,
    parametros: unknown[] = [],
  ) => (await dueno.query<T>(texto, parametros)).rows;
  const contar = async (texto: string, parametros: unknown[] = []) =>
    Number((await filas<{ n: string }>(texto, parametros))[0]?.n);
  const mundo = () =>
    crearMundoDeCobro(entornoBase, dueno, caja, { rol: "GERENTE", plan: ["caja", "cierre"] });
  const listo = (m: MundoDeCobro, opciones: OpcionesDeJornada = {}) =>
    jornadaConCobros(entorno, caja, m, [{ medio: "EFECTIVO", importe: "10.00" }], {
      tickets,
      ...opciones,
    });
  const diferencias = (m: MundoDeCobro) =>
    filas<{
      id: string;
      fecha_de_registro: string;
      jornada_corregida: string;
      importe: string;
      motivo: string;
    }>(
      `select id, fecha_de_registro::text, jornada_corregida::text, importe::text, motivo
         from diferencia_de_jornada_cerrada where empresa_id = $1 order by registrado_en, id`,
      [m.empresa],
    );
  const auditorias = (m: MundoDeCobro) =>
    contar(
      "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'DIFERENCIA_DE_JORNADA_REGISTRADA'",
      [m.empresa],
    );
  const efectivoDe = (m: MundoDeCobro) => m.medios.EFECTIVO;
  /** Lo que importa del dinero de las sesiones: nada de esto cambia al registrar una diferencia. */
  const dineroDeCaja = async (m: MundoDeCobro) =>
    JSON.stringify({
      movimientos: await filas("select * from movimiento_caja where empresa_id = $1 order by id", [
        m.empresa,
      ]),
      sesiones: await filas("select * from sesion_caja where empresa_id = $1 order by id", [
        m.empresa,
      ]),
      arqueo: await filas(
        "select * from arqueo_caja where empresa_id = $1 order by sesion_id, medio_de_pago_id",
        [m.empresa],
      ),
      jornadas: await filas(
        "select * from jornada_de_sucursal where empresa_id = $1 order by fecha_negocio",
        [m.empresa],
      ),
      cierres: await filas(
        "select * from cierre_de_caja_de_jornada where empresa_id = $1 order by fecha_negocio",
        [m.empresa],
      ),
    });
  const esperadoEnEfectivo = async (m: MundoDeCobro, sesionId: string) =>
    (
      await filas<{ t: string }>(
        "select coalesce(sum(importe), 0)::text as t from movimiento_caja where empresa_id = $1 and sesion_id = $2 and medio_de_pago_id = $3",
        [m.empresa, sesionId, efectivoDe(m)],
      )
    )[0]?.t;

  const registrar = async (
    m: MundoDeCobro,
    corregida: JornadaLista,
    desde: JornadaLista,
    resto: Partial<
      Parameters<ReturnType<typeof armarCaja>["casos"]["registrarDiferenciaDeJornadaCerrada"]>[1]
    > = {},
    minutos = 20,
    ctx = desde.ctx(minutos),
  ) =>
    caja.casos.registrarDiferenciaDeJornadaCerrada(ctx, {
      claveDeIdempotencia: claveNueva(),
      sesionCorregidaId: corregida.sesionId,
      jornadaCorregida: corregida.fecha,
      medioDePagoId: efectivoDe(m),
      cuentaDeCobroId: null,
      importe: pesos("-500.00"),
      motivo: "Faltante de la jornada cerrada",
      ...resto,
    });
  const cerrarLaJornadaEntera = async (j: JornadaLista) => {
    await empezarElCierre(cierre, j);
    const r = await cerrarElDia(cierre, j);
    if (!r.ok) throw new Error(`no se pudo cerrar el día: ${JSON.stringify(r.error)}`);
  };
  const cerrarLaCajaDeHoy = async (j: JornadaLista) => {
    const cerrada = await caja.casos.cerrarSesion(j.ctx(30), {
      sesionId: j.sesionId,
      conteo: { billetes: [{ denominacion: 100, cantidad: 1 }], monedas: pesos("0.00") },
      otros: [],
      conformeGeneral: false,
      observacion: null,
    });
    expect(cerrada.ok, JSON.stringify(cerrada)).toBe(true);
  };
  const controlDe = async (j: JornadaLista, minutos = 50) => {
    const r = await cierre.consultas.controlesDeLaJornada(j.ctx(minutos), j.entrada);
    if (!r.ok) throw new Error(`controles: ${JSON.stringify(r.error)}`);
    return r.valor.controles.find((c) => c.clave === CLAVE_DEL_CONTROL);
  };
  /** La jornada de ayer ya cerrada, y la de hoy con su sesión abierta con 100 de efectivo (fondo 90 + un cobro de 10). */
  const escenario = async () => {
    const m = await mundo();
    const ayer = await listo(m, { dias: 1 });
    await cerrarLaJornadaEntera(ayer);
    const hoy = await listo(m, { dias: 2, sinCerrar: true, fondo: "90.00" });
    return { m, ayer, hoy };
  };

  // =============================================================================================
  describe("lo que hace y lo que NO hace", () => {
    it("−$ 500 en efectivo con $ 100 en la caja de hoy ENTRA (no aplica el piso), el esperado de hoy sigue en 100 y no hay ningún movimiento de caja nuevo", async () => {
      const { m, ayer, hoy } = await escenario();
      expect(await esperadoEnEfectivo(m, hoy.sesionId)).toBe("100.00");
      const antes = await dineroDeCaja(m);
      const r = await registrar(m, ayer, hoy);
      expect(r).toMatchObject({ ok: true, valor: { yaExistia: false, fechaDeEntrada: hoy.fecha } });
      expect(await esperadoEnEfectivo(m, hoy.sesionId)).toBe("100.00");
      expect(await dineroDeCaja(m)).toBe(antes);
      expect(await diferencias(m)).toEqual([
        {
          id: r.ok ? r.valor.diferenciaId : "",
          fecha_de_registro: hoy.fecha,
          jornada_corregida: ayer.fecha,
          importe: "-500.00",
          motivo: "Faltante de la jornada cerrada",
        },
      ]);
      expect(await auditorias(m)).toBe(1);
      const [constancia] = await filas<{
        actor_persona_id: string;
        despues: Record<string, unknown>;
      }>(
        "select actor_persona_id, despues from auditoria_empresa where empresa_id = $1 and accion = 'DIFERENCIA_DE_JORNADA_REGISTRADA'",
        [m.empresa],
      );
      expect(constancia?.actor_persona_id).toBe(m.persona);
      expect(constancia?.despues).toEqual({
        sesionCorregidaId: ayer.sesionId,
        jornadaCorregida: ayer.fecha,
        medioDePagoId: m.medios.EFECTIVO,
        cuentaDeCobroId: null,
        importe: "-500.00",
        motivo: "Faltante de la jornada cerrada",
        fechaDeEntrada: hoy.fecha,
      });
      // Quién y cuándo quedan en la fila.
      const [fila] = await filas<{ registrado_por: string; registrado_en: Date }>(
        "select registrado_por, registrado_en from diferencia_de_jornada_cerrada where empresa_id = $1",
        [m.empresa],
      );
      expect(fila?.registrado_por).toBe(m.persona);
      expect(fila?.registrado_en).toEqual(hoy.ctx(20).ahora);
    });

    it("la jornada original queda intacta: su foto congelada, su conciliación, su arqueo y sus movimientos no cambian, y el informe de la jornada de hoy no suma la diferencia", async () => {
      const { m, ayer, hoy } = await escenario();
      const concil = async (j: JornadaLista, minutos: number) => {
        const r = await caja.consultas.conciliacionDeLaJornada(j.ctx(minutos), j.entrada);
        if (!r.ok) throw new Error(`conciliación: ${JSON.stringify(r.error)}`);
        return r.valor;
      };
      const antes = await dineroDeCaja(m);
      const conciliacionDeAyer = await concil(ayer, 50);
      const conciliacionDeHoy = await concil(hoy, 51);
      expect((await registrar(m, ayer, hoy)).ok).toBe(true);
      expect(await dineroDeCaja(m)).toBe(antes);
      // La conciliación de la jornada original es la misma; lo único que aparece es la sección «Corrección posterior».
      const despuesDeAyer = await concil(ayer, 52);
      expect(despuesDeAyer).toEqual({
        ...conciliacionDeAyer,
        correccionesPosteriores: despuesDeAyer.correccionesPosteriores,
      });
      expect(conciliacionDeAyer.correccionesPosteriores).toEqual([]);
      expect(despuesDeAyer.correccionesPosteriores).toHaveLength(1);
      // La de hoy (que no está cerrada) no se entera: la diferencia entró en ella, no la corrige.
      expect(await concil(hoy, 53)).toEqual(conciliacionDeHoy);
    });
  });

  // =============================================================================================
  describe("«Corrección posterior»: la lectura por jornada corregida (PR-CAJ-8b)", () => {
    const concil = async (j: JornadaLista, minutos = 80) => {
      const r = await caja.consultas.conciliacionDeLaJornada(j.ctx(minutos), j.entrada);
      if (!r.ok) throw new Error(`conciliación: ${JSON.stringify(r.error)}`);
      return r.valor;
    };

    it("el informe de la jornada cerrada trae sus correcciones por orden de registro, con importe exacto y con signo, la caja, el medio y quién y cuándo; no suma a nada", async () => {
      const { m, ayer, hoy } = await escenario();
      const antes = await concil(ayer);
      expect(antes.correccionesPosteriores).toEqual([]);
      const primera = await registrar(m, ayer, hoy, { importe: pesos("-2000.00") }, 20);
      const segunda = await registrar(
        m,
        ayer,
        hoy,
        { importe: pesos("350.50"), motivo: "Sobrante" },
        21,
      );
      expect(primera.ok && segunda.ok).toBe(true);
      const despues = await concil(ayer);
      expect(despues.correccionesPosteriores.map((c) => [c.importe.monto, c.motivo])).toEqual([
        ["-2000.00", "Faltante de la jornada cerrada"],
        ["350.50", "Sobrante"],
      ]);
      expect(despues.correccionesPosteriores[0]).toMatchObject({
        id: primera.ok ? primera.valor.diferenciaId : "",
        sesionCorregidaId: ayer.sesionId,
        cajaNombre: "Caja 1",
        medioTipo: "EFECTIVO",
        fechaDeRegistro: hoy.fecha,
        registradoPor: m.persona,
        registradoEn: hoy.ctx(20).ahora.toISOString(),
      });
      // Lo cerrado no cambia: ni líneas ni cobrado contra el ticket ni los ajustes viejos.
      expect({ ...despues, correccionesPosteriores: [] }).toEqual({
        ...antes,
        correccionesPosteriores: [],
      });
    });

    it("una corrección que entró en la jornada de MAÑANA se ve YA en el informe de la jornada original (DEC-CAJ-116), y no en el de la jornada donde entró", async () => {
      const { m, ayer, hoy } = await escenario();
      await cerrarLaCajaDeHoy(hoy);
      await cerrarLaJornadaEntera(hoy);
      const r = await registrar(m, ayer, hoy, {}, 300);
      expect(r).toMatchObject({
        ok: true,
        valor: { fechaDeEntrada: fechaLocal(instanteLocal(3, "10:00")) },
      });
      expect((await concil(ayer, 310)).correccionesPosteriores).toHaveLength(1);
      expect((await concil(hoy, 311)).correccionesPosteriores).toEqual([]);
    });

    it("la jornada que no está cerrada no trae correcciones, y la de otra empresa no ve las de esta", async () => {
      const a = await escenario();
      const b = await escenario();
      expect((await registrar(a.m, a.ayer, a.hoy)).ok).toBe(true);
      expect((await concil(a.hoy)).correccionesPosteriores).toEqual([]);
      expect((await concil(a.ayer)).correccionesPosteriores).toHaveLength(1);
      expect((await concil(b.ayer)).correccionesPosteriores).toEqual([]);
      // Con el contexto de la otra empresa, la sucursal y la jornada de esta no existen: nada se filtra (la lectura lleva la empresa en el filtro).
      const ajena = await caja.consultas.conciliacionDeLaJornada(b.ayer.ctx(90), {
        sucursalId: a.m.sucursal,
        fechaDeNegocio: a.ayer.fecha,
      });
      expect(ajena.ok ? ajena.valor.correccionesPosteriores : []).toEqual([]);
    });
  });

  // =============================================================================================
  describe("idempotencia", () => {
    it("repetir el pedido (misma clave y mismo contenido) devuelve yaExistia: una sola fila, una sola constancia", async () => {
      const { m, ayer, hoy } = await escenario();
      const clave = claveNueva();
      const primera = await registrar(m, ayer, hoy, { claveDeIdempotencia: clave });
      const antes = await dineroDeCaja(m);
      const segunda = await registrar(m, ayer, hoy, { claveDeIdempotencia: clave }, 30);
      expect(primera.ok && segunda.ok).toBe(true);
      expect(segunda).toEqual({
        ok: true,
        valor: {
          diferenciaId: primera.ok ? primera.valor.diferenciaId : "",
          fechaDeEntrada: null,
          yaExistia: true,
        },
      });
      expect(await diferencias(m)).toHaveLength(1);
      expect(await auditorias(m)).toBe(1);
      expect(await dineroDeCaja(m)).toBe(antes);
    });

    it("la misma clave con otro importe, otro motivo o otra jornada es CLAVE_REUTILIZADA y no escribe", async () => {
      const { m, ayer, hoy } = await escenario();
      const clave = claveNueva();
      expect((await registrar(m, ayer, hoy, { claveDeIdempotencia: clave })).ok).toBe(true);
      for (const otro of [
        { importe: pesos("-500.01") },
        { motivo: "Otro motivo" },
        { medioDePagoId: m.medios.TARJETA_DEBITO },
      ]) {
        expect(await registrar(m, ayer, hoy, { claveDeIdempotencia: clave, ...otro })).toEqual({
          ok: false,
          error: "CLAVE_REUTILIZADA",
        });
      }
      expect(await diferencias(m)).toHaveLength(1);
      expect(await auditorias(m)).toBe(1);
    });

    it("repetirla DESPUÉS de que hoy cerró devuelve yaExistia y no cambia la jornada en la que entró", async () => {
      const { m, ayer, hoy } = await escenario();
      const clave = claveNueva();
      expect((await registrar(m, ayer, hoy, { claveDeIdempotencia: clave })).ok).toBe(true);
      const cerrada = await caja.casos.cerrarSesion(hoy.ctx(30), {
        sesionId: hoy.sesionId,
        conteo: { billetes: [{ denominacion: 100, cantidad: 1 }], monedas: pesos("0.00") },
        otros: [],
        conformeGeneral: false,
        observacion: null,
      });
      expect(cerrada.ok).toBe(true);
      await cerrarLaJornadaEntera(hoy);
      const otra = await registrar(m, ayer, hoy, { claveDeIdempotencia: clave }, 300);
      expect(otra).toMatchObject({ ok: true, valor: { yaExistia: true } });
      expect(await diferencias(m)).toMatchObject([{ fecha_de_registro: hoy.fecha }]);
      expect(await auditorias(m)).toBe(1);
    });

    it("dos pedidos iguales A LA VEZ: uno escribe y el otro ve yaExistia (una sola fila, una sola constancia), sin cerradura de ninguna sesión", async () => {
      const { m, ayer, hoy } = await escenario();
      for (let ronda = 0; ronda < 5; ronda++) {
        const clave = claveNueva();
        const resultados = await Promise.all([
          registrar(m, ayer, hoy, { claveDeIdempotencia: clave }, 20 + ronda),
          registrar(m, ayer, hoy, { claveDeIdempotencia: clave }, 20 + ronda),
        ]);
        expect(
          resultados.every((r) => r.ok),
          JSON.stringify(resultados),
        ).toBe(true);
        expect(
          resultados.filter((r) => r.ok && r.valor.yaExistia).length,
          JSON.stringify(resultados),
        ).toBe(1);
      }
      expect(await diferencias(m)).toHaveLength(5);
      expect(await auditorias(m)).toBe(5);
    });
  });

  // =============================================================================================
  describe("validaciones", () => {
    it("jornada inexistente, que no es una fecha, no cerrada, no anterior o de otra sesión: rechazo nombrado y nada escrito", async () => {
      const { m, ayer, hoy } = await escenario();
      const antes = await dineroDeCaja(m);
      const casos: [Partial<Parameters<typeof registrar>[3]>, string][] = [
        [{ jornadaCorregida: "2020-01-01" }, "JORNADA_A_CORREGIR_NO_ENCONTRADA"],
        [{ jornadaCorregida: "2026-02-30" }, "JORNADA_A_CORREGIR_NO_ENCONTRADA"],
        [{ jornadaCorregida: "no es una fecha" }, "JORNADA_A_CORREGIR_NO_ENCONTRADA"],
        // La sesión de hoy con la jornada de hoy: la jornada de hoy no está cerrada.
        [
          { sesionCorregidaId: hoy.sesionId, jornadaCorregida: hoy.fecha },
          "JORNADA_A_CORREGIR_NO_CERRADA",
        ],
        // La sesión de hoy con la fecha de ayer: la sesión no es de esa jornada.
        [{ sesionCorregidaId: hoy.sesionId }, "SESION_NO_ENCONTRADA"],
        [{ sesionCorregidaId: "no es un id" }, "SESION_NO_ENCONTRADA"],
      ];
      for (const [cambio, error] of casos) {
        expect(await registrar(m, ayer, hoy, cambio), JSON.stringify(cambio)).toEqual({
          ok: false,
          error,
        });
      }
      expect(await dineroDeCaja(m)).toBe(antes);
      expect(await diferencias(m)).toEqual([]);
      expect(await auditorias(m)).toBe(0);
    });

    it("importe en cero o fuera de tope, motivo vacío y clave inválida se rechazan; un medio o una cuenta que no van se rechazan", async () => {
      const { m, ayer, hoy } = await escenario();
      for (const monto of ["0.00", "10.001", "abc", "1000000000.00", "-1000000000.00"]) {
        const r = await registrar(m, ayer, hoy, { importe: pesos(monto) });
        expect(r.ok, monto).toBe(false);
      }
      for (const motivo of ["", "   "]) {
        expect(await registrar(m, ayer, hoy, { motivo }), motivo).toEqual({
          ok: false,
          error: "MOTIVO_INVALIDO",
        });
      }
      expect((await registrar(m, ayer, hoy, { claveDeIdempotencia: "corta" })).ok).toBe(false);
      // El efectivo no lleva cuenta; una terminal con débito sí.
      expect(await registrar(m, ayer, hoy, { cuentaDeCobroId: m.cuentas.terminal })).toMatchObject({
        ok: false,
        error: "CUENTA_DE_COBRO_NO_ADMITIDA",
      });
      expect(
        (
          await registrar(m, ayer, hoy, {
            medioDePagoId: m.medios.TARJETA_DEBITO,
            cuentaDeCobroId: m.cuentas.terminal,
            importe: pesos("75.10"),
          })
        ).ok,
      ).toBe(true);
      expect(await diferencias(m)).toHaveLength(1);
    });

    it("el tope: ±999999999.99 entra y no hay otra cosa que el importe exacto en centavos (sin flotantes)", async () => {
      const { m, ayer, hoy } = await escenario();
      expect((await registrar(m, ayer, hoy, { importe: pesos("999999999.99") })).ok).toBe(true);
      expect((await registrar(m, ayer, hoy, { importe: pesos("-0.01") })).ok).toBe(true);
      expect((await diferencias(m)).map((d) => d.importe).sort()).toEqual([
        "-0.01",
        "999999999.99",
      ]);
    });
  });

  // =============================================================================================
  describe("permisos, aislamiento y atomicidad", () => {
    it("gerente y administrador pueden; el operador no (SIN_PERMISO) y no se escribe nada", async () => {
      const { m, ayer, hoy } = await escenario();
      const administrador = await sumarPersona(dueno, m, "ADMINISTRADOR", true);
      const operador = await sumarPersona(dueno, m, "OPERADOR", true);
      const antes = await dineroDeCaja(m);
      expect(
        await registrar(m, ayer, hoy, {}, 20, conAhora(operador(), hoy.ctx(20).ahora)),
      ).toEqual({ ok: false, error: "SIN_PERMISO" });
      expect(await diferencias(m)).toEqual([]);
      expect(
        (await registrar(m, ayer, hoy, {}, 21, conAhora(administrador(), hoy.ctx(21).ahora))).ok,
      ).toBe(true);
      expect((await registrar(m, ayer, hoy)).ok).toBe(true);
      expect(await diferencias(m)).toHaveLength(2);
      expect(await dineroDeCaja(m)).toBe(antes);
    });

    it("una sesión o una jornada de OTRA empresa no se encuentran, y la diferencia de una empresa no aparece en el control de la otra", async () => {
      const a = await escenario();
      const b = await escenario();
      const antes = await dineroDeCaja(b.m);
      expect(await registrar(b.m, a.ayer, b.hoy, { sesionCorregidaId: a.ayer.sesionId })).toEqual({
        ok: false,
        error: "SESION_NO_ENCONTRADA",
      });
      expect(await dineroDeCaja(b.m)).toBe(antes);
      expect(await diferencias(b.m)).toEqual([]);
      expect((await registrar(a.m, a.ayer, a.hoy)).ok).toBe(true);
      const cerrada = await caja.casos.cerrarSesion(b.hoy.ctx(30), {
        sesionId: b.hoy.sesionId,
        conteo: { billetes: [{ denominacion: 100, cantidad: 1 }], monedas: pesos("0.00") },
        otros: [],
        conformeGeneral: false,
        observacion: null,
      });
      expect(cerrada.ok).toBe(true);
      await empezarElCierre(cierre, b.hoy);
      expect(await controlDe(b.hoy)).toMatchObject({ cantidad: 0 });
    });

    it("si falla la constancia, no queda nada: ni la diferencia ni la auditoría (todo o nada)", async () => {
      const { m, ayer, hoy } = await escenario();
      fallaEnLaAuditoria = true;
      try {
        await expect(registrar(m, ayer, hoy)).rejects.toThrow("falla inyectada en la auditoría");
      } finally {
        fallaEnLaAuditoria = false;
      }
      expect(await diferencias(m)).toEqual([]);
      expect(await auditorias(m)).toBe(0);
      // Y se puede volver a registrar.
      expect((await registrar(m, ayer, hoy)).ok).toBe(true);
    });
  });

  // =============================================================================================
  describe("la jornada en la que entra y el control del cierre (DEC-CAJ-116)", () => {
    it("con hoy ABIERTA entra en hoy y aparece en el control del cierre de hoy: solo informa, no impide cerrar y reconocerlo no hace falta", async () => {
      const { m, ayer, hoy } = await escenario();
      expect((await registrar(m, ayer, hoy)).ok).toBe(true);
      await cerrarLaCajaDeHoy(hoy);
      await empezarElCierre(cierre, hoy);
      expect(await controlDe(hoy)).toMatchObject({ cantidad: 1, severidad: "INFORMA" });
      const cerrada = await cerrarElDia(cierre, hoy);
      expect(cerrada.ok, JSON.stringify(cerrada)).toBe(true);
    });

    it("sin diferencias el control no tiene nada que mostrar (cantidad 0)", async () => {
      const { hoy } = await escenario();
      await cerrarLaCajaDeHoy(hoy);
      await empezarElCierre(cierre, hoy);
      expect(await controlDe(hoy)).toMatchObject({ cantidad: 0, severidad: "INFORMA" });
    });

    it("con hoy CERRADA entra en la jornada siguiente, aparece en el cierre de esa y en NINGÚN otro; antes de que exista ya se ve la fecha de entrada", async () => {
      const { m, ayer, hoy } = await escenario();
      await cerrarLaCajaDeHoy(hoy);
      await cerrarLaJornadaEntera(hoy);
      const manana = fechaLocal(instanteLocal(3, "10:00"));
      const r = await registrar(m, ayer, hoy, {}, 300);
      expect(r).toMatchObject({ ok: true, valor: { yaExistia: false, fechaDeEntrada: manana } });
      expect(await diferencias(m)).toMatchObject([
        { fecha_de_registro: manana, jornada_corregida: ayer.fecha },
      ]);
      // Mañana abre y cierra: aparece en su cierre.
      const sigue = await listo(m, { dias: 3 });
      await empezarElCierre(cierre, sigue);
      expect(await controlDe(sigue)).toMatchObject({ cantidad: 1 });
      expect((await cerrarElDia(cierre, sigue)).ok).toBe(true);
      // Y en ningún otro.
      const despues = await listo(m, { dias: 4 });
      await empezarElCierre(cierre, despues);
      expect(await controlDe(despues)).toMatchObject({ cantidad: 0 });
    });

    it("si la sucursal no opera al día siguiente y abre pasado, aparece en la primera jornada que exista (nunca queda sin mostrarse)", async () => {
      const { m, ayer, hoy } = await escenario();
      await cerrarLaCajaDeHoy(hoy);
      await cerrarLaJornadaEntera(hoy);
      expect((await registrar(m, ayer, hoy, {}, 300)).ok).toBe(true);
      const pasado = await listo(m, { dias: 4 });
      await empezarElCierre(cierre, pasado);
      expect(await controlDe(pasado)).toMatchObject({ cantidad: 1 });
      expect((await cerrarElDia(cierre, pasado)).ok).toBe(true);
      const siguiente = await listo(m, { dias: 5 });
      await empezarElCierre(cierre, siguiente);
      expect(await controlDe(siguiente)).toMatchObject({ cantidad: 0 });
    });

    it("cerrar el día de hoy y registrar a la vez: la diferencia entra en hoy (antes del cierre) o en la siguiente, nunca dentro de una jornada ya cerrada", async () => {
      for (let ronda = 0; ronda < 3; ronda++) {
        const { m, ayer, hoy } = await escenario();
        await cerrarLaCajaDeHoy(hoy);
        await empezarElCierre(cierre, hoy);
        const [registro, cierreDeHoy] = await Promise.all([
          registrar(m, ayer, hoy, {}, 50),
          cerrarElDia(cierre, hoy, { minutos: 50 }),
        ]);
        expect(registro.ok, JSON.stringify(registro)).toBe(true);
        const [fila] = await diferencias(m);
        const manana = fechaLocal(instanteLocal(3, "10:00"));
        expect([hoy.fecha, manana]).toContain(fila?.fecha_de_registro);
        // El cierre vio una de dos cosas: sin la diferencia (y entonces ella cayó DESPUÉS: mañana) o con ella (y su huella cambió: el cierre pide mirar de nuevo).
        if (fila?.fecha_de_registro === hoy.fecha) {
          expect(
            cierreDeHoy.ok ||
              (typeof cierreDeHoy.error === "object" &&
                "codigo" in cierreDeHoy.error &&
                cierreDeHoy.error.codigo === "CONTROLES_CAMBIARON"),
            JSON.stringify(cierreDeHoy),
          ).toBe(true);
        } else {
          expect(cierreDeHoy.ok, JSON.stringify(cierreDeHoy)).toBe(true);
        }
      }
    });
  });
});
