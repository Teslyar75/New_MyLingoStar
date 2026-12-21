/**
 * Открытая программа уроков и встроенный стартовый контент (офлайн-демо).
 *
 * Темы опираются на открытые программы:
 * - British Council LearnEnglish, раздел Grammar / Vocabulary (уровни A1–C1);
 * - English Profile (Cambridge) English Vocabulary Profile — распределение слов по CEFR;
 * - Oxford 3000 / 5000 word lists — частотные слова по уровням.
 * Используются только названия тем и порядок; тексты примеров для демо написаны нами.
 */
import type { Example, LevelId, PathItem } from './types';

/** Темы уроков для уровней без тем в данных CEFR (C1, C2) и запасные названия. */
export const OPEN_TOPICS: Partial<Record<LevelId, string[]>> = {
  A1: ['О себе', 'Семья', 'Дом и вещи', 'Еда и напитки', 'Город и магазины', 'Учёба', 'Работа', 'Путешествия', 'Одежда', 'Хобби и досуг'],
  A2: ['Повседневная жизнь', 'Покупки', 'Здоровье', 'Путешествия и транспорт', 'Еда вне дома', 'Работа и учёба', 'Друзья и общение', 'Погода и природа'],
  'B1.1': ['Опыт и путешествия', 'Работа и карьера', 'Технологии', 'Здоровье и спорт', 'СМИ и новости', 'Образование'],
  'B1.2': ['Общество и люди', 'Окружающая среда', 'Культура и искусство', 'Деньги и покупки', 'Планы на будущее', 'Общение и отношения'],
  'B2.1': ['Работа и бизнес', 'Наука и технологии', 'Общество и закон', 'Медиа и реклама', 'Психология и характер', 'Глобальные проблемы'],
  'B2.2': ['Экономика', 'Политика и гражданство', 'Искусство и литература', 'Научные открытия', 'Образ жизни', 'Язык и общение'],
  C1: [
    'Академическая лексика',
    'Аргументация и мнение',
    'Общество и изменения',
    'Наука и исследования',
    'Экономика и бизнес',
    'Культура и идентичность',
    'Технологии и будущее',
    'Характер и отношения',
    'Право и политика',
    'Абстрактные понятия',
    'Профессиональное общение',
    'Идиоматика и оттенки смысла',
  ],
  C2: [
    'Тонкие оттенки значения',
    'Формальный и академический стиль',
    'Литература и риторика',
    'Философия и этика',
    'Глобальные вызовы',
    'Психология и поведение',
    'Редкие и книжные слова',
    'Идиомы и устойчивые выражения',
    'Научный дискурс',
    'Публицистика и критика',
  ],
};

/** Русские названия тем POS-групп в данных CEFR — это не темы, а части речи. */
export const POS_TOPICS = new Set(['Существительные', 'Прилагательные', 'Глаголы', 'Наречия', 'Служебные и другие']);

const POS_RU: Record<string, string> = {
  Существительные: 'существительные',
  Прилагательные: 'прилагательные',
  Глаголы: 'глаголы',
  Наречия: 'наречия',
  'Служебные и другие': 'служебные слова',
};

export function posTopicTitle(topic: string, part: number, parts: number): string {
  const base = `Лексика: ${POS_RU[topic] ?? topic.toLowerCase()}`;
  return parts > 1 ? `${base} · часть ${part}` : base;
}

