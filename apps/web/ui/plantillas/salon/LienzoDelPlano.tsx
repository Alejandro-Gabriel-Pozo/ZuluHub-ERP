import {
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as EventoDePuntero,
  type KeyboardEvent as EventoDeTecla,
} from "react";
import { CuerpoDeLaFigura, PatronDeRayas, UNIDAD } from "./DibujoDelPlano";
import estilos from "./EditorDelSalon.module.css";
import type { Analisis, Elemento } from "./modelo-del-editor";
import type { Giro } from "./modelo-de-orientacion";
import type { TextosDelEditor } from "./textos-del-editor";

const MARGEN = 28;

const conNumero = (plantilla: string, numero: number | null): string =>
  plantilla.replace("{numero}", String(numero ?? ""));

export type PropsDelLienzo = Readonly<{
  elementos: readonly Elemento[];
  columnas: number;
  filas: number;
  textos: TextosDelEditor;
  /** `editor`: el gerente arma (cuadrícula, marcos, candados, teclado); `mozo`: solo mira, girado, con el estado de cada mesa. */
  modo: "editor" | "mozo";
  giro?: Giro;
  elegida?: string | null;
  analisis?: Analisis;
  alElegir?: (clave: string | null) => void;
  alEmpezarAArrastrar?: (clave: string, columnaFraccion: number, filaFraccion: number) => void;
  alArrastrar?: (columnaFraccion: number, filaFraccion: number) => void;
  alSoltar?: () => void;
  alTocarUnaTecla?: (clave: string, evento: EventoDeTecla<SVGGElement>) => void;
}>;

/**
 * El plano dibujado como un plano de arquitecto (SVG, 14 × 9 casillas de 40 unidades): lo usa el editor del gerente y, girado y sin interacción, la vista previa del mozo. Los números de las mesas no giran. El rótulo escala para
 * verse a 16 px o más (letra mínima del sistema). Todo se dibuja con atributos SVG y clases (nada de `style=` en el HTML).
 */
