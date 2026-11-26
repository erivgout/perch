/* Perch web-wallpaper SDK. Served at /__perch/sdk.js on every wallpaper origin. See docs/creating-wallpapers.md. */
;(function () {
  'use strict'
  if (window.perch || window.parent === window) return

  var listeners = { properties: [], pointer: [], audio: [], paused: [] }
  var gotProperties = false

  var perch = {
    properties: {},
    pointer: { x: 0, y: 0, buttons: 0, overDesktop: false },
    paused: false,
    fpsLimit: 0,
    on: function (event, cb) {
      if (!listeners[event]) throw new TypeError('perch.on: unknown event "' + event + '"')
      listeners[event].push(cb)
      // Late listeners still get the current values once.
      if (event === 'properties' && gotProperties) cb(perch.properties)
    }
  }

  function emit(event, a, b) {
    var list = listeners[event]
    for (var i = 0; i < list.length; i++) {
      try {
        list[i](a, b)
      } catch (err) {
        setTimeout(function () {
          throw err
        })
      }
    }
  }

  window.addEventListener('message', function (e) {
    if (e.source !== window.parent || !e.data || typeof e.data.perch !== 'string') return
    var data = e.data.data
    switch (e.data.perch) {
      case 'properties':
        perch.properties = data
        gotProperties = true
        emit('properties', data)
        break
      case 'pointer':
        perch.pointer = data
        emit('pointer', data)
        break
      case 'audio':
        emit('audio', data.bins, data.level)
        break
      case 'paused':
        if (perch.paused === data) return
        perch.paused = data
        emit('paused', data)
        break
      case 'fpsLimit':
        perch.fpsLimit = data
        break
    }
  })

  window.perch = perch
  window.parent.postMessage({ perch: 'hello' }, '*')
})()
