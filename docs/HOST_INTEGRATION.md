# Работа внутри Star Typing (веб и десктоп)

Слой `src/integration/` включается, только когда приложение встроено: в iframe веб-версии
или в WebView2 десктопа. На телефоне и в обычном браузере он ничего не делает, экраны и
функции приложения не меняются.

| Файл | Роль |
|---|---|
| `hostBridge.ts` | сообщения между приложением и программой |
| `HostIntegration.tsx` | вход, тема, язык: применяет присланное, сообщает о своём |
| `pathSync.ts` | прогресс «Пути» и раскладка слов ↔ `/api/integration/path` |

## Протокол v1

Приложение → программа, `{source: "mylingo-module", v: 1, type}`:
`ready`; `pilot {pilotId, callsign}`; `skin {skin}`; `ui-lang {uiLang}`; `progress`; `path`.

Программа → приложение, `{source: "star-typing-host", v: 1, type}`:
`context {skin, uiLang, studyLang?}`; `pilot`; `ticket {callsign, ticket}`; `refresh`.

Встроенная сборка с пустым `EXPO_PUBLIC_API_URL` пользуется cookie сайта и не хранит
свой токен. Прогресс «Пути» по-прежнему сохраняется на устройстве; сервер — общая копия.

Сборка — `build-mobile-module.ps1`; одинаковый результат кладётся в оба репозитория.
