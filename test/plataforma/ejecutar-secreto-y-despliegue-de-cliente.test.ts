import { describe, expect, it, vi } from "vitest";
import { VARIABLE_DEL_PAQUETE_DE_CLIENTE } from "../../scripts/ejecutar-alta-de-cliente";
import {
  PEDIDOS_DE_SALUD,
  comprobarUltimoDespliegue,
  datosDelDespliegue,
  hostDeLaAppDelCliente,
  leerSuperficie,
  verificarEnElDominio,
} from "../../scripts/ejecutar-despliegue-de-cliente";
import {
  prepararSecretoDeInvitaciones,
  type EntradaDelSecretoDeInvitaciones,
} from "../../scripts/ejecutar-secreto-de-invitaciones-de-cliente";
import { PROYECTOS_DE_VERCEL_DE_CLIENTES } from "../../src/adaptadores/vercel/plan-de-variables";
import { err, ok } from "../../src/primitivas/resultado/resultado";

/**
 * Los dos pasos de apoyo del alta y del despliegue de un cliente, con todo inyectado: el secreto de invitaciones (se escribe en Vercel solo si la empresa no existe, y nunca se imprime) y
 * los datos y la verificación del despliegue (el proyecto sale de la lista cerrada; el dominio del cliente se mira con /api/salud y una redirección o protección no cuenta como OK).
 */

const PROYECTO = PROYECTOS_DE_VERCEL_DE_CLIENTES["cliente-hdn"] as string;
const TOKEN = ["tok", "centinela", "ABCdef123456"].join("-");
const CADENA = "postgres://dueno-centinela:clave-dueno-centinela@host-centinela.test/base";
const GENERADO = "ab12".repeat(16);
const PAQUETE = JSON.stringify({
  adminEmail: "admin.centinela@ejemplo.test",
  emailGerente: "gerente.centinela@ejemplo.test",
  cuit: "20123456786",
  razonSocial: "Razon Centinela SRL",
  nombreDeTenant: "Tenant Centinela",
});

function armarSecreto(
  opciones: {
    ambiente?: string | undefined;
    existe?: boolean | "falla";
    escritura?: ReturnType<typeof ok> | ReturnType<typeof err>;
    entorno?: Record<string, string | undefined>;
  } = {},
) {
  const entregadas: string[] = [];
  const salida: string[] = [];
  const errores: string[] = [];
  const comandos: string[] = [];
  const escribir = vi.fn(() =>
    Promise.resolve(opciones.escritura ?? ok(null)),
  ) as unknown as ReturnType<EntradaDelSecretoDeInvitaciones["clienteDeVercel"]>["escribir"];
  const proyectos: string[] = [];
  const entrada: EntradaDelSecretoDeInvitaciones = {
    ambiente: "ambiente" in opciones ? opciones.ambiente : "cliente-hdn",
    entorno: {
      PEDERNAL_DB_MIGRACIONES: CADENA,
      PEDERNAL_VERCEL_TOKEN: TOKEN,
      PEDERNAL_HOST_DE_LA_BASE: "host-centinela.test",
      [VARIABLE_DEL_PAQUETE_DE_CLIENTE]: PAQUETE,
      ...opciones.entorno,
    },
    empresaExiste: () =>
      opciones.existe === "falla"
        ? Promise.reject(new Error("falló " + CADENA))
        : Promise.resolve(opciones.existe === true),
    clienteDeVercel: (_token, proyecto) => {
      proyectos.push(proyecto);
      return { escribir } as unknown as ReturnType<
        EntradaDelSecretoDeInvitaciones["clienteDeVercel"]
      >;
    },
    entregar: (l) => entregadas.push(l),
    info: (l) => salida.push(l),
    error: (l) => errores.push(l),
    comando: (l) => comandos.push(l),
    generar: () => GENERADO,
  };
  return { entrada, entregadas, escribir, proyectos, salida, errores, comandos };
}

