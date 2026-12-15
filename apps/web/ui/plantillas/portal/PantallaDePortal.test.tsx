import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { legibleYTocable } from "../../pruebas/ayudas-de-emision";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { PantallaDePortal } from "./PantallaDePortal";
import { armarElPortal, type PortalDeLaPantalla } from "./modelo-de-portal";

/**
 * «Portal» en Chromium (maqueta `portal-de-la-empresa.html`): la variante, línea y título, los tres colores, el logo («Quitar» y «Volver a mostrar» en un solo interruptor) y, con la B, la imagen; lo que viaja
 * al tocar «Guardar» (colores y logo ya resueltos), el doble toque (un solo envío), el error debajo, sin permiso, axe, tamaños y sin desborde en 390 y 1280 px.
 */
/** Una imagen de 4:3 que carga de verdad (la ruta real de la aplicación no existe en la prueba): sin ella la vista previa vuelve a su proporción de 16/9 apenas falla y las cajas dejan de ser botones. */
const IMAGEN_PROPIA =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3C/svg%3E";
const imagenCargada = () =>
  vi.waitFor(() => {
    const imagen = document.querySelector("img");
    expect(imagen !== null && imagen.complete && imagen.naturalWidth > 0).toBe(true);
  });
const PORTAL: PortalDeLaPantalla = {
  id: "p-1",
  version: 3,
  variante: "B",
  lineaSuperior: "Nuestros locales",
  titulo: "Elegí dónde ir",
  colorEncabezado: "#1f4e79",
  colorPagina: null,
  colorDetras: null,
  logoVisible: true,
  imagen: "https://res.cloudinary.com/demo/image/upload/v1700000000/portal/fondo.jpg",
  rutaDeLaImagen: IMAGEN_PROPIA,
  logo: null,
  direccion: "https://marca.test/portal/CODIGO",
  qrSvg: "<svg></svg>",
  sucursales: [],
  tarjetas: [],
  zonas: [],
};
const S1 = "11111111-1111-4111-8111-111111111111";
const S2 = "22222222-2222-4222-8222-222222222222";
const S3 = "33333333-3333-4333-8333-333333333333";
const CON_SUCURSALES: PortalDeLaPantalla = {
  ...PORTAL,
  variante: "A",
  sucursales: [
    { id: S1, nombre: "Centro", cartaEnLinea: true },
    { id: S2, nombre: "Costa", cartaEnLinea: true },
    { id: S3, nombre: "Sin carta", cartaEnLinea: false },
  ],
  tarjetas: [
    {
      sucursalId: S1,
      orden: 0,
      visible: true,
      nombre: "El Centro",
      telefono: "299111",
      foto: null,
    },
    { sucursalId: S2, orden: 1, visible: true, nombre: null, telefono: null, foto: null },
  ],
  zonas: [],
};
/** Una lista que el formulario manda como texto JSON. */
const lista = (datos: FormData | undefined, nombre: string): string => {
  const valor = datos?.get(nombre);
  return typeof valor === "string" ? valor : "[]";
};
const ok: AccionDeFormulario = () => Promise.resolve({ error: null });
const pantalla = (
  portal: PortalDeLaPantalla | null = PORTAL,
  oferta = { guardar: true },
  guardar: AccionDeFormulario = ok,
) => <PantallaDePortal portal={armarElPortal(portal, oferta)} accionDeGuardar={guardar} />;

afterEach(async () => {
  await page.viewport(390, 844);
});

