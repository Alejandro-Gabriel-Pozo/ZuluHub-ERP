import { describe, expect, it } from "vitest";
import { ErrorDeConfiguracion } from "./errores";
import {
  FORMA_DEL_ROL_DE_CARGA,
  ROLES_DE_SESION_DE_PLATAFORMA,
  rolDeSesionDePlataforma,
  rolDeSesionPermitido,
} from "./roles-de-sesion";
import type { TipoDeContexto } from "../../contexto/contexto";

/**
 * Con qué login abre su sesión cada puerta (H-5a): la lista cerrada de logins de plataforma, el login de la carga de la carta, la decisión «¿este login vale en esta puerta?» y el
 * usuario de la cadena de conexión. `firmarContexto` y la composición de la consola lo usan; sus pruebas de firma están en `contexto-firmado.test.ts`.
 */

describe("roles de sesión (lo permitido por puerta)", () => {
  const LECTURA = "pedernal_plataforma_lectura";
  const CARGA = "carga_tmp_0123456789abcdef";
  const PUERTAS: readonly TipoDeContexto[] = [
    "OPERATIVO",
    "INVITACION",
    "SESION",
    "GRUPO",
    "TRABAJOS",
    "PLATAFORMA",
  ];

  it("la lista de lo permitido es exactamente el login de escritura y el de solo lectura", () => {
    expect([...ROLES_DE_SESION_DE_PLATAFORMA]).toEqual(["pedernal_plataforma", LECTURA]);
  });

  it("la carga de la carta vale solo en la puerta operativa y con su forma exacta", () => {
    for (const puerta of PUERTAS) {
      expect(rolDeSesionPermitido(puerta, CARGA), puerta).toBe(puerta === "OPERATIVO");
    }
    expect(FORMA_DEL_ROL_DE_CARGA.test(CARGA)).toBe(true);
    for (const mala of [
      `${CARGA}x`,
      `x${CARGA}`,
      `${CARGA}\n`,
      "carga_tmp_0123456789ABCDEF",
      "carga_tmp_0123456789abcde",
      "carga_tmp_0123456789abcdeg",
    ]) {
      expect(rolDeSesionPermitido("OPERATIVO", mala), mala).toBe(false);
    }
  });

  it("los logins de plataforma valen solo en la puerta de plataforma", () => {
    for (const puerta of PUERTAS) {
      for (const rol of ROLES_DE_SESION_DE_PLATAFORMA) {
        expect(rolDeSesionPermitido(puerta, rol), `${puerta} ${rol}`).toBe(puerta === "PLATAFORMA");
      }
    }
  });

  it("ninguna otra combinación vale", () => {
    for (const puerta of PUERTAS) {
      for (const rol of [
        "pedernal_app",
        "pedernal_grupo",
        "pedernal_trabajos",
        "",
        " ",
        LECTURA.toUpperCase(),
      ]) {
        expect(rolDeSesionPermitido(puerta, rol), `${puerta} ${rol}`).toBe(false);
      }
    }
  });
});

describe("rolDeSesionDePlataforma: el login sale del usuario de la cadena y solo si está permitido", () => {
  const VARIABLE = "PEDERNAL_DB_PLATAFORMA";
  const CLAVE_DE_LA_CADENA = "clave-inventada-de-la-cadena";

  it.each(["pedernal_plataforma", "pedernal_plataforma_lectura"])(
    "devuelve %s cuando es el usuario de la cadena",
    (usuario) => {
      expect(
        rolDeSesionDePlataforma(
          `postgres://${usuario}:${CLAVE_DE_LA_CADENA}@host.test:5432/base?sslmode=require`,
          VARIABLE,
        ),
      ).toBe(usuario);
    },
  );

  it("lee el usuario aunque venga codificado en la URL", () => {
    expect(
      rolDeSesionDePlataforma(
        "postgres://pedernal_plataforma%5Flectura:c@host.test/base",
        VARIABLE,
      ),
    ).toBe("pedernal_plataforma_lectura");
  });

  it.each([
    ["otro usuario", "postgres://postgres:c@host.test/base"],
    ["el de la aplicación", "postgres://pedernal_app:c@host.test/base"],
    ["con un sufijo", "postgres://pedernal_plataforma_lectura_x:c@host.test/base"],
    ["con mayúsculas", "postgres://Pedernal_Plataforma:c@host.test/base"],
    ["sin usuario", "postgres://host.test/base"],
    ["con usuario vacío", "postgres://:c@host.test/base"],
    ["no es una URL", "esto no es una cadena"],
    ["vacía", ""],
    ["con una codificación rota", "postgres://%E0%A4%A:c@host.test/base"],
  ])(
    "falla cerrado con %s: ErrorDeConfiguracion que nombra la variable y nada de la cadena",
    (_nombre, cadena) => {
      let error: unknown;
      try {
        rolDeSesionDePlataforma(cadena, VARIABLE);
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(ErrorDeConfiguracion);
      const mensaje = (error as Error).message;
      expect(mensaje).toContain(VARIABLE);
      expect(mensaje).not.toContain("host.test");
      expect(mensaje).not.toContain("postgres");
      if (cadena !== "") expect(mensaje).not.toContain(cadena);
    },
  );

  it("el mensaje de un usuario no permitido no lo repite", () => {
    let error: unknown;
    try {
      rolDeSesionDePlataforma(
        `postgres://un-usuario-raro:${CLAVE_DE_LA_CADENA}@host.test/base`,
        VARIABLE,
      );
    } catch (e) {
      error = e;
    }
    const mensaje = (error as Error).message;
    expect(mensaje).not.toContain("un-usuario-raro");
    expect(mensaje).not.toContain(CLAVE_DE_LA_CADENA);
  });
});
