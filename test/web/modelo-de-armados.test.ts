import { describe, expect, it } from "vitest";
import {
  armarLosArmados,
  resumenDelArmado,
  type DatosDeLosArmados,
} from "../../apps/web/ui/plantillas/reservas/modelo-de-armados";
import { armarLasHabitaciones } from "../../apps/web/ui/plantillas/reservas/modelo-de-habitaciones";
import type {
  HabitacionDeLaLista,
  OfertasDeLaPantalla,
} from "../../apps/web/ui/plantillas/reservas/modelo-de-reservas";

/**
 * El modelo de «Armados» y del botón «Armados» de «Habitaciones» (maqueta v3 del dueño, DEC-RES-040): qué renglón ve cada armado, qué botones salen según las acciones de la persona, las camas que
 * se ofrecen en cada ventana y qué armados dice admitir cada habitación. Previene: un botón ofrecido sin la acción, un «1 plazas», un resumen con un tramo vacío, una cama desactivada que se pierde
 * en silencio al guardar y un botón «Armados» en una habitación dada de baja o sin poder leer los armados.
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
const TODAS = Object.fromEntries(Object.keys(SIN).map((k) => [k, true])) as OfertasDeLaPantalla;

const DATOS: DatosDeLosArmados = {
  camas: [
    { id: "c1", nombre: "Twin", descripcion: "2 camas individuales", activa: true },
    { id: "c2", nombre: "Matrimonial", descripcion: "1 cama de dos plazas", activa: true },
    { id: "c3", nombre: "Cuna", descripcion: "Cuna de viaje", activa: false },
  ],
  armados: [
    {
      id: "a1",
      nombre: "Doble twin",
      plazas: 2,
      activo: true,
      version: 4,
      camas: [{ id: "c1", nombre: "Twin", descripcion: "2 camas individuales" }],
      habitaciones: 3,
    },
    {
      id: "a2",
      nombre: "Single",
      plazas: 1,
      activo: false,
      version: 2,
      camas: [],
      habitaciones: 1,
    },
  ],
};

describe("lista de armados", () => {
  it("cada fila dice sus plazas, sus camas y cuántas habitaciones lo admiten, con los singulares", () => {
    const lista = armarLosArmados(DATOS, TODAS);
    expect(lista.filas.map((f) => f.resumen)).toEqual([
      "2 plazas · Twin · 3 habitaciones lo admiten",
      "1 plaza · 1 habitación lo admite",
    ]);
    expect(lista.filas.map((f) => f.nombre)).toEqual(["Doble twin", "Single"]);
  });

  it("el resumen no deja un tramo vacío cuando el armado no ofrece camas, y junta los nombres con coma", () => {
    const [a, b] = DATOS.armados;
    if (a === undefined || b === undefined) throw new Error("faltan datos");
    expect(resumenDelArmado(b)).not.toMatch(/·\s+·/);
    const dos = {
      ...a,
      camas: [
        { id: "c1", nombre: "Twin", descripcion: "x" },
        { id: "c2", nombre: "Matrimonial", descripcion: "y" },
      ],
    };
    expect(resumenDelArmado(dos)).toBe("2 plazas · Twin, Matrimonial · 3 habitaciones lo admiten");
  });

  it("cada botón sale solo con su oferta; sin ninguna, la lista se ve sin botones", () => {
    const sin = armarLosArmados(DATOS, SIN);
    expect(sin.agregar).toBeNull();
    expect(sin.filas.map((f) => f.editar)).toEqual([null, null]);
    const crea = armarLosArmados(DATOS, { ...SIN, crearArmado: true });
    expect(crea.agregar).toMatchObject({
      texto: "Agregar armado",
      titulo: "Armado",
      conCamas: false,
    });
    const editaYCrea = armarLosArmados(DATOS, { ...SIN, crearArmado: true, editarArmado: true });
    expect(editaYCrea.agregar?.conCamas).toBe(true);
    expect(editaYCrea.filas[0]?.editar).toMatchObject({
      texto: "Editar",
      titulo: "Armado",
      nombre: "Doble twin",
    });
  });

  it("todo lo que no es exactamente true cierra", () => {
    const rara = { ...SIN, crearArmado: "si", editarArmado: 1 } as unknown as OfertasDeLaPantalla;
    const lista = armarLosArmados(DATOS, rara);
    expect(lista.agregar).toBeNull();
    expect(lista.filas.map((f) => f.editar)).toEqual([null, null]);
  });

  it("el interruptor «Activo» muestra el estado real y solo se mueve con la acción que corresponde", () => {
    const soloDesactivar = armarLosArmados(DATOS, { ...SIN, desactivarArmado: true });
    expect(soloDesactivar.filas.map((f) => f.activo)).toEqual([
      { etiqueta: "Activo", marcada: true, apagada: false },
      { etiqueta: "Activo", marcada: false, apagada: true },
    ]);
    const soloReactivar = armarLosArmados(DATOS, { ...SIN, reactivarArmado: true });
    expect(soloReactivar.filas.map((f) => [f.activo.marcada, f.activo.apagada])).toEqual([
      [true, true],
      [false, false],
    ]);
  });

  it("las camas de la ventana: las activas del catálogo más las que ya ofrece aunque estén desactivadas", () => {
    const lista = armarLosArmados(
      {
        ...DATOS,
        armados: [
          {
            id: "a3",
            nombre: "Familiar",
            plazas: 4,
            activo: true,
            version: 1,
            camas: [{ id: "c3", nombre: "Cuna", descripcion: "Cuna de viaje" }],
            habitaciones: 0,
          },
        ],
      },
      TODAS,
    );
    expect(lista.filas[0]?.editar?.camas.map((c) => c.id)).toEqual(["c1", "c2", "c3"]);
    expect(lista.filas[0]?.editar?.camasElegidas).toEqual(["c3"]);
    expect(lista.agregar?.camas).toEqual([
      { id: "c1", etiqueta: "Twin · 2 camas individuales" },
      { id: "c2", etiqueta: "Matrimonial · 1 cama de dos plazas" },
    ]);
  });
});

const habitacion = (
  id: string,
  cambios: Partial<HabitacionDeLaLista> = {},
): HabitacionDeLaLista => ({
  id,
  nombre: `Hab ${id}`,
  horaEntrada: "14:00",
  horaSalida: "10:00",
  version: 1,
  dadaDeBaja: false,
  bajaProgramada: null,
  tipo: { id: "t1", nombre: "Doble" },
  proximoTipo: null,
  ...cambios,
});

describe("el botón «Armados» de cada habitación", () => {
  const armados = {
    armados: [
      { id: "a1", nombre: "Doble twin", plazas: 2, activo: true },
      { id: "a2", nombre: "Single", plazas: 1, activo: true },
      { id: "a3", nombre: "Viejo", plazas: 3, activo: false },
    ],
    admitidos: [
      { habitacionId: "h1", armadoId: "a1" },
      { habitacionId: "h1", armadoId: "a3" },
    ],
  };
  const datos = (cambios: Partial<{ armados: typeof armados | null }> = {}) => ({
    hoy: "2026-12-12",
    tipos: [{ id: "t1", nombre: "Doble", activo: true }],
    habitaciones: [habitacion("h1"), habitacion("h2"), habitacion("h3", { dadaDeBaja: true })],
    armados,
    ...cambios,
  });
  const EDITA = { ...SIN, editarHabitacion: true };

  it("cada habitación dice qué armados admite o «Sin armados»", () => {
    const lista = armarLasHabitaciones(datos(), SIN);
    expect(lista.filas.map((f) => f.armadosAdmitidos)).toEqual([
      "Doble twin, Viejo",
      "Sin armados",
      "Sin armados",
    ]);
  });

  it("el botón sale con la acción de editar la habitación y no en una dada de baja; abre con lo que admite", () => {
    const lista = armarLasHabitaciones(datos(), EDITA);
    expect(lista.filas.map((f) => f.armados !== null)).toEqual([true, true, false]);
    expect(lista.filas[0]?.armados).toEqual({
      texto: "Armados",
      titulo: "Armados de la habitación · Hab h1",
      grupo: "Armados que admite",
      opciones: [
        { id: "a1", etiqueta: "Doble twin · 2 plazas" },
        { id: "a2", etiqueta: "Single · 1 plaza" },
        { id: "a3", etiqueta: "Viejo · 3 plazas" },
      ],
      elegidos: ["a1", "a3"],
    });
    // Un armado desactivado solo se ofrece donde la habitación ya lo admite.
    expect(lista.filas[1]?.armados?.opciones.map((o) => o.id)).toEqual(["a1", "a2"]);
  });

  it("sin la acción de editar no hay botón, aunque se vean los armados", () => {
    const lista = armarLasHabitaciones(datos(), SIN);
    expect(lista.filas.map((f) => f.armados)).toEqual([null, null, null]);
  });

  it("si no se pudieron leer los armados (sin permiso) la lista se ve igual, sin ellos y sin el botón", () => {
    for (const sinArmados of [null, undefined]) {
      const lista = armarLasHabitaciones({ ...datos(), armados: sinArmados }, EDITA);
      expect(lista.filas.map((f) => [f.armadosAdmitidos, f.armados])).toEqual([
        [null, null],
        [null, null],
        [null, null],
      ]);
    }
  });
});
