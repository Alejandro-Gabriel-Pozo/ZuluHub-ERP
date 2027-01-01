import { randomUUID } from "node:crypto";
import { salirIgual } from "./reservas-apoyo";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  anularElCobroDeLaEstadia,
  type DependenciasDeAnularElCobroWeb,
} from "../../src/composicion/anular-cobro-de-la-estadia-web";
import { crearAnulacionDeCobroDeReservas } from "../../src/composicion/anulacion-de-cobro-de-reservas";
import { crearCobroDeReservas } from "../../src/composicion/cobro-de-reservas";
import type { TxDeApp } from "../../src/composicion/conexiones";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import {
  armarAnularCobroDeEstadia,
  cobrosDeSenaDeLaEstadiaEnTx,
} from "../../src/modulos/reservas/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { conteoDe } from "./caja-cierre-del-dia-apoyo";
import { ayudantesDeHabitaciones } from "./consumos-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { montarVentas, valorDe, type EscenarioDeVentas, type MundoDeVentas } from "./ventas-apoyo";

/**
 * ANULAR UNA SEÑA mal cargada (T7, PR 1; DEC-RES-125 y 126) con una base real y los roles reales: la caja, la cuenta del cliente y la anulación, todo junto o nada.
 * Previene: anular dos veces por un doble clic, dejar la plata anulada y la seña en la cuenta (o al revés), que lo anulado siga contando como cobrado y que anule quien no puede.
 */

