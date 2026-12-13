import { describe, expect, it } from "vitest";
import {
  armarLaReserva,
  type DatosDeLaReserva,
} from "../../apps/web/ui/plantillas/reservas/modelo-de-la-reserva";
import type { OfertasDeLaPantalla } from "../../apps/web/ui/plantillas/reservas/modelo-de-reservas";
import { rutaDeLaReserva } from "../../apps/web/ui/plantillas/reservas/rutas-de-reservas";

/**
 * El modelo de vista de «Reserva» (DEC-RES-046): el título con el número, los datos del huésped que existen, una tarjeta por habitación con su estado y qué botones lleva según el estado Y el permiso de
 * cada acción. Todo con textos del catálogo y sin ninguno inventado.
 * Previene: un botón que el estado no permite, uno sin el permiso de su acción, el documento de quien no es el titular, un importe en la pantalla y el motivo de una cancelada que se pierde.
 */
const TODAS: Partial<OfertasDeLaPantalla> = {
  registrarEntrada: true,
  registrarSalida: true,
  noSePresento: true,
  cancelarEstadia: true,
};
const habitacion = (h: Partial<DatosDeLaReserva["habitaciones"][number]>) => ({
  id: "e1",
  habitacion: "101",
  estado: "CONFIRMADA" as const,
  tipo: "Estándar Doble",
  armado: "Doble matrimonial",
  cama: null,
  entrada: "2026-12-12",
  salida: "2026-12-15",
  noches: 3,
  adultos: 2,
  menores: 0,
  motivoDeCancelacion: null,
  ...h,
});
const DATOS: DatosDeLaReserva = {
  id: "11111111-1111-4111-8111-111111111111",
  numero: 17,
  huesped: {
    titular: "Pérez, Ana",
    documentoTipo: "DNI",
    documentoNumero: "30123456",
    telefono: "+54 9 299 412-3456",
    email: "ana.perez@correo.com",
    nota: "Llegan tarde, después de las 22.",
  },
  habitaciones: [
    habitacion({}),
    habitacion({ id: "e2", habitacion: "102", estado: "EN_CASA", menores: 1 }),
    habitacion({ id: "e3", habitacion: "103", estado: "FINALIZADA", noches: 1 }),
    habitacion({
      id: "e4",
      habitacion: "201",
      estado: "CANCELADA",
      motivoDeCancelacion: "El huésped avisó que no viaja.",
    }),
    habitacion({ id: "e5", habitacion: "202", estado: "NO_SHOW" }),
  ],
};
const botonesDe = (ofertas: Partial<OfertasDeLaPantalla>, id: string) =>
  armarLaReserva(DATOS, ofertas)
    .habitaciones.tarjetas.find((t) => t.id === id)
    ?.botones.map((b) => b.accion);

