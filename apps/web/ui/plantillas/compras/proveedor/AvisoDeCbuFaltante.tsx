/** Lo que hace falta para avisar al cargar una factura: qué proveedores ya tienen cuenta y el texto. Sin números. */
export type AvisoDeCbu = Readonly<{ conCuenta: readonly string[]; texto: string }>;

/** «Falta el CBU de este proveedor», solo con un proveedor elegido que no tiene cuenta. Avisa: no frena la carga. */
export function AvisoDeCbuFaltante({
  proveedorId,
  aviso,
}: Readonly<{ proveedorId: string | undefined; aviso: AvisoDeCbu | null | undefined }>) {
  if (aviso === null || aviso === undefined || proveedorId === undefined) return null;
  return aviso.conCuenta.includes(proveedorId) ? null : <p role="status">{aviso.texto}</p>;
}
