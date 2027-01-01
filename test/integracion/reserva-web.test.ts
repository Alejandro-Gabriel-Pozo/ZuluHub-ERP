import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Respuesta } from "../../src/capacidades/experiencia/respuesta";
import {
  crearElArmado,
  crearLaCama,
  definirLosArmadosDeLaHabitacion,
} from "../../src/composicion/armados-web";
import { crearLaReserva } from "../../src/composicion/cargar-reserva-web";
import {
  cancelarLaHabitacion,
  marcarQueNoSePresento,
  registrarLaEntrada,
  verLaReserva,
  type ReservaParaLaPantalla,
} from "../../src/composicion/reserva-web";
import { registrarLaSalida } from "../../src/composicion/salida-de-la-reserva-web";
import {
  ajustarElPrecio,
  copiarElPrecio,
  darLaCortesia,
  ponerElPrecio,
  verElReparto,
  quitarElPrecio,
} from "../../src/composicion/reserva-precio-web";
import {
  crearElTipo,
  crearLaHabitacion,
  type DependenciasDeReservasWeb,
} from "../../src/composicion/reservas-web";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { cargarConImporteSuelto, type HabitacionSembrada } from "./reserva-cliente-web-apoyo";
import { productoDeBase } from "./catalogo-apoyo";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
  REGLAS_CON_RESERVAS_EN_DESARROLLO,
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { nombreUnico } from "./unicos";

