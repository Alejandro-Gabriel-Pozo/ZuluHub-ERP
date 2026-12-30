import { errorDeCodigo } from "../../../../../../src/capacidades/experiencia/respuesta";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import type { Respuesta } from "../../../../../../src/capacidades/experiencia/respuesta";
import {
  avisaAlSalir,
  restaurarConexion,
  tocar,
  violacionesDeAccesibilidad,
} from "../../../pruebas/ayudas";
import { PantallaDeNuevaCompra } from "../nueva/PantallaDeNuevaCompra.cliente";
import { textosDeNuevaCompra } from "../nueva/textos-de-nueva-compra";
import { PantallaDeDetalleDeOrden } from "./PantallaDeDetalleDeOrden";
import { PantallaDeListaDeOrdenes } from "./PantallaDeListaDeOrdenes";
import {
  PantallaDeNuevaOrden,
  type PropsDePantallaDeNuevaOrden,
} from "./PantallaDeNuevaOrden.cliente";
import {
  cargaDeRecibirContraLaOrden,
  type FichaDeOrdenParaLaPantalla,
  type ListaDeOrdenesParaLaPantalla,
} from "./modelo-de-ordenes";
import type { ResultadoDeLaOrden } from "./resultado-de-orden";
import { textosDeOrdenes } from "./textos-de-ordenes";
import { PUNTOS_DE_VENTA_FALSOS } from "../puntos-de-venta-falsos";

// La hoja de anular vuelve a leer la ficha tras un rechazo (`router.refresh`): fuera de la app no hay router.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

/**
 * «Órdenes de compra» en Chromium (N4; maqueta `orden.html`): la lista con su estado y cuánto llegó, el detalle (lo pedido y lo recibido, sin precios para quien no ve costos), «Pedir», «Anular» y «Recibir» según
 * el estado y el permiso, y el formulario de «Nueva orden» con su envío idempotente por intento (un borrador aunque se toque dos veces o se corte la red). «Recibir contra una orden» es el formulario de recibir con
 * el proveedor fijo y lo que falta recibir, con sus vínculos por posición.
 */

const ID = "9c9c9c9c-1111-4222-8333-444444444444";
const ID_PROVEEDOR = "7b7b7b7b-1111-4222-8333-444444444444";
const ID_PRODUCTO = "0b0b0b0b-1111-4222-8333-444444444444";
const SUCURSAL = "5a5a5a5a-1111-4222-8333-444444444444";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const GENERICO = {
  codigo: "COMPRAS_ACCION_NO_PERMITIDA",
  clave: "compras.error.sin_permiso",
  presentacion: "AVISO",
} as const;
const textos = textosDeOrdenes();
const TODO = { crear: true, pedir: true, anular: true, recibir: true };

const FICHA: FichaDeOrdenParaLaPantalla = {
  ordenId: ID,
  numero: 12,
  proveedor: "Distribuidora Central",
  sucursalDestino: "Sucursal Centro",
  entrega: "2026-12-05",
  estado: "PEDIDA",
  cobertura: "RECIBIDA_PARCIAL",
  lineas: [
    {
      numero: 1,
      producto: "Harina 000",
      unidad: "KILOGRAMO",
      cantidadPedida: "10.0000",
      cantidadRecibida: "4.0000",
      precio: "1250.000000",
    },
    {
      numero: 2,
      producto: "Aceite",
      unidad: "LITRO",
      cantidadPedida: "5.0000",
      cantidadRecibida: "0.0000",
      precio: null,
    },
  ],
};
const BORRADOR: FichaDeOrdenParaLaPantalla = {
  ...FICHA,
  numero: null,
  estado: "BORRADOR",
  cobertura: "SIN_RECIBIR",
  lineas: FICHA.lineas.map((l) => ({ ...l, cantidadRecibida: null })),
};

afterEach(async () => {
  restaurarConexion();
  await page.viewport(390, 844);
});

const hecho = (): Promise<ResultadoDeLaOrden> =>
  Promise.resolve({ estado: "HECHO", ruta: "/compras/ordenes/otra" });
const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });

const detalle = (
  extra: Partial<Parameters<typeof PantallaDeDetalleDeOrden>[0]> = {},
  pedir = vi.fn(hecho),
) => (
  <PantallaDeDetalleDeOrden
    ficha={FICHA}
    textos={textos}
    acciones={TODO}
    accionDePedir={pedir}
    accionDeAnular={vi.fn(hecho)}
    {...extra}
  />
);

