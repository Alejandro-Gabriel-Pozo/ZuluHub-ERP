import { randomUUID } from "node:crypto";
import { salirIgual } from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { ayudantesDeHabitaciones, dniUnico } from "./consumos-apoyo";
import { crearBaseAparte } from "./entorno";
import { conAppDe } from "./fiscal-apoyo";
import { fallo } from "./reservas-estadia-cliente-apoyo";
import { ajustarPerilla } from "./marcas-apoyo";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import {
  crearFiscalDePrueba,
  escenarioFacturable,
  nuevaClaveDeFactura,
  receptorConsumidorFinal,
} from "./ventas-facturar-apoyo";
import {
  REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
  montarVentas,
  type MundoDeVentas,
  nuevaClave,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
} from "./ventas-apoyo";
import { REGLAS_CON_RESERVAS_EN_DESARROLLO } from "./reservas-apoyo";
import {
  crearCasosDeUsoDeVentas,
  crearConsultasDeServicio,
  renglonesDeTicketsCargadosEnTx,
} from "../../src/modulos/ventas/publico";
import {
  crearCuentaDeEstadiaDeVentas,
  crearHabitacionDelTicket,
} from "../../src/composicion/cuenta-de-estadia-de-ventas";

/**
 * Consumos a la habitación (DEC-RES-101 a 104) con casos de uso reales, base real y el rol de la aplicación. Previene: un consumo cargado dos veces, cargado después de la salida o sin su
 * cargo en la cuenta, cobrado además en la caja del bar, o visto desde otra empresa o sucursal.
 */

const base = inject("baseDePruebas");
const MIGRACION = new URL("../../migraciones/0254_consumos_a_la_habitacion.sql", import.meta.url);
const REVERSION = new URL(
  "../../migraciones/reversiones/0254_revertir_consumos_a_la_habitacion.sql",
  import.meta.url,
);
// 0364 renombró la columna que 0254 creó: para bajar 0254 primero se baja 0364.
const MIGRACION_DE_0364 = new URL(
  "../../migraciones/0364_renombrar_estadia_a_reserva.sql",
  import.meta.url,
);
const REVERSION_DE_0364 = new URL(
  "../../migraciones/reversiones/0364_revertir_renombrar_estadia_a_reserva.sql",
  import.meta.url,
);
vi.setConfig({ testTimeout: 180_000 });

const monto = (v: string) => ({ moneda: "ARS", monto: v });
const error = (r: Readonly<{ ok: boolean; error?: unknown }>) => (r.ok ? null : r.error);