describe("secreto de invitaciones del cliente", () => {
  it("empresa nueva: lo escribe en el proyecto de Vercel DE LA LISTA CERRADA (pisando) y lo entrega al alta, tapado", async () => {
    const t = armarSecreto();
    expect(await prepararSecretoDeInvitaciones(t.entrada)).toBe(0);
    expect(t.proyectos).toEqual([PROYECTO]);
    expect(t.escribir).toHaveBeenCalledWith(
      "PEDERNAL_SECRETO_INVITACIONES",
      GENERADO,
      "production",
      {
        pisar: true,
      },
    );
    expect(t.entregadas).toEqual([`PEDERNAL_SECRETO_INVITACIONES=${GENERADO}`]);
    expect(t.comandos).toContain(`::add-mask::${GENERADO}`);
  });

  it("«ya hay alta» no depende del CUIT del paquete: la consulta recibe solo la cadena", async () => {
    const t = armarSecreto({ existe: true });
    const consulta = vi.fn(() => Promise.resolve(true));
    expect(await prepararSecretoDeInvitaciones({ ...t.entrada, empresaExiste: consulta })).toBe(0);
    expect(consulta).toHaveBeenCalledWith(CADENA);
    expect(t.escribir).not.toHaveBeenCalled();
  });

  it("empresa ya creada: NO escribe nada en Vercel (la invitación emitida sigue válida) y entrega un valor de relleno", async () => {
    const t = armarSecreto({ existe: true });
    expect(await prepararSecretoDeInvitaciones(t.entrada)).toBe(0);
    expect(t.escribir).not.toHaveBeenCalled();
    expect(t.entregadas).toHaveLength(1);
    expect(t.salida.join("\n")).toContain("NO se toca");
  });

  it("si Vercel rechaza la escritura, no entrega nada y falla (no se crea la empresa)", async () => {
    const t = armarSecreto({ escritura: err({ motivo: "403", incierta: false }) });
    expect(await prepararSecretoDeInvitaciones(t.entrada)).toBe(1);
    expect(t.entregadas).toEqual([]);
  });

  it("si la base no responde, falla sin repetir la cadena", async () => {
    const t = armarSecreto({ existe: "falla" });
    expect(await prepararSecretoDeInvitaciones(t.entrada)).toBe(1);
    expect(t.escribir).not.toHaveBeenCalled();
    expect(t.errores.join("\n")).not.toContain("clave-dueno-centinela");
  });

  it.each([
    ["ambiente fuera de la lista", { ambiente: "preview" }],
    ["sin ambiente", { ambiente: undefined }],
    ["sin cadena", { entorno: { PEDERNAL_DB_MIGRACIONES: "" } }],
    ["cadena al pooler", { entorno: { PEDERNAL_DB_MIGRACIONES: "postgres://u:p@h-pooler.x/db" } }],
    ["sin token", { entorno: { PEDERNAL_VERCEL_TOKEN: undefined } }],
    [
      "cadena de otra base",
      { entorno: { PEDERNAL_DB_MIGRACIONES: "postgres://u:p@otro.test/db" } },
    ],
    ["sin host declarado", { entorno: { PEDERNAL_HOST_DE_LA_BASE: undefined } }],
    ["paquete roto", { entorno: { [VARIABLE_DEL_PAQUETE_DE_CLIENTE]: "{" } }],
  ])("cierra ante la duda: %s", async (_n, cambios) => {
    const t = armarSecreto(cambios);
    expect(await prepararSecretoDeInvitaciones(t.entrada)).toBe(2);
    expect(t.escribir).not.toHaveBeenCalled();
    expect(t.entregadas).toEqual([]);
  });

  it("nada sensible sale en lo que se imprime", async () => {
    for (const opciones of [{}, { existe: true as const }, { existe: "falla" as const }]) {
      const t = armarSecreto(opciones);
      await prepararSecretoDeInvitaciones(t.entrada);
      const texto = [...t.salida, ...t.errores].join("\n");
      for (const p of [
        TOKEN,
        GENERADO,
        "clave-dueno-centinela",
        "20123456786",
        "admin.centinela",
      ]) {
        expect(texto).not.toContain(p);
      }
    }
  });
});

