import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { crearAnulacionDeCobroDeReservas } from "../../src/composicion/anulacion-de-cobro-de-reservas";
import { crearCobroDeReservas } from "../../src/composicion/cobro-de-reservas";
import type { TxDeApp } from "../../src/composicion/conexiones";
import { crearDevolucionDeCobroDeReservas } from "../../src/composicion/devolucion-de-cobro-de-reservas";
import { crearResolucionDeSenaDeReservas } from "../../src/composicion/resolucion-de-sena-de-reservas";
import {
  anularLaResolucionDeSena,
  resolverLaSenaDeLaEstadia,
  type DependenciasDeResolverLaSenaWeb,
} from "../../src/composicion/resolver-sena-de-la-estadia-web";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import type { Transacciones } from "../../src/puertos/transacciones";
import { ayudantesDeHabitaciones } from "./consumos-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { montarVentas, valorDe, type EscenarioDeVentas, type MundoDeVentas } from "./ventas-apoyo";

/**
 * RETENER la seña de una cancelada o DEJARLA A FAVOR (0312; DEC-RES-130 y 135) con una base real y los roles reales: el registro y la cuenta del cliente, juntos o nada.
 * Previene: dos penalidades por un doble clic, que retenido + a favor + devuelto pasen la seña, que alguien sin permiso se aparte de lo propuesto y que una empresa vea lo de otra.
 */

