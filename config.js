// Подключение к общей базе Supabase.
// Пока здесь null, приложение хранит данные только в браузере пользователя.
// Чтобы включить общую базу, укажите адрес проекта и публичный ключ (anon / publishable key)
// из Supabase: Project Settings → API. Секретный ключ (service_role) сюда НЕ вставлять.
window.SUPA = null;
// Пример:
// window.SUPA = { url: 'https://xxxxxxxx.supabase.co', key: 'eyJ...' };
