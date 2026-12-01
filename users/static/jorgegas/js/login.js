/* ==========================================================================
   JORGEGAS · Portal Administrativo · Login
   JS mínimo: toggle de contraseña y estado de carga del botón.
   ========================================================================== */
(function () {
  "use strict";

  function init() {
    var form = document.getElementById("login-form");
    if (!form) {
      return;
    }

    var passwordInput = form.querySelector('input[name="password"]');
    var toggleButton = document.getElementById("jg-toggle-password");

    if (passwordInput && toggleButton) {
      toggleButton.addEventListener("click", function (event) {
        event.preventDefault();
        var type = passwordInput.getAttribute("type") === "text" ? "password" : "text";
        passwordInput.setAttribute("type", type);
        toggleButton.setAttribute("aria-label", type === "password" ? "Mostrar contraseña" : "Ocultar contraseña");
        toggleButton.setAttribute("aria-expanded", type === "text" ? "true" : "false");
        toggleButton.innerHTML =
          type === "password"
            ? '<svg class="jg-eye" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"></path><circle cx="12" cy="12" r="3"></circle></svg>'
            : '<svg class="jg-eye" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-5.1 5.94"></path><path d="M14.12 14.12a3 3 0 1 1-3-3"></path></svg>';
      toggleButton.setAttribute("type", "button");
      });
    }

    form.addEventListener("submit", function () {
      var button = document.getElementById("jg-login-submit");
      if (!button) {
        return;
      }
      button.disabled = true;
      button.classList.add("jg-btn--loading");
      button.innerHTML = '<span class="jg-spinner" aria-hidden="true"></span>Iniciando sesión…';
    });
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