const TOKEN_DE_VERCEL = {
  PEDERNAL_VERCEL_TOKEN: TOKEN,
  PEDERNAL_DB_MIGRACIONES: CADENA,
  PEDERNAL_HOST_DE_LA_BASE: "host-centinela.test",
};

describe("datos del despliegue del cliente", () => {
  const armar = (
    respuesta: { estado: number; cuerpo: string } | "falla",
    ambiente: string | undefined,
    entorno: Record<string, string | undefined>,
  ) => {
    const entregadas: string[] = [];
    const errores: string[] = [];
    const pedidos: Array<{ url: string; encabezados: unknown }> = [];
    const entrada = {
      ambiente,
      superficie: "web",
      entorno,
      pedir: (url: string, encabezados?: Readonly<Record<string, string>>) => {
        pedidos.push({ url, encabezados });
        return respuesta === "falla"
          ? Promise.reject(new Error(TOKEN))
          : Promise.resolve(respuesta);
      },
      entregar: (l: string) => entregadas.push(l),
      info: () => undefined,
      error: (l: string) => errores.push(l),
    };
    return { entrada, entregadas, errores, pedidos };
  };

  it("el proyecto sale de la lista cerrada, el token viaja solo en el encabezado y entrega la cuenta y el proyecto", async () => {
    const t = armar(
      { estado: 200, cuerpo: JSON.stringify({ id: PROYECTO, accountId: "team_abc123" }) },
      "cliente-hdn",
      TOKEN_DE_VERCEL,
    );
    expect(await datosDelDespliegue(t.entrada)).toBe(0);
    expect(t.pedidos).toHaveLength(1);
    expect(t.pedidos[0]?.url).toContain(`/v9/projects/${PROYECTO}`);
    expect(t.pedidos[0]?.url).not.toContain(TOKEN);
    expect(t.pedidos[0]?.encabezados).toEqual({ authorization: `Bearer ${TOKEN}` });
    expect(t.entregadas).toEqual(["VERCEL_ORG_ID=team_abc123", `VERCEL_PROJECT_ID=${PROYECTO}`]);
  });

  it.each([
    ["ambiente fuera de la lista", "preview", TOKEN_DE_VERCEL, 2],
    ["sin ambiente", undefined, TOKEN_DE_VERCEL, 2],
    ["sin token", "cliente-hdn", { ...TOKEN_DE_VERCEL, PEDERNAL_VERCEL_TOKEN: undefined }, 2],
    [
      "cadena de otra base",
      "cliente-hdn",
      { ...TOKEN_DE_VERCEL, PEDERNAL_DB_MIGRACIONES: "postgres://u:p@otro.test/db" },
      2,
    ],
    [
      "sin host declarado",
      "cliente-hdn",
      { ...TOKEN_DE_VERCEL, PEDERNAL_HOST_DE_LA_BASE: undefined },
      2,
    ],
  ])("cierra ante la duda: %s (no consulta nada)", async (_n, ambiente, entorno, codigo) => {
    const t = armar({ estado: 200, cuerpo: "{}" }, ambiente, entorno);
    expect(await datosDelDespliegue(t.entrada)).toBe(codigo);
    expect(t.pedidos).toEqual([]);
    expect(t.entregadas).toEqual([]);
  });

  it.each([
    ["Vercel dice 403", { estado: 403, cuerpo: "{}" }],
    ["cuerpo que no es JSON", { estado: 200, cuerpo: "<html>" }],
    [
      "otro proyecto",
      { estado: 200, cuerpo: JSON.stringify({ id: "prj_otro", accountId: "team_abc123" }) },
    ],
    ["sin cuenta", { estado: 200, cuerpo: JSON.stringify({ id: PROYECTO }) }],
    [
      "cuenta con caracteres raros",
      { estado: 200, cuerpo: JSON.stringify({ id: PROYECTO, accountId: "a b\nVERCEL_X=1" }) },
    ],
    ["falla de red", "falla" as const],
  ])("no entrega nada si Vercel no confirma el proyecto: %s", async (_n, respuesta) => {
    const t = armar(respuesta, "cliente-hdn", TOKEN_DE_VERCEL);
    expect(await datosDelDespliegue(t.entrada)).toBe(1);
    expect(t.entregadas).toEqual([]);
    expect(t.errores.join("\n")).not.toContain(TOKEN);
  });
});

