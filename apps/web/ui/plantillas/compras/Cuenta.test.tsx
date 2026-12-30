import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  restaurarConexion,
  simularConexion,
  tocar,
  violacionesDeAccesibilidad,
} from "../../pruebas/ayudas";
import { HojaDeAnularEnLaCuenta } from "./cuenta/HojaDeAnularEnLaCuenta.cliente";
import { pasarLaEsperaDelAviso } from "../../pruebas/tecla-sostenida";
import { PanelDeCuenta, type PropsDePanelDeCuenta } from "./cuenta/PanelDeCuenta.cliente";
import { SeccionDeCuenta } from "./cuenta/SeccionDeCuenta";
import { CUENTA_INICIAL, type ResultadoDeCuenta } from "./cuenta/resultado-de-cuenta";
import { textosDeCuenta } from "./cuenta/textos-de-cuenta";

/**
 * La cuenta del proveedor (Compras CP-2c-1) en un navegador real: «Pagar a cuenta» y «Registrar anticipo» no guardan sin lo necesario, un doble toque es UN solo envío, el repetido se ve como éxito, el reparto del anticipo
 * se precarga en partes iguales (el sobrante a la primera) y no guarda si no suma 100, «Quitar» una retención no llama al servidor, «Anular» pide el motivo, y el operador no ve nada. Sin violaciones de accesibilidad (axe).
 */
const refrescar = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: refrescar }) }));

const GENERICO = {
  codigo: "COMPRAS_ACCION_NO_PERMITIDA",
  clave: "compras.error.sin_permiso",
  presentacion: "AVISO",
} as never;
type Accion = (previo: ResultadoDeCuenta, datos: FormData) => Promise<ResultadoDeCuenta>;
const textos = textosDeCuenta();
const CAJAS = [{ cajaId: "c1c1c1c1-1111-4222-8333-444444444444", nombre: "Caja 1" }];
const FACTURAS = [
  {
    comprobanteId: "f1f1f1f1-1111-4222-8333-444444444444",
    nombre: "Factura A 0001-00000123",
    vence: "10/12/2026",
    pendiente: "500.00",
    conDiferencias: false,
  },
  {
    comprobanteId: "f2f2f2f2-1111-4222-8333-444444444444",
    nombre: "Factura A 0001-00000124",
    vence: null,
    pendiente: "700.50",
    conDiferencias: false,
  },
];
const SUCURSALES = [
  { id: "a1a1a1a1-1111-4222-8333-444444444444", nombre: "Centro" },
  { id: "a2a2a2a2-1111-4222-8333-444444444444", nombre: "Norte" },
  { id: "a3a3a3a3-1111-4222-8333-444444444444", nombre: "Sur" },
];

const panel = (
  accion: Accion,
  tipo: "PAGO" | "ANTICIPO",
  cambios: Partial<PropsDePanelDeCuenta> = {},
) => (
  <PanelDeCuenta
    tipo={tipo}
    accion={accion}
    hoy="2026-12-04"
    cajas={CAJAS}
    admiteEfectivo
    facturas={FACTURAS}
    pedidos={[]}
    sucursales={SUCURSALES}
    textos={textos}
    {...cambios}
  />
);
const abrir = async (nombre: string) => {
  await userEvent.click(page.getByRole("button", { name: nombre }));
  return page.getByRole("dialog");
};
const guardar = (dialogo: ReturnType<typeof page.getByRole>) =>
  dialogo.getByRole("button", { name: "Guardar" });

