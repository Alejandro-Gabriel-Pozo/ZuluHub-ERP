import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";

/**
 * Los buscadores de proveedor de Compras en `apps/web/servidor/comprar.ts`: solo los activos, y `hayMas` sale de la página siguiente que ya devuelve el directorio. Previene: que la pantalla diga que no hay
 * más proveedores cuando quedaron afuera de la primera página. La lectura del directorio es falsa acá (la prueban `directorio-web.test.ts` y las de integración de clientes).
 */
vi.mock("server-only", () => ({}));
// El resto de lo que importa `comprar.ts` no se usa acá: falso, para no levantar la composición entera.
vi.mock("../../apps/web/servidor/composicion", () => ({ web: {} }));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({ conLaEmpresa: () => null }));
vi.mock("../../apps/web/servidor/sesion", () => ({ dependenciasDeSesion: { respuesta: null } }));
vi.mock("../../apps/web/servidor/depositos-de-stock", () => ({ cargarLosDepositos: () => null }));
vi.mock("../../apps/web/servidor/permisos-de-la-persona", () => ({ puedeLaAccion: () => null }));
vi.mock("../../apps/web/servidor/sucursal-elegida", () => ({ sucursalDelPedido: () => null }));
// La primera importación compila la composición: tarda más que el tope de vitest con la máquina cargada.
vi.setConfig({ testTimeout: 60_000 });
const mundo = vi.hoisted((): { pedidos: unknown[]; respuesta: unknown } => ({
  pedidos: [],
  respuesta: null,
}));
vi.mock("../../apps/web/servidor/directorio", () => ({
  altaRapidaDeProveedor: () => Promise.resolve(null),
  cargarLasPartes: (buscar: unknown) => {
    mundo.pedidos.push(buscar);
    return Promise.resolve(mundo.respuesta);
  },
}));

const RUTA = "../../apps/web/servidor/comprar";
type Comprar = {
  buscarProveedoresDeLaCompra: (texto: string) => Promise<unknown>;
  buscarProveedoresParaComprar: (texto: string) => Promise<unknown>;
};
const comprar = () => import(RUTA) as Promise<Comprar>;

const parte = (id: string, activa: boolean, tipo: string | null) => ({
  id,
  nombre: `Proveedor ${id}`,
  activa,
  documento: tipo === null ? null : { tipo },
});
const lista = (siguiente: string | null) => ({
  ok: true,
  dato: { partes: [parte("a", true, "CUIT"), parte("b", false, null)], siguiente },
});
const ACTIVO = { id: "a", nombre: "Proveedor a", tieneCuit: true };

beforeEach(() => {
  mundo.pedidos = [];
});

describe("los proveedores de la compra", () => {
  it("con texto vacío pide los primeros proveedores y dice si hay más", async () => {
    const { buscarProveedoresDeLaCompra } = await comprar();
    mundo.respuesta = lista("a");
    expect(await buscarProveedoresDeLaCompra("")).toEqual({
      ok: true,
      dato: { proveedores: [ACTIVO], hayMas: true },
    });
    mundo.respuesta = lista(null);
    expect(await buscarProveedoresDeLaCompra("pro")).toEqual({
      ok: true,
      dato: { proveedores: [ACTIVO], hayMas: false },
    });
    expect(mundo.pedidos).toEqual([
      { texto: "", rol: "proveedor" },
      { texto: "pro", rol: "proveedor" },
    ]);
  });

  it("las otras pantallas siguen recibiendo solo la lista, y el error pasa tal cual", async () => {
    const { buscarProveedoresDeLaCompra, buscarProveedoresParaComprar } = await comprar();
    mundo.respuesta = lista("a");
    expect(await buscarProveedoresParaComprar("pro")).toEqual({ ok: true, dato: [ACTIVO] });
    mundo.respuesta = { ok: false, error: errorDeCodigo("COMPRAS_ACCION_NO_PERMITIDA") };
    expect(await buscarProveedoresDeLaCompra("pro")).toEqual(mundo.respuesta);
    expect(await buscarProveedoresParaComprar("pro")).toEqual(mundo.respuesta);
  });
});
