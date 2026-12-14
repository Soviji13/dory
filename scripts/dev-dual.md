# Desarrollo en Linux y Windows

El equipo Linux edita el código. La VM de confianza recibe una copia local en
`%LOCALAPPDATA%\dory-dev-mirror`. Usa otra carpeta para los proyectos de prueba.
No edites la copia ni guardes secretos en ella. El disco DORY_DEV contiene
una credencial privada. No lo compartas.

## Primera instalación

En Linux se necesitan Go, Node.js 22 o posterior, Git, libvirt con la red
predeterminada en virbr0, OpenSSL y xorriso. La VM dory-win11 de qemu:///system
tiene un disco SATA, el instalador de Windows en sdb y un lector SATA sdc.
Con la VM apagada, ejecuta `scripts/dev-guest.sh` para crear o actualizar
el CD de sdc. Repite este paso si cambian los scripts del invitado.
Cada actualización conserva el volumen anterior en libvirt.

Instala Windows en el disco virtual. En el CD DORY_DEV, ejecuta
`setup.cmd` para instalar Node.js LTS, Go y Git con WinGet. Acepta los
avisos que correspondan y reinicia Windows para actualizar PATH.

## Cada sesión

1. Desde el checkout de Linux ejecuta `node scripts/dev-dual.mjs`.
2. Arranca dory-win11 desde virt-manager y abre `dory.cmd` en DORY_DEV.
3. Deja ambas terminales abiertas. La primera ejecución instala dependencias
   y compila la interfaz. Cada sistema usa su propio perfil de desarrollo
   de Electron y guarda el servidor en `~/.dory/dev-dual`. Cierra otras
   ventanas de desarrollo de Dory que usen ese perfil.
4. Edita en Linux. Vite actualiza la web. Los cambios de Go o Electron
   reinician los procesos. Comprueba en ambos escritorios una carpeta con
   espacios y tildes, el selector de archivos y la reapertura del proyecto.
5. Usa Ctrl+C en ambas terminales y apaga Windows.

El servidor HTTPS escucha en virbr0, puerto 17443. Cada segundo se revisan
cmd, internal, web, desktop, go.mod y go.sum, incluidos archivos nuevos
que Git no ignora. Se excluyen dependencias, binarios en bin, dist, archivos
.env, claves .key y .pem y cachés tsbuildinfo. Usa solo ramas de confianza.
Los puertos locales de Go y Vite son 18081 y 15173 en Linux, 8081 y 5173
en Windows. El comando original scripts/dev-desktop.sh sigue disponible.
