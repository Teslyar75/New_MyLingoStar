// Конфигурация Expo. Без переменных окружения ведёт себя ровно как app.json
// (обычный запуск start-mylingo.ps1 не меняется).
// build-mobile-module.ps1 задаёт MYLINGO_MODULE_BASE_URL=/mobile-module — тогда
// веб-экспорт получает базовый путь /mobile-module (все /_expo и /assets
// становятся /mobile-module/_expo и /mobile-module/assets).
module.exports = ({ config }) => {
  const baseUrl = (process.env.MYLINGO_MODULE_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!baseUrl) return config;
  return {
    ...config,
    experiments: { ...(config.experiments || {}), baseUrl },
  };
};
