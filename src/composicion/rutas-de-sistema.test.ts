import { describe, expect, it } from "vitest";
import type {
  ProcesadorDeTrabajos,
  ResumenDeProcesamiento,
} from "../adaptadores/trabajos/procesador";
import type { ResumenDelBarrido } from "../puertos/autenticacion";
import {
  LIMITE_DE_TRABAJOS_POR_PASADA,
  atenderCron,
  atenderReporteDeCsp,
  atenderSalud,
  reportesCspDe,
  type DependenciasDelCron,
} from "./rutas-de-sistema";

const SECRETO = "el-secreto-largo-del-cron-de-prueba";
const AHORA = new Date("2026-10-14T06:17:00.000Z");
const AZAR = () => new Uint8Array([0x1a, 0x2b, 0x3c, 0x4d]);
const REFERENCIA = "PD-1A2B-3C4D";

const RESUMEN: ResumenDeProcesamiento = {
  candidatos: 3,
  hechos: 2,
  reprogramados: 1,
  fallidos: 0,
  noTomados: 0,
  perdidos: 0,
  errores: 0,
};
const BARRIDO: ResumenDelBarrido = { sesiones: 4, verificaciones: 5, limitesDePedidos: 6 };

type Registro = {
  procesar: { ahora: Date; limite: number }[];
  barrer: Date[];
  registrados: string[];
  relojes: number;
  /** El orden en que arrancaron las tareas. */
  orden: string[];
  reconciliar: Date[];
};

function armar(
  cambios: Partial<{
    secreto: () => string;
    procesar: () => Promise<ResumenDeProcesamiento>;
    barrer: () => Promise<ResumenDelBarrido>;
    registrar: (d: string) => void;
    ahora: () => Date;
    /** Si se da, el cron encola reconciliaciones (si no, es como cuando fiscal no está cableada). */
    reconciliar: () => Promise<unknown>;
  }> = {},
): { dependencias: DependenciasDelCron; registro: Registro } {
  const registro: Registro = {
    procesar: [],
    barrer: [],
    registrados: [],
    relojes: 0,
    orden: [],
    reconciliar: [],
  };
  const procesador = {
    procesarPendientes: (opciones: { ahora: Date; limite: number }) => {
      registro.orden.push("despacho");
      registro.procesar.push(opciones);
      return (cambios.procesar ?? (() => Promise.resolve(RESUMEN)))();
    },
  } as unknown as ProcesadorDeTrabajos;
  const dependencias: DependenciasDelCron = {
    secreto: cambios.secreto ?? (() => SECRETO),
    procesador: () => procesador,
    barrido: () => ({
      barrerVencidos: (ahora: Date) => {
        registro.barrer.push(ahora);
        return (cambios.barrer ?? (() => Promise.resolve(BARRIDO)))();
      },
    }),
    ...(cambios.reconciliar === undefined
      ? {}
      : {
          reconciliaciones: (ahora: Date) => {
            registro.orden.push("reconciliaciones");
            registro.reconciliar.push(ahora);
            return (cambios.reconciliar ?? (() => Promise.resolve(null)))();
          },
        }),
    ahora:
      cambios.ahora ??
      (() => {
        registro.relojes += 1;
        return AHORA;
      }),
    registrar: cambios.registrar ?? ((d) => registro.registrados.push(d)),
    azar: AZAR,
  };
  return { dependencias, registro };
}

const pedido = (autorizacion?: string) =>
  new Request("https://pedernal-erp.vercel.app/api/trabajos/cron", {
    headers: autorizacion === undefined ? {} : { authorization: autorizacion },
  });

const SIN_CACHE = { "cache-control": "private, no-store", "x-robots-tag": "noindex" };
const sinCookies = (r: Response) => expect(r.headers.get("set-cookie")).toBeNull();

