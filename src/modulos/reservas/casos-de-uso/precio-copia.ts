import type { ContextoOperativo } from "../../../contexto/contexto";
import { huellaDeComando } from "../../../primitivas/libro/publico";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { estaAbierta } from "../dominio/estadias";
import { esCero, nochesSinPrecio } from "../dominio/precio-pactado";
import { ES_UUID, prepararCaso } from "./comun";
import type { DependenciasDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { DE_LA_BASE, prepararSobreRenglones } from "./precio";
import {
  constanciaDePrecio,
  exigirElPermiso,
  precioActual,
  type SalidaDePrecio,
} from "./precio-en-tx";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeCopiarPrecioPactado = Readonly<{
  id: string;
  estadiaId: string;
  /** La noche cuyo precio se copia a las noches sin precio. */
  noche: string;
}>;

/**
 * Agregar las noches sin precio al precio YA PACTADO de otra noche de la estadía (guard `estadias.pactar_precio`; D2 del dueño). Si lo que se copia no salió de la tarifa (a mano, una
 * cortesía o una copia), además exige `estadias.ajustar_precio`. Una noche en cero no se copia. Misma repetición y concurrencia que pactar.
 */
export function armarCopiarPrecioPactado(dependencias: DependenciasDeReservas) {
  return async function copiarPrecioPactado(
    contexto: ContextoOperativo,
    entrada: EntradaDeCopiarPrecioPactado,
  ): Promise<R<SalidaDePrecio>> {
    if (!ES_UUID.test(entrada.id) || !ES_UUID.test(entrada.estadiaId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    if (typeof entrada.noche !== "string") return err("FECHA_INVALIDA");
    const huella = huellaDeComando("COPIAR", [entrada.estadiaId, entrada.noche], []);
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDePrecio>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "estadias.pactar_precio",
          );
          if (!previo.ok) return previo;
          const sobre = await prepararSobreRenglones(
            tx,
            contexto,
            entrada.estadiaId,
            entrada.id,
            huella,
          );
          if (!sobre.ok) return sobre;
          if (sobre.valor.repetida !== null) return ok(sobre.valor.repetida);
          const { estadia } = sobre.valor;
          if (!estaAbierta(estadia.estado)) return err("ESTADIA_CERRADA");
          const vigentes = await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id);
          const origen = vigentes.filter((r) => r.noche === entrada.noche);
          if (origen.length === 0 || origen.some((r) => esCero(r.importe))) {
            return err("NOCHE_SIN_PRECIO_DE_ORIGEN");
          }
          if (origen.some((r) => r.origen !== "TARIFA")) {
            const puede = await exigirElPermiso(
              tx,
              contexto,
              dependencias.reglas,
              "estadias.ajustar_precio",
            );
            if (!puede.ok) return puede;
          }
          const libres = nochesSinPrecio(
            estadia.entrada as FechaCivil,
            estadia.salida as FechaCivil,
            vigentes.map((r) => r.noche),
          );
          if (libres.length === 0) return err("SIN_NOCHES_SIN_PRECIO");
          const totalAntes = await tx.renglonesPactados.total(contexto.empresaId, estadia.id);
          const pactoId = await tx.renglonesPactados.insertarPacto(contexto.empresaId, {
            id: entrada.id,
            sucursalId: estadia.sucursalId,
            estadiaId: estadia.id,
            tipo: "PACTAR",
            huella,
            motivo: null,
            hechoPor: previo.valor.persona,
            hechoEn: contexto.ahora,
          });
          if (pactoId === undefined) return err("CLAVE_REUTILIZADA");
          await tx.renglonesPactados.insertarRenglones(
            contexto.empresaId,
            estadia,
            pactoId,
            libres.flatMap((noche) =>
              origen.map((r) => ({
                noche,
                productoId: r.productoId,
                clave: r.clave,
                cantidad: r.cantidad,
                importe: r.importe,
                origen: "PACTADO" as const,
                tarifaId: null,
                valorId: null,
                origenDelPrecio: null,
                motivoDeCortesia: null,
              })),
            ),
          );
          await constanciaDePrecio(tx, contexto, previo.valor.persona, {
            accion: "PRECIO_PACTADO",
            pactoId,
            estadia,
            totalAntes,
          });
          return ok(await precioActual(tx, contexto, estadia.id, false));
        },
      ),
      DE_LA_BASE,
    );
  };
}
