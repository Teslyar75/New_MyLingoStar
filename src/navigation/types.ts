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
    origin?: 'sets';
    setTitle?: string;
    setGroup?: string;
  };
  TeacherLessonBasket: undefined;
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
  FreeBooks: { fromBasket?: boolean } | undefined;
  WordCardPath: PathStackParams['WordCardPath'];
};

export type BasketStackParams = {
  BasketHome: undefined;
  TeacherLessonBasket: undefined;
  TaskDetail: { id: number };
  Books: { fromBasket?: boolean } | undefined;
  BookReader: { id: number; title?: string; position?: number; assign?: boolean; fromBasket?: boolean };
  BookHomework: { taskId: number; itemKey: string };
  FreeBooks: { fromBasket?: boolean } | undefined;
  WordCardPath: PathStackParams['WordCardPath'];
};

export type RootTabs = {
  PathTab: NavigatorScreenParams<PathStackParams> | undefined;
  FrequencyTab: NavigatorScreenParams<FrequencyStackParams> | undefined;
  BasketTab: NavigatorScreenParams<BasketStackParams> | undefined;
  Profile: undefined;
};

export type { BlockKind };
