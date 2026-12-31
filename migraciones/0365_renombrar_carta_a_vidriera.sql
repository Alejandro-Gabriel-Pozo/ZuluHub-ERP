-- 0365_renombrar_carta_a_vidriera: los nombres internos pasan de «carta» a «vidriera» (DEC-CAT-080; dueño: «Si renombrar. Es necesario»). Quien usa el sistema sigue viendo «carta».
-- Solo cambia nombres: no toca datos, privilegios, permisos ni reglas. NO es compatible con el código anterior: se aplica junto con el despliegue del código nuevo.
-- Quedan con «carta» a propósito: color_de_carta_valido, red_de_carta_valida, las políticas *_publico_de_carta de otras tablas y los registros de auditoría.
-- Reversión: migraciones/reversiones/0365_revertir_renombrar_carta_a_vidriera.sql (deja el esquema como estaba, con los mismos datos).

-- Los bloqueos se toman todos juntos y antes de cambiar nada: o la base entera pasa de un nombre al otro, o no cambia.
LOCK TABLE carta_publica, componente_de_conjunto, conjunto_en_la_carta, disponibilidad_de_producto, familia_de_producto, grupo_de_elecciones, identidad_de_carta_empresa, lugar_en_carta_de_producto, producto, seccion_de_carta IN ACCESS EXCLUSIVE MODE;

-- Tablas
ALTER TABLE carta_publica RENAME TO vidriera_publica;
ALTER TABLE conjunto_en_la_carta RENAME TO conjunto_en_la_vidriera;
ALTER TABLE identidad_de_carta_empresa RENAME TO identidad_de_vidriera_de_empresa;
ALTER TABLE lugar_en_carta_de_producto RENAME TO lugar_en_vidriera_de_producto;
ALTER TABLE seccion_de_carta RENAME TO seccion_de_vidriera;

-- Columnas
ALTER TABLE componente_de_conjunto RENAME COLUMN seccion_de_carta_id TO seccion_de_vidriera_id;
ALTER TABLE conjunto_en_la_vidriera RENAME COLUMN seccion_de_carta_id TO seccion_de_vidriera_id;
ALTER TABLE disponibilidad_de_producto RENAME COLUMN fuera_de_carta TO fuera_de_vidriera;
ALTER TABLE familia_de_producto RENAME COLUMN agrupar_en_carta TO agrupar_en_vidriera;
ALTER TABLE familia_de_producto RENAME COLUMN forma_en_la_carta TO forma_en_la_vidriera;
ALTER TABLE grupo_de_elecciones RENAME COLUMN se_muestra_en_carta TO se_muestra_en_vidriera;
ALTER TABLE producto RENAME COLUMN descripcion_en_carta TO descripcion_en_vidriera;
ALTER TABLE producto RENAME COLUMN seccion_de_carta_id TO seccion_de_vidriera_id;

