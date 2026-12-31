import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { HojaDeAjustarSaldo } from "./cuenta/HojaDeAjustarSaldo.cliente";
import { HojaDeRecuperarSaldo } from "./cuenta/HojaDeRecuperarSaldo.cliente";
import { PantallaDeProveedoresConSaldo } from "./cuenta/PantallaDeProveedoresConSaldo";
import {
  SeccionDeEstadoDeCuenta,
  SeccionDeSaldoDelProveedor,
} from "./cuenta/SeccionDeSaldoDelProveedor";
import { valorDelCredito, type CreditoParaElegir } from "./cuenta/modelo-de-reintegro";
import { CUENTA_INICIAL, type ResultadoDeCuenta } from "./cuenta/resultado-de-cuenta";
import { textosDeSaldos } from "./cuenta/textos-de-saldos";

/**
 * Los saldos de proveedores (Compras CP-5b) en un navegador real: «Ajustar saldo» no se registra sin importe y motivo, el reparto nace en «Sin sucursal» al 100 y se precarga en partes iguales al agregar, no guarda si no suma 100, un
 * doble toque es UN solo envío con todo lo que hay que mandar; la lista entra por la fila con el nombre completo; en el estado de cuenta «Anulado» va solo en el original, el registro nuevo dice «Anulación» y solo un ajuste vigente
 * ofrece «Anular»; sin permiso de ajustar no hay botones. Sin violaciones de accesibilidad (axe).
 */
const refrescar = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: refrescar }) }));

type Accion = (previo: ResultadoDeCuenta, datos: FormData) => Promise<ResultadoDeCuenta>;
const textos = textosDeSaldos();
const SUCURSALES = [
  { id: "a1a1a1a1-1111-4222-8333-444444444444", nombre: "Centro" },
  { id: "a2a2a2a2-1111-4222-8333-444444444444", nombre: "Norte" },
  { id: "a3a3a3a3-1111-4222-8333-444444444444", nombre: "Sur" },
];
const abrir = async (nombre: string) => {
  await userEvent.click(page.getByRole("button", { name: nombre }));
  return page.getByRole("dialog");
};
const registrar = (dialogo: ReturnType<typeof page.getByRole>) =>
  dialogo.getByRole("button", { name: "Registrar ajuste" });
const hoja = (accion: Accion) => (
  <HojaDeAjustarSaldo accion={accion} sucursales={SUCURSALES} textos={textos} />
);

