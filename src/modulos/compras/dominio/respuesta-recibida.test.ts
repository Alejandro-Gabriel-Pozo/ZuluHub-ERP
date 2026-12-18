import { describe, expect, it } from "vitest";
import {
  asuntoRecibido,
  cuerpoRecibido,
  idDelCorreoDesdeTexto,
  LARGO_MAXIMO_DEL_ASUNTO_RECIBIDO,
  LARGO_MAXIMO_DEL_CUERPO_RECIBIDO,
  remitenteDesdeCabecera,
  tokenDeLaDireccionDeRespuesta,
} from "./respuesta-recibida";

const HEX_DE_EJEMPLO = ["01234567", "89abcdef", "01234567", "89abcdef"].join("");
const DOMINIO = "respuestas.hotel.test";

describe("el token de la dirección de respuesta", () => {
  it("sale de p-<token>@<dominio>, sin importar mayúsculas ni espacios alrededor", () => {
    expect(tokenDeLaDireccionDeRespuesta(`p-${HEX_DE_EJEMPLO}@${DOMINIO}`, DOMINIO)).toBe(
      HEX_DE_EJEMPLO,
    );
    expect(
      tokenDeLaDireccionDeRespuesta(
        ` P-${HEX_DE_EJEMPLO.toUpperCase()}@RESPUESTAS.Hotel.test `,
        DOMINIO,
      ),
    ).toBe(HEX_DE_EJEMPLO);
  });
  it("otro dominio, otro prefijo, un token de otro largo o con caracteres de más no es de un pedido", () => {
    for (const direccion of [
      `p-${HEX_DE_EJEMPLO}@otro.test`,
      `p-${HEX_DE_EJEMPLO}@sub.${DOMINIO}`,
      `q-${HEX_DE_EJEMPLO}@${DOMINIO}`,
      `p-${HEX_DE_EJEMPLO.slice(1)}@${DOMINIO}`,
      `p-${HEX_DE_EJEMPLO}0@${DOMINIO}`,
      `p-${HEX_DE_EJEMPLO.replace("a", "g")}@${DOMINIO}`,
      `${HEX_DE_EJEMPLO}@${DOMINIO}`,
      `p-${HEX_DE_EJEMPLO}@@${DOMINIO}`,
      `p-${HEX_DE_EJEMPLO}@x@${DOMINIO}`,
      `p-${HEX_DE_EJEMPLO}@${DOMINIO}@${DOMINIO}`,
      `@${DOMINIO}`,
      `p-${HEX_DE_EJEMPLO}`,
      "",
    ]) {
      expect(tokenDeLaDireccionDeRespuesta(direccion, DOMINIO), direccion).toBeNull();
    }
    expect(tokenDeLaDireccionDeRespuesta(`p-${HEX_DE_EJEMPLO}@`, "")).toBeNull();
  });
});

describe("el id del correo (la clave de idempotencia)", () => {
  it("acepta el id de Resend y rechaza el Message-ID RFC, lo vacío y lo largo", () => {
    const idDeResend = ["4ef9a417", "02e9", "4d39", "ad75", "9611e0fcc33c"].join("-");
    expect(idDelCorreoDesdeTexto(idDeResend)).toEqual({ ok: true, valor: idDeResend });
    expect(idDelCorreoDesdeTexto("a".repeat(200)).ok).toBe(true);
    for (const id of ["", "<abc@mail.test>", "con espacio", "con/barra", "a".repeat(201)]) {
      expect(idDelCorreoDesdeTexto(id), id).toEqual({ ok: false, error: "ID_DEL_CORREO_INVALIDO" });
    }
  });
});

