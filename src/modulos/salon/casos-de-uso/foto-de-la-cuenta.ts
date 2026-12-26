import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  importeAJson,
  importeATexto,
  importeDesdeTexto,
  restar,
  sumar,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { detalleDeCocinaDeConjunto, type FotoDePrecuenta } from "../../comandas/publico";
import {
  calcularLasLineas,
  cuentaPorId,
  lineasDeCuenta,
  type Cuenta,
  type HabitacionDelTicket,
} from "../../ventas/publico";
import { claseDeCuenta, rotuloDeLaCuenta, type ClaseDeCuenta } from "./cuenta-de-mesa";
import type { TxDeSalon } from "./contrato";
import type { ErrorDeSalon } from "./errores";

/** Las cuentas que entran en el papel: la pedida o, si es la de una mesa dividida (la madre), cada una de sus partes que no se anuló. */
export async function cuentasDelPapel(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  cuenta: Cuenta,
  clase: ClaseDeCuenta,
): Promise<readonly Readonly<{ cuenta: Cuenta; titulo: string | null }>[]> {
  if (clase.clase !== "RESERVA_DE_DIVISION") return [{ cuenta, titulo: null }];
  const { empresaId } = contexto;
  const division = await tx.unionesYDivisiones.divisionPorMadre(empresaId, cuenta.id);
  if (division === null) return [];
  const partes = await tx.unionesYDivisiones.partesDeDivision(empresaId, division.id);
  const hijas: { cuenta: Cuenta; titulo: string | null }[] = [];
  for (const parte of [...partes].sort((a, b) => a.numero - b.numero)) {
    const hija = await cuentaPorId(tx, empresaId, parte.cuentaId);
    // Cobrada y después anulado su ticket: esa plata se devolvió y la cuenta no se vuelve a cobrar; no es ni deuda ni pago (DEC-VEN-154).
    const anulada =
      hija?.estado === "CERRADA" &&
      (await tx.tickets.obtenerPorCuenta(empresaId, hija.id))?.estado === "ANULADO";
    if (hija !== null && hija.estado !== "ANULADA" && !anulada) {
      hijas.push({ cuenta: hija, titulo: hija.etiqueta });
    }
  }
  return hijas;
}

/** El número de la habitación a la que se cargó una parte. Sin quien lo diga, o sin la estadía, no sale un papel a medias. */
async function habitacionDe(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  habitaciones: HabitacionDelTicket<TxDeSalon> | undefined,
  estadiaId: string,
): Promise<string> {
  const datos = await habitaciones?.datosEnTx(tx, contexto, estadiaId);
  if (datos === undefined || datos === null) {
    throw new Error("la venta cargada a una habitación no tiene su habitación");
  }
  return datos.habitacion;
}

/**
 * Lo que dice la precuenta de una cuenta HOY. El total de cada cuenta sale de `calcularLasLineas`, la MISMA cuenta que usa el cierre del ticket: la
 * precuenta y el ticket no pueden dar distinto. «Pagado» son las partes ya cobradas de una mesa dividida; las cargadas a la cuenta de un cliente y no
 * cobradas van aparte (DEC-VEN-157), igual que las cargadas a una habitación (DEC-VEN-162). Lo que no se cobró ni se cargó falta pagar: el papel siempre cierra.
 */