describe("HojaDeAjustarSaldo", () => {
  it("«Registrar ajuste» queda apagado sin importe y sin motivo; con los dos viajan la dirección, el importe, el motivo y «Sin sucursal» al 100; sin violaciones de accesibilidad", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL));
    await render(hoja(accion));
    const dialogo = await abrir("Ajustar saldo");
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await expect.element(registrar(dialogo)).toBeDisabled();
    await userEvent.fill(dialogo.getByLabelText("Importe"), "1000");
    await expect.element(registrar(dialogo)).toBeDisabled();
    await userEvent.fill(dialogo.getByLabelText("Motivo"), "Diferencia de inventario");
    await expect.element(registrar(dialogo)).toBeEnabled();
    tocar(registrar(dialogo));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(datos.get("direccion")).toBe("DEBEMOS_MAS");
    expect(datos.get("importe")).toBe("1000.00");
    expect(datos.get("motivo")).toBe("Diferencia de inventario");
    expect(datos.getAll("sucursalId")).toEqual([""]);
    expect(datos.getAll("porcentaje")).toEqual(["100"]);
  });

  it("«Debemos menos» viaja como tal", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL));
    await render(hoja(accion));
    const dialogo = await abrir("Ajustar saldo");
    await userEvent.click(dialogo.getByRole("radio", { name: "Debemos menos" }));
    await userEvent.fill(dialogo.getByLabelText("Importe"), "50");
    await userEvent.fill(dialogo.getByLabelText("Motivo"), "Bonificación");
    tocar(registrar(dialogo));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect((accion.mock.calls[0]?.[1] as FormData).get("direccion")).toBe("DEBEMOS_MENOS");
  });

  it("«Agregar» suma una sucursal y reparte en partes iguales; si los porcentajes no suman 100 avisa y no deja registrar; «Quitar» vuelve a repartir", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL));
    await render(hoja(accion));
    const dialogo = await abrir("Ajustar saldo");
    await userEvent.fill(dialogo.getByLabelText("Importe"), "300");
    await userEvent.fill(dialogo.getByLabelText("Motivo"), "Reparto");
    await userEvent.click(dialogo.getByRole("button", { name: "Agregar" }));
    await userEvent.click(dialogo.getByRole("button", { name: "Agregar" }));
    await expect.element(dialogo.getByLabelText("Porcentaje 1")).toHaveValue("33,34");
    await expect.element(dialogo.getByLabelText("Porcentaje 2")).toHaveValue("33,33");
    await expect.element(dialogo.getByLabelText("Porcentaje 3")).toHaveValue("33,33");
    await expect.element(registrar(dialogo)).toBeEnabled();
    await userEvent.fill(dialogo.getByLabelText("Porcentaje 2"), "30");
    await expect.element(dialogo.getByText("Los porcentajes tienen que sumar 100")).toBeVisible();
    await expect.element(registrar(dialogo)).toBeDisabled();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await userEvent.click(dialogo.getByRole("button", { name: "Quitar" }).nth(1));
    await expect.element(dialogo.getByLabelText("Porcentaje 1")).toHaveValue("50");
    await expect.element(registrar(dialogo)).toBeEnabled();
    expect(accion).not.toHaveBeenCalled();
  });

  it("un doble toque es UN solo envío", async () => {
    const accion = vi.fn<Accion>(
      () => new Promise((resolver) => setTimeout(() => resolver(CUENTA_INICIAL), 200)),
    );
    await render(hoja(accion));
    const dialogo = await abrir("Ajustar saldo");
    await userEvent.fill(dialogo.getByLabelText("Importe"), "10");
    await userEvent.fill(dialogo.getByLabelText("Motivo"), "Doble toque");
    const enviar = registrar(dialogo);
    tocar(enviar);
    await expect.element(enviar).toHaveAttribute("aria-busy", "true");
    tocar(enviar);
    tocar(enviar);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 300));
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("un rechazo del servidor muestra el error genérico en la hoja y deja lo escrito", async () => {
    const error = {
      codigo: "COMPRAS_ACCION_NO_PERMITIDA",
      clave: "compras.error.sin_permiso",
      presentacion: "AVISO",
    } as never;
    const accion = vi.fn<Accion>(() => Promise.resolve({ estado: "ERROR", error }));
    await render(hoja(accion));
    const dialogo = await abrir("Ajustar saldo");
    await userEvent.fill(dialogo.getByLabelText("Importe"), "10");
    await userEvent.fill(dialogo.getByLabelText("Motivo"), "Se rechaza");
    tocar(registrar(dialogo));
    await expect.element(dialogo.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(dialogo.getByLabelText("Motivo")).toHaveValue("Se rechaza");
  });
});

const proveedores = [
  {
    proveedorId: "p1",
    nombre: "Distribuidora Del Sur S. A.",
    aPagar: "9000.00",
    aFavor: "0.00",
    saldo: "9000.00",
    vencido: "3000.00",
    vencidas: 1,
  },
  {
    proveedorId: "p2",
    nombre: "Frigorífico Los Andes S. R. L.",
    aPagar: "4400.00",
    aFavor: "100.00",
    saldo: "4300.00",
    vencido: "0.00",
    vencidas: 0,
  },
];

