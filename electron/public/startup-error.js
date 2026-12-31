// Keep this page usable in WebViews that cannot parse the application bundle.
(function () {
  var messages = {
    "en": "Companion could not start. Update Android System WebView or Chrome, then reopen the app.",
    "de": "Companion konnte nicht starten. Aktualisiere Android System WebView oder Chrome und öffne die App erneut.",
    "es": "No se pudo iniciar Companion. Actualiza Android System WebView o Chrome y vuelve a abrir la aplicación.",
    "fr": "Impossible de lancer Companion. Mettez à jour Android System WebView ou Chrome, puis rouvrez l’application.",
    "it": "Impossibile avviare Companion. Aggiorna Android System WebView o Chrome, poi riapri l’app.",
    "ja": "Companion を起動できませんでした。Android System WebView または Chrome を更新し、アプリを開き直してください。",
    "ko": "Companion을 시작하지 못했습니다. Android System WebView 또는 Chrome을 업데이트한 후 앱을 다시 열어 주세요.",
    "nl": "Companion kon niet starten. Werk Android System WebView of Chrome bij en open de app opnieuw.",
    "pl": "Nie udało się uruchomić Companion. Zaktualizuj Android System WebView lub Chrome i otwórz aplikację ponownie.",
    "pt": "Não foi possível iniciar o Companion. Atualiza o Android System WebView ou o Chrome e volta a abrir a aplicação.",
    "ru": "Не удалось запустить Companion. Обновите Android System WebView или Chrome и снова откройте приложение."
  };
  var language = (navigator.language || 'en').slice(0, 2).toLowerCase();
  if (messages[language]) {
    document.documentElement.lang = language;
    document.getElementById('message').textContent = messages[language];
  }
}());
