// The globe of a portal's places: an orthographic drawing of the points and the land the page already holds. It reads
// nothing from anywhere else and writes no markup. Without it, the flat map it replaces stays.
(function () {
  var figures = document.querySelectorAll('.wall-globe')
  var RAD = Math.PI / 180
  function start(fig) {
    var svg = fig.querySelector('svg'), landPath = document.getElementById('wall-land')
    if (!svg || !landPath) return
    var canvas = document.createElement('canvas'), ctx = canvas.getContext && canvas.getContext('2d')
    if (!ctx) return
    var land = [], m, re = /M([\d.]+) ([\d.]+)h0/g, d = landPath.getAttribute('d')
    while ((m = re.exec(d))) land.push([(m[1] - 180) * RAD, (90 - m[2]) * RAD])
    var pins = Array.prototype.map.call(svg.querySelectorAll('[data-lat]'), function (c) {
      var a = c.closest('a')
      return { p: c.getAttribute('data-lat') * RAD, l: c.getAttribute('data-lon') * RAD, name: (c.querySelector('title') || {}).textContent || '', a: a, x: 0, y: 0, k: -1 }
    })
    var now = fig.querySelector('.wall-globe-now')
    if (!now) return
    canvas.setAttribute('aria-hidden', 'true') // the flat map, cards and rows hold every group for a reader without a pointer
    svg.parentNode.insertBefore(canvas, now.parentNode === svg.parentNode ? now : svg); svg.style.display = 'none'
    var still = matchMedia('(prefers-reduced-motion: reduce)'), lon = -20, lat = 12, size = 0, dpr = 1, drag = null, over = null, inside = false, seen = true, last = 0, turning = function () { return false }
    function token(n) { return getComputedStyle(fig).getPropertyValue(n).trim() }
    function project(l, p) {
      var l0 = lon * RAD, p0 = lat * RAD, r = size / 2 - 3, cp = Math.cos(p), dl = l - l0
      return [size / 2 + r * cp * Math.sin(dl), size / 2 - r * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * cp * Math.cos(dl)), Math.sin(p0) * Math.sin(p) + Math.cos(p0) * cp * Math.cos(dl)]
    }
    function draw() {
      var c = size / 2, dot = Math.max(1, size / 420), i, q
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, size, size)
      ctx.beginPath(); ctx.arc(c, c, c - 3, 0, 7); ctx.fillStyle = token('--raised'); ctx.fill(); ctx.strokeStyle = token('--rule'); ctx.stroke()
      ctx.fillStyle = token('--faint')
      for (i = 0; i < land.length; i++) { q = project(land[i][0], land[i][1]); if (q[2] <= 0) continue; ctx.globalAlpha = 0.25 + 0.6 * q[2]; ctx.beginPath(); ctx.arc(q[0], q[1], dot, 0, 7); ctx.fill() }
      ctx.globalAlpha = 1
      for (i = 0; i < pins.length; i++) {
        var n = pins[i]; q = project(n.l, n.p); n.x = q[0]; n.y = q[1]; n.k = q[2]
        if (n.k <= 0.02) continue
        ctx.beginPath(); ctx.arc(n.x, n.y, n === over ? 6 : 3.4, 0, 7); ctx.fillStyle = token(n === over ? '--ink' : '--accent'); ctx.fill(); ctx.strokeStyle = token('--paper'); ctx.stroke()
      }
    }
    function fit() { var w = canvas.clientWidth; if (!w) return false; if (w !== size || dpr !== (window.devicePixelRatio || 1)) { size = w; dpr = window.devicePixelRatio || 1; canvas.width = size * dpr; canvas.height = size * dpr } return true }
    function tick(t) {
      var dt = Math.min(50, t - last); last = t
      if (seen && fit()) { if (!turning() && !still.matches && !drag && !inside) lon += dt * 0.006; draw() }
      requestAnimationFrame(tick)
    }
    function near(e) {
      var b = canvas.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, best = null, far = e.pointerType === 'touch' ? 24 : 13
      pins.forEach(function (n) { if (n.k <= 0.02) return; var s = Math.hypot(n.x - x, n.y - y); if (s < far) { far = s; best = n } })
      return best
    }
    canvas.addEventListener('pointerenter', function () { inside = true })
    canvas.addEventListener('pointerleave', function () { inside = false; over = null; now.textContent = '' })
    canvas.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, y: e.clientY, lon: lon, lat: lat, moved: false }; canvas.setPointerCapture(e.pointerId) })
    canvas.addEventListener('pointermove', function (e) {
      if (drag) {
        var dx = e.clientX - drag.x, dy = e.clientY - drag.y, k = 110 / size
        if (Math.hypot(dx, dy) > 3) drag.moved = true
        lon = drag.lon - dx * k; lat = Math.max(-60, Math.min(60, drag.lat + dy * k)); return
      }
      over = near(e); now.textContent = over ? over.name : ''; canvas.style.cursor = over ? 'pointer' : 'grab'
    })
    canvas.addEventListener('pointerup', function (e) { var was = drag; drag = null; if (!was || was.moved) return; var n = near(e); if (n && n.a) n.a.click() })
    canvas.addEventListener('pointercancel', function () { drag = null })
    if (window.IntersectionObserver) new IntersectionObserver(function (s) { seen = s[s.length - 1].isIntersecting }).observe(canvas)
    // the list beside it: the first press turns the globe there and names it, a second follows the link as without the script
    var to = null, last1 = null
    Array.prototype.forEach.call(fig.querySelectorAll('[data-turn]'), function (a) {
      var at = a.getAttribute('data-turn').split(',')
      a.addEventListener('click', function (e) {
        if (last1 === a) return
        e.preventDefault(); last1 = a; to = [Number(at[1]), Number(at[0]) * 0.8]
        while (to[0] - lon > 180) to[0] -= 360
        while (to[0] - lon < -180) to[0] += 360
        if (still.matches) { lon = to[0]; lat = to[1]; to = null }
        pins.forEach(function (n) { if (n.a && n.a.href === a.href) { over = n; now.textContent = n.name + ' · press again to open' } })
      })
    })
    turning = function () { if (!to) return false; lon += (to[0] - lon) * 0.08; lat += (to[1] - lat) * 0.08; if (Math.abs(to[0] - lon) < 0.05 && Math.abs(to[1] - lat) < 0.05) to = null; return true }
    requestAnimationFrame(tick)
  }
  Array.prototype.forEach.call(figures, start)
})()
