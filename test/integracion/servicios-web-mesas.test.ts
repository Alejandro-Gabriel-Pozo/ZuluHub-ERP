import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  cerrarElServicio,
  type DependenciasDeServiciosWeb,
} from "../../src/composicion/servicios-web";
import { crearConsultasDeIdentidad } from "../../src/modulos/identidad/publico";
import { crearConsultasDeSalon, type TxDeConsultasDeSalon } from "../../src/modulos/salon/publico";
import { crearConsultasDeServicio } from "../../src/modulos/ventas/publico";
import { err } from "../../src/primitivas/resultado/resultado";
import type { Transacciones } from "../../src/puertos/transacciones";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * «Cerrar servicio» nombra cada mesa con cuenta abierta por donde está HOY: «Cambiar de mesa» mueve la cuenta y no su etiqueta. Con base real, el rol de la aplicación y el permiso del salón.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("cerrar servicio: las mesas se nombran por donde están", () => {
  let m: MundoDeSalon;
  let d: DependenciasDeServiciosWeb;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base);
    const consultas = crearConsultasDeServicio({ transacciones: m.entorno, reglas: m.reglas });
    const identidad = crearConsultasDeIdentidad({ transacciones: m.entorno, reglas: m.reglas });
    d = {
      consultas: () => consultas,
      casosDeUso: () => m.casos,
      consultasDeIdentidad: () => identidad,
      consultasDeSalon: () => m.consultasDeSalon,
      respuesta: { registrar: () => undefined },
    };
  });
  afterAll(async () => {
    await m.cerrar();
  });

  /** Una sucursal con las mesas 1, 2 y 3, el servicio abierto y las cuentas pedidas. */
  async function salon(ocupadas: readonly number[]) {
    const e = await m.escenario();
    const mesas: string[] = [];
    for (const numero of [1, 2, 3]) {
      const mesaId = nuevoId();
      valorDe(
        await m.salon.crearMesa(e.gerente, {
          mesaId,
          sucursalId: e.sucursal,
          numero,
          forma: "CUADRADA",
          tamano: "CHICA",
          sillas: 4,
          columna: numero * 2,
          fila: 1,
        }),
      );
      mesas.push(mesaId);
    }
    const mesa = (numero: number) => mesas[numero - 1] as string;
    const cuentas = new Map<number, string>();
    for (const numero of ocupadas) {
      const { cuentaId } = valorDe(
        await m.salon.tomarPedido(e.gerente, {
          comensales: 2,
          cuentaId: nuevoId(),
          mesaId: mesa(numero),
        }),
      );
      cuentas.set(numero, cuentaId);
    }
    const [servicio] = await m.filas<{ id: string }>(
      "select id from servicio_de_sucursal where empresa_id = $1 and estado = 'ABIERTO'",
      [e.empresa],
    );
    const mover = async (desde: number, hasta: number) => {
      valorDe(
        await m.salon.cambiarDeMesa(e.gerente, {
          cuentaId: cuentas.get(desde) as string,
          mesaDestinoId: mesa(hasta),
        }),
      );
      cuentas.set(hasta, cuentas.get(desde) as string);
      cuentas.delete(desde);
    };
    return { e, servicioId: servicio?.id as string, mover };
  }

  const cerrar = (e: EscenarioDeVentas, servicioId: string, deps = d) =>
    cerrarElServicio(deps, e.operador, { servicioId });
  const abiertas = (mesas: string[]) => ({ ok: true, dato: { cerrado: false, mesas } });
  /** La lista ordenada: con el mismo instante de apertura (reloj fijo) el orden entre dos cuentas no está fijado. */
  const nombradas = async (e: EscenarioDeVentas, servicioId: string) => {
    const respuesta = await cerrar(e, servicioId);
    if (!respuesta.ok || respuesta.dato.cerrado) throw new Error("se esperaba la lista de mesas");
    return [...respuesta.dato.mesas].sort();
  };

  it("la cuenta movida de la 1 a la 2 dice «Mesa 2»; la que no se movió, igual; la etiqueta guardada no se toca", async () => {
    const { e, servicioId, mover } = await salon([1, 3]);
    await mover(1, 2);
    expect(await nombradas(e, servicioId)).toEqual(["Mesa 2", "Mesa 3"]);
    const guardadas = await m.filas<{ etiqueta: string }>(
      "select etiqueta from cuenta_consumo where empresa_id = $1 order by etiqueta",
      [e.empresa],
    );
    expect(guardadas.map((g) => g.etiqueta)).toEqual(["Mesa 1", "Mesa 3"]);
  });

  it("dos mesas intercambiadas (pasando por una libre) se nombran cada una por donde quedó", async () => {
    const { e, servicioId, mover } = await salon([1, 2]);
    await mover(1, 3);
    await mover(2, 1);
    await mover(3, 2);
    // Ahora la cuenta abierta en la 1 está en la 2 y al revés.
    expect(await nombradas(e, servicioId)).toEqual(["Mesa 1", "Mesa 2"]);
  });

  it("quien cierra pero no puede ver el salón no recibe ningún número de mesa, y el servicio sigue abierto", async () => {
    const { e, servicioId } = await salon([1]);
    // Un rol propio sin «ver mesas»: el guard real, con las acciones reales de la persona menos esa.
    const entorno = m.entorno as unknown as Transacciones<TxDeConsultasDeSalon>;
    const sinVerElSalon = crearConsultasDeSalon({
      reglas: m.reglas,
      transacciones: {
        ejecutar: (opciones, trabajo) =>
          entorno.ejecutar(opciones, (tx) =>
            trabajo({
              ...tx,
              autorizacion: {
                ...tx.autorizacion,
                delActor: async (contexto) => {
                  const actor = await tx.autorizacion.delActor(contexto);
                  return {
                    ...actor,
                    acciones: (actor.acciones ?? []).filter((a) => a !== "mesas.ver"),
                  };
                },
              },
            }),
          ),
      },
    });
    expect(
      await cerrar(e, servicioId, { ...d, consultasDeSalon: () => sinVerElSalon }),
      "sin permiso",
    ).toEqual(abiertas([]));
    m.perillaSalon(false);
    expect(await cerrar(e, servicioId), "sin el salón en el plan").toEqual(abiertas([]));
    m.perillaSalon(true);
    expect(await cerrar(e, servicioId), "con permiso").toEqual(abiertas(["Mesa 1"]));
  });

  it("una falla al leer las mesas no se traga: sale el error y no una lista incompleta", async () => {
    const { e, servicioId } = await salon([1]);
    const roto = {
      numerosDeMesaDeCuentas: () => Promise.resolve(err("IDENTIFICADOR_INVALIDO" as const)),
    };
    const respuesta = await cerrar(e, servicioId, { ...d, consultasDeSalon: () => roto });
    expect(respuesta.ok).toBe(false);
  });

  it("de otra empresa: el genérico, sin mesas", async () => {
    const { servicioId } = await salon([1]);
    const otra = await m.escenario();
    const respuesta = await cerrar(otra, servicioId);
    expect(respuesta.ok).toBe(false);
    expect(JSON.stringify(respuesta)).not.toContain("Mesa");
  });
});
