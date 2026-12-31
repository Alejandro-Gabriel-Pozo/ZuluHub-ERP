import { textosDeCobrar } from "../cobrar/textos-de-cobrar";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import "../../tokens.css";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { armarLosTextosDeImprimir } from "../../patrones/papel/textos-de-imprimir";
import { textosDeLaVenta, type ProductoDeLaVenta } from "../venta/modelo-de-venta-rapida";
import { armarLaCapacidadDeLaMesa } from "./modelo-de-la-capacidad";
import { armarLaMesa, textosDeLaMesa, type FichaDeLaMesaDeLaPantalla } from "./modelo-de-la-mesa";
import { PantallaDeLaMesa, type PropsDePantallaDeLaMesa } from "./PantallaDeLaMesa.cliente";
import { textosDeDividir } from "./textos-de-dividir";

/**
 * La mesa dividida en Chromium (DEC-SAL-016): se elige la cuenta, se le agrega, se envía y se quita SOBRE ESA cuenta; con más de una sin cobrar no hay ninguna elegida hasta que se toca; repetir un envío que
 * falló reutiliza sus ids por cuenta; sin nada que se pueda hacer no aparece el selector. Las acciones van simuladas (el efecto en la base: `test/integracion/salon-division-agregar.test.ts`).
 */
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const ARS = (monto: string) => ({ moneda: "ARS", monto });
const linea = (lineaId: string, comanda: string, descripcion: string) => ({
  lineaId,
  posicion: 1,
  descripcion,
  varianteNombre: null,
  cantidad: "1.0000",
  precioUnitario: "100.00",
  pasoDeCantidad: "1.0000",
  importe: "100.00",
  nota: null,
  compartida: false,
  quedaOtraParte: false,
  comanda,
  numeroDeEnvio: comanda === "ENVIADA" ? 1 : null,
  envioId: comanda === "ENVIADA" ? "e1" : null,
  deLaMesa: null,
});
const cuenta = (n: number, lineas: ReturnType<typeof linea>[], cobrada = false) => ({
  cuentaId: `c${String(n)}`,
  parte: n,
  cobrada,
  total: ARS("100.00"),
  lineas,
});
const dividida: FichaDeLaMesaDeLaPantalla = {
  mesaId: "m1",
  numero: 7,
  estado: "OCUPADA",
  unidaAMesa: null,
  cuentaDeLaDivision: null,
  cuentas: [
    cuenta(1, [linea("a", "ENVIADA", "Milanesa")]),
    cuenta(2, [linea("b", "ENVIADA", "Flan"), linea("c", "PARA_ENVIAR", "Café")]),
  ],
};

const productos: readonly ProductoDeLaVenta[] = [
  {
    id: "medialuna",
    nombre: "Medialuna",
    precio: { tipo: "BASE", importe: "800.00" },
    codigo: null,
    codigoDeBarras: null,
    seccionId: null,
    unidadDeVentaId: "UNIDAD",
    pasoMinimo: "1.0000",
    porcionesOfrecidas: [],
    variante: null,
    grupos: [],
    familia: null,
    nombreEnLaFamilia: null,
    posicionEnLaFamilia: null,
  },
];
const catalogo = {
  secciones: [],
  productos,
  textos: textosDeLaVenta(),
  textosDeCero: textosDeCobrar(),
  cotizar: vi.fn(() =>
    Promise.resolve({ ok: true as const, dato: { total: ARS("800.00"), lineas: [] } }),
  ),
};

const accion = () =>
  vi.fn<(pedido: unknown) => Promise<Respuesta<never>>>(() =>
    Promise.resolve({ ok: true, dato: {} as never }),
  );
