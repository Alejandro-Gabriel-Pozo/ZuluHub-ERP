import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import type {
  DatosDelCorreoRecibido,
  ErrorDeLecturaDelCorreo,
} from "../adaptadores/correo/correo-recibido";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import {
  atenderCorreoRecibido,
  TOPE_DEL_PEDIDO_EN_BYTES,
  type DependenciasDelCorreoRecibido,
} from "./correo-recibido";
import type {
  CorreoRecibido,
  ErrorDeLaRecepcion,
  ResultadoDeLaRecepcion,
} from "./respuestas-de-pedidos";

/** Lanza lo que sea (aun algo que no es un `Error`: una librería puede hacerlo). */
function lanzar(valor: unknown): never {
  throw valor;
}

// Valores de prueba cortos y sin forma de credencial real.
const CLAVE = Buffer.from("clave-de-prueba-del-webhook");
const SECRETO = `whsec${"_"}${CLAVE.toString("base64")}`;
const AHORA = new Date("2026-12-18T12:00:00.000Z");
const SEGUNDOS = String(Math.floor(AHORA.getTime() / 1000));
const ID_DEL_CORREO = "11111111-2222-3333-4444-555555555555";
const EVENTO = JSON.stringify({ type: "email.received", data: { email_id: ID_DEL_CORREO } });
const SERVIDOR = "receptor.ejemplo.test";

const DATOS: DatosDelCorreoRecibido = {
  de: "administracion@proveedor.test",
  para: ["p-0123456789abcdef0123456789abcdef@respuestas.ejemplo.test"],
  asunto: "Re: pedido",
  cuerpo: "contenido-privado-del-correo",
  recibidaEn: new Date("2026-12-18T11:59:00.000Z"),
  encabezadosDeAutenticacion: [`${SERVIDOR}; dmarc=pass header.from=proveedor.test`],
};

type Estado = {
  registros: string[];
  lecturas: string[];
  recibidos: CorreoRecibido[];
  rebotes: { emailId: string; destinatario: string }[];
};

function armar(
  cambios: Partial<{
    lectura: Resultado<DatosDelCorreoRecibido, ErrorDeLecturaDelCorreo>;
    recepcion: Resultado<ResultadoDeLaRecepcion, ErrorDeLaRecepcion>;
    secreto: () => string;
    servidor: string | null;
    lanzar: boolean;
    registrarLanza: boolean;
    sinAzar: boolean;
    rebote: Resultado<null, "BASE_NO_DISPONIBLE">;
  }> = {},
): { estado: Estado; dependencias: DependenciasDelCorreoRecibido } {
  const estado: Estado = { registros: [], lecturas: [], recibidos: [], rebotes: [] };
  const dependencias: DependenciasDelCorreoRecibido = {
    secreto: cambios.secreto ?? (() => SECRETO),
    lector: () => ({
      leer: (id) => {
        estado.lecturas.push(id);
        if (cambios.lanzar === true) return Promise.reject(new Error("falla de prueba"));
        return Promise.resolve(cambios.lectura ?? ok(DATOS));
      },
    }),
    rebote: () => (aviso) => {
      estado.rebotes.push(aviso);
      return Promise.resolve(cambios.rebote ?? ok(null));
    },
    recibir: () => (correo) => {
      estado.recibidos.push(correo);
      return Promise.resolve(
        cambios.recepcion ?? ok({ tipo: "RECIBIDA", estado: "ASIGNADA", yaExistia: false }),
      );
    },
    servidorDeAutenticacion: () => (cambios.servidor === undefined ? SERVIDOR : cambios.servidor),
    ahora: () => AHORA,
    registrar: (detalle) => {
      if (cambios.registrarLanza === true) throw new Error("el registro falló");
      estado.registros.push(detalle);
    },
    ...(cambios.sinAzar === true ? {} : { azar: () => new Uint8Array([1, 2, 3, 4]) }),
  };
  return { estado, dependencias };
}

const firmar = (cuerpo: string, id = "msg_prueba", marca = SEGUNDOS, clave = CLAVE): string =>
  `v1,${createHmac("sha256", clave).update(`${id}.${marca}.${cuerpo}`).digest("base64")}`;

function pedidoFirmado(cuerpo = EVENTO, encabezados: Record<string, string> = {}): Request {
  return new Request("https://app.ejemplo.test/api/correo/recibido", {
    method: "POST",
    headers: {
      "svix-id": "msg_prueba",
      "svix-timestamp": SEGUNDOS,
      "svix-signature": firmar(cuerpo),
      ...encabezados,
    },
    body: cuerpo,
  });
}

