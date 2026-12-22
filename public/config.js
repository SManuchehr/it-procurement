// Общая база и вход: Firebase-проект, общий с «Проверкой RAID» (check-raid-and-disk-platform).
// Это публичные настройки веб-приложения Firebase, они не секретные: доступ защищают правила Firestore.
// Данные этого приложения лежат в отдельных коллекциях с префиксом itp_.
// Чтобы работать только в браузере без общей базы, замените всё ниже на: window.FB = null;
window.FB = {
  apiKey: "AIzaSyBLI0aJ8iDmb--tZlvv6DXBK4Bpn0KQbBc",
  authDomain: "smanuchehr.github.io",  // страницы входа на том же сайте: /__/auth/ (репозиторий SManuchehr.github.io)
  projectId: "check-raid-and-disk-platform",
  storageBucket: "check-raid-and-disk-platform.firebasestorage.app",
  messagingSenderId: "442152332220",
  appId: "1:442152332220:web:71c205a7d962dcefb699b9",
  prefix: "itp_"
};
