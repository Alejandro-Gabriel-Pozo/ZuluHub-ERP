import { describe, expect, it } from "vitest";
import {
  armarElFormularioDeReserva,
  avisoDeCargarReserva,
  type DatosDeCargarReserva,
} from "../../apps/web/ui/plantillas/reservas/modelo-de-cargar-reserva";

/**
 * El modelo de «Cargar reserva» (maqueta v1, DEC-RES-043): el formulario sale solo con la oferta y con una habitación que admita algún armado; cada habitación lista solo los armados que ADMITE, con el
 * nombre real del tipo y del armado; las camas, las que ofrece cada armado; los textos son los aprobados. Previene: un formulario para quien el servidor va a rechazar, un producto de otra habitación.
 */
const DATOS: DatosDeCargarReserva = {
  hoy: "2026-12-12",
  maximoDeHabitaciones: 20,
  faltaAsignarArmado: false,
  habitaciones: [
    {
      id: "h101",
      nombre: "101",
      tipo: "Estándar",
      productos: [
        {
          id: "a1",
          nombre: "Single",
          plazas: 1,
          camas: [{ id: "c1", nombre: "Single", descripcion: "1 cama individual" }],
        },
        {
          id: "a2",
          nombre: "Doble",
          plazas: 2,
          camas: [
            { id: "c2", nombre: "Doble twin", descripcion: "2 camas individuales" },
            { id: "c3", nombre: "Doble matrimonial", descripcion: "1 cama matrimonial" },
          ],
        },
      ],
    },
    {
      id: "h102",
      nombre: "102",
      tipo: "Estándar",
      productos: [{ id: "a2", nombre: "Doble", plazas: 2, camas: [] }],
    },
    { id: "h103", nombre: "103", tipo: "Estándar", productos: [] },
  ],
};

describe("armarElFormularioDeReserva", () => {
  it("sin la oferta (o con algo que no es exactamente true) no sale nada", () => {
    expect(armarElFormularioDeReserva(DATOS, {})).toBeNull();
    expect(armarElFormularioDeReserva(DATOS, { crearReserva: false })).toBeNull();
    expect(
      armarElFormularioDeReserva(DATOS, { crearReserva: "true" as unknown as boolean }),
    ).toBeNull();
  });

  it("si falta asignar un armado lo dice, con el texto aprobado y solo a quien puede cargar", () => {
    const sinArmado = { ...DATOS, habitaciones: [], faltaAsignarArmado: true };
    expect(avisoDeCargarReserva(sinArmado, { crearReserva: true })).toBe(
      "Ninguna habitación tiene un armado asignado.",
    );
    expect(avisoDeCargarReserva(sinArmado, {})).toBeNull();
    expect(avisoDeCargarReserva(DATOS, { crearReserva: true })).toBeNull();
  });

  it("sin una habitación que admita algún armado activo no sale nada", () => {
    expect(
      armarElFormularioDeReserva(
        { ...DATOS, habitaciones: [{ id: "h", nombre: "1", tipo: "T", productos: [] }] },
        { crearReserva: true },
      ),
    ).toBeNull();
    expect(
      armarElFormularioDeReserva({ ...DATOS, habitaciones: [] }, { crearReserva: true }),
    ).toBeNull();
  });

  it("ofrece solo las habitaciones con armado y a cada una solo los que admite, con «Habitación {tipo} {armado}» y las camas de cada armado", () => {
    const f = armarElFormularioDeReserva(DATOS, { crearReserva: true });
    expect(f?.habitaciones.map((h) => h.etiqueta)).toEqual(["101 · Estándar", "102 · Estándar"]);
    expect(f?.habitaciones[0]?.productos.map((p) => p.etiqueta)).toEqual([
      "Habitación Estándar Single",
      "Habitación Estándar Doble",
    ]);
    expect(f?.habitaciones[1]?.productos.map((p) => p.etiqueta)).toEqual([
      "Habitación Estándar Doble",
    ]);
    expect(f?.habitaciones[0]?.productos[1]?.camas).toEqual([
      { id: "c2", etiqueta: "Doble twin (2 camas individuales)" },
      { id: "c3", etiqueta: "Doble matrimonial (1 cama matrimonial)" },
    ]);
    expect(f?.habitaciones[0]?.productos[1]?.plazas).toBe(2);
  });

  it("lleva el día de hoy, el tope y el Calendario como destino; el documento ofrece solo los tres tipos de la maqueta", () => {
    const f = armarElFormularioDeReserva(DATOS, { crearReserva: true });
    expect(f).toMatchObject({
      hoy: "2026-12-12",
      maximoDeHabitaciones: 20,
      rutaDelCalendario: "/reservas/calendario",
    });
    expect(f?.tiposDeDocumento).toEqual([
      { valor: "DNI", etiqueta: "DNI" },
      { valor: "CUIT", etiqueta: "CUIT" },
      { valor: "PASAPORTE", etiqueta: "Pasaporte" },
    ]);
  });

  it("los textos son los aprobados de la maqueta (los nuevos y los reusados)", () => {
    const t = armarElFormularioDeReserva(DATOS, { crearReserva: true })?.textos;
    expect(t).toEqual({
      huesped: "Huésped",
      titular: "Titular",
      telefono: "Teléfono",
      email: "Email",
      tipoDeDocumento: "Tipo de documento",
      numeroDeDocumento: "Número de documento",
      habitaciones: "Habitaciones",
      habitacionN: "Habitación {n}",
      habitacion: "Habitación",
      entrada: "Entrada",
      salida: "Salida",
      noche: "1 noche",
      noches: "{n} noches",
      producto: "Producto",
      cama: "Cama",
      adultos: "Adultos",
      menores: "Menores",
      importe: "Importe",
      ocupantes: "Ocupantes: {n}. Plazas: {m}.",
      agregar: "Agregar habitación",
      quitar: "Quitar",
      nota: "Nota",
      guardar: "Guardar",
      cancelar: "Cancelar",
      huespedYaSeAlojo: "Este huésped ya se alojó antes",
      sinElegir: "—",
    });
  });
});
