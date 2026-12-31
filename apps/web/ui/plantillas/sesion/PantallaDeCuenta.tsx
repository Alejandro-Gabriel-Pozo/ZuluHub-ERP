import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Icono } from "../../iconos/Icono";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import estilos from "./PantallaDeCuenta.module.css";
import { textoDelRol, type EmpresaParaMostrar } from "./textos-de-empresa";

export type PropsDePantallaDeCuenta = Readonly<{
  empresa: EmpresaParaMostrar;
  /** El renglón «Configuración fiscal» y adónde lleva; solo para quien tiene el permiso (lo decide el servidor). Sin él, no se muestra. */
  configuracionFiscal?: Readonly<{ texto: string; href: string }>;
  /** El renglón «Configuración» (lo que el negocio enciende o apaga); solo para quien puede cambiar algo (lo decide el servidor). Sin él, no se muestra. */
  configuracion?: Readonly<{ texto: string; href: string }>;
  /** El renglón «Contacto de la sucursal» y adónde lleva; solo para quien puede editar sucursales (lo decide el servidor). Sin él, no se muestra. */
  contactoDeLaSucursal?: Readonly<{ texto: string; href: string }>;
  /** El renglón «Usuarios» y adónde lleva; solo para quien puede ver a los usuarios (lo decide el servidor). Sin él, no se muestra. */
  usuarios?: Readonly<{ texto: string; href: string }>;
  /** El renglón «Roles» y adónde lleva; solo para quien puede ver los roles (el gerente; lo decide el servidor). Sin él, no se muestra. */
  roles?: Readonly<{ texto: string; href: string }>;
  /** El renglón «Sucursales» y adónde lleva; solo para quien puede ver las sucursales (lo decide el servidor). Sin él, no se muestra. */
  sucursalesDeLaEmpresa?: Readonly<{ texto: string; href: string }>;
  /** Los renglones de la configuración de caja («Cajas», «Medios de pago» y «Cuentas de cobro») y adónde llevan, en ese orden; cada uno solo para quien tiene su permiso (lo decide el servidor). Los que no se ofrecen no vienen. */
  configuracionDeCaja?: readonly Readonly<{ texto: string; href: string }>[];
  accionDeCerrarSesion: AccionDeFormulario;
  diccionario?: DiccionarioResuelto;
}>;

/** `/cuenta`: la empresa y el rol, los accesos y cerrar sesión. La sucursal con la que se trabaja se ve y se cambia en la barra de arriba (dueño, 02/12/2026). */
export function PantallaDeCuenta({
  empresa,
  configuracionFiscal,
  configuracion,
  contactoDeLaSucursal,
  usuarios,
  roles,
  sucursalesDeLaEmpresa,
  configuracionDeCaja = [],
  accionDeCerrarSesion,
  diccionario = {},
}: PropsDePantallaDeCuenta) {
  return (
    <Pila separacion={5}>
      <dl className={estilos["datos"]}>
        <dt>{texto(diccionario, "empresa.etiqueta")}</dt>
        <dd className={estilos["valor"]}>{empresa.nombre}</dd>
        {empresa.rol === null ? null : (
          <>
            <dt>{texto(diccionario, "empresa.rol_etiqueta")}</dt>
            <dd className={estilos["valor"]}>{textoDelRol(empresa.rol, diccionario)}</dd>
          </>
        )}
      </dl>
      <div className={estilos["accesos"]}>
        {configuracionFiscal === undefined ? null : (
          <Texto>
            <a className={estilos["enlace"]} href={configuracionFiscal.href}>
              {configuracionFiscal.texto}
            </a>
          </Texto>
        )}
        {configuracion === undefined ? null : (
          <Texto>
            <a className={estilos["enlace"]} href={configuracion.href}>
              {configuracion.texto}
            </a>
          </Texto>
        )}
        {configuracionDeCaja.map((entrada) => (
          <Texto key={entrada.href}>
            <a className={estilos["enlace"]} href={entrada.href}>
              {entrada.texto}
            </a>
          </Texto>
        ))}
        {contactoDeLaSucursal === undefined ? null : (
          <Texto>
            <a className={estilos["enlace"]} href={contactoDeLaSucursal.href}>
              {contactoDeLaSucursal.texto}
            </a>
          </Texto>
        )}
        {usuarios === undefined ? null : (
          <Texto>
            <a className={estilos["enlace"]} href={usuarios.href}>
              {usuarios.texto}
            </a>
          </Texto>
        )}
        {roles === undefined ? null : (
          <Texto>
            <a className={estilos["enlace"]} href={roles.href}>
              {roles.texto}
            </a>
          </Texto>
        )}
        {sucursalesDeLaEmpresa === undefined ? null : (
          <Texto>
            <a className={estilos["enlace"]} href={sucursalesDeLaEmpresa.href}>
              {sucursalesDeLaEmpresa.texto}
            </a>
          </Texto>
        )}
        <Texto>
          <a className={estilos["enlace"]} href="/empresa">
            {texto(diccionario, "empresa.cambiar")}
          </a>
        </Texto>
      </div>
      <FormularioDeAccion accion={accionDeCerrarSesion} diccionario={diccionario}>
        <BotonDeEnvio
          variante="secundaria"
          ancho="completo"
          textoEnviando={texto(diccionario, "cuenta.cerrando")}
        >
          <Icono clave="salir" tamano="medio" decorativo />{" "}
          {texto(diccionario, "cuenta.cerrar_sesion")}
        </BotonDeEnvio>
      </FormularioDeAccion>
    </Pila>
  );
}
