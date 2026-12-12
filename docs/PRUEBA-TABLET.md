# Prueba de la tablet del reloj checador

Esta lista es para que tú mismo compruebes, en la tablet real, que NEXOTIME funciona antes de ponerlo con un cliente. No hace falta saber de programación: solo seguir los pasos, marcar lo que pasa y anotar lo que falla.

**Tiempo:** unas 2 horas para las pruebas, más un día de observación (sección 7).
**Qué necesitas:** la tablet con cargador, Wi-Fi, 3 personas que puedan ayudarte (2 de ellas registradas como empleados), un celular y una computadora con el panel abierto.

**Cómo usarla:** marca ☐ cuando termines un paso. Si pasa lo esperado, escribe ✅; si no, ❌ y anota qué pasó, a qué hora y qué estabas haciendo. Si puedes, toma una foto o captura de la pantalla.

---

## 0. Datos de la tablet (anótalos primero)

| Dato | Anota aquí |
|---|---|
| Marca y modelo | |
| Versión de Android | |
| Versión de Chrome (escribe `chrome://version` en la barra) | |
| Tamaño de pantalla / memoria | |
| Dónde va a estar (pared, mostrador) y a qué altura | |
| Qué tan buena es la luz del lugar | |

---

## 1. Preparar la tablet (se hace una sola vez)

| ☐ | Paso | Debe pasar |
|---|---|---|
| ☐ | Actualiza Chrome desde Play Store. Pon el brillo al máximo y que la pantalla no se apague mientras carga. | — |
| ☐ | En la computadora: entra al panel → **Usuarios** → crea un usuario con rol **Reloj checador (tablet)** (con un correo solo para ese reloj). | El usuario se crea. |
| ☐ | En la tablet: abre nexotime.net → **Reloj checador** → **Activar este equipo** → inicia sesión con la cuenta del reloj. | Se abre la pantalla del reloj. |
| ☐ | Toca **Instalar app** (franja oscura de arriba) y sigue los pasos. Abre NEXOTIME desde su nuevo ícono. | Se ve en pantalla completa, sin la barra del navegador. |
| ☐ | En el panel: **Configuración → Reloj checador** y pon un **código de salida propio** (no 1234). | Queda guardado. |
| ☐ | **Registra el rostro de 3 personas usando la cámara de esta tablet** (panel → Empleados → registrar rostro). Hazlo con la luz donde va a estar. | Cada empleado queda con rostro registrado. |
| ☐ | Pon la tablet donde va a trabajar de verdad (altura, pared, luz). | — |

---

## 2. Cámara y velocidad

Haz estas pruebas con la tablet ya colocada en su lugar.

| ☐ | Prueba | Pasa si | Resultado / notas |
|---|---|---|---|
| ☐ | **2.1** Abre la pantalla y mira: la cámara no debe prenderse sola hasta que toques **Reconocimiento facial**. | Solo prende al tocar. | |
| ☐ | **2.2** Con la cámara prendida, déjala 30 segundos. | La imagen se mueve fluida, sin congelarse ni dar saltos cada segundo. | |
| ☐ | **2.3** Una misma persona intenta reconocerse 10 veces. Cuenta cuántas lo logran y cuánto tarda. | Reconoce al menos 9 de 10, casi siempre en menos de 3 segundos. | Reconoció ___ de 10. Tiempo: ___ s |
| ☐ | **2.4 Luz de día** normal. | Reconoce bien (9 de 10). | |
| ☐ | **2.5 Luz tenue** (apaga algunas luces). La pantalla se ilumina alrededor del óvalo para ayudar. | Reconoce al menos 7 de 10. | |
| ☐ | **2.6 Contraluz**: la persona tiene una ventana o foco fuerte detrás. | Reconoce o avisa claramente qué hacer. | |
| ☐ | **2.7 Orientación**: prueba con la tablet vertical y horizontal. | El óvalo y la imagen se ajustan; la cara cabe completa. | |
| ☐ | **2.8 Distancia**: prueba parado a unos 20, 40 y 60 cm. | El zoom se ajusta solo. Si no, cambia **Distancia** en Configuración → Reloj checador y repite. | |
| ☐ | **2.9** Con lentes, con gorra, con cubrebocas. | Anota con cuáles NO reconoce. | |

---

## 3. Que no entre otra persona (lo más importante)

| ☐ | Prueba | Pasa si | Resultado / notas |
|---|---|---|---|
| ☐ | **3.1** Pide a 3 personas que NO son empleados (o a empleados distintos) que intenten checar con el rostro, 10 intentos en total. | Ninguna logra checar como otra persona (0 de 10). | Pasaron ___ de 10 |
| ☐ | **3.2** Elige el número y PIN de un empleado, pero que otra persona se ponga frente a la cámara. | El sistema NO acepta la checada. En el panel → **Auditoría** aparece «Identificación facial rechazada». | |
| ☐ | **3.3** Muestra la cara de un empleado desde la pantalla de otro celular (foto de una foto). | Anota qué pasa. La app todavía no tiene prueba de vida, así que podría aceptarla: es importante saberlo para decírselo al cliente. | |

---

## 4. Checadas de verdad

