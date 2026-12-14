import { describe, expect, it } from "vitest";
import {
  DESTINO_DE_LA_CONSOLA_DE_CLIENTE,
  ejecutarCargaDeLaConsolaDeCliente,
  type EntradaDeCargaDeLaConsolaDeCliente,
} from "../../scripts/ejecutar-cargar-entorno-consola-de-cliente";
import type {
  CambioDeLaConsola,
  EstadoDeLaConsola,
  OpcionesDeConsola,
} from "../../src/adaptadores/postgres/consola-de-plataforma";
import type { ClienteDeVariables } from "../../src/adaptadores/vercel/cliente-vercel";
import type { VariableRemota } from "../../src/adaptadores/vercel/plan-de-variables";
import { err, ok } from "../../src/primitivas/resultado/resultado";

/**
 * La carga de la consola de un CLIENTE con todo inyectado (sin base ni Vercel): solo un cliente con consola de la lista cerrada; `ver` no escribe; `aplicar` da login SOLO al rol de lectura
 * y al de autenticación y carga tres variables en production del proyecto confirmado por nombre; repetir no cambia nada (solo renueva la vigencia); el rol que escribe con login corta todo;
 * si Vercel falla la base se deshace; y ningún secreto sale por la salida.
 */

const DUENO =
  "postgres://dueno-centinela:clave-dueno-centinela@ep-hotel-1.sa-east-1.aws.neon.tech/base";
const HOST = "ep-hotel-1.sa-east-1.aws.neon.tech";
const TOKEN = "token-consola-centinela-123";
const ID = "prj_ConsolaHdnConsolaHdnConsola1";
const BYTES = Buffer.from("ef".repeat(32), "hex");
const HEX = BYTES.toString("hex");

const variable = (key: string, cambios: Partial<VariableRemota> = {}): VariableRemota => ({
  id: `id-${key}`,
  key,
  type: "sensitive",
  target: ["production"],
  gitBranch: null,
  customEnvironmentIds: [],
  ...cambios,
});
const CARGADAS = ["PEDERNAL_CLAVE_CONTEXTO", "PEDERNAL_DB_AUTENTICACION", "PEDERNAL_DB_PLATAFORMA"];
const DEL_DUENO = [
  "PEDERNAL_HOST_DE_LA_CONSOLA",
  "PEDERNAL_AUTH_SECRETO_PLATAFORMA",
  "GOOGLE_CLIENT_ID_PLATAFORMA",
  "GOOGLE_CLIENT_SECRET_PLATAFORMA",
  "PEDERNAL_HOSTS_PROTEGIDOS",
];

type Escritura = { proyecto: string; key: string; valor: string; destino: string };

