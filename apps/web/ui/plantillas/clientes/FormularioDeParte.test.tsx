import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { legibleYTocable } from "../../pruebas/ayudas-de-emision";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import {
  FormularioDeParte,
  type PropsDeFormularioDeParte,
  type ResultadoDelFormularioDeParte,
} from "./FormularioDeParte.cliente";
import { armarElFormularioDeParte } from "./modelo-de-formulario-de-parte";
import { leerLaPrecarga } from "./precarga-de-parte";

/**
 * El formulario de una persona o empresa en Chromium (maqueta `directorio.html`, «Nuevo» y la ficha): el doble toque (un solo envío), el error de un campo asociado por `aria-describedby`,
 * los posibles duplicados con «Guardar igual», sin permiso «Guardar» apagado, el cambio a «Empresa» (sin apellido y solo CUIT), lo que viaja y axe en 390 y 1280 px.
 */
const irA = vi.hoisted(() => vi.fn<(direccion: string) => void>());
vi.mock("../../navegacion/ir-a", () => ({ irA }));

const TODO = { crear: true, editar: true, desactivar: true, reactivar: true };
const resultado = (extra: Partial<ResultadoDelFormularioDeParte> = {}) =>
  Promise.resolve<ResultadoDelFormularioDeParte>({
    error: null,
    guardada: false,
    parteId: null,
    duplicados: [],
    ...extra,
  });
type Accion = PropsDeFormularioDeParte["accion"];
const ok: Accion = () => resultado();
const okDeEstado: AccionDeFormulario = () => Promise.resolve({ error: null });

afterEach(async () => {
  irA.mockClear();
  await page.viewport(390, 844);
});

const formulario = (accion: Accion = ok, permisos = TODO) => (
  <FormularioDeParte
    formulario={armarElFormularioDeParte(null, permisos)}
    accion={accion}
    accionDeEstado={null}
  />
);
const guardar = () => page.getByRole("button", { name: "Guardar", exact: true });
const nombre = () => page.getByLabelText("Nombre", { exact: true });