describe("PantallaDePortal", () => {
  it("axe, tamaños y sin desborde en 390 y 1280 px", async () => {
    for (const [ancho, alto] of [
      [390, 1100],
      [1280, 900],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(pantalla());
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      legibleYTocable();
      await unmount();
    }
  });

  it("muestra la variante, la línea y el título, los tres colores, el logo y la imagen de la B", async () => {
    await render(pantalla());
    await expect
      .element(page.getByLabelText("Nombre de la empresa"))
      .toHaveValue("Nuestros locales");
    await expect
      .element(page.getByLabelText("Texto debajo del nombre"))
      .toHaveValue("Elegí dónde ir");
    await expect.element(page.getByLabelText("Encabezado")).toBeVisible();
    await expect.element(page.getByLabelText("Página")).toBeVisible();
    await expect.element(page.getByLabelText("Detrás de la imagen")).toBeVisible();
    await expect
      .element(page.getByLabelText("Dirección de la imagen"))
      .toHaveValue(PORTAL.imagen ?? "");
    await expect.element(page.getByRole("button", { name: "Quitar" }).first()).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Guardar" })).toBeEnabled();
  });

  it("con la A no se pide la imagen; al elegir la B aparece", async () => {
    await render(pantalla({ ...PORTAL, variante: "A", imagen: null }));
    expect(document.body.textContent).not.toContain("Dirección de la imagen");
    await userEvent.click(page.getByLabelText("B · Imagen con tarjetas"));
    await expect.element(page.getByLabelText("Dirección de la imagen")).toBeVisible();
  });

  it("«Quitar» saca el logo y el mismo botón pasa a «Volver a mostrar»", async () => {
    await render(pantalla({ ...PORTAL, variante: "A", imagen: null }));
    const boton = page.getByRole("button", { name: "Quitar" });
    await userEvent.click(boton);
    await expect.element(page.getByRole("button", { name: "Volver a mostrar" })).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Volver a mostrar" }));
    await expect.element(page.getByRole("button", { name: "Quitar" })).toBeVisible();
  });

  it("«Otro color» pide el color y avisa si está mal escrito; «Guardar» se apaga hasta que se corrige", async () => {
    await render(pantalla({ ...PORTAL, variante: "A", imagen: null }));
    await userEvent.selectOptions(page.getByLabelText("Página"), "otro");
    const otro = page.getByLabelText("Otro color");
    await userEvent.fill(otro, "rojo");
    await expect.element(page.getByText("Escribí el color como #0e7490")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Guardar" })).toBeDisabled();
    await userEvent.fill(otro, "#0e7490");
    await expect.element(page.getByRole("button", { name: "Guardar" })).toBeEnabled();
  });

  it("una dirección de imagen que no sirve se avisa y no deja guardar", async () => {
    await render(pantalla());
    await userEvent.fill(
      page.getByLabelText("Dirección de la imagen"),
      "https://ejemplo.com/x.jpg",
    );
    await expect.element(page.getByText("La dirección no sirve")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Guardar" })).toBeDisabled();
  });

  it("«Guardar» manda lo elegido ya resuelto (colores y logo); el segundo toque no manda un segundo envío", async () => {
    let liberar: () => void = () => undefined;
    const envios: FormData[] = [];
    const envio = vi.fn(async (_previo: unknown, datos: FormData) => {
      envios.push(datos);
      await new Promise<void>((r) => {
        liberar = r;
      });
      return { error: null };
    });
    await render(pantalla(PORTAL, { guardar: true }, envio));
    await userEvent.click(
      page.getByRole("group", { name: "Logo" }).getByRole("button", { name: "Quitar" }),
    );
    const boton = page.getByRole("button", { name: "Guardar" });
    tocar(boton);
    await expect.element(boton).toHaveAttribute("aria-busy", "true");
    tocar(boton);
    tocar(boton);
    await vi.waitFor(() => expect(envio).toHaveBeenCalledTimes(1));
    liberar();
    await expect.element(boton).not.toHaveAttribute("aria-busy", "true");
    expect(envio).toHaveBeenCalledTimes(1);
    const datos = envios[0];
    expect(datos?.get("colorEncabezado")).toBe("#1f4e79");
    expect(datos?.get("colorPagina")).toBe("");
    expect(datos?.get("logoVisible")).toBe("false");
    expect(datos?.get("variante")).toBe("B");
    expect(datos?.get("imagen")).toBe(PORTAL.imagen);
  });

  it("el error de la acción sale debajo del botón", async () => {
    const rechazo: AccionDeFormulario = () =>
      Promise.resolve({
        error: {
          codigo: "CATALOGO_ACCION_NO_PERMITIDA",
          clave: "catalogo.error.accion_no_permitida",
          presentacion: "AVISO",
        },
      });
    await render(pantalla(PORTAL, { guardar: true }, rechazo));
    await userEvent.click(page.getByRole("button", { name: "Guardar" }));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
  });

  it("sin permiso todo sale apagado, «Guardar» incluido", async () => {
    await render(pantalla(PORTAL, { guardar: false }));
    await expect.element(page.getByRole("button", { name: "Guardar" })).toBeDisabled();
    await expect.element(page.getByLabelText("Texto debajo del nombre")).toBeDisabled();
    await expect.element(page.getByRole("button", { name: "Quitar" }).first()).toBeDisabled();
  });

  describe("la dirección y el QR", () => {
    it("con portal: la dirección, «Copiar» y «Descargar QR» como un botón que baja el PNG del portal; sin portal, nada de eso", async () => {
      const { unmount } = await render(pantalla());
      await expect.element(page.getByText("https://marca.test/portal/CODIGO")).toBeVisible();
      await expect.element(page.getByRole("button", { name: "Copiar" })).toBeVisible();
      await expect.element(page.getByRole("link", { name: "Descargar QR" })).toBeVisible();
      await unmount();
      await render(pantalla(null));
      expect(document.body.textContent).not.toContain("Descargar QR");
    });
  });

  describe("el logo de la empresa", () => {
    const LOGO =
      "https://res.cloudinary.com/bk64dbfb/image/upload/v1786632558/copy_of_descarga_oem0dn.png";

    it("muestra la dirección guardada, avisa si no sirve y apaga «Guardar» hasta corregirla", async () => {
      await render(pantalla({ ...PORTAL, variante: "A", imagen: null, logo: LOGO }));
      const campo = page.getByLabelText("Dirección del logo");
      await expect.element(campo).toHaveValue(LOGO);
      await userEvent.fill(campo, "https://ejemplo.com/logo.png");
      await expect.element(page.getByText("La dirección no sirve")).toBeVisible();
      await expect.element(page.getByRole("button", { name: "Guardar" })).toBeDisabled();
      await userEvent.fill(campo, "");
      await expect.element(page.getByRole("button", { name: "Guardar" })).toBeEnabled();
    });

    it("«Guardar» manda la dirección del logo tal como quedó (vacía la quita)", async () => {
      const envios: FormData[] = [];
      const guardar: AccionDeFormulario = (_p, datos) => {
        envios.push(datos);
        return Promise.resolve({ error: null });
      };
      await render(
        pantalla({ ...PORTAL, variante: "A", imagen: null }, { guardar: true }, guardar),
      );
      await userEvent.fill(page.getByLabelText("Dirección del logo"), LOGO);
      await userEvent.click(page.getByRole("button", { name: "Guardar" }));
      await vi.waitFor(() => expect(envios).toHaveLength(1));
      expect(envios[0]?.get("logo")).toBe(LOGO);
    });
  });

  describe("las sucursales", () => {
    it("axe, tamaños y sin desborde con la A y con la B, y las filas sin carta en línea solo dicen «Fuera de línea»", async () => {
      for (const variante of ["A", "B"]) {
        for (const [ancho, alto] of [
          [390, 1400],
          [1280, 1000],
        ] as const) {
          await page.viewport(ancho, alto);
          const { unmount } = await render(pantalla({ ...CON_SUCURSALES, variante }));
          if (variante === "B") await imagenCargada();
          expect(await violacionesDeAccesibilidad()).toEqual([]);
          legibleYTocable();
          await unmount();
        }
      }
      await render(pantalla(CON_SUCURSALES));
      await expect.element(page.getByText("Fuera de línea")).toBeVisible();
    });

    it("con la A: la tarjeta de cada sucursal con lo guardado, y la vista previa lista las visibles", async () => {
      await render(pantalla(CON_SUCURSALES));
      await expect.element(page.getByLabelText("Nombre").first()).toHaveValue("El Centro");
      await expect.element(page.getByLabelText("Teléfono").first()).toHaveValue("299111");
      const vista = page.getByRole("region", { name: "Vista previa" });
      await expect.element(vista).toBeVisible();
      await expect.element(vista.getByText("El Centro")).toBeVisible();
      await expect.element(vista.getByText("Costa")).toBeVisible();
    });

    it("«Ocultar» oculta la tarjeta (dice «Oculto», sale de la vista previa) y «Volver a mostrar» la devuelve", async () => {
      await render(pantalla(CON_SUCURSALES));
      const vista = page.getByRole("region", { name: "Vista previa" });
      await userEvent.click(page.getByRole("button", { name: "Ocultar" }).first());
      await expect.element(page.getByText("Oculto")).toBeVisible();
      expect(vista.element().textContent).not.toContain("El Centro");
      await userEvent.click(page.getByRole("button", { name: "Volver a mostrar" }).first());
      await expect.element(vista.getByText("El Centro")).toBeVisible();
    });

    it("«Subir» y «Bajar» cambian el orden de las tarjetas, y el primero no sube ni el último baja", async () => {
      const envios: FormData[] = [];
      const guardar: AccionDeFormulario = (_p, datos) => {
        envios.push(datos);
        return Promise.resolve({ error: null });
      };
      await render(pantalla(CON_SUCURSALES, { guardar: true }, guardar));
      await expect.element(page.getByRole("button", { name: "Subir Centro" })).toBeDisabled();
      await expect.element(page.getByRole("button", { name: "Bajar Costa" })).toBeDisabled();
      await userEvent.click(page.getByRole("button", { name: "Subir Costa" }));
      await userEvent.click(page.getByRole("button", { name: "Guardar" }));
      await vi.waitFor(() => expect(envios).toHaveLength(1));
      const tarjetas = JSON.parse(lista(envios[0], "tarjetas")) as {
        sucursalId: string;
        orden: number;
      }[];
      expect(tarjetas.map((t) => t.sucursalId)).toEqual([S2, S1]);
      expect(tarjetas[0]?.orden).toBeLessThan(tarjetas[1]?.orden ?? 0);
    });

    /** Lo que se guardó de una zona en `S1` y `S2` con las mismas coordenadas (el caso del hotel). */
    const zonaGuardada = (id: string, sucursalId: string) => ({
      id,
      sucursalId,
      x: "0",
      y: "0",
      ancho: "100",
      alto: "40",
      visible: true,
    });
    const zonasEnviadas = (datos: FormData | undefined) =>
      JSON.parse(lista(datos, "zonas")) as Record<string, unknown>[];
    const guardarYJuntar = () => {
      const envios: FormData[] = [];
      const guardar: AccionDeFormulario = (_p, datos) => {
        envios.push(datos);
        return Promise.resolve({ error: null });
      };
      return { envios, guardar };
    };

    it("con la B: cada sucursal es una fila corta (sin campos de porcentaje) y la zona nueva nace con su caja por defecto en la vista previa", async () => {
      const { envios, guardar } = guardarYJuntar();
      await render(pantalla({ ...CON_SUCURSALES, variante: "B" }, { guardar: true }, guardar));
      await imagenCargada();
      for (const antes of ["Izquierda", "Arriba", "Ancho", "Alto"])
        expect(document.body.textContent).not.toContain(antes);
      await expect.element(page.getByRole("button", { name: "Ocultar" }).first()).toBeVisible();
      const vista = page.getByRole("region", { name: "Vista previa" });
      await expect.element(vista.getByText("Centro")).toBeVisible();
      await expect.element(vista.getByText("Costa")).toBeVisible();
      const cajas = [...document.querySelectorAll("[data-pisada]")];
      expect(cajas.map((c) => c.getAttribute("data-pisada"))).toEqual(["no", "no"]);
      await userEvent.click(page.getByRole("button", { name: "Guardar" }));
      await vi.waitFor(() => expect(envios).toHaveLength(1));
      const zonas = zonasEnviadas(envios[0]);
      expect(zonas).toHaveLength(2);
      expect(zonas[0]).toMatchObject({ sucursalId: S1, x: "3", y: "3", ancho: "30", alto: "22" });
      expect(zonas[1]).toMatchObject({ sucursalId: S2, x: "34", y: "3", ancho: "30", alto: "22" });
      for (const z of zonas) expect(String(z["id"])).toMatch(/^[0-9a-f-]{36}$/);
    });

    it("con la B, lo ya guardado manda sobre la caja por defecto: la sucursal nueva se acomoda sin pisarlo", async () => {
      const { envios, guardar } = guardarYJuntar();
      const portal: PortalDeLaPantalla = {
        ...CON_SUCURSALES,
        variante: "B",
        zonas: [
          {
            id: "z-1",
            sucursalId: S1,
            x: "3.00",
            y: "3.00",
            ancho: "30.00",
            alto: "22.00",
            visible: true,
          },
        ],
      };
      await render(pantalla(portal, { guardar: true }, guardar));
      await userEvent.click(page.getByRole("button", { name: "Guardar" }));
      await vi.waitFor(() => expect(envios).toHaveLength(1));
      const zonas = zonasEnviadas(envios[0]);
      expect(zonas.find((z) => z["sucursalId"] === S1)).toMatchObject({ id: "z-1", x: "3.00" });
      expect(zonas.find((z) => z["sucursalId"] === S2)).toMatchObject({ x: "34", y: "3" });
    });

    it("con la A no se crea ninguna zona al guardar; al pasar a la B y guardar, sí", async () => {
      const { envios, guardar } = guardarYJuntar();
      await render(pantalla(CON_SUCURSALES, { guardar: true }, guardar));
      await userEvent.click(page.getByRole("button", { name: "Guardar" }));
      await vi.waitFor(() => expect(envios).toHaveLength(1));
      expect(zonasEnviadas(envios[0])).toEqual([]);
      await userEvent.click(page.getByLabelText("B · Imagen con tarjetas"));
      await userEvent.click(page.getByRole("button", { name: "Guardar" }));
      await vi.waitFor(() => expect(envios).toHaveLength(2));
      expect(zonasEnviadas(envios[1])).toHaveLength(2);
    });

    it("«Guardar» dos veces seguidas con la B es un solo envío, y reenviar manda las mismas claves de zona", async () => {
      const envios: FormData[] = [];
      let liberar: () => void = () => undefined;
      const guardar: AccionDeFormulario = (_p, datos) => {
        envios.push(datos);
        return new Promise((resolver) => {
          liberar = () => {
            resolver({ error: null });
          };
        });
      };
      await render(pantalla({ ...CON_SUCURSALES, variante: "B" }, { guardar: true }, guardar));
      const boton = page.getByRole("button", { name: "Guardar" });
      tocar(boton);
      await expect.element(boton).toHaveAttribute("aria-busy", "true");
      tocar(boton);
      tocar(boton);
      await vi.waitFor(() => expect(envios).toHaveLength(1));
      liberar();
      await expect.element(boton).not.toHaveAttribute("aria-busy", "true");
      expect(envios).toHaveLength(1);
      // Un reintento (corte de red) lleva las mismas claves: el servidor lo trata como el mismo guardado.
      await userEvent.click(boton);
      await vi.waitFor(() => expect(envios).toHaveLength(2));
      liberar();
      expect(zonasEnviadas(envios[1]).map((z) => z["id"])).toEqual(
        zonasEnviadas(envios[0]).map((z) => z["id"]),
      );
    });

    it("con la B, «Ocultar» saca la caja de la vista previa (la sucursal vuelve como tarjeta debajo), dice «Oculto» y viaja sin visibilidad", async () => {
      const { envios, guardar } = guardarYJuntar();
      await render(pantalla({ ...CON_SUCURSALES, variante: "B" }, { guardar: true }, guardar));
      await imagenCargada();
      const vista = page.getByRole("region", { name: "Vista previa" });
      await userEvent.click(page.getByRole("button", { name: "Ocultar" }).first());
      await expect.element(page.getByText("Oculto")).toBeVisible();
      expect(document.querySelectorAll("[data-pisada]")).toHaveLength(1);
      await expect.element(vista.getByRole("listitem")).toHaveTextContent("El Centro299111");
      await userEvent.click(page.getByRole("button", { name: "Guardar" }));
      await vi.waitFor(() => expect(envios).toHaveLength(1));
      const zonas = zonasEnviadas(envios[0]);
      expect(zonas.find((z) => z["sucursalId"] === S1)).toMatchObject({ visible: false });
      expect(zonas.find((z) => z["sucursalId"] === S2)).toMatchObject({ visible: true });
      // Las cajas que nadie tocó no saltaron de lugar al ocultar la primera.
      expect(zonas.find((z) => z["sucursalId"] === S2)).toMatchObject({ x: "34", y: "3" });
    });

    it("con la B sin imagen: el lienzo tiene proporción 16/9, las cajas se ven pero no se agarran, y dos zonas guardadas con las mismas coordenadas se marcan como pisadas sin impedir guardar", async () => {
      const { envios, guardar } = guardarYJuntar();
      await render(
        pantalla(
          {
            ...CON_SUCURSALES,
            variante: "B",
            imagen: null,
            rutaDeLaImagen: null,
            zonas: [zonaGuardada("z-1", S1), zonaGuardada("z-2", S2)],
          },
          { guardar: true },
          guardar,
        ),
      );
      const vista = page.getByRole("region", { name: "Vista previa" });
      await expect.element(vista.getByText("Costa")).toBeVisible();
      const zonas = document.querySelectorAll("[data-pisada]");
      expect([...zonas].map((z) => z.getAttribute("data-pisada"))).toEqual(["si", "si"]);
      expect([...zonas].map((z) => z.tagName)).toEqual(["DIV", "DIV"]);
      const lienzo = zonas[0]?.parentElement;
      const caja = lienzo?.getBoundingClientRect();
      expect(lienzo !== null && getComputedStyle(lienzo as Element).aspectRatio).toBe("16 / 9");
      expect(Math.abs((caja?.width ?? 0) / (caja?.height ?? 1) - 16 / 9)).toBeLessThan(0.02);
      expect(vista.getByRole("listitem").elements()).toHaveLength(0);
      await userEvent.click(page.getByRole("button", { name: "Guardar" }));
      await vi.waitFor(() => expect(envios).toHaveLength(1));
      expect(zonasEnviadas(envios[0])).toHaveLength(2);
    });

    it("con la imagen guardada a la vista las cajas se agarran: arrastrar una la escribe y, con ella, las demás cajas por defecto", async () => {
      const { envios, guardar } = guardarYJuntar();
      await render(pantalla({ ...CON_SUCURSALES, variante: "B" }, { guardar: true }, guardar));
      await imagenCargada();
      const caja = page.getByRole("button", { name: "Centro" });
      caja.element().focus();
      await userEvent.keyboard("{ArrowRight}");
      await userEvent.click(page.getByRole("button", { name: "Guardar" }));
      await vi.waitFor(() => expect(envios).toHaveLength(1));
      const zonas = zonasEnviadas(envios[0]);
      expect(zonas.find((z) => z["sucursalId"] === S1)).toMatchObject({ x: "4", y: "3" });
      expect(zonas.find((z) => z["sucursalId"] === S2)).toMatchObject({ x: "34", y: "3" });
    });

    it("sin permiso las sucursales también salen apagadas", async () => {
      await render(pantalla(CON_SUCURSALES, { guardar: false }));
      await expect.element(page.getByLabelText("Nombre").first()).toBeDisabled();
      await expect.element(page.getByRole("button", { name: "Ocultar" }).first()).toBeDisabled();
    });
  });
});