/** Se registran desde `reservas-cuenta.test.ts`, como los del cobro. */
export function casosDeAnularElCobroDeEstadia(): void {
  const base = inject("baseDePruebas");

  describe.skipIf(base === null)("reservas: anular la seña de una estadía", () => {
    let m: MundoDeVentas;
    let h: ReturnType<typeof ayudantesDeHabitaciones>;
    let e: EscenarioDeVentas;
    let otra: EscenarioDeVentas;
    let caja: Awaited<ReturnType<MundoDeVentas["cajaAbierta"]>>;
    let cobro: ReturnType<typeof crearCobroDeReservas>;
    let anulacion: ReturnType<typeof crearAnulacionDeCobroDeReservas>;

    beforeAll(async () => {
      if (base === null) return;
      m = await montarVentas(base, { conexiones: 16, cuentaCorriente: true, habitaciones: true });
      h = ayudantesDeHabitaciones(m);
      e = await m.escenario();
      otra = await m.escenario();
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

    /** Una estadía de dos noches por 200, con un cobro de `monto` hecho por el gerente. */
    const conSena = async (monto = "80.00", enCaja = caja) => {
      const estadiaId = await h.estadia(e.gerente, e.sucursal);
      valorDe(
        await h.casos.pactarPrecio(e.gerente, {
          id: randomUUID(),
          estadiaId,
          productoId: e.producto,
          total: "200",
        }),
      );
      const cobroId = randomUUID();
      valorDe(await cobrar(estadiaId, monto, cobroId, enCaja));
      return { estadiaId, cobroId };
    };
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
    const anular = (
      s: Readonly<{ estadiaId: string; cobroId: string }>,
      o: Readonly<{ id?: string; contexto?: ContextoOperativo; motivo?: string }> = {},
    ) =>
      anulacion.anularCobroDeEstadia(o.contexto ?? e.gerente, {
        id: o.id ?? randomUUID(),
        ...s,
        motivo: o.motivo ?? "Se cargo mal el importe",
      });
    const fallo = async (r: ReturnType<typeof anular>) => {
      const s = await r;
      return s.ok ? null : s.error;
    };
    const cuenta = async (estadiaId: string) =>
      valorDe(await h.consultas.cuentaDeLaEstadia(e.gerente, { estadiaId }));
    const uno = (sql: string) => m.contar(sql, [e.empresa]);
    /** Todo lo que anular escribe. */
    const escrito = async () => ({
      anulaciones: await uno(
        "select count(*) as n from anulacion_de_cobro_de_reserva where empresa_id = $1",
      ),
      enCaja: await uno(
        "select count(*) as n from movimiento_caja where empresa_id = $1 and clase = 'ANULACION'",
      ),
      enLibro: await uno(
        "select count(*) as n from asiento_de_saldo where empresa_id = $1 and clase = 'SENA' and anula_a is not null",
      ),
    });
    const sinEscribir = async <T>(correr: () => Promise<T>): Promise<T> => {
      const antes = await escrito();
      const r = await correr();
      expect(await escrito()).toEqual(antes);
      return r;
    };
    const unaMas = (antes: Awaited<ReturnType<typeof escrito>>) => ({
      anulaciones: antes.anulaciones + 1,
      enCaja: antes.enCaja + 1,
      enLibro: antes.enLibro + 1,
    });

    it("anula entera: caja, cuenta del cliente y registro; el saldo vuelve, el cobro queda en la historia y se puede volver a cobrar todo", async () => {
      const s = await conSena("80.00");
      const antes = await escrito();
      expect(valorDe(await anular(s))).toEqual({ cobroId: s.cobroId, yaEstaba: false });
      expect(await escrito()).toEqual(unaMas(antes));
      const despues = await cuenta(s.estadiaId);
      expect(despues.saldo).toBe("200.00");
      expect(despues.cobros).toMatchObject([{ cobroId: s.cobroId, anulado: true }]);
      // Quien factura no ve plata anulada.
      const paraFacturar = valorDe(
        await (m.entorno as unknown as Transacciones<TxDeApp>).ejecutar(
          { contexto: e.gerente, soloLectura: true },
          async (tx) => ({
            ok: true as const,
            valor: await cobrosDeSenaDeLaEstadiaEnTx(tx, e.gerente, {
              estadiaId: s.estadiaId,
              sucursalId: e.sucursal,
            }),
          }),
        ),
      );
      expect(paraFacturar).toEqual([]);
      expect(
        await m.contar(
          "select count(*) as n from auditoria_empresa where accion = 'COBRO_DE_ESTADIA_ANULADO' and entidad_id = $1",
          [s.estadiaId],
        ),
      ).toBe(1);
      // El tope de la base tampoco cuenta lo anulado.
      valorDe(await cobrar(s.estadiaId, "200.00"));
      expect((await cuenta(s.estadiaId)).saldo).toBe("0.00");
    });

    it("la misma clave dos veces, una después de otra y a la vez, anula una sola vez", async () => {
      const s = await conSena();
      const id = randomUUID();
      const antes = await escrito();
      const dos = await Promise.all([anular(s, { id }), anular(s, { id })]);
      expect(dos.map((r) => valorDe(r).yaEstaba).sort()).toEqual([false, true]);
      expect(valorDe(await anular(s, { id })).yaEstaba).toBe(true);
      expect(await escrito()).toEqual(unaMas(antes));
      expect(await sinEscribir(() => fallo(anular(s, { id, motivo: "Otro motivo" })))).toBe(
        "CLAVE_REUTILIZADA",
      );
      const otro = await conSena();
      expect(await sinEscribir(() => fallo(anular(otro, { id })))).toBe("CLAVE_REUTILIZADA");
    });

    it("dos personas a la vez, cada una con su clave: entra una sola", async () => {
      const s = await conSena();
      const antes = await escrito();
      const dos = await Promise.all([anular(s), anular(s, { contexto: e.administrador })]);
      expect(dos.map((r) => (r.ok ? "ok" : r.error)).sort()).toEqual(["COBRO_YA_ANULADO", "ok"]);
      expect(await escrito()).toEqual(unaMas(antes));
    });

    it("no anula quien no tiene los permisos, ni otra empresa, ni con otra estadía, ni sin motivo", async () => {
      const s = await conSena();
      expect(await sinEscribir(() => fallo(anular(s, { contexto: e.operador })))).toBe(
        "SIN_PERMISO",
      );
      expect(await sinEscribir(() => fallo(anular(s, { contexto: otra.gerente })))).toBe(
        "ESTADIA_NO_ENCONTRADA",
      );
      const ajena = await conSena();
      expect(
        await sinEscribir(() => fallo(anular({ estadiaId: ajena.estadiaId, cobroId: s.cobroId }))),
      ).toBe("COBRO_NO_ENCONTRADO");
      expect(await sinEscribir(() => fallo(anular(s, { motivo: "   " })))).toBe("MOTIVO_INVALIDO");
    });

    it("los permisos son los de la persona, ninguno se da por cumplido: sin devolver no anula, y sin «anular de otros» no anula lo ajeno", async () => {
      const s = await conSena();
      const delegado = (acciones: readonly string[]) =>
        personaConRolPropio(m.dueno, {
          empresa: e.empresa,
          sucursal: e.sucursal,
          acciones,
          ahora: e.gerente.ahora,
        });
      const sinDevolver = await delegado(["folios.ver", "movimientos_caja.anular"]);
      expect(await sinEscribir(() => fallo(anular(s, { contexto: sinDevolver })))).toBe(
        "SIN_PERMISO",
      );
      const sinLoAjeno = await delegado([
        "folios.ver",
        "movimientos_caja.anular",
        "devoluciones.registrar",
      ]);
      expect(await sinEscribir(() => fallo(anular(s, { contexto: sinLoAjeno })))).toBe(
        "MOVIMIENTO_DE_OTRA_PERSONA",
      );
    });

    it("un hotel sin el módulo Cuenta corriente anula igual, una sola vez aunque dos lo pidan a la vez", async () => {
      const s = await conSena();
      await m.dueno.query(
        "update modulo_de_empresa set activo = false where empresa_id = $1 and modulo = 'cuenta_corriente'",
        [e.empresa],
      );
      try {
        const antes = await escrito();
        const dos = await Promise.all([anular(s), anular(s, { contexto: e.administrador })]);
        expect(dos.map((r) => (r.ok ? "ok" : r.error)).sort()).toEqual(["COBRO_YA_ANULADO", "ok"]);
        expect(await escrito()).toEqual(unaMas(antes));
      } finally {
        await m.dueno.query(
          "update modulo_de_empresa set activo = true where empresa_id = $1 and modulo = 'cuenta_corriente'",
          [e.empresa],
        );
      }
    });

    it("con la caja de ese cobro en cierre no se anula y no queda nada a medias", async () => {
      const aparte = await m.cajaAbierta(e, { fondo: "0.00" });
      const s = await conSena("50.00", aparte);
      const { rows } = await m.dueno.query<{ id: string }>(
        "select id from sesion_caja where empresa_id = $1 and caja_id = $2",
        [e.empresa, aparte.cajaId],
      );
      valorDe(await m.caja.iniciarCierre(e.gerente, { sesionId: rows[0]?.id as string }));
      expect(await sinEscribir(() => fallo(anular(s)))).toBe("SESION_EN_CIERRE");
      expect((await cuenta(s.estadiaId)).saldo).toBe("150.00");
    });

    it("la base no deja asentar una anulación sin anular la caja y la cuenta", async () => {
      const s = await conSena();
      const trucha = armarAnularCobroDeEstadia<TxDeApp, never>({
        transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
        reglas: m.reglas,
        anulacion: {
          anularEnTx: () => Promise.resolve({ ok: true, valor: { yaExistia: false } }),
          repetirSiOtroGano: (correr) => correr(),
        },
      });
      const r = await sinEscribir(() =>
        trucha(e.gerente, { id: randomUUID(), ...s, motivo: "Sin anular nada" }),
      );
      expect(r.ok).toBe(false);
      expect(JSON.stringify(r)).toContain("anulacion_de_cobro_de_reserva_caja");
    });

    it("desde la pantalla: la hoja manda cobro, clave y motivo; el doble envío es una sola anulación y la caja en cierre sale con su mensaje", async () => {
      const d: DependenciasDeAnularElCobroWeb = {
        casosDeUso: () => h.casos,
        consultas: () => h.consultas,
        respuesta: { registrar: () => undefined },
        anulacion: () => anulacion,
      };
      const s = await conSena();
      const pedido = { ...s, claveIdempotencia: randomUUID(), motivo: "Se cargo mal" };
      const antes = await escrito();
      const enviar = (
        contexto = e.gerente,
        sucursal: string = e.sucursal,
        crudo: unknown = pedido,
      ) => anularElCobroDeLaEstadia(d, contexto, sucursal, crudo);
      const ajenos = [
        enviar(e.gerente, randomUUID()),
        enviar(otra.gerente, otra.sucursal),
        enviar(e.gerente, e.sucursal, { ...pedido, sucursalId: e.sucursal }),
      ];
      for (const r of await sinEscribir(() => Promise.all(ajenos))) expect(r.ok).toBe(false);
      const dos = await Promise.all([enviar(), enviar()]);
      expect(dos.map((r) => (r.ok ? r.dato.yaEstaba : null)).sort()).toEqual([false, true]);
      expect(await escrito()).toEqual(unaMas(antes));
    });

    it("la cuenta ofrece «Anular» con la caja del cobro abierta y deja de ofrecerlo cuando cerró", async () => {
      const aparte = await m.cajaAbierta(e, { fondo: "0.00" });
      const s = await conSena("150.00", aparte);
      const ofrecido = async () => (await cuenta(s.estadiaId)).cobros.map((c) => c.sePuedeAnular);
      expect(await ofrecido()).toEqual([true]);
      const { rows } = await m.dueno.query<{ id: string }>(
        "select id from sesion_caja where empresa_id = $1 and caja_id = $2",
        [e.empresa, aparte.cajaId],
      );
      valorDe(
        await m.caja.cerrarSesion(e.gerente, {
          sesionId: rows[0]?.id as string,
          conteo: conteoDe("150.00"),
          otros: [],
          conformeGeneral: true,
          observacion: null,
        }),
      );
      expect(await ofrecido()).toEqual([false]);
      expect(await sinEscribir(() => fallo(anular(s)))).toBe("SESION_CERRADA");
    });

    it("0288 se revierte sin datos y frena con señas anuladas", async () => {
      const reversion = await readFile(
        new URL(
          "../../migraciones/reversiones/0288_revertir_anulacion_de_cobro_de_reserva.sql",
          import.meta.url,
        ),
        "utf8",
      );
      const antes = await escrito();
      expect(antes.anulaciones).toBeGreaterThan(0);
      await m.dueno.query("begin");
      // 0311 y 0310 cuelgan de 0288: salen primero (acá sin pagos ni devoluciones).
      await m.dueno.query(
        await readFile(
          new URL(
            "../../migraciones/reversiones/0311_revertir_pago_de_la_estadia.sql",
            import.meta.url,
          ),
          "utf8",
        ),
      );
      await m.dueno.query(
        await readFile(
          new URL(
            "../../migraciones/reversiones/0310_revertir_devolucion_de_cobro_de_reserva.sql",
            import.meta.url,
          ),
          "utf8",
        ),
      );
      await expect(m.dueno.query(reversion)).rejects.toThrow(/no se revierte sin decisión/);
      await m.dueno.query("rollback");
      expect(await escrito()).toEqual(antes);
    });

    it("un cobro hecho desde la entrada traba deshacerla; anulado, se deshace", async () => {
      const estadiaId = await h.estadia(e.gerente, e.sucursal);
      valorDe(
        await h.casos.pactarPrecio(e.gerente, {
          id: randomUUID(),
          estadiaId,
          productoId: e.producto,
          total: "200",
        }),
      );
      const cobroId = randomUUID();
      valorDe(await cobrar(estadiaId, "100.00", cobroId));
      const deshacer = async () => {
        const { rows } = await m.dueno.query<{ version: number }>(
          "select version from estadia where id = $1",
          [estadiaId],
        );
        return h.casos.deshacerCambioDeEstadia(e.gerente, {
          id: randomUUID(),
          estadiaId,
          versionEsperada: rows[0]?.version as number,
          motivo: "Se registro antes de tiempo",
        });
      };
      expect(await deshacer()).toEqual({ ok: false, error: "ENTRADA_CON_COBROS" });
      valorDe(await anular({ estadiaId, cobroId }));
      expect(valorDe(await deshacer()).estadia.estado).toBe("CONFIRMADA");
    });

    // Va al final: deja un pago cargado, y las reversiones de arriba necesitan que no haya ninguno.
    it("con lo cobrado al salir no se deshace la salida; anulado el cobro, sí", async () => {
      const estadiaId = await h.estadia(e.gerente, e.sucursal);
      valorDe(
        await h.casos.pactarPrecio(e.gerente, {
          id: randomUUID(),
          estadiaId,
          productoId: e.producto,
          total: "200",
        }),
      );
      valorDe(await salirIgual(h.casos, e.gerente, estadiaId));
      const cobroId = randomUUID();
      valorDe(await cobrar(estadiaId, "100.00", cobroId));
      const deshacer = async () => {
        const { rows } = await m.dueno.query<{ version: number }>(
          "select version from estadia where id = $1",
          [estadiaId],
        );
        return h.casos.deshacerCambioDeEstadia(e.gerente, {
          id: randomUUID(),
          estadiaId,
          versionEsperada: rows[0]?.version as number,
          motivo: "Se registro antes de tiempo",
        });
      };
      expect(await deshacer()).toEqual({ ok: false, error: "COBRO_AL_SALIR" });
      valorDe(await anular({ estadiaId, cobroId }));
      expect(valorDe(await deshacer()).estadia.estado).toBe("EN_CASA");
    });
  });
}
