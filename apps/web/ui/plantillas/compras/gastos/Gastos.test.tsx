import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../../src/capacidades/experiencia/respuesta";
import type { ResultadoDeHoja } from "../../../patrones/HojaDeAccionConMotivo.cliente";
import {
  restaurarConexion,
  tocar,
  violacionesDeAccesibilidad,
  avisaAlSalir,
} from "../../../pruebas/ayudas";
import { textosDeNuevaCompra } from "../nueva/textos-de-nueva-compra";
import { PantallaDeAjustarImputacion } from "./PantallaDeAjustarImputacion.cliente";
import { PantallaDeFichaDeGasto } from "./PantallaDeFichaDeGasto";
import { PantallaDeListaDeGastos } from "./PantallaDeListaDeGastos";
import { PantallaDeNuevoGasto } from "./PantallaDeNuevoGasto.cliente";
import type { FichaDeGastoParaLaPantalla, ListaDeGastosParaLaPantalla } from "./modelo-de-gastos";
import { textosDeGastos } from "./textos-de-gastos";
import { PUNTOS_DE_VENTA_FALSOS } from "../puntos-de-venta-falsos";

/**
 * «Gastos» en Chromium (Compras GS-2): la lista con su estado, rubro, período y total (sin importes si no hay `costos.ver`), la ficha con los renglones y la imputación por sucursal, y «Nuevo gasto»: el botón
 * apagado hasta que el gasto está completo, una fila de porcentaje por sucursal, lo que viaja al servidor (solo lo declarado, con la misma clave en todo el intento), el doble toque (UN pedido) y el rechazo del
 * servidor tal cual. Sin violaciones de accesibilidad (axe).
 */
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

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

const AVISO_DEL_PERIODO =
  "El comprobante es de un mes anterior. Entra en el período indicado arriba; podés cambiarlo.";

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
  motivoDeAnulacion: null,
  ajusteVigente: 0,
  historial: [],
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
    await expect.element(page.getByText("Casa central · 60 % · $ 7.260,00")).toBeVisible();
    await expect.element(page.getByText("Norte · 40 % · $ 4.840,00")).toBeVisible();
    await expect
      .element(page.getByText("Sin sucursal (administración central) · 0,01 % · $ 0,00"))
      .toBeVisible();
    await expect.element(page.getByText("$ 12.100,00")).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it.each([
    ["dos sucursales", ["66.67", "33.33"], ["66,67", "33,33"]],
    ["tres sucursales", ["33.34", "33.33", "33.33"], ["33,34", "33,33", "33,33"]],
  ])(
    "el reparto con resto entre %s se ve con coma, en la ficha y en el historial",
    async (_caso, porcentajes, vistos) => {
      const reparto = porcentajes.map((porcentaje, i) => ({
        sucursalId: [CENTRO, NORTE, null][i] ?? null,
        porcentaje,
      }));
      await render(
        ficha({
          totales: null,
          imputaciones: reparto.map((r) => ({ ...r, importe: null })),
          historial: [
            {
              numero: 1,
              registradoPor: null,
              registradoEn: null,
              motivo: "Ajuste",
              imputaciones: reparto,
            },
          ],
        }),
      );
      const nombres = ["Casa central", "Norte", "Sin sucursal (administración central)"];
      const texto = () => document.body.textContent ?? "";
      for (const [i, visto] of vistos.entries())
        await expect.element(page.getByText(`${nombres[i]} · ${visto} %`).first()).toBeVisible();
      for (const porcentaje of porcentajes) expect(texto()).not.toContain(porcentaje);
    },
  );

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
    await expect.element(page.getByText("Casa central · 100 %")).toBeVisible();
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

