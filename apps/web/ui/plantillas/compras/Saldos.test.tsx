import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { HojaDeAjustarSaldo } from "./cuenta/HojaDeAjustarSaldo.cliente";
import { PantallaDeProveedoresConSaldo } from "./cuenta/PantallaDeProveedoresConSaldo";
import {
  SeccionDeEstadoDeCuenta,
  SeccionDeSaldoDelProveedor,
} from "./cuenta/SeccionDeSaldoDelProveedor";
import { CUENTA_INICIAL, type ResultadoDeCuenta } from "./cuenta/resultado-de-cuenta";
import { textosDeSaldos } from "./cuenta/textos-de-saldos";

/**
 * Los saldos de proveedores (Compras CP-5b) en un navegador real: «Ajustar saldo» no se registra sin importe y motivo, el reparto nace en «Sin sucursal» al 100 y se precarga en partes iguales al agregar, no guarda si no suma 100, un
 * doble toque es UN solo envío con todo lo que hay que mandar; la lista entra por la fila con el nombre completo; en el estado de cuenta «Anulado» va solo en el original, el registro nuevo dice «Anulación» y solo un ajuste vigente
 * ofrece «Anular»; sin permiso de ajustar no hay botones. Sin violaciones de accesibilidad (axe).
 */
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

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
