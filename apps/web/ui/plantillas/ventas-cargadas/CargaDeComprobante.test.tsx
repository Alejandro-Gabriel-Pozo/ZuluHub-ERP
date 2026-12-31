import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { PantallaDeComprobantesDeVentaCargados } from "./PantallaDeComprobantesDeVentaCargados.cliente";
import { PantallaDeCargaDeComprobante } from "./PantallaDeCargaDeComprobante";
import type {
  DatosDeLaCarga,
  FacturaParaLaNota,
  ResultadoDeLaBusqueda,
  ResultadoDeLaCarga,
} from "./modelo-de-carga-de-comprobante";
import { textosDeLaCargaDeComprobante } from "./textos-de-la-carga-de-comprobante";
import { textosDeVentasCargadas } from "./textos-de-ventas-cargadas";
import { textosDeCobros } from "./textos-de-cobros";

/**
 * La pantalla «Cargar comprobante» (CVC-3c-2) en un navegador real: el botón de la lista (solo con `cargar`), los dos estados sin datos (sin puntos, sin conceptos), el formulario (solo las letras permitidas, el número
 * sugerido y editable, los totales exactos con la mitad que sube, «Guardar» apagado hasta que se pueda, lo que viaja, el doble toque en un solo envío, el error que conserva lo escrito y el aviso de guardado con
 * «Cargar otro»). Sin violaciones de accesibilidad (axe).
 */
const textos = textosDeLaCargaDeComprobante();
const CONCEPTO = "11111111-1111-4111-8111-111111111111";
const PUNTO = "22222222-2222-4222-8222-222222222222";
const MEDIO = "33333333-3333-4333-8333-333333333333";
const DATOS: DatosDeLaCarga = {
  sucursal: { id: "44444444-4444-4444-8444-444444444444", nombre: "Centro" },
  fecha: "2026-12-10",
  puntos: [
    {
      id: PUNTO,
      numero: 7,
      letrasPermitidas: ["A", "B"],
      siguientes: [
        { tipo: "FACTURA_A", numero: 434 },
        { tipo: "FACTURA_B", numero: null },
        { tipo: "FACTURA_C", numero: null },
      ],
    },
  ],
  conceptos: [{ id: CONCEPTO, nombre: "Alojamiento", alicuotaPorDefecto: "21" }],
  medios: [{ id: MEDIO, tipo: "EFECTIVO", nombre: "Efectivo" }],
};
const GENERICO = {
  codigo: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA",
  clave: "ventas_cargadas.error.accion_no_permitida",
  presentacion: "AVISO",
} as never;
type Accion = (previo: ResultadoDeLaCarga, datos: FormData) => Promise<ResultadoDeLaCarga>;
type Busqueda = (escrito: string) => Promise<ResultadoDeLaBusqueda>;
const FACTURA: FacturaParaLaNota = {
  id: "77777777-7777-4777-8777-777777777777",
  tipo: "FACTURA_B",
  puntoId: PUNTO,
  puntoNumero: 7,
  numero: 430,
  total: "1210.00",
  saldo: "605.00",
  receptorNombre: "Ana Pérez",
  receptorDocumento: null,
};
const sinFacturas: Busqueda = () => Promise.resolve({ error: null, facturas: [] });
const cargar = (accion: Accion, datos: DatosDeLaCarga = DATOS, buscar: Busqueda = sinFacturas) => (
  <PantallaDeCargaDeComprobante
    datos={datos}
    textos={textos}
    accion={accion}
    buscar={buscar}
    buscarClientes={() => Promise.resolve({ error: null, clientes: [] })}
    buscarTickets={() => Promise.resolve({ error: null, tickets: [] })}
    buscarCobros={() => Promise.resolve({ error: null, cobros: [], siguiente: null })}
    textosDeCobros={textosDeCobros()}
    rutaDeCargar="/ventas-cargadas/cargar"
  />
);
const guardada: Accion = () =>
  Promise.resolve({ error: null, guardado: { id: "55555555-5555-4555-8555-555555555555" } });

describe("el botón «Cargar comprobante» de la lista", () => {
  const ofertas = {
    ver: true,
    cargar: true,
    administrarPuntos: false,
    administrarConceptos: false,
    importar: false,
    exportar: false,
    anular: false,
    corregir: false,
    vincularCobros: false,
  };
  const textosDeLaLista = textosDeVentasCargadas();
  const rutas = {
    puntos: "/p",
    conceptos: "/c",
    cargar: "/ventas-cargadas/cargar",
    importar: "/ventas-cargadas/importar",
    exportar: null,
  };

  it("con `cargar` es un enlace a la pantalla, aunque no pueda administrar nada", async () => {
    await render(
      <PantallaDeComprobantesDeVentaCargados
        ofertas={ofertas}
        textos={textosDeLaLista}
        rutas={rutas}
      />,
    );
    await expect
      .element(page.getByRole("link", { name: "Cargar comprobante" }))
      .toHaveAttribute("href", "/ventas-cargadas/cargar");
    // `ver` ofrece «Administrar»; `cargar` solo, sin `ver`, deja únicamente el enlace.
    await expect.element(page.getByRole("button", { name: "Administrar" })).toBeVisible();
  });

  it("solo con `cargar` (sin `ver`) es el único control", async () => {
    await render(
      <PantallaDeComprobantesDeVentaCargados
        ofertas={{ ...ofertas, ver: false }}
        textos={textosDeLaLista}
        rutas={rutas}
      />,
    );
    await expect.element(page.getByRole("link", { name: "Cargar comprobante" })).toBeVisible();
    expect(page.getByRole("button").elements()).toHaveLength(0);
  });

  it("sin `cargar` no se dibuja", async () => {
    await render(
      <PantallaDeComprobantesDeVentaCargados
        ofertas={{ ...ofertas, cargar: false }}
        textos={textosDeLaLista}
        rutas={rutas}
      />,
    );
    expect(document.body.textContent).not.toContain("Cargar comprobante");
  });
});

