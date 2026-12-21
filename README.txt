Meowcabulary — англо-русский словарик с интервальным повторением и котом Мурфи
Сайт: https://dmtrdnv55-design.github.io/slovarik/

КАК УСТРОЕНО
  Приложение (этот репозиторий, GitHub Pages)
    index.html     — всё приложение в одном файле
    presets.json   — готовые наборы слов (A1–C1, неправильные глаголы)
    sw.js          — работа без интернета и уведомления
    manifest.json  — установка на экран «Домой»
    картинки и шрифт: cat.png, cat-head.png, icon*.png, tile_*.png, Pixellari.ttf

  Supabase (вход по почте, облако слов) — папка supabase/
    schema.sql     — таблицы слов, профилей, статистики, подписок
    push.sql       — кому сегодня слать напоминание
    events.sql     — журнал ошибок, воронка и сводки для владельца
    functions/lookup — перевод слова (Яндекс.Словарь, запасные — Google, MyMemory)

  Cloudflare Worker «meowcabulary-push» — напоминания в 20:00 по Еревану и «Котопочта».
    Код — worker.js (только на этом компьютере, на GitHub не загружается).

  Старый способ (Google-таблица + Apps Script) — для тех, кто ещё не вошёл по почте.
    Код — папка apps-script/ (только на этом компьютере).

НЕ ЗАГРУЖАТЬ НА GITHUB: worker.js, Cloudflare-секреты.txt, apps-script/, архив/.
