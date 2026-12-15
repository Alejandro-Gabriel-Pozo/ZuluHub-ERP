export type PropsDeDatosEstructurados = Readonly<{
  /** El JSON ya escapado para ir dentro de la etiqueta (`jsonParaEtiqueta`): acá no se arma ni se interpola nada. */
  json: string;
  /** El nonce del pedido; sin él no se pinta (la CSP es la de siempre y nada se emite sin nonce). */
  nonce: string | null;
}>;

/** Los datos estructurados de la página (schema.org) como un `<script type="application/ld+json" nonce>` del servidor. No se ejecuta: el navegador lo trata como datos. */
export function DatosEstructurados({ json, nonce }: PropsDeDatosEstructurados) {
  if (nonce === null) return null;
  return (
    <script type="application/ld+json" nonce={nonce}>
      {json}
    </script>
  );
}