describe("PanelDeCuenta · Pagar a cuenta", () => {
  it("con el aviso de otro pago no vuelve a leer la ficha y el mismo «Guardar» registra igual; viaja lo que se vio de cada factura", async () => {
    refrescar.mockClear();
    const aviso = {
      codigo: "COMPRAS_OTRO_PAGO_REGISTRADO",
      clave: "compras.pagos.otro_pago_mientras_mirabas",
      presentacion: "AVISO",
      parametros: { importe: "1200.00" },
    } as never;
    const accion = vi
      .fn<Accion>(() => Promise.resolve(CUENTA_INICIAL))
      .mockImplementationOnce(() => Promise.resolve({ estado: "ERROR", error: aviso }));
    await render(panel(accion, "PAGO"));
    const dialogo = await abrir("Pagar a cuenta");
    await userEvent.selectOptions(dialogo.getByLabelText("Medio 1"), "TRANSFERENCIA");
    await userEvent.fill(dialogo.getByLabelText("Importe transferido 1"), "400");
    tocar(guardar(dialogo));
    await expect.element(dialogo.getByText(/mirabas la pantalla: \$\s1\.200,00\./)).toBeVisible();
    // Con el aviso puesto no se muestra cuánto «se cancela de la deuda»: puede que ya no se deba nada.
    expect(dialogo.getByText(/Se cancela de la deuda/).elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await expect.element(guardar(dialogo)).toBeEnabled();
    tocar(guardar(dialogo));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(2));
    const [primero, segundo] = accion.mock.calls.map((llamada) => llamada[1]);
    const visto = `visto:${FACTURAS[0]?.comprobanteId ?? ""}`;
    expect(primero?.get(visto)).toBe("500.00|");
    expect(segundo?.get(visto)).toBe("500.00|");
    expect(primero?.get("avisado")).toBeNull();
    expect(segundo?.get("avisado")).toBe("1200.00");
    expect(refrescar).not.toHaveBeenCalled();
  });

  it("los dos avisos juntos (otro pago y caja en negativo) no se pisan: se termina registrando; cambiando lo escrito se vuelve a preguntar (DEC-CAJ-169)", async () => {
    const error = (codigo: string, clave: string, parametros: Record<string, string>) =>
      ({ estado: "ERROR", error: { codigo, clave, presentacion: "AVISO", parametros } }) as never;
    const otroPago = error(
      "COMPRAS_OTRO_PAGO_REGISTRADO",
      "compras.pagos.otro_pago_mientras_mirabas",
      {
        importe: "100.00",
      },
    );
    const caja = error("CAJA_EFECTIVO_NEGATIVO_AVISA", "caja.error.efectivo_negativo_avisa", {
      saldo: "-100.00",
    });
    // Como el servidor: primero mira el otro pago y después la caja.
    const accion = vi.fn<Accion>((_previo, datos) =>
      Promise.resolve(
        datos.get("avisado") !== "100.00"
          ? otroPago
          : datos.get("confirmaEfectivoNegativo") !== "si"
            ? caja
            : CUENTA_INICIAL,
      ),
    );
    await render(panel(accion, "PAGO"));
    const dialogo = await abrir("Pagar a cuenta");
    await userEvent.selectOptions(dialogo.getByLabelText("Medio 1"), "TRANSFERENCIA");
    await userEvent.fill(dialogo.getByLabelText("Importe transferido 1"), "100");
    tocar(guardar(dialogo));
    await expect.element(dialogo.getByText(/mirabas la pantalla/)).toBeVisible();
    tocar(guardar(dialogo));
    const igual = dialogo.getByRole("button", { name: "Registrar igual" });
    await expect.element(igual).toBeVisible();
    await pasarLaEsperaDelAviso();
    tocar(igual);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(3));
    const ultimo = accion.mock.calls[2]?.[1];
    expect(ultimo?.get("avisado")).toBe("100.00");
    expect(ultimo?.get("confirmaEfectivoNegativo")).toBe("si");
    // Cambiado el importe, lo visto ya no vale: ninguna de las dos confirmaciones viaja.
    await userEvent.fill(dialogo.getByLabelText("Importe transferido 1"), "150");
    tocar(guardar(dialogo));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(4));
    expect(accion.mock.calls[3]?.[1].get("avisado")).toBeNull();
    expect(accion.mock.calls[3]?.[1].get("confirmaEfectivoNegativo")).toBeNull();
  });

  it("«Guardar» queda apagado sin medio e importe; con transferencia viajan la fecha, el modo, el medio y el importe; sin violaciones de accesibilidad", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL));
    await render(panel(accion, "PAGO"));
    const dialogo = await abrir("Pagar a cuenta");
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await expect.element(guardar(dialogo)).toBeDisabled();
    await expect.element(dialogo.getByLabelText("Fecha")).toHaveValue("2026-12-04");
    await userEvent.selectOptions(dialogo.getByLabelText("Medio 1"), "TRANSFERENCIA");
    await expect.element(guardar(dialogo)).toBeDisabled();
    await userEvent.fill(dialogo.getByLabelText("Importe transferido 1"), "1000");
    await expect.element(guardar(dialogo)).toBeEnabled();
    tocar(guardar(dialogo));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(datos.get("fecha")).toBe("2026-12-04");
    expect(datos.get("modo")).toBe("ANTIGUA");
    expect(datos.getAll("medio")).toEqual(["TRANSFERENCIA"]);
    expect(datos.getAll("importe")).toEqual(["1000.00"]);
    expect(
      [...datos.keys()].filter((k) => k.startsWith("factura:") || k.startsWith("ret_")),
    ).toEqual([]);
  });

  it("la vista previa suma exacto: «Se cancela de la deuda» y «Saldo a favor» (lo transferido más las retenciones)", async () => {
    await render(
      panel(
        vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL)),
        "PAGO",
      ),
    );
    const dialogo = await abrir("Pagar a cuenta");
    await userEvent.selectOptions(dialogo.getByLabelText("Medio 1"), "QR");
    await userEvent.fill(dialogo.getByLabelText("Importe transferido 1"), "1000");
    await expect.element(dialogo.getByText("Se cancela de la deuda: $ 1.000,00")).toBeVisible();
    await userEvent.click(dialogo.getByRole("button", { name: "Agregar retención" }));
    await userEvent.selectOptions(dialogo.getByLabelText("Tipo de retención 1"), "GANANCIAS");
    await userEvent.fill(dialogo.getByLabelText("Importe 1"), "300");
    // Deuda abierta: 500,00 + 700,50 = 1.200,50 → se cancela eso y sobran 99,50.
    await expect.element(dialogo.getByText("Se cancela de la deuda: $ 1.200,50")).toBeVisible();
    await expect.element(dialogo.getByText("Saldo a favor: $ 99,50")).toBeVisible();
  });

  it("«Elegir facturas» ofrece las facturas abiertas y manda solo las elegidas con su importe", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL));
    await render(panel(accion, "PAGO"));
    const dialogo = await abrir("Pagar a cuenta");
    await userEvent.click(dialogo.getByLabelText("Elegir facturas"));
    await userEvent.selectOptions(dialogo.getByLabelText("Medio 1"), "TRANSFERENCIA");
    await userEvent.fill(dialogo.getByLabelText("Importe transferido 1"), "400");
    await expect.element(guardar(dialogo)).toBeDisabled();
    await userEvent.click(dialogo.getByLabelText(/Factura A 0001-00000123/));
    await expect.element(guardar(dialogo)).toBeEnabled();
    await userEvent.fill(dialogo.getByLabelText("Importe · Factura A 0001-00000123"), "400");
    tocar(guardar(dialogo));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(datos.get("modo")).toBe("ELEGIR");
    expect(datos.get(`factura:${FACTURAS[0]?.comprobanteId ?? ""}`)).toBe("400.00");
    expect([...datos.keys()].filter((k) => k.startsWith("factura:"))).toHaveLength(1);
  });

  it("con efectivo pide la caja y el motivo, y los manda", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL));
    await render(panel(accion, "PAGO"));
    const dialogo = await abrir("Pagar a cuenta");
    await userEvent.selectOptions(dialogo.getByLabelText("Medio 1"), "EFECTIVO");
    await userEvent.fill(dialogo.getByLabelText("Importe transferido 1"), "50");
    await expect.element(guardar(dialogo)).toBeDisabled();
    await userEvent.selectOptions(dialogo.getByLabelText("Caja"), CAJAS[0]?.cajaId ?? "");
    await userEvent.fill(dialogo.getByLabelText("Motivo"), "Pago a cuenta");
    await expect.element(guardar(dialogo)).toBeEnabled();
    tocar(guardar(dialogo));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(datos.get("cajaId")).toBe(CAJAS[0]?.cajaId);
    expect(datos.get("motivoDeCaja")).toBe("Pago a cuenta");
  });

  it("una retención: viaja con sus campos; «Faltan datos del certificado» avisa y NO bloquea; «Quitar» no llama al servidor", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL));
    await render(panel(accion, "PAGO"));
    const dialogo = await abrir("Pagar a cuenta");
    await userEvent.selectOptions(dialogo.getByLabelText("Medio 1"), "TRANSFERENCIA");
    await userEvent.fill(dialogo.getByLabelText("Importe transferido 1"), "1000");
    await userEvent.click(dialogo.getByRole("button", { name: "Agregar retención" }));
    await expect.element(guardar(dialogo)).toBeDisabled();
    await userEvent.selectOptions(dialogo.getByLabelText("Tipo de retención 1"), "SUSS");
    await userEvent.fill(dialogo.getByLabelText("Importe 1"), "100");
    await expect.element(dialogo.getByText("Faltan datos del certificado")).toBeVisible();
    await expect.element(guardar(dialogo)).toBeEnabled();
    await userEvent.fill(dialogo.getByLabelText("Número de certificado"), "A-1");
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    tocar(guardar(dialogo));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(datos.get("ret_1_tipo")).toBe("SUSS");
    expect(datos.get("ret_1_importe")).toBe("100.00");
    expect(datos.get("ret_1_numero")).toBe("A-1");
  });

  it("«Quitar» una retención no escribe nada y la saca del envío", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL));
    await render(panel(accion, "PAGO"));
    const dialogo = await abrir("Pagar a cuenta");
    await userEvent.selectOptions(dialogo.getByLabelText("Medio 1"), "TRANSFERENCIA");
    await userEvent.fill(dialogo.getByLabelText("Importe transferido 1"), "1000");
    await userEvent.click(dialogo.getByRole("button", { name: "Agregar retención" }));
    await userEvent.selectOptions(dialogo.getByLabelText("Tipo de retención 1"), "IVA");
    await userEvent.fill(dialogo.getByLabelText("Importe 1"), "50");
    await userEvent.click(dialogo.getByRole("button", { name: "Quitar" }));
    expect(accion).not.toHaveBeenCalled();
    expect(dialogo.getByLabelText("Tipo de retención 1").elements()).toHaveLength(0);
    tocar(guardar(dialogo));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect(
      [...(accion.mock.calls[0]?.[1] as FormData).keys()].filter((k) => k.startsWith("ret_")),
    ).toEqual([]);
  });

  it("doble toque en «Guardar» = una sola llamada, con el botón ocupado; el error queda debajo con el genérico", async () => {
    let liberar: () => void = () => undefined;
    const accion = vi.fn<Accion>(async () => {
      await new Promise<void>((r) => {
        liberar = r;
      });
      return { estado: "ERROR", error: GENERICO };
    });
    await render(panel(accion, "PAGO"));
    const dialogo = await abrir("Pagar a cuenta");
    await userEvent.selectOptions(dialogo.getByLabelText("Medio 1"), "TRANSFERENCIA");
    await userEvent.fill(dialogo.getByLabelText("Importe transferido 1"), "1000");
    const enviar = guardar(dialogo);
    tocar(enviar);
    await expect.element(enviar).toHaveAttribute("aria-busy", "true");
    tocar(enviar);
    tocar(enviar);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    liberar();
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("si el servidor dice que ya estaba (repetido), la pantalla lo toma como éxito: navega a la ficha, sin error", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve({ estado: "HECHO", ruta: "#ya-estaba" }));
    await render(panel(accion, "PAGO"));
    const dialogo = await abrir("Pagar a cuenta");
    await userEvent.selectOptions(dialogo.getByLabelText("Medio 1"), "QR");
    await userEvent.fill(dialogo.getByLabelText("Importe transferido 1"), "10");
    tocar(guardar(dialogo));
    await vi.waitFor(() => expect(window.location.hash).toBe("#ya-estaba"));
    expect(page.getByText("Esta acción no está permitida").elements()).toHaveLength(0);
    expect(accion).toHaveBeenCalledTimes(1);
  });
});

