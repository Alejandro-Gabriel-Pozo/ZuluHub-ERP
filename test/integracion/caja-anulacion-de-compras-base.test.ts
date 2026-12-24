import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, pagoACuenta, type MundoDePagos } from "./compras-pago-a-cuenta-apoyo";

/**
 * 0244 (DEC-CAJ-146): la BASE no deja confirmar la anulación en caja de un pago o un reintegro de proveedor que siga vigente. Se prueba por fuera del servidor (inserción a mano con el dueño de la base) y
 * anulando desde Compras, que deshace las dos cosas en la misma transacción y no la dispara. Previene: la plata que se mueve sola con la operación vigente.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

describe.skipIf(base === null)(
  "caja: la base no anula un pago o un reintegro vigentes (0244)",
  () => {
    let c: MontajeDeCompras;
    let dueno: pg.Client;
    beforeAll(async () => {
      if (base === null) return;
      c = await montarCompras(base);
      dueno = new pg.Client({ connectionString: c.propia.base.dueno });
      await dueno.connect();
    });
    afterAll(async () => {
      if (base === null) return;
      await dueno.end();
      await c.cerrar();
    });

    const armar = async () => {
      const m = await armarMundo(c);
      const { imputaciones: _i, ...pedido } = pagoACuenta(m);
      void _i;
      const anticipo = valorDe(
        await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never),
      ).pagoId;
      const caja = await c.cajaAbierta(m.e, "10000.00");
      return { m, anticipo, caja };
    };
    type Armado = Awaited<ReturnType<typeof armar>>;
    const pago = async ({ m, caja }: Armado) => {
      const { imputaciones: _i, ...pedido } = pagoACuenta(m, {
        medios: [{ medio: "EFECTIVO", importe: "1000.00" }],
        salidaDeCaja: { cajaId: caja.cajaId, motivo: "Pago a cuenta" },
      });
      void _i;
      return valorDe(await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never))
        .pagoId;
    };
    const reintegro = async ({ m, anticipo, caja }: Armado) =>
      valorDe(
        await c.casos.registrarReintegroDeProveedor(m.e.gerente, {
          clave: nuevoId(),
          proveedorId: m.proveedor,
          fecha: "2026-10-11",
          medios: [{ medio: "EFECTIVO", importe: "300.00" }],
          ingresoDeCaja: { cajaId: caja.cajaId, motivo: "Reintegro del proveedor" },
          creditos: [{ tipo: "PAGO_A_CUENTA", id: anticipo, orden: 1, importe: "300.00" }],
          motivo: "El proveedor devolvió el anticipo",
        } as never),
      ).reintegroId;

    const movimientoDe = async (sesionId: string, clase: string): Promise<string> =>
      (
        await c.filas<{ id: string }>(
          "select id from movimiento_caja where sesion_id = $1 and clase = $2 order by registrado_en desc limit 1",
          [sesionId, clase],
        )
      )[0]?.id as string;
    /** Sin el disparador del alta (exige el contexto firmado): se prueba SOLO la regla diferida de 0244. */
    const anularPorFuera = async (movimientoId: string) => {
      await dueno.query("alter table movimiento_caja disable trigger movimiento_caja_alta");
      try {
        await dueno.query(
          `insert into movimiento_caja (empresa_id, sesion_id, clase, medio_de_pago_id, cuenta_de_cobro_id, importe, motivo, anula_a, clave_idempotencia, huella, registrado_por, registrado_en)
         select empresa_id, sesion_id, 'ANULACION', medio_de_pago_id, cuenta_de_cobro_id, -importe, 'x', id, $2, $3, registrado_por, now() from movimiento_caja where id = $1`,
          [movimientoId, nuevoId(), "a".repeat(64)],
        );
      } finally {
        await dueno.query("alter table movimiento_caja enable trigger movimiento_caja_alta");
      }
    };
    const anulacionesDe = (movimientoId: string) =>
      c.contar("select count(*) as n from movimiento_caja where anula_a = $1", [movimientoId]);
    const desdeCompras = {
      pago: (m: MundoDePagos, pagoId: string) =>
        c.casos.anularPagoACuenta(m.e.gerente, {
          clave: nuevoId(),
          pagoId,
          motivo: "Se cargó mal",
        }),
      reintegro: (m: MundoDePagos, reintegroId: string) =>
        c.casos.anularReintegro(m.e.gerente, {
          clave: nuevoId(),
          reintegroId,
          motivo: "Se cargó mal",
        }),
    };

    it("PAGO vigente: la base rechaza la anulación y no queda nada; anulado desde Compras, pasa y una sola vez", async () => {
      const a = await armar();
      const pagoId = await pago(a);
      const movimiento = await movimientoDe(a.caja.sesionId, "EGRESO_MANUAL");
      await expect(anularPorFuera(movimiento)).rejects.toMatchObject({
        constraint: "movimiento_caja_anulacion_de_pago_vigente",
      });
      expect(await anulacionesDe(movimiento)).toBe(0);
      valorDe(await desdeCompras.pago(a.m, pagoId));
      expect(await anulacionesDe(movimiento)).toBe(1);
    });

    it("REINTEGRO vigente: igual; y la regla se puede revertir y volver a aplicar sin tocar filas", async () => {
      const a = await armar();
      const reintegroId = await reintegro(a);
      const movimiento = await movimientoDe(a.caja.sesionId, "INGRESO_MANUAL");
      await expect(anularPorFuera(movimiento)).rejects.toMatchObject({
        constraint: "movimiento_caja_anulacion_de_reintegro_vigente",
      });
      const leer = (nombre: string) => readFileSync(nombre, "utf8");
      await dueno.query(
        `begin; ${leer("migraciones/reversiones/0244_revertir_no_anular_caja_de_compras_vigente.sql")}; commit;`,
      );
      await dueno.query(
        `begin; ${leer("migraciones/0244_no_anular_caja_de_compras_vigente.sql")}; commit;`,
      );
      await expect(anularPorFuera(movimiento)).rejects.toMatchObject({
        constraint: "movimiento_caja_anulacion_de_reintegro_vigente",
      });
      valorDe(await desdeCompras.reintegro(a.m, reintegroId));
      expect(await anulacionesDe(movimiento)).toBe(1);
    });

    it("un egreso cargado a mano no lo mira: se anula en la base", async () => {
      const a = await armar();
      const { movimientoId } = valorDe(
        await c.cajaCasos.registrarMovimientoManual(a.m.e.gerente, {
          claveDeIdempotencia: nuevoId(),
          sesionId: a.caja.sesionId,
          sentido: "EGRESO",
          importe: { moneda: "ARS", monto: "50.00" },
          motivo: "Cambio",
        } as never),
      );
      await anularPorFuera(movimientoId);
      expect(await anulacionesDe(movimientoId)).toBe(1);
    });
  },
);
