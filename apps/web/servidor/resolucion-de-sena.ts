import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  anularLaResolucionDeSena,
  resolverLaSenaDeLaEstadia,
  type DependenciasDeResolverLaSenaWeb,
} from "../../../src/composicion/resolver-sena-de-la-estadia-web";
import { RUTA_DE_LA_CUENTA, RUTA_DE_RESERVA } from "../ui/plantillas/reservas/rutas-de-reservas";
import { conLaEmpresa } from "./con-la-empresa";
import { web } from "./composicion";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { dependencias, sucursalDeTrabajo } from "./reservas";

/** El servidor de «Retener», «Dejar a favor del cliente» y anular esa resolución. La empresa y la persona las pone `conLaEmpresa`; la sucursal, la del dispositivo. */
const deResolver: DependenciasDeResolverLaSenaWeb = {
  ...dependencias,
  resolucion: web.resolucionDeSenaDeReservas,
};

type Hecho = Respuesta<Readonly<{ yaEstaba: boolean }>>;

function ejecutar(estadiaId: string, pedido: object, hacer: typeof resolverLaSenaDeLaEstadia) {
  return conLaEmpresa(async (contexto): Promise<Hecho> => {
    const sucursal = await sucursalDeTrabajo(contexto);
    if (!sucursal.ok) return sucursal;
    const hecho = await hacer(deResolver, contexto, sucursal.dato, { ...pedido, estadiaId });
    if (hecho.ok) {
      revalidatePath(RUTA_DE_LA_CUENTA);
      revalidatePath(RUTA_DE_RESERVA);
      return hecho;
    }
    return {
      ok: false,
      error: await errorConElPermisoQueFalta(contexto, hecho.error, [
        "estadias.cambiar_destino_de_sena",
      ]),
    };
  });
}

/** La estadía la ligó la página; lo demás viene de la hoja y lo valida la composición. */
export function resolverLaSenaDeUnaEstadia(estadiaId: string, pedido: object): Promise<Hecho> {
  return ejecutar(estadiaId, pedido, resolverLaSenaDeLaEstadia);
}

export function anularLaResolucionDeLaSena(estadiaId: string, pedido: object): Promise<Hecho> {
  return ejecutar(estadiaId, pedido, anularLaResolucionDeSena);
}
