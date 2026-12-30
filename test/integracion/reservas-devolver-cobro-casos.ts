import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { crearAnulacionDeCobroDeReservas } from "../../src/composicion/anulacion-de-cobro-de-reservas";
import { crearCobroDeReservas } from "../../src/composicion/cobro-de-reservas";
import {
  devolverElCobroDeLaEstadia,
  type DependenciasDeDevolverElCobroWeb,
} from "../../src/composicion/devolver-cobro-de-la-estadia-web";
import type { TxDeApp } from "../../src/composicion/conexiones";
import { crearDevolucionDeCobroDeReservas } from "../../src/composicion/devolucion-de-cobro-de-reservas";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import {
  armarDevolverCobroDeEstadia,
  cobrosDeSenaDeLaEstadiaEnTx,
} from "../../src/modulos/reservas/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { ayudantesDeHabitaciones } from "./consumos-apoyo";
import { encenderCobroDeSenas } from "./interruptor-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { montarVentas, valorDe, type EscenarioDeVentas, type MundoDeVentas } from "./ventas-apoyo";

/**
 * DEVOLVER UNA SEÑA, total o en partes (0310; dueño 29/12) con una base real y los roles reales: la caja, la cuenta del cliente y el registro, todo junto o nada.
 * Previene: devolver dos veces por un doble clic, que dos personas devuelvan más de lo cobrado, que la plata salga sin quedar en la cuenta (o al revés) y que lo devuelto siga contando como pagado.
 */