describe("verificación del despliegue en el dominio del cliente", () => {
  const HOST = "app.hotelesdelneuquen.com.ar";
  const DATOS = {
    dominios: [
      { host: HOST, superficie: "APP", titular: "OPERADOR" },
      { host: "carta.hotelesdelneuquen.com.ar", superficie: "CARTA", titular: "OPERADOR" },
    ],
  };
  const armar = (
    respuestas: Array<{ estado: number; cuerpo: string } | "falla">,
    ambiente: string | null = "cliente-hdn",
    datos: unknown = DATOS,
  ) => {
    const cola = [...respuestas];
    const pedidos: string[] = [];
    const esperas: number[] = [];
    const salida: string[] = [];
    const errores: string[] = [];
    const leidos: string[] = [];
    return {
      pedidos,
      esperas,
      salida,
      errores,
      leidos,
      entrada: {
        ambiente: ambiente ?? undefined,
        superficie: "web",
        leerDatosDelCliente: (codigo: string) => {
          leidos.push(codigo);
          return datos;
        },
        pedir: (u: string) => {
          pedidos.push(u);
          const r = cola.length > 1 ? cola.shift() : cola[0];
          return r === "falla" || r === undefined
            ? Promise.reject(new Error("red"))
            : Promise.resolve(r);
        },
        esperar: (ms: number) => {
          esperas.push(ms);
          return Promise.resolve();
        },
        info: (l: string) => salida.push(l),
        error: (l: string) => errores.push(l),
      },
    };
  };
  const SANO = { estado: 200, cuerpo: '{"ok":true}' };

  it("200 con ok=true en el dominio de la app del cliente: LISTO (solo ese dominio, por HTTPS)", async () => {
    const t = armar([SANO]);
    expect(await verificarEnElDominio(t.entrada)).toBe(0);
    expect(t.leidos).toEqual(["hdn"]);
    expect(t.pedidos).toEqual([`https://${HOST}/api/salud`]);
  });

  it("reintenta un dominio que todavía no contesta (alias que tarda) y termina en LISTO", async () => {
    const t = armar([{ estado: 502, cuerpo: "" }, "falla", { estado: 404, cuerpo: "" }, SANO]);
    expect(await verificarEnElDominio(t.entrada)).toBe(0);
    expect(t.pedidos).toHaveLength(4);
    expect(t.esperas).toHaveLength(3);
  });

  it.each([301, 302, 307, 308, 401, 403])(
    "%s: NO VERIFICADO (código 3) sin reintentos, nunca un OK silencioso",
    async (estado) => {
      const t = armar([{ estado, cuerpo: "" }]);
      expect(await verificarEnElDominio(t.entrada)).toBe(3);
      expect(t.pedidos).toHaveLength(1);
      expect(t.esperas).toEqual([]);
      expect(t.errores.join("\n")).toContain("NO VERIFICADO");
      expect(t.salida).toEqual([]);
    },
  );

  it("200 sin ok=true no es sano: agota los intentos y falla (código 1)", async () => {
    const t = armar([{ estado: 200, cuerpo: '{"ok":false}' }]);
    expect(await verificarEnElDominio(t.entrada)).toBe(1);
    expect(t.pedidos).toHaveLength(PEDIDOS_DE_SALUD);
    expect(t.salida).toEqual([]);
  });

  it("503 y cuerpo que no es JSON tampoco son sanos", async () => {
    const t = armar([
      { estado: 503, cuerpo: '{"ok":false}' },
      { estado: 200, cuerpo: "<html>" },
    ]);
    expect(await verificarEnElDominio(t.entrada)).toBe(1);
    expect(t.pedidos).toHaveLength(PEDIDOS_DE_SALUD);
  });

  it("el mensaje de error no lleva el token ni datos personales (solo el host público y el estado)", async () => {
    const t = armar([{ estado: 302, cuerpo: "location: https://vercel.com/sso?token=SECRETO" }]);
    await verificarEnElDominio(t.entrada);
    const texto = t.errores.join("\n");
    expect(texto).not.toContain("SECRETO");
    expect(texto).toContain(HOST);
  });

  it.each([null, "", "preview", "cliente-otro", "cliente-", "cliente-hdn/../x"])(
    "un ambiente fuera de la lista cerrada (%s) se rechaza sin leer ni pedir nada",
    async (ambiente) => {
      const t = armar([SANO], ambiente);
      expect(await verificarEnElDominio(t.entrada)).toBe(2);
      expect(t.leidos).toEqual([]);
      expect(t.pedidos).toEqual([]);
    },
  );

  it("si los datos del cliente no dan un único dominio APP válido: código 2 sin pedir nada", async () => {
    for (const datos of [
      null,
      {},
      { dominios: [] },
      { dominios: [{ host: HOST, superficie: "CARTA" }] },
    ]) {
      const t = armar([SANO], "cliente-hdn", datos);
      expect(await verificarEnElDominio(t.entrada)).toBe(2);
      expect(t.pedidos).toEqual([]);
    }
  });

  it("si no se puede leer el archivo del cliente: código 2 sin pedir nada", async () => {
    const t = armar([SANO]);
    const entrada = {
      ...t.entrada,
      leerDatosDelCliente: () => {
        throw new Error("no existe");
      },
    };
    expect(await verificarEnElDominio(entrada)).toBe(2);
    expect(t.pedidos).toEqual([]);
  });

  describe("hostDeLaAppDelCliente (lista de lo permitido)", () => {
    const con = (host: unknown) => ({ dominios: [{ host, superficie: "APP" }] });
    it("acepta un nombre de dominio en minúsculas", () => {
      expect(hostDeLaAppDelCliente(con(HOST))).toBe(HOST);
    });
    it.each([
      "https://app.ejemplo.com",
      "app.ejemplo.com/ruta",
      "app.ejemplo.com:8443",
      "app@ejemplo.com",
      "evil.test@app.ejemplo.com",
      "APP.ejemplo.com",
      "localhost",
      "-app.ejemplo.com",
      "app..ejemplo.com",
      "app.ejemplo.com ",
      "",
      42,
      null,
    ])("rechaza %j", (host) => {
      expect(hostDeLaAppDelCliente(con(host))).toBeNull();
    });
    it("rechaza dos dominios APP (ambiguo)", () => {
      expect(
        hostDeLaAppDelCliente({
          dominios: [
            { host: HOST, superficie: "APP" },
            { host: "otra.ejemplo.com", superficie: "APP" },
          ],
        }),
      ).toBeNull();
    });
  });

  it("el archivo real del hotel da exactamente app.hotelesdelneuquen.com.ar", async () => {
    const { readFileSync } = await import("node:fs");
    const datos = JSON.parse(readFileSync("scripts/clientes/hdn.json", "utf8")) as unknown;
    expect(hostDeLaAppDelCliente(datos)).toBe(HOST);
  });
});

