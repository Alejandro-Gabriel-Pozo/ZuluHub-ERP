import estilos from "./PantallaDelPortalPublico.module.css";

export type PropsDeEnlaceAlPortal = Readonly<{ href: string; texto: string }>;

/** El enlace «← PORTAL» al tope de una carta cuya empresa tiene portal que se sirve. Componente de servidor, sin textos propios (llega resuelto) y sin JavaScript. */
export function EnlaceAlPortal({ href, texto }: PropsDeEnlaceAlPortal) {
  return (
    <nav className={estilos["volver"]}>
      <a className={estilos["enlaceDeVuelta"]} href={href}>
        {texto}
      </a>
    </nav>
  );
}