describe("FormularioDeParte", () => {
  it("axe, tamaños y sin desborde en 390 y 1280 px, como persona y como empresa", async () => {
    for (const [ancho, alto] of [
      [390, 900],
      [1280, 800],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(formulario());
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      legibleYTocable();
      await userEvent.selectOptions(page.getByLabelText("Persona / Empresa"), "JURIDICA");
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      await unmount();
    }
  });

  it("al guardar manda lo escrito con los nombres del servidor; la empresa, la clave y los roles inventados no viajan", async () => {
    const accion = vi.fn((_previo: ResultadoDelFormularioDeParte, datos: FormData) => {
      void datos;
      return resultado();
    });
    await render(formulario(accion));
    await userEvent.fill(nombre(), "Marta");
    await userEvent.fill(page.getByLabelText("Apellido (opcional)"), "Gómez");
    await userEvent.selectOptions(page.getByLabelText("Tipo de documento"), "DNI");
    await userEvent.fill(page.getByLabelText("Número (opcional)").first(), "28123456");
    await page.getByLabelText("Proveedor").click();
    await userEvent.fill(page.getByLabelText("Nota (opcional)"), "Paga al contado");
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = Object.fromEntries((accion.mock.calls[0]?.[1] as FormData).entries());
    expect(datos).toMatchObject({
      naturaleza: "HUMANA",
      nombre: "Marta",
      apellido: "Gómez",
      documentoTipo: "DNI",
      documentoNumero: "28.123.456",
      rolProveedor: "on",
      nota: "Paga al contado",
    });
    expect(datos).not.toHaveProperty("rolCliente");
    expect(datos).not.toHaveProperty("roles");
    expect(datos).not.toHaveProperty("idempotencia");
    expect(datos).not.toHaveProperty("empresaId");
    expect(datos).not.toHaveProperty("documentoPais");
  });

  it("DOBLE ENVÍO: el segundo toque no manda un segundo envío", async () => {
    let liberar: () => void = () => undefined;
    const accion = vi.fn(async (_previo: ResultadoDelFormularioDeParte, datos: FormData) => {
      void datos;
      await new Promise<void>((r) => {
        liberar = r;
      });
      return { error: null, guardada: false, parteId: null, duplicados: [] };
    });
    await render(formulario(accion));
    await userEvent.fill(nombre(), "Ana");
    tocar(guardar());
    await expect.element(guardar()).toHaveAttribute("aria-busy", "true");
    tocar(guardar());
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    liberar();
    await expect.element(guardar()).not.toHaveAttribute("aria-busy", "true");
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("el error de un campo sale en ese campo, asociado por `aria-describedby`", async () => {
    const error: ErrorPublico = {
      codigo: "CLIENTES_FALTA_EL_NOMBRE",
      clave: "clientes.error.falta_el_nombre",
      presentacion: "AVISO",
      campo: "nombre",
    };
    await render(formulario(() => resultado({ error })));
    tocar(guardar());
    await expect.element(page.getByText("Falta el nombre")).toBeVisible();
    const id = nombre().element().getAttribute("aria-describedby");
    expect(id).not.toBeNull();
    expect(document.getElementById(id ?? "")?.textContent).toContain("Falta el nombre");
    expect(nombre().element().getAttribute("aria-invalid")).toBe("true");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("un error sin campo (el genérico) sale debajo y una sola vez", async () => {
    const error: ErrorPublico = {
      codigo: "CLIENTES_ACCION_NO_PERMITIDA",
      clave: "clientes.error.sin_permiso",
      presentacion: "AVISO",
    };
    await render(formulario(() => resultado({ error })));
    tocar(guardar());
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(document.body.textContent?.split("Esta acción no está permitida").length).toBe(2);
  });

  it("con posibles duplicados se muestran, el botón pasa a «Guardar igual» y el reenvío lo dice", async () => {
    const accion = vi.fn(
      (
        _previo: ResultadoDelFormularioDeParte,
        datos: FormData,
      ): Promise<ResultadoDelFormularioDeParte> => {
        const igual = datos.get("guardarIgual") === "1";
        return resultado(
          igual
            ? {}
            : {
                duplicados: [
                  { parteId: "p1", nombre: "Ana Pérez" },
                  { parteId: "p2", nombre: "Ana Pérez SA" },
                ],
              },
        );
      },
    );
    await render(formulario(accion));
    await userEvent.fill(nombre(), "Ana");
    tocar(guardar());
    await expect.element(page.getByText("Posibles duplicados")).toBeVisible();
    await expect.element(page.getByText("Ana Pérez", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Ana Pérez SA")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    const igual = page.getByRole("button", { name: "Guardar igual" });
    await expect.element(igual).toBeVisible();
    tocar(igual);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(2));
    expect((accion.mock.calls[0]?.[1] as FormData).get("guardarIgual")).toBeNull();
    expect((accion.mock.calls[1]?.[1] as FormData).get("guardarIgual")).toBe("1");
  });

  it("sin permiso «Guardar» sale apagado", async () => {
    await render(formulario(ok, { ...TODO, crear: false }));
    await expect.element(guardar()).toBeDisabled();
  });

  it("cambiar a «Empresa» oculta «Apellido», cambia el rótulo y deja solo CUIT", async () => {
    await render(formulario());
    await expect.element(page.getByLabelText("Apellido (opcional)")).toBeVisible();
    await userEvent.selectOptions(page.getByLabelText("Tipo de documento"), "DNI");
    await userEvent.selectOptions(page.getByLabelText("Persona / Empresa"), "JURIDICA");
    expect(document.querySelector('[name="apellido"]')).toBeNull();
    await expect.element(page.getByLabelText("Razón social")).toBeVisible();
    const tipo = page.getByLabelText("Tipo de documento").element() as HTMLSelectElement;
    expect([...tipo.options].map((o) => o.value)).toEqual(["CUIT"]);
    expect(tipo.value).toBe("CUIT");
  });

  it("un país que falta o está mal marca el campo País y dice qué escribir (DEC-RES-168)", async () => {
    const aviso = "Escribí el país con sus dos letras en mayúsculas. Ejemplo: BR para Brasil.";
    const error: ErrorPublico = {
      codigo: "CLIENTES_PAIS_INVALIDO",
      clave: "clientes.error.pais_invalido",
      presentacion: "AVISO",
      campo: "documentoPais",
    };
    await render(formulario(() => resultado({ error })));
    await userEvent.selectOptions(page.getByLabelText("Tipo de documento"), "PASAPORTE");
    tocar(guardar());
    await expect.element(page.getByText(aviso)).toBeVisible();
    const pais = page.getByLabelText("País").element();
    expect(pais.getAttribute("aria-invalid")).toBe("true");
    const id = pais.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(id)?.textContent).toContain(aviso);
    // Una sola vez: no se repite abajo como error sin campo.
    expect(document.body.textContent?.split(aviso).length).toBe(2);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it.each([
    [390, 844],
    [360, 640],
  ])(
    "en %i×%i, el campo que rechazó el servidor queda en pantalla y con el foco, y el aviso se lee",
    async (ancho, alto) => {
      await page.viewport(ancho, alto);
      const error: ErrorPublico = {
        codigo: "CLIENTES_PAIS_INVALIDO",
        clave: "clientes.error.pais_invalido",
        presentacion: "AVISO",
        campo: "documentoPais",
      };
      try {
        await render(formulario(() => resultado({ error })));
        await userEvent.selectOptions(page.getByLabelText("Tipo de documento"), "PASAPORTE");
        tocar(guardar());
        const aviso = page.getByText(/^Escribí el país con sus dos letras/);
        await expect.element(aviso).toBeVisible();
        const pais = page.getByLabelText("País").element() as HTMLElement;
        await expect.element(page.getByLabelText("País")).toHaveFocus();
        for (const elemento of [pais, aviso.element()]) {
          const caja = elemento.getBoundingClientRect();
          expect(caja.top).toBeGreaterThanOrEqual(0);
          expect(caja.bottom).toBeLessThanOrEqual(alto);
        }
      } finally {
        await page.viewport(390, 844);
      }
    },
  );

  it("el país solo aparece con Pasaporte", async () => {
    await render(formulario());
    expect(document.querySelector('[name="documentoPais"]')).toBeNull();
    await userEvent.selectOptions(page.getByLabelText("Tipo de documento"), "PASAPORTE");
    await expect.element(page.getByLabelText("País")).toBeVisible();
    await userEvent.selectOptions(page.getByLabelText("Tipo de documento"), "DNI");
    expect(document.querySelector('[name="documentoPais"]')).toBeNull();
  });

  it("al editar, «Desactivar» ofrece el cambio de estado y sin permiso sale apagado", async () => {
    const ficha = {
      id: "p1",
      version: 3,
      naturaleza: "HUMANA" as const,
      nombre: "Marta",
      apellido: "Gómez",
      alias: null,
      documento: null,
      condicionIva: null,
      email: null,
      telefono: null,
      domicilio: null,
      nota: null,
      activa: true,
      anonimizada: false,
      roles: ["CUSTOMER"],
    };
    const conPermiso = await render(
      <FormularioDeParte
        formulario={armarElFormularioDeParte(ficha, TODO)}
        accion={ok}
        accionDeEstado={okDeEstado}
      />,
    );
    await expect.element(page.getByRole("button", { name: "Desactivar" })).toBeEnabled();
    await conPermiso.unmount();
    await render(
      <FormularioDeParte
        formulario={armarElFormularioDeParte(ficha, { ...TODO, desactivar: false })}
        accion={ok}
        accionDeEstado={okDeEstado}
      />,
    );
    await expect.element(page.getByRole("button", { name: "Desactivar" })).toBeDisabled();
  });
});

/** Al guardar el alta: vuelve a quien mandó a crear la parte (`volver`) con su id, o a la lista de siempre (DEC-RES-048). */
describe("FormularioDeParte: adónde vuelve al guardar", () => {
  const PARTE = "3f2b6c1e-8a4d-4e55-9b0a-1c2d3e4f5a6b";
  const guardadaCon = (rutaDeVuelta: string | null | undefined, parteId: string | null = PARTE) => (
    <FormularioDeParte
      formulario={armarElFormularioDeParte(null, TODO)}
      accion={() => resultado({ guardada: true, parteId })}
      accionDeEstado={null}
      {...(rutaDeVuelta === undefined ? {} : { rutaDeVuelta })}
    />
  );
  const guardarAlta = async () => {
    await userEvent.fill(nombre(), "Ana");
    tocar(guardar());
  };

  it("con una ruta de vuelta válida navega a ella con el id de la parte creada (con `&` si ya tenía consulta)", async () => {
    await render(guardadaCon("/reservas/vincular-cliente?reservaId=r1"));
    await guardarAlta();
    await vi.waitFor(() =>
      expect(irA.mock.calls).toEqual([
        [`/reservas/vincular-cliente?reservaId=r1&parteId=${PARTE}`],
      ]),
    );
  });

  it("una ruta de vuelta sin consulta recibe el id con `?`", async () => {
    await render(guardadaCon("/reservas/reserva"));
    await guardarAlta();
    await vi.waitFor(() =>
      expect(irA.mock.calls).toEqual([[`/reservas/reserva?parteId=${PARTE}`]]),
    );
  });

  it.each([
    ["sin ruta de vuelta", undefined],
    ["con una ruta de vuelta nula", null],
    ["con una ruta de vuelta de otro sitio", "//evil.com"],
    ["con un esquema", "https://evil.com"],
    ["con barras invertidas", "/\\evil.com"],
    ["con un recorrido hacia arriba", "/a/../../x"],
  ])("%s: vuelve a la lista de clientes", async (_caso, ruta) => {
    await render(guardadaCon(ruta));
    await guardarAlta();
    await vi.waitFor(() => expect(irA.mock.calls).toEqual([["/clientes"]]));
  });

  it("si la respuesta no trae el id de la parte, vuelve a la lista aunque haya ruta de vuelta", async () => {
    await render(guardadaCon("/reservas/vincular-cliente?reservaId=r1", null));
    await guardarAlta();
    await vi.waitFor(() => expect(irA.mock.calls).toEqual([["/clientes"]]));
  });

  it("sin guardar (error o duplicados) no navega a ningún lado", async () => {
    await render(
      <FormularioDeParte
        formulario={armarElFormularioDeParte(null, TODO)}
        accion={() => resultado({ duplicados: [{ parteId: PARTE, nombre: "Ana" }] })}
        accionDeEstado={null}
        rutaDeVuelta="/reservas/vincular-cliente?reservaId=r1"
      />,
    );
    await guardarAlta();
    await expect.element(page.getByRole("button", { name: "Guardar igual" })).toBeVisible();
    expect(irA).not.toHaveBeenCalled();
  });
});

describe("FormularioDeParte: precargado desde la dirección", () => {
  it("nace «Persona» con el titular entero en «Nombre» y el documento, el teléfono y el correo escritos; la persona confirma a mano y lo que manda es lo escrito", async () => {
    const accion = vi.fn((_previo: ResultadoDelFormularioDeParte, datos: FormData) => {
      void datos;
      return resultado();
    });
    await render(
      <FormularioDeParte
        formulario={armarElFormularioDeParte(
          null,
          TODO,
          "",
          {},
          leerLaPrecarga({
            nombre: "Pérez, Ana",
            documentoTipo: "DNI",
            documentoNumero: "30123456",
            telefono: "+54 9 299 412-3456",
            email: "ana.perez@correo.com",
          }),
        )}
        accion={accion}
        accionDeEstado={null}
      />,
    );
    await expect.element(nombre()).toHaveValue("Pérez, Ana");
    await expect.element(page.getByLabelText("Apellido (opcional)")).toHaveValue("");
    await expect.element(page.getByLabelText("Tipo de documento")).toHaveValue("DNI");
    await expect
      .element(page.getByLabelText("Teléfono (opcional)"))
      .toHaveValue("+54 9 299 412-3456");
    await expect
      .element(page.getByLabelText("Email (opcional)"))
      .toHaveValue("ana.perez@correo.com");
    // Nada se guarda solo: sin tocar «Guardar» no se mandó nada.
    expect(accion).not.toHaveBeenCalled();
    tocar(guardar());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = Object.fromEntries((accion.mock.calls[0]?.[1] as FormData).entries());
    expect(datos).toMatchObject({
      naturaleza: "HUMANA",
      nombre: "Pérez, Ana",
      documentoTipo: "DNI",
      documentoNumero: "30.123.456",
      telefono: "+54 9 299 412-3456",
      email: "ana.perez@correo.com",
    });
  });
});
