import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { esperarBloqueo, SesionDePrueba } from "./sesiones";
import { nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * AUD-AISL-1 / SAL-ANCLA-1 (migración 0148): la base cuida que la cuenta de una mesa apunte a una mesa de su misma empresa y sucursal, y activa, y que una mesa con cuenta abierta no se desactive. Con SQL directo del rol de la
 * aplicación (los disparadores valen aunque el servidor falle o se salte un chequeo), con los casos de uso reales (los errores salen traducidos, no crudos) y con la carrera entre desactivar una mesa y abrir su cuenta, repetida
 * 100 veces: nunca queda una mesa inactiva con la cuenta abierta.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

describe.skipIf(base === null)("salón: la base cuida el ancla de la cuenta de una mesa", () => {
  let m: MundoDeSalon;
  let e: EscenarioDeVentas;
  let dueno: pg.Client;
  let otraSucursal: string;
  let proxima = 0;
  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base);
    dueno = m.dueno;
    e = await m.escenario();
    otraSucursal = e.otraSucursal;
  });
  afterAll(async () => {
    if (base === null) return;
    await m.cerrar();
  });

  /** Una mesa nueva en un lugar libre del plano de la sucursal (la grilla da para 28 de 2 × 2). */
  const mesa = async (escenario: EscenarioDeVentas, sucursalId: string = escenario.sucursal) => {
    const n = ++proxima;
    const id = nuevoId();
    valorDe(
      await m.salon.crearMesa(escenario.gerente, {
        mesaId: id,
        sucursalId,
        numero: (n % 99) + 1,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 1 + ((n - 1) % 7) * 2,
        fila: 1 + Math.floor(((n - 1) % 28) / 7) * 2,
      }),
    );
    return id;
  };
  const comoApp = (escenario: EscenarioDeVentas) =>
    SesionDePrueba.abrir(m.propia.base, "pedernal_app", escenario.gerente);
  const SQL_CUENTA = `insert into cuenta_consumo (id, empresa_id, sucursal_id, ancla_tipo, ancla_id, abierta_por, abierta_en)
                      values ($1, $2, $3, $4, $5, $6, now())`;
  /** Una sentencia con el rol de la aplicación en su propia transacción: `null` si pasó (y se confirmó) o `codigo:restriccion`. */
  const intentar = async (
    escenario: EscenarioDeVentas,
    sql: string,
    parametros: unknown[],
  ): Promise<string | null> => {
    const s = await comoApp(escenario);
    try {
      const r = await s.intentar(sql, parametros);
      if (!r.ok) return `${r.codigo}:${r.restriccion ?? ""}`;
      const c = await s.confirmar();
      return c.ok ? null : `${c.codigo}:${c.restriccion ?? ""}`;
    } finally {
      await s.cerrar();
    }
  };
  const abrirCuenta = (
    escenario: EscenarioDeVentas,
    sucursal: string,
    tipo: string | null,
    ancla: string | null,
    id: string = randomUUID(),
  ) =>
    intentar(escenario, SQL_CUENTA, [
      id,
      escenario.empresa,
      sucursal,
      tipo,
      ancla,
      escenario.gerente.personaId,
    ]);

  it("(b) una cuenta anclada a una mesa inexistente, de otra sucursal o inactiva se rechaza con el rol de la aplicación; a una mesa válida, no", async () => {
    const valida = await mesa(e);
    const deNorte = await mesa(e, otraSucursal);
    const inactiva = await mesa(e);
    valorDe(await m.salon.desactivarMesa(e.gerente, { mesaId: inactiva }));
    expect(await abrirCuenta(e, e.sucursal, "salon.mesa", randomUUID())).toBe(
      "23514:cuenta_ancla_mesa_inexistente",
    );
    expect(await abrirCuenta(e, e.sucursal, "salon.mesa", deNorte)).toBe(
      "23514:cuenta_ancla_mesa_inexistente",
    );
    expect(await abrirCuenta(e, e.sucursal, "salon.mesa", inactiva)).toBe(
      "23514:cuenta_ancla_mesa_inactiva",
    );
    // Un ancla de mesa sin id la rechaza la CHECK de siempre (el disparador corre antes y no le adelanta otro error).
    expect(await abrirCuenta(e, e.sucursal, "salon.mesa", null)).toBe(
      "23514:cuenta_ancla_completa_ck",
    );
    expect(await abrirCuenta(e, e.sucursal, "salon.mesa", valida)).toBeNull();
    // Ya hay una abierta en esa mesa: la única de siempre sigue decidiendo.
    expect(await abrirCuenta(e, e.sucursal, "salon.mesa", valida)).toMatch(
      /^23505:cuenta_ancla_abierta_uk$/,
    );
  });

  it("(c) mover el ancla de una cuenta abierta a una mesa inválida se rechaza; a una válida y libre, no; sin tocar el ancla no se revalida", async () => {
    const origen = await mesa(e);
    const libre = await mesa(e);
    const deNorte = await mesa(e, otraSucursal);
    const cuenta = randomUUID();
    expect(await abrirCuenta(e, e.sucursal, "salon.mesa", origen, cuenta)).toBeNull();
    const mover = (destino: string) =>
      intentar(e, "update cuenta_consumo set ancla_id = $2 where id = $1", [cuenta, destino]);
    expect(await mover(randomUUID())).toBe("23514:cuenta_ancla_mesa_inexistente");
    expect(await mover(deNorte)).toBe("23514:cuenta_ancla_mesa_inexistente");
    expect(await mover(libre)).toBeNull();
    // Reescribir el ancla con el mismo valor sobre una mesa válida no la rechaza (un cambio que no mueve el ancla no se revalida).
    expect(
      await intentar(e, "update cuenta_consumo set ancla_id = ancla_id where id = $1", [cuenta]),
    ).toBeNull();
  });

  it("(d) la cuenta hija de una división (salon.parte) y las demás anclas no se ven afectadas", async () => {
    const hija = randomUUID();
    expect(await abrirCuenta(e, e.sucursal, "salon.parte", hija, hija)).toBeNull();
    expect(await abrirCuenta(e, e.sucursal, "mostrador.turno", randomUUID())).toBeNull();
    expect(await abrirCuenta(e, e.sucursal, null, null)).toBeNull();
  });

  it("una mesa con cuenta abierta no se desactiva ni por SQL directo; con la cuenta cerrada, el rechazo ya no es de este disparador", async () => {
    const id = await mesa(e);
    const cuenta = randomUUID();
    expect(await abrirCuenta(e, e.sucursal, "salon.mesa", id, cuenta)).toBeNull();
    expect(await intentar(e, "update mesa set activa = false where id = $1", [id])).toBe(
      "23514:mesa_con_cuenta_abierta",
    );
    const cierre = await comoApp(e);
    try {
      expect(
        (
          await cierre.intentar(
            "update cuenta_consumo set estado = 'CERRADA', resuelta_en = now(), resuelta_por = $2 where id = $1",
            [cuenta, e.gerente.personaId],
          )
        ).ok,
      ).toBe(true);
      // Sin cuenta abierta el disparador deja pasar la sentencia (la confirmación la juzgan las casillas, que este SQL no liberó).
      expect((await cierre.intentar("update mesa set activa = false where id = $1", [id])).ok).toBe(
        true,
      );
    } finally {
      await cierre.cerrar();
    }
  });

  it("(e) aislamiento entre empresas: una cuenta de otra empresa no puede anclarse a una mesa de esta", async () => {
    const id = await mesa(e);
    const otra = await m.escenario();
    expect(await abrirCuenta(otra, otra.sucursal, "salon.mesa", id)).toBe(
      "23514:cuenta_ancla_mesa_inexistente",
    );
    // Los casos de uso, igual: la mesa de otra empresa «no existe».
    expect(
      await m.salon.tomarPedido(otra.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId: id }),
    ).toEqual({ ok: false, error: "MESA_NO_ENCONTRADA" });
  });

  it("orden A: desactivar primero y abrir la cuenta después (la cuenta espera y ve la mesa ya inactiva); orden B: abrir primero y desactivar después (la desactivación ve la cuenta)", async () => {
    const aBase = m.propia.base;
    // Orden A: B desactiva (sin confirmar) y A intenta abrir la cuenta: queda esperando el bloqueo de la mesa y, al confirmar B, se rechaza.
    const id = await mesa(e);
    const desactiva = await SesionDePrueba.abrir(aBase, "pedernal_app", e.gerente);
    const abre = await SesionDePrueba.abrir(aBase, "pedernal_app", e.gerente);
    try {
      expect(
        (await desactiva.directo("update mesa_celda set activa = false where mesa_id = $1", [id]))
          .ok,
      ).toBe(true);
      expect(
        (await desactiva.directo("update mesa set activa = false where id = $1", [id])).ok,
      ).toBe(true);
      const pendiente = abre.directo(SQL_CUENTA, [
        randomUUID(),
        e.empresa,
        e.sucursal,
        "salon.mesa",
        id,
        e.gerente.personaId,
      ]);
      expect(await esperarBloqueo(dueno, abre.pid)).toBe(true);
      expect((await desactiva.confirmar()).ok).toBe(true);
      const r = await pendiente;
      expect(r.ok ? "ok" : `${r.codigo}:${r.restriccion}`).toBe("23514:cuenta_ancla_mesa_inactiva");
    } finally {
      await abre.cerrar();
      await desactiva.cerrar();
    }
    // Orden B: se abre la cuenta (sin confirmar) y quien desactiva espera; al confirmar la cuenta, la desactivación ve la cuenta y se rechaza.
    const otra = await mesa(e);
    const abre2 = await SesionDePrueba.abrir(aBase, "pedernal_app", e.gerente);
    const desactiva2 = await SesionDePrueba.abrir(aBase, "pedernal_app", e.gerente);
    try {
      expect(
        (
          await abre2.directo(SQL_CUENTA, [
            randomUUID(),
            e.empresa,
            e.sucursal,
            "salon.mesa",
            otra,
            e.gerente.personaId,
          ])
        ).ok,
      ).toBe(true);
      const pendiente = desactiva2.directo("update mesa set activa = false where id = $1", [otra]);
      expect(await esperarBloqueo(dueno, desactiva2.pid)).toBe(true);
      expect((await abre2.confirmar()).ok).toBe(true);
      const r = await pendiente;
      expect(r.ok ? "ok" : `${r.codigo}:${r.restriccion}`).toBe("23514:mesa_con_cuenta_abierta");
    } finally {
      await desactiva2.cerrar();
      await abre2.cerrar();
    }
  });

  it("(a) carrera: desactivarMesa y tomar pedido en la misma mesa a la vez, 100 rondas: nunca queda una mesa inactiva con una cuenta abierta", async () => {
    let desactivadas = 0;
    let abiertas = 0;
    for (let tanda = 0; tanda < 5; tanda++) {
      const escenario = await m.escenario();
      const mesas: string[] = [];
      for (let i = 0; i < 20; i++) {
        proxima = i; // cada empresa nueva arranca el plano desde cero
        mesas.push(await mesa(escenario));
      }
      for (const id of mesas) {
        const [d, t] = await Promise.all([
          m.salon.desactivarMesa(escenario.gerente, { mesaId: id }),
          m.salon.tomarPedido(escenario.administrador, {
            comensales: 2,
            cuentaId: nuevoId(),
            mesaId: id,
          }),
        ]);
        // Cada resultado es éxito o un error de negocio ya traducido (nunca un error crudo de la base).
        if (!d.ok) expect(["MESA_CON_CUENTA", "VERSION_DESACTUALIZADA"]).toContain(d.error);
        if (!t.ok) expect(["MESA_INACTIVA", "MESA_NO_LIBRE"]).toContain(t.error);
        // Nunca los dos a la vez.
        expect(d.ok && t.ok).toBe(false);
        if (d.ok) desactivadas++;
        if (t.ok) abiertas++;
      }
      const rotas = await dueno.query(
        `select m.id from mesa m join cuenta_consumo c on c.ancla_tipo = 'salon.mesa' and c.ancla_id = m.id and c.empresa_id = m.empresa_id and c.estado = 'ABIERTA'
          where m.empresa_id = $1 and not m.activa`,
        [escenario.empresa],
      );
      expect(rotas.rows).toEqual([]);
    }
    expect(desactivadas + abiertas).toBe(100);
  });

  it("(a2) carrera a nivel SQL con el rol de la aplicación, 100 rondas en READ COMMITTED y 100 en SERIALIZABLE: nunca queda una mesa inactiva con una cuenta abierta, ni se cuela un error crudo", async () => {
    const aBase = m.propia.base;
    for (const aislamiento of ["read committed", "serializable"] as const) {
      let ganoLaCuenta = 0;
      let ganoLaDesactivacion = 0;
      for (let tanda = 0; tanda < 5; tanda++) {
        const escenario = await m.escenario();
        for (let i = 0; i < 20; i++) {
          proxima = i;
          const id = await mesa(escenario);
          const [a, b] = await Promise.all([
            SesionDePrueba.abrir(aBase, "pedernal_app", escenario.gerente, aislamiento),
            SesionDePrueba.abrir(aBase, "pedernal_app", escenario.gerente, aislamiento),
          ]);
          try {
            const [abrio, desactivo] = await Promise.all([
              (async () => {
                const r = await a.directo(SQL_CUENTA, [
                  randomUUID(),
                  escenario.empresa,
                  escenario.sucursal,
                  "salon.mesa",
                  id,
                  escenario.gerente.personaId,
                ]);
                if (!r.ok) {
                  await a.deshacer();
                  return r;
                }
                return a.confirmar();
              })(),
              (async () => {
                for (const sql of [
                  "update mesa_celda set activa = false where mesa_id = $1",
                  "update mesa set activa = false where id = $1",
                ]) {
                  const r = await b.directo(sql, [id]);
                  if (!r.ok) {
                    await b.deshacer();
                    return r;
                  }
                }
                return b.confirmar();
              })(),
            ]);
            // Los rechazos son errores de la base conocidos (disparador o serialización), nunca otra cosa.
            for (const r of [abrio, desactivo]) {
              if (!r.ok) {
                expect([
                  "23514:cuenta_ancla_mesa_inactiva",
                  "23514:mesa_con_cuenta_abierta",
                  "40001:",
                  "40P01:",
                ]).toContain(`${r.codigo}:${r.restriccion ?? ""}`);
              }
            }
            expect(abrio.ok && desactivo.ok).toBe(false);
            if (abrio.ok) ganoLaCuenta++;
            if (desactivo.ok) ganoLaDesactivacion++;
          } finally {
            await a.cerrar();
            await b.cerrar();
          }
        }
        const rotas = await dueno.query(
          `select m.id from mesa m join cuenta_consumo c on c.ancla_tipo = 'salon.mesa' and c.ancla_id = m.id and c.empresa_id = m.empresa_id and c.estado = 'ABIERTA'
            where m.empresa_id = $1 and not m.activa`,
          [escenario.empresa],
        );
        expect(rotas.rows, aislamiento).toEqual([]);
      }
      // Alguien ganó siempre (a lo sumo uno por ronda): las 100 rondas no terminaron todas en rechazo de los dos.
      expect(ganoLaCuenta + ganoLaDesactivacion, aislamiento).toBeGreaterThan(0);
    }
  });

  it("no hay camino que reabra una cuenta cerrada o anulada: la base lo rechaza aun con SQL del dueño, así que el disparador del ancla no necesita mirar el estado", async () => {
    const id = await mesa(e);
    const cuenta = randomUUID();
    expect(await abrirCuenta(e, e.sucursal, "salon.mesa", id, cuenta)).toBeNull();
    const cierre = await comoApp(e);
    try {
      expect(
        (
          await cierre.intentar(
            "update cuenta_consumo set estado = 'ANULADA', resuelta_en = now(), resuelta_por = $2, motivo = 'MESA_LIBERADA' where id = $1",
            [cuenta, e.gerente.personaId],
          )
        ).ok,
      ).toBe(true);
      expect((await cierre.confirmar()).ok).toBe(true);
    } finally {
      await cierre.cerrar();
    }
    const reabre = await comoApp(e);
    try {
      const r = await reabre.intentar(
        "update cuenta_consumo set estado = 'ABIERTA', resuelta_en = null, resuelta_por = null, motivo = null where id = $1",
        [cuenta],
      );
      expect(r.ok ? "ok" : `${r.codigo}:${r.restriccion}`).toBe("23514:cuenta_resuelta_congelada");
    } finally {
      await reabre.cerrar();
    }
    await expect(
      dueno.query(
        "update cuenta_consumo set estado = 'ABIERTA', resuelta_en = null, resuelta_por = null, motivo = null where id = $1",
        [cuenta],
      ),
    ).rejects.toThrow(/cerrada o anulada no se puede modificar/);
  });

  it("(f) los casos de uso devuelven errores traducidos: tomar pedido en una mesa desactivada es MESA_INACTIVA y desactivar una con cuenta abierta es MESA_CON_CUENTA", async () => {
    const a = await mesa(e);
    const b = await mesa(e);
    valorDe(await m.salon.desactivarMesa(e.gerente, { mesaId: a }));
    expect(
      await m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId: a }),
    ).toEqual({ ok: false, error: "MESA_INACTIVA" });
    valorDe(
      await m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId: b }),
    );
    expect(await m.salon.desactivarMesa(e.gerente, { mesaId: b })).toEqual({
      ok: false,
      error: "MESA_CON_CUENTA",
    });
  });
});
