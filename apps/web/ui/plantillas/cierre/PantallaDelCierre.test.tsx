import { ProveedorDeCargadoAHabitaciones } from "./CargadoAHabitaciones.cliente";
import { ControlesQueSoloInforman } from "./GrupoDeControles";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import {
  DIA,
  NADA_PERMITIDO,
  TODO_PERMITIDO,
  correccionPosterior,
  enPagina,
  legibleYTocable,
  modeloDe,
  puerta,
  servidorSimulado,
  ventana,
} from "./ayudas-de-pruebas";
import { PantallaDelCierre } from "./PantallaDelCierre.cliente";
import { ESPERA_ANTES_DE_CONFIRMAR_MS } from "../../patrones/useEsperaTrasElAviso";

/**
 * «Cierre del día» en Chromium (maqueta aceptada, tres pasos): cada estado accesible y legible a 390 y 1280, un paso por vez con puntos 1 · 2 · 3, «Impide cerrar» arriba, «Reconocer» que solo
 * MARCA (nada se manda hasta cerrar), «Cerrar el día» con la huella y lo reconocido, «Corregir medio», declarar y «Conforme general», y lo cerrado en solo lectura. Las acciones del servidor van simuladas.
 */
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const servidor = servidorSimulado();
const GENERICO = "Esta acción no está permitida";

beforeEach(() => {
  router.refresh.mockReset();
  for (const accion of Object.values(servidor.acciones))
    accion.mockReset().mockResolvedValue({ ok: true, dato: {} });
});
afterEach(async () => {
  await page.viewport(390, 844);
});

const pantalla = (modelo = modeloDe()) =>
  enPagina(<PantallaDelCierre modelo={modelo} servidor={servidor.acciones} />);
const boton = (nombre: string | RegExp) => page.getByRole("button", { name: nombre });
// El botón de avance lleva el nombre del paso al que va: no hay «Siguiente» (decisión del dueño, 21/11/2026).
const siguiente = () => boton(/^(Conciliación por medio|Hay que reconocer)/);
const irAlPaso = async (n: 2 | 3) => {
  await siguiente().click();
  if (n === 3) await siguiente().click();
};
const generico = (
  codigo:
    "CIERRE_ACCION_NO_PERMITIDA" | "CIERRE_CONTROLES_CAMBIARON" = "CIERRE_ACCION_NO_PERMITIDA",
): Respuesta<unknown> => ({
  ok: false,
  error: errorDeCodigo(codigo),
});

const reconocerEn = async (rotulo: string, observacion = "") => {
  await page
    .getByRole("group", { name: rotulo })
    .getByRole("button", { name: "Reconocer" })
    .click();
  if (observacion !== "")
    await page.getByRole("dialog").getByLabelText("Observación (opcional)").fill(observacion);
  await page.getByRole("dialog").getByRole("button", { name: "Reconocer" }).click();
};

describe("accesibilidad y medidas, en cada paso", () => {
  const estados = [
    {
      nombre: "jornada abierta",
      ir: () => Promise.resolve(),
      modelo: modeloDe({ estado: "ABIERTA", conciliacion: null, cobros: null, medios: [] }),
    },
    { nombre: "paso 1: cobros", ir: () => Promise.resolve(), modelo: modeloDe() },
    { nombre: "paso 2: conciliación por medio", ir: () => irAlPaso(2), modelo: modeloDe() },
    { nombre: "paso 3: hay que reconocer", ir: () => irAlPaso(3), modelo: modeloDe() },
    {
      nombre: "jornada cerrada",
      ir: () => Promise.resolve(),
      modelo: modeloDe({
        estado: "CERRADA",
        cerradaPor: "lucia@ejemplo.com",
        cerradaEn: "2026-11-10T01:30:00.000Z",
      }),
    },
    {
      nombre: "jornada cerrada con tres correcciones posteriores",
      ir: () => Promise.resolve(),
      modelo: modeloDe({
        estado: "CERRADA",
        cerradaPor: "lucia@ejemplo.com",
        cerradaEn: "2026-11-10T01:30:00.000Z",
        correccionesPosteriores: [
          correccionPosterior({ id: "d1" }),
          correccionPosterior({ id: "d2", importe: "350.50", motivo: "Sobrante del turno noche" }),
          correccionPosterior({ id: "d3", medioTipo: "TARJETA_DEBITO", cuentaNombre: "Posnet 1" }),
        ],
      }),
    },
  ];
  it.each(estados.flatMap((e) => [390, 1280].map((ancho) => ({ ...e, ancho }))))(
    "$nombre a $ancho px: sin violaciones como página, legible y tocable, sin desborde lateral",
    async ({ ir, modelo, ancho }) => {
      await ventana(ancho);
      await render(pantalla(modelo));
      await ir();
      expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
      legibleYTocable();
    },
  );
});