describe("armarLaReserva", () => {
  it("el título lleva el número y el huésped muestra sus datos con los textos del catálogo", () => {
    const r = armarLaReserva(DATOS, TODAS);
    expect(r.titulo).toBe("Reserva N.º 17");
    expect(r.huesped.titulo).toBe("Huésped");
    expect(r.huesped.datos).toEqual([
      { rotulo: "Titular", valor: "Pérez, Ana" },
      { rotulo: "Documento", valor: "DNI 30123456" },
      { rotulo: "Teléfono", valor: "+54 9 299 412-3456" },
      { rotulo: "Email", valor: "ana.perez@correo.com" },
      { rotulo: "Nota", valor: "Llegan tarde, después de las 22." },
    ]);
    expect(r.habitaciones.titulo).toBe("Habitaciones");
  });

  it("solo salen los datos que existen; un documento incompleto no sale; un tipo desconocido sale como se guardó", () => {
    const sin = armarLaReserva(
      {
        ...DATOS,
        huesped: {
          titular: "Pérez, Ana",
          documentoTipo: "DNI",
          documentoNumero: null,
          telefono: null,
          email: null,
          nota: null,
        },
      },
      TODAS,
    );
    expect(sin.huesped.datos).toEqual([{ rotulo: "Titular", valor: "Pérez, Ana" }]);
    const raro = armarLaReserva(
      { ...DATOS, huesped: { ...DATOS.huesped, documentoTipo: "LC", documentoNumero: "1" } },
      TODAS,
    );
    expect(raro.huesped.datos[1]).toEqual({ rotulo: "Documento", valor: "LC 1" });
    const pasaporte = armarLaReserva(
      { ...DATOS, huesped: { ...DATOS.huesped, documentoTipo: "PASAPORTE" } },
      TODAS,
    );
    expect(pasaporte.huesped.datos[1]?.valor).toBe("Pasaporte 30123456");
  });

  it("una tarjeta por habitación: título, estado, producto, fechas, noches, adultos y menores", () => {
    const [primera, segunda, tercera, cuarta, quinta] = armarLaReserva(DATOS, TODAS).habitaciones
      .tarjetas;
    expect(primera).toMatchObject({
      titulo: "Habitación 101",
      estado: "confirmada",
      textoDelEstado: "Confirmada",
      producto: "Estándar Doble · Doble matrimonial",
      detalle: "Entrada 12/12/2026 · Salida 15/12/2026 · 3 noches · Adultos 2 · Menores 0",
      motivo: null,
    });
    expect(segunda).toMatchObject({ textoDelEstado: "En la casa" });
    expect(segunda?.detalle).toContain("Menores 1");
    expect(tercera).toMatchObject({ textoDelEstado: "Finalizada" });
    expect(tercera?.detalle).toContain("1 noche ·");
    expect(cuarta).toMatchObject({
      estado: "cancelada",
      textoDelEstado: "Cancelada",
      motivo: "Motivo: El huésped avisó que no viaja.",
    });
    expect(quinta).toMatchObject({
      estado: "no_show",
      textoDelEstado: "No se presentó",
      motivo: null,
    });
  });

  it("el producto une lo que se pudo leer (tipo, armado y cama) y se omite si no hay nada", () => {
    const t = (h: Partial<DatosDeLaReserva["habitaciones"][number]>) =>
      armarLaReserva({ ...DATOS, habitaciones: [habitacion(h)] }, {}).habitaciones.tarjetas[0]
        ?.producto;
    expect(t({ cama: "Matrimonial" })).toBe("Estándar Doble · Doble matrimonial · Matrimonial");
    expect(t({ tipo: null, cama: "Matrimonial" })).toBe("Doble matrimonial · Matrimonial");
    expect(t({ tipo: null, armado: null, cama: null })).toBeNull();
  });

  it("una confirmada ofrece entrada, «No se presentó» y «Cancelar»; en la casa, solo la salida; el resto solo se mira", () => {
    expect(botonesDe(TODAS, "e1")).toEqual(["entrada", "no_show", "cancelar"]);
    expect(botonesDe(TODAS, "e2")).toEqual(["salida"]);
    expect(botonesDe(TODAS, "e3")).toEqual([]);
    expect(botonesDe(TODAS, "e4")).toEqual([]);
    expect(botonesDe(TODAS, "e5")).toEqual([]);
    const textos = armarLaReserva(DATOS, TODAS).habitaciones.tarjetas.flatMap((t) =>
      t.botones.map((b) => b.texto),
    );
    expect(textos).toEqual(["Registrar entrada", "No se presentó", "Cancelar", "Registrar salida"]);
  });

  it("cada botón sale solo con el permiso de SU acción", () => {
    expect(botonesDe({ registrarEntrada: true }, "e1")).toEqual(["entrada"]);
    expect(botonesDe({ noSePresento: true }, "e1")).toEqual(["no_show"]);
    expect(botonesDe({ cancelarEstadia: true }, "e1")).toEqual(["cancelar"]);
    expect(botonesDe({ registrarSalida: true }, "e1")).toEqual([]);
    expect(botonesDe({ registrarSalida: true }, "e2")).toEqual(["salida"]);
    expect(botonesDe({ registrarEntrada: true, cancelarEstadia: true }, "e2")).toEqual([]);
  });

  it("sin ninguna oferta (solo puede ver, o no se leyeron los permisos): ningún botón", () => {
    for (const id of ["e1", "e2", "e3", "e4", "e5"]) {
      expect(botonesDe({}, id)).toEqual([]);
      expect(
        botonesDe(
          {
            registrarEntrada: false,
            registrarSalida: false,
            noSePresento: false,
            cancelarEstadia: false,
          },
          id,
        ),
      ).toEqual([]);
    }
  });

  it("los textos de la ventana de cancelar son los del catálogo", () => {
    expect(armarLaReserva(DATOS, TODAS).ventana).toEqual({
      cancelar: "Cancelar",
      volver: "Volver",
      cerrar: "Cerrar",
      motivo: "Motivo",
    });
  });

  it("ningún importe llega ni se dibuja", () => {
    const claves = JSON.stringify(Object.keys(DATOS.habitaciones[0] ?? {}));
    expect(claves).not.toContain("importe");
    expect(JSON.stringify(armarLaReserva(DATOS, TODAS))).not.toContain("$");
  });

  it("la dirección de la reserva lleva solo su id", () => {
    expect(rutaDeLaReserva(DATOS.id)).toBe(`/reservas/reserva?id=${DATOS.id}`);
    expect(rutaDeLaReserva("a b&c")).toBe("/reservas/reserva?id=a%20b%26c");
  });
});
