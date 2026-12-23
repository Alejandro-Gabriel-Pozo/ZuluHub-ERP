import type { ReactNode } from "react";
import {
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  CircleCheck,
  Clock,
  FileText,
  House,
  Info,
  LogOut,
  Menu,
  OctagonAlert,
  Search,
  Share2,
  TriangleAlert,
  UserRound,
  WifiOff,
  X,
  type LucideProps,
} from "lucide-react";

/**
 * Catálogo cerrado de íconos de la interfaz ([02] §4.2). La clave nombra el SIGNIFICADO en Pedernal,
 * no el dibujo ni la librería: cambiar de juego de íconos toca solo este archivo. Es la ÚNICA puerta a
 * `lucide-react` (R-W6); una clave que no está acá no compila. La marca no elige íconos en v1.
 * Solo hay las claves que algún componente usa: cada pantalla suma las suyas (`cobrar`, `ticket`, `caja`…)
 * cuando exista, y una clave que nadie usa se quita (lo verifica `Icono.test.tsx`).
 */
export const CATALOGO_DE_ICONOS = {
  // Estado: siempre van con su texto (el color solo no comunica).
  "estado-peligro": (atributos: LucideProps) => <OctagonAlert {...atributos} />,
  "estado-exito": (atributos: LucideProps) => <CircleCheck {...atributos} />,
  "estado-aviso": (atributos: LucideProps) => <TriangleAlert {...atributos} />,
  "estado-info": (atributos: LucideProps) => <Info {...atributos} />,
  // Patrones de la interfaz.
  "sin-conexion": (atributos: LucideProps) => <WifiOff {...atributos} />,
  cerrar: (atributos: LucideProps) => <X {...atributos} />,
  // «‹» de la barra de una vista que vuelve a la anterior (cobro, maqueta `venta-rapida-v4.html:854`).
  atras: (atributos: LucideProps) => <ChevronLeft {...atributos} />,
  reloj: (atributos: LucideProps) => <Clock {...atributos} />,
  // Navegación del mostrador y sesión (W5).
  inicio: (atributos: LucideProps) => <House {...atributos} />,
  empresa: (atributos: LucideProps) => <Building2 {...atributos} />,
  cuenta: (atributos: LucideProps) => <UserRound {...atributos} />,
  salir: (atributos: LucideProps) => <LogOut {...atributos} />,
  // Facturador: el módulo de comprobantes. Ícono «Comprobantes» (hoja con renglones): Aprobado por el dueño el 2026-10-29 (respuesta en la sesión web del carril web).
  comprobantes: (atributos: LucideProps) => <FileText {...atributos} />,
  // Carta pública (C-2).
  secciones: (atributos: LucideProps) => <Menu {...atributos} />,
  compartir: (atributos: LucideProps) => <Share2 {...atributos} />,
  buscar: (atributos: LucideProps) => <Search {...atributos} />,
  // La sucursal de la barra: el botón que abre la lista (flecha) y la sucursal con la que se trabaja (tilde).
  desplegar: (atributos: LucideProps) => <ChevronDown {...atributos} />,
  elegido: (atributos: LucideProps) => <Check {...atributos} />,
} as const satisfies Record<string, (atributos: LucideProps) => ReactNode>;

export type ClaveDeIcono = keyof typeof CATALOGO_DE_ICONOS;

/** Escala cerrada ([02] §4.3): nada de tamaños sueltos. */
export const TAMANOS_DE_ICONO = { chico: 16, medio: 20, grande: 24 } as const;
export type TamanoDeIcono = keyof typeof TAMANOS_DE_ICONO;
