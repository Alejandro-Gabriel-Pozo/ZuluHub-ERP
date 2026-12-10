import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  adminPlataformaId,
  empresaId,
  personaId,
  tenantId,
  usuarioAuthId,
  type AdminPlataformaId,
  type MarcaComercialId,
  type UsuarioAuthId,
} from "../../primitivas/identificadores/marca";
import { MARCA_PRINCIPAL_DE_PRUEBA, OTRA_MARCA_DE_PRUEBA } from "../../../test/utilidades/marcas";
import type { Contexto } from "../../contexto/contexto";
import {
  ACTOR_DE_SISTEMA,
  FORMA_DEL_ROL_DE_CARGA,
  VIGENCIA_DEL_CONTEXTO_EN_S,
  PEDERNAL_CLAVE_CONTEXTO,
  ROLES_DE_SESION_DE_PLATAFORMA,
  actorFirmado,
  firmarCarga,
  firmarAhora,
  firmarContexto,
  leerClaveDeContexto,
  rolDeContexto,
  rolDeSesionDePlataforma,
  usuarioFirmado,
  type ClaveDeContexto,
} from "./contexto-firmado";
import { ErrorDeConfiguracion } from "./errores";

const EMPRESA = "11111111-1111-4111-8111-111111111111";
const PERSONA = "22222222-2222-4222-8222-222222222222";
const TENANT = "33333333-3333-4333-8333-333333333333";
const ADMIN = "4444aaaa-4444-4444-8444-bbbbbbbbbbbb";
const HASH = "ab".repeat(32);
const USUARIO = "55555555-5555-4555-8555-555555555555";
const AHORA = new Date("2026-10-11T12:00:00Z");

// Secreto de prueba: los bytes 0x00..0x1f (nada de esto es una clave real).
const SECRETO_DE_PRUEBA = Buffer.from(Array.from({ length: 32 }, (_, i) => i));
const CLAVE: ClaveDeContexto = { kid: 7, secreto: SECRETO_DE_PRUEBA };

/** Parte un token `v1.<kid>.<payloadHex>.<macHex>`. */
function partir(token: string) {
  const [version, kid, payloadHex, mac, ...resto] = token.split(".");
  expect(resto).toEqual([]);
  return {
    version,
    kid,
    payloadHex: payloadHex as string,
    mac: mac as string,
    payload: JSON.parse(Buffer.from(payloadHex as string, "hex").toString("utf8")) as Record<
      string,
      unknown
    >,
  };
}

