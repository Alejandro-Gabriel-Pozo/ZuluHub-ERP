import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../../src/capacidades/experiencia/respuesta";
import {
  restaurarConexion,
  tocar,
  violacionesDeAccesibilidad,
  avisaAlSalir,
} from "../../../pruebas/ayudas";
import { PantallaDeDetalleDeDevolucion } from "./PantallaDeDetalleDeDevolucion";
import { PantallaDeDevolver, type PropsDePantallaDeDevolver } from "./PantallaDeDevolver.cliente";
import { PantallaDeListaDeDevoluciones } from "./PantallaDeListaDeDevoluciones";
import type {
  FichaDeDevolucionParaLaPantalla,
  HojaDeDevolverParaLaPantalla,
  ListaDeDevolucionesParaLaPantalla,
} from "./modelo-de-devoluciones";
import { DEVOLUCION_INICIAL, type ResultadoDeLaDevolucion } from "./resultado-de-devolucion";
import { textosDeDevoluciones } from "./textos-de-devoluciones";

/**
 * «Devoluciones al proveedor» en Chromium (Compras N4; captura `compras-devolver-al-proveedor.png`): la lista, el detalle con «Anular devolución» y la hoja «Devolver al proveedor». La hoja es idempotente por
 * intento (una devolución aunque se toque dos veces o se corte la red): todos los envíos de un intento llevan la MISMA clave y el MISMO pedido; no replica reglas del servidor (el tope, la validez de la
 * cantidad); sin permiso no hay botón; al terminar abre el detalle.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ID_PROVEEDOR = "7b7b7b7b-1111-4222-8333-444444444444";
const ID_LECHE = "0b0b0b0b-1111-4222-8333-444444444444";
const ID_HARINA = "0c0c0c0c-1111-4222-8333-444444444444";
const ID_DEPOSITO = "1d1d1d1d-1111-4222-8333-444444444444";
const ID_OTRO_DEPOSITO = "1e1e1e1e-1111-4222-8333-444444444444";
const ID_MOTIVO = "2a2a2a2a-1111-4222-8333-444444444444";
const ID_DEVOLUCION = "9c9c9c9c-1111-4222-8333-444444444444";

// La hoja de anular vuelve a leer la ficha tras un rechazo (`router.refresh`): fuera de la app no hay router.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(async () => {
  restaurarConexion();
  await page.viewport(390, 844);
});

const textos = textosDeDevoluciones();
const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });

const hoja: HojaDeDevolverParaLaPantalla = {
  depositos: [
    {
      id: ID_DEPOSITO,
      nombre: "Rechazo",
      productos: [
        {
          productoId: ID_LECHE,
          nombre: "Leche entera 1 L",
          unidadId: "UNIDAD",
          existencia: "24.0000",
        },
        { productoId: ID_HARINA, nombre: "Harina 000", unidadId: "GRAMO", existencia: "3000.0000" },
      ],
    },
  ],
  motivos: [
    { id: ID_MOTIVO, nombre: "Temperatura" },
    { id: "2b2b2b2b-1111-4222-8333-444444444444", nombre: "Vencida" },
  ],
};

const ID_COMPRA = "3c3c3c3c-1111-4222-8333-444444444444";
const OTRA_COMPRA = "3d3d3d3d-1111-4222-8333-444444444444";

type Hecha = Respuesta<{ devolucionId: string; numero: number; yaExistia: boolean }>;
function servidorFalso(
  respuesta: () => Promise<Hecha> = () =>
    Promise.resolve({
      ok: true,
      dato: { devolucionId: ID_DEVOLUCION, numero: 1, yaExistia: false },
    }),
) {
  const pedidos: Record<string, unknown>[] = [];
  const pedidosDeCompras: unknown[] = [];
  const props: Pick<
    PropsDePantallaDeDevolver,
    "buscarProveedores" | "comprasParaDevolver" | "registrar"
  > = {
    comprasParaDevolver: (pedido) => {
      pedidosDeCompras.push(pedido);
      return Promise.resolve({
        ok: true,
        dato: {
          compraObligatoria: false,
          lineas: [
            {
              recepcionId: ID_COMPRA,
              compraNumero: 14,
              fechaNegocio: "2026-11-24",
              linea: 1,
              productoId: ID_LECHE,
              recibido: "10.0000",
            },
            {
              recepcionId: OTRA_COMPRA,
              compraNumero: 9,
              fechaNegocio: "2026-11-02",
              linea: 2,
              productoId: ID_LECHE,
              recibido: "6.0000",
            },
          ],
        },
      });
    },
    buscarProveedores: (texto) =>
      Promise.resolve({
        ok: true,
        dato: texto.toLowerCase().includes("distri")
          ? [{ id: ID_PROVEEDOR, nombre: "Distribuidora Central", tieneCuit: true }]
          : [],
      }),
    registrar: (pedido) => {
      pedidos.push(pedido as Record<string, unknown>);
      return respuesta();
    },
  };
  return { props, pedidos, pedidosDeCompras };
}

const pantalla = (
  servidor: ReturnType<typeof servidorFalso>,
  extra: Partial<PropsDePantallaDeDevolver> = {},
) => (
  <PantallaDeDevolver
    hoja={hoja}
    textos={textos}
    {...servidor.props}
    esperaDeLaLecturaMs={10}
    irA={() => undefined}
    {...extra}
  />
);

async function cargarLaDevolucion(cantidad = "4") {
  await userEvent.type(page.getByRole("combobox", { name: "Proveedor" }), "distri");
  await userEvent.click(page.getByRole("option", { name: /Distribuidora Central/ }));
  await userEvent.selectOptions(page.getByLabelText("Motivo de la devolución"), "Temperatura");
  await userEvent.type(page.getByLabelText("Cantidad a devolver").first(), cantidad);
}

describe("Devolver al proveedor: la hoja", () => {
  it("avisa al salir con datos; recién abierta no; registrada, se apaga antes de ir al detalle", async () => {
    const avisabaAlSalir: boolean[] = [];
    await render(pantalla(servidorFalso(), { irA: () => avisabaAlSalir.push(avisaAlSalir()) }));
    expect(avisaAlSalir()).toBe(false);
    await cargarLaDevolucion();
    expect(avisaAlSalir()).toBe(true);
    tocar(boton("Devolver al proveedor"));
    await vi.waitFor(() => expect(avisabaAlSalir).toEqual([false]));
  });

  it("una cantidad escrita y borrada no es un dato", async () => {
    await render(pantalla(servidorFalso()));
    const cantidad = page.getByLabelText("Cantidad a devolver").first();
    await userEvent.fill(cantidad, "4");
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(true));
    await userEvent.clear(cantidad);
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(false));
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
    const servidor = servidorFalso(() => Promise.resolve({ ok: false, error } as Hecha));
    await render(pantalla(servidor, { irA }));
    await cargarLaDevolucion();
    tocar(boton("Devolver al proveedor"));
    await expect.element(page.getByText(seVe)).toBeVisible();
    expect(avisaAlSalir()).toBe(true);
    expect(irA).not.toHaveBeenCalled();
  });

  it("muestra cada producto del depósito con lo que hay y su cantidad a devolver, sin preguntar el depósito si es uno solo; el botón nace apagado", async () => {
    await render(pantalla(servidorFalso()));
    await expect.element(page.getByText("Leche entera 1 L")).toBeVisible();
    await expect.element(page.getByText("24 Unidad")).toBeVisible();
    await expect.element(page.getByText("Harina 000")).toBeVisible();
    await expect.element(page.getByText("3.000 Gramo")).toBeVisible();
    await expect.element(page.getByLabelText("Depósito")).not.toBeInTheDocument();
    await expect.element(boton("Devolver al proveedor")).toBeDisabled();
  });

  it("con varios depósitos de cuarentena o rechazo pide elegir cuál y solo muestra los productos de ese", async () => {
    await render(
      pantalla(servidorFalso(), {
        hoja: {
          ...hoja,
          depositos: [
            ...hoja.depositos,
            { id: ID_OTRO_DEPOSITO, nombre: "Cuarentena", productos: [] },
          ],
        },
      }),
    );
    await expect.element(page.getByText("Leche entera 1 L")).not.toBeInTheDocument();
    await userEvent.selectOptions(page.getByLabelText("Depósito"), "Rechazo");
    await expect.element(page.getByText("Leche entera 1 L")).toBeVisible();
    await userEvent.selectOptions(page.getByLabelText("Depósito"), "Cuarentena");
    await expect.element(page.getByText("Leche entera 1 L")).not.toBeInTheDocument();
  });

  it("sin depósitos con nada para devolver dice «Sin resultados» y el botón sigue apagado", async () => {
    await render(pantalla(servidorFalso(), { hoja: { ...hoja, depositos: [] } }));
    await expect.element(page.getByText("Sin resultados")).toBeVisible();
    await expect.element(boton("Devolver al proveedor")).toBeDisabled();
  });

  it("el pedido sale con proveedor, depósito, motivo y SOLO los productos con cantidad escrita; la cantidad viaja como texto y con la clave del intento", async () => {
    const servidor = servidorFalso();
    await render(pantalla(servidor));
    await cargarLaDevolucion("4");
    await expect.element(boton("Devolver al proveedor")).toBeEnabled();
    tocar(boton("Devolver al proveedor"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    const pedido = servidor.pedidos[0] as Record<string, unknown>;
    expect(Object.keys(pedido).sort()).toEqual([
      "clave",
      "depositoId",
      "lineas",
      "motivoId",
      "proveedorId",
    ]);
    expect(pedido["clave"]).toMatch(UUID);
    expect(pedido["proveedorId"]).toBe(ID_PROVEEDOR);
    expect(pedido["depositoId"]).toBe(ID_DEPOSITO);
    expect(pedido["motivoId"]).toBe(ID_MOTIVO);
    expect(pedido["lineas"]).toEqual([{ productoId: ID_LECHE, cantidad: "4" }]);
  });

  it("al elegir el proveedor pide sus compras con algo por devolver; con la cantidad escrita ofrece de cuál viene el producto (opcional) y la elegida viaja con su línea", async () => {
    const servidor = servidorFalso();
    await render(pantalla(servidor));
    await cargarLaDevolucion("4");
    await vi.waitFor(() =>
      expect(servidor.pedidosDeCompras).toEqual([{ proveedorId: ID_PROVEEDOR }]),
    );
    const selector = page.getByLabelText("Compra");
    // El producto sin compras ofrecidas (la harina) no lleva selector: solo el de la leche.
    await expect.element(selector).toBeVisible();
    await expect.element(selector.getByRole("option", { name: "Sin elegir" })).toBeInTheDocument();
    await userEvent.selectOptions(selector, "Compra 14 · 24/11/2026 · Recibido 10 Unidad");
    tocar(boton("Devolver al proveedor"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    expect((servidor.pedidos[0] as { lineas: unknown[] }).lineas).toEqual([
      { productoId: ID_LECHE, cantidad: "4", recepcionId: ID_COMPRA, lineaDeRecepcion: 1 },
    ]);
  });

  it("sin elegir compra («Sin elegir») la línea sale como siempre, sin origen", async () => {
    const servidor = servidorFalso();
    await render(pantalla(servidor));
    await cargarLaDevolucion("4");
    await expect.element(page.getByLabelText("Compra")).toBeVisible();
    tocar(boton("Devolver al proveedor"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    expect((servidor.pedidos[0] as { lineas: unknown[] }).lineas).toEqual([
      { productoId: ID_LECHE, cantidad: "4" },
    ]);
  });

  it("sin cantidad escrita no se ofrece la compra", async () => {
    const servidor = servidorFalso();
    await render(pantalla(servidor));
    await expect.element(page.getByLabelText("Compra")).not.toBeInTheDocument();
  });

  it("con un proveedor sin compras por devolver no hay selector de compra", async () => {
    const sinCompras = servidorFalso();
    await render(
      pantalla(sinCompras, {
        comprasParaDevolver: () =>
          Promise.resolve({ ok: true, dato: { compraObligatoria: false, lineas: [] } }),
      }),
    );
    await cargarLaDevolucion("4");
    await expect.element(page.getByLabelText("Compra")).not.toBeInTheDocument();
  });

  it("sin recepción separada (compra obligatoria) sin elegir la compra no se envía; elegida, viaja con la línea", async () => {
    const servidor = servidorFalso();
    await render(
      pantalla(servidor, {
        comprasParaDevolver: () =>
          Promise.resolve({
            ok: true,
            dato: {
              compraObligatoria: true,
              lineas: [
                {
                  recepcionId: ID_COMPRA,
                  compraNumero: 14,
                  fechaNegocio: "2026-11-24",
                  linea: 1,
                  productoId: ID_LECHE,
                  recibido: "10.0000",
                },
              ],
            },
          }),
      }),
    );
    await cargarLaDevolucion("4");
    await expect.element(page.getByLabelText("Compra")).toBeVisible();
    await expect.element(boton("Devolver al proveedor")).toBeDisabled();
    await userEvent.selectOptions(page.getByLabelText("Compra"), `${ID_COMPRA}|1`);
    tocar(boton("Devolver al proveedor"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    expect((servidor.pedidos[0] as { lineas: unknown[] }).lineas).toEqual([
      { productoId: ID_LECHE, cantidad: "4", recepcionId: ID_COMPRA, lineaDeRecepcion: 1 },
    ]);
  });

  it("el remito de devolución es opcional: sin escribirlo no viaja; escrito, viaja completo (número y fecha)", async () => {
    const servidor = servidorFalso();
    await render(pantalla(servidor));
    await cargarLaDevolucion("4");
    await userEvent.type(page.getByLabelText("Número"), "R-0001");
    await userEvent.fill(page.getByLabelText("Fecha del remito"), "2026-11-30");
    tocar(boton("Devolver al proveedor"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    expect((servidor.pedidos[0] as { remito: unknown }).remito).toEqual({
      numero: "R-0001",
      fecha: "2026-11-30",
    });
  });

  it("no replica el tope: una cantidad mayor que lo que hay igual se manda (lo decide el servidor) y su rechazo se muestra", async () => {
    const servidor = servidorFalso(() =>
      Promise.resolve({
        ok: false,
        error: errorDeCodigo("COMPRAS_ACCION_NO_PERMITIDA"),
      }),
    );
    await render(pantalla(servidor));
    await cargarLaDevolucion("999");
    tocar(boton("Devolver al proveedor"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    expect((servidor.pedidos[0] as { lineas: unknown[] }).lineas).toEqual([
      { productoId: ID_LECHE, cantidad: "999" },
    ]);
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
  });

  it("un doble toque (tres, en el mismo instante) es UNA devolución, y al terminar abre su detalle", async () => {
    const servidor = servidorFalso(
      () =>
        new Promise((resolver) =>
          setTimeout(
            () =>
              resolver({
                ok: true,
                dato: { devolucionId: ID_DEVOLUCION, numero: 1, yaExistia: false },
              }),
            60,
          ),
        ),
    );
    const irA = vi.fn();
    await render(pantalla(servidor, { irA }));
    await cargarLaDevolucion();
    tocar(boton("Devolver al proveedor"));
    tocar(boton("Devolver al proveedor"));
    tocar(boton("Devolver al proveedor"));
    await vi.waitFor(() => expect(irA).toHaveBeenCalledTimes(1));
    expect(irA).toHaveBeenCalledWith(`/compras/devoluciones/${ID_DEVOLUCION}`);
    expect(servidor.pedidos).toHaveLength(1);
  });

  it("un reintento tras un resultado inesperado manda la MISMA clave con el MISMO pedido", async () => {
    let n = 0;
    const servidor = servidorFalso(() => {
      n += 1;
      return Promise.resolve(
        n === 1
          ? {
              ok: false,
              error: { presentacion: "INESPERADO", codigo: "ERROR_INTERNO", referencia: "PD-1" },
            }
          : { ok: true, dato: { devolucionId: ID_DEVOLUCION, numero: 1, yaExistia: true } },
      ) as Promise<Hecha>;
    });
    const irA = vi.fn();
    await render(pantalla(servidor, { irA, esperaEntreVerificacionesMs: 10 }));
    await cargarLaDevolucion();
    tocar(boton("Devolver al proveedor"));
    await vi.waitFor(() => expect(irA).toHaveBeenCalledTimes(1), { timeout: 5000 });
    expect(servidor.pedidos.length).toBeGreaterThanOrEqual(2);
    expect(servidor.pedidos[1]).toEqual(servidor.pedidos[0]);
  });

  it("cumple accesibilidad (axe) con la hoja cargada", async () => {
    await render(pantalla(servidorFalso()));
    await cargarLaDevolucion();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });
});

const lista: ListaDeDevolucionesParaLaPantalla = {
  devoluciones: [
    {
      devolucionId: ID_DEVOLUCION,
      numero: 14,
      proveedor: "Distribuidora Central",
      motivo: "Temperatura",
      fechaNegocio: "2026-11-24",
      estado: "CONFIRMADA",
      notaPendiente: false,
      renglones: 1,
    },
  ],
  siguiente: null,
};

describe("Devoluciones: la lista", () => {
  it("una fila por devolución con enlace al detalle; «Devolver al proveedor» solo con permiso", async () => {
    const { rerender } = await render(
      <PantallaDeListaDeDevoluciones lista={lista} textos={textos} />,
    );
    await expect
      .element(
        page.getByRole("link", {
          name: "Devolución 14 · Distribuidora Central, Temperatura · 24/11/2026",
        }),
      )
      .toHaveAttribute("href", `/compras/devoluciones/${ID_DEVOLUCION}`);
    await expect
      .element(page.getByRole("link", { name: "Devolver al proveedor" }))
      .not.toBeInTheDocument();
    await rerender(<PantallaDeListaDeDevoluciones lista={lista} textos={textos} puedeDevolver />);
    await expect
      .element(page.getByRole("link", { name: "Devolver al proveedor" }))
      .toHaveAttribute("href", "/compras/devoluciones/nueva");
  });

  it("vacía dice «Sin resultados»; cumple accesibilidad", async () => {
    await render(
      <PantallaDeListaDeDevoluciones
        lista={{ devoluciones: [], siguiente: null }}
        textos={textos}
        puedeDevolver
      />,
    );
    await expect.element(page.getByText("Sin resultados")).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });
});

const ficha: FichaDeDevolucionParaLaPantalla = {
  devolucionId: ID_DEVOLUCION,
  numero: 14,
  proveedor: "Distribuidora Central",
  motivo: "Temperatura",
  fechaNegocio: "2026-11-24",
  estado: "CONFIRMADA",
  notaPendiente: false,
  motivoDeAnulacion: null,
  facturaDeLaNotaId: null,
  remito: null,
  lineas: [{ numero: 1, producto: "Leche entera 1 L", cantidad: "24.0000", unidadId: "UNIDAD" }],
};

describe("Devoluciones: el detalle y «Anular devolución»", () => {
  const anular = (resultado: ResultadoDeLaDevolucion = DEVOLUCION_INICIAL) => {
    const motivos: string[] = [];
    const accion = (_previo: ResultadoDeLaDevolucion, datos: FormData) => {
      const motivo = datos.get("motivo");
      motivos.push(typeof motivo === "string" ? motivo : "");
      return Promise.resolve(resultado);
    };
    return { accion, motivos };
  };

  it("muestra el proveedor, el motivo y las líneas con su cantidad; sin permiso no hay botón de anular", async () => {
    await render(<PantallaDeDetalleDeDevolucion ficha={ficha} textos={textos} />);
    await expect.element(page.getByText("Distribuidora Central · 24/11/2026")).toBeVisible();
    await expect.element(page.getByText("Temperatura")).toBeVisible();
    await expect.element(page.getByText("Leche entera 1 L")).toBeVisible();
    await expect.element(page.getByText("24 Unidad")).toBeVisible();
    await expect.element(boton("Anular devolución")).not.toBeInTheDocument();
  });

  it("el detalle muestra el remito de devolución si se escribió", async () => {
    await render(
      <PantallaDeDetalleDeDevolucion
        ficha={{ ...ficha, remito: { numero: "R-0001", fecha: "2026-11-30" } }}
        textos={textos}
      />,
    );
    await expect.element(page.getByText("Remito del proveedor")).toBeVisible();
    await expect.element(page.getByText("R-0001 · 30/11/2026")).toBeVisible();
  });

  it("con permiso, «Anular devolución» abre la hoja que pide el motivo (obligatorio) y lo envía", async () => {
    const { accion, motivos } = anular();
    await render(
      <PantallaDeDetalleDeDevolucion
        ficha={ficha}
        textos={textos}
        acciones={{ devolver: true, anular: true }}
        accionDeAnular={accion}
      />,
    );
    tocar(boton("Anular devolución"));
    const confirmar = page.getByRole("dialog").getByRole("button", { name: "Anular", exact: true });
    await expect.element(confirmar).toBeDisabled();
    await userEvent.type(page.getByRole("dialog").getByLabelText("Motivo"), "Error de carga");
    tocar(confirmar);
    await vi.waitFor(() => expect(motivos).toEqual(["Error de carga"]));
  });

  it("una devolución anulada muestra «Anulada» y su motivo, y no ofrece anular otra vez", async () => {
    await render(
      <PantallaDeDetalleDeDevolucion
        ficha={{ ...ficha, estado: "ANULADA", motivoDeAnulacion: "Error de carga" }}
        textos={textos}
        acciones={{ devolver: true, anular: true }}
        accionDeAnular={anular().accion}
      />,
    );
    await expect.element(page.getByText("Anulada", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Error de carga")).toBeVisible();
    await expect.element(boton("Anular devolución")).not.toBeInTheDocument();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });
});