describe("PantallaDeProveedoresConSaldo", () => {
  it("cada proveedor es un enlace con su nombre COMPLETO, con lo que se debe, lo que queda a favor y las vencidas; sin violaciones de accesibilidad", async () => {
    await render(
      <PantallaDeProveedoresConSaldo proveedores={proveedores} orden="debemos" textos={textos} />,
    );
    const enlace = page.getByRole("link", { name: /Distribuidora Del Sur S\. A\./ });
    await expect.element(enlace).toHaveAttribute("href", "/compras/proveedores/p1");
    await expect.element(page.getByText("Debemos: $ 9.000,00")).toBeVisible();
    await expect.element(page.getByText("1 · vencida")).toBeVisible();
    await expect.element(page.getByText("Saldo a favor: $ 100,00")).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("sin proveedores con saldo dice «Sin resultados»; el orden activo es el primario", async () => {
    await render(
      <PantallaDeProveedoresConSaldo proveedores={[]} orden="vencidas" textos={textos} />,
    );
    await expect.element(page.getByText("Sin resultados")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "vencida" }))
      .toHaveAttribute("href", "/compras/proveedores-con-saldo?orden=vencidas");
    await expect
      .element(page.getByRole("link", { name: "Debemos" }))
      .toHaveAttribute("href", "/compras/proveedores-con-saldo");
  });
});

const MOVIMIENTOS = [
  {
    asientoId: "m1",
    clase: "CARGO_DE_FACTURA_DE_COMPRA",
    naturaleza: "ORIGINAL" as const,
    importe: "1210.00",
    saldoAcumulado: "1210.00",
    fechaNegocio: "2026-11-10",
    registradoEnArgentina: "2026-12-03T09:15:00-03:00",
    registradoPorCorreo: "marta@hotel.test",
    detalle: null,
    anulado: false,
    anula: null,
    anulable: false,
    reintegroAnulable: false,
    origenTipo: "compras.factura",
    origenId: "f1",
  },
  {
    asientoId: "m2",
    clase: "AJUSTE_DE_SALDO",
    naturaleza: "ORIGINAL" as const,
    importe: "75.00",
    saldoAcumulado: "1285.00",
    fechaNegocio: "2026-12-03",
    registradoEnArgentina: "2026-12-03T10:00:00-03:00",
    registradoPorCorreo: "rodrigo@hotel.test",
    detalle: "Cuenta vieja",
    anulado: true,
    anula: null,
    anulable: false,
    reintegroAnulable: false,
    origenTipo: "compras.ajuste_de_saldo",
    origenId: "m2",
  },
  {
    asientoId: "m3",
    clase: "AJUSTE_DE_SALDO",
    naturaleza: "ANULACION" as const,
    importe: "-75.00",
    saldoAcumulado: "1210.00",
    fechaNegocio: "2026-12-04",
    registradoEnArgentina: "2026-12-04T11:30:00-03:00",
    registradoPorCorreo: null,
    detalle: "Se cargó mal",
    anulado: false,
    anula: {
      clase: "AJUSTE_DE_SALDO",
      importe: "75.00",
      registradoEnArgentina: "2026-12-03T10:00:00-03:00",
    },
    anulable: false,
    reintegroAnulable: false,
    origenTipo: "compras.ajuste_de_saldo",
    origenId: "m2",
  },
  {
    asientoId: "m4",
    clase: "AJUSTE_DE_SALDO",
    naturaleza: "ORIGINAL" as const,
    importe: "-10.00",
    saldoAcumulado: "1200.00",
    fechaNegocio: "2026-12-04",
    registradoEnArgentina: "2026-12-04T23:30:00-03:00",
    registradoPorCorreo: "marta@hotel.test",
    detalle: "Bonificación",
    anulado: false,
    anula: null,
    anulable: true,
    reintegroAnulable: false,
    origenTipo: "compras.ajuste_de_saldo",
    origenId: "m4",
  },
];
const CUENTA = {
  debemos: "1210.00",
  aFavor: "10.00",
  saldo: "1200.00",
  facturas: [
    {
      comprobanteId: "f1",
      tipo: "FACTURA_A",
      puntoDeVenta: 3,
      numero: 4581,
      venceEl: "2026-11-28",
      total: "1210.00",
      pendiente: "1210.00",
      vencida: true,
    },
  ],
  movimientos: MOVIMIENTOS,
  sucursales: [
    { sucursalId: "a1a1a1a1-1111-4222-8333-444444444444", saldo: "1000.00" },
    { sucursalId: null, saldo: "200.00" },
  ],
  creditosReintegrables: [] as readonly CreditoParaElegir[],
  alDia: "2026-12-05",
};
const NOMBRES = new Map([["a1a1a1a1-1111-4222-8333-444444444444", "Centro"]]);

