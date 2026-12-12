import type { Elemento } from "./modelo-del-editor";
import estilos from "./EditorDelSalon.module.css";

/** Las unidades del dibujo por casilla: el plano se dibuja como un plano de arquitecto visto desde arriba, y la pantalla lo escala. */
export const UNIDAD = 40;

const SILLA_LARGO = 16;
const SILLA_GRUESO = 9;
const MARGEN_DE_LA_MESA = 20;

/** Sillas a lo largo de un lado: una cada casilla menos una, al menos una; centradas. Es un dibujo, no la capacidad de la mesa. */
const sillasDeUnLado = (largo: number): number => Math.max(1, Math.floor(largo / UNIDAD) - 1);

function Mesa({ e, w, h }: Readonly<{ e: Elemento; w: number; h: number }>) {
  const cuerpo = {
    x: MARGEN_DE_LA_MESA,
    y: MARGEN_DE_LA_MESA,
    ancho: w - 2 * MARGEN_DE_LA_MESA,
    alto: h - 2 * MARGEN_DE_LA_MESA,
  };
  const arriba = sillasDeUnLado(w);
  const costado = sillasDeUnLado(h);
  const sillas = [
    ...Array.from({ length: arriba }, (_, i) => {
      const cx = (w * (i + 1)) / (arriba + 1);
      return [
        {
          x: cx - SILLA_LARGO / 2,
          y: MARGEN_DE_LA_MESA - SILLA_GRUESO - 2,
          ancho: SILLA_LARGO,
          alto: SILLA_GRUESO,
        },
        {
          x: cx - SILLA_LARGO / 2,
          y: h - MARGEN_DE_LA_MESA + 2,
          ancho: SILLA_LARGO,
          alto: SILLA_GRUESO,
        },
      ];
    }).flat(),
    ...Array.from({ length: costado }, (_, i) => {
      const cy = (h * (i + 1)) / (costado + 1);
      return [
        {
          x: MARGEN_DE_LA_MESA - SILLA_GRUESO - 2,
          y: cy - SILLA_LARGO / 2,
          ancho: SILLA_GRUESO,
          alto: SILLA_LARGO,
        },
        {
          x: w - MARGEN_DE_LA_MESA + 2,
          y: cy - SILLA_LARGO / 2,
          ancho: SILLA_GRUESO,
          alto: SILLA_LARGO,
        },
      ];
    }).flat(),
  ];
  return (
    <>
      {sillas.map((s) => (
        <rect
          key={`${String(s.x)},${String(s.y)}`}
          className={estilos["silla"]}
          x={s.x}
          y={s.y}
          width={s.ancho}
          height={s.alto}
          rx={3}
        />
      ))}
      {e.tipo === "REDONDA" ? (
        <ellipse
          className={estilos["mesa"]}
          data-estado={e.estado ?? "LIBRE"}
          cx={w / 2}
          cy={h / 2}
          rx={cuerpo.ancho / 2}
          ry={cuerpo.alto / 2}
        />
      ) : (
        <rect
          className={estilos["mesa"]}
          data-estado={e.estado ?? "LIBRE"}
          x={cuerpo.x}
          y={cuerpo.y}
          width={cuerpo.ancho}
          height={cuerpo.alto}
          rx={5}
        />
      )}
    </>
  );
}

function Barra({ w, h }: Readonly<{ w: number; h: number }>) {
  const horizontal = w >= h;
  const largo = horizontal ? w : h;
  const banquetas = Math.max(1, Math.floor(largo / UNIDAD));
  return (
    <>
      {horizontal ? (
        <rect className={estilos["barra"]} x={4} y={4} width={w - 8} height={UNIDAD - 8} rx={4} />
      ) : (
        <rect className={estilos["barra"]} x={4} y={4} width={UNIDAD - 8} height={h - 8} rx={4} />
      )}
      {Array.from({ length: banquetas }, (_, i) => (
        <circle
          key={i}
          className={estilos["banqueta"]}
          cx={horizontal ? UNIDAD / 2 + i * UNIDAD : w - UNIDAD / 2}
          cy={horizontal ? h - UNIDAD / 2 : UNIDAD / 2 + i * UNIDAD}
          r={10}
        />
      ))}
    </>
  );
}

/** Lo que dibuja cada figura (la forma de cada una, como en la maqueta). La puerta lleva su hoja abierta y su arco de giro; la cocina, rayas. */
export function CuerpoDeLaFigura({ e, idDeRayas }: Readonly<{ e: Elemento; idDeRayas: string }>) {
  if (e.clase === "MESA") return <Mesa e={e} w={e.ancho * UNIDAD} h={e.alto * UNIDAD} />;
  return <CuerpoDeUnaFigura tipo={e.tipo} ancho={e.ancho} alto={e.alto} idDeRayas={idDeRayas} />;
}

/** El dibujo de una figura que no es mesa (sola, sin el resto del elemento): lo usa el editor y el plano del mozo. */
export function CuerpoDeUnaFigura({
  tipo,
  ancho,
  alto,
  idDeRayas,
}: Readonly<{ tipo: string; ancho: number; alto: number; idDeRayas: string }>) {
  const w = ancho * UNIDAD;
  const h = alto * UNIDAD;
  switch (tipo) {
    case "BARRA":
      return <Barra w={w} h={h} />;
    case "PARED":
      return w >= h ? (
        <rect className={estilos["pared"]} x={0} y={h / 2 - 7} width={w} height={14} />
      ) : (
        <rect className={estilos["pared"]} x={w / 2 - 7} y={0} width={14} height={h} />
      );
    case "PUERTA":
      return (
        <>
          <path
            className={estilos["arco"]}
            d={`M ${String(w)} 0 A ${String(w)} ${String(h)} 0 0 1 0 ${String(h)}`}
          />
          <line className={estilos["hoja"]} x1={0} y1={0} x2={0} y2={h} />
        </>
      );
    case "COLUMNA":
      return (
        <rect className={estilos["columna"]} x={w / 2 - 13} y={h / 2 - 13} width={26} height={26} />
      );
    default:
      // Cocina y zona fuera del salón: rayas.
      return (
        <rect
          className={estilos["rayada"]}
          x={3}
          y={3}
          width={w - 6}
          height={h - 6}
          fill={`url(#${idDeRayas})`}
        />
      );
  }
}

/** El patrón de rayas de la cocina y de lo que está fuera del salón; el id lo pone quien arma el dibujo (uno por plano). */
export function PatronDeRayas({ id }: Readonly<{ id: string }>) {
  return (
    <defs>
      <pattern
        id={id}
        width={10}
        height={10}
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <line className={estilos["raya"]} x1={0} y1={0} x2={0} y2={10} />
      </pattern>
    </defs>
  );
}
