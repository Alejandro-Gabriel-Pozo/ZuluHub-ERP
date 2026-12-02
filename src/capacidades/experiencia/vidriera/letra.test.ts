import { describe, expect, it } from "vitest";
import { LETRAS_BASE } from "./letra";

describe("letra base de la carta", () => {
  it("la perilla del comerciante sigue teniendo dos valores en la base, aunque la carta ya no la lea", () => {
    expect(LETRAS_BASE).toEqual(["NORMAL", "GRANDE"]);
  });
});