export async function fotoDeLaCuenta(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  cuenta: Cuenta,
  habitaciones: HabitacionDelTicket<TxDeSalon> | undefined,
): Promise<Resultado<FotoDePrecuenta, ErrorDeSalon>> {
  const { empresaId } = contexto;
  const clase = await claseDeCuenta(tx, contexto, cuenta);
  // El rótulo es el de la mesa: para la madre de una división, como la cuenta de la mesa.
  const rotulo = await rotuloDeLaCuenta(
    tx,
    contexto,
    cuenta,
    clase.clase === "RESERVA_DE_DIVISION" ? { clase: "MESA", mesaId: clase.mesaId } : clase,
  );
  if (!rotulo.ok) return rotulo;

  let total = importeDesdeTexto(ARS, "0");
  let pagado = importeDesdeTexto(ARS, "0");
  let aCuenta = importeDesdeTexto(ARS, "0");
  const porHabitacion = new Map<string, ReturnType<typeof importeDesdeTexto>>();
  const partes: FotoDePrecuenta["partes"][number][] = [];
  for (const { cuenta: c, titulo } of await cuentasDelPapel(tx, contexto, cuenta, clase)) {
    const vigentes = (await lineasDeCuenta(tx, empresaId, c.id)).filter(
      (l) => l.estado === "VIGENTE",
    );
    if (vigentes.length === 0) continue;
    const combos = await tx.lineasDeConjunto.deLasLineas(
      empresaId,
      vigentes.map((l) => l.id),
    );
    const calculado = calcularLasLineas(vigentes);
    total = sumar(total, calculado.total);
    if (c.estado === "CERRADA") {
      const ticket = await tx.tickets.obtenerPorCuenta(empresaId, c.id);
      if (ticket !== null && ticket.cargadoAEstadiaId !== null) {
        const numero = await habitacionDe(tx, contexto, habitaciones, ticket.cargadoAEstadiaId);
        const hasta = porHabitacion.get(numero) ?? importeDesdeTexto(ARS, "0");
        porHabitacion.set(numero, sumar(hasta, calculado.total));
      } else if (ticket?.estado === "COBRADO" || ticket?.estado === "CORTESIA") {
        pagado = sumar(pagado, calculado.total);
      } else if (ticket !== null && ticket.cargadoAParteId !== null) {
        aCuenta = sumar(aCuenta, calculado.total);
      }
    }
    partes.push({
      titulo,
      lineas: vigentes.map((l) => {
        const combo = combos.get(l.id);
        const importe = calculado.renglones.find((r) => r.id === l.id);
        if (importe === undefined) throw new Error("la línea no tiene importe calculado");
        return {
          cantidad: l.cantidad,
          unidadDeVenta: l.unidadDeVenta,
          descripcion: l.descripcion,
          detalle:
            combo === undefined
              ? [
                  ...(l.varianteNombre === null ? [] : [l.varianteNombre]),
                  ...l.opciones.map((o) => o.nombre),
                ]
              : detalleDeCocinaDeConjunto(
                  combo.unidades.map((u) => ({
                    nombreDeCocina: null,
                    descripcion: u.descripcion,
                    medida: u.variante?.nombre ?? null,
                    opciones: u.opciones.map((o) => o.nombre),
                  })),
                ),
          // La parte de un plato compartido tiene importe fijo: «precio por unidad» no le corresponde.
          precioUnitario:
            l.importeFijo !== null || /^1(\.0+)?$/.test(l.cantidad) ? null : l.precioUnitario,
          importe: importeAJson(importe.importe).monto,
        };
      }),
    });
  }
  const aHabitaciones = [...porHabitacion].sort(([a], [b]) => a.localeCompare(b, "es-AR"));
  let falta = restar(restar(total, pagado), aCuenta);
  for (const [, importe] of aHabitaciones) falta = restar(falta, importe);
  return ok({
    // El papel de una parte dice cuál es («Mesa 22 · Cuenta 1») (DEC-VEN-153).
    rotulo:
      clase.clase === "HIJA" && cuenta.etiqueta !== null
        ? `${rotulo.valor} · ${cuenta.etiqueta}`
        : rotulo.valor,
    atendidaPor: cuenta.abiertaPor,
    partes,
    total: importeATexto(total),
    pagado: importeATexto(pagado),
    falta: importeATexto(falta),
    ...(aCuenta.unidades === 0n ? {} : { aCuenta: importeATexto(aCuenta) }),
    ...(aHabitaciones.length === 0
      ? {}
      : {
          aHabitaciones: aHabitaciones.map(([habitacion, importe]) => ({
            habitacion,
            importe: importeATexto(importe),
          })),
        }),
  });
}
