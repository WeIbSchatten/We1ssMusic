<p align="center"><img src="assets/icon.png" width="96" alt="We1ssMusic"></p>
<h1 align="center">We1ssMusic</h1>
<p align="center">Своя музыка на всех устройствах: Android, iPhone, Windows, macOS и Linux</p>

> Проект в разработке, публичного сервера пока нет.

## Что умеет

- **Личная библиотека.** Загрузите MP3, FLAC, M4A, OGG или WAV, и они играют на всех ваших устройствах. Файлы видите только вы.
- **Каталог Audius** и общий поиск. Новые каталоги подключаются на сервере, приложения при этом не меняются.
- **Дрейф.** Бесконечная музыка под настроение, с пояснением, почему играет этот трек.
- **Пульт.** Любое своё устройство управляет музыкой на другом или забирает её себе с того же места.
- **Круг.** Друзья рядом ставят треки в одну очередь: по коду, QR, ссылке или Bluetooth.
- **Два региона.** Данные хранятся в России или в Европе, аккаунт можно перенести без повторного входа.
- **Офлайн.** Скачанное играет без сети, а изменения отправляются, когда сеть появится.
- **Темы.** Светлая, тёмная, AMOLED и свои, которыми можно поделиться ссылкой.
- **Перенос** плейлистов из Spotify, YouTube Music, CSV и M3U.
- **Кабинет артиста** с модерацией.

## Разработка

Нужны Node 22, для компьютеров ещё Rust. Сервер живёт в отдельном закрытом репозитории.

```sh
npm ci
npm run web             # экраны в браузере, сервер ожидается на http://localhost:8080
npm test && npm run typecheck && npm run lint

npm run desktop:web     # экраны для программы
cd rust && cargo run -p we1ssmusic

npx expo prebuild --platform android && cd android && ./gradlew assembleRelease
```

Адреса серверов задаются при сборке: `EXPO_PUBLIC_SERVER_EU`, `EXPO_PUBLIC_SERVER_RU`, `EXPO_PUBLIC_SITE`.

| Папка | Что в ней |
|---|---|
| `src/app`, `src/components` | Экраны |
| `src/data` | Локальная копия библиотеки и синхронизация |
| `src/player` | Очередь, «Пульт», «Круг» и движки звука |
| `src/theme` | Темы, проверка и ссылка на тему |
| `modules/nearby` | Поиск «Круга» по Bluetooth |
| `rust/audio`, `rust/desktop` | Звук и программа для компьютеров |

## Выпуск

Метка `v1.2.3` собирает пять платформ и публикует релиз. Программы на компьютерах находят его сами и предлагают обновиться. Настройки репозитория:

| Имя | Зачем |
|---|---|
| Переменные `SERVER_EU`, `SERVER_RU`, `SITE` | Адреса серверов и сайта |
| Секреты `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD` | Подпись APK, без неё релиз не соберётся |
| Секрет `GOOGLE_SERVICES_B64` | Файл `google-services.json` из Firebase в base64, для уведомлений на Android |
| Секреты `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` и переменная `APPLE_TEAM` | TestFlight и проверка Apple |
| Секреты `MAC_CERT_P12`, `MAC_CERT_PASSWORD` | Подпись программы для Mac |

Решения и причины: [docs/decisions.md](docs/decisions.md). Замысел: [дизайн-документ](docs/superpowers/specs/2026-12-31-we1ssmusic-design.md).
