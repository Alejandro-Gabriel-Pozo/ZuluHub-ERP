import { coincideConLaBusqueda } from "../../../capacidades/experiencia/vidriera/busqueda";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  alcanzaParaBuscarDeudor,
  numerosDeUnDocumentoBuscado,
} from "../../../primitivas/texto/busqueda-de-deudor";
import { LARGO_MAXIMO_DEL_NOMBRE_O_RAZON_SOCIAL } from "../../../primitivas/texto/nombre-o-razon-social";
import { hoyEnArgentina } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargosAbiertosDeLasPartes } from "../../saldos_de_partes/publico";
import { datosDeLosClientes } from "../consultas/datos-de-clientes";
import type { TxDeCobranzaACuenta } from "./cobranza-a-cuenta";
import { DECLARACIONES_DE_LECTURAS_DE_COBRAR_DEUDA } from "./declaraciones-de-cobranza-a-cuenta";
import type { DependenciasDeCobrarDeuda } from "./lecturas-de-cobrar-deuda";

/**
 * «Buscar cliente» de «Cobrar deuda» (DEC-CCL-030 y 035), con la acción de cobrar a cuenta: por nombre o por documento, con al menos tres letras o números, solo quien debe, pocos resultados y solo id
 * y nombre. Solo lectura.
 */
/** El tope de lo que se escribe es el del nombre que se busca: la regla vive en su primitiva. */
export const LARGO_MAXIMO_DE_LA_BUSQUEDA_DE_DEUDORES = LARGO_MAXIMO_DEL_NOMBRE_O_RAZON_SOCIAL;
export const MAXIMO_DE_DEUDORES_ENCONTRADOS = 20;

export type DeudorEncontrado = Readonly<{ clienteId: string; nombre: string }>;

export type ErrorAlBuscarDeudores = "BUSQUEDA_CORTA" | MotivoDeRechazo | ErrorDePersistencia;

export function armarBuscarClientesConDeuda<Tx extends TxDeCobranzaACuenta>(
  d: DependenciasDeCobrarDeuda<Tx>,
) {
  return async function buscarClientesConDeuda(
    contexto: ContextoOperativo,
    entrada: Readonly<{ texto: string }>,
  ): Promise<Resultado<readonly DeudorEncontrado[], ErrorAlBuscarDeudores>> {
    const texto = entrada.texto.trim();
    const hoy = hoyEnArgentina(contexto.ahora);
    if (!hoy.ok) throw new Error("invariante rota: el reloj del contexto no da una fecha");
    return d.transacciones.ejecutar(
      { contexto, aislamiento: "read committed", soloLectura: true },
      async (
        tx,
      ): Promise<Resultado<readonly DeudorEncontrado[], "BUSQUEDA_CORTA" | MotivoDeRechazo>> => {
        const permiso = await exigirAccion(
          d.reglas,
          DECLARACIONES_DE_LECTURAS_DE_COBRAR_DEUDA.buscarClientesConDeuda.accion,
          () => tx.autorizacion.delActor(contexto),
        );
        if (!permiso.ok) return permiso;
        if (
          !alcanzaParaBuscarDeudor(texto) ||
          texto.length > LARGO_MAXIMO_DE_LA_BUSQUEDA_DE_DEUDORES
        ) {
          return err("BUSQUEDA_CORTA");
        }
        const ids = (await tx.cuentasDeClientes.listar(contexto.empresaId)).map((f) => f.parteId);
        const conDeuda = [
          ...new Set(
            (await cargosAbiertosDeLasPartes(tx, contexto, ids, "A_COBRAR", hoy.valor)).map(
              (c) => c.parteId,
            ),
          ),
        ];
        const datos = await datosDeLosClientes(tx, contexto.empresaId, conDeuda);
        const documento = numerosDeUnDocumentoBuscado(texto);
        const porDocumento = new Set(
          documento === null
            ? []
            : (await tx.partes.obtenerVarias(contexto.empresaId, conDeuda))
                .filter((p) => p.documento?.numero.replace(/[^0-9]/g, "").includes(documento))
                .map((p) => p.id),
        );
        const encontrados = conDeuda.flatMap((clienteId) => {
          const nombre = datos.get(clienteId)?.nombre ?? null;
          // Sin nombre (anonimizado) no figura, tampoco por documento.
          if (nombre === null) return [];
          const responde =
            porDocumento.has(clienteId) ||
            coincideConLaBusqueda({ nombre, descripcion: null }, texto);
          return responde ? [{ clienteId, nombre }] : [];
        });
        encontrados.sort(
          (a, b) =>
            a.nombre.localeCompare(b.nombre, "es") || a.clienteId.localeCompare(b.clienteId),
        );
        return ok(encontrados.slice(0, MAXIMO_DE_DEUDORES_ENCONTRADOS));
      },
    );
  };
}