describe("firmarCarga: formato y vector conocido", () => {
  it("coincide con un vector fijo calculado aparte con node:crypto", () => {
    const token = firmarCarga(CLAVE, {
      u: "pedernal_app",
      e: EMPRESA,
      t: null,
      p: PERSONA,
      i: null,
      x: 1_000_000_300,
      a: null,
      s: null,
    });
    expect(token).toBe(
      "v1.7.7b2275223a2270656465726e616c5f617070222c2265223a2231313131313131312d313131312d343131312d383131312d313131313131313131313131222c2274223a6e756c6c2c2270223a2232323232323232322d323232322d343232322d383232322d323232323232323232323232222c2269223a6e756c6c2c2278223a313030303030303330302c2261223a6e756c6c2c2273223a6e756c6c7d.32ddf01a3137f4b05c7db319eb25ef0bfa1db7fb386a8a70caa7535ee7fdca7f",
    );
  });

  it("el vector con actor de plataforma también coincide con uno calculado aparte", () => {
    const token = firmarCarga(CLAVE, {
      u: "pedernal_plataforma",
      e: null,
      t: null,
      p: null,
      i: null,
      x: 1_000_000_300,
      a: ADMIN,
      s: null,
    });
    expect(token).toBe(
      "v1.7.7b2275223a2270656465726e616c5f706c617461666f726d61222c2265223a6e756c6c2c2274223a6e756c6c2c2270223a6e756c6c2c2269223a6e756c6c2c2278223a313030303030303330302c2261223a2234343434616161612d343434342d343434342d383434342d626262626262626262626262222c2273223a6e756c6c7d.6d691cc7691962b189af1625c56c092bf9c749210bb39b0c0e93921a3d9cc864",
    );
  });

  it("el vector con usuario autenticado (claim `s`) también coincide con uno calculado aparte", () => {
    const token = firmarCarga(CLAVE, {
      u: "pedernal_app",
      e: null,
      t: null,
      p: null,
      i: null,
      x: 1_000_000_300,
      a: null,
      s: USUARIO,
    });
    expect(token).toBe(
      "v1.7.7b2275223a2270656465726e616c5f617070222c2265223a6e756c6c2c2274223a6e756c6c2c2270223a6e756c6c2c2269223a6e756c6c2c2278223a313030303030303330302c2261223a6e756c6c2c2273223a2235353535353535352d353535352d343535352d383535352d353535353535353535353535227d.d5a322bdb9c94dfcaa8b971f283f3ba6d76edaae9500fc1071e12bc9e6a4d880",
    );
  });

  it("el mac es el HMAC-SHA256 hex de `v1.<kid>.<payloadHex>` con el secreto de la clave", () => {
    const { kid, payloadHex, mac } = partir(
      firmarCarga(CLAVE, {
        u: "pedernal_app",
        e: null,
        t: null,
        p: null,
        i: null,
        x: 5,
        a: null,
        s: null,
      }),
    );
    expect(kid).toBe("7");
    expect(mac).toMatch(/^[0-9a-f]{64}$/);
    expect(mac).toBe(
      createHmac("sha256", SECRETO_DE_PRUEBA).update(`v1.7.${payloadHex}`).digest("hex"),
    );
  });

  it("el payload lleva exactamente u, e, t, p, i, x, a, s, en ese orden", () => {
    const { payloadHex } = partir(
      firmarCarga(CLAVE, {
        u: "pedernal_app",
        e: null,
        t: null,
        p: null,
        i: null,
        x: 5,
        a: null,
        s: null,
      }),
    );
    expect(Buffer.from(payloadHex, "hex").toString("utf8")).toBe(
      '{"u":"pedernal_app","e":null,"t":null,"p":null,"i":null,"x":5,"a":null,"s":null}',
    );
  });

  it("el actor cambia la firma: no se puede reutilizar el token de un actor con otro", () => {
    const carga = { u: "pedernal_plataforma", e: null, t: null, p: null, i: null, x: 5, s: null };
    const delAdmin = firmarCarga(CLAVE, { ...carga, a: ADMIN });
    const delSistema = firmarCarga(CLAVE, { ...carga, a: ACTOR_DE_SISTEMA });
    const sinActor = firmarCarga(CLAVE, { ...carga, a: null });
    expect(new Set([delAdmin, delSistema, sinActor]).size).toBe(3);
    expect(partir(delAdmin).mac).not.toBe(partir(delSistema).mac);
  });

  it("otra clave (otro secreto o otro kid) da otra firma", () => {
    const carga = {
      u: "pedernal_app",
      e: EMPRESA,
      t: null,
      p: null,
      i: null,
      x: 5,
      a: null,
      s: null,
    };
    const base = firmarCarga(CLAVE, carga);
    expect(firmarCarga({ kid: 7, secreto: Buffer.alloc(32, 1) }, carga)).not.toBe(base);
    expect(firmarCarga({ kid: 8, secreto: SECRETO_DE_PRUEBA }, carga)).not.toBe(base);
  });
});

