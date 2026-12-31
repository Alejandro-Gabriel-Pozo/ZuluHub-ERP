import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { GENERICO, INESPERADO } from "./ayudas-de-pruebas";
import {
  importesAlLadoYALaDerecha,
  renglonesSinPisarseNiSalirse,
} from "./renglones-con-letra-grande";
import estilos from "./PantallaDeCaja.module.css";
import { PantallaDeSalidaDeDinero } from "./PantallaDeSalidaDeDinero";

/**
 * La pantalla «Salida de dinero» en Chromium (maqueta M2 `salida-de-dinero.html`): sin caja abierta el aviso con «Abrir caja»; el formulario manda su pedido con una clave y SIN empresa ni sucursal; el doble
 * toque es una sola salida; sin respuesta reintenta con la MISMA clave; el rechazo del servidor sale como el genérico; la salida registrada ofrece «Anular» con su motivo y queda «Anulado». Las acciones van simuladas.
 */
const router = { refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const CATEGORIAS = [
  "RETIRO_DEL_DUENO",
  "GASTO_MENOR",
  "ADELANTO_DE_SUELDO",
  "PROPINA_ENTREGADA",
  "OTRO",
];
const CON_RUBRO = ["GASTO_MENOR", "OTRO"];
const RUBROS = [
  { id: "rubro-limpieza", nombre: "Limpieza" },
  { id: "rubro-mantenimiento", nombre: "Mantenimiento" },
];
const SUCURSALES = [
  { id: "suc-centro", nombre: "Centro" },
  { id: "suc-norte", nombre: "Norte" },
];
const CAJA = { cajaId: "caja-1", nombre: "Caja 1", medioDePagoId: "medio-ef" };
const HECHA = {
  ok: true,
  dato: { movimientoId: "mov-1", yaExistia: false, sinIdentificar: false },
};

function armar() {
  const registrar = vi.fn<(pedido: unknown) => Promise<unknown>>(() => Promise.resolve(HECHA));
  const anular = vi.fn<(pedido: unknown) => Promise<unknown>>(() =>
    Promise.resolve({ ok: true, dato: { anulacionId: "anul-1", yaExistia: false } }),
  );
  const acciones = {
    registrar: registrar as unknown as (p: unknown) => Promise<never>,
    anular: anular as unknown as (p: unknown) => Promise<never>,
  };
  return { registrar, anular, acciones };
}

const pantalla = (
  acciones: ReturnType<typeof armar>["acciones"],
  cajas = [CAJA],
  rubros: typeof RUBROS | null = RUBROS,
  sucursales = SUCURSALES,
  puedeAdministrarRubros = false,
) => (
  <PantallaDeSalidaDeDinero
    cajas={cajas}
    categorias={CATEGORIAS}
    categoriasConRubro={CON_RUBRO}
    rubros={rubros}
    puedeAdministrarRubros={puedeAdministrarRubros}
    sucursales={sucursales}
    sucursalDeLaCajaId="suc-centro"
    acciones={acciones}
  />
);

async function cargar() {
  await userEvent.selectOptions(page.getByLabelText("Categoría"), "GASTO_MENOR");
  await userEvent.selectOptions(page.getByLabelText("Rubro"), "rubro-limpieza");
  await userEvent.fill(page.getByLabelText("Importe"), "250,50");
  await userEvent.fill(page.getByLabelText("Motivo"), "Compra de hielo");
  await userEvent.fill(page.getByLabelText("Quién recibió"), "Proveedor de ejemplo");
}

/** ¿El navegador avisaría al salir ahora? (El aviso de datos sin guardar, DEC-PAN-141.) */
function avisaAlSalir(): boolean {
  const evento = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(evento);
  return evento.defaultPrevented;
}

describe("salida de dinero sin guardar", () => {
  it("vacío no avisa; con algo escrito avisa; «Cancelar» lo apaga; registrada, tampoco avisa", async () => {
    await render(pantalla(armar().acciones));
    expect(avisaAlSalir()).toBe(false);
    await userEvent.fill(page.getByLabelText("Motivo"), "Hielo");
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(true));
    await userEvent.click(page.getByRole("button", { name: "Cancelar" }));
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(false));
    await cargar();
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(true));
    await userEvent.click(page.getByRole("button", { name: "Registrar salida" }));
    await expect.element(page.getByText("Salida registrada")).toBeVisible();
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(false));
  });
});