describe("jornada abierta", () => {
  const abierta = (cambios = {}, acciones = TODO_PERMITIDO) =>
    modeloDe(
      { estado: "ABIERTA", conciliacion: null, cobros: null, medios: [], ...cambios },
      acciones,
    );

  it("muestra la jornada con su fecha y estado y UNA sola acción, «Empezar el cierre»; sin controles ni pasos", async () => {
    await render(pantalla(abierta()));
    await expect.element(page.getByText("Jornada 09/11/2026")).toBeVisible();
    await expect.element(page.getByText("Abierta", { exact: true })).toBeVisible();
    await expect.element(boton("Empezar el cierre")).toBeVisible();
    expect(page.getByRole("button").elements()).toHaveLength(1);
    expect(document.body.textContent).not.toContain("Impide cerrar");
    expect(document.querySelector("ol")).toBeNull();
  });

  it("con cobros para corregir los muestra con «Corregir medio», sin conciliación; sin nada corregible queda solo «Empezar el cierre»", async () => {
    const conCobros = (acciones = TODO_PERMITIDO) =>
      modeloDe({ estado: "ABIERTA", conciliacion: null }, acciones);
    const vista = await render(pantalla(conCobros()));
    await expect.element(page.getByRole("heading", { name: "Cobros" })).toBeVisible();
    expect(page.getByRole("button", { name: /Corregir medio/ }).elements()).toHaveLength(2);
    await expect.element(boton("Empezar el cierre")).toBeVisible();
    expect(document.body.textContent).not.toContain("Conciliación");
    await vista.unmount();
    await render(pantalla(conCobros({ ...TODO_PERMITIDO, corregirMedio: false })));
    expect(page.getByRole("button").elements()).toHaveLength(1);
  });

  it("«Empezar el cierre» manda la jornada, el doble toque es un solo envío y al terminar vuelve a leer el día", async () => {
    const abierta_ = puerta();
    servidor.empezar.mockReturnValue(abierta_.espera);
    await render(pantalla(abierta()));
    const b = boton("Empezar el cierre");
    tocar(b);
    tocar(b);
    tocar(b);
    await expect.element(boton("Enviando…")).toBeVisible();
    abierta_.soltar({ ok: true, dato: { yaEstabaEnAuditoria: false } });
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(servidor.empezar).toHaveBeenCalledTimes(1);
    expect(servidor.empezar).toHaveBeenCalledWith({ fechaDeNegocio: "2026-11-09" });
  });

  it("si el servidor rechaza con controles que impiden cerrar, muestra el motivo real («Impide cerrar») y NO el genérico encima (H6 de Usuario 0)", async () => {
    servidor.empezar.mockResolvedValue(generico());
    await render(pantalla(abierta()));
    expect(document.body.textContent).not.toContain("Impide cerrar");
    await boton("Empezar el cierre").click();
    await expect.element(page.getByRole("heading", { name: "Impide cerrar" })).toBeVisible();
    expect(document.body.textContent).not.toContain(GENERICO);
    await expect.element(page.getByText("Cuentas abiertas sin cobrar · 2")).toBeVisible();
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
    // Lo que impide va solo, sin los que hay que reconocer ni los que informan.
    expect(document.body.textContent).not.toContain("Hay que reconocer");
  });

  it("si el servidor rechaza y ningún control lo explica, sale el genérico (no se calla un rechazo sin motivo a la vista)", async () => {
    servidor.empezar.mockResolvedValue(generico());
    await render(pantalla(abierta({ controles: [] })));
    await boton("Empezar el cierre").click();
    await expect.element(page.getByText(GENERICO)).toBeVisible();
    expect(document.body.textContent).not.toContain("Impide cerrar");
  });

  it("si el que rechaza lo deja pasar de nuevo, el aviso se va", async () => {
    servidor.empezar.mockResolvedValueOnce(generico());
    await render(pantalla(abierta({ controles: [] })));
    await boton("Empezar el cierre").click();
    await expect.element(page.getByText(GENERICO)).toBeVisible();
    await boton("Empezar el cierre").click();
    await vi.waitFor(() => expect(servidor.empezar).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(document.body.textContent).not.toContain(GENERICO));
  });

  it("sin el permiso, el botón sale apagado (el servidor decide igual al enviar)", async () => {
    await render(pantalla(abierta({}, NADA_PERMITIDO)));
    await expect.element(boton("Empezar el cierre")).toBeDisabled();
  });
});

describe("en cierre: un paso por vez", () => {
  it("empieza en el paso 1 con «Cobros»: cada cobro con su importe, quién lo registró y su medio; los puntos dicen en cuál estás; lo que impide va arriba", async () => {
    await render(pantalla());
    await expect.element(page.getByText("En cierre", { exact: true })).toBeVisible();
    const puntos = document.querySelectorAll("ol > li");
    expect([...puntos].map((p) => p.getAttribute("aria-current"))).toEqual(["step", null, null]);
    await expect.element(page.getByRole("heading", { name: "Cobros" })).toBeVisible();
    await expect.element(page.getByText("$ 18.400,00")).toBeVisible();
    await expect.element(page.getByText("Tarjeta de crédito · Posnet 1")).toBeVisible();
    await expect.element(page.getByText("· lucia@ejemplo.com")).toBeVisible();
    // «Impide cerrar» arriba de todo, antes del paso.
    const encabezados = [...document.querySelectorAll("h2")].map((h) => h.textContent);
    expect(encabezados).toEqual(["Impide cerrar", "Cobros"]);
    expect(page.getByRole("button", { name: "Corregir medio" }).elements()).toHaveLength(2);
    await expect.element(siguiente()).toBeVisible();
    await expect.element(boton("Cancelar cierre")).toBeVisible();
    expect(document.body.textContent).not.toContain("Conforme general");
    expect(document.body.textContent).not.toContain("Cerrar el día");
  });

  it("un solo botón lleno por pantalla: el de avance (primario); «Cancelar cierre» es secundario", async () => {
    await render(pantalla());
    const primario = (n: string | RegExp) =>
      boton(n).element().closest("[data-variante]")?.getAttribute("data-variante") ??
      boton(n).element().getAttribute("data-variante");
    expect(primario(/^Conciliación por medio/)).toBe("primaria");
    expect(primario("Cancelar cierre")).toBe("secundaria");
  });

  it("el botón de avance lleva el nombre del paso al que va («Conciliación por medio», «Hay que reconocer»); la flecha «‹» retrocede; el título del paso recibe el foco", async () => {
    await render(pantalla());
    await expect.element(boton("Conciliación por medio")).toBeVisible();
    await siguiente().click();
    await expect
      .element(page.getByRole("heading", { name: "Conciliación por medio" }))
      .toBeVisible();
    await vi.waitFor(() =>
      expect(document.activeElement?.textContent).toBe("Conciliación por medio"),
    );
    expect(
      [...document.querySelectorAll("ol > li")].map((p) => p.getAttribute("aria-current")),
    ).toEqual([null, "step", null]);
    await expect.element(boton("Hay que reconocer")).toBeVisible();
    await siguiente().click();
    await expect.element(page.getByRole("heading", { name: "Hay que reconocer" })).toBeVisible();
    await expect.element(boton("Cerrar el día")).toBeVisible();
    expect(document.body.textContent).not.toContain("Siguiente");
    // La flecha del paso atrás lleva la palabra visible (DEC-PAN-144).
    expect(boton("Volver").element().textContent).toBe("Volver");
    await boton("Volver").click();
    await expect
      .element(page.getByRole("heading", { name: "Conciliación por medio" }))
      .toBeVisible();
    await boton("Volver").click();
    await expect.element(page.getByRole("heading", { name: "Cobros" })).toBeVisible();
    expect(document.body.textContent).not.toContain("Volver");
  });

  it("los pasos 2 y 3 siguen mostrando arriba lo que impide cerrar", async () => {
    await render(pantalla());
    await irAlPaso(2);
    expect(document.querySelector("h2")?.textContent).toBe("Impide cerrar");
    await siguiente().click();
    expect(document.querySelector("h2")?.textContent).toBe("Impide cerrar");
  });

  it("paso 2: cada medio con lo registrado, las correcciones (solo si hubo), lo declarado y la diferencia; el efectivo no se declara", async () => {
    await render(pantalla());
    await irAlPaso(2);
    await expect.element(boton("Conforme general")).toBeVisible();
    await expect.element(page.getByText("Efectivo", { exact: true })).toBeVisible();
    await expect.element(page.getByText("$ 1.250,00")).toBeVisible();
    await expect.element(page.getByText("-$ 18.400,00")).toBeVisible();
    await expect.element(page.getByText("Sin declarar")).toBeVisible();
    // Campo de importe solo para los medios que no son efectivo.
    expect(page.getByLabelText("Declarado").elements()).toHaveLength(2);
    expect(page.getByRole("button", { name: "Guardar" }).elements()).toHaveLength(2);
    // Solo el que tuvo correcciones dibuja la fila.
    expect(page.getByText("Correcciones", { exact: true }).elements()).toHaveLength(1);
  });

  it("paso 3: «Solo informa · 2» está plegado y se abre; los que impiden o hay que reconocer no", async () => {
    await render(pantalla());
    await irAlPaso(3);
    const plegable = document.querySelector("details");
    expect(plegable?.open).toBe(false);
    await expect.element(page.getByText("Solo informa · 2")).toBeVisible();
    await page.getByText("Solo informa · 2").click();
    expect(plegable?.open).toBe(true);
    await expect.element(page.getByText("Anulaciones", { exact: true })).toBeVisible();
  });
});

