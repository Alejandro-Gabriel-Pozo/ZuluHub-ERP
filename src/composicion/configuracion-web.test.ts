import { describe, expect, it, vi } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  cambiarUnaFuncion,
  verLaConfiguracion,
  type DependenciasDeConfiguracionWeb,
} from "./configuracion-web";

const contexto = {} as ContextoOperativo;
const FUNCION = { clave: "cobro_de_senas", incluida: true, encendida: false, numero: 0 } as const;

const armar = (cambiar: unknown = ok({ numero: 1, yaEstaba: false }), lista = [FUNCION]) => {
  const cambiarInterruptor = vi.fn().mockResolvedValue(cambiar);
  const d = {
    configuracion: () => ({
      cambiarInterruptor,
      interruptoresDeLaEmpresa: vi.fn().mockResolvedValue(ok(lista)),
    }),
    respuesta: { registrar: vi.fn() },
  } as unknown as DependenciasDeConfiguracionWeb;
  return { d, cambiarInterruptor };
};

const codigo = (r: Readonly<{ ok: boolean; error?: Readonly<{ codigo?: string }> }>) =>
  r.ok ? null : r.error?.codigo;

const PEDIDO = { clave: "cobro_de_senas", encendido: true, numeroVisto: 0 };

/** Previene: que la pantalla mande al caso de uso algo que el navegador deformó, o que un cambio ajeno salga como un fallo. */
describe("«Configuración» desde la web", () => {
  it("muestra las funciones que la persona puede configurar; sin ninguna, el genérico", async () => {
    expect(await verLaConfiguracion(armar().d, contexto)).toEqual({ ok: true, dato: [FUNCION] });
    expect(codigo(await verLaConfiguracion(armar(undefined, []).d, contexto))).toBe(
      "CATALOGO_ACCION_NO_PERMITIDA",
    );
  });

  it("manda solo los tres datos que valida", async () => {
    const { d, cambiarInterruptor } = armar();
    expect(await cambiarUnaFuncion(d, contexto, { ...PEDIDO, empresaId: "otra" })).toEqual({
      ok: true,
      dato: { yaEstaba: false },
    });
    expect(cambiarInterruptor).toHaveBeenCalledExactlyOnceWith(contexto, PEDIDO);
  });

  it.each([
    null,
    "x",
    {},
    { ...PEDIDO, clave: 3 },
    { ...PEDIDO, encendido: "true" },
    { ...PEDIDO, numeroVisto: -1 },
    { ...PEDIDO, numeroVisto: 1.5 },
    { ...PEDIDO, numeroVisto: "0" },
  ])("un pedido deformado no llega al caso de uso: %j", async (pedido) => {
    const { d, cambiarInterruptor } = armar();
    expect(codigo(await cambiarUnaFuncion(d, contexto, pedido))).toBe(
      "CATALOGO_ACCION_NO_PERMITIDA",
    );
    expect(cambiarInterruptor).not.toHaveBeenCalled();
  });

  it.each([
    ["VERSION_DESACTUALIZADA", "FISCAL_VERSION_DESACTUALIZADA"],
    ["INTERRUPTOR_DESCONOCIDO", "CATALOGO_ACCION_NO_PERMITIDA"],
    [{ error: "FUNCION_NO_INCLUIDA", perilla: "cobro_de_senas" }, "CATALOGO_ACCION_NO_PERMITIDA"],
  ])("el rechazo %j sale como %s", async (error, esperado) => {
    expect(codigo(await cambiarUnaFuncion(armar(err(error)).d, contexto, PEDIDO))).toBe(esperado);
  });
});
