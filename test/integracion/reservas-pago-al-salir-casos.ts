import { randomUUID } from "node:crypto";
import { salirIgual } from "./reservas-apoyo";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { crearAnulacionDeCobroDeReservas } from "../../src/composicion/anulacion-de-cobro-de-reservas";
import { crearCobroDeReservas } from "../../src/composicion/cobro-de-reservas";
import { crearDevolucionDeCobroDeReservas } from "../../src/composicion/devolucion-de-cobro-de-reservas";
import type { TxDeApp } from "../../src/composicion/conexiones";
import { cobrosDeSenaDeLaEstadiaEnTx } from "../../src/modulos/reservas/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { ayudantesDeHabitaciones } from "./consumos-apoyo";
import { configuracionDePrueba } from "./interruptor-apoyo";
import { montarVentas, valorDe, type EscenarioDeVentas, type MundoDeVentas } from "./ventas-apoyo";

/**
 * COBRAR AL SALIR (0311) con una base real: el cobro hecho al salir es un PAGO de la estadía y no una seña.
 * Previene: que lo cobrado al salir quede como seña (y se pueda facturar o retener como tal), que deje saldo a favor, que entre dos veces y que dos personas cobren de más.
 */

/** Se registran desde `reservas-cuenta.test.ts`, como los del cobro. */
export function casosDelPagoAlSalir(): void {
  const base = inject("baseDePruebas");

  describe.skipIf(base === null)("reservas: cobrar al salir", () => {
    let m: MundoDeVentas;
    let h: ReturnType<typeof ayudantesDeHabitaciones>;
    let e: EscenarioDeVentas;
    let caja: Awaited<ReturnType<MundoDeVentas["cajaAbierta"]>>;
    let cobro: ReturnType<typeof crearCobroDeReservas>;
    let anulacion: ReturnType<typeof crearAnulacionDeCobroDeReservas>;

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
      const transacciones = m.entorno as unknown as Transacciones<TxDeApp>;
      cobro = crearCobroDeReservas({ transacciones, reglas: m.reglas });
      anulacion = crearAnulacionDeCobroDeReservas({ transacciones, reglas: m.reglas });
    });
    afterAll(async () => {
      if (base === null) return;
      await m.cerrar();
    });

    const cobrar = (estadiaId: string, monto: string, id = randomUUID(), enCaja = caja) =>
      cobro.registrarCobroDeEstadia(e.gerente, {
        id,
        estadiaId,
        cajaId: enCaja.cajaId,
        cobros: [
          {
            medioDePagoId: enCaja.medios.EFECTIVO as string,
            cuentaDeCobroId: null,
            importe: { moneda: "ARS", monto },
          },
        ],
      });
    /** Una estadía de 200 con el huésped adentro y ya registrada su salida. */
    const salida = async () => {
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
    const salir = async (estadiaId: string) =>
      valorDe(await salirIgual(h.casos, e.gerente, estadiaId));
    const tipos = async (estadiaId: string) =>
      (
        await m.dueno.query<{ tipo: string }>(
          "select tipo from cobro_de_reserva where estadia_id = $1 order by creado_en, id",
          [estadiaId],
        )
      ).rows.map((r) => r.tipo);
    const cuenta = async (estadiaId: string) =>
      valorDe(await h.consultas.cuentaDeLaEstadia(e.gerente, { estadiaId }));
    /** Lo que el cliente tiene a favor o debe fuera de la seña retenida: cero, ni el pago ni la seña le dejan crédito. */
    const creditoDelCliente = async (estadiaId: string): Promise<string> => {
      const { rows } = await m.dueno.query<{ total: string }>(
        `select coalesce(sum(a.importe), 0)::numeric(18,2)::text as total from asiento_de_saldo a
           join estadia es on es.empresa_id = a.empresa_id and es.parte_id = a.parte_id
          where es.id = $1 and a.clase <> 'SENA'`,
        [estadiaId],
      );
      return rows[0]?.total as string;
    };
    const senas = async (estadiaId: string) =>
      valorDe(
        await (m.entorno as unknown as Transacciones<TxDeApp>).ejecutar(
          { contexto: e.gerente, soloLectura: true },
          async (tx) => ({
            ok: true as const,
            valor: await cobrosDeSenaDeLaEstadiaEnTx(tx, e.gerente, {
              estadiaId,
              sucursalId: e.sucursal,
            }),
          }),
        ),
      );

    it("antes de salir es seña; ya salido es pago: paga el resto, no deja saldo a favor y no se lee como seña; se anula igual", async () => {
      const estadiaId = await salida();
      valorDe(await cobrar(estadiaId, "50.00"));
      await salir(estadiaId);
      const pago = randomUUID();
      valorDe(await cobrar(estadiaId, "150.00", pago));
      expect(await tipos(estadiaId)).toEqual(["SENA", "PAGO"]);
      expect((await cuenta(estadiaId)).saldo).toBe("0.00");
      expect(await creditoDelCliente(estadiaId)).toBe("0.00");
      expect((await senas(estadiaId))?.map((c) => c.total.monto)).toEqual(["50.00"]);
      valorDe(
        await anulacion.anularCobroDeEstadia(e.gerente, {
          id: randomUUID(),
          estadiaId,
          cobroId: pago,
          motivo: "Cargado por error",
        }),
      );
      expect((await cuenta(estadiaId)).saldo).toBe("150.00");
    });

    it("con el cobro de señas apagado no entra una seña y no queda nada escrito; el pago al salir entra igual; lo de otra empresa no se apaga", async () => {
      const config = configuracionDePrueba(m);
      // La pantalla junta también las opciones de otros módulos: acá interesa la del cobro de señas.
      const deLasSenas = async (contexto: Parameters<typeof config.interruptoresDeLaEmpresa>[0]) =>
        valorDe(await config.interruptoresDeLaEmpresa(contexto)).filter(
          (i) => i.clave === "cobro_de_senas",
        );
      const cambiar = async (encendido: boolean) => {
        const [f] = await deLasSenas(e.gerente);
        valorDe(
          await config.cambiarInterruptor(e.gerente, {
            clave: "cobro_de_senas",
            encendido,
            numeroVisto: f?.numero ?? 0,
          }),
        );
      };
      const escrito = () =>
        m.contar(
          "select (select count(*) from cobro_de_reserva where empresa_id = $1) + (select count(*) from movimiento_de_dinero where empresa_id = $1) as n",
          [e.empresa],
        );
      const adentro = await salida();
      const yaSalido = await salida();
      await salir(yaSalido);
      await cambiar(false);
      try {
        const antes = await escrito();
        expect(await cobrar(adentro, "50.00")).toEqual({
          ok: false,
          error: "COBRO_DE_SENAS_APAGADO",
        });
        expect(await escrito()).toBe(antes);
        valorDe(await cobrar(yaSalido, "200.00"));
        expect(await tipos(yaSalido)).toEqual(["PAGO"]);
        const otra = await m.escenario();
        expect(await deLasSenas(otra.gerente)).toMatchObject([{ numero: 0 }]);
      } finally {
        await cambiar(true);
      }
      valorDe(await cobrar(adentro, "50.00"));
      expect(await tipos(adentro)).toEqual(["SENA"]);
    });

    it("doble clic: un solo pago; dos personas a la vez por todo el saldo: entra uno", async () => {
      const estadiaId = await salida();
      await salir(estadiaId);
      const id = randomUUID();
      const dos = await Promise.all([
        cobrar(estadiaId, "80.00", id),
        cobrar(estadiaId, "80.00", id),
      ]);
      expect(dos.map((r) => valorDe(r).yaEstaba).sort()).toEqual([false, true]);
      const resto = await Promise.all([cobrar(estadiaId, "120.00"), cobrar(estadiaId, "120.00")]);
      expect(resto.map((r) => (r.ok ? "ok" : r.error)).sort()).toEqual([
        "COBRO_SUPERA_EL_SALDO",
        "ok",
      ]);
      expect(await tipos(estadiaId)).toEqual(["PAGO", "PAGO"]);
      expect((await cuenta(estadiaId)).saldo).toBe("0.00");
      expect(await creditoDelCliente(estadiaId)).toBe("0.00");
    });

    it("la base no deja facturar ni descontar un pago como seña", async () => {
      const estadiaId = await salida();
      await salir(estadiaId);
      valorDe(await cobrar(estadiaId, "200.00"));
      for (const [tabla, columnas] of [
        ["factura_de_sena", "(empresa_id, cobro_id)"],
        ["sena_descontada", "(empresa_id, cobro_id)"],
      ] as const) {
        await expect(
          m.dueno.query(
            `insert into ${tabla} ${columnas} select empresa_id, id from cobro_de_reserva where estadia_id = $1`,
            [estadiaId],
          ),
        ).rejects.toMatchObject({ constraint: `${tabla}_de_un_pago` });
      }
    });

    it("el día de salida, con el huésped adentro: doble clic deja un solo pago, dos a la vez no pasan el tope y un pago no se devuelve", async () => {
      const estadiaId = await salida();
      const luego = { ...e.gerente, ahora: new Date(e.gerente.ahora.getTime() + 2 * 86_400_000) };
      const deLuego = await m.cajaAbierta(e, { contexto: luego, fondo: "500.00" });
      const enLuego = (monto: string, id = randomUUID()) =>
        cobro.registrarCobroDeEstadia(luego, {
          id,
          estadiaId,
          cajaId: deLuego.cajaId,
          cobros: [
            {
              medioDePagoId: deLuego.medios.EFECTIVO as string,
              cuentaDeCobroId: null,
              importe: { moneda: "ARS", monto },
            },
          ],
        });
      const id = randomUUID();
      const dos = await Promise.all([enLuego("80.00", id), enLuego("80.00", id)]);
      expect(dos.map((r) => valorDe(r).yaEstaba).sort()).toEqual([false, true]);
      const resto = await Promise.all([enLuego("120.00"), enLuego("120.00")]);
      expect(resto.map((r) => (r.ok ? "ok" : r.error)).sort()).toEqual([
        "COBRO_SUPERA_EL_SALDO",
        "ok",
      ]);
      expect(await tipos(estadiaId)).toEqual(["PAGO", "PAGO"]);
      expect(await creditoDelCliente(estadiaId)).toBe("0.00");
      const devuelta = await crearDevolucionDeCobroDeReservas({
        transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
        reglas: m.reglas,
      }).devolverCobroDeEstadia(luego, {
        id: randomUUID(),
        estadiaId,
        cobroId: id,
        cajaId: deLuego.cajaId,
        medioDePagoId: deLuego.medios.EFECTIVO as string,
        cuentaDeCobroId: null,
        importe: { moneda: "ARS", monto: "10.00" },
        motivo: "No corresponde",
      });
      expect(devuelta.ok).toBe(false);
      expect(JSON.stringify(devuelta)).toContain("devolucion_de_cobro_de_reserva_de_un_pago");
      expect(
        await m.contar(
          "select count(*) as n from movimiento_de_dinero where empresa_id = $1 and categoria = 'DEVOLUCION_DE_UN_COBRO' and sucursal_id = $2 and motivo = 'No corresponde'",
          [e.empresa, e.sucursal],
        ),
      ).toBe(0);
    });

    it("0311 no se revierte con pagos", async () => {
      const reversion = await readFile(
        new URL(
          "../../migraciones/reversiones/0311_revertir_pago_de_la_estadia.sql",
          import.meta.url,
        ),
        "utf8",
      );
      await m.dueno.query("begin");
      await expect(m.dueno.query(reversion)).rejects.toThrow(/no se revierte sin decisión/);
      await m.dueno.query("rollback");
    });
  });
}