describe.skipIf(base === null)("consumos a la habitación", () => {
  let m: MundoDeSalon;
  let e: EscenarioDeVentas;
  let otra: EscenarioDeVentas;
  let h: ReturnType<typeof ayudantesDeHabitaciones>;
  let proximaMesa = 0;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base, { conexiones: 16, cuentaCorriente: true, habitaciones: true });
    h = ayudantesDeHabitaciones(m);
    e = await m.escenario();
    otra = await m.escenario();
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  const estadiaEnCasa = (opciones: Parameters<typeof h.estadia>[2] = {}) =>
    h.estadia(e.gerente, e.sucursal, opciones);
  const pedido = (estadiaId: string, de: EscenarioDeVentas = e) => ({
    cuentaId: nuevoId(),
    ejemplarId: nuevoId(),
    sucursalId: de.sucursal,
    lineas: [{ lineaId: nuevoId(), productoId: de.producto, opcionIds: [], cantidad: "1" }],
    totalEsperado: monto("1000.00"),
    estadiaId,
  });
  const vender = (p: ReturnType<typeof pedido>, contexto: ContextoOperativo = e.gerente) =>
    m.casos.venderALaHabitacion(contexto, p);
  const salir = (estadiaId: string) => salirIgual(h.casos, e.gerente, estadiaId);
  const anular = (venta: { ticketId: string; ejemplarId: string }) =>
    m.casos.anularTicket(e.gerente, {
      ticketId: venta.ticketId,
      ejemplarBaseId: venta.ejemplarId,
      ejemplarNuevoId: nuevoId(),
      motivo: "Cargado a otra mesa",
      claveIdempotencia: nuevaClave(),
      sucursalDeTrabajo: e.sucursal,
    });
  const ticketsDe = (estadiaId: string) =>
    m.contar("select count(*) as n from ticket where cargado_a_renglon_de_reserva_id = $1", [
      estadiaId,
    ]);
  const nada = { cuentas: 0, cargos: 0, saldo: "0.00" };

  /** Una mesa con un plato de $1000 ya enviado a cocina. */
  const mesaConPlato = async () => {
    const n = ++proximaMesa;
    const mesaId = nuevoId();
    valorDe(
      await m.salon.crearMesa(e.gerente, {
        mesaId,
        sucursalId: e.sucursal,
        numero: n,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 1 + ((n - 1) % 7) * 2,
        fila: 1,
      }),
    );
    const cuentaId = valorDe(
      await m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
    ).cuentaId;
    const lineaId = nuevoId();
    valorDe(
      await m.salon.agregarAlPedido(e.gerente, {
        cuentaId,
        lineaId,
        productoId: e.producto,
        opcionIds: [],
        cantidad: "1",
      }),
    );
    valorDe(
      await m.salon.enviarACocina(e.gerente, {
        envioId: nuevoId(),
        cuentaId,
        claveIdempotencia: nuevaClave(),
      }),
    );
    return { mesaId, cuentaId, lineaId };
  };

  it("C1: repetir venderALaHabitacion con la misma cuenta deja una venta, un ticket y un cargo, y devuelve yaEstabaCerrada", async () => {
    const estadia = await estadiaEnCasa();
    const p = pedido(estadia);
    const primera = valorDe(await vender(p));
    expect(primera).toMatchObject({ yaEstabaCerrada: false, total: monto("1000.00") });
    expect(valorDe(await vender(p))).toMatchObject({
      yaEstabaCerrada: true,
      ticketId: primera.ticketId,
    });
    expect(error(await vender({ ...p, estadiaId: await estadiaEnCasa() }))).toBe(
      "CLAVE_REUTILIZADA",
    );
    expect(await ticketsDe(estadia)).toBe(1);
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "1000.00" });
    const [t] = await m.filas(
      "select estado, sesion_de_caja_id, total::text from ticket where id = $1",
      [primera.ticketId],
    );
    expect(t).toEqual({ estado: "EMITIDO", sesion_de_caja_id: null, total: "1000.00" });
    expect(
      await m.contar(
        "select count(*) as n from auditoria_empresa where accion = 'CONSUMO_CARGADO_A_LA_HABITACION' and empresa_id = $1 and despues->>'ticketId' = $2",
        [e.empresa, primera.ticketId],
      ),
    ).toBe(1);
  });

  it("el mismo pedido enviado dos veces A LA VEZ deja un solo ticket y un solo cargo", async () => {
    const estadia = await estadiaEnCasa();
    const p = pedido(estadia);
    const [a, b] = await Promise.all([vender(p), vender(p)]);
    expect(valorDe(a).ticketId).toBe(valorDe(b).ticketId);
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "1000.00" });
  });

  // ── Cambiar el importe al cargar (dueño, 01/01/2027, DEC-VEN-196) ─────────────────────────────────
  const conImporte = (p: ReturnType<typeof pedido>, importe: string, total: string) => ({
    ...p,
    lineas: p.lineas.map((l) => ({ ...l, cantidad: "2", importeCambiado: importe })),
    totalEsperado: monto(total),
  });
  const constancias = (lineaId: string) =>
    m.filas(
      "select actor_persona_id, antes, despues from auditoria_empresa where accion = 'IMPORTE_CAMBIADO_AL_CARGAR' and empresa_id = $1 and entidad_id = $2",
      [e.empresa, lineaId],
    );

  it("el operador carga con otro importe: ticket y cuenta dicen ESE importe, queda quién, cuánto y cuántos, y anular devuelve lo mismo", async () => {
    const estadia = await estadiaEnCasa();
    const p = conImporte(pedido(estadia), "650.50", "1301.00");
    const venta = valorDe(await vender(p, e.operador));
    expect(venta.total).toEqual(monto("1301.00"));
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "1301.00" });
    expect(await constancias(p.lineas[0]!.lineaId)).toEqual([
      {
        actor_persona_id: e.operador.personaId,
        antes: { precioUnitario: "1000.000000" },
        despues: {
          cuentaId: p.cuentaId,
          estadiaId: estadia,
          productoId: e.producto,
          cantidad: "2.0000",
          precioUnitario: "650.500000",
        },
      },
    ]);
    // Lo que usa la factura de la estadía: el mismo precio y total.
    const [facturable] = valorDe(await renglonesDe(estadia, [venta.ticketId]));
    expect(facturable).toMatchObject({
      total: "1301.00",
      renglones: [{ precioUnitario: "650.500000" }],
    });
    valorDe(await anular(venta));
    expect(await h.cuentaDe(estadia)).toMatchObject({ saldo: "0.00" });
  });

  it("dos envíos A LA VEZ con el mismo importe: un ticket, un cargo y una constancia; con otro importe, rechazado", async () => {
    const estadia = await estadiaEnCasa();
    const p = conImporte(pedido(estadia), "700.00", "1400.00");
    const [a, b] = await Promise.all([vender(p), vender(p)]);
    expect(valorDe(a).ticketId).toBe(valorDe(b).ticketId);
    expect(error(await vender(conImporte(p, "600.00", "1200.00")))).toBe("CLAVE_REUTILIZADA");
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "1400.00" });
    expect(await constancias(p.lineas[0]!.lineaId)).toHaveLength(1);
  });

  it("un total que no es el de lo escrito, o un importe en cero, no carga nada ni deja constancia", async () => {
    const estadia = await estadiaEnCasa();
    const viejo = conImporte(pedido(estadia), "700.00", "2000.00");
    expect(error(await vender(viejo))).toMatchObject({ error: "PRECIO_CAMBIO" });
    const cero = conImporte(pedido(estadia), "0.00", "0.00");
    expect((await vender(cero)).ok).toBe(false);
    expect(await h.cuentaDe(estadia)).toEqual(nada);
    expect(await constancias(viejo.lineas[0]!.lineaId)).toHaveLength(0);
  });

  it("sin el permiso no se cambia el importe (ni queda nada); a precio de lista sigue cargando", async () => {
    const estadia = await estadiaEnCasa();
    // Un rol propio que carga consumos pero al que la empresa no le dio el permiso de cambiar el importe.
    const contexto = await personaConRolPropio(m.dueno, {
      empresa: e.empresa,
      sucursal: e.sucursal,
      acciones: [
        "cuentas.abrir",
        "cuentas.agregar_linea",
        "cuentas.cerrar",
        "estadias.cargar_consumo",
        "ventas.ver",
      ],
      ahora: e.gerente.ahora,
    });
    const p = conImporte(pedido(estadia), "1.00", "2.00");
    expect(error(await vender(p, contexto))).toBe("SIN_PERMISO");
    expect(await h.cuentaDe(estadia)).toEqual(nada);
    expect(await constancias(p.lineas[0]!.lineaId)).toHaveLength(0);
    valorDe(await vender(pedido(estadia), contexto));
  });

  it("dos consumos distintos a la vez entran los dos, en una sola cuenta", async () => {
    const estadia = await estadiaEnCasa();
    const [a, b] = await Promise.all([vender(pedido(estadia)), vender(pedido(estadia))]);
    valorDe(a);
    valorDe(b);
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 2, saldo: "2000.00" });
  });

  it("consumo y salida a la vez: o entra en el saldo o se rechaza sin dejar nada", async () => {
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      const estadia = await estadiaEnCasa();
      const p = pedido(estadia);
      const [venta, salida] = await Promise.all([vender(p), salir(estadia)]);
      valorDe(salida);
      if (venta.ok) {
        expect(await h.cuentaDe(estadia)).toMatchObject({ cargos: 1, saldo: "1000.00" });
      } else {
        expect(venta.error).toBe("ESTADIA_NO_EN_CASA");
        expect(await h.cuentaDe(estadia)).toEqual(nada);
        expect(await ticketsDe(estadia)).toBe(0);
        expect(
          await m.contar("select count(*) as n from cuenta_consumo where id = $1", [p.cuentaId]),
        ).toBe(0);
      }
    }
  });

  /** Los renglones para facturar esos tickets, como los pide quien arma la factura de la estadía. */
  const renglonesDe = (
    estadiaId: string,
    ticketIds: readonly string[],
    contexto: ContextoOperativo = e.gerente,
  ) =>
    m.entorno.ejecutar({ contexto }, (tx) =>
      renglonesDeTicketsCargadosEnTx(
        tx as never,
        contexto,
        { estadiaId, ticketIds, largoMaximoDeLaDescripcion: 200 },
        m.reglas,
      ),
    );

  it("renglones para la factura de la estadía: los del ticket, con su precio, IVA y total", async () => {
    const estadia = await estadiaEnCasa();
    const primera = valorDe(await vender(pedido(estadia)));
    const segunda = valorDe(await vender(pedido(estadia)));
    const tickets = valorDe(await renglonesDe(estadia, [primera.ticketId, segunda.ticketId]));
    expect(tickets.map((t) => [t.ticketId, t.total])).toEqual([
      [primera.ticketId, "1000.00"],
      [segunda.ticketId, "1000.00"],
    ]);
    for (const t of tickets) {
      expect(t.renglones).toHaveLength(1);
      expect(t.renglones[0]).toMatchObject({ cantidad: "1.0000", alicuota: "21" });
    }
    expect(valorDe(await renglonesDe(estadia, []))).toEqual([]);
  });

  const deshacerLaEntrada = async (estadiaId: string, id: string = randomUUID()) => {
    const [fila] = await m.filas("select version from estadia where id = $1", [estadiaId]);
    return () =>
      h.casos.deshacerCambioDeEstadia(e.gerente, {
        id,
        estadiaId,
        versionEsperada: (fila as { version: number }).version,
        motivo: "Se registro antes de tiempo",
      });
  };
  const estadoDe = async (estadiaId: string) =>
    (
      (await m.filas("select estado from estadia where id = $1", [estadiaId]))[0] as {
        estado: string;
      }
    ).estado;

  it("con un consumo cargado no se deshace la entrada, ni con doble toque; anulado el consumo, sí", async () => {
    const estadia = await estadiaEnCasa();
    const venta = valorDe(await vender(pedido(estadia)));
    const deshacer = await deshacerLaEntrada(estadia);
    expect((await Promise.all([deshacer(), deshacer()])).map(error)).toEqual([
      "ENTRADA_CON_CONSUMOS",
      "ENTRADA_CON_CONSUMOS",
    ]);
    expect(await estadoDe(estadia)).toBe("EN_CASA");
    valorDe(await anular(venta));
    valorDe(await (await deshacerLaEntrada(estadia))());
    expect(await estadoDe(estadia)).toBe("CONFIRMADA");
  });

  it("un consumo que entra mientras se deshace la entrada no se cuela: o se carga y no se deshace, o se deshace y no se carga", async () => {
    for (let vuelta = 0; vuelta < 6; vuelta += 1) {
      const estadia = await estadiaEnCasa();
      const deshacer = await deshacerLaEntrada(estadia);
      const [venta, deshecho] = await Promise.all([vender(pedido(estadia)), deshacer()]);
      if (venta.ok) {
        expect(error(deshecho)).toBe("ENTRADA_CON_CONSUMOS");
        expect(await estadoDe(estadia)).toBe("EN_CASA");
        expect(await h.cuentaDe(estadia)).toMatchObject({ cargos: 1, saldo: "1000.00" });
      } else {
        valorDe(deshecho);
        expect(venta.error).toBe("ESTADIA_NO_EN_CASA");
        expect(await estadoDe(estadia)).toBe("CONFIRMADA");
        expect(await ticketsDe(estadia)).toBe(0);
      }
    }
  });

  it("renglones: un ticket anulado, de otra estadía, repetido o de otra empresa no sale, y no sale ninguno", async () => {
    const estadia = await estadiaEnCasa();
    const viva = valorDe(await vender(pedido(estadia)));
    const anulada = pedido(estadia);
    const venta = valorDe(await vender(anulada));
    valorDe(await anular({ ticketId: venta.ticketId, ejemplarId: anulada.ejemplarId }));
    const deOtra = valorDe(await vender(pedido(await estadiaEnCasa())));
    for (const ids of [[viva.ticketId, venta.ticketId], [deOtra.ticketId], [randomUUID()]]) {
      expect(error(await renglonesDe(estadia, ids))).toBe("TICKET_NO_FACTURABLE");
    }
    expect(error(await renglonesDe(estadia, [viva.ticketId, viva.ticketId]))).toBe(
      "IDENTIFICADOR_INVALIDO",
    );
    expect(error(await renglonesDe(estadia, [viva.ticketId], otra.gerente))).toBe(
      "TICKET_NO_FACTURABLE",
    );
  });

  it("rechazos sin escribir: no llegó, ya salió, no permite, sin ficha, de otra sucursal o de otra empresa", async () => {
    const noLlego = await estadiaEnCasa({ entrar: false });
    const salio = await estadiaEnCasa();
    valorDe(await salir(salio));
    const noPermite = await estadiaEnCasa();
    await m.dueno.query("update estadia set permite_consumos = false where id = $1", [noPermite]);
    const sinFicha = await estadiaEnCasa({ conFicha: false });
    const deOtraSucursal = await h.estadia(e.gerente, e.otraSucursal);
    const deOtraEmpresa = await h.estadia(otra.gerente, otra.sucursal);
    for (const [estadia, esperado] of [
      [noLlego, "ESTADIA_NO_EN_CASA"],
      [salio, "ESTADIA_NO_EN_CASA"],
      [noPermite, "ESTADIA_SIN_CONSUMOS"],
      [sinFicha, "ESTADIA_SIN_CONSUMOS"],
      [deOtraSucursal, "ESTADIA_NO_ENCONTRADA"],
      [deOtraEmpresa, "ESTADIA_NO_ENCONTRADA"],
      [randomUUID(), "ESTADIA_NO_ENCONTRADA"],
    ] as const) {
      const p = pedido(estadia);
      expect(error(await vender(p))).toBe(esperado);
      expect(await h.cuentaDe(estadia)).toEqual(nada);
      expect(
        await m.contar("select count(*) as n from cuenta_consumo where id = $1", [p.cuentaId]),
      ).toBe(0);
    }
  });

  it("el operador de la sucursal carga consumos con su permiso de fábrica", async () => {
    const estadia = await estadiaEnCasa();
    valorDe(await vender(pedido(estadia), e.operador));
    expect(await h.cuentaDe(estadia)).toMatchObject({ cargos: 1 });
  });

  it("el papel del ticket cargado lleva la habitación, el titular y la firma", async () => {
    const estadia = await estadiaEnCasa();
    const venta = valorDe(await vender(pedido(estadia)));
    const papel = valorDe(
      await m.consultas.documentoDelTicket(e.gerente, { ticketId: venta.ticketId }),
    );
    const textos = papel.lineas.map((l) => l.texto);
    expect(textos.some((t) => t.startsWith("Habitación ") && t.includes("Ana Pérez"))).toBe(true);
    expect(textos).toContain("Firma");
  });

  it("la lista para elegir: las de la casa de esa sucursal, con las que no permiten a la vista", async () => {
    const puede = await estadiaEnCasa();
    const sinFicha = await estadiaEnCasa({ conFicha: false });
    const apagada = await estadiaEnCasa();
    valorDe(await h.casos.noPermitirConsumos(e.gerente, { estadiaId: apagada }));
    const noLlego = await estadiaEnCasa({ entrar: false });
    const ajena = await h.estadia(otra.gerente, otra.sucursal);
    const lista = valorDe(
      await h.consultas.habitacionesParaCargar(e.operador, { sucursalId: e.sucursal }),
    );
    const de = new Map(lista.map((x) => [x.estadiaId, x.puedeCargar]));
    expect([de.get(puede), de.get(sinFicha), de.get(apagada)]).toEqual([true, false, false]);
    expect(de.has(noLlego) || de.has(ajena)).toBe(false);
    expect(Object.keys(lista[0] ?? {}).sort()).toEqual([
      "estadiaId",
      "habitacion",
      "puedeCargar",
      "titular",
    ]);
    expect(
      error(await h.consultas.habitacionesParaCargar(e.operador, { sucursalId: e.otraSucursal })),
    ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
  });

  it("lo que la reserva dice que falta, la lista del cobro y la venta salen de la misma regla", async () => {
    const atajo = await estadiaEnCasa({ conFicha: false, conReserva: true });
    const parteId = randomUUID();
    await m.dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, es_atajo, creado_por)
       values ($1, $2, gen_random_uuid(), 'HUMANA', 'Alta rápida', true, $3)`,
      [parteId, e.empresa, e.gerente.personaId],
    );
    await m.dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
      [e.empresa, parteId],
    );
    valorDe(await h.casos.vincularEstadiaConCliente(e.gerente, { estadiaId: atajo, parteId }));
    // Un alta rápida a la que después se le carga el documento pasa a valer (DEC-RES-114).
    const conDocumentoCargadoDespues = await estadiaEnCasa({ conFicha: false, conReserva: true });
    const otraParte = randomUUID();
    await m.dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, es_atajo, creado_por, documento_tipo, documento_numero)
       values ($1, $2, gen_random_uuid(), 'HUMANA', 'Alta rápida completada', true, $3, 'DNI', $4)`,
      [otraParte, e.empresa, e.gerente.personaId, dniUnico()],
    );
    await m.dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
      [e.empresa, otraParte],
    );
    valorDe(
      await h.casos.vincularEstadiaConCliente(e.gerente, {
        estadiaId: conDocumentoCargadoDespues,
        parteId: otraParte,
      }),
    );
    const apagada = await estadiaEnCasa({ conReserva: true });
    valorDe(await h.casos.noPermitirConsumos(e.gerente, { estadiaId: apagada }));
    for (const [estadia, motivo] of [
      [await estadiaEnCasa({ conReserva: true }), null],
      [await estadiaEnCasa({ conFicha: false, conReserva: true }), "SIN_CLIENTE"],
      [atajo, "SIN_DOCUMENTO"],
      [conDocumentoCargadoDespues, null],
      [apagada, "APAGADO"],
    ] as const) {
      const [fila] = await m.filas<{ reserva_id: string }>(
        "select reserva_id from estadia where id = $1",
        [estadia],
      );
      const ficha = valorDe(
        await h.consultas.verReserva(e.gerente, { reservaId: fila?.reserva_id ?? "" }),
      );
      expect(ficha.habitaciones.find((x) => x.id === estadia)?.motivoSinConsumos).toBe(motivo);
      const lista = valorDe(
        await h.consultas.habitacionesParaCargar(e.gerente, { sucursalId: e.sucursal }),
      );
      expect(lista.find((x) => x.estadiaId === estadia)?.puedeCargar).toBe(motivo === null);
      expect(error(await vender(pedido(estadia)))).toBe(
        motivo === null ? null : "ESTADIA_SIN_CONSUMOS",
      );
    }
  });

  it("«Tickets del día»: cargado se ve aparte con su habitación, deja de decirlo al anular y no cambia ningún importe", async () => {
    // Una sucursal sin otros consumos de la jornada: el total aparte es solo de acá.
    const nuevo = await m.escenario();
    const estadia = await h.estadia(nuevo.gerente, nuevo.sucursal);
    const venta = valorDe(await vender(pedido(estadia, nuevo), nuevo.gerente));
    const leer = async () =>
      valorDe(await m.consultas.ticketsDelDia(nuevo.gerente, { sucursalId: nuevo.sucursal }));
    const importes = () =>
      m.filas("select estado, total::text from ticket where id = $1", [venta.ticketId]);
    const [habitacion] = valorDe(
      await h.consultas.habitacionesParaCargar(nuevo.gerente, { sucursalId: nuevo.sucursal }),
    );
    const antes = await leer();
    expect(antes.cargadoAHabitaciones).toEqual(monto("1000.00"));
    expect(antes.tickets.find((t) => t.ticketId === venta.ticketId)).toMatchObject({
      estado: "EMITIDO",
      cargadoAHabitacion: { habitacion: habitacion?.habitacion },
    });
    expect(
      valorDe(await m.consultas.fichaDelTicketDelDia(nuevo.gerente, { ticketId: venta.ticketId })),
    ).toMatchObject({ cargadoAHabitacion: { habitacion: habitacion?.habitacion } });
    expect(await importes()).toEqual([{ estado: "EMITIDO", total: "1000.00" }]);

    valorDe(
      await m.casos.anularTicket(nuevo.gerente, {
        ticketId: venta.ticketId,
        ejemplarBaseId: venta.ejemplarId,
        ejemplarNuevoId: nuevoId(),
        motivo: "Cargado a otra mesa",
        claveIdempotencia: nuevaClave(),
        sucursalDeTrabajo: nuevo.sucursal,
      }),
    );
    const despues = await leer();
    expect(despues.cargadoAHabitaciones).toBeNull();
    expect(despues.tickets.find((t) => t.ticketId === venta.ticketId)).not.toHaveProperty(
      "cargadoAHabitacion",
    );
  });

  /** Una estadía en la casa cuyo cliente se puede editar en la base (para ponerle o sacarle el documento). */
  const conCliente = async () => {
    const estadia = await estadiaEnCasa();
    const [f] = await m.filas<{ parte_id: string }>("select parte_id from estadia where id = $1", [
      estadia,
    ]);
    const parteId = f?.parte_id ?? "";
    const documento = (tipo: string | null, numero: string | null, pais: string | null = null) =>
      m.dueno.query(
        "update parte set documento_tipo = $2, documento_numero = $3, documento_pais = $4 where id = $1",
        [parteId, tipo, numero, pais],
      );
    return { estadia, parteId, documento };
  };

  it("vale el documento de HOY: sin él no se carga, con pasaporte o documento extranjero sí, y lo ya cargado no se toca", async () => {
    const { estadia, documento } = await conCliente();
    valorDe(await vender(pedido(estadia)));
    await documento(null, null);
    expect(error(await vender(pedido(estadia)))).toBe("ESTADIA_SIN_CONSUMOS");
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "1000.00" });
    await documento("PASAPORTE", `P${dniUnico().slice(1)}`, "BR");
    valorDe(await vender(pedido(estadia)));
    await documento("ID_EXTRANJERO", `X${dniUnico()}`, "CL");
    valorDe(await vender(pedido(estadia)));
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 3, saldo: "3000.00" });
  });

  it("con la cuenta ya abierta sin documento, el consumo se sigue rechazando y no entra ningún cargo (DEC-RES-118)", async () => {
    const { estadia, documento } = await conCliente();
    await documento(null, null);
    valorDe(
      await h.casos.abrirCuentaDeLaEstadia(e.gerente, { id: randomUUID(), estadiaId: estadia }),
    );
    expect(error(await vender(pedido(estadia)))).toBe("ESTADIA_SIN_CONSUMOS");
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 0, saldo: "0.00" });
  });

  it("la base lo frena sola: la cuenta y el ticket de un cliente sin documento no entran", async () => {
    const { estadia, documento } = await conCliente();
    await documento(null, null);
    expect(error(await vender(pedido(estadia)))).toBe("ESTADIA_SIN_CONSUMOS");
    expect(await h.cuentaDe(estadia)).toEqual(nada);
    expect(await ticketsDe(estadia)).toBe(0);
  });

  it("sacar el documento A LA VEZ que se carga: entra el consumo completo o no entra nada", async () => {
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      const { estadia, documento } = await conCliente();
      const [venta] = await Promise.all([vender(pedido(estadia)), documento(null, null)]);
      if (venta.ok) {
        expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "1000.00" });
      } else {
        expect(venta.error).toBe("ESTADIA_SIN_CONSUMOS");
        expect(await h.cuentaDe(estadia)).toEqual(nada);
        expect(await ticketsDe(estadia)).toBe(0);
      }
    }
  });

  it("repetir una carga ya hecha después de sacar el documento devuelve la misma, sin duplicar", async () => {
    const { estadia, documento } = await conCliente();
    const p = pedido(estadia);
    const primera = valorDe(await vender(p));
    await documento(null, null);
    expect(valorDe(await vender(p))).toMatchObject({
      yaEstabaCerrada: true,
      ticketId: primera.ticketId,
    });
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "1000.00" });
  });

  it("el conteo de estadías que quedarían sin documento corre como dueño y no escribe", async () => {
    const sql = await readFile(
      new URL("../../arquitectura/operaciones/contar-estadias-sin-documento.sql", import.meta.url),
      "utf8",
    );
    const { documento } = await conCliente();
    const contar = async () => {
      const r = (await m.dueno.query(sql)) as unknown as { rows: Record<string, string>[] }[];
      return Number(
        r.flatMap((x) => x.rows).find((x) => "abiertas_con_cliente_sin_documento" in x)?.[
          "abiertas_con_cliente_sin_documento"
        ],
      );
    };
    const antes = await contar();
    await documento(null, null);
    expect(await contar()).toBe(antes + 1);
  });

  it("el detalle del servicio dice a qué habitación se cargó, y al anular deja de decirlo", async () => {
    const nuevo = await m.escenario();
    const { servicioId } = valorDe(
      await m.casos.abrirServicio(nuevo.gerente, {
        servicioId: nuevoId(),
        sucursalId: nuevo.sucursal,
      }),
    );
    const estadia = await h.estadia(nuevo.gerente, nuevo.sucursal);
    const venta = valorDe(await vender(pedido(estadia, nuevo), nuevo.gerente));
    const servicios = crearConsultasDeServicio({
      transacciones: m.entorno,
      reglas: m.reglas,
      habitacionDelTicket: crearHabitacionDelTicket(),
    });
    const ticket = async () =>
      valorDe(await servicios.detalleDelServicio(nuevo.gerente, { servicioId })).tickets.find(
        (t) => t.ticketId === venta.ticketId,
      );
    const [habitacion] = valorDe(
      await h.consultas.habitacionesParaCargar(nuevo.gerente, { sucursalId: nuevo.sucursal }),
    );
    expect(await ticket()).toMatchObject({
      estado: "EMITIDO",
      cargadoAHabitacion: { habitacion: habitacion?.habitacion },
    });
    valorDe(
      await m.casos.anularTicket(nuevo.gerente, {
        ticketId: venta.ticketId,
        ejemplarBaseId: venta.ejemplarId,
        ejemplarNuevoId: nuevoId(),
        motivo: "Cargado a otra mesa",
        claveIdempotencia: nuevaClave(),
        sucursalDeTrabajo: nuevo.sucursal,
      }),
    );
    expect(await ticket()).not.toHaveProperty("cargadoAHabitacion");
  });

  it("sin el permiso o con Reservas sin abrir no se carga nada", async () => {
    const estadia = await estadiaEnCasa();
    const cerrado = crearCasosDeUsoDeVentas({
      transacciones: m.entorno,
      reglas: {
        ...REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
        catalogo: {
          ...REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE.catalogo,
          reservas: REGLAS_CON_RESERVAS_EN_DESARROLLO.catalogo.reservas,
        },
      },
      cuentaDeEstadia: crearCuentaDeEstadiaDeVentas(),
    });
    expect(error(await cerrado.venderALaHabitacion(e.gerente, pedido(estadia)))).toBe(
      "MODULO_EN_DESARROLLO",
    );
    expect(await h.cuentaDe(estadia)).toEqual(nada);
  });

  it("anular antes de la salida deja el cargo y su inverso; repetido no duplica", async () => {
    const estadia = await estadiaEnCasa();
    const venta = valorDe(await vender(pedido(estadia)));
    const pedidoDeAnulacion = {
      ticketId: venta.ticketId,
      ejemplarBaseId: venta.ejemplarId,
      ejemplarNuevoId: nuevoId(),
      motivo: "Cargado a otra mesa",
      claveIdempotencia: nuevaClave(),
      sucursalDeTrabajo: e.sucursal,
    };
    valorDe(await m.casos.anularTicket(e.gerente, pedidoDeAnulacion));
    valorDe(await m.casos.anularTicket(e.gerente, pedidoDeAnulacion));
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 2, saldo: "0.00" });
  });

  it("después de la salida no se anula: el ticket y el cargo quedan", async () => {
    const estadia = await estadiaEnCasa();
    const venta = valorDe(await vender(pedido(estadia)));
    valorDe(await salir(estadia));
    expect(error(await anular(venta))).toBe("ESTADIA_NO_EN_CASA");
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "1000.00" });
    const [t] = await m.filas("select estado from ticket where id = $1", [venta.ticketId]);
    expect(t).toEqual({ estado: "EMITIDO" });
  });

  it("dos anulaciones a la vez dejan un solo inverso", async () => {
    const estadia = await estadiaEnCasa();
    const venta = valorDe(await vender(pedido(estadia)));
    const resultados = await Promise.all([anular(venta), anular(venta)]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 2, saldo: "0.00" });
  });

  it("el ticket cargado no se cobra en la caja del bar", async () => {
    const estadia = await estadiaEnCasa();
    const venta = valorDe(await vender(pedido(estadia)));
    const caja = await m.cajaAbierta(e);
    const cobro = await m.casos.cobrar(e.gerente, {
      ticketId: venta.ticketId,
      ejemplarId: venta.ejemplarId,
      cajaId: caja.cajaId,
      claveIdempotencia: nuevaClave(),
      cobros: [
        {
          medioDePagoId: caja.medios["EFECTIVO"] as string,
          cuentaDeCobroId: null,
          importe: monto("1000.00"),
        },
      ],
    });
    expect(error(cobro)).toBe("TICKET_CARGADO_A_HABITACION");
  });

  it("la base, con el rol de la aplicación: el cargo es del total del ticket y hay uno solo vivo", async () => {
    const estadia = await estadiaEnCasa();
    const venta = valorDe(await vender(pedido(estadia)));
    const [c] = await m.filas<{ sucursal_id: string; folio_id: string; cargado_por: string }>(
      "select sucursal_id, folio_id, cargado_por from cargo_de_folio where ticket_id = $1",
      [venta.ticketId],
    );
    if (c === undefined) throw new Error("sin cargo");
    await conAppDe(m.propia.base, { empresa: e.empresa, persona: c.cargado_por }, async (s) => {
      const insertar = async (importe: string) =>
        fallo(
          await s.intentar(
            `insert into cargo_de_folio (empresa_id, sucursal_id, folio_id, origen, estadia_id, ticket_id, importe, cargado_por, cargado_en)
             values ($1, $2, $3, 'CONSUMO', $4, $5, $6, $7, now())`,
            [e.empresa, c.sucursal_id, c.folio_id, estadia, venta.ticketId, importe, c.cargado_por],
          ),
        );
      expect(await insertar("1.00")).toBe("cargo_de_su_ticket");
      expect(await insertar("1000.00")).toBe("cargo_por_ticket_uk");
    });
  });

  const contarCambios = (estadia: string) =>
    m.contar(
      "select count(*) as n from auditoria_empresa where accion = 'ESTADIA_PERMISO_DE_CONSUMOS_CAMBIADO' and entidad_id = $1",
      [estadia],
    );

  it("C3: pasar a «no» dos veces: la segunda devuelve yaEstaba y no escribe ni audita", async () => {
    const estadia = await estadiaEnCasa();
    const venta = valorDe(await vender(pedido(estadia)));
    const no = () => h.casos.noPermitirConsumos(e.operador, { estadiaId: estadia });
    expect(valorDe(await no())).toEqual({ permiteConsumos: false, yaEstaba: false });
    expect(valorDe(await no())).toEqual({ permiteConsumos: false, yaEstaba: true });
    expect(await contarCambios(estadia)).toBe(1);
    // Lo ya cargado no se toca, y se puede anular.
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "1000.00" });
    expect(error(await vender(pedido(estadia)))).toBe("ESTADIA_SIN_CONSUMOS");
    valorDe(await anular(venta));
  });

  it("C4: volver a «sí» pide su permiso, y repetido devuelve yaEstaba", async () => {
    const estadia = await estadiaEnCasa();
    valorDe(await h.casos.noPermitirConsumos(e.operador, { estadiaId: estadia }));
    const si = (contexto: ContextoOperativo) =>
      h.casos.volverAPermitirConsumos(contexto, { estadiaId: estadia });
    expect(error(await si(e.operador))).toBe("SIN_PERMISO");
    expect(valorDe(await si(e.gerente))).toEqual({ permiteConsumos: true, yaEstaba: false });
    expect(valorDe(await si(e.administrador))).toEqual({ permiteConsumos: true, yaEstaba: true });
    expect(await contarCambios(estadia)).toBe(2);
    valorDe(await vender(pedido(estadia)));
  });

  it("pasar a «no» mientras se confirma un consumo: pasa una sola cosa primero", async () => {
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      const estadia = await estadiaEnCasa();
      const [venta, cambio] = await Promise.all([
        vender(pedido(estadia)),
        h.casos.noPermitirConsumos(e.gerente, { estadiaId: estadia }),
      ]);
      valorDe(cambio);
      if (venta.ok) expect(await h.cuentaDe(estadia)).toMatchObject({ cargos: 1 });
      else {
        expect(venta.error).toBe("ESTADIA_SIN_CONSUMOS");
        expect(await h.cuentaDe(estadia)).toEqual(nada);
      }
    }
  });

  it("alojamiento a cargo de una agencia o de otra persona: no se carga", async () => {
    const deAgencia = await estadiaEnCasa({ conFicha: false });
    const agencia = randomUUID();
    await m.dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, creado_por, documento_tipo, documento_numero, documento_pais)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', $3, $4, 'ID_EXTRANJERO', $5, 'BR')`,
      [agencia, e.empresa, `Agencia ${agencia}`, e.gerente.personaId, `AG${dniUnico()}`],
    );
    await m.dueno.query("update estadia set parte_id = $2 where id = $1", [deAgencia, agencia]);
    const deOtroResponsable = await estadiaEnCasa();
    valorDe(
      await h.casos.abrirCuentaDeLaEstadia(e.gerente, {
        id: randomUUID(),
        estadiaId: deOtroResponsable,
        responsableParteId: agencia,
      }),
    );
    for (const estadia of [deAgencia, deOtroResponsable]) {
      expect(error(await vender(pedido(estadia)))).toBe("ESTADIA_SIN_CONSUMOS");
      expect(await ticketsDe(estadia)).toBe(0);
      expect(await h.cuentaDe(estadia)).toMatchObject({ cargos: 0 });
    }
  });

  it("anular y registrar la salida a la vez: pasa una sola cosa primero", async () => {
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      const estadia = await estadiaEnCasa();
      const venta = valorDe(await vender(pedido(estadia)));
      const [anulacion, salida] = await Promise.all([anular(venta), salir(estadia)]);
      valorDe(salida);
      const [t] = await m.filas("select estado from ticket where id = $1", [venta.ticketId]);
      if (anulacion.ok) {
        expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 2, saldo: "0.00" });
        expect(t).toEqual({ estado: "ANULADO" });
      } else {
        expect(anulacion.error).toBe("ESTADIA_NO_EN_CASA");
        expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "1000.00" });
        expect(t).toEqual({ estado: "EMITIDO" });
      }
    }
  });

  it("un consumo a la vez que la salida con saldo: o entra y la salida vuelve a preguntar con el nuevo importe, o sale primero y el consumo no entra", async () => {
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      const estadia = await estadiaEnCasa();
      valorDe(await vender(pedido(estadia)));
      const [venta, salida] = await Promise.all([
        vender(pedido(estadia)),
        h.casos.registrarSalida(e.gerente, { estadiaId: estadia, saldoVisto: "1000.00" }),
      ]);
      if (salida.ok) {
        expect(venta.ok).toBe(false);
        expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "1000.00" });
      } else {
        valorDe(venta);
        expect(salida.error).toEqual({ codigo: "SALIDA_CON_SALDO", saldo: "2000.00" });
      }
    }
  });

  it("consumo y cambio de habitación a la vez: el consumo entra y sigue a la estadía", async () => {
    const estadia = await estadiaEnCasa();
    const nueva = await h.habitacion(e.gerente, e.sucursal);
    const [fila] = await m.filas<{ version: number; entrada: string; salida: string }>(
      "select version, entrada::text, salida::text from estadia where id = $1",
      [estadia],
    );
    if (fila === undefined) throw new Error("sin estadía");
    const [venta, cambio] = await Promise.all([
      vender(pedido(estadia)),
      h.casos.reprogramarEstadia(e.gerente, {
        estadiaId: estadia,
        versionEsperada: fila.version,
        habitacionId: nueva,
        entrada: fila.entrada,
        salida: fila.salida,
      }),
    ]);
    valorDe(venta);
    valorDe(cambio);
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "1000.00" });
  });

  it("la reversión de la 0254 frena (55000) con consumos cargados y no borra nada", async () => {
    const estadia = await estadiaEnCasa();
    valorDe(await vender(pedido(estadia)));
    const reversion = `${await readFile(REVERSION_DE_0364, "utf8")}\n${await readFile(REVERSION, "utf8")}`;
    await expect(m.dueno.query(reversion)).rejects.toMatchObject({ code: "55000" });
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "1000.00" });
  });

  it("la reversión sin datos deja el esquema anterior, se puede repetir y la migración se vuelve a aplicar", async () => {
    const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
    const dueno = new pg.Client({ connectionString: aparte.base.dueno });
    await dueno.connect();
    const columnas = async () =>
      (
        await dueno.query<{ n: string }>(
          `select count(*) as n from information_schema.columns where table_schema = 'public'
              and (table_name, column_name) in (('ticket', 'cargado_a_renglon_de_reserva_id'), ('cargo_de_folio', 'ticket_id'), ('estadia', 'permite_consumos'))`,
        )
      ).rows[0]?.n;
    try {
      const reversion = await readFile(REVERSION, "utf8");
      await dueno.query(await readFile(REVERSION_DE_0364, "utf8"));
      await dueno.query(reversion);
      await dueno.query(reversion);
      expect(await columnas()).toBe("0");
      await dueno.query(await readFile(MIGRACION, "utf8"));
      await dueno.query(await readFile(MIGRACION_DE_0364, "utf8"));
      expect(await columnas()).toBe("3");
    } finally {
      await dueno.end();
      await aparte.destruir();
    }
  });

  it("C2: cerrar dos veces la mesa a la habitación deja un ticket, un cargo y la mesa libre", async () => {
    const estadia = await estadiaEnCasa();
    const { cuentaId, mesaId } = await mesaConPlato();
    const cierre = {
      cuentaId,
      ejemplarId: nuevoId(),
      estadiaId: estadia,
      totalEsperado: monto("1000.00"),
      sucursalDeTrabajo: e.sucursal,
    };
    const [a, b] = await Promise.all([
      m.salon.cerrarMesaALaHabitacion(e.gerente, cierre),
      m.salon.cerrarMesaALaHabitacion(e.gerente, cierre),
    ]);
    expect(valorDe(a).ticketId).toBe(valorDe(b).ticketId);
    expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "1000.00" });
    const siguiente = await m.salon.tomarPedido(e.gerente, {
      comensales: 2,
      cuentaId: nuevoId(),
      mesaId,
    });
    expect(valorDe(siguiente).cuentaId).not.toBe(cuentaId);
  });
  it("cuenta dividida: cada una cierra con su ticket y puede ir a otra habitación", async () => {
    const [a, b] = [await estadiaEnCasa(), await estadiaEnCasa()];
    const { cuentaId, lineaId } = await mesaConPlato();
    const dividida = valorDe(
      await m.salon.dividirCuenta(e.gerente, {
        divisionId: nuevoId(),
        cuentaId,
        partes: 2,
        asignaciones: [{ lineaId, forma: "COMPARTIDO", partes: [1, 2] }],
        sucursalDeTrabajo: e.sucursal,
      }),
    );
    const hijas = dividida.cuentas as ReadonlyArray<{ cuentaId: string }>;
    for (const [i, estadia] of [a, b].entries()) {
      valorDe(
        await m.salon.cerrarMesaALaHabitacion(e.gerente, {
          cuentaId: (hijas[i] as { cuentaId: string }).cuentaId,
          ejemplarId: nuevoId(),
          estadiaId: estadia,
          totalEsperado: monto("500.00"),
          sucursalDeTrabajo: e.sucursal,
        }),
      );
    }
    for (const estadia of [a, b]) {
      expect(await h.cuentaDe(estadia)).toEqual({ cuentas: 1, cargos: 1, saldo: "500.00" });
      expect(await ticketsDe(estadia)).toBe(1);
    }
  });
});