describe("atenderCron: quién puede pedirlo", () => {
  it.each([
    ["sin cabecera", undefined],
    ["cabecera vacía", ""],
    ["otro secreto", "Bearer otro-secreto-que-no-es-el-del-cron"],
    ["el secreto sin esquema", SECRETO],
    ["otro esquema", `Basic ${SECRETO}`],
    ["el secreto con un carácter de más", `Bearer ${SECRETO}x`],
  ])("%s → 401, sin cuerpo, y no ejecuta NADA", async (_cual, autorizacion) => {
    const { dependencias, registro } = armar();
    const r = await atenderCron(pedido(autorizacion), dependencias);
    expect(r.status).toBe(401);
    expect(await r.text()).toBe("");
    for (const [nombre, valor] of Object.entries(SIN_CACHE))
      expect(r.headers.get(nombre)).toBe(valor);
    sinCookies(r);
    expect(registro.procesar).toEqual([]);
    expect(registro.barrer).toEqual([]);
    expect(registro.relojes).toBe(0);
    expect(registro.registrados).toEqual([]);
  });

  it("con el secreto correcto → 200 y ejecuta las dos tareas", async () => {
    const { dependencias, registro } = armar();
    const r = await atenderCron(pedido(`Bearer ${SECRETO}`), dependencias);
    expect(r.status).toBe(200);
    expect(registro.procesar).toHaveLength(1);
    expect(registro.barrer).toHaveLength(1);
  });

  it("servidor sin secreto utilizable → 401 igual que a cualquiera (sin oráculo), registra y no ejecuta nada", async () => {
    class ErrorDeEntornoDePrueba extends Error {
      constructor() {
        super("falta CRON_SECRET");
        this.name = "ErrorDeEntorno";
      }
    }
    const { dependencias, registro } = armar({
      secreto: () => {
        throw new ErrorDeEntornoDePrueba();
      },
    });
    for (const autorizacion of [undefined, `Bearer ${SECRETO}`]) {
      const r = await atenderCron(pedido(autorizacion), dependencias);
      expect(r.status).toBe(401);
      expect(await r.text()).toBe("");
    }
    expect(registro.procesar).toEqual([]);
    expect(registro.barrer).toEqual([]);
    expect(registro.registrados).toEqual([
      "[cron] sin secreto utilizable (ErrorDeEntorno)",
      "[cron] sin secreto utilizable (ErrorDeEntorno)",
    ]);
  });

  it("si lo que lanzó el secreto no es un Error, igual 401 y un texto fijo", async () => {
    const { dependencias, registro } = armar({
      secreto: () => {
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- justamente se prueba lo que no es un Error
        throw "texto crudo con valor-secreto";
      },
    });
    expect((await atenderCron(pedido(`Bearer ${SECRETO}`), dependencias)).status).toBe(401);
    expect(registro.registrados).toEqual([
      "[cron] sin secreto utilizable (falla que no es un Error)",
    ]);
  });

  it("un registro que falla no cambia la respuesta de un servidor sin secreto", async () => {
    const { dependencias } = armar({
      secreto: () => {
        throw new Error("x");
      },
      registrar: () => {
        throw new Error("el registro se cayó");
      },
    });
    expect((await atenderCron(pedido(`Bearer ${SECRETO}`), dependencias)).status).toBe(401);
  });
});

