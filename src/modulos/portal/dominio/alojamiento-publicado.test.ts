import { describe, expect, it } from "vitest";
import { armarAlojamiento } from "./alojamiento-publicado";

const base = {
  sucursales: [{ sucursalId: "s1", nombre: "Cerro", telefono: "299123456" }],
  tipos: [{ id: "t1", sucursalId: "s1", nombre: "Cabaña" }],
  capacidades: [
    { tipoId: "t1", vigenteDesde: "2026-01-01", plazas: 4 },
    { tipoId: "t1", vigenteDesde: "2027-02-01", plazas: 6 },
  ],
  habitaciones: [{ id: "h1", activaDesde: "2026-01-01", inactivaDesde: null }],
  asignaciones: [{ habitacionId: "h1", tipoId: "t1", vigenteDesde: "2026-01-01" }],
};

describe("alojamiento del sitio", () => {
  it("muestra la capacidad vigente ese día, no la futura", () => {
    expect(armarAlojamiento(base, "2027-01-31")[0]?.tipos).toEqual([
      { nombre: "Cabaña", plazas: 4 },
    ]);
    expect(armarAlojamiento(base, "2027-02-01")[0]?.tipos).toEqual([
      { nombre: "Cabaña", plazas: 6 },
    ]);
  });

  it("un tipo sin habitación activa ese día no sale; el día de la baja ya no está", () => {
    const baja = {
      ...base,
      habitaciones: [{ id: "h1", activaDesde: "2026-01-01", inactivaDesde: "2027-01-10" }],
    };
    expect(armarAlojamiento(baja, "2027-01-09")).toHaveLength(1);
    expect(armarAlojamiento(baja, "2027-01-10")).toEqual([]);
    expect(armarAlojamiento(base, "2025-12-31")).toEqual([]);
  });

  it("la habitación cuenta para el tipo que tiene hoy", () => {
    const movida = {
      ...base,
      asignaciones: [
        ...base.asignaciones,
        { habitacionId: "h1", tipoId: "t2", vigenteDesde: "2027-01-01" },
      ],
    };
    expect(armarAlojamiento(movida, "2027-01-02")).toEqual([]);
  });

  it("una sucursal sin tarjeta no se muestra", () => {
    expect(armarAlojamiento({ ...base, sucursales: [] }, "2027-01-02")).toEqual([]);
  });
});