function armar(
  opciones: {
    entorno?: Record<string, string | undefined>;
    consola?: VariableRemota[];
    fallaAlEscribir?: string;
    lecturaEntra?: boolean;
    autenticacionEntra?: boolean;
    plataformaEntra?: boolean;
    plataformaDespues?: boolean;
    faltaElRol?: string;
    proyecto?: { estado: number; cuerpo: string };
  } = {},
) {
  const salida: string[] = [];
  const errores: string[] = [];
  const comandos: string[] = [];
  const escrituras: Escritura[] = [];
  const cambios: Array<{ cambio: CambioDeLaConsola; opciones: OpcionesDeConsola | undefined }> = [];
  const pedidos: Array<{ url: string; h: unknown }> = [];
  let transaccionAbierta = false;
  let lecturas = 0;
  const crearCliente = (token: string, proyecto: string): ClienteDeVariables => {
    expect(token).toBe(TOKEN);
    return {
      listar: () => Promise.resolve(ok(opciones.consola ?? [])),
      escribir: async (key, valor, destino) => {
        await Promise.resolve();
        expect(transaccionAbierta).toBe(true);
        if (opciones.fallaAlEscribir === key) {
          return err({ motivo: `Vercel respondió 500 (${valor.slice(0, 6)})`, incierta: true });
        }
        escrituras.push({ proyecto, key, valor, destino });
        return ok(null);
      },
      borrar: () => Promise.resolve(ok(null)),
      quitarDestinos: () => Promise.resolve(ok(null)),
    };
  };
  const estado = (despues: boolean): EstadoDeLaConsola => {
    const rol = (nombre: string, entra: boolean) => ({
      existe: opciones.faltaElRol !== nombre,
      puedeEntrar: entra,
      diasParaVencer: entra ? 45 : null,
    });
    return {
      kidMaximo: 1,
      roles: {
        pedernal_plataforma: rol(
          "pedernal_plataforma",
          despues
            ? (opciones.plataformaDespues ?? opciones.plataformaEntra ?? false)
            : (opciones.plataformaEntra ?? false),
        ),
        pedernal_plataforma_lectura: rol(
          "pedernal_plataforma_lectura",
          despues || (opciones.lecturaEntra ?? false),
        ),
        pedernal_autenticacion_plataforma: rol(
          "pedernal_autenticacion_plataforma",
          despues || (opciones.autenticacionEntra ?? false),
        ),
      },
    };
  };
  const entrada: EntradaDeCargaDeLaConsolaDeCliente = {
    entorno: {
      AMBIENTE: "cliente-hdn",
      MODO: "aplicar",
      ROTAR: "false",
      PEDERNAL_DB_MIGRACIONES: DUENO,
      PEDERNAL_HOST_DE_LA_BASE: HOST,
      PEDERNAL_VERCEL_TOKEN_CONSOLA: TOKEN,
      ...opciones.entorno,
    },
    info: (l) => salida.push(l),
    error: (l) => errores.push(l),
    comando: (l) => comandos.push(l),
    pedir: (url, h) => {
      pedidos.push({ url, h });
      return Promise.resolve(
        opciones.proyecto ?? {
          estado: 200,
          cuerpo: JSON.stringify({
            id: ID,
            name: "pedernal-plataforma-hdn",
            accountId: "team_abc123",
          }),
        },
      );
    },
    crearCliente,
    bytesAlAzar: () => BYTES,
    leerEstado: () => {
      lecturas += 1;
      return Promise.resolve(estado(lecturas > 1));
    },
    aplicar: async (_cadena, cambio, entreTanto, opcionesDeAplicar) => {
      cambios.push({ cambio, opciones: opcionesDeAplicar });
      transaccionAbierta = true;
      try {
        return await entreTanto();
      } finally {
        transaccionAbierta = false;
      }
    },
  };
  return { entrada, salida, errores, comandos, escrituras, cambios, pedidos };
}

const todoLoQueSale = (t: ReturnType<typeof armar>) => [...t.salida, ...t.errores].join("\n");