-- Restricciones (las de clave primaria y únicas renombran también su índice)
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_actualizado_en_not_null TO vidriera_publica_actualizado_en_not_null;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_cara_ck TO vidriera_publica_cara_ck;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_codigo_ck TO vidriera_publica_codigo_ck;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_codigo_not_null TO vidriera_publica_codigo_not_null;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_codigo_uk TO vidriera_publica_codigo_uk;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_color_ck TO vidriera_publica_color_ck;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_creado_en_not_null TO vidriera_publica_creado_en_not_null;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_creado_por_fkey TO vidriera_publica_creado_por_fkey;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_empresa_id_fkey TO vidriera_publica_empresa_id_fkey;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_empresa_id_not_null TO vidriera_publica_empresa_id_not_null;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_estado_ck TO vidriera_publica_estado_ck;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_estado_not_null TO vidriera_publica_estado_not_null;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_id_empresa_uk TO vidriera_publica_id_empresa_uk;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_id_not_null TO vidriera_publica_id_not_null;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_logo_ck TO vidriera_publica_logo_ck;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_lugar_ck TO vidriera_publica_lugar_ck;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_marca_id_fkey TO vidriera_publica_marca_id_fkey;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_mensaje_ck TO vidriera_publica_mensaje_ck;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_modelo_ck TO vidriera_publica_modelo_ck;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_modelo_not_null TO vidriera_publica_modelo_not_null;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_nombre_ck TO vidriera_publica_nombre_ck;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_nombre_con_marca_ck TO vidriera_publica_nombre_con_marca_ck;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_nombre_de_direccion_ck TO vidriera_publica_nombre_de_direccion_ck;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_nombre_not_null TO vidriera_publica_nombre_not_null;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_pkey TO vidriera_publica_pkey;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_portada_ck TO vidriera_publica_portada_ck;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_red_facebook_ck TO vidriera_publica_red_facebook_ck;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_red_instagram_ck TO vidriera_publica_red_instagram_ck;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_red_ubicacion_ck TO vidriera_publica_red_ubicacion_ck;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_red_whatsapp_ck TO vidriera_publica_red_whatsapp_ck;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_rubro_ck TO vidriera_publica_rubro_ck;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_sucursal_fkey TO vidriera_publica_sucursal_fkey;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_sucursal_id_not_null TO vidriera_publica_sucursal_id_not_null;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_sucursal_uk TO vidriera_publica_sucursal_uk;
ALTER TABLE vidriera_publica RENAME CONSTRAINT carta_publica_version_not_null TO vidriera_publica_version_not_null;
ALTER TABLE conjunto_en_la_vidriera RENAME CONSTRAINT conjunto_en_la_carta_actualizado_en_not_null TO conjunto_en_la_vidriera_actualizado_en_not_null;
ALTER TABLE conjunto_en_la_vidriera RENAME CONSTRAINT conjunto_en_la_carta_actualizado_por_fkey TO conjunto_en_la_vidriera_actualizado_por_fkey;
ALTER TABLE conjunto_en_la_vidriera RENAME CONSTRAINT conjunto_en_la_carta_actualizado_por_not_null TO conjunto_en_la_vidriera_actualizado_por_not_null;
ALTER TABLE conjunto_en_la_vidriera RENAME CONSTRAINT conjunto_en_la_carta_empresa_id_fkey TO conjunto_en_la_vidriera_empresa_id_fkey;
ALTER TABLE conjunto_en_la_vidriera RENAME CONSTRAINT conjunto_en_la_carta_empresa_id_not_null TO conjunto_en_la_vidriera_empresa_id_not_null;
ALTER TABLE conjunto_en_la_vidriera RENAME CONSTRAINT conjunto_en_la_carta_pkey TO conjunto_en_la_vidriera_pkey;
ALTER TABLE conjunto_en_la_vidriera RENAME CONSTRAINT conjunto_en_la_carta_producto_fkey TO conjunto_en_la_vidriera_producto_fkey;
ALTER TABLE conjunto_en_la_vidriera RENAME CONSTRAINT conjunto_en_la_carta_producto_id_not_null TO conjunto_en_la_vidriera_producto_id_not_null;
ALTER TABLE conjunto_en_la_vidriera RENAME CONSTRAINT conjunto_en_la_carta_sale_not_null TO conjunto_en_la_vidriera_sale_not_null;
ALTER TABLE conjunto_en_la_vidriera RENAME CONSTRAINT conjunto_en_la_carta_seccion_de_carta_id_not_null TO conjunto_en_la_vidriera_seccion_de_vidriera_id_not_null;
ALTER TABLE conjunto_en_la_vidriera RENAME CONSTRAINT conjunto_en_la_carta_seccion_fkey TO conjunto_en_la_vidriera_seccion_fkey;
ALTER TABLE conjunto_en_la_vidriera RENAME CONSTRAINT conjunto_en_la_carta_sucursal_fkey TO conjunto_en_la_vidriera_sucursal_fkey;
ALTER TABLE conjunto_en_la_vidriera RENAME CONSTRAINT conjunto_en_la_carta_sucursal_id_not_null TO conjunto_en_la_vidriera_sucursal_id_not_null;
ALTER TABLE conjunto_en_la_vidriera RENAME CONSTRAINT conjunto_en_la_carta_version_not_null TO conjunto_en_la_vidriera_version_not_null;
ALTER TABLE disponibilidad_de_producto RENAME CONSTRAINT disponibilidad_de_producto_fuera_de_carta_not_null TO disponibilidad_de_producto_fuera_de_vidriera_not_null;
ALTER TABLE familia_de_producto RENAME CONSTRAINT familia_de_producto_agrupar_en_carta_not_null TO familia_de_producto_agrupar_en_vidriera_not_null;
ALTER TABLE familia_de_producto RENAME CONSTRAINT familia_forma_en_la_carta_ck TO familia_forma_en_la_vidriera_ck;
ALTER TABLE grupo_de_elecciones RENAME CONSTRAINT grupo_de_elecciones_se_muestra_en_carta_not_null TO grupo_de_elecciones_se_muestra_en_vidriera_not_null;
ALTER TABLE identidad_de_vidriera_de_empresa RENAME CONSTRAINT identidad_de_carta_empresa_actualizado_en_not_null TO identidad_de_vidriera_de_empresa_actualizado_en_not_null;
ALTER TABLE identidad_de_vidriera_de_empresa RENAME CONSTRAINT identidad_de_carta_empresa_color_ck TO identidad_de_vidriera_de_empresa_color_ck;
ALTER TABLE identidad_de_vidriera_de_empresa RENAME CONSTRAINT identidad_de_carta_empresa_creado_en_not_null TO identidad_de_vidriera_de_empresa_creado_en_not_null;
ALTER TABLE identidad_de_vidriera_de_empresa RENAME CONSTRAINT identidad_de_carta_empresa_creado_por_fkey TO identidad_de_vidriera_de_empresa_creado_por_fkey;
ALTER TABLE identidad_de_vidriera_de_empresa RENAME CONSTRAINT identidad_de_carta_empresa_empresa_id_fkey TO identidad_de_vidriera_de_empresa_empresa_id_fkey;
ALTER TABLE identidad_de_vidriera_de_empresa RENAME CONSTRAINT identidad_de_carta_empresa_empresa_id_not_null TO identidad_de_vidriera_de_empresa_empresa_id_not_null;
ALTER TABLE identidad_de_vidriera_de_empresa RENAME CONSTRAINT identidad_de_carta_empresa_pkey TO identidad_de_vidriera_de_empresa_pkey;
ALTER TABLE identidad_de_vidriera_de_empresa RENAME CONSTRAINT identidad_de_carta_empresa_version_not_null TO identidad_de_vidriera_de_empresa_version_not_null;
ALTER TABLE lugar_en_vidriera_de_producto RENAME CONSTRAINT lugar_en_carta_de_producto_actualizado_en_not_null TO lugar_en_vidriera_de_producto_actualizado_en_not_null;
ALTER TABLE lugar_en_vidriera_de_producto RENAME CONSTRAINT lugar_en_carta_de_producto_actualizado_por_fkey TO lugar_en_vidriera_de_producto_actualizado_por_fkey;
ALTER TABLE lugar_en_vidriera_de_producto RENAME CONSTRAINT lugar_en_carta_de_producto_destacado_not_null TO lugar_en_vidriera_de_producto_destacado_not_null;
ALTER TABLE lugar_en_vidriera_de_producto RENAME CONSTRAINT lugar_en_carta_de_producto_empresa_id_fkey TO lugar_en_vidriera_de_producto_empresa_id_fkey;
ALTER TABLE lugar_en_vidriera_de_producto RENAME CONSTRAINT lugar_en_carta_de_producto_empresa_id_not_null TO lugar_en_vidriera_de_producto_empresa_id_not_null;
ALTER TABLE lugar_en_vidriera_de_producto RENAME CONSTRAINT lugar_en_carta_de_producto_orden_not_null TO lugar_en_vidriera_de_producto_orden_not_null;
ALTER TABLE lugar_en_vidriera_de_producto RENAME CONSTRAINT lugar_en_carta_de_producto_producto_id_not_null TO lugar_en_vidriera_de_producto_producto_id_not_null;
ALTER TABLE lugar_en_vidriera_de_producto RENAME CONSTRAINT lugar_en_carta_de_producto_version_not_null TO lugar_en_vidriera_de_producto_version_not_null;
ALTER TABLE lugar_en_vidriera_de_producto RENAME CONSTRAINT lugar_en_carta_pk TO lugar_en_vidriera_pk;
ALTER TABLE seccion_de_vidriera RENAME CONSTRAINT seccion_de_carta_activa_not_null TO seccion_de_vidriera_activa_not_null;
ALTER TABLE seccion_de_vidriera RENAME CONSTRAINT seccion_de_carta_actualizado_en_not_null TO seccion_de_vidriera_actualizado_en_not_null;
ALTER TABLE seccion_de_vidriera RENAME CONSTRAINT seccion_de_carta_creado_en_not_null TO seccion_de_vidriera_creado_en_not_null;
ALTER TABLE seccion_de_vidriera RENAME CONSTRAINT seccion_de_carta_empresa_id_fkey TO seccion_de_vidriera_empresa_id_fkey;
ALTER TABLE seccion_de_vidriera RENAME CONSTRAINT seccion_de_carta_empresa_id_not_null TO seccion_de_vidriera_empresa_id_not_null;
ALTER TABLE seccion_de_vidriera RENAME CONSTRAINT seccion_de_carta_id_empresa_uk TO seccion_de_vidriera_id_empresa_uk;
ALTER TABLE seccion_de_vidriera RENAME CONSTRAINT seccion_de_carta_id_not_null TO seccion_de_vidriera_id_not_null;
ALTER TABLE seccion_de_vidriera RENAME CONSTRAINT seccion_de_carta_nombre_ck TO seccion_de_vidriera_nombre_ck;
ALTER TABLE seccion_de_vidriera RENAME CONSTRAINT seccion_de_carta_nombre_clave_ck TO seccion_de_vidriera_nombre_clave_ck;
ALTER TABLE seccion_de_vidriera RENAME CONSTRAINT seccion_de_carta_nombre_clave_not_null TO seccion_de_vidriera_nombre_clave_not_null;
ALTER TABLE seccion_de_vidriera RENAME CONSTRAINT seccion_de_carta_nombre_not_null TO seccion_de_vidriera_nombre_not_null;
ALTER TABLE seccion_de_vidriera RENAME CONSTRAINT seccion_de_carta_nombre_uk TO seccion_de_vidriera_nombre_uk;
ALTER TABLE seccion_de_vidriera RENAME CONSTRAINT seccion_de_carta_orden_ck TO seccion_de_vidriera_orden_ck;
ALTER TABLE seccion_de_vidriera RENAME CONSTRAINT seccion_de_carta_orden_de_renglones_not_null TO seccion_de_vidriera_orden_de_renglones_not_null;
ALTER TABLE seccion_de_vidriera RENAME CONSTRAINT seccion_de_carta_orden_not_null TO seccion_de_vidriera_orden_not_null;
ALTER TABLE seccion_de_vidriera RENAME CONSTRAINT seccion_de_carta_pkey TO seccion_de_vidriera_pkey;
ALTER TABLE seccion_de_vidriera RENAME CONSTRAINT seccion_de_carta_version_del_orden_not_null TO seccion_de_vidriera_version_del_orden_not_null;
ALTER TABLE seccion_de_vidriera RENAME CONSTRAINT seccion_de_carta_version_not_null TO seccion_de_vidriera_version_not_null;