describe("SeccionDeSaldoDelProveedor", () => {
  it("las tres cifras, «Facturas a pagar» con la marca «vencida», y «Ajustar saldo» solo con permiso; sin violaciones de accesibilidad", async () => {
    await render(
      <SeccionDeSaldoDelProveedor
        cuenta={CUENTA}
        textos={textos}
        ajustar={{ accion: () => Promise.resolve(CUENTA_INICIAL), sucursales: SUCURSALES }}
      />,
    );
    await expect.element(page.getByText("Debemos").first()).toBeVisible();
    // El «Saldo» va primero y más grande que las otras dos cifras; «vencida», en el color de peligro.
    const [saldo, debemos] = [...document.querySelectorAll("section p")] as HTMLElement[];
    expect(saldo?.textContent).toMatch(/^Saldo\$/);
    expect(parseFloat(getComputedStyle(saldo as HTMLElement).fontSize)).toBeGreaterThan(
      parseFloat(getComputedStyle(debemos as HTMLElement).fontSize),
    );
    const vencida = page.getByText("vencida", { exact: true }).element();
    expect(getComputedStyle(vencida).color).not.toBe(
      getComputedStyle(vencida.parentElement as HTMLElement).color,
    );
    await expect.element(page.getByText("$ 1.210,00").first()).toBeVisible();
    await expect.element(page.getByRole("heading", { name: "Facturas a pagar" })).toBeVisible();
    await expect.element(page.getByText(/· vencida/)).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Ajustar saldo" })).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("sin permiso de ajustar no hay botón", async () => {
    await render(<SeccionDeSaldoDelProveedor cuenta={CUENTA} textos={textos} ajustar={null} />);
    await expect.element(page.getByRole("heading", { name: "Facturas a pagar" })).toBeVisible();
    expect(page.getByRole("button", { name: "Ajustar saldo" }).elements()).toHaveLength(0);
  });
});

