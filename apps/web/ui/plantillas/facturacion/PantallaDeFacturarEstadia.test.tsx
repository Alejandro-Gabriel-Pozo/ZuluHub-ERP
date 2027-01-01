import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { restaurarConexion, tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import {
  boton,
  PUNTO_1,
  servidorFalso,
  tildarLaCondicionSiHaceFalta,
} from "../../pruebas/ayudas-de-emision";
import type { EstadiaParaFacturar } from "./modelo-de-factura-de-estadia";
import {
  PantallaDeFacturarEstadia,
  type PropsDePantallaDeFacturarEstadia,
} from "./PantallaDeFacturarEstadia.cliente";
import { ESPERA_ANTES_DE_CONFIRMAR_MS } from "../../patrones/useEsperaTrasElAviso";
import { frenarElReloj, hasta, pasar } from "../../pruebas/reloj-falso";

/** Facturar una estadía en Chromium: todo marcado, se revisa lo que armó el servidor, el pedido no lleva importes y un triple toque es una emisión. */

const ESTADIA = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const CARGO = "1f2e3d4c-5b6a-4978-8a9b-0c1d2e3f4a5b";

const VISTA: EstadiaParaFacturar = {
  pendientes: {
    noches: [
      { noche: "2026-12-20", importe: "1000.00" },
      { noche: "2026-12-21", importe: "1000.00" },
    ],
    consumos: [{ cargoId: CARGO, importe: "500.00" }],
  },
  numerosDeTicket: { [CARGO]: 12 },
  renglones: [
    {
      descripcion: "Noche de alojamiento, 1 habitación tipo Doble, del 20/12 al 22/12/2026",
      cantidad: "2.0000",
      precioUnitario: "1000.000000",
      alicuota: "21",
      importe: "2000.00",
    },
  ],
  total: "2500.00",
};

afterEach(async () => {
  restaurarConexion();
  await page.viewport(390, 844);
});

const pantalla = (props: Partial<PropsDePantallaDeFacturarEstadia> = {}) => (
  <PantallaDeFacturarEstadia
    estadiaId={ESTADIA}
    cuenta="/reservas/cuenta"
    estadia={VISTA}
    discriminaIva
    puntosDeVenta={[PUNTO_1]}
    verVista={() => Promise.resolve({ ok: true, dato: VISTA })}
    emitir={servidorFalso().emitir}
    irA={() => undefined}
    esperaEntreVerificacionesMs={20}
    {...props}
  />
);

const casilla = (nombre: RegExp) => page.getByRole("checkbox", { name: nombre });

describe("facturar una estadía", () => {
  it("todo marcado; se revisa lo que armó el servidor y el pedido lleva la selección, sin ningún importe, y un triple toque es una emisión", async () => {
    const servidor = servidorFalso();
    const pedidas: unknown[] = [];
    await render(
      pantalla({
        emitir: servidor.emitir,
        verVista: (p) => {
          pedidas.push(p);
          return Promise.resolve({ ok: true, dato: VISTA });
        },
      }),
    );
    for (const n of [/20\/12\/2026/, /21\/12\/2026/, /Ticket N\.º 12/]) {
      await expect.element(casilla(n)).toBeChecked();
    }
    await userEvent.click(casilla(/21\/12\/2026/));
    await tildarLaCondicionSiHaceFalta();
    await userEvent.click(boton("Siguiente"));
    await expect.element(page.getByText("$ 2.500,00")).toBeVisible();
    expect(pedidas).toEqual([
      {
        estadiaId: ESTADIA,
        noches: ["2026-12-20"],
        consumos: [CARGO],
        // A quién va la factura: decide qué señas se descuentan.
        receptor: expect.objectContaining({ documento: { tipo: "SIN_IDENTIFICAR" } }) as unknown,
      },
    ]);
    const emitir = boton("Emitir factura");
    tocar(emitir);
    tocar(emitir);
    tocar(emitir);
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    const { clave, ...pedido } = servidor.pedidos[0] as Record<string, unknown>;
    expect(clave).toEqual(expect.any(String));
    expect(pedido).toEqual({
      estadiaId: ESTADIA,
      puntoDeVentaId: PUNTO_1.id,
      receptor: {
        nombre: null,
        documento: { tipo: "SIN_IDENTIFICAR" },
        condicionIva: "CONSUMIDOR_FINAL",
        domicilio: null,
      },
      condicionDeVenta: ["CONTADO"],
      noches: ["2026-12-20"],
      consumos: [CARGO],
    });
  });

  it("una seña de otra alícuota se avisa al revisar y no impide emitir", async () => {
    const servidor = servidorFalso();
    const conAviso: EstadiaParaFacturar = { ...VISTA, senaConOtraAlicuota: "500.00" };
    await render(
      pantalla({
        estadia: conAviso,
        emitir: servidor.emitir,
        verVista: () => Promise.resolve({ ok: true, dato: conAviso }),
      }),
    );
    await tildarLaCondicionSiHaceFalta();
    await userEvent.click(boton("Siguiente"));
    await expect
      .element(page.getByText(/Hay \$ 500,00 de seña facturados con otra alícuota/))
      .toBeVisible();
    await userEvent.click(boton("Emitir factura"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
  });

  it.each([
    [390, 16],
    [360, 16],
    [360, 28],
  ])(
    "el aviso de la alícuota entra a %i px con letra de %i, sin fallas de accesibilidad",
    async (ancho, letra) => {
      const conAviso: EstadiaParaFacturar = { ...VISTA, senaConOtraAlicuota: "500.00" };
      document.documentElement.style.fontSize = `${String(letra)}px`;
      await page.viewport(ancho, 3000);
      try {
        await render(
          pantalla({
            estadia: conAviso,
            verVista: () => Promise.resolve({ ok: true, dato: conAviso }),
          }),
        );
        await tildarLaCondicionSiHaceFalta();
        await userEvent.click(boton("Siguiente"));
        await expect.element(page.getByText(/con otra alícuota/)).toBeVisible();
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
        expect(await violacionesDeAccesibilidad()).toEqual([]);
      } finally {
        document.documentElement.style.fontSize = "";
      }
    },
  );

  it("propone el cliente; al sacarlo pregunta antes de emitir, «Volver» no emite y confirmar lo dice en el pedido", async () => {
    const servidor = servidorFalso();
    const conCliente: EstadiaParaFacturar = {
      ...VISTA,
      clientePropuesto: {
        nombre: "Ana Pérez",
        documento: { tipo: "DNI", numero: "30111222" },
        condicionIva: "CONSUMIDOR_FINAL",
      },
    };
    await render(
      pantalla({
        estadia: conCliente,
        emitir: servidor.emitir,
        verVista: () => Promise.resolve({ ok: true, dato: conCliente }),
      }),
    );
    await userEvent.selectOptions(
      page.getByRole("combobox", { name: /documento/i }),
      "SIN_IDENTIFICAR",
    );
    await tildarLaCondicionSiHaceFalta();
    await userEvent.click(boton("Siguiente"));
    await userEvent.click(boton("Emitir factura"));
    const pregunta = page.getByRole("dialog");
    await expect.element(pregunta).toBeVisible();
    await expect
      .element(pregunta.getByText("Ana Pérez. ¿La facturás", { exact: false }))
      .toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await userEvent.click(pregunta.getByRole("button", { name: "Volver" }));
    expect(servidor.pedidos).toHaveLength(0);
    await userEvent.click(boton("Emitir factura"));
    // Pasada la espera del doble toque, confirmar emite.
    await new Promise((r) => setTimeout(r, 600));
    await userEvent.click(pregunta.getByRole("button", { name: "Emitir factura" }));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    expect(servidor.pedidos[0]).toMatchObject({ sinElClientePropuesto: true });
  });

  const conPropuesto = (condicionIva: string | null): EstadiaParaFacturar => ({
    ...VISTA,
    clientePropuesto: {
      nombre: "Ana Pérez",
      documento: { tipo: condicionIva === null ? "CUIT" : "DNI", numero: "20111111112" },
      condicionIva,
    },
  });

  it("un doble toque en el celular no salta la pregunta: la hoja queda abierta y no se emite", async () => {
    await page.viewport(360, 740);
    const servidor = servidorFalso();
    const estadia = conPropuesto("CONSUMIDOR_FINAL");
    await render(
      pantalla({
        estadia,
        emitir: servidor.emitir,
        verVista: () => Promise.resolve({ ok: true, dato: estadia }),
      }),
    );
    await userEvent.selectOptions(
      page.getByRole("combobox", { name: /documento/i }),
      "SIN_IDENTIFICAR",
    );
    await tildarLaCondicionSiHaceFalta();
    await userEvent.click(boton("Siguiente"));
    const confirmar = () =>
      page.getByRole("dialog").getByRole("button", { name: "Emitir factura" });
    frenarElReloj();
    tocar(boton("Emitir factura"));
    await hasta(() => confirmar().query() !== null);
    await pasar(ESPERA_ANTES_DE_CONFIRMAR_MS - 1);
    tocar(confirmar());
    await hasta();
    expect(page.getByRole("dialog").query()).not.toBeNull();
    expect(servidor.pedidos).toHaveLength(0);
    await pasar(1);
    vi.useRealTimers();
    tocar(confirmar());
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
  });

  it("si el servidor no deja sacar a un exento, vuelve el cliente y marca el documento, no la condición", async () => {
    const estadia = conPropuesto("EXENTO");
    await render(
      pantalla({
        estadia,
        verVista: () => Promise.resolve({ ok: true, dato: estadia }),
        emitir: () =>
          Promise.resolve({
            ok: false,
            error: { ...errorDeCodigo("FISCAL_DATOS_INVALIDOS"), campo: "receptor.documento" },
          }),
      }),
    );
    await userEvent.selectOptions(
      page.getByRole("combobox", { name: /documento/i }),
      "SIN_IDENTIFICAR",
    );
    await tildarLaCondicionSiHaceFalta();
    await userEvent.click(boton("Siguiente"));
    await userEvent.click(boton("Emitir factura"));
    await new Promise((r) => setTimeout(r, 600));
    await userEvent.click(page.getByRole("dialog").getByRole("button", { name: "Emitir factura" }));
    await expect
      .element(page.getByRole("textbox", { name: "DNI" }))
      .toHaveAttribute("aria-invalid", "true");
    await expect
      .element(page.getByRole("combobox", { name: /condición/i }))
      .not.toHaveAttribute("aria-invalid", "true");
  });

  it("una seña facturada con otros datos se avisa al revisar, sin frenar la emisión", async () => {
    const conAviso: EstadiaParaFacturar = { ...VISTA, senaConOtrosDatos: "500.00" };
    await render(pantalla({ verVista: () => Promise.resolve({ ok: true, dato: conAviso }) }));
    await tildarLaCondicionSiHaceFalta();
    await userEvent.click(boton("Siguiente"));
    await expect
      .element(page.getByText(/\$ 500,00 de seña facturados con otros datos/))
      .toBeVisible();
    await expect.element(boton("Emitir factura")).toBeEnabled();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("con CUIT y sin condición cargada no pasa de paso: marca la condición", async () => {
    await render(pantalla({ estadia: conPropuesto(null) }));
    await tildarLaCondicionSiHaceFalta();
    await userEvent.click(boton("Siguiente"));
    await expect
      .element(page.getByRole("combobox", { name: /condición/i }))
      .toHaveAttribute("aria-invalid", "true");
  });

  it("sin nada elegido no pasa a Revisar; accesible en los dos anchos", async () => {
    for (const [ancho, alto] of [
      [390, 2000],
      [1280, 1400],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(pantalla());
      expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
      for (const n of [/20\/12\/2026/, /21\/12\/2026/, /Ticket N\.º 12/]) {
        await userEvent.click(casilla(n));
      }
      await tildarLaCondicionSiHaceFalta();
      await userEvent.click(boton("Siguiente"));
      await expect.element(casilla(/20\/12\/2026/)).toBeVisible();
      await unmount();
    }
  });

  const revisar = async () => {
    await tildarLaCondicionSiHaceFalta();
    await userEvent.click(boton("Siguiente"));
  };

  it("si la vista previa no tiene respuesta, lo dice y se puede volver a tocar «Siguiente»", async () => {
    let intentos = 0;
    await render(
      pantalla({
        verVista: () =>
          ++intentos === 1
            ? Promise.reject(new TypeError("Failed to fetch"))
            : Promise.resolve({ ok: true, dato: VISTA }),
      }),
    );
    await revisar();
    await expect.element(page.getByText(/No se pudo completar/)).toBeVisible();
    await userEvent.click(boton("Siguiente"));
    await expect.element(boton("Emitir factura")).toBeVisible();
  });

  const CAMBIARON = {
    codigo: "FISCAL_VERSION_DESACTUALIZADA",
    clave: "error.fiscal_version_desactualizada",
    presentacion: "AVISO",
  } as const;
  const SIN_LA_DEL_21: EstadiaParaFacturar = {
    ...VISTA,
    pendientes: { ...VISTA.pendientes, noches: VISTA.pendientes.noches.slice(0, 1) },
  };

  it("si otra persona ya facturó al emitir, vuelve a leer la cuenta, muestra lo que queda y avisa", async () => {
    const pedidas: unknown[] = [];
    await render(
      pantalla({
        emitir: () => Promise.resolve({ ok: false, error: CAMBIARON }),
        verVista: (p) => {
          pedidas.push(p);
          return Promise.resolve({ ok: true, dato: pedidas.length === 1 ? VISTA : SIN_LA_DEL_21 });
        },
      }),
    );
    await revisar();
    await userEvent.click(boton("Emitir factura"));
    await expect.element(page.getByText(/Otra persona ya facturó o está facturando/)).toBeVisible();
    await expect.element(casilla(/20\/12\/2026/)).toBeChecked();
    expect(casilla(/21\/12\/2026/).elements()).toEqual([]);
    expect(pedidas.at(-1)).toEqual({ estadiaId: ESTADIA });
  });

  it("si al releer no queda nada por facturar, lo avisa y ya no ofrece seguir", async () => {
    let veces = 0;
    await render(
      pantalla({
        verVista: () =>
          Promise.resolve(
            ++veces === 1
              ? { ok: false, error: CAMBIARON }
              : { ok: true, dato: { ...VISTA, pendientes: { noches: [], consumos: [] } } },
          ),
      }),
    );
    await revisar();
    await expect.element(page.getByText(/Otra persona ya facturó o está facturando/)).toBeVisible();
    expect(boton("Siguiente").elements()).toEqual([]);
  });

  const GRANDE = "9259258.89";
  const CON_MILLONES: EstadiaParaFacturar = {
    ...VISTA,
    pendientes: {
      noches: VISTA.pendientes.noches.map((n) => ({ ...n, importe: GRANDE })),
      consumos: [{ cargoId: CARGO, importe: GRANDE }],
    },
    renglones: VISTA.renglones.map((r) => ({ ...r, precioUnitario: GRANDE, importe: GRANDE })),
    total: GRANDE,
  };
  /** Cada importe en un solo renglón y nada fuera de la pantalla. */
  const sinDesbordeNiImportesPartidos = () => {
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    const importes = [...document.body.querySelectorAll<HTMLElement>("dd, label span")].filter(
      (el) => (el.textContent ?? "").startsWith("$"),
    );
    expect(importes.length).toBeGreaterThan(1);
    for (const el of importes) {
      const rango = document.createRange();
      rango.selectNodeContents(el);
      expect(new Set([...rango.getClientRects()].map((r) => Math.round(r.top))).size).toBe(1);
      expect(el.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    }
  };

  it.each([
    ["system-ui", 16],
    ["system-ui", 28],
    ['"DejaVu Sans"', 24],
    ['"DejaVu Sans"', 28],
  ])("a 360 px con fuente %s de %i px: los importes enteros y adentro", async (fuente, letra) => {
    document.documentElement.style.setProperty("--tipo-familia-cuerpo", fuente);
    document.documentElement.style.fontSize = `${String(letra)}px`;
    await page.viewport(360, 2400);
    try {
      await render(
        pantalla({
          estadia: CON_MILLONES,
          verVista: () => Promise.resolve({ ok: true, dato: CON_MILLONES }),
        }),
      );
      sinDesbordeNiImportesPartidos();
      await revisar();
      await expect.element(boton("Emitir factura")).toBeVisible();
      sinDesbordeNiImportesPartidos();
    } finally {
      document.documentElement.style.fontSize = "";
      document.documentElement.style.removeProperty("--tipo-familia-cuerpo");
    }
  });
});

describe("facturar una estadía a cuenta corriente", () => {
  const directorio = {
    buscar: () =>
      Promise.resolve({
        ok: true as const,
        dato: [{ id: "cliente-1", nombre: "Agencia", documento: null }],
      }),
    cuentas: null,
  };

  async function hastaRevisar(estadia: EstadiaParaFacturar) {
    const servidor = servidorFalso();
    await render(
      pantalla({
        estadia,
        emitir: servidor.emitir,
        verVista: () => Promise.resolve({ ok: true, dato: estadia }),
        directorio,
      }),
    );
    await userEvent.click(page.getByRole("checkbox", { name: /^cuenta corriente$/i }));
    await userEvent.fill(page.getByRole("textbox", { name: "Cliente" }), "agencia");
    await userEvent.selectOptions(
      page.getByRole("combobox", { name: /^cuenta corriente$/i }),
      "cliente-1",
    );
    await userEvent.click(boton("Siguiente"));
    return servidor;
  }
  const importe = () => page.getByRole("textbox", { name: "Importe a cuenta corriente" });

  it("con cobros no se pregunta el importe: viaja solo a quién va", async () => {
    const servidor = await hastaRevisar({ ...VISTA, hayCobros: true });
    await expect.element(boton("Emitir factura")).toBeEnabled();
    expect(importe().query()).toBeNull();
    await userEvent.dblClick(boton("Emitir factura"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    expect(servidor.pedidos[0]).toMatchObject({ receptorParteId: "cliente-1" });
    expect(servidor.pedidos[0]).not.toHaveProperty("importeACuenta");
  });

  it("sin cobros se pregunta cuánto queda a cuenta, y viaja si es menos que el total", async () => {
    const servidor = await hastaRevisar({ ...VISTA, hayCobros: false });
    await userEvent.fill(importe(), "400");
    tocar(boton("Emitir factura"));
    await vi.waitFor(() => expect(servidor.pedidos).toHaveLength(1));
    expect(servidor.pedidos[0]).toMatchObject({
      receptorParteId: "cliente-1",
      importeACuenta: "400.00",
    });
  });
});

describe("facturar una estadía sin fecha de corte (DEC-CCL-047)", () => {
  it("avisa en «Revisar», donde se toca «Emitir factura», y deja seguir", async () => {
    await render(pantalla({ directorio: null }));
    await userEvent.click(page.getByRole("checkbox", { name: /^cuenta corriente$/i }));
    await userEvent.click(boton("Siguiente"));
    await expect.element(boton("Emitir factura")).toBeEnabled();
    await expect
      .element(page.getByText("Esta factura no suma deuda en la cuenta del cliente."))
      .toBeVisible();
  });
});
