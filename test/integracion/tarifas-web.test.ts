import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Respuesta } from "../../src/capacidades/experiencia/respuesta";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import {
  cambiarElEstadoDeLaTarifa,
  crearLaTarifa,
  editarLaTarifa,
  verLasTarifas,
  verLaTarifa,
  type DependenciasDeTarifasWeb,
} from "../../src/composicion/tarifas-web";
import {
  crearCasosDeUsoDeTarifas,
  crearConsultasDeTarifas,
} from "../../src/modulos/tarifas/publico";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { productoDeBase } from "./catalogo-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import {
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";

/**
 * La pantalla «Tarifas» (`tarifas-web.ts`, DEC-RES-077) contra una base real y los roles reales: lo que recibe (lista blanca), que repetir el alta con las mismas claves deja una sola, que la
 * versión vieja sale con «Otra persona cambió esta tarifa» sin pisar nada (también con dos personas a la vez), que la tarifa de otra sucursal u otra empresa sale como inexistente y que el
 * operador mira pero no cambia.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";
const REGLAS = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    reservas: { ...CATALOGO_DE_MODULOS.reservas, estado: "disponible" as const },
  },
  permisos: PERMISOS_DE_EMPRESA,
};

describe.skipIf(base === null)("tarifas de la web", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let d: DependenciasDeTarifasWeb;
  let a: MundoDeReservas;
  let b: MundoDeReservas;
  let norte: string;
  let alojamiento: string;
  let operador: () => ContextoOperativo;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 6);
    const casos = crearCasosDeUsoDeTarifas({ transacciones: entorno, reglas: REGLAS });
    const consultas = crearConsultasDeTarifas({ transacciones: entorno, reglas: REGLAS });
    d = {
      casosDeUso: () => casos,
      consultas: () => consultas,
      catalogo: () => ({ productosVendibles: () => Promise.resolve({ ok: true, valor: [] }) }),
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
    alojamiento = await productoDeBase(dueno, a.empresa, { nombre: nombreUnico("Alojamiento") });
    const deOperador = await sumarPersonaDeReservas(dueno, a, "OPERADOR");
    operador = () => deOperador();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const codigo = (r: Respuesta<unknown>) => (r.ok ? null : r.error.codigo);
  const dato = <T>(r: Respuesta<T>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${r.error.codigo}`);
    return r.dato;
  };
  const contar = async (texto: string, parametros: unknown[]) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const pedido = (nombre = nombreUnico("Rack")) => ({
    claveDeCreacion: randomUUID(),
    claveDelConcepto: randomUUID(),
    nombre,
    redondeo: "100",
    productoId: alojamiento,
    cobro: "POR_ARMADO",
  });
  const nueva = async (nombre?: string) =>
    dato(await crearLaTarifa(d, a.ctx(), a.sucursal, pedido(nombre))).tarifaId;

  it("el alta repetida con las mismas claves deja una sola tarifa; la lista entrega solo lo permitido", async () => {
    const p = pedido();
    const uno = dato(await crearLaTarifa(d, a.ctx(), a.sucursal, p));
    const dos = dato(await crearLaTarifa(d, a.ctx(), a.sucursal, p));
    expect([uno.yaExistia, dos.yaExistia, dos.tarifaId]).toEqual([false, true, uno.tarifaId]);
    expect(await contar("select count(*) as n from tarifa where nombre = $1", [p.nombre])).toBe(1);
    const fila = dato(await verLasTarifas(d, a.ctx(), a.sucursal)).tarifas.find(
      (t) => t.id === uno.tarifaId,
    );
    expect(fila).toEqual({
      id: uno.tarifaId,
      nombre: p.nombre,
      redondeo: "100",
      pausada: false,
      version: 1,
    });
  });

  it("un nombre repetido sale con su texto y no escribe", async () => {
    const nombre = nombreUnico("Repetida");
    await nueva(nombre);
    expect(codigo(await crearLaTarifa(d, a.ctx(), a.sucursal, pedido(nombre)))).toBe(
      "RESERVAS_TARIFA_YA_EXISTE",
    );
  });

  it("dos personas editan a la vez la misma versión: una guarda y la otra recibe el aviso", async () => {
    const tarifaId = await nueva();
    const editar = (nombre: string) =>
      editarLaTarifa(d, a.ctx(), a.sucursal, {
        tarifaId,
        versionEsperada: 1,
        nombre,
        redondeo: "10",
      });
    const resultados = await Promise.all([editar(nombreUnico("Una")), editar(nombreUnico("Otra"))]);
    expect(resultados.map(codigo).sort()).toEqual(["RESERVAS_TARIFA_CAMBIO", null]);
    expect(dato(await verLaTarifa(d, a.ctx(), a.sucursal, tarifaId)).version).toBe(2);
  });

  it("pausar dos veces es una sola vez; reactivar vuelve", async () => {
    const tarifaId = await nueva();
    const estado = (version: number, activa: boolean) =>
      cambiarElEstadoDeLaTarifa(
        d,
        a.ctx(),
        a.sucursal,
        { tarifaId, versionEsperada: version },
        activa,
      );
    expect(dato(await estado(1, false)).yaEstaba).toBe(false);
    expect(dato(await estado(1, false)).yaEstaba).toBe(true);
    expect(dato(await verLaTarifa(d, a.ctx(), a.sucursal, tarifaId)).pausada).toBe(true);
    expect(dato(await estado(2, true)).yaEstaba).toBe(false);
  });

  it("la tarifa de otra sucursal o de otra empresa no se ve ni se cambia; sin sucursal no hay nada", async () => {
    const tarifaId = await nueva();
    expect(codigo(await verLaTarifa(d, a.ctx(), norte, tarifaId))).toBe(GENERICO);
    expect(codigo(await verLaTarifa(d, b.ctx(), b.sucursal, tarifaId))).toBe(GENERICO);
    expect(
      codigo(
        await cambiarElEstadoDeLaTarifa(d, a.ctx(), norte, { tarifaId, versionEsperada: 1 }, false),
      ),
    ).toBe(GENERICO);
    expect(codigo(await verLasTarifas(d, a.ctx(), ""))).toBe(GENERICO);
    expect(codigo(await crearLaTarifa(d, a.ctx(), "", pedido()))).toBe(GENERICO);
    expect(dato(await verLaTarifa(d, a.ctx(), a.sucursal, tarifaId)).pausada).toBe(false);
  });

  it("el operador mira pero no crea, edita ni pausa", async () => {
    const tarifaId = await nueva();
    expect(dato(await verLaTarifa(d, operador(), a.sucursal, tarifaId)).id).toBe(tarifaId);
    expect((await crearLaTarifa(d, operador(), a.sucursal, pedido())).ok).toBe(false);
    expect(
      (
        await cambiarElEstadoDeLaTarifa(
          d,
          operador(),
          a.sucursal,
          { tarifaId, versionEsperada: 1 },
          false,
        )
      ).ok,
    ).toBe(false);
  });
});
