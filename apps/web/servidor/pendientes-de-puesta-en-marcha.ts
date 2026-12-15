import "server-only";
/**
 * Los pendientes de puesta en marcha de «Lo que falta» en Inicio (hallazgo H3 del informe de Usuario 0, 10/12/2026): lo que una empresa nueva tiene que cargar para poder vender, en el orden real: una caja, un depósito
 * «de venta» (solo con Stock activo) y el primer producto y, con productos, los que faltan de precio (`Precios`). Cada pendiente es un enlace con el nombre de la pantalla en el menú (textos ya aprobados: cero textos nuevos) y SOLO se ofrece si:
 *   - la fila del menú de esa pantalla se ofrece a la persona (`seOfrece`: módulo activo y permiso; la misma regla del menú, una sola), y
 *   - la lectura sale bien y dice que falta. Una lectura que falla (rechazo o excepción) no muestra nada (fail closed) y deja en el registro solo el TIPO del error, nunca el mensaje.
 * Es solo ayuda para llegar: cada pantalla vuelve a pasar por su guard. Orden: cajas, depósitos, productos; la configuración fiscal va después (`pendientesDeLaEmpresa`).
 */
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { texto } from "../../../src/capacidades/vocabulario/vocabulario";
import { pantallasOfrecidas } from "../ui/navegacion/menu";
import { RUTAS_DE_DEPOSITOS } from "../ui/plantillas/stock/depositos/modelo-de-depositos";
import type { Pendiente } from "../ui/plantillas/sesion/PantallaDeInicio";
import { cargarLasCajas } from "./cajas";
import { cargarLosDepositos } from "./depositos-de-stock";
import { permisosDeLaPersona } from "./permisos-de-la-persona";
import { hayProductos, hayProductosSinPrecio } from "./productos";

const tipoDelError = (excepcion: unknown): string =>
  excepcion instanceof Error ? excepcion.name : typeof excepcion;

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
  const ofrecidas = pantallasOfrecidas(permisos, ["cajas", "stock", "productos"]);
  const caja = ofrecidas.get("cajas");
  const stock = ofrecidas.get("stock");
  const productos = ofrecidas.get("productos");
  const [sinCaja, sinDepositoDeVenta, sinProductos, sinPrecio] = await Promise.all([
    caja === undefined
      ? false
      : faltaAlgo("las cajas", async () => {
          const cajas = await cargarLasCajas(contexto);
          return cajas.ok ? !cajas.dato.cajas.some((c) => c.activa) : null;
        }),
    stock === undefined
      ? false
      : faltaAlgo("los depósitos", async () => {
          const depositos = await cargarLosDepositos(contexto);
          return depositos.ok ? !depositos.dato.depositos.some((d) => d.deVenta && d.activo) : null;
        }),
    productos === undefined
      ? false
      : faltaAlgo("los productos", async () => {
          const hay = await hayProductos(contexto);
          return hay.ok ? !hay.dato : null;
        }),
    productos === undefined
      ? false
      : faltaAlgo("los precios", async () => {
          const hay = await hayProductosSinPrecio(contexto);
          return hay.ok ? hay.dato : null;
        }),
  ]);
  return [
    ...(caja !== undefined && sinCaja
      ? [{ id: "cajas", titulo: texto({}, caja.etiqueta), href: caja.href }]
      : []),
    ...(stock !== undefined && sinDepositoDeVenta
      ? [
          {
            id: "depositos",
            titulo: texto({}, "stock.pantalla.depositos"),
            href: RUTAS_DE_DEPOSITOS.lista,
          },
        ]
      : []),
    ...(productos !== undefined && sinProductos
      ? [{ id: "productos", titulo: texto({}, productos.etiqueta), href: productos.href }]
      : []),
    // Con productos pero alguno sin precio: «Precios» (texto ya aprobado) lleva a la lista, que marca cuáles. Sin productos ya sale «Productos»; no se repite.
    ...(productos !== undefined && !sinProductos && sinPrecio
      ? [{ id: "precios", titulo: texto({}, "catalogo.ficha.precios"), href: productos.href }]
      : []),
  ];
}
