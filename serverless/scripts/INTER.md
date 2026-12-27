# Атлас Inter

В карточках используются статические Inter Regular (400) и Bold (700), исходники Google Fonts, лицензия [SIL OFL](../licenses/inter-OFL.txt). Глифы латиницы, кириллицы и распространённых знаков хранятся в компактных модулях, растровый кеш не содержит пользовательских данных.

Воспроизведение: установите зависимости в `bot` (`npm ci --ignore-scripts`), положите статические файлы Inter-400.ttf и Inter-700.ttf из официального Google Fonts в папку `fonts`, затем в `serverless` выполните `node scripts/generate-inter-atlas.mjs /path/to/fonts`. Для отдельной установки растеризатора можно передать вторым аргументом путь к `bot`.

Источники исходных файлов: [Inter](https://fonts.google.com/specimen/Inter), [Google Fonts](https://github.com/google/fonts/tree/main/ofl/inter). Генератор используется только при сборке атласа. Облачный рендер не выполняет сетевых запросов за шрифтом.
