import type { VistaDelPortal } from "../../../../../src/capacidades/experiencia/portal/vista-del-portal";
import estilos from "./PantallaDelPortalPublico.module.css";

export type PropsDePantallaDelPortalPublico = Readonly<{ vista: VistaDelPortal }>;

/**
 * El portal de la empresa que ve el comensal (maqueta `portal-de-la-empresa.html`): la A es un listado de tarjetas; la B, la imagen con una zona TRANSPARENTE por sucursal que tiene zona y, debajo, la tarjeta de las que no la tienen (dueño, 03/12/2026: así siguen
 * alcanzables). La zona solo se ve al apuntarla o con el foco del teclado (el nombre ya está dibujado en la imagen). Cada zona y cada tarjeta es un enlace con foco y con el nombre «Ver la carta de …». Sin textos propios: todo llega resuelto en la vista, y no se arma
 * ningún atributo `style` (la CSP no lo deja): los colores y la posición de las zonas salen en la hoja con el nonce que pone la página. Componente de servidor: no lleva JavaScript al navegador.
 */
export function PantallaDelPortalPublico({ vista }: PropsDePantallaDelPortalPublico) {
  return (
    <div className={estilos["pagina"]}>
      <header className={estilos["encabezado"]}>
        {vista.logo === null ? null : (
          <img className={estilos["logoDeLaEmpresa"]} src={vista.logo} alt="" />
        )}
        <p className={estilos["linea"]}>{vista.lineaSuperior}</p>
        <h1 className={estilos["titulo"]}>{vista.titulo}</h1>
      </header>
      <main className={estilos["contenido"]}>
        {vista.imagen === null ? null : (
          <div className={estilos["detras"]}>
            <div className={estilos["lienzo"]}>
              {/* Imagen servida por esta misma aplicación (la CSP no deja las de otro sitio); decorativa: cada zona lleva su propio nombre. */}
              <img className={estilos["imagen"]} src={vista.imagen} alt="" />
              {vista.zonas.map((z) => (
                <a
                  key={z.clase}
                  className={`${estilos["zona"] ?? ""} ${z.clase}`}
                  href={z.href}
                  aria-label={z.etiqueta}
                />
              ))}
            </div>
          </div>
        )}
        <ul className={estilos["tarjetas"]}>
          {vista.tarjetas.map((t) => (
            <li
              key={t.href}
              className={`${estilos["tarjeta"] ?? ""} ${t.clase ?? ""} ${t.clase === null ? "" : (estilos["conColor"] ?? "")}`}
            >
              {t.logo === null ? null : <img className={estilos["logo"]} src={t.logo} alt="" />}
              {t.foto === null ? null : <img className={estilos["foto"]} src={t.foto} alt="" />}
              <div className={estilos["datos"]}>
                <a className={estilos["enlace"]} href={t.href} aria-label={t.etiqueta}>
                  {t.nombre}
                </a>
                {t.telefono === null || t.hrefDelTelefono === null ? null : (
                  <a className={estilos["telefono"]} href={t.hrefDelTelefono}>
                    {t.telefono}
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
