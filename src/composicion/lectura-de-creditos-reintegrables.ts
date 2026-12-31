import type { DeclaracionDeCaso } from "../capacidades/permisos/declaracion";
import { exigirAcciones } from "../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../contexto/contexto";
import { crearDirectorioDePartes } from "../modulos/clientes/publico";
import {
  esCreditoReintegrable,
  tipoDeCreditoDelOrigen,
  type TipoDeCredito,
} from "../modulos/compras/publico";
import { creditosAbiertos } from "../modulos/saldos_de_partes/publico";
import { importeATexto } from "../primitivas/dinero/importe";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import type {
  DependenciasDeLecturasDeCuentas,
  ErrorDeLecturaDeCuentas,
} from "./tipos-de-lecturas-de-cuentas";

/**
 * Los saldos a favor de un proveedor que se pueden REINTEGRAR (Compras CP-4a): lo que el proveedor puede devolver. Sale del libro con la MISMA regla que el caso de uso (`esCreditoReintegrable`: anticipo y excedente de un pago,
 * nota de crédito sin aplicar y ajuste manual a favor; nunca una retención), así que la lectura no ofrece lo que el caso de uso rechazaría. Solo lo que tiene algo abierto, del más antiguo al más nuevo (la propuesta de la
 * pantalla), con lo abierto como texto decimal en pesos. Guard `comprobantes_de_proveedor.pagar` y alcance sobre TODAS las sucursales, como el resto de las lecturas de la cuenta (DEC-COM-079); un proveedor que no existe, que
 * es de otra empresa o que no es proveedor sale `null`. Chequeo: `test/integracion/compras-reintegro-lectura.test.ts`.
 */
export const DECLARACIONES_DE_LECTURA_DE_CREDITOS_REINTEGRABLES = {
  creditosReintegrablesDelProveedor: { accion: "comprobantes_de_proveedor.pagar" },
} as const satisfies Record<string, DeclaracionDeCaso>;

export type CreditoReintegrable = Readonly<{
  /** De dónde sale: con `id` y `orden` es lo que se manda para reintegrarlo. */
  tipo: TipoDeCredito;
  id: string;
  orden: number;
  /** La fecha (Argentina, `AAAA-MM-DD`) en que se asentó. */
  fecha: string;
  /** Lo que tenía al nacer y lo que le queda abierto (texto decimal en pesos). */
  importe: string;
  abierto: string;
}>;

export type ListaDeCreditosReintegrables = Readonly<{
  proveedorId: string;
  creditos: readonly CreditoReintegrable[];
}>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const directorio = crearDirectorioDePartes();

export function crearLecturaDeCreditosReintegrables(d: DependenciasDeLecturasDeCuentas) {
  return {
    creditosReintegrablesDelProveedor(
      contexto: ContextoOperativo,
      entrada: Readonly<{ proveedorId: string }>,
    ): Promise<Resultado<ListaDeCreditosReintegrables | null, ErrorDeLecturaDeCuentas>> {
      if (!UUID.test(entrada.proveedorId)) return Promise.resolve(err("IDENTIFICADOR_INVALIDO"));
      return d.transacciones.ejecutar(
        { contexto, aislamiento: "serializable", soloLectura: true },
        async (
          tx,
        ): Promise<Resultado<ListaDeCreditosReintegrables | null, ErrorDeLecturaDeCuentas>> => {
          const permiso = await exigirAcciones(d.reglas, ["comprobantes_de_proveedor.pagar"], () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          if ((await tx.autorizacion.sucursalesDelActor(contexto)) !== "TODAS") {
            return err("SUCURSAL_FUERA_DE_ALCANCE");
          }
          const proveedor = await directorio.parteParaOperacion(
            tx,
            contexto.empresaId,
            entrada.proveedorId,
            "PROVEEDOR",
          );
          if (!proveedor.ok) return ok(null);
          const creditos: CreditoReintegrable[] = [];
          for (const c of await creditosAbiertos(tx, contexto, proveedor.valor.id, "A_PAGAR")) {
            if (c.pendiente.unidades <= 0n) continue;
            const asiento = await tx.asientos.obtener(contexto.empresaId, c.asientoId);
            if (asiento === null || !esCreditoReintegrable(asiento)) continue;
            const tipo = tipoDeCreditoDelOrigen(asiento.origenTipo);
            if (tipo === null) continue;
            creditos.push({
              tipo,
              id: asiento.origenId,
              orden: asiento.origenOrden,
              fecha: asiento.fechaNegocio,
              importe: importeATexto(c.tope),
              abierto: importeATexto(c.pendiente),
            });
          }
          // Del más antiguo al más nuevo (la propuesta de la pantalla), con un desempate fijo.
          creditos.sort((a, b) =>
            a.fecha !== b.fecha
              ? a.fecha < b.fecha
                ? -1
                : 1
              : `${a.tipo}/${a.id}/${String(a.orden).padStart(4, "0")}` <
                  `${b.tipo}/${b.id}/${String(b.orden).padStart(4, "0")}`
                ? -1
                : 1,
          );
          return ok({ proveedorId: proveedor.valor.id, creditos });
        },
      );
    },
  };
}
