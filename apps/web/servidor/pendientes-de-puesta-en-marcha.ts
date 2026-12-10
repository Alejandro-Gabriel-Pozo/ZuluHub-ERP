import "server-only";
/**
 * Los pendientes de puesta en marcha de «Lo que falta» en Inicio (hallazgo H3 del informe de Usuario 0, 10/12/2026): lo que una empresa nueva tiene que cargar para poder vender, en el orden real: una caja, un depósito
 * «de venta» (solo con Stock activo) y el primer producto. Cada pendiente es un enlace con el nombre de la pantalla en el menú (textos ya aprobados: cero textos nuevos) y SOLO se ofrece si:
 *   - la fila del menú de esa pantalla se ofrece a la persona (`seOfrece`: módulo activo y permiso; la misma regla del menú, una sola), y
 *   - la lectura sale bien y dice que falta. Una lectura que falla (rechazo o excepción) no muestra nada (fail closed) y deja en el registro solo el TIPO del error, nunca el mensaje.
 * Es solo ayuda para llegar: cada pantalla vuelve a pasar por su guard. Orden: cajas, depósitos, productos; la configuración fiscal va después (`pendientesDeLaEmpresa`).
 */
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { CATALOGO_DE_MODULOS } from "../../../src/capacidades/modulos/catalogo";
import { seOfrece } from "../../../src/capacidades/integracion/ofrecer";
import { texto } from "../../../src/capacidades/vocabulario/vocabulario";
import { FILAS_DEL_MENU } from "../ui/navegacion/menu";
import { RUTAS_DE_DEPOSITOS } from "../ui/plantillas/stock/depositos/modelo-de-depositos";
import type { Pendiente } from "../ui/plantillas/sesion/PantallaDeInicio";
import { cargarLasCajas } from "./cajas";
import { cargarLosDepositos } from "./depositos-de-stock";
import { permisosDeLaPersona, type PermisosLeidos } from "./permisos-de-la-persona";
import { hayProductos } from "./productos";

const tipoDelError = (excepcion: unknown): string =>
  excepcion instanceof Error ? excepcion.name : typeof excepcion;

/** La fila del menú de una pantalla con permisos y módulo a la vista: si la persona la ve, puede llegar. `null` si no se ofrece. */
function filaOfrecida(permisos: PermisosLeidos, clave: "cajas" | "stock" | "productos") {
  const fila = FILAS_DEL_MENU.find((f) => f.tipo === "pantalla" && f.clave === clave);
  if (fila === undefined || fila.tipo !== "pantalla") return null;
  const { modulo, accion, perilla } = fila;
  return seOfrece(CATALOGO_DE_MODULOS, permisos, { modulo, accion, perilla }) ? fila : null;
}

/** Corre una lectura de «¿falta algo?»: `true` solo si salió bien y dice que falta; cualquier falla es `false` y queda en el registro (solo el tipo). */
async function faltaAlgo(que: string, leer: () => Promise<boolean | null>): Promise<boolean> {
  try {
    return (await leer()) === true;
  } catch (excepcion) {
    console.error(`[inicio] no se pudo leer ${que}: ${tipoDelError(excepcion)}`);
    return false;
  }
}

export async function pendientesDePuestaEnMarcha(
  contexto: ContextoOperativo,
): Promise<readonly Pendiente[]> {
  const permisos = await permisosDeLaPersona(contexto);
  if (permisos === null) return [];
  const caja = filaOfrecida(permisos, "cajas");
  const stock = filaOfrecida(permisos, "stock");
  const productos = filaOfrecida(permisos, "productos");
  const [sinCaja, sinDepositoDeVenta, sinProductos] = await Promise.all([
    caja === null
      ? false
      : faltaAlgo("las cajas", async () => {
          const cajas = await cargarLasCajas(contexto);
          return cajas.ok ? !cajas.dato.cajas.some((c) => c.activa) : null;
        }),
    stock === null
      ? false
      : faltaAlgo("los depósitos", async () => {
          const depositos = await cargarLosDepositos(contexto);
          return depositos.ok ? !depositos.dato.depositos.some((d) => d.deVenta && d.activo) : null;
        }),
    productos === null
      ? false
      : faltaAlgo("los productos", async () => {
          const hay = await hayProductos(contexto);
          return hay.ok ? !hay.dato : null;
        }),
  ]);
  return [
    ...(caja !== null && sinCaja
      ? [{ id: "cajas", titulo: texto({}, caja.etiqueta), href: caja.href }]
      : []),
    ...(stock !== null && sinDepositoDeVenta
      ? [
          {
            id: "depositos",
            titulo: texto({}, "stock.pantalla.depositos"),
            href: RUTAS_DE_DEPOSITOS.lista,
          },
        ]
      : []),
    ...(productos !== null && sinProductos
      ? [{ id: "productos", titulo: texto({}, productos.etiqueta), href: productos.href }]
      : []),
  ];
}
