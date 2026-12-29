import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { esConcurrenciaAgotada } from "./concurrencia-apoyo";
import {
  montarVentas,
  nuevaClave,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * VFCP-10: «Devolver» por otro medio (cualquier medio activo, con motivo y quién) y después anular el ticket con cero por devolver. Casos de uso reales de ventas y de caja sobre una base real. Cubre el
 * flujo del dueño (efectivo cobrado, devuelto por transferencia, anulado sin mover caja), 106b intacto cuando todavía queda algo, el tope «cobrado menos lo ya devuelto» calculado DESPUÉS de tomar el ticket
 * `FOR UPDATE`, la concurrencia, la idempotencia, los permisos, el aislamiento entre empresas, el motivo y quién, y que una anulación que falla no deshace las devoluciones ya hechas.
 * Lo que depende del bloqueo de efectivo de PR-CAJ-1 (`CAJA_SIN_EFECTIVO_SUFICIENTE`) no está acá: PR-CAJ-1 todavía no está en `main`.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

type Fila = Record<string, unknown>;
const ars = (monto: string) => ({ moneda: "ARS", monto });

function falla<E>(r: Readonly<{ ok: true; valor: unknown } | { ok: false; error: E }>): E {
  if (r.ok) throw new Error(`se esperaba un error y vino ok ${JSON.stringify(r.valor)}`);
  return r.error;
}

describe.skipIf(base === null)(
  "ventas: devolver por otro medio y anular con cero por devolver",
  () => {
    let m: MundoDeVentas;
    let fallaInyectada: string | null = null;

    beforeAll(async () => {
      if (base === null) return;
      m = await montarVentas(base, {
        conexiones: 16,
        ajustarTx: (tx) => ({
          ...tx,
          auditoria: {
            ...tx.auditoria,
            registrar: async (entrada) => {
              if (fallaInyectada === entrada.accion) throw new Error("falla inyectada");
              return tx.auditoria.registrar(entrada);
            },
          },
        }),
      });
    });
    afterAll(async () => {
      await m.cerrar();
    });

    type Caja = Awaited<ReturnType<MundoDeVentas["cajaAbierta"]>>;
    type Tipo = "EFECTIVO" | "TARJETA_DEBITO" | "TRANSFERENCIA";
    type Parte = readonly [Tipo, string];

    async function vender(e: EscenarioDeVentas, caja: Caja, partes: readonly Parte[]) {
      const total = partes.reduce((s, [, monto]) => s + Number(monto), 0);
      const r = valorDe(
        await m.casos.venderYCobrar(e.gerente, {
          claveIdempotencia: nuevaClave(),
          cuentaId: nuevoId(),
          ejemplarId: nuevoId(),
          sucursalId: e.sucursal,
          lineas: [
            {
              lineaId: nuevoId(),
              productoId: e.producto,
              opcionIds: [],
              cantidad: String(total / 1000),
            },
          ],
          totalEsperado: ars(total.toFixed(2)),
          cobro: {
            cajaId: caja.cajaId,
            cobros: partes.map(([tipo, monto]) => ({
              medioDePagoId: caja.medios[tipo] as string,
              cuentaDeCobroId: null,
              importe: ars(monto),
            })),
          },
        }),
      );
      const ejemplar = (
        await m.filas<Fila>(
          "select id from ticket_ejemplar where ticket_id = $1 order by numero_de_ejemplar desc limit 1",
          [r.ticketId],
        )
      )[0];
      const cobranza = (
        await m.filas<Fila>("select id from cobranza_de_ticket where ticket_id = $1", [r.ticketId])
      )[0];
      return {
        ticketId: r.ticketId,
        ejemplarId: String(ejemplar?.["id"]),
        cobranzaId: String(cobranza?.["id"]),
      };
    }
    type Ticket = Awaited<ReturnType<typeof vender>>;

    const devolver = (
      e: EscenarioDeVentas,
      caja: Caja,
      t: Pick<Ticket, "cobranzaId">,
      lineas: readonly Parte[],
      cambios: {
        contexto?: ContextoOperativo;
        clave?: string;
        motivo?: string;
        medios?: Caja["medios"];
      } = {},
    ) =>
      m.caja.devolverDinero(cambios.contexto ?? e.gerente, {
        claveDeIdempotencia: cambios.clave ?? nuevaClave(),
        cajaId: caja.cajaId,
        cobranzaId: t.cobranzaId,
        lineas: lineas.map(([tipo, monto]) => ({
          medioDePagoId: (cambios.medios ?? caja.medios)[tipo] as string,
          cuentaDeCobroId: null,
          importe: ars(monto),
        })),
        motivo: cambios.motivo ?? "No alcanzaba el efectivo",
      });
    const anular = (
      e: EscenarioDeVentas,
      t: Pick<Ticket, "ticketId" | "ejemplarId">,
      caja: Pick<Caja, "cajaId"> | null,
      claves: { clave?: string; ejemplarNuevoId?: string } = {},
    ) =>
      m.casos.anularTicket(e.gerente, {
        claveIdempotencia: claves.clave ?? nuevaClave(),
        ticketId: t.ticketId,
        ejemplarBaseId: t.ejemplarId,
        ejemplarNuevoId: claves.ejemplarNuevoId ?? nuevoId(),
        motivo: "Cargado por error",
        sucursalDeTrabajo: e.sucursal,
        ...(caja === null ? {} : { cajaId: caja.cajaId }),
      });

    const estado = async (ticketId: string) =>
      (await m.filas<Fila>("select estado from ticket where id = $1", [ticketId]))[0]?.["estado"];
    const egresos = (t: Pick<Ticket, "cobranzaId">) =>
      m.contar("select count(*) as n from movimiento_de_dinero where devuelve_origen_id = $1", [
        t.cobranzaId,
      ]);
    const devueltoVigente = async (t: Pick<Ticket, "cobranzaId">) =>
      Number(
        (
          await m.filas<Fila>(
            `select coalesce(sum(d.importe), 0)::text as total from movimiento_de_dinero d
            where d.devuelve_origen_id = $1
              and not exists (select 1 from movimiento_caja a where a.anula_a = d.movimiento_id and a.clase = 'ANULACION')`,
            [t.cobranzaId],
          )
        )[0]?.["total"],
      );
    const efectivoDeLaSesion = async (caja: Caja) =>
      Number(
        (
          await m.filas<Fila>(
            "select coalesce(sum(importe), 0)::text as n from movimiento_caja where sesion_id = $1 and medio_de_pago_id = $2",
            [caja.sesionId, caja.medios["EFECTIVO"]],
          )
        )[0]?.["n"],
      );
    const movimientos = (e: EscenarioDeVentas) =>
      m.contar("select count(*) as n from movimiento_caja where empresa_id = $1", [e.empresa]);

    it("el flujo del dueño: cobrado en efectivo, «Devolver» $ 6.000 por transferencia con motivo, y anular procede sin mover caja", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [["EFECTIVO", "6000.00"]]);
      const efectivoAntes = await efectivoDeLaSesion(caja);

      const d = valorDe(await devolver(e, caja, t, [["TRANSFERENCIA", "6000.00"]]));
      expect(d.quedaPorDevolver).toEqual(ars("0.00"));
      expect(await estado(t.ticketId)).toBe("COBRADO");

      const antes = await movimientos(e);
      const r = valorDe(await anular(e, t, caja));
      expect(r.estado).toBe("ANULADO");
      expect(r.devolucion?.devolucionId).toBeNull();
      // Sin mover caja: ni un movimiento nuevo, el efectivo igual y UN solo egreso (el de la transferencia).
      expect(await movimientos(e)).toBe(antes);
      expect(await efectivoDeLaSesion(caja)).toBe(efectivoAntes);
      expect(await egresos(t)).toBe(1);
      expect(await estado(t.ticketId)).toBe("ANULADO");
    });

    it("106b intacto: efectivo $ 6.000 + tarjeta $ 4.000 con $ 2.000 devueltos por transferencia deja $ 8.000 por devolver y anular sigue bloqueando", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [
        ["EFECTIVO", "6000.00"],
        ["TARJETA_DEBITO", "4000.00"],
      ]);
      valorDe(await devolver(e, caja, t, [["TRANSFERENCIA", "2000.00"]]));
      const antes = await movimientos(e);
      expect(falla(await anular(e, t, caja))).toBe("DEVOLUCION_PREVIA_POR_OTRO_MEDIO");
      expect(await movimientos(e)).toBe(antes);
      expect(await estado(t.ticketId)).toBe("COBRADO");
    });

    it("el tope es cobrado menos lo ya devuelto: con $ 6.000 cobrados y $ 2.000 devueltos, $ 5.000 se rechaza y $ 4.000 pasa; $ 7.000 en un ticket de $ 6.000 se rechaza", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [["EFECTIVO", "6000.00"]]);
      expect(falla(await devolver(e, caja, t, [["TRANSFERENCIA", "7000.00"]]))).toMatchObject({
        error: "DEVOLUCION_SUPERA_EL_TOPE",
        parametros: { importe: "6000.00", devuelto: "0.00" },
      });
      valorDe(await devolver(e, caja, t, [["TRANSFERENCIA", "2000.00"]]));
      expect(falla(await devolver(e, caja, t, [["TARJETA_DEBITO", "5000.00"]]))).toMatchObject({
        error: "DEVOLUCION_SUPERA_EL_TOPE",
        parametros: { importe: "4000.00", devuelto: "2000.00" },
      });
      const ok = valorDe(await devolver(e, caja, t, [["TARJETA_DEBITO", "4000.00"]]));
      expect(ok.quedaPorDevolver).toEqual(ars("0.00"));
      expect(await devueltoVigente(t)).toBe(6000);
    });

    it("el tope se calcula DESPUÉS de tomar el ticket: con el ticket tomado por otra transacción, «Devolver» espera y, al soltarlo, calcula su tope y entra", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [["EFECTIVO", "6000.00"]]);
      const otra = new pg.Client({ connectionString: m.propia.base.dueno });
      await otra.connect();
      try {
        await otra.query("begin");
        await otra.query("select id from ticket where id = $1 for update", [t.ticketId]);
        let termino = false;
        const pedida = devolver(e, caja, t, [["TRANSFERENCIA", "4000.00"]]).then((r) => {
          termino = true;
          return r;
        });
        await new Promise((r) => setTimeout(r, 1500));
        // Mientras el ticket esté tomado, la devolución no avanza ni calcula nada.
        expect(termino).toBe(false);
        // Suelta el ticket: recién ahí la devolución toma lo cobrado menos lo ya devuelto, calcula su tope y escribe.
        await otra.query("commit");
        const r = await pedida;
        expect(termino).toBe(true);
        expect(r.ok).toBe(true);
      } finally {
        await otra.query("rollback").catch(() => undefined);
        await otra.end();
      }
      expect(await devueltoVigente(t)).toBe(4000);
    });

    it("dos «Devolver» a la vez por medios distintos que juntos superan lo cobrado: una sola pasa y la otra recibe el tope (50 repeticiones)", async () => {
      const e = await m.escenario();
      for (let i = 0; i < 50; i++) {
        const caja = await m.cajaAbierta(e);
        const t = await vender(e, caja, [["EFECTIVO", "6000.00"]]);
        m.armarBarrera(2);
        let a, b;
        try {
          [a, b] = await Promise.all([
            devolver(e, caja, t, [["TRANSFERENCIA", "4000.00"]]),
            devolver(e, caja, t, [["TARJETA_DEBITO", "4000.00"]]),
          ]);
        } finally {
          m.soltarBarrera();
        }
        const pasaron = [a, b].filter((r) => r.ok).length;
        const rechazadas = [a, b].filter((r) => !r.ok);
        expect(pasaron, `ronda ${i}`).toBe(1);
        for (const r of rechazadas) {
          const error = r.ok ? null : r.error;
          const superaElTope =
            typeof error === "object" &&
            error !== null &&
            "error" in error &&
            error.error === "DEVOLUCION_SUPERA_EL_TOPE";
          expect(superaElTope || esConcurrenciaAgotada(error), `ronda ${i}`).toBe(true);
        }
        expect(await devueltoVigente(t), `ronda ${i}`).toBeLessThanOrEqual(6000);
        expect(await egresos(t), `ronda ${i}`).toBe(1);
      }
    });

    it("idempotencia: el mismo «Devolver» (misma clave) dos veces deja UN solo egreso; el doble clic en «Anular» tras el cero es una sola anulación y no mueve nada", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [["EFECTIVO", "3000.00"]]);
      const clave = nuevaClave();
      const primera = valorDe(
        await devolver(e, caja, t, [["TRANSFERENCIA", "3000.00"]], { clave }),
      );
      const segunda = valorDe(
        await devolver(e, caja, t, [["TRANSFERENCIA", "3000.00"]], { clave }),
      );
      expect(segunda.yaExistia).toBe(true);
      expect(segunda.devolucionId).toBe(primera.devolucionId);
      expect(await egresos(t)).toBe(1);

      const claves = { clave: nuevaClave(), ejemplarNuevoId: nuevoId() };
      valorDe(await anular(e, t, caja, claves));
      const entre = await movimientos(e);
      const repetida = valorDe(await anular(e, t, caja, claves));
      expect(repetida.yaExistia).toBe(true);
      expect(await movimientos(e)).toBe(entre);
      expect(
        await m.contar("select count(*) as n from ticket_correccion where ticket_id = $1", [
          t.ticketId,
        ]),
      ).toBe(1);
    });

    it("permisos y aislamiento: un operador no puede «Devolver»; un medio de otra empresa se rechaza y no se escribe nada", async () => {
      const e = await m.escenario();
      const otra = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const cajaAjena = await m.cajaAbierta(otra);
      const t = await vender(e, caja, [["EFECTIVO", "2000.00"]]);
      const antes = await movimientos(e);
      expect(
        falla(await devolver(e, caja, t, [["TRANSFERENCIA", "1000.00"]], { contexto: e.operador })),
      ).toBe("SIN_PERMISO");
      const conMedioAjeno = await devolver(e, caja, t, [["TRANSFERENCIA", "1000.00"]], {
        medios: cajaAjena.medios,
      });
      expect(conMedioAjeno.ok).toBe(false);
      // Un usuario de otra empresa no ve ni toca la cobranza.
      expect(falla(await devolver(otra, cajaAjena, t, [["TRANSFERENCIA", "1000.00"]]))).toBe(
        "COBRANZA_NO_ENCONTRADA",
      );
      expect(await movimientos(e)).toBe(antes);
      expect(await egresos(t)).toBe(0);
    });

    it("motivo y quién: sin motivo se rechaza; con motivo queda quién, cuándo y por qué en el movimiento y en la auditoría", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [["EFECTIVO", "2000.00"]]);
      const antes = await movimientos(e);
      for (const motivo of ["", "   "]) {
        expect(falla(await devolver(e, caja, t, [["TRANSFERENCIA", "1000.00"]], { motivo }))).toBe(
          "MOTIVO_INVALIDO",
        );
      }
      expect(await movimientos(e)).toBe(antes);
      const d = valorDe(
        await devolver(e, caja, t, [["TRANSFERENCIA", "1000.00"]], {
          motivo: "Sin efectivo en la caja",
        }),
      );
      const acto = (
        await m.filas<Fila>(
          "select motivo, registrado_por, registrado_en from movimiento_de_dinero where devolucion_id = $1",
          [d.devolucionId],
        )
      )[0];
      expect(acto?.["motivo"]).toBe("Sin efectivo en la caja");
      expect(acto?.["registrado_por"]).toBe(e.gerente.personaId);
      expect(acto?.["registrado_en"]).toBeInstanceOf(Date);
      const constancia = (await m.auditoria(e.empresa, "DEVOLUCION_REGISTRADA")).at(-1);
      expect(constancia?.["actor_persona_id"]).toBe(e.gerente.personaId);
      expect(constancia?.["despues"]).toMatchObject({
        devolucionId: d.devolucionId,
        motivo: "Sin efectivo en la caja",
      });
    });

    it("atomicidad: si la anulación con cero por devolver falla a mitad, el ticket sigue cobrado y las devoluciones ya hechas NO se revierten", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [["EFECTIVO", "2000.00"]]);
      valorDe(await devolver(e, caja, t, [["TRANSFERENCIA", "2000.00"]]));
      fallaInyectada = "TICKET_ANULADO";
      try {
        await expect(anular(e, t, caja)).rejects.toThrow();
      } finally {
        fallaInyectada = null;
      }
      expect(await estado(t.ticketId)).toBe("COBRADO");
      expect(
        await m.contar("select count(*) as n from ticket_correccion where ticket_id = $1", [
          t.ticketId,
        ]),
      ).toBe(0);
      expect(await egresos(t)).toBe(1);
      expect(await devueltoVigente(t)).toBe(2000);
      // Sin la falla, anula.
      expect(valorDe(await anular(e, t, caja)).estado).toBe("ANULADO");
    });

    it("una devolución cuyo ticket está anulado no se puede anular (se mantiene)", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [["EFECTIVO", "2000.00"]]);
      const d = valorDe(await devolver(e, caja, t, [["TRANSFERENCIA", "2000.00"]]));
      valorDe(await anular(e, t, caja));
      expect(
        falla(
          await m.caja.anularDevolucion(e.gerente, {
            claveDeIdempotencia: nuevaClave(),
            devolucionId: d.devolucionId,
            motivo: "Para quedarme con la plata",
          }),
        ),
      ).toBe("DEVOLUCION_DE_TICKET_ANULADO");
      expect(await devueltoVigente(t)).toBe(2000);
    });
  },
);