-- Índices que no salen de una restricción
ALTER INDEX carta_publica_nombre_de_direccion_uk RENAME TO vidriera_publica_nombre_de_direccion_uk;

-- Disparadores
ALTER TRIGGER carta_publica_cambio ON vidriera_publica RENAME TO vidriera_publica_cambio;
ALTER TRIGGER carta_publica_logo_declarado ON vidriera_publica RENAME TO vidriera_publica_logo_declarado;
ALTER TRIGGER carta_publica_marca_de_la_empresa ON vidriera_publica RENAME TO vidriera_publica_marca_de_la_empresa;
ALTER TRIGGER carta_publica_portada_declarada ON vidriera_publica RENAME TO vidriera_publica_portada_declarada;
ALTER TRIGGER carta_publica_sin_borrado ON vidriera_publica RENAME TO vidriera_publica_sin_borrado;
ALTER TRIGGER carta_publica_sin_truncate ON vidriera_publica RENAME TO vidriera_publica_sin_truncate;
ALTER TRIGGER carta_publica_version ON vidriera_publica RENAME TO vidriera_publica_version;
ALTER TRIGGER conjunto_en_la_carta_sin_borrado ON conjunto_en_la_vidriera RENAME TO conjunto_en_la_vidriera_sin_borrado;
ALTER TRIGGER conjunto_en_la_carta_sin_truncate ON conjunto_en_la_vidriera RENAME TO conjunto_en_la_vidriera_sin_truncate;
ALTER TRIGGER conjunto_en_la_carta_validacion ON conjunto_en_la_vidriera RENAME TO conjunto_en_la_vidriera_validacion;
ALTER TRIGGER identidad_de_carta_empresa_cambio ON identidad_de_vidriera_de_empresa RENAME TO identidad_de_vidriera_de_empresa_cambio;
ALTER TRIGGER identidad_de_carta_empresa_sin_borrado ON identidad_de_vidriera_de_empresa RENAME TO identidad_de_vidriera_de_empresa_sin_borrado;
ALTER TRIGGER identidad_de_carta_empresa_sin_truncate ON identidad_de_vidriera_de_empresa RENAME TO identidad_de_vidriera_de_empresa_sin_truncate;
ALTER TRIGGER identidad_de_carta_empresa_version ON identidad_de_vidriera_de_empresa RENAME TO identidad_de_vidriera_de_empresa_version;
ALTER TRIGGER lugar_en_carta_de_producto_cambio ON lugar_en_vidriera_de_producto RENAME TO lugar_en_vidriera_de_producto_cambio;
ALTER TRIGGER lugar_en_carta_de_producto_sin_borrado ON lugar_en_vidriera_de_producto RENAME TO lugar_en_vidriera_de_producto_sin_borrado;
ALTER TRIGGER lugar_en_carta_de_producto_sin_truncate ON lugar_en_vidriera_de_producto RENAME TO lugar_en_vidriera_de_producto_sin_truncate;
ALTER TRIGGER seccion_de_carta_orden ON seccion_de_vidriera RENAME TO seccion_de_vidriera_orden;
ALTER TRIGGER seccion_de_carta_sin_borrado ON seccion_de_vidriera RENAME TO seccion_de_vidriera_sin_borrado;
ALTER TRIGGER seccion_de_carta_sin_truncate ON seccion_de_vidriera RENAME TO seccion_de_vidriera_sin_truncate;
ALTER TRIGGER seccion_de_carta_version ON seccion_de_vidriera RENAME TO seccion_de_vidriera_version;

