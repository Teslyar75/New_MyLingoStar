/**
 * Единый каталог книг и адаптированных книг (graded readers) по уровням A1–C2
 * из открытых источников и издательских серий.
 *
 * У каждой записи указан источник (платформа) и ссылка на него — так мы честно
 * указываем авторов и рекламируем сами платформы. Для платных серий — ссылка
 * «Купить у издателя» на официальный каталог издательства.
 * Ссылки ведут на главные страницы или страницы каталога/уровня платформы,
 * без выдуманных глубоких адресов отдельных книг (кроме проверенных страниц
 * Standard Ebooks, которые отвечают 200).
 *
 * Project Gutenberg подключён живым поиском через общий сервер
 * (/api/catalog/gutenberg/*) — его книги можно сразу открыть в нашей читалке.
 */

export type CatalogLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
export type SourceId =
  | 'gutenberg'
  | 'standardebooks'
  | 'freegradedreaders'
  | 'yakyacker'
  | 'storyweaver'
  | 'readerslv'
  | 'oqou'
  | 'oxford'
  | 'penguin'
  | 'cambridge';

export type CatalogSource = {
  id: SourceId;
  name: string;
  badge: string;
  url: string;
  access: 'free' | 'paid';
  /** Короткое описание по-русски. */
  note: string;
  levels: string;
};

export const CATALOG_SOURCES: CatalogSource[] = [
  {
    id: 'gutenberg',
    name: 'Project Gutenberg',
    badge: '🌐 Project Gutenberg',
    url: 'https://www.gutenberg.org',
    access: 'free',
    note: 'Более 70 000 бесплатных книг общественного достояния. Поиск работает прямо здесь, книгу можно сразу открыть в читалке.',
    levels: 'Оригинальные тексты, A2–C2',
  },
  {
    id: 'standardebooks',
    name: 'Standard Ebooks',
    badge: '🌐 Standard Ebooks',
    url: 'https://standardebooks.org/ebooks',
    access: 'free',
    note: 'Тщательно вычитанная классика общественного достояния в аккуратном EPUB.',
    levels: 'Оригинальные тексты, A2–C2',
  },
  {
    id: 'freegradedreaders',
    name: 'Free Graded Readers',
    badge: '🌐 Free Graded Readers',
    url: 'https://freegradedreaders.com/',
    access: 'free',
    note: 'Бесплатные адаптированные книги из общественного достояния по уровням CEFR.',
    levels: 'A1–B2',
  },
  {
    id: 'yakyacker',
    name: 'Yak Yacker',
    badge: '🌐 Yak Yacker',
    url: 'https://yakyacker.com/learn-english/graded-readers/',
    access: 'free',
    note: '235 бесплатных адаптированных историй, у многих есть аудио.',
    levels: 'A1–B1',
  },
  {
    id: 'storyweaver',
    name: 'StoryWeaver',
    badge: '🌐 StoryWeaver',
    url: 'https://storyweaver.org.in/',
    access: 'free',
    note: 'Открытая библиотека детских книг (CC BY 4.0) с уровнями сложности, EPUB и PDF.',
    levels: 'A1–A2',
  },
  {
    id: 'readerslv',
    name: 'Readers.lv',
    badge: '🌐 Readers.lv',
    url: 'https://www.readers.lv/',
    access: 'free',
    note: 'Бесплатные адаптированные книги из общественного достояния: чтение в браузере и PDF.',
    levels: 'A1–A2',
  },
  {
    id: 'oqou',
    name: 'oqou',
    badge: '🌐 oqou',
    url: 'https://oqou.app/graded-readers',
    access: 'free',
    note: 'Бесплатные короткие адаптированные рассказы в PDF на каждый уровень.',
    levels: 'A1–C2',
  },
  {
    id: 'oxford',
    name: 'Oxford Bookworms Library',
    badge: '🏛 Oxford Bookworms',
    url: 'https://elt.oup.com/cat/subjects/graded_reading/?cc=global&selLanguage=en',
    access: 'paid',
    note: 'Знаменитая серия адаптированных книг Oxford: Starter – Stage 6.',
    levels: 'A1–C1',
  },
  {
    id: 'penguin',
    name: 'Penguin Readers',
    badge: '🏛 Penguin Readers',
    url: 'https://www.penguinreaders.co.uk',
    access: 'paid',
    note: 'Серия адаптированных книг Penguin: Starter (Easystarts) – Level 7.',
    levels: 'A1–B2',
  },
  {
    id: 'cambridge',
    name: 'Cambridge English Readers',
    badge: '🏛 Cambridge Readers',
    url: 'https://www.cambridge.org/elt/catalogue/subject/project/pricing/item404929/Cambridge-English-Readers/',
    access: 'paid',
    note: 'Серия адаптированных книг Cambridge: Starter – Level 6.',
    levels: 'A1–C1',
  },
];

