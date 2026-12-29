import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearConsultasDeClientes } from "../../src/modulos/clientes/publico";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  REGLAS_DE_RESERVAS,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";

/**
 * La ficha del huésped al registrar la entrada (DEC-RES-105), con base real y roles reales. Previene: una entrada trabada por la ficha, dos fichas del mismo documento (dos recepcionistas a la
 * vez), una ficha existente pisada o vinculada sin confirmar, fichas de otra empresa y escrituras de más al repetir.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const dia = (desplazamiento: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), desplazamiento);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};

describe.skipIf(base === null)("reservas: ficha del huésped al registrar la entrada", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8);
    casos = armarCasosDeReservas(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno);
    otra = await crearMundoDeReservas(entornoBase, dueno);
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const filas = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await dueno.query<T>(texto, p)).rows;
  const fichas = (mundo: MundoDeReservas) =>
    filas<{ id: string; nombre: string; es_atajo: boolean; documento_numero: string | null }>(
      "select id, nombre, es_atajo, documento_numero from parte where empresa_id = $1 order by nombre",
      [mundo.empresa],
    );
  const parteDe = async (estadiaId: string) =>
    (
      await filas<{ parte_id: string | null }>("select parte_id from estadia where id = $1", [
        estadiaId,
      ])
    )[0]?.parte_id;

  async function nuevaEstadia(
    mundo: MundoDeReservas,
    datos: { titular?: string; documentoTipo?: string; documentoNumero?: string } = {},
  ): Promise<string> {
    const tipo = await casos.crearTipoDeHabitacion(mundo.ctx(), {
      id: randomUUID(),
      sucursalId: mundo.sucursal,
      nombre: nombreUnico("Tipo"),
      encuadre: "HOSPEDAJE",
      capacidad: {
        maximoAdultos: 2,
        maximoMenores: 0,
        plazas: 2,
        plazasEnCamaCompartida: 2,
        maximoCamasExtra: 0,
        maximoCunas: 0,
      },
    });
    if (!tipo.ok) throw new Error(JSON.stringify(tipo.error));
    const habitacion = await casos.crearHabitacion(mundo.ctx(), {
      id: randomUUID(),
      sucursalId: mundo.sucursal,
      nombre: nombreUnico("Hab"),
      tipoId: tipo.valor.tipo.id,
    });
    if (!habitacion.ok) throw new Error(JSON.stringify(habitacion.error));
    const estadia = await casos.crearEstadia(mundo.ctx(), {
      id: randomUUID(),
      habitacionId: habitacion.valor.habitacion.id,
      entrada: dia(0),
      salida: dia(2),
      titular: datos.titular ?? "Ana Pérez",
      adultos: 1,
      menores: 0,
      ...(datos.documentoTipo === undefined
        ? {}
        : { documentoTipo: datos.documentoTipo, documentoNumero: datos.documentoNumero }),
    });
    if (!estadia.ok) throw new Error(JSON.stringify(estadia.error));
    return estadia.valor.estadia.id;
  }

  const entrar = async (mundo: MundoDeReservas, estadiaId: string) => {
    const r = await casos.registrarEntrada(mundo.ctx(), { estadiaId });
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    return r.valor;
  };

  it("con documento nuevo crea la ficha y la vincula; repetir no escribe", async () => {
    const e = await nuevaEstadia(m, { documentoTipo: "DNI", documentoNumero: "30111001" });
    const primera = await entrar(m, e);
    expect(primera.ficha).toMatchObject({ estado: "VINCULADA", nueva: true });
    const parteId = await parteDe(e);
    // La respuesta trae la versión vigente: con una vieja, la acción siguiente diría que los datos cambiaron.
    expect(primera.estadia.version).toBe(
      (await filas<{ version: number }>("select version from estadia where id = $1", [e]))[0]
        ?.version,
    );
    expect((await fichas(m)).filter((f) => f.id === parteId)).toEqual([
      { id: parteId, nombre: "Ana Pérez", es_atajo: false, documento_numero: "30111001" },
    ]);
    const antes = await fichas(m);
    const segunda = await entrar(m, e);
    expect(segunda.yaEstaba).toBe(true);
    expect(segunda.ficha).toEqual({ estado: "VINCULADA", parteId, nueva: false });
    expect(await fichas(m)).toEqual(antes);
  });

  it("si ya existe la propone, sin vincular ni pisar sus datos", async () => {
    const primera = await nuevaEstadia(m, { documentoTipo: "DNI", documentoNumero: "30111002" });
    await entrar(m, primera);
    const segunda = await nuevaEstadia(m, {
      titular: "Otro Nombre",
      documentoTipo: "DNI",
      documentoNumero: "30.111.002",
    });
    const r = await entrar(m, segunda);
    const parteId = await parteDe(primera);
    expect(r.ficha).toEqual({ estado: "PROPUESTA", parteId });
    expect(r.estadia.estado).toBe("EN_CASA");
    expect(await parteDe(segunda)).toBeNull();
    expect((await fichas(m)).find((f) => f.id === parteId)?.nombre).toBe("Ana Pérez");
  });

  it("dos entradas a la vez con el mismo documento crean UNA sola ficha y la otra la recibe propuesta", async () => {
    const doc = { documentoTipo: "DNI", documentoNumero: "30111003" };
    const a = await nuevaEstadia(m, doc);
    const b = await nuevaEstadia(m, doc);
    const [ra, rb] = await Promise.all([entrar(m, a), entrar(m, b)]);
    expect([ra.ficha?.estado, rb.ficha?.estado].sort()).toEqual(["PROPUESTA", "VINCULADA"]);
    expect((await fichas(m)).filter((f) => f.documento_numero === "30111003")).toHaveLength(1);
    expect([ra.estadia.estado, rb.estadia.estado]).toEqual(["EN_CASA", "EN_CASA"]);
  });

  it("la misma entrada dos veces a la vez crea una sola ficha", async () => {
    const e = await nuevaEstadia(m, {
      titular: "Doble Clic",
      documentoTipo: "DNI",
      documentoNumero: "30111004",
    });
    const [ra, rb] = await Promise.all([entrar(m, e), entrar(m, e)]);
    expect([ra.yaEstaba, rb.yaEstaba].sort()).toEqual([false, true]);
    expect((await fichas(m)).filter((f) => f.nombre === "Doble Clic")).toHaveLength(1);
  });

  const editarConDocumento = async (estadiaId: string, numero: string) => {
    const [actual] = await filas<{ version: number }>("select version from estadia where id = $1", [
      estadiaId,
    ]);
    return casos.editarEstadia(m.ctx(), {
      estadiaId,
      versionEsperada: actual?.version ?? 0,
      titular: "Sin Documento",
      adultos: 1,
      menores: 0,
      documentoTipo: "DNI",
      documentoNumero: numero,
    });
  };

  it("sin documento no queda trabado ni deja ficha; al cargarlo en la casa se crea una sola", async () => {
    const e = await nuevaEstadia(m, { titular: "Sin Documento" });
    const antes = await fichas(m);
    const r = await entrar(m, e);
    expect(r.ficha).toEqual({ estado: "SIN_FICHA", motivo: "SIN_DOCUMENTO" });
    expect(r.estadia.estado).toBe("EN_CASA");
    expect(await fichas(m)).toEqual(antes);

    const primera = await editarConDocumento(e, "30111005");
    if (!primera.ok) throw new Error(JSON.stringify(primera.error));
    const parteId = await parteDe(e);
    expect(parteId).not.toBeNull();
    expect((await fichas(m)).find((f) => f.id === parteId)?.es_atajo).toBe(false);
    // La respuesta trae la versión vigente, y repetir la edición no crea otra ficha.
    const [fila] = await filas<{ version: number }>("select version from estadia where id = $1", [
      e,
    ]);
    expect(primera.valor.estadia.version).toBe(fila?.version);
    const despues = await fichas(m);
    expect((await editarConDocumento(e, "30111005")).ok).toBe(true);
    expect(await fichas(m)).toEqual(despues);
  });

  it("cargar el documento antes de la entrada no crea la ficha", async () => {
    const e = await nuevaEstadia(m, { titular: "Sin Documento" });
    const antes = await fichas(m);
    expect((await editarConDocumento(e, "30111006")).ok).toBe(true);
    expect(await fichas(m)).toEqual(antes);
    expect(await parteDe(e)).toBeNull();
  });

  it("con pasaporte no adivina el país: entra sin ficha", async () => {
    const e = await nuevaEstadia(m, { documentoTipo: "PASAPORTE", documentoNumero: "AB123456" });
    const r = await entrar(m, e);
    expect(r.ficha).toEqual({ estado: "SIN_FICHA", motivo: "FALTA_PAIS" });
    expect(r.estadia.estado).toBe("EN_CASA");
    expect(await parteDe(e)).toBeNull();
  });

  it("el mismo documento en otra empresa es otra ficha", async () => {
    const doc = { documentoTipo: "DNI", documentoNumero: "30111001" };
    const e = await nuevaEstadia(otra, doc);
    const r = await entrar(otra, e);
    expect(r.ficha).toMatchObject({ estado: "VINCULADA", nueva: true });
    expect((await fichas(otra)).map((f) => f.id)).toEqual([await parteDe(e)]);
  });

  it("la consulta por documento solo ve las fichas de ESA empresa y dice si está desactivada", async () => {
    const consultas = crearConsultasDeClientes({
      transacciones: entorno,
      reglas: REGLAS_DE_RESERVAS,
    });
    const e = await nuevaEstadia(m, {
      titular: "Con Consulta",
      documentoTipo: "DNI",
      documentoNumero: "30111008",
    });
    await entrar(m, e);
    const de = async (mundo: MundoDeReservas, numero: string, tipo = "DNI") => {
      const r = await consultas.parteConDocumento(mundo.ctx(), { tipo, numero });
      if (!r.ok) throw new Error(JSON.stringify(r.error));
      return r.valor;
    };
    const ficha = { id: await parteDe(e), nombre: "Con Consulta", activa: true };
    expect(await de(m, "30111008")).toEqual(ficha);
    expect(await de(m, "30.111.008")).toEqual(ficha);
    expect(await de(otra, "30111008")).toBeNull();
    expect(await de(m, "30999999")).toBeNull();
    expect(await de(m, "no es un documento")).toBeNull();
    await dueno.query("update parte set estado = 'INACTIVA' where id = $1", [ficha.id]);
    expect(await de(m, "30111008")).toEqual({ ...ficha, activa: false });
  });

  // DEC-RES-109: «si la ficha está desactivada, la reserva se puede guardar igual».
  it("con la ficha del documento desactivada la reserva se guarda y la entrada se registra, sin tocar la ficha", async () => {
    const doc = { documentoTipo: "DNI", documentoNumero: "30111009" };
    const primera = await nuevaEstadia(m, { ...doc, titular: "Ficha Apagada" });
    await entrar(m, primera);
    const parteId = await parteDe(primera);
    await dueno.query("update parte set estado = 'INACTIVA' where id = $1", [parteId]);
    const antes = await fichas(m);

    const e = await nuevaEstadia(m, { ...doc, titular: "Vuelve a Reservar" });
    const r = await entrar(m, e);
    expect(r.ficha).toEqual({ estado: "SIN_FICHA", motivo: "FICHA_INACTIVA" });
    expect(r.estadia.estado).toBe("EN_CASA");
    expect(await parteDe(e)).toBeNull();
    expect(await fichas(m)).toEqual(antes);
    expect(await filas("select estado from parte where id = $1", [parteId])).toEqual([
      { estado: "INACTIVA" },
    ]);
  });

  it("sin permiso para crear clientes la entrada se registra igual, sin ficha", async () => {
    // El actor tal como lo lee la base, sin la acción de dar de alta clientes.
    const recortado = crearEntornoDeReservas(propia.base, 2, (tx) => ({
      ...tx,
      autorizacion: {
        ...tx.autorizacion,
        delActor: async (contexto) => {
          const actor = await tx.autorizacion.delActor(contexto);
          return { ...actor, acciones: (actor.acciones ?? []).filter((a) => a !== "partes.crear") };
        },
      },
    }));
    const sinAlta = armarCasosDeReservas(recortado);
    const e = await nuevaEstadia(otra, {
      titular: "Sin Permiso",
      documentoTipo: "DNI",
      documentoNumero: "30111007",
    });
    const r = await sinAlta.registrarEntrada(otra.ctx(), { estadiaId: e });
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    expect(r.valor.ficha).toEqual({ estado: "SIN_FICHA", motivo: "SIN_PERMISO" });
    expect(r.valor.estadia.estado).toBe("EN_CASA");
    expect(await parteDe(e)).toBeNull();
    expect((await fichas(otra)).filter((f) => f.nombre === "Sin Permiso")).toEqual([]);
    await recortado.cerrar();
  });
});
