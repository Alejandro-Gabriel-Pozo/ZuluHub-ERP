import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../../pruebas/ayudas";
import { BotonDeReenviarPedido } from "./BotonDeReenviarPedido.cliente";
import { PantallaDeDetalleDePedido, type PedidoDeLaFicha } from "./PantallaDeDetalleDePedido";
import { textosDePedidos, type CausaDeNoEnviado } from "./textos-de-pedidos";

/** El detalle de un pedido de pago dice por qué no salió cada correo (DEC-COM-237); sin motivo guardado no agrega nada. */
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const textos = textosDePedidos();
const pedido = (envios: PedidoDeLaFicha["envios"]): PedidoDeLaFicha => ({
  proveedor: "Distribuidora Central",
  total: "100.00",
  nota: null,
  motivoDeAnulacion: null,
  facturas: [],
  correo: "FALLO",
  paraResolver: false,
  anulado: false,
  cerrado: false,
  envios,
});
const intento = (causa: CausaDeNoEnviado | null, enviado = false) => ({
  intento: 1,
  enviado,
  registradoEn: "2026-12-23T15:00:00.000Z",
  causa,
});
const detalle = (envios: PedidoDeLaFicha["envios"]) => (
  <PantallaDeDetalleDePedido pedido={pedido(envios)} textos={textos} acciones={null} />
);

const CASOS: readonly (readonly [CausaDeNoEnviado, string])[] = [
  ["PEDIDO_ANULADO", "El pedido se anuló antes de enviarlo"],
  ["PROVEEDOR_DE_CORREO", "El servicio de correo no lo pudo enviar"],
  ["SE_REINTENTA", "Falló el envío; se vuelve a intentar"],
  ["ARCHIVOS", "No se pudieron leer los archivos adjuntos"],
  ["FACTURA_ANULADA", "Se anuló una factura del pedido"],
  ["DEUDA_CAMBIADA", "Hubo un pago o cambió la deuda de una factura"],
];

describe("el porqué de un correo que no salió", () => {
  it.each(CASOS)("con la causa %s dice «%s»", async (causa, frase) => {
    await render(detalle([intento(causa)]));
    await expect.element(page.getByText(/^No se pudo enviar · /)).toBeVisible();
    await expect.element(page.getByText(frase, { exact: true })).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("sin motivo guardado (datos viejos) o en un correo que salió no se agrega nada", async () => {
    await render(detalle([intento(null), { ...intento("ARCHIVOS", true), intento: 2 }]));
    await expect.element(page.getByText(/^No se pudo enviar · /)).toBeVisible();
    for (const [, frase] of CASOS) expect(page.getByText(frase).query()).toBeNull();
  });
});

describe("cuánto se pagó del pedido", () => {
  const factura = {
    comprobanteId: "f1",
    tipo: "FACTURA_A",
    puntoDeVenta: 1,
    numero: 7,
    importe: "100.00",
  };
  const conPago = (pago: { pagado: string; pendiente: string } | null) => (
    <PantallaDeDetalleDePedido
      pedido={{
        ...pedido([]),
        facturas: [{ ...factura, pago }],
        pagadas: pago === null ? null : { n: 0, total: 1 },
      }}
      textos={textos}
      acciones={null}
    />
  );

  it("por factura dice lo pagado y lo pendiente, y arriba cuántas están pagadas", async () => {
    await render(conPago({ pagado: "40.00", pendiente: "60.00" }));
    await expect.element(page.getByText("0 de 1 pagadas")).toBeVisible();
    await expect.element(page.getByText(/^Pagado .*40,00 · Pendiente .*60,00$/)).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("cuando no se puede decir, no muestra nada", async () => {
    await render(conPago(null));
    expect(page.getByText(/Pagado|pagadas/).query()).toBeNull();
  });
});

describe("«Reenviar» deja ver que quedó en cola", () => {
  it("al aceptarse, en lugar del botón se lee «Sin enviar»; repetir no hace falta", async () => {
    let pedidos = 0;
    await render(
      <BotonDeReenviarPedido
        accion={() => {
          pedidos += 1;
          return Promise.resolve({ error: null, hecho: true });
        }}
        texto="Reenviar"
        trasEnviar="Sin enviar"
      />,
    );
    await page.getByRole("button", { name: "Reenviar" }).click();
    await expect.element(page.getByRole("status")).toHaveTextContent("Sin enviar");
    await expect.element(page.getByRole("button")).not.toBeInTheDocument();
    expect(pedidos).toBe(1);
  });
});
