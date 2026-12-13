import { describe, expect, it } from "vitest";
import {
  claveDelPedido,
  decidirElAviso,
  pedidoDelAviso,
} from "../../apps/web/ui/plantillas/reservas/modelo-del-aviso-de-huesped";

/**
 * El modelo del aviso «Este huésped ya se alojó antes» (DEC-RES-045): qué se consulta al salir de un campo. Previene: una consulta por cada salida aunque nada cambió, una pregunta con todo vacío o con un documento a medias.
 */
const VACIOS = { documentoTipo: "", documentoNumero: "", telefono: "", email: "" };

describe("pedidoDelAviso", () => {
  it("sin documento completo, teléfono ni correo no hay nada que consultar", () => {
    expect(pedidoDelAviso(VACIOS)).toBeNull();
    expect(pedidoDelAviso({ ...VACIOS, documentoTipo: "DNI" })).toBeNull();
    expect(pedidoDelAviso({ ...VACIOS, documentoNumero: "30123456" })).toBeNull();
    expect(pedidoDelAviso({ ...VACIOS, telefono: "   ", email: " " })).toBeNull();
  });

  it("un documento a medias no viaja; el resto sí, sin blancos en los extremos", () => {
    expect(pedidoDelAviso({ ...VACIOS, documentoTipo: "DNI", telefono: " 299 4123456 " })).toEqual({
      ...VACIOS,
      telefono: "299 4123456",
    });
  });

  it("el documento viaja con tipo y número", () => {
    expect(
      pedidoDelAviso({ ...VACIOS, documentoTipo: "DNI", documentoNumero: "30123456" }),
    ).toEqual({
      ...VACIOS,
      documentoTipo: "DNI",
      documentoNumero: "30123456",
    });
  });
});

describe("decidirElAviso", () => {
  const con = { ...VACIOS, telefono: "299 4123456" };

  it("sin nada que consultar, oculta (aunque ya se hubiera consultado)", () => {
    expect(decidirElAviso(VACIOS, "")).toEqual({ accion: "OCULTAR" });
    expect(decidirElAviso(VACIOS, claveDelPedido(con))).toEqual({ accion: "OCULTAR" });
  });

  it("consulta la primera vez y cuando cambió; no consulta si es lo mismo que la última vez", () => {
    const primera = decidirElAviso(con, "");
    expect(primera).toEqual({ accion: "CONSULTAR", pedido: con, clave: claveDelPedido(con) });
    if (primera.accion !== "CONSULTAR") throw new Error("tenía que consultar");
    expect(decidirElAviso(con, primera.clave)).toEqual({ accion: "NADA" });
    expect(decidirElAviso({ ...con, telefono: " 299 4123456 " }, primera.clave)).toEqual({
      accion: "NADA",
    });
    expect(decidirElAviso({ ...con, email: "a@b" }, primera.clave).accion).toBe("CONSULTAR");
  });

  it("la clave distingue en qué campo está cada valor", () => {
    expect(claveDelPedido({ ...VACIOS, telefono: "a@b" })).not.toBe(
      claveDelPedido({ ...VACIOS, email: "a@b" }),
    );
  });
});
