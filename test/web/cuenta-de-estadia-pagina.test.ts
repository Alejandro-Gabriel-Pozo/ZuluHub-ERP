import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * La página `/reservas/cuenta`: quien puede devolver pero no puede ver las cajas o los medios (un rol propio sin «ver ventas» o «ver cajas») ve la cuenta igual, sin «Devolver».
 * Previene: que un permiso de más para una hoja deje sin la cuenta a quien ya la veía.
 */
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("../../apps/web/pantallas/operacion", () => ({
  conTitulo: (_titulo: string, contenido: ReactNode) => contenido,
  pantallaDeOperacion: (_datos: unknown, armar: (p: { contexto: unknown }) => unknown) =>
    armar({ contexto: {} }),
}));
const mundo = vi.hoisted((): { devolucion: unknown; sinPermiso: string | null } => ({
  devolucion: null,
  sinPermiso: null,
}));
vi.mock("../../apps/web/servidor/cuenta-de-estadia", () => ({
  cargarElFolioDeLaEstadia: () =>
    Promise.resolve({ ok: true, dato: { cerrado: false, lineas: [] } }),
  cargarLaCuentaDeLaEstadia: () =>
    Promise.resolve({
      ok: true,
      dato: {
        estadiaId: "e",
        habitacion: "101",
        titular: "Ana Ruiz",
        entrada: "2027-01-10",
        salida: "2027-01-12",
        parteId: null,
        delCliente: null,
        entro: true,
        nochesSinPrecio: [],
        admitePrecio: true,
        opcionesDePrecio: null,
        abierta: true,
        saldo: "50.00",
        cobros: [
          {
            id: "c",
            fecha: "2027-01-10",
            importe: "150.00",
            anulado: false,
            sePuedeAnular: false,
            sePuedeDevolver: true,
            devuelto: "0.00",
          },
        ],
        cargos: [],
        noches: [],
        paraPasar: [],
      },
    }),
  cargarLaDevolucionDeSena: () => Promise.resolve(mundo.devolucion),
}));
vi.mock("../../apps/web/servidor/factura-de-estadia", () => ({
  quedaAlgoPorFacturar: () => Promise.resolve(false),
}));
vi.mock("../../apps/web/servidor/permisos-de-la-persona", () => ({
  puedeLaAccion: () => Promise.resolve(false),
  ofertaConNombreDelPermiso: (_c: unknown, accion: string) =>
    Promise.resolve(
      accion === "devoluciones.registrar" && mundo.sinPermiso !== null
        ? { permitida: false, motivo: mundo.sinPermiso }
        : { permitida: true, motivo: null },
    ),
}));
vi.mock("../../apps/web/servidor/reservas", () => ({ nuevaClaveDeReservas: () => "clave" }));
vi.mock("../../apps/web/app/s/app/acciones-de-anular-sena", () => ({
  anularSenaAccion: () => undefined,
}));
vi.mock("../../apps/web/app/s/app/acciones-de-devolver-sena", () => ({
  devolverSenaAccion: () => undefined,
}));
vi.mock("../../apps/web/app/s/app/acciones-de-resolver-sena", () => ({
  resolverSenaAccion: () => undefined,
  anularResolucionDeSenaAccion: () => undefined,
}));
vi.mock("../../apps/web/app/s/app/acciones-de-cuenta-de-estadia", () => ({
  pasarNochesAccion: () => undefined,
}));

const cargar = (
  ruta: string,
): Promise<{
  default: (p: { searchParams: Promise<Record<string, string>> }) => Promise<unknown>;
}> => import(/* @vite-ignore */ ruta);

async function pagina(): Promise<string> {
  const { default: Pagina } = await cargar(
    "../../apps/web/app/s/app/(operacion)/reservas/cuenta/page",
  );
  const searchParams = Promise.resolve({ estadia: "e", reserva: "r" });
  const armada = (await Pagina({ searchParams })) as ReactNode;
  return renderToStaticMarkup(armada).replace(/<[^>]+>/g, " ");
}

describe("la página de la cuenta de la estadía", () => {
  it("ofrece «Devolver» si se pueden leer cajas y medios; si no, muestra la cuenta sin ofrecerlo", async () => {
    mundo.devolucion = {
      ok: true,
      dato: { cajas: [], jornadaActual: { estado: "ABIERTA" }, medios: [] },
    };
    const conTodo = await pagina();
    expect(conTodo).toContain("Ana Ruiz");
    expect(conTodo).toContain("Devolver");

    mundo.devolucion = { ok: false, error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") };
    const sinCajas = await pagina();
    expect(sinCajas).toContain("Ana Ruiz");
    expect(sinCajas).toContain("150,00");
    expect(sinCajas).not.toContain("Devolver");
  });

  it("sin el permiso de devolver, «Devolver» sale apagado y dice a quién pedírselo", async () => {
    mundo.sinPermiso = "Pedíselo a alguien con el permiso «Devolver dinero de un cobro».";
    const sinPermiso = await pagina();
    expect(sinPermiso).toContain("Devolver");
    expect(sinPermiso).toContain("Pedíselo a alguien con el permiso");
  });
});