export const SOURCE_BY_ID: Record<SourceId, CatalogSource> = Object.fromEntries(
  CATALOG_SOURCES.map((s) => [s.id, s]),
) as Record<SourceId, CatalogSource>;

export type CatalogEntry = {
  id: string;
  title: string;
  author: string;
  level: CatalogLevel;
  source: SourceId;
  /** Страница книги или каталога на сайте источника. */
  url: string;
  /** Короткое описание по-русски / ступень серии. */
  note: string;
  /** Для Gutenberg: номер книги, чтобы импортировать её в читалку. */
  gutenbergId?: number;
};

const SE = 'https://standardebooks.org/ebooks/';
const FGR = 'https://freegradedreaders.com/';
const YY = 'https://yakyacker.com/learn-english/graded-readers/';

type Row = [title: string, author: string, level: CatalogLevel, note: string, extra?: string | number];

function rows(source: SourceId, prefix: string, list: Row[], urlFor: (r: Row) => string, gutenberg = false): CatalogEntry[] {
  return list.map((r, i) => ({
    id: prefix + '-' + i,
    title: r[0],
    author: r[1],
    level: r[2],
    source,
    url: urlFor(r),
    note: r[3],
    ...(gutenberg && typeof r[4] === 'number' ? { gutenbergId: r[4] } : {}),
  }));
}

/** Кураторская полка Project Gutenberg (та же, что использует сервер для подборок CEFR). */
const GUTENBERG: Row[] = [
  ['Three Men in a Boat (To Say Nothing of the Dog)', 'Jerome K. Jerome', 'A1', 'Юмористическая повесть, простой разговорный язык.', 21],
  ['The Secret Garden', 'Frances Hodgson Burnett', 'A1', 'Детская классика о заброшенном саде.', 113],
  ["Grimms' Fairy Tales", 'Jacob & Wilhelm Grimm', 'A1', 'Сказки братьев Гримм, короткие истории.', 2591],
  ['The Wonderful Wizard of Oz', 'L. Frank Baum', 'A1', 'Сказочное путешествие Дороти.', 55],
  ['The Secret Adversary', 'Agatha Christie', 'A1', 'Детектив о Томми и Таппенс.', 301],
  ['Peter Pan', 'J. M. Barrie', 'A2', 'Мальчик, который не хотел взрослеть.', 16],
  ["Alice's Adventures in Wonderland", 'Lewis Carroll', 'A2', 'Приключения Алисы в Стране чудес.', 11],
  ['Through the Looking-Glass', 'Lewis Carroll', 'A2', 'Продолжение «Алисы».', 12],
  ['The Adventures of Tom Sawyer', 'Mark Twain', 'A2', 'Приключения Тома Сойера.', 74],
  ['The Time Machine', 'H. G. Wells', 'A2', 'Путешествие во времени.', 35],
  ['Treasure Island', 'Robert Louis Stevenson', 'B1', 'Пиратский роман о поисках сокровищ.', 120],
  ['The Call of the Wild', 'Jack London', 'B1', 'История собаки Бака на Аляске.', 215],
  ['Adventures of Huckleberry Finn', 'Mark Twain', 'B1', 'Путешествие Гека и Джима по Миссисипи.', 76],
  ['A Study in Scarlet', 'Arthur Conan Doyle', 'B1', 'Первое дело Шерлока Холмса.', 244],
  ['The Strange Case of Dr. Jekyll and Mr. Hyde', 'Robert Louis Stevenson', 'B1', 'Повесть о двойной природе человека.', 42],
  ['Frankenstein', 'Mary Shelley', 'B2', 'Классический роман о созданном существе.', 84],
  ['Pride and Prejudice', 'Jane Austen', 'B2', 'Роман о нравах английского общества.', 1342],
  ['Jane Eyre', 'Charlotte Brontë', 'B2', 'История гувернантки Джейн Эйр.', 1260],
  ['The Picture of Dorian Gray', 'Oscar Wilde', 'B2', 'Роман о красоте и пороке.', 174],
  ['A Tale of Two Cities', 'Charles Dickens', 'B2', 'Роман о Французской революции.', 98],
  ['Moby Dick', 'Herman Melville', 'C1', 'Эпопея о белом ките.', 2701],
  ['The War of the Worlds', 'H. G. Wells', 'C1', 'Нашествие марсиан.', 36],
  ['David Copperfield', 'Charles Dickens', 'C1', 'Роман-биография Дэвида Копперфилда.', 766],
  ['Oliver Twist', 'Charles Dickens', 'C1', 'Судьба сироты в Лондоне.', 730],
  ['Don Quixote', 'Miguel de Cervantes', 'C1', 'Роман о рыцаре печального образа (перевод).', 996],
  ['Ulysses', 'James Joyce', 'C2', 'Модернистский роман, поток сознания.', 4300],
  ['The Odyssey', 'Homer', 'C2', 'Эпическая поэма (перевод).', 1727],
  ['The Republic', 'Plato', 'C2', 'Философский диалог (перевод).', 1497],
  ['The Prince', 'Niccolò Machiavelli', 'C2', 'Трактат о власти (перевод).', 1232],
  ['War and Peace', 'Leo Tolstoy', 'C2', 'Роман-эпопея (перевод).', 2600],
];