describe("firmarContexto: qué campos lleva cada puerta", () => {
  const AHORA_EN_S = 1_000_000_000;
  const VENCE = AHORA_EN_S + VIGENCIA_DEL_CONTEXTO_EN_S;
  const payloadDe = (contexto: Contexto) =>
    partir(firmarContexto(CLAVE, contexto, AHORA_EN_S)).payload;

  it("OPERATIVO: rol app, empresa y persona (o null si lo hace el sistema)", () => {
    expect(
      payloadDe({
        tipo: "OPERATIVO",
        empresaId: empresaId(EMPRESA),
        personaId: personaId(PERSONA),
        marcaDeEntrada: MARCA_PRINCIPAL_DE_PRUEBA,
        ahora: AHORA,
      }),
    ).toEqual({
      u: "pedernal_app",
      e: EMPRESA,
      t: null,
      p: PERSONA,
      i: null,
      x: VENCE,
      a: null,
      s: null,
    });
    expect(
      payloadDe({
        tipo: "OPERATIVO",
        empresaId: empresaId(EMPRESA),
        personaId: null,
        marcaDeEntrada: null,
        ahora: AHORA,
      }),
    ).toEqual({
      u: "pedernal_app",
      e: EMPRESA,
      t: null,
      p: null,
      i: null,
      x: VENCE,
      a: null,
      s: null,
    });
  });

  it("OPERATIVO: la marca de entrada NO viaja en el token (no es frontera de aislamiento, §B.10)", () => {
    const con = (marcaDeEntrada: MarcaComercialId | null) =>
      payloadDe({
        tipo: "OPERATIVO",
        empresaId: empresaId(EMPRESA),
        personaId: personaId(PERSONA),
        marcaDeEntrada,
        ahora: AHORA,
      });
    // Dos puertas distintas (o ninguna) dan exactamente el mismo token: sin claim `m` ni nada parecido.
    expect(con(MARCA_PRINCIPAL_DE_PRUEBA)).toEqual(con(OTRA_MARCA_DE_PRUEBA));
    expect(con(null)).toEqual(con(MARCA_PRINCIPAL_DE_PRUEBA));
    expect(Object.keys(con(MARCA_PRINCIPAL_DE_PRUEBA)).sort()).toEqual([
      "a",
      "e",
      "i",
      "p",
      "s",
      "t",
      "u",
      "x",
    ]);
  });

  it("GRUPO: rol grupo, tenant y persona; sin empresa", () => {
    expect(
      payloadDe({
        tipo: "GRUPO",
        tenantId: tenantId(TENANT),
        personaId: personaId(PERSONA),
        ahora: AHORA,
      }),
    ).toEqual({
      u: "pedernal_grupo",
      e: null,
      t: TENANT,
      p: PERSONA,
      i: null,
      x: VENCE,
      a: null,
      s: null,
    });
  });

  it("PLATAFORMA: solo el rol y el actor firmado (el id del administrador o `sistema`)", () => {
    expect(
      payloadDe({
        tipo: "PLATAFORMA",
        actor: { tipo: "ADMIN", id: adminPlataformaId(ADMIN) },
        ahora: AHORA,
      }),
    ).toEqual({
      u: "pedernal_plataforma",
      e: null,
      t: null,
      p: null,
      i: null,
      x: VENCE,
      a: ADMIN,
      s: null,
    });
    expect(
      payloadDe({
        tipo: "PLATAFORMA",
        actor: { tipo: "SISTEMA", proceso: "barrido-de-altas" },
        ahora: AHORA,
      }),
    ).toEqual({
      u: "pedernal_plataforma",
      e: null,
      t: null,
      p: null,
      i: null,
      x: VENCE,
      a: "sistema",
      s: null,
    });
    // El nombre del proceso no viaja: el actor firmado es siempre el mismo texto.
    expect(ACTOR_DE_SISTEMA).toBe("sistema");
  });

  it("TRABAJOS: solo el rol, sin actor", () => {
    expect(payloadDe({ tipo: "TRABAJOS", ahora: AHORA })).toEqual({
      u: "pedernal_trabajos",
      e: null,
      t: null,
      p: null,
      i: null,
      x: VENCE,
      a: null,
      s: null,
    });
  });

  it("un id de administrador que no es un uuid canónico en minúsculas se rechaza", () => {
    // Sin pasar por el constructor del identificador (que ya rechaza espacios): lo que se prueba
    // es la validación de la firma, que es la que protege a la base.
    const firmarAdmin = (id: string) =>
      firmarContexto(
        CLAVE,
        { tipo: "PLATAFORMA", actor: { tipo: "ADMIN", id: id as AdminPlataformaId }, ahora: AHORA },
        1,
      );
    for (const mal of [
      "sistema",
      "",
      ADMIN.toUpperCase(),
      ` ${ADMIN}`,
      `${ADMIN} `,
      `${ADMIN}0`,
      ADMIN.slice(1),
      ADMIN.replace("-", ""),
      `${ADMIN}\n`,
      "gggggggg-gggg-gggg-gggg-gggggggggggg",
      `x${ADMIN}`,
      `0${ADMIN}`,
      `${ADMIN}\n${ADMIN}`,
      `${ADMIN}-${ADMIN}`,
    ]) {
      expect(() => firmarAdmin(mal), JSON.stringify(mal)).toThrow(
        "el id del administrador debe ser un uuid canónico en minúsculas",
      );
    }
    expect(() => firmarAdmin(ADMIN)).not.toThrow();
    expect(adminPlataformaId(ADMIN)).toBe(ADMIN);
  });

  it("actorFirmado: el id del administrador, o `sistema` sin importar el nombre del proceso", () => {
    expect(actorFirmado({ tipo: "ADMIN", id: adminPlataformaId(ADMIN) })).toBe(ADMIN);
    expect(actorFirmado({ tipo: "SISTEMA", proceso: "barrido-de-altas" })).toBe(ACTOR_DE_SISTEMA);
    expect(actorFirmado({ tipo: "SISTEMA", proceso: ADMIN })).toBe("sistema");
    expect(() =>
      actorFirmado({ tipo: "ADMIN", id: ADMIN.toUpperCase() as AdminPlataformaId }),
    ).toThrow(new RangeError("el id del administrador debe ser un uuid canónico en minúsculas"));
    expect(() => actorFirmado({ tipo: "ADMIN", id: "sistema" as AdminPlataformaId })).toThrow(
      RangeError,
    );
  });

  it("INVITACION: rol app, el hash del token de invitación y (si ya ingresó) el usuario autenticado", () => {
    const sinUsuario = payloadDe({
      tipo: "INVITACION",
      tokenHash: HASH,
      usuarioAuth: null,
      ahora: AHORA,
    });
    expect(sinUsuario).toEqual({
      u: "pedernal_app",
      e: null,
      t: null,
      p: null,
      i: HASH,
      x: VENCE,
      a: null,
      s: null,
    });
    expect(
      payloadDe({
        tipo: "INVITACION",
        tokenHash: HASH,
        usuarioAuth: usuarioAuthId(USUARIO),
        ahora: AHORA,
      }),
    ).toEqual({ ...sinUsuario, s: USUARIO });
  });

  it("SESION: rol app, solo el usuario autenticado; sin empresa, tenant, persona ni invitación", () => {
    expect(
      payloadDe({ tipo: "SESION", usuarioAuth: usuarioAuthId(USUARIO), ahora: AHORA }),
    ).toEqual({
      u: "pedernal_app",
      e: null,
      t: null,
      p: null,
      i: null,
      x: VENCE,
      a: null,
      s: USUARIO,
    });
  });

  it("ninguna otra puerta firma `s`: sale null en operativo, grupo, plataforma y trabajos", () => {
    const contextos: Contexto[] = [
      {
        tipo: "OPERATIVO",
        empresaId: empresaId(EMPRESA),
        personaId: personaId(PERSONA),
        marcaDeEntrada: MARCA_PRINCIPAL_DE_PRUEBA,
        ahora: AHORA,
      },
      { tipo: "GRUPO", tenantId: tenantId(TENANT), personaId: personaId(PERSONA), ahora: AHORA },
      {
        tipo: "PLATAFORMA",
        actor: { tipo: "ADMIN", id: adminPlataformaId(ADMIN) },
        ahora: AHORA,
      },
      { tipo: "TRABAJOS", ahora: AHORA },
    ];
    for (const contexto of contextos) expect(payloadDe(contexto)["s"], contexto.tipo).toBeNull();
  });

  it("el usuario cambia la firma: el token de un usuario no sirve para otro", () => {
    const otro = usuarioAuthId("66666666-6666-4666-8666-666666666666");
    const de = (usuarioAuth: UsuarioAuthId) =>
      partir(firmarContexto(CLAVE, { tipo: "SESION", usuarioAuth, ahora: AHORA }, AHORA_EN_S));
    expect(de(usuarioAuthId(USUARIO)).mac).not.toBe(de(otro).mac);
    // Y el mismo contexto, la misma firma (determinista).
    expect(de(otro).mac).toBe(de(otro).mac);
  });

  it("un id de usuario que no es un uuid canónico en minúsculas no se firma (ni en sesión ni en invitación)", () => {
    const mal = [
      "",
      "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA",
      ` ${USUARIO}`,
      `${USUARIO} `,
      `${USUARIO}0`,
      USUARIO.slice(1),
      USUARIO.replace("-", ""),
      `${USUARIO}\n`,
      "gggggggg-gggg-gggg-gggg-gggggggggggg",
      `x${USUARIO}`,
      `${USUARIO}\n${USUARIO}`,
    ];
    for (const id of mal) {
      const usuarioAuth = id as UsuarioAuthId;
      const mensaje = "el id del usuario debe ser un uuid canónico en minúsculas";
      expect(() => usuarioFirmado(usuarioAuth), JSON.stringify(id)).toThrow(mensaje);
      expect(
        () => firmarContexto(CLAVE, { tipo: "SESION", usuarioAuth, ahora: AHORA }, 1),
        JSON.stringify(id),
      ).toThrow(mensaje);
      expect(
        () =>
          firmarContexto(
            CLAVE,
            { tipo: "INVITACION", tokenHash: HASH, usuarioAuth, ahora: AHORA },
            1,
          ),
        JSON.stringify(id),
      ).toThrow(mensaje);
    }
    expect(usuarioFirmado(usuarioAuthId(USUARIO))).toBe(USUARIO);
  });

  it("un tokenHash que no es un sha256 hex de 64 caracteres se rechaza", () => {
    for (const mal of ["", "abc", "AB".repeat(32), "zz".repeat(32), `${HASH}0`]) {
      expect(() =>
        firmarContexto(
          CLAVE,
          { tipo: "INVITACION", tokenHash: mal, usuarioAuth: null, ahora: AHORA },
          1,
        ),
      ).toThrow("tokenHash debe ser un sha256 en hexadecimal minúsculo (64 caracteres)");
    }
  });

  it("el rol de base de cada puerta", () => {
    expect(rolDeContexto("OPERATIVO")).toBe("pedernal_app");
    expect(rolDeContexto("INVITACION")).toBe("pedernal_app");
    expect(rolDeContexto("SESION")).toBe("pedernal_app");
    expect(rolDeContexto("GRUPO")).toBe("pedernal_grupo");
    expect(rolDeContexto("TRABAJOS")).toBe("pedernal_trabajos");
    expect(rolDeContexto("PLATAFORMA")).toBe("pedernal_plataforma");
  });
});