describe("el remitente", () => {
  it("es solo la dirección, en minúsculas, venga sola o con nombre", () => {
    for (const cabecera of [
      "Admin@Hotel.test",
      " admin@hotel.test ",
      "Administración <ADMIN@hotel.test>",
      "Ana <admin@hotel.test>  ",
      '"Ana, A." <admin@hotel.test>',
    ]) {
      expect(remitenteDesdeCabecera(cabecera), cabecera).toEqual({
        ok: true,
        valor: "admin@hotel.test",
      });
    }
  });
  it("sin dirección válida no se guarda", () => {
    for (const cabecera of [
      "",
      "sin-arroba",
      "Nombre <admin@hotel.test> extra",
      "<>",
      "Nombre <sin-arroba>",
      "ñandú@hotel.test",
      "a b@hotel.test",
    ]) {
      expect(remitenteDesdeCabecera(cabecera), cabecera).toEqual({
        ok: false,
        error: "REMITENTE_INVALIDO",
      });
    }
  });
});

describe("el asunto", () => {
  it("lo no permitido se quita y el resultado es una línea recortada; vacío es null", () => {
    expect(asuntoRecibido("Re: Pedido de pago Nº 7")).toBe("Re: Pedido de pago Nº 7");
    expect(asuntoRecibido("Re: Pedido de pago № 7")).toBe("Re: Pedido de pago 7");
    expect(asuntoRecibido("dos\nlíneas\tcon\u0007 control")).toBe("dos líneas con control");
    expect(asuntoRecibido("  +- Re: ok  ")).toBe("Re: ok");
    expect(asuntoRecibido("a - b + c")).toBe("a - b + c");
    expect(asuntoRecibido("日本語🙂")).toBeNull();
    expect(asuntoRecibido("")).toBeNull();
    expect(asuntoRecibido(null)).toBeNull();
  });
  it("se recorta al máximo sin dejar un espacio al final", () => {
    const largo = `${"a".repeat(LARGO_MAXIMO_DEL_ASUNTO_RECIBIDO - 1)} b`;
    expect(asuntoRecibido(largo)?.length).toBe(LARGO_MAXIMO_DEL_ASUNTO_RECIBIDO - 1);
    expect(asuntoRecibido("x".repeat(LARGO_MAXIMO_DEL_ASUNTO_RECIBIDO + 50))?.length).toBe(
      LARGO_MAXIMO_DEL_ASUNTO_RECIBIDO,
    );
  });
});

describe("el cuerpo", () => {
  it("conserva el texto con saltos, tabulaciones, acentos, japonés y emoji; unifica los fines de línea y quita controles", () => {
    expect(cuerpoRecibido("Hola\r\nse paga\ry\tcon ñ 日本語 🙂")).toBe(
      "Hola\nse paga\ny\tcon ñ 日本語 🙂",
    );
    // Los bordes de lo permitido: el espacio y la tilde (ASCII imprimible), el primer carácter no ASCII permitido y el último control.
    expect(cuerpoRecibido("a b~c\u00a0d")).toBe("a b~c\u00a0d");
    expect(cuerpoRecibido("x\u001fy\u007fz\u009fw")).toBe("xyzw");
    expect(cuerpoRecibido("campana\u0007 nulo\u0000 esc\u001b[0m c1\u0085 fin")).toBe(
      "campana nulo esc[0m c1 fin",
    );
    expect(cuerpoRecibido("  \n  hola \n ")).toBe("hola");
    expect(cuerpoRecibido("\u0007\u0000")).toBeNull();
    expect(cuerpoRecibido("   ")).toBeNull();
    expect(cuerpoRecibido(null)).toBeNull();
  });
  it("se recorta al máximo por caracteres (no parte un emoji)", () => {
    const r = cuerpoRecibido("🙂".repeat(LARGO_MAXIMO_DEL_CUERPO_RECIBIDO + 5));
    expect(Array.from(r ?? "")).toHaveLength(LARGO_MAXIMO_DEL_CUERPO_RECIBIDO);
    expect(cuerpoRecibido("x".repeat(LARGO_MAXIMO_DEL_CUERPO_RECIBIDO))?.length).toBe(
      LARGO_MAXIMO_DEL_CUERPO_RECIBIDO,
    );
  });
});
