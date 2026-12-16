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
import type { PuertosDeLaCargaDeMateriasPrimas } from "./ejecutar-cargar-materias-primas-de-cliente";

/**
 * Los puertos REALES de la carga de materias primas: lo único que toca la base. Lecturas y DDL del login efímero con la cadena del dueño; los casos de uso del catálogo y del stock, solo por la
 * puerta de la aplicación con el login efímero y la clave de contexto de la base (ninguna otra variable del entorno entra). Es el mismo armado que `puertos-de-la-carga-de-carta.ts`.
 */
export function puertosRealesDeMateriasPrimas(
  registrar: (detalle: string) => void,
): PuertosDeLaCargaDeMateriasPrimas {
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
        casos: { ...web.casosDeUsoDeCatalogo(), ...web.casosDeUsoDeStock() },
        consultas: { ...web.consultasDeCatalogo(), ...web.consultasDeStock() },
        cerrar: () => conexiones.transaccionesDeApp().cerrar(),
      };
    },
  };
}
