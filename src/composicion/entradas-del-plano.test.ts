import { describe, expect, it } from "vitest";
import { leerElPedidoDeGuardarElPlano } from "./entradas-del-plano";

/**
 * La entrada de «Armar el salón»: lista de permitidos. Solo pasan las seis acciones declaradas, con los datos de la forma pedida; lo demás (otra acción, ids que no son uuid, números negativos, sin cambios o más de 100,
 * claves de más como la empresa o la sucursal) se rechaza o se descarta. Previene: que el pedido traiga la empresa, la persona o la sucursal, o una acción que nadie declaró.
 */
const ID = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";

describe("leerElPedidoDeGuardarElPlano", () => {
  it("acepta las seis acciones con su forma", () => {
    const cambios = [
      {
        accion: "CREAR",
        figuraId: ID,
        tipo: "FUERA_DEL_SALON",
        columna: 1,
        fila: 1,
        ancho: 2,
        alto: 1,
      },
      {
        accion: "CAMBIAR",
        figuraId: ID2,
        versionEsperada: 3,
        columna: 1,
        fila: 2,
        ancho: 2,
        alto: 1,
      },
      { accion: "QUITAR", figuraId: ID, versionEsperada: 1 },
      {
        accion: "CREAR_MESA",
        mesaId: ID,
        numero: 7,
        forma: "REDONDA",
        tamano: "CHICA",
        columna: 1,
        fila: 1,
      },
      { accion: "CAMBIAR_MESA", mesaId: ID2, versionEsperada: 2, numero: 8, columna: 3, fila: 3 },
      { accion: "QUITAR_MESA", mesaId: ID, versionEsperada: 1 },
    ];
    expect(leerElPedidoDeGuardarElPlano({ cambios })).toEqual({ ok: true, valor: { cambios } });
  });

  it("descarta lo que no declara: la empresa, la persona y la sucursal no pasan", () => {
    const r = leerElPedidoDeGuardarElPlano({
      empresaId: "x",
      cambios: [
        { accion: "QUITAR", figuraId: ID, versionEsperada: 1, sucursalId: "otra", personaId: "yo" },
      ],
    });
    expect(r).toEqual({
      ok: true,
      valor: { cambios: [{ accion: "QUITAR", figuraId: ID, versionEsperada: 1 }] },
    });
  });

  it("rechaza lo que no tiene la forma: otra acción, ids, números y cantidades", () => {
    const malos: unknown[] = [
      null,
      "x",
      {},
      { cambios: [] },
      {
        cambios: Array.from({ length: 101 }, () => ({
          accion: "QUITAR",
          figuraId: ID,
          versionEsperada: 1,
        })),
      },
      { cambios: [{ accion: "BORRAR", figuraId: ID }] },
      { cambios: [{ accion: "QUITAR", figuraId: "no-es-uuid", versionEsperada: 1 }] },
      { cambios: [{ accion: "QUITAR", figuraId: ID, versionEsperada: -1 }] },
      { cambios: [{ accion: "QUITAR", figuraId: ID, versionEsperada: 1.5 }] },
      { cambios: [{ accion: "QUITAR", figuraId: ID, versionEsperada: "1" }] },
      {
        cambios: [
          { accion: "CREAR", figuraId: ID, tipo: "barra", columna: 1, fila: 1, ancho: 1, alto: 1 },
        ],
      },
      {
        cambios: [
          {
            accion: "CREAR_MESA",
            mesaId: ID,
            numero: 1,
            forma: "REDONDA",
            tamano: "CHICA",
            columna: 1,
          },
        ],
      },
    ];
    for (const crudo of malos) {
      expect(leerElPedidoDeGuardarElPlano(crudo)).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
    }
  });
});
