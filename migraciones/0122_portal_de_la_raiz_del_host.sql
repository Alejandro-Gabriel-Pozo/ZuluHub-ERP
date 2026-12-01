-- 0122_portal_de_la_raiz_del_host: la RAÍZ de un host de carta puede mostrar el portal de la vidriera (decisión del dueño, 01/12/2026: «el portal manda sobre la lista de cartas cuando el host tiene portal publicado»).
-- Hoy `pedernal_publico` lee un portal SOLO por su código (`app.codigo_de_portal`, 0078): para saber qué portal es el de «/» hace falta leer los portales DE UN HOST, sin código.
--
-- QUÉ CAMBIA (aditivo; solo políticas, ningún dato ni columna ni permiso por columna nuevos): tres políticas SELECT para `pedernal_publico`, encadenadas por variables que fija el SERVIDOR (set_config(…, true), nunca un dato del
-- navegador) a partir de la puerta ya resuelta y de lo que la propia base le fue mostrando, SIN subconsultas (una política que consulta otra tabla con políticas arma un ciclo y Postgres lo rechaza, 42P17: es lo que ya
-- pasó en 0078, «CORRECCIÓN C8»; tampoco se usa SECURITY DEFINER: `contexto_firmado` es la única, un meta-test lo exige):
--   1. `tenant_publico_de_host`: los tenants de la marca `app.marca_del_host` (columnas ya otorgadas en 0044: id, estado, marca_id). El lector lee sus ids.
--   2. `empresa_publico_de_host`: las empresas cuyo tenant está en `app.tenants_del_host` (los ids del paso 1) y, si el host es de una empresa, solo `app.empresa_del_host` (columnas de 0044: id, tenant_id, estado). El lector lee sus ids.
--   3. `portal_de_empresa_publico_de_host`: los portales de las empresas en `app.empresas_del_host` (los ids del paso 2) (columnas de 0078/0120 ya otorgadas).
-- Sin la variable de su paso (o vacía) ninguna deja ver nada: `nullif(…, '')` vuelve el texto vacío en NULL y NULL nunca es igual a nada (denegar por defecto). Se SUMAN (permisivas) a las de 0044, 0078 y 0083, que
-- siguen mirando el código del portal: la lectura por código no cambia. Con el host de una marca no se ve NINGÚN tenant, empresa ni portal de otra marca: la cadena parte de la marca.
-- COSTO: las comparaciones son por TEXTO (`id::text = ANY (string_to_array(…))`, a propósito: una variable con basura no revienta con un cast a uuid; solo no coincide) y no usan índice; las listas son de ids de UNA marca (tablas chicas) y la lectura
-- se hace una sola vez por visita a la raíz de un host.
-- QUÉ NO CAMBIA: ningún GRANT, ninguna escritura (el rol público sigue sin poder escribir), ninguna otra tabla. Con el código anterior y esta base todo anda igual (nadie fija esas variables).
-- Reversión: `migraciones/reversiones/0122_revertir_portal_de_la_raiz_del_host.sql` (quita las tres políticas; no toca datos). DEPENDE de 0044 (tenant, empresa), 0078 (portal_de_empresa); se comprueba al empezar.

DO $$
BEGIN
  IF to_regclass('public.portal_de_empresa') IS NULL THEN
    RAISE EXCEPTION '0122 necesita 0078 (portal_de_empresa no existe)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.tenant') IS NULL OR to_regclass('public.empresa') IS NULL THEN
    RAISE EXCEPTION '0122 necesita tenant y empresa' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP POLICY IF EXISTS tenant_publico_de_host ON tenant;
CREATE POLICY tenant_publico_de_host ON tenant FOR SELECT TO pedernal_publico
  USING (marca_id::text = nullif(current_setting('app.marca_del_host', true), ''));

DROP POLICY IF EXISTS empresa_publico_de_host ON empresa;
CREATE POLICY empresa_publico_de_host ON empresa FOR SELECT TO pedernal_publico
  USING (
    tenant_id::text = ANY (string_to_array(nullif(current_setting('app.tenants_del_host', true), ''), ','))
    AND (nullif(current_setting('app.empresa_del_host', true), '') IS NULL
         OR id::text = nullif(current_setting('app.empresa_del_host', true), ''))
  );

DROP POLICY IF EXISTS portal_de_empresa_publico_de_host ON portal_de_empresa;
CREATE POLICY portal_de_empresa_publico_de_host ON portal_de_empresa FOR SELECT TO pedernal_publico
  USING (empresa_id::text = ANY (string_to_array(nullif(current_setting('app.empresas_del_host', true), ''), ',')));
