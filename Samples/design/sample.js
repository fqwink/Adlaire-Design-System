/* Adlaire-Design sample interactions */

(function () {
  var root = document.documentElement;
  root.classList.add('adlaire-sample-ready');

  var icons = document.querySelectorAll('.adlaire-icon-tile img');
  icons.forEach(function (icon) {
    icon.loading = 'lazy';
  });

  document.querySelectorAll('[data-adlaire-saved-view-select]').forEach(function (view) {
    var label = view.querySelector('strong');
    if (!label) return;
    var syncView = function () {
      label.textContent = view.getAttribute('aria-pressed') === 'true' ? 'on' : 'off';
    };
    new MutationObserver(syncView).observe(view, { attributes: true, attributeFilter: ['aria-pressed'] });
    syncView();
  });

  var dark = document.querySelector('[data-adlaire-dark-mode-toggle]');
  if (dark) {
    var syncDark = function () {
      dark.querySelector('strong').textContent = dark.getAttribute('aria-pressed') === 'true' ? 'on' : 'off';
    };
    new MutationObserver(syncDark).observe(dark, { attributes: true, attributeFilter: ['aria-pressed'] });
    syncDark();
  }

  var nav = document.querySelector('.sample-showcase-nav');
  function updateNavigationOffset() {
    var height = getComputedStyle(nav).position === 'sticky' ? Math.ceil(nav.getBoundingClientRect().height) : 0;
    nav.querySelectorAll('a[href^="#"]').forEach(function (link) {
      var heading = document.getElementById(link.hash.slice(1));
      if (heading) heading.style.scrollMarginBlockStart = height + 'px';
    });
  }
  if (nav) {
    updateNavigationOffset();
    new ResizeObserver(updateNavigationOffset).observe(nav);
    window.addEventListener('resize', updateNavigationOffset);
  }

  var navLinks = document.querySelectorAll('.sample-showcase-nav a');
  function syncLocation() {
    navLinks.forEach(function (link) {
      if (link.hash === window.location.hash) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }
  window.addEventListener('hashchange', syncLocation);
  window.addEventListener('pageshow', syncLocation);
  syncLocation();

  var panels = new Map();
  document.querySelectorAll('[data-sample-toggle-hidden]').forEach(function (trigger) {
    var target = document.querySelector(trigger.getAttribute('data-sample-toggle-hidden'));
    if (!target) return;
    if (!panels.has(target)) panels.set(target, []);
    var controls = panels.get(target);
    controls.push(trigger);
    trigger.setAttribute('aria-expanded', String(!target.hidden));
    trigger.addEventListener('click', function () {
      showPanel(target, !target.hidden, controls);
    });
  });

  function showPanel(target, hidden, controls) {
    var opener = controls.find(function (button) {
      return !target.contains(button) && !button.disabled && !button.closest('[inert],[hidden]') && button.getClientRects().length;
    });
    target.hidden = hidden;
    target.classList.toggle('is-open', !hidden);
    target.setAttribute('aria-hidden', String(hidden));
    controls.forEach(function (button) {
      button.setAttribute('aria-expanded', String(!hidden));
      updateSampleOutput(button, hidden ? 'sample target hidden' : 'sample target visible');
    });
    if (opener && hidden) opener.focus();
  }

  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
    panels.forEach(function (controls, target) {
      if (target.hidden || (!target.contains(event.target) && controls.indexOf(event.target) < 0)) return;
      event.preventDefault();
      showPanel(target, true, controls);
    });
  }, true);

  function syncEditor(target) {
    var readOnly = target.classList.contains('adlaire-wysiwyg-readonly');
    var locked = target.classList.contains('adlaire-wysiwyg-locked');
    target.setAttribute('aria-readonly', String(readOnly || locked));
    target.querySelector('.adlaire-wysiwyg-status').textContent = locked ? 'locked' : readOnly ? 'readonly' : 'editable';
    target.querySelector('.adlaire-wysiwyg-alert').hidden = !readOnly;
    target.querySelector('.adlaire-wysiwyg-lock-banner').hidden = !locked;
    target.querySelectorAll('[data-sample-toggle-class]').forEach(function (button) {
      button.setAttribute('aria-pressed', String(target.classList.contains(button.getAttribute('data-sample-toggle-class').split('|')[1])));
    });
  }
  document.querySelectorAll('[data-sample-editor-state]').forEach(syncEditor);

  document.querySelectorAll('[data-sample-toggle-class]').forEach(function (trigger) {
    trigger.addEventListener('click', function () {
      var parts = trigger.getAttribute('data-sample-toggle-class').split('|');
      var target = document.querySelector(parts[0]);
      if (target && parts[1]) {
        target.classList.toggle(parts[1]);
        if (target.matches('[data-sample-editor-state]')) syncEditor(target);
        trigger.setAttribute('aria-pressed', String(target.classList.contains(parts[1])));
      }
    });
  });

  document.querySelectorAll('[data-sample-cycle-text]').forEach(function (trigger) {
    var parts = trigger.getAttribute('data-sample-cycle-text').split('|');
    var target = document.querySelector(parts.shift());
    var index = 0;
    trigger.addEventListener('click', function () {
      if (!target || parts.length === 0) {
        return;
      }
      index = (index + 1) % parts.length;
      target.textContent = parts[index];
    });
  });

  var progressValues = ['32%', '72%', '100%'];
  var progressNumbers = ['32', '72', '100'];
  var progressIndex = 1;
  var progress = document.querySelector('[data-sample-progress]');
  var progressMeter = document.querySelector('[data-sample-progress-meter]');
  var progressButton = document.querySelector('[data-sample-cycle-progress]');
  if (progress && progressButton) {
    progressButton.addEventListener('click', function () {
      progressIndex = (progressIndex + 1) % progressValues.length;
      progress.style.setProperty('--adlaire-progress-value', progressValues[progressIndex]);
      if (progressMeter) {
        progressMeter.setAttribute('aria-valuenow', progressNumbers[progressIndex]);
      }
    });
  }

  function updateSampleOutput(trigger, text) {
    var outputSelector = trigger.getAttribute('data-sample-state-output');
    var output = outputSelector ? document.querySelector(outputSelector) : null;
    if (output) {
      output.textContent = text;
    }
  }
})();