-- Políticas
ALTER POLICY carta_publica_app_alta ON vidriera_publica RENAME TO vidriera_publica_app_alta;
ALTER POLICY carta_publica_app_cambiar ON vidriera_publica RENAME TO vidriera_publica_app_cambiar;
ALTER POLICY carta_publica_app_leer ON vidriera_publica RENAME TO vidriera_publica_app_leer;
ALTER POLICY carta_publica_publico_de_portal ON vidriera_publica RENAME TO vidriera_publica_publico_de_portal;
ALTER POLICY carta_publica_publico_leer ON vidriera_publica RENAME TO vidriera_publica_publico_leer;
ALTER POLICY carta_publica_publico_leer_de_la_empresa_del_host ON vidriera_publica RENAME TO vidriera_publica_publico_leer_de_la_empresa_del_host;
ALTER POLICY carta_publica_publico_leer_por_nombre ON vidriera_publica RENAME TO vidriera_publica_publico_leer_por_nombre;
ALTER POLICY conjunto_en_la_carta_app_alta ON conjunto_en_la_vidriera RENAME TO conjunto_en_la_vidriera_app_alta;
ALTER POLICY conjunto_en_la_carta_app_cambiar ON conjunto_en_la_vidriera RENAME TO conjunto_en_la_vidriera_app_cambiar;
ALTER POLICY conjunto_en_la_carta_app_leer ON conjunto_en_la_vidriera RENAME TO conjunto_en_la_vidriera_app_leer;
ALTER POLICY conjunto_en_la_carta_publico_leer ON conjunto_en_la_vidriera RENAME TO conjunto_en_la_vidriera_publico_leer;
ALTER POLICY identidad_de_carta_empresa_app_alta ON identidad_de_vidriera_de_empresa RENAME TO identidad_de_vidriera_de_empresa_app_alta;
ALTER POLICY identidad_de_carta_empresa_app_cambiar ON identidad_de_vidriera_de_empresa RENAME TO identidad_de_vidriera_de_empresa_app_cambiar;
ALTER POLICY identidad_de_carta_empresa_app_leer ON identidad_de_vidriera_de_empresa RENAME TO identidad_de_vidriera_de_empresa_app_leer;
ALTER POLICY identidad_de_carta_empresa_publico_de_carta ON identidad_de_vidriera_de_empresa RENAME TO identidad_de_vidriera_de_empresa_publico_de_carta;
ALTER POLICY lugar_en_carta_de_producto_app_alta ON lugar_en_vidriera_de_producto RENAME TO lugar_en_vidriera_de_producto_app_alta;
ALTER POLICY lugar_en_carta_de_producto_app_cambiar ON lugar_en_vidriera_de_producto RENAME TO lugar_en_vidriera_de_producto_app_cambiar;
ALTER POLICY lugar_en_carta_de_producto_app_leer ON lugar_en_vidriera_de_producto RENAME TO lugar_en_vidriera_de_producto_app_leer;
ALTER POLICY lugar_en_carta_de_producto_publico_leer ON lugar_en_vidriera_de_producto RENAME TO lugar_en_vidriera_de_producto_publico_leer;
ALTER POLICY seccion_de_carta_app_alta ON seccion_de_vidriera RENAME TO seccion_de_vidriera_app_alta;
ALTER POLICY seccion_de_carta_app_cambiar ON seccion_de_vidriera RENAME TO seccion_de_vidriera_app_cambiar;
ALTER POLICY seccion_de_carta_app_leer ON seccion_de_vidriera RENAME TO seccion_de_vidriera_app_leer;
ALTER POLICY seccion_de_carta_publico_de_carta ON seccion_de_vidriera RENAME TO seccion_de_vidriera_publico_de_carta;