/** Standard Ebooks — ссылки на страницы книг проверены (HTTP 200). */
const STANDARD: Row[] = [
  ['The Wonderful Wizard of Oz', 'L. Frank Baum', 'A2', 'Сказочная повесть, простой язык.', 'l-frank-baum/the-wonderful-wizard-of-oz'],
  ["Alice's Adventures in Wonderland", 'Lewis Carroll', 'A2', 'Приключения Алисы.', 'lewis-carroll/alices-adventures-in-wonderland'],
  ['The Secret Garden', 'Frances Hodgson Burnett', 'A2', 'Детская классика.', 'frances-hodgson-burnett/the-secret-garden'],
  ['A Christmas Carol', 'Charles Dickens', 'B1', 'Рождественская повесть.', 'charles-dickens/a-christmas-carol'],
  ['The Adventures of Tom Sawyer', 'Mark Twain', 'B1', 'Приключения Тома Сойера.', 'mark-twain/the-adventures-of-tom-sawyer'],
  ['Treasure Island', 'Robert Louis Stevenson', 'B1', 'Пиратский роман.', 'robert-louis-stevenson/treasure-island'],
  ['The Adventures of Sherlock Holmes', 'Arthur Conan Doyle', 'B1', 'Рассказы о Шерлоке Холмсе.', 'arthur-conan-doyle/the-adventures-of-sherlock-holmes'],
  ['The Wind in the Willows', 'Kenneth Grahame', 'B1', 'Сказочная повесть о зверях.', 'kenneth-grahame/the-wind-in-the-willows'],
  ['The Call of the Wild', 'Jack London', 'B1', 'История собаки Бака.', 'jack-london/the-call-of-the-wild'],
  ['The Time Machine', 'H. G. Wells', 'B1', 'Путешествие во времени.', 'h-g-wells/the-time-machine'],
  ['Little Women', 'Louisa May Alcott', 'B1', 'История четырёх сестёр.', 'louisa-may-alcott/little-women'],
  ['White Fang', 'Jack London', 'B1', 'История волка Белого Клыка.', 'jack-london/white-fang'],
  ['Pride and Prejudice', 'Jane Austen', 'B2', 'Роман Джейн Остин.', 'jane-austen/pride-and-prejudice'],
  ['Frankenstein', 'Mary Shelley', 'B2', 'Классический роман.', 'mary-shelley/frankenstein'],
  ['The Picture of Dorian Gray', 'Oscar Wilde', 'B2', 'Роман Оскара Уайльда.', 'oscar-wilde/the-picture-of-dorian-gray'],
  ['The Hound of the Baskervilles', 'Arthur Conan Doyle', 'B2', 'Повесть о Шерлоке Холмсе.', 'arthur-conan-doyle/the-hound-of-the-baskervilles'],
  ['Dracula', 'Bram Stoker', 'B2', 'Готический роман.', 'bram-stoker/dracula'],
  ['The War of the Worlds', 'H. G. Wells', 'B2', 'Нашествие марсиан.', 'h-g-wells/the-war-of-the-worlds'],
  ['The Great Gatsby', 'F. Scott Fitzgerald', 'B2', 'Роман о «веке джаза».', 'f-scott-fitzgerald/the-great-gatsby'],
  ['Sense and Sensibility', 'Jane Austen', 'B2', 'Роман Джейн Остин.', 'jane-austen/sense-and-sensibility'],
  ["Gulliver's Travels", 'Jonathan Swift', 'C1', 'Сатирическое путешествие.', 'jonathan-swift/gullivers-travels'],
  ['Jane Eyre', 'Charlotte Brontë', 'C1', 'Роман Шарлотты Бронте.', 'charlotte-bronte/jane-eyre'],
  ['Great Expectations', 'Charles Dickens', 'C1', 'Роман Диккенса.', 'charles-dickens/great-expectations'],
  ['Oliver Twist', 'Charles Dickens', 'C1', 'Роман Диккенса.', 'charles-dickens/oliver-twist'],
  ['Heart of Darkness', 'Joseph Conrad', 'C1', 'Повесть Джозефа Конрада.', 'joseph-conrad/heart-of-darkness'],
  ['Wuthering Heights', 'Emily Brontë', 'C2', 'Роман Эмили Бронте.', 'emily-bronte/wuthering-heights'],
  ['Moby-Dick', 'Herman Melville', 'C2', 'Эпопея о белом ките.', 'herman-melville/moby-dick'],
  ['Middlemarch', 'George Eliot', 'C2', 'Большой роман XIX века.', 'george-eliot/middlemarch'],
];

