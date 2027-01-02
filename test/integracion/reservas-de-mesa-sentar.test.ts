import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { SALON_PARA_RESERVAS } from "../../src/composicion/sentar-reservas-de-mesa";
import {
  armarDeshacerSentarReservaDeMesa,
  armarSentarReservaDeMesa,
  crearRepositoriosDeReservas,
} from "../../src/modulos/reservas/publico";
import { crearCasosDeUsoDeReservas } from "../../src/modulos/reservas/casos-de-uso/casos-de-uso";
import { crearConsultasDeReservas } from "../../src/modulos/reservas/consultas/listas";
import type { DependenciasDeReservas } from "../../src/modulos/reservas/publico";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { nuevaClave, nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * Sentar una reserva de mesa con la base real: la cuenta de la mesa y el estado de la reserva cambian juntos; dos a la vez abren una sola cuenta; deshacer solo sin pedidos; una mesa cuya cuenta se cerró
 * se puede volver a reservar dentro del horario.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(base === null)("reservas de mesa: sentar", () => {
  let m: MundoDeSalon;
  let e: EscenarioDeVentas;
  let numero = 0;
  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base, {
      conexiones: 6,
      ajustarTx: (tx) => {
        const r = crearRepositoriosDeReservas(tx.db);
        return { ...tx, reservasDeMesa: r.reservasDeMesa, turnos: r.turnos };
      },
    });
    e = await m.escenario();
  });
  afterAll(async () => {
    await m.cerrar();
  });

  const dependencias = () =>
    ({ transacciones: m.entorno, reglas: m.reglas }) as unknown as DependenciasDeReservas;
  const casos = () => crearCasosDeUsoDeReservas(dependencias());
  const conSalon = () =>
    ({ ...dependencias(), salon: SALON_PARA_RESERVAS }) as unknown as Parameters<
      typeof armarSentarReservaDeMesa
    >[0];
  const sentar = (entrada: Parameters<ReturnType<typeof armarSentarReservaDeMesa>>[1]) =>
    armarSentarReservaDeMesa(conSalon())(e.gerente, entrada);
  const deshacer = (reservaId: string, version: number) =>
    armarDeshacerSentarReservaDeMesa(conSalon())(e.gerente, { reservaId, version });

  const mesa = async () => {
    numero += 1;
    const id = nuevoId();
    valorDe(
      await m.salon.crearMesa(e.gerente, {
        mesaId: id,
        sucursalId: e.sucursal,
        numero,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 1 + ((numero - 1) % 7) * 2,
        fila: 1 + Math.floor((numero - 1) / 7) * 2,
      }),
    );
    return id;
  };
  const manana = () => {
    const r = sumarDiasCiviles(hoyDeNegocio(), 1);
    if (!r.ok) throw new Error(r.error);
    return r.valor;
  };
  const alta = (mesaId: string) => ({
    id: randomUUID(),
    mesaId,
    fecha: manana(),
    hora: "21:00",
    comensales: 2,
    titular: "Ana Pérez",
  });
  const reservar = async (mesaId: string) => {
    const r = await casos().crearReservaDeMesa(e.gerente, alta(mesaId));
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    return r.valor.reserva;
  };
  const pedido = (r: { id: string; version: number }, cuentaId = randomUUID()) => ({
    reservaId: r.id,
    version: r.version,
    cuentaId,
    comensales: 2,
  });
  const error = (r: { ok: boolean; error?: unknown }) => (r.ok ? null : r.error);
  const abiertas = (mesaId: string) =>
    m.contar(
      "select count(*) as n from cuenta_consumo where ancla_id = $1 and estado = 'ABIERTA'",
      [mesaId],
    );
  const constancias = (id: string, accion: string) =>
    m.contar("select count(*) as n from auditoria_empresa where entidad_id = $1 and accion = $2", [
      id,
      accion,
    ]);
  const plato = async (cuentaId: string) => {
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
    return lineaId;
  };

  it("sentar dos veces (a la vez o después) abre una sola cuenta y deja una constancia", async () => {
    const mesaId = await mesa();
    const r = await reservar(mesaId);
    const mismo = pedido(r);
    const dos = await Promise.all([sentar(mismo), sentar(mismo)]);
    expect(dos.map((x) => (x.ok ? x.valor.yaEstaba : x.error)).sort()).toEqual([false, true]);
    const despues = await sentar(pedido(r));
    expect(despues.ok && [despues.valor.cuentaId, despues.valor.yaEstaba]).toEqual([
      mismo.cuentaId,
      true,
    ]);
    expect(await abiertas(mesaId)).toBe(1);
    expect(await constancias(r.id, "RESERVA_DE_MESA_SENTADA")).toBe(1);
  });

  it("dos personas sientan la misma reserva a la vez: gana una y la otra ve su cuenta", async () => {
    const mesaId = await mesa();
    const r = await reservar(mesaId);
    const dos = await Promise.all([sentar(pedido(r)), sentar(pedido(r))]);
    const cuentas = dos.map((x) => (x.ok ? x.valor.cuentaId : x.error));
    expect(cuentas[0]).toBe(cuentas[1]);
    expect(dos.map((x) => x.ok && x.valor.yaEstaba).sort()).toEqual([false, true]);
    expect(await abiertas(mesaId)).toBe(1);
  });

  it("una mesa que ya tiene cuenta avisa; confirmando se usa esa, y una cuenta no es de dos reservas", async () => {
    const mesaId = await mesa();
    const r = await reservar(mesaId);
    const cuentaId = nuevoId();
    valorDe(await m.salon.tomarPedido(e.gerente, { cuentaId, mesaId, comensales: 2 }));
    expect(error(await sentar(pedido(r)))).toBe("MESA_CON_CUENTA_ABIERTA");
    const usada = await sentar({ ...pedido(r), usarLaCuentaAbierta: true });
    expect(usada.ok && usada.valor.cuentaId).toBe(cuentaId);
    const otra = await casos().crearReservaDeMesa(e.gerente, { ...alta(mesaId), hora: "13:00" });
    if (!otra.ok) throw new Error(JSON.stringify(otra.error));
    const doble = await sentar({ ...pedido(otra.valor.reserva), usarLaCuentaAbierta: true });
    expect(error(doble)).toBe("CUENTA_YA_TIENE_RESERVA");
  });

  it("sentar mientras otro toma el pedido en esa mesa: queda una sola cuenta y la reserva nunca a medias", async () => {
    for (let intento = 0; intento < 4; intento += 1) {
      const mesaId = await mesa();
      const r = await reservar(mesaId);
      const [sentada] = await Promise.all([
        sentar(pedido(r)),
        m.salon.tomarPedido(e.gerente, { cuentaId: nuevoId(), mesaId, comensales: 3 }),
      ]);
      expect(await abiertas(mesaId)).toBe(1);
      expect([null, "MESA_CON_CUENTA_ABIERTA"]).toContain(error(sentada));
      expect(await constancias(r.id, "RESERVA_DE_MESA_SENTADA")).toBe(sentada.ok ? 1 : 0);
    }
  });

  it("deshacer sin pedidos libera la mesa y vuelve a confirmada; repetirlo no escribe", async () => {
    const mesaId = await mesa();
    const r = await reservar(mesaId);
    const s = await sentar(pedido(r));
    if (!s.ok) throw new Error(JSON.stringify(s.error));
    const version = s.valor.reserva.version;
    const dos = await Promise.all([deshacer(r.id, version), deshacer(r.id, version)]);
    expect(dos.map((x) => (x.ok ? x.valor.yaEstaba : x.error)).sort()).toEqual([false, true]);
    expect(await abiertas(mesaId)).toBe(0);
    expect(await constancias(r.id, "RESERVA_DE_MESA_SENTADA_DESHECHA")).toBe(1);
    expect(error(await casos().crearReservaDeMesa(e.gerente, alta(mesaId)))).toBe(
      "RECURSO_OCUPADO",
    );
  });

  it("con pedidos no se deshace y no cambia nada", async () => {
    const mesaId = await mesa();
    const r = await reservar(mesaId);
    const s = await sentar(pedido(r));
    if (!s.ok) throw new Error(JSON.stringify(s.error));
    await plato(s.valor.cuentaId);
    expect(error(await deshacer(r.id, s.valor.reserva.version))).toBe("MESA_CON_PEDIDO");
    expect(await abiertas(mesaId)).toBe(1);
  });

  /** Cómo ve la agenda y las mesas libres una reserva sentada. */
  const visto = async (reservaId: string, mesaId: string) => {
    const consultas = crearConsultasDeReservas(dependencias());
    const agenda = await consultas.agendaDeMesas(e.gerente, {
      sucursalId: e.sucursal,
      fecha: manana(),
    });
    const libres = await consultas.mesasDeUnHorario(e.gerente, {
      sucursalId: e.sucursal,
      fecha: manana(),
      hora: "21:00",
    });
    if (!agenda.ok || !libres.ok) throw new Error("no se pudo leer");
    const r = agenda.valor.reservas.find((x) => x.id === reservaId);
    return {
      terminada: r?.terminada,
      mudadaA: r?.numeroDeMesaDeLaCuenta,
      ocupada: libres.valor.mesas.find((x) => x.mesaId === mesaId)?.ocupada,
    };
  };
  const sentada = async () => {
    const mesaId = await mesa();
    const r = await reservar(mesaId);
    const s = await sentar(pedido(r));
    if (!s.ok) throw new Error(JSON.stringify(s.error));
    return { mesaId, r, cuentaId: s.valor.cuentaId, version: s.valor.reserva.version };
  };

  it("cuenta mudada: no figura terminada, dice a qué mesa fue, la anterior queda libre y ya no se deshace", async () => {
    const a = await sentada();
    const destino = await mesa();
    valorDe(
      await m.salon.cambiarDeMesa(e.gerente, { cuentaId: a.cuentaId, mesaDestinoId: destino }),
    );
    expect(await visto(a.r.id, a.mesaId)).toEqual({
      terminada: false,
      mudadaA: numero,
      ocupada: false,
    });
    expect(error(await deshacer(a.r.id, a.version))).toBe("RESERVA_DE_MESA_NO_EDITABLE");
    expect(error(await casos().crearReservaDeMesa(e.gerente, alta(a.mesaId)))).toBeNull();
  });

  it("cuenta unida o dividida: la mesa de la reserva sigue ocupada y no figura terminada", async () => {
    const unida = await sentada();
    const otra = await sentada();
    await plato(unida.cuentaId);
    await plato(otra.cuentaId);
    valorDe(
      await m.salon.unirMesas(e.gerente, {
        sucursalDeTrabajo: e.sucursal,
        unionId: nuevoId(),
        cuentaDestinoId: otra.cuentaId,
        cuentaOrigenId: unida.cuentaId,
        clave: nuevaClave(),
      }),
    );
    expect(await visto(unida.r.id, unida.mesaId)).toEqual({
      terminada: false,
      mudadaA: null,
      ocupada: true,
    });
    const partida = await sentada();
    const uno = await plato(partida.cuentaId);
    const dos = await plato(partida.cuentaId);
    valorDe(
      await m.salon.enviarACocina(e.gerente, {
        envioId: nuevoId(),
        cuentaId: partida.cuentaId,
        claveIdempotencia: nuevaClave(),
      }),
    );
    valorDe(
      await m.salon.dividirCuenta(e.gerente, {
        divisionId: nuevoId(),
        cuentaId: partida.cuentaId,
        partes: 2,
        asignaciones: [
          { lineaId: uno, forma: "ENTERO", parte: 1 },
          { lineaId: dos, forma: "ENTERO", parte: 2 },
        ],
        sucursalDeTrabajo: e.sucursal,
      }),
    );
    expect(await visto(partida.r.id, partida.mesaId)).toEqual({
      terminada: false,
      mudadaA: null,
      ocupada: true,
    });
  });

  it("mientras la cuenta sigue abierta la mesa no se reserva; cerrada, se libera al reservar de nuevo", async () => {
    const mesaId = await mesa();
    const r = await reservar(mesaId);
    const s = await sentar(pedido(r));
    if (!s.ok) throw new Error(JSON.stringify(s.error));
    expect(error(await casos().crearReservaDeMesa(e.gerente, alta(mesaId)))).toBe(
      "RECURSO_OCUPADO",
    );
    valorDe(await m.salon.liberarMesa(e.gerente, { cuentaId: s.valor.cuentaId }));
    // La agenda la muestra terminada aunque el horario siga, y la mesa figura libre.
    const consultas = crearConsultasDeReservas(dependencias());
    const agenda = await consultas.agendaDeMesas(e.gerente, {
      sucursalId: e.sucursal,
      fecha: manana(),
    });
    expect(agenda.ok && agenda.valor.reservas.find((x) => x.id === r.id)?.terminada).toBe(true);
    const libres = await consultas.mesasDeUnHorario(e.gerente, {
      sucursalId: e.sucursal,
      fecha: manana(),
      hora: "21:00",
    });
    expect(libres.ok && libres.valor.mesas.find((x) => x.mesaId === mesaId)?.ocupada).toBe(false);
    const nuevas = await Promise.all([
      casos().crearReservaDeMesa(e.gerente, alta(mesaId)),
      casos().crearReservaDeMesa(e.gerente, alta(mesaId)),
    ]);
    expect(nuevas.map(error).filter((x) => x !== null)).toEqual(["RECURSO_OCUPADO"]);
    const liberadas = await m.contar(
      "select count(*) as n from ocupacion_de_franja where reserva_de_mesa_id = $1 and motivo_de_liberacion = 'MESA_CERRADA'",
      [r.id],
    );
    expect(liberadas).toBe(1);
  });
});