| ☐ | Prueba | Pasa si | Resultado / notas |
|---|---|---|---|
| ☐ | **4.1** Con 3 empleados haz la secuencia completa: **Entrada → Salida a comer → Regreso → Salida**. | Cada movimiento muestra una confirmación clara con el nombre y la hora. | |
| ☐ | **4.2** Checa con **número de empleado + PIN**. | Pide el PIN y luego la foto de verificación; si coincide, registra. | |
| ☐ | **4.3** Checa con **QR** y con **código de barras** (si vas a usar credenciales). Acerca la credencial a unos 20–30 cm. | Lee bien al primer o segundo intento. | |
| ☐ | **4.4** Intenta registrar dos entradas seguidas. | No se duplica o avisa claramente. | |
| ☐ | **4.5** Si tienes activado el registro automático: revisa que dé unos segundos para cancelar. | Se puede cancelar a tiempo. | |
| ☐ | **4.6** En la computadora: panel → **Asistencia → Registro de checadas**. | Todas aparecen con foto, hora y método. La hora coincide con la de tu celular. | |

---

## 5. Sin Internet

| ☐ | Prueba | Pasa si | Resultado / notas |
|---|---|---|---|
| ☐ | **5.1** Apaga el Wi-Fi de la tablet. Checa a 3 personas. | Muestra «Sin conexión», pero sigue confirmando cada checada como guardada. | |
| ☐ | **5.2** Mira el panel en la computadora. | Esas 3 checadas todavía no aparecen. | |
| ☐ | **5.3** Prende el Wi-Fi de la tablet. | Dice «Sincronizado» y las 3 aparecen en el panel con la hora en que se checó (no la de la sincronización). | |
| ☐ | **5.4** Apaga el Wi-Fi, reinicia la tablet y abre la app desde su ícono. | Abre y conserva lo que ya se había checado. | |
| ☐ | **5.5** Cambia la hora de la tablet 10 minutos. | El reloj corrige la hora solo o avisa. | |

---

## 6. Que un empleado no pueda entrar al panel

| ☐ | Prueba | Pasa si | Resultado / notas |
|---|---|---|---|
| ☐ | **6.1** Prueba el botón o gesto de «atrás» de Android y desliza desde abajo. | No sale del reloj ni llega al panel. | |
| ☐ | **6.2** Toca 5 veces el logo (o mantenlo 3 segundos), o pulsa **Salir**. Escribe un código de salida equivocado 5 veces. | Pide el código; después de 5 errores se bloquea un tiempo. | |
| ☐ | **6.3** Cierra la app y vuelve a abrirla desde el ícono. | Vuelve directo al reloj, no al panel. | |
| ☐ | **6.4** En la tablet intenta abrir una dirección del panel, por ejemplo nexotime.net/empleados. | No entra al panel sin el código. | |
| ☐ | **6.5** Sal del reloj con el código correcto y entra al panel con una cuenta de administrador. | Entra al panel (la cuenta de empresa no usa app de autenticación). | |

---

## 7. Un día entero

| ☐ | Prueba | Pasa si | Resultado / notas |
|---|---|---|---|
| ☐ | **7.1** Deja la tablet conectada al cargador de 4 a 8 horas con el reloj abierto. Cada hora, haz que alguien checa. Anota la hora y si pasó algo. | No se pone lenta, no se calienta demasiado y no se reinicia la cámara ni se apaga la pantalla. | |
| ☐ | **7.2** Haz la última checada del día. | Es igual de rápida que la primera. | |
| ☐ | **7.3** Cuando yo publique una versión nueva, mira la tablet. | La toma sola. En el reloj (en horizontal, panel izquierdo) aparece el código de **Versión**. | |

---

## 8. Celular del empleado

| ☐ | Prueba | Pasa si | Resultado / notas |
|---|---|---|---|
| ☐ | **8.1** En el panel, copia el link del empleado (Empleados → menú ⋯ → «Copiar link para empleado») y ábrelo en su celular; escribe su PIN. | Pide permiso de cámara y de ubicación y entra. | |
| ☐ | **8.2** Checa estando en la sucursal. | Funciona con foto y ubicación. | |
| ☐ | **8.3** Checa estando lejos (más de 150 m de la sucursal). | Lo rechaza (o lo marca, según la configuración). | |
| ☐ | **8.4** Un empleado sin rostro registrado lo registra desde su celular. | Se guarda y después lo reconoce el reloj. | |
| ☐ | **8.5** Pide unas vacaciones desde el portal. | Le llega al administrador como pendiente. | |

---

## Cuándo está listo para un piloto

La tablet está lista para probar con una empresa de confianza cuando:

- Las secciones **2, 3, 4, 5 y 6** salen todas en ✅.
- En el día entero (sección 7) no hubo lentitud, calentamiento ni reinicios.
- Tienes anotado qué NO reconoce (lentes, gorra, cubrebocas, luz muy baja) para avisarle al cliente.

## Qué mandarme cuando termines

Para cada ❌ dime:

1. El número de la prueba (por ejemplo, 2.5).
2. Qué pasó y qué esperabas.
3. A qué hora fue y qué estabas haciendo.
4. Una foto o captura de la pantalla, si puedes.
5. Los datos de la sección 0 (modelo, Android y versión de Chrome).

Con eso puedo encontrar la causa sin que tengas que explicarlo con palabras técnicas.