describe("vencimiento", () => {
  it("se calcula desde el reloj que recibe la función pura, no desde `contexto.ahora`", () => {
    const contexto: Contexto = { tipo: "TRABAJOS", ahora: new Date("1999-01-01T00:00:00Z") };
    for (const ahoraEnSegundos of [0, 1_000, 1_800_000_000]) {
      expect(partir(firmarContexto(CLAVE, contexto, ahoraEnSegundos)).payload["x"]).toBe(
        ahoraEnSegundos + 300,
      );
    }
    expect(VIGENCIA_DEL_CONTEXTO_EN_S).toBe(300);
  });

  it("dos instantes distintos dan tokens distintos (se firma de nuevo en cada intento)", () => {
    const contexto: Contexto = { tipo: "TRABAJOS", ahora: AHORA };
    expect(firmarContexto(CLAVE, contexto, 10)).not.toBe(firmarContexto(CLAVE, contexto, 11));
  });
});

describe("leerClaveDeContexto", () => {
  const HEX_64 = "0a".repeat(32);

  it("lee `<kid>:<hex>` válido", () => {
    const clave = leerClaveDeContexto(`12:${HEX_64}`);
    expect(clave.kid).toBe(12);
    expect(clave.secreto.toString("hex")).toBe(HEX_64);
    expect(leerClaveDeContexto(`1:${"AB".repeat(40)}`).secreto).toHaveLength(40);
    expect(leerClaveDeContexto(`32767:${HEX_64}\n`).kid).toBe(32767);
  });

  it("el nombre de la variable es PEDERNAL_CLAVE_CONTEXTO", () => {
    expect(PEDERNAL_CLAVE_CONTEXTO).toBe("PEDERNAL_CLAVE_CONTEXTO");
  });

  // Valores inválidos con un "secreto" reconocible: el mensaje de error jamás debe contenerlo.
  const MARCA = "deadbeefcafebabe";
  const invalidos: Array<[string, string | undefined]> = [
    ["faltante", undefined],
    ["vacío", ""],
    ["solo espacios", "   "],
    ["sin separador", `7${MARCA.repeat(8)}`],
    ["separadores de más", `7:${MARCA.repeat(8)}:1`],
    ["kid no numérico", `siete:${MARCA.repeat(8)}`],
    ["kid cero", `0:${MARCA.repeat(8)}`],
    ["kid negativo", `-1:${MARCA.repeat(8)}`],
    ["kid con ceros a la izquierda", `007:${MARCA.repeat(8)}`],
    ["kid fuera de smallint", `32768:${MARCA.repeat(8)}`],
    ["kid decimal", `1.5:${MARCA.repeat(8)}`],
    ["hex corto (31 bytes)", `7:${MARCA.repeat(3)}${"ab".repeat(7)}`],
    ["hex no hexadecimal", `7:${MARCA.repeat(7)}${"zz".repeat(8)}`],
    ["hex impar", `7:${MARCA.repeat(8)}a`],
    ["hex vacío", "7:"],
  ];

  it.each(invalidos)("rechaza %s con ErrorDeConfiguracion y sin filtrar el valor", (_, valor) => {
    let error: unknown;
    try {
      leerClaveDeContexto(valor);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ErrorDeConfiguracion);
    const mensaje = (error as Error).message;
    expect(mensaje).toContain(PEDERNAL_CLAVE_CONTEXTO);
    expect(mensaje).not.toContain(MARCA);
    if (valor !== undefined && valor.trim() !== "") expect(mensaje).not.toContain(valor.trim());
  });
});