-- Funciones: el nombre
ALTER FUNCTION carta_publica_fijar_marca() RENAME TO vidriera_publica_fijar_marca;
ALTER FUNCTION carta_publica_logo_declarado() RENAME TO vidriera_publica_logo_declarado;
ALTER FUNCTION carta_publica_portada_declarada() RENAME TO vidriera_publica_portada_declarada;
ALTER FUNCTION carta_publica_validar() RENAME TO vidriera_publica_validar;
ALTER FUNCTION conjunto_en_la_carta_validar() RENAME TO conjunto_en_la_vidriera_validar;
ALTER FUNCTION identidad_de_carta_empresa_validar() RENAME TO identidad_de_vidriera_de_empresa_validar;
ALTER FUNCTION lugar_en_carta_de_producto_validar() RENAME TO lugar_en_vidriera_de_producto_validar;
ALTER FUNCTION seccion_de_carta_orden_validar() RENAME TO seccion_de_vidriera_orden_validar;

-- Funciones: el cuerpo (renombrar no reescribe plpgsql). CREATE OR REPLACE conserva dueño y privilegios.
CREATE OR REPLACE FUNCTION public.vidriera_publica_logo_declarado()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.logo_cuenta IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
     AND (NEW.logo_proveedor, NEW.logo_cuenta, NEW.logo_id_publico, NEW.logo_version, NEW.logo_extension)
         IS NOT DISTINCT FROM (OLD.logo_proveedor, OLD.logo_cuenta, OLD.logo_id_publico, OLD.logo_version, OLD.logo_extension) THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
       SELECT 1 FROM public.cuenta_de_imagen_declarada c
        WHERE c.empresa_id = NEW.empresa_id AND c.proveedor = NEW.logo_proveedor AND c.cuenta = NEW.logo_cuenta AND c.estado = 'ACTIVA') THEN
    RAISE EXCEPTION 'la cuenta del logo no está declarada por la empresa' USING ERRCODE = '23514', CONSTRAINT = 'vidriera_publica_logo_cuenta_declarada';
  END IF;
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.vidriera_publica_portada_declarada()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.portada_cuenta IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
     AND (NEW.portada_proveedor, NEW.portada_cuenta, NEW.portada_id_publico, NEW.portada_version, NEW.portada_extension)
         IS NOT DISTINCT FROM (OLD.portada_proveedor, OLD.portada_cuenta, OLD.portada_id_publico, OLD.portada_version, OLD.portada_extension) THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
       SELECT 1 FROM public.cuenta_de_imagen_declarada c
        WHERE c.empresa_id = NEW.empresa_id AND c.proveedor = NEW.portada_proveedor AND c.cuenta = NEW.portada_cuenta AND c.estado = 'ACTIVA') THEN
    RAISE EXCEPTION 'la cuenta de la portada no está declarada por la empresa' USING ERRCODE = '23514', CONSTRAINT = 'vidriera_publica_portada_cuenta_declarada';
  END IF;
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.vidriera_publica_validar()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.codigo IS DISTINCT FROM OLD.codigo THEN
    RAISE EXCEPTION 'el código de una carta no cambia: los QR impresos dejarían de andar'
      USING ERRCODE = '23514', CONSTRAINT = 'vidriera_publica_codigo_inmutable';
  END IF;
  IF NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id THEN
    RAISE EXCEPTION 'una carta no cambia de sucursal'
      USING ERRCODE = '23514', CONSTRAINT = 'vidriera_publica_sucursal_inmutable';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id THEN
    RAISE EXCEPTION 'la identidad de una carta no cambia'
      USING ERRCODE = '23514', CONSTRAINT = 'vidriera_publica_identidad_inmutable';
  END IF;
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.conjunto_candidato_validar_alta()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_componente public.componente_de_conjunto%ROWTYPE;
  v_producto public.producto%ROWTYPE;
