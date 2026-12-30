import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import {
  CAJA_ABIERTA,
  CAJA_CERRADA,
  CAJA_EN_CIERRE,
  CONTEO,
  GENERICO,
  PERMISOS_NINGUNO,
  PERMISOS_TODOS,
  accionesDelServidor,
} from "./ayudas-de-pruebas";
import {
  importesAlLadoYALaDerecha,
  renglonesSinPisarseNiSalirse,
} from "./renglones-con-letra-grande";
import type { AccionesDeLaPantallaDeCaja } from "./lista-de-caja";
import type { CajaDeLaPantalla } from "./modelo-de-la-caja";
import { PantallaDeCaja } from "./PantallaDeCaja";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import type { ConteoDeLaCaja } from "./modelo-de-conteo-de-caja";

/**
 * La pantalla «Caja» del mostrador en Chromium (maqueta `caja.html`): caja cerrada con el resumen y «Abrir caja», caja abierta con la cabecera «Jornada … · Corte …», el efectivo esperado, la lista de
 * movimientos (solo lectura), los botones apagados por permisos, la sesión en cierre con «Contar» y «Volver», y el error del servidor como texto genérico. Las acciones van simuladas; el servidor decide de verdad.
 */
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => {
  router.push.mockReset();
  router.refresh.mockReset();
});

const pantalla = (
  caja: CajaDeLaPantalla,
  opciones: Partial<{
    permisos: AccionesDeLaPantallaDeCaja;
    conteo: ConteoDeLaCaja | null;
    errorDelConteo: ErrorPublico | null;
    acciones: ReturnType<typeof accionesDelServidor>["acciones"];
  }> = {},
) => (
  <PantallaDeCaja
    cajas={[
      { caja, conteo: opciones.conteo ?? null, errorDelConteo: opciones.errorDelConteo ?? null },
    ]}
    permisos={opciones.permisos ?? PERMISOS_TODOS}
    acciones={opciones.acciones ?? accionesDelServidor().acciones}
    largoMaximoDelTexto={20}
  />
);