const acciones = () => ({
  tomarPedido: accion(),
  corregirComensales: accion(),
  agregar: accion(),
  cambiarSalida: accion(),
  cambiarNota: accion(),
  quitar: accion(),
  liberar: accion(),
  cambiarDeMesa: accion(),
  unir: accion(),
  dividir: accion(),
  cerrarSinConsumo: accion(),
  // «Ya existía»: así no se abre ningún papel de imprimir en estas pruebas.
  enviar: vi.fn<(pedido: unknown) => Promise<Respuesta<never>>>(() =>
    Promise.resolve({ ok: true, dato: { yaExistia: true } as never }),
  ),
  pedirQueSalga: accion(),
  anular: vi.fn<(pedido: unknown) => Promise<Respuesta<never>>>(() =>
    Promise.resolve({ ok: true, dato: { yaExistia: true, trabajoId: "" } as never }),
  ),
  imprimir: accion(),
  reimprimir: accion(),
  declarar: accion(),
  papel: vi.fn<(pedido: unknown) => Promise<Respuesta<never>>>(() =>
    Promise.resolve({ ok: true, dato: { ancho: 80, lineas: [] } as never }),
  ),
  imprimirCuenta: vi.fn(() =>
    Promise.resolve({
      ok: true as const,
      dato: { precuentaId: "pre-1", numero: 1, trabajoId: "t-1", sinImpresora: true },
    }),
  ),
});

const pantalla = (
  a: ReturnType<typeof acciones>,
  extra: Partial<PropsDePantallaDeLaMesa> = {},
  ficha: FichaDeLaMesaDeLaPantalla = dividida,
) => (
  <PantallaDeLaMesa
    mesaId="m1"
    mesa={armarLaMesa({}, ficha)}
    textos={textosDeLaMesa()}
    textosDeDividir={textosDeDividir()}
    acciones={a}
    cuentaNuevaId="cuenta-nueva"
    mesasLibres={null}
    textosDeImprimir={armarLosTextosDeImprimir()}
    puede={{
      enviar: true,
      imprimir: true,
      reimprimir: false,
      cobrar: true,
      unir: false,
      dividir: false,
      cerrarSinConsumo: false,
    }}
    rutaDeImpresoras={null}
    mesasParaUnir={null}
    largoMaximoDelMotivo={500}
    capacidad={armarLaCapacidadDeLaMesa({ sillas: 4, ocupacion: null }, [])}
    catalogo={catalogo}
    {...extra}
  />
);
const cuentaN = (n: number) => page.getByRole("button", { name: `Cuenta ${String(n)}` });

beforeEach(() => {
  router.refresh.mockReset();
});
afterEach(async () => {
  await page.viewport(390, 844);
});

