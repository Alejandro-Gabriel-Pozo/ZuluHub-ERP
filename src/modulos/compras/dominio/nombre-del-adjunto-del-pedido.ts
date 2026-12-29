import { LARGO_MAXIMO_DEL_NOMBRE_DE_ARCHIVO } from "../../../puertos/almacen-de-archivos";
import { EXTENSION_POR_TIPO, esTipoDeArchivo, nombreNormalizado } from "./adjunto";

/**
 * El nombre con que viaja cada archivo en el correo del pedido (maqueta v3): «Proveedor - Número - Sucursal.pdf»; factura de dos sucursales, «Centro y Lago»; de más, «Varias sucursales». Si dos quedan iguales (dos archivos de una
 * factura), el segundo lleva « (2)»: ningún adjunto pisa a otro. Los nombres largos se acortan por el proveedor, así no se pierden ni el número ni la sucursal.
 */
export type ArchivoANombrar = Readonly<{
  proveedor: string;
  factura: string;
  sucursales: readonly string[];
  tipo: string;
  /** El nombre con que se subió: queda si el tipo no es uno de los admitidos. */
  original: string;
}>;

const LARGO_DEL_PROVEEDOR = 60;
/** Lo que separa carpetas o rompe un nombre de archivo en la computadora de quien lo baja. */
const PROHIBIDOS = /[\\/:*?"<>|]+/g;

const sucursalesDelNombre = (sucursales: readonly string[]): string =>
  sucursales.length > 2 ? "Varias sucursales" : sucursales.join(" y ");

export function nombresDeLosAdjuntos(archivos: readonly ArchivoANombrar[]): readonly string[] {
  const usados = new Set<string>();
  return archivos.map((a) => {
    if (!esTipoDeArchivo(a.tipo)) return a.original;
    const extension = EXTENSION_POR_TIPO[a.tipo];
    const base = [
      Array.from(a.proveedor).slice(0, LARGO_DEL_PROVEEDOR).join(""),
      a.factura,
      sucursalesDelNombre(a.sucursales),
    ]
      .join(" - ")
      .replace(PROHIBIDOS, " ");
    let repeticion = 1;
    let nombre: string;
    do {
      const sufijo = repeticion === 1 ? "" : ` (${String(repeticion)})`;
      // La parte variable se recorta ANTES de sumar el sufijo: si lo cortara la limpieza, dos nombres largos quedarían iguales para siempre.
      const cola = `${sufijo}.${extension}`;
      const cuerpo = Array.from(base)
        .slice(0, LARGO_MAXIMO_DEL_NOMBRE_DE_ARCHIVO - cola.length)
        .join("")
        .trimEnd();
      nombre = nombreNormalizado(`${cuerpo}${cola}`, `Archivo${cola}`);
      repeticion += 1;
    } while (usados.has(nombre.toLowerCase()));
    usados.add(nombre.toLowerCase());
    return nombre;
  });
}