afterEach(() => {
  restaurarConexion();
  window.location.hash = "";
});

/** Un servidor idempotente por clave, como el de verdad: la misma clave aplica el pago UNA vez. Puede «procesar y que la respuesta no llegue» (la red se corta o se pierde). */
function servidorDePagos(fallas: number, procesaAntesDeFallar: boolean) {
  const clave = "clave-del-intento";
  const pedidos: FormData[] = [];
  const pagosAplicados = new Set<string>();
  let pendientesDeFalla = fallas;
  const accion = vi.fn<Accion>(async (_previo, datos) => {
    pedidos.push(datos);
    await new Promise((r) => setTimeout(r, 30));
    if (pendientesDeFalla > 0) {
      pendientesDeFalla--;
      if (procesaAntesDeFallar) pagosAplicados.add(clave);
      throw new TypeError("Failed to fetch");
    }
    pagosAplicados.add(clave);
    return { estado: "HECHO", ruta: "#pago-hecho" };
  });
  return { accion, pedidos, pagosAplicados };
}

const cargarUnPago = async (dialogo: ReturnType<typeof page.getByRole>) => {
  await userEvent.selectOptions(dialogo.getByLabelText("Medio 1"), "TRANSFERENCIA");
  await userEvent.fill(dialogo.getByLabelText("Importe transferido 1"), "1210");
};
// Antes de tocarlo se espera `toBeEnabled`, no `toBeVisible`: aparece un instante apagado (el envío que falló sigue en curso) y ese toque se pierde.
const reintentar = (dialogo: ReturnType<typeof page.getByRole>) =>
  dialogo.getByRole("button", { name: "Reintentar" });