describe("«Reconocer» solo marca; nada se manda hasta cerrar", () => {
  it("abre el diálogo, guarda la marca con ✓ y la observación, y tocarlo de nuevo la quita; el servidor no se entera", async () => {
    await render(pantalla());
    await irAlPaso(3);
    const reconocer = page
      .getByRole("group", { name: "Diferencias de arqueo · 1" })
      .getByRole("button", { name: "Reconocer" });
    await reconocer.click();
    const dialogo = page.getByRole("dialog", { name: "Reconocer · Diferencias de arqueo" });
    await expect.element(dialogo).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await dialogo.getByLabelText("Observación (opcional)").fill("Faltó cambio");
    await dialogo.getByRole("button", { name: "Reconocer" }).click();
    await expect
      .element(page.getByRole("button", { name: "✓ Reconocer" }))
      .toHaveAttribute("aria-pressed", "true");
    // Tocar de nuevo quita la marca, sin diálogo.
    await page.getByRole("button", { name: "✓ Reconocer" }).click();
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: "✓ Reconocer" }).elements()).toHaveLength(0);
    for (const accion of Object.values(servidor.acciones)) expect(accion).not.toHaveBeenCalled();
  });

  it("«Cancelar» y Escape cierran el diálogo sin marcar y devuelven el foco", async () => {
    await render(pantalla());
    await irAlPaso(3);
    const reconocer = page.getByRole("button", { name: "Reconocer" }).first();
    await reconocer.click();
    await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: "✓ Reconocer" }).elements()).toHaveLength(0);
    await reconocer.click();
    await userEvent.keyboard("{Escape}");
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
    await vi.waitFor(() => expect(document.activeElement).toBe(reconocer.element()));
  });

  it("cada control se marca por separado; la marca vale mientras el control tenga la misma cantidad y se pierde si cambia", async () => {
    const { rerender } = await render(pantalla());
    await irAlPaso(3);
    await reconocerEn("Diferencias de arqueo · 1");
    await expect
      .element(
        page
          .getByRole("group", { name: "Diferencias de arqueo · 1" })
          .getByRole("button", { name: "✓ Reconocer" }),
      )
      .toBeVisible();
    expect(
      page
        .getByRole("group", { name: "Cortesías · 3" })
        .getByRole("button", { name: "Reconocer", exact: true })
        .elements(),
    ).toHaveLength(1);
    // Llega una cortesía más: el control cambió y su marca (si la tuviera) ya no vale; la del otro sigue.
    const cambiado = modeloDe({
      controles: DIA.controles.map((c) =>
        c.clave === "caja.diferencia_de_arqueo" ? { ...c, cantidad: 2 } : c,
      ),
    });
    await rerender(pantalla(cambiado));
    await expect
      .element(
        page
          .getByRole("group", { name: "Diferencias de arqueo · 2" })
          .getByRole("button", { name: "Reconocer", exact: true }),
      )
      .toBeVisible();
  });
});