BEGIN
  SELECT * INTO v_componente FROM public.componente_de_conjunto c
   WHERE c.version_id = NEW.version_id AND c.posicion = NEW.posicion AND c.empresa_id = NEW.empresa_id;
  SELECT * INTO v_producto FROM public.producto p WHERE p.id = NEW.producto_id AND p.empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_componente.tipo NOT IN ('ELECCION_EN_SECCION', 'ELECCION_EN_LISTA') THEN
    RETURN NEW;  -- las claves foráneas rechazan lo que no existe; el tipo FIJO lo rechaza la cuenta de C2 (candidatos = 0)
  END IF;
  IF v_producto.clase_de_uso = 'CONJUNTO' THEN
    RAISE EXCEPTION 'un combo no lleva otro combo'
      USING ERRCODE = '23514', CONSTRAINT = 'conjunto_dentro_de_conjunto';
  END IF;
  -- 0190 (L3): en un lugar de una sección el plato es de ESA sección; en un lugar de lista mixta, de cualquier sección de la empresa (la clave foránea lo ata a la empresa).
  IF v_producto.clase_de_uso NOT IN ('VENDIBLE', 'REVENTA')
     OR (v_componente.tipo = 'ELECCION_EN_SECCION' AND v_producto.seccion_de_vidriera_id IS DISTINCT FROM v_componente.seccion_de_vidriera_id) THEN
    RAISE EXCEPTION 'el plato de la lista se vende y, en un lugar de una sección, es de esa sección'
      USING ERRCODE = '23514', CONSTRAINT = 'candidato_incoherente';
  END IF;
  IF NEW.variante_opcion_id IS NULL THEN
    -- 0189: con dos o más medidas para elegir, la medida no se fija (vive en `medida_de_candidato`).
    IF NEW.medidas = 0 AND EXISTS (SELECT 1 FROM public.grupo_de_elecciones g
                                    WHERE g.empresa_id = NEW.empresa_id AND g.producto_id = NEW.producto_id AND g.clase = 'VARIANTE' AND g.activo) THEN
      RAISE EXCEPTION 'un plato con medidas entra a la lista con la medida fijada'
        USING ERRCODE = '23514', CONSTRAINT = 'candidato_medida_no_fijada';
    END IF;
  ELSIF NOT EXISTS (
    SELECT 1 FROM public.opcion o JOIN public.grupo_de_elecciones g ON g.id = o.grupo_id AND g.empresa_id = o.empresa_id
     WHERE o.id = NEW.variante_opcion_id AND o.empresa_id = NEW.empresa_id AND g.clase = 'VARIANTE'
  ) THEN
    RAISE EXCEPTION 'la medida fijada es una opción de la variante del plato'
      USING ERRCODE = '23514', CONSTRAINT = 'candidato_incoherente';
  END IF;
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.conjunto_en_la_vidriera_validar()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.producto p
                  WHERE p.id = NEW.producto_id AND p.empresa_id = NEW.empresa_id AND p.clase_de_uso = 'CONJUNTO') THEN
    RAISE EXCEPTION 'solo una promoción (combo) puede salir en la carta con este interruptor'
      USING ERRCODE = '23514', CONSTRAINT = 'conjunto_en_la_vidriera_solo_combos';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
       OR NEW.producto_id IS DISTINCT FROM OLD.producto_id THEN
      RAISE EXCEPTION 'la promoción y el local de este interruptor no cambian'
        USING ERRCODE = '23514', CONSTRAINT = 'conjunto_en_la_vidriera_identidad_inmutable';
    END IF;
    NEW.version := OLD.version + 1;
  END IF;
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.identidad_de_vidriera_de_empresa_validar()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.empresa_id IS DISTINCT FROM OLD.empresa_id THEN
    RAISE EXCEPTION 'la empresa de una identidad no cambia'
      USING ERRCODE = '23514', CONSTRAINT = 'identidad_de_vidriera_de_empresa_identidad_inmutable';
  END IF;
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.precio_de_venta_validar()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_clase text;
  v_unidad text;
  v_paso numeric;
  v_clase_grupo text;
  v_grupo_activo boolean;
  v_se_muestra boolean;
  v_ultima timestamptz;
