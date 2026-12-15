import { describe, expect, it } from "vitest";
import type { HojaDePlanilla } from "../../primitivas/planilla/celda";
import { crearEscritorDeCsv } from "./escritor-de-csv";

/** La marca de orden de bytes que abre el archivo (para que Excel lea bien los acentos). */
const BOM = String.fromCharCode(0xfeff);

const texto = async (hojas: readonly HojaDePlanilla[]): Promise<string> =>
  new TextDecoder("utf-8", { ignoreBOM: true }).decode(await crearEscritorDeCsv().escribir(hojas));

const hoja = (filas: HojaDePlanilla["filas"]): HojaDePlanilla => ({
  nombre: "Hoja",
  encabezados: ["Fecha", "Cliente", "Importe"],
  filas,
});

describe("el escritor de CSV", () => {
  it("escribe la marca de orden, el encabezado y las filas con \\r\\n", async () => {
    const salida = await texto([
      hoja([
        [
          { tipo: "fecha", valor: "2026-12-01" },
          { tipo: "texto", valor: "Ana" },
          { tipo: "decimal", valor: "1250.50", decimales: 2 },
        ],
      ]),
    ]);
    expect(salida).toBe(`${BOM}Fecha,Cliente,Importe\r\n2026-12-01,Ana,1250.50\r\n`);
  });

  it("el dinero sale con el texto exacto, también con signo y con muchos dígitos", async () => {
    const salida = await texto([
      hoja([
        [null, null, { tipo: "decimal", valor: "-99999999999999.99", decimales: 2 }],
        [null, null, { tipo: "decimal", valor: "12345678901234567.89", decimales: 2 }],
      ]),
    ]);
    expect(salida).toContain(",,-99999999999999.99\r\n");
    expect(salida).toContain(",,12345678901234567.89\r\n");
  });

  it("una celda vacía queda vacía, nunca cero", async () => {
    const salida = await texto([hoja([[null, null, null]])]);
    expect(salida.endsWith("\r\n,,\r\n")).toBe(true);
  });

  it.each(["=SUMA(A1)", "+1", "-1+2", "@algo", "\tcelda"])(
    "un texto que empieza con %j lleva la comilla antepuesta (sin fórmulas)",
    async (peligroso) => {
      const salida = await texto([hoja([[null, { tipo: "texto", valor: peligroso }, null]])]);
      expect(salida).toBe(`${BOM}Fecha,Cliente,Importe\r\n,"'${peligroso}",\r\n`);
    },
  );

  it("un retorno de carro al inicio también lleva la comilla (y el campo entre comillas)", async () => {
    const salida = await texto([hoja([[null, { tipo: "texto", valor: "\rcelda" }, null]])]);
    expect(salida).toBe(`${BOM}Fecha,Cliente,Importe\r\n,"'\rcelda",\r\n`);
  });

  it("un encabezado peligroso también se neutraliza", async () => {
    const salida = await texto([{ nombre: "H", encabezados: ["=1+1"], filas: [] }]);
    expect(salida).toBe(`${BOM}"'=1+1"\r\n`);
  });

  it("entrecomilla lo que tiene coma, comillas o salto de línea y duplica las comillas", async () => {
    const salida = await texto([
      hoja([
        [null, { tipo: "texto", valor: 'Pérez, "Ana"\nS.A.' }, null],
        [null, { tipo: "texto", valor: "Normal" }, null],
      ]),
    ]);
    expect(salida).toContain(',"Pérez, ""Ana""\nS.A.",');
    expect(salida).toContain(",Normal,");
  });

  it("un decimal que no tiene forma de decimal sale como texto inofensivo, no se descarta", async () => {
    const salida = await texto([
      hoja([[null, null, { tipo: "decimal", valor: "=1", decimales: 2 }]]),
    ]);
    expect(salida).toContain(',,"\'=1"\r\n');
  });

  it("escribe exactamente una hoja", async () => {
    await expect(crearEscritorDeCsv().escribir([])).rejects.toThrow(RangeError);
    await expect(crearEscritorDeCsv().escribir([hoja([]), hoja([])])).rejects.toThrow(RangeError);
  });

  it("repetir la escritura da los mismos bytes", async () => {
    const filas: HojaDePlanilla["filas"] = [[{ tipo: "entero", valor: 7 }, null, null]];
    const a = await crearEscritorDeCsv().escribir([hoja(filas)]);
    const b = await crearEscritorDeCsv().escribir([hoja(filas)]);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });
});
