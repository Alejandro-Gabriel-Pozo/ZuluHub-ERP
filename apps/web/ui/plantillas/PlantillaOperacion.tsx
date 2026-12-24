import type { ReactNode } from "react";
import { MenuLateral, type DestinoDeOperacion } from "./MenuLateral.cliente";
import estilos from "./PlantillaOperacion.module.css";

export type { DestinoDeOperacion } from "./MenuLateral.cliente";

/** De 3 a 5 destinos ([01] §7): el tipo lo exige, no hace falta contarlos en tiempo de ejecución. */
type DestinosDeOperacion =
  | readonly [DestinoDeOperacion, DestinoDeOperacion, DestinoDeOperacion]
  | readonly [DestinoDeOperacion, DestinoDeOperacion, DestinoDeOperacion, DestinoDeOperacion]
  | readonly [
      DestinoDeOperacion,
      DestinoDeOperacion,
      DestinoDeOperacion,
      DestinoDeOperacion,
      DestinoDeOperacion,
    ];

export type PropsDePlantillaOperacion = Readonly<{
  /** Título de la pantalla (el `h1`), ya resuelto. */
  titulo: string;
  /** Nombre accesible del menú lateral y del botón que lo abre («Navegación principal»). */
  etiquetaDeNavegacion: string;
  /** El texto del enlace para saltar al contenido. */
  textoDeSalto: string;
  destinos: DestinosDeOperacion;
  /** Franja de arriba (conexión, módulo en solo lectura, acceso asistido). */
  franjas?: ReactNode;
  /** Marca, empresa y estado de la sesión: va dentro del encabezado, arriba del título (un solo `banner`). */
  barraSuperior?: ReactNode;
  /** La flecha «‹» de la pantalla, entre el menú y el título (la pone el servidor: el armazón no conoce rutas). */
  volver?: ReactNode;
  /** Barra fija al pie, por ejemplo el total y «Cobrar» del mostrador. */
  barraDeAccion?: ReactNode;
  children: ReactNode;
}>;

/**
 * Armazón del mostrador en el celular: una tarea por pantalla y objetivos grandes. El menú es lateral (`MenuLateral`): un botón en la cabecera lo abre y lo cierra, con 3 a 5 destinos
 * (las áreas y los fijos). No dibuja ninguna pantalla: el contenido llega por `children`.
 */
export function PlantillaOperacion({
  titulo,
  etiquetaDeNavegacion,
  textoDeSalto,
  destinos,
  franjas,
  barraSuperior,
  volver,
  barraDeAccion,
  children,
}: PropsDePlantillaOperacion) {
  return (
    <div className={estilos["raiz"]}>
      <a href="#contenido" className={estilos["salto"]}>
        {textoDeSalto}
      </a>
      {franjas}
      <header className={estilos["encabezado"]}>
        {barraSuperior}
        <div className={estilos["cabecera"]}>
          <MenuLateral etiquetaDeNavegacion={etiquetaDeNavegacion} destinos={destinos} />
          {volver}
          <h1 className={estilos["titulo"]}>{titulo}</h1>
        </div>
      </header>
      <main id="contenido" className={estilos["principal"]} tabIndex={-1}>
        {children}
      </main>
      {barraDeAccion === undefined ? null : (
        <footer className={estilos["inferior"]}>{barraDeAccion}</footer>
      )}
    </div>
  );
}