export function LienzoDelPlano({
  elementos,
  columnas,
  filas,
  textos,
  modo,
  giro = 0,
  elegida = null,
  analisis,
  alElegir,
  alEmpezarAArrastrar,
  alArrastrar,
  alSoltar,
  alTocarUnaTecla,
}: PropsDelLienzo) {
  const idDeRayas = `rayas-${useId().replaceAll(":", "")}`;
  const svg = useRef<SVGSVGElement | null>(null);
  const editor = modo === "editor";
  const ancho = columnas * UNIDAD;
  const alto = filas * UNIDAD;
  const alLado = giro === 90 || giro === 270;
  const vw = (alLado ? alto : ancho) + 2 * MARGEN;
  const vh = (alLado ? ancho : alto) + 2 * MARGEN;

  // El rótulo se dibuja en unidades del plano (atributo `fontSize` del texto, sin px en la hoja de estilos) y se escala para que se lea a 16 px o más en pantalla.
  const [rotulo, setRotulo] = useState(22);
  useEffect(() => {
    const elemento = svg.current;
    if (elemento === null || typeof ResizeObserver === "undefined") return;
    const observador = new ResizeObserver(() => {
      const escala = elemento.getBoundingClientRect().width / vw;
      if (escala > 0) setRotulo(Math.round(Math.min(Math.max(16 / escala, 22), 32)));
    });
    observador.observe(elemento);
    return () => {
      observador.disconnect();
    };
  }, [vw]);

  const aCasillas = (e: EventoDePuntero<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const k = vw / r.width;
    return {
      x: ((e.clientX - r.left) * k - MARGEN) / UNIDAD,
      y: ((e.clientY - r.top) * k - MARGEN) / UNIDAD,
    };
  };
  const claveDe = (blanco: EventTarget): string | null => {
    const g = blanco instanceof Element ? blanco.closest<SVGGElement>("[data-clave]") : null;
    return g?.dataset["clave"] ?? null;
  };

  return (
    <svg
      ref={svg}
      className={estilos["plano"]}
      data-modo={modo}
      viewBox={`0 0 ${String(vw)} ${String(vh)}`}
      role={editor ? "group" : "img"}
      aria-label={editor ? textos.plano : undefined}
      aria-hidden={editor ? undefined : "true"}
      onPointerDown={
        editor
          ? (e) => {
              const clave = claveDe(e.target);
              alElegir?.(clave);
              if (clave === null) return;
              const elemento = elementos.find((x) => x.clave === clave);
              if (elemento === undefined || elemento.conCuenta) return;
              const p = aCasillas(e);
              alEmpezarAArrastrar?.(clave, p.x - (elemento.columna - 1), p.y - (elemento.fila - 1));
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Sin captura del puntero el arrastre sigue por los eventos del propio plano.
              }
            }
          : undefined
      }
      onPointerMove={
        editor
          ? (e) => {
              const p = aCasillas(e);
              alArrastrar?.(p.x, p.y);
            }
          : undefined
      }
      onPointerUp={editor ? () => alSoltar?.() : undefined}
      onPointerCancel={editor ? () => alSoltar?.() : undefined}
    >
      <PatronDeRayas id={idDeRayas} />
      <g
        transform={`translate(${String(vw / 2)} ${String(vh / 2)}) rotate(${String(giro)}) translate(${String(-(ancho + 2 * MARGEN) / 2)} ${String(-(alto + 2 * MARGEN) / 2)})`}
      >
        <g transform={`translate(${String(MARGEN)} ${String(MARGEN)})`}>
          <rect className={estilos["papel"]} x={0} y={0} width={ancho} height={alto} />
          {editor ? (
            <g className={estilos["grilla"]}>
              {Array.from({ length: columnas - 1 }, (_, i) => (
                <line
                  key={`c${String(i)}`}
                  x1={(i + 1) * UNIDAD}
                  y1={0}
                  x2={(i + 1) * UNIDAD}
                  y2={alto}
                />
              ))}
              {Array.from({ length: filas - 1 }, (_, i) => (
                <line
                  key={`f${String(i)}`}
                  x1={0}
                  y1={(i + 1) * UNIDAD}
                  x2={ancho}
                  y2={(i + 1) * UNIDAD}
                />
              ))}
            </g>
          ) : null}
          <rect
            className={estilos["marco-del-salon"]}
            x={3}
            y={3}
            width={ancho - 6}
            height={alto - 6}
          />
          {elementos.map((e) => {
            const x = (e.columna - 1) * UNIDAD;
            const y = (e.fila - 1) * UNIDAD;
            const w = e.ancho * UNIDAD;
            const h = e.alto * UNIDAD;
            const mal =
              analisis !== undefined &&
              (analisis.superpuestos.has(e.clave) || analisis.repetidos.has(e.clave));
            const nombre =
              e.clase === "MESA"
                ? conNumero(textos.mesaN, e.numero)
                : (textos.opciones[e.tipo === "FUERA_DEL_SALON" ? "" : opcionDeFigura(e)] ?? "");
            const sobre = !editor && e.estado === "OCUPADA";
            return (
              <g
                key={e.clave}
                className={editor ? estilos["figura"] : undefined}
                data-clave={editor ? e.clave : undefined}
                data-elegida={editor && elegida === e.clave ? "si" : undefined}
                data-mal={editor && mal ? "si" : undefined}
                data-bloqueada={editor && e.conCuenta ? "si" : undefined}
                tabIndex={editor ? 0 : undefined}
                role={editor ? "button" : "presentation"}
                aria-pressed={editor ? elegida === e.clave : undefined}
                aria-label={
                  editor
                    ? `${nombre}${e.conCuenta ? `, ${conNumero(textos.avisoCuentaAbierta, e.numero)}` : ""}`
                    : undefined
                }
                onKeyDown={editor ? (ev) => alTocarUnaTecla?.(e.clave, ev) : undefined}
              >
                <rect
                  className={estilos["marco"]}
                  x={x + 1}
                  y={y + 1}
                  width={w - 2}
                  height={h - 2}
                  rx={6}
                />
                <g transform={`translate(${String(x)} ${String(y)})`}>
                  <CuerpoDeLaFigura e={e} idDeRayas={idDeRayas} />
                </g>
                {e.clase === "MESA" ? (
                  <text
                    className={estilos["numero"]}
                    fontSize={rotulo}
                    data-sobre={sobre ? "si" : undefined}
                    x={x + w / 2}
                    y={y + h / 2}
                    textAnchor="middle"
                    dominantBaseline="central"
                    transform={`rotate(${String(-giro)} ${String(x + w / 2)} ${String(y + h / 2)})`}
                  >
                    {e.numero}
                  </text>
                ) : null}
                {e.tipo === "COCINA" ? (
                  <g
                    transform={`rotate(${String(-giro)} ${String(x + w / 2)} ${String(y + h / 2)})`}
                  >
                    <rect
                      className={estilos["rotulo-fondo"]}
                      x={x + w / 2 - 52}
                      y={y + h / 2 - 20}
                      width={104}
                      height={40}
                      rx={6}
                    />
                    <text
                      className={estilos["rotulo"]}
                      fontSize={rotulo}
                      x={x + w / 2}
                      y={y + h / 2}
                      textAnchor="middle"
                      dominantBaseline="central"
                    >
                      {nombre}
                    </text>
                  </g>
                ) : null}
                {editor && e.conCuenta ? (
                  <g
                    transform={`translate(${String(x + w - 14)} ${String(y + 14)})`}
                    aria-hidden="true"
                  >
                    <rect
                      className={estilos["candado"]}
                      x={-8}
                      y={-3}
                      width={16}
                      height={12}
                      rx={2}
                    />
                    <path className={estilos["candado-arco"]} d="M-5 -3 V-6 a5 5 0 0 1 10 0 V-3" />
                  </g>
                ) : null}
              </g>
            );
          })}
        </g>
      </g>
    </svg>
  );
}

/** El id de la opción de la paleta de una figura (para su nombre); las figuras son las del tipo. */
function opcionDeFigura(e: Elemento): string {
  return e.tipo;
}