describe("SeccionDeEstadoDeCuenta", () => {
  const estado = (anular: ((ajusteId: string) => Accion) | null) => (
    <SeccionDeEstadoDeCuenta
      cuenta={CUENTA}
      textos={textos}
      nombresDeSucursales={NOMBRES}
      anularAjuste={anular}
      anularReintegro={null}
    />
  );

  it("cada movimiento muestra la fecha del comprobante, quién lo cargó y «Registrado» con fecha y hora de Argentina; el desglose suma el saldo", async () => {
    await render(estado(null));
    await expect.element(page.getByText(/10\/11\/2026/)).toBeVisible();
    await expect
      .element(page.getByText("marta@hotel.test · Registrado 03/12/2026 09:15"))
      .toBeVisible();
    await expect
      .element(page.getByText("marta@hotel.test · Registrado 04/12/2026 23:30"))
      .toBeVisible();
    await expect.element(page.getByRole("heading", { name: "Sucursal" })).toBeVisible();
    await expect.element(page.getByText("Centro")).toBeVisible();
    await expect.element(page.getByText("$ 1.200,00").first()).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("en el celular (390 px) los renglones de cada movimiento no se montan ni se salen de su recuadro, y el correo no se parte letra por letra", async () => {
    await render(estado(null));
    const lineas = [...document.querySelectorAll("section > div")];
    expect(lineas.length).toBeGreaterThan(0);
    for (const linea of lineas) {
      const marco = linea.getBoundingClientRect();
      const hijos = [...linea.children].map((h) => h.getBoundingClientRect());
      for (const [i, h] of hijos.entries()) {
        expect(h.left).toBeGreaterThanOrEqual(marco.left - 1);
        expect(h.right).toBeLessThanOrEqual(marco.right + 1);
        for (const o of hijos.slice(i + 1)) {
          const seMonta =
            h.left < o.right - 1 &&
            o.left < h.right - 1 &&
            h.top < o.bottom - 1 &&
            o.top < h.bottom - 1;
          expect(seMonta).toBe(false);
        }
      }
    }
    // El correo cabe en un renglón o dos (no una letra por renglón).
    const correo = page.getByText("marta@hotel.test · Registrado 03/12/2026 09:15").element();
    expect(correo.getBoundingClientRect().height).toBeLessThan(60);
  });

  it("«Anulado» va SOLO en el original; el registro que lo anula dice «Anulación» con su motivo, sin la marca; el correo que no se pudo leer no se inventa", async () => {
    await render(estado(null));
    expect(page.getByText(/· Anulado/).elements()).toHaveLength(1);
    await expect
      .element(page.getByText(/Anulación · Debemos más · 03\/12\/2026 10:00/))
      .toBeVisible();
    await expect.element(page.getByText("Se cargó mal")).toBeVisible();
    await expect.element(page.getByText("Registrado 04/12/2026 11:30")).toBeVisible();
  });

  it("solo un ajuste vigente ofrece «Anular»; sin permiso no hay ninguno", async () => {
    const anular = vi.fn<(id: string) => Accion>(() => () => Promise.resolve(CUENTA_INICIAL));
    const { unmount } = await render(estado(anular));
    expect(page.getByRole("button", { name: "Anular" }).elements()).toHaveLength(1);
    expect(anular).toHaveBeenCalledTimes(1);
    expect(anular).toHaveBeenCalledWith("m4");
    await unmount();
    await render(estado(null));
    expect(page.getByRole("button", { name: "Anular" }).elements()).toHaveLength(0);
  });

  it("«Anular» pide el motivo, queda apagado sin él y un doble toque es UN solo envío", async () => {
    const accion = vi.fn<Accion>(
      () => new Promise((resolver) => setTimeout(() => resolver(CUENTA_INICIAL), 200)),
    );
    await render(estado(() => accion));
    const dialogo = await abrir("Anular");
    const confirmar = dialogo.getByRole("button", { name: "Anular" });
    await expect.element(confirmar).toBeDisabled();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await userEvent.fill(dialogo.getByLabelText("Motivo"), "Se cargó por error");
    tocar(confirmar);
    await expect.element(confirmar).toHaveAttribute("aria-busy", "true");
    tocar(confirmar);
    tocar(confirmar);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 300));
    expect(accion).toHaveBeenCalledTimes(1);
    expect((accion.mock.calls[0]?.[1] as FormData).get("motivo")).toBe("Se cargó por error");
  });
});

const ANTICIPO: CreditoParaElegir = {
  tipo: "PAGO_A_CUENTA",
  id: "11111111-1111-4111-8111-111111111111",
  orden: 1,
  fecha: "2026-11-10",
  importe: "100000.00",
  abierto: "70000.00",
};
const NOTA: CreditoParaElegir = {
  tipo: "NOTA_DE_CREDITO",
  id: "22222222-2222-4222-8222-222222222222",
  orden: 1,
  fecha: "2026-11-20",
  importe: "605.00",
  abierto: "605.00",
};
const recuperar = (dialogo: ReturnType<typeof page.getByRole>) =>
  dialogo.getByRole("button", { name: "Registrar reintegro" });