const datosDe = (f: FormData) => JSON.stringify([...f.entries()]);

describe("PanelDeCuenta · aviso de diferencias sin resolver", () => {
  const accion: Accion = () => Promise.resolve(CUENTA_INICIAL);
  const facturas = FACTURAS.map((f, i) => ({ ...f, conDiferencias: i === 1 }));

  it("«La más antigua primero» avisa si alguna abierta las tiene; eligiendo, solo si está tildada", async () => {
    await render(panel(accion, "PAGO", { facturas }));
    const dialogo = await abrir(textos.pagarACuenta);
    const aviso = page.getByText(textos.facturaConDiferencias);
    await expect.element(aviso).toBeVisible();
    await userEvent.click(dialogo.getByLabelText(textos.elegirFacturas));
    await expect.element(aviso).not.toBeInTheDocument();
    await userEvent.click(dialogo.getByLabelText(/Factura A 0001-00000124/));
    await expect.element(aviso).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin diferencias no avisa, y el anticipo nunca avisa", async () => {
    await render(panel(accion, "PAGO"));
    await abrir(textos.pagarACuenta);
    await expect.element(page.getByText(textos.facturaConDiferencias)).not.toBeInTheDocument();
  });

  it("el anticipo no avisa aunque haya facturas con diferencias", async () => {
    await render(panel(accion, "ANTICIPO", { facturas }));
    await abrir(textos.registrarAnticipo);
    await expect.element(page.getByText(textos.facturaConDiferencias)).not.toBeInTheDocument();
  });
});

