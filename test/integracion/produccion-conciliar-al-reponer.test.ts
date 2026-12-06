import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { montarProduccion, type MontajeDeProduccion } from "./produccion-apoyo";
import {
  aLaVez,
  firme,
  nuevoId,
  RONDAS,
  valorDe,
  type EscenarioDeStock,
} from "./stock-casos-apoyo";

/**
 * PRO-1 «Conciliar al reponer» (DEC-PRO-100 a 106), con los casos de uso reales y la base real: al abrir una orden de un producto con saldo teórico, la persona dice cuánto quedó (una cantidad, el 0 incluido,
 * o «No sé»); la diferencia (teórico − contado) sale del stock (de los lotes de vencimiento MÁS LEJANO primero) o, si sobra, entra al lote de vencimiento más próximo; «No sé» no corrige nada; la tanda nueva se suma
 * sobre lo contado. Todo en la MISMA transacción de abrir, una conciliación por orden, con quién, cuándo y la foto del teórico. El ajuste lo hace el sistema con `transformaciones.abrir`, nunca por `ajustar`.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

type Respuesta =
  | Readonly<{ tipo: "CONTADO"; cantidad: string; unidadId: string }>
  | Readonly<{ tipo: "NO_SE" }>
  | undefined;

describe.skipIf(base === null)("producción: conciliar al reponer (PRO-1)", () => {
  let c: MontajeDeProduccion;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarProduccion(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  type P = Awaited<ReturnType<MontajeDeProduccion["panaderia"]>>;
  /** Una panadería con harina y manteca de sobra: la receta rinde 8 y usa 6 de harina y 2 de manteca por tanda. */
  const lista = async (escenario: EscenarioDeStock, harina = "1000", manteca = "500") => {
    const p = await c.panaderia(escenario);
    await c.comprar(escenario, p.origen, p.harina.producto, harina, "1000");
    await c.comprar(escenario, p.origen, p.manteca.producto, manteca, "9000");
    return p;
  };
  const contado = (cantidad: string, unidadId = "KILOGRAMO"): Respuesta => ({
    tipo: "CONTADO",
    cantidad,
    unidadId,
  });
  const NO_SE: Respuesta = { tipo: "NO_SE" };
  const pedido = (
    p: P,
    cantidad: string,
    conciliacion?: Respuesta,
    extra: Record<string, unknown> = {},
  ) => ({
    id: nuevoId(),
    productoId: p.masa.producto,
    cantidad,
    unidadId: "KILOGRAMO",
    depositoId: p.origen,
    depositoDestinoId: p.destino,
    ...(conciliacion === undefined ? {} : { conciliacion }),
    ...extra,
  });
  const abrir = (
    esc: EscenarioDeStock,
    p: P,
    cantidad: string,
    conciliacion?: Respuesta,
    extra: Record<string, unknown> = {},
    quien = esc.operador,
  ) => c.produccion.abrirOrden(quien, pedido(p, cantidad, conciliacion, extra));
  const conciliacionDe = async (ordenId: string) =>
    (
      await c.filas<Record<string, unknown>>(
        "select * from conciliacion_de_tanda where orden_id = $1",
        [ordenId],
      )
    )[0];
  const ajustesDe = (ordenId: string) =>
    c.filas<Record<string, unknown>>(
      "select * from movimiento_de_stock where origen_tipo = 'CONCILIACION_DE_TANDA' and origen_id = $1",
      [ordenId],
    );
  const conLotes = async (esc: EscenarioDeStock, p: P) => {
    c.encenderPerilla("lotes");
    valorDe(
      await c.casos.controlarLote(esc.gerente, {
        productoId: p.masa.producto,
        modo: "LOTE_Y_VENCIMIENTO",
        conCalidad: false,
      }),
    );
  };
  const lotesDeLaMasa = (p: P) =>
    c.filas<{ codigo: string; vence: string | null; existencia: string }>(
      `select l.codigo, l.fecha_de_vencimiento::text as vence, coalesce(s.existencia, 0)::text as existencia
         from lote l left join saldo_de_lote s on s.lote_id = l.id and s.deposito_id = $2
        where l.articulo_id = $1 and not l.es_sin_asignar order by l.codigo`,
      [p.masa.articulo, p.destino],
    );
  const masa = (p: P) => c.existencia(p.destino, p.masa.articulo);
  const conciliaciones = (esc: EscenarioDeStock) =>
    c.contar("select count(*) as n from conciliacion_de_tanda where empresa_id = $1", [
      esc.empresa,
    ]);
  const ordenes = (esc: EscenarioDeStock) =>
    c.contar("select count(*) as n from orden_de_produccion where empresa_id = $1", [esc.empresa]);
  const movimientos = (esc: EscenarioDeStock) =>
    c.contar("select count(*) as n from movimiento_de_stock where empresa_id = $1", [esc.empresa]);

  it("1 · faltante (el ejemplo del dueño): teórico 25, contado 8 ⇒ diferencia 17 «Diferencia de la tanda» (no merma), stock 8, y la tanda de 40 deja 48 (no 65); queda quién, cuándo, teórico, contado y el movimiento", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    valorDe(await abrir(esc, p, "25"));
    expect(await masa(p)).toBe("25.0000");
    const r = valorDe(await abrir(esc, p, "40", contado("8")));
    expect(r).toMatchObject({ yaExistia: false, entroAlStock: true });
    expect(await masa(p)).toBe("48.0000");

    const k = await conciliacionDe(r.ordenId);
    expect(k).toMatchObject({
      producto_id: p.masa.producto,
      articulo_id: p.masa.articulo,
      deposito_id: p.destino,
      unidad_id: "KILOGRAMO",
      respuesta: "CONTADO",
      estado: "CONCILIADA",
      registrada_por: esc.operador.personaId,
    });
    expect(Number(k?.["saldo_teorico"])).toBe(25);
    expect(Number(k?.["cantidad_contada"])).toBe(8);
    expect(Number(k?.["diferencia"])).toBe(17);
    expect((k?.["registrada_en"] as Date).getTime()).toBe(esc.operador.ahora.getTime());
    const o = (
      await c.filas<{ composicion_id: string }>(
        "select composicion_id from orden_de_produccion where id = $1",
        [r.ordenId],
      )
    )[0];
    expect(k?.["composicion_id"]).toBe(o?.composicion_id);

    const ajustes = await ajustesDe(r.ordenId);
    expect(ajustes).toHaveLength(1);
    expect(ajustes[0]).toMatchObject({
      clase: "AJUSTE",
      motivo: "CORRECCION",
      detalle: "Diferencia de la tanda",
      accion: "transformaciones.abrir",
      registrado_por: esc.operador.personaId,
      id: k?.["movimiento_id"],
    });
    expect(JSON.stringify(ajustes)).not.toMatch(/merma/i);
    const renglon = await c.filas<{ cantidad: string }>(
      "select cantidad::text as cantidad from renglon_de_movimiento where movimiento_id = $1",
      [ajustes[0]?.["id"]],
    );
    expect(renglon.map((x) => Number(x.cantidad))).toEqual([-17]);
    // La auditoría de la apertura dice qué se concilió.
    const auditada = (await c.auditoria(esc.empresa, "ORDEN_DE_PRODUCCION_ABIERTA")).find(
      (a) => a["entidad_id"] === r.ordenId,
    );
    expect(auditada?.["despues"]).toMatchObject({
      conciliacion: {
        respuesta: "CONTADO",
        estado: "CONCILIADA",
        movimientoId: k?.["movimiento_id"],
      },
    });
  });

  it("2 · el cero verificado cierra el faltante completo y NO es «No sé»", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    valorDe(await abrir(esc, p, "25"));
    const r = valorDe(await abrir(esc, p, "40", contado("0")));
    const k = await conciliacionDe(r.ordenId);
    expect(k).toMatchObject({ respuesta: "CONTADO", estado: "CONCILIADA" });
    expect(Number(k?.["cantidad_contada"])).toBe(0);
    expect(Number(k?.["diferencia"])).toBe(25);
    expect(await masa(p)).toBe("40.0000");
    expect(await ajustesDe(r.ordenId)).toHaveLength(1);
  });

  it("3 · contado igual al teórico: sin movimiento de stock, conciliación con diferencia 0", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    valorDe(await abrir(esc, p, "25"));
    const r = valorDe(await abrir(esc, p, "40", contado("25")));
    const k = await conciliacionDe(r.ordenId);
    expect(k).toMatchObject({ respuesta: "CONTADO", estado: "CONCILIADA", movimiento_id: null });
    expect(Number(k?.["diferencia"])).toBe(0);
    expect(await ajustesDe(r.ordenId)).toHaveLength(0);
    expect(await masa(p)).toBe("65.0000");
  });

  it("4 · excedente sin control de lote: se registra como inconsistencia «Más de lo esperado» y el stock sube a lo contado", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    valorDe(await abrir(esc, p, "25"));
    const r = valorDe(await abrir(esc, p, "40", contado("30")));
    const k = await conciliacionDe(r.ordenId);
    expect(k).toMatchObject({ respuesta: "CONTADO", estado: "CONCILIADA" });
    expect(Number(k?.["diferencia"])).toBe(-5);
    const ajustes = await ajustesDe(r.ordenId);
    expect(ajustes).toHaveLength(1);
    expect(ajustes[0]).toMatchObject({ clase: "AJUSTE", detalle: "Más de lo esperado" });
    expect(await masa(p)).toBe("70.0000");
  });

  it("4b · excedente con lotes: entra al lote de vencimiento MÁS CERCANO que exista, sin crear lote ni fecha (la tanda nueva entra con su OP-<n>)", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    await conLotes(esc, p);
    valorDe(await abrir(esc, p, "10", undefined, { vence: "2027-12-10" })); // lote A: 10
    valorDe(await abrir(esc, p, "15", contado("10"), { vence: "2027-12-20" })); // lote B: 15
    const antes = await lotesDeLaMasa(p);
    expect(antes.map((l) => [l.vence, Number(l.existencia)])).toEqual([
      ["2027-12-10", 10],
      ["2027-12-20", 15],
    ]);
    // Teórico 25, se cuentan 30: sobran 5 y van al lote que vence primero (A).
    const r = valorDe(await abrir(esc, p, "20", contado("30"), { vence: "2028-01-05" }));
    const despues = await lotesDeLaMasa(p);
    expect(despues.map((l) => [l.vence, Number(l.existencia)])).toEqual([
      ["2027-12-10", 15],
      ["2027-12-20", 15],
      ["2028-01-05", 20],
    ]);
    expect(despues).toHaveLength(antes.length + 1);
    expect(despues.map((l) => l.codigo).slice(0, 2)).toEqual(antes.map((l) => l.codigo));
    expect(await masa(p)).toBe("50.0000");
    expect(await conciliacionDe(r.ordenId)).toMatchObject({ estado: "CONCILIADA" });
  });

  it("4c · excedente con control de lote y sin lote donde entrar: queda registrado como inconsistencia, SIN tocar el stock ni inventar un lote (estado PENDIENTE)", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    valorDe(await abrir(esc, p, "25")); // entra sin control de lote: todo el saldo queda sin identificar
    await conLotes(esc, p);
    const lotesAntes = (await lotesDeLaMasa(p)).length;
    const r = valorDe(await abrir(esc, p, "40", contado("30"), { vence: "2027-12-10" }));
    const k = await conciliacionDe(r.ordenId);
    expect(k).toMatchObject({ respuesta: "CONTADO", estado: "PENDIENTE", movimiento_id: null });
    expect(Number(k?.["diferencia"])).toBe(-5);
    expect(await ajustesDe(r.ordenId)).toHaveLength(0);
    expect(await masa(p)).toBe("65.0000");
    expect((await lotesDeLaMasa(p)).length).toBe(lotesAntes + 1);
  });

  it("5 · «No sé»: no se escribe ningún movimiento, la conciliación queda PENDIENTE con la diferencia VACÍA (no 0), la orden se abre igual y la próxima concilia contra el teórico vigente", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    valorDe(await abrir(esc, p, "25"));
    const r = valorDe(await abrir(esc, p, "40", NO_SE));
    expect(r).toMatchObject({ yaExistia: false, entroAlStock: true });
    const k = await conciliacionDe(r.ordenId);
    expect(k).toMatchObject({
      respuesta: "NO_SE",
      estado: "PENDIENTE",
      cantidad_contada: null,
      diferencia: null,
      movimiento_id: null,
    });
    expect(Number(k?.["saldo_teorico"])).toBe(25);
    expect(await ajustesDe(r.ordenId)).toHaveLength(0);
    expect(await masa(p)).toBe("65.0000");
    // La próxima mira el teórico vigente (65, con lo pendiente) y la respuesta lo resuelve.
    const s = valorDe(await abrir(esc, p, "40", contado("20")));
    const k2 = await conciliacionDe(s.ordenId);
    expect(Number(k2?.["saldo_teorico"])).toBe(65);
    expect(Number(k2?.["diferencia"])).toBe(45);
    expect(await masa(p)).toBe("60.0000");
  });

  it("6 · no bloquea: sin responder (con saldo teórico) la orden se abre y queda como «No sé»; con saldo cero o sin saldo no se pregunta ni se guarda nada, aunque venga una respuesta", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    const primera = valorDe(await abrir(esc, p, "25", contado("99")));
    expect(await conciliacionDe(primera.ordenId)).toBeUndefined(); // sin saldo teórico: no se pregunta
    expect(await masa(p)).toBe("25.0000");
    const sin = valorDe(await abrir(esc, p, "10"));
    expect(await conciliacionDe(sin.ordenId)).toMatchObject({
      respuesta: "NO_SE",
      estado: "PENDIENTE",
    });
    // Saldo teórico cero: se saca todo el elaborado por una salida manual y la apertura no pregunta.
    valorDe(
      await c.casos.registrarSalida(esc.gerente, {
        clave: nuevoId(),
        depositoId: p.destino,
        motivo: "OTRA_SALIDA",
        renglones: [{ productoId: p.masa.producto, cantidad: "35", unidadId: "KILOGRAMO" }],
      }),
    );
    expect(await masa(p)).toBe("0.0000");
    const cero = valorDe(await abrir(esc, p, "10", contado("3")));
    expect(await conciliacionDe(cero.ordenId)).toBeUndefined();
    expect(await ajustesDe(cero.ordenId)).toHaveLength(0);
    expect(await masa(p)).toBe("10.0000");
  });

  it("6b · una respuesta inválida se rechaza con motivo corregible y NO abre nada; g↔kg se convierte y unidad↔gramo se rechaza", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    valorDe(await abrir(esc, p, "25"));
    const antes = { ordenes: await ordenes(esc), movimientos: await movimientos(esc) };
    const invalidas: readonly [unknown, string][] = [
      [contado("abc"), "CONCILIACION_INVALIDA"],
      [contado("-1"), "CONCILIACION_INVALIDA"],
      [contado(""), "CONCILIACION_INVALIDA"],
      [contado("1.23456"), "CONCILIACION_INVALIDA"],
      [contado("8", "BARRIL"), "CONCILIACION_INVALIDA"],
      [{ tipo: "CONTADO", cantidad: 8, unidadId: "KILOGRAMO" }, "CONCILIACION_INVALIDA"],
      [{ tipo: "CONTADO", unidadId: "KILOGRAMO" }, "CONCILIACION_INVALIDA"],
      [{ tipo: "TAL_VEZ" }, "CONCILIACION_INVALIDA"],
      ["no sé", "CONCILIACION_INVALIDA"],
      [[], "CONCILIACION_INVALIDA"],
      [contado("8", "UNIDAD"), "UNIDAD_DE_LA_CONCILIACION"],
      [contado("8", "LITRO"), "UNIDAD_DE_LA_CONCILIACION"],
    ];
    for (const [respuesta, error] of invalidas) {
      expect(await abrir(esc, p, "40", respuesta as Respuesta), JSON.stringify(respuesta)).toEqual({
        ok: false,
        error,
      });
    }
    expect({ ordenes: await ordenes(esc), movimientos: await movimientos(esc) }).toEqual(antes);
    expect(await masa(p)).toBe("25.0000");
    // 8000 g son 8 kg.
    const r = valorDe(await abrir(esc, p, "40", contado("8000", "GRAMO")));
    expect(Number((await conciliacionDe(r.ordenId))?.["cantidad_contada"])).toBe(8);
    expect(await masa(p)).toBe("48.0000");
  });

  it("7 · lotes: A vence 10/12 con 10 y B vence 20/12 con 15; contado 8 de 25 ⇒ la diferencia (17) sale primero de B (15) y 2 de A; el remanente (8) queda con A y su vencimiento; ningún lote se mezcla", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    await conLotes(esc, p);
    valorDe(await abrir(esc, p, "10", undefined, { vence: "2027-12-10" }));
    valorDe(await abrir(esc, p, "15", contado("10"), { vence: "2027-12-20" }));
    const r = valorDe(await abrir(esc, p, "40", contado("8"), { vence: "2028-02-01" }));
    const lotes = await lotesDeLaMasa(p);
    expect(lotes.map((l) => [l.vence, Number(l.existencia)])).toEqual([
      ["2027-12-10", 8],
      ["2027-12-20", 0],
      ["2028-02-01", 40],
    ]);
    expect(lotes.map((l) => l.codigo).filter((x) => x.startsWith("OP-"))).toHaveLength(3);
    expect(await masa(p)).toBe("48.0000");
    const k = await conciliacionDe(r.ordenId);
    expect(Number(k?.["diferencia"])).toBe(17);
  });

  it("7b · un lote sin vencimiento no es «el más lejano»: la diferencia sale primero del que tiene fecha más lejana y el sin fecha queda para el final", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    valorDe(await abrir(esc, p, "25")); // sin control de lote: va al «sin asignar»
    c.encenderPerilla("lotes");
    valorDe(
      await c.casos.controlarLote(esc.gerente, {
        productoId: p.masa.producto,
        modo: "LOTE_Y_VENCIMIENTO",
        conCalidad: false,
      }),
    );
    valorDe(await abrir(esc, p, "10", contado("25"), { vence: "2027-12-10" }));
    // Hay 25 sin identificar y 10 con fecha: contado 30 de 35 ⇒ sale 5; los lotes reales con saldo van antes que el «sin asignar».
    const r = valorDe(await abrir(esc, p, "1", contado("30"), { vence: "2028-03-01" }));
    const lotes = await lotesDeLaMasa(p);
    expect(lotes.find((l) => l.vence === "2027-12-10")?.existencia).toBe("5.0000");
    expect(Number((await conciliacionDe(r.ordenId))?.["diferencia"])).toBe(5);
  });

  it("8 · idempotencia: el doble clic (mismo id) deja UNA orden, UNA conciliación y UN ajuste; reenviar con OTRA respuesta y el mismo id es ID_REUTILIZADO y no pisa nada", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    valorDe(await abrir(esc, p, "25"));
    const dato = pedido(p, "40", contado("8"));
    const a = valorDe(await c.produccion.abrirOrden(esc.operador, dato));
    const b = valorDe(await c.produccion.abrirOrden(esc.operador, dato));
    expect(b).toMatchObject({ ordenId: a.ordenId, yaExistia: true });
    expect(await ajustesDe(a.ordenId)).toHaveLength(1);
    expect(await masa(p)).toBe("48.0000");
    const otra = await c.produccion.abrirOrden(esc.operador, {
      ...dato,
      conciliacion: contado("10"),
    });
    expect(otra).toEqual({ ok: false, error: "ID_REUTILIZADO" });
    const sinRespuesta = await c.produccion.abrirOrden(esc.operador, {
      ...dato,
      conciliacion: undefined,
    });
    expect(sinRespuesta).toEqual({ ok: false, error: "ID_REUTILIZADO" });
    const noSe = await c.produccion.abrirOrden(esc.operador, { ...dato, conciliacion: NO_SE });
    expect(noSe).toEqual({ ok: false, error: "ID_REUTILIZADO" });
    const k = await conciliacionDe(a.ordenId);
    expect(Number(k?.["cantidad_contada"])).toBe(8);
    expect(await conciliaciones(esc)).toBe(1);
    expect(await masa(p)).toBe("48.0000");
  });

  it("9 · concurrencia (a): dos personas abren la MISMA orden a la vez ⇒ una sola orden, una conciliación, un ajuste", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda += 1) {
      const esc = await c.escenario();
      const p = await lista(esc);
      valorDe(await abrir(esc, p, "25"));
      const dato = pedido(p, "40", contado("8"));
      const rs = await aLaVez(
        c,
        [
          () => firme(() => c.produccion.abrirOrden(esc.operador, dato)),
          () => firme(() => c.produccion.abrirOrden(esc.gerente, dato)),
        ],
        ronda,
      );
      expect(
        rs.every((r) => r.ok),
        JSON.stringify(rs),
      ).toBe(true);
      expect(rs.map((r) => (r.ok ? r.valor.yaExistia : null)).sort()).toEqual([false, true]);
      expect(await ordenes(esc)).toBe(2);
      expect(await conciliaciones(esc)).toBe(1);
      expect(await ajustesDe(dato.id)).toHaveLength(1);
      expect(await masa(p)).toBe("48.0000");
    }
  });

  it("9b · concurrencia (b): dos órdenes DISTINTAS del mismo producto a la vez concilian cada una contra el teórico que lee BAJO la cerradura (la segunda ve el ajuste y la tanda de la primera); el saldo nunca queda negativo", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda += 1) {
      const esc = await c.escenario();
      const p = await lista(esc);
      valorDe(await abrir(esc, p, "25"));
      const a = pedido(p, "40", contado("8"));
      const b = pedido(p, "40", contado("8"));
      const rs = await aLaVez(
        c,
        [
          () => firme(() => c.produccion.abrirOrden(esc.operador, a)),
          () => firme(() => c.produccion.abrirOrden(esc.gerente, b)),
        ],
        ronda,
      );
      expect(
        rs.every((r) => r.ok),
        JSON.stringify(rs),
      ).toBe(true);
      const ks = await c.filas<{ saldo_teorico: string; diferencia: string; estado: string }>(
        "select saldo_teorico::text, diferencia::text, estado from conciliacion_de_tanda where empresa_id = $1 order by saldo_teorico",
        [esc.empresa],
      );
      // La primera en tomar la cerradura ve 25; la segunda ve 48 (8 contados + 40 de la tanda) y concilia contra eso.
      expect(ks.map((k) => Number(k.saldo_teorico))).toEqual([25, 48]);
      expect(ks.map((k) => Number(k.diferencia))).toEqual([17, 40]);
      expect(ks.every((k) => k.estado === "CONCILIADA")).toBe(true);
      expect(await masa(p)).toBe("48.0000");
      const negativos = await c.contar(
        "select count(*) as n from saldo_de_stock where empresa_id = $1 and existencia < 0 and articulo_id = $2",
        [esc.empresa, p.masa.articulo],
      );
      expect(negativos).toBe(0);
    }
  });

  it("10 · nunca negativo ni constancia de negativo: ninguna respuesta deja el saldo del elaborado bajo cero y el ajuste no genera excepciones de existencia negativa", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    valorDe(await abrir(esc, p, "25"));
    for (const respuesta of [contado("0"), contado("25"), NO_SE, contado("3")]) {
      const r = valorDe(await abrir(esc, p, "2", respuesta));
      expect(Number(await masa(p))).toBeGreaterThanOrEqual(0);
      const ajustes = await ajustesDe(r.ordenId);
      for (const a of ajustes) {
        const constancias = (await c.auditoria(esc.empresa, "CONTROL_EXCEPCION")).filter(
          (x) => x["entidad_id"] === a["id"],
        );
        expect(constancias).toHaveLength(0);
      }
    }
  });

  it("11 · aislamiento: la conciliación de una empresa no se ve ni se usa desde otra", async () => {
    const a = await c.escenario();
    const b = await c.escenario();
    const p = await lista(a);
    valorDe(await abrir(a, p, "25"));
    const r = valorDe(await abrir(a, p, "40", contado("8")));
    type TxConConciliaciones = {
      conciliacionesDeTanda: { porOrden: (e: string, o: string) => Promise<unknown> };
    };
    const leer = async (quien: EscenarioDeStock, empresa: string) => {
      const leida = await c.entorno.ejecutar({ contexto: quien.gerente }, async (tx) => ({
        ok: true as const,
        valor: await (tx as never as TxConConciliaciones).conciliacionesDeTanda.porOrden(
          empresa,
          r.ordenId,
        ),
      }));
      return leida.ok ? leida.valor : "ERROR";
    };
    expect(await leer(a, a.empresa)).toMatchObject({ respuesta: "CONTADO" });
    const desdeB = await leer(b, b.empresa);
    expect(desdeB).toBeNull();
    // El mismo id de otra empresa no repite ni toca la de la primera.
    const pb = await lista(b);
    const ajena = await c.produccion.abrirOrden(b.gerente, {
      ...pedido(pb, "5"),
      id: r.ordenId,
    });
    // El id es global: no «repite» la orden ajena ni la conciliación de la otra empresa (no es una repetición suya).
    expect(ajena.ok && ajena.valor.yaExistia).not.toBe(true);
    expect(await conciliaciones(a)).toBe(1);
    expect(await conciliaciones(b)).toBe(0);
  });

  it("12 · permisos: operador, gerente y administrador abren y concilian; quien no tiene `transformaciones.abrir` no (SIN_PERMISO); el ajuste NO existe como acción separada que alguien pueda llamar", async () => {
    const esc = await c.escenario();
    const p = await lista(esc, "2000", "1000");
    valorDe(await abrir(esc, p, "25"));
    for (const quien of [esc.operador, esc.gerente, esc.administrador]) {
      const r = valorDe(await abrir(esc, p, "5", contado("1"), {}, quien));
      expect(await conciliacionDe(r.ordenId)).toMatchObject({ registrada_por: quien.personaId });
    }
    // Sin el permiso: una persona de otra empresa (sin membresía en esta) no abre.
    const ajeno = await c.escenario();
    expect(await abrir(esc, p, "5", contado("1"), {}, ajeno.gerente)).toMatchObject({ ok: false });
    // El ajuste de la conciliación no se llama por separado: ni producción ni stock lo exponen.
    expect(Object.keys(c.produccion).sort()).toEqual(
      Object.keys(c.produccion)
        .filter((k) => !/concilia/i.test(k))
        .sort(),
    );
    expect(Object.keys(c.casos).filter((k) => /concilia/i.test(k))).toEqual([]);
  });

  it("13 · atomicidad: si falla el ajuste (o guardar la conciliación) a mitad, no queda NADA: ni orden, ni conciliación, ni movimiento", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    valorDe(await abrir(esc, p, "25"));
    const antes = {
      ordenes: await ordenes(esc),
      movimientos: await movimientos(esc),
      conciliaciones: await conciliaciones(esc),
      masa: await masa(p),
      harina: await c.existencia(p.origen, p.harina.articulo),
    };
    const sinConciliacion = c.casosConFalla((tx: never) => ({
      conciliacionesDeTanda: {
        ...(tx as { conciliacionesDeTanda: object }).conciliacionesDeTanda,
        insertar: () => {
          throw new Error("falla inyectada al guardar la conciliación");
        },
      },
    }));
    await expect(
      sinConciliacion.abrirOrden(esc.operador, pedido(p, "40", contado("8"))),
    ).rejects.toThrow(/falla inyectada/);
    expect({
      ordenes: await ordenes(esc),
      movimientos: await movimientos(esc),
      conciliaciones: await conciliaciones(esc),
      masa: await masa(p),
      harina: await c.existencia(p.origen, p.harina.articulo),
    }).toEqual(antes);
    // Falla DESPUÉS de la conciliación (al consumir los ingredientes): el ajuste tampoco queda.
    const sinConsumo = c.casosConFalla((tx: never) => ({
      ordenesDeProduccion: {
        ...(tx as { ordenesDeProduccion: object }).ordenesDeProduccion,
        cargarReal: () => {
          throw new Error("falla inyectada después del ajuste");
        },
      },
    }));
    await expect(
      sinConsumo.abrirOrden(esc.operador, pedido(p, "40", contado("8"))),
    ).rejects.toThrow(/falla inyectada/);
    expect({
      ordenes: await ordenes(esc),
      movimientos: await movimientos(esc),
      conciliaciones: await conciliaciones(esc),
      masa: await masa(p),
      harina: await c.existencia(p.origen, p.harina.articulo),
    }).toEqual(antes);
  });

  it("13b · anular una orden que concilió devuelve los ingredientes y saca la tanda, pero NO deshace la cuenta: lo contado queda, y la conciliación y su ajuste siguen (el operador no anula)", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    valorDe(await abrir(esc, p, "25"));
    const r = valorDe(await abrir(esc, p, "40", contado("8")));
    expect(await masa(p)).toBe("48.0000");
    expect(
      await c.produccion.anularOrden(esc.operador, {
        ordenId: r.ordenId,
        motivo: "Error de carga",
      }),
    ).toEqual({ ok: false, error: "SIN_PERMISO" });
    valorDe(
      await c.produccion.anularOrden(esc.gerente, { ordenId: r.ordenId, motivo: "Error de carga" }),
    );
    // Sale la tanda de 40; queda lo contado (8): el ajuste de la conciliación es un hecho del conteo, no de la orden.
    expect(await masa(p)).toBe("8.0000");
    expect(await conciliacionDe(r.ordenId)).toMatchObject({
      respuesta: "CONTADO",
      estado: "CONCILIADA",
    });
    expect(await ajustesDe(r.ordenId)).toHaveLength(1);
    expect(await conciliaciones(esc)).toBe(1);
  });

  it("14 · la conciliación no se puede cambiar ni borrar (solo inserción), ni siquiera con el rol dueño", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    valorDe(await abrir(esc, p, "25"));
    const r = valorDe(await abrir(esc, p, "40", NO_SE));
    await expect(
      c.filas("update conciliacion_de_tanda set respuesta = 'CONTADO' where orden_id = $1", [
        r.ordenId,
      ]),
    ).rejects.toThrow();
    await expect(
      c.filas("delete from conciliacion_de_tanda where orden_id = $1", [r.ordenId]),
    ).rejects.toThrow();
    expect(await conciliacionDe(r.ordenId)).toMatchObject({ respuesta: "NO_SE" });
  });
});
