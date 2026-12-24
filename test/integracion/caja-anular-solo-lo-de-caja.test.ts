import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearConsultasDeCaja } from "../../src/modulos/caja/publico";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, pagoACuenta, type MundoDePagos } from "./compras-pago-a-cuenta-apoyo";

/**
 * La anulación común de Caja solo anula lo que se cargó en Caja (lista de permitidos): un reintegro o un pago a un proveedor en efectivo se anulan en Compras, que deshace la operación junto con la plata.
 * Previene: la caja que se mueve sola mientras el reintegro, el pago y el crédito siguen vigentes (plata que sale sin diferencia de arqueo). Con la base, el libro, Compras y la caja reales.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

describe.skipIf(base === null)(
  "caja: la anulación común no toca lo que nació en otra operación",
  () => {
    let c: MontajeDeCompras;
    beforeAll(async () => {
      if (base === null) return;
      c = await montarCompras(base);
    });
    afterAll(async () => {
      if (base !== null) await c.cerrar();
    });

    const armar = async () => {
      const m = await armarMundo(c);
      const { imputaciones: _i, ...pedido } = pagoACuenta(m);
      void _i;
      const pagoId = valorDe(
        await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never),
      ).pagoId;
      const caja = await c.cajaAbierta(m.e, "10000.00");
      return { m, pagoId, caja };
    };
    type Armado = Awaited<ReturnType<typeof armar>>;

    const reintegroEnEfectivo = async ({ m, pagoId, caja }: Armado) =>
      valorDe(
        await c.casos.registrarReintegroDeProveedor(m.e.gerente, {
          clave: nuevoId(),
          proveedorId: m.proveedor,
          fecha: "2026-10-11",
          medios: [{ medio: "EFECTIVO", importe: "300.00" }],
          ingresoDeCaja: { cajaId: caja.cajaId, motivo: "Reintegro del proveedor" },
          creditos: [{ tipo: "PAGO_A_CUENTA", id: pagoId, orden: 1, importe: "300.00" }],
          motivo: "El proveedor devolvió el anticipo",
        } as never),
      ).reintegroId;
    const pagoEnEfectivo = async ({ m, caja }: Armado) => {
      const { imputaciones: _i, ...pedido } = pagoACuenta(m, {
        medios: [{ medio: "EFECTIVO", importe: "1000.00" }],
        salidaDeCaja: { cajaId: caja.cajaId, motivo: "Pago a cuenta" },
      });
      void _i;
      return valorDe(await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never))
        .pagoId;
    };

    const movimientoDe = async (sesionId: string, clase: string): Promise<string> =>
      (
        await c.filas<{ id: string }>(
          "select id from movimiento_caja where sesion_id = $1 and clase = $2 order by registrado_en desc limit 1",
          [sesionId, clase],
        )
      )[0]?.id as string;
    const anularDesdeCaja = (m: MundoDePagos, movimientoId: string, clave = nuevoId()) =>
      c.cajaCasos.anularMovimientoDeCaja(m.e.gerente, {
        claveDeIdempotencia: clave,
        movimientoId,
        motivo: "Me equivoqué",
      });
    /** Todo lo que una anulación podría tocar: la caja, la auditoría, los reintegros, los pagos y el libro. */
    const foto = async (m: MundoDePagos) =>
      JSON.stringify(
        await Promise.all(
          [
            "select id, importe::text from movimiento_caja where empresa_id = $1 order by id",
            "select count(*)::text as n from auditoria_empresa where empresa_id = $1",
            "select id from reintegro_de_proveedor where empresa_id = $1 order by id",
            "select id from pago_a_proveedor where empresa_id = $1 order by id",
            "select id from asiento_de_saldo where empresa_id = $1 order by id",
          ].map((texto) => c.filas(texto, [m.e.empresa])),
        ),
      );
    const enLaLista = async (m: MundoDePagos, sesionId: string, movimientoId: string) => {
      const consultas = crearConsultasDeCaja({
        transacciones: c.entorno,
        reglas: c.reglas,
        // La lista de movimientos no mira tickets.
        tickets: { porCobranzas: () => Promise.reject(new Error("no se usa")) } as never,
      });
      const lista = valorDe(await consultas.movimientosDeSesion(m.e.gerente, { sesionId }));
      return lista.movimientos.find((x) => x.id === movimientoId);
    };
    const anulacionesDe = async (movimientoId: string) =>
      c.contar("select count(*) as n from movimiento_caja where anula_a = $1", [movimientoId]);

    it("un REINTEGRO en efectivo no se anula desde Caja: no cambia nada y la lista no ofrece el botón; desde Compras sí", async () => {
      const a = await armar();
      const reintegroId = await reintegroEnEfectivo(a);
      const movimiento = await movimientoDe(a.caja.sesionId, "INGRESO_MANUAL");
      const antes = await foto(a.m);
      expect(await anularDesdeCaja(a.m, movimiento)).toMatchObject({
        ok: false,
        error: { codigo: "MOVIMIENTO_CON_ORIGEN", origenTipo: "REINTEGRO_DE_PROVEEDOR" },
      });
      expect(await foto(a.m)).toBe(antes);
      expect(await enLaLista(a.m, a.caja.sesionId, movimiento)).toMatchObject({
        anulablePorElActor: false,
        motivoNoAnulable: "CON_ORIGEN",
      });
      valorDe(
        await c.casos.anularReintegro(a.m.e.gerente, {
          clave: nuevoId(),
          reintegroId,
          motivo: "Se cargó mal",
        }),
      );
      expect(await anulacionesDe(movimiento)).toBe(1);
    });

    it("un PAGO A PROVEEDOR en efectivo no se anula desde Caja: no cambia nada y la lista no ofrece el botón; desde Compras sí", async () => {
      const a = await armar();
      const pagoId = await pagoEnEfectivo(a);
      const movimiento = await movimientoDe(a.caja.sesionId, "EGRESO_MANUAL");
      const antes = await foto(a.m);
      expect(await anularDesdeCaja(a.m, movimiento)).toMatchObject({
        ok: false,
        error: { codigo: "MOVIMIENTO_CON_ORIGEN", origenTipo: "PAGO_A_PROVEEDOR" },
      });
      expect(await foto(a.m)).toBe(antes);
      expect(await enLaLista(a.m, a.caja.sesionId, movimiento)).toMatchObject({
        anulablePorElActor: false,
        motivoNoAnulable: "CON_ORIGEN",
      });
      valorDe(
        await c.casos.anularPagoACuenta(a.m.e.gerente, {
          clave: nuevoId(),
          pagoId,
          motivo: "Se cargó mal",
        } as never),
      );
      expect(await anulacionesDe(movimiento)).toBe(1);
    });

    it("CONCURRENCIA: anular desde Caja y desde Compras a la vez, en los dos órdenes: la caja se anula UNA vez y por Compras", async () => {
      for (const cajaPrimero of [true, false]) {
        const a = await armar();
        const reintegroId = await reintegroEnEfectivo(a);
        const movimiento = await movimientoDe(a.caja.sesionId, "INGRESO_MANUAL");
        const desdeCaja = () => anularDesdeCaja(a.m, movimiento);
        const desdeCompras = () =>
          c.casos.anularReintegro(a.m.e.gerente, {
            clave: nuevoId(),
            reintegroId,
            motivo: "Se cargó mal",
          });
        const [primero, segundo] = await Promise.all(
          cajaPrimero ? [desdeCaja(), desdeCompras()] : [desdeCompras(), desdeCaja()],
        );
        const [deCaja, deCompras] = cajaPrimero ? [primero, segundo] : [segundo, primero];
        expect(deCaja?.ok, JSON.stringify(deCaja)).toBe(false);
        expect(deCompras?.ok, JSON.stringify(deCompras)).toBe(true);
        expect(await anulacionesDe(movimiento)).toBe(1);
      }
    });

    it("lo cargado a mano se sigue anulando, y repetir la misma anulación devuelve lo hecho sin escribir", async () => {
      const a = await armar();
      for (const sentido of ["INGRESO", "EGRESO"] as const) {
        const { movimientoId } = valorDe(
          await c.cajaCasos.registrarMovimientoManual(a.m.e.gerente, {
            claveDeIdempotencia: nuevoId(),
            sesionId: a.caja.sesionId,
            sentido,
            importe: { moneda: "ARS", monto: "50.00" },
            motivo: "Cambio",
          } as never),
        );
        expect((await enLaLista(a.m, a.caja.sesionId, movimientoId))?.anulablePorElActor).toBe(
          true,
        );
        const clave = nuevoId();
        expect(valorDe(await anularDesdeCaja(a.m, movimientoId, clave)).yaExistia).toBe(false);
        const antes = await foto(a.m);
        expect(valorDe(await anularDesdeCaja(a.m, movimientoId, clave)).yaExistia).toBe(true);
        expect(await foto(a.m)).toBe(antes);
      }
    });
  },
);
