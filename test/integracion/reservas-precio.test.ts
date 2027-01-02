import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import { accionDelPrecio } from "../../src/modulos/reservas/casos-de-uso/precio-en-tx";
import type { Capacidad } from "../../src/modulos/reservas/publico";
import {
  crearCasosDeUsoDeTarifas,
  crearConsultasDeTarifas,
} from "../../src/modulos/tarifas/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { productoDeBase } from "./catalogo-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
  type TxDeReservasDePrueba,
  salirIgual,
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { nombreUnico } from "./unicos";

/**
 * El precio PACTADO por noche (tramo T3 de Reservas) con una base real y los roles reales: el precio por tarifa lo calcula el servidor, el precio a mano es de gerencia o administración,
 * el reparto del resto en la última noche, alta y precio en una sola transacción, la repetición por clave, la concurrencia de dos actores sobre la misma habitación y la misma estadía, los
 * cambios de la estadía que anulan noches, la auditoría en la misma transacción y el aislamiento.
 * Previene: dos huéspedes en la misma habitación la misma noche con precio cargado, un doble clic que pacta dos veces, un importe elegido por el navegador, una noche gratis sin motivo y
 * precios vivos de noches que ya no existen.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const REGLAS: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    reservas: { ...CATALOGO_DE_MODULOS.reservas, estado: "disponible" },
  },
  permisos: PERMISOS_DE_EMPRESA,
};
const DOBLE: Capacidad = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 0,
  maximoCamasExtra: 1,
  maximoCunas: 1,
};
const id = (): string => randomUUID();
const dia = (desplazamiento: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), desplazamiento);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};
const valor = <T, E>(r: Resultado<T, E>): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
  return r.valor;
};
const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);

describe.skipIf(base === null)("reservas: precio pactado", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let consultas: ReturnType<typeof armarConsultasDeReservas>;
  let tarifas: ReturnType<typeof crearCasosDeUsoDeTarifas>;
  let consultasDeTarifas: ReturnType<typeof crearConsultasDeTarifas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let alojamiento: string;
  let insumo: string;
  const fallos = { auditoria: false };

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8, (tx): TxDeReservasDePrueba => ({
      ...tx,
      auditoria: {
        registrar: (e) => {
          if (fallos.auditoria && e.entidad === "pacto_de_precio") {
            return Promise.reject(new Error("falla de la auditoría"));
          }
          return tx.auditoria.registrar(e);
        },
      },
    }));
    casos = armarCasosDeReservas(entorno);
    consultas = armarConsultasDeReservas(entorno);
    tarifas = crearCasosDeUsoDeTarifas({ transacciones: entorno, reglas: REGLAS });
    consultasDeTarifas = crearConsultasDeTarifas({ transacciones: entorno, reglas: REGLAS });
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno);
    otra = await crearMundoDeReservas(entornoBase, dueno);
    alojamiento = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Alojamiento") });
    insumo = await productoDeBase(dueno, m.empresa, { clase: "INSUMO" });
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const contar = async (texto: string, parametros: unknown[] = []) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const vigentes = (estadiaId: string) =>
    dueno
      .query<{
        noche: string;
        importe: string;
        origen: string;
      }>(
        "select noche::text, importe::text, origen from renglon_pactado where estadia_id = $1 and estado = 'VIGENTE' order by noche",
        [estadiaId],
      )
      .then((r) => r.rows);
  const anulados = (estadiaId: string) =>
    dueno
      .query<{
        noche: string;
        motivo: string;
      }>(
        "select noche::text, motivo_de_anulacion as motivo from renglon_pactado where estadia_id = $1 and estado = 'ANULADO' order by noche",
        [estadiaId],
      )
      .then((r) => r.rows);
  const importeSuelto = async (estadiaId: string) =>
    (
      await dueno.query<{ i: string | null }>(
        "select importe_pactado::text as i from estadia where id = $1",
        [estadiaId],
      )
    ).rows[0]?.i;
  const auditorias = (accion: string, estadiaId: string) =>
    contar(
      "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = $2 and despues->>'estadiaId' = $3",
      [m.empresa, accion, estadiaId],
    );

  const habitacion = async (): Promise<Readonly<{ habitacion: string; tipo: string }>> => {
    const tipo = valor(
      await casos.crearTipoDeHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      }),
    ).tipo.id;
    const h = valor(
      await casos.crearHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Hab"),
        tipoId: tipo,
      }),
    ).habitacion.id;
    return { habitacion: h, tipo };
  };
  type PedidoDeCrear = Parameters<typeof casos.crearEstadia>[1];
  const pedido = (hab: string, parcial: Partial<PedidoDeCrear> = {}): PedidoDeCrear => ({
    id: id(),
    habitacionId: hab,
    entrada: dia(5),
    salida: dia(8),
    titular: "Ana Pérez",
    adultos: 2,
    menores: 0,
    ...parcial,
  });
  const estadia = async (parcial: Partial<PedidoDeCrear> = {}) => {
    const h = await habitacion();
    return valor(await casos.crearEstadia(m.ctx(), pedido(h.habitacion, parcial))).estadia;
  };
  const aMano = (estadiaId: string, total = "100", clave = id()) => ({
    id: clave,
    estadiaId,
    productoId: alojamiento,
    total,
  });

  /** Una tarifa de hoy a sesenta días con el precio de la habitación doble para ese tipo. */
  const tarifaPara = async (
    tipo: string,
    importe = "70000",
    producto = alojamiento,
  ): Promise<string> => {
    const t = valor(
      await tarifas.crearTarifa(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Rack"),
        unidadDeCobro: "UNIDAD_NOCHE",
        redondeo: "100",
        conceptoBase: { id: id(), productoId: producto, cobro: "POR_CANTIDAD_DE_ADULTOS" },
      }),
    ).tarifa;
    const p = valor(
      await tarifas.agregarPeriodo(m.ctx(), {
        id: id(),
        tarifaId: t.id,
        versionEsperada: t.version,
        desde: dia(0),
        hasta: dia(60),
      }),
    );
    valor(
      await tarifas.cargarValores(m.ctx(), {
        tarifaId: t.id,
        versionEsperada: p.tarifa.version,
        valores: [
          {
            id: id(),
            periodoId: p.periodo.id,
            categoriaId: tipo,
            productoId: producto,
            clave: "ADULTOS",
            adultos: 2,
            importe,
          },
        ],
      }),
    );
    return t.id;
  };

  describe("con tarifa después de la salida: no se suman productos (DEC-RES-123)", () => {
    const luego = () => m.ctx(new Date(ahoraDeLaCorrida().getTime() + 2 * 86_400_000));
    /** Finalizada, con dos tarifas que sirven: la de su alojamiento y una de otro producto. Con `conPrecio`, una noche queda con precio y otra sin. */
    const finalizada = async (
      conPrecio: boolean,
      despues: "dejar una" | "quitar todo" = "dejar una",
    ) => {
      const h = await habitacion();
      const paquete = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Paquete") });
      const propia = await tarifaPara(h.tipo);
      const otraTarifa = await tarifaPara(h.tipo, "90000", paquete);
      const e = valor(
        await casos.crearEstadia(
          m.ctx(),
          pedido(h.habitacion, { entrada: dia(0), salida: dia(2) }),
        ),
      ).estadia;
      if (conPrecio) {
        const puesto = valor(await casos.pactarPrecio(m.ctx(), aMano(e.id, "200")));
        valor(
          await casos.quitarRenglones(m.ctx(), {
            id: id(),
            estadiaId: e.id,
            renglonIds: puesto.renglones
              .filter((r) => despues === "quitar todo" || r.noche === dia(1))
              .map((r) => r.id),
            motivo: "Se cargó de más",
          }),
        );
      }
      valor(await casos.registrarEntrada(m.ctx(), { estadiaId: e.id }));
      valor(await salirIgual(casos, luego(), e.id));
      const ofrecidas = valor(
        await consultas.opcionesDePrecio(m.ctx(), { estadiaId: e.id }),
      ).tarifas.map((t) => t.tarifaId);
      const poner = (tarifaId: string) =>
        casos.pactarPrecio(m.ctx(), {
          id: id(),
          estadiaId: e.id,
          tarifaId,
          motivo: "Faltaba cargarla",
        });
      return { e, propia, otraTarifa, ofrecidas, poner };
    };

    it("la tarifa de otro producto no se ofrece y el servidor la rechaza, también dos veces a la vez; la del mismo producto entra", async () => {
      const f = await finalizada(true);
      expect(f.ofrecidas).toContain(f.propia);
      expect(f.ofrecidas).not.toContain(f.otraTarifa);
      const dos = await Promise.all([f.poner(f.otraTarifa), f.poner(f.otraTarifa)]);
      expect(dos.map(error)).toEqual(["ESTADIA_CERRADA", "ESTADIA_CERRADA"]);
      expect(await vigentes(f.e.id)).toHaveLength(1);
      expect(error(await f.poner(f.propia))).toBeNull();
      expect(await vigentes(f.e.id)).toHaveLength(2);
    });

    it("sin haber tenido nunca precio no se puede cobrar después de la salida: ni con tarifa, ni a mano, ni dos a la vez, y no se ofrece (dueño, 29/12: A)", async () => {
      const f = await finalizada(false);
      expect(f.ofrecidas).toEqual([]);
      expect(valor(await consultas.opcionesDePrecio(m.ctx(), { estadiaId: f.e.id }))).toMatchObject(
        { hayConcepto: false, sinProductoPropio: true },
      );
      const aManoTarde = () =>
        casos.pactarPrecio(m.ctx(), {
          id: id(),
          estadiaId: f.e.id,
          total: "100",
          motivo: "Faltaba cargarla",
        });
      const todo = await Promise.all([f.poner(f.propia), f.poner(f.otraTarifa), aManoTarde()]);
      expect(todo.map(error)).toEqual(["ESTADIA_CERRADA", "ESTADIA_CERRADA", "ESTADIA_CERRADA"]);
      expect(await vigentes(f.e.id)).toEqual([]);
    });

    it("lo que tuvo precio alguna vez, aunque se haya quitado, se puede volver a cargar con su producto y no con otro", async () => {
      const f = await finalizada(true, "quitar todo");
      expect(f.ofrecidas).toContain(f.propia);
      expect(f.ofrecidas).not.toContain(f.otraTarifa);
      expect(error(await f.poner(f.otraTarifa))).toBe("ESTADIA_CERRADA");
      const aMano = await casos.pactarPrecio(m.ctx(), {
        id: id(),
        estadiaId: f.e.id,
        total: "150",
        motivo: "Faltaba cargarla",
      });
      expect(error(aMano)).toBeNull();
      expect((await vigentes(f.e.id)).map((r) => r.importe)).toEqual(["75.00", "75.00"]);
    });
  });

  describe("la lista «Sin precio»", () => {
    it("trae las habitaciones abiertas con alguna noche sin precio, solo de la sucursal y la empresa de quien mira, con el permiso de pactar", async () => {
      const h = await habitacion();
      const reserva = valor(
        await casos.crearReserva(m.ctx(), {
          id: id(),
          habitaciones: [pedido(h.habitacion, { id: id(), entrada: dia(40), salida: dia(42) })],
        }),
      );
      const estadiaId = reserva.estadias[0]?.id as string;
      const esta = async (ctx = m.ctx()) =>
        valor(await consultas.estadiasSinPrecio(ctx, { sucursalId: m.sucursal })).filter(
          (f) => f.estadiaId === estadiaId,
        );
      expect(await esta()).toEqual([
        {
          estadiaId,
          reservaId: reserva.reserva.id,
          habitacion: expect.any(String) as string,
          titular: "Ana Pérez",
          entrada: dia(40),
          salida: dia(42),
        },
      ]);
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      expect(await esta(operador())).toHaveLength(1);
      // Con una sola noche con precio sigue faltando; con las dos, sale de la lista.
      const todo = valor(await casos.pactarPrecio(m.ctx(), aMano(estadiaId)));
      expect(await esta()).toEqual([]);
      valor(
        await casos.quitarRenglones(m.ctx(), {
          id: id(),
          estadiaId,
          renglonIds: [todo.renglones[0]?.id as string],
          motivo: "Prueba",
        }),
      );
      expect(await esta()).toHaveLength(1);
      valor(await casos.cancelarEstadia(m.ctx(), { estadiaId, motivo: "No viaja" }));
      expect(await esta()).toEqual([]);
      const soloVer = await personaConRolPropio(dueno, {
        empresa: m.empresa,
        sucursal: m.sucursal,
        acciones: ["estadias.ver"],
        ahora: ahoraDeLaCorrida(),
      });
      expect(error(await consultas.estadiasSinPrecio(soloVer, { sucursalId: m.sucursal }))).toBe(
        "SIN_PERMISO",
      );
      // Otra empresa, aun con el id de la sucursal ajena, no ve ninguna fila.
      expect(
        valor(await consultas.estadiasSinPrecio(otra.ctx(), { sucursalId: m.sucursal })),
      ).toEqual([]);
    });
  });

  describe("con tarifa: el importe lo calcula el servidor", () => {
    it("con más adultos que los del tipo no hay precio de tarifa para esa cantidad, y se dice cuántos son", async () => {
      const h = await habitacion();
      await tarifaPara(h.tipo);
      const e = valor(
        await casos.crearEstadia(m.ctx(), pedido(h.habitacion, { adultos: 3 })),
      ).estadia;
      const o = valor(await consultas.opcionesDePrecio(m.ctx(), { estadiaId: e.id }));
      expect(o).toMatchObject({ tarifas: [], sinPrecioParaAdultos: 3 });
      const cabe = await estadia({ adultos: 2 });
      expect(
        valor(await consultas.opcionesDePrecio(m.ctx(), { estadiaId: cabe.id })),
      ).not.toHaveProperty("sinPrecioParaAdultos");
    });

    it("las opciones de la ficha dan la misma cuenta que el pacto; si la tarifa ya no da lo que se vio, no se escribe nada; a mano sin producto se anota como alojamiento", async () => {
      const h = await habitacion();
      const tarifaId = await tarifaPara(h.tipo);
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      const e = valor(await casos.crearEstadia(operador(), pedido(h.habitacion))).estadia;
      const opciones = valor(await consultas.opcionesDePrecio(operador(), { estadiaId: e.id }));
      expect(opciones.hayConcepto).toBe(true);
      const opcion = opciones.tarifas.find((t) => t.tarifaId === tarifaId);
      expect(opcion?.total).toBe("210000.00");
      expect(opcion?.noches).toEqual(
        [dia(5), dia(6), dia(7)].map((noche) => ({ noche, total: "70000.00" })),
      );
      const con = (importe: string) =>
        casos.pactarPrecio(operador(), {
          id: id(),
          estadiaId: e.id,
          tarifaId,
          visto: [dia(5), dia(6), dia(7)].map((noche) => ({ noche, total: importe })),
        });
      expect(error(await con("60000"))).toBe("VERSION_DESACTUALIZADA");
      expect(await vigentes(e.id)).toEqual([]);
      expect(await auditorias("PRECIO_PACTADO", e.id)).toBe(0);
      expect(valor(await con("70000")).total).toBe("210000.00");
      // Sin noches sin precio no queda nada que ofrecer.
      expect(valor(await consultas.opcionesDePrecio(operador(), { estadiaId: e.id }))).toEqual({
        faltaParaLasTarifas: null,
        tarifas: [],
        hayConcepto: false,
      });
      expect(
        error(await consultas.opcionesDePrecio(otra.ctx(), { estadiaId: e.id })),
      ).not.toBeNull();

      const suya = await estadia();
      const aManoSinProducto = { id: id(), estadiaId: suya.id, total: "100" };
      expect(error(await casos.pactarPrecio(operador(), aManoSinProducto))).not.toBeNull();
      const dos = await Promise.all([
        casos.pactarPrecio(m.ctx(), aManoSinProducto),
        casos.pactarPrecio(m.ctx(), aManoSinProducto),
      ]);
      expect(dos.map((r) => valor(r).yaEstaba).sort()).toEqual([false, true]);
      expect((await vigentes(suya.id)).map((r) => r.importe)).toEqual(["33.33", "33.33", "33.34"]);
      expect(await auditorias("PRECIO_PACTADO", suya.id)).toBe(1);
    });

    it("la tarifa cambia entre que se ve y se guarda: no se escribe nada; con lo que hay ahora, dos envíos iguales a la vez dejan un solo pacto", async () => {
      const h = await habitacion();
      const tarifaId = await tarifaPara(h.tipo);
      const e = valor(await casos.crearEstadia(m.ctx(), pedido(h.habitacion))).estadia;
      const visto = async () =>
        valor(await consultas.opcionesDePrecio(m.ctx(), { estadiaId: e.id })).tarifas.find(
          (t) => t.tarifaId === tarifaId,
        )?.noches ?? [];
      const antes = await visto();
      expect(antes.map((n) => n.total)).toEqual(["70000.00", "70000.00", "70000.00"]);
      // Otra persona sube el precio mientras la ventana está abierta.
      const ficha = valor(await consultasDeTarifas.verTarifa(m.ctx(), { tarifaId }));
      valor(
        await tarifas.cargarValores(m.ctx(), {
          tarifaId,
          versionEsperada: ficha.tarifa.version,
          valores: [
            {
              id: id(),
              periodoId: ficha.periodos[0]?.id as string,
              categoriaId: h.tipo,
              productoId: alojamiento,
              clave: "ADULTOS",
              adultos: 2,
              importe: "80000",
            },
          ],
        }),
      );
      const viejo = { id: id(), estadiaId: e.id, tarifaId, visto: antes };
      expect(error(await casos.pactarPrecio(m.ctx(), viejo))).toBe("VERSION_DESACTUALIZADA");
      expect(await vigentes(e.id)).toEqual([]);
      const nuevo = { id: id(), estadiaId: e.id, tarifaId, visto: await visto() };
      const dos = await Promise.all([
        casos.pactarPrecio(m.ctx(), nuevo),
        casos.pactarPrecio(m.ctx(), nuevo),
      ]);
      expect(dos.map((r) => valor(r).yaEstaba).sort()).toEqual([false, true]);
      expect((await vigentes(e.id)).map((r) => r.importe)).toEqual([
        "80000.00",
        "80000.00",
        "80000.00",
      ]);
      expect(await auditorias("PRECIO_PACTADO", e.id)).toBe(1);
    });

    it("si lo visto reparte distinto entre las noches aunque el total sea el mismo, no se escribe; con ajustar y sin pactar, mandar una tarifa es SIN_PERMISO", async () => {
      const h = await habitacion();
      const tarifaId = await tarifaPara(h.tipo);
      const e = valor(await casos.crearEstadia(m.ctx(), pedido(h.habitacion))).estadia;
      // La tarifa cobra 70.000 cada noche; lo visto decía 60.000, 80.000 y 70.000: mismo total.
      const movida = ["60000.00", "80000.00", "70000.00"].map((total, i) => ({
        noche: dia(5 + i),
        total,
      }));
      const conTarifa = { id: id(), estadiaId: e.id, tarifaId };
      expect(error(await casos.pactarPrecio(m.ctx(), { ...conTarifa, visto: movida }))).toBe(
        "VERSION_DESACTUALIZADA",
      );
      const soloAjustar = await personaConRolPropio(dueno, {
        empresa: m.empresa,
        sucursal: m.sucursal,
        acciones: ["estadias.ajustar_precio"],
        ahora: ahoraDeLaCorrida(),
      });
      expect(error(await casos.pactarPrecio(soloAjustar, conTarifa))).toBe("SIN_PERMISO");
      // A quien le falta un permiso para las tarifas se le dice cuál, no que no hay ninguna.
      for (const [acciones, falta] of [
        [["estadias.ver", "estadias.ajustar_precio"], "estadias.pactar_precio"],
        [["estadias.ver", "estadias.pactar_precio"], "tarifas.ver"],
        [["estadias.ver", "estadias.pactar_precio", "tarifas.ver"], null],
      ] as const) {
        const quien = await personaConRolPropio(dueno, {
          empresa: m.empresa,
          sucursal: m.sucursal,
          acciones: [...acciones],
          ahora: ahoraDeLaCorrida(),
        });
        const o = valor(await consultas.opcionesDePrecio(quien, { estadiaId: e.id }));
        expect(o.faltaParaLasTarifas).toBe(falta);
        expect(o.tarifas.length > 0).toBe(falta === null);
      }
      expect(await vigentes(e.id)).toEqual([]);
      expect(await auditorias("PRECIO_PACTADO", e.id)).toBe(0);
    });

    it("recepción pacta al precio de la tarifa: un renglón por noche, y coincide con la cotización", async () => {
      const h = await habitacion();
      const tarifaId = await tarifaPara(h.tipo);
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      const e = valor(await casos.crearEstadia(operador(), pedido(h.habitacion))).estadia;
      const r = valor(
        await casos.pactarPrecio(operador(), { id: id(), estadiaId: e.id, tarifaId }),
      );
      const cotizada = valor(
        await consultasDeTarifas.cotizar(operador(), {
          tarifaId,
          categoriaId: h.tipo,
          entrada: e.entrada,
          salida: e.salida,
          adultos: e.adultos,
          menores: e.menores,
        }),
      );
      if (cotizada.estado !== "COTIZADA") throw new Error("se esperaba cotizada");
      expect(r.total).toBe(cotizada.cotizacion.total);
      expect(r.total).toBe("210000.00");
      expect(await vigentes(e.id)).toEqual(
        [dia(5), dia(6), dia(7)].map((noche) => ({ noche, importe: "70000.00", origen: "TARIFA" })),
      );
    });

    it("una tarifa sin valor para el tipo no inventa un precio; una de otra empresa no existe", async () => {
      const h = await habitacion();
      const otroTipo = await habitacion();
      const tarifaId = await tarifaPara(otroTipo.tipo);
      const e = valor(await casos.crearEstadia(m.ctx(), pedido(h.habitacion))).estadia;
      expect(
        error(await casos.pactarPrecio(m.ctx(), { id: id(), estadiaId: e.id, tarifaId })),
      ).toBe("SIN_VALOR");
      expect(
        error(await casos.pactarPrecio(m.ctx(), { id: id(), estadiaId: e.id, tarifaId: id() })),
      ).toBe("TARIFA_NO_ENCONTRADA");
      expect(await vigentes(e.id)).toEqual([]);
    });
  });

  describe("con tarifa por armado y desayuno incluido (DEC-RES-067)", () => {
    const porArmado = async (h: { habitacion: string; tipo: string }) => {
      const armado = valor(
        await casos.crearArmado(m.ctx(), { id: id(), nombre: nombreUnico("Doble"), plazas: 2 }),
      ).armado.id;
      valor(
        await casos.definirArmadosDeLaHabitacion(m.ctx(), {
          habitacionId: h.habitacion,
          armadoIds: [armado],
        }),
      );
      const desayuno = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Desayuno") });
      const conceptoBaseId = id();
      const t = valor(
        await tarifas.crearTarifa(m.ctx(), {
          id: id(),
          sucursalId: m.sucursal,
          nombre: nombreUnico("Rack"),
          unidadDeCobro: "UNIDAD_NOCHE",
          redondeo: "100",
          conceptoBase: { id: conceptoBaseId, productoId: alojamiento, cobro: "POR_ARMADO" },
        }),
      ).tarifa;
      const c = valor(
        await tarifas.agregarConcepto(m.ctx(), {
          id: id(),
          tarifaId: t.id,
          versionEsperada: t.version,
          productoId: desayuno,
          rol: "ADICIONAL",
          cobro: "POR_PERSONA_ADULTA",
          incluido: true,
        }),
      ).tarifa;
      const p = valor(
        await tarifas.agregarPeriodo(m.ctx(), {
          id: id(),
          tarifaId: t.id,
          versionEsperada: c.version,
          desde: dia(0),
          hasta: dia(60),
        }),
      );
      const fila = (importe: string) => ({
        id: id(),
        periodoId: p.periodo.id,
        categoriaId: h.tipo,
        productoId: alojamiento,
        clave: "ARMADO",
        adultos: null,
        armadoId: armado,
        importe,
      });
      const cargada = valor(
        await tarifas.cargarValores(m.ctx(), {
          tarifaId: t.id,
          versionEsperada: p.tarifa.version,
          valores: [fila("70000")],
        }),
      ).tarifa;
      return { armado, tarifaId: t.id, version: cargada.version, fila, conceptoBaseId };
    };

    it("pacta el precio del armado y deja el desayuno incluido en la foto, sin sumar; sin armado, SIN_VALOR", async () => {
      const h = await habitacion();
      const a = await porArmado(h);
      const sin = valor(await casos.crearEstadia(m.ctx(), pedido(h.habitacion))).estadia;
      expect(
        error(
          await casos.pactarPrecio(m.ctx(), { id: id(), estadiaId: sin.id, tarifaId: a.tarifaId }),
        ),
      ).toBe("SIN_VALOR");
      const h2 = await habitacion();
      const b = await porArmado(h2);
      const con = valor(
        await casos.crearEstadia(
          m.ctx(),
          pedido(h2.habitacion, { armadoId: b.armado, adultos: 1 }),
        ),
      ).estadia;
      const r = valor(
        await casos.pactarPrecio(m.ctx(), { id: id(), estadiaId: con.id, tarifaId: b.tarifaId }),
      );
      expect(r.total).toBe("210000.00");
      expect(r.renglones.map((x) => [x.clave, x.importe]).sort()).toEqual(
        [
          ...Array<string[]>(3).fill(["ARMADO", "70000.00"]),
          ...Array<string[]>(3).fill(["INCLUIDO", "0.00"]),
        ].sort(),
      );
    });

    /** Una estadía pactada con desayuno incluido y la última noche sin precio. */
    const conUnaNocheLibre = async () => {
      const h = await habitacion();
      const a = await porArmado(h);
      const e = valor(
        await casos.crearEstadia(m.ctx(), pedido(h.habitacion, { armadoId: a.armado, adultos: 1 })),
      ).estadia;
      const r = valor(
        await casos.pactarPrecio(m.ctx(), { id: id(), estadiaId: e.id, tarifaId: a.tarifaId }),
      );
      valor(
        await casos.quitarRenglones(m.ctx(), {
          id: id(),
          estadiaId: e.id,
          renglonIds: r.renglones.filter((x) => x.noche === dia(7)).map((x) => x.id),
          motivo: "Prueba",
        }),
      );
      return { estadiaId: e.id, noche: e.entrada, tarifaId: a.tarifaId };
    };
    const deLaNoche = async (estadiaId: string, noche: string) =>
      valor(await consultas.precioDeLaEstadia(m.ctx(), { estadiaId }))
        .renglones.filter((x) => x.noche === noche)
        .map((x) => [x.clave, x.importe, x.origen])
        .sort();

    it("quitar solo lo cobrado y dejar el incluido no regala la noche: no cambia nada, ni repetido ni de a dos (Auditoría)", async () => {
      const { estadiaId } = await conUnaNocheLibre();
      const noche = dia(5);
      const renglones = async () =>
        valor(await consultas.precioDeLaEstadia(m.ctx(), { estadiaId })).renglones.filter(
          (x) => x.noche === noche,
        );
      const armado = async () =>
        (await renglones()).find((x) => x.clave === "ARMADO")?.id as string;
      const incluido = async () =>
        (await renglones()).find((x) => x.clave === "INCLUIDO")?.id as string;
      const quitar = (renglonId: string, clave = id()) =>
        casos.quitarRenglones(m.ctx(), {
          id: clave,
          estadiaId,
          renglonIds: [renglonId],
          motivo: "Prueba",
        });
      const antes = await vigentes(estadiaId);
      const constancias = await auditorias("PRECIO_QUITADO", estadiaId);
      const cobrado = await armado();
      const clave = id();
      expect(error(await quitar(cobrado, clave))).toBe("CORTESIA_SIN_MOTIVO");
      expect(error(await quitar(cobrado, clave))).toBe("CORTESIA_SIN_MOTIVO");
      const dos = await Promise.all([quitar(cobrado), quitar(cobrado)]);
      expect(dos.map(error)).toEqual(["CORTESIA_SIN_MOTIVO", "CORTESIA_SIN_MOTIVO"]);
      expect(await vigentes(estadiaId)).toEqual(antes);
      expect(await auditorias("PRECIO_QUITADO", estadiaId)).toBe(constancias);
      // Uno saca lo cobrado y otro el incluido a la vez: en cualquier orden, la noche nunca queda gratis sin motivo.
      await Promise.all([quitar(cobrado), quitar(await incluido())]);
      const quedaron = await renglones();
      expect(quedaron.length === 0 || quedaron.some((x) => x.importe !== "0.00")).toBe(true);
      // Quitar la noche entera sigue andando, y regalarla se hace con la cortesía.
      const ids = quedaron.map((x) => x.id);
      valor(
        await casos.quitarRenglones(m.ctx(), {
          id: id(),
          estadiaId,
          renglonIds: ids,
          motivo: "Prueba",
        }),
      );
      expect(await deLaNoche(estadiaId, noche)).toEqual([]);
    });

    it("copiar el precio de una noche con desayuno incluido agrega la noche con el incluido, una sola vez aunque se repita", async () => {
      const { estadiaId, noche } = await conUnaNocheLibre();
      const copia = { id: id(), estadiaId, noche };
      expect(valor(await casos.copiarPrecioPactado(m.ctx(), copia)).total).toBe("210000.00");
      expect(valor(await casos.copiarPrecioPactado(m.ctx(), copia)).yaEstaba).toBe(true);
      expect(await deLaNoche(estadiaId, dia(7))).toEqual([
        ["ARMADO", "70000.00", "PACTADO"],
        ["INCLUIDO", "0.00", "PACTADO"],
      ]);
    });

    it("dos copias a la vez sobre la misma noche libre la cargan una sola vez", async () => {
      const { estadiaId, noche } = await conUnaNocheLibre();
      const dos = await Promise.all(
        [id(), id()].map((clave) =>
          casos.copiarPrecioPactado(m.ctx(), { id: clave, estadiaId, noche }),
        ),
      );
      expect(dos.map(error).sort()).toEqual(["SIN_NOCHES_SIN_PRECIO", null].sort());
      expect((await deLaNoche(estadiaId, dia(7))).length).toBe(2);
    });

    it("el incluido no cambia quién puede copiar: recepción copia lo que no es menor que la tarifa", async () => {
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      const { estadiaId, noche, tarifaId } = await conUnaNocheLibre();
      valor(await casos.copiarPrecioPactado(operador(), { id: id(), estadiaId, noche, tarifaId }));
      expect((await deLaNoche(estadiaId, dia(7))).length).toBe(2);
    });

    it("una noche regalada con el desayuno incluido sigue sin poder copiarse", async () => {
      const { estadiaId, noche } = await conUnaNocheLibre();
      const base = valor(await consultas.precioDeLaEstadia(m.ctx(), { estadiaId })).renglones.find(
        (x) => x.noche === noche && x.clave === "ARMADO",
      );
      valor(
        await casos.ajustarPrecio(m.ctx(), {
          id: id(),
          estadiaId,
          cambios: [
            { renglonId: base?.id as string, importe: "0", motivoDeCortesia: "Aniversario" },
          ],
          motivo: "Atención",
        }),
      );
      expect(error(await casos.copiarPrecioPactado(m.ctx(), { id: id(), estadiaId, noche }))).toBe(
        "NOCHE_SIN_PRECIO_DE_ORIGEN",
      );
    });

    /**
     * Una cochera ADICIONAL que se carga 0 en las noches 5 y 6 y 5.000 desde la 7 («si no se cobra en un tipo, se carga 0», DEC-RES-069), con una estadía de cuatro noches (5 a 8) pactada a la tarifa
     * y las noches 7 y 8 quitadas: quedan libres en la temporada donde la cochera ya se cobra.
     */
    const conCocheraEnCero = async () => {
      const h = await habitacion();
      const armado = valor(
        await casos.crearArmado(m.ctx(), { id: id(), nombre: nombreUnico("Doble"), plazas: 2 }),
      ).armado.id;
      valor(
        await casos.definirArmadosDeLaHabitacion(m.ctx(), {
          habitacionId: h.habitacion,
          armadoIds: [armado],
        }),
      );
      const cochera = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Cochera") });
      const t = valor(
        await tarifas.crearTarifa(m.ctx(), {
          id: id(),
          sucursalId: m.sucursal,
          nombre: nombreUnico("Rack"),
          unidadDeCobro: "UNIDAD_NOCHE",
          redondeo: "100",
          conceptoBase: { id: id(), productoId: alojamiento, cobro: "POR_ARMADO" },
        }),
      ).tarifa;
      let version = valor(
        await tarifas.agregarConcepto(m.ctx(), {
          id: id(),
          tarifaId: t.id,
          versionEsperada: t.version,
          productoId: cochera,
          rol: "ADICIONAL",
          cobro: "POR_PERSONA_ADULTA",
          incluido: false,
        }),
      ).tarifa.version;
      for (const [desde, hasta, deCochera] of [
        [dia(0), dia(7), "0"],
        [dia(7), dia(60), "5000"],
      ] as const) {
        const p = valor(
          await tarifas.agregarPeriodo(m.ctx(), {
            id: id(),
            tarifaId: t.id,
            versionEsperada: version,
            desde,
            hasta,
          }),
        );
        const fila = { periodoId: p.periodo.id, categoriaId: h.tipo, adultos: null };
        version = valor(
          await tarifas.cargarValores(m.ctx(), {
            tarifaId: t.id,
            versionEsperada: p.tarifa.version,
            valores: [
              {
                ...fila,
                id: id(),
                productoId: alojamiento,
                clave: "ARMADO",
                armadoId: armado,
                importe: "70000",
              },
              { ...fila, id: id(), productoId: cochera, clave: "ADULTO", importe: deCochera },
            ],
          }),
        ).tarifa.version;
      }
      const e = valor(
        await casos.crearEstadia(
          m.ctx(),
          pedido(h.habitacion, { armadoId: armado, adultos: 1, salida: dia(9) }),
        ),
      ).estadia;
      const r = valor(
        await casos.pactarPrecio(m.ctx(), { id: id(), estadiaId: e.id, tarifaId: t.id }),
      );
      expect(r.total).toBe("290000.00");
      return { estadiaId: e.id, noche: e.entrada, tarifaId: t.id };
    };
    const filasDe = async (estadiaId: string, noche: string) =>
      (
        await dueno.query<{ clave: string; importe: string; origen: string; valor: string | null }>(
          `select clave_de_ocupacion as clave, importe::text, origen, valor_id as valor
             from renglon_pactado where estadia_id = $1 and noche = $2 and estado = 'VIGENTE' order by clave_de_ocupacion`,
          [estadiaId, noche],
        )
      ).rows;
    const quitarNoches = async (estadiaId: string, noches: string[]) => {
      const { renglones } = valor(await consultas.precioDeLaEstadia(m.ctx(), { estadiaId }));
      valor(
        await casos.quitarRenglones(m.ctx(), {
          id: id(),
          estadiaId,
          renglonIds: renglones.filter((x) => noches.includes(x.noche)).map((x) => x.id),
          motivo: "Prueba",
        }),
      );
    };

    it("un concepto que la tarifa cobra 0 se copia como el de la noche de origen, sin volver a cotizar la temporada de destino", async () => {
      const { estadiaId, noche } = await conCocheraEnCero();
      await quitarNoches(estadiaId, [dia(7), dia(8)]);
      const origen = await filasDe(estadiaId, noche);
      const copia = { id: id(), estadiaId, noche };
      // En las noches 7 y 8 la cochera vale 5.000: la copia igual suma lo de la noche de origen.
      expect(valor(await casos.copiarPrecioPactado(m.ctx(), copia)).total).toBe("280000.00");
      expect(valor(await casos.copiarPrecioPactado(m.ctx(), copia)).yaEstaba).toBe(true);
      const cochera = origen.find((x) => x.clave === "ADULTO");
      expect(await filasDe(estadiaId, dia(7))).toEqual([
        { clave: "ADULTO", importe: "0.00", origen: "TARIFA", valor: cochera?.valor },
        { clave: "ARMADO", importe: "70000.00", origen: "PACTADO", valor: null },
      ]);
    });

    it("una noche copiada y mezclada no deja que recepción pase un total menor que la tarifa", async () => {
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      const { estadiaId, noche, tarifaId } = await conCocheraEnCero();
      await quitarNoches(estadiaId, [dia(7), dia(8)]);
      valor(await casos.copiarPrecioPactado(m.ctx(), { id: id(), estadiaId, noche }));
      await quitarNoches(estadiaId, [dia(8)]);
      // La noche 7 (70.000 + cochera en 0) es menor que la tarifa de la noche 8 (75.000).
      const desdeLaCopia = { estadiaId, noche: dia(7), tarifaId };
      expect(
        error(await casos.copiarPrecioPactado(operador(), { id: id(), ...desdeLaCopia })),
      ).toBe("SIN_PERMISO");
      expect(await filasDe(estadiaId, dia(8))).toEqual([]);
    });

    const todo = async (estadiaId: string) => ({
      renglones: (
        await dueno.query(
          "select id, estado from renglon_pactado where estadia_id = $1 order by id",
          [estadiaId],
        )
      ).rows,
      auditorias: await auditorias("PRECIO_PACTADO", estadiaId),
    });

    it("la copia repetida no suma renglones ni auditoría, y los importes van en texto exacto y en pesos", async () => {
      const { estadiaId, noche } = await conCocheraEnCero();
      await quitarNoches(estadiaId, [dia(8)]);
      const copia = { id: id(), estadiaId, noche };
      const primera = valor(await casos.copiarPrecioPactado(m.ctx(), copia));
      const despues = await todo(estadiaId);
      const segunda = valor(await casos.copiarPrecioPactado(m.ctx(), copia));
      expect(segunda).toEqual({ ...primera, yaEstaba: true });
      expect(await todo(estadiaId)).toEqual(despues);
      expect(primera.total).toBe("285000.00");
      const copiadas = await dueno.query<{ importe: string; moneda: string }>(
        "select importe::text, moneda from renglon_pactado where estadia_id = $1 and noche = $2 and estado = 'VIGENTE' order by importe",
        [estadiaId, dia(8)],
      );
      expect(copiadas.rows).toEqual([
        { importe: "0.00", moneda: "ARS" },
        { importe: "70000.00", moneda: "ARS" },
      ]);
    });

    it("con la noche de origen anulada, o con la tarifa pausada cuando hay que compararla, no escribe nada", async () => {
      const { estadiaId, noche, tarifaId } = await conCocheraEnCero();
      await quitarNoches(estadiaId, [dia(7), dia(8)]);
      valor(await casos.copiarPrecioPactado(m.ctx(), { id: id(), estadiaId, noche }));
      await quitarNoches(estadiaId, [noche, dia(8)]);
      const { version } = (
        await dueno.query<{ version: number }>("select version from tarifa where id = $1", [
          tarifaId,
        ])
      ).rows[0] as { version: number };
      valor(await tarifas.pausarTarifa(m.ctx(), { tarifaId, versionEsperada: version }));
      const antes = await todo(estadiaId);
      expect(error(await casos.copiarPrecioPactado(m.ctx(), { id: id(), estadiaId, noche }))).toBe(
        "NOCHE_SIN_PRECIO_DE_ORIGEN",
      );
      // La noche 7 es una copia: para compararla se pide la tarifa, que está pausada.
      const desdeLaCopia = { id: id(), estadiaId, noche: dia(7), tarifaId };
      expect((await casos.copiarPrecioPactado(m.ctx(), desdeLaCopia)).ok).toBe(false);
      expect(await todo(estadiaId)).toEqual(antes);
    });

    it("otra empresa y otra sucursal no copian desde la noche de la estadía ajena", async () => {
      const { estadiaId, noche } = await conCocheraEnCero();
      await quitarNoches(estadiaId, [dia(8)]);
      const otraSucursal = (
        await dueno.query<{ id: string }>(
          "insert into sucursal (empresa_id, nombre) values ($1, $2) returning id",
          [m.empresa, nombreUnico("Sur")],
        )
      ).rows[0]?.id as string;
      const ajeno = await sumarPersonaDeReservas(dueno, m, "OPERADOR", otraSucursal);
      const antes = await todo(estadiaId);
      const copiar = () => ({ id: id(), estadiaId, noche });
      expect(error(await casos.copiarPrecioPactado(otra.ctx(), copiar()))).toBe(
        "ESTADIA_NO_ENCONTRADA",
      );
      expect((await casos.copiarPrecioPactado(ajeno(), copiar())).ok).toBe(false);
      expect(await todo(estadiaId)).toEqual(antes);
    });

    it("dos copias a la vez de una noche con un concepto en 0 la cargan una sola vez", async () => {
      const { estadiaId, noche } = await conCocheraEnCero();
      await quitarNoches(estadiaId, [dia(8)]);
      const dos = await Promise.all(
        [id(), id()].map((clave) =>
          casos.copiarPrecioPactado(m.ctx(), { id: clave, estadiaId, noche }),
        ),
      );
      expect(dos.map(error).sort()).toEqual(["SIN_NOCHES_SIN_PRECIO", null].sort());
      expect((await filasDe(estadiaId, dia(8))).length).toBe(2);
    });

    it("quitar un concepto es una baja: lo ya pactado conserva su precio y lo nuevo sale sin tarifa", async () => {
      const h = await habitacion();
      const a = await porArmado(h);
      const e = valor(
        await casos.crearEstadia(m.ctx(), pedido(h.habitacion, { armadoId: a.armado })),
      ).estadia;
      const pacto = { id: id(), estadiaId: e.id, tarifaId: a.tarifaId };
      const antes = valor(await casos.pactarPrecio(m.ctx(), pacto));
      const otroBase = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Cochera") });
      const conOtro = valor(
        await tarifas.agregarConcepto(m.ctx(), {
          id: id(),
          tarifaId: a.tarifaId,
          versionEsperada: a.version,
          productoId: otroBase,
          rol: "BASE",
          cobro: "POR_ARMADO",
          incluido: false,
        }),
      ).tarifa;
      valor(
        await tarifas.quitarConcepto(m.ctx(), {
          tarifaId: a.tarifaId,
          conceptoId: a.conceptoBaseId,
          versionEsperada: conOtro.version,
        }),
      );
      const despues = valor(await casos.pactarPrecio(m.ctx(), pacto));
      expect(despues.total).toBe(antes.total);
      expect((await vigentes(e.id)).map((x) => x.importe).sort()).toEqual(
        antes.renglones.map((x) => x.importe).sort(),
      );
      const nueva = valor(
        await casos.crearEstadia(
          m.ctx(),
          pedido(h.habitacion, { armadoId: a.armado, entrada: dia(10), salida: dia(13) }),
        ),
      ).estadia;
      expect(
        error(
          await casos.pactarPrecio(m.ctx(), {
            id: id(),
            estadiaId: nueva.id,
            tarifaId: a.tarifaId,
          }),
        ),
      ).toBe("SIN_VALOR");
    });

    it("un guardado de la tarifa mientras se pacta no mezcla: se pacta entero un precio o el otro", async () => {
      const h = await habitacion();
      const a = await porArmado(h);
      const e = valor(
        await casos.crearEstadia(m.ctx(), pedido(h.habitacion, { armadoId: a.armado })),
      ).estadia;
      const [pactado, guardado] = await Promise.all([
        casos.pactarPrecio(m.ctx(), { id: id(), estadiaId: e.id, tarifaId: a.tarifaId }),
        tarifas.cargarValores(m.ctx(), {
          tarifaId: a.tarifaId,
          versionEsperada: a.version,
          valores: [a.fila("90000")],
        }),
      ]);
      expect(guardado.ok).toBe(true);
      expect(["210000.00", "270000.00"]).toContain(valor(pactado).total);
    });
  });

  describe("a mano: gerencia o administración", () => {
    it("100,00 en 3 noches queda 33,33 / 33,33 / 33,34, sin importe suelto y con una auditoría", async () => {
      const e = await estadia({ importePactado: "500" });
      const r = valor(await casos.pactarPrecio(m.ctx(), aMano(e.id)));
      expect(r.total).toBe("100.00");
      expect((await vigentes(e.id)).map((x) => x.importe)).toEqual(["33.33", "33.33", "33.34"]);
      expect(await importeSuelto(e.id)).toBeNull();
      expect(await auditorias("PRECIO_PACTADO", e.id)).toBe(1);
      expect(valor(await consultas.precioDeLaEstadia(m.ctx(), { estadiaId: e.id })).total).toBe(
        "100.00",
      );
    });

    it("recepción no escribe precios: ni al pactar, ni en el alta, ni al ajustar ni al quitar", async () => {
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      const e = await estadia();
      expect(error(await casos.pactarPrecio(operador(), aMano(e.id)))).toBe("SIN_PERMISO");
      const h = await habitacion();
      expect(
        error(
          await casos.crearEstadia(
            operador(),
            pedido(h.habitacion, { precio: { id: id(), productoId: alojamiento, total: "1" } }),
          ),
        ),
      ).toBe("SIN_PERMISO");
      expect(
        error(
          await casos.ajustarPrecio(operador(), {
            id: id(),
            estadiaId: e.id,
            cambios: [{ renglonId: id(), importe: "1" }],
            motivo: "Acuerdo",
          }),
        ),
      ).toBe("SIN_PERMISO");
      expect(
        error(
          await casos.quitarRenglones(operador(), {
            id: id(),
            estadiaId: e.id,
            renglonIds: [id()],
            motivo: "Error",
          }),
        ),
      ).toBe("SIN_PERMISO");
      expect(await vigentes(e.id)).toEqual([]);
    });

    it("el producto tiene que venderse; un total y una tarifa juntos, o precio e importe suelto, se rechazan", async () => {
      const e = await estadia();
      expect(error(await casos.pactarPrecio(m.ctx(), { ...aMano(e.id), productoId: insumo }))).toBe(
        "PRODUCTO_NO_VENDIBLE",
      );
      expect(error(await casos.pactarPrecio(m.ctx(), { ...aMano(e.id), tarifaId: id() }))).toBe(
        "PRECIO_DOBLE",
      );
      const h = await habitacion();
      expect(
        error(
          await casos.crearEstadia(
            m.ctx(),
            pedido(h.habitacion, {
              importePactado: "1",
              precio: { id: id(), productoId: alojamiento, total: "1" },
            }),
          ),
        ),
      ).toBe("PRECIO_DOBLE");
      expect(await vigentes(e.id)).toEqual([]);
    });

    it("editar la estadía no vuelve a escribir un importe suelto si hay renglones", async () => {
      const e = await estadia();
      valor(await casos.pactarPrecio(m.ctx(), aMano(e.id)));
      const actual = valor(await consultas.verEstadia(m.ctx(), { estadiaId: e.id })).estadia;
      expect(
        error(
          await casos.editarEstadia(m.ctx(), {
            estadiaId: e.id,
            versionEsperada: actual.version,
            titular: "Ana Gómez",
            adultos: 2,
            menores: 0,
            importePactado: "9",
          }),
        ),
      ).toBe("PRECIO_DOBLE");
    });
  });

  describe("a mano, con el reparto visto antes de guardar", () => {
    const conReparto = async (estadiaId: string, total: string) => ({
      ...aMano(estadiaId, total),
      visto: valor(await consultas.repartoDelPrecioAMano(m.ctx(), { estadiaId, total })).noches,
    });

    it("el reparto suma exacto, con el resto en la última noche, y se guarda eso mismo", async () => {
      const e = await estadia();
      const pedido = await conReparto(e.id, "100");
      const noches = pedido.visto.map((n) => n.total);
      expect(noches).toEqual(
        noches.length === 3 ? ["33.33", "33.33", "33.34"] : ["50.00", "50.00"],
      );
      expect(await vigentes(e.id)).toEqual([]);
      valor(await casos.pactarPrecio(m.ctx(), pedido));
      expect((await vigentes(e.id)).length).toBe(noches.length);
    });

    it("dos personas a la vez sobre las mismas noches: una sola gana", async () => {
      const e = await estadia();
      const [uno, dos] = [await conReparto(e.id, "100"), await conReparto(e.id, "200")];
      const hechos = await Promise.all([
        casos.pactarPrecio(m.ctx(), uno),
        casos.pactarPrecio(m.ctx(), dos),
      ]);
      expect(hechos.filter((h) => h.ok)).toHaveLength(1);
      expect((await vigentes(e.id)).length).toBe(uno.visto.length);
    });

    it("si las noches sin precio cambiaron desde que se miró, no se guarda nada", async () => {
      const e = await estadia();
      const pedido = await conReparto(e.id, "100");
      expect(
        error(await casos.pactarPrecio(m.ctx(), { ...pedido, visto: pedido.visto.slice(1) })),
      ).toBe("VERSION_DESACTUALIZADA");
      expect(await vigentes(e.id)).toEqual([]);
    });

    it("un total en $ 0 no se reparte: es una cortesía", async () => {
      const e = await estadia();
      expect(
        error(await consultas.repartoDelPrecioAMano(m.ctx(), { estadiaId: e.id, total: "0" })),
      ).toBe("CORTESIA_SIN_MOTIVO");
    });
  });

  describe("repetir no duplica", () => {
    it("pactar dos veces con la misma clave deja un solo juego de renglones y una auditoría; con otro pedido, CLAVE_REUTILIZADA", async () => {
      const e = await estadia();
      const clave = id();
      expect(valor(await casos.pactarPrecio(m.ctx(), aMano(e.id, "100", clave))).yaEstaba).toBe(
        false,
      );
      expect(valor(await casos.pactarPrecio(m.ctx(), aMano(e.id, "100.00", clave))).yaEstaba).toBe(
        true,
      );
      expect(error(await casos.pactarPrecio(m.ctx(), aMano(e.id, "101", clave)))).toBe(
        "CLAVE_REUTILIZADA",
      );
      expect((await vigentes(e.id)).length).toBe(3);
      expect(await auditorias("PRECIO_PACTADO", e.id)).toBe(1);
      expect(error(await casos.pactarPrecio(m.ctx(), aMano(e.id)))).toBe("SIN_NOCHES_SIN_PRECIO");
    });

    it("el alta con precio repetida devuelve yaExistia; con otro precio o con otra clave, CLAVE_REUTILIZADA", async () => {
      const h = await habitacion();
      const p = pedido(h.habitacion, {
        precio: { id: id(), productoId: alojamiento, total: "90" },
      });
      expect(valor(await casos.crearEstadia(m.ctx(), p)).yaExistia).toBe(false);
      expect(valor(await casos.crearEstadia(m.ctx(), p)).yaExistia).toBe(true);
      const precio = p.precio as NonNullable<PedidoDeCrear["precio"]>;
      expect(
        error(await casos.crearEstadia(m.ctx(), { ...p, precio: { ...precio, total: "91" } })),
      ).toBe("CLAVE_REUTILIZADA");
      expect(
        error(await casos.crearEstadia(m.ctx(), { ...p, precio: { ...precio, id: id() } })),
      ).toBe("CLAVE_REUTILIZADA");
      expect((await vigentes(p.id)).length).toBe(3);
    });

    it("la reserva con precio por habitación es todo o nada y se repite sin duplicar", async () => {
      const h1 = await habitacion();
      const h2 = await habitacion();
      const reserva = {
        id: id(),
        habitaciones: [h1, h2].map((h) =>
          pedido(h.habitacion, { precio: { id: id(), productoId: alojamiento, total: "300" } }),
        ),
      };
      expect(valor(await casos.crearReserva(m.ctx(), reserva)).yaExistia).toBe(false);
      expect(valor(await casos.crearReserva(m.ctx(), reserva)).yaExistia).toBe(true);
      expect(
        await contar(
          "select count(*) as n from renglon_pactado where estadia_id = any($1::uuid[])",
          [reserva.habitaciones.map((h) => h.id)],
        ),
      ).toBe(6);
      // Un producto que no se vende en la SEGUNDA habitación: no queda ni la reserva ni la primera.
      const h3 = await habitacion();
      const h4 = await habitacion();
      const mala = {
        id: id(),
        habitaciones: [
          pedido(h3.habitacion, { precio: { id: id(), productoId: alojamiento, total: "1" } }),
          pedido(h4.habitacion, { precio: { id: id(), productoId: insumo, total: "1" } }),
        ],
      };
      expect(error(await casos.crearReserva(m.ctx(), mala))).toBe("PRODUCTO_NO_VENDIBLE");
      expect(await contar("select count(*) as n from reserva where id = $1", [mala.id])).toBe(0);
      expect(
        await contar("select count(*) as n from estadia where id = $1", [mala.habitaciones[0]?.id]),
      ).toBe(0);
    });

    it("ajustar dos veces con la misma clave anula y vuelve a cargar una sola vez; con otro pedido, CLAVE_REUTILIZADA", async () => {
      const e = await estadia();
      const r = valor(await casos.pactarPrecio(m.ctx(), aMano(e.id)));
      const cambio = {
        id: id(),
        estadiaId: e.id,
        cambios: [{ renglonId: r.renglones[0]?.id as string, importe: "20" }],
        motivo: "Acuerdo con gerencia",
      };
      expect(valor(await casos.ajustarPrecio(m.ctx(), cambio)).total).toBe("86.67");
      expect(valor(await casos.ajustarPrecio(m.ctx(), cambio)).yaEstaba).toBe(true);
      expect(error(await casos.ajustarPrecio(m.ctx(), { ...cambio, motivo: "Otro motivo" }))).toBe(
        "CLAVE_REUTILIZADA",
      );
      expect((await anulados(e.id)).map((a) => a.motivo)).toEqual(["AJUSTE"]);
      expect(await auditorias("PRECIO_AJUSTADO", e.id)).toBe(1);
      expect(
        error(
          await casos.ajustarPrecio(m.ctx(), {
            ...cambio,
            id: id(),
            cambios: [{ renglonId: id(), importe: "20" }],
          }),
        ),
      ).toBe("RENGLON_NO_ENCONTRADO");
      expect(
        error(
          await casos.ajustarPrecio(m.ctx(), {
            ...cambio,
            id: id(),
            cambios: [{ renglonId: r.renglones[1]?.id as string, importe: "0" }],
          }),
        ),
      ).toBe("CORTESIA_SIN_MOTIVO");
    });

    it("quitar dos veces con la misma clave quita una sola vez", async () => {
      const e = await estadia();
      const r = valor(await casos.pactarPrecio(m.ctx(), aMano(e.id)));
      const quitar = {
        id: id(),
        estadiaId: e.id,
        renglonIds: [r.renglones[2]?.id as string],
        motivo: "Se cargó mal",
      };
      expect(valor(await casos.quitarRenglones(m.ctx(), quitar)).total).toBe("66.66");
      expect(valor(await casos.quitarRenglones(m.ctx(), quitar)).yaEstaba).toBe(true);
      expect(await auditorias("PRECIO_QUITADO", e.id)).toBe(1);
    });

    it("copiar el precio pactado dos veces con la misma clave agrega las noches una sola vez", async () => {
      const h = await habitacion();
      const tarifaId = await tarifaPara(h.tipo);
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      const e = valor(await casos.crearEstadia(operador(), pedido(h.habitacion))).estadia;
      const r = valor(
        await casos.pactarPrecio(operador(), { id: id(), estadiaId: e.id, tarifaId }),
      );
      valor(
        await casos.quitarRenglones(m.ctx(), {
          id: id(),
          estadiaId: e.id,
          renglonIds: [r.renglones[2]?.id as string],
          motivo: "Prueba",
        }),
      );
      const copia = { id: id(), estadiaId: e.id, noche: e.entrada };
      expect(valor(await casos.copiarPrecioPactado(operador(), copia)).total).toBe("210000.00");
      expect(valor(await casos.copiarPrecioPactado(operador(), copia)).yaEstaba).toBe(true);
      expect((await vigentes(e.id)).map((x) => x.origen)).toEqual(["TARIFA", "TARIFA", "PACTADO"]);
    });

    it("recepción copia un precio escrito a mano solo si no es menor que la tarifa vigente", async () => {
      const h = await habitacion();
      const tarifaId = await tarifaPara(h.tipo);
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      const conUnaNocheLibre = async (total: string) => {
        const e = valor(
          await casos.crearEstadia(m.ctx(), pedido((await habitacion()).habitacion)),
        ).estadia;
        const r = valor(await casos.pactarPrecio(m.ctx(), aMano(e.id, total)));
        valor(
          await casos.quitarRenglones(m.ctx(), {
            id: id(),
            estadiaId: e.id,
            renglonIds: [r.renglones[2]?.id as string],
            motivo: "Prueba",
          }),
        );
        return { id: id(), estadiaId: e.id, noche: e.entrada };
      };
      // La tarifa de la prueba es del tipo de `h`: las estadías tienen que ser de ese tipo.
      const conTipo = async (total: string) => {
        const habitacionDelTipo = valor(
          await casos.crearHabitacion(m.ctx(), {
            id: id(),
            sucursalId: m.sucursal,
            nombre: nombreUnico("Hab"),
            tipoId: h.tipo,
          }),
        ).habitacion.id;
        const e = valor(await casos.crearEstadia(m.ctx(), pedido(habitacionDelTipo))).estadia;
        const r = valor(await casos.pactarPrecio(m.ctx(), aMano(e.id, total)));
        valor(
          await casos.quitarRenglones(m.ctx(), {
            id: id(),
            estadiaId: e.id,
            renglonIds: [r.renglones[2]?.id as string],
            motivo: "Prueba",
          }),
        );
        return { id: id(), estadiaId: e.id, noche: e.entrada };
      };
      const barato = await conTipo("150000");
      expect(error(await casos.copiarPrecioPactado(operador(), { ...barato, tarifaId }))).toBe(
        "SIN_PERMISO",
      );
      expect((await vigentes(barato.estadiaId)).length).toBe(2);
      const caro = await conTipo("300000");
      valor(await casos.copiarPrecioPactado(operador(), { ...caro, tarifaId }));
      expect((await vigentes(caro.estadiaId)).length).toBe(3);
      // Sin tarifa que tenga valor para el tipo no hay con qué comparar.
      const sinValor = await conUnaNocheLibre("300000");
      expect(error(await casos.copiarPrecioPactado(operador(), { ...sinValor, tarifaId }))).toBe(
        "SIN_PERMISO",
      );
    });

    it("recepción no copia un precio que alguien escribió a mano si no dice contra qué tarifa", async () => {
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      const e = await estadia();
      const r = valor(await casos.pactarPrecio(m.ctx(), aMano(e.id)));
      valor(
        await casos.quitarRenglones(m.ctx(), {
          id: id(),
          estadiaId: e.id,
          renglonIds: [r.renglones[2]?.id as string],
          motivo: "Prueba",
        }),
      );
      expect(
        error(
          await casos.copiarPrecioPactado(operador(), {
            id: id(),
            estadiaId: e.id,
            noche: e.entrada,
          }),
        ),
      ).toBe("SIN_PERMISO");
      expect((await vigentes(e.id)).length).toBe(2);
    });
  });

  describe("dos a la vez", () => {
    it("dos altas con precio sobre la misma habitación y noche: entra una y no queda ningún renglón de la otra", async () => {
      const h = await habitacion();
      const pedidos = [1, 2].map(() =>
        pedido(h.habitacion, { precio: { id: id(), productoId: alojamiento, total: "300" } }),
      );
      const r = await Promise.all(pedidos.map((p) => casos.crearEstadia(m.ctx(), p)));
      expect(r.map(error).sort()).toEqual(["RECURSO_OCUPADO", null].sort());
      const perdida = pedidos[r.findIndex((x) => !x.ok)] as PedidoDeCrear;
      expect(await contar("select count(*) as n from estadia where id = $1", [perdida.id])).toBe(0);
      expect(
        await contar("select count(*) as n from pacto_de_precio where estadia_id = $1", [
          perdida.id,
        ]),
      ).toBe(0);
    });

    it("dos pactos a la vez sobre la misma estadía dejan un solo juego de renglones", async () => {
      const e = await estadia();
      const r = await Promise.all([
        casos.pactarPrecio(m.ctx(), aMano(e.id, "100")),
        casos.pactarPrecio(m.ctx(), aMano(e.id, "200")),
      ]);
      expect(r.map(error).sort()).toEqual(["SIN_NOCHES_SIN_PRECIO", null].sort());
      expect((await vigentes(e.id)).length).toBe(3);
    });

    it("dos ajustes a la vez sobre el mismo renglón: uno pasa y el otro recibe VERSION_DESACTUALIZADA", async () => {
      const e = await estadia();
      const r = valor(await casos.pactarPrecio(m.ctx(), aMano(e.id)));
      const ajuste = (importe: string) => ({
        id: id(),
        estadiaId: e.id,
        cambios: [{ renglonId: r.renglones[0]?.id as string, importe }],
        motivo: "Acuerdo",
      });
      const dos = await Promise.all([
        casos.ajustarPrecio(m.ctx(), ajuste("10")),
        casos.ajustarPrecio(m.ctx(), ajuste("20")),
      ]);
      expect(dos.map(error).sort()).toEqual(["VERSION_DESACTUALIZADA", null].sort());
      expect((await vigentes(e.id)).length).toBe(3);
    });

    it("pactar y cancelar a la vez nunca deja renglones vigentes en una cancelada", async () => {
      for (let vuelta = 0; vuelta < 5; vuelta += 1) {
        const e = await estadia();
        const [p, c] = await Promise.all([
          casos.pactarPrecio(m.ctx(), aMano(e.id)),
          casos.cancelarEstadia(m.ctx(), { estadiaId: e.id, motivo: "Se arrepintió" }),
        ]);
        expect(c.ok).toBe(true);
        if (!p.ok) expect(p.error).toBe("ESTADIA_CERRADA");
        expect(await vigentes(e.id)).toEqual([]);
      }
    });
  });

  describe("los cambios de la estadía", () => {
    const conPrecio = async (parcial: Partial<PedidoDeCrear> = {}) => {
      const e = await estadia(parcial);
      valor(await casos.pactarPrecio(m.ctx(), aMano(e.id)));
      return valor(await consultas.verEstadia(m.ctx(), { estadiaId: e.id })).estadia;
    };

    it("reprogramar anula las noches que salen; las nuevas quedan sin precio", async () => {
      const e = await conPrecio();
      valor(
        await casos.reprogramarEstadia(m.ctx(), {
          estadiaId: e.id,
          versionEsperada: e.version,
          habitacionId: e.habitacionId,
          entrada: dia(6),
          salida: dia(10),
        }),
      );
      expect((await vigentes(e.id)).map((x) => x.noche)).toEqual([dia(6), dia(7)]);
      expect(await anulados(e.id)).toEqual([{ noche: dia(5), motivo: "REPROGRAMADA" }]);
    });

    it("cancelar y «No se presentó» anulan todo en la misma transacción", async () => {
      const c = await conPrecio();
      valor(await casos.cancelarEstadia(m.ctx(), { estadiaId: c.id, motivo: "Enfermedad" }));
      expect((await anulados(c.id)).map((a) => a.motivo)).toEqual(
        Array.from({ length: 3 }, () => "ESTADIA_CANCELADA"),
      );
      const n = await conPrecio({ entrada: dia(0), salida: dia(3) });
      valor(await casos.marcarNoShow(m.ctx(), { estadiaId: n.id }));
      expect(await vigentes(n.id)).toEqual([]);
      expect(error(await casos.pactarPrecio(m.ctx(), aMano(n.id)))).toBe("ESTADIA_CERRADA");
    });

    const marcadas = (estadiaId: string) =>
      dueno
        .query<{
          noche: string;
        }>(
          "select noche::text from renglon_pactado where estadia_id = $1 and estado = 'VIGENTE' and no_dormida_por_pacto_id is not null order by noche",
          [estadiaId],
        )
        .then((r) => r.rows.map((x) => x.noche));
    const total = async (estadiaId: string) =>
      valor(await consultas.precioDeLaEstadia(m.ctx(), { estadiaId })).total;
    const enCasa = async () => {
      const e = await conPrecio({ entrada: dia(0), salida: dia(3) });
      valor(await casos.registrarEntrada(m.ctx(), { estadiaId: e.id }));
      return valor(await consultas.verEstadia(m.ctx(), { estadiaId: e.id })).estadia;
    };
    const acortarA = async (
      e: Awaited<ReturnType<typeof enCasa>>,
      salida: string,
    ): Promise<void> => {
      const actual = valor(await consultas.verEstadia(m.ctx(), { estadiaId: e.id })).estadia;
      valor(
        await casos.reprogramarEstadia(m.ctx(), {
          estadiaId: e.id,
          versionEsperada: actual.version,
          habitacionId: e.habitacionId,
          entrada: e.entrada,
          salida,
        }),
      );
    };

    it("la salida anticipada sigue cobrando las noches que no se duermen, marcadas, y el total no cambia", async () => {
      const e = await enCasa();
      const salida = valor(await salirIgual(casos, m.ctx(), e.id));
      expect(salida.nochesLiberadas).toBe(2);
      expect((await vigentes(e.id)).map((x) => x.noche)).toEqual([dia(0), dia(1), dia(2)]);
      expect(await marcadas(e.id)).toEqual([dia(1), dia(2)]);
      expect(await anulados(e.id)).toEqual([]);
      expect(await total(e.id)).toBe("100.00");
      // Repetir la salida no marca ni audita de nuevo.
      expect(valor(await salirIgual(casos, m.ctx(), e.id)).yaEstaba).toBe(true);
      expect(await auditorias("NOCHES_NO_DORMIDAS_A_COBRAR", e.id)).toBe(1);
    });

    it("ajustar el precio de una noche no dormida conserva la marca: la copia nace marcada", async () => {
      const e = await enCasa();
      valor(await salirIgual(casos, m.ctx(), e.id));
      const noDormida = valor(
        await consultas.precioDeLaEstadia(m.ctx(), { estadiaId: e.id }),
      ).renglones.find((r) => r.noche === dia(2));
      const ajuste = {
        id: id(),
        estadiaId: e.id,
        cambios: [{ renglonId: noDormida?.id as string, importe: "10" }],
        motivo: "Acuerdo",
      };
      expect(valor(await casos.ajustarPrecio(m.ctx(), ajuste)).total).toBe("76.66");
      expect(valor(await casos.ajustarPrecio(m.ctx(), ajuste)).yaEstaba).toBe(true);
      expect(await marcadas(e.id)).toEqual([dia(1), dia(2)]);
    });

    it("dos salidas a la vez marcan las noches una sola vez", async () => {
      const e = await enCasa();
      const dos = await Promise.all([
        salirIgual(casos, m.ctx(), e.id),
        salirIgual(casos, m.ctx(), e.id),
      ]);
      expect(dos.map(error)).toEqual([null, null]);
      expect(await auditorias("NOCHES_NO_DORMIDAS_A_COBRAR", e.id)).toBe(1);
      expect(await marcadas(e.id)).toEqual([dia(1), dia(2)]);
    });

    it("acortar con el huésped adentro es una salida anticipada, y si se vuelve a alargar las noches se duermen al mismo precio", async () => {
      const e = await enCasa();
      await acortarA(e, dia(1));
      expect(await marcadas(e.id)).toEqual([dia(1), dia(2)]);
      expect(await anulados(e.id)).toEqual([]);
      expect(await total(e.id)).toBe("100.00");
      await acortarA(e, dia(2));
      expect(await marcadas(e.id)).toEqual([dia(2)]);
      expect(await anulados(e.id)).toEqual([{ noche: dia(1), motivo: "REPROGRAMADA" }]);
      expect((await vigentes(e.id)).map((x) => x.importe)).toEqual(["33.33", "33.33", "33.34"]);
      await acortarA(e, dia(3));
      expect(await marcadas(e.id)).toEqual([]);
      expect(await total(e.id)).toBe("100.00");
    });
  });

  describe("la noche sin cargo es una cortesía", () => {
    const hechoPor = async (clave: string) =>
      (
        await dueno.query<{ p: string }>(
          "select hecho_por as p from pacto_de_precio where id = $1",
          [clave],
        )
      ).rows[0]?.p;
    const nochesDe = async (persona: string | undefined) =>
      valor(await consultas.cortesiasPorUsuarioYDia(m.ctx(), { desde: dia(-2), hasta: dia(1) }))
        .filter((c) => c.personaId === persona)
        .reduce((n, c) => n + c.noches, 0);

    it("tiene permiso propio: un total en cero pide el de cortesía y no el de ajustar", () => {
      const cero = {
        id: id(),
        modo: "MANUAL" as const,
        productoId: id(),
        total: "0.00",
        motivoDeCortesia: "x",
        noche: null,
        motivo: null,
        visto: null,
      };
      expect(accionDelPrecio(cero)).toBe("estadias.dar_cortesia");
      expect(accionDelPrecio({ ...cero, total: "0.01" })).toBe("estadias.ajustar_precio");
    });

    it("recepción no la da; administración sí, con motivo, y queda en el reporte por persona y día una sola vez", async () => {
      const administracion = await sumarPersonaDeReservas(dueno, m, "ADMINISTRADOR");
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      const e = await estadia();
      const clave = id();
      const gratis = { ...aMano(e.id, "0", clave), motivoDeCortesia: "Aniversario" };
      expect(error(await casos.pactarPrecio(operador(), gratis))).toBe("SIN_PERMISO");
      expect(error(await casos.pactarPrecio(administracion(), aMano(e.id, "0")))).toBe(
        "CORTESIA_SIN_MOTIVO",
      );
      expect(
        error(
          await casos.pactarPrecio(administracion(), {
            ...aMano(e.id),
            motivoDeCortesia: "Aniversario",
          }),
        ),
      ).toBe("MOTIVO_INVALIDO");
      valor(await casos.pactarPrecio(administracion(), gratis));
      expect(valor(await casos.pactarPrecio(administracion(), gratis)).yaEstaba).toBe(true);
      expect(await nochesDe(await hechoPor(clave))).toBe(3);
      expect(
        error(
          await consultas.cortesiasPorUsuarioYDia(operador(), { desde: dia(-2), hasta: dia(1) }),
        ),
      ).toBe("SIN_PERMISO");
      expect(
        error(await consultas.cortesiasPorUsuarioYDia(m.ctx(), { desde: dia(1), hasta: dia(0) })),
      ).toBe("FECHAS_INVERTIDAS");
      expect(
        valor(
          await consultas.cortesiasPorUsuarioYDia(otra.ctx(), { desde: dia(-2), hasta: dia(1) }),
        ),
      ).toEqual([]);
    });

    it("el reporte cuenta noches, no conceptos: una noche con dos conceptos regalados es una", async () => {
      const antes = await nochesDe(m.persona);
      const e = await estadia();
      const r = valor(await casos.pactarPrecio(m.ctx(), aMano(e.id)));
      const cochera = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Cochera") });
      // Un segundo concepto en una noche, como el que deja una tarifa con adicionales.
      const conCochera = async (renglonId: string | undefined) =>
        dueno.query(
          `insert into renglon_pactado (empresa_id, sucursal_id, estadia_id, pacto_id, noche, producto_id, clave_de_ocupacion, cantidad, importe, origen, estado)
         select empresa_id, sucursal_id, estadia_id, pacto_id, noche, $2, 'ADULTO', 1, 1, 'MANUAL', 'VIGENTE' from renglon_pactado where id = $1`,
          [renglonId, cochera],
        );
      /** Regala la noche entera (sus dos conceptos) y devuelve cuántas noches suma el reporte. */
      const regalar = async (primera: (typeof r.renglones)[number] | undefined) => {
        await conCochera(primera?.id);
        const deLaNoche = (
          await dueno.query<{ id: string }>(
            "select id from renglon_pactado where estadia_id = $1 and noche = $2 and estado = 'VIGENTE'",
            [e.id, primera?.noche],
          )
        ).rows;
        expect(deLaNoche).toHaveLength(2);
        valor(
          await casos.ajustarPrecio(m.ctx(), {
            id: id(),
            estadiaId: e.id,
            cambios: deLaNoche.map((f) => ({
              renglonId: f.id,
              importe: "0",
              motivoDeCortesia: "Aniversario",
            })),
            motivo: "Aniversario",
          }),
        );
        return (await nochesDe(m.persona)) - antes;
      };
      expect(await regalar(r.renglones[0])).toBe(1);
      expect(await regalar(r.renglones[1])).toBe(2);
    });

    it("la noche de la cortesía entra en la huella y en el alta no se acepta", async () => {
      const e = await estadia();
      const gratis = {
        id: id(),
        estadiaId: e.id,
        noche: dia(6),
        total: "0",
        motivoDeCortesia: "x",
      };
      expect(error(await casos.pactarPrecio(m.ctx(), { ...gratis, total: "1" }))).toBe(
        "IMPORTE_INVALIDO",
      );
      expect(error(await casos.pactarPrecio(m.ctx(), { ...gratis, noche: "ayer" }))).toBe(
        "FECHA_INVALIDA",
      );
      const conProducto = { ...gratis, productoId: alojamiento };
      expect(valor(await casos.pactarPrecio(m.ctx(), conProducto)).yaEstaba).toBe(false);
      expect(valor(await casos.pactarPrecio(m.ctx(), conProducto)).yaEstaba).toBe(true);
      expect(error(await casos.pactarPrecio(m.ctx(), { ...conProducto, noche: dia(7) }))).toBe(
        "CLAVE_REUTILIZADA",
      );
      expect((await vigentes(e.id)).map((r) => r.noche)).toEqual([dia(6)]);
      const h = await habitacion();
      const alta = pedido(h.habitacion, { precio: conProducto });
      expect(error(await casos.crearEstadia(m.ctx(), alta))).toBe("IDENTIFICADOR_INVALIDO");
    });

    it("ajustar una noche a cero cuenta como cortesía de quien ajustó", async () => {
      const administracion = await sumarPersonaDeReservas(dueno, m, "ADMINISTRADOR");
      const e = await estadia();
      const r = valor(await casos.pactarPrecio(m.ctx(), aMano(e.id)));
      const clave = id();
      valor(
        await casos.ajustarPrecio(administracion(), {
          id: clave,
          estadiaId: e.id,
          cambios: [
            {
              renglonId: r.renglones[0]?.id as string,
              importe: "0",
              motivoDeCortesia: "Ruido en la habitación",
            },
          ],
          motivo: "Compensación",
        }),
      );
      expect(await nochesDe(await hechoPor(clave))).toBe(1);
    });

    it("con ajustar precio pero sin dar cortesía no se puede editar una noche a cero, ni mezclada con otro cambio: SIN_PERMISO y no cambia nada", async () => {
      const soloAjustar = await personaConRolPropio(dueno, {
        empresa: m.empresa,
        sucursal: m.sucursal,
        acciones: ["estadias.ajustar_precio"],
        ahora: ahoraDeLaCorrida(),
      });
      const e = await estadia();
      const r = valor(await casos.pactarPrecio(m.ctx(), aMano(e.id)));
      const antes = await vigentes(e.id);
      const aCero = {
        renglonId: r.renglones[0]?.id as string,
        importe: "0",
        motivoDeCortesia: "Aniversario",
      };
      const otroCambio = { renglonId: r.renglones[1]?.id as string, importe: "10" };
      for (const cambios of [[aCero], [aCero, otroCambio]]) {
        const pedidoDeAjuste = { id: id(), estadiaId: e.id, cambios, motivo: "Compensación" };
        expect(error(await casos.ajustarPrecio(soloAjustar, pedidoDeAjuste))).toBe("SIN_PERMISO");
      }
      expect(await vigentes(e.id)).toEqual(antes);
      expect(await auditorias("PRECIO_AJUSTADO", e.id)).toBe(0);
      // El rol sí ajusta: lo que le falta es solo la cortesía.
      const sinCero = { id: id(), estadiaId: e.id, cambios: [otroCambio], motivo: "Compensación" };
      valor(await casos.ajustarPrecio(soloAjustar, sinCero));
    });
  });

  describe("una noche que da cero no se pacta a la tarifa (DEC-RES-090)", () => {
    /** Una tarifa con un valor por tramo (`[desde, hasta)` en días desde hoy). */
    const tarifaPorTramos = async (
      tipo: string,
      tramos: readonly (readonly [number, number, string])[],
    ): Promise<string> => {
      const t = valor(
        await tarifas.crearTarifa(m.ctx(), {
          id: id(),
          sucursalId: m.sucursal,
          nombre: nombreUnico("Rack"),
          unidadDeCobro: "UNIDAD_NOCHE",
          redondeo: "100",
          conceptoBase: { id: id(), productoId: alojamiento, cobro: "POR_CANTIDAD_DE_ADULTOS" },
        }),
      ).tarifa;
      let version = t.version;
      for (const [desde, hasta, importe] of tramos) {
        const p = valor(
          await tarifas.agregarPeriodo(m.ctx(), {
            id: id(),
            tarifaId: t.id,
            versionEsperada: version,
            desde: dia(desde),
            hasta: dia(hasta),
          }),
        );
        version = valor(
          await tarifas.cargarValores(m.ctx(), {
            tarifaId: t.id,
            versionEsperada: p.tarifa.version,
            valores: [
              {
                id: id(),
                periodoId: p.periodo.id,
                categoriaId: tipo,
                productoId: alojamiento,
                clave: "ADULTOS",
                adultos: 2,
                importe,
              },
            ],
          }),
        ).tarifa.version;
      }
      return t.id;
    };
    /** Una estadía de tres noches (días 5 a 7) con la del día 6 cargada en cero en la tarifa. */
    const conUnaNocheEnCero = async () => {
      const h = await habitacion();
      const tarifaId = await tarifaPorTramos(h.tipo, [
        [0, 6, "70000"],
        [6, 7, "0"],
        [7, 60, "70000"],
      ]);
      const p = pedido(h.habitacion);
      return { pedido: p, tarifaId };
    };
    const conEstadia = async () => {
      const c = await conUnaNocheEnCero();
      const e = valor(await casos.crearEstadia(m.ctx(), c.pedido)).estadia;
      return { estadiaId: e.id, tarifaId: c.tarifaId };
    };
    const PAGAS = [
      { noche: dia(5), importe: "70000.00", origen: "TARIFA" },
      { noche: dia(7), importe: "70000.00", origen: "TARIFA" },
    ];

    it("pacta las que cobran y deja sin precio la que da cero; repetir no suma y otra empresa no la toca", async () => {
      const { estadiaId, tarifaId } = await conEstadia();
      const pacto = { id: id(), estadiaId, tarifaId };
      expect(error(await casos.pactarPrecio(otra.ctx(), pacto))).toBe("ESTADIA_NO_ENCONTRADA");
      expect(valor(await casos.pactarPrecio(m.ctx(), pacto)).total).toBe("140000.00");
      expect(valor(await casos.pactarPrecio(m.ctx(), pacto)).yaEstaba).toBe(true);
      expect(await vigentes(estadiaId)).toEqual(PAGAS);
      expect(await auditorias("PRECIO_PACTADO", estadiaId)).toBe(1);
    });

    it("la noche que quedó sin precio se regala solo con la cortesía: con permiso y motivo", async () => {
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      const { estadiaId, tarifaId } = await conEstadia();
      valor(await casos.pactarPrecio(m.ctx(), { id: id(), estadiaId, tarifaId }));
      const gratis = { ...aMano(estadiaId, "0"), motivoDeCortesia: "Aniversario" };
      expect(error(await casos.pactarPrecio(operador(), gratis))).toBe("SIN_PERMISO");
      expect(error(await casos.pactarPrecio(m.ctx(), aMano(estadiaId, "0")))).toBe(
        "CORTESIA_SIN_MOTIVO",
      );
      expect(await vigentes(estadiaId)).toEqual(PAGAS);
      valor(await casos.pactarPrecio(m.ctx(), gratis));
      expect((await vigentes(estadiaId)).map((r) => [r.noche, r.importe])).toEqual([
        [dia(5), "70000.00"],
        [dia(6), "0.00"],
        [dia(7), "70000.00"],
      ]);
    });

    it("dos pactos a la vez: uno pacta las que cobran y el otro no escribe la de cero", async () => {
      const { estadiaId, tarifaId } = await conEstadia();
      const dos = await Promise.all(
        [id(), id()].map((clave) =>
          casos.pactarPrecio(m.ctx(), { id: clave, estadiaId, tarifaId }),
        ),
      );
      expect(dos.map(error).sort()).toEqual(["CORTESIA_SIN_MOTIVO", null].sort());
      expect(await vigentes(estadiaId)).toEqual(PAGAS);
    });

    it.each([
      ["PORCENTAJE", "-100"],
      ["REEMPLAZO", "0"],
    ])(
      "una regla %s %s que deja la noche en cero también la deja sin precio",
      async (tipo, importe) => {
        const h = await habitacion();
        const tarifaId = await tarifaPorTramos(h.tipo, [[0, 60, "70000"]]);
        const { version, periodo } = (
          await dueno.query<{ version: number; periodo: string }>(
            "select t.version, p.id as periodo from tarifa t join periodo_de_tarifa p on p.tarifa_id = t.id where t.id = $1",
            [tarifaId],
          )
        ).rows[0] as { version: number; periodo: string };
        // 1 = lunes … 7 = domingo.
        const delDiaSeis = new Date(`${dia(6)}T00:00:00Z`).getUTCDay() || 7;
        valor(
          await tarifas.cargarRegla(m.ctx(), {
            id: id(),
            tarifaId,
            versionEsperada: version,
            periodoId: periodo,
            cuando: "DIA_DE_SEMANA",
            diaDeSemana: delDiaSeis,
            productoId: alojamiento,
            // Un reemplazo es un precio: dice a qué tipo de habitación y ocupación.
            ...(tipo === "REEMPLAZO"
              ? { categoriaId: h.tipo, clave: "ADULTOS", adultos: 2 }
              : { categoriaId: null, clave: null, adultos: null }),
            tipo,
            valor: importe,
          }),
        );
        const e = valor(await casos.crearEstadia(m.ctx(), pedido(h.habitacion))).estadia;
        valor(await casos.pactarPrecio(m.ctx(), { id: id(), estadiaId: e.id, tarifaId }));
        expect((await vigentes(e.id)).map((r) => r.noche)).toEqual([dia(5), dia(7)]);
      },
    );

    it("en el alta se guarda la reserva con esa noche sin precio", async () => {
      const c = await conUnaNocheEnCero();
      const precio = { id: id(), tarifaId: c.tarifaId };
      const e = valor(await casos.crearEstadia(m.ctx(), { ...c.pedido, precio })).estadia;
      expect(await vigentes(e.id)).toEqual(PAGAS);
      expect(valor(await casos.crearEstadia(m.ctx(), { ...c.pedido, precio })).yaExistia).toBe(
        true,
      );
    });

    it("si ninguna noche cobra no se pacta nada, ni en el alta: ni estadía ni precio", async () => {
      const h = await habitacion();
      const tarifaId = await tarifaPorTramos(h.tipo, [[0, 60, "0"]]);
      const conPrecio = pedido(h.habitacion, { precio: { id: id(), tarifaId } });
      expect(error(await casos.crearEstadia(m.ctx(), conPrecio))).toBe("CORTESIA_SIN_MOTIVO");
      expect(await contar("select count(*) as n from estadia where id = $1", [conPrecio.id])).toBe(
        0,
      );
      const e = valor(await casos.crearEstadia(m.ctx(), pedido(h.habitacion))).estadia;
      expect(
        error(await casos.pactarPrecio(m.ctx(), { id: id(), estadiaId: e.id, tarifaId })),
      ).toBe("CORTESIA_SIN_MOTIVO");
      expect(await vigentes(e.id)).toEqual([]);
      expect(await auditorias("PRECIO_PACTADO", e.id)).toBe(0);
    });

    it("«Copiar» no copia una noche en cero: ni la regalada ni la que quedó sin precio", async () => {
      const { estadiaId, tarifaId } = await conEstadia();
      valor(await casos.pactarPrecio(m.ctx(), { id: id(), estadiaId, tarifaId }));
      expect(
        error(await casos.copiarPrecioPactado(m.ctx(), { id: id(), estadiaId, noche: dia(6) })),
      ).toBe("NOCHE_SIN_PRECIO_DE_ORIGEN");
      // Ya regalada (día 6) y con una noche libre (se quita el día 7): tampoco se copia la de cero.
      const gratis = { ...aMano(estadiaId, "0"), motivoDeCortesia: "Aniversario" };
      const regalada = valor(await casos.pactarPrecio(m.ctx(), gratis));
      const septima = regalada.renglones.find((r) => r.noche === dia(7))?.id as string;
      valor(
        await casos.quitarRenglones(m.ctx(), {
          id: id(),
          estadiaId,
          renglonIds: [septima],
          motivo: "Prueba",
        }),
      );
      expect(
        error(await casos.copiarPrecioPactado(m.ctx(), { id: id(), estadiaId, noche: dia(6) })),
      ).toBe("NOCHE_SIN_PRECIO_DE_ORIGEN");
      expect((await vigentes(estadiaId)).map((r) => r.noche)).toEqual([dia(5), dia(6)]);
    });
  });

  describe("atomicidad y aislamiento", () => {
    it("si la auditoría del precio falla no queda ni la estadía ni el precio", async () => {
      const h = await habitacion();
      const p = pedido(h.habitacion, { precio: { id: id(), productoId: alojamiento, total: "1" } });
      fallos.auditoria = true;
      try {
        await expect(casos.crearEstadia(m.ctx(), p)).rejects.toThrow("falla de la auditoría");
      } finally {
        fallos.auditoria = false;
      }
      expect(await contar("select count(*) as n from estadia where id = $1", [p.id])).toBe(0);
      expect(
        await contar("select count(*) as n from pacto_de_precio where estadia_id = $1", [p.id]),
      ).toBe(0);
    });

    it("otra empresa no pacta, no ve ni ajusta el precio de una estadía ajena", async () => {
      const e = await estadia();
      const r = valor(await casos.pactarPrecio(m.ctx(), aMano(e.id)));
      expect(error(await consultas.precioDeLaEstadia(otra.ctx(), { estadiaId: e.id }))).toBe(
        "ESTADIA_NO_ENCONTRADA",
      );
      expect(
        error(
          await casos.quitarRenglones(otra.ctx(), {
            id: id(),
            estadiaId: e.id,
            renglonIds: [r.renglones[0]?.id as string],
            motivo: "Ajeno",
          }),
        ),
      ).toBe("ESTADIA_NO_ENCONTRADA");
      expect((await vigentes(e.id)).length).toBe(3);
    });

    it("la consulta da el total de cada noche y deja sin precio las que se quitaron; con importe suelto no hay noches", async () => {
      const e = await estadia();
      valor(await casos.pactarPrecio(m.ctx(), aMano(e.id, "90000")));
      const ver = async () =>
        valor(await consultas.precioDeLaEstadia(m.ctx(), { estadiaId: e.id }));
      const primera = (await ver()).renglones.find((r) => r.noche === dia(5));
      valor(
        await casos.quitarRenglones(m.ctx(), {
          id: id(),
          estadiaId: e.id,
          renglonIds: [primera?.id as string],
          motivo: "Prueba",
        }),
      );
      expect((await ver()).noches).toEqual([
        { noche: dia(5), total: null, regalable: true },
        { noche: dia(6), total: "30000.00", regalable: true },
        { noche: dia(7), total: "30000.00", regalable: true },
      ]);
      expect((await ver()).total).toBe("60000.00");
      // El borde: un centavo se puede regalar; «0.00», no.
      const chica = await estadia();
      valor(await casos.pactarPrecio(m.ctx(), aMano(chica.id, "0.03")));
      const gratis = await estadia();
      const enCero = { ...aMano(gratis.id, "0"), motivoDeCortesia: "Borde" };
      valor(await casos.pactarPrecio(m.ctx(), enCero));
      for (const [estadiaId, total, regalable] of [
        [chica.id, "0.01", true],
        [gratis.id, "0.00", false],
      ] as const) {
        const { noches } = valor(await consultas.precioDeLaEstadia(m.ctx(), { estadiaId }));
        expect(noches.map((n) => [n.total, n.regalable])).toEqual([
          [total, regalable],
          [total, regalable],
          [total, regalable],
        ]);
      }
      const suelta = await estadia({ importePactado: "1000" });
      const precio = valor(await consultas.precioDeLaEstadia(m.ctx(), { estadiaId: suelta.id }));
      expect(precio).toMatchObject({ noches: [], total: "1000.00" });
    });

    it("el precio es el mismo con cualquier zona horaria de la máquina", async () => {
      const antes = process.env["TZ"];
      try {
        const repartos: string[][] = [];
        for (const zona of ["UTC", "Asia/Tokyo"]) {
          process.env["TZ"] = zona;
          const e = await estadia();
          valor(await casos.pactarPrecio(m.ctx(ahoraDeLaCorrida()), aMano(e.id)));
          repartos.push((await vigentes(e.id)).map((x) => `${x.noche}=${x.importe}`));
        }
        expect(repartos[0]).toEqual(repartos[1]);
      } finally {
        if (antes === undefined) delete process.env["TZ"];
        else process.env["TZ"] = antes;
      }
    });
  });
});
