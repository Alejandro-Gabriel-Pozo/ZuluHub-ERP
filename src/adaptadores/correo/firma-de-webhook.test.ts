import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  TOLERANCIA_DE_LA_MARCA_EN_SEGUNDOS,
  verificarLaFirmaDelWebhook,
  type PedidoFirmado,
} from "./firma-de-webhook";

// Valores de prueba cortos y sin forma de credencial real.
const CLAVE = Buffer.from("clave-de-prueba-1");
const SECRETO = `whsec${"_"}${CLAVE.toString("base64")}`;
const OTRA_CLAVE = Buffer.from("otra-clave-de-prueba");
const AHORA = new Date("2026-12-18T12:00:00.000Z");
const SEGUNDOS = Math.floor(AHORA.getTime() / 1000);
const CUERPO = '{"type":"email.received","data":{"email_id":"abc"}}';
const ID = "msg_prueba_1";

const firmar = (clave: Buffer, id: string, marca: string, cuerpo: string): string =>
  createHmac("sha256", clave).update(`${id}.${marca}.${cuerpo}`).digest("base64");

const pedido = (cambios: Partial<PedidoFirmado> = {}, marca = String(SEGUNDOS)): PedidoFirmado => ({
  id: ID,
  marcaDeTiempo: marca,
  firmas: `v1,${firmar(CLAVE, ID, marca, CUERPO)}`,
  cuerpo: CUERPO,
  ...cambios,
});
const motivo = (r: ReturnType<typeof verificarLaFirmaDelWebhook>) => (r.ok ? null : r.error);