/** Ключевые слова модулей грамматики (Мёрфи / Advanced) для сопоставления с темой урока. */
export const TOPIC_GRAMMAR_HINTS: Array<{ topic: RegExp; modules: string[] }> = [
  { topic: /себе|семь|характер|отношени|люди/i, modules: ['present', 'pronouns', 'b-pronouns', 'adjectives', 'b-adj', 'b-comp'] },
  { topic: /дом|вещ|одежд|цвет|покуп|магазин|деньг/i, modules: ['there', 'nouns', 'quantity', 'b-articles', 'b-quant', 'b-nouns'] },
  { topic: /еда|напит/i, modules: ['quantity', 'nouns', 'b-quant', 'b-articles'] },
  { topic: /путеше|город|транспорт/i, modules: ['past', 'prepositions', 'future', 'b-past', 'b-prep', 'b-future'] },
  { topic: /работ|карьер|бизнес|эконом|профессион/i, modules: ['perfect', 'modals', 'infinitive', 'b-perfect', 'b-modals', 'b-ing'] },
  { topic: /уч[её]б|образов|академ|наук/i, modules: ['modals', 'questions', 'b-questions', 'infinitive'] },
  { topic: /хобби|досуг|спорт|здоров/i, modules: ['present', 'verbs', 'infinitive', 'b-ing'] },
  { topic: /новост|сми|медиа|реклам|публицист/i, modules: ['passive', 'perfect', 'b-passive', 'b-reported'] },
  { topic: /прошл|опыт/i, modules: ['past', 'perfect', 'b-past', 'b-perfect'] },
  { topic: /будущ|план/i, modules: ['future', 'modals', 'b-future', 'b-cond'] },
  { topic: /обществ|закон|полит|глобальн|право/i, modules: ['passive', 'clauses', 'b-passive', 'b-cond', 'b-relative'] },
  { topic: /фразов|идиом|выражен/i, modules: ['phrasal', 'b-phrasal'] },
];

// ---------------------------------------------------------------------------
// Встроенный стартовый контент для офлайн-демо (когда сервер недоступен).
// ---------------------------------------------------------------------------

type DemoWord = [word: string, ru: string, ipa: string, topic: string, ex1: string, ex1ru: string, ex2: string, ex2ru: string];

