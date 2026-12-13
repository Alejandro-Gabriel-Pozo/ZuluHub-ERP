import {
  leerClaveDeContextoVigente,
  PEDERNAL_CLAVE_CONTEXTO,
} from "../src/adaptadores/postgres/contexto-firmado";
import { leerIdentidadDeCarga } from "../src/adaptadores/postgres/identidad-de-carga";
import {
  abrirRolDeCarga,
  cerrarRolDeCarga,
} from "../src/adaptadores/postgres/rol-efimero-de-carga";
import { armarConexiones } from "../src/composicion/conexiones";
import { armarWeb } from "../src/composicion/web";
import type { PuertosDeLaCarga } from "./ejecutar-cargar-carta-de-cliente";

/**
 * Los puertos REALES de la carga de la carta: lo único que toca la base. Lecturas y DDL del login efímero con la cadena del dueño; los casos de uso del catálogo, solo por la puerta de la
 * aplicación con el login efímero y la clave de contexto de la base (ninguna otra variable del entorno entra). Un solo lugar: lo usan el comando y la prueba de punta a punta.
 */
export function puertosReales(registrar: (detalle: string) => void): PuertosDeLaCarga {
  return {
    leerIdentidad: leerIdentidadDeCarga,
    leerClave: leerClaveDeContextoVigente,
    abrirRol: (cadena) => abrirRolDeCarga(cadena),
    cerrarRol: cerrarRolDeCarga,
    armarCatalogo: ({ cadenaDelRol, clave, rol }) => {
      const conexiones = armarConexiones({
        fuente: () => ({ PEDERNAL_DB_APP: cadenaDelRol, [PEDERNAL_CLAVE_CONTEXTO]: clave }),
        registrar,
        rolDeSesionDeLaApp: rol,
      });
      const web = armarWeb(conexiones);
      return {
        // Separación de la vidriera (decisión del dueño): `crearSeccionDeCarta` y el resto de la carta pública/secciones se armaron aparte; esta carga los sigue
        // usando como un solo `casos`, por las MISMAS dependencias (no hay Tx propia todavía).
        casos: { ...web.casosDeUsoDeCatalogo(), ...web.casosDeUsoDeVidriera() },
        consultas: web.consultasDeCatalogo(),
        cerrar: () => conexiones.transaccionesDeApp().cerrar(),
      };
    },
  };
}