describe("HojaDeRecuperarSaldo", () => {
  const CAJAS = [
    { cajaId: "33333333-3333-4333-8333-333333333333", nombre: "Caja 1" },
    { cajaId: "44444444-4444-4444-8444-444444444444", nombre: "Caja 2" },
  ];
  const hojaDeRecuperar = (accion: Accion, creditos = [ANTICIPO, NOTA], cajas = CAJAS) => (
    <HojaDeRecuperarSaldo
      accion={accion}
      creditos={creditos}
      cajas={cajas}
      hoy="2026-12-05"
      textos={textos}
    />
  );

  it("«Registrar reintegro» queda apagado sin medio, importe y motivo; con todo viajan el saldo (el más antiguo viene elegido), el medio, el importe, la fecha de hoy y el motivo; sin violaciones de accesibilidad", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL));
    await render(hojaDeRecuperar(accion));
    const dialogo = await abrir("Recuperar saldo a favor");
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await expect.element(recuperar(dialogo)).toBeDisabled();
    await userEvent.selectOptions(dialogo.getByLabelText("Medio"), "TRANSFERENCIA");
    await expect.element(recuperar(dialogo)).toBeDisabled();
    await userEvent.fill(dialogo.getByLabelText("Importe"), "30000");
    await expect.element(recuperar(dialogo)).toBeDisabled();
    await userEvent.fill(dialogo.getByLabelText("Motivo"), "El proveedor devolvió el anticipo");
    await expect.element(recuperar(dialogo)).toBeEnabled();
    tocar(recuperar(dialogo));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(datos.get("credito")).toBe(valorDelCredito(ANTICIPO));
    expect(datos.get("medio")).toBe("TRANSFERENCIA");
    expect(datos.get("importe")).toBe("30000.00");
    expect(datos.get("fecha")).toBe("2026-12-05");
    expect(datos.get("motivo")).toBe("El proveedor devolvió el anticipo");
  });

  it("el selector ofrece cada saldo con su fecha y lo que le queda, y el medio ofrece efectivo SOLO si hay una caja abierta", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL));
    const { unmount } = await render(hojaDeRecuperar(accion, [ANTICIPO, NOTA], []));
    const sinCajas = await abrir("Recuperar saldo a favor");
    expect(sinCajas.getByRole("option", { name: "Efectivo" }).elements()).toHaveLength(0);
    await expect
      .element(sinCajas.getByRole("option", { name: "Transferencia" }))
      .toBeInTheDocument();
    await unmount();
    await render(hojaDeRecuperar(accion));
    const dialogo = await abrir("Recuperar saldo a favor");
    await expect
      .element(dialogo.getByRole("option", { name: "10/11/2026 · $ 70.000,00" }))
      .toBeInTheDocument();
    await expect
      .element(dialogo.getByRole("option", { name: "20/11/2026 · $ 605,00" }))
      .toBeInTheDocument();
    await expect.element(dialogo.getByRole("option", { name: "Efectivo" })).toBeInTheDocument();
    await expect
      .element(dialogo.getByRole("option", { name: "Transferencia" }))
      .toBeInTheDocument();
  });

  it("con efectivo aparece «Caja», «Registrar reintegro» sigue apagado hasta elegir una y la caja viaja; con otro medio no hay caja ni viaja", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL));
    await render(hojaDeRecuperar(accion));
    const dialogo = await abrir("Recuperar saldo a favor");
    expect(dialogo.getByLabelText("Caja").elements()).toHaveLength(0);
    await userEvent.fill(dialogo.getByLabelText("Importe"), "300");
    await userEvent.fill(dialogo.getByLabelText("Motivo"), "El proveedor devolvió el anticipo");
    await userEvent.selectOptions(dialogo.getByLabelText("Medio"), "EFECTIVO");
    await expect.element(dialogo.getByLabelText("Caja")).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await expect.element(recuperar(dialogo)).toBeDisabled();
    await userEvent.selectOptions(dialogo.getByLabelText("Caja"), CAJAS[1]?.cajaId ?? "");
    await expect.element(recuperar(dialogo)).toBeEnabled();
    // Volver a otro medio saca la caja del formulario: no viaja.
    await userEvent.selectOptions(dialogo.getByLabelText("Medio"), "QR");
    expect(dialogo.getByLabelText("Caja").elements()).toHaveLength(0);
    tocar(recuperar(dialogo));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect((accion.mock.calls[0]?.[1] as FormData).has("cajaId")).toBe(false);
  });

  it("el efectivo viaja con la caja elegida", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL));
    await render(hojaDeRecuperar(accion));
    const dialogo = await abrir("Recuperar saldo a favor");
    await userEvent.selectOptions(dialogo.getByLabelText("Medio"), "EFECTIVO");
    await userEvent.selectOptions(dialogo.getByLabelText("Caja"), CAJAS[0]?.cajaId ?? "");
    await userEvent.fill(dialogo.getByLabelText("Importe"), "300");
    await userEvent.fill(dialogo.getByLabelText("Motivo"), "El proveedor devolvió el anticipo");
    tocar(recuperar(dialogo));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(datos.get("medio")).toBe("EFECTIVO");
    expect(datos.get("cajaId")).toBe(CAJAS[0]?.cajaId);
  });

  it("elegir otro saldo viaja con su tipo, su id y su orden", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL));
    await render(hojaDeRecuperar(accion));
    const dialogo = await abrir("Recuperar saldo a favor");
    await userEvent.selectOptions(dialogo.getByLabelText("Saldo a favor"), valorDelCredito(NOTA));
    await userEvent.selectOptions(dialogo.getByLabelText("Medio"), "QR");
    await userEvent.fill(dialogo.getByLabelText("Importe"), "605");
    await userEvent.fill(dialogo.getByLabelText("Motivo"), "Devolvió la nota");
    tocar(recuperar(dialogo));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect((accion.mock.calls[0]?.[1] as FormData).get("credito")).toBe(valorDelCredito(NOTA));
  });

  it("un doble toque es UN solo envío", async () => {
    const accion = vi.fn<Accion>(
      () => new Promise((resolver) => setTimeout(() => resolver(CUENTA_INICIAL), 200)),
    );
    await render(hojaDeRecuperar(accion));
    const dialogo = await abrir("Recuperar saldo a favor");
    await userEvent.selectOptions(dialogo.getByLabelText("Medio"), "TRANSFERENCIA");
    await userEvent.fill(dialogo.getByLabelText("Importe"), "100");
    await userEvent.fill(dialogo.getByLabelText("Motivo"), "Devolución");
    tocar(recuperar(dialogo));
    await expect.element(recuperar(dialogo)).toHaveAttribute("aria-busy", "true");
    tocar(recuperar(dialogo));
    tocar(recuperar(dialogo));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 300));
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("un rechazo del servidor muestra el genérico y deja lo escrito", async () => {
    const error = {
      codigo: "COMPRAS_ACCION_NO_PERMITIDA",
      clave: "compras.error.sin_permiso",
      presentacion: "AVISO",
    } as never;
    const accion = vi.fn<Accion>(() => Promise.resolve({ estado: "ERROR", error }));
    await render(hojaDeRecuperar(accion));
    const dialogo = await abrir("Recuperar saldo a favor");
    await userEvent.selectOptions(dialogo.getByLabelText("Medio"), "TRANSFERENCIA");
    await userEvent.fill(dialogo.getByLabelText("Importe"), "80000");
    await userEvent.fill(dialogo.getByLabelText("Motivo"), "Pide de más");
    tocar(recuperar(dialogo));
    await expect.element(dialogo.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(dialogo.getByLabelText("Motivo")).toHaveValue("Pide de más");
  });

  const SUPERA = {
    codigo: "COMPRAS_REINTEGRO_SUPERA_EL_SALDO",
    clave: "compras.cuenta.error_reintegro_supera_el_saldo",
    presentacion: "AVISO",
  } as never;
  const pedirDeMas = async () => {
    const dialogo = await abrir("Recuperar saldo a favor");
    await userEvent.selectOptions(dialogo.getByLabelText("Medio"), "TRANSFERENCIA");
    await userEvent.fill(dialogo.getByLabelText("Importe"), "80000");
    await userEvent.fill(dialogo.getByLabelText("Motivo"), "Pide de más");
    tocar(recuperar(dialogo));
    return dialogo;
  };
  const rechaza = () => vi.fn<Accion>(() => Promise.resolve({ estado: "ERROR", error: SUPERA }));

  it("ante un rechazo relee con la hoja abierta: se ve lo que queda, sin perder lo escrito", async () => {
    refrescar.mockClear();
    const accion = rechaza();
    const pantalla = await render(hojaDeRecuperar(accion));
    const dialogo = await pedirDeMas();
    await expect
      .element(
        dialogo.getByText("El importe supera el saldo a favor disponible. Cargá un importe menor."),
      )
      .toBeInTheDocument();
    await vi.waitFor(() => expect(refrescar).toHaveBeenCalled());
    await pantalla.rerender(hojaDeRecuperar(accion, [{ ...ANTICIPO, abierto: "20000.00" }, NOTA]));
    await expect
      .element(dialogo.getByRole("option", { name: "10/11/2026 · $ 20.000,00" }))
      .toBeInTheDocument();
    await expect.element(dialogo.getByLabelText("Motivo")).toHaveValue("Pide de más");
  });

  it("si el saldo elegido ya no está (lo usó o anuló otra persona) dice que los datos cambiaron, no elige otro y apaga «Registrar reintegro», aunque ya no quede ninguno", async () => {
    const accion = rechaza();
    const pantalla = await render(hojaDeRecuperar(accion));
    const dialogo = await pedirDeMas();
    await expect.element(dialogo.getByText(/El importe supera/)).toBeInTheDocument();
    await pantalla.rerender(
      <HojaDeRecuperarSaldo
        accion={accion}
        creditos={[]}
        cajas={CAJAS}
        hoy="2026-12-05"
        textos={textos}
        ofrecida={false}
      />,
    );
    await expect.element(dialogo.getByText(/Los datos cambiaron/)).toBeVisible();
    await expect.element(recuperar(dialogo)).toBeDisabled();
    await expect.element(dialogo.getByLabelText("Motivo")).toHaveValue("Pide de más");
  });

  it("al cerrar y reabrir no quedan el importe, el motivo ni el rechazo anteriores", async () => {
    await render(hojaDeRecuperar(rechaza()));
    const dialogo = await pedirDeMas();
    await expect.element(dialogo.getByText(/El importe supera/)).toBeInTheDocument();
    await userEvent.click(dialogo.getByRole("button", { name: "Cancelar" }));
    const otra = await abrir("Recuperar saldo a favor");
    await expect.element(otra.getByLabelText("Importe")).toHaveValue("");
    await expect.element(otra.getByLabelText("Motivo")).toHaveValue("");
    expect(otra.getByText(/El importe supera/).elements()).toHaveLength(0);
  });
});

