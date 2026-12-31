import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { HojaDeDevolverElIngreso } from "./HojaDeDevolverElIngreso.cliente";
import { PantallaDeSalidaDeDinero } from "./PantallaDeSalidaDeDinero";

import { pasarLaEsperaDelAviso, sostenerEnter } from "../../pruebas/tecla-sostenida";
// «Salida de dinero» relee las opciones tras un rechazo: sin el router de Next, que en el navegador de pruebas no carga.
const router = { refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

/**
 * La caja quedaría bajo cero (C10, textos aprobados): el primer envío avisa con el importe; «Corregir» descarta el aviso sin borrar lo escrito; «Registrar igual» reenvía confirmando; cambiar un dato
 * también lo descarta. Las acciones van simuladas: que no se escriba nada sin confirmar se prueba en la base (`caja-salida-de-dinero.test.ts`).
 */
const AVISO = {
  ok: false,
  error: {
    codigo: "CAJA_EFECTIVO_NEGATIVO_AVISA",
    clave: "caja.error.efectivo_negativo_avisa",
    presentacion: "AVISO",
    parametros: { saldo: "-150.50" },
  },
};
const HECHA = {
  ok: true,
  dato: { movimientoId: "mov-1", yaExistia: false, sinIdentificar: false },
};
const TITULO = /La caja va a quedar en -\$\s150,50 en efectivo/;

const responde = () =>
  vi.fn<(pedido: unknown) => Promise<never>>((pedido) =>
    Promise.resolve(
      ((pedido as { confirmaEfectivoNegativo?: boolean }).confirmaEfectivoNegativo === true
        ? HECHA
        : AVISO) as never,
    ),
  );
const boton = (name: string) => page.getByRole("button", { name, exact: true });
const confirmaciones = (accion: ReturnType<typeof responde>) =>
  accion.mock.calls.map(
    ([p]) => (p as { confirmaEfectivoNegativo?: boolean }).confirmaEfectivoNegativo ?? false,
  );

describe("salida de dinero que deja la caja en negativo", () => {
  const pantallaDeSalida = (registrar: ReturnType<typeof responde>) => (
    <PantallaDeSalidaDeDinero
      cajas={[{ cajaId: "caja-1", nombre: "Caja 1", medioDePagoId: "medio-ef" }]}
      categorias={["RETIRO_DEL_DUENO"]}
      categoriasConRubro={[]}
      rubros={[]}
      puedeAdministrarRubros={false}
      sucursales={[{ id: "suc-centro", nombre: "Centro" }]}
      sucursalDeLaCajaId="suc-centro"
      acciones={{ registrar, anular: vi.fn() }}
    />
  );
  async function completar() {
    await userEvent.selectOptions(page.getByLabelText("Categoría"), "RETIRO_DEL_DUENO");
    await userEvent.fill(page.getByLabelText("Importe"), "250,50");
    await userEvent.fill(page.getByLabelText("Motivo"), "Retiro");
  }

  async function cargar(registrar: ReturnType<typeof responde>) {
    await render(pantallaDeSalida(registrar));
    await completar();
    await userEvent.click(boton("Registrar salida"));
    await expect.element(page.getByText(TITULO)).toBeVisible();
    await expect.element(page.getByText("Revisá el importe antes de seguir")).toBeVisible();
  }

  it("«Corregir» saca el aviso y deja lo escrito; el envío siguiente vuelve a preguntar sin confirmar; es accesible", async () => {
    const registrar = responde();
    await cargar(registrar);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await pasarLaEsperaDelAviso();
    await userEvent.click(boton("Corregir"));
    await expect.element(page.getByText(TITULO)).not.toBeInTheDocument();
    await expect.element(page.getByLabelText("Motivo")).toHaveValue("Retiro");
    await userEvent.click(boton("Registrar salida"));
    await expect.element(boton("Registrar igual")).toBeVisible();
    expect(confirmaciones(registrar)).toEqual([false, false]);
  });

  it("un Enter sostenido sobre «Motivo» avisa y no registra: la confirmación es un acto aparte, después de leer", async () => {
    const registrar = responde();
    await render(pantallaDeSalida(registrar));
    await completar();
    (page.getByLabelText("Motivo").element() as HTMLElement).focus();
    await sostenerEnter();
    await expect.element(boton("Registrar igual")).toBeVisible();
    expect(confirmaciones(registrar)).toEqual([false]);
  });

  it("«Registrar igual» reenvía confirmando y la registra", async () => {
    const registrar = responde();
    await cargar(registrar);
    await pasarLaEsperaDelAviso();
    await userEvent.click(boton("Registrar igual"));
    await expect.element(page.getByText("Salida registrada")).toBeVisible();
    expect(confirmaciones(registrar)).toEqual([false, true]);
  });

  it("cambiar el importe descarta el aviso: no se confirma un número que no se vio", async () => {
    const registrar = responde();
    await cargar(registrar);
    await userEvent.fill(page.getByLabelText("Importe"), "900");
    await expect.element(page.getByText(TITULO)).not.toBeInTheDocument();
    await userEvent.click(boton("Registrar salida"));
    await expect.element(boton("Registrar igual")).toBeVisible();
    expect(confirmaciones(registrar)).toEqual([false, false]);
  });
});

describe("devolver un ingreso que deja la caja en negativo", () => {
  it("avisa, «Corregir» no cierra la hoja y «Registrar igual» confirma", async () => {
    const devolver = responde();
    const alDevolver = vi.fn();
    const alCancelar = vi.fn();
    await render(
      <HojaDeDevolverElIngreso
        cajaId="caja-1"
        ingresoId="ing-1"
        medios={[{ medioDePagoId: "medio-ef", tipo: "EFECTIVO", nombre: "Efectivo", cuentas: [] }]}
        devolver={devolver}
        alDevolver={alDevolver}
        alCancelar={alCancelar}
      />,
    );
    await userEvent.selectOptions(page.getByLabelText("Medio"), "medio-ef");
    await userEvent.fill(page.getByLabelText("Importe"), "250,50");
    await userEvent.fill(page.getByLabelText("Motivo"), "Se anuló");
    await userEvent.click(boton("Devolver"));
    await expect.element(page.getByText(TITULO)).toBeVisible();
    await pasarLaEsperaDelAviso();
    await userEvent.click(boton("Corregir"));
    expect(alCancelar).not.toHaveBeenCalled();
    await userEvent.click(boton("Devolver"));
    await pasarLaEsperaDelAviso();
    await userEvent.click(boton("Registrar igual"));
    await vi.waitFor(() => expect(alDevolver).toHaveBeenCalledTimes(1));
    expect(confirmaciones(devolver)).toEqual([false, false, true]);
  });

  it("un Enter sostenido sobre «Motivo» avisa y no confirma", async () => {
    const devolver = responde();
    await render(
      <HojaDeDevolverElIngreso
        cajaId="caja-1"
        ingresoId="ing-1"
        medios={[{ medioDePagoId: "medio-ef", tipo: "EFECTIVO", nombre: "Efectivo", cuentas: [] }]}
        devolver={devolver}
        alDevolver={vi.fn()}
        alCancelar={vi.fn()}
      />,
    );
    await userEvent.selectOptions(page.getByLabelText("Medio"), "medio-ef");
    await userEvent.fill(page.getByLabelText("Importe"), "250,50");
    await userEvent.fill(page.getByLabelText("Motivo"), "Se anuló");
    (page.getByLabelText("Motivo").element() as HTMLElement).focus();
    await sostenerEnter();
    await expect.element(boton("Registrar igual")).toBeVisible();
    expect(confirmaciones(devolver)).toEqual([false]);
  });
});
