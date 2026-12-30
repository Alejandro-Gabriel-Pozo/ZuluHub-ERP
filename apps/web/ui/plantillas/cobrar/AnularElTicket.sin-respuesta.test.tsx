import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { AnularElTicket } from "./AnularElTicket.cliente";
import { type TicketAnulado } from "./modelo-de-cobro";
import { textosDeCobrar } from "./textos-de-cobrar";

/**
 * «Anular» con la red cortada, en Chromium real (DEC-VEN-164). Previene: que la pantalla diga que no se anuló cuando el pedido pudo haber llegado, que deje al cajero con el botón apagado para
 * siempre, o que el nuevo toque salga con otra clave (dos anulaciones, dos devoluciones).
 */
const AVISO =
  "Todavía no figura la anulación. Volvé a tocar “Anular”: si la anterior entró, no se anula dos veces.";

describe("anular el ticket sin respuesta", () => {
  it("agotados los reintentos avisa y deja volver a tocar «Anular», con la misma clave y el mismo pedido", async () => {
    let cortada = true;
    const pedidos: unknown[] = [];
    const anular = vi.fn((pedido: unknown): Promise<Respuesta<TicketAnulado>> => {
      pedidos.push(pedido);
      return cortada
        ? Promise.reject(new Error("red cortada"))
        : Promise.resolve({ ok: true, dato: { numero: 7 } as unknown as TicketAnulado });
    });
    const alAnulado = vi.fn();
    await render(
      <AnularElTicket
        venta={{ ticketId: "t1", ejemplarId: "e1", numero: 7 }}
        textos={textosDeCobrar()}
        anular={anular}
        alCancelar={() => undefined}
        alAnulado={alAnulado}
        nuevoId={() => "anulacion-1"}
        esperaEntreVerificacionesMs={10}
      />,
    );
    await page.getByRole("textbox").fill("error");
    const boton = () => page.getByRole("button", { name: "Anular", exact: true });
    tocar(boton());

    await expect.element(page.getByText(AVISO)).toBeVisible();
    await expect.element(boton()).toBeEnabled();
    expect(pedidos).toHaveLength(4);
    expect(alAnulado).not.toHaveBeenCalled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);

    cortada = false;
    tocar(boton());
    await vi.waitFor(() => {
      expect(alAnulado).toHaveBeenCalledTimes(1);
    });
    expect(pedidos).toHaveLength(5);
    expect(new Set(pedidos.map((p) => JSON.stringify(p))).size).toBe(1);
  });
});
