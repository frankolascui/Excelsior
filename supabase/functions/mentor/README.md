# mentor · el Mentor IA de Academy (función Pro)

La clave de la IA y la contraseña Pro viven solo en Supabase, como secretos. No las escribas en el código, en GitHub ni en un chat.

**Antes de empezar:** la cuenta de Cloudflare la abre quien cumpla la edad mínima de sus términos. Hasta el 14 de enero de 2027 son 18 años. Desde el 15 de enero de 2027 son 16, salvo que tu país pida más. Si no la cumples, la abre y la guarda un adulto. Términos: https://www.cloudflare.com/terms/

1. **Base de datos.** Supabase → SQL Editor → pega `17-mentor.sql` → Run. Para confirmarlo, ejecuta `comprobar-sql-4.sql`: las tres filas dicen «hecho».
2. **Clave de la IA (gratis, sin tarjeta).** Cloudflare → Workers AI → «Use REST API» → «Create a Workers AI API Token» → «Create API Token». Copia la clave y el «Account ID» de esa misma página.
3. **Función.** Supabase → Edge Functions → «Deploy a new function» → «Via Editor». Nombre exacto: `mentor`. Borra el ejemplo, pega `index.ts` entero y pulsa «Deploy function».
4. **Secretos.** Supabase → Edge Functions → Secrets. Añade tres:
   - `PRO_PASSWORD`: la contraseña Pro que tú elijas, de 8 caracteres o más y que no uses en otro sitio.
   - `MENTOR_API_KEY`: la clave de Cloudflare.
   - `MENTOR_CUENTA`: el Account ID.
5. **Entrar.** Academy → Mentor → escribe la contraseña. Solo hace falta una vez por cuenta.

## Si algo falla

- «Falta el secreto…» o «Falta ejecutar…»: el mensaje dice qué paso repetir.
- Pide entrar aunque ya estás dentro: en la función, apaga «Verify JWT». Es seguro: la función comprueba la sesión por su cuenta.
- «La IA gratis está al límite»: el plan gratis se renueva cada día.

## Ajustes opcionales (secretos)

| Secreto | Por defecto | Qué hace |
|---|---|---|
| `MENTOR_MAX_DIA` | 50 | Preguntas por persona y día |
| `MENTOR_MAX_CORRECCIONES` | 4 | Correcciones por persona y día |
| `MENTOR_MAX_TOTAL` | 100 | Tope diario de toda la app, para preguntas y para correcciones |
| `MENTOR_PROVEEDOR` | Cloudflare | `mistral`, `groq` o `claude` |
| `MENTOR_MODELO` | el del proveedor | Otro modelo |

## Quitar o dar Pro

La tabla `pro_access` dice quién lo tiene. Borrar una fila quita el acceso. Cambiar `PRO_PASSWORD` no echa a quien ya entró. Cuando haya pagos, el cobro escribirá en esa misma tabla.

## Qué sale de la app

Con cada pregunta viaja a la IA lo que está abierto (la hoja, el tema o la tarjeta), un resumen del progreso y la conversación reciente. No viajan el nombre ni el correo, salvo que estén escritos en los apuntes.