/** Se registran desde `reservas-cuenta.test.ts`, como los del cobro y la devolución. */
export function casosDeRetenerLaSena(): void {
  const base = inject("baseDePruebas");

  describe.skipIf(base === null)("reservas: retener la seña de una cancelada", () => {
    let m: MundoDeVentas;
    let h: ReturnType<typeof ayudantesDeHabitaciones>;
    let e: EscenarioDeVentas;
    let otra: EscenarioDeVentas;
    let caja: Awaited<ReturnType<MundoDeVentas["cajaAbierta"]>>;
    let cobro: ReturnType<typeof crearCobroDeReservas>;
    let devolucion: ReturnType<typeof crearDevolucionDeCobroDeReservas>;
    let anulacion: ReturnType<typeof crearAnulacionDeCobroDeReservas>;
    let resolucion: ReturnType<typeof crearResolucionDeSenaDeReservas>;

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
      devolucion = crearDevolucionDeCobroDeReservas({ transacciones, reglas: m.reglas });
      resolucion = crearResolucionDeSenaDeReservas({ transacciones, reglas: m.reglas });
    });
    afterAll(async () => {
      if (base === null) return;
      await m.cerrar();
    });

    type Sena = Readonly<{ estadiaId: string; cobroId: string }>;
    /** Una estadía de dos noches por 200 con una seña de 100, cancelada con mucho aviso o sin cancelar. */
    const conSena = async (cancelar = true): Promise<Sena> => {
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
      if (cancelar) {
        valorDe(await h.casos.cancelarEstadia(e.gerente, { estadiaId, motivo: "No viaja" }));
      }
      return { estadiaId, cobroId };
    };
    const resolver = (
      s: Sena,
      tipo: "RETENCION" | "A_FAVOR",
      monto: string,
      o: Readonly<{ id?: string; contexto?: ContextoOperativo; motivo?: string | null }> = {},
    ) =>
      resolucion.resolverSenaDeEstadia(o.contexto ?? e.gerente, {
        id: o.id ?? randomUUID(),
        ...s,
        tipo,
        importe: { moneda: "ARS", monto },
        ...(o.motivo === null ? {} : { motivo: o.motivo ?? "Acordado con el huesped" }),
      });
    const devolver = (s: Sena, monto: string) =>
      devolucion.devolverCobroDeEstadia(e.gerente, {
        id: randomUUID(),
        ...s,
        cajaId: caja.cajaId,
        medioDePagoId: caja.medios.EFECTIVO as string,
        cuentaDeCobroId: null,
        importe: { moneda: "ARS", monto },
        motivo: "La pidio",
      });
    const fallo = async (r: Promise<Readonly<{ ok: boolean; error?: unknown }>>) => {
      const s = await r;
      return s.ok ? "ok" : s.error;
    };
    const resultados = (rs: readonly Readonly<{ ok: boolean; error?: unknown }>[]) =>
      rs.map((r) => (r.ok ? "ok" : "no")).sort();
    const contar = (sql: string, s: Sena) => m.contar(sql, [s.cobroId]);
    const resoluciones = (s: Sena) =>
      contar("select count(*) as n from resolucion_de_sena where cobro_id = $1", s);
    const penalidades = (s: Sena) =>
      contar(
        `select count(*) as n from asiento_de_saldo a join resolucion_de_sena r on r.asiento_id = a.id and r.empresa_id = a.empresa_id
          where r.cobro_id = $1 and a.clase = 'PENALIDAD_DE_RESERVA'`,
        s,
      );
    /** Lo que queda de la seña sin usar, según el libro. */
    const libre = async (s: Sena): Promise<string> => {
      const { rows } = await m.dueno.query<{ queda: string }>(
        `select (x.tope - x.importe_imputado)::text as queda from cobro_de_reserva c
           join saldo_de_asiento x on x.empresa_id = c.empresa_id and x.asiento_id = c.asiento_id where c.id = $1`,
        [s.cobroId],
      );
      return rows[0]?.queda as string;
    };

    it("el mismo pedido dos veces, una después de otra y a la vez, deja una sola penalidad", async () => {
      const s = await conSena();
      const id = randomUUID();
      const dos = await Promise.all([
        resolver(s, "RETENCION", "100.00", { id }),
        resolver(s, "RETENCION", "100.00", { id }),
      ]);
      expect(dos.map((r) => valorDe(r).yaEstaba).sort()).toEqual([false, true]);
      expect(valorDe(await resolver(s, "RETENCION", "100.00", { id })).yaEstaba).toBe(true);
      expect(await resoluciones(s)).toBe(1);
      expect(await penalidades(s)).toBe(1);
      expect(await libre(s)).toBe("0.00");
      expect(await fallo(resolver(s, "RETENCION", "50.00", { id }))).toBe("CLAVE_REUTILIZADA");
      // Con la seña resuelta no se anula ni se devuelve.
      expect(
        await fallo(
          anulacion.anularCobroDeEstadia(e.gerente, { id: randomUUID(), ...s, motivo: "Mal" }),
        ),
      ).not.toBe("ok");
      expect(await fallo(devolver(s, "1.00"))).not.toBe("ok");
    });

    it("retenido y a favor no pasan la seña en ningún orden, ni con dos personas a la vez", async () => {
      const favorPrimero = await conSena();
      valorDe(await resolver(favorPrimero, "A_FAVOR", "100.00"));
      expect(await fallo(resolver(favorPrimero, "RETENCION", "60.00"))).toBe(
        "IMPORTE_SUPERA_LA_SENA",
      );
      expect(await fallo(devolver(favorPrimero, "1.00"))).not.toBe("ok");
      expect(await penalidades(favorPrimero)).toBe(0);

      const retenerPrimero = await conSena();
      valorDe(await resolver(retenerPrimero, "RETENCION", "60.00"));
      expect(await fallo(resolver(retenerPrimero, "A_FAVOR", "41.00"))).toBe(
        "IMPORTE_SUPERA_LA_SENA",
      );
      valorDe(await resolver(retenerPrimero, "A_FAVOR", "40.00"));

      const juntas = await conSena();
      const a = await Promise.all([
        resolver(juntas, "RETENCION", "70.00"),
        resolver(juntas, "A_FAVOR", "70.00"),
      ]);
      expect(resultados(a)).toEqual(["no", "ok"]);
      expect(await resoluciones(juntas)).toBe(1);
    });

    it("retener y devolver a la vez la misma seña no pasan lo cobrado", async () => {
      const s = await conSena();
      const a = await Promise.all([resolver(s, "RETENCION", "70.00"), devolver(s, "70.00")]);
      expect(resultados(a)).toEqual(["no", "ok"]);
      expect(await libre(s)).toBe("30.00");
    });

    it("anular la retención es un registro nuevo, la seña vuelve a quedar pendiente y repetirlo no anula de nuevo", async () => {
      const s = await conSena();
      const resolucionId = randomUUID();
      valorDe(await resolver(s, "RETENCION", "100.00", { id: resolucionId }));
      const pedido = {
        id: randomUUID(),
        estadiaId: s.estadiaId,
        resolucionId,
        motivo: "Se retuvo por error",
      };
      const anular = () => resolucion.anularResolucionDeSena(e.gerente, pedido);
      const dos = await Promise.all([anular(), anular()]);
      expect(dos.map((r) => valorDe(r).yaEstaba).sort()).toEqual([false, true]);
      expect(await libre(s)).toBe("100.00");
      expect(await resoluciones(s)).toBe(1);
      valorDe(await devolver(s, "100.00"));
    });

    it("con la seña retenida no se deshace la cancelación; anulada la retención, sí, y la seña sigue cobrada", async () => {
      const s = await conSena();
      const resolucionId = randomUUID();
      valorDe(await resolver(s, "RETENCION", "100.00", { id: resolucionId }));
      const { rows } = await m.dueno.query<{ version: number }>(
        "select version from estadia where id = $1",
        [s.estadiaId],
      );
      const deshacer = () =>
        h.casos.deshacerCambioDeEstadia(e.gerente, {
          id: randomUUID(),
          estadiaId: s.estadiaId,
          versionEsperada: rows[0]?.version as number,
          motivo: "Se cancelo por error",
        });
      expect(await fallo(deshacer())).toBe("SENA_RESUELTA");
      valorDe(
        await resolucion.anularResolucionDeSena(e.gerente, {
          id: randomUUID(),
          estadiaId: s.estadiaId,
          resolucionId,
          motivo: "Se deshace la cancelacion",
        }),
      );
      expect(valorDe(await deshacer()).estadia.estado).toBe("CONFIRMADA");
      expect(await libre(s)).toBe("100.00");
    });

    it("confirmar lo propuesto no pide el permiso de cambiarlo; apartarse sí, con motivo; y ni otra empresa ni una sin cancelar", async () => {
      // Cancelada recién y con la entrada hoy o ya pasada: menos de 48 h, se propone retener todo.
      const s = await conSena();
      const contexto: ContextoOperativo = await personaConRolPropio(m.dueno, {
        empresa: e.empresa,
        sucursal: e.sucursal,
        acciones: ["estadias.cancelar", "folios.ver"],
        ahora: e.gerente.ahora,
      });
      expect(await fallo(resolver(s, "RETENCION", "50.00", { contexto }))).toBe("SIN_PERMISO");
      expect(await fallo(resolver(s, "A_FAVOR", "100.00", { contexto }))).toBe("SIN_PERMISO");
      expect(await fallo(resolver(s, "RETENCION", "50.00", { motivo: null }))).toBe(
        "MOTIVO_INVALIDO",
      );
      expect(await fallo(resolver(s, "RETENCION", "50.00", { contexto: otra.gerente }))).not.toBe(
        "ok",
      );
      expect(await resoluciones(s)).toBe(0);
      valorDe(await resolver(s, "RETENCION", "100.00", { contexto, motivo: null }));

      const viva = await conSena(false);
      expect(await fallo(resolver(viva, "RETENCION", "100.00"))).toBe("TRANSICION_NO_PERMITIDA");
    });

    it("si la seña cambió con la hoja abierta lo dice, y si el importe supera lo que queda también; nada queda escrito", async () => {
      const s = await conSena();
      const pedir = (monto: string, libreVisto: string) =>
        fallo(
          resolucion.resolverSenaDeEstadia(e.gerente, {
            id: randomUUID(),
            ...s,
            tipo: "RETENCION",
            importe: { moneda: "ARS", monto },
            libreVisto,
            motivo: "Acordado",
          }),
        );
      expect(await pedir("150.00", "100.00")).toBe("IMPORTE_SUPERA_LA_SENA");
      valorDe(await devolver(s, "30.00"));
      expect(await pedir("100.00", "100.00")).toBe("SENA_CAMBIO");
      expect(await resoluciones(s)).toBe(0);
      expect(await pedir("70.00", "70.00")).toBe("ok");
    });

    it("desde la pantalla: la cuenta propone y ofrece, el doble toque es una sola, otra sucursal no entra y anular vuelve a ofrecer", async () => {
      const dePantalla: DependenciasDeResolverLaSenaWeb = {
        casosDeUso: () => h.casos,
        consultas: () => h.consultas,
        respuesta: { registrar: () => undefined },
        resolucion: () => resolucion,
      };
      const s = await conSena();
      const enLaCuenta = async () => {
        const c = valorDe(
          await h.consultas.cuentaDeLaEstadia(e.gerente, { estadiaId: s.estadiaId }),
        ).cobros[0];
        return { porResolver: c?.porResolver, resoluciones: c?.resoluciones };
      };
      expect(await enLaCuenta()).toEqual({
        porResolver: {
          propuesto: "100.00",
          destino: "RETENCION",
          libre: "100.00",
          retener: true,
          aFavor: true,
        },
        resoluciones: [],
      });
      const pedido = {
        estadiaId: s.estadiaId,
        cobroId: s.cobroId,
        claveIdempotencia: randomUUID(),
        tipo: "RETENCION",
        importe: "100.00",
        libreVisto: "100.00",
        motivo: "",
      };
      const enviar = (
        crudo: unknown = pedido,
        contexto = e.gerente,
        sucursal: string = e.sucursal,
      ) => resolverLaSenaDeLaEstadia(dePantalla, contexto, sucursal, crudo);
      const ajenos = await Promise.all([
        enviar(pedido, e.gerente, randomUUID()),
        enviar(pedido, otra.gerente, otra.sucursal),
        enviar({ ...pedido, sucursalId: e.sucursal }),
        enviar({ ...pedido, importe: "-100.00" }),
      ]);
      expect(ajenos.map((r) => r.ok)).toEqual([false, false, false, false]);
      expect(await resoluciones(s)).toBe(0);

      const dos = await Promise.all([enviar(), enviar()]);
      expect(dos.map((r) => r.ok)).toEqual([true, true]);
      expect(await resoluciones(s)).toBe(1);
      expect(await penalidades(s)).toBe(1);
      const resuelta = await enLaCuenta();
      expect(resuelta.porResolver).toBeNull();
      expect(resuelta.resoluciones).toMatchObject([{ tipo: "RETENCION", importe: "100.00" }]);

      const anulacionPedida = {
        estadiaId: s.estadiaId,
        resolucionId: resuelta.resoluciones?.[0]?.id,
        claveIdempotencia: randomUUID(),
        motivo: "Se retuvo por error",
      };
      const anular = () =>
        anularLaResolucionDeSena(dePantalla, e.gerente, e.sucursal, anulacionPedida);
      expect((await Promise.all([anular(), anular()])).map((r) => r.ok)).toEqual([true, true]);
      expect(await enLaCuenta()).toEqual({
        porResolver: {
          propuesto: "100.00",
          destino: "RETENCION",
          libre: "100.00",
          retener: true,
          aFavor: true,
        },
        resoluciones: [],
      });
    });
  });
}