/**
 * La pantalla «Reserva» de la web (`reserva-web.ts`, maqueta v1; DEC-RES-046) contra una base real y los roles reales: ver la reserva con sus habitaciones (sin dinero), que un id mal formado, inexistente, de
 * otra empresa o de otra sucursal sale como el genérico y sin datos, la entrada y la salida, cancelar con su motivo obligatorio, «no se presentó», que REPETIR cada acción no duplica ni cambia el resultado, que
 * DOS acciones a la vez sobre la misma estadía dejan un estado válido y una sola constancia por cambio, y los permisos (cada acción con el suyo; con el módulo en desarrollo no sale nada).
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";
const DOBLE = {
  maximoAdultos: "2",
  maximoMenores: "1",
  plazas: "2",
  plazasEnCamaCompartida: "2",
  maximoCamasExtra: "1",
  maximoCunas: "1",
};

describe.skipIf(base === null)("reserva de la web", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let d: DependenciasDeReservasWeb;
  let a: MundoDeReservas;
  let b: MundoDeReservas;
  let norte: string;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let consultas: ReturnType<typeof armarConsultasDeReservas>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 6);
    casos = armarCasosDeReservas(entorno);
    consultas = armarConsultasDeReservas(entorno);
    d = {
      casosDeUso: () => casos,
      consultas: () => consultas,
      respuesta: { registrar: () => undefined },
    };
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    a = await crearMundoDeReservas(entornoBase, dueno);
    b = await crearMundoDeReservas(entornoBase, dueno);
    norte = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [a.empresa],
      )
    ).rows[0]?.id as string;
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const dia = (desplazamiento: number): string => {
    const r = sumarDiasCiviles(hoyDeNegocio(), desplazamiento);
    if (!r.ok) throw new Error(r.error);
    return r.valor;
  };
  const codigo = (r: Respuesta<unknown>) => (r.ok ? null : r.error.codigo);
  const dato = <T>(r: Respuesta<T>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${r.error.codigo}`);
    return r.dato;
  };
  const sinDatos = (r: Respuesta<unknown>) => {
    expect(r.ok).toBe(false);
    expect(Object.keys(r)).toEqual(["ok", "error"]);
  };
  const contar = async (texto: string, parametros: unknown[]) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const auditadas = (entidadId: string, accion: string) =>
    contar("select count(*) as n from auditoria_empresa where entidad_id = $1 and accion = $2", [
      entidadId,
      accion,
    ]);
  const constancias = (entidadId: string) =>
    contar("select count(*) as n from auditoria_empresa where entidad_id = $1", [entidadId]);
  const estadoDe = async (estadiaId: string) =>
    (await dueno.query<{ estado: string }>("select estado from estadia where id = $1", [estadiaId]))
      .rows[0]?.estado;
  const vigentes = (estadiaId: string) =>
    contar(
      "select count(*) as n from ocupacion_de_agenda where estadia_id = $1 and liberada_en is null",
      [estadiaId],
    );

  /** Una habitación que admite un armado con UNA cama (se completa sola). */
  const nuevaHabitacion = async (
    mundo: MundoDeReservas,
    sucursal: string,
    armadoId: string,
  ): Promise<string> => {
    const tipoId = dato(
      await crearElTipo(d, mundo.ctx(), sucursal, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        ...DOBLE,
      }),
    ).tipoId;
    const habitacionId = dato(
      await crearLaHabitacion(d, mundo.ctx(), sucursal, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Hab"),
        tipoId,
        horaEntrada: "14:00",
        horaSalida: "10:00",
      }),
    ).habitacionId;
    dato(
      await definirLosArmadosDeLaHabitacion(d, mundo.ctx(), sucursal, {
        habitacionId,
        armadoIds: [armadoId],
      }),
    );
    return habitacionId;
  };
  const armadoDe = async (mundo: MundoDeReservas) => {
    const camaId = dato(
      await crearLaCama(d, mundo.ctx(), {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Cama"),
        descripcion: "2 camas individuales",
      }),
    ).camaId;
    const armadoId = dato(
      await crearElArmado(d, mundo.ctx(), {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Armado"),
        plazas: "2",
        camaIds: [camaId],
      }),
    ).armadoId;
    return { camaId, armadoId };
  };

  /** Una reserva con `cantidad` habitaciones nuevas que entra hoy (la entrada y el «no se presentó» rigen desde hoy) y sale en dos noches. */
  const reservar = async (
    cantidad: number,
    mundo: MundoDeReservas = a,
    sucursal: string = mundo.sucursal,
    entrada: string = dia(0),
  ) => {
    const { armadoId } = await armadoDe(mundo);
    const estadiaIds: string[] = [];
    const habitaciones: HabitacionSembrada[] = [];
    for (let i = 0; i < cantidad; i += 1) {
      const id = randomUUID();
      estadiaIds.push(id);
      habitaciones.push({
        id,
        habitacionId: await nuevaHabitacion(mundo, sucursal, armadoId),
        entrada,
        salida: entrada === dia(0) ? dia(2) : dia(32),
        armadoId,
        adultos: "2",
        menores: "1",
        importePactado: "150000",
      });
    }
    const creada = await cargarConImporteSuelto(d, mundo.ctx(), {
      claveDeCreacion: randomUUID(),
      titular: "Pérez, Ana",
      telefono: "+5492994123456",
      email: "ana.perez@correo.com",
      documentoTipo: "DNI",
      documentoNumero: "30123456",
      nota: "Llegan tarde",
      habitaciones,
    });
    return { reservaId: creada.reservaId, numero: creada.numero, estadiaIds, armadoId };
  };
  const ver = (
    reservaId: string,
    ctx: ContextoOperativo = a.ctx(),
    sucursal: string = a.sucursal,
    dependencias: DependenciasDeReservasWeb = d,
  ) => verLaReserva(dependencias, ctx, sucursal, reservaId);
  const entrada = (estadiaId: string, ctx = a.ctx(), sucursal = a.sucursal) =>
    registrarLaEntrada(d, ctx, sucursal, { estadiaId });
  // Como recepción: si la ventana avisa un saldo, se confirma con lo que se mostró.
  const salida = async (estadiaId: string, ctx = a.ctx(), sucursal = a.sucursal) => {
    const r = await registrarLaSalida(d, ctx, sucursal, { estadiaId });
    if (r.ok || r.error.codigo !== "RESERVAS_SALIDA_SALDO_CAMBIO") return r;
    const saldoVisto = r.error.parametros?.["saldo"];
    return registrarLaSalida(d, ctx, sucursal, { estadiaId, saldoVisto });
  };
  const noSePresento = (estadiaId: string, ctx = a.ctx(), sucursal = a.sucursal) =>
    marcarQueNoSePresento(d, ctx, sucursal, { estadiaId });
  const cancelar = (estadiaId: string, motivo: string, ctx = a.ctx(), sucursal = a.sucursal) =>
    cancelarLaHabitacion(d, ctx, sucursal, { estadiaId, motivo });

  it("LECTURA: la reserva con el huésped y una tarjeta por habitación (tipo, armado, noches, personas y precio); nada de más", async () => {
    const r = await reservar(2);
    const v: ReservaParaLaPantalla = dato(await ver(r.reservaId));
    expect(Object.keys(v).sort()).toEqual([
      "habitaciones",
      "hoy",
      "huesped",
      "id",
      "jornada",
      "numero",
    ]);
    expect(v.hoy).toBe(dia(0));
    expect(v.id).toBe(r.reservaId);
    expect(v.numero).toBe(r.numero);
    expect(v.huesped).toEqual({
      titular: "Pérez, Ana",
      documentoTipo: "DNI",
      documentoNumero: "30123456",
      telefono: "+5492994123456",
      email: "ana.perez@correo.com",
      nota: "Llegan tarde",
      yaSeAlojo: false,
    });
    expect(v.habitaciones.map((h) => h.id).sort()).toEqual([...r.estadiaIds].sort());
    const h = v.habitaciones[0];
    // DEC-RES-049: para modificar la habitación salen su versión, su habitación, su titular y contacto, su armado y cama y su cliente; nunca el importe ni la nota de la estadía.
    expect(Object.keys(h ?? {}).sort()).toEqual([
      "adultos",
      "armado",
      "armadoId",
      "avisarDocumento",
      "bloqueosAlEntrar",
      "cama",
      "camaId",
      "conCliente",
      "documentoNumero",
      "documentoTipo",
      "email",
      "entrada",
      "estado",
      "habitacion",
      "habitacionId",
      "horario",
      "id",
      "menores",
      "motivoDeCancelacion",
      "motivoSinConsumos",
      "noches",
      "parteId",
      "permiteConsumos",
      "porCobrar",
      "precio",
      "salida",
      "salidaSiSaleHoy",
      "senaPendiente",
      "senaResuelta",
      "telefono",
      "tipo",
      "titular",
      "version",
    ]);
    expect(h).toMatchObject({
      estado: "CONFIRMADA",
      entrada: dia(0),
      salida: dia(2),
      salidaSiSaleHoy: null,
      noches: 2,
      adultos: 2,
      menores: 1,
      motivoDeCancelacion: null,
      conCliente: false,
      version: 1,
      titular: "Pérez, Ana",
      telefono: "+5492994123456",
      email: "ana.perez@correo.com",
      documentoTipo: "DNI",
      documentoNumero: "30123456",
      armadoId: r.armadoId,
      parteId: null,
    });
    expect(h?.tipo).toMatch(/^Tipo/);
    expect(h?.armado).toMatch(/^Armado/);
    expect(h?.cama).toMatch(/^Cama/);
    expect(h?.habitacion).toMatch(/^Hab/);
    expect(Object.values(h ?? {})).not.toContain("150000");
    expect(Object.values(v.huesped)).not.toContain("150000");
    expect(JSON.stringify(Object.keys(h ?? {}))).not.toContain("importe");
    // DEC-RES-082: con un importe suelto no hay noches, solo el total, en texto decimal.
    expect(h?.precio).toEqual({ noches: [], opciones: null, total: "150000.00" });
  });

  it("«Registrar cobro» sale por habitación según lo que le falta al HUÉSPED, no según el saldo de la estadía", async () => {
    const r = await reservar(2);
    const [primera = "", segunda = ""] = r.estadiaIds;
    // Las dos con el mismo saldo; en la segunda, todo facturado a la cuenta de otro.
    const consultas = d.consultas();
    const dependencias: DependenciasDeReservasWeb = {
      ...d,
      consultas: () => ({
        ...consultas,
        cuentaDeLaEstadia: async (contexto, entrada) => {
          const leida = await consultas.cuentaDeLaEstadia(contexto, entrada);
          if (!leida.ok) return leida;
          const faltaCobrarDirecto = entrada.estadiaId === segunda ? "0.00" : "100.00";
          return { ok: true, valor: { ...leida.valor, saldo: "100.00", faltaCobrarDirecto } };
        },
      }),
    };
    const v = dato(await ver(r.reservaId, a.ctx(), a.sucursal, dependencias));
    const porCobrar = [primera, segunda].map(
      (id) => v.habitaciones.find((h) => h.id === id)?.porCobrar,
    );
    expect(porCobrar).toEqual([true, false]);
  });

  it("HORARIO: antes de la hora de entrada avisa y deja entrar; pasada la hora de salida, avisa y deja salir", async () => {
    // Entra mañana: los relojes fijados quedan siempre después de cargada la reserva.
    const r = await reservar(1, a, a.sucursal, dia(1));
    const [estadiaId = ""] = r.estadiaIds;
    // La habitación sembrada entra a las 14:00 y sale a las 10:00; la reserva, de mañana a `dia(32)`.
    const a_las = (fecha: string, hora: string): ContextoOperativo => ({
      ...a.ctx(),
      ahora: new Date(`${fecha}T${hora}:00-03:00`),
    });
    const horario = async (ctx: ContextoOperativo) =>
      dato(await ver(r.reservaId, ctx)).habitaciones[0]?.horario;
    expect(await horario(a_las(dia(1), "13:59"))).toEqual({
      tipo: "ENTRADA_ANTICIPADA",
      hora: "14:00",
      dia: null,
    });
    expect(await horario(a_las(dia(1), "14:00"))).toBeNull();
    expect(await horario(a_las(dia(1), "15:00"))).toBeNull();
    // Hoy todavía no es su fecha: el rechazo dice por dónde se cambia.
    expect(codigo(await entrada(estadiaId))).toBe("RESERVAS_ENTRADA_ANTES_DE_FECHA");
    dato(await entrada(estadiaId, a_las(dia(1), "09:00")));
    expect((await horario(a_las(dia(1), "20:00")))?.tipo).toBe("ENTRO_ANTES");
    expect(await horario(a_las(dia(2), "09:00"))).toBeNull();
    expect(await horario(a_las(dia(32), "10:30"))).toEqual({
      tipo: "SALIDA_TARDE",
      hora: "10:00",
      dia: null,
    });
    expect((await horario(a_las(dia(33), "08:00")))?.dia).toBe(dia(32));
    dato(await salida(estadiaId, a_las(dia(32), "10:30")));
    expect(await horario(a_las(dia(32), "10:31"))).toBeNull();
  });

  it("PRECIO: una habitación cancelada no lo muestra; si la lectura del precio falla, la ficha se ve igual y sin precio", async () => {
    const r = await reservar(2);
    const [primera = "", segunda = ""] = r.estadiaIds;
    dato(await cancelar(primera, "No viaja"));
    const v = dato(await ver(r.reservaId));
    const precioDe = (id: string) => v.habitaciones.find((h) => h.id === id)?.precio;
    expect(precioDe(primera)).toBeNull();
    expect(precioDe(segunda)).toEqual({ noches: [], opciones: null, total: "150000.00" });
    const sinPrecio: DependenciasDeReservasWeb = {
      ...d,
      consultas: () => ({
        ...d.consultas(),
        precioDeLaEstadia: () => Promise.resolve({ ok: false as const, error: "SIN_PERMISO" }),
      }),
    };
    const otra = dato(await ver(r.reservaId, a.ctx(), a.sucursal, sinPrecio));
    expect(otra.habitaciones.map((h) => h.precio)).toEqual([null, null]);
  });

  it("PRECIO: «Editar», «Quitar» y «Copiar» una noche; repetir no duplica, la otra pestaña recibe el aviso de versión vieja y otra sucursal no toca nada", async () => {
    const { armadoId } = await armadoDe(a);
    const estadiaId = randomUUID();
    dato(
      await crearLaReserva(d, a.ctx(), a.sucursal, {
        claveDeCreacion: randomUUID(),
        titular: "Pérez, Ana",
        habitaciones: [
          {
            id: estadiaId,
            habitacionId: await nuevaHabitacion(a, a.sucursal, armadoId),
            entrada: dia(0),
            salida: dia(2),
            armadoId,
            adultos: "2",
            menores: "0",
          },
        ],
      }),
    );
    const producto = await productoDeBase(dueno, a.empresa, { nombre: nombreUnico("Alojamiento") });
    const pactado = await casos.pactarPrecio(a.ctx(), {
      id: randomUUID(),
      estadiaId,
      productoId: producto,
      total: "200",
    });
    expect(pactado.ok).toBe(true);
    const reservaId = (
      await dueno.query<{ r: string }>("select reserva_id as r from estadia where id = $1", [
        estadiaId,
      ])
    ).rows[0]?.r as string;
    const noches = async () => dato(await ver(reservaId)).habitaciones[0]?.precio?.noches ?? [];
    const primera = (await noches())[0];
    const concepto = primera?.conceptos[0]?.id as string;
    const ajuste = {
      estadiaId,
      id: randomUUID(),
      cambios: [{ renglonId: concepto, importe: "150" }],
      motivo: "Temporada",
    };
    const ajustar = (sucursal = a.sucursal) => ajustarElPrecio(d, a.ctx(), sucursal, ajuste);
    expect((await ajustar(norte)).ok).toBe(false);
    dato(await ajustar());
    dato(await ajustar());
    expect((await noches()).map((n) => n.total)).toEqual(["150.00", "100.00"]);
    // Otra pestaña con el concepto viejo: no pisa.
    const viejo = await ajustarElPrecio(d, a.ctx(), a.sucursal, { ...ajuste, id: randomUUID() });
    expect(viejo).toMatchObject({ ok: false, error: { codigo: "FISCAL_VERSION_DESACTUALIZADA" } });
    const segunda = (await noches())[1];
    dato(
      await quitarElPrecio(d, a.ctx(), a.sucursal, {
        estadiaId,
        id: randomUUID(),
        renglonIds: segunda?.conceptos.map((c) => c.id) ?? [],
        motivo: "Error de carga",
      }),
    );
    expect((await noches()).map((n) => n.total)).toEqual(["150.00", null]);
    const copia = { estadiaId, id: randomUUID(), noche: dia(0) };
    dato(await copiarElPrecio(d, a.ctx(), a.sucursal, copia));
    dato(await copiarElPrecio(d, a.ctx(), a.sucursal, copia));
    expect((await noches()).map((n) => n.total)).toEqual(["150.00", "150.00"]);
    expect(
      (
        await dueno.query<{ n: string }>(
          "select count(*) as n from pacto_de_precio where estadia_id = $1",
          [estadiaId],
        )
      ).rows[0]?.n,
    ).toBe("4");
  });

  it("CORTESÍA: regala UNA de tres noches sin precio y una con dos conceptos; queda una constancia por noche en «Cortesías»; repetir, dos a la vez y sin permiso no suman", async () => {
    const { armadoId } = await armadoDe(a);
    const estadiaId = randomUUID();
    dato(
      await crearLaReserva(d, a.ctx(), a.sucursal, {
        claveDeCreacion: randomUUID(),
        titular: "Luna, Sol",
        habitaciones: [
          {
            id: estadiaId,
            habitacionId: await nuevaHabitacion(a, a.sucursal, armadoId),
            entrada: dia(0),
            salida: dia(3),
            armadoId,
            adultos: "2",
            menores: "0",
          },
        ],
      }),
    );
    const reservaId = (
      await dueno.query<{ r: string }>("select reserva_id as r from estadia where id = $1", [
        estadiaId,
      ])
    ).rows[0]?.r as string;
    const noches = async () => dato(await ver(reservaId)).habitaciones[0]?.precio?.noches ?? [];
    const totales = async () => (await noches()).map((n) => n.total);
    const pedido = (noche: string, renglonIds: string[] = []) => ({
      estadiaId,
      id: randomUUID(),
      noche,
      renglonIds,
      motivo: "Aniversario",
    });
    const regalar = (p: ReturnType<typeof pedido>, ctx = a.ctx(), sucursal = a.sucursal) =>
      darLaCortesia(d, ctx, sucursal, p);
    // Sin ninguna noche pactada ni tarifa no hay de dónde tomar el concepto.
    expect((await regalar(pedido(dia(1)))).ok).toBe(false);
    const producto = await productoDeBase(dueno, a.empresa, { nombre: nombreUnico("Alojamiento") });
    expect(
      (
        await casos.pactarPrecio(a.ctx(), {
          id: randomUUID(),
          estadiaId,
          productoId: producto,
          total: "300",
        })
      ).ok,
    ).toBe(true);
    // Se quitan las noches 1 y 2: quedan sin precio.
    const ids = (await noches()).slice(1).flatMap((n) => n.conceptos.map((c) => c.id));
    dato(
      await quitarElPrecio(d, a.ctx(), a.sucursal, {
        estadiaId,
        id: randomUUID(),
        renglonIds: ids,
        motivo: "Prueba",
      }),
    );
    const operador = await sumarPersonaDeReservas(dueno, a, "OPERADOR");
    expect((await regalar(pedido(dia(1)), operador())).ok).toBe(false);
    expect((await regalar(pedido(dia(1)), a.ctx(), norte)).ok).toBe(false);
    expect((await regalar({ ...pedido(dia(1)), motivo: " " })).ok).toBe(false);
    // Una noche que no es de la estadía: nada.
    expect((await regalar(pedido(dia(9)))).ok).toBe(false);
    expect(await totales()).toEqual(["100.00", null, null]);
    expect(
      (
        await dueno.query<{ n: string }>(
          "select count(*) as n from renglon_pactado where estadia_id = $1 and motivo_de_cortesia is not null",
          [estadiaId],
        )
      ).rows[0]?.n,
    ).toBe("0");

    const gratis = pedido(dia(1));
    dato(await regalar(gratis));
    dato(await regalar(gratis));
    // Las otras noches sin precio no cambian.
    expect(await totales()).toEqual(["100.00", "0.00", null]);
    // Lo decide la base: una noche que cobra o sin precio se puede regalar; una en cero, no.
    expect((await noches()).map((n) => n.regalable)).toEqual([true, false, true]);
    const dos = await Promise.all([regalar(pedido(dia(2))), regalar(pedido(dia(2)))]);
    expect(dos.map((r) => r.ok).sort()).toEqual([false, true]);
    // La noche con precio, regalada: sus conceptos pasan a cero.
    const primera = (await noches())[0]?.conceptos.map((c) => c.id) ?? [];
    dato(await regalar(pedido(dia(0), primera)));
    expect(await totales()).toEqual(["0.00", "0.00", "0.00"]);
    // Ya en cero no se vuelve a ofrecer.
    expect((await noches()).map((n) => n.regalable)).toEqual([false, false, false]);
    const reporte = await consultas.cortesiasPorUsuarioYDia(a.ctx(), {
      sucursalId: a.sucursal,
      desde: dia(-1),
      hasta: dia(0),
    });
    expect(reporte.ok ? reporte.valor.map((f) => f.noches) : reporte.error).toEqual([3]);
    expect(
      (
        await dueno.query<{ n: string }>(
          "select count(*) as n from renglon_pactado where estadia_id = $1 and motivo_de_cortesia = 'Aniversario' and estado = 'VIGENTE'",
          [estadiaId],
        )
      ).rows[0]?.n,
    ).toBe("3");
  });

  it("NOMBRES (DEC-RES-081): sin `productos.ver` la ficha nombra lo cobrado en ESA estadía (alojamiento y cochera) y nada más del catálogo; otra estadía, sucursal o empresa no suman", async () => {
    const r = await reservar(2);
    const [estadiaId, otra] = r.estadiaIds as [string, string];
    const alta = async (nombre: string) => ({
      nombre,
      id: await productoDeBase(dueno, a.empresa, { nombre }),
    });
    const alojamiento = await alta(nombreUnico("Alojamiento"));
    const cochera = await alta(nombreUnico("Cochera"));
    const ajeno = await alta(nombreUnico("Lavandería"));
    await alta(nombreUnico("Frigobar"));
    const pactar = async (estadia: string, productoId: string) =>
      expect(
        (
          await casos.pactarPrecio(a.ctx(), {
            id: randomUUID(),
            estadiaId: estadia,
            productoId,
            total: "200",
          })
        ).ok,
      ).toBe(true);
    await pactar(estadiaId, alojamiento.id);
    // La segunda noche queda libre y se cobra como cochera.
    const vigente = await consultas.precioDeLaEstadia(a.ctx(), { estadiaId });
    const segunda = vigente.ok ? vigente.valor.renglones.filter((x) => x.noche === dia(1)) : [];
    dato(
      await quitarElPrecio(d, a.ctx(), a.sucursal, {
        estadiaId,
        id: randomUUID(),
        renglonIds: segunda.map((x) => x.id),
        motivo: "Prueba",
      }),
    );
    await pactar(estadiaId, cochera.id);
    await pactar(otra, ajeno.id);

    const soloVer = await personaConRolPropio(dueno, {
      empresa: a.empresa,
      sucursal: a.sucursal,
      acciones: ["estadias.ver"],
      ahora: ahoraDeLaCorrida(),
    });
    const precio = await consultas.precioDeLaEstadia(soloVer, { estadiaId });
    expect(precio.ok ? precio.valor.productos.map((p) => p.nombre).sort() : precio.error).toEqual(
      [alojamiento.nombre, cochera.nombre].sort(),
    );
    const ficha = dato(await ver(r.reservaId, soloVer));
    const nombres = (id: string) =>
      ficha.habitaciones
        .find((h) => h.id === id)
        ?.precio?.noches.flatMap((n) => n.conceptos.map((c) => c.producto));
    expect(nombres(estadiaId)).toEqual([alojamiento.nombre, cochera.nombre]);
    expect(nombres(otra)).toEqual([ajeno.nombre, ajeno.nombre]);
    sinDatos(await ver(r.reservaId, soloVer, norte));
    sinDatos(await ver(r.reservaId, b.ctx(), b.sucursal));
    expect((await consultas.precioDeLaEstadia(b.ctx(), { estadiaId })).ok).toBe(false);
  });

  it("PONER PRECIO: la ficha ofrece las noches sin precio; a mano entra una sola vez, otra pestaña recibe que los datos cambiaron, y otra sucursal o empresa no escribe", async () => {
    const { armadoId } = await armadoDe(a);
    const estadiaId = randomUUID();
    dato(
      await crearLaReserva(d, a.ctx(), a.sucursal, {
        claveDeCreacion: randomUUID(),
        titular: "Río, Mar",
        habitaciones: [
          {
            id: estadiaId,
            habitacionId: await nuevaHabitacion(a, a.sucursal, armadoId),
            entrada: dia(0),
            salida: dia(2),
            armadoId,
            adultos: "2",
            menores: "0",
          },
        ],
      }),
    );
    const reservaId = (
      await dueno.query<{ r: string }>("select reserva_id as r from estadia where id = $1", [
        estadiaId,
      ])
    ).rows[0]?.r as string;
    const precio = async () => dato(await ver(reservaId)).habitaciones[0]?.precio;
    // Sin precio previo ni tarifa no hay de dónde tomar el concepto: no se ofrece ninguna forma.
    expect((await precio())?.opciones).toEqual({
      faltaParaLasTarifas: null,
      tarifas: [],
      hayConcepto: false,
    });
    const producto = await productoDeBase(dueno, a.empresa, { nombre: nombreUnico("Alojamiento") });
    const pactado = await casos.pactarPrecio(a.ctx(), {
      id: randomUUID(),
      estadiaId,
      productoId: producto,
      total: "200",
    });
    expect(pactado.ok).toBe(true);
    expect((await precio())?.opciones).toBeNull();
    const segunda = (await precio())?.noches[1]?.conceptos.map((c) => c.id) ?? [];
    dato(
      await quitarElPrecio(d, a.ctx(), a.sucursal, {
        estadiaId,
        id: randomUUID(),
        renglonIds: segunda,
        motivo: "Prueba",
      }),
    );
    expect((await precio())?.opciones).toEqual({
      faltaParaLasTarifas: null,
      tarifas: [],
      hayConcepto: true,
    });
    const reparto = async (total: string, ctx = a.ctx(), sucursal = a.sucursal) =>
      verElReparto(d, ctx, sucursal, { estadiaId, total });
    // Antes de guardar, el servidor dice cómo queda; en $ 0 manda a la cortesía y desde otra sucursal o empresa no muestra nada.
    expect(dato(await reparto("150"))).toMatchObject({ tipo: "REPARTO", total: "150.00" });
    expect(dato(await reparto("0"))).toEqual({ tipo: "CERO" });
    expect((await reparto("150", a.ctx(), norte)).ok).toBe(false);
    expect((await reparto("150", b.ctx(), b.sucursal)).ok).toBe(false);
    const visto = async (total: string) => {
      const r = dato(await reparto(total));
      if (r.tipo !== "REPARTO") throw new Error(r.tipo);
      return r.noches;
    };
    const pedido = { estadiaId, id: randomUUID(), total: "150", visto: await visto("150") };
    // Un reparto que no es el que quedaría (otro total) no se guarda.
    expect(await ponerElPrecio(d, a.ctx(), a.sucursal, { ...pedido, total: "151" })).toMatchObject({
      ok: false,
      error: { codigo: "FISCAL_VERSION_DESACTUALIZADA" },
    });
    const poner = (p: unknown = pedido, ctx = a.ctx(), sucursal = a.sucursal) =>
      ponerElPrecio(d, ctx, sucursal, p);
    expect((await poner(pedido, a.ctx(), norte)).ok).toBe(false);
    expect((await poner(pedido, b.ctx(), b.sucursal)).ok).toBe(false);
    expect((await poner({ ...pedido, productoId: producto })).ok).toBe(false);
    expect((await poner({ ...pedido, total: "0" })).ok).toBe(false);
    dato(await poner());
    dato(await poner());
    expect((await precio())?.noches.map((n) => n.total)).toEqual(["100.00", "150.00"]);
    expect(await poner({ ...pedido, id: randomUUID() })).toMatchObject({
      ok: false,
      error: { codigo: "FISCAL_VERSION_DESACTUALIZADA" },
    });
    // Se quitan TODAS las noches y la sucursal no tiene ninguna tarifa: el concepto sale de lo anulado y se puede volver a poner precio.
    const todos = (await precio())?.noches.flatMap((n) => n.conceptos.map((c) => c.id)) ?? [];
    dato(
      await quitarElPrecio(d, a.ctx(), a.sucursal, {
        estadiaId,
        id: randomUUID(),
        renglonIds: todos,
        motivo: "Se rearma",
      }),
    );
    expect((await precio())?.opciones).toEqual({
      faltaParaLasTarifas: null,
      tarifas: [],
      hayConcepto: true,
    });
    dato(await poner({ estadiaId, id: randomUUID(), total: "90", visto: await visto("90") }));
    expect((await precio())?.noches.map((n) => n.total)).toEqual(["45.00", "45.00"]);
  });

  it("AISLAMIENTO: un id mal formado, inexistente, de otra empresa o de otra sucursal es el genérico, sin datos", async () => {
    const r = await reservar(1);
    const deNorte = await reservar(1, a, norte);
    const ajena = await reservar(1, b);
    for (const id of ["", "no-es-un-id", "../../x", randomUUID()]) {
      const v = await ver(id);
      sinDatos(v);
      expect(codigo(v), id).toBe(GENERICO);
    }
    // La de otra empresa, mirada desde la empresa «a» y desde la «b» con la sucursal de «a».
    sinDatos(await ver(ajena.reservaId));
    expect(codigo(await ver(ajena.reservaId))).toBe(GENERICO);
    sinDatos(await ver(r.reservaId, b.ctx(), b.sucursal));
    // La de otra sucursal de la misma empresa: no es de la sucursal de trabajo.
    const otra = await ver(deNorte.reservaId);
    sinDatos(otra);
    expect(codigo(otra)).toBe(GENERICO);
    expect(dato(await ver(deNorte.reservaId, a.ctx(), norte)).id).toBe(deNorte.reservaId);
    // Sin sucursal de trabajo no se asume «todas».
    const sin = await ver(r.reservaId, a.ctx(), "");
    sinDatos(sin);
    expect(codigo(sin)).toBe(GENERICO);
  });

  it("ACCIONES: lo que no es de la sucursal o de la empresa es el genérico y no cambia nada", async () => {
    const deNorte = await reservar(1, a, norte);
    const ajena = await reservar(1, b);
    const [en, ajenaEn] = [deNorte.estadiaIds[0] as string, ajena.estadiaIds[0] as string];
    for (const r of [
      await entrada(en),
      await entrada(ajenaEn),
      await noSePresento(en),
      await cancelar(en, "No viaja"),
      await cancelar(ajenaEn, "No viaja"),
      await salida(ajenaEn),
      await entrada(en, a.ctx(), ""),
      await entrada("no-es-un-id"),
    ]) {
      expect(r.ok).toBe(false);
      expect(codigo(r)).toBe(GENERICO);
    }
    expect(await estadoDe(en)).toBe("CONFIRMADA");
    expect(await estadoDe(ajenaEn)).toBe("CONFIRMADA");
    expect(await constancias(en)).toBe(1);
    expect(await constancias(ajenaEn)).toBe(1);
    // En su sucursal sí.
    expect(dato(await entrada(en, a.ctx(), norte)).yaEstaba).toBe(false);
  });

  it("ENTRADA y SALIDA: confirmada → en la casa → finalizada, y repetir cada una devuelve lo ya hecho sin escribir ni auditar de nuevo", async () => {
    const r = await reservar(2);
    const [uno, otro] = r.estadiaIds as [string, string];
    expect(dato(await entrada(uno))).toEqual({ estadiaId: uno, yaEstaba: false });
    expect(await estadoDe(uno)).toBe("EN_CASA");
    expect(dato(await entrada(uno))).toEqual({ estadiaId: uno, yaEstaba: true });
    expect(await auditadas(uno, "ESTADIA_ENTRADA_REGISTRADA")).toBe(1);
    // La otra habitación no cambió: cada una tiene su propio estado.
    expect(await estadoDe(otro)).toBe("CONFIRMADA");
    const mitad = dato(await ver(r.reservaId)).habitaciones;
    expect(mitad.find((h) => h.id === uno)?.estado).toBe("EN_CASA");
    expect(mitad.find((h) => h.id === otro)?.estado).toBe("CONFIRMADA");
    // Si se registrara la salida hoy quedaría la primera noche: con esa fecha la ficha avisa solo lo que queda.
    expect(mitad.find((h) => h.id === uno)?.salidaSiSaleHoy).toBe(dia(1));
    expect(mitad.find((h) => h.id === otro)?.salidaSiSaleHoy).toBeNull();

    expect(dato(await salida(uno))).toEqual({ estadiaId: uno, yaEstaba: false });
    expect(await estadoDe(uno)).toBe("FINALIZADA");
    expect(dato(await salida(uno))).toEqual({ estadiaId: uno, yaEstaba: true });
    expect(await auditadas(uno, "ESTADIA_SALIDA_REGISTRADA")).toBe(1);
    // Salir antes de lo previsto libera las noches que sobran: no queda ocupación vigente de más.
    expect(await vigentes(uno)).toBe(1);
    // Desde un estado que no corresponde, el genérico y nada cambia.
    expect(codigo(await entrada(uno))).toBe(GENERICO);
    expect(codigo(await cancelar(uno, "Ya salió"))).toBe(GENERICO);
    expect(codigo(await salida(otro))).toBe(GENERICO);
    expect(await estadoDe(uno)).toBe("FINALIZADA");
    expect(await estadoDe(otro)).toBe("CONFIRMADA");
    expect(await constancias(uno)).toBe(3);
  });

  it("DOCUMENTO FALTANTE: con el huésped en la casa y noches sin pasar, la ficha avisa; no frena la salida (DEC-RES-118)", async () => {
    const r = await reservar(1);
    const [estadiaId] = r.estadiaIds as [string];
    const parteId = randomUUID();
    await dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, es_atajo, creado_por)
       values ($1, $2, gen_random_uuid(), 'HUMANA', 'Sin documento', true, $3)`,
      [parteId, a.empresa, a.persona],
    );
    await dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
      [a.empresa, parteId],
    );
    expect((await casos.vincularEstadiaConCliente(a.ctx(), { estadiaId, parteId })).ok).toBe(true);
    const producto = await productoDeBase(dueno, a.empresa, { nombre: nombreUnico("Alojamiento") });
    const pactado = await casos.pactarPrecio(a.ctx(), {
      id: randomUUID(),
      estadiaId,
      productoId: producto,
      total: "200",
    });
    expect(pactado.ok).toBe(true);
    const aviso = async () => dato(await ver(r.reservaId)).habitaciones[0]?.avisarDocumento;
    // Antes de la entrada no hay salida de la que avisar.
    expect(await aviso()).toBe(false);
    dato(await entrada(estadiaId));
    expect(await aviso()).toBe(true);
    dato(await salida(estadiaId));
    expect(await estadoDe(estadiaId)).toBe("FINALIZADA");
  });

  it("CANCELAR: exige el motivo; cancela UNA habitación y libera sus noches; el motivo queda y repetir (aun con otro motivo) no cambia nada", async () => {
    const r = await reservar(2);
    const [uno, otro] = r.estadiaIds as [string, string];
    for (const vacio of ["", "   ", "123"]) {
      const rechazo = await cancelar(uno, vacio);
      expect(rechazo.ok, vacio).toBe(false);
      expect(codigo(rechazo)).toBe(GENERICO);
    }
    expect(codigo(await cancelar(uno, "x".repeat(201)))).toBe(GENERICO);
    expect(await estadoDe(uno)).toBe("CONFIRMADA");
    expect(await vigentes(uno)).toBe(1);

    expect(dato(await cancelar(uno, "El huésped avisó que no viaja"))).toEqual({
      estadiaId: uno,
      yaEstaba: false,
    });
    expect(await estadoDe(uno)).toBe("CANCELADA");
    expect(await vigentes(uno)).toBe(0);
    expect(await estadoDe(otro)).toBe("CONFIRMADA");
    expect(await vigentes(otro)).toBe(1);
    expect(dato(await cancelar(uno, "Otro motivo distinto")).yaEstaba).toBe(true);
    expect(await auditadas(uno, "ESTADIA_CANCELADA")).toBe(1);
    const h = dato(await ver(r.reservaId)).habitaciones.find((x) => x.id === uno);
    expect(h).toMatchObject({
      estado: "CANCELADA",
      motivoDeCancelacion: "El huésped avisó que no viaja",
    });
    // Una cancelada no se registra como entrada ni como no presentada.
    expect(codigo(await entrada(uno))).toBe(GENERICO);
    expect(codigo(await noSePresento(uno))).toBe(GENERICO);
    // Tampoco se cancela una que ya está en la casa.
    expect(dato(await entrada(otro)).yaEstaba).toBe(false);
    expect(codigo(await cancelar(otro, "Se quedó"))).toBe(GENERICO);
    expect(await estadoDe(otro)).toBe("EN_CASA");
  });

  it("NO SE PRESENTÓ: desde el día de la entrada libera las noches; antes no; repetir no duplica", async () => {
    const r = await reservar(1);
    const [uno] = r.estadiaIds as [string];
    expect(dato(await noSePresento(uno))).toEqual({ estadiaId: uno, yaEstaba: false });
    expect(await estadoDe(uno)).toBe("NO_SHOW");
    expect(await vigentes(uno)).toBe(0);
    expect(dato(await noSePresento(uno)).yaEstaba).toBe(true);
    expect(await auditadas(uno, "ESTADIA_NO_SHOW")).toBe(1);
    expect(
      dato(await ver(r.reservaId)).habitaciones.find((x) => x.id === uno)?.motivoDeCancelacion,
    ).toBeNull();
    // Una que entra más adelante todavía no se puede marcar (ni registrar la entrada).
    const futura = await reservar(1, a, a.sucursal, dia(30));
    const [f] = futura.estadiaIds as [string];
    expect(codigo(await noSePresento(f))).toBe(GENERICO);
    expect(codigo(await entrada(f))).toBe("RESERVAS_ENTRADA_ANTES_DE_FECHA");
    expect(await estadoDe(f)).toBe("CONFIRMADA");
  });

  it("CONCURRENCIA: la misma acción dos veces a la vez es un cambio y una constancia; cancelar y registrar la entrada a la vez dejan un estado válido y una sola constancia de cambio", async () => {
    const r = await reservar(3);
    const [uno, dos, tres] = r.estadiaIds as [string, string, string];
    const dobles = await Promise.all([entrada(uno), entrada(uno)]);
    expect(dobles.every((x) => x.ok)).toBe(true);
    expect(dobles.map((x) => (x.ok ? x.dato.yaEstaba : null)).sort()).toEqual([false, true]);
    expect(await estadoDe(uno)).toBe("EN_CASA");
    expect(await auditadas(uno, "ESTADIA_ENTRADA_REGISTRADA")).toBe(1);

    const cancelaciones = await Promise.all([
      cancelar(dos, "Primera cancelación"),
      cancelar(dos, "Segunda cancelación"),
    ]);
    expect(cancelaciones.every((x) => x.ok)).toBe(true);
    expect(cancelaciones.map((x) => (x.ok ? x.dato.yaEstaba : null)).sort()).toEqual([false, true]);
    expect(await auditadas(dos, "ESTADIA_CANCELADA")).toBe(1);
    expect(await vigentes(dos)).toBe(0);

    const cruzadas = await Promise.all([cancelar(tres, "Se cancela"), entrada(tres)]);
    const estado = await estadoDe(tres);
    expect(["CANCELADA", "EN_CASA"]).toContain(estado);
    // Una gana y la otra ve lo hecho y se rechaza: nunca las dos.
    expect(cruzadas.filter((x) => x.ok)).toHaveLength(1);
    expect(cruzadas.filter((x) => !x.ok)).toHaveLength(1);
    expect(
      (await auditadas(tres, "ESTADIA_CANCELADA")) +
        (await auditadas(tres, "ESTADIA_ENTRADA_REGISTRADA")),
    ).toBe(1);
    expect(await vigentes(tres)).toBe(estado === "CANCELADA" ? 0 : 1);
    expect(await constancias(tres)).toBe(2);
  });

  it("PERMISOS: cada acción exige la suya; sin «ver estadías» no sale ningún dato; el operador de la sucursal puede", async () => {
    const r = await reservar(1);
    const [uno] = r.estadiaIds as [string];
    const conAcciones = (acciones: string[]) =>
      personaConRolPropio(dueno, {
        empresa: a.empresa,
        sucursal: a.sucursal,
        acciones,
        ahora: ahoraDeLaCorrida(),
      });
    const soloVer = await conAcciones(["estadias.ver"]);
    expect(dato(await ver(r.reservaId, soloVer)).id).toBe(r.reservaId);
    for (const intento of [
      await entrada(uno, soloVer),
      await salida(uno, soloVer),
      await noSePresento(uno, soloVer),
      await cancelar(uno, "No viaja", soloVer),
    ]) {
      expect(intento.ok).toBe(false);
    }
    expect(await estadoDe(uno)).toBe("CONFIRMADA");
    expect(await constancias(uno)).toBe(1);
    // Sin «ver estadías» ni siquiera la lectura.
    const sinVer = await conAcciones(["estadias.registrar_entrada"]);
    sinDatos(await ver(r.reservaId, sinVer));
    // Cada acción con SU permiso (y la estadía, visible con «ver»).
    const cancela = await conAcciones(["estadias.ver", "estadias.cancelar"]);
    expect((await entrada(uno, cancela)).ok).toBe(false);
    expect(dato(await cancelar(uno, "No viaja", cancela)).yaEstaba).toBe(false);
    const operador = await sumarPersonaDeReservas(dueno, a, "OPERADOR");
    const otra = await reservar(1);
    const [dos] = otra.estadiaIds as [string];
    expect(dato(await entrada(dos, operador())).yaEstaba).toBe(false);
    expect(dato(await salida(dos, operador())).yaEstaba).toBe(false);
  });

  it("PERMISOS: con el módulo en desarrollo no sale ningún dato y no cambia nada", async () => {
    const r = await reservar(1);
    const [uno] = r.estadiaIds as [string];
    const consultas = armarConsultasDeReservas(entorno, REGLAS_CON_RESERVAS_EN_DESARROLLO);
    const casos = armarCasosDeReservas(entorno, REGLAS_CON_RESERVAS_EN_DESARROLLO);
    const cerrado: DependenciasDeReservasWeb = {
      casosDeUso: () => casos,
      consultas: () => consultas,
      respuesta: d.respuesta,
    };
    sinDatos(await ver(r.reservaId, a.ctx(), a.sucursal, cerrado));
    const intento = await registrarLaEntrada(cerrado, a.ctx(), a.sucursal, { estadiaId: uno });
    expect(intento.ok).toBe(false);
    expect(await estadoDe(uno)).toBe("CONFIRMADA");
    expect(await constancias(uno)).toBe(1);
  });
});