BEGIN
  SELECT p.clase_de_uso, p.unidad_de_venta_id, p.paso_minimo INTO v_clase, v_unidad, v_paso
    FROM public.producto p WHERE p.id = NEW.producto_id AND p.empresa_id = NEW.empresa_id
     FOR SHARE;
  IF v_clase IS NULL THEN
    RETURN NEW;  -- la clave foránea rechaza el producto que no existe o es de otra empresa
  END IF;
  IF v_clase NOT IN ('VENDIBLE', 'REVENTA', 'CONJUNTO') THEN
    RAISE EXCEPTION 'solo un producto que se vende tiene precio'
      USING ERRCODE = '23514', CONSTRAINT = 'precio_de_venta_producto_no_vendible';
  END IF;
  IF NEW.unidad_id IS DISTINCT FROM v_unidad OR NEW.paso_minimo IS DISTINCT FROM v_paso THEN
    RAISE EXCEPTION 'la unidad y el paso del precio son los de la forma de venta del producto'
      USING ERRCODE = '23514', CONSTRAINT = 'precio_forma_de_venta_distinta';
  END IF;
  IF NEW.opcion_id IS NULL THEN
    -- R-18: con variante activa el precio lo da el tamaño; los precios propios del producto quedan como historial inerte.
    IF EXISTS (SELECT 1 FROM public.grupo_de_elecciones g
                WHERE g.empresa_id = NEW.empresa_id AND g.producto_id = NEW.producto_id AND g.clase = 'VARIANTE' AND g.activo) THEN
      RAISE EXCEPTION 'el producto tiene una variante activa: el precio lo da cada tamaño'
        USING ERRCODE = '23514', CONSTRAINT = 'precio_propio_con_variante';
    END IF;
  ELSE
    SELECT g.clase, g.activo, g.se_muestra_en_vidriera INTO v_clase_grupo, v_grupo_activo, v_se_muestra
      FROM public.opcion o
      JOIN public.grupo_de_elecciones g ON g.id = o.grupo_id AND g.empresa_id = o.empresa_id
     WHERE o.id = NEW.opcion_id AND o.empresa_id = NEW.empresa_id;
    IF v_clase_grupo IS NOT NULL THEN
      IF NOT v_grupo_activo THEN
        RAISE EXCEPTION 'el grupo de la opción no está activo'
          USING ERRCODE = '23514', CONSTRAINT = 'precio_de_venta_grupo_inactivo';
      END IF;
      IF v_clase_grupo = 'INCLUIDA' THEN
        RAISE EXCEPTION 'una opción incluida no lleva precio ni recargo'
          USING ERRCODE = '23514', CONSTRAINT = 'precio_incluida_con_recargo';
      END IF;
      IF v_clase_grupo = 'ADICIONAL' THEN
        -- No hay recargo de la empresa en esta tabla (vive en la versión de la opción): solo el propio de una sucursal.
        IF NEW.sucursal_id IS NULL THEN
          RAISE EXCEPTION 'el recargo de la empresa de una opción adicional se cambia en las opciones, no acá'
            USING ERRCODE = '23514', CONSTRAINT = 'precio_recargo_de_empresa_en_precio';
        END IF;
        IF NEW.precio IS NOT NULL AND NOT v_se_muestra THEN
          RAISE EXCEPTION 'una elección que no se muestra en la carta no puede cambiar el precio'
            USING ERRCODE = '23514', CONSTRAINT = 'precio_eleccion_oculta_con_precio';
        END IF;
      END IF;
    END IF;
  END IF;
  -- Estrictamente creciente por (producto, opción, sucursal): el último en confirmarse es el vigente (C7).
  SELECT max(p.vigente_desde) INTO v_ultima
    FROM public.precio_de_venta p
   WHERE p.empresa_id = NEW.empresa_id AND p.producto_id = NEW.producto_id
     AND p.opcion_id IS NOT DISTINCT FROM NEW.opcion_id AND p.sucursal_id IS NOT DISTINCT FROM NEW.sucursal_id;
  IF v_ultima IS NOT NULL AND NEW.vigente_desde <= v_ultima THEN
    RAISE EXCEPTION 'el precio nuevo tiene que regir después del último cargado'
      USING ERRCODE = '23514', CONSTRAINT = 'precio_fuera_de_orden';
  END IF;
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.version_de_opcion_validar()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_clase text;
  v_es_tamano boolean;
  v_se_muestra boolean;
  v_anterior integer;
