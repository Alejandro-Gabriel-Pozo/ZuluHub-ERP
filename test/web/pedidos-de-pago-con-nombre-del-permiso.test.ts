import { describe, expect, it, vi } from "vitest";

/** Pedidos de pago: a quien le falta el permiso (entró por la dirección, o lo perdió con la pantalla abierta) se le dice CUÁL es (DEC-PAN-138). Composición simulada: rechaza siempre por permiso. */
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({ redirect: () => undefined }));
const rechazo = vi.hoisted(
  () => () => Promise.resolve({ ok: false as const, error: { codigo: "SIN_PERMISO" } }),
);
const pedidas = vi.hoisted(() => [] as unknown[]);
vi.mock("../../apps/web/servidor/permisos-de-la-persona", () => ({
  diciendoElPermiso: (_c: unknown, respuesta: unknown, accion: unknown) => {
    pedidas.push(accion);
    return Promise.resolve(respuesta);
  },
  permisosDeLaPersona: () => Promise.resolve(null),
}));
vi.mock("../../src/composicion/pedidos-de-pago-web", () => ({
  listarLosPedidosDePago: rechazo,
  fichaDelPedidoDePago: rechazo,
  cerrarElPedidoDePago: rechazo,
  enviarLosDatosDeTransferencia: rechazo,
  reenviarElPedidoDePago: rechazo,
  marcarElPedidoPorOtroMedio: rechazo,
  reintentarElAviso: rechazo,
}));
vi.mock("../../src/composicion/anular-pedido-de-pago-web", () => ({
  anularElPedidoDePago: rechazo,
}));
vi.mock("../../src/composicion/pedir-pago-web", () => ({
  leerLoPedible: rechazo,
  pedirElPago: rechazo,
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {},
  envioDePedidosDisponibleAhora: () => false,
}));
vi.mock("../../apps/web/servidor/sesion", () => ({ dependenciasDeSesion: {} }));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (hacer: (contexto: unknown) => unknown) => hacer({}),
}));
vi.mock("../../apps/web/servidor/formularios-de-caja", () => ({ textoDe: () => "" }));

// Por una ruta en variable: importarlos de frente mete sus componentes de cliente en el chequeo de tipos de Node, que no conoce el DOM.
type Funciones = Readonly<Record<string, (...args: unknown[]) => Promise<unknown>>>;
const cargar = async (nombre: string): Promise<Funciones> =>
  (await import(/* @vite-ignore */ `../../apps/web/servidor/${nombre}`)) as Funciones;
const de = async (nombre: string, funcion: string, ...args: unknown[]) =>
  (await cargar(nombre))[funcion]?.(...args);
const pedidos = (funcion: string, ...args: unknown[]) => de("pedidos-de-pago.ts", funcion, ...args);
const pedir = (funcion: string, ...args: unknown[]) => de("pedir-pago.ts", funcion, ...args);

const CASOS: readonly (readonly [string, () => Promise<unknown>, string])[] = [
  ["la lista", () => pedidos("cargarLosPedidosDePago", {}), "pedidos_de_pago.ver"],
  ["la ficha", () => pedidos("cargarElPedidoDePago", {}, "p"), "pedidos_de_pago.ver"],
  ["cerrar", () => pedidos("cerrarElPedidoDesdeSuFicha", "p"), "pedidos_de_pago.anular"],
  [
    "anular",
    () => pedidos("anularElPedidoDesdeSuFicha", "p", new FormData()),
    "pedidos_de_pago.anular",
  ],
  ["reenviar", () => pedidos("reenviarElPedidoDesdeSuFicha", "p", 1), "pedidos_de_pago.enviar"],
  [
    "enviar los datos",
    () => pedidos("enviarLosDatosDesdeSuFicha", "p"),
    "cuentas_bancarias.gestionar",
  ],
  [
    "reintentar el aviso",
    () => pedidos("reintentarElAvisoDesdeSuFicha", "p", "a"),
    "pedidos_de_pago.enviar",
  ],
  [
    "marcar por otro medio",
    () => pedidos("marcarPorOtroMedioDesdeSuFicha", "p"),
    "pedidos_de_pago.enviar",
  ],
  ["lo pedible", () => pedir("cargarLoPedible", {}, "prov"), "pedidos_de_pago.enviar"],
  [
    "pedir el pago",
    () => pedir("enviarElPedidoDelFormulario", "prov", "clave", new FormData()),
    "pedidos_de_pago.enviar",
  ],
];

describe("pedidos de pago: el permiso que falta, por su nombre", () => {
  it.each(CASOS)("%s", async (_, hacer, accion) => {
    pedidas.length = 0;
    await hacer();
    expect(pedidas).toEqual([accion]);
  });
});