describe("SeccionDeSaldoDelProveedor: «Recuperar saldo a favor»", () => {
  it("el encabezado de la cuenta no lo ofrece, aunque haya saldo para reintegrar: va con los botones de pago", async () => {
    await render(
      <SeccionDeSaldoDelProveedor
        cuenta={{ ...CUENTA, creditosReintegrables: [ANTICIPO] }}
        textos={textos}
        ajustar={null}
      />,
    );
    await expect.element(page.getByRole("heading", { name: "Facturas a pagar" })).toBeVisible();
    expect(page.getByRole("button", { name: "Recuperar saldo a favor" }).elements()).toHaveLength(
      0,
    );
  });
});

describe("SeccionDeEstadoDeCuenta: anular un reintegro", () => {
  const REINTEGRO = {
    ...MOVIMIENTOS[0],
    asientoId: "m9",
    clase: "REINTEGRO_DE_PROVEEDOR",
    importe: "300.00",
    saldoAcumulado: "300.00",
    detalle: null,
    reintegroAnulable: true,
    origenTipo: "compras.reintegro",
    origenId: "r1",
  } as (typeof MOVIMIENTOS)[number];
  const estado = (anularReintegro: ((reintegroId: string) => Accion) | null) => (
    <SeccionDeEstadoDeCuenta
      cuenta={{ ...CUENTA, movimientos: [REINTEGRO] }}
      textos={textos}
      nombresDeSucursales={NOMBRES}
      anularAjuste={null}
      anularReintegro={anularReintegro}
    />
  );

  it("un reintegro vigente se llama «Reintegro del proveedor» (texto aprobado por el dueño) y ofrece «Anular» con su id; sin permiso no hay botón", async () => {
    const anular = vi.fn<(id: string) => Accion>(() => () => Promise.resolve(CUENTA_INICIAL));
    const { unmount } = await render(estado(anular));
    expect(page.getByRole("button", { name: "Anular" }).elements()).toHaveLength(1);
    expect(anular).toHaveBeenCalledWith("r1");
    await expect.element(page.getByText(/10\/11\/2026 · Reintegro del proveedor/)).toBeVisible();
    await unmount();
    await render(estado(null));
    expect(page.getByRole("button", { name: "Anular" }).elements()).toHaveLength(0);
  });
});