describe("firmarContexto con el rol de sesión de la carga de la carta", () => {
  const ROL = "carga_tmp_0123456789abcdef";
  const AHORA_EN_S = 1_000_000_000;
  const operativo: Contexto = {
    tipo: "OPERATIVO",
    empresaId: empresaId(EMPRESA),
    personaId: personaId(PERSONA),
    marcaDeEntrada: MARCA_PRINCIPAL_DE_PRUEBA,
    ahora: AHORA,
  };
  const carga = (token: string): Record<string, unknown> => {
    const hex = token.split(".")[2] ?? "";
    return JSON.parse(Buffer.from(hex, "hex").toString("utf8")) as Record<string, unknown>;
  };

  it("firma u con el login efímero y deja igual el resto de la carga", () => {
    const con = carga(firmarContexto(CLAVE, operativo, AHORA_EN_S, ROL));
    const sin = carga(firmarContexto(CLAVE, operativo, AHORA_EN_S));
    expect(con["u"]).toBe(ROL);
    expect(sin["u"]).toBe("pedernal_app");
    expect({ ...con, u: "pedernal_app" }).toEqual(sin);
  });

  it("sin rol de sesión firma como siempre (el rol de la puerta)", () => {
    expect(carga(firmarContexto(CLAVE, operativo, AHORA_EN_S, undefined))["u"]).toBe(
      rolDeContexto("OPERATIVO"),
    );
  });

  it.each([
    "pedernal_app",
    "pedernal_plataforma",
    "carga_tmp_0123456789ABCDEF",
    "carga_tmp_0123456789abcde",
    "carga_tmp_0123456789abcdef0",
    "carga_tmp_0123456789abcdeg",
    "xcarga_tmp_0123456789abcdef",
    "carga_tmp_0123456789abcdef\n",
    "",
  ])("rechaza el rol de sesión %j (solo vale la forma de la carga)", (rol) => {
    expect(() => firmarContexto(CLAVE, operativo, AHORA_EN_S, rol)).toThrow(RangeError);
  });

  it("solo la puerta operativa admite un rol de sesión distinto", () => {
    const trabajos: Contexto = { tipo: "TRABAJOS", ahora: AHORA };
    const grupo: Contexto = {
      tipo: "GRUPO",
      tenantId: tenantId(TENANT),
      personaId: personaId(PERSONA),
      ahora: AHORA,
    };
    const sesion: Contexto = { tipo: "SESION", usuarioAuth: usuarioAuthId(USUARIO), ahora: AHORA };
    for (const otro of [trabajos, grupo, sesion]) {
      expect(() => firmarContexto(CLAVE, otro, AHORA_EN_S, ROL)).toThrow(RangeError);
    }
  });

  it("firmarAhora sin rol de sesión firma lo mismo que firmarContexto con el reloj real (el camino de siempre no cambia)", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
    try {
      const ahora = Math.floor(Date.now() / 1000);
      expect(firmarAhora(CLAVE, operativo)).toBe(firmarContexto(CLAVE, operativo, ahora));
      expect(firmarAhora(CLAVE, operativo, ROL)).toBe(firmarContexto(CLAVE, operativo, ahora, ROL));
    } finally {
      vi.useRealTimers();
    }
  });

  it("la forma permitida es exactamente el prefijo y 16 dígitos hexadecimales", () => {
    expect(FORMA_DEL_ROL_DE_CARGA.test(ROL)).toBe(true);
    expect(FORMA_DEL_ROL_DE_CARGA.test(`${ROL}x`)).toBe(false);
  });
});

