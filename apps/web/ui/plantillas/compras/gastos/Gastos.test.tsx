import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import type { Respuesta } from "../../../../../../src/capacidades/experiencia/respuesta";
import { restaurarConexion, tocar, violacionesDeAccesibilidad } from "../../../pruebas/ayudas";
import { textosDeNuevaCompra } from "../nueva/textos-de-nueva-compra";
import { PantallaDeFichaDeGasto } from "./PantallaDeFichaDeGasto";
import { PantallaDeListaDeGastos } from "./PantallaDeListaDeGastos";
import { PantallaDeNuevoGasto } from "./PantallaDeNuevoGasto.cliente";
import type { FichaDeGastoParaLaPantalla, ListaDeGastosParaLaPantalla } from "./modelo-de-gastos";
import { textosDeGastos } from "./textos-de-gastos";

/**
 * «Gastos» en Chromium (Compras GS-2): la lista con su estado, rubro, período y total (sin importes si no hay `costos.ver`), la ficha con los renglones y la imputación por sucursal, y «Nuevo gasto»: el botón
 * apagado hasta que el gasto está completo, una fila de porcentaje por sucursal, lo que viaja al servidor (solo lo declarado, con la misma clave en todo el intento), el doble toque (UN pedido) y el rechazo del
 * servidor tal cual. Sin violaciones de accesibilidad (axe).
 */