BEGIN
  SELECT g.clase, g.es_tamano, g.se_muestra_en_vidriera INTO v_clase, v_es_tamano, v_se_muestra
    FROM public.opcion o
    JOIN public.grupo_de_elecciones g ON g.id = o.grupo_id AND g.empresa_id = o.empresa_id
   WHERE o.id = NEW.opcion_id AND o.empresa_id = NEW.empresa_id;
  IF v_clase IS NULL THEN
    RETURN NEW;  -- la clave foránea rechaza la opción que no existe o es de otra empresa
  END IF;
  IF NEW.recargo <> 0 AND v_clase IN ('INCLUIDA', 'VARIANTE') THEN
    RAISE EXCEPTION 'una opción incluida o de la variante no lleva recargo (el precio del tamaño sale de precio_de_venta)'
      USING ERRCODE = '23514', CONSTRAINT = 'version_de_opcion_incluida_con_recargo';
  END IF;
  IF NEW.recargo <> 0 AND NOT v_se_muestra THEN
    RAISE EXCEPTION 'una elección que no se muestra en la carta no puede cambiar el precio'
      USING ERRCODE = '23514', CONSTRAINT = 'version_de_opcion_eleccion_oculta_con_precio';
  END IF;
  IF NEW.factor_de_tamano <> 1 AND NOT (v_clase = 'VARIANTE' AND v_es_tamano) THEN
    RAISE EXCEPTION 'el factor de tamaño solo existe en las opciones de la variante de tamaño'
      USING ERRCODE = '23514', CONSTRAINT = 'version_de_opcion_factor_sin_tamano';
  END IF;
  SELECT coalesce(max(v.numero), 0) INTO v_anterior
    FROM public.version_de_opcion v WHERE v.empresa_id = NEW.empresa_id AND v.opcion_id = NEW.opcion_id;
  IF NEW.numero <> v_anterior + 1 THEN
    RAISE EXCEPTION 'el número de versión de una opción es el siguiente al último'
      USING ERRCODE = '23514', CONSTRAINT = 'version_de_opcion_numero_salteado';
  END IF;
  RETURN NEW;
END
$function$;

-- Verificación contra el catálogo: si quedó algo con el otro nombre, la transacción entera falla.
DO $$
DECLARE
  v_quedaron text;
BEGIN
  SELECT string_agg(que, ', ') INTO v_quedaron FROM (
    SELECT 'función ' || p.proname AS que FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND (p.proname ~ 'identidad_de_carta_empresa|lugar_en_carta_de_producto|conjunto_en_la_carta|seccion_de_carta|carta_publica|descripcion_en_carta|se_muestra_en_carta|agrupar_en_carta|forma_en_la_carta|fuera_de_carta|lugar_en_carta' OR p.prosrc ~ 'identidad_de_carta_empresa|lugar_en_carta_de_producto|conjunto_en_la_carta|seccion_de_carta|carta_publica|descripcion_en_carta|se_muestra_en_carta|agrupar_en_carta|forma_en_la_carta|fuera_de_carta|lugar_en_carta')
    UNION ALL SELECT 'relación ' || c.relname FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname ~ 'identidad_de_carta_empresa|lugar_en_carta_de_producto|conjunto_en_la_carta|seccion_de_carta|carta_publica|descripcion_en_carta|se_muestra_en_carta|agrupar_en_carta|forma_en_la_carta|fuera_de_carta|lugar_en_carta'
    UNION ALL SELECT 'columna ' || a.attname FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
      WHERE c.relnamespace = 'public'::regnamespace AND a.attnum > 0 AND NOT a.attisdropped AND a.attname ~ 'identidad_de_carta_empresa|lugar_en_carta_de_producto|conjunto_en_la_carta|seccion_de_carta|carta_publica|descripcion_en_carta|se_muestra_en_carta|agrupar_en_carta|forma_en_la_carta|fuera_de_carta|lugar_en_carta'
    UNION ALL SELECT 'restricción ' || co.conname FROM pg_constraint co WHERE co.connamespace = 'public'::regnamespace AND co.conname ~ 'identidad_de_carta_empresa|lugar_en_carta_de_producto|conjunto_en_la_carta|seccion_de_carta|carta_publica|descripcion_en_carta|se_muestra_en_carta|agrupar_en_carta|forma_en_la_carta|fuera_de_carta|lugar_en_carta'
    UNION ALL SELECT 'disparador ' || g.tgname FROM pg_trigger g WHERE NOT g.tgisinternal AND g.tgname ~ 'identidad_de_carta_empresa|lugar_en_carta_de_producto|conjunto_en_la_carta|seccion_de_carta|carta_publica|descripcion_en_carta|se_muestra_en_carta|agrupar_en_carta|forma_en_la_carta|fuera_de_carta|lugar_en_carta'
    UNION ALL SELECT 'política ' || pl.polname FROM pg_policy pl WHERE pl.polname ~ 'identidad_de_carta_empresa|lugar_en_carta_de_producto|conjunto_en_la_carta|seccion_de_carta|carta_publica|descripcion_en_carta|se_muestra_en_carta|agrupar_en_carta|forma_en_la_carta|fuera_de_carta|lugar_en_carta'
  ) x;
  IF v_quedaron IS NOT NULL THEN
    RAISE EXCEPTION 'quedaron nombres viejos: %', v_quedaron USING ERRCODE = '55000';
  END IF;
END
$$;
