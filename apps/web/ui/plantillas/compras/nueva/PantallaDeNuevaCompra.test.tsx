import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../../src/capacidades/experiencia/respuesta";
import {
  restaurarConexion,
  simularConexion,
  avisaAlSalir,
  tocar,
  violacionesDeAccesibilidad,
} from "../../../pruebas/ayudas";
import {
  PantallaDeNuevaCompra,
  type PropsDePantallaDeNuevaCompra,
} from "./PantallaDeNuevaCompra.cliente";
import { textosDeNuevaCompra } from "./textos-de-nueva-compra";
import { PUNTOS_DE_VENTA_FALSOS } from "../puntos-de-venta-falsos";
import { ESPERA_ANTES_DE_CONFIRMAR_MS } from "../../../patrones/useEsperaTrasElAviso";
import { frenarElReloj, hasta, pasar } from "../../../pruebas/reloj-falso";

/**
 * «Nueva compra» en Chromium (Compras PR 6b): elegir proveedor, agregar productos, ver lo que calcula el servidor, el remito y «Comprar y recibir». El envío es idempotente por intento (una
 * compra y una entrada de stock aunque se toque dos veces o se corte la red): todos los envíos de un intento llevan la MISMA clave y el MISMO pedido.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ID_PROVEEDOR = "7b7b7b7b-1111-4222-8333-444444444444";
const ID_PRODUCTO = "0b0b0b0b-1111-4222-8333-444444444444";
const ID_COMPRA = "9c9c9c9c-1111-4222-8333-444444444444";
const BIFE = {
  productoId: ID_PRODUCTO,
  nombre: "Bife de chorizo",
  unidadBase: "KILOGRAMO",
  clase: "MATERIA_PRIMA",
  presentaciones: [],
};

afterEach(async () => {
  restaurarConexion();
  await page.viewport(390, 844);
});

type ProductoDelServidor = Readonly<{
  productoId: string;
  nombre: string;
  unidadBase: string;
  clase: string;
  presentaciones: readonly Readonly<{
    id: string;
    nombre: string;
    cantidad: string;
    dePesoVariable: boolean;
  }>[];
}>;

function servidorFalso(
  respuestaDeRegistrar: (
    n: number,
  ) => Promise<Respuesta<{ recepcionId: string; yaExistia: boolean }>> = () =>
    Promise.resolve({ ok: true, dato: { recepcionId: ID_COMPRA, yaExistia: false } }),
  catalogo: readonly ProductoDelServidor[] = [BIFE],
  /** Si el servidor dice que lo cotizado entra al stock (el producto controla stock); `false` = se compra pero no mueve existencias. */
  entraAlStock = true,
) {
  const pedidos: Record<string, unknown>[] = [];
  const cotizaciones: unknown[] = [];
  const props: Pick<
    PropsDePantallaDeNuevaCompra,
    "buscarProductos" | "buscarProveedores" | "cotizar" | "registrar" | "agregarProveedor"
  > = {
    buscarProductos: (texto) =>
      Promise.resolve({
        ok: true,
        dato: {
          productos: catalogo.filter(
            (p) => texto.trim() !== "" && p.nombre.toLowerCase().includes(texto.toLowerCase()),
          ),
        },
      }),
    buscarProveedores: (texto) =>
      Promise.resolve({
        ok: true,
        dato: {
          proveedores: texto.toLowerCase().includes("frigo")
            ? [{ id: ID_PROVEEDOR, nombre: "Frigorífico Norte", tieneCuit: true }]
            : [],
          hayMas: false,
        },
      }),
    cotizar: (renglones) => {
      cotizaciones.push(renglones);
      const lista = renglones as { productoId: string; precio: string | null }[];
      return Promise.resolve({
        ok: true,
        dato: {
          total: lista.some((r) => r.precio === null) ? null : "22000.00",
          renglones: lista.map((r) => ({
            productoId: r.productoId,
            cantidadEnStock: "2.0000",
            importe: r.precio === null ? null : "22000.00",
            costoPorUnidadDeStock: r.precio === null ? null : "11000.000000",
            dePesoVariable: false,
            entraAlStock,
          })),
        },
      });
    },
    registrar: (pedido) => {
      pedidos.push(pedido as Record<string, unknown>);
      return respuestaDeRegistrar(pedidos.length);
    },
    agregarProveedor: () =>
      Promise.resolve({ ok: true, dato: { estado: "GUARDADA", parteId: ID_PROVEEDOR } }),
  };
  return { props, pedidos, cotizaciones };
}

const pantalla = (
  servidor: ReturnType<typeof servidorFalso>,
  extra: Partial<PropsDePantallaDeNuevaCompra> = {},
) => (
  <PantallaDeNuevaCompra
    puntosDeVenta={PUNTOS_DE_VENTA_FALSOS}
    hoy="2026-10-11"
    textos={textosDeNuevaCompra()}
    {...servidor.props}
    puedeAgregarProveedor={false}
    depositos={[]}
    esperaDeLaLecturaMs={10}
    irA={() => undefined}
    {...extra}
  />
);

const boton = (nombre: string) => page.getByRole("button", { name: nombre });

async function elegirElProveedor() {
  await userEvent.type(page.getByRole("combobox", { name: "Proveedor" }), "frigo");
  await userEvent.click(page.getByRole("option", { name: /Frigorífico Norte/ }));
}

async function agregarElBife() {
  await userEvent.type(page.getByRole("combobox", { name: "Agregar producto" }), "bife");
  await userEvent.click(page.getByRole("option", { name: /Bife de chorizo/ }));
}

async function cargarLaCompra(cantidad = "2", precio = "11000") {
  await elegirElProveedor();
  await agregarElBife();
  await userEvent.type(page.getByLabelText("Cantidad"), cantidad);
  await userEvent.type(page.getByLabelText("Precio", { exact: true }), precio);
}

