import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearCobroDeReservas } from "../../src/composicion/cobro-de-reservas";
import type { TxDeApp } from "../../src/composicion/conexiones";
import { SALDO_SIN_IMPORTE } from "../../src/modulos/reservas/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { ayudantesDeHabitaciones } from "./consumos-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { montarVentas, valorDe, type EscenarioDeVentas, type MundoDeVentas } from "./ventas-apoyo";

/**
 * LA SALIDA CON SALDO SIN COBRAR (DEC-RES-172; textos, DEC-RES-174) con una base real: avisa y DEJA SEGUIR. Previene: que el huésped se vaya debiendo sin que nadie lo vea, que se confirme un importe que ya cambió (otro
 * cobró o cambió el precio a la vez), que un doble toque deje dos constancias y que quien no puede ver cuentas vea el importe.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(base === null)("reservas: salida con saldo sin cobrar", () => {
  let m: MundoDeVentas;
  let h: ReturnType<typeof ayudantesDeHabitaciones>;
  let e: EscenarioDeVentas;
  let caja: Awaited<ReturnType<MundoDeVentas["cajaAbierta"]>>;
  let cobro: ReturnType<typeof crearCobroDeReservas>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { conexiones: 16, cuentaCorriente: true, habitaciones: true });
    h = ayudantesDeHabitaciones(m);
    e = await m.escenario();
    await m.dueno.query(
      `insert into ajuste_de_perilla (tenant_id, empresa_id, perilla, numero, valor, vigente_desde, motivo, asignado_por, creado_en)
       select tenant_id, id, 'cobro_de_senas', 1, '1', $2, 'prueba', 'prueba', $2 from empresa where id = $1`,
      [e.empresa, "2020-01-01T00:00:00Z"],
    );
    caja = await m.cajaAbierta(e, { fondo: "0.00" });
    cobro = crearCobroDeReservas({
      transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
      reglas: m.reglas,
    });
  });
  afterAll(async () => {
    if (base === null) return;
    await m.cerrar();
  });

  /** Una estadía de 200 con el huésped adentro. */
  const conSaldo = async () => {
    const estadiaId = await h.estadia(e.gerente, e.sucursal);
    valorDe(
      await h.casos.pactarPrecio(e.gerente, {
        id: randomUUID(),
        estadiaId,
        productoId: e.producto,
        total: "200",
      }),
    );
    return estadiaId;
  };
  const salir = (estadiaId: string, saldoVisto?: string, ctx = e.gerente) =>
    h.casos.registrarSalida(ctx, { estadiaId, saldoVisto });
  const cobrar = (estadiaId: string, monto: string) =>
    cobro.registrarCobroDeEstadia(e.gerente, {
      id: randomUUID(),
      estadiaId,
      cajaId: caja.cajaId,
      cobros: [
        {
          medioDePagoId: caja.medios.EFECTIVO as string,
          cuentaDeCobroId: null,
          importe: { moneda: "ARS", monto },
        },
      ],
    });
  const estado = async (estadiaId: string) =>
    (await m.filas("select estado from estadia where id = $1", [estadiaId]))[0]?.["estado"];
  const constancias = async (estadiaId: string) =>
    (
      await m.filas(
        "select despues from auditoria_empresa where entidad_id = $1 and accion = 'ESTADIA_SALIDA_REGISTRADA'",
        [estadiaId],
      )
    ).map((f) => (f["despues"] as Record<string, unknown>)["saldoPendiente"] ?? null);
  const conSaldoDe = (saldo: string | null) => ({
    ok: false,
    error: { codigo: "SALIDA_CON_SALDO", saldo },
  });

  it("sin confirmar o confirmando otro importe no escribe nada; confirmando el de ahora sale y queda anotado el saldo", async () => {
    const id = await conSaldo();
    expect(await salir(id)).toEqual(conSaldoDe("200.00"));
    expect(await salir(id, "150.00")).toEqual(conSaldoDe("200.00"));
    expect(await salir(id, SALDO_SIN_IMPORTE)).toEqual(conSaldoDe("200.00"));
    expect(await estado(id)).toBe("EN_CASA");
    expect(await constancias(id)).toEqual([]);
    expect(valorDe(await salir(id, "200.00")).yaEstaba).toBe(false);
    expect(await estado(id)).toBe("FINALIZADA");
    expect(await constancias(id)).toEqual(["200.00"]);
  });

  it("sin saldo (cobrado todo) sale como siempre, sin anotar saldo", async () => {
    const id = await conSaldo();
    valorDe(await cobrar(id, "200.00"));
    expect(valorDe(await salir(id)).yaEstaba).toBe(false);
    expect(await constancias(id)).toEqual([null]);
  });

  it("dos recepciones a la vez, o dos toques en «Registrar la salida igual»: una sola salida y una sola constancia", async () => {
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      const id = await conSaldo();
      const dos = await Promise.all([salir(id, "200.00"), salir(id, "200.00")]);
      expect(dos.map((r) => valorDe(r).yaEstaba).sort()).toEqual([false, true]);
      expect(valorDe(await salir(id, "200.00")).yaEstaba).toBe(true);
      expect(await constancias(id)).toEqual(["200.00"]);
    }
  });

  it("un cobro a la vez que la salida: sale con lo que vio antes del cobro o vuelve a preguntar con el nuevo, nunca un importe viejo", async () => {
    for (let vuelta = 0; vuelta < 4; vuelta += 1) {
      const id = await conSaldo();
      const [pago, salida] = await Promise.all([cobrar(id, "50.00"), salir(id, "200.00")]);
      valorDe(pago);
      if (salida.ok) {
        expect(await constancias(id)).toEqual(["200.00"]);
      } else {
        expect(salida).toEqual(conSaldoDe("150.00"));
        expect(await estado(id)).toBe("EN_CASA");
        expect(await constancias(id)).toEqual([]);
      }
    }
  });

  it("quien no puede ver cuentas sabe que queda un saldo, no cuánto, y puede salir igual", async () => {
    const sinCuentas = await personaConRolPropio(m.dueno, {
      empresa: e.empresa,
      sucursal: e.sucursal,
      acciones: ["estadias.ver", "estadias.registrar_salida"],
      ahora: e.gerente.ahora,
    });
    const id = await conSaldo();
    expect(valorDe(await h.consultas.avisoDeSalida(sinCuentas, { estadiaId: id }))).toEqual({
      saldo: null,
    });
    expect(await salir(id, undefined, sinCuentas)).toEqual(conSaldoDe(null));
    expect(await salir(id, "200.00", sinCuentas)).toEqual(conSaldoDe(null));
    expect(valorDe(await salir(id, SALDO_SIN_IMPORTE, sinCuentas)).yaEstaba).toBe(false);
    expect(await constancias(id)).toEqual(["200.00"]);
  });

  it("el aviso previo dice el saldo de ahora, no avisa sin saldo y otra empresa no ve la estadía", async () => {
    const id = await conSaldo();
    const aviso = async (ctx = e.gerente) => h.consultas.avisoDeSalida(ctx, { estadiaId: id });
    expect(valorDe(await aviso())).toEqual({ saldo: "200.00" });
    const otra = await m.escenario();
    expect(await aviso(otra.gerente)).toMatchObject({ ok: false });
    expect(await salir(id, "200.00", otra.gerente)).toMatchObject({ ok: false });
    valorDe(await cobrar(id, "200.00"));
    expect(valorDe(await aviso())).toBeNull();
  });
});