describe("carga de la consola de un cliente", () => {
  it("primera corrida (aplicar): da login SOLO a lectura y autenticación y carga las tres variables en production del proyecto confirmado por nombre", async () => {
    const t = armar();
    expect(await ejecutarCargaDeLaConsolaDeCliente(t.entrada)).toBe(0);
    expect(t.errores).toEqual([]);
    expect(t.pedidos.map((p) => p.url)).toEqual([
      "https://api.vercel.com/v9/projects/pedernal-plataforma-hdn?slug=alepozod",
    ]);
    expect(t.escrituras.map((e) => e.key).sort()).toEqual([...CARGADAS].sort());
    for (const e of t.escrituras) {
      expect(e.proyecto).toBe(ID);
      expect(e.destino).toBe(DESTINO_DE_LA_CONSOLA_DE_CLIENTE);
    }
    expect(t.cambios).toHaveLength(1);
    const [{ cambio, opciones }] = t.cambios as [(typeof t.cambios)[number]];
    expect(cambio.loginsNuevos.map((l) => l.rol).sort()).toEqual([
      "pedernal_autenticacion_plataforma",
      "pedernal_plataforma_lectura",
    ]);
    expect(cambio.renovar).toEqual([]);
    expect(cambio.claveDeContexto?.kid).toBe(3);
    expect(opciones).toEqual({
      rolesPermitidos: ["pedernal_plataforma_lectura", "pedernal_autenticacion_plataforma"],
      sinLogin: ["pedernal_plataforma"],
    });
    // La cadena de la consola es la del rol de LECTURA (por el pooler), nunca la del rol que escribe.
    const plataforma = t.escrituras.find((e) => e.key === "PEDERNAL_DB_PLATAFORMA")?.valor ?? "";
    expect(new URL(plataforma).username).toBe("pedernal_plataforma_lectura");
    expect(new URL(plataforma).hostname).toBe("ep-hotel-1-pooler.sa-east-1.aws.neon.tech");
    expect(t.escrituras.find((e) => e.key === "PEDERNAL_CLAVE_CONTEXTO")?.valor).toBe(`3:${HEX}`);
    expect(t.salida.join("\n")).toContain("sigue sin login: pedernal_plataforma");
  });

  it("repetirla sin rotar (todo ya cargado y los logins abiertos) no escribe nada: solo renueva la vigencia", async () => {
    const t = armar({
      consola: [...CARGADAS, ...DEL_DUENO].map((k) => variable(k)),
      lecturaEntra: true,
      autenticacionEntra: true,
    });
    expect(await ejecutarCargaDeLaConsolaDeCliente(t.entrada)).toBe(0);
    expect(t.escrituras).toEqual([]);
    const [{ cambio }] = t.cambios as [(typeof t.cambios)[number]];
    expect(cambio).toEqual({
      claveDeContexto: null,
      loginsNuevos: [],
      renovar: ["pedernal_autenticacion_plataforma", "pedernal_plataforma_lectura"],
    });
    expect(t.salida.join("\n")).toContain("nada para cargar: ya estaba todo.");
  });

  it("con rotar reemplaza todo aunque ya esté", async () => {
    const t = armar({
      entorno: { ROTAR: "true" },
      consola: CARGADAS.map((k) => variable(k)),
      lecturaEntra: true,
      autenticacionEntra: true,
    });
    expect(await ejecutarCargaDeLaConsolaDeCliente(t.entrada)).toBe(0);
    expect(t.escrituras.map((e) => e.key).sort()).toEqual([...CARGADAS].sort());
  });

  it("ver: informa por nombre y el estado de los tres logins, y NO escribe ni toca la base", async () => {
    const t = armar({ entorno: { MODO: "ver" }, consola: [variable("PEDERNAL_DB_PLATAFORMA")] });
    expect(await ejecutarCargaDeLaConsolaDeCliente(t.entrada)).toBe(0);
    expect(t.cambios).toEqual([]);
    expect(t.escrituras).toEqual([]);
    const salida = t.salida.join("\n");
    expect(salida).toContain("ok: PEDERNAL_DB_PLATAFORMA");
    expect(salida).toContain("falta: PEDERNAL_CLAVE_CONTEXTO");
    expect(salida).toContain("FALTA (la carga el dueño a mano): PEDERNAL_HOSTS_PROTEGIDOS");
    expect(salida).toContain("login de pedernal_plataforma: cerrado (sin login)");
    expect(salida).toContain("login de pedernal_plataforma_lectura: cerrado (sin login)");
    expect(salida).toContain("Modo ver: no se cambió nada.");
  });

  it("ver avisa cuando a un login le quedan menos de 30 días", async () => {
    const t = armar({ entorno: { MODO: "ver" }, lecturaEntra: true });
    const entrada = {
      ...t.entrada,
      leerEstado: () =>
        Promise.resolve({
          kidMaximo: 3,
          roles: {
            pedernal_plataforma: { existe: true, puedeEntrar: false, diasParaVencer: null },
            pedernal_plataforma_lectura: { existe: true, puedeEntrar: true, diasParaVencer: 29 },
            pedernal_autenticacion_plataforma: {
              existe: true,
              puedeEntrar: true,
              diasParaVencer: 30,
            },
          },
        }),
    };
    expect(await ejecutarCargaDeLaConsolaDeCliente(entrada)).toBe(0);
    const salida = t.salida.join("\n");
    expect(salida).toContain(
      "login de pedernal_plataforma_lectura: abierto, vence en 29 días (AVISO: renovar pronto)",
    );
    expect(salida).toContain(
      "login de pedernal_autenticacion_plataforma: abierto, vence en 30 días\n",
    );
  });

  it.each(["ver", "aplicar"])(
    "si el rol que escribe tiene login, corta (modo %s) sin tocar la base ni Vercel",
    async (modo) => {
      const t = armar({ entorno: { MODO: modo }, plataformaEntra: true });
      expect(await ejecutarCargaDeLaConsolaDeCliente(t.entrada)).toBe(1);
      expect(t.cambios).toEqual([]);
      expect(t.escrituras).toEqual([]);
      expect(t.errores.join("\n")).toContain("pedernal_plataforma tiene login");
    },
  );

  it("si después de la carga el rol que escribe aparece con login, termina en error", async () => {
    const t = armar({ plataformaDespues: true });
    expect(await ejecutarCargaDeLaConsolaDeCliente(t.entrada)).toBe(1);
    expect(t.errores.join("\n")).toContain("aparece con login");
  });

  it("si falta el rol de lectura (migración sin aplicar), no carga nada", async () => {
    const t = armar({ faltaElRol: "pedernal_plataforma_lectura" });
    expect(await ejecutarCargaDeLaConsolaDeCliente(t.entrada)).toBe(1);
    expect(t.cambios).toEqual([]);
    expect(t.errores.join("\n")).toContain("no existe el rol pedernal_plataforma_lectura");
  });

  it("si Vercel falla a mitad, la base se deshace y el informe nombra lo ya escrito", async () => {
    const t = armar({ fallaAlEscribir: "PEDERNAL_DB_AUTENTICACION" });
    expect(await ejecutarCargaDeLaConsolaDeCliente(t.entrada)).toBe(1);
    const errores = t.errores.join("\n");
    expect(errores).toContain("La base NO se cambió");
    expect(errores).toContain("Ya quedaron escritas en Vercel: PEDERNAL_CLAVE_CONTEXTO");
  });

  it("una variable rara (más de un destino) no se reemplaza a ciegas", async () => {
    const t = armar({
      consola: [variable("PEDERNAL_DB_PLATAFORMA", { target: ["production", "preview"] })],
    });
    expect(await ejecutarCargaDeLaConsolaDeCliente(t.entrada)).toBe(1);
    expect(t.cambios).toEqual([]);
    expect(t.errores.join("\n")).toContain("PEDERNAL_DB_PLATAFORMA");
  });

  it.each([
    ["ambiente de preview", { AMBIENTE: "preview" }],
    ["cliente fuera de la lista", { AMBIENTE: "cliente-otro" }],
    ["sin ambiente", { AMBIENTE: undefined }],
    ["modo desconocido", { MODO: "forzar" }],
    ["rotar ambiguo", { ROTAR: "si" }],
    ["cadena de otra base (candado de host)", { PEDERNAL_HOST_DE_LA_BASE: "otro.neon.tech" }],
    ["sin host declarado", { PEDERNAL_HOST_DE_LA_BASE: undefined }],
    ["sin token de la consola", { PEDERNAL_VERCEL_TOKEN_CONSOLA: undefined }],
    [
      "con el token de la web en vez del de la consola",
      { PEDERNAL_VERCEL_TOKEN_CONSOLA: undefined, PEDERNAL_VERCEL_TOKEN: TOKEN },
    ],
    ["sin cadena del dueño", { PEDERNAL_DB_MIGRACIONES: undefined }],
  ])("cierra sin consultar nada: %s", async (_n, entorno) => {
    const t = armar({ entorno });
    expect(await ejecutarCargaDeLaConsolaDeCliente(t.entrada)).toBe(1);
    expect(t.pedidos).toEqual([]);
    expect(t.cambios).toEqual([]);
    expect(t.escrituras).toEqual([]);
  });

  it.each([
    ["Vercel no encuentra el proyecto", { estado: 404, cuerpo: "{}" }],
    [
      "Vercel devuelve otro proyecto",
      {
        estado: 200,
        cuerpo: JSON.stringify({ id: ID, name: "pedernal-plataforma", accountId: "team_abc123" }),
      },
    ],
  ])("no toca nada si Vercel no confirma el proyecto: %s", async (_n, proyecto) => {
    const t = armar({ proyecto });
    expect(await ejecutarCargaDeLaConsolaDeCliente(t.entrada)).toBe(1);
    expect(t.cambios).toEqual([]);
    expect(t.escrituras).toEqual([]);
  });

  it("ningún secreto sale por la salida: cada valor se enmascara antes de usarse", async () => {
    const t = armar({ fallaAlEscribir: "PEDERNAL_DB_PLATAFORMA" });
    await ejecutarCargaDeLaConsolaDeCliente(t.entrada);
    const salida = todoLoQueSale(t);
    for (const secreto of [TOKEN, "clave-dueno-centinela", HEX]) {
      expect(salida).not.toContain(secreto);
    }
    expect(t.comandos.length).toBeGreaterThan(0);
    for (const c of t.comandos) expect(c.startsWith("::add-mask::")).toBe(true);
    // Ninguna escritura salió sin su máscara previa.
    const t2 = armar();
    await ejecutarCargaDeLaConsolaDeCliente(t2.entrada);
    for (const e of t2.escrituras) expect(t2.comandos).toContain(`::add-mask::${e.valor}`);
  });
});
