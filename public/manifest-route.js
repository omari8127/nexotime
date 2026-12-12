// Which app the browser offers to install depends on the page. Runs before the app loads.
// The employee's sign-in and screen get their own icon ("Mi asistencia"); everything else keeps the general one.
;(function () {
  var path = location.pathname
  var employee =
    path === '/empleado' ||
    path.indexOf('/empleado/') === 0 ||
    path.indexOf('/e/') === 0 ||
    (path === '/activar' && /[?&]modo=empleado(&|$)/.test(location.search))
  if (!employee) return

  var title = document.querySelector('meta[name="apple-mobile-web-app-title"]')
  if (title) title.setAttribute('content', 'Mi asistencia')

  var link = document.querySelector('link[rel="manifest"]')
  if (!link) return
  var ua = navigator.userAgent
  var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  // iPhone / iPad: without a manifest the icon opens exactly this address, with the person's link or RFC and number.
  if (ios) link.parentNode.removeChild(link)
  else link.setAttribute('href', '/manifest-empleado.webmanifest')
})()