describe("Nueva compra: lo que se ve y lo que calcula el servidor", () => {
  it("sin proveedor ni productos «Comprar y recibir» está apagado", async () => {
    await render(pantalla(servidorFalso()));
    await expect.element(boton("Comprar y recibir")).toBeDisabled();
  });

  it("E1-01: si el producto no controla stock el servidor lo dice y la pantalla NO dice «Entra a tu stock»; el costo y el importe se siguen viendo", async () => {
    const servidor = servidorFalso(undefined, [BIFE], false);
    await render(pantalla(servidor));
    await cargarLaCompra();
    await expect.element(page.getByText("Costo por unidad de stock: $ 11.000,00")).toBeVisible();
    await expect.element(page.getByText("$ 22.000,00", { exact: true }).first()).toBeVisible();
    expect(page.getByText("Entra a tu stock", { exact: false }).elements()).toHaveLength(0);
  });

  it("al agregar el producto aparece su tarjeta en la unidad base; «Entra a tu stock» y el costo vuelven del servidor, con coma y miles", async () => {
    const servidor = servidorFalso();
    await render(pantalla(servidor));
    await cargarLaCompra();
    await expect.element(page.getByText("Entra a tu stock: 2 Kilogramo")).toBeVisible();
    await expect.element(page.getByText("Costo por unidad de stock: $ 11.000,00")).toBeVisible();
    await expect.element(page.getByText("$ 22.000,00", { exact: true }).first()).toBeVisible();
    // «Total» al pie: lo calcula el servidor (la pantalla no suma dinero).
    await expect.element(page.getByText("Total", { exact: true })).toBeVisible();
    // La cuenta es del servidor: lo que la pantalla le manda es texto, nunca `number`.
    expect(servidor.cotizaciones.at(-1)).toEqual([
      {
        productoId: ID_PRODUCTO,
        presentacionId: null,
        unidadDeCompraId: "KILOGRAMO",
        cantidad: "2",
        pesoReal: null,
        precioPor: "UNIDAD",
        unidadDePrecioId: "KILOGRAMO",
        precio: "11000.00",
      },
    ]);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin precio muestra «Sin precio», nunca cero", async () => {
    await render(pantalla(servidorFalso()));
    await elegirElProveedor();
    await agregarElBife();
    await userEvent.type(page.getByLabelText("Cantidad"), "2");
    await expect.element(page.getByText("Costo por unidad de stock: Sin precio")).toBeVisible();
    // Con una línea sin precio el total no aparenta estar completo: dice «Sin precio», nunca cero.
    await expect.element(page.getByText("Total", { exact: true })).toBeVisible();
    expect(page.getByText("Sin precio", { exact: true }).elements().length).toBeGreaterThanOrEqual(
      2,
    );
    expect(document.body.textContent).not.toContain("$ 0,00");
  });

  it("las unidades de otra dimensión aparecen apagadas en «Cómo se compra» y en «Precio por»", async () => {
    await render(pantalla(servidorFalso()));
    await elegirElProveedor();
    await agregarElBife();
    for (const nombre of [/Cómo se compra/, /Precio por/]) {
      const selector = page.getByRole("combobox", { name: nombre }).element();
      const opcion = (v: string) =>
        selector.querySelector<HTMLOptionElement>(`option[value="${v}"]`);
      expect(opcion("GRAMO")?.disabled).toBe(false);
      expect(opcion("LITRO")?.disabled).toBe(true);
      expect(opcion("UNIDAD")?.disabled).toBe(true);
    }
  });

  it("«Quitar» saca el renglón y el producto vuelve a poder agregarse; sin renglones no se puede comprar", async () => {
    await render(pantalla(servidorFalso()));
    await cargarLaCompra();
    await expect.element(boton("Comprar y recibir")).toBeEnabled();
    await userEvent.click(boton("Quitar"));
    expect(page.getByLabelText("Cantidad").elements()).toHaveLength(0);
    await expect.element(boton("Comprar y recibir")).toBeDisabled();
    await agregarElBife();
    await expect.element(page.getByLabelText("Cantidad")).toBeVisible();
  });

  it("un producto ya agregado no se ofrece otra vez", async () => {
    await render(pantalla(servidorFalso()));
    await elegirElProveedor();
    await agregarElBife();
    await userEvent.type(page.getByRole("combobox", { name: "Agregar producto" }), "bife");
    await expect.element(page.getByText("Sin resultados")).toBeVisible();
  });

  it("«Agregar proveedor» solo se ofrece con permiso", async () => {
    await render(pantalla(servidorFalso()));
    expect(page.getByRole("button", { name: "Agregar proveedor" }).elements()).toHaveLength(0);
  });

  it("con permiso, «Agregar proveedor» abre la hoja, agrega y deja elegido al proveedor", async () => {
    const servidor = servidorFalso();
    await render(pantalla(servidor, { puedeAgregarProveedor: true }));
    await userEvent.click(boton("Agregar proveedor"));
    await userEvent.type(page.getByLabelText("Razón social"), "Carnes del Sur");
    await userEvent.click(page.getByRole("button", { name: "Agregar", exact: true }));
    await expect
      .element(page.getByRole("combobox", { name: "Proveedor" }))
      .toHaveValue("Carnes del Sur");
  });

  it("el aviso de proveedor repetido NO bloquea: el segundo «Agregar» agrega igual", async () => {
    const servidor = servidorFalso();
    const llamadas: boolean[] = [];
    const agregarProveedor: PropsDePantallaDeNuevaCompra["agregarProveedor"] = (
      _c,
      _n,
      _nom,
      igual,
    ) => {
      llamadas.push(igual);
      return Promise.resolve(
        igual
          ? { ok: true, dato: { estado: "GUARDADA", parteId: ID_PROVEEDOR } }
          : {
              ok: true,
              dato: {
                estado: "DUPLICADOS",
                duplicados: [{ parteId: "x", nombre: "Carnes del Sur" }],
              },
            },
      );
    };
    await render(pantalla(servidor, { puedeAgregarProveedor: true, agregarProveedor }));
    await userEvent.click(boton("Agregar proveedor"));
    await userEvent.type(page.getByLabelText("Razón social"), "Carnes del Sur");
    await userEvent.click(page.getByRole("button", { name: "Agregar", exact: true }));
    await expect.element(page.getByText("Ya existe un proveedor con ese nombre")).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Agregar", exact: true }));
    await vi.waitFor(() => expect(llamadas).toEqual([false, true]));
    await expect
      .element(page.getByRole("combobox", { name: "Proveedor" }))
      .toHaveValue("Carnes del Sur");
  });

  it("con más de un depósito hay que elegir uno antes de comprar", async () => {
    const servidor = servidorFalso();
    await render(
      pantalla(servidor, {
        depositos: [
          { id: "d1", nombre: "Cámara" },
          { id: "d2", nombre: "Seco" },
        ],
      }),
    );
    await cargarLaCompra();
    await expect.element(boton("Comprar y recibir")).toBeDisabled();
    await userEvent.selectOptions(page.getByRole("combobox", { name: "Depósito" }), "d2");
    await expect.element(boton("Comprar y recibir")).toBeEnabled();
    tocar(boton("Comprar y recibir"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    expect(servidor.pedidos[0]).toMatchObject({ depositoId: "d2" });
  });
});

describe("Nueva compra: la fecha del remito", () => {
  it("nace en blanco (sin remito); al escribir el número propone hoy, y al borrarlo vuelve a quedar en blanco", async () => {
    const servidor = servidorFalso();
    await render(pantalla(servidor));
    const fecha = page.getByLabelText("Fecha del remito");
    await expect.element(fecha).toHaveValue("");
    await userEvent.type(page.getByLabelText("Número"), "7842");
    await expect.element(fecha).toHaveValue("2026-10-11");
    await userEvent.clear(page.getByLabelText("Número"));
    await expect.element(fecha).toHaveValue("");
  });

  it("una fecha escrita por la persona no se pisa ni se borra", async () => {
    const servidor = servidorFalso();
    await render(pantalla(servidor));
    await userEvent.fill(page.getByLabelText("Fecha del remito"), "2026-11-05");
    await userEvent.type(page.getByLabelText("Número"), "7842");
    await expect.element(page.getByLabelText("Fecha del remito")).toHaveValue("2026-11-05");
    await userEvent.clear(page.getByLabelText("Número"));
    await expect.element(page.getByLabelText("Fecha del remito")).toHaveValue("2026-11-05");
  });

  it("H10: con el número escrito y la fecha borrada «Comprar y recibir» queda apagado; con la fecha puesta, se enciende", async () => {
    const servidor = servidorFalso();
    await render(pantalla(servidor));
    await cargarLaCompra();
    await expect.element(boton("Comprar y recibir")).toBeEnabled();
    await userEvent.type(page.getByLabelText("Número"), "7842");
    await expect.element(boton("Comprar y recibir")).toBeDisabled();
    await userEvent.type(page.getByLabelText("Punto de venta"), "2");
    await expect.element(boton("Comprar y recibir")).toBeEnabled();
    await userEvent.clear(page.getByLabelText("Fecha del remito"));
    await expect.element(boton("Comprar y recibir")).toBeDisabled();
    await userEvent.fill(page.getByLabelText("Fecha del remito"), "2026-11-05");
    await expect.element(boton("Comprar y recibir")).toBeEnabled();
  });

  it("sin escribir ningún remito, la compra sale sin remito (ni fecha suelta)", async () => {
    const servidor = servidorFalso();
    await render(pantalla(servidor));
    await cargarLaCompra();
    tocar(boton("Comprar y recibir"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    expect(servidor.pedidos[0]).toMatchObject({
      remito: { puntoDeVenta: "", numero: "", fecha: "" },
    });
  });
});

describe("Nueva compra: el envío", () => {
  it("manda UNA clave, el proveedor, los renglones y el remito como texto, y abre la ficha de la compra; sin empresa, persona ni sucursal", async () => {
    const servidor = servidorFalso();
    const irA = vi.fn();
    await render(pantalla(servidor, { irA }));
    await cargarLaCompra();
    await userEvent.type(page.getByLabelText("Punto de venta"), "2");
    await userEvent.type(page.getByLabelText("Número"), "7842");
    await userEvent.fill(page.getByLabelText("Fecha del remito"), "2026-11-05");
    tocar(boton("Comprar y recibir"));
    await vi.waitFor(() => expect(irA).toHaveBeenCalledWith(`/compras/${ID_COMPRA}`));
    expect(servidor.pedidos).toHaveLength(1);
    expect(servidor.pedidos[0]?.["clave"]).toMatch(UUID);
    expect({ ...servidor.pedidos[0], clave: "(la clave)" }).toEqual({
      clave: "(la clave)",
      proveedorId: ID_PROVEEDOR,
      depositoId: null,
      remito: { puntoDeVenta: "2", numero: "7842", fecha: "2026-11-05" },
      renglones: [
        {
          productoId: ID_PRODUCTO,
          presentacionId: null,
          unidadDeCompraId: "KILOGRAMO",
          cantidad: "2",
          pesoReal: null,
          precioPor: "UNIDAD",
          unidadDePrecioId: "KILOGRAMO",
          precio: "11000.00",
        },
      ],
    });
  });

  it("un doble toque (tres, en el mismo instante) es UNA compra", async () => {
    const servidor = servidorFalso(
      () =>
        new Promise((resolver) =>
          setTimeout(
            () => resolver({ ok: true, dato: { recepcionId: ID_COMPRA, yaExistia: false } }),
            60,
          ),
        ),
    );
    const irA = vi.fn();
    await render(pantalla(servidor, { irA }));
    await cargarLaCompra();
    tocar(boton("Comprar y recibir"));
    tocar(boton("Comprar y recibir"));
    tocar(boton("Comprar y recibir"));
    await vi.waitFor(() => expect(irA).toHaveBeenCalledTimes(1));
    expect(servidor.pedidos).toHaveLength(1);
  });

  it("corte de red: «Verificando…» y el reintento reenvía la MISMA clave con el MISMO pedido; nada se edita mientras tanto", async () => {
    const servidor = servidorFalso((n) =>
      n === 1
        ? Promise.reject(new TypeError("Failed to fetch"))
        : Promise.resolve({ ok: true, dato: { recepcionId: ID_COMPRA, yaExistia: true } }),
    );
    const irA = vi.fn();
    await page.viewport(390, 2400);
    await render(pantalla(servidor, { irA, esperaEntreVerificacionesMs: 400 }));
    await cargarLaCompra();
    tocar(boton("Comprar y recibir"));
    await expect.element(page.getByText("Verificando si se registró…").first()).toBeVisible();
    await expect.element(page.getByLabelText("Cantidad")).toBeDisabled();
    await vi.waitFor(() => expect(irA).toHaveBeenCalledWith(`/compras/${ID_COMPRA}`));
    expect(servidor.pedidos).toHaveLength(2);
    expect(servidor.pedidos[1]).toEqual(servidor.pedidos[0]);
    expect(servidor.pedidos[1]?.["clave"]).toBe(servidor.pedidos[0]?.["clave"]);
  });

  it("E1-03: los puntos de venta sin declarar dicen DÓNDE se corrige", async () => {
    const puntos = servidorFalso(() =>
      Promise.resolve({ ok: false, error: errorDeCodigo("COMPRAS_PUNTO_DE_VENTA_NO_DECLARADO") }),
    );
    await render(pantalla(puntos));
    await cargarLaCompra();
    tocar(boton("Comprar y recibir"));
    await expect.element(page.getByText("Falta declarar los puntos de venta")).toBeVisible();
    await expect.element(page.getByText("Declaralos en la ficha del proveedor")).toBeVisible();
  });

  it("un rechazo de negocio (remito repetido) se ve con su texto, no navega y el próximo toque es otro intento con otra clave", async () => {
    const servidor = servidorFalso(() =>
      Promise.resolve({ ok: false, error: errorDeCodigo("COMPRAS_REMITO_REPETIDO") }),
    );
    const irA = vi.fn();
    await render(pantalla(servidor, { irA }));
    await cargarLaCompra();
    tocar(boton("Comprar y recibir"));
    await expect.element(page.getByText("Ese remito ya está cargado")).toBeVisible();
    expect(irA).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toContain("COMPRAS_REMITO_REPETIDO");
    await userEvent.type(page.getByLabelText("Punto de venta"), "2");
    await userEvent.type(page.getByLabelText("Número"), "1");
    tocar(boton("Comprar y recibir"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(2));
    expect(servidor.pedidos[1]?.["clave"]).not.toBe(servidor.pedidos[0]?.["clave"]);
  });

  it("sin conexión el botón está apagado y dice por qué; no se manda nada y lo escrito se conserva", async () => {
    const servidor = servidorFalso();
    await render(pantalla(servidor));
    await cargarLaCompra();
    simularConexion(false);
    await expect.element(boton("Comprar y recibir")).toBeDisabled();
    await expect
      .element(boton("Comprar y recibir"))
      .toHaveAccessibleDescription("No se puede enviar sin conexión.");
    await expect.element(page.getByLabelText("Cantidad")).toHaveValue("2");
    expect(servidor.pedidos).toHaveLength(0);
  });
});

const AVISO_DEL_PERIODO =
  "El comprobante es de un mes anterior. Entra en el período indicado arriba; podés cambiarlo.";

describe("Nueva compra «Con factura» (Compras PR 7)", () => {
  /** La cuenta de la factura que haría el servidor: se anota lo que recibe y se contesta algo fijo (la pantalla nunca suma). */
  function conFactura(servidor: ReturnType<typeof servidorFalso>, tieneCuit = true) {
    const cotizadas: Record<string, unknown>[] = [];
    return {
      cotizadas,
      pantalla: pantalla(servidor, {
        conFactura: true,
        buscarProveedores: (texto) =>
          Promise.resolve({
            ok: true,
            dato: {
              proveedores: texto.toLowerCase().includes("frigo")
                ? [{ id: ID_PROVEEDOR, nombre: "Frigorífico Norte", tieneCuit }]
                : [],
              hayMas: false,
            },
          }),
        cotizarFactura: (factura) => {
          cotizadas.push(factura as Record<string, unknown>);
          return Promise.resolve({
            ok: true,
            dato: {
              lineas: [{ netoDeLinea: "22000.00", ivaDeLinea: "4620.00" }],
              totalCalculado: "26620.00",
              totalSegunFactura: (factura as { totalSegunFactura: string }).totalSegunFactura,
              totalCoincide:
                (factura as { totalSegunFactura: string }).totalSegunFactura === "26620.00",
              // El servidor cuenta: igual al calculado no hay diferencia; hasta $ 1 es redondeo; más, fuera del tope.
              diferenciaDelTotal: {
                estado:
                  Math.abs(
                    Number((factura as { totalSegunFactura: string }).totalSegunFactura) - 26620,
                  ) === 0
                    ? "IGUAL"
                    : Math.abs(
                          Number((factura as { totalSegunFactura: string }).totalSegunFactura) -
                            26620,
                        ) <= 1
                      ? "REDONDEO"
                      : "FUERA_DEL_TOPE",
                diferencia: "0.00",
                tope: "1.00",
              },
            },
          });
        },
      }),
    };
  }

  async function llenarElComprobante() {
    await userEvent.selectOptions(page.getByLabelText("Tipo"), "FACTURA_A");
    await userEvent.selectOptions(page.getByLabelText("Punto de venta").nth(1), "5");
    await userEvent.type(page.getByLabelText("Número").nth(1), "1187");
    await userEvent.fill(page.getByLabelText("Fecha de la factura"), "2026-11-20");
  }

  it("sin «Con factura» no hay bloque de factura", async () => {
    await render(pantalla(servidorFalso()));
    expect(page.getByLabelText("Tipo").elements()).toHaveLength(0);
    expect(page.getByLabelText("Total según la factura").elements()).toHaveLength(0);
  });

  it("con «Con factura» el bloque aparece y «Comprar y recibir» espera a la factura", async () => {
    const { pantalla: conBloque } = conFactura(servidorFalso());
    await render(conBloque);
    await cargarLaCompra();
    await expect.element(page.getByLabelText("Tipo")).toBeVisible();
    await expect.element(boton("Comprar y recibir")).toBeDisabled();
  });

  it("precarga la cantidad y el precio neto del renglón; el IVA solo en una A; el servidor cuenta y la pantalla lo muestra; sin violaciones de accesibilidad", async () => {
    const servidor = servidorFalso();
    const { pantalla: p, cotizadas } = conFactura(servidor);
    await render(p);
    await cargarLaCompra("2", "11000");
    await expect.element(page.getByLabelText("Cantidad facturada")).toHaveValue("2");
    await vi.waitFor(() =>
      expect((page.getByLabelText("Precio neto").element() as HTMLInputElement).value).toMatch(
        /^11\.000/,
      ),
    );
    await userEvent.selectOptions(page.getByLabelText("Tipo"), "FACTURA_B");
    await expect
      .element(page.getByText("Sin IVA discriminado: es un comprobante B o C"))
      .toBeVisible();
    expect(page.getByLabelText("IVA: Bife de chorizo").elements()).toHaveLength(0);
    await userEvent.selectOptions(page.getByLabelText("Tipo"), "FACTURA_A");
    await expect.element(page.getByLabelText("IVA: Bife de chorizo")).toHaveValue("21");
    await userEvent.type(page.getByLabelText("Total según la factura"), "26620");
    // Se espera la cotización FINAL (con el total completo), no la primera que aparezca: la lectura espera una pausa al tipear y, con la suite en paralelo, una tecla puede tardar más que esa pausa
    // y salir una cotización de un número parcial («26»): leer la primera daba «26.00» en vez de «26620.00».
    await vi.waitFor(() =>
      expect(cotizadas.at(-1)).toMatchObject({ totalSegunFactura: "26620.00" }),
    );
    const ultima = cotizadas.at(-1) as {
      tipo: string;
      lineas: Record<string, unknown>[];
      totalSegunFactura: string;
    };
    expect(ultima.tipo).toBe("FACTURA_A");
    expect(ultima.totalSegunFactura).toBe("26620.00");
    expect(ultima.lineas).toEqual([
      { cantidadFacturada: "2", precioNeto: "11000.00", alicuota: "21" },
    ]);
    await expect.element(page.getByText("$ 26.620,00").first()).toBeVisible();
    await expect.element(page.getByText("El total coincide con la factura")).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("un total que no coincide avisa y deja guardar igual; la factura sale completa con la MISMA clave y el mismo pedido, y un doble toque es UN envío", async () => {
    const servidor = servidorFalso();
    const { pantalla: p } = conFactura(servidor);
    await render(p);
    await cargarLaCompra("2", "11000");
    await llenarElComprobante();
    await userEvent.type(page.getByLabelText("Total según la factura"), "26000");
    await expect.element(page.getByText("El total no coincide")).toBeVisible();
    const comprar = boton("Comprar y recibir");
    await expect.element(comprar).toBeEnabled();
    tocar(comprar);
    tocar(comprar);
    await vi.waitFor(() => expect(servidor.pedidos.length).toBe(1));
    const pedido = servidor.pedidos[0] as { factura: Record<string, unknown> };
    expect(pedido.factura).toMatchObject({
      tipo: "FACTURA_A",
      puntoDeVenta: "5",
      numero: "1187",
      fecha: "2026-11-20",
      vencimientoDePago: null,
      periodo: null,
      percepciones: [],
      totalSegunFactura: "26000.00",
      cuitDelProveedor: null,
      lineas: [{ renglon: 1, cantidadFacturada: "2", precioNeto: "11000.00", alicuota: "21" }],
    });
    expect(Object.keys(pedido.factura).sort()).not.toContain("pago");
  });

  describe("el motivo de la diferencia (COM-02b)", () => {
    const REQUERIDO = {
      codigo: "COMPRAS_DIFERENCIA_SIN_CONFIRMAR",
      clave: "compras.error.diferencia_a_revisar",
      parametros: { importe: "50.00" },
      presentacion: "AVISO",
    } as const;
    const TEXTO_DEL_REQUERIDO =
      "La diferencia con el total de la factura es de $\u00a050,00. Podés escribir el motivo. Si está bien, volvé a tocar el botón.";
    const MOTIVO = "El proveedor redondeó el total a mano";
    const campo = () => page.getByLabelText("Motivo de la diferencia");

    it("dentro del tope (hasta $ 1) no aparece el campo, sale el aviso de siempre y la factura va sin motivo", async () => {
      const servidor = servidorFalso();
      const { pantalla: p } = conFactura(servidor);
      await render(p);
      await cargarLaCompra("2", "11000");
      await llenarElComprobante();
      await userEvent.type(page.getByLabelText("Total según la factura"), "26620,50");
      await expect.element(page.getByText("El total no coincide")).toBeVisible();
      await expect.element(campo()).not.toBeInTheDocument();
      tocar(boton("Comprar y recibir"));
      await vi.waitFor(() => expect(servidor.pedidos.length).toBe(1));
      expect(Object.keys((servidor.pedidos[0] as { factura: object }).factura)).not.toContain(
        "motivoDeLaDiferencia",
      );
    });

    it("fuera del tope aparece el campo; sin motivo el servidor rechaza y el texto aprobado queda debajo del campo sin perder lo escrito; con el motivo se carga", async () => {
      const servidor = servidorFalso((n) =>
        Promise.resolve(
          n === 1
            ? { ok: false, error: REQUERIDO }
            : { ok: true, dato: { recepcionId: ID_COMPRA, yaExistia: false } },
        ),
      );
      const { pantalla: p } = conFactura(servidor);
      await render(p);
      await cargarLaCompra("2", "11000");
      await llenarElComprobante();
      await userEvent.type(page.getByLabelText("Total según la factura"), "26000");
      await expect.element(campo()).toBeVisible();
      frenarElReloj();
      tocar(boton("Comprar y recibir"));
      await hasta(
        () =>
          page.getByText(TEXTO_DEL_REQUERIDO).query() !== null &&
          boton("Comprar y recibir").element().getAttribute("aria-busy") !== "true",
      );
      expect(document.body.textContent?.split(TEXTO_DEL_REQUERIDO).length).toBe(2);
      expect(document.body.textContent).not.toContain("DIFERENCIA_SIN_CONFIRMAR");
      expect((page.getByLabelText("Número").nth(1).element() as HTMLInputElement).value).toBe(
        "1187",
      );
      // El aviso recién apareció: un toque dentro del medio segundo no manda nada (DEC-COM-287).
      await pasar(ESPERA_ANTES_DE_CONFIRMAR_MS - 1);
      tocar(boton("Comprar y recibir"));
      expect(servidor.pedidos).toHaveLength(1);
      await pasar(1);
      vi.useRealTimers();
      // Se escribe con el reloj ya suelto: una cotización demorada que quedara pendiente al frenarlo descartaría lo escrito si llegara después.
      await userEvent.fill(campo(), MOTIVO);
      tocar(boton("Comprar y recibir"));
      await vi.waitFor(() => expect(servidor.pedidos.length).toBe(2));
      expect(servidor.pedidos[0]?.["factura"]).not.toHaveProperty("motivoDeLaDiferencia");
      expect(servidor.pedidos[1]?.["factura"]).toMatchObject({ motivoDeLaDiferencia: MOTIVO });
    });

    it("si el total vuelve a quedar dentro del tope el campo desaparece y el motivo no viaja; al volver a pasarse no queda el motivo viejo", async () => {
      const servidor = servidorFalso();
      const { pantalla: p } = conFactura(servidor);
      await render(p);
      await cargarLaCompra("2", "11000");
      await llenarElComprobante();
      await userEvent.type(page.getByLabelText("Total según la factura"), "26000");
      await userEvent.fill(campo(), MOTIVO);
      await userEvent.fill(page.getByLabelText("Total según la factura"), "26620");
      await expect.element(campo()).not.toBeInTheDocument();
      await userEvent.fill(page.getByLabelText("Total según la factura"), "26000");
      await expect.element(campo()).toBeVisible();
      expect((campo().element() as HTMLTextAreaElement).value).toBe("");
      await userEvent.fill(page.getByLabelText("Total según la factura"), "26620");
      tocar(boton("Comprar y recibir"));
      await vi.waitFor(() => expect(servidor.pedidos.length).toBe(1));
      expect(Object.keys((servidor.pedidos[0] as { factura: object }).factura)).not.toContain(
        "motivoDeLaDiferencia",
      );
    });
  });

  it("percepciones (PERCEP-1): un campo por tipo; sale la lista por tipo en el orden fijo; «otro tributo» sin descripción deja «Comprar y recibir» apagado y la descripción marcada", async () => {
    const servidor = servidorFalso();
    const { pantalla: p } = conFactura(servidor);
    await render(p);
    await cargarLaCompra("2", "11000");
    await llenarElComprobante();
    await userEvent.type(page.getByLabelText("Total según la factura"), "26000");
    const comprar = boton("Comprar y recibir");
    await expect.element(comprar).toBeEnabled();
    await userEvent.type(page.getByLabelText("Percepción de Ingresos Brutos"), "1500");
    await userEvent.type(page.getByLabelText("Percepción de IVA"), "300");
    await userEvent.type(page.getByLabelText("Otro tributo", { exact: true }), "40");
    const descripcion = page.getByLabelText("Descripción del tributo");
    await expect.element(descripcion).toHaveAttribute("aria-invalid", "true");
    await expect.element(comprar).toBeDisabled();
    await userEvent.type(descripcion, "Tasa vial");
    await expect.element(comprar).toBeEnabled();
    tocar(comprar);
    tocar(comprar);
    await vi.waitFor(() => expect(servidor.pedidos.length).toBe(1));
    const pedido = servidor.pedidos[0] as { factura: Record<string, unknown> };
    expect(pedido.factura["percepciones"]).toEqual([
      { tipo: "PERCEPCION_IVA", importe: "300.00" },
      { tipo: "PERCEPCION_INGRESOS_BRUTOS", importe: "1500.00" },
      { tipo: "OTRO_TRIBUTO", importe: "40.00", descripcion: "Tasa vial" },
    ]);
  });

  it("período (PERIODO-1): una fecha de un mes anterior precarga el mes actual con el aviso; del mes actual lo deja vacío y sin aviso; lo tocado a mano no se pisa; sale solo el mes", async () => {
    const servidor = servidorFalso();
    const { pantalla: p } = conFactura(servidor);
    await render(p);
    await cargarLaCompra("2", "11000");
    await llenarElComprobante();
    const periodo = () => (page.getByLabelText("Período").element() as HTMLInputElement).value;
    const aviso = page.getByText(AVISO_DEL_PERIODO, { exact: true });
    // 2026-11-20 es de un mes POSTERIOR al «hoy» de la prueba (2026-10-11): vacío y sin aviso
    expect(periodo()).toBe("");
    await expect.element(aviso).not.toBeInTheDocument();
    await userEvent.fill(page.getByLabelText("Fecha de la factura"), "2026-08-20");
    await vi.waitFor(() => expect(periodo()).toBe("2026-10-01"));
    await expect.element(aviso).toBeVisible();
    await userEvent.fill(page.getByLabelText("Fecha de la factura"), "2026-10-02");
    await vi.waitFor(() => expect(periodo()).toBe(""));
    await expect.element(aviso).not.toBeInTheDocument();
    await userEvent.fill(page.getByLabelText("Fecha de la factura"), "2026-08-20");
    await userEvent.fill(page.getByLabelText("Período"), "2026-09-01");
    await userEvent.fill(page.getByLabelText("Fecha de la factura"), "2026-07-02");
    expect(periodo()).toBe("2026-09-01");
    await userEvent.type(page.getByLabelText("Total según la factura"), "26000");
    tocar(boton("Comprar y recibir"));
    await vi.waitFor(() => expect(servidor.pedidos.length).toBe(1));
    const pedido = servidor.pedidos[0] as { factura: Record<string, unknown> };
    expect(pedido.factura).toMatchObject({ fecha: "2026-07-02", periodo: "2026-09" });
  });

  it("la primera factura de un proveedor sin CUIT lo pide y no deja guardar sin él; con CUIT no lo pide", async () => {
    const servidor = servidorFalso();
    const { pantalla: sinCuit } = conFactura(servidor, false);
    const { unmount } = await render(sinCuit);
    await cargarLaCompra("2", "11000");
    await llenarElComprobante();
    await userEvent.type(page.getByLabelText("Total según la factura"), "26620");
    await expect.element(boton("Comprar y recibir")).toBeDisabled();
    await userEvent.type(page.getByLabelText("CUIT"), "20123456786");
    await expect.element(boton("Comprar y recibir")).toBeEnabled();
    tocar(boton("Comprar y recibir"));
    await vi.waitFor(() => expect(servidor.pedidos.length).toBe(1));
    expect(
      (servidor.pedidos[0] as { factura: { cuitDelProveedor: string } }).factura.cuitDelProveedor,
    ).toBe("20123456786");
    await unmount();
    const conCuit = servidorFalso();
    await render(conFactura(conCuit, true).pantalla);
    await cargarLaCompra("2", "11000");
    expect(page.getByLabelText("CUIT").elements()).toHaveLength(0);
  });
});

describe("Nueva compra: presentaciones (T0b)", () => {
  const ID_CAJA = "c1c1c1c1-1111-4222-8333-444444444444";
  const ID_PIEZA = "c2c2c2c2-1111-4222-8333-444444444444";
  const GASEOSA = {
    productoId: "0a0a0a0a-1111-4222-8333-444444444444",
    nombre: "Gaseosa cola",
    unidadBase: "UNIDAD",
    clase: "REVENTA",
    presentaciones: [
      { id: ID_CAJA, nombre: "Caja de 12", cantidad: "12.0000", dePesoVariable: false },
    ],
  };
  const CARNE = {
    ...BIFE,
    presentaciones: [{ id: ID_PIEZA, nombre: "Pieza", cantidad: "4.0000", dePesoVariable: true }],
  };
  const servidorConPresentaciones = () => servidorFalso(undefined, [GASEOSA, CARNE]);
  async function agregar(nombre: string, busqueda: string) {
    await userEvent.type(page.getByRole("combobox", { name: "Agregar producto" }), busqueda);
    await userEvent.click(page.getByRole("option", { name: new RegExp(nombre) }));
  }

  it("ofrece la presentación en «Cómo se compra» y manda su id; «Precio por» ofrece la presentación con su nombre", async () => {
    const servidor = servidorConPresentaciones();
    await render(pantalla(servidor));
    await elegirElProveedor();
    await agregar("Gaseosa cola", "gaseosa");
    const como = page.getByRole("combobox", { name: /Cómo se compra/ });
    await userEvent.selectOptions(como, `presentacion:${ID_CAJA}`);
    await userEvent.type(page.getByLabelText("Cantidad"), "2");
    await userEvent.selectOptions(
      page.getByRole("combobox", { name: /Precio por/ }),
      "PRESENTACION",
    );
    await userEvent.type(page.getByLabelText("Precio", { exact: true }), "12000");
    await vi.waitFor(() =>
      expect(servidor.cotizaciones.at(-1)).toEqual([
        {
          productoId: GASEOSA.productoId,
          presentacionId: ID_CAJA,
          unidadDeCompraId: "UNIDAD",
          cantidad: "2",
          pesoReal: null,
          precioPor: "PRESENTACION",
          unidadDePrecioId: null,
          precio: "12000.00",
        },
      ]),
    );
    expect(page.getByLabelText(/Peso recibido/).elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("peso variable: aparece «Peso recibido»; sin peso no se cotiza y el peso viaja como texto", async () => {
    const servidor = servidorConPresentaciones();
    await render(pantalla(servidor));
    await elegirElProveedor();
    await agregar("Bife de chorizo", "bife");
    await userEvent.selectOptions(
      page.getByRole("combobox", { name: /Cómo se compra/ }),
      `presentacion:${ID_PIEZA}`,
    );
    await userEvent.type(page.getByLabelText("Cantidad"), "2");
    await expect.element(page.getByLabelText(/Peso recibido/)).toBeVisible();
    expect(servidor.cotizaciones).toHaveLength(0);
    await userEvent.type(page.getByLabelText(/Peso recibido/), "8,35");
    await vi.waitFor(() =>
      expect(servidor.cotizaciones.at(-1)).toMatchObject([
        { presentacionId: ID_PIEZA, pesoReal: "8.35", unidadDeCompraId: "KILOGRAMO" },
      ]),
    );
  });

  it("volver a una unidad borra la presentación y el campo del peso", async () => {
    const servidor = servidorConPresentaciones();
    await render(pantalla(servidor));
    await elegirElProveedor();
    await agregar("Bife de chorizo", "bife");
    const como = page.getByRole("combobox", { name: /Cómo se compra/ });
    await userEvent.selectOptions(como, `presentacion:${ID_PIEZA}`);
    await expect.element(page.getByLabelText(/Peso recibido/)).toBeVisible();
    await userEvent.selectOptions(como, "KILOGRAMO");
    expect(page.getByLabelText(/Peso recibido/).elements()).toHaveLength(0);
    await userEvent.type(page.getByLabelText("Cantidad"), "2");
    await vi.waitFor(() =>
      expect(servidor.cotizaciones.at(-1)).toMatchObject([
        { presentacionId: null, pesoReal: null, unidadDeCompraId: "KILOGRAMO" },
      ]),
    );
  });

  it("un producto sin presentaciones ofrece solo unidades: ninguna opción de presentación", async () => {
    const servidor = servidorFalso();
    await render(pantalla(servidor));
    await elegirElProveedor();
    await agregarElBife();
    const como = page.getByRole("combobox", { name: /Cómo se compra/ }).element();
    expect(como.querySelector('option[value^="presentacion:"]')).toBeNull();
  });
});

describe("Nueva compra: los buscadores con el campo vacío", () => {
  const productos = () => page.getByRole("combobox", { name: "Agregar producto" });
  const proveedores = () => page.getByRole("combobox", { name: "Proveedor" });
  const conBusqueda = (
    buscarProductos: PropsDePantallaDeNuevaCompra["buscarProductos"],
    extra: Partial<PropsDePantallaDeNuevaCompra> = {},
  ) => pantalla(servidorFalso(), { buscarProductos, ...extra });
  const conBife =
    (hayMas = false): PropsDePantallaDeNuevaCompra["buscarProductos"] =>
    () =>
      Promise.resolve({ ok: true, dato: { productos: [BIFE], hayMas } });

  it("tocar el campo de producto vacío abre la lista con los primeros, sin decir cuántos; al salir se cierra", async () => {
    const pedidos: string[] = [];
    await render(
      conBusqueda((texto) => {
        pedidos.push(texto);
        return conBife()(texto);
      }),
    );
    expect(pedidos).toEqual([]);
    await userEvent.click(productos());
    await expect.element(page.getByRole("option", { name: /Bife de chorizo/ })).toBeVisible();
    expect(pedidos).toEqual([""]);
    expect(page.getByText("1 resultado", { exact: true }).elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.tab();
    await expect.element(productos()).toHaveAttribute("aria-expanded", "false");
  });

  it("tocar una opción de la lista abierta vacía la agrega; tocar otra vez el campo la vuelve a abrir", async () => {
    const LOMO = { ...BIFE, productoId: "1c1c1c1c-1111-4222-8333-444444444444", nombre: "Lomo" };
    await render(
      conBusqueda(() =>
        Promise.resolve({ ok: true, dato: { productos: [BIFE, LOMO], hayMas: false } }),
      ),
    );
    await userEvent.click(productos());
    await userEvent.click(page.getByRole("option", { name: /Bife de chorizo/ }));
    await expect.element(page.getByLabelText("Cantidad")).toBeVisible();
    await userEvent.click(productos());
    await expect.element(page.getByRole("option", { name: /Lomo/ })).toBeVisible();
    expect(page.getByRole("option", { name: /Bife de chorizo/ }).elements()).toHaveLength(0);
  });

  it("si hay más que los que vinieron dice «Escribí para ver más», vacío y escribiendo", async () => {
    await render(conBusqueda(conBife(true)));
    await userEvent.click(productos());
    await expect.element(page.getByText("Escribí para ver más")).toBeVisible();
    await userEvent.type(productos(), "bi");
    await expect.element(page.getByText("Escribí para ver más")).toBeVisible();
  });

  it("mientras no contestó no dice «Sin resultados»; con una respuesta vacía, sí", async () => {
    let contestar: () => void = () => undefined;
    await render(
      conBusqueda(
        () =>
          new Promise((resolver) => {
            contestar = () => {
              resolver({ ok: true, dato: { productos: [], hayMas: false } });
            };
          }),
      ),
    );
    await userEvent.type(productos(), "zz");
    await new Promise((r) => setTimeout(r, 60));
    expect(page.getByText("Sin resultados").elements()).toHaveLength(0);
    contestar();
    await expect.element(page.getByText("Sin resultados")).toBeVisible();
  });

  it("si el servidor responde error se ve el error y no «Sin resultados»", async () => {
    await render(
      conBusqueda(() =>
        Promise.resolve({ ok: false, error: errorDeCodigo("COMPRAS_ACCION_NO_PERMITIDA") }),
      ),
    );
    await userEvent.click(productos());
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(page.getByText("Sin resultados").elements()).toHaveLength(0);
  });

  it("con la red caída no dice «Sin resultados»", async () => {
    let pedidos = 0;
    await render(
      conBusqueda(() => {
        pedidos += 1;
        return Promise.reject(new TypeError("Failed to fetch"));
      }),
    );
    await userEvent.type(productos(), "bi");
    await vi.waitFor(() => expect(pedidos).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 30));
    expect(page.getByText("Sin resultados").elements()).toHaveLength(0);
  });

  it("el de proveedor hace lo mismo: se abre vacío, avisa que hay más y muestra su error", async () => {
    const NORTE = { id: ID_PROVEEDOR, nombre: "Frigorífico Norte", tieneCuit: true };
    await render(
      pantalla(servidorFalso(), {
        buscarProveedores: (texto) =>
          Promise.resolve(
            texto === ""
              ? { ok: true, dato: { proveedores: [NORTE], hayMas: true } }
              : { ok: false, error: errorDeCodigo("COMPRAS_ACCION_NO_PERMITIDA") },
          ),
      }),
    );
    await userEvent.click(proveedores());
    await expect.element(page.getByRole("option", { name: /Frigorífico Norte/ })).toBeVisible();
    await expect.element(page.getByText("Escribí para ver más")).toBeVisible();
    await userEvent.type(proveedores(), "x");
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
  });
});

describe("Nueva compra: quitar un renglón borra lo escrito de su línea de la factura", () => {
  const LOMO = {
    ...BIFE,
    productoId: "1c1c1c1c-1111-4222-8333-444444444444",
    nombre: "Lomo",
  };

  it("el producto agregado después NO hereda cantidad facturada, precio neto ni IVA del quitado", async () => {
    await render(pantalla(servidorFalso(undefined, [BIFE, LOMO]), { conFactura: true }));
    await agregarElBife();
    await userEvent.selectOptions(page.getByLabelText("Tipo"), "FACTURA_A");
    await userEvent.fill(page.getByLabelText("Cantidad facturada"), "7");
    await userEvent.fill(page.getByLabelText("Precio neto"), "123");
    await userEvent.selectOptions(page.getByLabelText("IVA: Bife de chorizo"), "10.5");
    await userEvent.click(boton("Quitar"));
    await userEvent.type(page.getByRole("combobox", { name: "Agregar producto" }), "lomo");
    await userEvent.click(page.getByRole("option", { name: /Lomo/ }));
    await expect.element(page.getByLabelText("Cantidad facturada")).toHaveValue("");
    await expect.element(page.getByLabelText("Precio neto")).toHaveValue("");
    await expect.element(page.getByLabelText("IVA: Lomo")).toHaveValue("21");
  });
});

describe("Nueva compra: el IVA de la línea arranca con el de la ficha del producto", () => {
  const AGUA = {
    ...BIFE,
    productoId: "2d2d2d2d-1111-4222-8333-444444444444",
    nombre: "Agua mineral",
    clase: "REVENTA",
    alicuota: "10.5",
  };

  it("el selector muestra la de la ficha, se puede cambiar y sin ficha arranca en 21", async () => {
    await render(pantalla(servidorFalso(undefined, [BIFE, AGUA]), { conFactura: true }));
    await agregarElBife();
    await userEvent.type(page.getByRole("combobox", { name: "Agregar producto" }), "agua");
    await userEvent.click(page.getByRole("option", { name: /Agua mineral/ }));
    await userEvent.selectOptions(page.getByLabelText("Tipo"), "FACTURA_A");
    await expect.element(page.getByLabelText("IVA: Bife de chorizo")).toHaveValue("21");
    await expect.element(page.getByLabelText("IVA: Agua mineral")).toHaveValue("10.5");
    await userEvent.selectOptions(page.getByLabelText("IVA: Agua mineral"), "27");
    await expect.element(page.getByLabelText("IVA: Agua mineral")).toHaveValue("27");
  });
});

describe("Nueva compra: «Nuevo producto» desde la compra", () => {
  const alta = {
    clases: ["MATERIA_PRIMA", "INSUMO", "REVENTA"],
    alicuotas: ["21", "10.5"],
  };
  const CREADO = { ...BIFE, productoId: "1c1c1c1c-1111-4222-8333-444444444444", nombre: "Carbón" };
  const creador = (
    respuesta: Awaited<ReturnType<NonNullable<PropsDePantallaDeNuevaCompra["crearProducto"]>>> = {
      ok: true,
      dato: { producto: CREADO, sinControlar: false },
    },
  ) => {
    const envios: Record<string, unknown>[] = [];
    const crearProducto: NonNullable<PropsDePantallaDeNuevaCompra["crearProducto"]> = (datos) => {
      envios.push(Object.fromEntries(datos.entries()));
      return Promise.resolve(respuesta);
    };
    return { envios, crearProducto };
  };
  const abrir = async () => {
    await userEvent.click(boton("Nuevo producto"));
  };

  it("sin permiso (el servidor no lo ofrece) y en «Recibir» no hay botón", async () => {
    const { crearProducto } = creador();
    const vista = await render(pantalla(servidorFalso(), { altaDeProducto: null, crearProducto }));
    expect(boton("Nuevo producto").elements()).toHaveLength(0);
    await vista.unmount();
    await render(
      pantalla(servidorFalso(), { altaDeProducto: alta, crearProducto, modo: "RECEPCION" }),
    );
    expect(boton("Nuevo producto").elements()).toHaveLength(0);
  });

  it("parte de lo buscado, sin alícuota elegida; el producto del servidor queda como renglón sin recargar", async () => {
    const { envios, crearProducto } = creador();
    await render(pantalla(servidorFalso(), { altaDeProducto: alta, crearProducto }));
    await userEvent.type(page.getByRole("combobox", { name: "Agregar producto" }), "Carbon");
    await abrir();
    await expect.element(page.getByRole("textbox", { name: "Nombre" })).toHaveValue("Carbon");
    await expect.element(page.getByLabelText("Alícuota de IVA")).toHaveValue("");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.click(boton("Guardar"));
    await expect.element(page.getByText("Carbón")).toBeVisible();
    expect(envios).toHaveLength(1);
    expect(envios[0]).toMatchObject({
      claseDeUso: "MATERIA_PRIMA",
      nombre: "Carbon",
      alicuota: "",
    });
    expect(envios[0]?.["claveDeCreacion"]).toMatch(UUID);
    expect(page.getByLabelText("Cantidad").elements()).toHaveLength(1);
    expect(boton("Guardar").elements()).toHaveLength(0);
  });

  it("doble toque en «Guardar»: un solo envío", async () => {
    const envios: FormData[] = [];
    await render(
      pantalla(servidorFalso(), {
        altaDeProducto: alta,
        crearProducto: (datos) => {
          envios.push(datos);
          return new Promise(() => undefined);
        },
      }),
    );
    await abrir();
    await userEvent.type(page.getByRole("textbox", { name: "Nombre" }), "Carbón");
    tocar(boton("Guardar"));
    tocar(boton("Guardar"));
    expect(envios).toHaveLength(1);
  });

  it("un rechazo (nombre repetido) se ve en la hoja, con lo escrito intacto, y no agrega renglón", async () => {
    const { crearProducto } = creador({
      ok: false,
      error: errorDeCodigo("CATALOGO_NOMBRE_REPETIDO"),
    });
    await render(pantalla(servidorFalso(), { altaDeProducto: alta, crearProducto }));
    await abrir();
    await userEvent.type(page.getByRole("textbox", { name: "Nombre" }), "Bife de chorizo");
    await userEvent.click(boton("Guardar"));
    await expect.element(page.getByText("Ya existe un producto con ese nombre")).toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: "Nombre" }))
      .toHaveValue("Bife de chorizo");
    expect(page.getByLabelText("Cantidad").elements()).toHaveLength(0);
  });

  it("si quedó sin controlar el stock, lo dice", async () => {
    const { crearProducto } = creador({
      ok: true,
      dato: { producto: CREADO, sinControlar: true },
    });
    await render(pantalla(servidorFalso(), { altaDeProducto: alta, crearProducto }));
    await abrir();
    await userEvent.type(page.getByRole("textbox", { name: "Nombre" }), "Carbón");
    await userEvent.click(boton("Guardar"));
    await expect.element(page.getByText("Se creó sin controlar el stock")).toBeVisible();
  });
});

describe("Nueva compra sin guardar", () => {
  it("con factura, el «Período» escrito y borrado no deja avisando", async () => {
    await render(pantalla(servidorFalso(), { conFactura: true }));
    await userEvent.fill(page.getByLabelText("Período"), "2026-11-01");
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(true));
    await userEvent.fill(page.getByLabelText("Período"), "");
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(false));
  });

  it("sin nada cargado no avisa; con proveedor y producto avisa; deshecho, no", async () => {
    await render(pantalla(servidorFalso()));
    expect(avisaAlSalir()).toBe(false);
    await agregarElBife();
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(true));
    await userEvent.click(boton("Quitar"));
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(false));
    await elegirElProveedor();
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(true));
  });

  it("con un rechazo del servidor sigue avisando; guardada, se apaga ANTES de salir a la ficha", async () => {
    let rechazar = true;
    const servidor = servidorFalso(() =>
      Promise.resolve(
        rechazar
          ? { ok: false, error: errorDeCodigo("COMPRAS_REMITO_REPETIDO") }
          : { ok: true, dato: { recepcionId: ID_COMPRA, yaExistia: false } },
      ),
    );
    const avisabaAlSalir: boolean[] = [];
    await render(pantalla(servidor, { irA: () => avisabaAlSalir.push(avisaAlSalir()) }));
    await cargarLaCompra();
    tocar(boton("Comprar y recibir"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    await expect.element(boton("Comprar y recibir")).toBeEnabled();
    expect(avisaAlSalir()).toBe(true);
    rechazar = false;
    tocar(boton("Comprar y recibir"));
    tocar(boton("Comprar y recibir"));
    await vi.waitFor(() => expect(avisabaAlSalir).toEqual([false]));
    expect(servidor.pedidos).toHaveLength(2);
  });
});