describe("atenderCron: qué hace", () => {
  it("toma el reloj UNA vez y lo usa en el despacho y en el barrido, con el tope por pasada", async () => {
    const { dependencias, registro } = armar();
    await atenderCron(pedido(`Bearer ${SECRETO}`), dependencias);
    expect(registro.relojes).toBe(1);
    expect(registro.procesar).toEqual([{ ahora: AHORA, limite: LIMITE_DE_TRABAJOS_POR_PASADA }]);
    expect(registro.barrer).toEqual([AHORA]);
    expect(LIMITE_DE_TRABAJOS_POR_PASADA).toBe(50);
  });

  it("responde 200 con JSON, sin caché, noindex y sin cookies, con las cuentas y nada más", async () => {
    const { dependencias } = armar();
    const r = await atenderCron(pedido(`Bearer ${SECRETO}`), dependencias);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/json");
    for (const [nombre, valor] of Object.entries(SIN_CACHE))
      expect(r.headers.get(nombre)).toBe(valor);
    sinCookies(r);
    expect(await r.json()).toEqual({ ok: true, despacho: RESUMEN, barrido: BARRIDO });
  });

  it("encola las reconciliaciones de fiscal ANTES de despachar, con el mismo reloj, y las cuenta en la respuesta", async () => {
    const resumen = { empresas: 3, encoladas: 2, yaEncoladas: 1 };
    const { dependencias, registro } = armar({ reconciliar: () => Promise.resolve(resumen) });
    const r = await atenderCron(pedido(`Bearer ${SECRETO}`), dependencias);
    expect(registro.orden).toEqual(["reconciliaciones", "despacho"]);
    expect(registro.relojes).toBe(1);
    expect(registro.reconciliar).toEqual([AHORA]);
    expect(await r.json()).toEqual({
      ok: true,
      despacho: RESUMEN,
      barrido: BARRIDO,
      reconciliaciones: resumen,
    });
  });

  it("sin la autorización del cron no se encola nada", async () => {
    const { dependencias, registro } = armar({ reconciliar: () => Promise.resolve(null) });
    expect((await atenderCron(pedido("Bearer otro"), dependencias)).status).toBe(401);
    expect((await atenderCron(pedido(), dependencias)).status).toBe(401);
    expect(registro.reconciliar).toEqual([]);
    expect(registro.orden).toEqual([]);
  });

  it("si encolar las reconciliaciones falla, el despacho y el barrido corren igual; 500 con referencia y sin detalle", async () => {
    const { dependencias, registro } = armar({
      reconciliar: () =>
        Promise.reject(
          new Error("no se pudo encolar la reconciliación de 1 de 3 empresas (Inesperado)"),
        ),
    });
    const r = await atenderCron(pedido(`Bearer ${SECRETO}`), dependencias);
    expect(registro.procesar).toHaveLength(1);
    expect(registro.barrer).toHaveLength(1);
    expect(r.status).toBe(500);
    const cuerpo = await r.text();
    expect(JSON.parse(cuerpo)).toEqual({ codigo: "ERROR_INTERNO", referencia: REFERENCIA });
    expect(cuerpo).not.toMatch(/empresas|reconcili/);
    expect(registro.registrados).toEqual([
      `${REFERENCIA} [cron] reconciliaciones: Error: no se pudo encolar la reconciliación de 1 de 3 empresas (Inesperado)`,
    ]);
  });

  it("si el despacho falla, el barrido corre igual; 500 con referencia y sin detalle en la respuesta", async () => {
    const { dependencias, registro } = armar({
      procesar: () => Promise.reject(new Error("la cola de trabajos falló: Inesperado 57P01")),
    });
    const r = await atenderCron(pedido(`Bearer ${SECRETO}`), dependencias);
    expect(registro.barrer).toHaveLength(1);
    expect(r.status).toBe(500);
    const cuerpo = await r.text();
    expect(JSON.parse(cuerpo)).toEqual({ codigo: "ERROR_INTERNO", referencia: REFERENCIA });
    expect(cuerpo).not.toMatch(/cola|57P01|despacho/);
    expect(registro.registrados).toEqual([
      `${REFERENCIA} [cron] despacho: Error: la cola de trabajos falló: Inesperado 57P01`,
    ]);
    for (const [nombre, valor] of Object.entries(SIN_CACHE))
      expect(r.headers.get(nombre)).toBe(valor);
    expect(r.headers.get("content-type")).toBe("application/json");
    sinCookies(r);
  });

  it("si el barrido falla, el despacho corre igual y se registra el barrido", async () => {
    const { dependencias, registro } = armar({
      barrer: () => Promise.reject(new Error("permission denied for table session")),
    });
    const r = await atenderCron(pedido(`Bearer ${SECRETO}`), dependencias);
    expect(registro.procesar).toHaveLength(1);
    expect(r.status).toBe(500);
    expect(registro.registrados).toEqual([
      `${REFERENCIA} [cron] barrido: Error: permission denied for table session`,
    ]);
  });

  it("si fallan las dos, se registran las dos juntas y la respuesta sigue sin detalle", async () => {
    const { dependencias, registro } = armar({
      procesar: () => Promise.reject(new Error("a")),
      barrer: () => Promise.reject(new Error("b")),
    });
    const r = await atenderCron(pedido(`Bearer ${SECRETO}`), dependencias);
    expect(r.status).toBe(500);
    expect(registro.registrados).toEqual([
      `${REFERENCIA} [cron] despacho: Error: a | barrido: Error: b`,
    ]);
    expect(await r.text()).not.toMatch(/despacho|barrido/);
  });

  it("si el procesador ni siquiera se puede armar (entorno), es una falla del despacho y el barrido corre", async () => {
    const { dependencias, registro } = armar();
    const sinProcesador: DependenciasDelCron = {
      ...dependencias,
      procesador: () => {
        throw new Error("el entorno del servidor no está bien configurado");
      },
    };
    const r = await atenderCron(pedido(`Bearer ${SECRETO}`), sinProcesador);
    expect(r.status).toBe(500);
    expect(registro.barrer).toHaveLength(1);
    expect(registro.registrados[0]).toContain(
      "[cron] despacho: Error: el entorno del servidor no está bien configurado",
    );
  });

  it("el texto de la falla pasa por el filtro de secretos (enlaces y tiras largas)", async () => {
    const { dependencias, registro } = armar({
      barrer: () =>
        Promise.reject(
          new Error(`falló postgres://u:clave@host/base ${"a".repeat(40)} y ${SECRETO.length}`),
        ),
    });
    await atenderCron(pedido(`Bearer ${SECRETO}`), dependencias);
    expect(registro.registrados[0]).not.toContain("clave@host");
    expect(registro.registrados[0]).not.toContain("a".repeat(40));
    expect(registro.registrados[0]).toContain("[enlace]");
    expect(registro.registrados[0]).toContain("[oculto]");
  });

  it("una falla que no es un Error se registra con un texto fijo", async () => {
    const { dependencias, registro } = armar({
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- justamente se prueba lo que no es un Error
      barrer: () => Promise.reject("texto crudo con valor"),
    });
    await atenderCron(pedido(`Bearer ${SECRETO}`), dependencias);
    expect(registro.registrados).toEqual([
      `${REFERENCIA} [cron] barrido: excepción que no es un Error`,
    ]);
  });

  it("un registro que falla no cambia la respuesta de una falla", async () => {
    const { dependencias } = armar({
      barrer: () => Promise.reject(new Error("x")),
      registrar: () => {
        throw new Error("el registro se cayó");
      },
    });
    const r = await atenderCron(pedido(`Bearer ${SECRETO}`), dependencias);
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ codigo: "ERROR_INTERNO", referencia: REFERENCIA });
  });

  it("sin azar inyectado la referencia sale con la forma PD-XXXX-XXXX", async () => {
    const { dependencias } = armar({ barrer: () => Promise.reject(new Error("x")) });
    const { secreto, procesador, barrido, ahora, registrar } = dependencias;
    const sinAzar: DependenciasDelCron = { secreto, procesador, barrido, ahora, registrar };
    const r = await atenderCron(pedido(`Bearer ${SECRETO}`), sinAzar);
    expect(((await r.json()) as { referencia: string }).referencia).toMatch(
      /^PD-[0-9A-F]{4}-[0-9A-F]{4}$/,
    );
  });

  it("las dos tareas arrancan sin esperarse una a la otra", async () => {
    const orden: string[] = [];
    let terminarDespacho: () => void = () => undefined;
    const { dependencias } = armar({
      procesar: () =>
        new Promise<ResumenDeProcesamiento>((resolver) => {
          orden.push("despacho empezó");
          terminarDespacho = () => resolver(RESUMEN);
        }),
      barrer: () => {
        orden.push("barrido empezó");
        return Promise.resolve(BARRIDO);
      },
    });
    const pendiente = atenderCron(pedido(`Bearer ${SECRETO}`), dependencias);
    await new Promise((resolver) => setTimeout(resolver, 10));
    expect(orden).toEqual(["despacho empezó", "barrido empezó"]);
    terminarDespacho();
    expect((await pendiente).status).toBe(200);
  });
});

