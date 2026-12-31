import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";
import type * as DeshacerWeb from "../../src/composicion/deshacer-web";

/**
 * «Deshacer» sin el permiso: quien tiene «Deshacer lo de otra persona…» pero ya no el de la acción que hizo recibe el nombre de ese permiso (DEC-PAN-138), según cómo se ve la habitación.
 */
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const mundo = vi.hoisted((): { acciones: string[]; codigo: string } => ({
  acciones: [],
  codigo: "SIN_PERMISO",
}));
vi.mock("../../src/composicion/deshacer-web", async (original) => ({
  ...(await original<typeof DeshacerWeb>()),
  deshacerElCambioDeLaEstadia: () =>
    Promise.resolve({ ok: false, error: errorDeCodigo(mundo.codigo as "SIN_PERMISO") }),
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        Promise.resolve({
          ok: true,
          valor: {
            acciones: mundo.acciones,
            modulos: { activos: ["reservas"], enSoloLectura: [] },
          },
        }),
    }),
  },
}));
vi.mock("../../apps/web/servidor/reservas", () => ({
  dependencias: {},
  enLaSucursal: async (
    hacer: (c: unknown, s: string) => Promise<{ ok: boolean; error?: unknown }>,
  ) => {
    const r = await hacer({}, "s");
    return { error: r.ok ? null : r.error };
  },
}));

const servidor = () => import("../../apps/web/servidor/deshacer-de-reservas");

describe("el permiso que falta al deshacer", () => {
  beforeEach(() => {
    mundo.acciones = ["estadias.ver", "estadias.deshacer"];
    mundo.codigo = "SIN_PERMISO";
  });

  it("nombra el de la acción que se había hecho, uno distinto para cada una", async () => {
    const s = await servidor();
    const nombrados: unknown[] = [];
    for (const estado of ["en_casa", "finalizada", "no_show", "cancelada"] as const) {
      const { error } = await s.deshacerElCambioDeReservas("e", 1, "c", estado, new FormData());
      expect(error?.clave).toBe("error.sin_permiso_con_nombre");
      nombrados.push(error?.parametros?.["permiso"]);
    }
    expect(new Set(nombrados).size).toBe(4);
  });

  it("con consumos o cobros cargados dice a quién pedir la anulación, según cuál trabe; a quien puede, «Anulalos»", async () => {
    const s = await servidor();
    const deshacer = async () =>
      (await s.deshacerElCambioDeReservas("e", 1, "c", "en_casa", new FormData())).error;
    const nombrados: unknown[] = [];
    for (const codigo of [
      "RESERVAS_DESHACER_CON_CONSUMOS",
      "RESERVAS_DESHACER_CON_PAGOS",
    ] as const) {
      mundo.codigo = codigo;
      mundo.acciones = [];
      const error = await deshacer();
      expect(error?.codigo).toBe(codigo);
      expect(error?.clave).toBe(`${errorDeCodigo(codigo).clave}_sin_permiso`);
      nombrados.push(error?.parametros?.["permiso"]);
      mundo.acciones = [
        "tickets.corregir",
        "consumos.anular",
        "folios.ver",
        "movimientos_caja.anular",
        "devoluciones.registrar",
      ];
      expect((await deshacer())?.clave).toBe(errorDeCodigo(codigo).clave);
    }
    expect(new Set(nombrados).size).toBe(2);
  });
});
