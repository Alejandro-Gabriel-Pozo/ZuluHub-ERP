import { Boton } from "../../../componentes/Boton.cliente";
import { AvisoDeCbuFaltante, type AvisoDeCbu } from "../proveedor/AvisoDeCbuFaltante";

/** Lo que va debajo del buscador de proveedor de «Nueva compra»: el aviso de CBU y, con permiso (`textoDeAgregar`), «Agregar proveedor». */
export function PieDelProveedor({
  proveedorId,
  avisoDeCbu,
  textoDeAgregar,
  editable,
  alAgregar,
}: Readonly<{
  proveedorId: string | undefined;
  avisoDeCbu: AvisoDeCbu | null | undefined;
  textoDeAgregar: string | null;
  editable: boolean;
  alAgregar: () => void;
}>) {
  return (
    <>
      <AvisoDeCbuFaltante proveedorId={proveedorId} aviso={avisoDeCbu} />
      {textoDeAgregar === null ? null : (
        <Boton ancho="completo" variante="secundaria" deshabilitado={!editable} alTocar={alAgregar}>
          {textoDeAgregar}
        </Boton>
      )}
    </>
  );
}