describe("comprobar el último despliegue de producción del cliente (antes de emitir)", () => {
  const DIRECCION = "https://pedernal-hdn-abc123.vercel.app";
  const armar = (
    respuesta: { estado: number; cuerpo: string } | "falla",
    direccion: string | undefined,
    ambiente: string | undefined,
  ) => {
    const errores: string[] = [];
    const info: string[] = [];
    const pedidos: Array<{ url: string; h: unknown }> = [];
    return {
      errores,
      info,
      pedidos,
      entrada: {
        ambiente,
        superficie: "web",
        direccion,
        entorno: { PEDERNAL_VERCEL_TOKEN: TOKEN },
        pedir: (url: string, h?: Readonly<Record<string, string>>) => {
          pedidos.push({ url, h });
          return respuesta === "falla"
            ? Promise.reject(new Error(TOKEN))
            : Promise.resolve(respuesta);
        },
        info: (l: string) => info.push(l),
        error: (l: string) => errores.push(l),
      },
    };
  };
  const lista = (url: string, state: string) => ({
    estado: 200,
    cuerpo: JSON.stringify({ deployments: [{ url, state, target: "production" }] }),
  });

  it("confirma cuando el último despliegue de producción es el recién hecho y está READY (consulta el proyecto de la lista, token solo en el encabezado)", async () => {
    const t = armar(lista("pedernal-hdn-abc123.vercel.app", "READY"), DIRECCION, "cliente-hdn");
    expect(await comprobarUltimoDespliegue(t.entrada)).toBe(0);
    expect(t.pedidos).toHaveLength(1);
    expect(t.pedidos[0]?.url).toContain(`projectId=${PROYECTO}`);
    expect(t.pedidos[0]?.url).toContain("target=production");
    expect(t.pedidos[0]?.url).not.toContain(TOKEN);
    expect(t.pedidos[0]?.h).toEqual({ authorization: `Bearer ${TOKEN}` });
  });

  it.each([
    ["otro despliegue lo reemplazó", lista("pedernal-hdn-otro.vercel.app", "READY")],
    ["todavía no está listo", lista("pedernal-hdn-abc123.vercel.app", "BUILDING")],
    ["con error", lista("pedernal-hdn-abc123.vercel.app", "ERROR")],
    ["la lista viene vacía", { estado: 200, cuerpo: JSON.stringify({ deployments: [] }) }],
    ["Vercel dice 403", { estado: 403, cuerpo: "{}" }],
    ["cuerpo que no es JSON", { estado: 200, cuerpo: "<html>" }],
    ["falla de red", "falla" as const],
  ])("no confirma (no se emite nada): %s", async (_n, respuesta) => {
    const t = armar(respuesta, DIRECCION, "cliente-hdn");
    expect(await comprobarUltimoDespliegue(t.entrada)).toBe(1);
    expect(t.errores.join("\n")).toContain("No se emite nada");
    expect(t.errores.join("\n")).not.toContain(TOKEN);
  });

  it.each([
    ["ambiente fuera de la lista", DIRECCION, "preview"],
    ["sin dirección", undefined, "cliente-hdn"],
    ["dirección que no es de vercel.app", "https://evil.example/x", "cliente-hdn"],
  ])("cierra ante la duda sin consultar: %s", async (_n, direccion, ambiente) => {
    const t = armar(lista("x.vercel.app", "READY"), direccion, ambiente);
    expect(await comprobarUltimoDespliegue(t.entrada)).toBe(2);
    expect(t.pedidos).toEqual([]);
  });
});

