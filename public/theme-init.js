;(function () {
  function prefersDark() {
    try {
      return window.matchMedia('(prefers-color-scheme: dark)').matches
    } catch (e) {
      return false
    }
  }

  function resolve(theme) {
    if (theme !== 'system') return theme
    return prefersDark() ? 'default' : 'light'
  }

  var CUSTOM_KEYS = ['app', 'panel', 'fg', 'accent', 'success', 'warning', 'danger']
  var HEX = /^#[0-9a-f]{6}$/i

  // Paint the custom palette before the stylesheet runs; otherwise the first
  // frame shows the default palette and flashes when the app mounts.
  function applyCustom(theme, custom) {
    if (theme !== 'custom' || !custom || typeof custom !== 'object') return
    var style = document.documentElement.style
    for (var i = 0; i < CUSTOM_KEYS.length; i++) {
      var key = CUSTOM_KEYS[i]
      var value = custom[key]
      if (typeof value === 'string' && HEX.test(value)) {
        style.setProperty('--custom-' + key, value.toLowerCase())
      }
    }
  }

  try {
    var raw = localStorage.getItem('git-light:preferences')
    var prefs = raw ? JSON.parse(raw) : null
    var theme = resolve((prefs && prefs.theme) || 'system')
    // Follow the OS by default; stay light when it reports no preference.
    document.documentElement.dataset.theme = theme
    applyCustom(theme, prefs && prefs.customTheme)
  } catch (e) {
    document.documentElement.dataset.theme = resolve('system')
  }
})()
