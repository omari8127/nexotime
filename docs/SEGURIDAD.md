# Seguridad y auditoría

Revisión interna del 14 de diciembre de 2026. **No es una auditoría externa ni una certificación**, y
ningún programa puede garantizar que no tiene vulnerabilidades. Aquí está lo que se controla, cómo
comprobarlo y lo que queda abierto.

## Cómo repetir la prueba

```
npm i --no-save @electric-sql/pglite
node supabase/tests/security.mjs
```

Levanta una copia de la base en memoria (esquema y migraciones) y la ataca: otra empresa, sin sesión,
reloj, empleado, supervisor, administrador y dueño. No toca la base real.

## Controles

| Control | Dónde |
|---|---|
| Cada empresa solo ve lo suyo (protección por fila en todas las tablas) | `schema.sql`, `migrations/002`, `018`, `027`, `028` |
| Permisos por rol; el plan y el cobro solo los cambia el proveedor | `migrations/017`, `027` |
| Intentos repetidos de contraseña o PIN se bloquean | `migrations/010`, `029` |
| Periodos cerrados no se modifican | `migrations/016` |
| La entrada por número + PIN, QR o código de barras se guarda con foto de la cara, salvo que la empresa la apague (Configuración → Métodos de registro) | `migrations/033`, `034`, `patches/NX01` |
| Cambiar el correo de la cuenta pide la contraseña actual y confirmar desde el correo (Ajustes de cuenta) | `services/live/liveApi.ts`, `migrations/035` |
| Retardo y horas de reloj, empleado y celular los calcula el servidor | `migrations/032` |
| Historial de todo cambio, escrito por la base, no editable, con huellas encadenadas | `migrations/032` |
| Bitácora con la hora del servidor y la identidad de la sesión | `migrations/032` |
| La página solo ejecuta código propio (Content-Security-Policy) | `vercel.json` |
| Exportaciones a CSV sin fórmulas inyectadas | `src/services/exportService.ts` |
| El panel no queda abierto al cerrar la pestaña, salvo "Mantener sesión iniciada" (el reloj siempre se queda) | `src/lib/sessionKeep.ts` |
| "Cerrar sesión" cierra solo ese equipo; cambiar la contraseña cierra los demás | `src/services/live/liveApi.ts` |
| Un usuario desactivado (p. ej. un iPad perdido) ya no lee ni guarda nada | Usuarios → Desactivar, `migrations/018` |
| Dependencias sin vulnerabilidades conocidas (`npm audit`, 14-12-2026) | `package-lock.json` |

## Para un auditor

En **Auditoría → Historial de cambios**: cada alta, cambio y baja, con quién, cuándo, antes y después.
"Comprobar que nadie lo alteró" recalcula las huellas. "Descargar todo" entrega el historial completo con
el folio y la huella de cada renglón.

Conviene descargarlo cada mes y guardarlo aparte: la cadena detecta renglones alterados o quitados de en
medio, pero quien tenga la llave maestra de la base podría quitar los **últimos**; la descarga guardada lo
delata.

El historial empieza el día que se ejecuta la actualización 032. Lo anterior no se reconstruye.

## Lo que queda abierto

1. **El reconocimiento facial no verifica que sea una persona viva**: una foto o video de alguien podría
   pasar. En las entradas con gafete o PIN la foto **queda guardada, pero nadie la compara sola**: un gafete
   prestado entra, y se descubre al revisar las fotos.
2. **El GPS de un celular se puede falsear** con aplicaciones para eso.
3. **El PIN se guarda legible** para propietario, administradores, RH y la cuenta del reloj (el reloj lo
   necesita para funcionar sin internet).
4. **La tablet del reloj es un equipo de confianza**: quien tenga su sesión puede leer PIN y datos
   biométricos, y registrar checadas. Debe estar vigilada y con bloqueo de guiado / modo kiosco.
5. **Una empresa suspendida** ya no usa el programa, pero por fuera de él aún puede leer y guardar sus datos.
6. **Al eliminar una empresa** se borra también su historial; queda solo la constancia de la eliminación.
7. Sin verificación en dos pasos para las cuentas de las empresas (el panel del proveedor sí la exige).
8. No revisados: `license-server/` y las funciones de Google Drive (no están en uso).
9. Falta una prueba de intrusión por un tercero y la revisión legal de `docs/legal`.
