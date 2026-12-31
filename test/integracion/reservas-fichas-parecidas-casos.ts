import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  registrarElCobroDeLaEstadia,
  verElCobroDeLaEstadia,
  type DependenciasDeCobroDeLaEstadiaWeb,
} from "../../src/composicion/cobro-de-la-estadia-web";
import { crearCobroDeReservas } from "../../src/composicion/cobro-de-reservas";
import type { TxDeApp } from "../../src/composicion/conexiones";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { crearConsultasDeEmpresas } from "../../src/modulos/empresas/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { ayudantesDeHabitaciones } from "./consumos-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { nombreUnico } from "./unicos";
import {
  FECHA_DE_NEGOCIO,
  montarVentas,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * «Avisá fichas parecidas, sin vincular sola» (DEC-RES-152) con una base real. Previene: atarle plata a la ficha de otra persona sin que nadie la haya elegido, ofrecer la ficha de otra empresa o
 * desactivada, que quien no puede ver clientes vea nombres y que un doble toque o dos personas a la vez dejen dos vínculos o dos cobros.
 */

/** Se registran desde `reservas-cuenta.test.ts`. */
export function casosDeLasFichasParecidas(): void {
  const base = inject("baseDePruebas");

  describe.skipIf(base === null)("reservas: fichas parecidas al cobrar", () => {
    let m: MundoDeVentas;
    let h: ReturnType<typeof ayudantesDeHabitaciones>;
    let e: EscenarioDeVentas;
    let otra: EscenarioDeVentas;
    let caja: Awaited<ReturnType<MundoDeVentas["cajaAbierta"]>>;
    let cobro: ReturnType<typeof crearCobroDeReservas>;
    let telefonos = 0;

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
      cobro = crearCobroDeReservas({
        transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
        reglas: m.reglas,
      });
    });
    afterAll(async () => {
      if (base === null) return;
      await m.cerrar();
    });

    const telefono = () => `11 5555-${String(1000 + ++telefonos)}`;
    const ficha = async (
      o: Readonly<{
        nombre?: string;
        telefono?: string;
        email?: string;
        estado?: "ACTIVA" | "INACTIVA";
        cliente?: boolean;
        de?: EscenarioDeVentas;
      }>,
    ): Promise<string> => {
      const id = randomUUID();
      const de = o.de ?? e;
      await m.dueno.query(
        `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, telefono, email, estado, creado_por)
         values ($1, $2, gen_random_uuid(), 'HUMANA', $3, $4, $5, $6, $7)`,
        [
          id,
          de.empresa,
          o.nombre ?? nombreUnico("Ficha"),
          o.telefono ?? null,
          o.email ?? null,
          o.estado ?? "ACTIVA",
          de.gerente.personaId,
        ],
      );
      if (o.cliente !== false) {
        await m.dueno.query(
          "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
          [de.empresa, id],
        );
      }
      return id;
    };
    type Titular = Readonly<{ titular: string; telefono?: string; email?: string }>;
    /** Estadías sin cliente, con 200 pactados cada una; más de una, en la misma reserva. */
    const estadias = async (...titulares: readonly Titular[]): Promise<string[]> => {
      const habitaciones = [];
      for (const t of titulares) {
        habitaciones.push({
          id: randomUUID(),
          habitacionId: await h.habitacion(e.gerente, e.sucursal),
          entrada: FECHA_DE_NEGOCIO,
          salida: "2026-11-11",
          adultos: 1,
          menores: 0,
          ...t,
        });
      }
      valorDe(await h.casos.crearReserva(e.gerente, { id: randomUUID(), habitaciones }));
      for (const { id } of habitaciones) {
        valorDe(
          await h.casos.pactarPrecio(e.gerente, {
            id: randomUUID(),
            estadiaId: id,
            productoId: e.producto,
            total: "200",
          }),
        );
      }
      return habitaciones.map((x) => x.id);
    };
    const estadia = async (t: Titular) => (await estadias(t))[0] as string;
    const cobrar = (
      estadiaId: string,
      o: Readonly<{ id?: string; ficha?: string; contexto?: ContextoOperativo }> = {},
    ) =>
      cobro.registrarCobroDeEstadia(o.contexto ?? e.gerente, {
        id: o.id ?? randomUUID(),
        estadiaId,
        cajaId: caja.cajaId,
        cobros: [
          {
            medioDePagoId: caja.medios.EFECTIVO as string,
            cuentaDeCobroId: null,
            importe: { moneda: "ARS", monto: "10.00" },
          },
        ],
        ...(o.ficha === undefined ? {} : { ficha: o.ficha }),
      });
    const fallo = async (r: ReturnType<typeof cobrar>) => {
      const s = await r;
      return s.ok ? "ok" : s.error;
    };
    const ofrecidas = async (estadiaId: string, contexto = e.gerente) =>
      valorDe(await h.consultas.fichasParecidasParaCobrar(contexto, { estadiaId }));
    const clienteDe = async (estadiaId: string) =>
      (
        await m.dueno.query<{ parte_id: string | null }>(
          "select parte_id from estadia where id = $1",
          [estadiaId],
        )
      ).rows[0]?.parte_id ?? null;
    const escrito = async () => ({
      fichas: await m.contar("select count(*) as n from parte where empresa_id = $1", [e.empresa]),
      cobros: await m.contar("select count(*) as n from cobro_de_reserva where empresa_id = $1", [
        e.empresa,
      ]),
      ingresos: await m.contar(
        "select count(*) as n from movimiento_de_dinero where empresa_id = $1",
        [e.empresa],
      ),
    });

    it("con el mismo teléfono, email o nombre no cobra sola: se ofrecen, y la elegida queda vinculada sin ficha nueva", async () => {
      const tel = telefono();
      const porTelefono = await ficha({ nombre: "Otra Persona Uno", telefono: tel });
      const porEmail = await ficha({ nombre: "Otra Persona Dos", email: "ana.uno@hotel.com" });
      const porNombre = await ficha({ nombre: "Ána Parecida" });
      const id = await estadia({
        titular: "ana parecida",
        telefono: `+${tel.replace(/\D/g, "")}`,
        email: "Ana.Uno@hotel.com",
      });
      const lista = await ofrecidas(id);
      expect(Object.fromEntries(lista.map((f) => [f.parteId, f.coincide.join()]))).toEqual({
        [porTelefono]: "TELEFONO",
        [porEmail]: "EMAIL",
        [porNombre]: "NOMBRE",
      });
      expect(
        lista.every(
          (f) =>
            Object.keys(f).sort().join() === "coincide,indistinguible,nombre,parteId,pistas" &&
            f.pistas.length === 0,
        ),
      ).toBe(true);
      const antes = await escrito();
      expect(await fallo(cobrar(id))).toBe("HAY_FICHAS_PARECIDAS");
      expect(await escrito()).toEqual(antes);
      expect(await clienteDe(id)).toBeNull();

      valorDe(await cobrar(id, { ficha: porEmail }));
      expect(await clienteDe(id)).toBe(porEmail);
      expect((await escrito()).fichas).toBe(antes.fichas);
      expect(await ofrecidas(id)).toEqual([]);
    });

    it("dos homónimos se distinguen con el final del teléfono; solo quien puede ver clientes recibe ese dato", async () => {
      const una = await ficha({ nombre: "Juan Homonimo", telefono: "11 4000-1111" });
      const dos = await ficha({ nombre: "Juan Homonimo", telefono: "11 4000-2222" });
      const id = await estadia({ titular: "Juan Homonimo" });
      const lista = await ofrecidas(id);
      expect(Object.fromEntries(lista.map((f) => [f.parteId, f.pistas]))).toEqual({
        [una]: [{ tipo: "TELEFONO", termina: "1111" }],
        [dos]: [{ tipo: "TELEFONO", termina: "2222" }],
      });
      expect(lista.map((f) => f.indistinguible)).toEqual([false, false]);
    });

    it("«NUEVA» arma otra ficha aunque haya parecidas; sin parecidas cobra como siempre", async () => {
      const tel = telefono();
      const vieja = await ficha({ telefono: tel });
      const id = await estadia({ titular: nombreUnico("Huésped"), telefono: tel });
      const antes = await escrito();
      valorDe(await cobrar(id, { ficha: "NUEVA" }));
      expect((await escrito()).fichas).toBe(antes.fichas + 1);
      const nueva = await clienteDe(id);
      expect(nueva).not.toBe(vieja);
      // La recién armada, sin documento, también se ofrece la próxima vez.
      const vuelve = await estadia({ titular: nombreUnico("Huésped"), telefono: tel });
      expect((await ofrecidas(vuelve)).map((f) => f.parteId).sort()).toEqual([vieja, nueva].sort());

      const solo = await estadia({ titular: nombreUnico("Nadie"), telefono: telefono() });
      expect(await ofrecidas(solo)).toEqual([]);
      expect(await fallo(cobrar(solo))).toBe("ok");
    });

    it("no ofrece ni acepta la de otra empresa, la desactivada, la que no es de cliente ni la que no se parece", async () => {
      const tel = telefono();
      const ajenas = [
        await ficha({ telefono: tel, de: otra }),
        await ficha({ telefono: tel, estado: "INACTIVA" }),
        await ficha({ telefono: tel, cliente: false }),
        await ficha({ telefono: telefono() }),
        randomUUID(),
      ];
      const id = await estadia({ titular: nombreUnico("Huésped"), telefono: tel });
      expect(await ofrecidas(id)).toEqual([]);
      const antes = await escrito();
      for (const elegida of ajenas) {
        expect(await fallo(cobrar(id, { ficha: elegida }))).toBe("FICHA_ELEGIDA_NO_DISPONIBLE");
      }
      expect(await fallo(cobrar(id, { ficha: "cualquiera" }))).toBe("IDENTIFICADOR_INVALIDO");
      expect(await escrito()).toEqual(antes);
      expect(await clienteDe(id)).toBeNull();
    });

    it("sin permiso de ver clientes no ve ninguna ni puede elegir, y el cobro arma la ficha como siempre", async () => {
      const tel = telefono();
      const vieja = await ficha({ telefono: tel });
      const id = await estadia({ titular: nombreUnico("Huésped"), telefono: tel });
      const sinVer = await personaConRolPropio(m.dueno, {
        empresa: e.empresa,
        sucursal: e.sucursal,
        acciones: [
          "reservas.registrar_cobro",
          "ingresos_de_dinero.registrar",
          "estadias.editar",
          "partes.crear",
        ],
        ahora: e.gerente.ahora,
      });
      expect(await ofrecidas(id, sinVer)).toEqual([]);
      expect(await fallo(cobrar(id, { contexto: sinVer, ficha: vieja }))).toBe(
        "FICHA_ELEGIDA_NO_DISPONIBLE",
      );
      expect(await fallo(cobrar(id, { contexto: sinVer }))).toBe("ok");
      expect(await clienteDe(id)).not.toBe(vieja);
    });

    it("doble toque con la elegida: un cobro y un vínculo; otra elección con la misma clave no pasa, y dos personas eligiendo distinto a la vez: entra una", async () => {
      const tel = telefono();
      const [una, dos] = [await ficha({ telefono: tel }), await ficha({ telefono: tel })];
      const id = await estadia({ titular: nombreUnico("Huésped"), telefono: tel });
      const clave = randomUUID();
      const antes = await escrito();
      const toques = await Promise.all([
        cobrar(id, { id: clave, ficha: una }),
        cobrar(id, { id: clave, ficha: una }),
      ]);
      expect(toques.map((r) => valorDe(r).yaEstaba).sort()).toEqual([false, true]);
      expect((await escrito()).cobros).toBe(antes.cobros + 1);
      expect(await fallo(cobrar(id, { id: clave, ficha: dos }))).toBe("CLAVE_REUTILIZADA");

      const otraTel = telefono();
      const [a, b] = [await ficha({ telefono: otraTel }), await ficha({ telefono: otraTel })];
      const disputada = await estadia({ titular: nombreUnico("Huésped"), telefono: otraTel });
      const previo = await escrito();
      const juntos = await Promise.all([
        fallo(cobrar(disputada, { ficha: a })),
        fallo(cobrar(disputada, { ficha: b })),
      ]);
      expect(juntos.map(String).sort()).toEqual(["FICHA_ELEGIDA_NO_DISPONIBLE", "ok"]);
      expect((await escrito()).cobros).toBe(previo.cobros + 1);
      expect([a, b]).toContain(await clienteDe(disputada));
    });

    it("en una reserva de varias habitaciones, la elegida queda en las de la misma persona y no en las de otra", async () => {
      const tel = telefono();
      const elegida = await ficha({ telefono: tel });
      const juan = nombreUnico("Juan");
      const [primera, segunda, deOtro] = (await estadias(
        { titular: juan, telefono: tel },
        { titular: juan },
        { titular: nombreUnico("Maria") },
      )) as [string, string, string];
      valorDe(await cobrar(primera, { ficha: elegida }));
      expect([await clienteDe(primera), await clienteDe(segunda)]).toEqual([elegida, elegida]);
      expect(await clienteDe(deOtro)).toBeNull();
      // La otra habitación de la misma persona ya no ofrece nada: tiene cliente.
      expect(await ofrecidas(segunda)).toEqual([]);
    });

    it("desde la pantalla: la hoja ofrece las parecidas y, si cambiaron mientras tanto, dice que los datos cambiaron", async () => {
      const d: DependenciasDeCobroDeLaEstadiaWeb = {
        casosDeUso: () => h.casos,
        consultas: () => h.consultas,
        respuesta: { registrar: () => undefined },
        cobro: () => cobro,
        cajas: () => m.consultas,
        sucursales: () => crearConsultasDeEmpresas({ transacciones: m.entorno, reglas: m.reglas }),
      };
      const tel = telefono();
      const vieja = await ficha({ nombre: "Ficha De Pantalla", telefono: tel });
      const id = await estadia({ titular: nombreUnico("Huésped"), telefono: tel });
      expect(await verElCobroDeLaEstadia(d, e.gerente, e.sucursal, id)).toMatchObject({
        ok: true,
        dato: {
          parecidas: [
            {
              parteId: vieja,
              nombre: "Ficha De Pantalla",
              coincide: ["TELEFONO"],
              pistas: [],
              indistinguible: false,
            },
          ],
        },
      });
      const pedir = (elegida?: string) =>
        registrarElCobroDeLaEstadia(d, e.gerente, e.sucursal, {
          estadiaId: id,
          claveIdempotencia: randomUUID(),
          cajaId: caja.cajaId,
          cobros: [
            {
              medioDePagoId: caja.medios.EFECTIVO as string,
              cuentaDeCobroId: null,
              importe: { moneda: "ARS", monto: "10.00" },
            },
          ],
          ...(elegida === undefined ? {} : { ficha: elegida }),
        });
      const cambiaron = { ok: false, error: { codigo: "FISCAL_VERSION_DESACTUALIZADA" } };
      expect(await pedir()).toMatchObject(cambiaron);
      await m.dueno.query("update parte set estado = 'INACTIVA' where id = $1", [vieja]);
      expect(await pedir(vieja)).toMatchObject(cambiaron);
      expect(await pedir("NUEVA")).toMatchObject({ ok: true });
    });
  });
}