describe("el detalle de una orden", () => {
  it("una orden pedida muestra el estado, cuánto llegó (calculado), el proveedor, el destino, la entrega y por línea lo pedido y lo recibido con precio o «Sin precio»", async () => {
    await render(detalle());
    await expect.element(page.getByText("Pedida", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Recibida parcial", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Distribuidora Central")).toBeVisible();
    await expect.element(page.getByText("Sucursal Centro")).toBeVisible();
    await expect.element(page.getByText("05/12/2026")).toBeVisible();
    await expect.element(page.getByText(/Pedido: 10 Kilogramo/)).toBeVisible();
    await expect.element(page.getByText(/Recibido: 4 Kilogramo/)).toBeVisible();
    await expect.element(page.getByText("$ 1.250,00")).toBeVisible();
    await expect.element(page.getByText("Sin precio", { exact: true })).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("quien no ve costos (el servidor no manda el precio) ve la orden sin precios ni importes", async () => {
    await render(
      detalle({
        ficha: {
          ...FICHA,
          lineas: FICHA.lineas.map((l) => ({
            numero: l.numero,
            producto: l.producto,
            unidad: l.unidad,
            cantidadPedida: l.cantidadPedida,
            cantidadRecibida: l.cantidadRecibida,
          })),
        },
      }),
    );
    await expect.element(page.getByText(/Pedido: 10 Kilogramo/)).toBeVisible();
    expect(document.body.textContent).not.toContain("$");
    expect(document.body.textContent).not.toContain("Sin precio");
  });

  it("un borrador ofrece «Pedir» y «Anular», sin número ni «Recibir» ni lo recibido", async () => {
    await render(detalle({ ficha: BORRADOR }));
    await expect.element(page.getByText("Borrador", { exact: true }).first()).toBeVisible();
    await expect.element(boton("Pedir")).toBeVisible();
    await expect.element(boton("Anular")).toBeVisible();
    await expect.element(page.getByRole("link", { name: "Recibir" })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain("Recibido:");
    expect(document.body.textContent).not.toContain("Sin recibir");
  });

  it("una orden pedida no se edita ni se vuelve a pedir: ofrece «Anular» y «Recibir» (enlace a recibir con la orden), no «Pedir»", async () => {
    await render(detalle());
    await expect.element(boton("Pedir")).not.toBeInTheDocument();
    await expect.element(boton("Anular")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Recibir" }))
      .toHaveAttribute("href", `/compras/recepciones/recibir?orden=${ID}`);
  });

  it("una orden recibida por completo, cerrada o anulada no ofrece «Recibir»; cerrada y anulada tampoco «Anular» ni «Pedir»", async () => {
    const { unmount } = await render(detalle({ ficha: { ...FICHA, cobertura: "RECIBIDA" } }));
    await expect.element(page.getByRole("link", { name: "Recibir" })).not.toBeInTheDocument();
    await expect.element(boton("Anular")).toBeVisible();
    await unmount();
    for (const estado of ["CERRADA", "ANULADA"] as const) {
      const { unmount: cerrar } = await render(detalle({ ficha: { ...FICHA, estado } }));
      await expect.element(boton("Anular")).not.toBeInTheDocument();
      await expect.element(boton("Pedir")).not.toBeInTheDocument();
      await expect.element(page.getByRole("link", { name: "Recibir" })).not.toBeInTheDocument();
      await cerrar();
    }
  });

  it("el operador (sin permisos de escribir) solo mira: ningún botón; el que recibe ve «Recibir» aunque no pueda anular", async () => {
    const { unmount } = await render(
      detalle({ acciones: { crear: false, pedir: false, anular: false, recibir: false } }),
    );
    await expect.element(boton("Anular")).not.toBeInTheDocument();
    await expect.element(boton("Pedir")).not.toBeInTheDocument();
    await expect.element(page.getByRole("link", { name: "Recibir" })).not.toBeInTheDocument();
    await unmount();
    await render(
      detalle({ acciones: { crear: false, pedir: false, anular: false, recibir: true } }),
    );
    await expect.element(page.getByRole("link", { name: "Recibir" })).toBeVisible();
    await expect.element(boton("Anular")).not.toBeInTheDocument();
  });

  it("un doble toque en «Pedir» (con el botón ya apagado) manda UN solo pedido", async () => {
    let terminar: () => void = () => undefined;
    const accion = vi.fn(async (): Promise<ResultadoDeLaOrden> => {
      await new Promise<void>((r) => {
        terminar = r;
      });
      return { estado: "INICIAL" };
    });
    await render(detalle({ ficha: BORRADOR }, accion));
    const pedir = boton("Pedir");
    tocar(pedir);
    await expect.element(pedir).toHaveAttribute("aria-busy", "true");
    tocar(pedir);
    tocar(pedir);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    terminar();
    await expect.element(boton("Pedir")).not.toHaveAttribute("aria-busy", "true");
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("«Anular» abre una hoja que pide el motivo; «Anular» de la hoja queda apagado sin motivo", async () => {
    await render(detalle());
    await userEvent.click(boton("Anular"));
    const anular = page.getByRole("dialog").getByRole("button", { name: "Anular", exact: true });
    await expect.element(anular).toBeDisabled();
    await userEvent.type(page.getByLabelText("Motivo"), "Se pidió dos veces");
    await expect.element(anular).toBeEnabled();
  });

  it("un rechazo del servidor al pedir se muestra como el genérico y la pantalla no navega", async () => {
    const accion = vi.fn((): Promise<ResultadoDeLaOrden> =>
      Promise.resolve({ estado: "ERROR", error: GENERICO }),
    );
    await render(detalle({ ficha: BORRADOR }, accion));
    tocar(boton("Pedir"));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(boton("Pedir")).toBeEnabled();
  });
});

describe("la lista de órdenes", () => {
  const LISTA: ListaDeOrdenesParaLaPantalla = {
    ordenes: [
      {
        ordenId: ID,
        numero: 12,
        proveedor: "Distribuidora Central",
        sucursalDestino: null,
        entrega: "2026-12-05",
        estado: "PEDIDA",
        cobertura: "RECIBIDA_PARCIAL",
      },
      {
        ordenId: "1a1a1a1a-1111-4222-8333-444444444444",
        numero: null,
        proveedor: null,
        sucursalDestino: null,
        entrega: null,
        estado: "BORRADOR",
        cobertura: "SIN_RECIBIR",
      },
    ],
    siguiente: "2026-11-21 10:00:00+00|1a1a1a1a-1111-4222-8333-444444444444",
  };

  it("cada fila es un enlace al detalle con el estado y cuánto llegó en texto; un borrador no tiene número; hay «Nueva orden» y página siguiente", async () => {
    await render(<PantallaDeListaDeOrdenes lista={LISTA} textos={textos} puedeCrear />);
    await expect
      .element(
        page.getByRole("link", {
          name: /Orden 12 · Distribuidora Central, Pedida · Recibida parcial · Entrega prevista 05\/12\/2026/,
        }),
      )
      .toHaveAttribute("href", `/compras/ordenes/${ID}`);
    await expect.element(page.getByRole("link", { name: /Borrador · —, Borrador/ })).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Nueva orden" }))
      .toHaveAttribute("href", "/compras/ordenes/nueva");
    await expect.element(page.getByRole("link", { name: "Página siguiente" })).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("sin permiso de crear no hay «Nueva orden»; sin filas dice «Sin resultados»", async () => {
    await render(
      <PantallaDeListaDeOrdenes lista={{ ordenes: [], siguiente: null }} textos={textos} />,
    );
    await expect.element(page.getByText("Sin resultados")).toBeVisible();
    await expect.element(page.getByRole("link", { name: "Nueva orden" })).not.toBeInTheDocument();
  });
});

const HARINA = { productoId: ID_PRODUCTO, nombre: "Harina 000", unidadBase: "KILOGRAMO" };

function servidorFalso(
  respuesta: (n: number) => Promise<Respuesta<{ ordenId: string; yaExistia: boolean }>> = () =>
    Promise.resolve({ ok: true, dato: { ordenId: ID, yaExistia: false } }),
) {
  const pedidos: Record<string, unknown>[] = [];
  const props: Pick<
    PropsDePantallaDeNuevaOrden,
    "buscarProductos" | "buscarProveedores" | "crear"
  > = {
    buscarProductos: (texto) =>
      Promise.resolve({
        ok: true,
        dato: {
          productos: texto.toLowerCase().includes("harina")
            ? [{ ...HARINA, clase: "MATERIA_PRIMA", presentaciones: [] }]
            : [],
        },
      }),
    buscarProveedores: (texto) =>
      Promise.resolve({
        ok: true,
        dato: texto.toLowerCase().includes("distri")
          ? [{ id: ID_PROVEEDOR, nombre: "Distribuidora Central", tieneCuit: true }]
          : [],
      }),
    crear: (pedido) => {
      pedidos.push(pedido as Record<string, unknown>);
      return respuesta(pedidos.length);
    },
  };
  return { props, pedidos };
}

const nueva = (
  servidor: ReturnType<typeof servidorFalso>,
  extra: Partial<PropsDePantallaDeNuevaOrden> = {},
) => (
  <PantallaDeNuevaOrden
    textos={textos}
    {...servidor.props}
    sucursales={[{ id: SUCURSAL, nombre: "Sucursal Centro" }]}
    sucursalInicial={SUCURSAL}
    esperaDeLaLecturaMs={10}
    irA={() => undefined}
    {...extra}
  />
);

async function cargarLaOrden(cantidad = "10", precio = "") {
  await userEvent.type(page.getByRole("combobox", { name: "Proveedor" }), "distri");
  await userEvent.click(page.getByRole("option", { name: /Distribuidora Central/ }));
  await userEvent.type(page.getByRole("combobox", { name: "Agregar producto" }), "harina");
  await userEvent.click(page.getByRole("option", { name: /Harina 000/ }));
  await userEvent.type(page.getByLabelText(/^Cantidad/), cantidad);
  if (precio !== "") await userEvent.type(page.getByLabelText("Precio", { exact: true }), precio);
}

describe("Nueva orden", () => {
  it("avisa al salir con datos; recién abierta (con su sucursal puesta) no; guardada, se apaga antes de ir al detalle", async () => {
    const avisabaAlSalir: boolean[] = [];
    await render(nueva(servidorFalso(), { irA: () => avisabaAlSalir.push(avisaAlSalir()) }));
    expect(avisaAlSalir()).toBe(false);
    await cargarLaOrden();
    expect(avisaAlSalir()).toBe(true);
    tocar(boton("Guardar"));
    await vi.waitFor(() => expect(avisabaAlSalir).toEqual([false]));
  });

  it.each([
    [
      "el rechazo del servidor",
      errorDeCodigo("COMPRAS_ACCION_NO_PERMITIDA"),
      "Esta acción no está permitida",
    ],
    [
      "el resultado incierto",
      { presentacion: "INESPERADO", codigo: "ERROR_INTERNO", referencia: "PD-1" },
      "PD-1",
    ],
  ])("con %s sigue avisando y no navega", async (_caso, error, seVe) => {
    const irA = vi.fn();
    const servidor = servidorFalso(() =>
      Promise.resolve({ ok: false, error } as Awaited<
        ReturnType<PropsDePantallaDeNuevaOrden["crear"]>
      >),
    );
    await render(nueva(servidor, { irA }));
    await cargarLaOrden();
    tocar(boton("Guardar"));
    await expect.element(page.getByText(seVe)).toBeVisible();
    expect(avisaAlSalir()).toBe(true);
    expect(irA).not.toHaveBeenCalled();
  });

  it("sin proveedor ni líneas «Guardar» está apagado; con proveedor, una línea y su cantidad se enciende", async () => {
    await render(nueva(servidorFalso()));
    await expect.element(boton("Guardar")).toBeDisabled();
    await cargarLaOrden();
    await expect.element(boton("Guardar")).toBeEnabled();
    await expect.element(page.getByLabelText("Sucursal de destino")).toHaveValue(SUCURSAL);
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("guarda el borrador con texto decimal (nunca number), el destino elegido, la entrega y «sin precio» como null; la clave es un UUID", async () => {
    const servidor = servidorFalso();
    const irA = vi.fn();
    await render(nueva(servidor, { irA }));
    await cargarLaOrden("10");
    await userEvent.fill(page.getByLabelText("Entrega prevista"), "2026-12-10");
    tocar(boton("Guardar"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    const pedido = servidor.pedidos[0] as Record<string, unknown>;
    expect(pedido["clave"]).toMatch(UUID);
    expect(pedido).toMatchObject({
      proveedorId: ID_PROVEEDOR,
      sucursalId: SUCURSAL,
      entrega: "2026-12-10",
      lineas: [{ productoId: ID_PRODUCTO, cantidad: "10", precio: null }],
    });
    await vi.waitFor(() => expect(irA).toHaveBeenCalledWith(`/compras/ordenes/${ID}`));
  });

  it("con precio lo manda como texto decimal; sin sucursal elegida manda null (nunca «todas»)", async () => {
    const servidor = servidorFalso();
    await render(nueva(servidor));
    await cargarLaOrden("2", "1250");
    await userEvent.selectOptions(page.getByLabelText("Sucursal de destino"), "");
    tocar(boton("Guardar"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    expect(servidor.pedidos[0]).toMatchObject({
      sucursalId: null,
      lineas: [{ cantidad: "2", precio: "1250.00" }],
    });
  });

  it("un doble toque en «Guardar» manda UN solo pedido, y un reintento tras un corte repite la MISMA clave y el MISMO contenido", async () => {
    let liberar: () => void = () => undefined;
    const servidor = servidorFalso(
      (n) =>
        new Promise((resolver) => {
          if (n === 1) {
            liberar = () =>
              resolver({ ok: false, error: { ...GENERICO, presentacion: "INESPERADO" } });
          } else {
            resolver({ ok: true, dato: { ordenId: ID, yaExistia: true } });
          }
        }),
    );
    await render(nueva(servidor));
    await cargarLaOrden();
    const guardar = boton("Guardar");
    tocar(guardar);
    tocar(guardar);
    tocar(guardar);
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    liberar();
    // El resultado inesperado deja el intento «incierto»: se reintenta con la misma clave y el mismo pedido.
    await vi.waitFor(() => expect(servidor.pedidos.length).toBeGreaterThanOrEqual(2), {
      timeout: 15_000,
    });
    const [primero, segundo] = servidor.pedidos;
    expect(segundo).toEqual(primero);
  });

  it("un rechazo del servidor se muestra como el genérico y lo escrito se conserva", async () => {
    const servidor = servidorFalso(() => Promise.resolve({ ok: false, error: GENERICO }));
    await render(nueva(servidor));
    await cargarLaOrden("7");
    tocar(boton("Guardar"));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(page.getByLabelText(/^Cantidad/)).toHaveValue("7");
  });

  it("«Quitar» saca la línea; un producto ya agregado no se ofrece otra vez", async () => {
    await render(nueva(servidorFalso()));
    await cargarLaOrden();
    await userEvent.type(page.getByRole("combobox", { name: "Agregar producto" }), "harina");
    await expect.element(page.getByText("Sin resultados")).toBeVisible();
    await userEvent.click(boton("Quitar"));
    expect(page.getByLabelText(/^Cantidad/).elements()).toHaveLength(0);
    await expect.element(boton("Guardar")).toBeDisabled();
  });
});

describe("Recibir contra una orden", () => {
  const ORDEN = {
    ordenId: ID,
    proveedorId: ID_PROVEEDOR,
    proveedor: "Distribuidora Central",
    lineas: [
      {
        lineaDeOrden: 1,
        productoId: ID_PRODUCTO,
        producto: "Harina 000",
        unidad: "KILOGRAMO",
        pendiente: "6",
      },
      {
        lineaDeOrden: 3,
        productoId: "0c0c0c0c-1111-4222-8333-444444444444",
        producto: "Aceite",
        unidad: "LITRO",
        pendiente: "2.5",
      },
    ],
  };

  function pantallaDeRecibir(
    registrar: (p: unknown) => Promise<Respuesta<{ recepcionId: string; yaExistia: boolean }>>,
    irA: () => void = () => undefined,
  ) {
    return (
      <PantallaDeNuevaCompra
        puntosDeVenta={PUNTOS_DE_VENTA_FALSOS}
        hoy="2026-10-11"
        modo="RECEPCION"
        textos={textosDeNuevaCompra()}
        buscarProductos={() => Promise.resolve({ ok: true, dato: { productos: [] } })}
        buscarProveedores={() =>
          Promise.resolve({ ok: true, dato: { proveedores: [], hayMas: false } })
        }
        cotizar={() => Promise.resolve({ ok: true, dato: { total: null, renglones: [] } })}
        registrar={registrar}
        agregarProveedor={() =>
          Promise.resolve({ ok: true, dato: { estado: "GUARDADA", parteId: ID_PROVEEDOR } })
        }
        puedeAgregarProveedor
        depositos={[]}
        contraOrden={cargaDeRecibirContraLaOrden(ORDEN)}
        esperaDeLaLecturaMs={10}
        irA={irA}
      />
    );
  }

  it("viene con el proveedor fijo (sin «Agregar proveedor») y un renglón por línea con lo que falta recibir", async () => {
    await render(
      pantallaDeRecibir(() =>
        Promise.resolve({ ok: true, dato: { recepcionId: ID, yaExistia: false } }),
      ),
    );
    await expect
      .element(page.getByRole("combobox", { name: "Proveedor" }))
      .toHaveValue("Distribuidora Central");
    await expect.element(page.getByRole("combobox", { name: "Proveedor" })).toBeDisabled();
    expect(page.getByRole("button", { name: "Agregar proveedor" }).elements()).toHaveLength(0);
    const cantidades = page.getByLabelText("Cantidad").elements() as HTMLInputElement[];
    expect(cantidades.map((c) => c.value)).toEqual(["6", "2,5"]);
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("lo precargado de la orden no avisa al salir; cambiar una cantidad sí, volver a la de la orden no, y recibida se apaga antes de salir", async () => {
    const avisabaAlSalir: boolean[] = [];
    await render(
      pantallaDeRecibir(
        () => Promise.resolve({ ok: true, dato: { recepcionId: ID, yaExistia: false } }),
        () => avisabaAlSalir.push(avisaAlSalir()),
      ),
    );
    const primera = page.getByLabelText("Cantidad").first();
    await expect.element(primera).toHaveValue("6");
    expect(avisaAlSalir()).toBe(false);
    await userEvent.fill(primera, "4");
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(true));
    await userEvent.fill(primera, "6");
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(false));
    await userEvent.fill(primera, "4");
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(true));
    tocar(boton("Recibir"));
    await vi.waitFor(() => expect(avisabaAlSalir).toEqual([false]));
  });

  it("al recibir manda los vínculos por posición con la línea de la orden y la cantidad editada; sin precio", async () => {
    const pedidos: Record<string, unknown>[] = [];
    await render(
      pantallaDeRecibir((p) => {
        pedidos.push(p as Record<string, unknown>);
        return Promise.resolve({ ok: true, dato: { recepcionId: ID, yaExistia: false } });
      }),
    );
    const primera = page.getByLabelText("Cantidad").first();
    await userEvent.clear(primera);
    await userEvent.type(primera, "4");
    tocar(boton("Recibir"));
    await vi.waitFor(() => expect(pedidos).toHaveLength(1));
    expect(pedidos[0]).toMatchObject({
      proveedorId: ID_PROVEEDOR,
      renglones: [
        { productoId: ID_PRODUCTO, unidadDeCompraId: "KILOGRAMO", cantidad: "4" },
        { unidadDeCompraId: "LITRO", cantidad: "2.5" },
      ],
      contraOrden: [
        { linea: 1, ordenId: ID, lineaDeOrden: 1 },
        { linea: 2, ordenId: ID, lineaDeOrden: 3 },
      ],
    });
    expect(JSON.stringify(pedidos[0])).not.toContain("precio");
  });
});

describe("Nueva orden: el buscador de producto con el campo vacío", () => {
  it("se abre al tocarlo y avisa que hay más", async () => {
    const HAY = {
      productoId: "3e3e3e3e-1111-4222-8333-444444444444",
      nombre: "Azúcar",
      unidadBase: "GRAMO",
      clase: "MATERIA_PRIMA",
      presentaciones: [],
    };
    await render(
      <PantallaDeNuevaOrden
        textos={textos}
        {...servidorFalso().props}
        buscarProductos={() =>
          Promise.resolve({ ok: true, dato: { productos: [HAY], hayMas: true } })
        }
        sucursales={[{ id: SUCURSAL, nombre: "Sucursal Centro" }]}
        sucursalInicial={SUCURSAL}
        esperaDeLaLecturaMs={10}
      />,
    );
    await userEvent.click(page.getByRole("combobox", { name: "Agregar producto" }));
    await expect.element(page.getByRole("option", { name: /Azúcar/ })).toBeVisible();
    await expect.element(page.getByText("Escribí para ver más")).toBeVisible();
  });
});