const DEMO: Partial<Record<LevelId, DemoWord[]>> = {
  A1: [
    ['family', 'семья', '/ˈfæməli/', 'Семья', 'My family lives in Odesa.', 'Моя семья живёт в Одессе.', 'She has a big family.', 'У неё большая семья.'],
    ['mother', 'мама', '/ˈmʌðə/', 'Семья', 'My mother is a teacher.', 'Моя мама — учитель.', 'Her mother likes tea.', 'Её мама любит чай.'],
    ['house', 'дом', '/haʊs/', 'Дом и вещи', 'Their house is near the sea.', 'Их дом рядом с морем.', 'This house has a garden.', 'У этого дома есть сад.'],
    ['kitchen', 'кухня', '/ˈkɪtʃɪn/', 'Дом и вещи', 'The kitchen is small.', 'Кухня маленькая.', 'We eat in the kitchen.', 'Мы едим на кухне.'],
    ['bread', 'хлеб', '/bred/', 'Еда и напитки', 'I buy bread every morning.', 'Я покупаю хлеб каждое утро.', 'The bread is fresh.', 'Хлеб свежий.'],
    ['water', 'вода', '/ˈwɔːtə/', 'Еда и напитки', 'Can I have some water?', 'Можно мне воды?', 'Water is important.', 'Вода важна.'],
    ['shop', 'магазин', '/ʃɒp/', 'Город и магазины', 'The shop opens at nine.', 'Магазин открывается в девять.', 'I go to the shop.', 'Я иду в магазин.'],
    ['street', 'улица', '/striːt/', 'Город и магазины', 'Our street is quiet.', 'Наша улица тихая.', 'Cross the street here.', 'Переходи улицу здесь.'],
    ['friend', 'друг', '/frend/', 'О себе', 'He is my best friend.', 'Он мой лучший друг.', 'Friends help each other.', 'Друзья помогают друг другу.'],
    ['name', 'имя', '/neɪm/', 'О себе', 'What is your name?', 'Как тебя зовут?', 'My name is Anna.', 'Меня зовут Анна.'],
  ],
  A2: [
    ['travel', 'путешествовать', '/ˈtrævl/', 'Путешествия и транспорт', 'We travel by train.', 'Мы путешествуем поездом.', 'I love to travel.', 'Я люблю путешествовать.'],
    ['ticket', 'билет', '/ˈtɪkɪt/', 'Путешествия и транспорт', 'I bought a ticket online.', 'Я купил билет онлайн.', 'Show your ticket, please.', 'Покажите билет, пожалуйста.'],
    ['healthy', 'здоровый', '/ˈhelθi/', 'Здоровье', 'Eat healthy food.', 'Ешь здоровую пищу.', 'She looks healthy.', 'Она выглядит здоровой.'],
    ['doctor', 'врач', '/ˈdɒktə/', 'Здоровье', 'The doctor is kind.', 'Врач добрый.', 'I visited the doctor.', 'Я был у врача.'],
    ['weather', 'погода', '/ˈweðə/', 'Погода и природа', 'The weather is nice today.', 'Сегодня хорошая погода.', 'What is the weather like?', 'Какая погода?'],
    ['invite', 'приглашать', '/ɪnˈvaɪt/', 'Друзья и общение', 'They invited us to dinner.', 'Они пригласили нас на ужин.', 'Invite your friends.', 'Пригласи друзей.'],
    ['price', 'цена', '/praɪs/', 'Покупки', 'The price is too high.', 'Цена слишком высокая.', 'Check the price.', 'Проверь цену.'],
    ['job', 'работа', '/dʒɒb/', 'Работа и учёба', 'She found a new job.', 'Она нашла новую работу.', 'I like my job.', 'Мне нравится моя работа.'],
  ],
  'B1.1': [
    ['experience', 'опыт', '/ɪkˈspɪəriəns/', 'Опыт и путешествия', 'It was a great experience.', 'Это был отличный опыт.', 'He has experience in sales.', 'У него есть опыт в продажах.'],
    ['abroad', 'за границей', '/əˈbrɔːd/', 'Опыт и путешествия', 'She studied abroad.', 'Она училась за границей.', 'We went abroad last year.', 'В прошлом году мы ездили за границу.'],
    ['career', 'карьера', '/kəˈrɪə/', 'Работа и карьера', 'He started his career early.', 'Он рано начал карьеру.', 'Teaching is a rewarding career.', 'Преподавание — благодарная карьера.'],
    ['device', 'устройство', '/dɪˈvaɪs/', 'Технологии', 'This device saves time.', 'Это устройство экономит время.', 'Turn off your devices.', 'Выключите устройства.'],
    ['exercise', 'упражнение', '/ˈeksəsaɪz/', 'Здоровье и спорт', 'Do exercise every day.', 'Делай упражнения каждый день.', 'This exercise is easy.', 'Это упражнение лёгкое.'],
    ['headline', 'заголовок', '/ˈhedlaɪn/', 'СМИ и новости', 'The headline was surprising.', 'Заголовок был неожиданным.', 'Read the headlines.', 'Прочитай заголовки.'],
  ],
  'B1.2': [
    ['society', 'общество', '/səˈsaɪəti/', 'Общество и люди', 'Society is changing fast.', 'Общество быстро меняется.', 'He works for society.', 'Он работает на благо общества.'],
    ['environment', 'окружающая среда', '/ɪnˈvaɪrənmənt/', 'Окружающая среда', 'Protect the environment.', 'Берегите окружающую среду.', 'The environment is in danger.', 'Окружающая среда в опасности.'],
    ['recycle', 'перерабатывать', '/ˌriːˈsaɪkl/', 'Окружающая среда', 'We recycle paper.', 'Мы перерабатываем бумагу.', 'Plastic can be recycled.', 'Пластик можно переработать.'],
    ['exhibition', 'выставка', '/ˌeksɪˈbɪʃn/', 'Культура и искусство', 'The exhibition opens today.', 'Выставка открывается сегодня.', 'We visited an art exhibition.', 'Мы посетили выставку искусства.'],
    ['budget', 'бюджет', '/ˈbʌdʒɪt/', 'Деньги и покупки', 'We have a small budget.', 'У нас небольшой бюджет.', 'Plan your budget.', 'Спланируй бюджет.'],
    ['relationship', 'отношения', '/rɪˈleɪʃnʃɪp/', 'Общение и отношения', 'They have a good relationship.', 'У них хорошие отношения.', 'Trust builds relationships.', 'Доверие строит отношения.'],
  ],
  'B2.1': [
    ['negotiate', 'вести переговоры', '/nɪˈɡəʊʃieɪt/', 'Работа и бизнес', 'We negotiated a better price.', 'Мы договорились о лучшей цене.', 'She knows how to negotiate.', 'Она умеет вести переговоры.'],
    ['research', 'исследование', '/rɪˈsɜːtʃ/', 'Наука и технологии', 'The research took two years.', 'Исследование заняло два года.', 'New research shows progress.', 'Новые исследования показывают прогресс.'],
    ['evidence', 'доказательство', '/ˈevɪdəns/', 'Наука и технологии', 'There is no evidence yet.', 'Пока нет доказательств.', 'The evidence is clear.', 'Доказательства очевидны.'],
    ['advertisement', 'реклама', '/ədˈvɜːtɪsmənt/', 'Медиа и реклама', 'The advertisement was funny.', 'Реклама была смешной.', 'I saw an advertisement online.', 'Я видел рекламу в интернете.'],
    ['confident', 'уверенный', '/ˈkɒnfɪdənt/', 'Психология и характер', 'She felt confident.', 'Она чувствовала себя уверенно.', 'Be confident in your answer.', 'Будь уверен в своём ответе.'],
    ['poverty', 'бедность', '/ˈpɒvəti/', 'Глобальные проблемы', 'Poverty is a global problem.', 'Бедность — глобальная проблема.', 'They fight poverty.', 'Они борются с бедностью.'],
  ],
  'B2.2': [
    ['inflation', 'инфляция', '/ɪnˈfleɪʃn/', 'Экономика', 'Inflation rose last month.', 'В прошлом месяце инфляция выросла.', 'Inflation affects prices.', 'Инфляция влияет на цены.'],
    ['election', 'выборы', '/ɪˈlekʃn/', 'Политика и гражданство', 'The election is in May.', 'Выборы в мае.', 'Many people voted in the election.', 'Многие люди голосовали на выборах.'],
    ['novel', 'роман', '/ˈnɒvl/', 'Искусство и литература', 'The novel was published in 1949.', 'Роман был опубликован в 1949 году.', 'I finished the novel.', 'Я закончил роман.'],
    ['discovery', 'открытие', '/dɪˈskʌvəri/', 'Научные открытия', 'The discovery changed science.', 'Открытие изменило науку.', 'It was an important discovery.', 'Это было важное открытие.'],
    ['habit', 'привычка', '/ˈhæbɪt/', 'Образ жизни', 'Reading is a good habit.', 'Чтение — хорошая привычка.', 'Break a bad habit.', 'Избавься от плохой привычки.'],
    ['fluent', 'беглый', '/ˈfluːənt/', 'Язык и общение', 'She is fluent in English.', 'Она свободно говорит по-английски.', 'Practice makes you fluent.', 'Практика делает речь беглой.'],
  ],
  C1: [
    ['significant', 'значительный', '/sɪɡˈnɪfɪkənt/', 'Академическая лексика', 'There is a significant difference.', 'Есть значительная разница.', 'The results are significant.', 'Результаты значимы.'],
    ['argue', 'утверждать, спорить', '/ˈɑːɡjuː/', 'Аргументация и мнение', 'Some people argue that taxes should rise.', 'Некоторые утверждают, что налоги надо повысить.', 'They argued for hours.', 'Они спорили часами.'],
    ['consequence', 'последствие', '/ˈkɒnsɪkwəns/', 'Общество и изменения', 'Every choice has consequences.', 'У каждого выбора есть последствия.', 'The consequences were serious.', 'Последствия были серьёзными.'],
    ['hypothesis', 'гипотеза', '/haɪˈpɒθəsɪs/', 'Наука и исследования', 'The hypothesis was confirmed.', 'Гипотеза подтвердилась.', 'They tested the hypothesis.', 'Они проверили гипотезу.'],
    ['revenue', 'доход, выручка', '/ˈrevənjuː/', 'Экономика и бизнес', 'Revenue grew by ten percent.', 'Выручка выросла на десять процентов.', 'The company lost revenue.', 'Компания потеряла доход.'],
    ['heritage', 'наследие', '/ˈherɪtɪdʒ/', 'Культура и идентичность', 'The city protects its heritage.', 'Город бережёт своё наследие.', 'Cultural heritage matters.', 'Культурное наследие важно.'],
    ['innovate', 'внедрять новшества', '/ˈɪnəveɪt/', 'Технологии и будущее', 'Companies must innovate.', 'Компании должны внедрять новшества.', 'They innovate constantly.', 'Они постоянно внедряют новшества.'],
    ['subtle', 'тонкий, едва уловимый', '/ˈsʌtl/', 'Идиоматика и оттенки смысла', 'There is a subtle difference.', 'Есть тонкое различие.', 'Her humour is subtle.', 'Её юмор тонкий.'],
  ],
  C2: [
    ['ubiquitous', 'вездесущий', '/juːˈbɪkwɪtəs/', 'Тонкие оттенки значения', 'Smartphones are ubiquitous.', 'Смартфоны вездесущи.', 'The ubiquitous smell of coffee.', 'Вездесущий запах кофе.'],
    ['albeit', 'хотя и', '/ˌɔːlˈbiːɪt/', 'Формальный и академический стиль', 'The plan worked, albeit slowly.', 'План сработал, хотя и медленно.', 'It was a success, albeit small.', 'Это был успех, хотя и небольшой.'],
    ['eloquent', 'красноречивый', '/ˈeləkwənt/', 'Литература и риторика', 'She gave an eloquent speech.', 'Она произнесла красноречивую речь.', 'His silence was eloquent.', 'Его молчание было красноречивым.'],
    ['paradigm', 'парадигма', '/ˈpærədaɪm/', 'Философия и этика', 'A new paradigm emerged.', 'Появилась новая парадигма.', 'The paradigm shifted.', 'Парадигма изменилась.'],
    ['exacerbate', 'обострять', '/ɪɡˈzæsəbeɪt/', 'Глобальные вызовы', 'The crisis exacerbated the problem.', 'Кризис обострил проблему.', 'Do not exacerbate the conflict.', 'Не обостряй конфликт.'],
    ['scrutinise', 'тщательно изучать', '/ˈskruːtənaɪz/', 'Публицистика и критика', 'Experts scrutinised the report.', 'Эксперты тщательно изучили отчёт.', 'The data was scrutinised.', 'Данные были тщательно изучены.'],
  ],
};

