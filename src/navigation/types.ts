import type { BookHomework } from '../books/bookStore';
import type { NavigatorScreenParams } from '@react-navigation/native';

import type { BlockKind, LevelId } from '../curriculum/types';

export type PathStackParams = {
  LevelPath: undefined;
  LessonPath: { level: LevelId; lessonId: string };
  SetPath: { level: LevelId; lessonId: string; blockId: string };
  WordCardPath: {
    level?: LevelId;
    lessonId?: string;
    blockId?: string;
    itemKey: string;
    taskId?: number;
    /** Открыто из вкладки «Наборы»: хлебные крошки «Наборы › <набор>». */
    origin?: 'sets' | 'review';
    setTitle?: string;
    setGroup?: string;
  };
  TeacherLessonBasket: undefined;
};

export type TodayStackParams = {
  Today: undefined;
  Activity: undefined;
  WordCardPath: PathStackParams['WordCardPath'];
};

export type FrequencyStackParams = {
  FrequencyHome: undefined;
  FrequencySet: { setId: string; title: string };
  SetsLevels: undefined;
  SetsFrequency: undefined;
  SetsCefr: { level: LevelId };
  SetsVerbs: undefined;
  SetsGrammar: undefined;
  SetsPhrasal: undefined;
  SetsFormation: undefined;
  Books: { fromBasket?: boolean } | undefined;
  BookReader: { id: number; title?: string; position?: number; assign?: boolean; fromBasket?: boolean };
  BookCheck: { hw: BookHomework };
  FreeBooks: { fromBasket?: boolean } | undefined;
  WordCardPath: PathStackParams['WordCardPath'];
};

export type BasketStackParams = {
  BasketHome: undefined;
  TeacherLessonBasket: undefined;
  TaskDetail: { id: number };
  /** Выполнение по пунктам; `itemKey` — начать с этого. */
  TaskRun: { id: number; itemKey?: string };
  TeacherGroups: undefined;
  TeacherGroup: { id: number };
  /** Работа всей группы или личное задание одного ученика. */
  TeacherReport: { batch?: string; taskId?: number };
  Books: { fromBasket?: boolean } | undefined;
  BookReader: { id: number; title?: string; position?: number; assign?: boolean; fromBasket?: boolean };
  BookHomework: { taskId: number; itemKey: string };
  /** Чтение вслух с проверкой по своим абзацам, без задания. */
  BookCheck: { hw: BookHomework };
  FreeBooks: { fromBasket?: boolean } | undefined;
  WordCardPath: PathStackParams['WordCardPath'];
};

export type RootTabs = {
  TodayTab: NavigatorScreenParams<TodayStackParams> | undefined;
  PathTab: NavigatorScreenParams<PathStackParams> | undefined;
  FrequencyTab: NavigatorScreenParams<FrequencyStackParams> | undefined;
  BasketTab: NavigatorScreenParams<BasketStackParams> | undefined;
  Profile: undefined;
};

export type { BlockKind };
