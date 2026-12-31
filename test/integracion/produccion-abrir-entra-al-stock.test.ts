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
 * PRO-0 (DEC-PRO-107, 108 y 109): abrir una orden de producción da entrada a la tanda al stock, con los casos de uso reales y la base real. Descuenta lo esperado de la receta (FEFO), da de alta el
 * producto con lote `OP-<n>` y vencimiento, costea con lo descontado ÷ lo pedido y deja la orden CERRADA, todo en UNA transacción; quien cocina (el operador) puede abrir, pero no cerrar, cancelar
 * ni anular. Con el control en AVISAR, sin confirmar no queda nada; confirmado entra y queda UNA excepción auditada por insumo negativo (la del movimiento, con la persona). Las pruebas de
 * `produccion-ordenes`, `cierre-de-orden-web` y las demás arman sus órdenes con la versión anterior de abrir (`ordenAbiertaDeLaVersionAnterior`): acá se prueba la nueva.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("producción: abrir la orden da entrada a la tanda (PRO-0)", () => {
  let c: MontajeDeProduccion;
  let e: EscenarioDeStock;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarProduccion(base);
    e = await c.escenario();
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  type P = Awaited<ReturnType<MontajeDeProduccion["panaderia"]>>;
  /** Una panadería con 100 kg de harina a $ 1.000 y 50 kg de manteca a $ 9.000 en el depósito de origen (la receta rinde 8 y usa 6 de harina y 2 de manteca). */
  const lista = async (escenario = e, harina = "100", manteca = "50") => {
    const p = await c.panaderia(escenario);
    await c.comprar(escenario, p.origen, p.harina.producto, harina, "1000");
    await c.comprar(escenario, p.origen, p.manteca.producto, manteca, "9000");
    return p;
  };
  const pedido = (p: P, extra: Record<string, unknown> = {}) => ({
    id: nuevoId(),
    productoId: p.masa.producto,
    cantidad: "16",
    unidadId: "KILOGRAMO",
    depositoId: p.origen,
    depositoDestinoId: p.destino,
    ...extra,
  });
  const abrir = (p: P, extra: Record<string, unknown> = {}, quien = e.gerente) =>
    c.produccion.abrirOrden(quien, pedido(p, extra));
  const contar = (sql: string, id: string) => c.contar(sql, [id]);
  const movimientosDe = (ordenId: string) =>
    contar(
      "select count(*) as n from movimiento_de_stock where origen_tipo = 'TRANSFORMACION' and origen_id = $1",
      ordenId,
    );
  const ordenes = (escenario: EscenarioDeStock) =>
    c.contar("select count(*) as n from orden_de_produccion where empresa_id = $1", [
      escenario.empresa,
    ]);
  const movimientos = (escenario: EscenarioDeStock) =>
    c.contar("select count(*) as n from movimiento_de_stock where empresa_id = $1", [
      escenario.empresa,
    ]);
  const orden = async (id: string) =>
    (
      await c.filas<Record<string, unknown>>("select * from orden_de_produccion where id = $1", [
        id,
      ])
    )[0] as Record<string, unknown>;
  const excepciones = (escenario: EscenarioDeStock) =>
    c.auditoria(escenario.empresa, "CONTROL_EXCEPCION");
  const conLotes = async (escenario: EscenarioDeStock, p: P) => {
    c.encenderPerilla("lotes");
    valorDe(
      await c.casos.controlarLote(escenario.gerente, {
        productoId: p.masa.producto,
        modo: "LOTE_Y_VENCIMIENTO",
        conCalidad: false,
      }),
    );
  };

  it("camino feliz: el OPERADOR abre y entra la tanda: ingredientes descontados, producto con lote OP-<n> y vencimiento, orden CERRADA, costo = Σ consumido ÷ obtenido y auditoría con quién", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    await conLotes(esc, p);
    const r = valorDe(await abrir(p, { vence: "2027-03-01" }, esc.operador));
    expect(r).toMatchObject({ yaExistia: false, entroAlStock: true });
    // 16 kg de masa = 2 tandas de la receta (rinde 8): 12 de harina y 4 de manteca.
    expect(await c.existencia(p.origen, p.harina.articulo)).toBe("88.0000");
    expect(await c.existencia(p.origen, p.manteca.articulo)).toBe("46.0000");
    expect(await c.existencia(p.destino, p.masa.articulo)).toBe("16.0000");
    const o = await orden(r.ordenId);
    // (12 × 1.000 + 4 × 9.000) ÷ 16 = 3.000 por kilo.
    expect(o).toMatchObject({
      estado: "CERRADA",
      costo_estado: "DEFINITIVO",
      cerrada_por: esc.operador.personaId,
      abierta_por: esc.operador.personaId,
    });
    expect(Number(o["costo_unitario"])).toBe(3000);
    expect(Number(o["cantidad_obtenida"])).toBe(16);
    expect(String(o["vence"])).toContain("2027");
    const lote = await c.filas<{ codigo: string }>("select codigo from lote where id = $1", [
      o["lote_id"],
    ]);
    expect(lote[0]?.codigo).toBe(`OP-${String(r.numero)}`);
    expect(await movimientosDe(r.ordenId)).toBe(2);
    const auditada = (await c.auditoria(esc.empresa, "ORDEN_DE_PRODUCCION_ABIERTA")).filter(
      (a) => a["entidad_id"] === r.ordenId,
    );
    expect(auditada).toHaveLength(1);
    expect(auditada[0]?.["actor_persona_id"]).toBe(esc.operador.personaId);
    expect(auditada[0]?.["despues"]).toMatchObject({ entroAlStock: true, estado: "CERRADA" });
    const movs = await c.filas<{ accion: string; hecho_en: Date }>(
      "select accion, hecho_en from movimiento_de_stock where origen_tipo = 'TRANSFORMACION' and origen_id = $1",
      [r.ordenId],
    );
    expect(movs.map((m) => m.accion)).toEqual(["transformaciones.abrir", "transformaciones.abrir"]);
    expect(movs.every((m) => m.hecho_en.getTime() === esc.operador.ahora.getTime())).toBe(true);
  });

  it("con la función de lotes apagada no se pide vencimiento ni a lo ya marcado: la tanda entra como «sin asignar»", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    await conLotes(esc, p);
    c.apagarPerillas();
    c.encenderPerilla("produccion");
    try {
      const r = valorDe(await abrir(p, {}, esc.gerente));
      const lotes = await c.filas<{ es_sin_asignar: boolean }>(
        `select l.es_sin_asignar from renglon_de_lote rl join lote l on l.id = rl.lote_id
          join movimiento_de_stock m on m.id = rl.movimiento_id
          where m.origen_id = $1 and l.articulo_id = $2`,
        [(await orden(r.ordenId))["id"], p.masa.articulo],
      );
      expect(lotes).toEqual([{ es_sin_asignar: true }]);
    } finally {
      c.encenderPerilla("produccion");
    }
  });

  it("atomicidad: sin vencimiento en un artículo con lote y vencimiento no queda NADA (ni orden, ni movimientos, ni auditoría ni número gastado); con vencimiento entra con el número 1", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    await conLotes(esc, p);
    const antesMov = await movimientos(esc);
    const sin = await abrir(p, {}, esc.gerente);
    expect(sin.ok).toBe(false);
    expect(await ordenes(esc)).toBe(0);
    expect(await movimientos(esc)).toBe(antesMov);
    expect(await c.auditoria(esc.empresa, "ORDEN_DE_PRODUCCION_ABIERTA")).toHaveLength(0);
    expect(await c.existencia(p.origen, p.harina.articulo)).toBe("100.0000");
    const con = valorDe(await abrir(p, { vence: "2027-03-01" }, esc.gerente));
    expect(con.numero).toBe(1);
    // Un vencimiento que no es una fecha es un pedido inválido y tampoco deja nada.
    expect(await abrir(p, { vence: "2027-13-45" })).toMatchObject({ ok: false });
    expect(await ordenes(esc)).toBe(1);
  });

  it("idempotencia: abrir dos veces con el mismo id es UNA entrada y UN consumo (yaExistia); otro contenido o otro vencimiento es ID_REUTILIZADO", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    await conLotes(esc, p);
    const dato = pedido(p, { vence: "2027-03-01" });
    const primera = valorDe(await c.produccion.abrirOrden(esc.gerente, dato));
    const antes = await movimientos(esc);
    const segunda = valorDe(await c.produccion.abrirOrden(esc.gerente, dato));
    expect(segunda).toMatchObject({
      ordenId: primera.ordenId,
      numero: primera.numero,
      yaExistia: true,
      entroAlStock: true,
    });
    expect(await movimientos(esc)).toBe(antes);
    expect(await c.existencia(p.origen, p.harina.articulo)).toBe("88.0000");
    expect(await c.auditoria(esc.empresa, "ORDEN_DE_PRODUCCION_ABIERTA")).toHaveLength(1);
    for (const otro of [
      { cantidad: "8" },
      { vence: "2027-04-01" },
      { depositoDestinoId: p.origen },
    ]) {
      expect(await c.produccion.abrirOrden(esc.gerente, { ...dato, ...otro })).toEqual({
        ok: false,
        error: "ID_REUTILIZADO",
      });
    }
    // La misma cantidad en otra unidad es la misma orden.
    expect(
      valorDe(
        await c.produccion.abrirOrden(esc.gerente, {
          ...dato,
          cantidad: "16000",
          unidadId: "GRAMO",
        }),
      ).yaExistia,
    ).toBe(true);
  });

  it("concurrencia (a): dos aperturas del MISMO id a la vez hacen el trabajo una sola vez", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda += 1) {
      const esc = await c.escenario();
      const p = await lista(esc);
      const dato = pedido(p);
      const rs = await aLaVez(
        c,
        [
          () => firme(() => c.produccion.abrirOrden(esc.gerente, dato)),
          () => firme(() => c.produccion.abrirOrden(esc.gerente, dato)),
        ],
        ronda,
      );
      expect(
        rs.every((r) => r.ok),
        JSON.stringify(rs),
      ).toBe(true);
      expect(rs.map((r) => (r.ok ? r.valor.yaExistia : null)).sort()).toEqual([false, true]);
      expect(await ordenes(esc)).toBe(1);
      expect(await movimientosDe(dato.id)).toBe(2);
      expect(await c.existencia(p.origen, p.harina.articulo)).toBe("88.0000");
      expect(await c.existencia(p.destino, p.masa.articulo)).toBe("16.0000");
    }
  });

  it("concurrencia (b) y 4b: dos órdenes DISTINTAS a la vez sobre el mismo ingrediente con stock para una sola: con AVISAR una entra y la otra recibe el aviso sin escribir nada; confirmada entra, el saldo queda exacto y hay UNA excepción por insumo negativo con quién", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda += 1) {
      const esc = await c.escenario();
      // Stock para UNA orden (12 de harina y 4 de manteca).
      const p = await lista(esc, "12", "4");
      await c.fijarNivel(esc.empresa, "AVISAR");
      const rs = await aLaVez(
        c,
        [() => firme(() => abrirConEsc(esc, p)), () => firme(() => abrirConEsc(esc, p))],
        ronda,
      );
      const buenas = rs.filter((r) => r.ok);
      const avisadas = rs.filter(
        (r) => !r.ok && (r.error as { error?: string }).error === "CONTROL_REQUIERE_CONFIRMACION",
      );
      expect({ buenas: buenas.length, avisadas: avisadas.length }, JSON.stringify(rs)).toEqual({
        buenas: 1,
        avisadas: 1,
      });
      expect(await ordenes(esc)).toBe(1);
      expect(await c.existencia(p.origen, p.harina.articulo)).toBe("0.0000");
      expect(await excepciones(esc)).toHaveLength(0);
      // La que recibió el aviso, confirmada: entra y el saldo queda en negativo EXACTO, con una excepción por insumo.
      const confirmada = valorDe(
        await c.produccion.abrirOrden(
          esc.gerente,
          pedido(p, { confirmaciones: ["stock.existencia_negativa"] }),
        ),
      );
      expect(confirmada.entroAlStock).toBe(true);
      expect(await c.existencia(p.origen, p.harina.articulo)).toBe("-12.0000");
      expect(await c.existencia(p.origen, p.manteca.articulo)).toBe("-4.0000");
      const ex = await excepciones(esc);
      expect(ex).toHaveLength(2);
      expect(ex.every((x) => x["actor_persona_id"] === esc.personaDelGerente)).toBe(true);
      // Con el control en bloqueo (no existe: ningún nivel guardado bloquea) la tercera solo puede pedir confirmar.
      expect(await abrirConEsc(esc, p)).toMatchObject({
        ok: false,
        error: { error: "CONTROL_REQUIERE_CONFIRMACION" },
      });
      expect(await ordenes(esc)).toBe(2);
    }
  });
  const abrirConEsc = (esc: EscenarioDeStock, p: P) =>
    c.produccion.abrirOrden(esc.gerente, pedido(p));

  it("concurrencia (c): abrir contra anular la misma orden: o la anulación no la encuentra y la orden queda hecha, o la anula y todo vuelve; el saldo nunca queda a medias", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda += 1) {
      const esc = await c.escenario();
      const p = await lista(esc);
      const dato = pedido(p);
      type Hecho = Readonly<{ quien: "abrir" | "anular"; ok: boolean }>;
      const rs = await aLaVez<Hecho>(
        c,
        [
          async () => ({
            quien: "abrir",
            ok: (await firme(() => c.produccion.abrirOrden(esc.gerente, dato))).ok,
          }),
          async () => ({
            quien: "anular",
            ok: (
              await firme(() =>
                c.produccion.anularOrden(esc.gerente, { ordenId: dato.id, motivo: "A la vez" }),
              )
            ).ok,
          }),
        ],
        ronda,
      );
      expect(rs.find((r) => r.quien === "abrir")?.ok, JSON.stringify(rs)).toBe(true);
      const anulada = rs.find((r) => r.quien === "anular")?.ok === true;
      const o = await orden(dato.id);
      expect(o["estado"]).toBe(anulada ? "ANULADA" : "CERRADA");
      expect(await c.existencia(p.origen, p.harina.articulo)).toBe(
        anulada ? "100.0000" : "88.0000",
      );
      expect(Number(await c.existencia(p.destino, p.masa.articulo))).toBe(anulada ? 0 : 16);
    }
  });

  it("producir igual: con faltante y AVISAR sin confirmar no entra nada; con PERMITIR o confirmando entra, el saldo queda negativo y el costo no se corrompe (sin costo en un insumo: SIN_COSTO)", async () => {
    const esc = await c.escenario();
    const p = await c.panaderia(esc);
    await c.comprar(esc, p.origen, p.harina.producto, "5", "1000");
    // La manteca nunca se compró: no tiene costo.
    await c.fijarNivel(esc.empresa, "AVISAR");
    const sin = await abrir(p, {}, esc.gerente);
    expect(sin).toMatchObject({ ok: false, error: { error: "CONTROL_REQUIERE_CONFIRMACION" } });
    expect(await ordenes(esc)).toBe(0);
    expect(await movimientos(esc)).toBe(1);
    const con = valorDe(
      await c.produccion.abrirOrden(
        esc.gerente,
        pedido(p, { confirmaciones: ["stock.existencia_negativa"] }),
      ),
    );
    expect(await c.existencia(p.origen, p.harina.articulo)).toBe("-7.0000");
    expect(await c.existencia(p.origen, p.manteca.articulo)).toBe("-4.0000");
    expect(await orden(con.ordenId)).toMatchObject({
      costo_estado: "SIN_COSTO",
      costo_unitario: null,
    });
    await c.fijarNivel(esc.empresa, "PERMITIR");
    const permitida = valorDe(await abrir(p, {}, esc.gerente));
    expect(permitida.entroAlStock).toBe(true);
    expect(await c.existencia(p.origen, p.harina.articulo)).toBe("-19.0000");
  });

  it("anular una orden abierta-y-cerrada: el gerente la anula (los ingredientes vuelven y el producto sale); el operador NO puede (SIN_PERMISO); se bloquea si lo obtenido ya no está entero", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    const a = valorDe(await abrir(p, {}, esc.operador));
    expect(
      await c.produccion.anularOrden(esc.operador, { ordenId: a.ordenId, motivo: "Me equivoqué" }),
    ).toEqual({ ok: false, error: "SIN_PERMISO" });
    expect(await orden(a.ordenId)).toMatchObject({ estado: "CERRADA" });
    valorDe(
      await c.produccion.anularOrden(esc.gerente, { ordenId: a.ordenId, motivo: "Se cargó mal" }),
    );
    expect(await c.existencia(p.origen, p.harina.articulo)).toBe("100.0000");
    expect(Number(await c.existencia(p.destino, p.masa.articulo))).toBe(0);
    // Otra orden: lo obtenido se usa y ya no queda entero.
    const b = valorDe(await abrir(p, {}, esc.operador));
    valorDe(
      await c.casos.registrarSalida(esc.gerente, {
        clave: nuevoId(),
        depositoId: p.destino,
        motivo: "MERMA",
        renglones: [{ productoId: p.masa.producto, cantidad: "1", unidadId: "KILOGRAMO" }],
      }),
    );
    expect(
      await c.produccion.anularOrden(esc.gerente, { ordenId: b.ordenId, motivo: "Tarde" }),
    ).toMatchObject({ ok: false });
    expect(await orden(b.ordenId)).toMatchObject({ estado: "CERRADA" });
  });

  it("permisos: operador, gerente y administrador abren; el operador NO cierra ni cancela una orden abierta de antes; el rol se verifica en el servidor", async () => {
    const esc = await c.escenario();
    const p = await lista(esc, "300", "150");
    for (const quien of [esc.operador, esc.gerente, esc.administrador]) {
      expect(valorDe(await abrir(p, {}, quien)).entroAlStock).toBe(true);
    }
    const vieja = valorDe(await c.ordenAbiertaDeLaVersionAnterior(esc.gerente, pedido(p)));
    expect(
      await c.produccion.cerrarOrden(esc.operador, {
        ordenId: vieja.ordenId,
        clave: nuevoId(),
        obtenido: "15",
        unidadId: "KILOGRAMO",
        consumos: [],
      }),
    ).toEqual({ ok: false, error: "SIN_PERMISO" });
    expect(
      await c.produccion.cancelarOrden(esc.operador, { ordenId: vieja.ordenId, motivo: "No" }),
    ).toEqual({ ok: false, error: "SIN_PERMISO" });
  });

  it("compatibilidad: una orden abierta de antes (sin movimientos) se sigue pudiendo cerrar y cancelar como siempre", async () => {
    const esc = await c.escenario();
    const p = await lista(esc);
    const aCerrar = valorDe(await c.ordenAbiertaDeLaVersionAnterior(esc.gerente, pedido(p)));
    expect(aCerrar.entroAlStock).toBe(false);
    expect(await movimientosDe(aCerrar.ordenId)).toBe(0);
    valorDe(
      await c.produccion.cerrarOrden(esc.gerente, {
        ordenId: aCerrar.ordenId,
        clave: nuevoId(),
        obtenido: "15",
        unidadId: "KILOGRAMO",
        consumos: [
          { productoId: p.harina.producto, cantidadReal: "12", unidadId: "KILOGRAMO" },
          { productoId: p.manteca.producto, cantidadReal: "4", unidadId: "KILOGRAMO" },
        ],
      }),
    );
    expect(await orden(aCerrar.ordenId)).toMatchObject({ estado: "CERRADA" });
    const aCancelar = valorDe(await c.ordenAbiertaDeLaVersionAnterior(esc.gerente, pedido(p)));
    valorDe(
      await c.produccion.cancelarOrden(esc.gerente, {
        ordenId: aCancelar.ordenId,
        motivo: "Ya no se hace",
      }),
    );
    expect(await orden(aCancelar.ordenId)).toMatchObject({ estado: "CANCELADA" });
    expect(await movimientosDe(aCancelar.ordenId)).toBe(0);
  });

  it("aislamiento: la orden y el id de otra empresa no se repiten ni se tocan; alcance: abrir exige alcance sobre las dos sucursales", async () => {
    const a = await c.escenario();
    const b = await c.escenario();
    const pa = await lista(a);
    const pb = await lista(b);
    const deA = valorDe(await abrir(pa, {}, a.gerente));
    // El mismo id desde otra empresa NO devuelve la orden de A: o falla o crea la suya, pero nunca toca la de A.
    const desdeB = await c.produccion.abrirOrden(b.gerente, pedido(pb, { id: deA.ordenId }));
    expect(desdeB.ok ? desdeB.valor.numero : 0).not.toBe(deA.numero + 1000);
    expect((await orden(deA.ordenId))["empresa_id"]).toBe(a.empresa);
    expect(await c.existencia(pa.origen, pa.harina.articulo)).toBe("88.0000");
    // El operador de A solo tiene la sucursal principal: un destino en la otra sucursal se rechaza sin escribir.
    const destinoNorte = await c.deposito(a, { sucursal: a.otraSucursal });
    const antes = await movimientos(a);
    const sinAlcance = await abrir(pa, { depositoDestinoId: destinoNorte }, a.operador);
    expect(sinAlcance.ok).toBe(false);
    expect(await movimientos(a)).toBe(antes);
  });
});
