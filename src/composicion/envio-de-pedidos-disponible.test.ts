import { describe, expect, it } from "vitest";
import { ErrorDeConfiguracion } from "../adaptadores/postgres/errores";
import { envioDePedidosDisponible } from "./envio-de-pedidos-disponible";

/** El pedido de pago se ofrece solo con el correo Y la recepción configurados; con menos, no. */
const RECEPCION = {
  PEDERNAL_RESEND_WEBHOOK_SECRET: "whsec_prueba",
  PEDERNAL_DOMINIO_DE_RESPUESTAS: "respuestas.ejemplo.test",
  PEDERNAL_RESEND_API_KEY: "re_prueba",
};
const conCorreo = { configuracionDeCorreo: () => ({}) as never };
const sinCorreo = {
  configuracionDeCorreo: () => {
    throw new ErrorDeConfiguracion("falta");
  },
};

describe("si el pedido de pago se puede mandar", () => {
  it("con el correo y la recepción, sí", () => {
    expect(envioDePedidosDisponible(conCorreo, () => RECEPCION)).toBe(true);
  });

  it("sin el correo, o sin cualquiera de las variables de recepción, no", () => {
    expect(envioDePedidosDisponible(sinCorreo, () => RECEPCION)).toBe(false);
    for (const falta of Object.keys(RECEPCION)) {
      expect(
        envioDePedidosDisponible(conCorreo, () => ({ ...RECEPCION, [falta]: "" })),
        falta,
      ).toBe(false);
    }
  });

  it("otra falla no se esconde", () => {
    const rota = {
      configuracionDeCorreo: () => {
        throw new Error("otra cosa");
      },
    };
    expect(() => envioDePedidosDisponible(rota, () => RECEPCION)).toThrow("otra cosa");
  });
});