describe("atenderSalud", () => {
  it("base que responde → 200 {ok:true}, y nada más", async () => {
    const r = await atenderSalud({ baseResponde: () => Promise.resolve(true) });
    expect(r.status).toBe(200);
    expect(await r.text()).toBe('{"ok":true}');
    expect(r.headers.get("content-type")).toBe("application/json");
    for (const [nombre, valor] of Object.entries(SIN_CACHE))
      expect(r.headers.get(nombre)).toBe(valor);
    sinCookies(r);
  });

  it("base que no responde → 503 {ok:false}, sin detalle", async () => {
    const r = await atenderSalud({ baseResponde: () => Promise.resolve(false) });
    expect(r.status).toBe(503);
    expect(await r.text()).toBe('{"ok":false}');
    for (const [nombre, valor] of Object.entries(SIN_CACHE))
      expect(r.headers.get(nombre)).toBe(valor);
    sinCookies(r);
  });

  it("si la comprobación lanza, falla cerrado: 503 {ok:false} sin ningún detalle del error", async () => {
    const r = await atenderSalud({
      baseResponde: () => Promise.reject(new Error("connect ECONNREFUSED 10.0.0.1:5432 clave=zzz")),
    });
    expect(r.status).toBe(503);
    expect(await r.text()).toBe('{"ok":false}');
  });

  it("solo un true estricto es ok (un valor raro no cuenta)", async () => {
    const raro = (valor: unknown) => ({ baseResponde: () => Promise.resolve(valor as boolean) });
    for (const valor of [undefined, null, 1, "true", {}, []]) {
      const r = await atenderSalud(raro(valor));
      expect(r.status).toBe(503);
      expect(await r.text()).toBe('{"ok":false}');
    }
  });
});