export type DemoLevel = {
  words: PathItem[];
  grammar: PathItem[];
  phrasal: PathItem[];
  formation: PathItem[];
};

function ex(a: string, b: string, c: string, d: string): Example[] {
  return [
    { en: a, ru: b },
    { en: c, ru: d },
  ];
}

const DEMO_GRAMMAR: Partial<Record<LevelId, Array<[string, string, string, string]>>> = {
  A1: [['Глагол be: am, is, are', 'am/is/are', 'I am a student.', 'Я студент.'], ['Present Simple', 'present simple', 'She works every day.', 'Она работает каждый день.']],
  A2: [['Past Simple', 'past simple', 'We visited Kyiv last year.', 'Мы ездили в Киев в прошлом году.'], ['Comparatives', 'comparatives', 'This book is better.', 'Эта книга лучше.']],
  'B1.1': [['Present Perfect', 'present perfect', 'I have seen this film.', 'Я видел этот фильм.']],
  'B1.2': [['First conditional', 'if + present', 'If it rains, we will stay home.', 'Если пойдёт дождь, мы останемся дома.']],
  'B2.1': [['Passive voice', 'be + V3', 'The letter was sent yesterday.', 'Письмо было отправлено вчера.']],
  'B2.2': [['Reported speech', 'reported speech', 'He said he was tired.', 'Он сказал, что устал.']],
  C1: [['Inversion', 'inversion', 'Never have I seen such a view.', 'Никогда я не видел такого вида.']],
  C2: [['Cleft sentences', 'cleft sentences', 'It was John who called.', 'Именно Джон позвонил.']],
};

