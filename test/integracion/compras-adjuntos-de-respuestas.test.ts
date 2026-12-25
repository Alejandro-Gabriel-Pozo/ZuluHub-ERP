import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearIngestaDeRespuestaDePedido,
  crearManejadorDeGuardarAdjuntos,
} from "../../src/modulos/compras/publico";
import { contextoDeSistema } from "../../src/modulos/fiscal/publico";
import type { AdjuntoAnunciado } from "../../src/puertos/correo-recibido";
import { empresaId as comoEmpresa } from "../../src/primitivas/identificadores/marca";
import { err, ok } from "../../src/primitivas/resultado/resultado";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, gastoDe, type MundoDePagos } from "./compras-pago-a-cuenta-apoyo";

/**
 * Guardar los adjuntos de una respuesta por correo (0280), con la base real y el almacén falso: el Word sin macros y el PDF quedan guardados y se bajan; lo que no sirve queda anotado con su motivo; repetir o correr dos a la vez no duplica; una falla pasajera
 * se reintenta sin perder lo hecho; los ve y baja solo quien paga, y nunca otra empresa.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const AHORA = new Date("2026-12-18T15:00:00.000Z");
const DESTINATARIO = "administracion@hotel.test";
const PDF = new TextEncoder().encode("%PDF-1.4 transferencia");
const TEXTO = new TextEncoder().encode("no es un comprobante");

const anunciado = (idExterno: string, nombre: string): AdjuntoAnunciado => ({
  idExterno,
  nombre,
  tamanoAnunciado: null,
  incrustado: false,
  urlDeDescarga: `https://cdn.resend.app/${idExterno}`,
});

describe.skipIf(base === null)("compras: adjuntos de las respuestas por correo", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });
  const sistema = (m: MundoDePagos) => contextoDeSistema(comoEmpresa(m.e.empresa), AHORA);

  /** Un pedido con una respuesta ya recibida: devuelve el id de la respuesta. */
  const conRespuesta = async (m: MundoDePagos): Promise<string> => {
    valorDe(
      await c.casos.configurarDestinatarioDePedidos(m.e.gerente, { direccion: DESTINATARIO }),
    );
    const factura = await gastoDe(c, m, "10000.00", "12100.00");
    const pedido = valorDe(
      await c.casos.enviarPedidoDePago(m.e.gerente, {
        clave: nuevoId().replaceAll("-", ""),
        nota: "Pagar",
        facturas: [{ comprobanteId: factura, importe: "100.00" }],
      }),
    ).pedidos[0]?.pedidoId as string;
    const emailId = `email_${nuevoId()}`;
    const r = await crearIngestaDeRespuestaDePedido({ transacciones: c.entorno })(sistema(m), {
      pedidoId: pedido,
      emailId,
      de: DESTINATARIO,
      asunto: "Re",
      cuerpo: "Va el comprobante",
      recibidaEn: AHORA,
    });
    expect(r.ok).toBe(true);
    const [fila] = await c.filas<{ id: string }>(
      "select id from respuesta_de_pedido where empresa_id = $1 and mensaje_externo = $2",
      [m.e.empresa, emailId],
    );
    return fila?.id as string;
  };

  const manejador = (
    lista: readonly AdjuntoAnunciado[],
    contenidos: Readonly<Record<string, Uint8Array | "FALLA">>,
  ) =>
    crearManejadorDeGuardarAdjuntos({
      transacciones: c.entorno,
      almacen: c.almacen,
      lector: {
        listar: () => Promise.resolve(ok(lista)),
        bajar: (a) => {
          const x = contenidos[a.idExterno];
          return Promise.resolve(
            x === undefined || x === "FALLA" ? err("NO_DISPONIBLE" as const) : ok(x),
          );
        },
      },
    });
  const trabajo = (m: MundoDePagos, respuestaId: string) =>
    ({
      empresaId: comoEmpresa(m.e.empresa),
      datos: { respuestaId },
      intentos: 1,
    }) as unknown as Parameters<ReturnType<typeof manejador>>[0];
  const filas = (m: MundoDePagos) =>
    c.filas<{ id: string; nombre: string; resultado: string; motivo_de_rechazo: string | null }>(
      "select id, nombre, resultado, motivo_de_rechazo from adjunto_de_respuesta where empresa_id = $1 order by id_externo",
      [m.e.empresa],
    );

  it("guarda lo que sirve, anota lo que no, y repetirlo (también a la vez) no duplica filas ni auditoría", async () => {
    const m = await armarMundo(c);
    const respuesta = await conRespuesta(m);
    const h = manejador([anunciado("a1", "transferencia.pdf"), anunciado("a2", "nota.txt")], {
      a1: PDF,
      a2: TEXTO,
    });
    const [uno, dos] = await Promise.all([
      h(trabajo(m, respuesta), AHORA),
      h(trabajo(m, respuesta), AHORA),
    ]);
    expect([uno.tipo, dos.tipo]).toEqual(["HECHO", "HECHO"]);
    expect((await h(trabajo(m, respuesta), AHORA)).tipo).toBe("HECHO");
    expect((await filas(m)).map((f) => [f.nombre, f.resultado, f.motivo_de_rechazo])).toEqual([
      ["transferencia.pdf", "GUARDADO", null],
      ["nota.txt", "RECHAZADO", "FORMATO"],
    ]);
    expect(await c.auditoria(m.e.empresa, "ADJUNTO_DE_RESPUESTA_GUARDADO")).toHaveLength(1);
    expect(await c.auditoria(m.e.empresa, "ADJUNTO_DE_RESPUESTA_RECHAZADO")).toHaveLength(1);
  });

  it("una falla a mitad se reintenta sin perder ni duplicar lo ya guardado", async () => {
    const m = await armarMundo(c);
    const respuesta = await conRespuesta(m);
    const lista = [anunciado("a1", "uno.pdf"), anunciado("a2", "dos.pdf")];
    const falla = await manejador(lista, { a1: PDF, a2: "FALLA" })(trabajo(m, respuesta), AHORA);
    expect(falla).toMatchObject({ tipo: "ERROR", definitivo: false });
    expect(await filas(m)).toHaveLength(1);
    const despues = await manejador(lista, { a1: PDF, a2: PDF })(trabajo(m, respuesta), AHORA);
    expect(despues.tipo).toBe("HECHO");
    expect(await filas(m)).toHaveLength(2);
  });

  it("los ve y los baja quien puede pagar; el empleado no, y otra empresa tampoco", async () => {
    const m = await armarMundo(c);
    const otra = await armarMundo(c);
    const respuesta = await conRespuesta(m);
    await manejador([anunciado("a1", "transferencia.pdf")], { a1: PDF })(
      trabajo(m, respuesta),
      AHORA,
    );
    const id = (await filas(m))[0]?.id as string;
    const quien = { ...m.e.gerente, ahora: AHORA };
    const lista = await c.consultas.listarRespuestasDePedidos(quien, {});
    expect(lista).toMatchObject({ ok: true });
    expect(JSON.stringify(lista)).toContain("transferencia.pdf");
    const bajada = await c.consultas.descargarAdjuntoDeRespuesta(quien, { adjuntoId: id });
    expect(bajada).toMatchObject({ ok: true, valor: { nombre: "transferencia.pdf" } });
    expect(
      codigoDe(await c.consultas.descargarAdjuntoDeRespuesta(m.e.operador, { adjuntoId: id })),
    ).toBe("SIN_PERMISO");
    expect(
      codigoDe(await c.consultas.descargarAdjuntoDeRespuesta(otra.e.gerente, { adjuntoId: id })),
    ).toBe("ADJUNTO_NO_ENCONTRADO");
    // Otra empresa no puede guardar sobre una respuesta ajena: para ella no existe.
    const ajeno = await manejador([anunciado("z", "z.pdf")], { z: PDF })(
      trabajo(otra, respuesta),
      AHORA,
    );
    expect(ajeno.tipo).toBe("HECHO");
    expect(await filas(otra)).toHaveLength(0);
  });
});