const FREE_GRADED: Row[] = [
  ['Fire on the Mountain', 'Gerry Meister & Paul Nation', 'A1', '500 слов · история мальчика с острова Ява.', 'a1.html'],
  ['Indonesian Love Story', 'Gerry Meister & Paul Nation', 'A1', '1000 слов · A1+ · история Джони и Види.', 'a1.html'],
  ['Second Fiddle', 'Peter Viney', 'A2', '1500 слов · оркестр на гастролях в Южной Африке.', 'a2.html'],
  ['Far from the Madding Crowd', 'Thomas Hardy (retold by Jennifer Bassett)', 'A2', '1500 слов · адаптация романа Томаса Харди.', 'a2.html'],
  ['Knife in the Heart', 'John McRae', 'A2', '1500 слов · детектив, Лос-Анджелес 1940.', 'a2.html'],
  ['The Elvis Mystery', 'John McRae', 'A2', '1500 слов · детективная история.', 'a2.html'],
  ['Hamlet', 'William Shakespeare (retold by Jennifer Bassett)', 'B2', '2000 слов · Simply Shakespeare, современный пересказ.', 'b2.html'],
  ['King Lear', 'William Shakespeare (retold by Jennifer Bassett)', 'B2', '2000 слов · Simply Shakespeare, современный пересказ.', 'b2.html'],
];

