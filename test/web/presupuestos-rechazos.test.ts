import { describe, expect, it, vi } from "vitest";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";
import { texto } from "../../src/capacidades/vocabulario/vocabulario";
import { traducirErrorDePresupuestos } from "../../src/composicion/presupuestos-web";
import type { ContextoOperativo } from "../../src/contexto/contexto";

/**
 * Lo que se lee cuando Presupuestos rechaza algo (DEC-PAN-138, DEC-PAN-145): con el almacén caído dice a quién avisar, y sin permiso dice qué permiso pedir. Todo INVENTADO.
 */
const acciones = vi.hoisted(() => ({ tiene: [] as string[], falla: false }));
vi.mock("server-only", () => ({}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        acciones.falla
          ? Promise.reject(new Error("base caída"))
          : Promise.resolve({
              ok: true,
              valor: { acciones: acciones.tiene, modulos: { activos: [], enSoloLectura: [] } },
            }),
    }),
  },
}));

const { errorConElPermisoQueFalta } =
  await import("../../apps/web/servidor/permisos-de-la-persona");

const leer = (e: {
  clave: Parameters<typeof texto>[1];
  parametros?: Readonly<Record<string, string>>;
}) => texto({}, e.clave, e.parametros);
const SIN_PERMISO = errorDeCodigo("SIN_PERMISO");
// Cada prueba usa su contexto: la lectura de permisos se guarda por pedido.
const pedido = () => ({}) as ContextoOperativo;

describe("el almacén de archivos caído", () => {
  it("dice que los adjuntos no están y a quién avisar, no «no está permitida»", () => {
    expect(traducirErrorDePresupuestos("ALMACEN_NO_DISPONIBLE")).toBe(
      "PRESUPUESTOS_ADJUNTOS_NO_DISPONIBLES",
    );
    expect(leer(errorDeCodigo("PRESUPUESTOS_ADJUNTOS_NO_DISPONIBLES"))).toBe(
      "Los adjuntos no están disponibles. Avisá al administrador.",
    );
  });
});

describe("el rechazo por permiso", () => {
  it.each([
    ["presupuestos.registrar_respuesta"],
    ["presupuestos.emitir"],
    ["presupuestos.anular"],
    ["presupuestos.preparar"],
    ["presupuestos.configurar_documento"],
  ] as const)("nombra el permiso que falta: %s", async (accion) => {
    acciones.tiene = [];
    const error = await errorConElPermisoQueFalta(pedido(), SIN_PERMISO, [accion]);
    const nombre = texto({}, `roles.accion.${accion}`);
    expect(leer(error)).toBe(
      `No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «${nombre}».`,
    );
    expect(error.presentacion).toBe("POR_QUE_NO_PUEDO");
  });

  it("con dos acciones nombra la que falta, no la que ya tiene", async () => {
    acciones.tiene = ["presupuestos.preparar"];
    const error = await errorConElPermisoQueFalta(pedido(), SIN_PERMISO, [
      "presupuestos.preparar",
      "presupuestos.ajustar_precio",
    ]);
    expect(leer(error)).toContain(`«${texto({}, "roles.accion.presupuestos.ajustar_precio")}»`);
  });

  it("si no se pueden leer los permisos, no le falta ninguno o es otro error, sale como llegó", async () => {
    acciones.tiene = ["presupuestos.emitir"];
    const emitir = ["presupuestos.emitir"] as const;
    expect(await errorConElPermisoQueFalta(pedido(), SIN_PERMISO, emitir)).toEqual(SIN_PERMISO);
    const otro = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");
    acciones.tiene = [];
    expect(await errorConElPermisoQueFalta(pedido(), otro, emitir)).toEqual(otro);
    acciones.falla = true;
    const silencio = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await errorConElPermisoQueFalta(pedido(), SIN_PERMISO, emitir)).toEqual(SIN_PERMISO);
    silencio.mockRestore();
    acciones.falla = false;
  });
});
