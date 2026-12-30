import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  abrirLaCaja,
  anularElMovimiento,
  registrarLaSalidaDeDinero,
  type DependenciasDeSesionDeCajaWeb,
} from "../../src/composicion/sesion-de-caja-web";
import { cargarLaCaja } from "../../src/composicion/lecturas-de-sesion-de-caja-web";
import { rubroDeBase } from "./compras-gastos-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { armarCaja, crearEntornoDeCaja, sumarPersona } from "./caja-configuracion-apoyo";
import {
  conAhora,
  crearMundoDeOperacion,
  instanteLocal,
  type MundoDeOperacion,
} from "./caja-operacion-apoyo";

/**
 * La pantalla «Salida de dinero» de la caja (servidor + composición web) contra una base real y los roles reales: registrar una salida de efectivo sin compra con su categoría, su motivo y
 * quién recibió; que repetir (doble clic, reintento) no duplica nada; que dos salidas a la vez no se pisan y el esperado es la suma exacta; que el permiso, la caja y la empresa los decide el
 * servidor; que la categoría es de lista cerrada; y que anular deja un registro espejo. El caso de uso en sí tiene sus pruebas en `caja-operacion-*.test.ts`.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

const GENERICO = "CAJA_ACCION_NO_PERMITIDA";
const clave = (): string => randomUUID();
const valor = <T>(r: Readonly<{ ok: true; dato: T } | { ok: false; error: unknown }>): T => {
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.dato;
};

describe.skipIf(base === null)("pantalla «Salida de dinero» de la caja", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeCaja>;
  let dueno: pg.Client;
  let d: DependenciasDeSesionDeCajaWeb;
  let sinVerRubros = false;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeCaja(propia.base, 8);
    const caja = armarCaja(entorno);
    d = {
      casosDeUso: () => caja.casos,
      consultas: () => caja.consultas,
      // Los nombres salen de la base real; `sinVerRubros` simula a quien no tiene `rubros_de_gasto.ver` (el guard se prueba en `compras-rubros-de-gasto.test.ts`).
      consultasDeRubros: () => ({
        listarNombresDeRubros: async (contexto) =>
          sinVerRubros
            ? { ok: false as const, error: "SIN_PERMISO" as const }
            : {
                ok: true as const,
                valor: (
                  await dueno.query<{ id: string; nombre: string }>(
                    "select id, nombre from rubro_de_gasto where empresa_id = $1",
                    [contexto.empresaId],
                  )
                ).rows,
              },
      }),
      respuesta: { registrar: () => undefined },
    };
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const mundo = () =>
    crearMundoDeOperacion(entornoBase, dueno, armarCaja(entorno), {
      plan: ["caja", "cierre", "compras"],
    });
  const ctx = (m: MundoDeOperacion, minutos = 0) =>
    conAhora(m.ctx(), new Date(instanteLocal(1, "10:00").getTime() + minutos * 60_000));
  const filas = async <T extends Record<string, unknown>>(texto: string, parametros: unknown[]) =>
    (await dueno.query<T>(texto, parametros)).rows;
  const contar = async (texto: string, parametros: unknown[]) =>
    Number((await filas<{ n: string }>(texto, parametros))[0]?.n);
  const codigoDe = (r: { ok: boolean; error?: { codigo: string } }) =>
    r.ok ? "OK" : (r.error?.codigo ?? "?");
  const efectivoDe = async (m: MundoDeOperacion) =>
    (
      await filas<{ id: string }>(
        "select id from medio_de_pago where empresa_id = $1 and tipo = 'EFECTIVO'",
        [m.empresa],
      )
    )[0]?.id as string;
  const abrir = async (m: MundoDeOperacion, fondo = "1000.00") => {
    const r = await abrirLaCaja(d, ctx(m), m.sucursal, {
      claveDeIdempotencia: clave(),
      cajaId: m.cajaId,
      fondoInicial: fondo,
    });
    if (!r.ok) throw new Error(`no se pudo abrir: ${r.error.codigo}`);
    return r.dato.sesionId;
  };
  /** Un rubro activo por empresa (desde GS-CAJA, el gasto menor y «otro» lo exigen). La promesa, no el valor: dos pedidos a la vez comparten el mismo rubro. */
  const rubros = new Map<string, Promise<string>>();
  const rubroDe = (m: MundoDeOperacion): Promise<string> => {
    const existente = rubros.get(m.empresa);
    if (existente !== undefined) return existente;
    const nuevo = rubroDeBase(dueno, m);
    rubros.set(m.empresa, nuevo);
    return nuevo;
  };
  const pedidoDe = async (m: MundoDeOperacion, extra: Record<string, unknown> = {}) => ({
    ...(!("rubroId" in extra) &&
    ["GASTO_MENOR", "OTRO", undefined].includes(extra["categoria"] as string | undefined)
      ? { rubroId: await rubroDe(m) }
      : {}),
    claveDeIdempotencia: clave(),
    cajaId: m.cajaId,
    medioDePagoId: await efectivoDe(m),
    cuentaDeCobroId: null,
    categoria: "GASTO_MENOR",
    importe: "250.50",
    motivo: "Compra de hielo",
    quienRecibio: "Proveedor de ejemplo",
    referencia: "Ticket 123",
    ...extra,
  });
  const salida = async (
    m: MundoDeOperacion,
    extra: Record<string, unknown> = {},
    minutos = 5,
    contexto = ctx(m, minutos),
  ) => registrarLaSalidaDeDinero(d, contexto, await pedidoDe(m, extra));
  const egresos = (m: MundoDeOperacion) =>
    contar(
      "select count(*) as n from movimiento_caja where empresa_id = $1 and clase = 'EGRESO_MANUAL'",
      [m.empresa],
    );
  const actos = (m: MundoDeOperacion) =>
    contar("select count(*) as n from movimiento_de_dinero where empresa_id = $1", [m.empresa]);
  const auditorias = (m: MundoDeOperacion) =>
    contar(
      "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'SALIDA_DE_DINERO_REGISTRADA'",
      [m.empresa],
    );

  it("registra la salida con su categoría, quién recibió, referencia y motivo, en pesos y con quién y cuándo, y deja el acto y su auditoría", async () => {
    const m = await mundo();
    const sesionId = await abrir(m);
    const r = await salida(m);
    if (!r.ok) throw new Error(codigoDe(r));
    expect(r.dato.yaExistia).toBe(false);
    expect(
      await filas(
        "select clase, importe::text, moneda, motivo, registrado_por from movimiento_caja where id = $1",
        [r.dato.movimientoId],
      ),
    ).toEqual([
      {
        clase: "EGRESO_MANUAL",
        importe: "-250.50",
        moneda: "ARS",
        motivo: "Compra de hielo",
        registrado_por: m.persona,
      },
    ]);
    expect(
      await filas(
        "select sentido, categoria, tercero_nombre, referencia from movimiento_de_dinero where movimiento_id = $1",
        [r.dato.movimientoId],
      ),
    ).toEqual([
      {
        sentido: "SALIDA",
        categoria: "GASTO_MENOR",
        tercero_nombre: "Proveedor de ejemplo",
        referencia: "Ticket 123",
      },
    ]);
    expect(await auditorias(m)).toBe(1);
    expect(sesionId).toBeTruthy();
  });

  it("C10: una salida en efectivo mayor a lo que hay avisa con cuánto quedaría y no escribe; «Registrar igual» la registra y deja quién siguió", async () => {
    const m = await mundo();
    await abrir(m, "100.00");
    const r = await salida(m, { importe: "100.01", motivo: "De más" });
    expect(codigoDe(r)).toBe("CAJA_EFECTIVO_NEGATIVO_AVISA");
    expect(r.ok ? null : r.error.parametros).toEqual({ saldo: "-0.01" });
    expect(await egresos(m)).toBe(0);
    expect(await actos(m)).toBe(0);
    expect(await auditorias(m)).toBe(0);
    const igual = await salida(m, {
      importe: "100.01",
      motivo: "De más",
      confirmaEfectivoNegativo: true,
    });
    expect(codigoDe(igual)).toBe("OK");
    expect(await egresos(m)).toBe(1);
  });

  it("DINERO: 0,10 + 0,20 salen exactos (0,30), sin flotantes", async () => {
    const m = await mundo();
    await abrir(m, "0.30");
    expect((await salida(m, { importe: "0.10", motivo: "Uno" })).ok).toBe(true);
    expect((await salida(m, { importe: "0.20", motivo: "Dos" }, 6)).ok).toBe(true);
    expect(
      (
        await filas<{ total: string }>(
          "select sum(importe)::text as total from movimiento_caja where empresa_id = $1 and clase = 'EGRESO_MANUAL'",
          [m.empresa],
        )
      )[0]?.total,
    ).toBe("-0.30");
  });

  it("IDEMPOTENCIA: la misma clave dos veces es una sola salida (yaExistia la segunda); con otro importe es rechazada y nada cambia", async () => {
    const m = await mundo();
    await abrir(m);
    const k = clave();
    const a = await salida(m, { claveDeIdempotencia: k });
    const b = await salida(m, { claveDeIdempotencia: k }, 6);
    if (!a.ok || !b.ok) throw new Error(`${codigoDe(a)} ${codigoDe(b)}`);
    expect(b.dato.movimientoId).toBe(a.dato.movimientoId);
    expect([a.dato.yaExistia, b.dato.yaExistia]).toEqual([false, true]);
    expect(await egresos(m)).toBe(1);
    expect(await actos(m)).toBe(1);
    expect(await auditorias(m)).toBe(1);
    expect(codigoDe(await salida(m, { claveDeIdempotencia: k, importe: "999.00" }, 7))).toBe(
      GENERICO,
    );
    expect(await egresos(m)).toBe(1);
  });

  it("CONCURRENCIA + IDEMPOTENCIA: doble clic simultáneo (misma clave) deja una sola salida y los dos correctos", async () => {
    const m = await mundo();
    await abrir(m);
    const k = clave();
    const [a, b] = await Promise.all([
      salida(m, { claveDeIdempotencia: k }),
      salida(m, { claveDeIdempotencia: k }),
    ]);
    if (!a.ok || !b.ok) throw new Error(`${codigoDe(a)} ${codigoDe(b)}`);
    expect(a.dato.movimientoId).toBe(b.dato.movimientoId);
    expect(await egresos(m)).toBe(1);
    expect(await actos(m)).toBe(1);
    expect(await auditorias(m)).toBe(1);
  });

  it("CONCURRENCIA: diez salidas distintas a la vez se registran las diez cuando el efectivo alcanza justo para todas (la caja queda en cero, nunca por debajo)", async () => {
    const m = await mundo();
    await abrir(m, "50.00");
    const rs = await Promise.all(
      Array.from({ length: 10 }, (_, i) => salida(m, { importe: "5.00", motivo: `Gasto ${i}` })),
    );
    expect(rs.map(codigoDe)).toEqual(Array(10).fill("OK"));
    expect(await egresos(m)).toBe(10);
    expect(await actos(m)).toBe(10);
  });

  it("AUTORIZACIÓN (DEC-CAJ-131): el operador no saca efectivo, tenga o no alcance a la sucursal, y nada se escribe; el administrador sí", async () => {
    const m = await mundo();
    await abrir(m);
    const operador = await sumarPersona(dueno, m, "OPERADOR", true);
    const sinAlcance = await sumarPersona(dueno, m, "OPERADOR", false);
    const intentar = async (quien: typeof operador, minuto: number) =>
      codigoDe(await salida(m, {}, minuto, conAhora(quien(), ctx(m, minuto).ahora)));
    expect(await intentar(operador, 5)).toBe("SIN_PERMISO");
    expect(await intentar(sinAlcance, 6)).not.toBe("OK");
    expect(await egresos(m)).toBe(0);
    expect(await actos(m)).toBe(0);
    const administrador = await sumarPersona(dueno, m, "ADMINISTRADOR", true);
    expect(await intentar(administrador, 7)).toBe("OK");
    expect(await egresos(m)).toBe(1);
  });

  it("sin caja abierta no se registra; una caja de otra empresa es el genérico y no escribe", async () => {
    const m = await mundo();
    expect(codigoDe(await salida(m))).not.toBe("OK");
    expect(await egresos(m)).toBe(0);
    const ajena = await mundo();
    await abrir(ajena);
    await abrir(m);
    expect(codigoDe(await registrarLaSalidaDeDinero(d, ctx(m, 5), await pedidoDe(ajena)))).toBe(
      GENERICO,
    );
    expect(await egresos(m)).toBe(0);
    expect(await egresos(ajena)).toBe(0);
  });

  it("la categoría es de lista cerrada: una inventada o la devolución de un cobro se rechazan y no escriben", async () => {
    const m = await mundo();
    await abrir(m);
    for (const categoria of ["INVENTADA", "DEVOLUCION_DE_UN_COBRO", ""]) {
      expect(codigoDe(await salida(m, { categoria }))).not.toBe("OK");
    }
    expect(await egresos(m)).toBe(0);
    expect(await actos(m)).toBe(0);
  });

  it("el motivo es obligatorio y el importe, positivo y con a lo sumo dos decimales; el pedido no manda empresa ni sucursal (se ignoran)", async () => {
    const m = await mundo();
    await abrir(m);
    expect(codigoDe(await salida(m, { motivo: "" }))).not.toBe("OK");
    expect(codigoDe(await salida(m, { importe: "0" }))).not.toBe("OK");
    expect(codigoDe(await salida(m, { importe: "1.005" }))).not.toBe("OK");
    expect(codigoDe(await salida(m, { importe: "-5.00" }))).not.toBe("OK");
    expect(await egresos(m)).toBe(0);
    const otra = await mundo();
    expect((await salida(m, { empresaId: otra.empresa, sucursalId: otra.sucursal }, 8)).ok).toBe(
      true,
    );
    expect(await egresos(otra)).toBe(0);
  });

  it("sin «quién recibió» se registra igual y queda sin identificar; el retiro del dueño no lo pide", async () => {
    const m = await mundo();
    await abrir(m);
    const sin = await salida(m, { quienRecibio: "" });
    const retiro = await salida(m, { categoria: "RETIRO_DEL_DUENO", quienRecibio: "" }, 6);
    if (!sin.ok || !retiro.ok) throw new Error(`${codigoDe(sin)} ${codigoDe(retiro)}`);
    expect(await egresos(m)).toBe(2);
  });

  it("se anula con un registro espejo y un motivo: el original queda; el esperado vuelve; repetir no anula dos veces", async () => {
    const m = await mundo();
    const sesionId = await abrir(m);
    const r = await salida(m);
    if (!r.ok) throw new Error(codigoDe(r));
    const k = clave();
    const anular = (minutos: number) =>
      anularElMovimiento(d, ctx(m, minutos), {
        claveDeIdempotencia: k,
        movimientoId: r.dato.movimientoId,
        motivo: "Error de carga",
      });
    const a = await anular(10);
    const b = await anular(11);
    if (!a.ok || !b.ok) throw new Error(`${codigoDe(a)} ${codigoDe(b)}`);
    expect(b.dato.anulacionId).toBe(a.dato.anulacionId);
    expect(
      (
        await filas<{ total: string }>(
          "select sum(importe)::text as total from movimiento_caja where sesion_id = $1",
          [sesionId],
        )
      )[0]?.total,
    ).toBe("1000.00");
    expect(
      await contar(
        "select count(*) as n from movimiento_caja where sesion_id = $1 and clase = 'ANULACION'",
        [sesionId],
      ),
    ).toBe(1);
    expect(await egresos(m)).toBe(1);
  });

  it("la lista de la pantalla «Caja» (DEC-CAJ-134) muestra el rubro de cada salida y el total por rubro de toda la sesión, sin las anuladas; sin permiso de ver rubros, ninguno", async () => {
    const m = await mundo();
    await abrir(m);
    valor(await salida(m, { importe: "0.10" }));
    valor(await salida(m, { importe: "0.20" }, 6));
    const anulada = valor(await salida(m, { importe: "100.00" }, 7));
    valor(
      await anularElMovimiento(d, ctx(m, 8), {
        claveDeIdempotencia: clave(),
        movimientoId: anulada.movimientoId,
        motivo: "Cargada dos veces",
      }),
    );
    const rubro = String(
      (
        await dueno.query<{ nombre: string }>(
          "select nombre from rubro_de_gasto where empresa_id = $1",
          [m.empresa],
        )
      ).rows[0]?.nombre,
    );
    const leer = async () => {
      const caja = valor(await cargarLaCaja(d, ctx(m, 9), m.sucursal)).cajas[0];
      if (caja?.sesion === null || caja === undefined) throw new Error("sin sesión");
      return caja.sesion;
    };
    const sesion = await leer();
    expect(sesion.totalesPorRubro).toEqual([{ rubro, total: { moneda: "ARS", monto: "0.30" } }]);
    expect(sesion.movimientos.filter((x) => x.rubro === rubro)).toHaveLength(3);
    sinVerRubros = true;
    try {
      const sinNombres = await leer();
      expect(sinNombres.totalesPorRubro).toEqual([]);
      expect(sinNombres.movimientos.every((x) => x.rubro === null)).toBe(true);
    } finally {
      sinVerRubros = false;
    }
  });
});
