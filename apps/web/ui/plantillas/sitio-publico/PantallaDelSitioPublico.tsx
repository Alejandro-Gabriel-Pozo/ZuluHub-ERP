import type { VistaDelSitio } from "../../../../../src/capacidades/experiencia/sitio/vista-del-sitio";
import estilos from "./PantallaDelSitioPublico.module.css";

/**
 * La página de inicio del sitio de una empresa: un solo `h1`, el texto en párrafos y la grilla de tarjetas. Sin textos propios: todo llega resuelto en la vista.
 * Componente de servidor: no lleva JavaScript al navegador.
 */
export function PantallaDelSitioPublico({
  vista,
  enlaceAlAlojamiento,
}: Readonly<{ vista: VistaDelSitio; enlaceAlAlojamiento: string }>) {
  return (
    <div className={estilos["pagina"]}>
      <header className={estilos["encabezado"]}>
        <h1 className={estilos["titulo"]}>{vista.encabezado}</h1>
      </header>
      <main className={estilos["contenido"]}>
        {vista.parrafos.map((renglones, i) => (
          <p key={i} className={estilos["parrafo"]}>
            {renglones.join("\n")}
          </p>
        ))}
        {vista.alojamiento.length === 0 ? null : (
          <a className={estilos["enlace"]} href="/alojamiento">
            {enlaceAlAlojamiento}
          </a>
        )}
        {vista.tarjetas.length === 0 ? null : (
          <section className={estilos["sucursales"]}>
            {vista.tituloDeSucursales === null ? null : (
              <h2 className={estilos["subtitulo"]}>{vista.tituloDeSucursales}</h2>
            )}
            <ul className={estilos["tarjetas"]}>
              {vista.tarjetas.map((t, i) => (
                <li key={i} className={estilos["tarjeta"]}>
                  {t.foto === null ? null : <img className={estilos["foto"]} src={t.foto} alt="" />}
                  <p className={estilos["nombre"]}>{t.nombre}</p>
                  {t.telefono === null || t.hrefDelTelefono === null ? null : (
                    <a className={estilos["enlace"]} href={t.hrefDelTelefono}>
                      {t.telefono}
                    </a>
                  )}
                  {t.carta === null ? null : (
                    <a className={estilos["enlace"]} href={t.carta.href}>
                      {t.carta.texto}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}

/** Los tipos de habitación por sucursal, con el teléfono para consultar. Sin precios, fotos ni reserva. El encabezado del sitio vuelve al inicio. */
export function PantallaDeAlojamiento({
  vista,
  titulo,
}: Readonly<{ vista: VistaDelSitio; titulo: string }>) {
  return (
    <div className={estilos["pagina"]}>
      <header className={estilos["encabezado"]}>
        <a className={estilos["enlace"]} href="/">
          {vista.encabezado}
        </a>
        <h1 className={estilos["titulo"]}>{titulo}</h1>
      </header>
      <main className={estilos["contenido"]}>
        {vista.alojamiento.map((s, i) => (
          <section key={i} className={estilos["sucursales"]}>
            <h2 className={estilos["subtitulo"]}>{s.nombre}</h2>
            {s.telefono === null || s.hrefDelTelefono === null ? null : (
              <a className={estilos["enlace"]} href={s.hrefDelTelefono}>
                {s.telefono}
              </a>
            )}
            <ul className={estilos["tarjetas"]}>
              {s.tipos.map((t, j) => (
                <li key={j} className={estilos["tarjeta"]}>
                  <p className={estilos["nombre"]}>{t.nombre}</p>
                  <p className={estilos["parrafo"]}>{t.capacidad}</p>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </div>
  );
}
