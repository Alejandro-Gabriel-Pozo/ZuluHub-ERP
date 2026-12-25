import { Boton } from "../../componentes/Boton.cliente";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Insignia } from "../../componentes/Insignia";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import {
  AvisoDeCambiosDeLaFamilia,
  ProveedorDeCambiosDeLaFamilia,
} from "./CambiosDeLaFamilia.cliente";
import { FormularioDeInterruptoresDeFamilia } from "./FormularioDeInterruptoresDeFamilia.cliente";
import { ListaDeMiembrosDeFamilia } from "./ListaDeMiembrosDeFamilia.cliente";
import estilos from "./PantallaDeLaFamilia.module.css";
import type { FichaDeFamiliaArmada } from "./modelo-de-familia";

export type PropsDePantallaDeLaFamilia = Readonly<{
  ficha: FichaDeFamiliaArmada;
  /** `guardarInterruptoresDeFamiliaAccion` ya ligada a la familia y a la versión que se vieron. */
  accionDeInterruptores: AccionDeFormulario;
  /** Una acción de «Quitar» por producto (`quitarProductoDeFamiliaAccion` ya ligada), por el id del producto. */
  accionesDeQuitar: Readonly<Record<string, AccionDeFormulario>>;
  /** Una acción de «Nombre dentro de la familia» por producto (`cambiarNombreEnLaFamiliaAccion` ya ligada), por el id del producto. */
  accionesDeNombre: Readonly<Record<string, AccionDeFormulario>>;
}>;

/**
 * La ficha de una familia de productos (maqueta `familias.html`, vista «Ficha»): la marca «Desactivado» si lo está, los interruptores «Agrupar en la carta» y «Agrupar en el POS», sus productos con
 * «Quitar» y «Agregar producto» (solo si quien mira puede editar). No valida nada: el permiso y la versión los decide el servidor y su rechazo sale debajo del botón con el patrón común. Sin estado
 * propio: es una página de servidor. El `h1` (el nombre de la familia) lo pone el armazón.
 */
export function PantallaDeLaFamilia({
  ficha,
  accionDeInterruptores,
  accionesDeQuitar,
  accionesDeNombre,
}: PropsDePantallaDeLaFamilia) {
  return (
    <ProveedorDeCambiosDeLaFamilia>
      <div className={estilos["raiz"]}>
        {ficha.marca === null ? null : (
          <div className={estilos["marca"]}>
            <Insignia tono="aviso">{ficha.marca}</Insignia>
          </div>
        )}
        <FormularioDeInterruptoresDeFamilia
          interruptores={ficha.interruptores}
          accion={accionDeInterruptores}
        />
        <ListaDeMiembrosDeFamilia
          filas={ficha.miembros}
          acciones={accionesDeQuitar}
          accionesDeNombre={accionesDeNombre}
        />
        {ficha.agregar === null ? null : (
          <AvisoDeCambiosDeLaFamilia texto={ficha.avisoSinGuardar} />
        )}
        <div className={estilos["acciones"]}>
          {ficha.agregar === null ? null : (
            <EnlaceDeAccion href={ficha.agregar.href} variante="secundaria">
              {ficha.agregar.texto}
            </EnlaceDeAccion>
          )}
          {ficha.nombreDeLaFamilia.href === null ? (
            <Boton variante="secundaria" deshabilitado>
              {ficha.nombreDeLaFamilia.texto}
            </Boton>
          ) : (
            <EnlaceDeAccion href={ficha.nombreDeLaFamilia.href} variante="secundaria">
              {ficha.nombreDeLaFamilia.texto}
            </EnlaceDeAccion>
          )}
        </div>
      </div>
    </ProveedorDeCambiosDeLaFamilia>
  );
}