describe("firmarContexto con el login de plataforma de la consola (H-5a)", () => {
  const AHORA_EN_S = 1_000_000_000;
  const LECTURA = "pedernal_plataforma_lectura";
  const plataforma: Contexto = {
    tipo: "PLATAFORMA",
    actor: { tipo: "ADMIN", id: adminPlataformaId(ADMIN) },
    ahora: AHORA,
  };
  const carga = (token: string): Record<string, unknown> => {
    const hex = token.split(".")[2] ?? "";
    return JSON.parse(Buffer.from(hex, "hex").toString("utf8")) as Record<string, unknown>;
  };

  it("la lista de lo permitido es exactamente el login de escritura y el de solo lectura", () => {
    expect([...ROLES_DE_SESION_DE_PLATAFORMA]).toEqual(["pedernal_plataforma", LECTURA]);
  });

  it("con el login de lectura firma u con ese nombre y deja igual el resto de la carga", () => {
    const con = carga(firmarContexto(CLAVE, plataforma, AHORA_EN_S, LECTURA));
    const sin = carga(firmarContexto(CLAVE, plataforma, AHORA_EN_S));
    expect(con["u"]).toBe(LECTURA);
    expect(sin["u"]).toBe("pedernal_plataforma");
    expect({ ...con, u: "pedernal_plataforma" }).toEqual(sin);
    expect(con["a"]).toBe(ADMIN);
  });

  it("con el login de escritura firma lo mismo que sin rol de sesión (la etapa 2 vuelve sola al valor de siempre)", () => {
    expect(firmarContexto(CLAVE, plataforma, AHORA_EN_S, "pedernal_plataforma")).toBe(
      firmarContexto(CLAVE, plataforma, AHORA_EN_S),
    );
  });

  it("firmarAhora pasa el rol de sesión de plataforma", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
    try {
      const ahora = Math.floor(Date.now() / 1000);
      expect(firmarAhora(CLAVE, plataforma, LECTURA)).toBe(
        firmarContexto(CLAVE, plataforma, ahora, LECTURA),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    "pedernal_app",
    "pedernal_grupo",
    "pedernal_trabajos",
    "pedernal_autenticacion_plataforma",
    "carga_tmp_0123456789abcdef",
    "PEDERNAL_PLATAFORMA_LECTURA",
    "pedernal_plataforma_lectura2",
    "xpedernal_plataforma",
    "pedernal_plataforma\n",
    " pedernal_plataforma",
    "",
  ])(
    "rechaza el rol de sesión %j en la puerta de plataforma (solo valen los dos de la lista)",
    (rol) => {
      expect(() => firmarContexto(CLAVE, plataforma, AHORA_EN_S, rol)).toThrow(RangeError);
      expect(() => firmarContexto(CLAVE, plataforma, AHORA_EN_S, rol)).toThrow(
        /^rol de sesión no permitido: .*login de plataforma/,
      );
    },
  );

  it("el login de lectura no se firma en ninguna otra puerta", () => {
    const operativo: Contexto = {
      tipo: "OPERATIVO",
      empresaId: empresaId(EMPRESA),
      personaId: personaId(PERSONA),
      marcaDeEntrada: MARCA_PRINCIPAL_DE_PRUEBA,
      ahora: AHORA,
    };
    const trabajos: Contexto = { tipo: "TRABAJOS", ahora: AHORA };
    const grupo: Contexto = {
      tipo: "GRUPO",
      tenantId: tenantId(TENANT),
      personaId: personaId(PERSONA),
      ahora: AHORA,
    };
    const sesion: Contexto = { tipo: "SESION", usuarioAuth: usuarioAuthId(USUARIO), ahora: AHORA };
    for (const otro of [operativo, trabajos, grupo, sesion]) {
      for (const rol of ROLES_DE_SESION_DE_PLATAFORMA) {
        expect(() => firmarContexto(CLAVE, otro, AHORA_EN_S, rol)).toThrow(RangeError);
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
