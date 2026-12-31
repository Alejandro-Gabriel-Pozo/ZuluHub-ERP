import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { PantallaDeCorregirComprobante } from "./PantallaDeCorregirComprobante";
import type {
  DatosDeLaCarga,
  ResultadoDeLaCarga,
  ValoresInicialesDeLaCarga,
} from "./modelo-de-carga-de-comprobante";
import { textosDeCorregirComprobante } from "./textos-de-corregir-comprobante";
import { textosDeLaCargaDeComprobante } from "./textos-de-la-carga-de-comprobante";
import { textosDeCobros } from "./textos-de-cobros";

/**
 * La pantalla «Corregir» (CVC-3d-2b) en un navegador real: el formulario de la carga precargado con lo que dice la factura, el motivo con su ayuda, sin elegir la clase ni el cobro, «Guardar» apagado hasta escribir el
 * motivo, lo que viaja (el motivo y lo escrito, sin cobro), el doble toque en un solo envío y el rechazo del servidor que deja lo escrito. Sin violaciones de accesibilidad (axe).
 */
const textos = textosDeLaCargaDeComprobante();
const correccion = textosDeCorregirComprobante().correccion;
const CONCEPTO = "11111111-1111-4111-8111-111111111111";
const PUNTO = "22222222-2222-4222-8222-222222222222";
const DATOS: DatosDeLaCarga = {
  sucursal: { id: "44444444-4444-4444-8444-444444444444", nombre: "Centro" },
  fecha: "2026-12-10",
  puntos: [
    {
      id: PUNTO,
      numero: 7,
      letrasPermitidas: ["A", "B"],
      siguientes: [{ tipo: "FACTURA_A", numero: 435 }],
    },
  ],
  conceptos: [{ id: CONCEPTO, nombre: "Alojamiento", alicuotaPorDefecto: "21" }],
  medios: [{ id: "33333333-3333-4333-8333-333333333333", tipo: "EFECTIVO", nombre: "Efectivo" }],
};
const INICIAL: ValoresInicialesDeLaCarga = {
  puntoId: PUNTO,
  letra: "A",
  fecha: "2026-12-09",
  numero: "434",
  renglones: [{ clave: 0, conceptoId: CONCEPTO, alicuota: "21", importe: "1000.00" }],
  documento: "20123456786",
  nombre: "Distribuidora Sur",
  cae: "74123456789012",
  cliente: null,
  aCuenta: false,
};
const GENERICO = {
  codigo: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  clave: "ventas_cargadas.error.accion_no_permitida",
  presentacion: "AVISO",
} as never;
type Accion = (previo: ResultadoDeLaCarga, datos: FormData) => Promise<ResultadoDeLaCarga>;
const corregir = (accion: Accion) => (
  <PantallaDeCorregirComprobante
    datos={DATOS}
    textos={textos}
    textosDeLaCorreccion={correccion}
    inicial={INICIAL}
    accion={accion}
    rutaDeCargar="/ventas-cargadas"
    buscarClientes={() => Promise.resolve({ error: null, clientes: [] })}
    buscarTickets={() => Promise.resolve({ error: null, tickets: [] })}
    buscarCobros={() => Promise.resolve({ error: null, cobros: [], siguiente: null })}
    textosDeCobros={textosDeCobros()}
    cobros={{
      comprobanteId: "88888888-8888-4888-8888-888888888888",
      cobros: [],
      total: "1210.00",
    }}
  />
);
const SIN_RESULTADO: ResultadoDeLaCarga = { error: null, guardado: null };

describe("PantallaDeCorregirComprobante", () => {
  it("abre precargada, con el motivo y su ayuda, sin clase ni cobro, y «Guardar» apagado hasta escribir el motivo", async () => {
    await render(corregir(() => Promise.resolve(SIN_RESULTADO)));
    expect(page.getByLabelText("Número").element()).toHaveValue("434");
    expect(page.getByLabelText("Fecha").element()).toHaveValue("2026-12-09");
    expect(page.getByLabelText("Número de documento").element()).toHaveValue("20123456786");
    expect(page.getByLabelText("Importe", { exact: true }).element()).toHaveValue("1.000,00");
    expect(document.body.textContent).toContain(
      "Queda registrado quién, cuándo y por qué. El número anterior queda anulado y libre.",
    );
    expect(document.body.textContent).not.toContain("Precargado con el siguiente");
    expect(page.getByLabelText("Medio de pago").elements()).toHaveLength(0);
    expect(page.getByRole("radio").elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: "Guardar" }).element()).toBeDisabled();
    await userEvent.fill(page.getByLabelText("Motivo"), "Importe mal cargado");
    expect(page.getByRole("button", { name: "Guardar" }).element()).toBeEnabled();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("un motivo en blanco no habilita «Guardar»", async () => {
    await render(corregir(() => Promise.resolve(SIN_RESULTADO)));
    await userEvent.fill(page.getByLabelText("Motivo"), "   ");
    expect(page.getByRole("button", { name: "Guardar" }).element()).toBeDisabled();
  });

  it("manda el motivo y lo escrito (con el total calculado) y no manda cobro; el doble toque es un solo envío", async () => {
    let liberar: () => void = () => undefined;
    const accion = vi.fn<Accion>(async () => {
      await new Promise<void>((r) => {
        liberar = r;
      });
      return SIN_RESULTADO;
    });
    await render(corregir(accion));
    await userEvent.fill(page.getByLabelText("Motivo"), "Importe mal cargado");
    await userEvent.fill(page.getByLabelText("Importe", { exact: true }), "1200,00");
    const guardar = page.getByRole("button", { name: "Guardar" });
    tocar(guardar);
    await expect.element(guardar).toHaveAttribute("aria-busy", "true");
    tocar(guardar);
    tocar(guardar);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    liberar();
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(datos.get("motivo")).toBe("Importe mal cargado");
    expect(datos.get("numero")).toBe("434");
    expect(datos.get("importe-0")).toBe("1200.00");
    expect(datos.get("total")).toBe("1452.00");
    expect(datos.has("cobro")).toBe(false);
    expect(datos.has("clase")).toBe(false);
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("un rechazo (otra persona lo tocó) sale con su aviso y lo escrito queda", async () => {
    await render(corregir(() => Promise.resolve({ error: GENERICO, guardado: null })));
    await userEvent.fill(page.getByLabelText("Motivo"), "Importe mal cargado");
    tocar(page.getByRole("button", { name: "Guardar" }));
    await vi.waitFor(() => expect(page.getByRole("alert").elements().length).toBeGreaterThan(0));
    expect(page.getByLabelText("Motivo").element()).toHaveValue("Importe mal cargado");
    expect(page.getByLabelText("Número").element()).toHaveValue("434");
  });
});
