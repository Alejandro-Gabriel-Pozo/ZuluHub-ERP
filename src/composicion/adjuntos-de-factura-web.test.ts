import { describe, expect, it, vi } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  adjuntosDeLaFactura,
  descargarElAdjunto,
  type DependenciasDeAdjuntosWeb,
} from "./adjuntos-de-factura-web";

const CONTEXTO = {} as ContextoOperativo;
const FACTURA = "0190a000-0000-7000-8000-000000000001";
const ADJUNTO = "0190a000-0000-7000-8000-0000000000b1";
const LISTA = [
  {
    adjuntoId: ADJUNTO,
    nombre: "Factura.pdf",
    tipo: "application/pdf",
    tamanoEnBytes: 12,
    registradoEn: "2026-12-18T10:00:00.000Z",
    registradoPor: "0190a000-0000-7000-8000-0000000000a1",
    anulacion: null,
  },
];
const QUIEN = "0190a000-0000-7000-8000-0000000000a2";
const ANULADA = [
  {
    ...LISTA[0],
    anulacion: { por: QUIEN, en: "2026-12-19T10:00:00.000Z", motivo: "Por error" },
  },
];

const conPermiso = <T>(adjuntos: T) => ({ adjuntos, puedeEscribir: false });

function armar(listar: unknown, descargar: unknown, personas: unknown = ok(new Map())) {
  const listarAdjuntos = vi.fn(() => Promise.resolve(listar));
  const descargarAdjunto = vi.fn(() => Promise.resolve(descargar));
  const personasParaMostrar = vi.fn(() => Promise.resolve(personas));
  const dependencias = {
    consultas: () => ({ listarAdjuntos, descargarAdjunto }),
    consultasDeIdentidad: () => ({ personasParaMostrar }),
    respuesta: { registrar: () => undefined },
  } as unknown as DependenciasDeAdjuntosWeb;
  return { dependencias, listarAdjuntos, descargarAdjunto, personasParaMostrar };
}

