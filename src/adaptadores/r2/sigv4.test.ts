import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  HASH_DE_CUERPO_VACIO,
  codificarComponente,
  firmarCabeceras,
  firmarUrl,
  type SolicitudAFirmar,
} from "./sigv4";

// Credenciales y vectores PÚBLICOS de la documentación de AWS S3 (SigV4): no son secretos.
const credenciales = {
  accessKeyId: "AKIAIOSFODNN7EXAMPLE",
  secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
};
const base: SolicitudAFirmar = {
  metodo: "GET",
  host: "examplebucket.s3.amazonaws.com",
  ruta: "/test.txt",
  credenciales,
  region: "us-east-1",
  servicio: "s3",
  ahora: new Date("2013-05-24T00:00:00Z"),
};

describe("firma SigV4", () => {
  it("URL prefirmada: el ejemplo oficial de AWS da la firma oficial", () => {
    const url = firmarUrl({ ...base, vigenciaEnSegundos: 86_400 });
    expect(url).toBe(
      "https://examplebucket.s3.amazonaws.com/test.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256" +
        "&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request" +
        "&X-Amz-Date=20130524T000000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host" +
        "&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404",
    );
  });

  it("cabeceras: el ejemplo oficial de AWS (GET con Range) da la firma oficial", () => {
    const cab = firmarCabeceras({
      ...base,
      cabeceras: { range: "bytes=0-9" },
      hashDelCuerpo: HASH_DE_CUERPO_VACIO,
    });
    expect(cab.authorization).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request," +
        " SignedHeaders=host;range;x-amz-content-sha256;x-amz-date," +
        " Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
    );
    expect(cab["x-amz-date"]).toBe("20130524T000000Z");
    expect(cab.range).toBe("bytes=0-9");
  });

  it("es determinista: la misma solicitud da la misma URL", () => {
    const a = firmarUrl({ ...base, vigenciaEnSegundos: 60 });
    expect(firmarUrl({ ...base, vigenciaEnSegundos: 60 })).toBe(a);
  });

  it("cada dato que cambia, cambia la firma (método, ruta, consulta, cabecera firmada, vigencia, hora, secreto)", () => {
    const firma = (s: Parameters<typeof firmarUrl>[0]): string =>
      /Signature=([0-9a-f]+)$/.exec(firmarUrl(s))![1]!;
    const f0 = firma({ ...base, vigenciaEnSegundos: 60 });
    const variantes = [
      { ...base, metodo: "PUT" as const, vigenciaEnSegundos: 60 },
      { ...base, ruta: "/otro.txt", vigenciaEnSegundos: 60 },
      { ...base, consulta: { "response-content-type": "application/pdf" }, vigenciaEnSegundos: 60 },
      { ...base, cabeceras: { "content-type": "application/pdf" }, vigenciaEnSegundos: 60 },
      { ...base, vigenciaEnSegundos: 61 },
      { ...base, ahora: new Date("2013-05-24T00:00:01Z"), vigenciaEnSegundos: 60 },
      {
        ...base,
        credenciales: { ...credenciales, secretAccessKey: "otro-secreto" },
        vigenciaEnSegundos: 60,
      },
    ];
    const firmas = new Set([f0, ...variantes.map(firma)]);
    expect(firmas.size).toBe(variantes.length + 1);
  });

  it("coincide con un cálculo independiente de la clave de firma (cadena de HMAC escrita aparte)", () => {
    const h = (k: Buffer | string, d: string): Buffer => createHmac("sha256", k).update(d).digest();
    const clave = h(
      h(h(h("AWS4" + credenciales.secretAccessKey, "20130524"), "us-east-1"), "s3"),
      "aws4_request",
    );
    // Firma de la cadena a firmar del ejemplo oficial (publicada por AWS).
    const cadena =
      "AWS4-HMAC-SHA256\n20130524T000000Z\n20130524/us-east-1/s3/aws4_request\n3bfa292879f6447bbcda7001decf97f4a54dc650c8942174ae0a9121cf58ad04";
    expect(createHmac("sha256", clave).update(cadena).digest("hex")).toBe(
      "aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404",
    );
  });

  it("codifica como AWS: la ruta conserva la barra; el resto de lo no reservado va en mayúsculas; la ñ en UTF-8", () => {
    expect(codificarComponente("a b/ñ~.-_é", true)).toBe("a%20b/%C3%B1~.-_%C3%A9");
    expect(codificarComponente("a/b+c", false)).toBe("a%2Fb%2Bc");
  });

  it("ordena la consulta por clave y luego por valor", () => {
    const url = firmarUrl({
      ...base,
      consulta: { b: "2", a: "9", "a ": "1" },
      vigenciaEnSegundos: 60,
    });
    expect(url.indexOf("a=9")).toBeLessThan(url.indexOf("b=2"));
    expect(url).toContain("a%20=1");
  });

  it("rechaza lo que no tiene forma", () => {
    const v =
      (s: Partial<Parameters<typeof firmarUrl>[0]>): (() => string) =>
      () =>
        firmarUrl({ ...base, vigenciaEnSegundos: 60, ...s });
    expect(v({ vigenciaEnSegundos: 0 })).toThrow(RangeError);
    expect(v({ vigenciaEnSegundos: 604_801 })).toThrow(RangeError);
    expect(v({ vigenciaEnSegundos: 1.5 })).toThrow(RangeError);
    expect(v({ vigenciaEnSegundos: 604_800 })).not.toThrow();
    expect(v({ vigenciaEnSegundos: 1 })).not.toThrow();
    expect(v({ host: "Host Raro" })).toThrow(RangeError);
    expect(v({ host: "a.com/x" })).toThrow(RangeError);
    expect(v({ ruta: "sin-barra" })).toThrow(RangeError);
    expect(v({ ruta: "/a/../b" })).toThrow(RangeError);
    expect(v({ ruta: "/a//b" })).toThrow(RangeError);
    expect(v({ region: "A B" })).toThrow(RangeError);
    expect(v({ servicio: "" })).toThrow(RangeError);
    expect(v({ ahora: new Date("x") })).toThrow(RangeError);
    expect(v({ cabeceras: { Host: "x" } })).toThrow(RangeError);
    expect(v({ cabeceras: { host: "x" } })).toThrow(RangeError);
    expect(v({ credenciales: { accessKeyId: " ", secretAccessKey: "x" } })).toThrow(RangeError);
    expect(v({ credenciales: { accessKeyId: "x", secretAccessKey: "" } })).toThrow(RangeError);
    expect(() => firmarCabeceras({ ...base, hashDelCuerpo: "zz" })).toThrow(RangeError);
  });
});
