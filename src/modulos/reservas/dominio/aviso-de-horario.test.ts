import { describe, expect, it } from "vitest";
import { avisoDeHorario, type DatosDelHorario } from "./aviso-de-horario";

/** Previene: avisar en UTC (de noche cambia el día), avisar justo a la hora o llamar «salida tarde» a quien ya pasó su fecha. */

/** Una hora de pared de Argentina. */
const arg = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`);
const datos = (extra: Partial<DatosDelHorario>): DatosDelHorario => ({
  estado: "CONFIRMADA",
  entrada: "2027-01-10",
  salida: "2027-01-12",
  horaEntrada: "14:00",
  horaSalida: "10:00",
  entradaRegistradaEn: null,
  ahora: arg("2027-01-10", "09:00"),
  ...extra,
});
const ANTICIPADA = { tipo: "ENTRADA_ANTICIPADA", hora: "14:00", dia: null };
const TARDE = { tipo: "SALIDA_TARDE", hora: "10:00", dia: null };

describe("aviso de horario", () => {
  it("confirmada: antes de la hora del día de entrada avisa; a la hora, después o en otro día, no", () => {
    const en = (dia: string, hora: string) => avisoDeHorario(datos({ ahora: arg(dia, hora) }));
    expect(en("2027-01-10", "13:59")).toEqual(ANTICIPADA);
    expect(en("2027-01-10", "14:00")).toBeNull();
    expect(en("2027-01-10", "18:00")).toBeNull();
    expect(en("2027-01-11", "09:00")).toBeNull();
    // Las 22:00 de Argentina del día 10 son el 11 en UTC: sigue siendo el 10 y ya pasó la hora.
    expect(en("2027-01-10", "22:00")).toBeNull();
  });
  it("en la casa: pasada la hora del día de salida es tarde; otro día lleva la fecha; antes, nada", () => {
    const en = (dia: string, hora: string) =>
      avisoDeHorario(datos({ estado: "EN_CASA", ahora: arg(dia, hora) }));
    expect(en("2027-01-12", "10:01")).toEqual(TARDE);
    expect(en("2027-01-12", "10:00")).toBeNull();
    expect(en("2027-01-11", "23:00")).toBeNull();
    expect(en("2027-01-13", "08:00")).toEqual({ ...TARDE, dia: "2027-01-12" });
  });
  it("entró antes de hora: solo el día de su entrada, y la salida tarde le gana", () => {
    const en = (entro: Date, ahora: Date) =>
      avisoDeHorario(datos({ estado: "EN_CASA", entradaRegistradaEn: entro, ahora }));
    const temprano = arg("2027-01-10", "08:00");
    const ENTRO = { tipo: "ENTRO_ANTES", hora: "14:00", dia: null };
    expect(en(temprano, arg("2027-01-10", "20:00"))).toEqual(ENTRO);
    expect(en(temprano, arg("2027-01-11", "09:00"))).toBeNull();
    expect(en(temprano, arg("2027-01-12", "11:00"))).toEqual(TARDE);
    expect(en(arg("2027-01-10", "14:00"), arg("2027-01-10", "20:00"))).toBeNull();
  });
  it("cada habitación con su hora", () => {
    const propia = datos({ horaEntrada: "08:00", ahora: arg("2027-01-10", "09:00") });
    expect(avisoDeHorario(propia)).toBeNull();
  });
  it("cerrada, cancelada o no presentada: nada", () => {
    for (const estado of ["FINALIZADA", "CANCELADA", "NO_SHOW"]) {
      expect(avisoDeHorario(datos({ estado }))).toBeNull();
    }
  });
});
