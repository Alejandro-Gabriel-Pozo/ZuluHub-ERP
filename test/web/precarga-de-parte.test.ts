import { describe, expect, it } from "vitest";
import {
  SIN_PRECARGA,
  leerLaPrecarga,
  rutaDeLaParteNuevaPrecargada,
  volverDeLaDireccion,
} from "../../apps/web/ui/plantillas/clientes/precarga-de-parte";
import { armarElFormularioDeParte } from "../../apps/web/ui/plantillas/clientes/modelo-de-formulario-de-parte";

/**
 * La precarga de `/clientes/nuevo` (DEC-RES-048): lista de permitidos de claves, cada valor con la regla de su primitiva (y su largo máximo), lo inválido se descarta sin error, el nombre va entero y la
 * ruta de vuelta solo si es válida. Previene: una clave que nadie declaró, un valor sin forma en un campo, un nombre partido por la coma y una redirección abierta.
 */
const COMPLETA = {
  nombre: "Pérez, Ana",
  documentoTipo: "DNI",
  documentoNumero: "30123456",
  telefono: "+54 9 299 412-3456",
  email: "ana.perez@correo.com",
};

describe("leerLaPrecarga", () => {
  it("lee las cinco claves tal cual, sin partir el nombre por la coma", () => {
    expect(leerLaPrecarga(COMPLETA)).toEqual(COMPLETA);
  });

  it("sin nada, o con otras claves, no precarga nada (lista de permitidos)", () => {
    expect(leerLaPrecarga({})).toEqual(SIN_PRECARGA);
    expect(
      leerLaPrecarga({ apellido: "X", nota: "Y", roles: "PROVEEDOR", naturaleza: "JURIDICA" }),
    ).toEqual(SIN_PRECARGA);
  });

  it("un valor repetido (lista) o ausente se descarta", () => {
    expect(leerLaPrecarga({ nombre: ["A", "B"], email: undefined })).toEqual(SIN_PRECARGA);
  });

  it("lo inválido se descarta sin error y lo válido se conserva", () => {
    const leida = leerLaPrecarga({
      ...COMPLETA,
      telefono: "1".repeat(41),
      email: "sin-arroba",
      nombre: "12345",
    });
    expect(leida).toEqual({
      ...SIN_PRECARGA,
      documentoTipo: "DNI",
      documentoNumero: "30123456",
    });
  });

  it("el documento va completo o no va: un tipo desconocido o un número que no es de ese tipo descartan los dos", () => {
    expect(leerLaPrecarga({ documentoTipo: "LC", documentoNumero: "30123456" })).toEqual(
      SIN_PRECARGA,
    );
    expect(leerLaPrecarga({ documentoTipo: "DNI", documentoNumero: "12" })).toEqual(SIN_PRECARGA);
    expect(leerLaPrecarga({ documentoTipo: "DNI" })).toEqual(SIN_PRECARGA);
    expect(leerLaPrecarga({ documentoNumero: "30123456" })).toEqual(SIN_PRECARGA);
  });

  it("respeta el largo máximo de cada primitiva: nada de más de lo permitido pasa", () => {
    const largo = "a".repeat(5000);
    expect(
      leerLaPrecarga({ nombre: largo, telefono: "1".repeat(5000), email: `${largo}@x.com` }),
    ).toEqual(SIN_PRECARGA);
  });

  it("nada de marcado ni de caracteres fuera del conjunto en el nombre", () => {
    expect(leerLaPrecarga({ nombre: "<b>Ana</b>" }).nombre).toBe("");
    expect(leerLaPrecarga({ nombre: "Ana\nPérez" }).nombre).toBe("");
  });
});

describe("volverDeLaDireccion", () => {
  it("devuelve la ruta de vuelta si es válida y null si no", () => {
    expect(volverDeLaDireccion({ volver: "/reservas/vincular-cliente?reservaId=r" })).toBe(
      "/reservas/vincular-cliente?reservaId=r",
    );
    expect(volverDeLaDireccion({ volver: "//evil.com" })).toBeNull();
    expect(volverDeLaDireccion({ volver: ["/a", "/b"] })).toBeNull();
    expect(volverDeLaDireccion({})).toBeNull();
  });
});

describe("rutaDeLaParteNuevaPrecargada", () => {
  it("arma `/clientes/nuevo` con solo las claves con valor y la ruta de vuelta (que otra pantalla lee sin pérdida)", () => {
    const ruta = rutaDeLaParteNuevaPrecargada(
      { nombre: "Pérez, Ana", telefono: "299 412 3456", email: "" },
      "/reservas/vincular-cliente?reservaId=r-1",
    );
    const url = new URL(ruta, "https://pedernal.test");
    expect(url.pathname).toBe("/clientes/nuevo");
    expect(Object.fromEntries(url.searchParams.entries())).toEqual({
      volver: "/reservas/vincular-cliente?reservaId=r-1",
      nombre: "Pérez, Ana",
      telefono: "299 412 3456",
    });
  });

  it("una ruta de vuelta inválida no se manda, y sin nada queda la dirección pelada", () => {
    expect(rutaDeLaParteNuevaPrecargada({}, "//evil.com")).toBe("/clientes/nuevo");
  });
});

describe("el formulario con la precarga", () => {
  const TODO = { crear: true, editar: true, desactivar: true, reactivar: true };
  const form = armarElFormularioDeParte(null, TODO, "", {}, leerLaPrecarga(COMPLETA));

  it("nace «Persona» con el titular entero en «Nombre» y el documento, el teléfono y el correo escritos", () => {
    expect(form.naturaleza.valorInicial).toBe("HUMANA");
    expect(form.nombre.valorInicial).toBe("Pérez, Ana");
    expect(form.apellido.valorInicial).toBe("");
    expect(form.documentoTipo.valorInicial).toBe("DNI");
    expect(form.documentoNumero.valorInicial).toBe("30123456");
    expect(form.telefono.valorInicial).toBe("+54 9 299 412-3456");
    expect(form.email.valorInicial).toBe("ana.perez@correo.com");
  });

  it("sin precarga el formulario nace en blanco, como siempre", () => {
    const vacio = armarElFormularioDeParte(null, TODO);
    expect(vacio.nombre.valorInicial).toBe("");
    expect(vacio.documentoTipo.valorInicial).toBe("CUIT");
    expect(vacio.telefono.valorInicial).toBe("");
  });
});
