import { describe, expect, it, vi } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  anularElAdjuntoDeFactura,
  confirmarSubidaDeAdjuntoDeFactura,
  pedirSubidaDeAdjuntoDeFactura,
  type DependenciasDeSubidaWeb,
} from "./subida-de-adjunto-de-factura-web";

const CONTEXTO = {} as ContextoOperativo;
const FACTURA = "0190a000-0000-7000-8000-000000000001";
const SUBIDA = "0190a000-0000-7000-8000-0000000000c1";
const PEDIDA = {
  subidaId: SUBIDA,
  nombre: "Factura.pdf",
  tipo: "application/pdf",
  tamanoEnBytes: 12,
  huellaSha256: "0".repeat(64),
};

function armar(resultado: unknown) {
  const registros: string[] = [];
  const caso = vi.fn(() =>
    resultado instanceof Error ? Promise.reject(resultado) : Promise.resolve(resultado),
  );
  const casos = {
    pedirSubidaDeAdjunto: caso,
    confirmarSubidaDeAdjunto: caso,
    anularAdjunto: caso,
  };
  const d = {
    casosDeUso: () => casos,
    respuesta: { registrar: (x: string) => registros.push(x) },
  } as unknown as DependenciasDeSubidaWeb;
  return { d, caso, registros };
}

const SUBIDA_OK = ok({
  subidaId: SUBIDA,
  subida: { url: "https://almacen.test/x", cabeceras: { "content-type": "application/pdf" } },
  nombre: "Factura.pdf",
  yaExistia: false,
});

describe("subir y anular adjuntos de una factura desde la pantalla", () => {
  it("pide la subida SIEMPRE con la factura de la página como objetivo y devuelve solo la URL, las cabeceras y el id", async () => {
    const { d, caso } = armar(SUBIDA_OK);
    const r = await pedirSubidaDeAdjuntoDeFactura(d, CONTEXTO, FACTURA, PEDIDA);
    expect(r).toStrictEqual({
      ok: true,
      dato: {
        subidaId: SUBIDA,
        url: "https://almacen.test/x",
        cabeceras: { "content-type": "application/pdf" },
      },
    });
    expect(caso).toHaveBeenCalledWith(CONTEXTO, {
      ...PEDIDA,
      objetivo: { tipo: "COMPROBANTE", id: FACTURA },
    });
  });

  it("un pedido con campos de más (otro objetivo) o mal formado no llega a ningún caso de uso", async () => {
    const { d, caso } = armar(SUBIDA_OK);
    for (const malo of [
      { ...PEDIDA, objetivo: { tipo: "PAGO", id: FACTURA } },
      { ...PEDIDA, subidaId: "no-es-un-id" },
      null,
    ]) {
      expect(await pedirSubidaDeAdjuntoDeFactura(d, CONTEXTO, FACTURA, malo)).toMatchObject({
        ok: false,
        motivo: "NO_SE_PUDO",
      });
    }
    expect(await confirmarSubidaDeAdjuntoDeFactura(d, CONTEXTO, {})).toMatchObject({ ok: false });
    expect(caso).not.toHaveBeenCalled();
  });

  it.each([
    ["ARCHIVO_TIPO_NO_ADMITIDO", "TIPO"],
    ["ARCHIVO_TAMANO_INVALIDO", "TAMANO"],
    ["ADJUNTO_TOPE", "TOPE"],
    ["ALMACEN_NO_DISPONIBLE", "ALMACEN"],
    ["SIN_PERMISO", "NO_PERMITIDO"],
    ["SUCURSAL_FUERA_DE_ALCANCE", "NO_PERMITIDO"],
    ["COMPROBANTE_ANULADO", "NO_PERMITIDO"],
    ["ARCHIVO_NO_SUBIDO", "NO_SE_PUDO"],
    ["BASE_NO_DISPONIBLE", "NO_SE_PUDO"],
  ])("«%s» sale como el motivo «%s» y sin detalle", async (error, motivo) => {
    const { d } = armar(err(error));
    const r = await confirmarSubidaDeAdjuntoDeFactura(d, CONTEXTO, { subidaId: SUBIDA });
    expect(r).toMatchObject({
      ok: false,
      motivo,
      error: {
        codigo: motivo === "ALMACEN" ? "ADJUNTOS_NO_DISPONIBLES" : "COMPRAS_ACCION_NO_PERMITIDA",
      },
    });
  });

  it("una excepción es «no se pudo», sin el mensaje en la respuesta ni en el registro", async () => {
    const { d, registros } = armar(new Error("secreto interno"));
    const r = await confirmarSubidaDeAdjuntoDeFactura(d, CONTEXTO, { subidaId: SUBIDA });
    expect(r).toMatchObject({ ok: false, motivo: "NO_SE_PUDO" });
    expect(registros).toEqual(["[adjuntos] falla inesperada: Error"]);
  });

  it("anular: un adjunto ya anulado cuenta como hecho; otro rechazo sale como el genérico", async () => {
    const entrada = { adjuntoId: SUBIDA, motivo: "Por error" };
    expect(
      await anularElAdjuntoDeFactura(armar(err("ADJUNTO_YA_ANULADO")).d, CONTEXTO, entrada),
    ).toEqual({ ok: true, dato: null });
    expect(await anularElAdjuntoDeFactura(armar(ok({})).d, CONTEXTO, entrada)).toEqual({
      ok: true,
      dato: null,
    });
    expect(
      await anularElAdjuntoDeFactura(armar(err("SIN_PERMISO")).d, CONTEXTO, entrada),
    ).toMatchObject({ ok: false });
  });
});