describe("PanelDeCuenta · red cortada o respuesta perdida", () => {
  it("el pago no salió: no se tira la pantalla, lo cargado queda, dice «Verificando…» y «Reintentar» manda el MISMO formulario y lo registra", async () => {
    const { accion, pedidos, pagosAplicados } = servidorDePagos(1, false);
    await render(panel(accion, "PAGO"));
    const dialogo = await abrir("Pagar a cuenta");
    await cargarUnPago(dialogo);
    tocar(guardar(dialogo));
    await expect.element(reintentar(dialogo)).toBeEnabled();
    await expect.element(dialogo.getByText("Verificando si se registró…")).toBeVisible();
    // Lo cargado sigue ahí y no se puede guardar otra vez con otro pedido.
    expect(
      (dialogo.getByLabelText("Importe transferido 1").element() as HTMLInputElement).value,
    ).toContain("1.210");
    await expect.element(guardar(dialogo)).toBeDisabled();
    expect(pagosAplicados.size).toBe(0);
    tocar(reintentar(dialogo));
    await vi.waitFor(() => expect(window.location.hash).toBe("#pago-hecho"));
    expect(accion).toHaveBeenCalledTimes(2);
    expect(datosDe(pedidos[1] as FormData)).toBe(datosDe(pedidos[0] as FormData));
    expect(pagosAplicados.size).toBe(1);
  });

  it("la respuesta se perdió pero el pago SÍ se registró: el reintento con el mismo pedido y la misma clave devuelve el mismo pago (uno solo)", async () => {
    const { accion, pagosAplicados } = servidorDePagos(1, true);
    await render(panel(accion, "ANTICIPO"));
    const dialogo = await abrir("Registrar anticipo");
    await cargarUnPago(dialogo);
    tocar(guardar(dialogo));
    await expect.element(reintentar(dialogo)).toBeEnabled();
    expect(pagosAplicados.size).toBe(1);
    tocar(reintentar(dialogo));
    await vi.waitFor(() => expect(window.location.hash).toBe("#pago-hecho"));
    expect(pagosAplicados.size).toBe(1);
    expect(accion).toHaveBeenCalledTimes(2);
  });

  it("dos «Reintentar» a la vez son UN solo envío", async () => {
    const { accion } = servidorDePagos(1, false);
    await render(panel(accion, "PAGO"));
    const dialogo = await abrir("Pagar a cuenta");
    await cargarUnPago(dialogo);
    tocar(guardar(dialogo));
    await expect.element(reintentar(dialogo)).toBeEnabled();
    const boton = reintentar(dialogo);
    tocar(boton);
    tocar(boton);
    tocar(boton);
    await vi.waitFor(() => expect(window.location.hash).toBe("#pago-hecho"));
    expect(accion).toHaveBeenCalledTimes(2);
  });

  it("sin tocar nada reintenta solo con conexión, con el mismo pedido, y lo registra una vez", async () => {
    const { accion, pedidos, pagosAplicados } = servidorDePagos(1, true);
    await render(panel(accion, "PAGO"));
    const dialogo = await abrir("Pagar a cuenta");
    await cargarUnPago(dialogo);
    tocar(guardar(dialogo));
    await vi.waitFor(() => expect(window.location.hash).toBe("#pago-hecho"), { timeout: 5000 });
    expect(accion).toHaveBeenCalledTimes(2);
    expect(datosDe(pedidos[1] as FormData)).toBe(datosDe(pedidos[0] as FormData));
    expect(pagosAplicados.size).toBe(1);
  });

  it("sin conexión «Guardar» queda apagado con su motivo y no se manda nada", async () => {
    const { accion } = servidorDePagos(0, false);
    await render(panel(accion, "PAGO"));
    const dialogo = await abrir("Pagar a cuenta");
    await cargarUnPago(dialogo);
    simularConexion(false);
    await expect.element(guardar(dialogo)).toBeDisabled();
    await expect.element(dialogo.getByText("No se puede enviar sin conexión.")).toBeVisible();
    expect(accion).not.toHaveBeenCalled();
    simularConexion(true);
    await expect.element(guardar(dialogo)).toBeEnabled();
  });

  it("un rechazo de negocio tras el reintento se ve con el genérico aprobado (no hecho) y deja de estar incierto", async () => {
    let n = 0;
    const accion = vi.fn<Accion>(() => {
      n++;
      return n === 1
        ? Promise.reject(new TypeError("Failed to fetch"))
        : Promise.resolve({ estado: "ERROR", error: GENERICO });
    });
    await render(panel(accion, "PAGO"));
    const dialogo = await abrir("Pagar a cuenta");
    await cargarUnPago(dialogo);
    tocar(guardar(dialogo));
    await expect.element(reintentar(dialogo)).toBeEnabled();
    tocar(reintentar(dialogo));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(reintentar(dialogo).elements()).toHaveLength(0);
    await expect.element(guardar(dialogo)).toBeEnabled();
  });
});

