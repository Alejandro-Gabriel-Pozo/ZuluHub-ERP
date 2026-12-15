import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as TransaccionesReales from "../adaptadores/postgres/transacciones";
import { ErrorDeEntorno, type FuenteDeEntorno } from "./entorno";
import { armarIngresoDeConsola } from "./ingreso-de-consola";
import { armarPlataforma } from "./plataforma";

/**
 * H-5a: la consola firma el contexto con el LOGIN de su cadena `PEDERNAL_DB_PLATAFORMA` (`session_user`), que puede ser el de escritura o el de solo lectura de un cliente
 * (`pedernal_plataforma_lectura`, migración 0164). Los DOS sitios que arman la conexión de plataforma (la puerta, en `plataforma.ts`, y el ingreso, en
 * `ingreso-de-consola.ts`) tienen que pasar el MISMO `rolDeSesion`, derivado de la misma cadena: si uno quedara con el de siempre, firmaría `u = pedernal_plataforma`
 * con otro login y la base le daría cero filas sin ninguna explicación. Sin base: se mira la configuración que reciben los pools (con la base real de punta a punta:
 * `test/integracion/rol-de-plataforma-de-lectura-consola.test.ts`).
 * Falla que previene: la consola «de solo lectura» muda, o que un usuario cualquiera en la cadena firme como otro rol.
 */

const capturadas = vi.hoisted(() => ({
  configuraciones: [] as Array<{ rolDeSesion?: string | undefined; urls: Record<string, string> }>,
}));

vi.mock("../adaptadores/postgres/transacciones", async (original) => {
  const real = await original<typeof TransaccionesReales>();
  return {
    ...real,
    crearTransacciones: (configuracion: (typeof capturadas.configuraciones)[number]) => {
      capturadas.configuraciones.push(configuracion);
      return { cerrar: () => Promise.resolve() };
    },
  };
});

const alAzar = () => randomBytes(32).toString("hex");
const CLAVE_DE_LA_CADENA = "clave-de-la-cadena-inventada-123";

const entorno = (cadenaDePlataforma: string): FuenteDeEntorno => ({
  PEDERNAL_HOST_DE_LA_CONSOLA: "consola.pedernal.test",
  PEDERNAL_AUTH_SECRETO_PLATAFORMA: alAzar(),
  GOOGLE_CLIENT_ID_PLATAFORMA: `cliente-${alAzar().slice(0, 12)}`,
  GOOGLE_CLIENT_SECRET_PLATAFORMA: alAzar().slice(0, 24),
  PEDERNAL_DB_AUTENTICACION:
    "postgres://pedernal_autenticacion_plataforma:clave@base.invalid:5432/base",
  PEDERNAL_DB_PLATAFORMA: cadenaDePlataforma,
  PEDERNAL_CLAVE_CONTEXTO: `1:${alAzar()}`,
  PEDERNAL_SECRETO_INVITACIONES: alAzar(),
  PEDERNAL_HOSTS_PROTEGIDOS: "consola.pedernal.test",
});
const cadenaDe = (usuario: string) =>
  `postgres://${usuario}:${CLAVE_DE_LA_CADENA}@base-de-plataforma.invalid:5432/base`;

/** Arma la conexión de plataforma por cada uno de los dos sitios y devuelve el `rolDeSesion` que cada uno le pasó al pool. */
function rolesDeLosDosSitios(fuente: FuenteDeEntorno) {
  capturadas.configuraciones.length = 0;
  const plataforma = armarPlataforma({ fuente: () => fuente });
  plataforma.consultasDePlataforma();
  const delaPuerta = capturadas.configuraciones.filter((c) => "PLATAFORMA" in c.urls);
  expect(delaPuerta).toHaveLength(1);

  capturadas.configuraciones.length = 0;
  const ingreso = armarIngresoDeConsola({ fuente: () => fuente });
  try {
    ingreso.autenticacion();
  } catch {
    // La autenticación completa necesita más piezas que un pool simulado; lo que importa es la configuración de plataforma del ingreso.
  }
  const delIngreso = capturadas.configuraciones.filter((c) => "PLATAFORMA" in c.urls);
  expect(delIngreso).toHaveLength(1);
  return { puerta: delaPuerta[0]?.rolDeSesion, ingreso: delIngreso[0]?.rolDeSesion };
}

describe("H-5a: los dos sitios de la conexión de plataforma firman con el login de la cadena", () => {
  beforeEach(() => {
    capturadas.configuraciones.length = 0;
  });

  it.each(["pedernal_plataforma", "pedernal_plataforma_lectura"])(
    "con la cadena de %s, la puerta y el ingreso pasan el mismo rolDeSesion",
    (usuario) => {
      expect(rolesDeLosDosSitios(entorno(cadenaDe(usuario)))).toEqual({
        puerta: usuario,
        ingreso: usuario,
      });
    },
  );

  it.each([
    ["otro usuario de la base", "postgres"],
    ["el rol de la aplicación", "pedernal_app"],
    ["el login efímero de la carga", "carga_tmp_0123456789abcdef"],
    ["mayúsculas", "PEDERNAL_PLATAFORMA_LECTURA"],
    ["un sufijo de más", "pedernal_plataforma_lectura2"],
    ["sin usuario", ""],
  ])(
    "con un usuario fuera de la lista (%s) ninguna pieza arma pool, y el error nombra la variable y nunca la cadena, el usuario ni la clave",
    (_nombre, usuario) => {
      const registros: string[] = [];
      const fuente = entorno(cadenaDe(usuario));
      capturadas.configuraciones.length = 0;
      const plataforma = armarPlataforma({
        fuente: () => fuente,
        registrar: (d) => registros.push(d),
      });
      const ingreso = armarIngresoDeConsola({
        fuente: () => fuente,
        registrar: (d) => registros.push(d),
      });
      const errores: unknown[] = [];
      for (const pedir of [
        () => plataforma.consultasDePlataforma(),
        () => ingreso.autenticacion(),
      ]) {
        try {
          pedir();
        } catch (error) {
          errores.push(error);
        }
      }
      expect(errores).toHaveLength(2);
      for (const error of errores) expect(error).toBeInstanceOf(ErrorDeEntorno);
      expect(capturadas.configuraciones.filter((c) => "PLATAFORMA" in c.urls)).toEqual([]);
      const visible = [
        ...errores.map(
          (e) => `${String(e)} ${JSON.stringify(e, Object.getOwnPropertyNames(e as object))}`,
        ),
        ...registros,
      ].join("\n");
      expect(visible).toContain("PEDERNAL_DB_PLATAFORMA");
      expect(visible).not.toContain(CLAVE_DE_LA_CADENA);
      expect(visible).not.toContain("base-de-plataforma.invalid");
      if (usuario !== "") expect(visible).not.toContain(usuario);
    },
  );
});