describe("despliegue de la CONSOLA de un cliente (superficie consola; dueño, 14/12/2026)", () => {
  const ID_DE_LA_CONSOLA = "prj_ConsolaHdnConsolaHdnConsola1";
  const TOKEN_CONSOLA = ["tok", "consola", "XYZuvw987654"].join("-");
  const ENTORNO = {
    ...TOKEN_DE_VERCEL,
    PEDERNAL_VERCEL_TOKEN: undefined,
    PEDERNAL_VERCEL_TOKEN_CONSOLA: TOKEN_CONSOLA,
  };
  const PROYECTO_OK = {
    estado: 200,
    cuerpo: JSON.stringify({
      id: ID_DE_LA_CONSOLA,
      name: "pedernal-plataforma-hdn",
      accountId: "team_abc123",
    }),
  };
  const pedidor = (respuestas: Array<{ estado: number; cuerpo: string } | "falla">) => {
    const cola = [...respuestas];
    const pedidos: Array<{ url: string; h: unknown }> = [];
    const pedir = (url: string, h?: Readonly<Record<string, string>>) => {
      pedidos.push({ url, h });
      const r = cola.length > 1 ? cola.shift() : cola[0];
      return r === "falla" || r === undefined
        ? Promise.reject(new Error(TOKEN_CONSOLA))
        : Promise.resolve(r);
    };
    return { pedir, pedidos };
  };

  it("leerSuperficie acepta solo web y consola", () => {
    expect(leerSuperficie("web")).toBe("web");
    expect(leerSuperficie("consola")).toBe("consola");
    for (const t of ["Consola", "app", "", undefined, "web "]) expect(leerSuperficie(t)).toBeNull();
  });

  it("datos: el proyecto se pide por NOMBRE (pedernal-plataforma-hdn) con el token de la consola y se entrega el id que confirma Vercel", async () => {
    const p = pedidor([PROYECTO_OK]);
    const entregadas: string[] = [];
    const errores: string[] = [];
    const codigo = await datosDelDespliegue({
      ambiente: "cliente-hdn",
      superficie: "consola",
      entorno: ENTORNO,
      pedir: p.pedir,
      entregar: (l) => entregadas.push(l),
      info: () => undefined,
      error: (l) => errores.push(l),
    });
    expect(errores).toEqual([]);
    expect(codigo).toBe(0);
    expect(p.pedidos).toHaveLength(1);
    expect(p.pedidos[0]?.url).toBe(
      "https://api.vercel.com/v9/projects/pedernal-plataforma-hdn?slug=alepozod",
    );
    expect(p.pedidos[0]?.h).toEqual({ authorization: `Bearer ${TOKEN_CONSOLA}` });
    expect(entregadas).toEqual([
      "VERCEL_ORG_ID=team_abc123",
      `VERCEL_PROJECT_ID=${ID_DE_LA_CONSOLA}`,
    ]);
  });

  it.each([
    ["el token de la web en vez del de la consola", { ...TOKEN_DE_VERCEL }],
    ["sin token de la consola", { ...ENTORNO, PEDERNAL_VERCEL_TOKEN_CONSOLA: undefined }],
    ["cadena de otra base", { ...ENTORNO, PEDERNAL_DB_MIGRACIONES: "postgres://u:p@otro.test/db" }],
  ])("datos: cierra sin consultar nada con %s", async (_n, entorno) => {
    const p = pedidor([PROYECTO_OK]);
    const entregadas: string[] = [];
    const codigo = await datosDelDespliegue({
      ambiente: "cliente-hdn",
      superficie: "consola",
      entorno,
      pedir: p.pedir,
      entregar: (l) => entregadas.push(l),
      info: () => undefined,
      error: () => undefined,
    });
    expect(codigo).toBe(2);
    expect(p.pedidos).toEqual([]);
    expect(entregadas).toEqual([]);
  });

  it.each([
    ["superficie fuera de la lista", "cliente-hdn", "app"],
    ["sin superficie", "cliente-hdn", undefined],
    ["la consola de preview no es de un cliente", "preview", "consola"],
    ["cliente fuera de la lista", "cliente-otro", "consola"],
  ])("datos: falla cerrado con %s", async (_n, ambiente, superficie) => {
    const p = pedidor([PROYECTO_OK]);
    const codigo = await datosDelDespliegue({
      ambiente,
      superficie,
      entorno: ENTORNO,
      pedir: p.pedir,
      entregar: () => undefined,
      info: () => undefined,
      error: () => undefined,
    });
    expect(codigo).toBe(2);
    expect(p.pedidos).toEqual([]);
  });

  it.each([
    [
      "otro nombre",
      { id: ID_DE_LA_CONSOLA, name: "pedernal-plataforma", accountId: "team_abc123" },
    ],
    [
      "id sin forma prj_",
      { id: "otro", name: "pedernal-plataforma-hdn", accountId: "team_abc123" },
    ],
    ["sin cuenta", { id: ID_DE_LA_CONSOLA, name: "pedernal-plataforma-hdn" }],
  ])("datos: no entrega nada si Vercel no confirma la consola (%s)", async (_n, cuerpo) => {
    const p = pedidor([{ estado: 200, cuerpo: JSON.stringify(cuerpo) }]);
    const entregadas: string[] = [];
    const errores: string[] = [];
    const codigo = await datosDelDespliegue({
      ambiente: "cliente-hdn",
      superficie: "consola",
      entorno: ENTORNO,
      pedir: p.pedir,
      entregar: (l) => entregadas.push(l),
      info: () => undefined,
      error: (l) => errores.push(l),
    });
    expect(codigo).toBe(1);
    expect(entregadas).toEqual([]);
    expect(errores.join("\n")).not.toContain(TOKEN_CONSOLA);
  });

  const verificar = (respuestas: Array<{ estado: number; cuerpo: string } | "falla">) => {
    const p = pedidor(respuestas);
    const salida: string[] = [];
    const errores: string[] = [];
    const leidos: string[] = [];
    const entrada = {
      ambiente: "cliente-hdn",
      superficie: "consola",
      leerDatosDelCliente: (codigo: string) => {
        leidos.push(codigo);
        return {};
      },
      pedir: p.pedir,
      esperar: () => Promise.resolve(),
      info: (l: string) => salida.push(l),
      error: (l: string) => errores.push(l),
    };
    return { entrada, pedidos: p.pedidos, salida, errores, leidos };
  };
  const INGRESO = { estado: 200, cuerpo: "<html><h1>Consola de plataforma</h1></html>" };

  it("verificar: mira /ingreso del host de la consola (bajo pedernal.com.ar) y da LISTO con la marca del ingreso", async () => {
    const t = verificar([INGRESO]);
    expect(await verificarEnElDominio(t.entrada)).toBe(0);
    expect(t.pedidos.map((x) => x.url)).toEqual(["https://consola-hdn.pedernal.com.ar/ingreso"]);
    expect(t.leidos).toEqual([]);
    expect(t.salida.join("\n")).toContain("LISTO");
  });

  it("verificar: un 200 sin la marca (otra página) no es la consola: agota los intentos y falla", async () => {
    const t = verificar([{ estado: 200, cuerpo: '{"ok":true}' }]);
    expect(await verificarEnElDominio(t.entrada)).toBe(1);
    expect(t.pedidos).toHaveLength(PEDIDOS_DE_SALUD);
  });

  it.each([302, 401, 403])(
    "verificar: %s es NO VERIFICADO (no se sigue ni se reintenta)",
    async (estado) => {
      const t = verificar([{ estado, cuerpo: "" }]);
      expect(await verificarEnElDominio(t.entrada)).toBe(3);
      expect(t.pedidos).toHaveLength(1);
    },
  );

  it("verificar: superficie fuera de la lista no pide nada", async () => {
    const t = verificar([INGRESO]);
    expect(await verificarEnElDominio({ ...t.entrada, superficie: "otra" })).toBe(2);
    expect(t.pedidos).toEqual([]);
  });

  it("comprobar: resuelve el id por nombre y lista los despliegues de ESE id, con el token de la consola", async () => {
    const p = pedidor([
      PROYECTO_OK,
      {
        estado: 200,
        cuerpo: JSON.stringify({
          deployments: [{ url: "pedernal-plataforma-hdn-abc.vercel.app", state: "READY" }],
        }),
      },
    ]);
    const codigo = await comprobarUltimoDespliegue({
      ambiente: "cliente-hdn",
      superficie: "consola",
      direccion: "https://pedernal-plataforma-hdn-abc.vercel.app",
      entorno: ENTORNO,
      pedir: p.pedir,
      info: () => undefined,
      error: () => undefined,
    });
    expect(codigo).toBe(0);
    expect(p.pedidos).toHaveLength(2);
    expect(p.pedidos[1]?.url).toContain(`projectId=${ID_DE_LA_CONSOLA}`);
    for (const x of p.pedidos) expect(x.h).toEqual({ authorization: `Bearer ${TOKEN_CONSOLA}` });
  });

  it("comprobar: si Vercel no confirma la consola, no lista despliegues y falla", async () => {
    const p = pedidor([{ estado: 403, cuerpo: "{}" }]);
    const codigo = await comprobarUltimoDespliegue({
      ambiente: "cliente-hdn",
      superficie: "consola",
      direccion: "https://pedernal-plataforma-hdn-abc.vercel.app",
      entorno: ENTORNO,
      pedir: p.pedir,
      info: () => undefined,
      error: () => undefined,
    });
    expect(codigo).toBe(1);
    expect(p.pedidos).toHaveLength(1);
  });
});
