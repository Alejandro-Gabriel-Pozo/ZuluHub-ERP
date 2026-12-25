import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { correrChequeos } from "../../src/adaptadores/postgres/foto-de-ensayo";
import { crearCobranzaACuenta } from "../../src/composicion/cobranza-a-cuenta";
import type { TxDeApp } from "../../src/composicion/conexiones";
import type { Transacciones } from "../../src/puertos/transacciones";
import { HUELLA, claveNueva } from "./caja-apoyo";
import { cuitUnico, sufijoUnico } from "./unicos";
import {
  REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
  cuentaConLinea,
  montarVentas,
  nuevaClave,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * El chequeo posterior del ensayo de migraciones que el dueño aprobó: la CANTIDAD de tickets que siguen EMITIDOS y cuyo cargo en la cuenta corriente ya tiene algo aplicado. Se corre el archivo `.sql` real contra
 * una base real con datos hechos por los casos de uso. Previene: una consulta que no coincide con el esquema o que cuenta otra cosa, y que el ensayo informe «0 trabados» sin estar mirando lo que hay que mirar.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });
const CARPETA = join(import.meta.dirname, "../../arquitectura/operaciones/chequeos-de-ensayo");
const ARCHIVO = "tickets-emitidos-con-cargo-ya-imputado.sql";

describe.skipIf(base === null)(
  "chequeo del ensayo: tickets emitidos con el cargo ya aplicado",
  () => {
    let m: MundoDeVentas;
    let e: EscenarioDeVentas;
    let url = "";

    beforeAll(async () => {
      if (base === null) return;
      m = await montarVentas(base, { conexiones: 8, cuentaCorriente: true });
      e = await m.escenario();
      const u = new URL(base.admin);
      u.pathname = `/${(await m.filas<{ d: string }>("select current_database() as d", []))[0]?.d}`;
      url = u.toString();
    });
    afterAll(async () => {
      if (base === null) return;
      await m.cerrar();
    });

    const contados = async () =>
      (await correrChequeos(url, CARPETA)).find((c) => c.chequeo === ARCHIVO);

    it("no cuenta un ticket con la deuda entera; cuenta el que ya tiene un cobro aplicado", async () => {
      const cliente = randomUUID();
      await m.dueno.query(
        `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por, es_atajo)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', $3, 'CUIT', $4, $5, false)`,
        [cliente, e.empresa, `Cliente ${sufijoUnico()}`, cuitUnico(), e.gerente.personaId],
      );
      await m.dueno.query(
        "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
        [e.empresa, cliente],
      );
      await m.dueno.query(
        `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, clave_idempotencia, huella, habilitada_por)
       values ($1, $2, 30, '100000.00', $3, $4, $5)`,
        [e.empresa, cliente, claveNueva(), HUELLA, e.gerente.personaId],
      );
      for (let i = 0; i < 2; i += 1) {
        const { cuenta } = await cuentaConLinea(m, e, e.gerente);
        valorDe(
          await m.casos.cerrarCuenta(e.gerente, {
            cuentaId: cuenta,
            ejemplarId: nuevoId(),
            clienteId: cliente,
            totalEsperado: { moneda: "ARS", monto: "1000.00" },
          }),
        );
      }
      expect(await contados()).toEqual({ chequeo: ARCHIVO, valor: "0", error: null });

      // Un cobro a cuenta parcial se aplica al cargo más viejo: ese ticket sigue EMITIDO con algo aplicado.
      const caja = await m.cajaAbierta(e, { fondo: "0.00" });
      const casos = crearCobranzaACuenta({
        transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
        reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
      });
      valorDe(
        await casos.cobrarACuenta(e.gerente, {
          claveDeIdempotencia: nuevaClave(),
          clienteId: cliente,
          cajaId: caja.cajaId,
          cobros: [
            {
              medioDePagoId: caja.medios.EFECTIVO as string,
              cuentaDeCobroId: null,
              importe: { moneda: "ARS", monto: "400.00" },
            },
          ],
        }),
      );
      expect(await contados()).toEqual({ chequeo: ARCHIVO, valor: "1", error: null });
    });
  },
);