describe("caja cerrada", () => {
  it("muestra la caja, «Cerrada», el resumen de la última sesión y «Abrir caja»; es accesible", async () => {
    await render(pantalla(CAJA_CERRADA));
    await expect.element(page.getByRole("heading", { name: "Caja 1", level: 2 })).toBeVisible();
    await expect.element(page.getByText("Cerrada")).toBeVisible();
    await expect.element(page.getByRole("heading", { name: "Última sesión" })).toBeVisible();
    await expect.element(page.getByText("$ 50.800,00")).toBeVisible();
    await expect
      .element(page.getByText("Esperado $ 50.900,00 · Diferencia -$ 100,00"))
      .toBeVisible();
    await expect.element(page.getByText("Conforme", { exact: true })).toBeVisible();
    await expect.element(page.getByText("QR · Sin cuenta")).toBeVisible();
    await expect.element(page.getByText("Faltaron 100 pesos de vuelto")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Abrir caja" })).toBeEnabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin sesión anterior no hay resumen; sin permiso «Abrir caja» sale apagado", async () => {
    await render(pantalla({ ...CAJA_CERRADA, ultimaSesion: null }, { permisos: PERMISOS_NINGUNO }));
    expect(page.getByRole("heading", { name: "Última sesión" }).elements()).toHaveLength(0);
    await expect.element(page.getByRole("button", { name: "Abrir caja" })).toBeDisabled();
  });

  it("«Abrir caja» abre el formulario del fondo inicial y «Cancelar» vuelve", async () => {
    await render(pantalla(CAJA_CERRADA));
    await userEvent.click(page.getByRole("button", { name: "Abrir caja" }));
    await expect.element(page.getByRole("heading", { name: "Abrir caja" })).toBeVisible();
    await expect.element(page.getByLabelText("Fondo inicial")).toBeVisible();
    expect(page.getByText("Sugerido").elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.click(page.getByRole("button", { name: "Cancelar" }));
    await expect.element(page.getByRole("heading", { name: "Caja 1" })).toBeVisible();
  });

  it("abrir manda el fondo y el id de SU caja con una clave; el doble toque es un solo envío y recarga", async () => {
    const { acciones, mocks } = accionesDelServidor();
    let liberar: () => void = () => undefined;
    mocks.abrir.mockImplementation(
      () =>
        new Promise((resolver) => {
          liberar = () => {
            resolver({ ok: true, dato: {} });
          };
        }),
    );
    await render(pantalla(CAJA_CERRADA, { acciones }));
    await userEvent.click(page.getByRole("button", { name: "Abrir caja" }));
    await userEvent.fill(page.getByLabelText("Fondo inicial"), "15000");
    const abrir = page.getByRole("button", { name: "Abrir caja" });
    tocar(abrir);
    tocar(abrir);
    tocar(abrir);
    await vi.waitFor(() => {
      expect(mocks.abrir).toHaveBeenCalledTimes(1);
    });
    const pedido = mocks.abrir.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(pedido).toEqual({
      claveDeIdempotencia: expect.any(String) as string,
      cajaId: "caja-1",
      fondoInicial: "15000.00",
    });
    expect(router.refresh).not.toHaveBeenCalled();
    liberar();
    await vi.waitFor(() => {
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });
    expect(mocks.abrir).toHaveBeenCalledTimes(1);
  });

  it("si la respuesta no llega, reintenta con la MISMA clave y el mismo pedido", async () => {
    const { acciones, mocks } = accionesDelServidor();
    mocks.abrir.mockRejectedValueOnce(new Error("red cortada"));
    await render(pantalla(CAJA_CERRADA, { acciones }));
    await userEvent.click(page.getByRole("button", { name: "Abrir caja" }));
    await userEvent.fill(page.getByLabelText("Fondo inicial"), "100");
    tocar(page.getByRole("button", { name: "Abrir caja" }));
    await expect.element(page.getByText("Verificando si se registró…").first()).toBeVisible();
    await vi.waitFor(
      () => {
        expect(mocks.abrir).toHaveBeenCalledTimes(2);
      },
      { timeout: 6000 },
    );
    expect(mocks.abrir.mock.calls[1]?.[0]).toEqual(mocks.abrir.mock.calls[0]?.[0]);
    await vi.waitFor(() => {
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });
  });

  it("el rechazo del servidor sale como el texto genérico y se puede volver a intentar con otra clave", async () => {
    const { acciones, mocks } = accionesDelServidor();
    mocks.abrir.mockResolvedValueOnce(GENERICO);
    await render(pantalla(CAJA_CERRADA, { acciones }));
    await userEvent.click(page.getByRole("button", { name: "Abrir caja" }));
    await userEvent.fill(page.getByLabelText("Fondo inicial"), "100");
    tocar(page.getByRole("button", { name: "Abrir caja" }));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(router.refresh).not.toHaveBeenCalled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    tocar(page.getByRole("button", { name: "Abrir caja" }));
    await vi.waitFor(() => {
      expect(mocks.abrir).toHaveBeenCalledTimes(2);
    });
    const [primero, segundo] = mocks.abrir.mock.calls.map(
      (c) => c[0] as { claveDeIdempotencia: string },
    );
    expect(segundo?.claveDeIdempotencia).not.toBe(primero?.claveDeIdempotencia);
  });

  it("el fondo vacío o sin permiso no envía", async () => {
    const { acciones, mocks } = accionesDelServidor();
    await render(pantalla(CAJA_CERRADA, { acciones }));
    await userEvent.click(page.getByRole("button", { name: "Abrir caja" }));
    await expect.element(page.getByRole("button", { name: "Abrir caja" })).toBeDisabled();
    tocar(page.getByRole("button", { name: "Abrir caja" }));
    expect(mocks.abrir).not.toHaveBeenCalled();
  });
});

describe("caja abierta", () => {
  it("la cabecera dice «Jornada 09/11/2026 · Corte 06:00», el efectivo esperado y los movimientos en solo lectura; es accesible", async () => {
    await render(pantalla(CAJA_ABIERTA));
    await expect.element(page.getByText("Abierta")).toBeVisible();
    await expect.element(page.getByText("Jornada 09/11/2026 · Corte 06:00")).toBeVisible();
    await expect.element(page.getByText("Efectivo: $ 50.900,00")).toBeVisible();
    await expect.element(page.getByText("-$ 2.500,00")).toBeVisible();
    // La última: la primera es la de «Total por medio».
    await expect.element(page.getByText("Tarjeta de débito · Posnet 1").last()).toBeVisible();
    await expect.element(page.getByText("Fondo inicial", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Anulado")).toBeVisible();
    await expect.element(page.getByText("Anulación · Se cargó mal")).toBeVisible();
    expect(
      page.getByRole("button", { name: /Anular|Ingreso|Egreso|Ajuste|Abrir caja/ }).elements(),
    ).toHaveLength(0);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("totales (DEC-CAJ-134): por medio lo esperado de cada línea y por rubro lo que manda el servidor; la salida dice su rubro antes del motivo", async () => {
    const sesion = CAJA_ABIERTA.sesion as NonNullable<typeof CAJA_ABIERTA.sesion>;
    await render(
      pantalla({
        ...CAJA_ABIERTA,
        sesion: {
          ...sesion,
          movimientos: sesion.movimientos.map((m) =>
            m.id === "mv-3" ? { ...m, rubro: "Librería" } : m,
          ),
          totalesPorRubro: [{ rubro: "Librería", total: { moneda: "ARS", monto: "2500.00" } }],
        },
      }),
    );
    const porMedio = page.getByRole("list", { name: "Total por medio" });
    await expect.element(porMedio.getByText("$ 52.300,00")).toBeVisible();
    await expect.element(porMedio.getByText("$ 9.500,00")).toBeVisible();
    const porRubro = page.getByRole("list", { name: "Total por rubro" });
    await expect.element(porRubro.getByText("Librería")).toBeVisible();
    await expect.element(porRubro.getByText("$ 2.500,00")).toBeVisible();
    await expect.element(page.getByText(/Librería · Compra de hielo/)).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("el cobro de un ingreso de dinero dice su concepto y quién pagó; el importe no cambia", async () => {
    const sesion = CAJA_ABIERTA.sesion as NonNullable<typeof CAJA_ABIERTA.sesion>;
    await render(
      pantalla({
        ...CAJA_ABIERTA,
        sesion: {
          ...sesion,
          movimientos: sesion.movimientos.map((m) =>
            m.id === "mv-2"
              ? {
                  ...m,
                  nombre: "INGRESO_DE_DINERO",
                  ingreso: { concepto: "Venta de leña", quienPago: "Juan" },
                }
              : m,
          ),
        },
      }),
    );
    await expect.element(page.getByText(/Ingreso de dinero · Venta de leña · Juan/)).toBeVisible();
    await expect.element(page.getByText("$ 18.400,00")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("un concepto con forma de marcado se ve como texto y no crea ningún elemento", async () => {
    const sesion = CAJA_ABIERTA.sesion as NonNullable<typeof CAJA_ABIERTA.sesion>;
    await render(
      pantalla({
        ...CAJA_ABIERTA,
        sesion: {
          ...sesion,
          movimientos: sesion.movimientos.map((m) =>
            m.id === "mv-2"
              ? {
                  ...m,
                  ingreso: { concepto: "<img src=x onerror=alert(1)>", quienPago: "<b>Juan</b>" },
                }
              : m,
          ),
        },
      }),
    );
    await expect
      .element(page.getByText(/<img src=x onerror=alert\(1\)> · <b>Juan<\/b>/))
      .toBeVisible();
    expect(document.querySelectorAll("img, b")).toHaveLength(0);
  });

  it("con solo efectivo no repite el total por medio, y sin salidas con rubro no hay total por rubro", async () => {
    const sesion = CAJA_ABIERTA.sesion as NonNullable<typeof CAJA_ABIERTA.sesion>;
    await render(
      pantalla({ ...CAJA_ABIERTA, sesion: { ...sesion, lineas: sesion.lineas.slice(0, 1) } }),
    );
    await expect.element(page.getByText("Efectivo: $ 50.900,00")).toBeVisible();
    expect(page.getByRole("list", { name: /Total por/ }).elements()).toHaveLength(0);
  });

  it("sin permiso «Cerrar caja» sale apagado", async () => {
    await render(pantalla(CAJA_ABIERTA, { permisos: PERMISOS_NINGUNO }));
    await expect.element(page.getByRole("button", { name: "Cerrar caja" })).toBeDisabled();
  });
});

describe("cerrar la caja y contar", () => {
  it("«Cerrar caja» pide iniciar el cierre (una vez aunque se toque dos veces) y recarga", async () => {
    const { acciones, mocks } = accionesDelServidor();
    await render(pantalla(CAJA_ABIERTA, { acciones }));
    const cerrar = page.getByRole("button", { name: "Cerrar caja" });
    tocar(cerrar);
    tocar(cerrar);
    await vi.waitFor(() => {
      expect(mocks.iniciarCierre).toHaveBeenCalledTimes(1);
    });
    expect(mocks.iniciarCierre.mock.calls[0]?.[0]).toEqual({ sesionId: "ses-1" });
    await vi.waitFor(() => {
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });
  });

  it("el rechazo de iniciar el cierre sale como el genérico", async () => {
    const { acciones, mocks } = accionesDelServidor();
    mocks.iniciarCierre.mockResolvedValueOnce(GENERICO);
    await render(pantalla(CAJA_ABIERTA, { acciones }));
    tocar(page.getByRole("button", { name: "Cerrar caja" }));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("con la sesión en cierre se ve «Contar» y no hay otros botones de la caja; es accesible", async () => {
    await render(pantalla(CAJA_EN_CIERRE, { conteo: CONTEO }));
    await expect.element(page.getByRole("heading", { name: "Contar" })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Cancelar cierre" })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Cerrar caja" })).toBeVisible();
    expect(page.getByRole("button", { name: "Abrir caja" }).elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("«Volver» cancela el cierre, manda lo ya contado y recarga (DEC-CAJ-176)", async () => {
    const { acciones, mocks } = accionesDelServidor();
    await render(pantalla(CAJA_EN_CIERRE, { conteo: CONTEO, acciones }));
    await userEvent.fill(page.getByLabelText("$ 20.000", { exact: true }), "2");
    tocar(page.getByRole("button", { name: "Volver" }));
    await vi.waitFor(() => {
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });
    expect(mocks.cancelarCierre).toHaveBeenCalledTimes(1);
    expect(mocks.cancelarCierre.mock.calls[0]?.[0]).toMatchObject({
      sesionId: "ses-1",
      contado: { conteo: { billetes: [{ denominacion: 20000, cantidad: 2 }] } },
    });
  });

  it("lo contado se anota solo, una vez, cuando se deja de escribir (DEC-CAJ-176)", async () => {
    const { acciones, mocks } = accionesDelServidor();
    await render(pantalla(CAJA_EN_CIERRE, { conteo: CONTEO, acciones }));
    await userEvent.fill(page.getByLabelText("$ 20.000", { exact: true }), "12");
    await vi.waitFor(
      () => {
        expect(mocks.anotarConteo).toHaveBeenCalledTimes(1);
      },
      { timeout: 4000 },
    );
    expect(mocks.anotarConteo.mock.calls[0]?.[0]).toMatchObject({
      sesionId: "ses-1",
      contado: { conteo: { billetes: [{ denominacion: 20000, cantidad: 12 }] } },
    });
  });

  it("al ocultarse la página lo contado se anota en el momento, sin esperar (DEC-CAJ-176)", async () => {
    const { acciones, mocks } = accionesDelServidor();
    await render(pantalla(CAJA_EN_CIERRE, { conteo: CONTEO, acciones }));
    await userEvent.fill(page.getByLabelText("$ 20.000", { exact: true }), "7");
    window.dispatchEvent(new Event("pagehide"));
    expect(mocks.anotarConteo).toHaveBeenCalledTimes(1);
  });

  it("«atrás» desde «Contar» hace lo mismo que «Volver»: cancela con lo contado y recarga", async () => {
    const { acciones, mocks } = accionesDelServidor();
    await render(pantalla(CAJA_EN_CIERRE, { conteo: CONTEO, acciones }));
    await userEvent.fill(page.getByLabelText("$ 20.000", { exact: true }), "2");
    history.back();
    await vi.waitFor(() => {
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });
    expect(mocks.cancelarCierre).toHaveBeenCalledTimes(1);
    expect(mocks.cancelarCierre.mock.calls[0]?.[0]).toMatchObject({
      sesionId: "ses-1",
      contado: { conteo: { billetes: [{ denominacion: 20000, cantidad: 2 }] } },
    });
  });

  it("«Cancelar cierre» lo cancela por la sesión y recarga", async () => {
    const { acciones, mocks } = accionesDelServidor();
    await render(pantalla(CAJA_EN_CIERRE, { conteo: CONTEO, acciones }));
    tocar(page.getByRole("button", { name: "Cancelar cierre" }));
    await vi.waitFor(() => {
      expect(mocks.cancelarCierre).toHaveBeenCalledTimes(1);
    });
    expect(mocks.cancelarCierre.mock.calls[0]?.[0]).toEqual({ sesionId: "ses-1" });
    await vi.waitFor(() => {
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });
  });

  it("si no se pudo leer lo que hay que contar, sale el error del servidor y se puede volver", async () => {
    await render(
      pantalla(CAJA_EN_CIERRE, {
        conteo: null,
        errorDelConteo: {
          codigo: "CAJA_ACCION_NO_PERMITIDA",
          clave: "caja.error.accion_no_permitida",
          presentacion: "AVISO",
        },
      }),
    );
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Volver" }));
    await expect.element(page.getByRole("heading", { name: "Caja 1" })).toBeVisible();
  });
});

describe("varias cajas", () => {
  it("un bloque por caja, cada una con su cajaId al abrir", async () => {
    const { acciones, mocks } = accionesDelServidor();
    const otra: CajaDeLaPantalla = { ...CAJA_CERRADA, cajaId: "caja-2", nombre: "Caja 2" };
    await render(
      <PantallaDeCaja
        cajas={[
          { caja: CAJA_ABIERTA, conteo: null, errorDelConteo: null },
          { caja: otra, conteo: null, errorDelConteo: null },
        ]}
        permisos={PERMISOS_TODOS}
        acciones={acciones}
        largoMaximoDelTexto={20}
      />,
    );
    await expect.element(page.getByRole("heading", { name: "Caja 1", level: 2 })).toBeVisible();
    await expect.element(page.getByRole("heading", { name: "Caja 2", level: 2 })).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Abrir caja" }));
    await userEvent.fill(page.getByLabelText("Fondo inicial"), "1");
    tocar(page.getByRole("button", { name: "Abrir caja" }));
    await vi.waitFor(() => {
      expect(mocks.abrir).toHaveBeenCalledTimes(1);
    });
    expect(mocks.abrir.mock.calls[0]?.[0]).toMatchObject({ cajaId: "caja-2" });
  });
});

/**
 * La sucursal sin ninguna caja (PR-CAJ-2, F-05): no queda en blanco. Dice qué falta (`caja.configuracion.falta_caja`); quien puede crear cajas ve el enlace a «Cajas» y quien no, a quién pedírselo y ningún enlace
 * (DEC-CAJ-106). Previene: la pantalla vacía de una sucursal cargada sin «Caja 1» y ofrecerle a un operador un enlace que el servidor va a rechazar.
 */
describe("sin ninguna caja en la sucursal", () => {
  const sinCajas = (puedeCrearCajas?: boolean) => (
    <PantallaDeCaja
      cajas={[]}
      permisos={PERMISOS_TODOS}
      acciones={accionesDelServidor().acciones}
      largoMaximoDelTexto={20}
      {...(puedeCrearCajas === undefined ? {} : { puedeCrearCajas })}
    />
  );

  it("con permiso para crear cajas: dice qué falta y lleva a «Cajas»", async () => {
    await render(sinCajas(true));
    await expect.element(page.getByText("Todavía no hay una caja en esta sucursal.")).toBeVisible();
    const enlace = page.getByRole("link", { name: "Cajas", exact: true });
    await expect.element(enlace).toHaveAttribute("href", "/caja/cajas");
    expect(page.getByText("Pedile a quien administra que la cree.").elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin permiso: dice qué falta y a quién pedírselo, sin enlace", async () => {
    await render(sinCajas(false));
    await expect
      .element(page.getByText("Todavía no hay una caja en esta sucursal.", { exact: false }))
      .toBeVisible();
    await expect
      .element(page.getByText("Pedile a quien administra que la cree.", { exact: false }))
      .toBeVisible();
    expect(page.getByRole("link").elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("si no se sabe el permiso (no viene): se comporta como sin permiso (ante la duda, cierra)", async () => {
    await render(sinCajas());
    expect(page.getByRole("link").elements()).toHaveLength(0);
    await expect
      .element(page.getByText("Pedile a quien administra que la cree.", { exact: false }))
      .toBeVisible();
  });
});

describe("renglones con letra grande", () => {
  it.each([360, 390, 1280])(
    "a %i px y 24 px de letra: la caja abierta nada se pisa ni corre la página de costado",
    async (ancho) => {
      await page.viewport(ancho, 1400);
      document.documentElement.style.fontSize = "24px";
      try {
        await render(pantalla(CAJA_ABIERTA));
        renglonesSinPisarseNiSalirse();
      } finally {
        document.documentElement.style.fontSize = "";
      }
    },
  );
});

describe("el importe queda a la derecha", () => {
  it("a 390 px con letra normal y una descripción larga", async () => {
    await page.viewport(390, 1400);
    const larga = "Compra de hielo, limpieza y descartables para el evento del salón principal";
    const sesion = CAJA_ABIERTA.sesion;
    if (sesion === null) throw new Error("la caja abierta tiene sesión");
    await render(
      pantalla({
        ...CAJA_ABIERTA,
        sesion: {
          ...sesion,
          movimientos: sesion.movimientos.map((m) =>
            m.motivo === null ? m : { ...m, motivo: larga },
          ),
        },
      }),
    );
    importesAlLadoYALaDerecha();
  });
});
