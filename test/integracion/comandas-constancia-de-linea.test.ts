import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { registrarLineaDeComandaEnTx, type TxDeComandas } from "../../src/modulos/comandas/publico";
import { montarComandas, type MundoDeComandas } from "./comandas-apoyo";
import { valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * «Quién hizo qué» en la cocina: cambiar la nota de un plato o su «sale ahora / después» deja quién, cuándo y qué plato, en la misma transacción. De la nota no se guarda el texto. Previene: un cambio sin
 * autor, un texto libre (que puede nombrar a alguien) en una auditoría que no se borra, una constancia repetida por un doble clic, o un cambio guardado sin su constancia.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const NOTA = "sin cebolla, es para Marta";

describe.skipIf(base === null)("comandas: la constancia de la nota y de la salida", () => {
  let m: MundoDeComandas;
  let e: EscenarioDeVentas;
  let otra: EscenarioDeVentas;
  beforeAll(async () => {
    if (base === null) return;
    m = await montarComandas(base);
    e = await m.escenario();
    otra = await m.escenario();
  });
  afterAll(async () => {
    await m.cerrar();
  });

  const nota = (cuentaId: string, lineaId: string, texto: string | null, ctx = e.gerente) =>
    m.casosDeComandas.cambiarNota(ctx, { cuentaId, lineaId, nota: texto });
  const salida = (cuentaId: string, lineaId: string, a: "AHORA" | "DESPUES", ctx = e.gerente) =>
    m.casosDeComandas.cambiarSalida(ctx, { cuentaId, lineaId, salida: a });
  const constancias = (lineaId: string) =>
    m.filas<{ accion: string; actor_persona_id: string; despues: unknown; antes: unknown }>(
      `select accion, actor_persona_id, antes, despues from auditoria_empresa
        where entidad_id = $1 and accion in ('NOTA_DE_COCINA_CAMBIADA', 'SALIDA_DE_PLATO_CAMBIADA') order by id`,
      [lineaId],
    );
  const plato = async () => {
    const { cuenta, lineas } = await m.cuentaConLineas(e, 1);
    return { cuenta, linea: lineas[0] as string };
  };

  it("poner, repetir y quitar la nota: una constancia por cambio real, con quién, y sin ningún texto", async () => {
    const { cuenta, linea } = await plato();
    valorDe(await nota(cuenta, linea, NOTA));
    valorDe(await nota(cuenta, linea, NOTA));
    valorDe(await nota(cuenta, linea, null));
    const filas = await constancias(linea);
    expect(filas.map((f) => f.accion)).toEqual([
      "NOTA_DE_COCINA_CAMBIADA",
      "NOTA_DE_COCINA_CAMBIADA",
    ]);
    expect(filas[0]?.actor_persona_id).toBe(e.gerente.personaId);
    expect(filas.map((f) => [f.antes, f.despues])).toEqual([
      [null, { cuentaId: cuenta }],
      [null, { cuentaId: cuenta }],
    ]);
  });

  it("cambiar la salida deja cuál quedó; pedir la que ya tiene no deja nada", async () => {
    const { cuenta, linea } = await plato();
    valorDe(await salida(cuenta, linea, "AHORA"));
    valorDe(await salida(cuenta, linea, "DESPUES"));
    valorDe(await salida(cuenta, linea, "DESPUES"));
    expect((await constancias(linea)).map((f) => f.despues)).toEqual([
      { cuentaId: cuenta, salida: "DESPUES" },
    ]);
  });

  it("repetir el pedido del salón con otra salida y otra nota deja las dos constancias; repetirlo igual, ninguna más", async () => {
    const { cuenta, linea } = await plato();
    const registrar = (a: "AHORA" | "DESPUES", texto: string) =>
      m.entorno.ejecutar({ contexto: e.gerente, reintentos: 10 }, (tx) =>
        registrarLineaDeComandaEnTx(tx as unknown as TxDeComandas, e.gerente, {
          cuentaId: cuenta,
          lineaId: linea,
          salida: a,
          nota: texto,
        }),
      );
    valorDe(await registrar("AHORA", "poco cocido"));
    expect(await constancias(linea)).toEqual([]);
    valorDe(await registrar("DESPUES", NOTA));
    valorDe(await registrar("DESPUES", NOTA));
    expect((await constancias(linea)).map((f) => f.accion)).toEqual([
      "SALIDA_DE_PLATO_CAMBIADA",
      "NOTA_DE_COCINA_CAMBIADA",
    ]);
  });

  it("la misma nota dos veces a la vez deja una sola constancia", async () => {
    for (let ronda = 0; ronda < 5; ronda++) {
      const { cuenta, linea } = await plato();
      const rs = await Promise.all([nota(cuenta, linea, NOTA), nota(cuenta, linea, NOTA)]);
      expect(rs.some((r) => r.ok)).toBe(true);
      expect(await constancias(linea)).toHaveLength(1);
    }
  });

  it("otra empresa no cambia el plato ni deja constancia", async () => {
    const { cuenta, linea } = await plato();
    expect((await nota(cuenta, linea, NOTA, otra.gerente)).ok).toBe(false);
    expect((await salida(cuenta, linea, "DESPUES", otra.gerente)).ok).toBe(false);
    expect(await constancias(linea)).toEqual([]);
  });

  it("si la constancia falla, ni la nota ni la salida cambian", async () => {
    const { cuenta, linea } = await plato();
    await m.dueno.query(
      `create function falla_la_constancia() returns trigger language plpgsql as
       $$ begin raise exception 'falla forzada de la constancia'; end $$`,
    );
    await m.dueno.query(
      `create trigger falla_la_constancia before insert on auditoria_empresa for each row
       when (new.accion in ('NOTA_DE_COCINA_CAMBIADA', 'SALIDA_DE_PLATO_CAMBIADA'))
       execute function falla_la_constancia()`,
    );
    try {
      for (const intento of [
        () => nota(cuenta, linea, NOTA),
        () => salida(cuenta, linea, "DESPUES"),
      ]) {
        const r = await intento().catch(() => ({ ok: false }));
        expect(r.ok).toBe(false);
      }
    } finally {
      await m.dueno.query("drop trigger falla_la_constancia on auditoria_empresa");
      await m.dueno.query("drop function falla_la_constancia()");
    }
    const quedo = await m.filas<{ nota: string | null; salida: string }>(
      "select nota, salida from linea_de_comanda where linea_id = $1",
      [linea],
    );
    expect(quedo.filter((f) => f.nota !== null || f.salida !== "AHORA")).toEqual([]);
  });
});