const YAK: Row[] = [
  ['Cinderella', 'Yak Yacker', 'A1', 'Сказка для начинающих, короткие предложения.'],
  ['Goldilocks and the Three Bears', 'Yak Yacker', 'A1', 'Сказка для начинающих.'],
  ['The Boy Who Cried Wolf', 'Yak Yacker', 'A1', 'Басня, есть аудио.'],
  ['The Ugly Duckling', 'Yak Yacker', 'A1', 'Сказка Андерсена в адаптации A1.'],
  ['Jack and the Beanstalk', 'Yak Yacker', 'A1', 'Сказка для начинающих.'],
  ['The Tale of Peter Rabbit', 'Beatrix Potter (retold)', 'A1', 'История кролика Питера.'],
  ['A Christmas Carol', 'Charles Dickens (retold)', 'A2', 'Адаптированная рождественская повесть.'],
  ["Alice's Adventures in Wonderland", 'Lewis Carroll (retold)', 'A2', 'Адаптированная «Алиса».'],
  ['Peter Pan', 'J. M. Barrie (retold)', 'A2', 'Адаптированный «Питер Пэн».'],
  ['Treasure Island', 'Robert Louis Stevenson (retold)', 'A2', 'Адаптированный «Остров сокровищ».'],
  ['Robinson Crusoe', 'Daniel Defoe (retold)', 'A2', 'Адаптированный «Робинзон Крузо».'],
  ['The Secret Garden', 'Frances Hodgson Burnett (retold)', 'A2', 'Адаптированный «Таинственный сад».'],
  ['Pride and Prejudice', 'Jane Austen (retold)', 'B1', 'Адаптированная «Гордость и предубеждение».'],
  ['Jane Eyre', 'Charlotte Brontë (retold)', 'B1', 'Адаптированная «Джейн Эйр».'],
  ['Dracula', 'Bram Stoker (retold)', 'B1', 'Адаптированная «Дракула».'],
  ['Frankenstein', 'Mary Shelley (retold)', 'B1', 'Адаптированный «Франкенштейн».'],
  ['The Great Gatsby', 'F. Scott Fitzgerald (retold)', 'B1', 'Адаптированный «Великий Гэтсби».'],
  ['The Hound of the Baskervilles', 'Arthur Conan Doyle (retold)', 'B1', 'Адаптированная повесть о Холмсе.'],
];

const STORYWEAVER: Row[] = [
  ['Истории StoryWeaver для начинающих', 'StoryWeaver (Pratham Books)', 'A1', 'Открытые детские книги с картинками, уровень 1–2. Выберите English в фильтре языка.'],
  ['Истории StoryWeaver постарше', 'StoryWeaver (Pratham Books)', 'A2', 'Открытые книги уровня 3–4, скачиваются в EPUB и PDF.'],
];

const READERS_LV: Row[] = [
  ['Black Beauty', 'Anna Sewell (adapted)', 'A1', 'Адаптация A1, чтение онлайн или PDF.'],
  ['The Call of the Wild', 'Jack London (adapted)', 'A1', 'Адаптация A1, чтение онлайн или PDF.'],
  ["Alice's Adventures in Wonderland", 'Lewis Carroll (adapted)', 'A2', 'Адаптация A2, чтение онлайн или PDF.'],
  ['The Hound of the Baskervilles', 'Arthur Conan Doyle (adapted)', 'A2', 'Адаптация A2, чтение онлайн или PDF.'],
];

const OQOU: Row[] = (['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as CatalogLevel[]).map((lv) => [
  'Free graded reader · English ' + lv,
  'oqou',
  lv,
  'Бесплатный адаптированный рассказ уровня ' + lv + ' в PDF (5 страниц).',
]);

const OXFORD: Row[] = [
  ['The Elephant Man', 'Tim Vicary', 'A1', 'Starter · 250 слов'],
  ["White Death", 'Tim Vicary', 'A1', 'Starter · 250 слов'],
  ["Alice's Adventures in Wonderland", 'Lewis Carroll (retold)', 'A1', 'Stage 1 · 400 слов'],
  ['The Phantom of the Opera', 'Gaston Leroux (retold)', 'A2', 'Stage 1 · 400 слов'],
  ['Robinson Crusoe', 'Daniel Defoe (retold)', 'A2', 'Stage 2 · 700 слов'],
  ['Five Children and It', 'Edith Nesbit (retold)', 'A2', 'Stage 2 · 700 слов'],
  ['Dracula', 'Bram Stoker (retold)', 'B1', 'Stage 3 · 1000 слов'],
  ['The Call of the Wild', 'Jack London (retold)', 'B1', 'Stage 3 · 1000 слов'],
  ['The Hound of the Baskervilles', 'Arthur Conan Doyle (retold)', 'B1', 'Stage 4 · 1400 слов'],
  ['The Thirty-Nine Steps', 'John Buchan (retold)', 'B2', 'Stage 4 · 1400 слов'],
  ['The Picture of Dorian Gray', 'Oscar Wilde (retold)', 'B2', 'Stage 5 · 1800 слов'],
  ['The Bride Price', 'Buchi Emecheta', 'B2', 'Stage 5 · 1800 слов'],
  ['The Omega Files', 'Jennifer Bassett', 'C1', 'Stage 6 · 2500 слов'],
  ['Chemical Secret', 'Tim Vicary', 'C1', 'Stage 6 · 2500 слов'],
];

