import { describe, expect, it } from "vitest";
import { documentosQueCuentan } from "./documentos-que-cuentan";

const doc = (id: string, vigente: boolean) => ({ id, vigente });

describe("documentosQueCuentan", () => {
  it("con una factura vigente cuenta solo esa", () => {
    expect(documentosQueCuentan([doc("1", false), doc("2", true)])).toEqual([doc("2", true)]);
  });

  it("sin ninguna vigente, o con una sola factura, cuentan todas", () => {
    expect(documentosQueCuentan([doc("1", false), doc("2", false)])).toHaveLength(2);
    expect(documentosQueCuentan([doc("1", true)])).toEqual([doc("1", true)]);
    expect(documentosQueCuentan([])).toEqual([]);
  });
});
