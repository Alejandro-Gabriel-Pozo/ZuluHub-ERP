/**
 * Dos fichas parecidas que se leerían igual (mismo nombre y misma coincidencia) se distinguen con un dato más: el final del teléfono, el final del documento o el email, el primero que las separe a todas; si
 * ninguno solo alcanza, los que haya. Previene: que la persona elija al azar entre dos renglones idénticos y la plata quede en la ficha de otro.
 */
export type PistaDeParecido =
  | Readonly<{ tipo: "TELEFONO" | "DOCUMENTO"; termina: string }>
  | Readonly<{ tipo: "EMAIL"; email: string }>;

export type ParaDistinguir = Readonly<{
  /** Lo que ya se lee de la ficha: nombre y coincidencia. */
  seLee: string;
  telefonoDigitos: string | null;
  documentoNumero: string | null;
  email: string | null;
}>;

export type Distincion = Readonly<{
  pistas: readonly PistaDeParecido[];
  /** Ni con todo se separa de otra: no se puede elegir desde la lista. */
  indistinguible: boolean;
}>;

/** Cuántas cifras del final se muestran: alcanza para reconocerla sin exponer el número. */
const CIFRAS = 4;

const DATOS: readonly ((f: ParaDistinguir) => PistaDeParecido | null)[] = [
  (f) =>
    f.telefonoDigitos === null
      ? null
      : { tipo: "TELEFONO", termina: f.telefonoDigitos.slice(-CIFRAS) },
  (f) =>
    f.documentoNumero === null
      ? null
      : { tipo: "DOCUMENTO", termina: f.documentoNumero.slice(-CIFRAS) },
  (f) => (f.email === null ? null : { tipo: "EMAIL", email: f.email }),
];

const clave = (pistas: readonly (PistaDeParecido | null)[]): string => JSON.stringify(pistas);

export function distinguirParecidas(fichas: readonly ParaDistinguir[]): readonly Distincion[] {
  return fichas.map((ficha) => {
    const iguales = fichas.filter((f) => f.seLee === ficha.seLee);
    if (iguales.length === 1) return { pistas: [], indistinguible: false };
    const solo = DATOS.find(
      (dato) => new Set(iguales.map((f) => clave([dato(f)]))).size === iguales.length,
    );
    const elegidos = solo === undefined ? DATOS : [solo];
    const propias = clave(elegidos.map((d) => d(ficha)));
    return {
      pistas: elegidos.flatMap((d) => d(ficha) ?? []),
      indistinguible:
        iguales.filter((f) => clave(elegidos.map((d) => d(f))) === propias).length > 1,
    };
  });
}
