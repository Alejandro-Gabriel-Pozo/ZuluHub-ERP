import { personaConRolPropio } from "./roles-propios-apoyo";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearCobroDeReservas } from "../../src/composicion/cobro-de-reservas";
import type { TxDeApp } from "../../src/composicion/conexiones";
import {
  emitirFacturaDeEstadia,
  type EntradaDeFacturaDeEstadia,
} from "../../src/composicion/factura-de-estadia";
import { emitirFacturaDeSena } from "../../src/composicion/factura-de-sena";
import {
  listarTodoLoPendiente,
  type DependenciasDePendientesDeFacturarWeb,
} from "../../src/composicion/pendientes-de-facturar-web";
import { listarEstadiasPendientes } from "../../src/composicion/estadias-pendientes-de-facturar";
import { previsualizarFacturaDeEstadia } from "../../src/composicion/vista-previa-de-la-factura-de-estadia";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import {
  cobrosDeSenaDeLaEstadiaEnTx,
  type EstadiaPendiente,
} from "../../src/modulos/reservas/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { ayudantesDeHabitaciones } from "./consumos-apoyo";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import {
  crearFiscalDePrueba,
  escenarioFacturable,
  receptorConsumidorFinal,
  ticketCobrado,
  type EscenarioDeFacturacionDeTickets,
} from "./ventas-facturar-apoyo";
import { FECHA_DE_NEGOCIO, nuevoId, valorDe } from "./ventas-apoyo";