/** Se registran desde `reservas-cuenta.test.ts`, como los del cobro. */
export function casosDeDevolverElCobroDeEstadia(): void {
  const base = inject("baseDePruebas");

  describe.skipIf(base === null)("reservas: devolver la seña de una estadía", () => {
    let m: MundoDeVentas;
    let h: ReturnType<typeof ayudantesDeHabitaciones>;
    let e: EscenarioDeVentas;
    let otra: EscenarioDeVentas;
    let caja: Awaited<ReturnType<MundoDeVentas["cajaAbierta"]>>;
    let cobro: ReturnType<typeof crearCobroDeReservas>;
    let devolucion: ReturnType<typeof crearDevolucionDeCobroDeReservas>;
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
      await encenderCobroDeSenas(m, e.gerente);
      caja = await m.cajaAbierta(e, { fondo: "0.00" });
      const transacciones = m.entorno as unknown as Transacciones<TxDeApp>;
      cobro = crearCobroDeReservas({ transacciones, reglas: m.reglas });
      anulacion = crearAnulacionDeCobroDeReservas({ transacciones, reglas: m.reglas });
      devolucion = crearDevolucionDeCobroDeReservas({ transacciones, reglas: m.reglas });
    });
    afterAll(async () => {
      if (base === null) return;
      await m.cerrar();
    });

    /** Una estadía de dos noches por 200, con un cobro de `monto` hecho por el gerente. */
    const conSena = async (monto = "100.00", enCaja = caja) => {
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
    type Seña = Readonly<{ estadiaId: string; cobroId: string }>;
    const devolver = (
      s: Seña,
      monto: string,
      o: Readonly<{
        id?: string;
        contexto?: ContextoOperativo;
        motivo?: string;
        enCaja?: typeof caja;
      }> = {},
    ) => {
      const enCaja = o.enCaja ?? caja;
      return devolucion.devolverCobroDeEstadia(o.contexto ?? e.gerente, {
        id: o.id ?? randomUUID(),
        ...s,
        cajaId: enCaja.cajaId,
        medioDePagoId: enCaja.medios.EFECTIVO as string,
        cuentaDeCobroId: null,
        importe: { moneda: "ARS", monto },
        motivo: o.motivo ?? "El huesped pidio la sena",
      });
    };
    const fallo = async (r: Promise<Readonly<{ ok: boolean; error?: unknown }>>) => {
      const s = await r;
      return s.ok ? null : s.error;
    };
    const resultados = (rs: readonly Readonly<{ ok: boolean; error?: unknown }>[]) =>
      rs.map((r) => (r.ok ? "ok" : r.error)).sort();
    const cuenta = async (estadiaId: string) =>
      valorDe(await h.consultas.cuentaDeLaEstadia(e.gerente, { estadiaId }));
    const uno = (sql: string) => m.contar(sql, [e.empresa]);
    /** Todo lo que devolver escribe. */
    const escrito = async () => ({
      devoluciones: await uno(
        "select count(*) as n from devolucion_de_cobro_de_reserva where empresa_id = $1",
      ),
      enCaja: await uno(
        "select count(*) as n from movimiento_de_dinero where empresa_id = $1 and categoria = 'DEVOLUCION_DE_UN_COBRO'",
      ),
      enLibro: await uno(
        "select count(*) as n from asiento_de_saldo where empresa_id = $1 and clase = 'DEVOLUCION_DE_SENA'",
      ),
    });
    const sinEscribir = async <T>(correr: () => Promise<T>): Promise<T> => {
      const antes = await escrito();
      const r = await correr();
      expect(await escrito()).toEqual(antes);
      return r;
    };
    const unaMas = (antes: Awaited<ReturnType<typeof escrito>>) => ({
      devoluciones: antes.devoluciones + 1,
      enCaja: antes.enCaja + 1,
      enLibro: antes.enLibro + 1,
    });
    /** Lo que queda de la seña en la cuenta del cliente, según el libro. */
    const retenido = async ({ cobroId }: Seña): Promise<string> => {
      const { rows } = await m.dueno.query<{ queda: string }>(
        `select (s.tope - s.importe_imputado)::text as queda from cobro_de_reserva c
           join saldo_de_asiento s on s.empresa_id = c.empresa_id and s.asiento_id = c.asiento_id where c.id = $1`,
        [cobroId],
      );
      return rows[0]?.queda as string;
    };
    const paraFacturar = async (estadiaId: string) =>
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

    const dePantalla = (): DependenciasDeDevolverElCobroWeb => ({
      casosDeUso: () => h.casos,
      consultas: () => h.consultas,
      respuesta: { registrar: () => undefined },
      devolucion: () => devolucion,
      cajas: () => {
        throw new Error("devolver no lee las cajas");
      },
      medios: () => {
        throw new Error("devolver no lee los medios");
      },
    });

    it("en tres partes que no dividen parejo suma exacto: caja, cuenta del cliente, saldo de la estadía y lo que lee la facturación", async () => {
      const s = await conSena("100.00");
      for (const [monto, saldo, queda] of [
        ["33.33", "133.33", "66.67"],
        ["33.33", "166.66", "33.34"],
      ] as const) {
        const antes = await escrito();
        expect(valorDe(await devolver(s, monto))).toEqual({ cobroId: s.cobroId, yaEstaba: false });
        expect(await escrito()).toEqual(unaMas(antes));
        expect((await cuenta(s.estadiaId)).saldo).toBe(saldo);
        expect(await retenido(s)).toBe(queda);
        expect(await paraFacturar(s.estadiaId)).toMatchObject([
          { cobroId: s.cobroId, total: { moneda: "ARS", monto: queda } },
        ]);
      }
      expect(await sinEscribir(() => fallo(devolver(s, "33.35")))).toBe(
        "DEVOLUCION_SUPERA_LO_COBRADO",
      );
      valorDe(await devolver(s, "33.34"));
      expect((await cuenta(s.estadiaId)).saldo).toBe("200.00");
      expect((await cuenta(s.estadiaId)).cobros).toMatchObject([
        { total: { monto: "100.00" }, devuelto: { monto: "100.00" }, anulado: false },
      ]);
      expect(await retenido(s)).toBe("0.00");
      expect(await paraFacturar(s.estadiaId)).toEqual([]);
      expect(
        await m.contar(
          "select count(*) as n from auditoria_empresa where accion = 'COBRO_DE_ESTADIA_DEVUELTO' and entidad_id = $1",
          [s.estadiaId],
        ),
      ).toBe(3);
      // El tope de la base tampoco cuenta lo devuelto: se puede volver a cobrar todo.
      valorDe(await cobrar(s.estadiaId, "200.00"));
      expect((await cuenta(s.estadiaId)).saldo).toBe("0.00");
    });

    it("la misma clave dos veces, una después de otra y a la vez, devuelve una sola vez", async () => {
      const s = await conSena();
      const id = randomUUID();
      const antes = await escrito();
      const dos = await Promise.all([devolver(s, "40.00", { id }), devolver(s, "40.00", { id })]);
      expect(dos.map((r) => valorDe(r).yaEstaba).sort()).toEqual([false, true]);
      expect(valorDe(await devolver(s, "40.00", { id })).yaEstaba).toBe(true);
      expect(await escrito()).toEqual(unaMas(antes));
      expect(await retenido(s)).toBe("60.00");
      expect(await sinEscribir(() => fallo(devolver(s, "41.00", { id })))).toBe(
        "CLAVE_REUTILIZADA",
      );
      const otro = await conSena();
      expect(await sinEscribir(() => fallo(devolver(otro, "40.00", { id })))).toBe(
        "CLAVE_REUTILIZADA",
      );
    });

    it("dos personas a la vez que juntas pasan lo cobrado: entra una; si entran las dos, suman exacto", async () => {
      const s = await conSena("100.00");
      const antes = await escrito();
      const pasadas = await Promise.all([
        devolver(s, "70.00"),
        devolver(s, "70.00", { contexto: e.administrador }),
      ]);
      expect(resultados(pasadas)).toEqual(["DEVOLUCION_SUPERA_LO_COBRADO", "ok"]);
      expect(await escrito()).toEqual(unaMas(antes));
      expect(await retenido(s)).toBe("30.00");
      const justas = await Promise.all([
        devolver(s, "10.00"),
        devolver(s, "20.00", { contexto: e.administrador }),
      ]);
      expect(resultados(justas)).toEqual(["ok", "ok"]);
      expect(await retenido(s)).toBe("0.00");
      expect((await cuenta(s.estadiaId)).saldo).toBe("200.00");
    });

    it("devolver y anular a la vez la misma seña: entra una sola de las dos", async () => {
      const s = await conSena();
      const r = await Promise.all([
        devolver(s, "25.00"),
        anulacion.anularCobroDeEstadia(e.administrador, {
          id: randomUUID(),
          ...s,
          motivo: "Cargada por error",
        }),
      ]);
      expect(r.filter((x) => x.ok)).toHaveLength(1);
      const { devoluciones } = await escrito();
      const anuladas = await m.contar(
        "select count(*) as n from anulacion_de_cobro_de_reserva where cobro_id = $1",
        [s.cobroId],
      );
      expect((await cuenta(s.estadiaId)).saldo).toBe(anuladas === 1 ? "200.00" : "125.00");
      expect(devoluciones).toBeGreaterThan(0);
    });

    it("una seña anulada no se devuelve, y una con algo devuelto no se anula", async () => {
      const anulada = await conSena();
      valorDe(
        await anulacion.anularCobroDeEstadia(e.gerente, {
          id: randomUUID(),
          ...anulada,
          motivo: "Cargada por error",
        }),
      );
      expect(await sinEscribir(() => fallo(devolver(anulada, "10.00")))).toBe("COBRO_YA_ANULADO");
      const devuelta = await conSena();
      valorDe(await devolver(devuelta, "10.00"));
      expect(
        await fallo(
          anulacion.anularCobroDeEstadia(e.gerente, {
            id: randomUUID(),
            ...devuelta,
            motivo: "Tarde",
          }),
        ),
      ).toBe("SENA_YA_APLICADA");
      expect(await retenido(devuelta)).toBe("90.00");
      // La cuenta no ofrece «Anular» sobre lo que ya tiene algo devuelto.
      expect((await cuenta(devuelta.estadiaId)).cobros.map((c) => c.sePuedeAnular)).toEqual([
        false,
      ]);
      // La base lo frena por sí misma, sin depender del libro ni del caso de uso.
      await expect(
        m.dueno.query(
          `insert into anulacion_de_cobro_de_reserva (id, empresa_id, sucursal_id, estadia_id, cobro_id, motivo, anulado_por, anulado_en)
           select uuidv7(), empresa_id, sucursal_id, estadia_id, cobro_id, 'x', devuelto_por, devuelto_en
             from devolucion_de_cobro_de_reserva where cobro_id = $1`,
          [devuelta.cobroId],
        ),
      ).rejects.toMatchObject({ constraint: "anulacion_de_cobro_de_reserva_con_devoluciones" });
    });

    it("no devuelve quien no tiene el permiso, ni otra empresa, ni con otra estadía, ni sin motivo", async () => {
      const s = await conSena();
      expect(await sinEscribir(() => fallo(devolver(s, "10.00", { contexto: e.operador })))).toBe(
        "SIN_PERMISO",
      );
      const soloVer = await personaConRolPropio(m.dueno, {
        empresa: e.empresa,
        sucursal: e.sucursal,
        acciones: ["folios.ver"],
        ahora: e.gerente.ahora,
      });
      expect(await sinEscribir(() => fallo(devolver(s, "10.00", { contexto: soloVer })))).toBe(
        "SIN_PERMISO",
      );
      expect(await sinEscribir(() => fallo(devolver(s, "10.00", { contexto: otra.gerente })))).toBe(
        "ESTADIA_NO_ENCONTRADA",
      );
      const ajena = await conSena();
      expect(
        await sinEscribir(() =>
          fallo(devolver({ estadiaId: ajena.estadiaId, cobroId: s.cobroId }, "10.00")),
        ),
      ).toBe("COBRO_NO_ENCONTRADO");
      expect(await sinEscribir(() => fallo(devolver(s, "10.00", { motivo: "   " })))).toBe(
        "MOTIVO_INVALIDO",
      );
    });

    it("las puertas de Caja no devuelven ni deshacen la plata de una seña: la cuenta quedaría mal", async () => {
      const s = await conSena();
      valorDe(await devolver(s, "10.00"));
      const { rows } = await m.dueno.query<{ devolucion: string; ingreso: string }>(
        `select d.movimiento_de_dinero_id as devolucion, c.ingreso_id as ingreso from devolucion_de_cobro_de_reserva d
           join cobro_de_reserva c on c.id = d.cobro_id where d.cobro_id = $1`,
        [s.cobroId],
      );
      const antes = await escrito();
      expect(
        await fallo(
          m.caja.anularDevolucion(e.gerente, {
            claveDeIdempotencia: randomUUID(),
            devolucionId: rows[0]?.devolucion as string,
            motivo: "Por la puerta de Caja",
          }),
        ),
      ).toBe("INGRESO_DE_CUENTA_CORRIENTE");
      expect(
        await fallo(
          m.caja.devolverIngresoDeDinero(e.gerente, {
            claveDeIdempotencia: randomUUID(),
            cajaId: caja.cajaId,
            ingresoId: rows[0]?.ingreso as string,
            medioDePagoId: caja.medios.EFECTIVO as string,
            cuentaDeCobroId: null,
            importe: { moneda: "ARS", monto: "10.00" },
            motivo: "Por la puerta de Caja",
          }),
        ),
      ).toBe("INGRESO_DE_CUENTA_CORRIENTE");
      expect(await escrito()).toEqual(antes);
      expect(await retenido(s)).toBe("90.00");
    });

    it("un hotel sin el módulo Cuenta corriente devuelve igual", async () => {
      const s = await conSena();
      await m.dueno.query(
        "update modulo_de_empresa set activo = false where empresa_id = $1 and modulo = 'cuenta_corriente'",
        [e.empresa],
      );
      try {
        valorDe(await devolver(s, "100.00"));
        expect((await cuenta(s.estadiaId)).saldo).toBe("200.00");
      } finally {
        await m.dueno.query(
          "update modulo_de_empresa set activo = true where empresa_id = $1 and modulo = 'cuenta_corriente'",
          [e.empresa],
        );
      }
    });

    it("desde la pantalla: el doble toque es una sola devolución, otra sucursal no entra y la caja que quedaría en negativo avisa y se confirma", async () => {
      const d = dePantalla();
      const s = await conSena();
      const pedido = {
        estadiaId: s.estadiaId,
        claveDeIdempotencia: randomUUID(),
        ingresoId: s.cobroId,
        cajaId: caja.cajaId,
        medioDePagoId: caja.medios.EFECTIVO as string,
        cuentaDeCobroId: null,
        importe: "40.00",
        motivo: "El huesped pidio una parte",
      };
      const enviar = (
        crudo: unknown = pedido,
        contexto = e.gerente,
        sucursal: string = e.sucursal,
      ) => devolverElCobroDeLaEstadia(d, contexto, sucursal, crudo);
      const sePuede = async () => (await cuenta(s.estadiaId)).cobros.map((c) => c.sePuedeDevolver);
      expect(await sePuede()).toEqual([true]);
      const ajenos = await sinEscribir(() =>
        Promise.all([
          enviar(pedido, e.gerente, randomUUID()),
          enviar(pedido, otra.gerente, otra.sucursal),
          enviar({ ...pedido, sucursalId: e.sucursal }),
          enviar({ ...pedido, importe: "-40.00" }),
        ]),
      );
      expect(ajenos.map((r) => r.ok)).toEqual([false, false, false, false]);
      const antes = await escrito();
      const dos = await Promise.all([enviar(), enviar()]);
      expect(dos.map((r) => (r.ok ? r.dato.yaEstaba : null)).sort()).toEqual([false, true]);
      expect(await escrito()).toEqual(unaMas(antes));
      expect(await sePuede()).toEqual([true]);

      const vacia = await m.cajaAbierta(e, { fondo: "0.00" });
      const enRojo = {
        ...pedido,
        claveDeIdempotencia: randomUUID(),
        cajaId: vacia.cajaId,
        medioDePagoId: vacia.medios.EFECTIVO as string,
        importe: "60.00",
      };
      const aviso = await sinEscribir(() => enviar(enRojo));
      expect(aviso.ok ? "ok" : aviso.error.codigo).toBe("CAJA_EFECTIVO_NEGATIVO_AVISA");
      expect((await enviar({ ...enRojo, confirmaEfectivoNegativo: true })).ok).toBe(true);
      expect(await retenido(s)).toBe("0.00");
      expect(await sePuede()).toEqual([false]);
    });

    it("con parte de la seña ya descontada no se ofrece devolver ni anular, y el servidor lo rechaza sin escribir", async () => {
      const s = await conSena();
      // El descuento lo escribe una factura a cuenta; acá se deja el saldo como quedaría, sin sus disparadores.
      await m.dueno.query("set session_replication_role = replica");
      try {
        await m.dueno.query(
          `update saldo_de_asiento set importe_imputado = 30 from cobro_de_reserva c
            where c.id = $1 and saldo_de_asiento.empresa_id = c.empresa_id and saldo_de_asiento.asiento_id = c.asiento_id`,
          [s.cobroId],
        );
      } finally {
        await m.dueno.query("set session_replication_role = origin");
      }
      expect((await cuenta(s.estadiaId)).cobros).toMatchObject([
        { sePuedeDevolver: false, sePuedeAnular: false },
      ]);
      expect(await sinEscribir(() => fallo(devolver(s, "10.00")))).toBe("COBRO_YA_DESCONTADO");
      expect(
        await sinEscribir(() =>
          fallo(
            anulacion.anularCobroDeEstadia(e.gerente, {
              id: randomUUID(),
              ...s,
              motivo: "Mal cargada",
            }),
          ),
        ),
      ).toBe("COBRO_YA_DESCONTADO");
    });

    it("cancelada con seña queda «pendiente de resolver» hasta que se devuelve toda; la ficha trae la jornada", async () => {
      const estadiaId = await h.estadia(e.gerente, e.sucursal, { conReserva: true, entrar: false });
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
      const { rows } = await m.dueno.query<{ reserva_id: string }>(
        "select reserva_id from estadia where id = $1",
        [estadiaId],
      );
      const reservaId = rows[0]?.reserva_id as string;
      const laFicha = async () => {
        const ficha = valorDe(await h.consultas.verReserva(e.gerente, { reservaId }));
        return { pendiente: ficha.habitaciones[0]?.senaPendiente, jornada: ficha.jornada };
      };
      // Todavía no está cancelada: no es un pendiente.
      expect((await laFicha()).pendiente).toBe(false);
      valorDe(await h.casos.cancelarEstadia(e.gerente, { estadiaId, motivo: "No viaja" }));
      const cancelada = await laFicha();
      expect(cancelada.pendiente).toBe(true);
      expect(cancelada.jornada).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      valorDe(await devolver({ estadiaId, cobroId }, "40.00"));
      expect((await laFicha()).pendiente).toBe(true);
      valorDe(await devolver({ estadiaId, cobroId }, "60.00"));
      expect((await laFicha()).pendiente).toBe(false);
    });

    it("con la caja en cierre no sale la plata y no queda nada a medias", async () => {
      const aparte = await m.cajaAbierta(e, { fondo: "0.00" });
      const s = await conSena("50.00", aparte);
      const { rows } = await m.dueno.query<{ id: string }>(
        "select id from sesion_caja where empresa_id = $1 and caja_id = $2",
        [e.empresa, aparte.cajaId],
      );
      valorDe(await m.caja.iniciarCierre(e.gerente, { sesionId: rows[0]?.id as string }));
      expect(
        await sinEscribir(() => fallo(devolver(s, "10.00", { enCaja: aparte }))),
      ).toMatchObject({ codigo: "CAJA_EN_CIERRE" });
      // Desde la pantalla es un «no» definitivo: nunca «sin saber si entró».
      const r = await sinEscribir(() =>
        devolverElCobroDeLaEstadia(dePantalla(), e.gerente, e.sucursal, {
          estadiaId: s.estadiaId,
          claveDeIdempotencia: randomUUID(),
          ingresoId: s.cobroId,
          cajaId: aparte.cajaId,
          medioDePagoId: aparte.medios.EFECTIVO as string,
          cuentaDeCobroId: null,
          importe: "10.00",
          motivo: "Con la caja en cierre",
        }),
      );
      expect(r.ok ? "ok" : r.error.codigo).toBe("CAJA_ACCION_NO_PERMITIDA");
      expect(await retenido(s)).toBe("50.00");
    });

    it("la base no deja asentar una devolución que no salió de la caja", async () => {
      const s = await conSena();
      const trucha = armarDevolverCobroDeEstadia<TxDeApp, never>({
        transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
        reglas: m.reglas,
        devolucion: {
          reintentos: 1,
          devolverEnTx: async (tx, contexto) => {
            const c = await tx.cobrosDeEstadia.porId(contexto.empresaId, s.cobroId);
            return {
              ok: true,
              valor: {
                movimientoDeDineroId: c?.ingresoId as string,
                asientoId: c?.asientoId as string,
                quedaPorDevolver: { moneda: "ARS", monto: "0.00" },
                yaExistia: false,
              },
            };
          },
          repetirSiOtroGano: (correr) => correr(),
        },
      });
      const r = await sinEscribir(() =>
        trucha(e.gerente, {
          id: randomUUID(),
          ...s,
          cajaId: caja.cajaId,
          medioDePagoId: caja.medios.EFECTIVO as string,
          cuentaDeCobroId: null,
          importe: { moneda: "ARS", monto: "10.00" },
          motivo: "Sin sacar la plata",
        }),
      );
      expect(r.ok).toBe(false);
      expect(JSON.stringify(r)).toContain("devolucion_de_cobro_de_reserva_caja");
    });

    it("0310 no se revierte con señas devueltas", async () => {
      const reversion = await readFile(
        new URL(
          "../../migraciones/reversiones/0310_revertir_devolucion_de_cobro_de_reserva.sql",
          import.meta.url,
        ),
        "utf8",
      );
      const antes = await escrito();
      expect(antes.devoluciones).toBeGreaterThan(0);
      await m.dueno.query("begin");
      await expect(m.dueno.query(reversion)).rejects.toThrow(/no se revierte sin decisión/);
      await m.dueno.query("rollback");
      expect(await escrito()).toEqual(antes);
    });
  });
}