describe("PanelDeCuenta · Registrar anticipo", () => {
  it("el reparto se precarga en partes iguales con el sobrante a la primera: 33,34 / 33,33 / 33,33", async () => {
    await render(
      panel(
        vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL)),
        "ANTICIPO",
      ),
    );
    const dialogo = await abrir("Registrar anticipo");
    await expect.element(dialogo.getByLabelText("Porcentaje 1")).toHaveValue("33,34");
    await expect.element(dialogo.getByLabelText("Porcentaje 2")).toHaveValue("33,33");
    await expect.element(dialogo.getByLabelText("Porcentaje 3")).toHaveValue("33,33");
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("si los porcentajes no suman 100 avisa y «Guardar» queda apagado; al corregir, se habilita y viaja el reparto", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL));
    await render(panel(accion, "ANTICIPO"));
    const dialogo = await abrir("Registrar anticipo");
    await userEvent.selectOptions(dialogo.getByLabelText("Medio 1"), "TRANSFERENCIA");
    await userEvent.fill(dialogo.getByLabelText("Importe transferido 1"), "900");
    await expect.element(guardar(dialogo)).toBeEnabled();
    await userEvent.fill(dialogo.getByLabelText("Porcentaje 3"), "30");
    await expect.element(dialogo.getByText(textos.sumaDePorcentajes)).toBeVisible();
    await expect.element(guardar(dialogo)).toBeDisabled();
    await userEvent.fill(dialogo.getByLabelText("Porcentaje 3"), "33,33");
    await expect.element(guardar(dialogo)).toBeEnabled();
    tocar(guardar(dialogo));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(datos.getAll("sucursalId")).toEqual(SUCURSALES.map((s) => s.id));
    expect(datos.getAll("porcentaje")).toEqual(["33.34", "33.33", "33.33"]);
    expect(datos.get("modo")).toBeNull();
  });

  it("sin sucursales elegidas el reparto es una fila «Sin sucursal» al 100", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL));
    await render(panel(accion, "ANTICIPO", { sucursales: [] }));
    const dialogo = await abrir("Registrar anticipo");
    await expect.element(dialogo.getByLabelText("Sucursal 1")).toHaveValue("");
    await expect.element(dialogo.getByLabelText("Porcentaje 1")).toHaveValue("100");
    await userEvent.selectOptions(dialogo.getByLabelText("Medio 1"), "QR");
    await userEvent.fill(dialogo.getByLabelText("Importe transferido 1"), "10");
    tocar(guardar(dialogo));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(datos.getAll("sucursalId")).toEqual([""]);
    expect(datos.getAll("porcentaje")).toEqual(["100"]);
  });

  it("doble toque en «Guardar» = una sola llamada", async () => {
    let liberar: () => void = () => undefined;
    const accion = vi.fn<Accion>(async () => {
      await new Promise<void>((r) => {
        liberar = r;
      });
      return { estado: "ERROR", error: GENERICO };
    });
    await render(panel(accion, "ANTICIPO", { sucursales: [] }));
    const dialogo = await abrir("Registrar anticipo");
    await userEvent.selectOptions(dialogo.getByLabelText("Medio 1"), "QR");
    await userEvent.fill(dialogo.getByLabelText("Importe transferido 1"), "10");
    const enviar = guardar(dialogo);
    tocar(enviar);
    await expect.element(enviar).toHaveAttribute("aria-busy", "true");
    tocar(enviar);
    tocar(enviar);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    liberar();
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(accion).toHaveBeenCalledTimes(1);
  });
});