describe("el webhook del correo recibido", () => {
  const REBOTE = JSON.stringify({
    type: "email.bounced",
    data: { email_id: ID_DEL_CORREO, to: ["administracion@ejemplo.test"] },
  });

  it("un aviso de rebote firmado se anota con su destinatario, sin leer ningún correo; con la base caída se pide repetir", async () => {
    const { estado, dependencias } = armar();
    const r = await atenderCorreoRecibido(pedidoFirmado(REBOTE), dependencias);
    expect(r.status).toBe(200);
    expect(estado.rebotes).toEqual([
      { emailId: ID_DEL_CORREO, destinatario: "administracion@ejemplo.test" },
    ]);
    expect(estado.lecturas).toEqual([]);
    expect(estado.recibidos).toEqual([]);

    const caida = armar({ rebote: err("BASE_NO_DISPONIBLE") });
    expect((await atenderCorreoRecibido(pedidoFirmado(REBOTE), caida.dependencias)).status).toBe(
      503,
    );
    expect(caida.estado.registros).toHaveLength(1);
  });

  it("un rebote sin firma no se anota, y uno sin destinatario se ignora", async () => {
    const { estado, dependencias } = armar();
    const sinFirma = pedidoFirmado(REBOTE, { "svix-signature": "v1,no-es" });
    expect((await atenderCorreoRecibido(sinFirma, dependencias)).status).toBe(401);
    const sinDestino = JSON.stringify({ type: "email.bounced", data: { email_id: ID_DEL_CORREO } });
    expect((await atenderCorreoRecibido(pedidoFirmado(sinDestino), dependencias)).status).toBe(200);
    expect(estado.rebotes).toEqual([]);
  });

  it("un evento firmado se lee en la API, se recibe y se contesta 200 con un cuerpo fijo y sin caché", async () => {
    const { estado, dependencias } = armar();
    const r = await atenderCorreoRecibido(pedidoFirmado(), dependencias);
    expect(r.status).toBe(200);
    expect(await r.text()).toBe('{"ok":true}');
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(r.headers.get("x-robots-tag")).toBe("noindex");
    expect(r.headers.get("content-type")).toBe("application/json");
    expect(r.headers.get("set-cookie")).toBeNull();
    expect(estado.lecturas).toEqual([ID_DEL_CORREO]);
    expect(estado.recibidos).toEqual([
      {
        emailId: ID_DEL_CORREO,
        para: DATOS.para,
        de: DATOS.de,
        asunto: "Re: pedido",
        cuerpo: "contenido-privado-del-correo",
        autenticidad: "CONFIABLE",
        recibidaEn: DATOS.recibidaEn,
      },
    ]);
  });

  it("la autenticidad sale del servidor receptor configurado: sin servidor, con otro, con fail o sin encabezado nunca es confiable", async () => {
    const casos: [string, Partial<Parameters<typeof armar>[0]>, string][] = [
      ["sin servidor configurado", { servidor: null }, "DESCONOCIDA"],
      ["otro servidor", { servidor: "otro.ejemplo.test" }, "DESCONOCIDA"],
      [
        "dmarc=fail",
        { lectura: ok({ ...DATOS, encabezadosDeAutenticacion: [`${SERVIDOR}; dmarc=fail`] }) },
        "DUDOSA",
      ],
      [
        "sin encabezado",
        { lectura: ok({ ...DATOS, encabezadosDeAutenticacion: [] }) },
        "DESCONOCIDA",
      ],
    ];
    for (const [nombre, cambios, esperada] of casos) {
      const { estado, dependencias } = armar(cambios);
      expect((await atenderCorreoRecibido(pedidoFirmado(), dependencias)).status, nombre).toBe(200);
      expect(estado.recibidos[0]?.autenticidad, nombre).toBe(esperada);
    }
  });

  it("sin fecha en el correo usa la hora del servidor", async () => {
    const { estado, dependencias } = armar({ lectura: ok({ ...DATOS, recibidaEn: null }) });
    await atenderCorreoRecibido(pedidoFirmado(), dependencias);
    expect(estado.recibidos[0]?.recibidaEn).toEqual(AHORA);
  });

  it("sin firma válida contesta 401 sin cuerpo y no lee ni guarda nada: cabeceras ausentes, firma de otro secreto, cuerpo cambiado, marca vieja", async () => {
    const otraClave = Buffer.from("otra-clave-de-prueba");
    const pedidos = [
      new Request("https://app.ejemplo.test/api/correo/recibido", { method: "POST", body: EVENTO }),
      pedidoFirmado(EVENTO, {
        "svix-signature": firmar(EVENTO, "msg_prueba", SEGUNDOS, otraClave),
      }),
      pedidoFirmado(EVENTO, { "svix-signature": firmar(`${EVENTO} `) }),
      pedidoFirmado(EVENTO, {
        "svix-timestamp": String(Number(SEGUNDOS) - 301),
        "svix-signature": firmar(EVENTO, "msg_prueba", String(Number(SEGUNDOS) - 301)),
      }),
    ];
    for (const pedido of pedidos) {
      const { estado, dependencias } = armar();
      const r = await atenderCorreoRecibido(pedido, dependencias);
      expect(r.status).toBe(401);
      expect(await r.text()).toBe("");
      expect(estado.lecturas).toEqual([]);
      expect(estado.recibidos).toEqual([]);
    }
  });

  it("sin secreto configurado, o con uno que no tiene la forma, contesta 503 (Resend repite) y el registro no repite el secreto", async () => {
    const sinSecreto = armar({
      secreto: () => {
        throw new Error(`falta ${SECRETO}`);
      },
    });
    const r = await atenderCorreoRecibido(pedidoFirmado(), sinSecreto.dependencias);
    expect(r.status).toBe(503);
    expect(sinSecreto.estado.registros).toHaveLength(1);
    expect(sinSecreto.estado.registros.join("")).not.toContain(SECRETO);
    const malo = armar({ secreto: () => "sin-prefijo" });
    expect((await atenderCorreoRecibido(pedidoFirmado(), malo.dependencias)).status).toBe(503);
    expect(malo.estado.registros.join("")).not.toContain("sin-prefijo");
    expect(malo.estado.lecturas).toEqual([]);
  });

  it("pasa el tope de 1 MB (por Content-Length o contando lo leído): 413 y no se sigue leyendo", async () => {
    const { estado, dependencias } = armar();
    const declarado = new Request("https://app.ejemplo.test/api/correo/recibido", {
      method: "POST",
      headers: { "content-length": String(TOPE_DEL_PEDIDO_EN_BYTES + 1) },
      body: "{}",
    });
    expect((await atenderCorreoRecibido(declarado, dependencias)).status).toBe(413);
    let leidos = 0;
    const infinito = new ReadableStream<Uint8Array>({
      pull(controlador) {
        leidos += 1;
        // Finita a propósito: si un mutante le quita el tope a la lectura, la prueba termina (y falla) en vez de acumular sin fin y agotar la memoria.
        if (leidos > 8) controlador.close();
        else controlador.enqueue(new Uint8Array(256 * 1024));
      },
    });
    const sinLargo = new Request("https://app.ejemplo.test/api/correo/recibido", {
      method: "POST",
      body: infinito,
      duplex: "half",
    });
    const r = await atenderCorreoRecibido(sinLargo, dependencias);
    expect(r.status).toBe(413);
    expect(leidos).toBeLessThanOrEqual(6);
    expect(estado.lecturas).toEqual([]);
  });

  it("justo en el tope entra; un byte más no", async () => {
    const relleno = (n: number): string =>
      JSON.stringify({ type: "otro", data: { x: "a".repeat(n) } });
    const base = relleno(0).length;
    const justo = relleno(TOPE_DEL_PEDIDO_EN_BYTES - base);
    expect(justo.length).toBe(TOPE_DEL_PEDIDO_EN_BYTES);
    const { dependencias } = armar();
    expect((await atenderCorreoRecibido(pedidoFirmado(justo), dependencias)).status).toBe(200);
    expect((await atenderCorreoRecibido(pedidoFirmado(`${justo} `), dependencias)).status).toBe(
      413,
    );
  });

  it("otro tipo de evento, o un evento firmado que no se entiende, contesta 200 y no hace nada", async () => {
    const cuerpos = [
      JSON.stringify({ type: "email.sent", data: { email_id: ID_DEL_CORREO } }),
      JSON.stringify({ type: "email.received", data: {} }),
      JSON.stringify({ type: "email.received", data: { email_id: "../otro" } }),
      JSON.stringify({ type: "email.received", data: { email_id: 7 } }),
      JSON.stringify({ type: "email.received", data: null }),
      JSON.stringify({ type: "email.received" }),
      JSON.stringify(null),
      JSON.stringify("texto"),
      "no es json",
    ];
    for (const cuerpo of cuerpos) {
      const { estado, dependencias } = armar();
      const r = await atenderCorreoRecibido(pedidoFirmado(cuerpo), dependencias);
      expect(r.status, cuerpo).toBe(200);
      expect(estado.lecturas, cuerpo).toEqual([]);
      expect(estado.recibidos, cuerpo).toEqual([]);
    }
  });

  it("si Resend no puede dar el correo ahora es 503 (se reintenta); si no existe o es ilegible, 200 y se descarta, sin guardar", async () => {
    const ahora = armar({ lectura: err("NO_DISPONIBLE") });
    expect((await atenderCorreoRecibido(pedidoFirmado(), ahora.dependencias)).status).toBe(503);
    expect(ahora.estado.recibidos).toEqual([]);
    for (const error of ["NO_ENCONTRADO", "ILEGIBLE"] as const) {
      const { estado, dependencias } = armar({ lectura: err(error) });
      expect((await atenderCorreoRecibido(pedidoFirmado(), dependencias)).status, error).toBe(200);
      expect(estado.recibidos).toEqual([]);
      expect(estado.registros.join("")).toContain(error);
    }
  });

  it("una caída de la base es 503 (Resend repite); un descarte (sin pedido, token ajeno, ilegible) es 200", async () => {
    const caida = armar({ recepcion: err("BASE_NO_DISPONIBLE") });
    expect((await atenderCorreoRecibido(pedidoFirmado(), caida.dependencias)).status).toBe(503);
    for (const motivo of [
      "SIN_DIRECCION_DE_RESPUESTA",
      "TOKEN_DESCONOCIDO",
      "CORREO_ILEGIBLE",
    ] as const) {
      const { dependencias } = armar({ recepcion: ok({ tipo: "DESCARTADA", motivo }) });
      expect((await atenderCorreoRecibido(pedidoFirmado(), dependencias)).status, motivo).toBe(200);
    }
  });

  it("una falla inesperada es 500 con una referencia y sin detalle; el registro la lleva y el contenido nunca sale", async () => {
    const { estado, dependencias } = armar({ lanzar: true });
    const r = await atenderCorreoRecibido(pedidoFirmado(), dependencias);
    expect(r.status).toBe(500);
    const cuerpo = (await r.json()) as { codigo: string; referencia: string };
    expect(cuerpo.codigo).toBe("ERROR_INTERNO");
    expect(cuerpo.referencia).toMatch(/^PD-/);
    expect(Object.keys(cuerpo).sort()).toEqual(["codigo", "referencia"]);
    expect(estado.registros).toHaveLength(1);
    expect(estado.registros[0]).toContain(cuerpo.referencia);
    expect(estado.registros[0]).toContain("falla de prueba");
  });

  it("ningún registro ni respuesta lleva el contenido, el remitente ni las direcciones del correo", async () => {
    const respuestas: string[] = [];
    const registros: string[] = [];
    const casos = [
      armar({ lectura: err("ILEGIBLE") }),
      armar({ lectura: err("NO_DISPONIBLE") }),
      armar({ recepcion: err("BASE_NO_DISPONIBLE") }),
      armar({ lanzar: true }),
      armar(),
    ];
    for (const { estado, dependencias } of casos) {
      respuestas.push(await (await atenderCorreoRecibido(pedidoFirmado(), dependencias)).text());
      registros.push(...estado.registros);
    }
    const todo = [...respuestas, ...registros].join("\n");
    for (const secreto of [
      "contenido-privado-del-correo",
      "proveedor.test",
      "p-0123456789abcdef",
      SECRETO,
    ]) {
      expect(todo).not.toContain(secreto);
    }
  });

  it("un registro que falla no cambia la respuesta", async () => {
    const { dependencias } = armar({ lectura: err("NO_DISPONIBLE"), registrarLanza: true });
    expect((await atenderCorreoRecibido(pedidoFirmado(), dependencias)).status).toBe(503);
  });
  it("las respuestas de error van sin cuerpo y sin tipo de contenido; la aceptada lleva su cuerpo fijo en JSON", async () => {
    const { dependencias } = armar();
    const sinFirma = await atenderCorreoRecibido(
      new Request("https://app.ejemplo.test/api/correo/recibido", { method: "POST", body: EVENTO }),
      dependencias,
    );
    expect(sinFirma.status).toBe(401);
    expect(sinFirma.headers.get("content-type")).toBeNull();
    expect(sinFirma.headers.get("cache-control")).toBe("private, no-store");
    const grande = await atenderCorreoRecibido(
      new Request("https://app.ejemplo.test/api/correo/recibido", {
        method: "POST",
        headers: { "content-length": String(TOPE_DEL_PEDIDO_EN_BYTES + 1) },
        body: "{}",
      }),
      dependencias,
    );
    expect(grande.headers.get("content-type")).toBeNull();
    expect(grande.headers.get("x-robots-tag")).toBe("noindex");
  });

  it("un Content-Length justo en el tope no es 413; sin cuerpo y sin firma es 401 (no un error)", async () => {
    const { dependencias } = armar();
    const justo = await atenderCorreoRecibido(
      new Request("https://app.ejemplo.test/api/correo/recibido", {
        method: "POST",
        headers: { "content-length": String(TOPE_DEL_PEDIDO_EN_BYTES) },
        body: "{}",
      }),
      dependencias,
    );
    expect(justo.status).toBe(401);
    const sinCuerpo = await atenderCorreoRecibido(
      new Request("https://app.ejemplo.test/api/correo/recibido", { method: "POST" }),
      dependencias,
    );
    expect(sinCuerpo.status).toBe(401);
  });

  it("un pedido SIN cuerpo pero con la firma del texto vacío se lee como vacío (no se entiende y se ignora: 200)", async () => {
    const { estado, dependencias } = armar();
    const r = await atenderCorreoRecibido(
      new Request("https://app.ejemplo.test/api/correo/recibido", {
        method: "POST",
        headers: {
          "svix-id": "msg_prueba",
          "svix-timestamp": SEGUNDOS,
          "svix-signature": firmar(""),
        },
      }),
      dependencias,
    );
    expect(r.status).toBe(200);
    expect(estado.lecturas).toEqual([]);
  });

  it("una lectura del cuerpo que se corta es 413 y no llega a la firma ni a la base", async () => {
    const { estado, dependencias } = armar();
    const roto = new ReadableStream<Uint8Array>({
      start(controlador) {
        controlador.error(new Error("corte"));
      },
    });
    const r = await atenderCorreoRecibido(
      new Request("https://app.ejemplo.test/api/correo/recibido", {
        method: "POST",
        body: roto,
        duplex: "half",
      }),
      dependencias,
    );
    expect(r.status).toBe(413);
    expect(estado.lecturas).toEqual([]);
  });

  it("el registro dice qué pasó, con código y sin el contenido: sin secreto, secreto mal formado, evento ilegible, correo no disponible y base caída", async () => {
    const sinSecreto = armar({
      secreto: () => {
        throw new TypeError("falta");
      },
    });
    await atenderCorreoRecibido(pedidoFirmado(), sinSecreto.dependencias);
    expect(sinSecreto.estado.registros).toEqual([
      "[correo-recibido] sin secreto utilizable (TypeError)",
    ]);
    const sinNombre = armar({
      secreto: () => {
        return lanzar("texto lanzado");
      },
    });
    await atenderCorreoRecibido(pedidoFirmado(), sinNombre.dependencias);
    expect(sinNombre.estado.registros).toEqual([
      "[correo-recibido] sin secreto utilizable (falla)",
    ]);
    const malo = armar({ secreto: () => "sin-prefijo" });
    await atenderCorreoRecibido(pedidoFirmado(), malo.dependencias);
    expect(malo.estado.registros).toEqual([
      "[correo-recibido] el secreto del webhook no tiene la forma esperada",
    ]);
    const ilegible = armar();
    await atenderCorreoRecibido(pedidoFirmado("no es json"), ilegible.dependencias);
    expect(ilegible.estado.registros).toEqual([
      "[correo-recibido] evento firmado que no se entiende: se ignora",
    ]);
    const noDisponible = armar({ lectura: err("NO_DISPONIBLE") });
    await atenderCorreoRecibido(pedidoFirmado(), noDisponible.dependencias);
    expect(noDisponible.estado.registros).toEqual([
      `[correo-recibido] no se pudo leer el correo ${ID_DEL_CORREO}: se reintenta`,
    ]);
    const caida = armar({ recepcion: err("BASE_NO_DISPONIBLE") });
    await atenderCorreoRecibido(pedidoFirmado(), caida.dependencias);
    expect(caida.estado.registros).toEqual([
      `[correo-recibido] la base no estaba disponible para ${ID_DEL_CORREO}: se reintenta`,
    ]);
  });

  it("sin azar inyectado la referencia sale igual con la forma PD-…", async () => {
    const { dependencias } = armar({ lanzar: true, sinAzar: true });
    const r = await atenderCorreoRecibido(pedidoFirmado(), dependencias);
    expect(r.status).toBe(500);
    expect(((await r.json()) as { referencia: string }).referencia).toMatch(/^PD-/);
  });
});
