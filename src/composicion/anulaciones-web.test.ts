import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { personaId } from "../primitivas/identificadores/marca";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  anulacionesParaLaPantalla,
  periodoDeAnulaciones,
  type DependenciasDeAnulacionesWeb,
} from "./anulaciones-web";

/**
 * El informe de anulaciones para la pantalla: sale campo por campo, con los importes como texto en pesos, los instantes en ISO y el correo en lugar del id de persona; sin permiso para ver personas va `null`; todo rechazo de negocio es el
 * genérico; y el período por defecto son los últimos 30 días según la fecha de Argentina.
 */
const PERSONA = "01900000-0000-7000-8000-000000000001";
const CONTEXTO = {} as ContextoOperativo;
const PEDIDO = { sucursalId: "s", desde: "2026-12-01", hasta: "2026-12-25" };

type Consulta = ReturnType<DependenciasDeAnulacionesWeb["consultas"]>["informeDeAnulaciones"];
type Personas = ReturnType<
  DependenciasDeAnulacionesWeb["consultasDeIdentidad"]
>["personasParaMostrar"];

const INFORME = {
  detalle: [
    {
      tipo: "PRODUCTO" as const,
      quien: PERSONA,
      cuando: new Date("2026-12-25T01:30:00.000Z"),
      producto: "Medialuna",
      cantidad: "2.0000",
      importe: "1600.00",
      motivo: "Se cayó",
      mesa: 4,
      ticket: null,
      enviada: false,
      quePaso: null,
      cuentaMostrada: true,
      aCuentaCorriente: false,
      // Un dato que la consulta trajera de más no sale.
      secreto: "x",
    },
  ],
  porPersona: [{ tipo: "PRODUCTO" as const, quien: PERSONA, anulaciones: 1, importe: "1600.00" }],
  porProducto: [
    { tipo: "PRODUCTO" as const, producto: "Medialuna", cantidad: "2.0000", importe: "1600.00" },
  ],
};

const conCorreo: Personas = () =>
  Promise.resolve(ok(new Map([[personaId(PERSONA), "ana@ejemplo.com"]])));

function dependencias(
  informe: Consulta,
  personas: Personas = conCorreo,
  nombres: Personas = () => Promise.resolve(ok(new Map())),
): DependenciasDeAnulacionesWeb {
  return {
    consultas: () => ({ informeDeAnulaciones: informe }),
    consultasDeIdentidad: () => ({ personasParaMostrar: personas, nombresDePersonas: nombres }),
    respuesta: { registrar: () => undefined },
  };
}

