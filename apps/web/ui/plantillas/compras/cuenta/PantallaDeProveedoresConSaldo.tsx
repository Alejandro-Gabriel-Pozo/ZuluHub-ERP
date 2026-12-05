import { EnlaceDeAccion } from "../../../componentes/EnlaceDeAccion";
import estilos from "../Compras.module.css";
import { rutaDeLaFichaDelProveedor } from "../proveedor/modelo-de-ficha-de-proveedor";
import { direccionDeProveedoresConSaldo } from "../rutas-de-compras";
import {
  armarLaLista,
  type OrdenDeLaLista,
  type ProveedorConSaldoParaLaLista,
} from "./modelo-de-saldos";
import type { TextosDeSaldos } from "./textos-de-saldos";

export type PropsDePantallaDeProveedoresConSaldo = Readonly<{
  proveedores: readonly ProveedorConSaldoParaLaLista[];
  orden: OrdenDeLaLista;
  textos: TextosDeSaldos;
}>;

/**
 * «Proveedores con saldo» (maqueta `cuenta-corriente-proveedores.html`; Compras CP-5b): un proveedor por fila con lo que se le debe («Debemos»), lo que queda a favor y cuántas facturas vencidas tiene. SOLO LECTURA. Se entra tocando
 * la fila, que es un enlace cuyo nombre accesible es todo su texto, con el nombre completo del proveedor (sin botón con texto recortado y sin un `aria-label` que no coincida con lo que se ve). Se ordena por «Debemos» (por defecto) o por «vencida» tocando el encabezado: el orden viaja en la dirección, solo uno de los dos.
 * Sin proveedores con saldo: «Sin resultados». Sin estado ni hooks: es una página de servidor. El `h1` lo pone el armazón. Mostrar no es autorizar: el servidor rechazó antes de leer a quien no puede ver saldos.
 */
export function PantallaDeProveedoresConSaldo({
  proveedores,
  orden,
  textos,
}: PropsDePantallaDeProveedoresConSaldo) {
  const filas = armarLaLista(proveedores, orden);
  return (
    <div className={estilos["cuerpo"]}>
      <div className={estilos["renglon"]}>
        <EnlaceDeAccion
          href={direccionDeProveedoresConSaldo("debemos")}
          variante={orden === "debemos" ? "primaria" : "secundaria"}
        >
          {textos.debemos}
        </EnlaceDeAccion>
        <EnlaceDeAccion
          href={direccionDeProveedoresConSaldo("vencidas")}
          variante={orden === "vencidas" ? "primaria" : "secundaria"}
        >
          {textos.vencida}
        </EnlaceDeAccion>
      </div>
      {filas.length === 0 ? (
        <p className={estilos["suave"]}>{textos.sinResultados}</p>
      ) : (
        <ul className={estilos["lista"]}>
          {filas.map((f) => (
            <li key={f.proveedorId}>
              <a className={estilos["fila"]} href={rutaDeLaFichaDelProveedor(f.proveedorId)}>
                <span className={estilos["titulo"]}>{f.nombre}</span>{" "}
                <span className={estilos["segunda"]}>
                  {textos.debemos}: {f.debemos}
                </span>{" "}
                {f.aFavor === null ? null : (
                  <span className={estilos["segunda"]}>
                    {textos.saldoAFavor}: {f.aFavor}
                  </span>
                )}{" "}
                {f.vencidas === 0 ? null : (
                  <span className={estilos["importe"]}>
                    {String(f.vencidas)} · {textos.vencida}
                  </span>
                )}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