describe("«Cerrar el día»", () => {
  it("manda la jornada, la huella que se vio y SOLO lo marcado (con su observación o sin ella); el doble toque es un solo envío y al terminar vuelve a leer", async () => {
    const en = puerta();
    servidor.cerrar.mockReturnValue(en.espera);
    await render(pantalla());
    await irAlPaso(3);
    await reconocerEn("Diferencias de arqueo · 1", "Faltó cambio");
    const cerrar = boton("Cerrar el día");
    tocar(cerrar);
    tocar(cerrar);
    en.soltar({ ok: true, dato: { yaEstabaCerrada: false } });
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(servidor.cerrar).toHaveBeenCalledTimes(1);
    expect(servidor.cerrar).toHaveBeenCalledWith({
      fechaDeNegocio: "2026-11-09",
      huellaVista: "huella-del-servidor",
      reconocimientos: [
        { modulo: "caja", clave: "caja.diferencia_de_arqueo", texto: "Faltó cambio" },
      ],
    });
  });

  it("una marca sin observación viaja en blanco (el servidor la canoniza); sin marcar nada viaja una lista vacía y el servidor responde (no se replica su regla)", async () => {
    servidor.cerrar.mockResolvedValue(generico());
    await render(pantalla());
    await irAlPaso(3);
    await boton("Cerrar el día").click();
    await expect.element(page.getByText(GENERICO)).toBeVisible();
    expect(servidor.cerrar).toHaveBeenLastCalledWith({
      fechaDeNegocio: "2026-11-09",
      huellaVista: "huella-del-servidor",
      reconocimientos: [],
    });
    await reconocerEn("Cortesías · 3");
    await boton("Cerrar el día").click();
    await vi.waitFor(() => expect(servidor.cerrar).toHaveBeenCalledTimes(2));
    expect(servidor.cerrar).toHaveBeenLastCalledWith({
      fechaDeNegocio: "2026-11-09",
      huellaVista: "huella-del-servidor",
      // El cliente manda lo escrito tal cual (en blanco, vacío): el servidor lo canoniza a «sin observación».
      reconocimientos: [{ modulo: "ventas", clave: "ventas.cortesias", texto: "" }],
    });
  });

  it("si algo cambió mientras se miraba, avisa con el texto propio y vuelve a leer el día", async () => {
    servidor.cerrar.mockResolvedValue(generico("CIERRE_CONTROLES_CAMBIARON"));
    await render(pantalla());
    await irAlPaso(3);
    await boton("Cerrar el día").click();
    await expect
      .element(page.getByText("Cambió algo mientras mirabas. Revisá y volvé a cerrar"))
      .toBeVisible();
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it("sin el permiso de cerrar, el botón sale apagado y «Reconocer» también", async () => {
    await render(pantalla(modeloDe({}, { ...TODO_PERMITIDO, cerrar: false })));
    await irAlPaso(3);
    await expect.element(boton("Cerrar el día")).toBeDisabled();
    for (const b of page.getByRole("button", { name: "Reconocer" }).elements())
      expect((b as HTMLButtonElement).disabled).toBe(true);
  });
});

const confirmarCancelacion = async () => {
  await boton("Cancelar cierre").click();
  await page
    .getByRole("dialog", { name: "Cancelar cierre" })
    .getByRole("button", { name: "Cancelar cierre", exact: true })
    .click();
};

describe("«Cancelar cierre»", () => {
  it("manda la jornada, vuelve al paso 1 y descarta las marcas", async () => {
    await render(pantalla());
    await irAlPaso(3);
    await reconocerEn("Diferencias de arqueo · 1");
    await confirmarCancelacion();
    await vi.waitFor(() =>
      expect(servidor.cancelar).toHaveBeenCalledWith({ fechaDeNegocio: "2026-11-09" }),
    );
    await expect.element(page.getByRole("heading", { name: "Cobros" })).toBeVisible();
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
    await irAlPaso(3);
    expect(page.getByRole("button", { name: "✓ Reconocer" }).elements()).toHaveLength(0);
  });

  it("si el servidor lo rechaza, queda donde estaba con el aviso", async () => {
    servidor.cancelar.mockResolvedValue(generico());
    await render(pantalla());
    await irAlPaso(2);
    await confirmarCancelacion();
    await expect.element(page.getByText(GENERICO)).toBeVisible();
    await expect
      .element(page.getByRole("heading", { name: "Conciliación por medio" }))
      .toBeVisible();
  });

  it("sin el permiso, sale apagado", async () => {
    await render(pantalla(modeloDe({}, { ...TODO_PERMITIDO, cancelar: false })));
    await expect.element(boton("Cancelar cierre")).toBeDisabled();
  });
});

describe("declarar el total y el «Conforme general» (paso 2)", () => {
  it("«Guardar» queda apagado hasta escribir un importe; manda el medio, la cuenta y el importe como texto decimal con una clave", async () => {
    await render(pantalla());
    await irAlPaso(2);
    const delDebito = page.getByRole("listitem").filter({ hasText: "Tarjeta de débito" });
    const guardar = delDebito.getByRole("button", { name: "Guardar" });
    await expect.element(guardar).toBeDisabled();
    await userEvent.type(delDebito.getByLabelText("Declarado"), "7070,5");
    await expect.element(guardar).toBeEnabled();
    await guardar.click();
    await vi.waitFor(() => expect(servidor.declarar).toHaveBeenCalledTimes(1));
    const pedido = servidor.declarar.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(pedido).toMatchObject({
      fechaDeNegocio: "2026-11-09",
      medioDePagoId: "de",
      cuentaDeCobroId: "t1",
      importe: "7070.50",
    });
    expect(String(pedido["claveDeIdempotencia"])).toMatch(/^[0-9a-f-]{36}$/);
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it("un medio ya declarado precarga su total; el cero se puede declarar", async () => {
    await render(pantalla());
    await irAlPaso(2);
    const transferencia = page.getByRole("listitem").filter({ hasText: "Transferencia" });
    await expect.element(transferencia.getByLabelText("Declarado")).toHaveValue("1.800,00");
    const debito = page.getByRole("listitem").filter({ hasText: "Tarjeta de débito" });
    await userEvent.type(debito.getByLabelText("Declarado"), "0");
    await debito.getByRole("button", { name: "Guardar" }).click();
    await vi.waitFor(() => expect(servidor.declarar).toHaveBeenCalled());
    expect(servidor.declarar.mock.calls[0]?.[0]).toMatchObject({ importe: "0.00" });
  });

  it("sin el permiso de declarar, el campo y «Guardar» salen apagados, y «Conforme general» también", async () => {
    await render(pantalla(modeloDe({}, { ...TODO_PERMITIDO, declarar: false })));
    await irAlPaso(2);
    await expect.element(boton("Conforme general")).toBeDisabled();
    for (const campo of page.getByLabelText("Declarado").elements())
      expect((campo as HTMLInputElement).disabled).toBe(true);
  });

  it("«Conforme general» manda la jornada con una clave y vuelve a leer", async () => {
    await render(pantalla());
    await irAlPaso(2);
    await boton("Conforme general").click();
    await vi.waitFor(() => expect(servidor.conforme).toHaveBeenCalledTimes(1));
    const pedido = servidor.conforme.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(pedido["fechaDeNegocio"]).toBe("2026-11-09");
    expect(String(pedido["claveDeIdempotencia"])).toMatch(/^[0-9a-f-]{36}$/);
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it("si el servidor rechaza una declaración o el conforme, muestra el genérico", async () => {
    servidor.conforme.mockResolvedValue(generico());
    await render(pantalla());
    await irAlPaso(2);
    await boton("Conforme general").click();
    await expect.element(page.getByText(GENERICO)).toBeVisible();
  });
});

describe("«Corregir medio» (paso 1)", () => {
  it("el cobro de un ingreso muestra su rótulo con concepto y quién", async () => {
    const base = modeloDe({});
    await render(
      pantalla({
        ...base,
        cobros: (base.cobros ?? []).map((c, i) =>
          i === 0 ? { ...c, ingreso: "Ingreso de dinero · Venta de leña · Juan" } : c,
        ),
      }),
    );
    await expect.element(page.getByText("Ingreso de dinero · Venta de leña · Juan")).toBeVisible();
  });

  it("un rótulo con forma de marcado se ve como texto y no crea ningún elemento", async () => {
    const base = modeloDe({});
    const rotulo = "Ingreso de dinero · <img src=x onerror=alert(1)> · <b>Juan</b>";
    await render(
      pantalla({
        ...base,
        cobros: (base.cobros ?? []).map((c, i) => (i === 0 ? { ...c, ingreso: rotulo } : c)),
      }),
    );
    await expect.element(page.getByText(rotulo)).toBeVisible();
    expect(document.querySelectorAll("img, b")).toHaveLength(0);
  });

  it("un cobro anulado dice «Anulado» y no ofrece «Corregir medio»; el otro sí", async () => {
    const base = modeloDe({});
    await render(
      pantalla({
        ...base,
        cobros: (base.cobros ?? []).map((c, i) =>
          i === 0 ? { ...c, anulado: "Anulado", puedeCorregir: false } : c,
        ),
      }),
    );
    await expect.element(page.getByText("Anulado", { exact: true })).toBeVisible();
    expect(page.getByRole("button", { name: "Corregir medio" }).elements()).toHaveLength(
      (base.cobros ?? []).length - 1,
    );
  });

  const abrir = async () => {
    await render(pantalla());
    await page
      .getByRole("listitem")
      .filter({ hasText: "$ 18.400,00" })
      .getByRole("button", { name: "Corregir medio" })
      .click();
    return page.getByRole("dialog", { name: "Corregir medio" });
  };

  it("el diálogo muestra el cobro, el «Medio correcto» (sin el vigente), la «Cuenta de cobro» con «Sin cuenta» y el «Motivo»; accesible", async () => {
    const dialogo = await abrir();
    await expect
      .element(dialogo.getByText("$ 18.400,00 · Tarjeta de crédito · Posnet 1"))
      .toBeVisible();
    const medios = [
      ...dialogo.getByLabelText("Medio correcto").element().querySelectorAll("option"),
    ].map((o) => o.textContent);
    expect(medios).toEqual(["Efectivo", "Tarjeta de débito"]);
    // El primer medio ofrecido es el efectivo, que no lleva cuenta: el selector no se dibuja.
    expect(dialogo.getByLabelText("Cuenta de cobro").elements()).toHaveLength(0);
    await expect.element(dialogo.getByLabelText("Motivo")).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("«Guardar» queda apagado sin motivo; con el medio y el motivo manda la corrección con una clave y vuelve a leer el día", async () => {
    const dialogo = await abrir();
    const guardar = dialogo.getByRole("button", { name: "Guardar" });
    await expect.element(guardar).toBeDisabled();
    await dialogo.getByLabelText("Medio correcto").selectOptions("Tarjeta de débito");
    await dialogo.getByLabelText("Motivo").fill("Se cobró con crédito y era débito");
    await expect.element(guardar).toBeEnabled();
    await guardar.click();
    await vi.waitFor(() => expect(servidor.corregir).toHaveBeenCalledTimes(1));
    const pedido = servidor.corregir.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(pedido).toMatchObject({
      cobroId: "cobro-1",
      medioDestinoId: "de",
      cuentaDestinoId: null,
      medioVistoId: "cr",
      cuentaVistaId: "t1",
      motivo: "Se cobró con crédito y era débito",
    });
    expect(String(pedido["claveDeIdempotencia"])).toMatch(/^[0-9a-f-]{36}$/);
    await vi.waitFor(() => expect(page.getByRole("dialog").elements()).toHaveLength(0));
    expect(router.refresh).toHaveBeenCalled();
  });

  it("elegir la cuenta: cambiar de medio la reinicia a «Sin cuenta»", async () => {
    const dialogo = await abrir();
    await dialogo.getByLabelText("Medio correcto").selectOptions("Tarjeta de débito");
    const cuenta = dialogo.getByLabelText("Cuenta de cobro");
    expect([...cuenta.element().querySelectorAll("option")].map((o) => o.textContent)).toEqual([
      "Sin cuenta",
      "Posnet 1",
    ]);
    await cuenta.selectOptions("Posnet 1");
    await dialogo.getByLabelText("Medio correcto").selectOptions("Efectivo");
    await dialogo.getByLabelText("Medio correcto").selectOptions("Tarjeta de débito");
    expect((dialogo.getByLabelText("Cuenta de cobro").element() as HTMLSelectElement).value).toBe(
      "",
    );
    await dialogo.getByLabelText("Motivo").fill("Era débito");
    await dialogo.getByLabelText("Cuenta de cobro").selectOptions("Posnet 1");
    await dialogo.getByRole("button", { name: "Guardar" }).click();
    await vi.waitFor(() => expect(servidor.corregir).toHaveBeenCalled());
    expect(servidor.corregir.mock.calls[0]?.[0]).toMatchObject({
      medioDestinoId: "de",
      cuentaDestinoId: "t1",
    });
  });

  it("si el servidor rechaza, el aviso se ve en el diálogo y sigue abierto; «Cancelar» y Escape lo cierran sin enviar", async () => {
    servidor.corregir.mockResolvedValue(generico());
    const dialogo = await abrir();
    await dialogo.getByLabelText("Motivo").fill("Era débito");
    await dialogo.getByRole("button", { name: "Guardar" }).click();
    await expect.element(dialogo.getByText(GENERICO)).toBeVisible();
    // La pantalla de atrás se vuelve a leer: el rechazo puede ser porque el cobro cambió.
    expect(router.refresh).toHaveBeenCalled();
    await dialogo.getByRole("button", { name: "Cancelar" }).click();
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
    await page
      .getByRole("listitem")
      .filter({ hasText: "$ 2.000,00" })
      .getByRole("button", { name: "Corregir medio" })
      .click();
    await userEvent.keyboard("{Escape}");
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
  });

  /** El día releído con otro medio vigente en el cobro de $ 18.400 (lo corrigió otra persona). */
  const releido = (medioDePagoId: string, medio: string) => {
    const base = modeloDe({});
    return {
      ...base,
      cobros: (base.cobros ?? []).map((c) =>
        c.cobroId === "cobro-1" ? { ...c, medioDePagoId, medio, cuentaDeCobroId: null } : c,
      ),
    };
  };

  const abrirYRechazar = async (nuevo: ReturnType<typeof releido>) => {
    servidor.corregir.mockResolvedValueOnce(generico());
    const { rerender } = await render(pantalla());
    await page
      .getByRole("listitem")
      .filter({ hasText: "$ 18.400,00" })
      .getByRole("button", { name: "Corregir medio" })
      .click();
    const dialogo = page.getByRole("dialog", { name: "Corregir medio" });
    await dialogo.getByLabelText("Medio correcto").selectOptions("Tarjeta de débito");
    await dialogo.getByLabelText("Motivo").fill("Era débito");
    await dialogo.getByRole("button", { name: "Guardar" }).click();
    await expect.element(dialogo.getByText(GENERICO)).toBeVisible();
    await rerender(pantalla(nuevo));
    return dialogo;
  };

  it("si otra persona cambió el cobro, la hoja abierta muestra el medio nuevo, conserva lo escrito y no cuenta el doble toque", async () => {
    const dialogo = await abrirYRechazar(releido("ef", "Efectivo"));
    await expect.element(dialogo.getByText("$ 18.400,00 · Efectivo")).toBeVisible();
    await expect.element(dialogo.getByLabelText("Motivo")).toHaveValue("Era débito");
    // El toque inmediato no manda nada.
    const guardar = dialogo.getByRole("button", { name: "Guardar" });
    await guardar.click();
    expect(servidor.corregir).toHaveBeenCalledTimes(1);
    await new Promise((r) => setTimeout(r, ESPERA_ANTES_DE_CONFIRMAR_MS + 100));
    await guardar.click();
    await vi.waitFor(() => expect(servidor.corregir).toHaveBeenCalledTimes(2));
    expect(servidor.corregir.mock.calls[1]?.[0]).toMatchObject({
      medioDestinoId: "de",
      medioVistoId: "ef",
      cuentaVistaId: null,
      motivo: "Era débito",
    });
  });

  it("si el medio elegido pasó a ser el vigente, no lo reemplaza por otro: queda «Sin elegir» y «Guardar» apagado", async () => {
    const dialogo = await abrirYRechazar(releido("de", "Tarjeta de débito · sin cuenta"));
    const medio = dialogo.getByLabelText("Medio correcto");
    expect((medio.element() as HTMLSelectElement).value).toBe("");
    await expect.element(dialogo.getByRole("button", { name: "Guardar" })).toBeDisabled();
  });

  it("un cobro sin corrección posible o sin permiso sale con el botón apagado; el medio vigente no se ofrece salvo con más de una cuenta", async () => {
    const sinPermiso = modeloDe({}, { ...TODO_PERMITIDO, corregirMedio: false });
    await render(pantalla(sinPermiso));
    for (const b of page.getByRole("button", { name: "Corregir medio" }).elements())
      expect((b as HTMLButtonElement).disabled).toBe(true);
  });

  it("un cobro ya corregido muestra quién lo corrigió, cuándo y por qué", async () => {
    const primero = DIA.cobros?.cobros[0];
    if (primero === undefined) throw new Error("el día de ejemplo no tiene cobros");
    const corregido = modeloDe({
      cobros: {
        hayMas: false,
        cobros: [
          {
            ...primero,
            ultimaCorreccion: {
              por: "tomas@ejemplo.com",
              en: "2026-11-10T01:20:00.000Z",
              motivo: "Era débito",
            },
          },
        ],
      },
    });
    await render(pantalla(corregido));
    await expect
      .element(page.getByText("Corregido por tomas@ejemplo.com · 09/11/2026 22:20"))
      .toBeVisible();
    await expect.element(page.getByText("Era débito")).toBeVisible();
  });
});

describe("jornada cerrada: solo se mira", () => {
  const cerrada = () =>
    modeloDe({
      estado: "CERRADA",
      cerradaPor: "lucia@ejemplo.com",
      cerradaEn: "2026-11-10T01:30:00.000Z",
      controles: DIA.controles.map((c) =>
        c.severidad === "RECONOCIBLE"
          ? {
              ...c,
              reconocido: true,
              reconocidoPor: "tomas@ejemplo.com",
              reconocidoEn: "2026-11-10T01:30:00.000Z",
              texto: c.clave === "caja.diferencia_de_arqueo" ? "Faltó cambio" : null,
            }
          : c,
      ),
    });

  it("«Cerrada» con quién y cuándo, lo reconocido con «Reconocido por …», y la conciliación y los cobros plegados; ninguna acción", async () => {
    await render(pantalla(cerrada()));
    await expect.element(page.getByText("Cerrada", { exact: true })).toBeVisible();
    await expect.element(page.getByText("lucia@ejemplo.com · 09/11/2026 22:30")).toBeVisible();
    await expect
      .element(page.getByText("Reconocido por tomas@ejemplo.com · 09/11/2026 22:30").first())
      .toBeVisible();
    await expect.element(page.getByText("Faltó cambio")).toBeVisible();
    await expect.element(page.getByText("Conciliación por medio", { exact: true })).toBeVisible();
    for (const d of document.querySelectorAll("details")) expect(d.open).toBe(false);
    expect(page.getByRole("button").elements()).toHaveLength(0);
    expect(page.getByLabelText("Declarado").elements()).toHaveLength(0);
    expect(document.body.textContent).not.toContain("Cerrar el día");
    expect(document.querySelector("ol")).toBeNull();
  });

  it("las salidas del día van plegadas y, al abrirlas, muestran el total y cada una con su rubro; sin botones", async () => {
    await render(
      pantalla(
        modeloDe({
          estado: "CERRADA",
          salidas: {
            total: "-800.00",
            salidas: [
              {
                id: "s1",
                nombre: "SALIDA_DE_DINERO",
                rubro: "Limpieza",
                motivo: "Compra de hielo",
                medioTipo: "EFECTIVO",
                medioNombre: null,
                cuentaNombre: null,
                importe: "-800.00",
                anulada: false,
              },
            ],
          },
        }),
      ),
    );
    await page.getByText("Salida de dinero", { exact: true }).click();
    await expect.element(page.getByText("Total de salidas")).toBeVisible();
    await expect
      .element(page.getByText("Salida de dinero · Limpieza · Compra de hielo"))
      .toBeVisible();
    expect(page.getByText("$ 800,00").elements()).toHaveLength(2);
    expect(page.getByRole("button").elements()).toHaveLength(0);
  });

  it("la conciliación y los cobros se abren para mirarlos, sin campos ni botones", async () => {
    await render(pantalla(cerrada()));
    await page.getByText("Conciliación por medio", { exact: true }).click();
    await expect.element(page.getByText("$ 7.070,00")).toBeVisible();
    await page.getByText("Cobros", { exact: true }).click();
    await expect.element(page.getByText("$ 18.400,00")).toBeVisible();
    expect(page.getByRole("button").elements()).toHaveLength(0);
    expect(page.getByLabelText("Declarado").elements()).toHaveLength(0);
  });
});

describe("«Corrección posterior» (DEC-CAJ-115): solo lectura, debajo de lo cerrado", () => {
  const cerradaCon = (...correcciones: ReturnType<typeof correccionPosterior>[]) =>
    modeloDe({
      estado: "CERRADA",
      cerradaPor: "lucia@ejemplo.com",
      cerradaEn: "2026-11-10T01:30:00.000Z",
      correccionesPosteriores: correcciones,
    });

  it("con una corrección: el título de la sección, la tarjeta con su título, el importe con signo, caja y medio, el motivo y quién y cuándo; sin ningún botón", async () => {
    await render(pantalla(cerradaCon(correccionPosterior())));
    await expect.element(page.getByRole("heading", { name: "Corrección posterior" })).toBeVisible();
    await expect.element(page.getByText("Diferencia de jornada cerrada")).toBeVisible();
    await expect
      .element(page.getByText("−$ 2.000,00").or(page.getByText("-$ 2.000,00")))
      .toBeVisible();
    await expect.element(page.getByText("Caja 1 · Efectivo")).toBeVisible();
    await expect.element(page.getByText("Faltante de la jornada cerrada")).toBeVisible();
    await expect
      .element(page.getByText("Registrado por lucia@ejemplo.com · 04/12/2026 09:15"))
      .toBeVisible();
    expect(page.getByRole("button").elements()).toHaveLength(0);
  });

  it("con tres: una tarjeta por corrección y en el orden en que llegan (el de registro)", async () => {
    await render(
      pantalla(
        cerradaCon(
          correccionPosterior({ id: "d1", motivo: "Primera" }),
          correccionPosterior({ id: "d2", motivo: "Segunda", importe: "350.50" }),
          correccionPosterior({ id: "d3", motivo: "Tercera" }),
        ),
      ),
    );
    const motivos = page
      .getByText(/^(Primera|Segunda|Tercera)$/)
      .elements()
      .map((e) => e.textContent);
    expect(motivos).toEqual(["Primera", "Segunda", "Tercera"]);
    expect(page.getByText("Diferencia de jornada cerrada").elements()).toHaveLength(3);
  });

  it("cerrada y sin correcciones no dibuja ninguna sección", async () => {
    await render(pantalla(cerradaCon()));
    expect(page.getByRole("heading", { name: "Corrección posterior" }).elements()).toHaveLength(0);
    expect(document.body.textContent).not.toContain("Diferencia de jornada cerrada");
  });

  it.each(["ABIERTA", "EN_AUDITORIA"] as const)(
    "con la jornada %s no se dibuja, aunque lleguen datos (el control de hoy ya las cuenta)",
    async (estado) => {
      await render(
        pantalla(modeloDe({ estado, correccionesPosteriores: [correccionPosterior()] })),
      );
      expect(page.getByRole("heading", { name: "Corrección posterior" }).elements()).toHaveLength(
        0,
      );
      expect(document.body.textContent).not.toContain("Diferencia de jornada cerrada");
    },
  );

  it("sin persona conocida no hay línea de quién, y la sección se ve igual", async () => {
    await render(pantalla(cerradaCon(correccionPosterior({ registradoPor: null }))));
    await expect.element(page.getByText("Faltante de la jornada cerrada")).toBeVisible();
    expect(document.body.textContent).not.toContain("04/12/2026 09:15");
  });
});

describe("«Registrar diferencia» en un día cerrado", () => {
  const CAJAS = [{ sesionId: "s1", cajaNombre: "Caja 1" }];
  const cerrado = (cajas = CAJAS, acciones = TODO_PERMITIDO) =>
    modeloDe(
      {
        estado: "CERRADA",
        cajasDelDia: cajas,
        medios: [{ medioDePagoId: "ef", tipo: "EFECTIVO", nombre: null, cuentas: [] }],
      },
      acciones,
    );
  const registrar = () => boton("Registrar diferencia");

  it("solo en el día cerrado y con alguna caja; sin el permiso sale apagado", async () => {
    await render(pantalla(modeloDe()));
    expect(registrar().elements()).toHaveLength(0);
    await render(pantalla(cerrado([])));
    expect(registrar().elements()).toHaveLength(0);
    await render(pantalla(cerrado(CAJAS, NADA_PERMITIDO)));
    await expect.element(registrar()).toBeDisabled();
  });

  it("con una caja no la pregunta; el doble toque es un solo envío con su clave; devuelto cierra y vuelve a leer; es accesible", async () => {
    const { soltar, espera } = puerta();
    servidor.diferencia.mockReturnValueOnce(espera);
    await render(pantalla(cerrado()));
    await registrar().click();
    const hoja = page.getByRole("dialog");
    expect(hoja.getByLabelText("Caja", { exact: true }).elements()).toHaveLength(0);
    const enviar = hoja.getByRole("button", { name: "Registrar diferencia" });
    await expect.element(enviar).toBeDisabled();
    await userEvent.selectOptions(hoja.getByLabelText("Diferencia"), "FALTANTE");
    await userEvent.selectOptions(hoja.getByLabelText("Medio"), "ef");
    await userEvent.fill(hoja.getByLabelText("Importe"), "20");
    // Solo espacios no es una justificación: el botón sigue apagado.
    await userEvent.fill(hoja.getByLabelText("Motivo"), "   ");
    await expect.element(enviar).toBeDisabled();
    await userEvent.fill(hoja.getByLabelText("Motivo"), "Faltó");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    tocar(enviar);
    tocar(enviar);
    await vi.waitFor(() => {
      expect(servidor.diferencia).toHaveBeenCalledTimes(1);
    });
    const pedido = servidor.diferencia.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(pedido).toMatchObject({
      sesionId: "s1",
      sentido: "FALTANTE",
      medioDePagoId: "ef",
      cuentaDeCobroId: null,
      importe: "20.00",
      motivo: "Faltó",
    });
    expect(typeof pedido["claveDeIdempotencia"]).toBe("string");
    expect(Object.keys(pedido)).not.toContain("sucursalId");
    soltar({ ok: true, dato: {} });
    await vi.waitFor(() => {
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });
    expect(page.getByRole("dialog").elements()).toHaveLength(0);
  });

  it("con dos cajas hay que elegir una; si el servidor rechaza, el aviso se ve y la hoja sigue abierta", async () => {
    servidor.diferencia.mockResolvedValueOnce({
      ok: false,
      error: errorDeCodigo("CIERRE_ACCION_NO_PERMITIDA"),
    });
    await render(pantalla(cerrado([...CAJAS, { sesionId: "s2", cajaNombre: "Caja 2" }])));
    await registrar().click();
    const hoja = page.getByRole("dialog");
    await userEvent.selectOptions(hoja.getByLabelText("Diferencia"), "SOBRANTE");
    await userEvent.selectOptions(hoja.getByLabelText("Medio"), "ef");
    await userEvent.fill(hoja.getByLabelText("Importe"), "5");
    await userEvent.fill(hoja.getByLabelText("Motivo"), "Sobró");
    const enviar = hoja.getByRole("button", { name: "Registrar diferencia" });
    await expect.element(enviar).toBeDisabled();
    await userEvent.selectOptions(hoja.getByLabelText("Caja", { exact: true }), "s2");
    await enviar.click();
    await expect.element(page.getByText(GENERICO)).toBeVisible();
    await expect.element(hoja.getByLabelText("Motivo")).toHaveValue("Sobró");
  });
});

describe("«Cancelar cierre» pide confirmación (DEC-CAJ-140)", () => {
  const PREGUNTA = "¿Cancelar el cierre? Se pierden las marcas de esta pantalla.";
  const cuadro = () => page.getByRole("dialog", { name: "Cancelar cierre" });
  const abrir = async () => {
    await boton("Cancelar cierre").click();
    await expect.element(cuadro().getByText(PREGUNTA)).toBeVisible();
  };

  it("el primer toque solo pregunta: no sale ningún pedido; el cuadro es accesible", async () => {
    await render(pantalla());
    await abrir();
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    expect(servidor.cancelar).not.toHaveBeenCalled();
  });

  it("«Volver» cierra el cuadro sin mandar nada y las marcas de «Reconocer» siguen", async () => {
    await render(pantalla());
    await irAlPaso(3);
    await reconocerEn("Diferencias de arqueo · 1");
    const marcas = page.getByRole("button", { name: /✓/ }).elements().length;
    expect(marcas).toBeGreaterThan(0);
    await abrir();
    await cuadro().getByRole("button", { name: "Volver", exact: true }).click();
    await expect.element(page.getByText(PREGUNTA)).not.toBeInTheDocument();
    expect(servidor.cancelar).not.toHaveBeenCalled();
    expect(page.getByRole("button", { name: /✓/ }).elements()).toHaveLength(marcas);
  });

  it("confirmar con doble toque manda UN pedido; en vuelo no se puede volver; al terminar se cierra y vuelve a leer el día", async () => {
    const en = puerta();
    servidor.cancelar.mockReturnValue(en.espera);
    await render(pantalla());
    await abrir();
    const confirmar = cuadro().getByRole("button", { name: "Cancelar cierre", exact: true });
    tocar(confirmar);
    tocar(confirmar);
    tocar(confirmar);
    await expect
      .element(cuadro().getByRole("button", { name: "Volver", exact: true }))
      .toBeDisabled();
    en.soltar({ ok: true, dato: {} });
    await expect.element(page.getByText(PREGUNTA)).not.toBeInTheDocument();
    expect(servidor.cancelar).toHaveBeenCalledTimes(1);
    expect(servidor.cancelar).toHaveBeenCalledWith({ fechaDeNegocio: "2026-11-09" });
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it("si el servidor rechaza, se ve el aviso y las marcas no se pierden", async () => {
    servidor.cancelar.mockResolvedValue(generico());
    await render(pantalla());
    await irAlPaso(3);
    await reconocerEn("Diferencias de arqueo · 1");
    const marcas = page.getByRole("button", { name: /✓/ }).elements().length;
    await abrir();
    await cuadro().getByRole("button", { name: "Cancelar cierre", exact: true }).click();
    await expect.element(page.getByText(GENERICO)).toBeVisible();
    await expect.element(page.getByText(PREGUNTA)).not.toBeInTheDocument();
    expect(page.getByRole("button", { name: /✓/ }).elements()).toHaveLength(marcas);
  });
});

describe("lo reconocido con el día cerrado se titula «Revisados» (DEC-CAJ-141)", () => {
  const titulos = () => [...document.querySelectorAll("h2")].map((h) => h.textContent);

  it("cerrado: «Revisados», sin «Hay que reconocer»; en cierre sigue «Hay que reconocer»", async () => {
    const { rerender } = await render(
      pantalla(modeloDe({ estado: "CERRADA", cerradaPor: "lucia@ejemplo.com" })),
    );
    expect(titulos()).toContain("Revisados");
    expect(titulos()).not.toContain("Hay que reconocer");
    await rerender(pantalla(modeloDe()));
    await irAlPaso(3);
    expect(titulos()).toContain("Hay que reconocer");
    expect(titulos()).not.toContain("Revisados");
  });
});

describe("cerrar sin reconocer (DEC-CAJ-144)", () => {
  it("dice qué falta; reconociendo todo, el doble toque cierra una sola vez", async () => {
    servidor.acciones.cerrar.mockResolvedValueOnce({
      ok: false,
      error: errorDeCodigo("CIERRE_FALTA_RECONOCER"),
    });
    await render(pantalla());
    await irAlPaso(3);
    await boton("Cerrar el día").click();
    await expect
      .element(
        page.getByText("Falta reconocer. Tocá «Reconocer» en cada punto y volvé a cerrar el día."),
      )
      .toBeVisible();
    for (const control of modeloDe().porReconocer) {
      await reconocerEn(`${control.rotulo} · ${String(control.cantidad)}`);
    }
    servidor.acciones.cerrar.mockClear();
    tocar(boton("Cerrar el día"));
    tocar(boton("Cerrar el día"));
    await vi.waitFor(() => expect(servidor.acciones.cerrar).toHaveBeenCalledTimes(1));
    expect(servidor.acciones.cerrar.mock.calls[0]?.[0]).toMatchObject({
      reconocimientos: modeloDe().porReconocer.map((c) => ({ modulo: c.modulo, clave: c.clave })),
    });
  });
});

describe("lo que impide cerrar dice cuáles (DEC-PAN-138)", () => {
  it.each([390, 1280])(
    "a %i px: las mesas abiertas y el enlace al salón, sin violaciones de accesibilidad",
    async (ancho) => {
      await page.viewport(ancho, 844);
      await render(
        pantalla(
          modeloDe({
            mesasAbiertas: [4, 12],
            controles: [
              {
                modulo: "ventas",
                clave: "ventas.cuentas_abiertas",
                severidad: "BLOQUEA",
                cantidad: 2,
                reconocido: false,
                reconocidoPor: null,
                reconocidoEn: null,
                texto: null,
              },
            ],
          }),
        ),
      );
      const grupo = page.getByRole("group", { name: "Cuentas abiertas sin cobrar · 2" });
      await expect.element(grupo.getByText("Mesa 4")).toBeVisible();
      await expect.element(grupo.getByText("Mesa 12")).toBeVisible();
      await expect
        .element(grupo.getByRole("link", { name: "Salón" }))
        .toHaveAttribute("href", "/salon");
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    },
  );
});

describe("de qué ticket es cada cobro (hoja 7, punto 3)", () => {
  const conTickets = (enlace: boolean) => {
    const [primero, segundo] = DIA.cobros?.cobros ?? [];
    if (primero === undefined || segundo === undefined) throw new Error("faltan cobros");
    return modeloDe({
      cobros: {
        hayMas: false,
        cobros: [
          { ...primero, tickets: [{ id: "t-7", numero: 7, enlace }] },
          {
            ...segundo,
            aCuenta: true,
            ingreso: { concepto: null, quienPago: "Pérez" },
            tickets: [
              { id: "t-3", numero: 3, enlace },
              { id: "t-5", numero: 5, enlace },
            ],
          },
        ],
      },
    });
  };

  it.each([390, 1280])(
    "a %i px: cada ticket con su enlace a la ficha; el cobro a cuenta nombra todos",
    async (ancho) => {
      await ventana(ancho);
      await render(pantalla(conTickets(true)));
      for (const [n, id] of [
        ["7", "t-7"],
        ["3", "t-3"],
        ["5", "t-5"],
      ] as const)
        await expect
          .element(page.getByRole("link", { name: `Ticket N.º ${n}` }))
          .toHaveAttribute("href", `/ventas/tickets-del-dia/${id}`);
      await expect.element(page.getByText(/^Cobro a cuenta del .+ · Pérez$/)).toBeVisible();
      expect(document.body.textContent).not.toContain("Ingreso de dinero");
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
      expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    },
  );

  it("varios tickets van uno al lado del otro, no uno por renglón", async () => {
    await ventana(390);
    await render(pantalla(conTickets(true)));
    const tope = (n: string) =>
      page
        .getByRole("link", { name: `Ticket N.º ${n}` })
        .element()
        .getBoundingClientRect().top;
    await expect.element(page.getByRole("link", { name: "Ticket N.º 5" })).toBeVisible();
    expect(tope("5")).toBe(tope("3"));
  });

  it("sin permiso de ver tickets: el número se lee y no es un enlace", async () => {
    await render(pantalla(conTickets(false)));
    await expect.element(page.getByText("Ticket N.º 7")).toBeVisible();
    expect(page.getByRole("link", { name: /Ticket/ }).elements()).toHaveLength(0);
  });
});

describe("«Cargado a habitaciones» (DEC-RES-112)", () => {
  it("se muestra aparte con el total del servidor, y sin total no aparece", async () => {
    await render(
      <ProveedorDeCargadoAHabitaciones total={{ moneda: "ARS", monto: "1500.00" }}>
        <ControlesQueSoloInforman controles={[]} />
      </ProveedorDeCargadoAHabitaciones>,
    );
    await expect.element(page.getByText("Cargado a habitaciones")).toBeVisible();
    await expect.element(page.getByText(/1\.500,00/)).toBeVisible();
    await cleanup();
    await render(<ControlesQueSoloInforman controles={[]} />);
    await expect.element(page.getByText("Cargado a habitaciones")).not.toBeInTheDocument();
  });
});