const PENGUIN: Row[] = [
  ['Penguin Kids: starter stories', 'Penguin Readers', 'A1', 'Starter (Easystarts) · для начинающих'],
  ['The Jungle Book', 'Rudyard Kipling (retold)', 'A1', 'Level 1'],
  ['Titanic', 'Penguin Readers', 'A2', 'Level 2'],
  ['Frankenstein', 'Mary Shelley (retold)', 'A2', 'Level 3'],
  ['The Adventures of Tom Sawyer', 'Mark Twain (retold)', 'B1', 'Level 4'],
  ['The Client', 'John Grisham (retold)', 'B1', 'Level 5'],
  ['The Thirty-Nine Steps', 'John Buchan (retold)', 'B2', 'Level 6'],
  ['Nineteen Eighty-Four', 'George Orwell (retold)', 'B2', 'Level 7'],
];

const CAMBRIDGE: Row[] = [
  ['Cambridge English Readers Starter', 'Cambridge', 'A1', 'Starter · для начинающих'],
  ['Why?', 'Philip Prowse', 'A1', 'Level 1'],
  ['A Picture to Remember', 'Sarah Scott', 'A2', 'Level 1'],
  ['Let Me Out!', 'Antoinette Moses', 'A2', 'Level 2'],
  ['The Ironing Man', 'Colin Campbell', 'B1', 'Level 3'],
  ['Dead Cold', 'Sue Leather', 'B1', 'Level 4'],
  ['The Fruitcake Special', 'Frank Brennan', 'B2', 'Level 5'],
  ['Help!', 'Philip Prowse', 'C1', 'Level 6'],
  ['Logos', 'Richard MacAndrew', 'C1', 'Level 6'],
];

export const MULTI_SOURCE_CATALOG: CatalogEntry[] = [
  ...rows('gutenberg', 'gut', GUTENBERG, (r) => 'https://www.gutenberg.org/ebooks/' + String(r[4]), true),
  ...rows('standardebooks', 'se', STANDARD, (r) => SE + String(r[4])),
  ...rows('freegradedreaders', 'fgr', FREE_GRADED, (r) => FGR + String(r[4])),
  ...rows('yakyacker', 'yy', YAK, () => YY),
  ...rows('storyweaver', 'sw', STORYWEAVER, () => 'https://storyweaver.org.in/'),
  ...rows('readerslv', 'rlv', READERS_LV, () => 'https://www.readers.lv/'),
  ...rows('oqou', 'oq', OQOU, () => 'https://oqou.app/graded-readers'),
  ...rows('oxford', 'ox', OXFORD, () => SOURCE_BY_ID.oxford.url),
  ...rows('penguin', 'pg', PENGUIN, () => SOURCE_BY_ID.penguin.url),
  ...rows('cambridge', 'cam', CAMBRIDGE, () => SOURCE_BY_ID.cambridge.url),
];

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9а-яё]+/gi, ' ')
    .trim();

/** Поиск по встроенному каталогу: все слова запроса должны встретиться в названии, авторе, источнике или описании. */
export function searchMultiSourceCatalog(
  query: string,
  opts: { level?: CatalogLevel | ''; access?: 'all' | 'free' | 'paid' } = {},
): CatalogEntry[] {
  const words = norm(query).split(' ').filter(Boolean);
  return MULTI_SOURCE_CATALOG.filter((e) => {
    if (opts.level && e.level !== opts.level) return false;
    const src = SOURCE_BY_ID[e.source];
    if (opts.access && opts.access !== 'all' && src.access !== opts.access) return false;
    if (!words.length) return true;
    const hay = norm([e.title, e.author, src.name, e.note, e.level].join(' '));
    return words.every((w) => hay.includes(w));
  });
}