describe.each([390, 1280])("mesa dividida (%i px)", (ancho) => {
  it("sin elegir no se ofrece agregar; al elegir la cuenta 2 se ven sus platos, con «Quitar» en lo no enviado y «Anular» en lo enviado; axe", async () => {
    await page.viewport(ancho, 900);
    await render(pantalla(acciones()));
    await expect.element(cuentaN(1)).toHaveAttribute("aria-pressed", "false");
    expect(page.getByRole("button", { name: /^Medialuna/ }).elements()).toHaveLength(0);
    await userEvent.click(cuentaN(2));
    await expect.element(cuentaN(2)).toHaveAttribute("aria-pressed", "true");
    await expect.element(page.getByRole("button", { name: /^Medialuna/ })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Enviar a cocina" })).toBeVisible();
    expect(page.getByRole("button", { name: "Quitar" }).elements()).toHaveLength(1);
    expect(page.getByRole("button", { name: "Anular" }).elements()).toHaveLength(1);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});

describe("mesa dividida: a qué cuenta se escribe", () => {
  it("«Anular» un plato enviado va a la cuenta elegida; la parte de un plato compartido avisa que queda sin cobrar y se anula entera (DEC-SAL-027)", async () => {
    const a = acciones();
    await render(
      pantalla(
        a,
        {},
        {
          ...dividida,
          cuentas: [
            cuenta(1, [
              linea("a", "ENVIADA", "Milanesa"),
              { ...linea("s", "ENVIADA", "Picada"), compartida: true, quedaOtraParte: true },
            ]),
            cuenta(2, [linea("b", "ENVIADA", "Flan")]),
          ],
        },
      ),
    );
    await userEvent.click(cuentaN(1));
    expect(page.getByRole("button", { name: "Anular" }).elements()).toHaveLength(2);
    await userEvent.click(page.getByRole("button", { name: "Anular" }).nth(1));
    const hoja = page.getByRole("dialog");
    await expect
      .element(hoja.getByText("Esta parte queda sin cobrar: no la paga ninguna cuenta."))
      .toBeInTheDocument();
    expect(hoja.getByLabelText("Cantidad").elements()).toHaveLength(0);
    await userEvent.fill(hoja.getByLabelText("Motivo"), "se arrepintió");
    await userEvent.click(hoja.getByRole("button", { name: "Anular" }));
    expect(a.anular).toHaveBeenCalledWith(
      expect.objectContaining({
        cuentaId: "c1",
        lineaId: "s",
        cantidad: "1",
        motivo: "se arrepintió",
      }),
    );
  });

  it("la ÚLTIMA parte en pie de un plato compartido pregunta qué pasó con el producto y manda la respuesta; mientras quede otra, no pregunta", async () => {
    const con = async (quedaOtraParte: boolean) => {
      const a = acciones();
      const vista = await render(
        pantalla(
          a,
          {},
          {
            ...dividida,
            cuentas: [
              cuenta(1, [
                linea("a", "ENVIADA", "Milanesa"),
                { ...linea("s", "ENVIADA", "Picada"), compartida: true, quedaOtraParte },
              ]),
              cuenta(2, [linea("b", "ENVIADA", "Flan")]),
            ],
          },
        ),
      );
      await userEvent.click(cuentaN(1));
      await userEvent.click(page.getByRole("button", { name: "Anular" }).nth(1));
      await userEvent.fill(page.getByRole("dialog").getByLabelText("Motivo"), "se cayó");
      return { a, vista, hoja: page.getByRole("dialog") };
    };

    const conOtra = await con(true);
    expect(conOtra.hoja.getByRole("radiogroup").elements()).toHaveLength(0);
    await userEvent.click(conOtra.hoja.getByRole("button", { name: "Anular" }));
    expect(conOtra.a.anular).toHaveBeenCalledWith(expect.objectContaining({ destino: "" }));
    await conOtra.vista.unmount();

    const ultima = await con(false);
    const confirmar = ultima.hoja.getByRole("button", { name: "Anular" });
    await expect.element(confirmar).toBeDisabled();
    await userEvent.click(ultima.hoja.getByLabelText("Se perdió o se consumió"));
    await userEvent.click(confirmar);
    expect(ultima.a.anular).toHaveBeenCalledWith(expect.objectContaining({ destino: "SE_PERDIO" }));
  });

  it("al reabrir la hoja de «Anular» no sigue el aviso de la apertura anterior (la cuenta cambió, u otro rechazo)", async () => {
    const CAMBIO = "La cuenta cambió mientras la mirabas. Revisala y volvé a intentar.";
    const a = acciones();
    a.anular.mockResolvedValueOnce({ ok: false, error: errorDeCodigo("SALON_CUENTA_CAMBIO") });
    await render(pantalla(a));
    await userEvent.click(cuentaN(1));
    const abrir = () => userEvent.click(page.getByRole("button", { name: "Anular" }).first());
    const hoja = page.getByRole("dialog");
    await abrir();
    await userEvent.fill(hoja.getByLabelText("Motivo"), "se cayó");
    await userEvent.click(hoja.getByLabelText("Se perdió o se consumió"));
    await userEvent.click(hoja.getByRole("button", { name: "Anular" }));
    // La hoja se cierra y el motivo queda en la pantalla.
    await expect.element(page.getByText(CAMBIO)).toBeInTheDocument();
    expect(hoja.elements()).toHaveLength(0);
    await abrir();
    await expect.element(hoja).toBeInTheDocument();
    expect(page.getByText(CAMBIO).elements()).toHaveLength(0);

    // Un rechazo que deja la hoja abierta: al cancelarla y volver a abrirla tampoco sigue.
    a.anular.mockResolvedValueOnce({ ok: false, error: errorDeCodigo("SALON_CUENTA_CAMBIO") });
    await userEvent.fill(hoja.getByLabelText("Motivo"), "se cayó");
    await userEvent.click(hoja.getByLabelText("Se perdió o se consumió"));
    await userEvent.click(hoja.getByRole("button", { name: "Anular" }));
    await abrir();
    expect(hoja.getByText(CAMBIO).elements()).toHaveLength(0);
  });

  it("si otra persona ya anuló ese plato, la hoja se cierra y lo dice; un reintento propio no avisa nada", async () => {
    const CAMBIO = "La cuenta cambió mientras la mirabas. Revisala y volvé a intentar.";
    const hecho = (avisoId: string) =>
      ({ ok: true, dato: { avisoId, yaExistia: true, trabajoId: "" } }) as never;
    const a = acciones();
    a.anular.mockImplementationOnce(() => Promise.resolve(hecho("el-aviso-de-otra-persona")));
    a.anular.mockImplementationOnce((p) =>
      Promise.resolve(hecho((p as { avisoId: string }).avisoId)),
    );
    await render(pantalla(a));
    await userEvent.click(cuentaN(1));
    const hoja = page.getByRole("dialog");
    const anular = async () => {
      await userEvent.click(page.getByRole("button", { name: "Anular" }).first());
      await userEvent.fill(hoja.getByLabelText("Motivo"), "se cayó");
      await userEvent.click(hoja.getByLabelText("Se perdió o se consumió"));
      await userEvent.click(hoja.getByRole("button", { name: "Anular" }));
    };
    await anular();
    await expect.element(page.getByText(CAMBIO)).toBeInTheDocument();
    expect(hoja.elements()).toHaveLength(0);
    await anular();
    await vi.waitFor(() => {
      expect(hoja.elements()).toHaveLength(0);
    });
    expect(page.getByText(CAMBIO).elements()).toHaveLength(0);
  });

  it("«Quitar» y «Enviar a cocina» van a la cuenta elegida", async () => {
    const a = acciones();
    await render(pantalla(a));
    await userEvent.click(cuentaN(2));
    await userEvent.click(page.getByRole("button", { name: "Quitar" }));
    expect(a.quitar).toHaveBeenCalledWith({ cuentaId: "c2", lineaId: "c" });
    await userEvent.click(page.getByRole("button", { name: "Enviar a cocina" }));
    expect(a.enviar).toHaveBeenCalledWith(expect.objectContaining({ cuentaId: "c2" }));
  });

  it("IDEMPOTENCIA: un envío que falló, repetido en la misma cuenta, reutiliza sus ids; en otra cuenta son otros", async () => {
    const a = acciones();
    a.enviar.mockRejectedValue(new Error("red caída"));
    const conPendientes: FichaDeLaMesaDeLaPantalla = {
      ...dividida,
      cuentas: [
        cuenta(1, [linea("d", "PARA_ENVIAR", "Agua")]),
        cuenta(2, [linea("c", "PARA_ENVIAR", "Café")]),
      ],
    };
    await render(pantalla(a, {}, conPendientes));
    const enviar = page.getByRole("button", { name: "Enviar a cocina" });
    for (const n of [2, 2, 1]) {
      await userEvent.click(cuentaN(n));
      await userEvent.click(enviar);
    }
    const pedidos = a.enviar.mock.calls.map(
      (c) => c[0] as { envioId: string; claveIdempotencia: string; cuentaId: string },
    );
    expect(pedidos.map((p) => p.cuentaId)).toEqual(["c2", "c2", "c1"]);
    expect(pedidos[1]).toEqual(pedidos[0]);
    expect(pedidos[2]?.envioId).not.toBe(pedidos[0]?.envioId);
    expect(pedidos[2]?.claveIdempotencia).not.toBe(pedidos[0]?.claveIdempotencia);
  });

  it("con una sola cuenta sin cobrar ya está elegida", async () => {
    await render(
      pantalla(
        acciones(),
        {},
        {
          ...dividida,
          cuentas: [
            cuenta(1, [linea("a", "ENVIADA", "Milanesa")], true),
            cuenta(2, [linea("b", "ENVIADA", "Flan")]),
          ],
        },
      ),
    );
    await expect.element(cuentaN(2)).toHaveAttribute("aria-pressed", "true");
    expect(cuentaN(1).elements()).toHaveLength(0);
  });

  it("sin poder enviar ni agregar (la ayuda) no hay selector: la mesa dividida queda como antes", async () => {
    await render(
      pantalla(acciones(), {
        catalogo: null,
        puede: {
          enviar: false,
          imprimir: false,
          reimprimir: false,
          cobrar: true,
          unir: false,
          dividir: false,
          cerrarSinConsumo: false,
        },
      }),
    );
    expect(cuentaN(1).elements()).toHaveLength(0);
    expect(cuentaN(2).elements()).toHaveLength(0);
  });
});

describe.each([390, 1280])("cerrar sin consumo en una mesa dividida (%i px)", (ancho) => {
  it.each([true, false])(
    "los avisos a cocina quedan a la vista y con el foco (sin impresora: %s)",
    async (sinImpresora) => {
      await page.viewport(ancho, 844);
      const a = acciones();
      a.cerrarSinConsumo.mockResolvedValue({
        ok: true,
        dato: {
          avisos: [{ avisoId: "av-1", trabajoId: "tr-1", sinImpresora }],
          yaExistia: false,
        } as never,
      });
      // El diálogo de impresión del navegador no se abre en la prueba.
      a.imprimir.mockImplementation(() => new Promise<never>(() => undefined));
      a.papel.mockImplementation(() => new Promise<never>(() => undefined));
      await render(
        pantalla(a, {
          puede: {
            enviar: true,
            imprimir: true,
            reimprimir: false,
            cobrar: true,
            unir: false,
            dividir: false,
            cerrarSinConsumo: true,
          },
        }),
      );
      await userEvent.click(cuentaN(2));
      await userEvent.click(page.getByRole("button", { name: "Cerrar cuenta sin consumo" }));
      await userEvent.fill(page.getByRole("dialog").getByLabelText("Motivo"), "se fueron");
      await userEvent.click(page.getByRole("radio", { name: "Volvió al stock o no se preparó" }));
      await userEvent.click(page.getByRole("button", { name: "Cerrar sin cobrar" }));
      const aviso = page.getByRole("region", { name: "Ítem anulado" });
      await expect.element(aviso).toBeInTheDocument();
      await expect.poll(() => document.activeElement?.contains(aviso.element())).toBe(true);
      const r = aviso.element().getBoundingClientRect();
      expect(r.top).toBeGreaterThanOrEqual(0);
      expect(r.top).toBeLessThan(window.innerHeight);
    },
  );
});

describe.each([390, 1280])("cerrar sin consumo cuando la cuenta cambió (%i px)", (ancho) => {
  const CAMBIO = "La cuenta cambió mientras la mirabas. Revisala y volvé a intentar.";
  it("la confirmación se cierra, el motivo del rechazo queda a la vista y al reabrir se mandan los platos de ahora", async () => {
    await page.viewport(ancho, 844);
    const a = acciones();
    a.cerrarSinConsumo
      .mockResolvedValueOnce({ ok: false, error: errorDeCodigo("SALON_CUENTA_CAMBIO") })
      .mockResolvedValueOnce({ ok: true, dato: { avisos: [], yaExistia: false } as never });
    const puede = {
      enviar: true,
      imprimir: true,
      reimprimir: false,
      cobrar: true,
      unir: false,
      dividir: false,
      cerrarSinConsumo: true,
    };
    const con = (platos: ReturnType<typeof linea>[]) => ({
      ...dividida,
      cuentas: [cuenta(1, [linea("a", "ENVIADA", "Milanesa")]), cuenta(2, platos)],
    });
    const vista = await render(pantalla(a, { puede }, con([linea("b", "ENVIADA", "Flan")])));
    const cerrar = async () => {
      await userEvent.click(page.getByRole("button", { name: "Cerrar cuenta sin consumo" }));
      await userEvent.fill(page.getByRole("dialog").getByLabelText("Motivo"), "se fueron");
      await userEvent.click(page.getByRole("radio", { name: "Volvió al stock o no se preparó" }));
      await userEvent.click(page.getByRole("button", { name: "Cerrar sin cobrar" }));
    };
    await userEvent.click(cuentaN(2));
    await cerrar();
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalled();
    expect(page.getByText(CAMBIO).elements()).toHaveLength(1);
    const aviso = page.getByText(CAMBIO).element();
    await expect.poll(() => document.activeElement?.contains(aviso)).toBe(true);
    expect(aviso.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
    expect(aviso.getBoundingClientRect().top).toBeLessThan(window.innerHeight);
    // Lo que trajo la recarga: otro agregó un plato.
    await vista.rerender(
      pantalla(a, { puede }, con([linea("b", "ENVIADA", "Flan"), linea("n", "ENVIADA", "Café")])),
    );
    await cerrar();
    expect(
      a.cerrarSinConsumo.mock.calls.map((c) => (c[0] as { lineasVistas: string[] }).lineasVistas),
    ).toEqual([["b"], ["b", "n"]]);
    await expect.element(page.getByText(CAMBIO)).not.toBeInTheDocument();
  });
});

describe.each([390, 1280])("mesa dividida: título y alto de los platos (%i px)", (ancho) => {
  afterEach(() => {
    document.documentElement.style.fontSize = "";
  });

  it("«Agregar» sobre los botones hasta elegir; elegida la cuenta, «Agregar · Cuenta 2» sobre el catálogo", async () => {
    await page.viewport(ancho, 900);
    await render(pantalla(acciones()));
    const titulos = () =>
      page
        .getByRole("heading", { name: /^Agregar/ })
        .elements()
        .map((h) => h.textContent);
    await expect.element(cuentaN(2)).toBeVisible();
    expect(titulos()).toEqual(["Agregar"]);
    await userEvent.click(cuentaN(2));
    await expect.element(page.getByRole("button", { name: /^Medialuna/ })).toBeVisible();
    expect(titulos()).toEqual(["Agregar · Cuenta 2"]);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it.each(["", "24px"])(
    "cada plato de la lista de cuentas mide menos de 100 px (letra «%s»)",
    async (letra) => {
      await page.viewport(ancho, 900);
      document.documentElement.style.fontSize = letra;
      await render(pantalla(acciones()));
      await expect.element(cuentaN(1)).toBeVisible();
      const platos = [...document.querySelectorAll("li li")];
      expect(platos.length).toBe(3);
      for (const p of platos) expect(p.getBoundingClientRect().height).toBeLessThan(100);
    },
  );
});

describe("mesa sin dividir", () => {
  it("el catálogo sigue titulado «Agregar», sin número de cuenta", async () => {
    await render(
      pantalla(
        acciones(),
        {},
        {
          ...dividida,
          estado: "EN_PEDIDO",
          cuentas: [{ ...cuenta(1, [linea("a", "ENVIADA", "Milanesa")]), parte: null }],
        },
      ),
    );
    await expect.element(page.getByRole("heading", { name: "Agregar", exact: true })).toBeVisible();
    expect(page.getByRole("heading", { name: /Cuenta/ }).elements()).toHaveLength(0);
  });
});

describe("mesa dividida: imprimir cuentas", () => {
  const conToda: FichaDeLaMesaDeLaPantalla = { ...dividida, cuentaDeLaDivision: "madre" };
  const papeles = (nombre: string) => page.getByRole("region", { name: nombre }).elements();

  it("«Imprimir cuenta» en la tarjeta de cada cuenta y «Toda la mesa» aparte; al cambiar una cuenta se cierran su papel y el de la mesa, no el de la otra", async () => {
    const a = acciones();
    const vista = await render(pantalla(a, {}, conToda));
    const deCuenta = () => page.getByRole("button", { name: "Imprimir cuenta" }).elements();
    expect(deCuenta()).toHaveLength(2);
    await userEvent.click(deCuenta()[0] as HTMLElement);
    await userEvent.click(deCuenta()[1] as HTMLElement);
    await userEvent.click(page.getByRole("button", { name: "Toda la mesa" }));
    await vi.waitFor(() => {
      expect(papeles("Imprimir cuenta")).toHaveLength(2);
      expect(papeles("Toda la mesa")).toHaveLength(1);
    });
    expect(
      a.imprimirCuenta.mock.calls.map(([p]: unknown[]) => (p as { cuentaId: string }).cuentaId),
    ).toEqual(["c1", "c2", "madre"]);
    const cambiada: FichaDeLaMesaDeLaPantalla = {
      ...conToda,
      cuentas: [
        cuenta(1, [linea("a", "ENVIADA", "Milanesa")]),
        cuenta(2, [linea("b", "ENVIADA", "Flan"), linea("d", "PARA_ENVIAR", "Café")]),
      ],
    };
    await vista.rerender(pantalla(a, {}, cambiada));
    expect(papeles("Imprimir cuenta")).toHaveLength(1);
    expect(papeles("Toda la mesa")).toHaveLength(0);
  });
});
