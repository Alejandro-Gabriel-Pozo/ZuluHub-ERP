import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../../componentes/Aviso";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { BloqueDeCaja, type AccionesDelServidorDeCaja } from "./BloqueDeCaja.cliente";
import { RUTAS_DE_CAJA, type AccionesDeLaPantallaDeCaja } from "./lista-de-caja";
import type { BloqueosDeLaCaja, CajaDeLaPantalla } from "./modelo-de-la-caja";
import type { ConteoDeLaCaja } from "./modelo-de-conteo-de-caja";
import estilos from "./PantallaDeCaja.module.css";

/** Una caja con lo que hay que contar si su sesión está en cierre (o por qué no se pudo leer). */
export type CajaParaDibujar = Readonly<{
  caja: CajaDeLaPantalla;
  conteo: ConteoDeLaCaja | null;
  errorDelConteo: ErrorPublico | null;
  bloqueos?: BloqueosDeLaCaja | undefined;
}>;

export type PropsDePantallaDeCaja = Readonly<{
  cajas: readonly CajaParaDibujar[];
  permisos: AccionesDeLaPantallaDeCaja;
  acciones: AccionesDelServidorDeCaja;
  largoMaximoDelTexto: number;
  /** ¿Puede crear cajas (`cajas.crear`)? Solo decide si, sin ninguna caja, se ofrece el enlace a «Cajas» o se dice a quién pedírselo. Por omisión `false`: ante la duda no se ofrece. */
  puedeCrearCajas?: boolean;
  /** Rótulos de las mesas con cuenta abierta: se muestran al contar (DEC-CAJ-157). */
  mesasAbiertas?: readonly string[];
}>;

/**
 * La pantalla «Caja» del mostrador (maqueta `caja.html`): un bloque por cada caja activa de la sucursal, cada uno con su propia caja (abrir manda su `cajaId`; cada caja tiene su sesión).
 * Sin ninguna caja (una sucursal que nació sin la «Caja 1» por defecto) no queda en blanco: dice qué falta (`caja.configuracion.falta_caja`) y a quien puede crear cajas lo lleva a «Cajas»; a los demás les dice
 * que se lo pidan a quien administra, sin enlace (DEC-CAJ-106). Los demás textos los resuelve cada bloque desde el catálogo.
 */
export function PantallaDeCaja({
  cajas,
  permisos,
  acciones,
  largoMaximoDelTexto,
  puedeCrearCajas = false,
  mesasAbiertas,
}: PropsDePantallaDeCaja) {
  if (cajas.length === 0) {
    return (
      <div className={estilos["raiz"]}>
        <Aviso
          tono="aviso"
          accion={
            puedeCrearCajas ? (
              <EnlaceDeAccion href={RUTAS_DE_CAJA.cajas}>
                {texto({}, "caja.cajas.titulo")}
              </EnlaceDeAccion>
            ) : undefined
          }
        >
          {texto({}, "caja.configuracion.falta_caja")}
          {puedeCrearCajas ? null : (
            <> {texto({}, "caja.configuracion.pedirselo_a_quien_administra")}</>
          )}
        </Aviso>
      </div>
    );
  }
  return (
    <div className={estilos["raiz"]}>
      {cajas.map((c) => (
        <BloqueDeCaja
          key={c.caja.cajaId}
          mesasAbiertas={mesasAbiertas}
          caja={c.caja}
          conteo={c.conteo}
          errorDelConteo={c.errorDelConteo}
          bloqueos={c.bloqueos}
          permisos={permisos}
          acciones={acciones}
          largoMaximoDelTexto={largoMaximoDelTexto}
        />
      ))}
    </div>
  );
}
