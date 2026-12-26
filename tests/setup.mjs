/** Тесты без телефона и без установки пакетов: сеть, хранилище и React заменены заглушками. */
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';

const stub = (name) => new URL(`./stubs/${name}.mjs`, import.meta.url).href;
const STUBS = [
  [/^react$/, 'react'],
  [/^react-native$/, 'react-native'],
  [/\/api\/client$/, 'client'],
  [/\/storage\/kv$/, 'kv'],
  [/^\.\/db$/, 'offlineDb'],
  [/\/languageStore$/, 'languageStore'],
  [/\/verbsApi$/, 'verbsApi'],
];

registerHooks({
  resolve(specifier, context, next) {
    const hit = STUBS.find(([re]) => re.test(specifier));
    if (hit) return { url: stub(hit[1]), shortCircuit: true };
    if (specifier.startsWith('.') && context.parentURL) {
      const url = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(url)) return { url: url.href, shortCircuit: true, format: 'module-typescript' };
    }
    return next(specifier, context);
  },
});