const DEMO_PHRASAL: Array<[string, string, string, string, string]> = [
  ['give up', 'бросать, сдаваться', 'A2', 'Never give up!', 'Никогда не сдавайся!'],
  ['look for', 'искать', 'A1', 'I am looking for my keys.', 'Я ищу свои ключи.'],
  ['find out', 'выяснять', 'B1', 'I found out the truth.', 'Я выяснил правду.'],
  ['carry on', 'продолжать', 'B1', 'Carry on with your work.', 'Продолжай свою работу.'],
  ['bring up', 'поднимать (вопрос); воспитывать', 'B2', 'She brought up an important point.', 'Она подняла важный вопрос.'],
  ['put up with', 'мириться, терпеть', 'B2', 'I cannot put up with noise.', 'Я не могу терпеть шум.'],
  ['come up with', 'придумывать', 'B2', 'He came up with a plan.', 'Он придумал план.'],
];

const DEMO_FORMATION: Array<[string, string, string, string, string, string]> = [
  ['happy', 'unhappy', 'un-', 'A2', 'He is unhappy today.', 'Он сегодня несчастен.'],
  ['teach', 'teacher', '-er', 'A1', 'My teacher is kind.', 'Мой учитель добрый.'],
  ['help', 'helpful', '-ful', 'A2', 'This book is helpful.', 'Эта книга полезная.'],
  ['create', 'creation', '-ion', 'B1', 'The creation of the app took a year.', 'Создание приложения заняло год.'],
  ['possible', 'impossible', 'im-', 'B1', 'Nothing is impossible.', 'Нет ничего невозможного.'],
  ['employ', 'unemployment', 'un-/-ment', 'B2', 'Unemployment fell.', 'Безработица снизилась.'],
  ['signify', 'significant', '-ant', 'C1', 'A significant change.', 'Значительное изменение.'],
];

