import { describe, expect, it } from "vitest";
import {
  cambiarCampo,
  diaDespues,
  excesoDeOcupantes,
  nochesEntre,
  nombreDeCampo,
  normalizar,
  ocupantesDe,
  posicionDelCampo,
  sePuedeGuardar,
  tarjetaNueva,
  type HabitacionOfrecida,
  type Tarjeta,
} from "../../apps/web/ui/plantillas/reservas/tarjetas-de-cargar-reserva";

/**
 * Las tarjetas de «Cargar reserva» (maqueta v1, DEC-RES-043): lo que se ofrece sale del servidor, lo que ya no cabe vuelve al primero que admite la habitación, la cama única se completa sola, «Guardar»
 * se ofrece cuando está todo y el aviso de ocupantes no lo impide. Previene: un producto que la habitación no admite, una cama de otro armado y un «Guardar» con una tarjeta incompleta.
 */
const SINGLE = { id: "a-single", etiqueta: "Habitación Estándar Single", plazas: 1 };
const DOBLE = { id: "a-doble", etiqueta: "Habitación Estándar Doble", plazas: 2 };
const HABITACIONES: readonly HabitacionOfrecida[] = [
  {
    id: "h101",
    etiqueta: "101 · Estándar",
    productos: [
      { ...SINGLE, camas: [{ id: "c-single", etiqueta: "Single (1 cama individual)" }] },
      {
        ...DOBLE,
        camas: [
          { id: "c-twin", etiqueta: "Doble twin (2 camas individuales)" },
          { id: "c-matri", etiqueta: "Doble matrimonial (1 cama matrimonial)" },
        ],
      },
    ],
  },
  {
    id: "h102",
    etiqueta: "102 · Estándar",
    productos: [
      {
        ...DOBLE,
        camas: [
          { id: "c-twin", etiqueta: "Doble twin (2 camas individuales)" },
          { id: "c-matri", etiqueta: "Doble matrimonial (1 cama matrimonial)" },
        ],
      },
    ],
  },
  {
    id: "h201",
    etiqueta: "201 · Adaptada",
    productos: [{ ...SINGLE, camas: [] }],
  },
];
const HOY = "2026-12-12";
const nueva = (): Tarjeta => tarjetaNueva(1, HOY, HABITACIONES);

describe("tarjetaNueva", () => {
  it("parte de la primera habitación, de hoy a dos noches, con su primer producto y su cama única", () => {
    expect(nueva()).toEqual({
      clave: 1,
      habitacionId: "h101",
      entrada: "2026-12-12",
      salida: "2026-12-14",
      armadoId: "a-single",
      camaId: "c-single",
      adultos: "2",
      menores: "0",
      importe: "",
    });
  });
});

describe("normalizar y cambiarCampo", () => {
  it("otra habitación que no admite el producto elegido vuelve al primero que admite, y la cama queda sin elegir", () => {
    const doble = cambiarCampo(nueva(), "armadoId", "a-doble", HABITACIONES);
    expect(doble).toMatchObject({ armadoId: "a-doble", camaId: "" });
    const otra = cambiarCampo({ ...doble, camaId: "c-twin" }, "habitacionId", "h201", HABITACIONES);
    expect(otra).toMatchObject({ habitacionId: "h201", armadoId: "a-single", camaId: "" });
  });

  it("al cambiar de habitación la cama se borra, pero si el armado ofrece una sola queda esa", () => {
    const t = cambiarCampo(
      { ...nueva(), armadoId: "a-doble", camaId: "c-twin" },
      "habitacionId",
      "h101",
      HABITACIONES,
    );
    expect(t.camaId).toBe("");
    expect(
      cambiarCampo({ ...nueva(), camaId: "" }, "habitacionId", "h101", HABITACIONES).camaId,
    ).toBe("c-single");
  });

  it("una cama que el armado no ofrece no se conserva; una que sí, sí", () => {
    const base = { ...nueva(), armadoId: "a-doble" };
    expect(normalizar({ ...base, camaId: "c-single" }, HABITACIONES).camaId).toBe("");
    expect(normalizar({ ...base, camaId: "c-matri" }, HABITACIONES).camaId).toBe("c-matri");
  });

  it("una entrada igual o posterior a la salida empuja la salida al día siguiente de la entrada", () => {
    expect(cambiarCampo(nueva(), "entrada", "2026-12-20", HABITACIONES)).toMatchObject({
      entrada: "2026-12-20",
      salida: "2026-12-21",
    });
    expect(cambiarCampo(nueva(), "entrada", "2026-12-13", HABITACIONES).salida).toBe("2026-12-14");
  });

  it("los demás campos se cambian tal cual, como texto", () => {
    expect(cambiarCampo(nueva(), "importe", "1234.50", HABITACIONES).importe).toBe("1234.50");
    expect(cambiarCampo(nueva(), "adultos", "3", HABITACIONES).adultos).toBe("3");
  });
});

