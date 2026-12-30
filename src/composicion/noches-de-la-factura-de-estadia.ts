import type { ContextoOperativo } from "../contexto/contexto";
import { importeDesdeTexto } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto, type FechaCivil } from "../primitivas/tiempo/fecha-civil";
import { nombreDeTipoDeHabitacionDesdeTexto } from "../primitivas/texto/nombre-de-tipo-de-habitacion";
import type { NocheDeAlojamiento } from "../modulos/fiscal/publico";
import {
  habitacionPorNocheEnTx,
  type CargosAFacturar,
  type OrigenDelTipoFacturado,
} from "../modulos/reservas/publico";
import type { TxDeApp } from "./conexiones";
import type {
  EntradaDeFacturaDeEstadia,
  ErrorDeFacturaDeEstadia,
} from "./factura-de-estadia-tipos";

const INCLUIDAS: ReadonlySet<string | null> = new Set(["INCLUIDO", "MENOR_INCLUIDO"]);

export const fecha = (texto: string): FechaCivil | null => {
  const r = fechaCivilDesdeTexto(texto);
  return r.ok ? r.valor : null;
};

export type NocheElegida = Readonly<{
  noche: string;
  origenDelTipo: OrigenDelTipoFacturado;
  cargoIds: readonly string[];
}>;

/** Las noches elegidas, armadas como las pide fiscal, con los productos de la cuenta y la habitación de cada una. */
export async function armarNochesDeLaEstadia(
  tx: TxDeApp,
  contexto: ContextoOperativo,
  entrada: Pick<EntradaDeFacturaDeEstadia, "estadiaId" | "sucursalId" | "noches" | "tiposElegidos">,
  cuenta: CargosAFacturar,
): Promise<
  Resultado<
    Readonly<{ noches: readonly NocheDeAlojamiento[]; elegidas: readonly NocheElegida[] }>,
    ErrorDeFacturaDeEstadia
  >
> {
  const fechas = [...entrada.noches].sort();
  const habitaciones = await habitacionPorNocheEnTx(tx, contexto, {
    estadiaId: entrada.estadiaId,
    sucursalId: entrada.sucursalId,
    noches: fechas,
  });
  if (habitaciones === null) return err("ESTADIA_SIN_CUENTA");
  const noches: NocheDeAlojamiento[] = [];
  const elegidas: NocheElegida[] = [];
  for (const [indice, noche] of fechas.entries()) {
    const cargos = cuenta.pendientes.filter((c) => c.origen !== "CONSUMO" && c.noche === noche);
    const dia = fecha(noche);
    if (cargos.length === 0 || dia === null) return err("CARGOS_NO_PENDIENTES");
    let elegido: string | null = null;
    const escrito = entrada.tiposElegidos?.[noche];
    if (escrito !== undefined) {
      const nombre = nombreDeTipoDeHabitacionDesdeTexto(escrito);
      if (!nombre.ok) return err("NOMBRE_DEL_TIPO_INVALIDO");
      elegido = nombre.valor;
    }
    const conceptos = [];
    for (const c of cargos) {
      const producto =
        c.productoId === null ? null : await tx.productos.obtener(contexto.empresaId, c.productoId);
      if (producto === null) return err("DATO_DE_FACTURA_INVALIDO");
      conceptos.push({
        nombre: producto.nombre,
        importe: importeDesdeTexto(ARS, c.importe),
        alicuota: producto.alicuota as NocheDeAlojamiento["conceptos"][number]["alicuota"],
        incluido: INCLUIDAS.has(c.clave),
      });
    }
    const deLaHabitacion = habitaciones[indice]?.tipoDeLaHabitacion ?? null;
    noches.push({
      habitacionId: entrada.estadiaId,
      noche: dia,
      tipoVendido: habitaciones[indice]?.tipoVendido ?? null,
      tipoDeLaHabitacion: deLaHabitacion,
      tipoElegido: elegido,
      conceptos,
      noDormida: cargos.some((c) => c.origen === "NOCHE_NO_DORMIDA"),
      precioDeLista: null,
    });
    elegidas.push({
      noche,
      origenDelTipo:
        elegido !== null ? "ELEGIDO" : deLaHabitacion !== null ? "HABITACION" : "SIN_TIPO",
      cargoIds: cargos.map((c) => c.id),
    });
  }
  return ok({ noches, elegidas });
}