describe("reportesCspDe: lo que trae cada formato de reporte, puro", () => {
  it("el formato de la Reporting API (`report-to`): un elemento csp-violation con su body", () => {
    const elemento = {
      type: "csp-violation",
      body: {
        documentURL: "https://app.marca-a.test/s/app/caja",
        effectiveDirective: "script-src-elem",
        blockedURL: "https://evil.test/malo.js",
      },
    };
    expect(reportesCspDe([elemento])).toEqual([
      {
        documentUri: "https://app.marca-a.test/s/app/caja",
        violatedDirective: null,
        effectiveDirective: "script-src-elem",
        blockedUri: "https://evil.test/malo.js",
      },
    ]);
  });

  it("varios elementos del arreglo: cada csp-violation da un reporte, en el mismo orden", () => {
    const uno = { type: "csp-violation", body: { documentURL: "https://a.test/1" } };
    const dos = { type: "csp-violation", body: { documentURL: "https://a.test/2" } };
    expect(reportesCspDe([uno, dos]).map((r) => r.documentUri)).toEqual([
      "https://a.test/1",
      "https://a.test/2",
    ]);
  });

  it("otros tipos de la Reporting API (no csp-violation) se descartan, sin romper los demás", () => {
    const otro = { type: "deprecation", body: { id: "x" } };
    const csp = { type: "csp-violation", body: { documentURL: "https://a.test/1" } };
    expect(reportesCspDe([otro, csp])).toHaveLength(1);
    expect(reportesCspDe([otro])).toEqual([]);
  });

  it("el formato viejo de `report-uri`: `{ csp-report: {...} }`, con guiones en las claves", () => {
    const cuerpo = {
      "csp-report": {
        "document-uri": "https://app.marca-a.test/s/app/caja",
        "violated-directive": "script-src-elem",
        "effective-directive": "script-src-elem",
        "blocked-uri": "https://evil.test/malo.js",
      },
    };
    expect(reportesCspDe(cuerpo)).toEqual([
      {
        documentUri: "https://app.marca-a.test/s/app/caja",
        violatedDirective: "script-src-elem",
        effectiveDirective: "script-src-elem",
        blockedUri: "https://evil.test/malo.js",
      },
    ]);
  });

  it.each([
    ["null", null],
    ["un número", 42],
    ["un texto", "no es un reporte"],
    ["un objeto sin csp-report ni arreglo", { otraCosa: 1 }],
    ["csp-report que no es un objeto", { "csp-report": "no es un objeto" }],
    ["csp-report null", { "csp-report": null }],
    ["un arreglo vacío", []],
    ["un elemento del arreglo que no es un objeto", ["no es un objeto"]],
    ["un elemento sin type", [{ body: { documentURL: "https://a.test" } }]],
    ["un csp-violation sin body", [{ type: "csp-violation" }]],
    ["un csp-violation con body que no es un objeto", [{ type: "csp-violation", body: "x" }]],
  ])("forma inesperada (%s) → ningún reporte, nunca lanza", (_cual, cuerpo) => {
    expect(reportesCspDe(cuerpo)).toEqual([]);
  });

  it("campos vacíos o de otro tipo dentro de un reporte válido quedan en null, no se inventan", () => {
    const cuerpo = {
      "csp-report": { "document-uri": "", "violated-directive": 7, "blocked-uri": null },
    };
    expect(reportesCspDe(cuerpo)).toEqual([
      { documentUri: null, violatedDirective: null, effectiveDirective: null, blockedUri: null },
    ]);
  });

  it("un texto vacío en un campo de directiva (no pasa por la URL) da null, no la cadena vacía", () => {
    const cuerpo = {
      "csp-report": { "violated-directive": "", "effective-directive": "" },
    };
    expect(reportesCspDe(cuerpo)).toEqual([
      { documentUri: null, violatedDirective: null, effectiveDirective: null, blockedUri: null },
    ]);
  });

  describe("document-uri y blocked-uri: nunca la query ni el fragmento (ahí viaja un token)", () => {
    it("una URL con query (un link de invitación o de restablecer clave) queda sin ella", () => {
      const cuerpo = {
        "csp-report": {
          "document-uri": "https://app.marca-a.test/invitacion?token=abc123secreto",
          "blocked-uri": "https://evil.test/malo.js?robar=1#fragmento",
        },
      };
      const [reporte] = reportesCspDe(cuerpo);
      expect(reporte?.documentUri).toBe("https://app.marca-a.test/invitacion");
      expect(reporte?.blockedUri).toBe("https://evil.test/malo.js");
      expect(JSON.stringify(reporte)).not.toContain("abc123secreto");
      expect(JSON.stringify(reporte)).not.toContain("robar");
    });

    // Ninguna palabra clave puntual del estándar (lista de permisos por FORMA, no por palabra): minúsculas y
    // guiones, hasta 32 caracteres. "wasm-eval" y "trusted-types-sink" son palabras reales de CSP3 §5.3 que
    // nunca se escribieron como "eval" a secas, así que no chocan con el chequeo `campos-con-dato`.
    it.each(["inline", "self", "wasm-eval", "trusted-types-sink", "chrome-extension"])(
      "un texto con forma de palabra clave (%j, no es una URL) pasa tal cual",
      (palabra) => {
        const cuerpo = { "csp-report": { "blocked-uri": palabra } };
        expect(reportesCspDe(cuerpo)[0]?.blockedUri).toBe(palabra);
      },
    );

    it.each([
      ["mayúscula al empezar", "Inline"],
      ["un espacio adentro", "palabra clave"],
      ["guion bajo (no es guion medio)", "under_score"],
      ["empieza con un dígito", "123abc"],
      ["más de 32 caracteres", "a".repeat(33)],
    ])("un texto sin forma de palabra clave (%s) se descarta a null", (_cual, texto) => {
      const cuerpo = { "csp-report": { "blocked-uri": texto } };
      expect(reportesCspDe(cuerpo)[0]?.blockedUri).toBeNull();
    });

    it("campos demasiado largos se acotan (URL saneada y directiva, por separado)", () => {
      const caminoLargo = "a".repeat(400);
      const directivaLarga = "b".repeat(400);
      const cuerpo = {
        "csp-report": {
          "document-uri": `https://app.marca-a.test/${caminoLargo}`,
          "effective-directive": directivaLarga,
        },
      };
      const [reporte] = reportesCspDe(cuerpo);
      expect(reporte?.documentUri).toHaveLength(256);
      expect(reporte?.effectiveDirective).toHaveLength(256);
      expect(reporte?.effectiveDirective).toBe(directivaLarga.slice(0, 256));
    });
  });
});