describe("noches, fechas y nombres", () => {
  it("cuenta las noches y da cero si falta una fecha, no es una fecha o la salida no es posterior", () => {
    expect(nochesEntre("2026-12-12", "2026-12-15")).toBe(3);
    expect(nochesEntre("2026-12-12", "")).toBe(0);
    expect(nochesEntre("", "2026-12-15")).toBe(0);
    expect(nochesEntre("2026-12-12", "2026-12-12")).toBe(0);
    expect(nochesEntre("2026-12-15", "2026-12-12")).toBe(0);
    expect(nochesEntre("2026-02-30", "2026-03-02")).toBe(0);
  });

  it("el día siguiente cruza el fin de mes y de año; lo que no es fecha queda como está", () => {
    expect(diaDespues("2026-12-31")).toBe("2027-01-01");
    expect(diaDespues("2026-12-31", 2)).toBe("2027-01-02");
    expect(diaDespues("")).toBe("");
  });

  it("el nombre de cada campo lleva la posición de la tarjeta y se lee de vuelta", () => {
    expect(nombreDeCampo(3, "importePactado")).toBe("h3.importePactado");
    expect(posicionDelCampo("h3.importePactado")).toBe(3);
    expect(posicionDelCampo("h12.camaId")).toBe(12);
    expect(posicionDelCampo("titular")).toBeNull();
    expect(posicionDelCampo("h123.camaId")).toBeNull();
    expect(posicionDelCampo("sucursalId")).toBeNull();
  });
});

describe("aviso de ocupantes", () => {
  it("avisa cuando adultos más menores superan las plazas del armado, con los dos números", () => {
    const t = { ...nueva(), adultos: "2", menores: "1" };
    expect(ocupantesDe(t)).toBe(3);
    expect(excesoDeOcupantes(t, HABITACIONES)).toEqual({ ocupantes: 3, plazas: 1 });
  });

  it("no avisa si caben justo, y lo que no es un número cuenta cero", () => {
    expect(excesoDeOcupantes({ ...nueva(), adultos: "1", menores: "0" }, HABITACIONES)).toBeNull();
    const roto = { ...nueva(), adultos: "uno", menores: "" };
    expect(ocupantesDe(roto)).toBe(0);
    expect(excesoDeOcupantes(roto, HABITACIONES)).toBeNull();
  });

  it("sin producto reconocible no avisa", () => {
    expect(excesoDeOcupantes({ ...nueva(), habitacionId: "no-existe" }, HABITACIONES)).toBeNull();
  });
});

describe("sePuedeGuardar", () => {
  const ok = (titular: string, tarjetas: readonly Tarjeta[], maximo = 20) =>
    sePuedeGuardar(titular, tarjetas, HABITACIONES, maximo);

  it("con titular y una tarjeta completa, sí", () => {
    expect(ok("Pérez, Ana", [nueva()])).toBe(true);
  });

  it("sin titular o con titular en blanco, no", () => {
    expect(ok("", [nueva()])).toBe(false);
    expect(ok("   ", [nueva()])).toBe(false);
  });

  it("sin tarjetas, o con más del tope, no", () => {
    expect(ok("Ana", [])).toBe(false);
    expect(ok("Ana", [nueva(), nueva()], 1)).toBe(false);
    expect(ok("Ana", [nueva(), nueva()], 2)).toBe(true);
  });

  it("con una tarjeta de salida no posterior, sin adultos o con adultos que no son un número, no", () => {
    expect(ok("Ana", [{ ...nueva(), salida: "2026-12-12" }])).toBe(false);
    expect(ok("Ana", [{ ...nueva(), salida: "" }])).toBe(false);
    expect(ok("Ana", [{ ...nueva(), adultos: "0" }])).toBe(false);
    expect(ok("Ana", [{ ...nueva(), adultos: "dos" }])).toBe(false);
  });

  it("con varias camas sin elegir, no; con una elegida, sí; sin camas que ofrecer, no", () => {
    const doble = { ...nueva(), armadoId: "a-doble", camaId: "" };
    expect(ok("Ana", [doble])).toBe(false);
    expect(ok("Ana", [{ ...doble, camaId: "c-twin" }])).toBe(true);
    expect(
      ok("Ana", [{ ...nueva(), habitacionId: "h201", armadoId: "a-single", camaId: "" }]),
    ).toBe(false);
  });

  it("una tarjeta cuya habitación o producto no se ofrece, no; los ocupantes de más no lo impiden", () => {
    expect(ok("Ana", [{ ...nueva(), habitacionId: "fantasma" }])).toBe(false);
    expect(ok("Ana", [{ ...nueva(), armadoId: "fantasma" }])).toBe(false);
    expect(ok("Ana", [{ ...nueva(), adultos: "4", menores: "3" }])).toBe(true);
  });
});