afterEach(() => {
  restaurarConexion();
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ID = "5d5d5d5d-1111-4222-8333-444444444444";
const ID_OTRO = "6e6e6e6e-1111-4222-8333-444444444444";
const ID_PROVEEDOR = "7b7b7b7b-1111-4222-8333-444444444444";
const RUBRO_LUZ = "8a8a8a8a-1111-4222-8333-444444444444";
const RUBRO_GAS = "8b8b8b8b-1111-4222-8333-444444444444";
const CENTRO = "9c9c9c9c-1111-4222-8333-444444444444";
const NORTE = "9d9d9d9d-1111-4222-8333-444444444444";

const textos = textosDeGastos();

const LISTA: ListaDeGastosParaLaPantalla = {
  gastos: [
    {
      comprobanteId: ID,
      proveedor: "Edenor",
      tipo: "FACTURA_A",
      puntoDeVenta: 4,
      numero: 5678,
      fechaNegocio: "2026-11-24",
      periodo: "2026-10-01",
      rubros: ["Electricidad", "Gas"],
      totalSegunFactura: "12100.00",
      estado: "A_PAGAR",
    },
    {
      comprobanteId: ID_OTRO,
      proveedor: null,
      tipo: null,
      puntoDeVenta: null,
      numero: null,
      fechaNegocio: "2026-11-01",
      periodo: null,
      rubros: [],
      totalSegunFactura: null,
      estado: "ANULADO",
    },
  ],
  siguiente: `2026-11-01|${ID_OTRO}`,
};

describe("Lista de gastos", () => {
  it("cada fila es un enlace a su ficha con el estado, el rubro, el período, la fecha y el total; sin datos legibles dice «—»; hay «Nuevo gasto» y página siguiente", async () => {
    await render(<PantallaDeListaDeGastos lista={LISTA} textos={textos} puedeRegistrar />);
    const fila = page.getByRole("link", {
      name: /Factura A 00004-00005678 · Edenor, A pagar · Electricidad, Gas · 10\/2026 · 24\/11\/2026 · \$ 12\.100,00/,
    });
    await expect.element(fila).toHaveAttribute("href", `/compras/gastos/${ID}`);
    await expect
      .element(page.getByRole("link", { name: /— · —, Anulado · — · — · 01\/11\/2026/ }))
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Nuevo gasto" }))
      .toHaveAttribute("href", "/compras/gastos/nuevo");
    await expect.element(page.getByRole("link", { name: "Página siguiente" })).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("sin permiso de registrar no hay «Nuevo gasto»; sin filas dice «Sin resultados»", async () => {
    await render(
      <PantallaDeListaDeGastos lista={{ gastos: [], siguiente: null }} textos={textos} />,
    );
    await expect.element(page.getByText("Sin resultados")).toBeVisible();
    await expect.element(page.getByRole("link", { name: "Nuevo gasto" })).not.toBeInTheDocument();
  });
});

const FICHA: FichaDeGastoParaLaPantalla = {
  comprobanteId: ID,
  proveedor: "Edenor",
  tipo: "FACTURA_A",
  puntoDeVenta: 4,
  numero: 5678,
  fechaDelComprobante: "2026-10-15",
  fechaDeVencimientoDePago: "2026-11-15",
  periodo: "2026-10-01",
  estado: "A_PAGAR",
  renglones: [
    {
      numero: 1,
      rubro: "Electricidad",
      alicuota: "21",
      netoDeLinea: "10000.00",
      ivaDeLinea: "2100.00",
    },
  ],
  imputaciones: [
    { sucursalId: CENTRO, porcentaje: "60.00", importe: "7260.00" },
    { sucursalId: NORTE, porcentaje: "40.00", importe: "4840.00" },
    { sucursalId: null, porcentaje: "0.01", importe: "0.00" },
  ],
  totales: { totalCalculado: "12100.00", totalSegunFactura: "12100.00" },
};
const SUCURSALES = [
  { id: CENTRO, nombre: "Casa central" },
  { id: NORTE, nombre: "Norte" },
];

describe("Ficha de un gasto", () => {
  const ficha = (
    cambios: Partial<FichaDeGastoParaLaPantalla> = {},
    repetidoDe: string | null = null,
  ) => (
    <PantallaDeFichaDeGasto
      ficha={{ ...FICHA, ...cambios }}
      textos={textos}
      deLaFactura={textosDeNuevaCompra()}
      sucursales={SUCURSALES}
      repetidoDe={repetidoDe}
    />
  );

  it("muestra el proveedor, el estado, el rubro con su IVA y la imputación por sucursal con su importe; «sin sucursal» con su etiqueta", async () => {
    await render(ficha());
    await expect.element(page.getByText("A pagar")).toBeVisible();
    await expect.element(page.getByText("Electricidad")).toBeVisible();
    await expect.element(page.getByText("Casa central · 60.00 % · $ 7.260,00")).toBeVisible();
    await expect.element(page.getByText("Norte · 40.00 % · $ 4.840,00")).toBeVisible();
    await expect
      .element(page.getByText("Sin sucursal (administración central) · 0.01 % · $ 0,00"))
      .toBeVisible();
    await expect.element(page.getByText("$ 12.100,00")).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("sin costos.ver no hay ningún importe: ni el total, ni el neto, ni lo que carga cada sucursal", async () => {
    await render(
      ficha({
        totales: null,
        renglones: [
          { numero: 1, rubro: "Electricidad", alicuota: "21", netoDeLinea: null, ivaDeLinea: null },
        ],
        imputaciones: [{ sucursalId: CENTRO, porcentaje: "100.00", importe: null }],
      }),
    );
    expect(document.body.textContent).not.toContain("$");
    await expect.element(page.getByText("Casa central · 100.00 %")).toBeVisible();
  });

  it("un gasto anulado lo dice; el aviso de un gasto parecido es un enlace al primero y no bloquea nada", async () => {
    await render(ficha({ estado: "ANULADO" }, ID_OTRO));
    await expect.element(page.getByText("Anulado")).toBeVisible();
    await expect
      .element(
        page.getByRole("link", {
          name: "Ya hay un gasto del mismo proveedor por el mismo importe en los últimos 7 días",
        }),
      )
      .toHaveAttribute("href", `/compras/gastos/${ID_OTRO}`);
  });
});

describe("Nuevo gasto", () => {
  function servidorFalso(
    respuesta: () => Promise<
      Respuesta<{ comprobanteId: string; yaExistia: boolean; repetidoDe: string | null }>
    > = () =>
      Promise.resolve({
        ok: true,
        dato: { comprobanteId: ID, yaExistia: false, repetidoDe: null },
      }),
  ) {
    const pedidos: Record<string, unknown>[] = [];
    const cotizadas: unknown[] = [];
    return {
      pedidos,
      cotizadas,
      registrar: (pedido: unknown) => {
        pedidos.push(pedido as Record<string, unknown>);
        return respuesta();
      },
      buscarProveedores: (texto: string) =>
        Promise.resolve({
          ok: true as const,
          dato: texto.toLowerCase().includes("edenor")
            ? [{ id: ID_PROVEEDOR, nombre: "Edenor", tieneCuit: true }]
            : [],
        }),
      cotizarGasto: (gasto: unknown) => {
        cotizadas.push(gasto);
        return Promise.resolve({
          ok: true as const,
          dato: {
            lineas: [{ netoDeLinea: "10000.00", ivaDeLinea: "2100.00" }],
            totalCalculado: "12100.00",
            totalSegunFactura: "12100.00",
            totalCoincide: true,
          },
        });
      },
    };
  }
  const agregarProveedor = () =>
    Promise.reject(new Error("no se agrega un proveedor en esta prueba"));
  const pantalla = (
    servidor: ReturnType<typeof servidorFalso>,
    extra: Partial<Parameters<typeof PantallaDeNuevoGasto>[0]> = {},
  ) => (
    <PantallaDeNuevoGasto
      textos={textosDeNuevaCompra()}
      deGastos={textos}
      rubros={[
        { id: RUBRO_LUZ, nombre: "Electricidad" },
        { id: RUBRO_GAS, nombre: "Gas" },
      ]}
      sucursales={SUCURSALES}
      buscarProveedores={servidor.buscarProveedores}
      agregarProveedor={agregarProveedor}
      puedeAgregarProveedor={false}
      cotizarGasto={servidor.cotizarGasto}
      registrar={servidor.registrar}
      esperaDeLaLecturaMs={10}
      irA={() => undefined}
      {...extra}
    />
  );
  const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });

  async function cargarElGasto() {
    await userEvent.type(page.getByRole("combobox", { name: "Proveedor" }), "edenor");
    await userEvent.click(page.getByRole("option", { name: /Edenor/ }));
    await userEvent.selectOptions(page.getByLabelText("Tipo"), "FACTURA_A");
    await userEvent.type(page.getByLabelText("Punto de venta"), "4");
    await userEvent.type(page.getByLabelText("Número"), "5678");
    await userEvent.fill(page.getByLabelText("Fecha de la factura"), "2026-10-15");
    await userEvent.selectOptions(page.getByLabelText("Rubro 1"), RUBRO_LUZ);
    await userEvent.type(page.getByLabelText("Neto de la línea"), "10000");
    await userEvent.type(page.getByLabelText("Total según la factura"), "12100");
    await userEvent.type(page.getByLabelText("Casa central"), "60");
    await userEvent.type(page.getByLabelText("Norte"), "40");
  }

  it("el botón «Guardar» está apagado hasta que el gasto está completo; hay una fila de porcentaje por sucursal más «Sin sucursal (administración central)» y no hay stock ni depósito", async () => {
    await render(pantalla(servidorFalso()));
    await expect.element(boton("Guardar")).toBeDisabled();
    await expect.element(page.getByLabelText("Casa central")).toBeVisible();
    await expect.element(page.getByLabelText("Norte")).toBeVisible();
    await expect
      .element(page.getByLabelText("Sin sucursal (administración central)"))
      .toBeVisible();
    await expect.element(page.getByLabelText("Depósito")).not.toBeInTheDocument();
    await cargarElGasto();
    await expect.element(boton("Guardar")).toBeEnabled();
  });

  it("el pedido lleva el rubro de cada renglón y la imputación de las sucursales escritas, solo lo declarado, y se cotiza con una línea de cantidad 1", async () => {
    const servidor = servidorFalso();
    await render(pantalla(servidor));
    await cargarElGasto();
    tocar(boton("Guardar"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    const pedido = servidor.pedidos[0] as { clave: string; gasto: Record<string, unknown> };
    expect(Object.keys(pedido).sort()).toEqual(["clave", "gasto", "proveedorId"]);
    expect(pedido.clave).toMatch(UUID);
    expect(pedido).toMatchObject({ proveedorId: ID_PROVEEDOR });
    expect(pedido.gasto).toMatchObject({
      tipo: "FACTURA_A",
      puntoDeVenta: "4",
      numero: "5678",
      fecha: "2026-10-15",
      periodo: null,
      renglones: [{ rubroId: RUBRO_LUZ, neto: "10000.00", alicuota: "21" }],
      totalSegunFactura: "12100.00",
      imputaciones: [
        { sucursalId: CENTRO, porcentaje: "60" },
        { sucursalId: NORTE, porcentaje: "40" },
      ],
    });
    expect(Object.keys(pedido.gasto)).not.toContain("sucursalId");
    expect(Object.keys(pedido.gasto)).not.toContain("empresaId");
    expect(servidor.cotizadas.at(-1)).toMatchObject({
      tipo: "FACTURA_A",
      lineas: [{ cantidadFacturada: "1", precioNeto: "10000.00", alicuota: "21" }],
    });
  });

  it("«Agregar rubro» suma otro renglón y «Quitar» lo saca; con un solo renglón no hay «Quitar»", async () => {
    await render(pantalla(servidorFalso()));
    expect(page.getByRole("button", { name: /^Quitar/ }).elements()).toHaveLength(0);
    await userEvent.click(boton("Agregar rubro"));
    expect(page.getByLabelText(/^Rubro \d$/).elements()).toHaveLength(2);
    expect(page.getByRole("button", { name: /^Quitar/ }).elements()).toHaveLength(2);
    await userEvent.click(page.getByRole("button", { name: "Quitar Rubro 2" }));
    expect(page.getByLabelText(/^Rubro \d$/).elements()).toHaveLength(1);
  });

  it("un doble toque es UN gasto, y al terminar abre la ficha del gasto", async () => {
    const servidor = servidorFalso(
      () =>
        new Promise((resolver) =>
          setTimeout(
            () =>
              resolver({
                ok: true,
                dato: { comprobanteId: ID, yaExistia: false, repetidoDe: null },
              }),
            60,
          ),
        ),
    );
    const irA = vi.fn();
    await render(pantalla(servidor, { irA }));
    await cargarElGasto();
    tocar(boton("Guardar"));
    tocar(boton("Guardar"));
    tocar(boton("Guardar"));
    await vi.waitFor(() => expect(irA).toHaveBeenCalledTimes(1));
    expect(irA).toHaveBeenCalledWith(`/compras/gastos/${ID}`);
    expect(servidor.pedidos).toHaveLength(1);
  });

  it("si ya había un gasto parecido, abre la ficha con el aviso que apunta al primero", async () => {
    const servidor = servidorFalso(() =>
      Promise.resolve({
        ok: true,
        dato: { comprobanteId: ID, yaExistia: false, repetidoDe: ID_OTRO },
      }),
    );
    const irA = vi.fn();
    await render(pantalla(servidor, { irA }));
    await cargarElGasto();
    tocar(boton("Guardar"));
    await vi.waitFor(() => expect(irA).toHaveBeenCalledTimes(1));
    expect(irA).toHaveBeenCalledWith(`/compras/gastos/${ID}?repetido=${ID_OTRO}`);
  });

  it("lo que rechaza el servidor se muestra tal cual (los porcentajes que no suman 100 dicen por qué) y no navega", async () => {
    const SUMA = {
      codigo: "COMPRAS_GASTO_IMPUTACION_INVALIDA",
      clave: "compras.gasto.suma_de_porcentajes",
      presentacion: "AVISO",
    } as never;
    const servidor = servidorFalso(() => Promise.resolve({ ok: false, error: SUMA }));
    const irA = vi.fn();
    await render(pantalla(servidor, { irA }));
    await cargarElGasto();
    tocar(boton("Guardar"));
    await expect.element(page.getByText("Los porcentajes tienen que sumar 100")).toBeVisible();
    expect(irA).not.toHaveBeenCalled();
  });

  it("cumple accesibilidad (axe) con el gasto cargado", async () => {
    await render(pantalla(servidorFalso()));
    await cargarElGasto();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });
});
