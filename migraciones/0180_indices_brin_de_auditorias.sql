-- 0180_indices_brin_de_auditorias: un índice BRIN sobre `creado_en` en las 3 tablas de auditoría
-- (auditoria_empresa, auditoria_plataforma, auditoria_acceso_grupo), que son solo-inserción y crecen
-- para siempre, sin borrarse (ver «Trazabilidad» en CLAUDE.md). Es ADITIVA pura: no toca ningún
-- índice btree existente (incluido `auditoria_empresa_ix`, que sigue siendo el camino de acceso
-- puntual por empresa), ni ninguna fila, columna, privilegio ni política.
--
-- Reglas de esta migración (las mismas de 0001 a 0177):
--  * Su reversión es un script aparte, revisado:
--    `migraciones/reversiones/0180_revertir_indices_brin_de_auditorias.sql` (tres DROP INDEX; no
--    pierde datos).
--
-- Por qué BRIN y por qué SIMPLE (solo `creado_en`), no compuesto con `empresa_id`, en
-- `auditoria_empresa`:
-- BRIN resume cada rango físico de páginas con el mínimo y el máximo de la columna; solo sirve si el
-- valor está correlacionado con el ORDEN FÍSICO de inserción. `creado_en` lo está por diseño (default
-- now(), solo inserción, ninguna fila se actualiza ni se borra), que es el caso de uso clásico de
-- BRIN. `empresa_id` NO lo está: varias empresas insertan auditoría al mismo tiempo, así que sus
-- filas quedan intercaladas dentro de cada rango de páginas; un BRIN sobre `empresa_id` (solo o
-- junto con `creado_en`) tendría en casi todo rango un mínimo y máximo que cubre prácticamente todo
-- el dominio de empresas, sin poder descartar rangos: sin valor real. El acceso puntual por empresa
-- ya lo cubre el btree `auditoria_empresa_ix (empresa_id, id)`, que esta migración no toca. Además,
-- a diferencia de un btree, un BRIN multicolumna no tiene regla de prefijo (cada columna guarda su
-- propio resumen independiente), así que agregar `empresa_id` tampoco mejoraría un filtro por
-- `creado_en` solo: sumaría mantenimiento sin beneficio. Se deja afuera.
CREATE INDEX auditoria_empresa_creado_en_brin_idx ON auditoria_empresa USING brin (creado_en);
CREATE INDEX auditoria_plataforma_creado_en_brin_idx ON auditoria_plataforma USING brin (creado_en);
CREATE INDEX auditoria_acceso_grupo_creado_en_brin_idx ON auditoria_acceso_grupo USING brin (creado_en);
