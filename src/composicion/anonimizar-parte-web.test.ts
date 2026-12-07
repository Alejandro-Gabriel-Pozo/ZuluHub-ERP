import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import { anonimizarLaParte, type DependenciasDeAnonimizarWeb } from "./anonimizar-parte-web";

const PARTE = "0b0b0b0b-1111-4222-8333-444444444444";
const contexto = { empresaId: "e", personaId: "p" } as unknown as ContextoOperativo;

function armar(resultado: unknown, anonimizacionDisponible = true) {
  const pedidos: unknown[] = [];
  const registrados: string[] = [];
  const d = {
    casosDeUso: () => ({
      anonimizarParte: (_c: unknown, entrada: unknown) => {
        pedidos.push(entrada);
        if (resultado instanceof Error) return Promise.reject(resultado);
        return Promise.resolve(resultado);
      },
    }),
    respuesta: { registrar: (x: string) => registrados.push(x), azar: () => new Uint8Array(4) },
    anonimizacionDisponible,
  } as unknown as DependenciasDeAnonimizarWeb;
  return { d, pedidos, registrados };
}

const PEDIDO = { parteId: PARTE, motivo: "PEDIDO_DEL_TITULAR", conReferenciaDelPedido: true };
const GENERICO = { estado: "ERROR", error: { codigo: "CLIENTES_ACCION_NO_PERMITIDA" } };

describe("anonimizarLaParte (la puerta de la web al caso de uso, DEC-CLI-001)", () => {
  it("hecha: pasa la parte, el motivo y la casilla tal cual; repetir el pedido también es hecha", async () => {
    for (const yaEstabaAnonimizada of [false, true]) {
      const { d, pedidos } = armar(ok({ yaEstabaAnonimizada }));
      expect(await anonimizarLaParte(d, contexto, PEDIDO)).toEqual({ estado: "HECHA" });
      expect(pedidos).toEqual([PEDIDO]);
    }
  });

  it("sin todas las fuentes de impedimento registradas NO anonimiza (el botón nunca va primero) y ni llama al caso de uso", async () => {
    const { d, pedidos } = armar(ok({ yaEstabaAnonimizada: false }), false);
    expect(await anonimizarLaParte(d, contexto, PEDIDO)).toMatchObject(GENERICO);
    expect(pedidos).toEqual([]);
  });

  it("un pedido mal formado (motivo fuera de la lista, casilla que no es sí o no, parte que no es un identificador) es el genérico y no llega al caso de uso", async () => {
    const { d, pedidos } = armar(ok({ yaEstabaAnonimizada: false }));
    for (const malo of [
      { ...PEDIDO, motivo: "OTRO" },
      { ...PEDIDO, motivo: "" },
      { ...PEDIDO, conReferenciaDelPedido: "on" },
      { ...PEDIDO, conReferenciaDelPedido: undefined },
      { ...PEDIDO, parteId: "" },
      { motivo: "PEDIDO_DEL_TITULAR", conReferenciaDelPedido: false },
      null,
    ]) {
      expect(await anonimizarLaParte(d, contexto, malo)).toMatchObject(GENERICO);
    }
    expect(pedidos).toEqual([]);
  });

  it("impedida: devuelve los MOTIVOS, sin repetir y en el orden de la lista cerrada, sin ningún dato de la persona ni de la operación", async () => {
    const impedimentos = [
      { modulo: "compras", motivo: "OPERACIONES_PENDIENTES" },
      { modulo: "saldos_de_partes", motivo: "SALDO_DISTINTO_DE_CERO" },
      { modulo: "ventas", motivo: "OPERACIONES_PENDIENTES" },
      { modulo: "caja", motivo: "OPERACIONES_PENDIENTES" },
    ];
    const { d } = armar(err({ error: "ANONIMIZACION_IMPEDIDA", impedimentos }));
    const r = await anonimizarLaParte(d, contexto, PEDIDO);
    expect(r).toEqual({
      estado: "IMPEDIDA",
      motivos: ["SALDO_DISTINTO_DE_CERO", "OPERACIONES_PENDIENTES"],
    });
    expect(Object.keys(r).sort()).toEqual(["estado", "motivos"]);
  });

  it("los demás errores salen traducidos: sin permiso y persona ajena, el genérico; ningún código interno", async () => {
    for (const error of [
      "SIN_PERMISO",
      "PARTE_NO_ENCONTRADA",
      "MOTIVO_DE_ANONIMIZACION_INVALIDO",
    ]) {
      const { d } = armar(err(error));
      const r = await anonimizarLaParte(d, contexto, PEDIDO);
      expect(r.estado).toBe("ERROR");
      expect(JSON.stringify(r)).not.toContain("ANONIMIZACION_IMPEDIDA");
    }
    const sinPermiso = await anonimizarLaParte(
      armar(err("PARTE_NO_ENCONTRADA")).d,
      contexto,
      PEDIDO,
    );
    expect(sinPermiso).toMatchObject(GENERICO);
  });

  it("una excepción sale sin detalle (con su referencia), nunca como impedida ni como hecha, y queda registrada", async () => {
    const { d, registrados } = armar(new Error("la base no responde"));
    const r = await anonimizarLaParte(d, contexto, PEDIDO);
    expect(r.estado).toBe("ERROR");
    expect(JSON.stringify(r)).not.toContain("la base no responde");
    expect(registrados.length).toBeGreaterThan(0);
  });
});
