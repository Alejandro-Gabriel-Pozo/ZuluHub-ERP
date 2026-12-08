import { describe, expect, it } from "vitest";
import { REGLAS_DE_PLATAFORMA } from "../../src/capacidades/permisos/plataforma";
import type { TxDelTope } from "../../src/plataforma/casos-de-uso/cargar-tope-de-consumidor-final";
import {
  crearCasosDeUsoDelTope,
  type CasosDeUsoDelTope,
  type DECLARACIONES_DEL_TOPE,
} from "../../src/plataforma/casos-de-uso/casos-del-tope";
import { comoAdministrador, conRol } from "./apoyo-de-soporte";

/**
 * Ningún caso de uso del tope de consumidor final se salta el guard (ADR-003): corre contra una transacción VIGILADA en la que solo `autorizacionDePlataforma`
 * responde y cualquier otro acceso (el repositorio, la auditoría, la idempotencia) queda registrado y corta la ejecución. Sin base de datos.
 */

class AccesoFueraDelGuard extends Error {}

type Vigilada = Readonly<{ tx: TxDelTope; accesos: string[] }>;

function vigilar(rol: "ADMIN" | "SOPORTE" | null): Vigilada {
  const accesos: string[] = [];
  const autorizacion = conRol(rol);
  const tx = new Proxy({} as TxDelTope, {
    get(_objetivo, propiedad) {
      accesos.push(String(propiedad));
      if (propiedad === "autorizacionDePlataforma") return autorizacion;
      throw new AccesoFueraDelGuard(String(propiedad));
    },
  });
  return { tx, accesos };
}

const casosCon = (vigilada: Vigilada): CasosDeUsoDelTope =>
  crearCasosDeUsoDelTope({
    transacciones: {
      ejecutar: <T, E>(_opciones: unknown, trabajo: (tx: TxDelTope) => Promise<T | E>) =>
        trabajo(vigilada.tx),
    },
    reglas: REGLAS_DE_PLATAFORMA,
  });

const CLAVE = "clave-de-guard-0001";

/** Cómo se llama a cada caso de uso, con una entrada VÁLIDA. Un caso nuevo obliga a sumar su fila. */
const LLAMADAS: Record<
  keyof typeof DECLARACIONES_DEL_TOPE,
  (c: CasosDeUsoDelTope) => Promise<unknown>
> = {
  cargarTopeDeConsumidorFinal: (c) =>
    c.cargarTopeDeConsumidorFinal(comoAdministrador, {
      claveDeIdempotencia: CLAVE,
      motivo: "Nueva resolución",
      importe: { moneda: "ARS", monto: "12000000.00" },
      vigenteDesde: "2999-01-01",
      norma: "RG 6000/2026",
    }),
};

const pasoElGuard = async (llamada: Promise<unknown>): Promise<boolean> => {
  try {
    return ((await llamada) as { ok: boolean }).ok;
  } catch (e) {
    if (e instanceof AccesoFueraDelGuard) return true;
    throw e;
  }
};

describe("el guard es lo primero de cada caso de uso del tope de consumidor final", () => {
  it.each(Object.entries(LLAMADAS))(
    "%s: sin administrador vigente responde SIN_PERMISO y no toca nada más",
    async (_nombre, llamar) => {
      const vigilada = vigilar(null);
      expect(await llamar(casosCon(vigilada))).toEqual({ ok: false, error: "SIN_PERMISO" });
      expect(vigilada.accesos).toEqual(["autorizacionDePlataforma"]);
    },
  );

  it.each(Object.entries(LLAMADAS))("%s: SOPORTE no pasa (solo ADMIN)", async (_n, llamar) => {
    const vigilada = vigilar("SOPORTE");
    expect(await llamar(casosCon(vigilada))).toEqual({ ok: false, error: "SIN_PERMISO" });
    expect(vigilada.accesos).toEqual(["autorizacionDePlataforma"]);
  });

  it.each(Object.entries(LLAMADAS))(
    "%s: ADMIN pasa el guard y recién entonces toca la transacción",
    async (_n, llamar) => {
      const vigilada = vigilar("ADMIN");
      expect(await pasoElGuard(llamar(casosCon(vigilada)))).toBe(true);
      expect(vigilada.accesos[0]).toBe("autorizacionDePlataforma");
      expect(vigilada.accesos.length).toBeGreaterThan(1);
    },
  );
});
