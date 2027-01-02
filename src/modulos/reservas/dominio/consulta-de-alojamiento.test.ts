import { describe, expect, it } from "vitest";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  consultaAbierta,
  datosDeConsulta,
  ESTADOS_DE_CONSULTA,
  retencionVigente,
  transicionDeConsultaPermitida,
  vencimientoSupuesto,
  type PedidoDeConsulta,
} from "./consulta-de-alojamiento";

function fecha(texto: string): FechaCivil {
  const f = fechaCivilDesdeTexto(texto);
  if (!f.ok) throw new Error(texto);
  return f.valor;
}

const HOY = fecha("2027-01-02");
const BASE: PedidoDeConsulta = {
  nombre: "  Ana Pérez ",
  telefono: " +54 299 123 ",
  email: "",
  entrada: "2027-01-02",
  salida: "2027-01-05",
  adultos: 2,
  menores: 0,
  mensaje: "  ",
};

const errorDe = (cambios: Partial<Record<keyof PedidoDeConsulta, unknown>>) => {
  const r = datosDeConsulta({ ...BASE, ...cambios }, HOY);
  return r.ok ? null : r.error;
};

describe("datos de una consulta", () => {
  it("normaliza y deja en null lo vacío", () => {
    expect(datosDeConsulta(BASE, HOY)).toEqual({
      ok: true,
      valor: {
        nombre: "Ana Pérez",
        telefono: "+54 299 123",
        email: null,
        entrada: "2027-01-02",
        salida: "2027-01-05",
        adultos: 2,
        menores: 0,
        mensaje: null,
      },
    });
  });

  it("acepta solo email, y lo pasa a minúsculas", () => {
    const r = datosDeConsulta({ ...BASE, telefono: undefined, email: "Ana@Hotel.COM" }, HOY);
    expect(r.ok && r.valor.email).toBe("ana@hotel.com");
    expect(r.ok && r.valor.telefono).toBeNull();
  });

  it("guarda el mensaje", () => {
    const r = datosDeConsulta({ ...BASE, mensaje: " Llegamos tarde " }, HOY);
    expect(r.ok && r.valor.mensaje).toBe("Llegamos tarde");
  });

  it.each([
    [{ nombre: "" }, "TITULAR_INVALIDO"],
    [{ nombre: 3 }, "TITULAR_INVALIDO"],
    [{ telefono: "", email: "" }, "CONTACTO_INVALIDO"],
    [{ telefono: "1".repeat(41) }, "CONTACTO_INVALIDO"],
    [{ telefono: 299 }, "CONTACTO_INVALIDO"],
    [{ email: "sin-arroba" }, "CONTACTO_INVALIDO"],
    [{ entrada: "2027-01-01" }, "FECHA_EN_EL_PASADO"],
    [{ salida: "2027-01-02" }, "RANGO_DE_NOCHES_INVALIDO"],
    [{ entrada: "mañana" }, "FECHA_INVALIDA"],
    [{ adultos: 0 }, "PERSONAS_INVALIDAS"],
    [{ menores: "1" }, "PERSONAS_INVALIDAS"],
    [{ mensaje: "<script>" }, "NOTA_INVALIDA"],
    [{ mensaje: 1 }, "NOTA_INVALIDA"],
  ])("rechaza %j", (cambios, esperado) => {
    expect(errorDe(cambios)).toBe(esperado);
  });
});

describe("estados de una consulta", () => {
  it("la tabla completa de transiciones", () => {
    const permitidas = ESTADOS_DE_CONSULTA.flatMap((desde) =>
      ESTADOS_DE_CONSULTA.filter((hacia) => transicionDeConsultaPermitida(desde, hacia)).map(
        (hacia) => `${desde}>${hacia}`,
      ),
    );
    expect(permitidas).toEqual([
      "NUEVA>EN_SEGUIMIENTO",
      "NUEVA>RESERVADA",
      "NUEVA>DESCARTADA",
      "EN_SEGUIMIENTO>RESERVADA",
      "EN_SEGUIMIENTO>DESCARTADA",
      "DESCARTADA>EN_SEGUIMIENTO",
    ]);
  });

  it("abierta es nueva o en seguimiento", () => {
    expect(ESTADOS_DE_CONSULTA.filter(consultaAbierta)).toEqual(["NUEVA", "EN_SEGUIMIENTO"]);
  });
});

describe("retención", () => {
  const ahora = new Date("2027-01-02T12:00:00.000Z");

  it("por defecto dura un día", () => {
    expect(vencimientoSupuesto(ahora).toISOString()).toBe("2027-01-03T12:00:00.000Z");
  });

  it("en el instante del vencimiento ya no ocupa", () => {
    expect(retencionVigente(new Date(ahora.getTime() + 1), ahora)).toBe(true);
    expect(retencionVigente(ahora, ahora)).toBe(false);
  });
});

describe("lo pegado de un chat", () => {
  const pedido = {
    nombre: "Ana",
    entrada: "2027-03-10",
    salida: "2027-03-12",
    adultos: 2,
    menores: 0,
  };
  const hoy = "2027-03-01" as FechaCivil;

  it("limpia marcas invisibles, guiones y espacios especiales del teléfono", () => {
    const r = datosDeConsulta(
      { ...pedido, telefono: "\u202a+54\u00a09\u00a0299 555\u20117777\u202c" },
      hoy,
    );
    expect(r.ok && r.valor.telefono).toBe("+54 9 299 555-7777");
  });

  it("admite las preguntas y la puntuación de un mensaje", () => {
    const mensaje = '¿Aceptan mascotas? ¡Gracias! Somos 2: "tarde" (23 h) - 50% y $ 100, ok.';
    const r = datosDeConsulta({ ...pedido, telefono: "1", mensaje }, hoy);
    expect(r.ok && r.valor.mensaje).toBe(mensaje);
  });

  it("un mensaje con un signo fuera de la lista o un emoji se rechaza como mensaje", () => {
    for (const mensaje of ["a = b", "Llegamos <tarde>", "Gracias 😀"]) {
      const r = datosDeConsulta({ ...pedido, telefono: "1", mensaje }, hoy);
      expect(r, mensaje).toEqual({ ok: false, error: "NOTA_INVALIDA" });
    }
  });

  it("una cantidad que no es de personas se rechaza como personas", () => {
    const r = datosDeConsulta({ ...pedido, telefono: "1", adultos: -1 }, hoy);
    expect(r).toEqual({ ok: false, error: "PERSONAS_INVALIDAS" });
  });
});
