import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { sql } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { crearCobroDeReservas } from "../../src/composicion/cobro-de-reservas";
import type { TxDeApp } from "../../src/composicion/conexiones";
import { crearDevolucionDeCobroDeReservas } from "../../src/composicion/devolucion-de-cobro-de-reservas";
import { crearResolucionDeSenaDeReservas } from "../../src/composicion/resolucion-de-sena-de-reservas";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { guardarPolitica, verPolitica } from "../../src/composicion/politica-de-cancelacion-web";
import {
  armarCargarPoliticaDeCancelacion,
  crearConsultasDeReservas,
  type EntradaDeCargarPolitica,
} from "../../src/modulos/reservas/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { ayudantesDeHabitaciones } from "./consumos-apoyo";
import { crearBaseAparte } from "./entorno";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { montarVentas, valorDe, type EscenarioDeVentas, type MundoDeVentas } from "./ventas-apoyo";

/**
 * LA POLÍTICA DE CANCELACIÓN por sucursal (0313; DEC-RES-130) con una base real y los roles reales.
 * Previene: dos versiones por un doble clic, que se cambie la regla de reservas ya cargadas (editando, borrando, antedatando o agregando tramos) y que una empresa toque la de otra.
 */

/** Se registran desde `reservas-cuenta.test.ts`. */
export function casosDeLaPoliticaDeCancelacion(): void {
  const base = inject("baseDePruebas");

  describe.skipIf(base === null)("reservas: la política de cancelación de la sucursal", () => {
    let m: MundoDeVentas;
    let h: ReturnType<typeof ayudantesDeHabitaciones>;
    let e: EscenarioDeVentas;
    let otra: EscenarioDeVentas;
    let transacciones: Transacciones<TxDeApp>;
    let guardar: ReturnType<typeof armarCargarPoliticaDeCancelacion>;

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
      transacciones = m.entorno as unknown as Transacciones<TxDeApp>;
      guardar = armarCargarPoliticaDeCancelacion({ transacciones, reglas: m.reglas });
    });
    afterAll(async () => {
      if (base === null) return;
      await m.cerrar();
    });

    type Pedido = Omit<EntradaDeCargarPolitica, "anteriorId"> &
      Partial<Pick<EntradaDeCargarPolitica, "anteriorId">>;
    const vigente = async (): Promise<string | null> =>
      (
        await m.dueno.query<{ id: string }>(
          "select id from politica_de_cancelacion where empresa_id = $1 and sucursal_id = $2 order by creada_en desc limit 1",
          [e.empresa, e.sucursal],
        )
      ).rows[0]?.id ?? null;
    /** Guarda como la pantalla: diciendo qué versión veía (por defecto, la vigente). */
    const cargar = async (contexto: ContextoOperativo, p: Pedido) =>
      guardar(contexto, {
        ...p,
        anteriorId: p.anteriorId === undefined ? await vigente() : p.anteriorId,
      });
    const pedido = (porcentaje: number, o: Partial<Pedido> = {}): Pedido => ({
      id: randomUUID(),
      sucursalId: e.sucursal,
      tramos: [
        { horasAntes: 0, porcentajeQueSeDevuelve: porcentaje, destinoDeLoNoDevuelto: "RETENCION" },
      ],
      texto: "Politica de prueba",
      ...o,
    });
    const versiones = () =>
      m.contar("select count(*) as n from politica_de_cancelacion where empresa_id = $1", [
        e.empresa,
      ]);
    const fallo = async (r: Promise<Readonly<{ ok: boolean; error?: unknown }>>) => {
      const s = await r;
      return s.ok ? "ok" : s.error;
    };
    /** Una escritura cruda con el rol de la aplicación, en el contexto dado. */
    const comoLaApp = async (contexto: ContextoOperativo, consulta: ReturnType<typeof sql>) => {
      try {
        const r = await m.entorno.ejecutar({ contexto }, async (tx) => {
          await consulta.execute(tx.db);
          return { ok: true as const, valor: null };
        });
        return r.ok ? "entro" : "rechazado";
      } catch {
        return "rechazado";
      }
    };

    it("la misma carga dos veces, una después de otra y a la vez, deja una sola versión", async () => {
      const p = pedido(80);
      const antes = await versiones();
      const dos = await Promise.all([cargar(e.gerente, p), cargar(e.gerente, p)]);
      expect(dos.map((r) => valorDe(r).yaEstaba).sort()).toEqual([false, true]);
      expect(valorDe(await cargar(e.gerente, p)).yaEstaba).toBe(true);
      expect(await versiones()).toBe(antes + 1);
      expect(await fallo(cargar(e.gerente, { ...p, texto: "Otro" }))).toBe("CLAVE_REUTILIZADA");
    });

    it("dos personas guardando a la vez sobre la misma versión: entra una sola y la otra se entera", async () => {
      const antes = await versiones();
      const anteriorId = await vigente();
      const dos = await Promise.all([
        cargar(e.gerente, pedido(10, { anteriorId })),
        cargar(e.administrador, pedido(20, { anteriorId })),
      ]);
      expect(dos.map((r) => (r.ok ? "ok" : r.error)).sort()).toEqual([
        "VERSION_DESACTUALIZADA",
        "ok",
      ]);
      expect(await versiones()).toBe(antes + 1);
      // Con la versión vieja tampoco entra después; mirando la vigente, sí.
      expect(await fallo(cargar(e.gerente, pedido(30, { anteriorId })))).toBe(
        "VERSION_DESACTUALIZADA",
      );
      valorDe(await cargar(e.gerente, pedido(30)));
    });

    it("desde la web: sin ninguna muestra la de fábrica sin guardarla, guarda en días como horas y no deja pasar a otra sucursal ni sin permiso", async () => {
      const nueva = await m.escenario();
      const d = {
        consultas: () => crearConsultasDeReservas({ transacciones, reglas: m.reglas }),
        casos: () => ({ cargarPoliticaDeCancelacion: guardar }),
        respuesta: { registrar: () => undefined },
      };
      const ver = () => verPolitica(d, nueva.gerente, nueva.sucursal);
      const antes = await ver();
      expect(antes.ok && [antes.dato.politicaId, antes.dato.tramos.map((t) => t.dias)]).toEqual([
        null,
        [2, 0],
      ]);
      const cuantas = () =>
        m.contar("select count(*) as n from politica_de_cancelacion where empresa_id = $1", [
          nueva.empresa,
        ]);
      expect(await cuantas()).toBe(0);
      const pedidoWeb = {
        clave: randomUUID(),
        anteriorId: null,
        sucursalId: nueva.sucursal,
        texto: "• Con 3 días, se pierde.",
        tramos: [{ dias: 15, porcentaje: 70, destino: "A_FAVOR" }],
      };
      const guardado = await guardarPolitica(d, nueva.gerente, nueva.sucursal, pedidoWeb);
      expect(guardado.ok).toBe(true);
      expect(
        (
          await m.dueno.query(
            "select horas_antes from tramo_de_cancelacion where empresa_id = $1",
            [nueva.empresa],
          )
        ).rows,
      ).toEqual([{ horas_antes: 360 }]);
      const despues = await ver();
      expect(despues.ok && despues.dato.tramos).toEqual(pedidoWeb.tramos);
      // Se cambió de sucursal en otra pestaña: la activa ya no es la que la pantalla mostraba. No se guarda en ninguna.
      const otraActiva = await guardarPolitica(d, nueva.gerente, nueva.otraSucursal, {
        ...pedidoWeb,
        clave: randomUUID(),
        texto: "Otra cosa",
      });
      expect(otraActiva.ok ? "" : otraActiva.error.codigo).toBe("RESERVAS_POLITICA_OTRA_SUCURSAL");
      expect(await cuantas()).toBe(1);
      // Guardar lo mismo que ya rige no crea una versión.
      const vigenteId = despues.ok ? despues.dato.politicaId : null;
      const igualQueAntes = await guardarPolitica(d, nueva.gerente, nueva.sucursal, {
        ...pedidoWeb,
        clave: randomUUID(),
        anteriorId: vigenteId,
      });
      expect(igualQueAntes.ok && igualQueAntes.dato.politicaId).toBe(vigenteId);
      expect(await cuantas()).toBe(1);
      const viejo = await guardarPolitica(d, nueva.gerente, nueva.sucursal, {
        ...pedidoWeb,
        clave: randomUUID(),
      });
      expect(viejo.ok ? "" : viejo.error.codigo).toBe("RESERVAS_POLITICA_CAMBIO");
      for (const [quien, sucursal] of [
        [nueva.operador, nueva.sucursal],
        [nueva.gerente, ""],
      ] as const) {
        expect((await verPolitica(d, quien, sucursal)).ok).toBe(false);
        expect(
          (await guardarPolitica(d, quien, sucursal, { ...pedidoWeb, clave: randomUUID() })).ok,
        ).toBe(false);
      }
      // La sucursal de otra empresa: no se ve nada suyo (todo se filtra por empresa) y no se puede guardar.
      const ajena = await verPolitica(d, nueva.gerente, e.sucursal);
      expect(ajena.ok && ajena.dato.politicaId).toBe(null);
      expect(
        (
          await guardarPolitica(d, nueva.gerente, e.sucursal, {
            ...pedidoWeb,
            clave: randomUUID(),
          })
        ).ok,
      ).toBe(false);
      expect(await cuantas()).toBe(1);
    });

    it("valida los tramos, pide el permiso y no entra a una sucursal de otra empresa", async () => {
      const antes = await versiones();
      const t = (horasAntes: number, porcentajeQueSeDevuelve: number, destino = "RETENCION") => ({
        horasAntes,
        porcentajeQueSeDevuelve,
        destinoDeLoNoDevuelto: destino as "RETENCION",
      });
      for (const tramos of [
        [],
        [t(1.5, 10)],
        [t(0, 101)],
        [t(0, 10, "REGALAR")],
        [t(24, 10), t(24, 20)],
      ]) {
        expect(await fallo(cargar(e.gerente, pedido(0, { tramos })))).toBe("POLITICA_INVALIDA");
      }
      const recepcion = await personaConRolPropio(m.dueno, {
        empresa: e.empresa,
        sucursal: e.sucursal,
        acciones: ["estadias.cancelar"],
        ahora: e.gerente.ahora,
      });
      expect(await fallo(cargar(recepcion, pedido(50)))).toBe("SIN_PERMISO");
      expect(await fallo(cargar(otra.gerente, pedido(50)))).not.toBe("ok");
      expect(await fallo(cargar(e.gerente, pedido(50, { texto: "<x>" })))).toBe(
        "POLITICA_INVALIDA",
      );
      expect(await versiones()).toBe(antes);
    });

    it("la base no deja editarla, borrarla, antedatarla, agregarle tramos ni cargarla a nombre de otro", async () => {
      const id = randomUUID();
      valorDe(await cargar(e.gerente, pedido(31, { id })));
      const intentos = [
        sql`update politica_de_cancelacion set texto = 'x' where id = ${id}`,
        sql`delete from politica_de_cancelacion where id = ${id}`,
        sql`truncate politica_de_cancelacion cascade`,
        sql`delete from tramo_de_cancelacion where politica_id = ${id}`,
        sql`insert into tramo_de_cancelacion (empresa_id, politica_id, horas_antes, porcentaje_que_devuelve, destino_de_lo_no_devuelto) values (${e.empresa}, ${id}, 48, 100, 'RETENCION')`,
        sql`insert into politica_de_cancelacion (id, empresa_id, sucursal_id, creada_por, creada_en) values (${randomUUID()}, ${e.empresa}, ${e.sucursal}, ${e.gerente.personaId}, '2020-01-01')`,
        sql`insert into politica_de_cancelacion (id, empresa_id, sucursal_id, creada_por) values (${randomUUID()}, ${e.empresa}, ${e.sucursal}, ${e.administrador.personaId})`,
        sql`insert into politica_de_cancelacion (id, empresa_id, sucursal_id, creada_por) values (${randomUUID()}, ${otra.empresa}, ${otra.sucursal}, ${e.gerente.personaId})`,
      ];
      for (const intento of intentos) {
        expect(await comoLaApp(e.gerente, intento)).toBe("rechazado");
      }
      expect(
        await m.contar("select count(*) as n from tramo_de_cancelacion where politica_id = $1", [
          id,
        ]),
      ).toBe(1);
    });

    it("cada reserva se rige por la versión que había cuando se cargó", async () => {
      const caja = await m.cajaAbierta(e, { fondo: "0.00" });
      const cobro = crearCobroDeReservas({ transacciones, reglas: m.reglas });
      const resolucion = crearResolucionDeSenaDeReservas({ transacciones, reglas: m.reglas });
      const conSena = async () => {
        const estadiaId = await h.estadia(e.gerente, e.sucursal, { entrar: false });
        valorDe(
          await h.casos.pactarPrecio(e.gerente, {
            id: randomUUID(),
            estadiaId,
            productoId: e.producto,
            total: "200",
          }),
        );
        const cobroId = randomUUID();
        valorDe(
          await cobro.registrarCobroDeEstadia(e.gerente, {
            id: cobroId,
            estadiaId,
            cajaId: caja.cajaId,
            cobros: [
              {
                medioDePagoId: caja.medios.EFECTIVO as string,
                cuentaDeCobroId: null,
                importe: { moneda: "ARS", monto: "100.00" },
              },
            ],
          }),
        );
        return { estadiaId, cobroId };
      };
      const propuesto = async (s: { estadiaId: string; cobroId: string }, monto: string) => {
        valorDe(await h.casos.cancelarEstadia(e.gerente, { estadiaId: s.estadiaId, motivo: "No" }));
        // Retener exactamente lo propuesto no pide motivo: si no fuera lo propuesto, se rechazaría.
        return fallo(
          resolucion.resolverSenaDeEstadia(e.gerente, {
            id: randomUUID(),
            ...s,
            tipo: "RETENCION",
            importe: { moneda: "ARS", monto },
          }),
        );
      };
      valorDe(await cargar(e.gerente, pedido(75)));
      const vieja = await conSena();
      valorDe(await cargar(e.gerente, pedido(40)));
      const nueva = await conSena();
      expect(await propuesto(vieja, "25.00")).toBe("ok");
      expect(await propuesto(nueva, "60.00")).toBe("ok");
    });

    it("con un tramo que deja a favor, eso es lo propuesto: recepción lo confirma, retener en cambio pide el permiso, y todo sigue sumando la seña", async () => {
      const caja = await m.cajaAbierta(e, { fondo: "0.00" });
      const cobro = crearCobroDeReservas({ transacciones, reglas: m.reglas });
      const resolucion = crearResolucionDeSenaDeReservas({ transacciones, reglas: m.reglas });
      const devolucion = crearDevolucionDeCobroDeReservas({ transacciones, reglas: m.reglas });
      // Se devuelve el 70 %; el 30 % restante queda como crédito.
      valorDe(
        await cargar(
          e.gerente,
          pedido(0, {
            tramos: [
              { horasAntes: 0, porcentajeQueSeDevuelve: 70, destinoDeLoNoDevuelto: "A_FAVOR" },
            ],
          }),
        ),
      );
      const estadiaId = await h.estadia(e.gerente, e.sucursal, { entrar: false });
      valorDe(
        await h.casos.pactarPrecio(e.gerente, {
          id: randomUUID(),
          estadiaId,
          productoId: e.producto,
          total: "200",
        }),
      );
      const cobroId = randomUUID();
      const efectivo = caja.medios.EFECTIVO as string;
      valorDe(
        await cobro.registrarCobroDeEstadia(e.gerente, {
          id: cobroId,
          estadiaId,
          cajaId: caja.cajaId,
          cobros: [
            {
              medioDePagoId: efectivo,
              cuentaDeCobroId: null,
              importe: { moneda: "ARS", monto: "100.00" },
            },
          ],
        }),
      );
      valorDe(await h.casos.cancelarEstadia(e.gerente, { estadiaId, motivo: "No" }));
      // Devolver antes una parte no achica lo que corresponde dejar a favor.
      valorDe(
        await devolucion.devolverCobroDeEstadia(e.gerente, {
          id: randomUUID(),
          estadiaId,
          cobroId,
          cajaId: caja.cajaId,
          medioDePagoId: efectivo,
          cuentaDeCobroId: null,
          importe: { moneda: "ARS", monto: "70.00" },
          motivo: "Lo que corresponde",
        }),
      );
      const recepcion = await personaConRolPropio(m.dueno, {
        empresa: e.empresa,
        sucursal: e.sucursal,
        acciones: ["estadias.cancelar", "folios.ver"],
        ahora: e.gerente.ahora,
      });
      const resolver = (tipo: "RETENCION" | "A_FAVOR") =>
        resolucion.resolverSenaDeEstadia(recepcion, {
          id: randomUUID(),
          estadiaId,
          cobroId,
          tipo,
          importe: { moneda: "ARS", monto: "30.00" },
        });
      expect(await fallo(resolver("RETENCION"))).toBe("SIN_PERMISO");
      valorDe(await resolver("A_FAVOR"));
      const sumas = await m.dueno.query<{ devuelto: string; a_favor: string; propuesto: string }>(
        `select (select sum(m.importe) from devolucion_de_cobro_de_reserva d join movimiento_de_dinero m on m.id = d.movimiento_de_dinero_id
                 where d.cobro_id = $1)::text as devuelto,
                r.importe::text as a_favor, r.propuesto::text as propuesto
           from resolucion_de_sena r where r.cobro_id = $1`,
        [cobroId],
      );
      expect(sumas.rows).toEqual([{ devuelto: "70.00", a_favor: "30.00", propuesto: "30.00" }]);
    });

    it("0313 no se revierte con políticas cargadas y sin ellas revierte y vuelve a aplicar", async () => {
      const leer = (nombre: string) =>
        readFile(new URL(`../../migraciones/${nombre}`, import.meta.url), "utf8");
      const reversion = await leer("reversiones/0313_revertir_politica_de_cancelacion.sql");
      await m.dueno.query("begin");
      await expect(m.dueno.query(reversion)).rejects.toThrow(/sin decisión del dueño/);
      await m.dueno.query("rollback");
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        await c.query(reversion);
        await c.query(await leer("0313_politica_de_cancelacion.sql"));
        const hay = await c.query<{ t: string | null }>(
          "select to_regclass('politica_de_cancelacion') as t",
        );
        expect(hay.rows[0]?.t).not.toBeNull();
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });
  });
}