describe("Ficha de un gasto: ajustar, anular e historial (GS-3)", () => {
  const conAcciones = (
    cambios: Partial<FichaDeGastoParaLaPantalla> = {},
    acciones = { puedeAjustar: true, puedeAnular: true },
    accionDeAnular: (previo: ResultadoDeHoja, datos: FormData) => Promise<ResultadoDeHoja> = () =>
      Promise.resolve({ estado: "HECHO", ruta: "/x" }),
  ) => (
    <PantallaDeFichaDeGasto
      ficha={{ ...FICHA, ...cambios }}
      textos={textos}
      deLaFactura={textosDeNuevaCompra()}
      sucursales={SUCURSALES}
      acciones={acciones}
      accionDeAnular={accionDeAnular}
    />
  );

  it("con permiso ofrece «Ajustar imputación» (un enlace a su pantalla) y «Anular»; sin permiso no ofrece ninguna", async () => {
    await render(conAcciones());
    await expect
      .element(page.getByRole("link", { name: "Ajustar imputación" }))
      .toHaveAttribute("href", `/compras/gastos/${ID}/ajustar`);
    await expect.element(page.getByRole("button", { name: "Anular" })).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("sin permiso no hay ninguna acción, y un gasto anulado tampoco las ofrece y muestra su motivo", async () => {
    await render(conAcciones({}, { puedeAjustar: false, puedeAnular: false }));
    await expect
      .element(page.getByRole("link", { name: "Ajustar imputación" }))
      .not.toBeInTheDocument();
    await expect.element(page.getByRole("button", { name: "Anular" })).not.toBeInTheDocument();
  });

  it("un gasto anulado no ofrece ninguna acción y dice por qué se anuló", async () => {
    await render(conAcciones({ estado: "ANULADO", motivoDeAnulacion: "Se cargó mal" }));
    await expect.element(page.getByText("Se cargó mal")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Ajustar imputación" }))
      .not.toBeInTheDocument();
    await expect.element(page.getByRole("button", { name: "Anular" })).not.toBeInTheDocument();
  });

  it("«Anular» abre una hoja que pide el motivo; la confirmación queda apagada en blanco y manda el motivo escrito", async () => {
    const motivos: string[] = [];
    await render(
      conAcciones({}, { puedeAjustar: false, puedeAnular: true }, (_previo, datos) => {
        motivos.push(datos.get("motivo") as string);
        return Promise.resolve({ estado: "HECHO", ruta: "/compras/gastos" });
      }),
    );
    tocar(page.getByRole("button", { name: "Anular", exact: true }));
    const confirmar = page.getByRole("dialog").getByRole("button", { name: "Anular", exact: true });
    await expect.element(confirmar).toBeDisabled();
    await userEvent.type(page.getByRole("dialog").getByLabelText("Motivo"), "Se cargó mal");
    tocar(confirmar);
    await vi.waitFor(() => expect(motivos).toEqual(["Se cargó mal"]));
  });

  it("el historial muestra la imputación original y cada ajuste con quién, cuándo y por qué; sin ajustes no hay historial", async () => {
    await render(
      conAcciones({
        ajusteVigente: 1,
        historial: [
          {
            numero: 0,
            motivo: null,
            registradoPor: null,
            registradoEn: null,
            imputaciones: [{ sucursalId: CENTRO, porcentaje: "100.00" }],
          },
          {
            numero: 1,
            motivo: "El medidor es compartido",
            registradoPor: "ana@hotel.test",
            registradoEn: "2026-12-04T15:00:00.000Z",
            imputaciones: [
              { sucursalId: CENTRO, porcentaje: "60.00" },
              { sucursalId: NORTE, porcentaje: "40.00" },
            ],
          },
        ],
      }),
    );
    await expect.element(page.getByText("Historial de imputación").first()).toBeVisible();
    await expect
      .element(page.getByText("ana@hotel.test · 04/12/2026 · El medidor es compartido"))
      .toBeVisible();
    await expect.element(page.getByText("Casa central · 100 %")).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("sin ajustes (solo la original) no hay sección de historial", async () => {
    await render(
      conAcciones({
        historial: [
          {
            numero: 0,
            motivo: null,
            registradoPor: null,
            registradoEn: null,
            imputaciones: [{ sucursalId: CENTRO, porcentaje: "100.00" }],
          },
        ],
      }),
    );
    await expect.element(page.getByText("Historial de imputación")).not.toBeInTheDocument();
  });
});

describe("Ficha de un gasto: «Esa salida ya tiene factura» (GS-MARCA)", () => {
  const SALIDA = "aaaaaaaa-1111-4222-8333-444444444444";
  const MARCA = "bbbbbbbb-1111-4222-8333-444444444444";
  type Accion = (previo: ResultadoDeHoja, datos: FormData) => Promise<ResultadoDeHoja>;
  const hecha: Accion = () => Promise.resolve({ estado: "HECHO", ruta: "/x" });
  const conSalidas = (
    accionDeMarcar: Accion | null,
    accionDeAnularLaMarca: Accion | null,
    cambios: Partial<FichaDeGastoParaLaPantalla> = {},
  ) => (
    <PantallaDeFichaDeGasto
      ficha={{ ...FICHA, ...cambios }}
      textos={textos}
      deLaFactura={textosDeNuevaCompra()}
      sucursales={SUCURSALES}
      acciones={{ puedeAjustar: false, puedeAnular: false }}
      salidas={{
        candidatas: [
          {
            salidaId: SALIDA,
            fechaNegocio: "2026-11-24",
            motivo: "Limpieza general",
            accion: accionDeMarcar,
          },
        ],
        marcadas: [
          {
            marcaId: MARCA,
            salida: { fechaNegocio: "2026-11-20", motivo: "Limpieza de verano" },
            motivoDeLaMarca: "Ya llegó la factura",
            registradoPor: "gerente@hotel.test",
            registradoEn: "2026-11-25T15:00:00Z",
            accion: accionDeAnularLaMarca,
          },
        ],
      }}
    />
  );

  it("con permiso muestra el aviso con la salida y su botón, y la marca vigente con quién, cuándo y por qué y su «Anular»; sin importes ni nombres de terceros", async () => {
    await render(conSalidas(hecha, hecha));
    await expect
      .element(
        page.getByText(
          "Hay una salida de caja por el mismo importe en esta sucursal en los últimos 15 días",
        ),
      )
      .toBeVisible();
    await expect.element(page.getByText("Limpieza general", { exact: false })).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Esa salida ya tiene factura", exact: true }))
      .toBeVisible();
    await expect.element(page.getByText("Ya llegó la factura", { exact: false })).toBeVisible();
    await expect.element(page.getByText("gerente@hotel.test", { exact: false })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Anular", exact: true })).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("con letra grande (o una fuente más ancha) el texto de la salida no se achica a cero al lado de su botón", async () => {
    document.documentElement.style.fontSize = "28px";
    try {
      await render(conSalidas(hecha, hecha));
      const texto = page.getByText("Limpieza general", { exact: false }).first().element();
      expect(texto.getBoundingClientRect().width).toBeGreaterThan(20);
      await expect
        .element(page.getByText("Limpieza general", { exact: false }).first())
        .toBeVisible();
    } finally {
      document.documentElement.style.fontSize = "";
    }
  });

  it("sin permiso (acciones en nulo) no hay aviso ni botón; sin salidas no hay nada", async () => {
    await render(conSalidas(null, null));
    await expect
      .element(page.getByText("Hay una salida de caja por el mismo importe", { exact: false }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Esa salida ya tiene factura", exact: true }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Anular", exact: true }))
      .not.toBeInTheDocument();
  });

  it("marcar pide el motivo (apagado en blanco), manda solo el motivo escrito y un doble toque es UN envío", async () => {
    const motivos: string[] = [];
    await render(
      conSalidas((_previo, datos) => {
        motivos.push(datos.get("motivo") as string);
        return new Promise((resolver) => {
          setTimeout(
            () =>
              resolver({ estado: "ERROR", error: errorDeCodigo("COMPRAS_ACCION_NO_PERMITIDA") }),
            50,
          );
        });
      }, null),
    );
    tocar(page.getByRole("button", { name: "Esa salida ya tiene factura", exact: true }));
    const confirmar = page
      .getByRole("dialog")
      .getByRole("button", { name: "Esa salida ya tiene factura", exact: true });
    await expect.element(confirmar).toBeDisabled();
    await userEvent.type(page.getByRole("dialog").getByLabelText("Motivo"), "Ya llegó la factura");
    tocar(confirmar);
    await expect.element(confirmar).toBeDisabled();
    tocar(confirmar);
    await vi.waitFor(() => expect(motivos).toEqual(["Ya llegó la factura"]));
    await new Promise((r) => setTimeout(r, 150));
    expect(motivos).toEqual(["Ya llegó la factura"]);
  });

  it("anular la marca pide el motivo y lo manda; el rechazo del servidor se muestra y conserva lo escrito", async () => {
    const motivos: string[] = [];
    await render(
      conSalidas(null, (_previo, datos) => {
        motivos.push(datos.get("motivo") as string);
        return Promise.resolve({
          estado: "ERROR",
          error: errorDeCodigo("COMPRAS_ACCION_NO_PERMITIDA"),
        } as ResultadoDeHoja);
      }),
    );
    tocar(page.getByRole("button", { name: "Anular", exact: true }));
    const confirmar = page.getByRole("dialog").getByRole("button", { name: "Anular", exact: true });
    await expect.element(confirmar).toBeDisabled();
    await userEvent.type(page.getByRole("dialog").getByLabelText("Motivo"), "Me equivoqué");
    tocar(confirmar);
    await vi.waitFor(() => expect(motivos).toEqual(["Me equivoqué"]));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect
      .element(page.getByRole("dialog").getByLabelText("Motivo"))
      .toHaveValue("Me equivoqué");
  });
});

describe("Ajustar imputación (GS-3)", () => {
  function servidorFalso(
    respuesta: () => Promise<
      Respuesta<{ comprobanteId: string; numero: number; yaExistia: boolean; yaEstaba: boolean }>
    > = () =>
      Promise.resolve({
        ok: true,
        dato: { comprobanteId: ID, numero: 1, yaExistia: false, yaEstaba: false },
      }),
  ) {
    const pedidos: Record<string, unknown>[] = [];
    return {
      pedidos,
      ajustar: (pedido: unknown) => {
        pedidos.push(pedido as Record<string, unknown>);
        return respuesta();
      },
    };
  }
  const pantalla = (servidor: ReturnType<typeof servidorFalso>, irA = vi.fn()) => (
    <PantallaDeAjustarImputacion
      textos={textos}
      comprobanteId={ID}
      ajusteVigente={0}
      vigente={[{ sucursalId: CENTRO, porcentaje: "100.00" }]}
      sucursales={SUCURSALES}
      ajustar={servidor.ajustar}
      irA={irA}
      esperaEntreVerificacionesMs={5}
    />
  );

  it("muestra el aviso de que el ajuste no cambia el cargo, el IVA ni la deuda; parte del reparto vigente; el botón está apagado hasta que hay motivo", async () => {
    const servidor = servidorFalso();
    await render(pantalla(servidor));
    await expect
      .element(
        page.getByText(
          "El ajuste no cambia el cargo, el IVA ni lo que se le debe al proveedor por sucursal",
        ),
      )
      .toBeVisible();
    await expect.element(page.getByLabelText("Casa central")).toHaveValue("100,00");
    await expect.element(page.getByLabelText("Norte")).toHaveValue("");
    await expect.element(page.getByRole("button", { name: "Guardar" })).toBeDisabled();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("el rechazo por repartir una diferencia (DEC-COM-232) se muestra en pesos y deja volver a intentar", async () => {
    const servidor = servidorFalso(() =>
      Promise.resolve({
        ok: false as const,
        error: {
          codigo: "COMPRAS_DIFERENCIA_NO_SE_REPARTE",
          clave: "compras.error.diferencia_no_se_reparte",
          presentacion: "AVISO",
          parametros: { importe: "1234.50" },
        } as never,
      }),
    );
    await render(pantalla(servidor));
    await userEvent.fill(page.getByLabelText("Casa central"), "60");
    await userEvent.fill(page.getByLabelText("Norte"), "40");
    await userEvent.type(page.getByLabelText("Motivo del ajuste"), "El medidor es compartido");
    tocar(page.getByRole("button", { name: "Guardar" }));
    await expect
      .element(page.getByText("La diferencia es de $ 1.234,50", { exact: false }))
      .toBeVisible();
    await expect.element(page.getByRole("button", { name: "Guardar" })).toBeEnabled();
  });

  it("manda solo lo declarado (el reparto, el motivo, el ajuste que vio y la clave del intento); un doble toque es UN pedido; al terminar abre la ficha", async () => {
    const servidor = servidorFalso();
    const irA = vi.fn();
    await render(pantalla(servidor, irA));
    await userEvent.fill(page.getByLabelText("Casa central"), "60");
    await userEvent.fill(page.getByLabelText("Norte"), "40");
    await userEvent.fill(page.getByLabelText("Motivo del ajuste"), "El medidor es compartido");
    const guardar = page.getByRole("button", { name: "Guardar" });
    await expect.element(guardar).toBeEnabled();
    tocar(guardar);
    tocar(guardar);
    await vi.waitFor(() => {
      expect(irA).toHaveBeenCalledWith(`/compras/gastos/${ID}`);
    });
    expect(servidor.pedidos).toHaveLength(1);
    const pedido = servidor.pedidos[0] ?? {};
    expect(Object.keys(pedido).sort()).toEqual(
      ["clave", "comprobanteId", "imputaciones", "motivo", "sobreAjuste"].sort(),
    );
    expect(pedido["clave"]).toMatch(UUID);
    expect(pedido).toMatchObject({
      comprobanteId: ID,
      sobreAjuste: 0,
      motivo: "El medidor es compartido",
      imputaciones: [
        { sucursalId: CENTRO, porcentaje: "60" },
        { sucursalId: NORTE, porcentaje: "40" },
      ],
    });
  });

  it("el rechazo del servidor (la imputación cambió, o no suman 100) se muestra tal cual y lo escrito se conserva", async () => {
    const servidor = servidorFalso(() =>
      Promise.resolve({
        ok: false,
        error: {
          codigo: "COMPRAS_GASTO_IMPUTACION_CAMBIO",
          clave: "compras.gasto.imputacion_cambio",
          presentacion: "AVISO",
        },
      } as never),
    );
    await render(pantalla(servidor));
    await userEvent.fill(page.getByLabelText("Norte"), "40");
    await userEvent.fill(page.getByLabelText("Motivo del ajuste"), "Medidor compartido");
    tocar(page.getByRole("button", { name: "Guardar" }));
    await expect
      .element(page.getByText("La imputación cambió mientras la mirabas; revisá la vigente"))
      .toBeVisible();
    await expect
      .element(page.getByLabelText("Motivo del ajuste"))
      .toHaveValue("Medidor compartido");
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
            diferenciaDelTotal: { estado: "IGUAL" as const, diferencia: "0.00", tope: "1.00" },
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
      puntosDeVenta={PUNTOS_DE_VENTA_FALSOS}
      hoy="2026-10-11"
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
    await userEvent.selectOptions(page.getByLabelText("Punto de venta"), "4");
    await userEvent.type(page.getByLabelText("Número"), "5678");
    await userEvent.fill(page.getByLabelText("Fecha de la factura"), "2026-10-15");
    await userEvent.selectOptions(page.getByLabelText("Rubro 1"), RUBRO_LUZ);
    await userEvent.type(page.getByLabelText("Neto de la línea"), "10000");
    await userEvent.type(page.getByLabelText("Total según la factura"), "12100");
    await userEvent.type(page.getByLabelText("Casa central"), "60");
    await userEvent.type(page.getByLabelText("Norte"), "40");
  }

  it("avisa al salir con datos; recién abierta no; guardado, se apaga antes de ir a la ficha", async () => {
    const avisabaAlSalir: boolean[] = [];
    await render(pantalla(servidorFalso(), { irA: () => avisabaAlSalir.push(avisaAlSalir()) }));
    expect(avisaAlSalir()).toBe(false);
    await cargarElGasto();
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
        ReturnType<Parameters<typeof PantallaDeNuevoGasto>[0]["registrar"]>
      >),
    );
    await render(pantalla(servidor, { irA }));
    await cargarElGasto();
    tocar(boton("Guardar"));
    await expect.element(page.getByText(seVe)).toBeVisible();
    expect(avisaAlSalir()).toBe(true);
    expect(irA).not.toHaveBeenCalled();
  });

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

  it("percepciones (PERCEP-1): los seis campos por tipo; sale la lista por tipo con el cargo; «otro tributo» sin descripción deja «Guardar» apagado", async () => {
    const servidor = servidorFalso();
    await render(pantalla(servidor));
    await cargarElGasto();
    await userEvent.type(page.getByLabelText("Percepción municipal"), "25");
    await userEvent.type(page.getByLabelText("Impuesto interno"), "5");
    await userEvent.type(page.getByLabelText("Otro tributo", { exact: true }), "3");
    await expect
      .element(page.getByLabelText("Descripción del tributo"))
      .toHaveAttribute("aria-invalid", "true");
    await expect.element(boton("Guardar")).toBeDisabled();
    await userEvent.type(page.getByLabelText("Descripción del tributo"), "Tasa");
    tocar(boton("Guardar"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    const pedido = servidor.pedidos[0] as { gasto: Record<string, unknown> };
    expect(pedido.gasto["percepciones"]).toEqual([
      { tipo: "PERCEPCION_MUNICIPAL", importe: "25.00" },
      { tipo: "IMPUESTO_INTERNO", importe: "5.00" },
      { tipo: "OTRO_TRIBUTO", importe: "3.00", descripcion: "Tasa" },
    ]);
  });

  it("período (PERIODO-1): una fecha de un mes anterior precarga el mes actual con el aviso; la del mes actual lo deja vacío y sin aviso; lo tocado a mano no se pisa; sale solo el mes", async () => {
    const servidor = servidorFalso();
    await render(pantalla(servidor));
    await cargarElGasto();
    const periodo = () => (page.getByLabelText("Período").element() as HTMLInputElement).value;
    const aviso = page.getByText(AVISO_DEL_PERIODO, { exact: true });
    expect(periodo()).toBe("");
    await expect.element(aviso).not.toBeInTheDocument();
    await userEvent.fill(page.getByLabelText("Fecha de la factura"), "2026-08-20");
    await vi.waitFor(() => expect(periodo()).toBe("2026-10-01"));
    await expect.element(aviso).toBeVisible();
    await userEvent.fill(page.getByLabelText("Fecha de la factura"), "2026-10-02");
    await vi.waitFor(() => expect(periodo()).toBe(""));
    await expect.element(aviso).not.toBeInTheDocument();
    await userEvent.fill(page.getByLabelText("Fecha de la factura"), "2026-08-20");
    await vi.waitFor(() => expect(periodo()).toBe("2026-10-01"));
    await userEvent.fill(page.getByLabelText("Período"), "2026-09-01");
    await userEvent.fill(page.getByLabelText("Fecha de la factura"), "2026-07-02");
    expect(periodo()).toBe("2026-09-01");
    tocar(boton("Guardar"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    const pedido = servidor.pedidos[0] as { gasto: Record<string, unknown> };
    expect(pedido.gasto).toMatchObject({ fecha: "2026-07-02", periodo: "2026-09" });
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

  describe("el motivo de la diferencia (COM-02b)", () => {
    const REQUERIDO = {
      codigo: "COMPRAS_MOTIVO_DE_DIFERENCIA_REQUERIDO",
      clave: "compras.error.motivo_de_diferencia_requerido",
      presentacion: "AVISO",
    } as const;
    const TEXTO_DEL_REQUERIDO =
      "La diferencia con el total de la factura es mayor que la permitida. Escribí el motivo.";
    const MOTIVO = "El proveedor redondeó el total a mano";
    const campo = () => page.getByLabelText("Motivo de la diferencia");
    /** El servidor cuenta: con el total del papel igual al calculado (12100) no hay diferencia; con otro, se pasa del tope. */
    const cotizarGasto = (gasto: unknown) =>
      Promise.resolve({
        ok: true as const,
        dato: {
          lineas: [{ netoDeLinea: "10000.00", ivaDeLinea: "2100.00" }],
          totalCalculado: "12100.00",
          totalSegunFactura: (gasto as { totalSegunFactura: string }).totalSegunFactura,
          totalCoincide: (gasto as { totalSegunFactura: string }).totalSegunFactura === "12100.00",
          diferenciaDelTotal:
            (gasto as { totalSegunFactura: string }).totalSegunFactura === "12100.00"
              ? { estado: "IGUAL" as const, diferencia: "0.00", tope: "1.00" }
              : { estado: "FUERA_DEL_TOPE" as const, diferencia: "400.00", tope: "1.00" },
        },
      });

    it("dentro del tope no aparece el campo y el gasto se carga sin motivo", async () => {
      const servidor = servidorFalso();
      await render(pantalla(servidor, { cotizarGasto }));
      await cargarElGasto();
      await expect.element(page.getByText("El total coincide con la factura")).toBeVisible();
      await expect.element(campo()).not.toBeInTheDocument();
      tocar(boton("Guardar"));
      await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
      expect(Object.keys((servidor.pedidos[0] as { gasto: object }).gasto)).not.toContain(
        "motivoDeLaDiferencia",
      );
    });

    it("fuera del tope aparece el campo; sin motivo el servidor rechaza y el texto aprobado queda debajo del campo sin perder lo escrito; con el motivo se carga", async () => {
      const servidor = servidorFalso();
      const registrar = (pedido: unknown) => {
        servidor.pedidos.push(pedido as Record<string, unknown>);
        return Promise.resolve(
          "motivoDeLaDiferencia" in (pedido as { gasto: object }).gasto
            ? {
                ok: true as const,
                dato: { comprobanteId: ID, yaExistia: false, repetidoDe: null },
              }
            : { ok: false as const, error: REQUERIDO },
        );
      };
      await render(pantalla(servidor, { cotizarGasto, registrar }));
      await cargarElGasto();
      await userEvent.fill(page.getByLabelText("Total según la factura"), "12500");
      await expect.element(campo()).toBeVisible();
      tocar(boton("Guardar"));
      await expect.element(page.getByText(TEXTO_DEL_REQUERIDO)).toBeVisible();
      expect(document.body.textContent?.split(TEXTO_DEL_REQUERIDO).length).toBe(2);
      expect(document.body.textContent).not.toContain("MOTIVO_DE_DIFERENCIA_REQUERIDO");
      expect((page.getByLabelText("Número").element() as HTMLInputElement).value).toBe("5678");
      await userEvent.fill(campo(), MOTIVO);
      tocar(boton("Guardar"));
      await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(2));
      expect(servidor.pedidos[0]?.["gasto"]).not.toHaveProperty("motivoDeLaDiferencia");
      expect(servidor.pedidos[1]?.["gasto"]).toMatchObject({ motivoDeLaDiferencia: MOTIVO });
    });

    it("si el total vuelve a quedar dentro del tope el campo desaparece y el motivo no viaja; al volver a pasarse no queda el motivo viejo", async () => {
      const servidor = servidorFalso();
      await render(pantalla(servidor, { cotizarGasto }));
      await cargarElGasto();
      await userEvent.fill(page.getByLabelText("Total según la factura"), "12500");
      await userEvent.fill(campo(), MOTIVO);
      await userEvent.fill(page.getByLabelText("Total según la factura"), "12100");
      await expect.element(campo()).not.toBeInTheDocument();
      await userEvent.fill(page.getByLabelText("Total según la factura"), "12500");
      await expect.element(campo()).toBeVisible();
      expect((campo().element() as HTMLTextAreaElement).value).toBe("");
      await userEvent.fill(page.getByLabelText("Total según la factura"), "12100");
      tocar(boton("Guardar"));
      await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
      expect(servidor.pedidos[0]?.["gasto"]).not.toHaveProperty("motivoDeLaDiferencia");
    });
  });

  it("repartido entre dos sucursales y fuera del tope: en el lugar del motivo va el rechazo del servidor con el importe, y no viaja ningún motivo; con una sola parte vuelve el campo", async () => {
    const servidor = servidorFalso();
    const rechazo = {
      codigo: "COMPRAS_DIFERENCIA_NO_SE_REPARTE",
      clave: "compras.error.diferencia_no_se_reparte",
      presentacion: "AVISO",
      parametros: { importe: "400.00" },
    } as const;
    const cotizarGasto = (gasto: unknown) =>
      Promise.resolve({
        ok: true as const,
        dato: {
          lineas: [{ netoDeLinea: "10000.00", ivaDeLinea: "2100.00" }],
          totalCalculado: "12100.00",
          totalSegunFactura: "12500.00",
          totalCoincide: false,
          diferenciaDelTotal: {
            estado: "FUERA_DEL_TOPE" as const,
            diferencia: "400.00",
            tope: "1.00",
          },
          rechazo: (gasto as { seReparte: boolean }).seReparte ? (rechazo as never) : null,
        },
      });
    // El alta rechaza igual, como el servidor de verdad.
    const registrar = (pedido: unknown) => {
      servidor.pedidos.push(pedido as Record<string, unknown>);
      return Promise.resolve({ ok: false as const, error: rechazo as never });
    };
    await render(pantalla(servidor, { cotizarGasto, registrar }));
    await cargarElGasto();
    const texto = page.getByText(
      "La diferencia es de $ 400,00 y no se reparte entre sucursales. Revisá renglones, percepciones o el total. Si el papel está así, cargala a una sola sucursal, con motivo.",
    );
    await expect.element(texto).toBeVisible();
    await expect.element(page.getByLabelText("Motivo de la diferencia")).not.toBeInTheDocument();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    tocar(boton("Guardar"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    expect(servidor.pedidos[0]?.["gasto"]).not.toHaveProperty("motivoDeLaDiferencia");
    // El rechazo del alta no se repite abajo: ya está junto al total.
    await expect.element(boton("Guardar")).toBeEnabled();
    expect(document.body.textContent?.split("no se reparte entre sucursales").length).toBe(2);
    await userEvent.clear(page.getByLabelText("Norte"));
    await userEvent.fill(page.getByLabelText("Casa central"), "100");
    await expect.element(page.getByLabelText("Motivo de la diferencia")).toBeVisible();
    await expect.element(texto).not.toBeInTheDocument();
  });

  it("con 5 sucursales, al tocar «Guardar» el aviso por repartir queda a la vista, también en un segundo intento", async () => {
    await page.viewport(390, 700);
    try {
      const servidor = servidorFalso();
      const rechazo = {
        codigo: "COMPRAS_DIFERENCIA_NO_SE_REPARTE",
        clave: "compras.error.diferencia_no_se_reparte",
        presentacion: "AVISO",
        parametros: { importe: "400.00" },
      } as const;
      const cotizarGasto = async (gasto: unknown) => {
        const r = await servidor.cotizarGasto(gasto);
        return { ok: true as const, dato: { ...r.dato, rechazo: rechazo as never } };
      };
      const registrar = (pedido: unknown) => {
        servidor.pedidos.push(pedido as Record<string, unknown>);
        return Promise.resolve({ ok: false as const, error: rechazo as never });
      };
      const sucursales = [
        ...SUCURSALES,
        { id: "1f1f1f1f-1111-4222-8333-444444444444", nombre: "Sur" },
        { id: "2f2f2f2f-1111-4222-8333-444444444444", nombre: "Este" },
        { id: "3f3f3f3f-1111-4222-8333-444444444444", nombre: "Oeste" },
      ];
      await render(pantalla(servidor, { cotizarGasto, registrar, sucursales }));
      await cargarElGasto();
      const texto = page.getByText("no se reparte entre sucursales", { exact: false });
      await expect.element(texto).toBeVisible();
      const seVeEntero = () => {
        const caja = texto.element().getBoundingClientRect();
        return caja.top >= 0 && caja.bottom <= window.innerHeight;
      };
      for (const intento of [1, 2]) {
        boton("Guardar").element().scrollIntoView({ block: "end" });
        expect(seVeEntero()).toBe(false);
        tocar(boton("Guardar"));
        await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(intento));
        await vi.waitFor(() => expect(seVeEntero()).toBe(true));
      }
    } finally {
      await page.viewport(390, 844);
    }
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

  it("la diferencia que no se reparte se muestra en pesos, con lo que hay que revisar (DEC-COM-232)", async () => {
    const NO_SE_REPARTE = {
      codigo: "COMPRAS_DIFERENCIA_NO_SE_REPARTE",
      clave: "compras.error.diferencia_no_se_reparte",
      parametros: { importe: "1234.50" },
      presentacion: "AVISO",
    } as never;
    const servidor = servidorFalso(() => Promise.resolve({ ok: false, error: NO_SE_REPARTE }));
    await render(pantalla(servidor));
    await cargarElGasto();
    tocar(boton("Guardar"));
    await expect
      .element(
        page.getByText(
          "La diferencia es de $ 1.234,50 y no se reparte entre sucursales. Revisá renglones, percepciones o el total. Si el papel está así, cargala a una sola sucursal, con motivo.",
        ),
      )
      .toBeVisible();
  });

  it("cumple accesibilidad (axe) con el gasto cargado", async () => {
    await render(pantalla(servidorFalso()));
    await cargarElGasto();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });
});
