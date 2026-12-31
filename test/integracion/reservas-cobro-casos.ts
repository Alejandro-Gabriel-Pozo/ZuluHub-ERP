import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import type { Respuesta } from "../../src/capacidades/experiencia/respuesta";
import {
  preguntarPorElCobro,
  registrarElCobroDeLaEstadia,
  verElCobroDeLaEstadia,
  type DependenciasDeCobroDeLaEstadiaWeb,
} from "../../src/composicion/cobro-de-la-estadia-web";
import { crearCobroDeReservas } from "../../src/composicion/cobro-de-reservas";
import type { TxDeApp } from "../../src/composicion/conexiones";
import { crearConsultasDeEmpresas } from "../../src/modulos/empresas/publico";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { cobrosDeSenaDeLaEstadiaEnTx } from "../../src/modulos/reservas/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { ayudantesDeHabitaciones } from "./consumos-apoyo";
import { crearBaseAparte } from "./entorno";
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
 * EL COBRO DE LA SEÑA de una estadía (T5, PR 1) con una base real y los roles reales: el ingreso en caja, la seña en la cuenta del cliente y el vínculo con la estadía, todo junto o nada.
 * Previene: cobrar dos veces por un doble clic, dos cajas que juntas cobran más que el saldo, plata en caja sin estadía, cobrar una noche sin precio y ver o cobrar datos de otra empresa o sucursal.
 */

