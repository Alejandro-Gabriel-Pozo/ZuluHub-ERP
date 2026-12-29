import type { ContextoOperativo } from "../../../contexto/contexto";
import { huellaDeComando } from "../../../primitivas/libro/publico";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { estaAbierta } from "../dominio/estadias";
import {
  alCopiarSigueSiendoDeTarifa,
  nochesSinPrecio,
  seCopiaElPrecioDeLaNoche,
  sumaMenorQue,
} from "../dominio/precio-pactado";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import type { Renglon } from "../persistencia/repositorio-de-precio";
import { ES_UUID, prepararCaso } from "./comun";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { DE_LA_BASE, prepararSobreRenglones } from "./precio";
import {
  constanciaDePrecio,
  exigirElPermiso,
  precioActual,
  renglonesDeLaTarifa,
  type SalidaDePrecio,
} from "./precio-en-tx";
import { traducirErrores } from "./traducir";
import { conElTipoVendido } from "./tipo-de-la-noche";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeCopiarPrecioPactado = Readonly<{
  id: string;
  estadiaId: string;
  /** La noche cuyo precio se copia a las noches sin precio. */
  noche: string;
  /** La tarifa vigente contra la que se compara un precio que no salió de la tarifa; sin ella, copiarlo exige el permiso de ajustar. */
  tarifaId?: string | undefined;
}>;

/**
 * El precio de la reserva se copia sin más si salió de la tarifa. Si no (a mano, promoción o una copia), recepción puede solo cuando en cada noche agregada no es MENOR que la tarifa vigente
 * (dueño, 22/12/2026); menor, o sin tarifa con qué comparar, exige `estadias.ajustar_precio`.
 */
async function autorizarElPrecioDeLaReserva(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeReservas,
  dato: Readonly<{
    estadia: Estadia;
    origen: readonly Renglon[];
    libres: readonly FechaCivil[];
    tarifaId: string | undefined;
  }>,
): Promise<R<null>> {
  if (dato.origen.every((r) => r.origen === "TARIFA")) return ok(null);
  if (dato.tarifaId !== undefined) {
    const tarifa = await renglonesDeLaTarifa(
      tx,
      contexto,
      dependencias.reglas,
      dato.estadia,
      dato.tarifaId,
      new Set(dato.libres),
    );
    if (!tarifa.ok && tarifa.error !== "SIN_VALOR") return tarifa;
    if (tarifa.ok) {
      const importes = dato.origen.map((r) => r.importe);
      const alcanza = dato.libres.every((noche) => {
        const deLaNoche = tarifa.valor.filter((r) => r.noche === noche).map((r) => r.importe);
        return deLaNoche.length > 0 && !sumaMenorQue(importes, deLaNoche);
      });
      if (alcanza) return ok(null);
    }
  }
  const puede = await exigirElPermiso(tx, contexto, dependencias.reglas, "estadias.ajustar_precio");
  return puede.ok ? ok(null) : puede;
}

/**
 * Agregar las noches sin precio al precio YA PACTADO de otra noche de la estadía (guard `estadias.pactar_precio`; D2 del dueño), con la regla de `autorizarElPrecioDeLaReserva`. La otra opción
 * de recepción es pactar a la tarifa vigente (`pactarPrecio`). Una noche regalada no se copia; un concepto incluido (en cero) se copia como incluido (SUPUESTO DEC-RES-076) y uno que la tarifa cobra 0
 * conserva su origen de tarifa (DEC-RES-079). Misma repetición y concurrencia que pactar.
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
    const { tarifaId } = entrada;
    if (tarifaId !== undefined && (typeof tarifaId !== "string" || !ES_UUID.test(tarifaId))) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const huella = huellaDeComando(
      "COPIAR",
      [entrada.estadiaId, entrada.noche, tarifaId?.toLowerCase() ?? null],
      [],
    );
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
          if (!seCopiaElPrecioDeLaNoche(origen)) {
            return err("NOCHE_SIN_PRECIO_DE_ORIGEN");
          }
          const libres = nochesSinPrecio(
            estadia.entrada as FechaCivil,
            estadia.salida as FechaCivil,
            vigentes.map((r) => r.noche),
          );
          if (libres.length === 0) return err("SIN_NOCHES_SIN_PRECIO");
          const puede = await autorizarElPrecioDeLaReserva(tx, contexto, dependencias, {
            estadia,
            origen,
            libres,
            tarifaId: tarifaId?.toLowerCase(),
          });
          if (!puede.ok) return puede;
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
          const copiados = libres.flatMap((noche) =>
            origen.map((r) => {
              // La tarifa, el valor y el origen del precio son los de la noche de origen: no se vuelve a cotizar.
              const deTarifa = alCopiarSigueSiendoDeTarifa(r);
              return {
                noche,
                productoId: r.productoId,
                clave: r.clave,
                cantidad: r.cantidad,
                importe: r.importe,
                origen: deTarifa ? ("TARIFA" as const) : ("PACTADO" as const),
                tarifaId: deTarifa ? r.tarifaId : null,
                valorId: deTarifa ? r.valorId : null,
                origenDelPrecio: deTarifa ? r.origenDelPrecio : null,
                motivoDeCortesia: null,
                noDormidaPorPactoId: null,
                // La copia es la misma venta: conserva su tipo; si la noche de origen no lo tiene, el de la habitación de la noche nueva.
                tipoVendidoId: r.tipoVendidoId,
              };
            }),
          );
          await tx.renglonesPactados.insertarRenglones(
            contexto.empresaId,
            estadia,
            pactoId,
            await conElTipoVendido(tx, contexto, estadia.id, copiados),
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