/**
 * «Pendientes de facturar», lo de las estadías y las señas (acta A-103), con la base real, los roles reales y ARCA falsa. Previene: que una estadía facturada siga en la lista (o que una acreditada
 * entera no vuelva), que la lista ofrezca otro total que la pantalla de facturar, que el prefiltro de la base deje afuera una seña que `cobrosDeSenaDeLaEstadiaEnTx` da por pendiente, que se vea lo
 * de otra empresa o sucursal, y que paginar repita o saltee.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("pendientes de facturar: estadías y señas", () => {
  let m: MundoDeSalon;
  let h: ReturnType<typeof ayudantesDeHabitaciones>;
  let fiscal: ReturnType<typeof crearFiscalDePrueba>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base, {
      conexiones: 16,
      cuentaCorriente: true,
      habitaciones: true,
      facturacion: true,
    });
    h = ayudantesDeHabitaciones(m);
    fiscal = crearFiscalDePrueba(m);
  });
  afterAll(async () => {
    if (base === null) return;
    await fiscal.cerrar();
    await m.cerrar();
  });

  const transacciones = () => m.entorno as unknown as Transacciones<TxDeApp>;
  const luego = (c: ContextoOperativo): ContextoOperativo => ({
    ...c,
    ahora: new Date(c.ahora.getTime() + 2 * 86_400_000),
  });

  /** Una estadía de dos noches de $1000 con cliente y el huésped adentro. */
  async function estadiaEnCasa(e: EscenarioDeFacturacionDeTickets): Promise<string> {
    const estadiaId = await h.estadia(e.gerente, e.sucursal);
    valorDe(
      await h.casos.pactarPrecio(e.gerente, {
        id: randomUUID(),
        estadiaId,
        productoId: e.producto,
        total: "2000",
      }),
    );
    return estadiaId;
  }

  async function pasarLasNoches(e: EscenarioDeFacturacionDeTickets, estadiaId: string) {
    const precio = valorDe(await h.consultas.precioDeLaEstadia(luego(e.gerente), { estadiaId }));
    valorDe(
      await h.casos.pasarNochesALaCuenta(luego(e.gerente), {
        id: randomUUID(),
        estadiaId,
        renglonIds: precio.renglones.map((r) => r.id),
      }),
    );
  }

  async function consumir(e: EscenarioDeFacturacionDeTickets, estadiaId: string) {
    valorDe(
      await m.casos.venderALaHabitacion(e.gerente, {
        cuentaId: nuevoId(),
        ejemplarId: nuevoId(),
        sucursalId: e.sucursal,
        lineas: [{ lineaId: nuevoId(), productoId: e.producto, opcionIds: [], cantidad: "1" }],
        totalEsperado: { moneda: "ARS", monto: "1000.00" },
        estadiaId,
      }),
    );
  }

  const pendientes = (
    contexto: ContextoOperativo,
    sucursalId: string,
    resto: Readonly<{
      limite?: number;
      despuesDe?: { entrada: string; estadiaId: string };
    }> = {},
  ) =>
    listarEstadiasPendientes({ transacciones: transacciones(), reglas: m.reglas }, contexto, {
      sucursalId,
      ...resto,
    });

  const lista = async (e: EscenarioDeFacturacionDeTickets, contexto = e.gerente) =>
    valorDe(await pendientes(contexto, e.sucursal)).estadias;
  const de = async (e: EscenarioDeFacturacionDeTickets, id: string) =>
    (await lista(e)).find((p) => p.estadiaId === id);

  const facturarTodo = async (
    e: EscenarioDeFacturacionDeTickets,
    estadiaId: string,
  ): Promise<EntradaDeFacturaDeEstadia> => {
    const vista = valorDe(
      await previsualizarFacturaDeEstadia(
        { transacciones: transacciones(), reglas: m.reglas },
        e.gerente,
        { estadiaId, sucursalId: e.sucursal },
      ),
    );
    return {
      facturacionId: randomUUID(),
      estadiaId,
      sucursalId: e.sucursal,
      puntoDeVentaId: e.pv,
      receptor: receptorConsumidorFinal(),
      // La estadía tiene un cliente con documento: sin él se factura solo confirmándolo.
      sinElClientePropuesto: true,
      condicionDeVenta: ["CONTADO"],
      noches: vista.seleccion.noches,
      consumos: vista.seleccion.consumos,
    };
  };
  const emitir = (e: EscenarioDeFacturacionDeTickets, entrada: EntradaDeFacturaDeEstadia) =>
    emitirFacturaDeEstadia(
      { transacciones: transacciones(), reglas: m.reglas },
      { ...e.gerente, ahora: new Date(ahoraDeLaCorrida().getTime() + 60_000) },
      entrada,
    );

  it("noches sin pasar, después en la cuenta, facturada sale, y acreditada entera vuelve", async () => {
    const e = await escenarioFacturable(m);
    const id = await estadiaEnCasa(e);
    // El primer día solo la noche de la entrada se puede pasar.
    expect(await de(e, id)).toMatchObject({ porFacturar: null, senas: [] });
    expect((await de(e, id))?.sinPasar.map((n) => n.noche)).toEqual([FECHA_DE_NEGOCIO]);
    await pasarLasNoches(e, id);
    await consumir(e, id);
    const pendiente = await de(e, id);
    expect(pendiente).toMatchObject({ porFacturar: "3000.00", sinPasar: [], senas: [] });

    const entrada = await facturarTodo(e, id);
    expect(entrada.noches.length + entrada.consumos.length).toBe(3);
    fiscal.adelantar();
    const factura = valorDe(await emitir(e, entrada));
    // Pendiente de ARCA ya cuenta como facturada: no se ofrece dos veces.
    expect(await de(e, id)).toBeUndefined();
    await fiscal.autorizar(e, factura.comprobanteId as string);
    const nota = await fiscal.notaDeCredito(e, factura.comprobanteId as string, "3000.00");
    expect(await de(e, id)).toBeUndefined();
    await fiscal.autorizar(e, nota);
    expect(await de(e, id)).toMatchObject({ porFacturar: "3000.00" });
  });

  it("una estadía de cortesía no queda pendiente, igual que en la pantalla de facturar", async () => {
    const e = await escenarioFacturable(m);
    const id = await h.estadia(e.gerente, e.sucursal);
    valorDe(
      await h.casos.pactarPrecio(e.gerente, {
        id: randomUUID(),
        estadiaId: id,
        productoId: e.producto,
        total: "0",
        motivoDeCortesia: "Atención",
      }),
    );
    // Ni antes de pasar las noches ni con ellas en la cuenta en cero.
    expect(await de(e, id)).toBeUndefined();
    await pasarLasNoches(e, id);
    expect(await de(e, id)).toBeUndefined();
    const vista = valorDe(
      await previsualizarFacturaDeEstadia(
        { transacciones: transacciones(), reglas: m.reglas },
        e.gerente,
        { estadiaId: id, sucursalId: e.sucursal },
      ),
    );
    expect(vista.pendientes).toEqual({ noches: [], consumos: [] });
  });

  it("dos personas facturan la misma fila a la vez: una sola factura y la fila se va", async () => {
    const e = await escenarioFacturable(m);
    const id = await estadiaEnCasa(e);
    await pasarLasNoches(e, id);
    const entrada = await facturarTodo(e, id);
    fiscal.adelantar();
    const resultados = await Promise.all([
      emitir(e, entrada),
      emitir(e, { ...entrada, facturacionId: randomUUID() }),
    ]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(
      await m.contar("select count(*) as n from comprobante where empresa_id = $1", [e.empresa]),
    ).toBe(1);
    expect(await de(e, id)).toBeUndefined();
  });

  it("señas: la lista dice lo mismo que `cobrosDeSenaDeLaEstadiaEnTx`, con la estadía facturada o no", async () => {
    const e = await escenarioFacturable(m);
    const caja = await m.cajaAbierta(e, { fondo: "0.00" });
    // El cobro de señas viene apagado de fábrica: se enciende como lo hace la plataforma (fechado antes del reloj de las pruebas).
    await m.dueno.query(
      `insert into ajuste_de_perilla (tenant_id, empresa_id, perilla, numero, valor, vigente_desde, motivo, asignado_por, creado_en)
       select tenant_id, id, 'cobro_de_senas', 1, '1', $2, 'prueba', 'prueba', $2 from empresa where id = $1`,
      [e.empresa, "2020-01-01T00:00:00Z"],
    );
    const cobro = crearCobroDeReservas({ transacciones: transacciones(), reglas: m.reglas });
    const cobrar = async (estadiaId: string, monto: string) =>
      valorDe(
        await cobro.registrarCobroDeEstadia(e.gerente, {
          id: randomUUID(),
          estadiaId,
          cajaId: caja.cajaId,
          cobros: [
            {
              medioDePagoId: caja.medios["EFECTIVO"] as string,
              cuentaDeCobroId: null,
              importe: { moneda: "ARS", monto },
            },
          ],
        }),
      );
    const conDos = await estadiaEnCasa(e);
    await cobrar(conDos, "300.00");
    await cobrar(conDos, "200.00");
    const facturada = await estadiaEnCasa(e);
    await pasarLasNoches(e, facturada);
    await cobrar(facturada, "100.00");
    fiscal.adelantar();
    valorDe(await emitir(e, await facturarTodo(e, facturada)));
    const sinSena = await estadiaEnCasa(e);

    const todas = await lista(e);
    for (const id of [conDos, facturada, sinSena]) {
      const leidos = await transacciones().ejecutar({ contexto: e.gerente }, async (tx) => ({
        ok: true as const,
        valor:
          (await cobrosDeSenaDeLaEstadiaEnTx(tx, e.gerente, {
            estadiaId: id,
            sucursalId: e.sucursal,
          })) ?? [],
      }));
      if (!leidos.ok) throw new Error("no se pudieron leer los cobros");
      expect(todas.find((p) => p.estadiaId === id)?.senas.map((s) => s.cobroId) ?? []).toEqual(
        leidos.valor.map((c) => c.cobroId),
      );
    }
    const deDos = todas.find((p) => p.estadiaId === conDos)?.senas ?? [];
    expect(deDos.map((x) => x.importe).sort()).toEqual(["200.00", "300.00"]);
    for (const x of deDos) expect(x.fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Con su factura de seña, ese cobro sale de la lista; el otro sigue.
    const [facturado, queda] = deDos.map((x) => x.cobroId);
    valorDe(
      await emitirFacturaDeSena(
        { transacciones: transacciones(), reglas: m.reglas },
        { ...e.gerente, ahora: new Date(ahoraDeLaCorrida().getTime() + 60_000) },
        {
          facturacionId: randomUUID(),
          estadiaId: conDos,
          sucursalId: e.sucursal,
          cobroId: facturado as string,
          puntoDeVentaId: e.pv,
          receptor: receptorConsumidorFinal(),
          condicionDeVenta: ["CONTADO"],
          alicuota: "21",
        },
      ),
    );
    expect((await de(e, conDos))?.senas.map((x) => x.cobroId)).toEqual([queda]);
    // Facturada entera, sigue por su seña y sin nada más por facturar.
    expect(todas.find((p) => p.estadiaId === facturada)).toMatchObject({
      porFacturar: null,
      sinPasar: [],
    });
  });

  it("paginar de a una no repite ni saltea; otra empresa, otra sucursal y sin permiso no ven nada", async () => {
    const e = await escenarioFacturable(m);
    const otra = await escenarioFacturable(m);
    for (let i = 0; i < 3; i++) await estadiaEnCasa(e);
    const enteras = (await lista(e)).map((p) => p.estadiaId);
    expect(enteras).toHaveLength(3);
    const paginadas: EstadiaPendiente[] = [];
    let despuesDe: { entrada: string; estadiaId: string } | undefined;
    do {
      const pagina = valorDe(
        await pendientes(e.gerente, e.sucursal, {
          limite: 1,
          ...(despuesDe === undefined ? {} : { despuesDe }),
        }),
      );
      paginadas.push(...pagina.estadias);
      despuesDe = pagina.siguiente ?? undefined;
    } while (despuesDe !== undefined);
    expect(paginadas.map((p) => p.estadiaId)).toEqual(enteras);

    expect(await lista(otra)).toEqual([]);
    expect(valorDe(await pendientes(e.gerente, e.otraSucursal)).estadias).toEqual([]);
    // Con el id de la sucursal ajena, otra empresa no ve nada.
    expect(valorDe(await pendientes(otra.gerente, e.sucursal)).estadias).toEqual([]);
    // El operador es de la sucursal principal: la otra no la puede pedir.
    expect(await pendientes(e.operador, e.otraSucursal)).toMatchObject({
      ok: false,
      error: "SUCURSAL_FUERA_DE_ALCANCE",
    });
    // Sin «Emitir comprobantes» (acá, con el módulo cerrado) no hay lista.
    const cerrado = {
      ...m.reglas,
      catalogo: {
        ...m.reglas.catalogo,
        facturacion: { ...m.reglas.catalogo.facturacion, estado: "en_desarrollo" as const },
      },
    };
    expect(
      await listarEstadiasPendientes(
        { transacciones: transacciones(), reglas: cerrado },
        e.gerente,
        { sucursalId: e.sucursal },
      ),
    ).toMatchObject({ ok: false, error: "MODULO_EN_DESARROLLO" });
  });

  it("en la web van primero las ventas y después las estadías, cada tramo con su cursor", async () => {
    const e = await escenarioFacturable(m);
    const caja = await m.cajaAbierta(e);
    const id = await estadiaEnCasa(e);
    await ticketCobrado(m, e, caja);
    await ticketCobrado(m, e, caja);
    const d: DependenciasDePendientesDeFacturarWeb = {
      casosDeUso: () => m.casos,
      consultas: () => m.consultas,
      estadias: () => ({ transacciones: transacciones(), reglas: m.reglas }),
      respuesta: { registrar: () => undefined },
      clientePropuesto: () => Promise.resolve(null),
    };
    const leer = async (pedido: Record<string, unknown>) => {
      const r = await listarTodoLoPendiente(d, e.gerente, { sucursalId: e.sucursal, ...pedido });
      if (!r.ok) throw new Error(`tenía que ser un éxito: ${r.error.codigo}`);
      return r.dato;
    };
    const primera = await leer({ limite: 1 });
    expect(primera.tickets).toHaveLength(1);
    expect(primera.estadias).toEqual([]);
    const segunda = await leer({ limite: 1, despuesDe: primera.siguiente });
    expect(segunda.tickets).toHaveLength(1);
    expect(segunda.siguiente).toBeNull();
    expect(segunda.estadias.map((p) => p.estadiaId)).toEqual([id]);
    const soloEstadias = await leer({
      despuesDeEstadia: {
        entrada: FECHA_DE_NEGOCIO,
        estadiaId: "00000000-0000-0000-0000-000000000000",
      },
    });
    expect(soloEstadias.tickets).toEqual([]);
    expect(soloEstadias.estadias.map((p) => p.estadiaId)).toEqual([id]);

    // Quien ve las ventas pero no puede emitir se entera de que hay algo que no está viendo.
    const soloMira = await personaConRolPropio(m.dueno, {
      empresa: e.empresa,
      sucursal: e.sucursal,
      acciones: ["ventas.ver"],
      ahora: e.gerente.ahora,
    });
    const r = await listarTodoLoPendiente(d, soloMira, { sucursalId: e.sucursal });
    expect(r.ok && [r.dato.estadias, r.dato.estadiasSinPermiso]).toEqual([[], true]);
  });
});
