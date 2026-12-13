-- 0177_estadia_para_huesped_recurrente: tres índices parciales sobre `estadia` para reconocer a un huésped que ya se alojó (documento, correo o teléfono iguales a los de otra estadía de la misma empresa).
-- Es ADITIVA y solo de índices: ninguna columna, fila, privilegio ni política cambia. Nada de esto crea un dato nuevo ni toca el directorio de Clientes.
--
-- Reglas de esta migración (las mismas de 0001 a 0176):
--  * Su reversión es un script aparte, revisado: `migraciones/reversiones/0177_revertir_estadia_para_huesped_recurrente.sql` (tres DROP INDEX; no pierde datos).
--  * Todo índice empieza por `empresa_id`: una búsqueda nunca cruza de empresa.
--  * El del teléfono compara por DÍGITOS y por los últimos 10 (así «+54 9 299 412-3456» y «299 4123456» son el mismo): la expresión es la misma que usa la consulta de la aplicación y es
--    inmutable (`regexp_replace` y `right` lo son), condición para indexarla.
CREATE INDEX estadia_por_documento_idx ON estadia (empresa_id, documento_tipo, documento_numero) WHERE documento_numero IS NOT NULL;
CREATE INDEX estadia_por_email_idx ON estadia (empresa_id, email) WHERE email IS NOT NULL;
CREATE INDEX estadia_por_telefono_idx ON estadia (empresa_id, right(regexp_replace(telefono, '\D', '', 'g'), 10)) WHERE telefono IS NOT NULL;
