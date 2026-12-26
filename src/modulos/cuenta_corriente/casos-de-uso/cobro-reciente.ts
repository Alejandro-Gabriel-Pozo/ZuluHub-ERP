import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  importeAJson,
  importeCero,
  sumar,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { esUuidCanonico, sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { estadoDeCuenta } from "../../saldos_de_partes/publico";
import { ORIGEN_DE_LA_COBRANZA_DE_VENTA } from "../dominio/cargo-de-venta";
import { ORIGEN_DE_LA_COBRANZA_A_CUENTA } from "../dominio/cobranza-a-cuenta";
import type { TxDeCobranzaACuenta } from "./cobranza-a-cuenta";
import { DECLARACIONES_DE_LECTURAS_DE_COBRAR_DEUDA } from "./declaraciones-de-cobranza-a-cuenta";
import type { DependenciasDeCobrarDeuda } from "./lecturas-de-cobrar-deuda";

/**
 * El aviso de «a este cliente ya se le cobró hace un momento» (DEC-CCL-034): el cobro MÁS RECIENTE de los últimos 10 minutos en la cuenta del cliente, entre los que quien mira puede ver (todos sus
 * centros dentro de sus sucursales; uno anulado no cuenta). Los minutos los calcula el servidor, completos (piso). Solo avisa: no decide nada del cobro. Solo lectura.
 */
export const VENTANA_DEL_COBRO_RECIENTE_EN_MINUTOS = 10;

const UN_MINUTO_EN_MS = 60_000;

export type CobroReciente = Readonly<{
  cobro: Readonly<{ importe: ImporteJson; minutos: number }> | null;
}>;

export type ErrorAlBuscarElCobroReciente =
  "CLIENTE_NO_ENCONTRADO" | MotivoDeRechazo | ErrorDePersistencia;

const ORIGENES_DE_COBRO: ReadonlySet<string> = new Set([
  ORIGEN_DE_LA_COBRANZA_A_CUENTA,
  ORIGEN_DE_LA_COBRANZA_DE_VENTA,
]);

export function armarCobroReciente<Tx extends TxDeCobranzaACuenta>(
  d: DependenciasDeCobrarDeuda<Tx>,
) {
  return async function cobroReciente(
    contexto: ContextoOperativo,
    entrada: Readonly<{ clienteId: string }>,
  ): Promise<Resultado<CobroReciente, ErrorAlBuscarElCobroReciente>> {
    if (!esUuidCanonico(entrada.clienteId)) return err("CLIENTE_NO_ENCONTRADO");
    return d.transacciones.ejecutar(
      { contexto, aislamiento: "read committed", soloLectura: true },
      async (tx): Promise<Resultado<CobroReciente, "CLIENTE_NO_ENCONTRADO" | MotivoDeRechazo>> => {
        const permiso = await exigirAccion(
          d.reglas,
          DECLARACIONES_DE_LECTURAS_DE_COBRAR_DEUDA.cobroReciente.accion,
          () => tx.autorizacion.delActor(contexto),
        );
        if (!permiso.ok) return permiso;
        const empresa = contexto.empresaId;
        if ((await tx.partes.obtener(empresa, entrada.clienteId)) === null) {
          return err("CLIENTE_NO_ENCONTRADO");
        }
        const lineas = await estadoDeCuenta(tx, contexto, entrada.clienteId, "A_COBRAR");
        const anulados = new Set(lineas.map((l) => l.anulaA));
        const desde =
          contexto.ahora.getTime() - VENTANA_DEL_COBRO_RECIENTE_EN_MINUTOS * UN_MINUTO_EN_MS;
        const recientes = lineas
          .filter(
            (l) =>
              l.naturaleza === "ORIGINAL" &&
              !anulados.has(l.asientoId) &&
              l.importe.unidades < 0n &&
              ORIGENES_DE_COBRO.has(l.origenTipo) &&
              l.registradoEn.getTime() >= desde,
          )
          .sort((a, b) => b.registradoEn.getTime() - a.registradoEn.getTime());
        const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
        // Un cobro puede tener dos asientos (lo imputado y lo que quedó a favor): se juntan por origen.
        const porCobro = new Map<string, { visible: boolean; total: typeof cero; momento: Date }>();
        const cero = importeCero(ARS);
        for (const l of recientes) {
          const centros = await tx.asientos.distribucionDe(empresa, l.asientoId);
          const visible = centros.every(
            (r) =>
              r.centroDeCosto === null || exigirSucursal(alcance, sucursalId(r.centroDeCosto)).ok,
          );
          const antes = porCobro.get(l.origenId) ?? {
            visible: true,
            total: cero,
            momento: l.registradoEn,
          };
          porCobro.set(l.origenId, {
            visible: antes.visible && visible,
            total: sumar(antes.total, { ...l.importe, unidades: -l.importe.unidades }),
            momento: antes.momento,
          });
        }
        // El orden de inserción es del más nuevo al más viejo: el primero que se puede ver es el más reciente.
        const ultimo = [...porCobro.values()].find((c) => c.visible);
        if (ultimo === undefined) return ok({ cobro: null });
        const transcurrido = contexto.ahora.getTime() - ultimo.momento.getTime();
        return ok({
          cobro: {
            importe: importeAJson(ultimo.total),
            minutos: Math.max(0, Math.floor(transcurrido / UN_MINUTO_EN_MS)),
          },
        });
      },
    );
  };
}