const ORDER: Record<string, number> = { A1: 0, A2: 1, B1: 2, B2: 3, C1: 4, C2: 5 };

function lvlOrder(level: string): number {
  return ORDER[level.replace(/\.\d$/, '')] ?? 0;
}

export function demoLevel(level: LevelId): DemoLevel {
  const words: PathItem[] = (DEMO[level] ?? DEMO[(level + '.1') as LevelId] ?? []).map((d, i) => ({
    key: `w:demo:${level}:${d[0]}`,
    kind: 'word',
    slug: d[0],
    label: d[0],
    translation: d[1],
    ipa: d[2],
    topic: d[3],
    rank: 200 + i * 350,
    freqTag: 200 + i * 350 <= 1000 ? 'top-1000' : 200 + i * 350 <= 3000 ? 'top-3000' : 'top-10000',
    level,
    examples: ex(d[4], d[5], d[6], d[7]),
  }));
  const grammar: PathItem[] = (DEMO_GRAMMAR[level] ?? []).map((g, i) => ({
    key: `g:demo:${level}:${i}`,
    kind: 'grammar',
    label: g[0],
    detail: g[1],
    level,
    examples: [{ en: g[2], ru: g[3] }],
  }));
  const base = level.replace(/\.\d$/, '');
  const target = lvlOrder(base);
  const pick = DEMO_PHRASAL.filter((p) => Math.abs(lvlOrder(p[2]) - target) <= 1);
  const phrasal: PathItem[] = (pick.length ? pick : DEMO_PHRASAL).map((p) => ({
    key: `p:demo:${p[0].replace(/ /g, '-')}`,
    kind: 'phrasal',
    label: p[0],
    translation: p[1],
    level: p[2],
    examples: [{ en: p[3], ru: p[4] }],
  }));
  const formation: PathItem[] = DEMO_FORMATION.filter((f) => Math.abs(lvlOrder(f[3]) - target) <= 1).map((f) => ({
    key: `f:demo:${f[0]}-${f[1]}`,
    kind: 'formation',
    label: `${f[0]} → ${f[1]}`,
    detail: f[2],
    level: f[3],
    examples: [{ en: f[4], ru: f[5] }],
  }));
  return { words, grammar, phrasal, formation };
}

export function demoFrequency(setId: string): PathItem[] {
  const all = (Object.keys(DEMO) as LevelId[]).flatMap((lv) => demoLevel(lv).words);
  if (setId === 'dev-interview') {
    return ['algorithm', 'database', 'deploy', 'repository'].map((w, i) => ({
      key: `w:demo:dev:${w}`,
      kind: 'word',
      label: w,
      translation: ['алгоритм', 'база данных', 'развёртывать', 'репозиторий'][i],
      freqTag: 'dev-interview',
      examples: [{ en: `The ${w} is ready.`, ru: 'Всё готово.' }],
    }));
  }
  const limit = setId === 'top-1000' ? 1000 : setId === 'top-3000' ? 3000 : setId === 'top-10000' ? 10000 : 20000;
  return all.filter((w) => (w.rank ?? 0) <= limit);
}
