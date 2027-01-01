import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { txConElFolioPrecargado } from "../../src/composicion/precarga-del-folio";
import { armarLasCuentasAbiertas } from "../../apps/web/ui/plantillas/reservas/modelo-de-cuentas-abiertas";
import { crearCobroDeReservas } from "../../src/composicion/cobro-de-reservas";
import type { TxDeApp } from "../../src/composicion/conexiones";
import {
  crearVerLasCuentasAbiertas,
  type EntradaDeCuentasAbiertas,
} from "../../src/composicion/cuentas-abiertas";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { crearLecturaDeSaldado, type SaldosDb } from "../../src/modulos/saldos_de_partes/publico";
import { SALDO_SIN_IMPORTE } from "../../src/modulos/reservas/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { ayudantesDeHabitaciones } from "./consumos-apoyo";
import { folioDeLasDosManeras } from "./folio-en-lote-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { montarVentas, valorDe, type EscenarioDeVentas, type MundoDeVentas } from "./ventas-apoyo";

/**
 * LA SALIDA CON SALDO SIN COBRAR (DEC-RES-172; textos, DEC-RES-174) con una base real: avisa y DEJA SEGUIR. Previene: que el huésped se vaya debiendo sin que nadie lo vea, que se confirme un importe que ya cambió (otro
 * cobró o cambió el precio a la vez), que un doble toque deje dos constancias y que quien no puede ver cuentas vea el importe.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(base === null)("reservas: salida con saldo sin cobrar", () => {
  let m: MundoDeVentas;
  let h: ReturnType<typeof ayudantesDeHabitaciones>;
  let e: EscenarioDeVentas;
  let caja: Awaited<ReturnType<MundoDeVentas["cajaAbierta"]>>;
  let cobro: ReturnType<typeof crearCobroDeReservas>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, {
      conexiones: 16,
      cuentaCorriente: true,
      habitaciones: true,
      // El folio también mira cuánto se saldó de las facturas a cuenta (como la `TxDeApp`).
      ajustarTx: (tx) =>
        ({
          ...tx,
          saldadoDeCargos: crearLecturaDeSaldado(tx.db.withTables<SaldosDb>()),
        }) as typeof tx,
    });
    h = ayudantesDeHabitaciones(m);
    e = await m.escenario();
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

  /** Una estadía de 200 con el huésped adentro. */
  const conSaldo = async () => {
    const estadiaId = await h.estadia(e.gerente, e.sucursal);
    valorDe(
      await h.casos.pactarPrecio(e.gerente, {
        id: randomUUID(),
        estadiaId,
        productoId: e.producto,
        total: "200",
      }),
    );
    return estadiaId;
  };
  const salir = (estadiaId: string, saldoVisto?: string, ctx = e.gerente) =>
    h.casos.registrarSalida(ctx, { estadiaId, saldoVisto });
  const cobrar = (estadiaId: string, monto: string) =>
    cobro.registrarCobroDeEstadia(e.gerente, {
      id: randomUUID(),
      estadiaId,
      cajaId: caja.cajaId,
      cobros: [
        {
          medioDePagoId: caja.medios.EFECTIVO as string,
          cuentaDeCobroId: null,
          importe: { moneda: "ARS", monto },
        },
      ],
    });
  const estado = async (estadiaId: string) =>
    (await m.filas("select estado from estadia where id = $1", [estadiaId]))[0]?.["estado"];
  const constancias = async (estadiaId: string) =>
    (
      await m.filas(
        "select despues from auditoria_empresa where entidad_id = $1 and accion = 'ESTADIA_SALIDA_REGISTRADA'",
        [estadiaId],
      )
    ).map((f) => (f["despues"] as Record<string, unknown>)["saldoPendiente"] ?? null);
  const conSaldoDe = (saldo: string | null) => ({
    ok: false,
    error: { codigo: "SALIDA_CON_SALDO", saldo },
  });

  it("sin confirmar o confirmando otro importe no escribe nada; confirmando el de ahora sale y queda anotado el saldo", async () => {
    const id = await conSaldo();
    expect(await salir(id)).toEqual(conSaldoDe("200.00"));
    expect(await salir(id, "150.00")).toEqual(conSaldoDe("200.00"));
    expect(await salir(id, SALDO_SIN_IMPORTE)).toEqual(conSaldoDe("200.00"));
    expect(await estado(id)).toBe("EN_CASA");
    expect(await constancias(id)).toEqual([]);
    expect(valorDe(await salir(id, "200.00")).yaEstaba).toBe(false);
    expect(await estado(id)).toBe("FINALIZADA");
    expect(await constancias(id)).toEqual(["200.00"]);
  });

  it("sin saldo (cobrado todo) sale como siempre, sin anotar saldo", async () => {
    const id = await conSaldo();
    valorDe(await cobrar(id, "200.00"));
    expect(valorDe(await salir(id)).yaEstaba).toBe(false);
    expect(await constancias(id)).toEqual([null]);
  });

  it("dos recepciones a la vez, o dos toques en «Registrar la salida igual»: una sola salida y una sola constancia", async () => {
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      const id = await conSaldo();
      const dos = await Promise.all([salir(id, "200.00"), salir(id, "200.00")]);
      expect(dos.map((r) => valorDe(r).yaEstaba).sort()).toEqual([false, true]);
      expect(valorDe(await salir(id, "200.00")).yaEstaba).toBe(true);
      expect(await constancias(id)).toEqual(["200.00"]);
    }
  });

  it("un cobro a la vez que la salida: sale con lo que vio antes del cobro o vuelve a preguntar con el nuevo, nunca un importe viejo", async () => {
    for (let vuelta = 0; vuelta < 4; vuelta += 1) {
      const id = await conSaldo();
      const [pago, salida] = await Promise.all([cobrar(id, "50.00"), salir(id, "200.00")]);
      valorDe(pago);
      if (salida.ok) {
        expect(await constancias(id)).toEqual(["200.00"]);
      } else {
        expect(salida).toEqual(conSaldoDe("150.00"));
        expect(await estado(id)).toBe("EN_CASA");
        expect(await constancias(id)).toEqual([]);
      }
    }
  });

  it("quien no puede ver cuentas sabe que queda un saldo, no cuánto, y puede salir igual", async () => {
    const sinCuentas = await personaConRolPropio(m.dueno, {
      empresa: e.empresa,
      sucursal: e.sucursal,
      acciones: ["estadias.ver", "estadias.registrar_salida"],
      ahora: e.gerente.ahora,
    });
    const id = await conSaldo();
    expect(valorDe(await h.consultas.avisoDeSalida(sinCuentas, { estadiaId: id }))).toEqual({
      saldo: null,
    });
    expect(await salir(id, undefined, sinCuentas)).toEqual(conSaldoDe(null));
    expect(await salir(id, "200.00", sinCuentas)).toEqual(conSaldoDe(null));
    expect(valorDe(await salir(id, SALDO_SIN_IMPORTE, sinCuentas)).yaEstaba).toBe(false);
    expect(await constancias(id)).toEqual(["200.00"]);
  });

  it("el aviso previo dice el saldo de ahora, no avisa sin saldo y otra empresa no ve la estadía", async () => {
    const id = await conSaldo();
    const aviso = async (ctx = e.gerente) => h.consultas.avisoDeSalida(ctx, { estadiaId: id });
    expect(valorDe(await aviso())).toEqual({ saldo: "200.00" });
    const otra = await m.escenario();
    expect(await aviso(otra.gerente)).toMatchObject({ ok: false });
    expect(await salir(id, "200.00", otra.gerente)).toMatchObject({ ok: false });
    valorDe(await cobrar(id, "200.00"));
    expect(valorDe(await aviso())).toBeNull();
  });

  /** «Cuentas abiertas»: dónde queda lo que salió sin cobrar. */
  describe("cuentas abiertas", () => {
    let ver: ReturnType<typeof crearVerLasCuentasAbiertas>;
    beforeAll(() => {
      ver = crearVerLasCuentasAbiertas({
        transacciones: () => m.entorno as unknown as Transacciones<TxDeApp>,
        reglas: m.reglas,
      });
    });

    /** Una estadía de 200; `sale`: con la salida registrada y la deuda sin cobrar. */
    const deDoscientos = async (e: EscenarioDeVentas, sale = true) => {
      const id = await h.estadia(e.gerente, e.sucursal, { conReserva: true });
      valorDe(
        await h.casos.pactarPrecio(e.gerente, {
          id: randomUUID(),
          estadiaId: id,
          productoId: e.producto,
          total: "200",
        }),
      );
      if (sale) {
        valorDe(await h.casos.registrarSalida(e.gerente, { estadiaId: id, saldoVisto: "200.00" }));
      }
      return id;
    };
    const leer = async (
      contexto: ContextoOperativo,
      entrada: EntradaDeCuentasAbiertas,
    ): Promise<readonly string[]> =>
      valorDe(await ver(contexto, entrada)).cuentas.map((c) => c.estadiaId);

    it("sale la que salió debiendo, con el motivo; cobrada, no sale más; la que sigue en la casa nunca", async () => {
      const enCasa = await deDoscientos(e, false);
      const debe = await deDoscientos(e);
      const motivos = async (id: string) =>
        valorDe(await ver(e.gerente, { sucursalId: e.sucursal, limite: 50 })).cuentas.find(
          (c) => c.estadiaId === id,
        )?.motivos;
      expect(await motivos(debe)).toEqual([{ tipo: "FALTA_COBRAR", importe: "200.00" }]);
      expect(await motivos(enCasa)).toBeUndefined();

      valorDe(await cobrar(debe, "200.00"));
      expect(await motivos(debe)).toBeUndefined();
    });

    it("de a una: la más nueva primero, sin saltear ni repetir, y el cursor de otra empresa no trae lo ajeno", async () => {
      const e = await m.escenario();
      const ajena = await m.escenario();
      const propias = [await deDoscientos(e), await deDoscientos(e), await deDoscientos(e)];
      await deDoscientos(ajena);
      const vistas: string[] = [];
      let despuesDe: EntradaDeCuentasAbiertas["despuesDe"];
      for (let pagina = 0; pagina < 4; pagina += 1) {
        const leido = valorDe(
          await ver(e.gerente, { sucursalId: e.sucursal, limite: 1, despuesDe }),
        );
        vistas.push(...leido.cuentas.map((c) => c.estadiaId));
        if (leido.siguiente === null) break;
        despuesDe = leido.siguiente;
      }
      // Todas entraron el mismo día: desempata el identificador.
      expect(vistas).toEqual([...propias].sort().reverse());
      expect(await leer(ajena.gerente, { sucursalId: ajena.sucursal, despuesDe })).not.toEqual(
        expect.arrayContaining([propias[0]]),
      );
    });

    it("otra empresa y otra sucursal no ven nada ajeno", async () => {
      const e = await m.escenario();
      const ajena = await m.escenario();
      await deDoscientos(e);
      // La sucursal de otra empresa no trae nada: todo se filtra por la empresa de quien mira.
      expect(await leer(ajena.gerente, { sucursalId: e.sucursal })).toEqual([]);
      expect(await ver(e.operador, { sucursalId: e.otraSucursal })).toEqual({
        ok: false,
        error: "SUCURSAL_FUERA_DE_ALCANCE",
      });
      expect(await leer(e.gerente, { sucursalId: e.otraSucursal })).toEqual([]);
      expect(await leer(ajena.gerente, { sucursalId: ajena.sucursal })).toEqual([]);
    });

    it("sin «Ver las cuentas de las estadías» se rechaza; lo mal formado también", async () => {
      const e = await m.escenario();
      const sinPermiso = await personaConRolPropio(m.dueno, {
        empresa: e.empresa,
        sucursal: e.sucursal,
        acciones: ["estadias.ver"],
        ahora: e.gerente.ahora,
      });
      expect(await ver(sinPermiso, { sucursalId: e.sucursal })).toEqual({
        ok: false,
        error: "SIN_PERMISO",
      });
      expect(await ver(e.gerente, { sucursalId: "todas" })).toEqual({
        ok: false,
        error: "IDENTIFICADOR_INVALIDO",
      });
      expect(
        await ver(e.gerente, {
          sucursalId: e.sucursal,
          despuesDe: { entrada: "ayer", estadiaId: randomUUID() },
        }),
      ).toEqual({ ok: false, error: "IDENTIFICADOR_INVALIDO" });
      expect(await ver(e.gerente, { sucursalId: e.sucursal, limite: 500 })).toEqual({
        ok: false,
        error: "LIMITE_INVALIDO",
      });
    });

    it("la lectura en lote dice lo mismo que la de a una", async () => {
      const propia = await m.escenario();
      await deDoscientos(propia);
      await deDoscientos(propia, false);
      const sinPrecio = await h.estadia(propia.gerente, propia.sucursal, { conReserva: true });
      valorDe(await h.casos.registrarSalida(propia.gerente, { estadiaId: sinPrecio }));
      const deAUna = crearVerLasCuentasAbiertas({
        transacciones: () => m.entorno as unknown as Transacciones<TxDeApp>,
        reglas: m.reglas,
        precargar: (tx) => Promise.resolve(tx),
      });
      for (const escenario of [e, propia]) {
        const pedido = { sucursalId: escenario.sucursal, limite: 50 };
        const enLote = valorDe(await ver(escenario.gerente, pedido));
        expect(enLote).toEqual(valorDe(await deAUna(escenario.gerente, pedido)));
        expect(enLote.cuentas.length).toBeGreaterThan(0);
      }
    });

    /** `cuantas` copias CERRADAS de una estadía (sus noches ya pasadas a una cuenta: no deben nada), corridas `dias`. Se copian en la base porque armarlas una por una tarda minutos. */
    const copiasCerradas = async (molde: string, cuantas: number, dias: number) => {
      await m.dueno.query("begin");
      await m.dueno.query("set local session_replication_role = replica");
      await m.dueno.query(
        `with copias as (select gen_random_uuid() as id from generate_series(1, $2::int)),
         estadias as (
           insert into estadia select (jsonb_populate_record(e, jsonb_build_object('id', c.id, 'reserva_id', null, 'entrada', e.entrada + $3::int, 'salida', e.salida + $3::int))).*
             from estadia e, copias c where e.id = $1)
         insert into renglon_pactado select (jsonb_populate_record(r, jsonb_build_object('id', gen_random_uuid(), 'estadia_id', c.id, 'noche', r.noche + $3::int, 'liquidacion_id', gen_random_uuid()))).*
           from renglon_pactado r, copias c where r.estadia_id = $1`,
        [molde, cuantas, dias],
      );
      await m.dueno.query("commit");
    };

    it("con 600 cerradas viejas, las 4 abiertas nuevas salen en la primera página, en menos de 5 segundos y en lote", async () => {
      const propia = await m.escenario();
      const abiertas = [];
      for (let n = 0; n < 4; n += 1) abiertas.push(await deDoscientos(propia));
      await copiasCerradas(abiertas[0] as string, 600, -30);

      // Lo que se lea de a UNA estadía durante la página (en lote no tiene que quedar ninguna de estas).
      let sueltas = 0;
      const contada =
        <A extends unknown[], R>(leer: (...a: A) => R) =>
        (...a: A): R => {
          sueltas += 1;
          return leer(...a);
        };
      const contando = crearVerLasCuentasAbiertas({
        transacciones: () => m.entorno as unknown as Transacciones<TxDeApp>,
        reglas: m.reglas,
        precargar: (tx, empresa, ids) =>
          txConElFolioPrecargado(
            {
              ...tx,
              estadias: { ...tx.estadias, porId: contada(tx.estadias.porId.bind(tx.estadias)) },
              cuentasDeEstadia: {
                ...tx.cuentasDeEstadia,
                principalDe: contada(tx.cuentasDeEstadia.principalDe.bind(tx.cuentasDeEstadia)),
              },
              renglonesPactados: {
                ...tx.renglonesPactados,
                vigentes: contada(tx.renglonesPactados.vigentes.bind(tx.renglonesPactados)),
              },
            },
            empresa,
            ids,
          ),
      });
      const empezo = performance.now();
      const pagina = valorDe(await contando(propia.gerente, { sucursalId: propia.sucursal }));
      expect(performance.now() - empezo).toBeLessThan(5_000);
      expect(sueltas).toBe(0);
      expect(pagina.cuentas.map((c) => c.estadiaId).sort()).toEqual([...abiertas].sort());
      expect(pagina.siguiente).not.toBeNull();
    });

    it("con 300 cerradas más nuevas que una abierta, la primera página no trae ninguna y sigue; la abierta está en la que sigue", async () => {
      const propia = await m.escenario();
      const vieja = await deDoscientos(propia);
      // Las copias salen de una cerrada y entran después que la abierta.
      await copiasCerradas(vieja, 300, 30);
      const pagina = valorDe(await ver(propia.gerente, { sucursalId: propia.sucursal }));
      expect(pagina.cuentas).toEqual([]);
      expect(pagina.siguiente).not.toBeNull();
      const resto = valorDe(
        await ver(propia.gerente, {
          sucursalId: propia.sucursal,
          despuesDe: pagina.siguiente ?? undefined,
        }),
      );
      expect(resto.cuentas.map((c) => c.estadiaId)).toEqual([vieja]);
    });

    it("2 abiertas y 600 cerradas más viejas, hasta el final: la última página viene vacía y dice que no quedan MÁS", async () => {
      const propia = await m.escenario();
      const abiertas = [await deDoscientos(propia), await deDoscientos(propia)];
      await copiasCerradas(abiertas[0] as string, 600, -30);
      const paginas = [];
      let despuesDe: EntradaDeCuentasAbiertas["despuesDe"];
      for (let n = 0; n < 10; n += 1) {
        const pagina = valorDe(
          await ver(propia.gerente, { sucursalId: propia.sucursal, despuesDe }),
        );
        paginas.push(pagina);
        if (pagina.siguiente === null) break;
        despuesDe = pagina.siguiente;
      }
      expect(paginas.map((p) => p.cuentas.length)).toEqual([2, 0, 0]);
      const ultima = paginas.at(-1) as (typeof paginas)[number];
      expect(ultima.siguiente).toBeNull();
      expect(armarLasCuentasAbiertas(ultima, false).vacio).toBe("No quedan más cuentas abiertas.");
    });

    it("cada caso, en lote y de a uno: debe, a favor, sin precio, cancelada con y sin plata, cobrada", async () => {
      const debe = await deDoscientos(e);
      const cobrada = await deDoscientos(e);
      valorDe(await cobrar(cobrada, "200.00"));
      const sinPrecio = await h.estadia(e.gerente, e.sucursal, { conReserva: true });
      valorDe(await h.casos.registrarSalida(e.gerente, { estadiaId: sinPrecio }));
      const cancelar = async (estadiaId: string) =>
        valorDe(await h.casos.cancelarEstadia(e.gerente, { estadiaId, motivo: "No viaja" }));
      // Cancelada con una seña sin resolver: el saldo queda a favor del cliente.
      const aFavor = await h.estadia(e.gerente, e.sucursal, { entrar: false });
      valorDe(
        await h.casos.pactarPrecio(e.gerente, {
          id: randomUUID(),
          estadiaId: aFavor,
          productoId: e.producto,
          total: "200",
        }),
      );
      valorDe(await cobrar(aFavor, "50.00"));
      await cancelar(aFavor);
      const cancelada = await h.estadia(e.gerente, e.sucursal, { entrar: false });
      await cancelar(cancelada);

      const { deAUna, enLote } = await folioDeLasDosManeras(
        m.entorno as unknown as Transacciones<TxDeApp>,
        e.gerente,
        e.sucursal,
        [debe, cobrada, sinPrecio, aFavor, cancelada],
      );
      expect(enLote).toEqual(deAUna);
      expect(deAUna.map((estado) => estado?.motivos.map((motivo) => motivo.tipo))).toEqual([
        ["FALTA_COBRAR"],
        [],
        ["SIN_PRECIO"],
        ["A_FAVOR"],
        [],
      ]);
    });
  });
});