describe("los adjuntos de una factura para la pantalla", () => {
  it("la lista pide SIEMPRE la factura como objetivo y sale campo por campo, sin la persona ni la clave del objeto", async () => {
    const { dependencias, listarAdjuntos } = armar(ok(conPermiso(LISTA)), null);
    const r = await adjuntosDeLaFactura(dependencias, CONTEXTO, FACTURA);
    expect(listarAdjuntos).toHaveBeenCalledWith(CONTEXTO, {
      objetivo: { tipo: "COMPROBANTE", id: FACTURA },
    });
    expect(r).toStrictEqual({
      ok: true,
      dato: {
        puedeEscribir: false,
        adjuntos: [
          {
            adjuntoId: ADJUNTO,
            nombre: "Factura.pdf",
            tipo: "application/pdf",
            tamanoEnBytes: 12,
            registradoEn: "2026-12-18T10:00:00.000Z",
            anulacion: null,
          },
        ],
      },
    });
  });

  it("si puede escribir lo dice el servidor y sale tal cual", async () => {
    const { dependencias } = armar(ok({ adjuntos: [], puedeEscribir: true }), null);
    expect(await adjuntosDeLaFactura(dependencias, CONTEXTO, FACTURA)).toStrictEqual({
      ok: true,
      dato: { puedeEscribir: true, adjuntos: [] },
    });
  });

  it("sin anulados no se pregunta por personas", async () => {
    const { dependencias, personasParaMostrar } = armar(ok(conPermiso(LISTA)), null);
    await adjuntosDeLaFactura(dependencias, CONTEXTO, FACTURA);
    expect(personasParaMostrar).not.toHaveBeenCalled();
  });

  it("de un anulado sale el correo de quien anuló (nunca su id), cuándo y por qué; sin permiso de ver personas, sin «quién»; otro fallo no se esconde", async () => {
    const vista = async (personas: unknown) => {
      const a = armar(ok(conPermiso(ANULADA)), null, personas);
      const r = await adjuntosDeLaFactura(a.dependencias, CONTEXTO, FACTURA);
      expect(a.personasParaMostrar).toHaveBeenCalledWith(CONTEXTO, { ids: [QUIEN] });
      return r;
    };
    const anulacionDe = (r: unknown) =>
      (r as { dato: { adjuntos: { anulacion: Record<string, unknown> }[] } }).dato.adjuntos[0]
        ?.anulacion;
    expect(anulacionDe(await vista(ok(new Map([[QUIEN, "quien@hotel.test"]]))))).toStrictEqual({
      por: "quien@hotel.test",
      en: "2026-12-19T10:00:00.000Z",
      motivo: "Por error",
    });
    expect(anulacionDe(await vista(ok(new Map())))?.["por"]).toBeNull();
    expect(anulacionDe(await vista(err("SIN_PERMISO")))?.["por"]).toBeNull();
    expect((await vista(err("ENTRADA_INVALIDA"))).ok).toBe(false);
  });

  it("la descarga sale solo con nombre, tipo y URL", async () => {
    const { dependencias, descargarAdjunto } = armar(
      null,
      ok({
        adjuntoId: ADJUNTO,
        nombre: "Factura.pdf",
        tipo: "application/pdf",
        url: "https://almacen.test/x",
      }),
    );
    const r = await descargarElAdjunto(dependencias, CONTEXTO, ADJUNTO);
    expect(descargarAdjunto).toHaveBeenCalledWith(CONTEXTO, { adjuntoId: ADJUNTO });
    expect(r).toStrictEqual({
      ok: true,
      dato: { nombre: "Factura.pdf", tipo: "application/pdf", url: "https://almacen.test/x" },
    });
  });

  it.each([
    "SIN_PERMISO",
    "SUCURSAL_FUERA_DE_ALCANCE",
    "PAGO_NO_ENCONTRADO",
    "COMPROBANTE_NO_ENCONTRADO",
  ])(
    "ante «%s» la descarga y la lista dan lo MISMO que ante un adjunto o una factura inexistentes",
    async (motivo) => {
      const inexistente = armar(err("COMPROBANTE_NO_ENCONTRADO"), err("ADJUNTO_NO_ENCONTRADO"));
      const denegada = armar(err(motivo), err(motivo));
      expect(await descargarElAdjunto(denegada.dependencias, CONTEXTO, ADJUNTO)).toStrictEqual(
        await descargarElAdjunto(inexistente.dependencias, CONTEXTO, ADJUNTO),
      );
      expect(await adjuntosDeLaFactura(denegada.dependencias, CONTEXTO, FACTURA)).toStrictEqual(
        await adjuntosDeLaFactura(inexistente.dependencias, CONTEXTO, FACTURA),
      );
      const r = await descargarElAdjunto(denegada.dependencias, CONTEXTO, ADJUNTO);
      expect(r).toMatchObject({ ok: false, error: { codigo: "COMPRAS_ACCION_NO_PERMITIDA" } });
    },
  );

  it("sin almacén configurado sale el genérico, y un fallo que no es de acceso no se vuelve «no existe»", async () => {
    const sinAlmacen = armar(null, err("ALMACEN_NO_DISPONIBLE"));
    expect(await descargarElAdjunto(sinAlmacen.dependencias, CONTEXTO, ADJUNTO)).toMatchObject({
      ok: false,
      error: { codigo: "COMPRAS_ACCION_NO_PERMITIDA" },
    });
    const caida = armar(
      err({ codigo: "BASE_NO_DISPONIBLE" }),
      err({ codigo: "BASE_NO_DISPONIBLE" }),
    );
    const r = await adjuntosDeLaFactura(caida.dependencias, CONTEXTO, FACTURA);
    expect(r.ok).toBe(false);
  });

  it("un id mal formado no llega a la consulta", async () => {
    const { dependencias, listarAdjuntos, descargarAdjunto } = armar(ok(LISTA), ok({}));
    expect((await adjuntosDeLaFactura(dependencias, CONTEXTO, "no-es-un-id")).ok).toBe(false);
    expect((await descargarElAdjunto(dependencias, CONTEXTO, "no-es-un-id")).ok).toBe(false);
    expect(listarAdjuntos).not.toHaveBeenCalled();
    expect(descargarAdjunto).not.toHaveBeenCalled();
  });
});
