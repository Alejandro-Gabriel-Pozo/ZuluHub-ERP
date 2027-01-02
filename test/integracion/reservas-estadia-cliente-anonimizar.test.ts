import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { TransaccionesDePostgres } from "../../src/adaptadores/postgres/transacciones";
import { armarAnonimizacionDePartesEnTx } from "../../src/composicion/anonimizacion-de-partes";
import { armarLecturasDeLaVentaSaldada } from "../../src/composicion/saldado-de-ventas";
import { REGLAS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import {
  crearCasosDeUsoDeClientes,
  crearRepositoriosDeClientes,
  type CopiasDePartes,
  type RepositoriosDeClientes,
} from "../../src/modulos/clientes/publico";
import type { Capacidad } from "../../src/modulos/reservas/publico";
import { ESTADIA_ANONIMIZADA_TEXTO } from "../../src/modulos/reservas/dominio/estadias";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba, cuitUnico, type TxDePrueba } from "./entorno";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";

/**
 * Anonimizar un cliente vacía las copias de datos personales de sus estadías (Reservas, migración 0178), con el caso de uso REAL de Clientes y la composición real: las estadías vinculadas
 * (abiertas y cerradas) quedan sin titular, teléfono, correo, documento ni nota y con `anonimizada_en`; las de otra parte, las sin vínculo y las de otra empresa no se tocan; repetir no cambia
 * nada; es todo o nada con la anonimización de la parte; y tener estadías no impide anonimizar. Previene: dejar el nombre, el teléfono o el documento de una persona anonimizada vivos
 * en una estadía, y una anonimización a medias.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

const id = (): string => randomUUID();
const dia = (desplazamiento: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), desplazamiento);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};
const DOBLE: Capacidad = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 2,
  maximoCamasExtra: 1,
  maximoCunas: 1,
};
const MOTIVO = "PEDIDO_DEL_TITULAR";
const PERSONALES = ["titular", "telefono", "email", "documento_tipo", "documento_numero", "nota"];

type TxConClientes = TxDePrueba &
  RepositoriosDeClientes &
  ReturnType<typeof armarAnonimizacionDePartesEnTx>;

describe.skipIf(base === null)("reservas: anonimizar el cliente de una estadía", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entornoReservas: ReturnType<typeof crearEntornoDeReservas>;
  let entornoClientes: TransaccionesDePostgres<TxConClientes>;
  let dueno: pg.Client;
  let reservas: ReturnType<typeof armarCasosDeReservas>;
  let clientes: ReturnType<typeof crearCasosDeUsoDeClientes>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  const fallos = { despuesDelPasoDeReservas: false };

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entornoReservas = crearEntornoDeReservas(propia.base, 8);
    // La composición REAL de la anonimización (con el paso de reservas); solo se le puede inyectar un fallo DESPUÉS de que reservas ya vació sus estadías.
    entornoClientes = crearEntornoDePrueba(propia.base, 8, (tx) => {
      const real = armarAnonimizacionDePartesEnTx(
        tx.db,
        armarLecturasDeLaVentaSaldada(tx.db),
      ).anonimizacionDePartes;
      return {
        ...tx,
        ...crearRepositoriosDeClientes(tx.db),
        anonimizacionDePartes: {
          ...real,
          copias: {
            async anonimizarCopiasEnTx(
              ...pedido: Parameters<CopiasDePartes["anonimizarCopiasEnTx"]>
            ) {
              const r = await real.copias.anonimizarCopiasEnTx(...pedido);
              if (fallos.despuesDelPasoDeReservas) {
                throw new Error("falla después del paso de reservas");
              }
              return r;
            },
          },
        },
      };
    }) as unknown as TransaccionesDePostgres<TxConClientes>;
    reservas = armarCasosDeReservas(entornoReservas);
    clientes = crearCasosDeUsoDeClientes({
      transacciones: entornoClientes,
      reglas: REGLAS_DE_EMPRESA,
    });
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno);
    otra = await crearMundoDeReservas(entornoBase, dueno);
  });
  afterAll(async () => {
    await dueno.end();
    await entornoClientes.cerrar();
    await entornoReservas.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const filas = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await dueno.query<T>(texto, p)).rows;
  const valor = <T, E>(r: Resultado<T, E>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  };

  /** Un cliente (parte) creado por el caso de uso real de Clientes. */
  const cliente = async (mundo: MundoDeReservas = m): Promise<string> =>
    valor(
      await clientes.crearParte(mundo.ctx(), {
        idempotencia: id(),
        naturaleza: "JURIDICA",
        nombre: nombreUnico("Cliente"),
        documento: { tipo: "CUIT", numero: cuitUnico() },
        roles: ["CUSTOMER"],
      }),
    ).parteId;
  const estadia = async (mundo: MundoDeReservas = m) => {
    const t = valor(
      await reservas.crearTipoDeHabitacion(mundo.ctx(), {
        id: id(),
        sucursalId: mundo.sucursal,
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      }),
    ).tipo.id;
    const hab = valor(
      await reservas.crearHabitacion(mundo.ctx(), {
        id: id(),
        sucursalId: mundo.sucursal,
        nombre: nombreUnico("Hab"),
        tipoId: t,
      }),
    ).habitacion.id;
    return valor(
      await reservas.crearEstadia(mundo.ctx(), {
        id: id(),
        habitacionId: hab,
        entrada: dia(5),
        salida: dia(8),
        titular: "Ana Pérez",
        telefono: "+54 299 123-4567",
        email: "ana@ejemplo.com",
        documentoTipo: "DNI",
        documentoNumero: "30123456",
        adultos: 2,
        menores: 0,
        nota: "Pide cuna",
      }),
    ).estadia;
  };
  const vincular = async (mundo: MundoDeReservas, estadiaId: string, parteId: string) =>
    valor(await reservas.vincularEstadiaConCliente(mundo.ctx(), { estadiaId, parteId }));
  const anonimizar = (parteId: string, mundo: MundoDeReservas = m) =>
    clientes.anonimizarParte(mundo.ctx(), { parteId, motivo: MOTIVO });
  const fila = async (estadiaId: string) =>
    (await filas("select * from estadia where id = $1", [estadiaId]))[0] as Record<string, unknown>;
  /** Las filas leídas de a una (un solo cliente de la base: no se piden dos lecturas a la vez). */
  const fotos = async (estadias: readonly { id: string }[]): Promise<string[]> => {
    const lista: string[] = [];
    for (const e of estadias) lista.push(JSON.stringify(await fila(e.id)));
    return lista;
  };
  const estadoDeLaParte = async (parteId: string) =>
    (await filas<{ estado: string }>("select estado from parte where id = $1", [parteId]))[0]
      ?.estado;

  const ESTADIA_INTACTA = {
    titular: "Ana Pérez",
    telefono: "+54 299 123-4567",
    email: "ana@ejemplo.com",
    documento_tipo: "DNI",
    documento_numero: "30123456",
    nota: "Pide cuna",
    anonimizada_en: null,
  };
  const intacta = async (estadiaId: string) =>
    expect(await fila(estadiaId)).toMatchObject(ESTADIA_INTACTA);

  it("el texto fijo de la anonimización es el mismo que repite la base en estadia_anonimizada_ck", async () => {
    const [restriccion] = await filas<{ definicion: string }>(
      `select pg_get_constraintdef(oid) as definicion from pg_constraint where conname = 'estadia_anonimizada_ck'`,
    );
    expect(restriccion?.definicion).toContain(`titular = '${ESTADIA_ANONIMIZADA_TEXTO}'::text`);
    expect(ESTADIA_ANONIMIZADA_TEXTO).toBe("Anonimizado");
  });

  it("vacía también las consultas de ese cliente: las abiertas quedan descartadas, y las de otros no se tocan", async () => {
    const parte = await cliente();
    const consulta = async (nombre: string, telefono: string): Promise<string> => {
      const consultaId = id();
      valor(
        await reservas.cargarConsulta(m.ctx(), {
          id: consultaId,
          sucursalId: m.sucursal,
          nombre,
          telefono,
          entrada: dia(5),
          salida: dia(8),
          adultos: 2,
          menores: 0,
          mensaje: "Con cuna",
        }),
      );
      return consultaId;
    };
    const suya = await consulta("Rita Paz", "299 555 0909");
    await dueno.query("update consulta set parte_id = $2 where id = $1", [suya, parte]);
    const ajena = await consulta("Otro Nombre", "299 555 0808");
    const leer = async (consultaId: string) =>
      (
        await filas(
          "select estado, nombre, telefono, email, mensaje, anonimizada_en is not null as vacia from consulta where id = $1",
          [consultaId],
        )
      )[0];

    valor(await anonimizar(parte));

    expect(await leer(suya)).toEqual({
      estado: "DESCARTADA",
      nombre: "Anonimizada",
      telefono: null,
      email: null,
      mensaje: null,
      vacia: true,
    });
    expect(await leer(ajena)).toMatchObject({
      estado: "NUEVA",
      nombre: "Otro Nombre",
      vacia: false,
    });
    expect(valor(await anonimizar(parte))).toEqual({ yaEstabaAnonimizada: true });
  });

  it("vacía las estadías vinculadas (abierta y cerrada) y no toca las de otra parte, las sin vínculo ni las de otra empresa; una parte con estadías no queda impedida", async () => {
    const parte = await cliente();
    const otraParte = await cliente();
    const abierta = await estadia();
    const cerrada = await estadia();
    const deOtraParte = await estadia();
    const sinVinculo = await estadia();
    const deOtraEmpresa = await estadia(otra);
    const parteDeOtraEmpresa = await cliente(otra);
    valor(await reservas.cancelarEstadia(m.ctx(), { estadiaId: cerrada.id, motivo: "Prueba" }));
    for (const e of [abierta, cerrada]) await vincular(m, e.id, parte);
    await vincular(m, deOtraParte.id, otraParte);
    await vincular(otra, deOtraEmpresa.id, parteDeOtraEmpresa);

    const antesDeLasAjenas = await fotos([deOtraParte, sinVinculo, deOtraEmpresa]);
    const rastro: { id: string; estado: unknown; entrada: unknown; salida: unknown }[] = [];
    for (const e of [abierta, cerrada]) {
      const f = await fila(e.id);
      rastro.push({ id: e.id, estado: f["estado"], entrada: f["entrada"], salida: f["salida"] });
    }

    expect(valor(await anonimizar(parte))).toEqual({ yaEstabaAnonimizada: false });
    expect(await estadoDeLaParte(parte)).toBe("ANONIMIZADA");

    for (const e of [abierta, cerrada]) {
      const f = await fila(e.id);
      expect(f["titular"]).toBe(ESTADIA_ANONIMIZADA_TEXTO);
      for (const campo of PERSONALES.filter((c) => c !== "titular")) expect(f[campo]).toBeNull();
      expect(f["anonimizada_en"]).toBeInstanceOf(Date);
      expect(f["parte_id"]).toBe(parte);
    }
    // El rastro de la estadía (estado, noches) no cambia.
    for (const r of rastro) {
      const f = await fila(r.id);
      expect([f["estado"], f["entrada"], f["salida"]]).toEqual([r.estado, r.entrada, r.salida]);
    }
    // Lo ajeno, intacto.
    expect(await fotos([deOtraParte, sinVinculo, deOtraEmpresa])).toEqual(antesDeLasAjenas);
    await intacta(deOtraParte.id);
    await intacta(sinVinculo.id);
    await intacta(deOtraEmpresa.id);
    expect(await estadoDeLaParte(otraParte)).toBe("ACTIVA");
  });

  it("repetir la anonimización (YA_ESTABA) no cambia nada ni falla, y el paso repetido no toca lo ya vaciado", async () => {
    const parte = await cliente();
    const e = await estadia();
    await vincular(m, e.id, parte);
    expect(valor(await anonimizar(parte)).yaEstabaAnonimizada).toBe(false);
    const despues = JSON.stringify(await fila(e.id));
    expect(valor(await anonimizar(parte))).toEqual({ yaEstabaAnonimizada: true });
    expect(JSON.stringify(await fila(e.id))).toBe(despues);
  });

  it("es todo o nada: si falla algo después del paso de reservas, ni la parte ni sus estadías quedan anonimizadas", async () => {
    const parte = await cliente();
    const e = await estadia();
    await vincular(m, e.id, parte);
    fallos.despuesDelPasoDeReservas = true;
    try {
      await expect(anonimizar(parte)).rejects.toThrow("falla después del paso de reservas");
    } finally {
      fallos.despuesDelPasoDeReservas = false;
    }
    expect(await estadoDeLaParte(parte)).toBe("ACTIVA");
    await intacta(e.id);
    // Sin la falla, anonimiza.
    expect(valor(await anonimizar(parte)).yaEstabaAnonimizada).toBe(false);
    expect((await fila(e.id))["titular"]).toBe(ESTADIA_ANONIMIZADA_TEXTO);
  });

  it("una parte sin estadías se anonimiza igual", async () => {
    const parte = await cliente();
    expect(valor(await anonimizar(parte)).yaEstabaAnonimizada).toBe(false);
    expect(await estadoDeLaParte(parte)).toBe("ANONIMIZADA");
  });
});