describe("HojaDeAnularEnLaCuenta", () => {
  const t = { ...textos, avisoRetencionDeclarada: textos.avisoRetencionDeclarada };

  it("pide el motivo, «Anular» queda apagado sin él y un doble toque es UNA sola llamada", async () => {
    let liberar: () => void = () => undefined;
    const accion = vi.fn<Accion>(async () => {
      await new Promise<void>((r) => {
        liberar = r;
      });
      return { estado: "ERROR", error: GENERICO };
    });
    await render(<HojaDeAnularEnLaCuenta accion={accion} conAviso={false} textos={t} />);
    await userEvent.click(page.getByRole("button", { name: "Anular" }));
    const dialogo = page.getByRole("dialog");
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    const confirmar = dialogo.getByRole("button", { name: "Anular" });
    await expect.element(confirmar).toBeDisabled();
    expect(dialogo.getByText(textos.avisoRetencionDeclarada).elements()).toHaveLength(0);
    await userEvent.fill(dialogo.getByLabelText("Motivo"), "Se cargó dos veces");
    tocar(confirmar);
    await expect.element(confirmar).toHaveAttribute("aria-busy", "true");
    tocar(confirmar);
    tocar(confirmar);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect((accion.mock.calls[0]?.[1] as FormData).get("motivo")).toBe("Se cargó dos veces");
    liberar();
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("con retenciones declaradas avisa que hay que avisar a ARCA", async () => {
    await render(
      <HojaDeAnularEnLaCuenta
        accion={vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL))}
        conAviso
        textos={t}
      />,
    );
    await userEvent.click(page.getByRole("button", { name: "Anular" }));
    await expect
      .element(page.getByRole("dialog").getByText(textos.avisoRetencionDeclarada))
      .toBeVisible();
  });
});

