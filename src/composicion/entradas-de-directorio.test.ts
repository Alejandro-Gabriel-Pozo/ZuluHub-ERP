import { describe, expect, it } from "vitest";
import {
  entradaDeAnonimizarParte,
  entradaDeBusquedaDePartes,
  entradaDeContacto,
  entradaDeEstadoDeParte,
  entradaDeParte,
  entradaDeQuitarContacto,
} from "./entradas-de-directorio";

const ID = "0b0b0b0b-1111-4222-8333-444444444444";
const OTRO = "0c0c0c0c-1111-4222-8333-444444444444";
const valor = <T>(r: { ok: true; valor: T } | { ok: false }) => (r.ok ? r.valor : "rechazado");

describe("la frontera del directorio: solo lo que el esquema declara", () => {
  it("búsqueda: los opcionales ausentes o en blanco son «sin dato» y no viaja nada de más", () => {
    expect(valor(entradaDeBusquedaDePartes({}))).toEqual({
      texto: null,
      rol: null,
      incluirDesactivadas: false,
      despuesDe: null,
    });
    expect(
      valor(
        entradaDeBusquedaDePartes({
          texto: "  ",
          rol: "PROVEEDOR",
          incluirDesactivadas: true,
          despuesDe: ID,
          empresaId: OTRO,
        }),
      ),
    ).toEqual({ texto: null, rol: "PROVEEDOR", incluirDesactivadas: true, despuesDe: ID });
    expect(valor(entradaDeBusquedaDePartes({ texto: "pan", rol: null, despuesDe: null }))).toEqual({
      texto: "pan",
      rol: null,
      incluirDesactivadas: false,
      despuesDe: null,
    });
    expect(entradaDeBusquedaDePartes({ rol: "OTRO" }).ok).toBe(false);
    expect(entradaDeBusquedaDePartes(null).ok).toBe(false);
  });

  const PARTE = {
    idempotencia: ID,
    guardarIgual: false,
    naturaleza: "PERSONA",
    nombre: "Ana",
    roles: ["CUSTOMER", "CUSTOMER"],
  };

  it("parte: cada campo opcional vacío es nulo y los roles no se repiten", () => {
    const opcionales = [
      "apellido",
      "alias",
      "documentoTipo",
      "documentoPais",
      "documentoNumero",
      "condicionIva",
      "email",
      "telefono",
      "calle",
      "numero",
      "codigoPostal",
      "localidad",
      "provincia",
      "nota",
    ];
    const r = valor(
      entradaDeParte({ ...PARTE, ...Object.fromEntries(opcionales.map((c) => [c, " "])) }),
    );
    expect(r).toMatchObject(Object.fromEntries(opcionales.map((c) => [c, null])));
    expect(r).toMatchObject({ roles: ["CUSTOMER"], nombre: "Ana" });
    expect(valor(entradaDeParte({ ...PARTE, email: "a@x.test" }))).toMatchObject({
      email: "a@x.test",
    });
    for (const falta of ["idempotencia", "guardarIgual", "naturaleza", "nombre", "roles"]) {
      expect(entradaDeParte({ ...PARTE, [falta]: undefined }).ok, falta).toBe(false);
    }
  });

  it("estado, anonimizar y contactos devuelven exactamente sus campos", () => {
    expect(valor(entradaDeEstadoDeParte({ parteId: ID, empresaId: OTRO }))).toEqual({
      parteId: ID,
    });
    expect(entradaDeEstadoDeParte({ parteId: "x" }).ok).toBe(false);
    expect(entradaDeAnonimizarParte({ parteId: ID, motivo: "porque sí" }).ok).toBe(false);
    expect(
      valor(
        entradaDeAnonimizarParte({
          parteId: ID,
          motivo: "BAJA_DE_EMPRESA",
          conReferenciaDelPedido: true,
          x: 1,
        }),
      ),
    ).toEqual({ parteId: ID, motivo: "BAJA_DE_EMPRESA", conReferenciaDelPedido: true });
    expect(valor(entradaDeContacto({ deParteId: ID, contactoId: OTRO, cargo: " " }))).toEqual({
      deParteId: ID,
      contactoId: OTRO,
      cargo: null,
    });
    expect(entradaDeContacto({ deParteId: ID }).ok).toBe(false);
    expect(
      valor(entradaDeQuitarContacto({ deParteId: ID, contactoId: OTRO, tipo: "T", x: 1 })),
    ).toEqual({ deParteId: ID, contactoId: OTRO, tipo: "T" });
    expect(entradaDeQuitarContacto({ deParteId: ID, contactoId: OTRO }).ok).toBe(false);
  });
});