describe("anulacionesParaLaPantalla", () => {
  it("sale campo por campo: pesos como texto, instantes en ISO y el correo en lugar del id de persona", async () => {
    const r = await anulacionesParaLaPantalla(
      dependencias(() => Promise.resolve(ok(INFORME))),
      CONTEXTO,
      PEDIDO,
    );
    expect(r).toEqual({
      ok: true,
      dato: {
        detalle: [
          {
            tipo: "PRODUCTO",
            persona: "ana@ejemplo.com",
            cuando: "2026-12-25T01:30:00.000Z",
            producto: "Medialuna",
            cantidad: "2.0000",
            importe: { moneda: "ARS", monto: "1600.00" },
            motivo: "Se cayó",
            mesa: 4,
            ticket: null,
            enviada: false,
            quePaso: null,
            cuentaMostrada: true,
            aCuentaCorriente: false,
          },
        ],
        porPersona: [
          {
            tipo: "PRODUCTO",
            persona: "ana@ejemplo.com",
            anulaciones: 1,
            importe: { moneda: "ARS", monto: "1600.00" },
          },
        ],
        porProducto: [
          {
            tipo: "PRODUCTO",
            producto: "Medialuna",
            cantidad: "2.0000",
            importe: { moneda: "ARS", monto: "1600.00" },
          },
        ],
      },
    });
    expect(Object.keys(r.ok ? (r.dato.detalle[0] ?? {}) : {})).not.toContain("quien");
  });

  it("con nombre para mostrar sale «Nombre (correo)»; una falla al pedir los nombres no se esconde", async () => {
    const informe: Consulta = () => Promise.resolve(ok(INFORME));
    const conNombre = await anulacionesParaLaPantalla(
      dependencias(informe, conCorreo, () =>
        Promise.resolve(ok(new Map([[personaId(PERSONA), "Ana Paz"]]))),
      ),
      CONTEXTO,
      PEDIDO,
    );
    expect(conNombre.ok && conNombre.dato.porPersona[0]?.persona).toBe("Ana Paz (ana@ejemplo.com)");
    expect(conNombre.ok && conNombre.dato.detalle[0]?.persona).toBe("Ana Paz (ana@ejemplo.com)");
    const rota = await anulacionesParaLaPantalla(
      dependencias(informe, conCorreo, () => Promise.resolve(err("ENTRADA_INVALIDA"))),
      CONTEXTO,
      PEDIDO,
    );
    expect(rota.ok).toBe(false);
  });

  it("sin permiso para ver personas, sale sin correo; otra falla de identidad no se esconde", async () => {
    const informe: Consulta = () => Promise.resolve(ok(INFORME));
    const sin = await anulacionesParaLaPantalla(
      dependencias(informe, () => Promise.resolve(err("SIN_PERMISO"))),
      CONTEXTO,
      PEDIDO,
    );
    expect(sin.ok && sin.dato.porPersona[0]?.persona).toBeNull();
    const rota = await anulacionesParaLaPantalla(
      dependencias(informe, () => Promise.reject(new Error("se cayó la base"))),
      CONTEXTO,
      PEDIDO,
    );
    expect(rota.ok).toBe(false);
  });

  it.each([
    ["PERIODO_INVERTIDO", "VENTAS_PERIODO_INVERTIDO"],
    ["PERIODO_DEMASIADO_LARGO", "VENTAS_PERIODO_DEMASIADO_LARGO"],
    ["DEMASIADAS_ANULACIONES", "VENTAS_DEMASIADAS_ANULACIONES"],
    ["FECHA_DESDE_INVALIDA", "VENTAS_FECHA_DESDE_INVALIDA"],
    ["FECHA_HASTA_INVALIDA", "VENTAS_FECHA_HASTA_INVALIDA"],
    // Lo que la persona no corrige desde los filtros sigue genérico.
    ["IDENTIFICADOR_INVALIDO", "CAJA_ACCION_NO_PERMITIDA"],
  ] as const)("el rechazo %s sale como %s", async (motivo, codigo) => {
    const r = await anulacionesParaLaPantalla(
      dependencias(() => Promise.resolve(err(motivo))),
      CONTEXTO,
      PEDIDO,
    );
    expect(r).toMatchObject({ ok: false, error: { codigo } });
  });

  it("un pedido con una clave de más (p. ej. la empresa) se rechaza sin consultar", async () => {
    const r = await anulacionesParaLaPantalla(
      dependencias(() => {
        throw new Error("no debía consultarse");
      }),
      CONTEXTO,
      { ...PEDIDO, empresaId: "otra" },
    );
    expect(r).toMatchObject({ ok: false, error: { codigo: "CAJA_ACCION_NO_PERMITIDA" } });
  });
});

describe("periodoDeAnulaciones", () => {
  // Las 02:00 UTC del 26 todavía son el 25 en Argentina.
  const contexto = { ahora: new Date("2026-12-26T02:00:00.000Z") } as ContextoOperativo;

  it("sin datos, los últimos 30 días contando hoy según la fecha de Argentina", () => {
    expect(periodoDeAnulaciones(contexto, {})).toEqual({
      desde: "2026-11-26",
      hasta: "2026-12-25",
    });
  });

  it("lo que viene en la dirección se respeta y lo que falta se completa", () => {
    expect(periodoDeAnulaciones(contexto, { desde: "2026-01-01", hasta: "" })).toEqual({
      desde: "2026-01-01",
      hasta: "2026-12-25",
    });
  });
});
