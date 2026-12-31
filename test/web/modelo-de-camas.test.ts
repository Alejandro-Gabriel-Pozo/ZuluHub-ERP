import { describe, expect, it } from "vitest";
import { armarLasCamas } from "../../apps/web/ui/plantillas/reservas/modelo-de-camas";
import type { OfertasDeLaPantalla } from "../../apps/web/ui/plantillas/reservas/modelo-de-reservas";

/**
 * El modelo de «Camas» (maqueta v3 del dueño, DEC-RES-040): qué renglón ve cada cama y qué botones salen según las acciones de la persona. Previene: un botón ofrecido sin la acción, un interruptor
 * «Activa» que se mueve sin la acción que corresponde y una lista que oculta el estado de las desactivadas.
 */

const SIN: OfertasDeLaPantalla = {
  habilitarConsumos: false,
  editarTiposDeEmpresa: false,
  crearTipo: false,
  editarTipo: false,
  desactivarTipo: false,
  reactivarTipo: false,
  crearHabitacion: false,
  editarHabitacion: false,
  darDeBajaHabitacion: false,
  reactivarHabitacion: false,
  crearBloqueo: false,
  levantarBloqueo: false,
  crearArmado: false,
  editarArmado: false,
  desactivarArmado: false,
  reactivarArmado: false,
  crearCama: false,
  editarCama: false,
  desactivarCama: false,
  reactivarCama: false,
  crearReserva: false,
  registrarEntrada: false,
  registrarSalida: false,
  noSePresento: false,
  cancelarEstadia: false,
  editarEstadia: false,
  crearCliente: false,
  verClientes: false,
  editarCliente: false,
  verCuenta: false,
  reprogramarEstadia: false,
  deshacerEstadia: false,
};
const DATOS = {
  camas: [
    { id: "c1", nombre: "Twin", descripcion: "2 camas individuales", activa: true, version: 3 },
    { id: "c2", nombre: "Cuna", descripcion: "Cuna de viaje", activa: false, version: 5 },
  ],
};

describe("lista de camas", () => {
  it("cada fila lleva su nombre, su descripción y su versión", () => {
    const lista = armarLasCamas(DATOS, SIN);
    expect(lista.filas.map((f) => [f.id, f.version, f.nombre, f.descripcion])).toEqual([
      ["c1", 3, "Twin", "2 camas individuales"],
      ["c2", 5, "Cuna", "Cuna de viaje"],
    ]);
  });

  it("sin ninguna acción la lista se ve sin botones y con el interruptor apagado", () => {
    const lista = armarLasCamas(DATOS, SIN);
    expect(lista.agregar).toBeNull();
    expect(lista.filas.map((f) => f.editar)).toEqual([null, null]);
    expect(lista.filas.map((f) => f.activa)).toEqual([
      { etiqueta: "Activa", marcada: true, apagada: true },
      { etiqueta: "Activa", marcada: false, apagada: true },
    ]);
  });

  it("cada botón sale solo con su oferta", () => {
    const lista = armarLasCamas(DATOS, { ...SIN, crearCama: true, editarCama: true });
    expect(lista.agregar).toEqual({ texto: "Agregar cama", titulo: "Cama" });
    expect(lista.filas[0]?.editar).toEqual({
      texto: "Editar",
      titulo: "Cama",
      nombre: "Twin",
      descripcion: "2 camas individuales",
    });
  });

  it("el interruptor se mueve con desactivar si está activa y con reactivar si no", () => {
    const desactiva = armarLasCamas(DATOS, { ...SIN, desactivarCama: true });
    expect(desactiva.filas.map((f) => f.activa.apagada)).toEqual([false, true]);
    const reactiva = armarLasCamas(DATOS, { ...SIN, reactivarCama: true });
    expect(reactiva.filas.map((f) => f.activa.apagada)).toEqual([true, false]);
  });

  it("todo lo que no es exactamente true cierra", () => {
    const rara = { ...SIN, crearCama: "si", editarCama: 1 } as unknown as OfertasDeLaPantalla;
    const lista = armarLasCamas(DATOS, rara);
    expect(lista.agregar).toBeNull();
    expect(lista.filas.map((f) => f.editar)).toEqual([null, null]);
  });
});