describe("la firma del webhook de Resend (esquema Svix)", () => {
  it("una firma válida pasa, también con la marca justo en el borde de la ventana (hacia atrás y hacia adelante)", () => {
    expect(verificarLaFirmaDelWebhook(pedido(), SECRETO, AHORA)).toEqual({ ok: true, valor: null });
    for (const delta of [-TOLERANCIA_DE_LA_MARCA_EN_SEGUNDOS, TOLERANCIA_DE_LA_MARCA_EN_SEGUNDOS]) {
      const marca = String(SEGUNDOS + delta);
      const r = verificarLaFirmaDelWebhook(pedido({}, marca), SECRETO, AHORA);
      expect(r.ok, String(delta)).toBe(true);
    }
  });

  it("fuera de la ventana (un segundo más, hacia atrás o hacia adelante) se rechaza aunque la firma sea correcta", () => {
    for (const delta of [
      -TOLERANCIA_DE_LA_MARCA_EN_SEGUNDOS - 1,
      TOLERANCIA_DE_LA_MARCA_EN_SEGUNDOS + 1,
    ]) {
      const marca = String(SEGUNDOS + delta);
      expect(motivo(verificarLaFirmaDelWebhook(pedido({}, marca), SECRETO, AHORA))).toBe(
        "FUERA_DE_VENTANA",
      );
    }
  });

  it("con dos firmas (rotación del secreto) alcanza con que una coincida, en cualquier posición; las de otra versión se ignoran", () => {
    const buena = firmar(CLAVE, ID, String(SEGUNDOS), CUERPO);
    const ajena = firmar(OTRA_CLAVE, ID, String(SEGUNDOS), CUERPO);
    for (const firmas of [`v1,${ajena} v1,${buena}`, `v1,${buena} v1,${ajena}`]) {
      expect(verificarLaFirmaDelWebhook(pedido({ firmas }), SECRETO, AHORA).ok, firmas).toBe(true);
    }
    expect(
      motivo(verificarLaFirmaDelWebhook(pedido({ firmas: `v2,${buena}` }), SECRETO, AHORA)),
    ).toBe("FIRMA_NO_COINCIDE");
    expect(
      motivo(
        verificarLaFirmaDelWebhook(pedido({ firmas: `v1,${ajena} v2,${buena}` }), SECRETO, AHORA),
      ),
    ).toBe("FIRMA_NO_COINCIDE");
  });

  it("cualquier cambio del cuerpo, del id, de la marca o del secreto rompe la firma", () => {
    expect(
      motivo(verificarLaFirmaDelWebhook(pedido({ cuerpo: `${CUERPO} ` }), SECRETO, AHORA)),
    ).toBe("FIRMA_NO_COINCIDE");
    expect(motivo(verificarLaFirmaDelWebhook(pedido({ id: "msg_otro" }), SECRETO, AHORA))).toBe(
      "FIRMA_NO_COINCIDE",
    );
    const otraMarca = pedido({ marcaDeTiempo: String(SEGUNDOS + 1) });
    expect(motivo(verificarLaFirmaDelWebhook(otraMarca, SECRETO, AHORA))).toBe("FIRMA_NO_COINCIDE");
    const otroSecreto = `whsec${"_"}${OTRA_CLAVE.toString("base64")}`;
    expect(motivo(verificarLaFirmaDelWebhook(pedido(), otroSecreto, AHORA))).toBe(
      "FIRMA_NO_COINCIDE",
    );
  });

  it("falla cerrado ante cabeceras ausentes o vacías, marca mal formada y firmas con forma inválida", () => {
    const sin = (cambios: Partial<PedidoFirmado>) =>
      motivo(verificarLaFirmaDelWebhook(pedido(cambios), SECRETO, AHORA));
    expect(sin({ id: null })).toBe("CABECERAS_AUSENTES");
    expect(sin({ id: "" })).toBe("CABECERAS_AUSENTES");
    expect(sin({ firmas: null })).toBe("CABECERAS_AUSENTES");
    expect(sin({ firmas: "" })).toBe("CABECERAS_AUSENTES");
    expect(sin({ marcaDeTiempo: null })).toBe("MARCA_DE_TIEMPO_INVALIDA");
    for (const marca of ["", "abc", "-5", "1.5", "1e9", " 1", "1234567890123"]) {
      expect(sin({ marcaDeTiempo: marca }), marca).toBe("MARCA_DE_TIEMPO_INVALIDA");
    }
    const buena = firmar(CLAVE, ID, String(SEGUNDOS), CUERPO);
    for (const firmas of [
      "basura",
      "v1,",
      `v1,${buena.slice(0, -4)}`,
      `v1,${buena},extra`,
      `,${buena}`,
      `V1,${buena}`,
      `v1,${buena}x`,
      `v1,!!${buena}`,
      "v1",
    ]) {
      expect(sin({ firmas }), firmas).toBe("FIRMA_NO_COINCIDE");
    }
  });

  it("un secreto sin relleno, con uno o con dos signos «=» de base64 funciona; uno que decodifica a nada o con basura antes no", () => {
    for (const largo of [15, 16, 17]) {
      const clave = Buffer.alloc(largo, "k");
      const secreto = `whsec${"_"}${clave.toString("base64")}`;
      const marca = String(SEGUNDOS);
      const firmas = `v1,${firmar(clave, ID, marca, CUERPO)}`;
      expect(verificarLaFirmaDelWebhook(pedido({ firmas }), secreto, AHORA).ok, String(largo)).toBe(
        true,
      );
    }
    for (const secreto of ["whsec_A", `whsec${"_"}%%%${CLAVE.toString("base64")}`]) {
      expect(motivo(verificarLaFirmaDelWebhook(pedido(), secreto, AHORA)), secreto).toBe(
        "SECRETO_INVALIDO",
      );
    }
  });

  it("un secreto vacío o con forma inválida nunca autoriza, y el error no trae el secreto", () => {
    for (const secreto of ["", "whsec_", "sin-prefijo", `whsec${"_"}no es base64!`, "whsec_===="]) {
      const r = verificarLaFirmaDelWebhook(pedido(), secreto, AHORA);
      expect(motivo(r), secreto).toBe("SECRETO_INVALIDO");
      expect(JSON.stringify(r)).not.toContain(secreto === "" ? "\u0000" : secreto);
    }
  });
});