describe("pantalla «Salida de dinero»", () => {
  it("sin caja abierta: el aviso «Abrí la caja para cobrar» y «Abrir caja» que lleva a la pantalla Caja; es accesible", async () => {
    await render(pantalla(armar().acciones, []));
    await expect.element(page.getByText("Abrí la caja para cobrar")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Abrir caja" }))
      .toHaveAttribute("href", "/caja");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("con caja abierta: las cinco categorías con su texto, el botón apagado hasta tener lo mínimo; es accesible", async () => {
    await render(pantalla(armar().acciones));
    await expect
      .element(page.getByRole("heading", { name: "Caja 1" }).or(page.getByText("Caja 1")))
      .toBeVisible();
    for (const categoria of [
      "Retiro del dueño",
      "Gasto menor",
      "Adelanto de sueldo",
      "Propina entregada",
      "Otro",
    ]) {
      await expect.element(page.getByRole("option", { name: categoria })).toBeInTheDocument();
    }
    await expect.element(page.getByRole("button", { name: "Registrar salida" })).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("con Gasto menor u Otro aparecen «Rubro» (obligatorio) y «Sucursal» (la de la caja, con las de su alcance); con las otras categorías, ninguno; es accesible", async () => {
    await render(pantalla(armar().acciones));
    await expect.element(page.getByLabelText("Rubro")).not.toBeInTheDocument();
    await expect.element(page.getByLabelText("Sucursal")).not.toBeInTheDocument();
    for (const categoria of ["GASTO_MENOR", "OTRO"]) {
      await userEvent.selectOptions(page.getByLabelText("Categoría"), categoria);
      await expect.element(page.getByLabelText("Rubro")).toBeVisible();
      await expect.element(page.getByLabelText("Sucursal")).toHaveValue("suc-centro");
      await expect.element(page.getByRole("option", { name: "Limpieza" })).toBeInTheDocument();
      await expect.element(page.getByRole("option", { name: "Norte" })).toBeInTheDocument();
    }
    for (const categoria of ["RETIRO_DEL_DUENO", "ADELANTO_DE_SUELDO", "PROPINA_ENTREGADA"]) {
      await userEvent.selectOptions(page.getByLabelText("Categoría"), categoria);
      await expect.element(page.getByLabelText("Rubro")).not.toBeInTheDocument();
      await expect.element(page.getByLabelText("Sucursal")).not.toBeInTheDocument();
    }
    await userEvent.selectOptions(page.getByLabelText("Categoría"), "GASTO_MENOR");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin rubro elegido el botón queda apagado aunque lo demás esté completo; con el rubro se enciende", async () => {
    await render(pantalla(armar().acciones));
    await userEvent.selectOptions(page.getByLabelText("Categoría"), "GASTO_MENOR");
    await userEvent.fill(page.getByLabelText("Importe"), "10");
    await userEvent.fill(page.getByLabelText("Motivo"), "Hielo");
    await expect.element(page.getByRole("button", { name: "Registrar salida" })).toBeDisabled();
    await userEvent.selectOptions(page.getByLabelText("Rubro"), "rubro-limpieza");
    await expect.element(page.getByRole("button", { name: "Registrar salida" })).toBeEnabled();
  });

  it("sin rubros cargados el selector queda vacío, el botón apagado y se dice por qué; sin permiso para crearlos no se ofrece «Agregar rubro»", async () => {
    await render(pantalla(armar().acciones, [CAJA], []));
    await userEvent.selectOptions(page.getByLabelText("Categoría"), "GASTO_MENOR");
    await userEvent.fill(page.getByLabelText("Importe"), "10");
    await userEvent.fill(page.getByLabelText("Motivo"), "Hielo");
    await expect.element(page.getByLabelText("Rubro")).toBeVisible();
    await expect.element(page.getByLabelText("Rubro")).toHaveValue("");
    await expect.element(page.getByRole("button", { name: "Registrar salida" })).toBeDisabled();
    await expect.element(page.getByText("Todavía no hay rubros de gasto.")).toBeVisible();
    await expect.element(page.getByRole("link", { name: /rubro/i })).not.toBeInTheDocument();
  });

  it("sin rubros y con permiso para administrarlos, «Agregar rubro» lleva a Compras → Rubros de gasto (no crea nada desde Caja)", async () => {
    await render(pantalla(armar().acciones, [CAJA], [], SUCURSALES, true));
    await userEvent.selectOptions(page.getByLabelText("Categoría"), "OTRO");
    await expect.element(page.getByText("Todavía no hay rubros de gasto.")).toBeVisible();
    const enlace = page.getByRole("link", { name: "Agregar rubro" });
    await expect.element(enlace).toBeVisible();
    await expect.element(enlace).toHaveAttribute("href", "/compras/rubros-de-gasto");
    await expect.element(page.getByRole("button", { name: "Registrar salida" })).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("con rubros cargados, con otra categoría o sin permiso para verlos no sale ni el aviso ni el enlace (decir «no hay» sería falso)", async () => {
    await render(pantalla(armar().acciones, [CAJA], RUBROS, SUCURSALES, true));
    await userEvent.selectOptions(page.getByLabelText("Categoría"), "GASTO_MENOR");
    await expect.element(page.getByText("Todavía no hay rubros de gasto.")).not.toBeInTheDocument();
    await expect.element(page.getByRole("link", { name: "Agregar rubro" })).not.toBeInTheDocument();
  });

  it("sin permiso para ver los rubros (lista nula) no sale el aviso ni el enlace aunque pueda administrarlos", async () => {
    await render(pantalla(armar().acciones, [CAJA], null, SUCURSALES, true));
    await userEvent.selectOptions(page.getByLabelText("Categoría"), "GASTO_MENOR");
    await expect.element(page.getByText("Todavía no hay rubros de gasto.")).not.toBeInTheDocument();
    await expect.element(page.getByRole("link", { name: "Agregar rubro" })).not.toBeInTheDocument();
  });

  it("sin permiso para ver los rubros no se ofrece el campo y una salida de gasto no se puede cargar", async () => {
    await render(pantalla(armar().acciones, [CAJA], null));
    await userEvent.selectOptions(page.getByLabelText("Categoría"), "GASTO_MENOR");
    await userEvent.fill(page.getByLabelText("Importe"), "10");
    await userEvent.fill(page.getByLabelText("Motivo"), "Hielo");
    await expect.element(page.getByLabelText("Rubro")).not.toBeInTheDocument();
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Registrar salida" })).toBeDisabled();
  });

  it("el aviso genérico solo sale con una categoría de gasto y la lista de rubros nula: con rubros, con lista vacía o con otra categoría no sale", async () => {
    await render(pantalla(armar().acciones, [CAJA], null));
    await expect.element(page.getByText("Esta acción no está permitida")).not.toBeInTheDocument();
    await userEvent.selectOptions(page.getByLabelText("Categoría"), "RETIRO_DEL_DUENO");
    await expect.element(page.getByText("Esta acción no está permitida")).not.toBeInTheDocument();
  });

  it("con rubros cargados o con la lista vacía no sale el aviso genérico", async () => {
    for (const rubros of [RUBROS, [] as typeof RUBROS]) {
      const { unmount } = await render(pantalla(armar().acciones, [CAJA], rubros));
      await userEvent.selectOptions(page.getByLabelText("Categoría"), "GASTO_MENOR");
      await expect.element(page.getByText("Esta acción no está permitida")).not.toBeInTheDocument();
      await unmount();
    }
  });

  it("el rubro y la sucursal elegidos con Gasto menor NO viajan si se cambia a una categoría sin rubro", async () => {
    const { registrar, acciones } = armar();
    await render(pantalla(acciones));
    await cargar();
    await userEvent.selectOptions(page.getByLabelText("Sucursal"), "suc-norte");
    await userEvent.selectOptions(page.getByLabelText("Categoría"), "RETIRO_DEL_DUENO");
    tocar(page.getByRole("button", { name: "Registrar salida" }));
    await vi.waitFor(() => {
      expect(registrar).toHaveBeenCalledTimes(1);
    });
    expect(Object.keys(registrar.mock.calls[0]?.[0] as object).sort()).toEqual([
      "cajaId",
      "categoria",
      "claveDeIdempotencia",
      "cuentaDeCobroId",
      "importe",
      "medioDePagoId",
      "motivo",
      "quienRecibio",
      "referencia",
    ]);
  });

  it("con la sucursal elegida distinta de la de la caja, el pedido lleva la elegida", async () => {
    const { registrar, acciones } = armar();
    await render(pantalla(acciones));
    await cargar();
    await userEvent.selectOptions(page.getByLabelText("Sucursal"), "suc-norte");
    tocar(page.getByRole("button", { name: "Registrar salida" }));
    await vi.waitFor(() => {
      expect(registrar).toHaveBeenCalledTimes(1);
    });
    expect(registrar.mock.calls[0]?.[0]).toMatchObject({
      rubroId: "rubro-limpieza",
      sucursalImputadaId: "suc-norte",
    });
  });

  it("registra con una clave, la caja y el medio; el pedido no trae empresa ni sucursal; el doble toque es una sola salida; muestra «Salida registrada»", async () => {
    const { registrar, acciones } = armar();
    let liberar: () => void = () => undefined;
    registrar.mockImplementation(
      () =>
        new Promise((resolver) => {
          liberar = () => {
            resolver(HECHA);
          };
        }),
    );
    await render(pantalla(acciones));
    await cargar();
    const boton = page.getByRole("button", { name: "Registrar salida" });
    tocar(boton);
    tocar(boton);
    tocar(boton);
    await vi.waitFor(() => {
      expect(registrar).toHaveBeenCalledTimes(1);
    });
    expect(registrar.mock.calls[0]?.[0]).toEqual({
      claveDeIdempotencia: expect.any(String) as string,
      cajaId: "caja-1",
      medioDePagoId: "medio-ef",
      cuentaDeCobroId: null,
      categoria: "GASTO_MENOR",
      importe: "250.50",
      motivo: "Compra de hielo",
      quienRecibio: "Proveedor de ejemplo",
      referencia: "",
      rubroId: "rubro-limpieza",
      sucursalImputadaId: "suc-centro",
    });
    liberar();
    await expect.element(page.getByText("Salida registrada")).toBeVisible();
    await expect.element(page.getByText("$ 250,50")).toBeVisible();
    expect(registrar).toHaveBeenCalledTimes(1);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("si la respuesta no llega, reintenta con la MISMA clave y el mismo pedido", async () => {
    const { registrar, acciones } = armar();
    registrar.mockRejectedValueOnce(new Error("red cortada"));
    await render(pantalla(acciones));
    await cargar();
    tocar(page.getByRole("button", { name: "Registrar salida" }));
    await expect.element(page.getByText("Verificando si se registró…").first()).toBeVisible();
    await vi.waitFor(
      () => {
        expect(registrar).toHaveBeenCalledTimes(2);
      },
      { timeout: 6000 },
    );
    expect(registrar.mock.calls[1]?.[0]).toEqual(registrar.mock.calls[0]?.[0]);
    await expect.element(page.getByText("Salida registrada")).toBeVisible();
  });

  it("el rechazo del servidor sale como el genérico, sin error técnico, y se puede reintentar con otra clave", async () => {
    const { registrar, acciones } = armar();
    registrar.mockResolvedValueOnce(GENERICO);
    await render(pantalla(acciones));
    await cargar();
    tocar(page.getByRole("button", { name: "Registrar salida" }));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    tocar(page.getByRole("button", { name: "Registrar salida" }));
    await vi.waitFor(() => {
      expect(registrar).toHaveBeenCalledTimes(2);
    });
    const [primero, segundo] = registrar.mock.calls.map(
      (c) => c[0] as { claveDeIdempotencia: string },
    );
    expect(segundo?.claveDeIdempotencia).not.toBe(primero?.claveDeIdempotencia);
  });

  it("un resultado inesperado (error interno) no se da por hecho: se reintenta con la misma clave", async () => {
    const { registrar, acciones } = armar();
    registrar.mockResolvedValueOnce(INESPERADO);
    await render(pantalla(acciones));
    await cargar();
    tocar(page.getByRole("button", { name: "Registrar salida" }));
    await vi.waitFor(
      () => {
        expect(registrar).toHaveBeenCalledTimes(2);
      },
      { timeout: 6000 },
    );
    expect(registrar.mock.calls[1]?.[0]).toEqual(registrar.mock.calls[0]?.[0]);
  });

  it("la salida registrada se anula con motivo (clave propia, doble toque = una anulación) y queda «Anulado» sin botón de anular; sin motivo no se envía", async () => {
    const { anular, acciones } = armar();
    await render(pantalla(acciones));
    await cargar();
    tocar(page.getByRole("button", { name: "Registrar salida" }));
    await expect.element(page.getByText("Salida registrada")).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Anular" }));
    const confirmar = page.getByRole("button", { name: "Anular" });
    await expect.element(confirmar).toBeDisabled();
    await userEvent.fill(page.getByLabelText("Motivo"), "Error de carga");
    tocar(confirmar);
    tocar(confirmar);
    await vi.waitFor(() => {
      expect(anular).toHaveBeenCalledTimes(1);
    });
    expect(anular.mock.calls[0]?.[0]).toEqual({
      claveDeIdempotencia: expect.any(String) as string,
      movimientoId: "mov-1",
      motivo: "Error de carga",
    });
    await expect.element(page.getByText("Anulado")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Anular" })).not.toBeInTheDocument();
    expect(anular).toHaveBeenCalledTimes(1);
  });

  it("la hoja «Anular» toma el foco en «Motivo»; al cancelar vuelve a «Anular» y al anular queda en la tarjeta: nunca cae al principio", async () => {
    await render(pantalla(armar().acciones));
    await cargar();
    tocar(page.getByRole("button", { name: "Registrar salida" }));
    await expect.element(page.getByText("Salida registrada")).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Anular" }));
    await expect.element(page.getByLabelText("Motivo")).toHaveFocus();
    await userEvent.click(page.getByRole("button", { name: "Cancelar" }));
    await expect.element(page.getByRole("button", { name: "Anular" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await userEvent.fill(page.getByLabelText("Motivo"), "Error de carga");
    await userEvent.click(page.getByRole("button", { name: "Anular" }));
    await expect.element(page.getByText("Anulado")).toBeVisible();
    await vi.waitFor(() => {
      expect(document.activeElement?.textContent).toContain("Salida registrada");
    });
  });

  it("«Registrar salida» en el resultado vuelve al formulario vacío y la nueva salida lleva otra clave", async () => {
    const { registrar, acciones } = armar();
    await render(pantalla(acciones));
    await cargar();
    tocar(page.getByRole("button", { name: "Registrar salida" }));
    await expect.element(page.getByText("Salida registrada")).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Registrar salida" }));
    await expect.element(page.getByLabelText("Motivo")).toHaveValue("");
    await cargar();
    tocar(page.getByRole("button", { name: "Registrar salida" }));
    await vi.waitFor(() => {
      expect(registrar).toHaveBeenCalledTimes(2);
    });
    const [primero, segundo] = registrar.mock.calls.map(
      (c) => c[0] as { claveDeIdempotencia: string },
    );
    expect(segundo?.claveDeIdempotencia).not.toBe(primero?.claveDeIdempotencia);
  });
});

describe("renglones con letra grande", () => {
  it.each([360, 390, 1280])(
    "a %i px y 24 px de letra: la salida registrada nada se pisa ni corre la página de costado",
    async (ancho) => {
      await page.viewport(ancho, 1400);
      await render(pantalla(armar().acciones));
      await cargar();
      await userEvent.click(page.getByRole("button", { name: "Registrar salida" }));
      await expect.element(page.getByText("Salida registrada")).toBeVisible();
      document.documentElement.style.fontSize = "24px";
      try {
        renglonesSinPisarseNiSalirse();
      } finally {
        document.documentElement.style.fontSize = "";
      }
    },
  );
});

describe("el importe queda a la derecha", () => {
  it("a 390 px con letra normal y una categoría larga", async () => {
    await page.viewport(390, 1400);
    await render(pantalla(armar().acciones));
    await cargar();
    await userEvent.click(page.getByRole("button", { name: "Registrar salida" }));
    await expect.element(page.getByText("Salida registrada")).toBeVisible();
    const rotulo = document.querySelector(`.${estilos["importe"] ?? ""}`)?.previousElementSibling;
    if (rotulo === null || rotulo === undefined) throw new Error("falta la categoría");
    rotulo.textContent =
      "Gasto menor de limpieza y descartables para el evento del salón principal";
    importesAlLadoYALaDerecha();
  });
});

describe("Salida de dinero por cualquier medio (DEC-CAJ-166)", () => {
  const MEDIOS = [
    { medioDePagoId: "medio-ef", tipo: "EFECTIVO", nombre: null, cuentas: [] },
    {
      medioDePagoId: "medio-tr",
      tipo: "TRANSFERENCIA",
      nombre: null,
      cuentas: [{ cuentaDeCobroId: "cuenta-1", nombre: "Banco Río" }],
    },
  ];
  const conMedios = async (medios: typeof MEDIOS) => {
    const { acciones, registrar } = armar();
    await render(
      <PantallaDeSalidaDeDinero
        cajas={[CAJA]}
        medios={medios}
        categorias={CATEGORIAS}
        categoriasConRubro={CON_RUBRO}
        rubros={RUBROS}
        puedeAdministrarRubros={false}
        sucursales={SUCURSALES}
        sucursalDeLaCajaId="suc-centro"
        acciones={acciones}
      />,
    );
    return registrar;
  };
  const registrarBoton = () => page.getByRole("button", { name: "Registrar salida" });

  it("de entrada sale en efectivo, sin cuenta", async () => {
    const registrar = await conMedios(MEDIOS);
    await cargar();
    await userEvent.click(registrarBoton());
    expect(registrar.mock.calls[0]?.[0]).toMatchObject({
      medioDePagoId: "medio-ef",
      cuentaDeCobroId: null,
    });
  });

  it("eligiendo transferencia y su cuenta, con doble toque sale una vez con ese medio", async () => {
    const registrar = await conMedios(MEDIOS);
    registrar.mockImplementation(() => new Promise(() => undefined));
    await userEvent.selectOptions(page.getByLabelText("Medio"), "medio-tr");
    await userEvent.selectOptions(page.getByLabelText("Cuenta de cobro"), "cuenta-1");
    await cargar();
    tocar(registrarBoton());
    tocar(registrarBoton());
    await vi.waitFor(() => {
      expect(registrar).toHaveBeenCalledTimes(1);
    });
    expect(registrar.mock.calls[0]?.[0]).toMatchObject({
      medioDePagoId: "medio-tr",
      cuentaDeCobroId: "cuenta-1",
    });
  });

  it("con un solo medio no hay nada que elegir", async () => {
    await conMedios(MEDIOS.slice(0, 1));
    expect(page.getByLabelText("Medio").elements()).toHaveLength(0);
  });
});

describe("Salida de dinero: lo que pasa después de elegir el medio", () => {
  const OTROS = [
    { medioDePagoId: "medio-ef", tipo: "EFECTIVO", nombre: "Efectivo", cuentas: [] },
    {
      medioDePagoId: "medio-tr",
      tipo: "TRANSFERENCIA",
      nombre: "Transferencia",
      cuentas: [{ cuentaDeCobroId: "cuenta-1", nombre: "Banco" }],
    },
  ] as const;

  const registrarBoton = () => page.getByRole("button", { name: "Registrar salida" });
  const conLosMedios = (
    acciones: ReturnType<typeof armar>["acciones"],
    medios: NonNullable<Parameters<typeof PantallaDeSalidaDeDinero>[0]["medios"]>,
  ) => (
    <PantallaDeSalidaDeDinero
      cajas={[CAJA]}
      medios={medios}
      categorias={CATEGORIAS}
      categoriasConRubro={CON_RUBRO}
      rubros={RUBROS}
      puedeAdministrarRubros={false}
      sucursales={SUCURSALES}
      sucursalDeLaCajaId="suc-centro"
      acciones={acciones}
    />
  );

  const elegirTransferencia = async () => {
    await userEvent.selectOptions(page.getByLabelText("Medio"), "medio-tr");
    await userEvent.selectOptions(page.getByLabelText("Cuenta de cobro"), "cuenta-1");
    await userEvent.selectOptions(page.getByLabelText("Categoría"), "RETIRO_DEL_DUENO");
    await userEvent.fill(page.getByLabelText("Importe"), "250");
    await userEvent.fill(page.getByLabelText("Motivo"), "Retiro");
  };

  it("«Salida registrada» dice por qué medio y cuenta salió", async () => {
    const { registrar, acciones } = armar();
    await render(conLosMedios(acciones, OTROS));
    await elegirTransferencia();
    tocar(registrarBoton());
    await expect.element(page.getByText("Transferencia · Banco")).toBeVisible();
    expect(registrar).toHaveBeenCalledTimes(1);
  });

  it("si el medio se desactiva con la pantalla abierta, se releen las opciones y no sale por efectivo sin volver a elegir", async () => {
    const { registrar, acciones } = armar();
    registrar.mockImplementation(() =>
      Promise.resolve({
        ok: false,
        error: {
          codigo: "CAJA_ACCION_NO_PERMITIDA",
          clave: "caja.error.accion_no_permitida",
          presentacion: "AVISO",
        },
      }),
    );
    router.refresh.mockClear();
    const vista = await render(conLosMedios(acciones, OTROS));
    await elegirTransferencia();
    tocar(registrarBoton());
    await vi.waitFor(() => {
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });
    await vista.rerender(conLosMedios(acciones, [OTROS[0]]));
    await expect.element(registrarBoton()).toBeDisabled();
    await expect
      .element(page.getByText("Ese medio de pago ya no está activo. Elegí otro."))
      .toBeVisible();
    expect(page.getByText("Esta acción no está permitida").elements()).toHaveLength(0);
    await userEvent.selectOptions(page.getByLabelText("Medio"), "medio-ef");
    await expect.element(registrarBoton()).toBeEnabled();
    expect(
      page.getByText("Ese medio de pago ya no está activo. Elegí otro.").elements(),
    ).toHaveLength(0);
  });

  it("si se desactiva la cuenta, lo dice, el medio queda elegido y hay que elegir otra cuenta", async () => {
    const { registrar, acciones } = armar();
    registrar.mockImplementation(() =>
      Promise.resolve({
        ok: false,
        error: {
          codigo: "CAJA_ACCION_NO_PERMITIDA",
          clave: "caja.error.accion_no_permitida",
          presentacion: "AVISO",
        },
      }),
    );
    const vista = await render(conLosMedios(acciones, OTROS));
    await elegirTransferencia();
    tocar(registrarBoton());
    await vi.waitFor(() => {
      expect(registrar).toHaveBeenCalledTimes(1);
    });
    const conOtraCuenta = {
      ...OTROS[1],
      cuentas: [{ cuentaDeCobroId: "cuenta-2", nombre: "Otro banco" }],
    };
    await vista.rerender(conLosMedios(acciones, [OTROS[0], conOtraCuenta]));
    await expect
      .element(page.getByText("Esa cuenta de cobro ya no está activa. Elegí otra."))
      .toBeVisible();
    expect(
      page.getByText("Ese medio de pago ya no está activo. Elegí otro.").elements(),
    ).toHaveLength(0);
    await expect.element(page.getByLabelText("Medio")).toHaveValue("medio-tr");
    await expect.element(registrarBoton()).toBeDisabled();
    await userEvent.selectOptions(page.getByLabelText("Cuenta de cobro"), "cuenta-2");
    await expect.element(registrarBoton()).toBeEnabled();
  });

  it("si no le queda ninguna cuenta al medio, pide elegir el medio y no «otra» cuenta", async () => {
    const { registrar, acciones } = armar();
    registrar.mockImplementation(() =>
      Promise.resolve({
        ok: false,
        error: {
          codigo: "CAJA_ACCION_NO_PERMITIDA",
          clave: "caja.error.accion_no_permitida",
          presentacion: "AVISO",
        },
      }),
    );
    const vista = await render(conLosMedios(acciones, OTROS));
    await elegirTransferencia();
    tocar(registrarBoton());
    await vi.waitFor(() => {
      expect(registrar).toHaveBeenCalledTimes(1);
    });
    await vista.rerender(conLosMedios(acciones, [OTROS[0], { ...OTROS[1], cuentas: [] }]));
    await expect
      .element(page.getByText("Esa cuenta de cobro ya no está activa. Elegí el medio de nuevo."))
      .toBeVisible();
    await expect.element(registrarBoton()).toBeDisabled();
    await userEvent.selectOptions(page.getByLabelText("Medio"), "medio-ef");
    await expect.element(registrarBoton()).toBeEnabled();
  });
});