/** Se registran desde `reservas-cuenta.test.ts`: es el mismo tema (la cuenta de la estadía). */
export function casosDelCobroDeEstadia(): void {
  const base = inject("baseDePruebas");

  const migracion = (ruta: string) =>
    readFile(new URL(`../../migraciones/${ruta}`, import.meta.url), "utf8");

  describe.skipIf(base === null)("reservas: cobro de la seña de una estadía", () => {
    let m: MundoDeVentas;
    let h: ReturnType<typeof ayudantesDeHabitaciones>;
    let e: EscenarioDeVentas;
    let otra: EscenarioDeVentas;
    let caja: Awaited<ReturnType<MundoDeVentas["cajaAbierta"]>>;
    let cobro: ReturnType<typeof crearCobroDeReservas>;
    let sucursales: ReturnType<typeof crearConsultasDeEmpresas>;

    beforeAll(async () => {
      if (base === null) return;
      m = await montarVentas(base, { conexiones: 16, cuentaCorriente: true, habitaciones: true });
      h = ayudantesDeHabitaciones(m);
      e = await m.escenario();
      otra = await m.escenario();
      // El cobro de señas nace apagado: se enciende en las dos empresas, como lo haría la plataforma.
      await encender(e.empresa, 1, "1");
      await encender(otra.empresa, 1, "1");
      caja = await m.cajaAbierta(e, { fondo: "0.00" });
      cobro = crearCobroDeReservas({
        transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
        reglas: m.reglas,
      });
      sucursales = crearConsultasDeEmpresas({ transacciones: m.entorno, reglas: m.reglas });
    });
    afterAll(async () => {
      if (base === null) return;
      await m.cerrar();
    });

    /** El ajuste de la plataforma sobre `cobro_de_senas` de una empresa (`1` encendido, `0` apagado). */
    const encender = (empresa: string, numero: number, valor: "0" | "1") =>
      m.dueno.query(
        `insert into ajuste_de_perilla (tenant_id, empresa_id, perilla, numero, valor, vigente_desde, motivo, asignado_por, creado_en)
         select tenant_id, id, 'cobro_de_senas', $2, $3, $4, 'prueba', 'prueba', $4 from empresa where id = $1`,
        // Fechado antes del reloj de las pruebas.
        [empresa, numero, valor, "2020-01-01T00:00:00Z"],
      );

    /** Una estadía de dos noches; con `total`, ese precio pactado repartido en las dos. */
    const estadia = async (
      total: string | null = "200",
      opciones: Parameters<typeof h.estadia>[2] = {},
    ): Promise<string> => {
      const estadiaId = await h.estadia(e.gerente, e.sucursal, opciones);
      if (total !== null) {
        valorDe(
          await h.casos.pactarPrecio(e.gerente, {
            id: randomUUID(),
            estadiaId,
            productoId: e.producto,
            total,
          }),
        );
      }
      return estadiaId;
    };
    const cobrar = (
      estadiaId: string,
      monto: string,
      o: Readonly<{ id?: string; contexto?: ContextoOperativo; cajaId?: string }> = {},
    ) =>
      cobro.registrarCobroDeEstadia(o.contexto ?? e.gerente, {
        id: o.id ?? randomUUID(),
        estadiaId,
        cajaId: o.cajaId ?? caja.cajaId,
        cobros: [
          {
            medioDePagoId: caja.medios.EFECTIVO as string,
            cuentaDeCobroId: null,
            importe: { moneda: "ARS", monto },
          },
        ],
      });
    const fallo = async (r: ReturnType<typeof cobrar>) => {
      const s = await r;
      return s.ok ? null : s.error;
    };
    const cuenta = async (estadiaId: string) =>
      valorDe(await h.consultas.cuentaDeLaEstadia(e.gerente, { estadiaId }));
    /** Todo lo que un cobro escribe: para comprobar que un rechazo no deja nada. */
    const escrito = async () => ({
      ingresos: await m.contar(
        "select count(*) as n from movimiento_de_dinero where empresa_id = $1",
        [e.empresa],
      ),
      enCaja: await m.contar("select count(*) as n from movimiento_caja where empresa_id = $1", [
        e.empresa,
      ]),
      senas: await m.contar(
        "select count(*) as n from asiento_de_saldo where empresa_id = $1 and clase = 'SENA'",
        [e.empresa],
      ),
      cobros: await m.contar("select count(*) as n from cobro_de_reserva where empresa_id = $1", [
        e.empresa,
      ]),
    });
    const sinEscribir = async (correr: () => Promise<unknown>) => {
      const antes = await escrito();
      const r = await correr();
      expect(await escrito()).toEqual(antes);
      return r;
    };

    it("cobra una parte y después el resto: la plata entra a la caja como seña y el saldo baja; ni un peso más", async () => {
      const id = await estadia("200");
      const antes = await escrito();
      const primero = valorDe(await cobrar(id, "80.00"));
      expect(primero).toMatchObject({ yaEstaba: false, total: { moneda: "ARS", monto: "80.00" } });
      expect(await cuenta(id)).toMatchObject({
        saldo: "120.00",
        cobros: [{ cobroId: primero.cobroId, total: { monto: "80.00" }, sucursalId: e.sucursal }],
      });
      expect(await sinEscribir(() => fallo(cobrar(id, "120.01")))).toBe("COBRO_SUPERA_EL_SALDO");
      valorDe(await cobrar(id, "120.00"));
      expect((await cuenta(id)).saldo).toBe("0.00");
      expect(await sinEscribir(() => fallo(cobrar(id, "0.01")))).toBe("COBRO_SUPERA_EL_SALDO");
      expect(await escrito()).toEqual({
        ingresos: antes.ingresos + 2,
        enCaja: antes.enCaja + 2,
        senas: antes.senas + 2,
        cobros: antes.cobros + 2,
      });
      expect(
        await m.contar(
          "select count(*) as n from auditoria_empresa where accion = 'COBRO_DE_ESTADIA_REGISTRADO' and entidad_id = $1",
          [id],
        ),
      ).toBe(2);
      // Pasar las noches a la cuenta no cambia lo que falta pagar.
      const noches = (await cuenta(id)).sinPasar.filter((r) => r.sePuedePasar).map((r) => r.id);
      valorDe(
        await h.casos.pasarNochesALaCuenta(e.gerente, {
          id: randomUUID(),
          estadiaId: id,
          renglonIds: noches,
        }),
      );
      expect((await cuenta(id)).saldo).toBe("0.00");
    });

    it("la misma clave dos veces, una después de otra y a la vez, deja un solo cobro; con otro pedido, CLAVE_REUTILIZADA", async () => {
      const id = await estadia("200");
      const clave = randomUUID();
      const antes = await escrito();
      const dos = await Promise.all([
        cobrar(id, "50.00", { id: clave }),
        cobrar(id, "50.00", { id: clave }),
      ]);
      expect(dos.map((r) => valorDe(r).yaEstaba).sort()).toEqual([false, true]);
      expect(valorDe(await cobrar(id, "50.00", { id: clave }))).toMatchObject({
        yaEstaba: true,
        total: { monto: "50.00" },
      });
      expect((await escrito()).cobros).toBe(antes.cobros + 1);
      expect((await escrito()).ingresos).toBe(antes.ingresos + 1);
      expect(await sinEscribir(() => fallo(cobrar(id, "60.00", { id: clave })))).toBe(
        "CLAVE_REUTILIZADA",
      );
      const otraEstadia = await estadia("200");
      expect(await sinEscribir(() => fallo(cobrar(otraEstadia, "50.00", { id: clave })))).toBe(
        "CLAVE_REUTILIZADA",
      );
    });

    it("dos cobros a la vez que juntos pasan el saldo: entra uno solo y del otro no queda nada", async () => {
      const id = await estadia("200");
      const antes = await escrito();
      const dos = await Promise.all([cobrar(id, "150.00"), cobrar(id, "150.00")]);
      expect(dos.filter((r) => r.ok)).toHaveLength(1);
      expect(dos.map((r) => (r.ok ? "ok" : r.error)).sort()).toEqual([
        "COBRO_SUPERA_EL_SALDO",
        "ok",
      ]);
      expect(await escrito()).toEqual({
        ingresos: antes.ingresos + 1,
        enCaja: antes.enCaja + 1,
        senas: antes.senas + 1,
        cobros: antes.cobros + 1,
      });
      expect((await cuenta(id)).saldo).toBe("50.00");
    });

    it("no se cobra una noche sin precio, una estadía cancelada, ni con la caja cerrada", async () => {
      const sinPrecio = await estadia(null);
      expect(await sinEscribir(() => fallo(cobrar(sinPrecio, "1.00")))).toBe(
        "COBRO_SUPERA_EL_SALDO",
      );
      const cancelada = await estadia("200", { entrar: false });
      valorDe(
        await h.casos.cancelarEstadia(e.gerente, { estadiaId: cancelada, motivo: "No viaja" }),
      );
      expect(await sinEscribir(() => fallo(cobrar(cancelada, "1.00")))).toBe("ESTADIA_CERRADA");
      const sinTurno = (
        await m.dueno.query<{ id: string }>(
          "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, $3) returning id",
          [e.empresa, e.sucursal, nombreUnico("Caja")],
        )
      ).rows[0]?.id as string;
      const id = await estadia("200");
      expect(await sinEscribir(() => fallo(cobrar(id, "1.00", { cajaId: sinTurno })))).toBe(
        "SIN_SESION_ABIERTA",
      );
    });

    it("sin cliente, el cobro arma la ficha y la vincula: una sola aunque llegue dos veces, y ninguna si el cobro no entra", async () => {
      const fichas = () =>
        m.contar("select count(*) as n from parte where empresa_id = $1", [e.empresa]);
      const cliente = async (estadiaId: string) => (await cuenta(estadiaId)).estadia.parteId;
      // Cada huésped con su nombre: con uno repetido el cobro avisa la ficha parecida (su propia prueba).
      const sinCliente = () => estadia("200", { conFicha: false, titular: nombreUnico("Huésped") });
      const rechazada = await sinCliente();
      const antes = await fichas();
      expect(await sinEscribir(() => fallo(cobrar(rechazada, "500.00")))).toBe(
        "COBRO_SUPERA_EL_SALDO",
      );
      expect(await fichas()).toBe(antes);
      expect(await cliente(rechazada)).toBeNull();

      const id = await sinCliente();
      const clave = randomUUID();
      const dos = await Promise.all([
        cobrar(id, "50.00", { id: clave }),
        cobrar(id, "50.00", { id: clave }),
      ]);
      expect(dos.map((r) => valorDe(r).yaEstaba).sort()).toEqual([false, true]);
      expect(await fichas()).toBe(antes + 1);
      expect(await cliente(id)).not.toBeNull();

      // Dos cobros distintos a la vez sobre la misma estadía: también una sola ficha.
      const otraSinFicha = await sinCliente();
      const juntos = await Promise.all([
        cobrar(otraSinFicha, "10.00"),
        cobrar(otraSinFicha, "20.00"),
      ]);
      expect(juntos.map((r) => r.ok)).toEqual([true, true]);
      expect(await fichas()).toBe(antes + 2);
    });

    /** Habitaciones de una misma reserva, sin cliente, por 200 cada una; con `dni`, ese documento en todas. */
    const reservaDe = async (
      cuantas: number,
      dni?: string,
      titulares: readonly Readonly<{ titular: string; documentoNumero?: string }>[] = [],
    ): Promise<readonly string[]> => {
      const titular = nombreUnico("Huésped");
      const habitaciones = [];
      for (let i = 0; i < cuantas; i += 1) {
        const suyo = titulares[i];
        habitaciones.push({
          id: randomUUID(),
          habitacionId: await h.habitacion(e.gerente, e.sucursal),
          entrada: FECHA_DE_NEGOCIO,
          salida: "2026-11-11",
          titular: suyo?.titular ?? titular,
          adultos: 2,
          menores: 0,
          ...((suyo?.documentoNumero ?? dni) === undefined
            ? {}
            : { documentoTipo: "DNI", documentoNumero: suyo?.documentoNumero ?? dni }),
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
    const fichasDeLaEmpresa = (empresa = e.empresa) =>
      m.contar("select count(*) as n from parte where empresa_id = $1", [empresa]);
    const clienteDe = async (estadiaId: string) => (await cuenta(estadiaId)).estadia.parteId;

    it.each([
      ["sin documento", undefined],
      ["con DNI", "30111222"],
    ])(
      "reserva de dos habitaciones %s: una sola ficha, en las dos, y la segunda se cobra",
      async (_nombre, dni) => {
        const [primera, segunda] = (await reservaDe(2, dni)) as [string, string];
        const antes = await fichasDeLaEmpresa();
        valorDe(await cobrar(primera, "10.00"));
        expect(await clienteDe(segunda)).toBe(await clienteDe(primera));
        valorDe(await cobrar(segunda, "10.00"));
        expect(await fichasDeLaEmpresa()).toBe(antes + 1);
      },
    );

    it.each([
      [
        "con DNI distintos",
        [
          { titular: "Juan Uno", documentoNumero: "30555001" },
          { titular: "Maria Dos", documentoNumero: "30555002" },
        ],
      ],
      ["sin documento y otro nombre", [{ titular: "Juan Solo" }, { titular: "Maria Sola" }]],
    ])(
      "habitaciones de dos personas %s: cada cobro arma la ficha de la suya, también a la vez",
      async (_nombre, titulares) => {
        const [juan, maria] = (await reservaDe(2, undefined, titulares)) as [string, string];
        valorDe(await cobrar(juan, "10.00"));
        expect(await clienteDe(maria)).toBeNull();
        valorDe(await cobrar(maria, "10.00"));
        expect(await clienteDe(maria)).not.toBe(await clienteDe(juan));

        // Dos personas cobrando a la vez, una cada habitación.
        const otros = titulares.map((t) => ({
          titular: `${t.titular} Bis`,
          ...("documentoNumero" in t ? { documentoNumero: `4${t.documentoNumero.slice(1)}` } : {}),
        }));
        const [a, b] = (await reservaDe(2, undefined, otros)) as [string, string];
        const antes = await fichasDeLaEmpresa();
        const dos = await Promise.all([cobrar(a, "10.00"), cobrar(b, "20.00")]);
        expect(dos.map((r) => r.ok)).toEqual([true, true]);
        expect(await fichasDeLaEmpresa()).toBe(antes + 2);
        expect(await clienteDe(a)).not.toBe(await clienteDe(b));
      },
    );

    it("dos cobros a la vez en habitaciones distintas de la misma reserva: una sola ficha", async () => {
      const [primera, segunda] = (await reservaDe(2)) as [string, string];
      const antes = await fichasDeLaEmpresa();
      const dos = await Promise.all([cobrar(primera, "10.00"), cobrar(segunda, "20.00")]);
      expect(dos.map((r) => r.ok)).toEqual([true, true]);
      expect(await fichasDeLaEmpresa()).toBe(antes + 1);
      expect(await clienteDe(segunda)).toBe(await clienteDe(primera));
    });

    it("con clientes distintos en la reserva no elige, y un DNI de otra ficha lo dice; nada queda escrito", async () => {
      const [primera, segunda, tercera] = (await reservaDe(3)) as [string, string, string];
      for (const estadiaId of [primera, segunda]) {
        const parteId = randomUUID();
        await m.dueno.query(
          `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, es_atajo, creado_por)
           values ($1, $2, gen_random_uuid(), 'HUMANA', 'Otra', true, $3)`,
          [parteId, e.empresa, e.gerente.personaId],
        );
        valorDe(await h.casos.vincularEstadiaConCliente(e.gerente, { estadiaId, parteId }));
      }
      expect(await sinEscribir(() => fallo(cobrar(tercera, "10.00")))).toBe(
        "CLIENTES_DISTINTOS_EN_LA_RESERVA",
      );
      const [conDni] = (await reservaDe(1, "30333444")) as [string];
      valorDe(await cobrar(conDni, "10.00"));
      const [mismoDni] = (await reservaDe(1, "30333444")) as [string];
      const antes = await fichasDeLaEmpresa();
      expect(await sinEscribir(() => fallo(cobrar(mismoDni, "10.00")))).toBe(
        "DOCUMENTO_DE_OTRA_FICHA",
      );
      expect(await fichasDeLaEmpresa()).toBe(antes);
    });

    it("sin poder crear fichas o editar la estadía no se cobra sin cliente, y la ficha de otra empresa no cuenta", async () => {
      const [primera] = (await reservaDe(1, "30555666")) as [string];
      for (const acciones of [
        ["reservas.registrar_cobro", "ingresos_de_dinero.registrar", "estadias.editar"],
        ["reservas.registrar_cobro", "ingresos_de_dinero.registrar", "partes.crear"],
      ] as const) {
        const contexto = await personaConRolPropio(m.dueno, {
          empresa: e.empresa,
          sucursal: e.sucursal,
          acciones: [...acciones],
          ahora: e.gerente.ahora,
        });
        expect(await sinEscribir(() => fallo(cobrar(primera, "10.00", { contexto })))).toBe(
          "SIN_PERMISO",
        );
      }
      // La otra empresa tiene una ficha con el mismo DNI: acá no se propone ni se vincula.
      const ajena = randomUUID();
      valorDe(
        await h.casos.crearEstadia(otra.gerente, {
          id: ajena,
          habitacionId: await h.habitacion(otra.gerente, otra.sucursal),
          entrada: FECHA_DE_NEGOCIO,
          salida: "2026-11-11",
          titular: "Ana Ajena",
          adultos: 1,
          menores: 0,
          documentoTipo: "DNI",
          documentoNumero: "30555666",
        }),
      );
      valorDe(await h.casos.registrarEntrada(otra.gerente, { estadiaId: ajena }));
      const antes = await fichasDeLaEmpresa(otra.empresa);
      valorDe(await cobrar(primera, "10.00"));
      expect(await fichasDeLaEmpresa(otra.empresa)).toBe(antes);
      const { rows } = await m.dueno.query<{ empresa_id: string }>(
        "select p.empresa_id from estadia e join parte p on p.id = e.parte_id where e.id = $1",
        [primera],
      );
      expect(rows[0]?.empresa_id).toBe(e.empresa);
    });

    it("al huésped de alta rápida, sin rol de cliente, se le puede cobrar la seña (acta A-94, punto 11)", async () => {
      const id = await estadia("200", { conFicha: false });
      const parteId = randomUUID();
      await m.dueno.query(
        `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, es_atajo, creado_por)
       values ($1, $2, gen_random_uuid(), 'HUMANA', 'Al paso', true, $3)`,
        [parteId, e.empresa, e.gerente.personaId],
      );
      valorDe(await h.casos.vincularEstadiaConCliente(e.gerente, { estadiaId: id, parteId }));
      expect(valorDe(await cobrar(id, "10.00")).yaEstaba).toBe(false);
    });

    it("el operador de la sucursal cobra; otra empresa no ve la estadía ni usa la caja, y la lectura respeta la sucursal", async () => {
      const id = await estadia("200");
      valorDe(await cobrar(id, "10.00", { contexto: e.operador }));
      expect(await sinEscribir(() => fallo(cobrar(id, "10.00", { contexto: otra.gerente })))).toBe(
        "ESTADIA_NO_ENCONTRADA",
      );
      const ajena = await m.cajaAbierta(otra, { fondo: "0.00" });
      expect(await sinEscribir(() => fallo(cobrar(id, "10.00", { cajaId: ajena.cajaId })))).toBe(
        "CAJA_NO_ENCONTRADA",
      );
      const leer = (contexto: ContextoOperativo, sucursalId: string) =>
        (m.entorno as unknown as Transacciones<TxDeApp>)
          .ejecutar({ contexto, soloLectura: true }, async (tx) => ({
            ok: true as const,
            valor: await cobrosDeSenaDeLaEstadiaEnTx(tx, contexto, { estadiaId: id, sucursalId }),
          }))
          .then(valorDe);
      expect(await leer(e.gerente, e.sucursal)).toHaveLength(1);
      expect(await leer(e.gerente, randomUUID())).toBeNull();
      expect(await leer(otra.gerente, otra.sucursal)).toBeNull();
    });

    it("el tope lo sostiene también la base: si la aplicación calculara de más, no se cobra", async () => {
      const id = await estadia("200");
      const reales = m.entorno as unknown as Transacciones<TxDeApp>;
      const inflado = crearCobroDeReservas({
        reglas: m.reglas,
        transacciones: {
          ejecutar: (opciones, trabajo) =>
            reales.ejecutar(opciones, (tx) =>
              trabajo({
                ...tx,
                renglonesPactados: {
                  ...tx.renglonesPactados,
                  vigentes: async (empresa, estadiaId) =>
                    (await tx.renglonesPactados.vigentes(empresa, estadiaId)).map((r) => ({
                      ...r,
                      importe: "999999.00",
                    })),
                },
              }),
            ),
        },
      });
      const antes = await escrito();
      const r = await inflado.registrarCobroDeEstadia(e.gerente, {
        id: randomUUID(),
        estadiaId: id,
        cajaId: caja.cajaId,
        cobros: [
          {
            medioDePagoId: caja.medios.EFECTIVO as string,
            cuentaDeCobroId: null,
            importe: { moneda: "ARS", monto: "200.01" },
          },
        ],
      });
      expect(r.ok ? null : r.error).toBe("COBRO_SUPERA_EL_SALDO");
      expect(await escrito()).toEqual(antes);
    });

    it("la hoja de la pantalla: caja y saldo del servidor, doble envío un solo cobro, «¿entró?», y sus rechazos con qué hacer", async () => {
      const d: DependenciasDeCobroDeLaEstadiaWeb = {
        casosDeUso: () => h.casos,
        consultas: () => h.consultas,
        respuesta: { registrar: () => undefined },
        cobro: () => cobro,
        cajas: () => m.consultas,
        sucursales: () => sucursales,
      };
      // El nombre de la sucursal lo tiene que ver también el operador, sin permisos de Cuenta corriente.
      const nombre = (
        await m.dueno.query<{ nombre: string }>("select nombre from sucursal where id = $1", [
          e.sucursal,
        ])
      ).rows[0]?.nombre;
      const id = await estadia("200");
      const delOperador = await verElCobroDeLaEstadia(d, e.operador, e.sucursal, id);
      expect(delOperador).toMatchObject({ ok: true, dato: { sucursal: nombre } });
      // Dos cobros a la vez que juntos pasan el saldo: entra uno y el otro dice que la deuda cambió.
      const carrera = await estadia("300");
      const deLaCarrera = () =>
        registrarElCobroDeLaEstadia(d, e.gerente, e.sucursal, {
          estadiaId: carrera,
          claveIdempotencia: randomUUID(),
          cajaId: caja.cajaId,
          cobros: [
            {
              medioDePagoId: caja.medios.EFECTIVO as string,
              cuentaDeCobroId: null,
              importe: { moneda: "ARS", monto: "200.00" },
            },
          ],
        });
      const aLaVez = await Promise.all([deLaCarrera(), deLaCarrera()]);
      expect(aLaVez.map((r) => (r.ok ? "ok" : r.error.codigo)).sort()).toEqual([
        "VENTAS_DEUDA_CAMBIO",
        "ok",
      ]);
      const hoja = await verElCobroDeLaEstadia(d, e.gerente, e.sucursal, id);
      expect(hoja).toMatchObject({
        ok: true,
        dato: { saldo: "200.00", conCliente: true, sucursal: nombre },
      });
      const pedido = {
        estadiaId: id,
        claveIdempotencia: randomUUID(),
        cajaId: caja.cajaId,
        cobros: [
          {
            medioDePagoId: caja.medios.EFECTIVO as string,
            cuentaDeCobroId: null,
            importe: { moneda: "ARS", monto: "30.00" },
          },
        ],
      };
      const pregunta = { estadiaId: id, claveIdempotencia: pedido.claveIdempotencia };
      const preguntar = () => preguntarPorElCobro(d, e.gerente, e.sucursal, pregunta);
      expect(await preguntar()).toMatchObject({ ok: true, dato: { entro: false } });
      const antes = await escrito();
      const dos = await Promise.all([
        registrarElCobroDeLaEstadia(d, e.gerente, e.sucursal, pedido),
        registrarElCobroDeLaEstadia(d, e.gerente, e.sucursal, pedido),
      ]);
      expect(dos.map((r) => (r.ok ? r.dato.yaEstaba : null)).sort()).toEqual([false, true]);
      expect((await escrito()).cobros).toBe(antes.cobros + 1);
      expect((await escrito()).enCaja).toBe(antes.enCaja + 1);
      expect(await preguntar()).toMatchObject({ ok: true, dato: { entro: true } });

      const rechazo = async (correr: () => Promise<Respuesta<unknown>>) => {
        const r = await sinEscribir(correr);
        return (r as Respuesta<unknown>).ok
          ? null
          : (r as Extract<Respuesta<unknown>, { ok: false }>);
      };
      const nuevo = () => ({ ...pedido, claveIdempotencia: randomUUID() });
      // Lo que el servidor no espera, la sucursal y la empresa: ni escribe ni cuenta que la estadía existe.
      for (const [contexto, sucursal, crudo] of [
        [e.gerente, e.sucursal, { ...nuevo(), sucursalId: e.sucursal }],
        [e.gerente, randomUUID(), nuevo()],
        [e.gerente, "", nuevo()],
        [otra.gerente, otra.sucursal, nuevo()],
      ] as const) {
        expect(
          await rechazo(() => registrarElCobroDeLaEstadia(d, contexto, sucursal, crudo)),
        ).not.toBeNull();
      }
      expect((await verElCobroDeLaEstadia(d, e.gerente, randomUUID(), id)).ok).toBe(false);
      expect((await preguntarPorElCobro(d, otra.gerente, otra.sucursal, pregunta)).ok).toBe(false);
      const sinTurno = (
        await m.dueno.query<{ id: string }>(
          "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, $3) returning id",
          [e.empresa, e.sucursal, nombreUnico("Caja")],
        )
      ).rows[0]?.id as string;
      expect(
        await rechazo(() =>
          registrarElCobroDeLaEstadia(d, e.gerente, e.sucursal, { ...nuevo(), cajaId: sinTurno }),
        ),
      ).toMatchObject({ error: { codigo: "VENTAS_CAJA_CERRADA" } });
    });

    it("nace apagado por empresa: apagado no se cobra ni queda nada, y un cobro ya hecho se sigue reconociendo", async () => {
      const id = await estadia("200");
      const clave = randomUUID();
      valorDe(await cobrar(id, "10.00", { id: clave }));
      await encender(e.empresa, 2, "0");
      try {
        const r = await sinEscribir(() => fallo(cobrar(id, "10.00")));
        expect(r).toMatchObject({ codigo: "FUNCION_NO_INCLUIDA", perilla: "cobro_de_senas" });
        expect(valorDe(await cobrar(id, "10.00", { id: clave })).yaEstaba).toBe(true);
      } finally {
        await encender(e.empresa, 3, "1");
      }
      valorDe(await cobrar(id, "10.00"));
    });

    it("0259 se revierte sin datos, avisa si se repite y se puede volver a aplicar", async () => {
      if (base === null) return;
      const aparte = await crearBaseAparte(base);
      const d = new pg.Client({ connectionString: aparte.base.dueno });
      await d.connect();
      try {
        const existe = async () =>
          (
            await d.query<{ si: boolean }>(
              "select to_regclass('public.cobro_de_reserva') is not null as si",
            )
          ).rows[0]?.si;
        const enUnaTransaccion = async (sql: string) => {
          await d.query("begin");
          try {
            await d.query(sql);
            await d.query("commit");
          } catch (e) {
            await d.query("rollback");
            throw e;
          }
        };
        const reversion = await migracion("reversiones/0259_revertir_cobro_de_reserva.sql");
        expect(await existe()).toBe(true);
        // 0323 cuelga de 0303 y 0312; 0311 cuelga de 0310; 0310 de 0303 y de 0288, y 0288 de 0259: salen en ese orden.
        await enUnaTransaccion(
          await migracion("reversiones/0323_revertir_factura_de_retencion.sql"),
        );
        await enUnaTransaccion(await migracion("reversiones/0311_revertir_pago_de_la_estadia.sql"));
        await enUnaTransaccion(await migracion("reversiones/0312_revertir_resolucion_de_sena.sql"));
        await enUnaTransaccion(
          await migracion("reversiones/0310_revertir_devolucion_de_cobro_de_reserva.sql"),
        );
        await enUnaTransaccion(await migracion("reversiones/0303_revertir_sena_en_la_factura.sql"));
        await enUnaTransaccion(
          await migracion("reversiones/0288_revertir_anulacion_de_cobro_de_reserva.sql"),
        );
        await enUnaTransaccion(reversion);
        expect(await existe()).toBe(false);
        await expect(enUnaTransaccion(reversion)).rejects.toThrow(/0259 no está aplicada/);
        await enUnaTransaccion(await migracion("0259_cobro_de_reserva.sql"));
        await enUnaTransaccion(await migracion("0288_anulacion_de_cobro_de_reserva.sql"));
        await enUnaTransaccion(await migracion("0303_sena_en_la_factura.sql"));
        await enUnaTransaccion(await migracion("0310_devolucion_de_cobro_de_reserva.sql"));
        await enUnaTransaccion(await migracion("0311_pago_de_la_estadia.sql"));
        await enUnaTransaccion(await migracion("0312_resolucion_de_sena.sql"));
        await enUnaTransaccion(await migracion("0323_factura_de_retencion.sql"));
        expect(await existe()).toBe(true);
      } finally {
        await d.end();
        await aparte.destruir();
      }
    });

    it("la reversión de 0259 frena si hay cobros y no toca nada", async () => {
      const reversion = await readFile(
        new URL(
          "../../migraciones/reversiones/0259_revertir_cobro_de_reserva.sql",
          import.meta.url,
        ),
        "utf8",
      );
      const antes = await escrito();
      await m.dueno.query("begin");
      await expect(m.dueno.query(reversion)).rejects.toThrow(
        /no se revierte sin decisión del dueño/,
      );
      await m.dueno.query("rollback");
      expect(await escrito()).toEqual(antes);
    });
  });
}
