import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  rectanguloDeFigura,
  tipoDeFigura,
  type RectanguloDeFigura,
  type TipoDeFigura,
} from "../dominio/figuras";
import type { FiguraDeSalon } from "../persistencia/repositorio-de-figuras";
import type { CambioDeMesaDelPlano } from "./mesas-en-el-plano";
import type { ErrorDeSalon } from "./errores";

export type R<S> = Resultado<S, ErrorDeSalon>;

/** Lo más que se guarda de una vez (lista de permitidos del tamaño del pedido): el plano tiene 14 × 9 casillas, no hay más figuras que eso. */
export const MAXIMO_DE_CAMBIOS_DEL_PLANO = 100;

export type Medidas = Readonly<{ columna: number; fila: number; ancho: number; alto: number }>;

/** Un cambio del plano, tal como lo manda la pantalla. El `figuraId` de una figura nueva lo elige la pantalla: es la idempotencia del alta. */
export type CambioDelPlano =
  | (Medidas & Readonly<{ accion: "CREAR"; figuraId: string; tipo: string }>)
  | (Medidas & Readonly<{ accion: "CAMBIAR"; figuraId: string; versionEsperada: number }>)
  | Readonly<{ accion: "QUITAR"; figuraId: string; versionEsperada: number }>;

export type EntradaDeGuardarElPlano = Readonly<{
  sucursalId: string;
  cambios: readonly (CambioDelPlano | CambioDeMesaDelPlano)[];
}>;

export type SalidaDeGuardarElPlano = Readonly<{
  figuras: readonly Readonly<{ figuraId: string; version: number; yaExistia: boolean }>[];
  mesas: readonly Readonly<{ mesaId: string; version: number; yaExistia: boolean }>[];
}>;

export type Previsto =
  | Readonly<{
      tipo: "CREAR";
      id: string;
      figura: TipoDeFigura;
      rect: RectanguloDeFigura;
      existente: FiguraDeSalon | null;
    }>
  | Readonly<{
      tipo: "CAMBIAR";
      id: string;
      rect: RectanguloDeFigura;
      actual: FiguraDeSalon;
      version: number;
    }>
  | Readonly<{ tipo: "QUITAR"; id: string; actual: FiguraDeSalon; version: number }>;

export const mismoRectangulo = (a: RectanguloDeFigura, b: RectanguloDeFigura): boolean =>
  a.columna === b.columna && a.fila === b.fila && a.ancho === b.ancho && a.alto === b.alto;

export const rectDe = (f: FiguraDeSalon): RectanguloDeFigura => ({
  columna: f.columna,
  fila: f.fila,
  ancho: f.ancho,
  alto: f.alto,
});

export const paraAuditar = (tipo: string, r: RectanguloDeFigura) => ({
  tipo,
  columna: r.columna,
  fila: r.fila,
  ancho: r.ancho,
  alto: r.alto,
});

export const esEntero = (n: unknown): n is number => Number.isSafeInteger(n);

/** Fase 1 de `guardarElPlano`: se valida TODO el pedido de figuras antes de escribir nada y se arma lo previsto para cada cambio. */
export function preverLasFiguras(
  cambios: readonly CambioDelPlano[],
  existentes: ReadonlyMap<string, FiguraDeSalon>,
  sucursal: string,
): R<Previsto[]> {
  const previstos: Previsto[] = [];
  for (const cambio of cambios) {
    const actual = existentes.get(cambio.figuraId) ?? null;
    if (actual !== null && actual.sucursalId !== sucursal) return err("FIGURA_NO_ENCONTRADA");
    switch (cambio.accion) {
      case "CREAR": {
        const tipo = tipoDeFigura(cambio.tipo);
        if (!tipo.ok) return tipo;
        const rect = rectanguloDeFigura(tipo.valor, cambio);
        if (!rect.ok) return rect;
        previstos.push({
          tipo: "CREAR",
          id: cambio.figuraId,
          figura: tipo.valor,
          rect: rect.valor,
          existente: actual,
        });
        break;
      }
      case "CAMBIAR": {
        if (actual === null) return err("FIGURA_NO_ENCONTRADA");
        if (!esEntero(cambio.versionEsperada)) return err("PLANO_PEDIDO_INVALIDO");
        const rect = rectanguloDeFigura(actual.tipo, cambio);
        if (!rect.ok) return rect;
        previstos.push({
          tipo: "CAMBIAR",
          id: cambio.figuraId,
          rect: rect.valor,
          actual,
          version: cambio.versionEsperada,
        });
        break;
      }
      case "QUITAR": {
        if (actual === null) return err("FIGURA_NO_ENCONTRADA");
        if (!esEntero(cambio.versionEsperada)) return err("PLANO_PEDIDO_INVALIDO");
        previstos.push({
          tipo: "QUITAR",
          id: cambio.figuraId,
          actual,
          version: cambio.versionEsperada,
        });
        break;
      }
      default:
        return err("PLANO_PEDIDO_INVALIDO");
    }
  }
  return ok(previstos);
}