describe("atenderReporteDeCsp: el endpoint público de report-to/report-uri", () => {
  const SIN_CACHE = { "cache-control": "private, no-store", "x-robots-tag": "noindex" };
  const pedidoCon = (cuerpo: string, contentType = "application/csp-report") =>
    new Request("https://app.marca-a.test/api/seguridad/reporte-csp", {
      method: "POST",
      headers: { "content-type": contentType },
      body: cuerpo,
    });

  it("un reporte válido: 204 sin cuerpo y queda UN registro, nivel warning, con las claves que importan", async () => {
    const registrados: string[] = [];
    const cuerpo = JSON.stringify({
      "csp-report": {
        "document-uri": "https://app.marca-a.test/s/app/caja",
        "effective-directive": "script-src-elem",
        "blocked-uri": "https://evil.test/malo.js",
      },
    });
    const r = await atenderReporteDeCsp(pedidoCon(cuerpo), {
      registrar: (d) => registrados.push(d),
    });
    expect(r.status).toBe(204);
    expect(await r.text()).toBe("");
    for (const [nombre, valor] of Object.entries(SIN_CACHE)) {
      expect(r.headers.get(nombre)).toBe(valor);
    }
    expect(r.headers.get("set-cookie")).toBeNull();
    expect(registrados).toHaveLength(1);
    expect(registrados[0]).toContain("https://app.marca-a.test/s/app/caja");
    expect(registrados[0]).toContain("script-src-elem");
    expect(registrados[0]).toContain("https://evil.test/malo.js");
  });

  it("varios reportes en un mismo pedido (Reporting API): un registro por cada uno", async () => {
    const registrados: string[] = [];
    const cuerpo = JSON.stringify([
      { type: "csp-violation", body: { documentURL: "https://a.test/1" } },
      { type: "csp-violation", body: { documentURL: "https://a.test/2" } },
    ]);
    const r = await atenderReporteDeCsp(pedidoCon(cuerpo, "application/reports+json"), {
      registrar: (d) => registrados.push(d),
    });
    expect(r.status).toBe(204);
    expect(registrados).toHaveLength(2);
  });

  it("más de 20 reportes en un mismo pedido: se registran los primeros 20 y UNA línea con el descarte", async () => {
    const registrados: string[] = [];
    const elementos = Array.from({ length: 25 }, (_, i) => ({
      type: "csp-violation",
      body: { documentURL: `https://a.test/${i}` },
    }));
    const r = await atenderReporteDeCsp(
      pedidoCon(JSON.stringify(elementos), "application/reports+json"),
      { registrar: (d) => registrados.push(d) },
    );
    expect(r.status).toBe(204);
    expect(registrados).toHaveLength(21);
    expect(registrados.slice(0, 20).every((r2) => r2.startsWith("[reporte-csp] {"))).toBe(true);
    expect(registrados.at(-1)).toBe("[reporte-csp] descartados: 5");
  });

  it("exactamente 20 reportes: ninguna línea de descarte (no sobran)", async () => {
    const registrados: string[] = [];
    const elementos = Array.from({ length: 20 }, () => ({
      type: "csp-violation",
      body: { documentURL: "https://a.test/x" },
    }));
    const r = await atenderReporteDeCsp(
      pedidoCon(JSON.stringify(elementos), "application/reports+json"),
      { registrar: (d) => registrados.push(d) },
    );
    expect(r.status).toBe(204);
    expect(registrados).toHaveLength(20);
    expect(registrados.some((d) => d.includes("descartados"))).toBe(false);
  });

  describe("el cuerpo no puede ser de cualquier tamaño (endpoint público, sin sesión)", () => {
    it("un `Content-Length` que ya declara más del tope: ni se lee, 204 y nada registrado", async () => {
      const registrados: string[] = [];
      const cuerpoChico = JSON.stringify({ "csp-report": { "document-uri": "https://a.test" } });
      const pedido = new Request("https://app.marca-a.test/api/seguridad/reporte-csp", {
        method: "POST",
        // El pedido declara un cuerpo enorme aunque lo que de verdad manda sea chico: el tope mira
        // primero esta cabecera, así que ni intenta leer.
        headers: { "content-length": String(10 * 1024 * 1024) },
        body: cuerpoChico,
      });
      const r = await atenderReporteDeCsp(pedido, { registrar: (d) => registrados.push(d) });
      expect(r.status).toBe(204);
      expect(registrados).toEqual([]);
    });

    it("un cuerpo que de verdad pesa más del tope (64 KiB), sin `Content-Length` mentiroso: 204 y nada registrado", async () => {
      const registrados: string[] = [];
      const enorme = JSON.stringify({
        "csp-report": { "document-uri": `https://a.test/${"x".repeat(70 * 1024)}` },
      });
      const pedido = new Request("https://app.marca-a.test/api/seguridad/reporte-csp", {
        method: "POST",
        body: enorme,
      });
      const r = await atenderReporteDeCsp(pedido, { registrar: (d) => registrados.push(d) });
      expect(r.status).toBe(204);
      expect(registrados).toEqual([]);
    });

    it("justo por debajo del tope: se procesa igual que cualquier otro reporte válido", async () => {
      const registrados: string[] = [];
      const cuerpo = JSON.stringify({ "csp-report": { "document-uri": "https://a.test/chico" } });
      expect(Buffer.byteLength(cuerpo)).toBeLessThan(64 * 1024);
      const pedido = new Request("https://app.marca-a.test/api/seguridad/reporte-csp", {
        method: "POST",
        body: cuerpo,
      });
      const r = await atenderReporteDeCsp(pedido, { registrar: (d) => registrados.push(d) });
      expect(r.status).toBe(204);
      expect(registrados).toHaveLength(1);
    });

    /** Un cuerpo de EXACTAMENTE `bytesObjetivo` bytes (ASCII, así 1 byte = 1 carácter), con forma de reporte válido. */
    const cuerpoDeExactamente = (bytesObjetivo: number): string => {
      const sinRelleno = JSON.stringify({ "csp-report": { "document-uri": "https://a.test/" } });
      const relleno = "x".repeat(bytesObjetivo - Buffer.byteLength(sinRelleno));
      const cuerpo = JSON.stringify({
        "csp-report": { "document-uri": `https://a.test/${relleno}` },
      });
      expect(Buffer.byteLength(cuerpo)).toBe(bytesObjetivo);
      return cuerpo;
    };

    it("un `Content-Length` de EXACTAMENTE el tope (no más) se lee y se registra igual", async () => {
      const registrados: string[] = [];
      const cuerpo = cuerpoDeExactamente(64 * 1024);
      const pedido = new Request("https://app.marca-a.test/api/seguridad/reporte-csp", {
        method: "POST",
        headers: { "content-length": String(64 * 1024) },
        body: cuerpo,
      });
      const r = await atenderReporteDeCsp(pedido, { registrar: (d) => registrados.push(d) });
      expect(r.status).toBe(204);
      expect(registrados).toHaveLength(1);
    });

    it("un cuerpo de EXACTAMENTE 64 KiB de verdad (sin `Content-Length`) se lee y se registra igual", async () => {
      const registrados: string[] = [];
      const cuerpo = cuerpoDeExactamente(64 * 1024);
      const pedido = new Request("https://app.marca-a.test/api/seguridad/reporte-csp", {
        method: "POST",
        body: cuerpo,
      });
      const r = await atenderReporteDeCsp(pedido, { registrar: (d) => registrados.push(d) });
      expect(r.status).toBe(204);
      expect(registrados).toHaveLength(1);
    });

    it("un cuerpo que llega en varios trozos, dentro del tope, se arma bien y se registra", async () => {
      const registrados: string[] = [];
      const cuerpo = JSON.stringify({
        "csp-report": { "document-uri": "https://a.test/varios-trozos" },
      });
      const bytes = new TextEncoder().encode(cuerpo);
      const mitad = Math.floor(bytes.length / 2);
      const pedido = new Request("https://app.marca-a.test/api/seguridad/reporte-csp", {
        method: "POST",
        body: new ReadableStream<Uint8Array>({
          start(controlador) {
            // Tres trozos, no uno: si se arman mal (offsets corridos), el JSON decodificado queda roto.
            controlador.enqueue(bytes.slice(0, mitad));
            controlador.enqueue(bytes.slice(mitad, mitad + 1));
            controlador.enqueue(bytes.slice(mitad + 1));
            controlador.close();
          },
        }),
        duplex: "half",
      });
      const r = await atenderReporteDeCsp(pedido, { registrar: (d) => registrados.push(d) });
      expect(r.status).toBe(204);
      expect(registrados).toHaveLength(1);
      expect(registrados[0]).toContain("https://a.test/varios-trozos");
    });

    it("si el cuerpo se pasa del tope mientras todavía está llegando, cancela el stream (no lo deja colgado)", async () => {
      let cancelado = false;
      const registrados: string[] = [];
      const pedido = new Request("https://app.marca-a.test/api/seguridad/reporte-csp", {
        method: "POST",
        body: new ReadableStream<Uint8Array>({
          start(controlador) {
            controlador.enqueue(new TextEncoder().encode("x".repeat(70 * 1024)));
            // A propósito, sin `close()`: simula una conexión real que todavía está mandando datos cuando
            // el tope ya se pasó.
          },
          cancel() {
            cancelado = true;
          },
        }),
        duplex: "half",
      });
      const r = await atenderReporteDeCsp(pedido, { registrar: (d) => registrados.push(d) });
      expect(r.status).toBe(204);
      expect(registrados).toEqual([]);
      expect(cancelado).toBe(true);
    });
  });

  it.each([
    ["un cuerpo que no es JSON", "esto no es json"],
    ["un cuerpo vacío", ""],
    ["JSON que no tiene forma de reporte", JSON.stringify({ otraCosa: 1 })],
    ["un arreglo sin ningún csp-violation", JSON.stringify([{ type: "deprecation" }])],
  ])("%s: 204 igual (como pide el estándar) y no registra nada", async (_cual, cuerpo) => {
    const registrados: string[] = [];
    const r = await atenderReporteDeCsp(pedidoCon(cuerpo), {
      registrar: (d) => registrados.push(d),
    });
    expect(r.status).toBe(204);
    expect(await r.text()).toBe("");
    expect(registrados).toEqual([]);
  });

  it("un registro que falla no cambia la respuesta (sigue siendo 204)", async () => {
    const cuerpo = JSON.stringify({ "csp-report": { "document-uri": "https://a.test" } });
    const r = await atenderReporteDeCsp(pedidoCon(cuerpo), {
      registrar: () => {
        throw new Error("el registro se cayó");
      },
    });
    expect(r.status).toBe(204);
  });

  it("nunca lanza, aunque leer el cuerpo del pedido falle", async () => {
    const pedidoRoto = new Request("https://app.marca-a.test/api/seguridad/reporte-csp", {
      method: "POST",
      // Un `ReadableStream` que rompe al leerse: simula un pedido cortado a mitad de camino.
      body: new ReadableStream({
        start(controlador) {
          controlador.error(new Error("conexión cortada"));
        },
      }),
      duplex: "half",
    });
    const registrados: string[] = [];
    await expect(
      atenderReporteDeCsp(pedidoRoto, { registrar: (d) => registrados.push(d) }),
    ).resolves.toMatchObject({ status: 204 });
    expect(registrados).toEqual([]);
  });
});
