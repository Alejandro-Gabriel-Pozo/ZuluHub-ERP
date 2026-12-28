# Conteos sobre la copia restaurada

Un archivo `.sql` por conteo (nombre en minúsculas, números y guiones). Los corre el paso «Ensayo: contar…» de «Probar la restauración de un cliente», sobre la copia **ya migrada** del Postgres descartable.
**El resultado sale en el registro público** (DEC-CI-016): cada uno se agrega cuando el dueño lo aprueba.

- **Una sola** consulta (`SELECT` o `WITH`), de lectura.
- Columnas, exactamente y en este orden: `cantidad` (entero), `total` (importe, hasta 2 decimales), `moneda` (`ARS` o `USD`). Una fila por moneda; sin filas se muestra «cantidad 0».
- Nunca nombres, ids, textos ni filas de la base: cualquier otra forma corta el paso sin mostrar nada del resultado.