describe.skipIf(base === null)("consumos a la habitación: factura aparte", () => {
  let m: MundoDeVentas;
  let fiscal: ReturnType<typeof crearFiscalDePrueba>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, {
      facturacion: true,
      cuentaCorriente: true,
      habitaciones: true,
      conexiones: 12,
    });
    fiscal = crearFiscalDePrueba(m);
  });
  afterAll(async () => {
    if (base === null) return;
    await fiscal.cerrar();
    await m.cerrar();
  });

  it("mientras está cargado no se factura por separado, ni con facturar antes de cobrar encendido", async () => {
    const e = await escenarioFacturable(m);
    const [empresa] = await m.filas<{ tenant_id: string }>(
      "select tenant_id from empresa where id = $1",
      [e.empresa],
    );
    await ajustarPerilla(m.dueno, String(empresa?.tenant_id), "facturar_antes_de_cobrar", "1", {
      empresa: e.empresa,
    });
    fiscal.adelantar();
    const h = ayudantesDeHabitaciones(m);
    const estadia = await h.estadia(e.gerente, e.sucursal);
    const venta = valorDe(
      await m.casos.venderALaHabitacion(e.gerente, {
        cuentaId: nuevoId(),
        ejemplarId: nuevoId(),
        sucursalId: e.sucursal,
        lineas: [{ lineaId: nuevoId(), productoId: e.producto, opcionIds: [], cantidad: "1" }],
        totalEsperado: monto("1000.00"),
        estadiaId: estadia,
      }),
    );
    const factura = await m.casos.emitirComprobanteDeTicket(
      { ...e.gerente, ahora: fiscal.reloj.ahora() },
      {
        ticketId: venta.ticketId,
        receptor: receptorConsumidorFinal(),
        condicionDeVenta: ["CONTADO"],
        puntoDeVentaId: e.pv,
        clave: nuevaClaveDeFactura(),
      },
    );
    expect(error(factura)).toBe("TICKET_NO_FACTURABLE");
    expect(
      await m.contar("select count(*) as n from documento_de_ticket where ticket_id = $1", [
        venta.ticketId,
      ]),
    ).toBe(0);
    // Y ninguna lectura lo ofrece: la regla es una sola.
    const contexto = { ...e.gerente, ahora: fiscal.reloj.ahora() };
    const ticket = { ticketId: venta.ticketId };
    expect(valorDe(await m.consultas.fichaDeTicket(contexto, ticket)).pendienteDeFacturar).toBe(
      false,
    );
    expect(error(await m.consultas.ticketParaFacturar(contexto, ticket))).toBe(
      "TICKET_NO_FACTURABLE",
    );
    expect(
      valorDe(await m.consultas.ticketsPendientesDeFacturar(contexto, {})).tickets.map(
        (t) => t.ticketId,
      ),
    ).not.toContain(venta.ticketId);
  });
});
