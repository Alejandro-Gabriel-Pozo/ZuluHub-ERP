import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import {
  armarCaja,
  crearEntornoDeCaja,
  otraSucursalDeCaja,
  sumarPersona,
  type TxDeCajaDePrueba,
} from "./caja-configuracion-apoyo";
import {
  claveNueva,
  conAhora,
  crearMundoDeOperacion,
  instanteLocal,
  pesos,
  type MundoDeOperacion,
} from "./caja-operacion-apoyo";
import { rubroDeBase } from "./compras-gastos-apoyo";
import { huellaDeLaSalidaDeDinero } from "../../src/modulos/caja/dominio/movimiento-de-dinero";

/**
 * GS-CAJA (dueño, 04/12/2026): la salida de dinero de Caja imputada a un RUBRO de gasto y a una SUCURSAL, con una base real. Cubre: la compatibilidad con lo viejo (sin rubro en las categorías que no lo
 * llevan, y un reintento de un pedido anterior al despliegue devuelve lo hecho), la regla por categoría (`RUBRO_OBLIGATORIO` en gasto menor y «otro», `RUBRO_NO_ADMITIDO` en las otras), el rubro de la
 * empresa y ACTIVO, la sucursal de la empresa y dentro del alcance de quien carga (nula = la de la caja), la idempotencia (misma clave y mismo pedido → `yaExistia`; otro rubro u otra sucursal con la
 * misma clave → `CLAVE_REUTILIZADA`), la concurrencia (la misma clave a la vez; usar un rubro mientras otra sesión lo desactiva), la atomicidad (si falla algo no queda acto ni auditoría) y la autorización
 * (el operador no saca plata sin un rol propio que le dé la salida). El caso de uso base tiene sus pruebas en `caja-salida-de-dinero.test.ts`.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

type Fila = Record<string, unknown>;
const UUID_QUE_NO_EXISTE = "99999999-9999-4999-8999-999999999999";
const GENERICO_DE_PERMISO = { ok: false, error: "SIN_PERMISO" };

describe.skipIf(base === null)("caja: salida de dinero con rubro y sucursal (GS-CAJA)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeCaja>;
  let dueno: pg.Client;
  let caja: ReturnType<typeof armarCaja>;
  let falla: "NINGUNA" | "EN_EL_ACTO" | "EN_LA_AUDITORIA" = "NINGUNA";

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    const conFalla = (tx: TxDeCajaDePrueba): TxDeCajaDePrueba => ({
      ...tx,
      movimientosDeDinero: {
        ...tx.movimientosDeDinero,
        insertar: async (nuevo) => {
          if (falla === "EN_EL_ACTO") throw new Error("falla inyectada al insertar el acto");
          return tx.movimientosDeDinero.insertar(nuevo);
        },
      },
      auditoria: {
        registrar: async (registro) => {
          if (falla === "EN_LA_AUDITORIA" && registro.accion === "SALIDA_DE_DINERO_REGISTRADA") {
            throw new Error("falla inyectada en la auditoría de la salida");
          }
          await tx.auditoria.registrar(registro);
        },
      },
    });
    entorno = crearEntornoDeCaja(propia.base, 8, conFalla);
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
  const mundo = () =>
    crearMundoDeOperacion(entornoBase, dueno, caja, {
      rol: "GERENTE",
      plan: ["caja", "cierre", "compras"],
    });
  const en = (minutos = 0) => new Date(instanteLocal(1, "10:00").getTime() + minutos * 60_000);
  const ctxEn = (m: MundoDeOperacion, minutos = 5) => conAhora(m.ctx(), en(minutos));

  const auditorias = (m: MundoDeOperacion, accion = "SALIDA_DE_DINERO_REGISTRADA") =>
    contar("select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = $2", [
      m.empresa,
      accion,
    ]);
  const actos = (m: MundoDeOperacion) =>
    filas(
      `select categoria, sucursal_id, rubro_id, sucursal_imputada_id, movimiento_id, huella
         from movimiento_de_dinero where empresa_id = $1 order by registrado_en, id`,
      [m.empresa],
    );
  const egresos = (m: MundoDeOperacion) =>
    contar(
      "select count(*) as n from movimiento_caja where empresa_id = $1 and clase = 'EGRESO_MANUAL'",
      [m.empresa],
    );
  /** Todo lo que escribe una salida en una empresa (egresos, actos, auditorías) y la versión de los rubros: lo que no debe cambiar si se rechaza. */
  const foto = async (m: MundoDeOperacion) =>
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
      rubros: await filas(
        "select id, activo, version from rubro_de_gasto where empresa_id = $1 order by id",
        [m.empresa],
      ),
    });
  const efectivoDe = async (m: MundoDeOperacion) =>
    (
      await filas<{ id: string }>(
        "select id from medio_de_pago where empresa_id = $1 and tipo = 'EFECTIVO'",
        [m.empresa],
      )
    )[0]?.id as string;
  const abrir = async (m: MundoDeOperacion, fondo = "1000.00"): Promise<string> => {
    const r = await casos().abrirSesion(ctxEn(m, 0), {
      claveDeIdempotencia: claveNueva(),
      sucursalId: m.sucursal,
      cajaId: m.cajaId,
      fondoInicial: pesos(fondo),
    });
    if (!r.ok) throw new Error(`no se pudo abrir la sesión: ${JSON.stringify(r.error)}`);
    return r.valor.sesionId;
  };
  /** Un entorno donde a quien actúa un rol propio le suma la salida de dinero (DEC-CAJ-131) y, si se dice, le quita otra acción. */
  const entornoConRolPropio = (sin?: string) =>
    crearEntornoDeCaja(propia.base, 4, (tx) => ({
      ...tx,
      autorizacion: {
        ...tx.autorizacion,
        delActor: async (c) => {
          const actor = await tx.autorizacion.delActor(c);
          if (actor.acciones === undefined) return actor;
          const acciones = [...actor.acciones, "salidas_de_dinero.registrar" as const];
          return { ...actor, acciones: acciones.filter((a) => a !== sin) };
        },
      },
    }));
  const rubroNuevo = (m: MundoDeOperacion, activo = true) =>
    rubroDeBase(dueno, m, `Rubro ${claveNueva().slice(0, 8)}`, activo);
  /** Una salida de gasto menor en efectivo; `resto` pisa lo que haga falta (sin rubro por defecto: cada prueba dice el suyo). */
  const salida = async (
    m: MundoDeOperacion,
    resto: Partial<Parameters<ReturnType<typeof casos>["registrarSalidaDeDinero"]>[1]> = {},
    ctx = ctxEn(m),
  ) =>
    casos().registrarSalidaDeDinero(ctx, {
      claveDeIdempotencia: claveNueva(),
      cajaId: m.cajaId,
      medioDePagoId: await efectivoDe(m),
      cuentaDeCobroId: null,
      categoria: "GASTO_MENOR",
      importe: pesos("100.00"),
      motivo: "Flete",
      tercero: { nombre: "Pérez" },
      ...resto,
    });

  it("COMPATIBILIDAD: sin rubro ni sucursal entran el retiro del dueño, la propina y el adelanto de sueldo, como siempre, con las dos columnas nulas", async () => {
    const m = await mundo();
    await abrir(m);
    for (const categoria of ["RETIRO_DEL_DUENO", "PROPINA_ENTREGADA", "ADELANTO_DE_SUELDO"]) {
      const r = await salida(m, { categoria });
      expect(r.ok && r.valor.yaExistia, categoria).toBe(false);
    }
    expect(await actos(m)).toEqual([
      expect.objectContaining({ rubro_id: null, sucursal_imputada_id: null }),
      expect.objectContaining({ rubro_id: null, sucursal_imputada_id: null }),
      expect.objectContaining({ rubro_id: null, sucursal_imputada_id: null }),
    ]);
    expect(await egresos(m)).toBe(3);
  });

  it("REGLA: el gasto menor y «otro» sin rubro → RUBRO_OBLIGATORIO (también con solo la sucursal) y no escriben nada", async () => {
    const m = await mundo();
    await abrir(m);
    const sucursalDos = await otraSucursalDeCaja(dueno, m.empresa, "Dos");
    const antes = await foto(m);
    for (const categoria of ["GASTO_MENOR", "OTRO"]) {
      expect(await salida(m, { categoria }), categoria).toEqual({
        ok: false,
        error: "RUBRO_OBLIGATORIO",
      });
      expect(await salida(m, { categoria, rubroId: null }), categoria).toEqual({
        ok: false,
        error: "RUBRO_OBLIGATORIO",
      });
      expect(await salida(m, { categoria, sucursalImputadaId: sucursalDos }), categoria).toEqual({
        ok: false,
        error: "RUBRO_OBLIGATORIO",
      });
    }
    expect(await foto(m)).toBe(antes);
  });

  it("REGLA: el rubro en el retiro del dueño, la propina o el adelanto → RUBRO_NO_ADMITIDO; la sucursal imputada sola también; no escribe nada", async () => {
    const m = await mundo();
    await abrir(m);
    const rubro = await rubroNuevo(m);
    const sucursalDos = await otraSucursalDeCaja(dueno, m.empresa, "Dos");
    const antes = await foto(m);
    for (const categoria of ["RETIRO_DEL_DUENO", "PROPINA_ENTREGADA", "ADELANTO_DE_SUELDO"]) {
      expect(await salida(m, { categoria, rubroId: rubro }), categoria).toEqual({
        ok: false,
        error: "RUBRO_NO_ADMITIDO",
      });
      expect(await salida(m, { categoria, sucursalImputadaId: sucursalDos }), categoria).toEqual({
        ok: false,
        error: "RUBRO_NO_ADMITIDO",
      });
    }
    expect(await foto(m)).toBe(antes);
  });

  it("IMPUTACIÓN: con rubro y sin sucursal queda imputada a la de la caja (sucursal imputada nula); con sucursal, a esa; la auditoría lleva el rubro y la sucursal y NO el nombre del tercero", async () => {
    const m = await mundo();
    await abrir(m);
    const rubro = await rubroNuevo(m);
    const sucursalDos = await otraSucursalDeCaja(dueno, m.empresa, "Norte");
    const sinSucursal = await salida(m, { rubroId: rubro });
    const conSucursal = await salida(m, {
      categoria: "OTRO",
      rubroId: rubro,
      sucursalImputadaId: sucursalDos,
    });
    expect(sinSucursal.ok && conSucursal.ok).toBe(true);
    const guardadas = await actos(m);
    expect(guardadas).toHaveLength(2);
    expect(guardadas).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          categoria: "GASTO_MENOR",
          sucursal_id: m.sucursal,
          rubro_id: rubro,
          sucursal_imputada_id: null,
        }),
        expect.objectContaining({
          categoria: "OTRO",
          sucursal_id: m.sucursal,
          rubro_id: rubro,
          sucursal_imputada_id: sucursalDos,
        }),
      ]),
    );
    const auditoria = await filas<{ despues: Record<string, unknown> }>(
      "select despues from auditoria_empresa where empresa_id = $1 and accion = 'SALIDA_DE_DINERO_REGISTRADA' order by creado_en, id",
      [m.empresa],
    );
    expect(auditoria).toHaveLength(2);
    expect(auditoria.map((a) => a.despues)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rubroId: rubro, sucursalImputadaId: null, tercero: "NOMBRE" }),
        expect.objectContaining({
          rubroId: rubro,
          sucursalImputadaId: sucursalDos,
          tercero: "NOMBRE",
        }),
      ]),
    );
    expect(JSON.stringify(auditoria)).not.toContain("Pérez");
  });

  it("RUBRO: uno que no existe, uno de otra empresa o uno desactivado se rechaza y no escribe nada; el desactivado no entra aunque se repita", async () => {
    const m = await mundo();
    const otra = await mundo();
    await abrir(m);
    const deOtra = await rubroNuevo(otra);
    const inactivo = await rubroNuevo(m, false);
    const antes = await foto(m);
    for (const rubroId of [UUID_QUE_NO_EXISTE, deOtra, "no-es-un-id"]) {
      expect(await salida(m, { rubroId }), rubroId).toEqual({
        ok: false,
        error: "RUBRO_NO_ENCONTRADO",
      });
    }
    expect(await salida(m, { rubroId: inactivo })).toEqual({ ok: false, error: "RUBRO_INACTIVO" });
    expect(await foto(m)).toBe(antes);
  });

  it("SUCURSAL: una inexistente o de otra empresa (gerente: alcance sobre todas) → SUCURSAL_NO_ENCONTRADA; fuera del alcance del operador → SUCURSAL_FUERA_DE_ALCANCE; dentro, entra", async () => {
    const m = await mundo();
    const otra = await mundo();
    await abrir(m);
    const rubro = await rubroNuevo(m);
    const sucursalDos = await otraSucursalDeCaja(dueno, m.empresa, "Dos");
    const operador = await sumarPersona(dueno, m, "OPERADOR", true);
    const comoOperador = conAhora(operador(), en(5));
    const delegado = entornoConRolPropio();
    const conPermiso = armarCaja(delegado);
    const comoDelegado = async (resto: Record<string, unknown>) =>
      conPermiso.casos.registrarSalidaDeDinero(comoOperador, {
        claveDeIdempotencia: claveNueva(),
        cajaId: m.cajaId,
        medioDePagoId: await efectivoDe(m),
        cuentaDeCobroId: null,
        categoria: "GASTO_MENOR",
        importe: pesos("100.00"),
        motivo: "Flete",
        tercero: { nombre: "Pérez" },
        ...resto,
      });
    const cerrada = await otraSucursalDeCaja(dueno, m.empresa, "Cerrada");
    await dueno.query("update sucursal set activa = false where id = $1", [cerrada]);
    const antes = await foto(m);
    for (const sucursalImputadaId of [UUID_QUE_NO_EXISTE, otra.sucursal, "no-es-un-id", cerrada]) {
      expect(await salida(m, { rubroId: rubro, sucursalImputadaId }), sucursalImputadaId).toEqual({
        ok: false,
        error: "SUCURSAL_NO_ENCONTRADA",
      });
    }
    // El operador tiene asignada solo la sucursal de la caja: otra, aunque exista y sea de la empresa, no.
    expect(await comoDelegado({ rubroId: rubro, sucursalImputadaId: sucursalDos })).toEqual({
      ok: false,
      error: "SUCURSAL_FUERA_DE_ALCANCE",
    });
    expect(await foto(m)).toBe(antes);
    // Con su propia sucursal, o sin decir ninguna, entra.
    expect((await comoDelegado({ rubroId: rubro, sucursalImputadaId: m.sucursal })).ok).toBe(true);
    expect((await comoDelegado({ rubroId: rubro })).ok).toBe(true);
    const imputadas = (await actos(m)).map((a) => a["sucursal_imputada_id"]);
    expect(imputadas).toHaveLength(2);
    expect(imputadas).toContain(m.sucursal);
    expect(imputadas).toContain(null);
    await delegado.cerrar();
  });

  it("AUTORIZACIÓN: con el permiso delegado pero SIN alcance a la sucursal de la caja, no saca plata (ni salida ni egreso manual) y no escribe nada (DEC-CAJ-131)", async () => {
    const m = await mundo();
    const sesionId = await abrir(m);
    const rubro = await rubroNuevo(m);
    const sinAlcance = await sumarPersona(dueno, m, "OPERADOR", false);
    const comoSinAlcance = conAhora(sinAlcance(), en(5));
    const delegado = entornoConRolPropio();
    const conPermiso = armarCaja(delegado);
    const antes = await foto(m);
    const fuera = { ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" };
    expect(
      await conPermiso.casos.registrarSalidaDeDinero(comoSinAlcance, {
        claveDeIdempotencia: claveNueva(),
        cajaId: m.cajaId,
        medioDePagoId: await efectivoDe(m),
        cuentaDeCobroId: null,
        categoria: "GASTO_MENOR",
        importe: pesos("10.00"),
        motivo: "Flete",
        tercero: { nombre: "Pérez" },
        rubroId: rubro,
      }),
    ).toEqual(fuera);
    expect(
      await conPermiso.casos.registrarMovimientoManual(comoSinAlcance, {
        claveDeIdempotencia: claveNueva(),
        sesionId,
        sentido: "EGRESO",
        importe: pesos("10.00"),
        motivo: "Cambio",
      }),
    ).toEqual(fuera);
    expect(await foto(m)).toBe(antes);
    await delegado.cerrar();
  });

  it("AUTORIZACIÓN: el operador no saca plata, ni en efectivo ni por otro medio, con o sin rubro (DEC-CAJ-131); sin persona no escribe nada", async () => {
    const m = await mundo();
    await abrir(m);
    const rubro = await rubroNuevo(m);
    const transferencia = await casos().crearMedioDePago(m.ctx(), {
      tipo: "TRANSFERENCIA",
      nombre: null,
    });
    if (!transferencia.ok) throw new Error("no se pudo crear el medio");
    const operador = await sumarPersona(dueno, m, "OPERADOR", true);
    const comoOperador = conAhora(operador(), en(5));
    const antes = await foto(m);
    expect(await salida(m, { rubroId: rubro }, comoOperador)).toEqual(GENERICO_DE_PERMISO);
    expect(
      await casos().registrarSalidaDeDinero(comoOperador, {
        claveDeIdempotencia: claveNueva(),
        cajaId: m.cajaId,
        medioDePagoId: transferencia.valor.medioDePagoId,
        cuentaDeCobroId: null,
        categoria: "GASTO_MENOR",
        importe: pesos("10.00"),
        motivo: "Flete",
        tercero: { nombre: "Pérez" },
        rubroId: rubro,
      }),
    ).toEqual(GENERICO_DE_PERMISO);
    expect((await salida(m, { rubroId: rubro }, { ...ctxEn(m), personaId: null })).ok).toBe(false);
    expect(await foto(m)).toBe(antes);
  });

  it("IDEMPOTENCIA: la misma clave y el mismo pedido con rubro y sucursal devuelven yaExistia: una salida, un egreso, una auditoría; tampoco falla si el rubro se desactivó entre medio", async () => {
    const m = await mundo();
    await abrir(m);
    const rubro = await rubroNuevo(m);
    const sucursalDos = await otraSucursalDeCaja(dueno, m.empresa, "Dos");
    const entrada = {
      claveDeIdempotencia: claveNueva(),
      rubroId: rubro,
      sucursalImputadaId: sucursalDos,
    };
    const primera = await salida(m, entrada);
    expect(primera.ok && primera.valor.yaExistia).toBe(false);
    const antes = await foto(m);
    const repetida = await salida(m, entrada, ctxEn(m, 9));
    expect(repetida.ok && repetida.valor.yaExistia).toBe(true);
    expect(repetida.ok && repetida.valor.movimientoDeDineroId).toBe(
      primera.ok ? primera.valor.movimientoDeDineroId : "",
    );
    expect(await foto(m)).toBe(antes);
    expect(await actos(m)).toHaveLength(1);
    expect(await egresos(m)).toBe(1);
    expect(await auditorias(m)).toBe(1);
    // Desactivar el rubro después no convierte la repetición en un error: devuelve lo hecho.
    await dueno.query("update rubro_de_gasto set activo = false where id = $1", [rubro]);
    const despues = await foto(m);
    const otraVez = await salida(m, entrada, ctxEn(m, 12));
    expect(otraVez.ok && otraVez.valor.yaExistia).toBe(true);
    expect(await foto(m)).toBe(despues);
  });

  it("IDEMPOTENCIA: la misma clave con OTRO rubro, otra sucursal o sin rubro es CLAVE_REUTILIZADA y no escribe nada", async () => {
    const m = await mundo();
    await abrir(m);
    const rubro = await rubroNuevo(m);
    const otroRubro = await rubroNuevo(m);
    const sucursalDos = await otraSucursalDeCaja(dueno, m.empresa, "Dos");
    const claveDeIdempotencia = claveNueva();
    expect((await salida(m, { claveDeIdempotencia, rubroId: rubro })).ok).toBe(true);
    const antes = await foto(m);
    for (const distinto of [
      { rubroId: otroRubro },
      { rubroId: rubro, sucursalImputadaId: sucursalDos },
      { categoria: "RETIRO_DEL_DUENO" },
    ]) {
      expect(
        await salida(m, { claveDeIdempotencia, ...distinto }),
        JSON.stringify(distinto),
      ).toEqual({
        ok: false,
        error: "CLAVE_REUTILIZADA",
      });
    }
    expect(await foto(m)).toBe(antes);
  });

  it("IDEMPOTENCIA (lo viejo): un pedido anterior al despliegue —sin rubro ni sucursal, guardado con la huella de siempre— reintentado después devuelve lo hecho; con un rubro agregado, es otra huella", async () => {
    const m = await mundo();
    await abrir(m);
    const rubro = await rubroNuevo(m);
    // Una salida de gasto «de antes»: se registra por el caso de uso (con rubro) y se la deja como estaba ANTES de GS-CAJA: sin rubro y con la huella que calculaba el código viejo.
    const claveDeIdempotencia = claveNueva();
    const primera = await salida(m, { claveDeIdempotencia, rubroId: rubro, motivo: "Hielo" });
    if (!primera.ok) throw new Error("tenía que entrar");
    const huellaVieja = huellaDeLaSalidaDeDinero({
      cajaId: m.cajaId,
      medioDePagoId: await efectivoDe(m),
      cuentaDeCobroId: null,
      importe: "100.00",
      categoria: "GASTO_MENOR",
      motivo: "Hielo",
      terceroNombre: "Pérez",
      terceroPersonaId: null,
      referencia: null,
    });
    const restriccion = "movimiento_de_dinero_rubro_obligatorio_ck";
    await dueno.query(
      "alter table movimiento_de_dinero disable trigger movimiento_de_dinero_solo_insercion",
    );
    await dueno.query(`alter table movimiento_de_dinero drop constraint ${restriccion}`);
    try {
      await dueno.query(
        "update movimiento_de_dinero set rubro_id = null, huella = $2 where id = $1",
        [primera.valor.movimientoDeDineroId, huellaVieja],
      );
    } finally {
      await dueno.query(
        `alter table movimiento_de_dinero add constraint ${restriccion} check (categoria is null or categoria not in ('GASTO_MENOR', 'OTRO') or rubro_id is not null) not valid`,
      );
      await dueno.query(
        "alter table movimiento_de_dinero enable trigger movimiento_de_dinero_solo_insercion",
      );
    }
    const antes = await foto(m);
    // El reintento del pedido viejo (sin los campos nuevos): la misma huella, devuelve lo hecho, no `RUBRO_OBLIGATORIO` ni `CLAVE_REUTILIZADA`.
    const reintento = await salida(m, { claveDeIdempotencia, motivo: "Hielo" }, ctxEn(m, 9));
    expect(reintento.ok && reintento.valor.yaExistia).toBe(true);
    expect(reintento.ok && reintento.valor.movimientoDeDineroId).toBe(
      primera.valor.movimientoDeDineroId,
    );
    expect(await foto(m)).toBe(antes);
    // Con el rubro agregado ya no es el mismo pedido.
    expect(await salida(m, { claveDeIdempotencia, motivo: "Hielo", rubroId: rubro })).toEqual({
      ok: false,
      error: "CLAVE_REUTILIZADA",
    });
  });

  it("CONCURRENCIA: la misma salida con rubro (misma clave) a la vez desde dos pestañas deja UNA salida, UN egreso y UNA auditoría; las dos responden bien", async () => {
    const m = await mundo();
    await abrir(m);
    const rubro = await rubroNuevo(m);
    const entrada = { claveDeIdempotencia: claveNueva(), rubroId: rubro, importe: pesos("77.00") };
    const [a, b] = await Promise.all([salida(m, entrada), salida(m, entrada)]);
    expect(a.ok && b.ok).toBe(true);
    expect([a, b].filter((r) => r.ok && r.valor.yaExistia)).toHaveLength(1);
    expect(await actos(m)).toHaveLength(1);
    expect(await egresos(m)).toBe(1);
    expect(await auditorias(m)).toBe(1);
  });

  it("CONCURRENCIA: usar un rubro mientras otra sesión lo desactiva (sin confirmar todavía): la salida espera y, al confirmarse la desactivación, NO entra (RUBRO_INACTIVO); jamás queda una salida con un rubro desactivado", async () => {
    const m = await mundo();
    await abrir(m);
    const rubro = await rubroNuevo(m);
    const desactivador = new pg.Client({ connectionString: propia.base.dueno });
    await desactivador.connect();
    try {
      await desactivador.query("begin");
      await desactivador.query("update rubro_de_gasto set activo = false where id = $1", [rubro]);
      const pendiente = salida(m, { rubroId: rubro });
      await new Promise((resolver) => setTimeout(resolver, 500));
      await desactivador.query("commit");
      expect(await pendiente).toEqual({ ok: false, error: "RUBRO_INACTIVO" });
    } finally {
      await desactivador.end();
    }
    expect(await actos(m)).toEqual([]);
    expect(await egresos(m)).toBe(0);
    expect(await auditorias(m)).toBe(0);
  });

  it("CONCURRENCIA: usar el rubro y desactivarlo en el mismo instante, varias veces: cada salida entra con el rubro vigente o se rechaza por inactivo (nunca otro error), y lo rechazado no deja nada", async () => {
    const m = await mundo();
    await abrir(m, "100000.00");
    for (let ronda = 0; ronda < 8; ronda++) {
      const rubro = await rubroNuevo(m);
      const [r] = await Promise.all([
        salida(m, { rubroId: rubro }),
        dueno.query("update rubro_de_gasto set activo = false where id = $1", [rubro]),
      ]);
      const guardadas = await filas("select 1 from movimiento_de_dinero where rubro_id = $1", [
        rubro,
      ]);
      if (r.ok) {
        expect(guardadas, `ronda ${ronda}`).toHaveLength(1);
      } else {
        expect(r.error, `ronda ${ronda}`).toBe("RUBRO_INACTIVO");
        expect(guardadas, `ronda ${ronda}`).toEqual([]);
      }
    }
  });

  it("ATOMICIDAD: si no hay caja abierta, o falla el acto o su auditoría, no queda egreso, acto, auditoría ni cambio en el rubro; con la falla levantada, el mismo pedido entra una vez", async () => {
    const m = await mundo();
    const rubro = await rubroNuevo(m);
    const antes = await foto(m);
    expect(await salida(m, { rubroId: rubro })).toEqual({
      ok: false,
      error: { codigo: "SIN_SESION_ABIERTA", cajaId: m.cajaId },
    });
    expect(await foto(m)).toBe(antes);
    await abrir(m);
    for (const modo of ["EN_EL_ACTO", "EN_LA_AUDITORIA"] as const) {
      falla = modo;
      const conCaja = await foto(m);
      try {
        const clave = claveNueva();
        await expect(salida(m, { claveDeIdempotencia: clave, rubroId: rubro })).rejects.toThrow(
          /falla inyectada/,
        );
        expect(await foto(m)).toBe(conCaja);
        falla = "NINGUNA";
        const ok = await salida(m, { claveDeIdempotencia: clave, rubroId: rubro });
        expect(ok.ok && ok.valor.yaExistia).toBe(false);
        expect(await actos(m)).toHaveLength(modo === "EN_EL_ACTO" ? 1 : 2);
      } finally {
        falla = "NINGUNA";
      }
    }
  });

  it("AUTORIZACIÓN (servidor): quien no tiene `rubros_de_gasto.ver` NO puede imputar aunque mande el rubroId a mano, ni cargar un gasto sin rubro; no escribe nada; lo que no lleva rubro sigue entrando", async () => {
    const m = await mundo();
    await abrir(m);
    const rubro = await rubroNuevo(m);
    // Un rol propio sin la acción de ver rubros: la autoridad es la lista de acciones del actor, a la que se le quita esa.
    const entornoSinVer = entornoConRolPropio("rubros_de_gasto.ver");
    const sinVer = armarCaja(entornoSinVer);
    const operador = await sumarPersona(dueno, m, "OPERADOR", true);
    const comoOperador = conAhora(operador(), en(5));
    const pedido = async (resto: Record<string, unknown>) => ({
      claveDeIdempotencia: claveNueva(),
      cajaId: m.cajaId,
      medioDePagoId: await efectivoDe(m),
      cuentaDeCobroId: null,
      categoria: "GASTO_MENOR",
      importe: pesos("10.00"),
      motivo: "Flete",
      tercero: { nombre: "Pérez" },
      ...resto,
    });
    const antes = await foto(m);
    for (const resto of [
      { rubroId: rubro },
      { rubroId: rubro, sucursalImputadaId: m.sucursal },
      {},
      { categoria: "RETIRO_DEL_DUENO", rubroId: rubro },
    ]) {
      expect(
        await sinVer.casos.registrarSalidaDeDinero(comoOperador, await pedido(resto)),
        JSON.stringify(resto),
      ).toEqual(GENERICO_DE_PERMISO);
    }
    expect(await foto(m)).toBe(antes);
    // Sin rubro y en una categoría que no lo lleva, no hace falta ese permiso.
    const retiro = await sinVer.casos.registrarSalidaDeDinero(
      comoOperador,
      await pedido({ categoria: "RETIRO_DEL_DUENO" }),
    );
    expect(retiro.ok).toBe(true);
    await entornoSinVer.cerrar();
  });

  it("AUTORIZACIÓN (servidor): con el módulo de Compras fuera del plan de la empresa no se puede imputar ni cargar un gasto (se cierra)", async () => {
    const m = await crearMundoDeOperacion(entornoBase, dueno, caja, {
      rol: "GERENTE",
      plan: ["caja", "cierre"],
    });
    await abrir(m);
    const rubro = await rubroNuevo(m);
    const antes = await foto(m);
    expect(await salida(m, { rubroId: rubro })).toMatchObject({ ok: false });
    expect(await salida(m, { rubroId: null })).toMatchObject({ ok: false });
    expect(await foto(m)).toBe(antes);
    expect((await salida(m, { categoria: "RETIRO_DEL_DUENO" })).ok).toBe(true);
  });
});