describe("SeccionDeCuenta", () => {
  const acciones = {
    pagar: vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL)),
    anticipar: vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL)),
    anularPago: () => vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL)),
    anularRetencion: () => vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL)),
    aplicarDesdeElAnticipo: () => vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL)),
  };
  const pagos = [
    {
      pagoId: "p1",
      tipo: "PAGO" as const,
      fechaDePago: "2026-12-01",
      importe: "1300.00",
      medios: [{ medio: "TRANSFERENCIA", importe: "1000.00" }],
      estado: "VIGENTE" as const,
      motivoDeAnulacion: null,
      retenciones: [
        {
          retencionId: "r1",
          tipo: "GANANCIAS",
          descripcion: null,
          importe: "300.00",
          estado: "VIGENTE" as const,
        },
      ],
    },
    {
      pagoId: "p2",
      tipo: "ANTICIPO" as const,
      fechaDePago: "2026-11-20",
      importe: "500.00",
      medios: [{ medio: "QR", importe: "500.00" }],
      estado: "ANULADO" as const,
      motivoDeAnulacion: "Error",
      retenciones: [],
    },
  ];
  const seccion = (
    permisos: { pagar: boolean; anularPago: boolean },
    recuperar: ReactNode = null,
  ) => (
    <SeccionDeCuenta
      permisos={permisos}
      pagos={pagos}
      anticipos={[]}
      facturas={FACTURAS}
      pedidos={[]}
      sucursales={SUCURSALES}
      cajas={CAJAS}
      admiteEfectivo
      hoy="2026-12-04"
      acciones={acciones}
      textos={textos}
      recuperar={recuperar}
    />
  );

  it("«Recuperar saldo a favor» va en «Pagos», junto a los otros botones de pago, y solo con permiso de pagar", async () => {
    const boton = <button type="button">Recuperar saldo a favor</button>;
    const { unmount } = await render(seccion({ pagar: true, anularPago: true }, boton));
    await expect.element(page.getByRole("button", { name: "Pagar a cuenta" })).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Recuperar saldo a favor" }))
      .toBeVisible();
    await unmount();
    await render(seccion({ pagar: false, anularPago: true }, boton));
    expect(page.getByRole("button", { name: "Recuperar saldo a favor" }).elements()).toHaveLength(
      0,
    );
  });

  it("el gerente ve los dos botones, los pagos y «Anular» solo en lo vigente (el pago y su retención)", async () => {
    await render(seccion({ pagar: true, anularPago: true }));
    await expect.element(page.getByRole("button", { name: "Pagar a cuenta" })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Registrar anticipo" })).toBeVisible();
    await expect.element(page.getByText("$ 1.300,00")).toBeVisible();
    await expect.element(page.getByText(/Anulado/)).toBeVisible();
    expect(page.getByRole("button", { name: "Anular" }).elements()).toHaveLength(2);
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("quien solo puede pagar no ve «Anular»; quien solo puede anular no ve los botones de pagar", async () => {
    const { unmount } = await render(seccion({ pagar: true, anularPago: false }));
    expect(page.getByRole("button", { name: "Anular" }).elements()).toHaveLength(0);
    await expect.element(page.getByRole("button", { name: "Pagar a cuenta" })).toBeVisible();
    await unmount();
    await render(seccion({ pagar: false, anularPago: true }));
    expect(page.getByRole("button", { name: "Pagar a cuenta" }).elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: "Registrar anticipo" }).elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: "Anular" }).elements()).toHaveLength(2);
  });

  it("el operador (sin ningún permiso) no ve nada: ni sección ni botones", async () => {
    await render(seccion({ pagar: false, anularPago: false }));
    expect(page.getByText("Pagos").elements()).toHaveLength(0);
    expect(page.getByRole("button").elements()).toHaveLength(0);
  });
});

describe("PanelDeCuenta sin el módulo Caja", () => {
  it.each(["PAGO", "ANTICIPO"] as const)("en %s no se ofrece «Efectivo»", async (tipo) => {
    const accion = vi.fn<Accion>();
    await render(panel(accion, tipo, { admiteEfectivo: false, cajas: [] }));
    await abrir(tipo === "PAGO" ? textos.pagarACuenta : textos.registrarAnticipo);
    const medio = page.getByLabelText("Medio 1").element() as HTMLSelectElement;
    const ofrecidos = [...medio.options].map((o) => o.value);
    expect(ofrecidos).toContain("TRANSFERENCIA");
    expect(ofrecidos).not.toContain("EFECTIVO");
  });
});