describe("PantallaDeCargaDeComprobante", () => {
  it("sin puntos de venta externos activos lo dice y no ofrece «Guardar»; sin conceptos orienta y tampoco", async () => {
    await render(cargar(guardada, { ...DATOS, puntos: [] }));
    expect(document.body.textContent).toContain(
      "Todavía no hay puntos de venta externos en esta sucursal.",
    );
    expect(page.getByRole("button", { name: "Guardar" }).elements()).toHaveLength(0);
  });

  it("sin conceptos orienta y no ofrece «Guardar»", async () => {
    await render(cargar(guardada, { ...DATOS, conceptos: [] }));
    expect(document.body.textContent).toContain(
      "Pedí a un gerente o administrador que cree el concepto que falta.",
    );
    expect(page.getByRole("button", { name: "Guardar" }).elements()).toHaveLength(0);
  });

  it("con un solo punto viene elegido, con la primera letra permitida y el número sugerido editable; sin violaciones de accesibilidad", async () => {
    await render(cargar(guardada));
    await expect.element(page.getByLabelText("Número")).toHaveValue("434");
    expect(document.body.textContent).toContain(
      "Precargado con el siguiente al último cargado: 434. Es editable: poné el número de tu papel.",
    );
    const letras = page.getByLabelText("Letra").element().querySelectorAll("option");
    expect([...letras].map((o) => o.textContent)).toEqual(["A", "B"]);
    await userEvent.fill(page.getByLabelText("Número"), "436");
    await expect.element(page.getByLabelText("Número")).toHaveValue("436");
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("«Guardar» está apagado hasta que haya importe y cobro; en la letra B el total sale del importe con IVA y la mitad sube", async () => {
    await render(cargar(guardada));
    expect(page.getByRole("button", { name: "Guardar" }).element()).toBeDisabled();
    await userEvent.selectOptions(page.getByLabelText("Letra"), "B");
    await expect.element(page.getByLabelText("Importe con IVA")).toBeVisible();
    await userEvent.fill(page.getByLabelText("Importe con IVA"), "121,00");
    expect(document.body.textContent).toContain("Total: $ 121,00");
    expect(document.body.textContent).toContain("Neto gravado: $ 100,00");
    expect(document.body.textContent).toContain("IVA: $ 21,00");
    expect(page.getByRole("button", { name: "Guardar" }).element()).toBeDisabled();
    await userEvent.selectOptions(page.getByLabelText("Medio de pago"), "PENDIENTE");
    // Para la letra B el servidor no sugiere número (sin cargados ni inicial): se escribe el del papel.
    expect(page.getByRole("button", { name: "Guardar" }).element()).toBeDisabled();
    await userEvent.fill(page.getByLabelText("Número"), "12");
    expect(page.getByRole("button", { name: "Guardar" }).element()).toBeEnabled();
  });

  it("manda lo escrito con el total calculado; el doble toque es un solo envío; al guardar ofrece «Cargar otro»", async () => {
    let liberar: () => void = () => undefined;
    const accion = vi.fn<Accion>(async () => {
      await new Promise<void>((r) => {
        liberar = r;
      });
      return { error: null, guardado: { id: "55555555-5555-4555-8555-555555555555" } };
    });
    await render(cargar(accion));
    await userEvent.fill(page.getByLabelText("Importe"), "100000,00");
    await userEvent.selectOptions(page.getByLabelText("Medio de pago"), MEDIO);
    await userEvent.fill(page.getByLabelText("Número de documento"), "20-12345678-6");
    const guardar = page.getByRole("button", { name: "Guardar" });
    tocar(guardar);
    await expect.element(guardar).toHaveAttribute("aria-busy", "true");
    tocar(guardar);
    tocar(guardar);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(datos.get("punto")).toBe(PUNTO);
    expect(datos.get("letra")).toBe("A");
    expect(datos.get("numero")).toBe("434");
    expect(datos.get("concepto-0")).toBe(CONCEPTO);
    expect(datos.get("alicuota-0")).toBe("21");
    expect(datos.get("importe-0")).toBe("100000.00");
    expect(datos.get("total")).toBe("121000.00");
    expect(datos.get("cobro")).toBe(MEDIO);
    expect(datos.get("documento")).toBe("20-12345678-6");
    liberar();
    await expect.element(page.getByText("Comprobante guardado")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Cargar otro" }))
      .toHaveAttribute("href", "/ventas-cargadas/cargar");
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("un rechazo del servidor sale con el genérico y lo escrito se conserva", async () => {
    await render(cargar(() => Promise.resolve({ error: GENERICO, guardado: null })));
    await userEvent.fill(page.getByLabelText("Importe"), "100,00");
    await userEvent.selectOptions(page.getByLabelText("Medio de pago"), "PENDIENTE");
    await userEvent.fill(page.getByLabelText("Número de documento"), "20-12345678-6");
    tocar(page.getByRole("button", { name: "Guardar" }));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(page.getByLabelText("Importe")).toHaveValue("100,00");
    expect(page.getByRole("button", { name: "Guardar" }).element()).toBeEnabled();
  });

  it("agrega y quita renglones sin mover lo escrito en los otros; con uno solo no se puede quitar", async () => {
    await render(cargar(guardada));
    expect(page.getByRole("button", { name: "Quitar" }).elements()).toHaveLength(0);
    await userEvent.fill(page.getByLabelText("Importe"), "100,00");
    tocar(page.getByRole("button", { name: "Agregar concepto" }));
    await expect.element(page.getByRole("button", { name: "Quitar" }).first()).toBeVisible();
    expect(page.getByLabelText("Importe").elements()).toHaveLength(2);
    tocar(page.getByRole("button", { name: "Quitar" }).last());
    await vi.waitFor(() => expect(page.getByLabelText("Importe").elements()).toHaveLength(1));
    await expect.element(page.getByLabelText("Importe")).toHaveValue("100,00");
  });

  describe("las notas", () => {
    const conFacturas: Busqueda = () => Promise.resolve({ error: null, facturas: [FACTURA] });

    it("una nota de crédito busca la factura, la elige y hereda punto y letra; muestra lo que se puede acreditar; la factura viaja con el pedido", async () => {
      const accion = vi.fn<Accion>(guardada);
      await render(cargar(accion, DATOS, conFacturas));
      await userEvent.click(page.getByRole("radio", { name: "Nota de crédito" }));
      await expect.element(page.getByLabelText("Factura que corrige")).toBeVisible();
      await expect
        .element(page.getByRole("radio", { name: /Factura B 00007-00000430 · Ana Pérez/ }))
        .toBeVisible();
      expect(document.body.textContent).not.toContain("Se puede acreditar todavía");
      expect(page.getByRole("button", { name: "Guardar" }).element()).toBeDisabled();
      await userEvent.click(page.getByRole("radio", { name: /Factura B 00007-00000430/ }));
      await expect.element(page.getByLabelText("Letra")).toHaveValue("B");
      const letras = page.getByLabelText("Letra").element().querySelectorAll("option");
      expect([...letras].map((o) => o.textContent)).toEqual(["B"]);
      expect(document.body.textContent).toContain("Se puede acreditar todavía: $ 605,00");
      await userEvent.fill(page.getByLabelText("Número"), "12");
      await userEvent.fill(page.getByLabelText("Importe con IVA"), "605,00");
      await userEvent.selectOptions(page.getByLabelText("Medio de pago"), "PENDIENTE");
      tocar(page.getByRole("button", { name: "Guardar" }));
      await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
      const datos = accion.mock.calls[0]?.[1] as FormData;
      expect(datos.get("clase")).toBe("NOTA_CREDITO");
      expect(datos.get("letra")).toBe("B");
      expect(datos.get("factura")).toBe(FACTURA.id);
      expect(datos.get("punto")).toBe(PUNTO);
      expect(datos.get("total")).toBe("605.00");
    });

    it("la nota de débito no muestra el saldo y se puede guardar sin factura; volver a «Factura» suelta la elegida", async () => {
      await render(cargar(guardada, DATOS, conFacturas));
      await userEvent.click(page.getByRole("radio", { name: "Nota de débito" }));
      await userEvent.click(page.getByRole("radio", { name: /Factura B 00007-00000430/ }));
      expect(document.body.textContent).not.toContain("Se puede acreditar todavía");
      await userEvent.click(page.getByRole("radio", { name: "Factura" }));
      expect(page.getByLabelText("Factura que corrige").elements()).toHaveLength(0);
      const letras = page.getByLabelText("Letra").element().querySelectorAll("option");
      // Sin factura elegida vuelven las letras que el emisor permite; la elegida antes sigue puesta.
      expect([...letras].map((o) => o.textContent)).toEqual(["A", "B"]);
    });

    it("un error de la búsqueda sale con el genérico y no ofrece facturas", async () => {
      await render(
        cargar(guardada, DATOS, () => Promise.resolve({ error: GENERICO, facturas: [] })),
      );
      await userEvent.click(page.getByRole("radio", { name: "Nota de crédito" }));
      await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
      expect(page.getByRole("radio", { name: /Factura B/ }).elements()).toHaveLength(0);
    });
  });
});
