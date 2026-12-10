import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../../pruebas/ayudas";
import { armarLasDiferencias, type PeriodoDeLaComposicion } from "./modelo-de-diferencias";
import { PantallaDeDiferencias } from "./PantallaDeDiferencias";

const textos = {
  depositos: "Depósitos",
  desde: "Desde",
  hasta: "Hasta",
  aplicar: "Aplicar filtros",
  aviso: "Aviso de la pantalla",
  limite: "Límite de la pantalla",
  articulos: "Artículo",
  faltanConteos: "Faltan conteos para mostrar esto",
  porcentaje: "% del consumo",
  sinConsumo: "Sin consumo para comparar",
  valor: "Valor",
  sinCosto: "Sin costo",
  estable: "Estable",
} as const;
const D1 = "22222222-2222-4222-8222-222222222222";
const textoDe = (clave: string, valores?: Readonly<Record<string, string>>) =>
  `${clave}${valores === undefined ? "" : ` ${Object.values(valores).join(" ")}`}`;

const periodo = (cambios: Partial<PeriodoDeLaComposicion> = {}): PeriodoDeLaComposicion => ({
  fechaDesde: "2026-12-01",
  fechaHasta: "2026-12-08",
  duracionDias: 7,
  intervaloDistinto: false,
  faltante: "1.5000",
  faltantePorDia: "0.2",
  porcentaje: "12.5",
  sinConsumoParaComparar: false,
  valor: "1350.00",
  recetaCambio: false,
  afectaVariasRecetas: false,
  unicoConDiferencia: false,
  libroCambioDespuesDelConteo: false,
  ajustesManualesNetos: "0.0000",
  traspasosNetos: "0.0000",
  ...cambios,
});

const vista = armarLasDiferencias(
  {
    depositos: [{ id: D1, nombre: "Salón" }],
    depositoId: null,
    desde: "2026-10-30",
    hasta: "2026-12-10",
    filas: [
      {
        depositoId: D1,
        deposito: "Salón",
        articuloId: "a1",
        nombre: "Queso",
        unidadId: "KILOGRAMO",
        sinDatoSuficiente: false,
        periodos: [
          periodo({ valor: null, porcentaje: null, sinConsumoParaComparar: true }),
          periodo(),
        ],
        estable: true,
        recetaReal: null,
      },
      {
        depositoId: D1,
        deposito: "Salón",
        articuloId: "a2",
        nombre: "Harina",
        unidadId: "KILOGRAMO",
        sinDatoSuficiente: true,
        periodos: [],
        estable: false,
        recetaReal: null,
      },
    ],
  },
  textoDe as Parameters<typeof armarLasDiferencias>[1],
);

/** «Diferencias observadas» en Chromium (PR-STK-OBS): el límite a la vista, el período, cada depósito e ingrediente con sus períodos, «Sin costo» en vez de cero; accesible. */
describe("PantallaDeDiferencias", () => {
  it("muestra el aviso y el límite, el período y cada artículo con su depósito, sus períodos y lo que no tiene dato", async () => {
    await render(<PantallaDeDiferencias vista={vista} textos={textos} />);
    await expect.element(page.getByText("Aviso de la pantalla")).toBeVisible();
    await expect.element(page.getByText("Límite de la pantalla")).toBeVisible();
    await expect.element(page.getByLabelText("Desde")).toHaveValue("2026-10-30");
    await expect.element(page.getByLabelText("Hasta")).toHaveValue("2026-12-10");
    await expect.element(page.getByText("Queso")).toBeVisible();
    await expect.element(page.getByText("Estable")).toBeVisible();
    // El período más nuevo va primero: el último de la composición tiene valor; el anterior no tiene costo ni consumo.
    await expect.element(page.getByText("$ 1.350,00")).toBeVisible();
    expect(page.getByText("Sin costo").elements()).toHaveLength(1);
    expect(page.getByText("Sin consumo para comparar").elements()).toHaveLength(1);
    expect(page.getByText("$ 0,00").elements()).toHaveLength(0);
    await expect.element(page.getByText("Faltan conteos para mostrar esto")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Salón" }))
      .toHaveAttribute(
        "href",
        `/stock/diferencias?deposito=${D1}&desde=2026-10-30&hasta=2026-12-10`,
      );
    await expect.element(page.getByRole("button", { name: "Aplicar filtros" })).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
