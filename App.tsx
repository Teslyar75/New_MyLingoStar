import { type BottomTabBarProps, createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './src/i18n/T';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { API_URL, loadServer } from './src/api/client';
import { AuthProvider, useAuth } from './src/auth/AuthContext';
import { AppStateProvider, useAppState } from './src/context/AppStateContext';
import { LessonBasketProvider } from './src/context/LessonBasketContext';
import { HostIntegration } from './src/integration/HostIntegration';
import './src/curriculum/resetContent';
import { LanguageProvider, useLanguage } from './src/i18n/LanguageContext';
import { StudyLanguageProvider } from './src/curriculum/languageStore';
import type { BasketStackParams, FrequencyStackParams, PathStackParams, RootTabs, TodayStackParams } from './src/navigation/types';
import { BasketHomeScreen, TaskDetailScreen } from './src/screens/BasketScreens';
import { BookCheckScreen, BookHomeworkScreen, BookReaderScreen, BooksScreen } from './src/screens/BooksScreens';
import { FreeBooksScreen } from './src/screens/FreeBooksScreen';
import {
  SetsCefrScreen,
  SetsFormationScreen,
  SetsFrequencyScreen,
  SetsGrammarScreen,
  SetsFrequencyListScreen,
  SetsHomeScreen,
  SetsLevelsScreen,
  SetsPhrasalScreen,
  SetsVerbsScreen,
} from './src/screens/SetsScreens';
import { LessonPathScreen } from './src/screens/LessonPathScreen';
import { LevelPathScreen } from './src/screens/LevelPathScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { SetPathScreen } from './src/screens/SetPathScreen';
import { TaskRunScreen } from './src/screens/TaskRunScreen';
import { TeacherGroupScreen, TeacherGroupsScreen, TeacherReportScreen } from './src/screens/TeacherGroupsScreens';
import { TeacherLessonBasketScreen } from './src/screens/TeacherLessonBasketScreen';
import { TodayScreen } from './src/screens/TodayScreen';
import { ActivityScreen } from './src/screens/ActivityScreen';
import { WordCardPathScreen } from './src/screens/WordCardPathScreen';
import { colors, useSkin } from './src/theme';
import { SkinProvider } from './src/theme/SkinContext';
import { FontScaleProvider } from './src/theme/fontScaleStore';
import { Collapsible } from './src/ui/focusGestures';
import { useFocusMode } from './src/ui/focusMode';

const Tab = createBottomTabNavigator<RootTabs>();
const TodayStack = createNativeStackNavigator<TodayStackParams>();
const PathStack = createNativeStackNavigator<PathStackParams>();
const FreqStack = createNativeStackNavigator<FrequencyStackParams>();
const BasketStack = createNativeStackNavigator<BasketStackParams>();

const TAB_GLYPHS: Record<string, string> = {
  TodayTab: '☀️',
  PathTab: '🛤️',
  FrequencyTab: '📚',
  BasketTab: '🧺',
  Profile: '👤',
};

function TodayNavigator() {
  return (
    <TodayStack.Navigator screenOptions={{ headerShown: false }}>
      <TodayStack.Screen name="Today" component={TodayScreen} />
      <TodayStack.Screen name="Activity" component={ActivityScreen} />
      <TodayStack.Screen name="WordCardPath" component={WordCardPathScreen} />
    </TodayStack.Navigator>
  );
}

function PathNavigator() {
  return (
    <PathStack.Navigator screenOptions={{ headerShown: false }}>
      <PathStack.Screen name="LevelPath" component={LevelPathScreen} />
      <PathStack.Screen name="LessonPath" component={LessonPathScreen} />
      <PathStack.Screen name="SetPath" component={SetPathScreen} />
      <PathStack.Screen name="WordCardPath" component={WordCardPathScreen} />
      <PathStack.Screen name="TeacherLessonBasket" component={TeacherLessonBasketScreen} />
    </PathStack.Navigator>
  );
}

function FrequencyNavigator() {
  return (
    <FreqStack.Navigator screenOptions={{ headerShown: false }}>
      <FreqStack.Screen name="FrequencyHome" component={SetsHomeScreen} />
      <FreqStack.Screen name="FrequencySet" component={SetsFrequencyScreen} />
      <FreqStack.Screen name="SetsLevels" component={SetsLevelsScreen} />
      <FreqStack.Screen name="SetsFrequency" component={SetsFrequencyListScreen} />
      <FreqStack.Screen name="SetsCefr" component={SetsCefrScreen} />
      <FreqStack.Screen name="SetsVerbs" component={SetsVerbsScreen} />
      <FreqStack.Screen name="SetsGrammar" component={SetsGrammarScreen} />
      <FreqStack.Screen name="SetsPhrasal" component={SetsPhrasalScreen} />
      <FreqStack.Screen name="SetsFormation" component={SetsFormationScreen} />
      <FreqStack.Screen name="Books" component={BooksScreen} />
      <FreqStack.Screen name="BookReader" component={BookReaderScreen} />
      <FreqStack.Screen name="BookCheck" component={BookCheckScreen} />
      <FreqStack.Screen name="FreeBooks" component={FreeBooksScreen} />
      <FreqStack.Screen name="WordCardPath" component={WordCardPathScreen} />
    </FreqStack.Navigator>
  );
}

function BasketNavigator() {
  return (
    <BasketStack.Navigator screenOptions={{ headerShown: false }}>
      <BasketStack.Screen name="BasketHome" component={BasketHomeScreen} />
      <BasketStack.Screen name="TeacherLessonBasket" component={TeacherLessonBasketScreen} />
      <BasketStack.Screen name="TaskDetail" component={TaskDetailScreen} />
      <BasketStack.Screen name="TaskRun" component={TaskRunScreen} />
      <BasketStack.Screen name="TeacherGroups" component={TeacherGroupsScreen} />
      <BasketStack.Screen name="TeacherGroup" component={TeacherGroupScreen} />
      <BasketStack.Screen name="TeacherReport" component={TeacherReportScreen} />
      <BasketStack.Screen name="Books" component={BooksScreen} />
      <BasketStack.Screen name="BookReader" component={BookReaderScreen} />
      <BasketStack.Screen name="FreeBooks" component={FreeBooksScreen} />
      <BasketStack.Screen name="BookHomework" component={BookHomeworkScreen} />
      <BasketStack.Screen name="BookCheck" component={BookCheckScreen} />
      <BasketStack.Screen name="WordCardPath" component={WordCardPathScreen} />
    </BasketStack.Navigator>
  );
}

function CustomTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const hidden = useFocusMode();
  return (
    <Collapsible hidden={hidden}>
    <View
      style={[
        styles.tabBar,
        {
          backgroundColor: colors.card,
          borderTopColor: colors.line,
          paddingBottom: Math.max(insets.bottom, 10),
        },
      ]}
    >
      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key];
        const label = typeof options.title === 'string' ? options.title : route.name;
        const focused = state.index === index;
        const glyph = TAB_GLYPHS[route.name] ?? '•';
        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) {
            navigation.navigate(route.name);
          }
        };
        return (
          <Pressable
            key={route.key}
            accessibilityRole="button"
            accessibilityState={focused ? { selected: true } : {}}
            onPress={onPress}
            style={({ pressed }) => [styles.tabItem, pressed && { opacity: 0.7 }]}
          >
            <Text style={styles.tabGlyph}>{glyph}</Text>
            <Text
              numberOfLines={1}
              style={[
                styles.tabLabel,
                { color: focused ? colors.accent : colors.muted, fontWeight: focused ? '700' : '600' },
              ]}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
    </Collapsible>
  );
}

/** Открытый раздел: смена темы или языка пересобирает вкладки, а место остаётся. */
let lastTab: keyof RootTabs = 'TodayTab';

function MainTabs() {
  const { interfaceLanguage } = useLanguage();
  const { skin } = useSkin();
  const { pilot } = useAuth();
  const teacher = !!(pilot?.is_teacher || pilot?.is_developer);
  return (
    <Tab.Navigator
      key={skin.id + ':' + interfaceLanguage}
      initialRouteName={lastTab}
      screenListeners={({ route }) => ({ focus: () => { lastTab = route.name; } })}
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tab.Screen name="TodayTab" component={TodayNavigator} options={{ title: 'Сегодня' }} />
      <Tab.Screen name="PathTab" component={PathNavigator} options={{ title: 'Путь' }} />
      <Tab.Screen name="FrequencyTab" component={FrequencyNavigator} options={{ title: 'Наборы' }} />
      <Tab.Screen
        name="BasketTab"
        component={BasketNavigator}
        options={{ title: teacher ? 'Корзина ДЗ' : 'Задания' }}
      />
      <Tab.Screen name="Profile" component={ProfileScreen} options={{ title: 'Профиль' }} />
    </Tab.Navigator>
  );
}

function Root() {
  const { ready, pilot } = useAuth();
  const { demo } = useAppState();
  if (!ready) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }
  if (!pilot && !demo) return <LoginScreen />;
  return (
    <NavigationContainer>
      <MainTabs />
    </NavigationContainer>
  );
}

function AppStatusBar() {
  const { skin } = useSkin();
  return <StatusBar style={skin.tone === 'light' ? 'dark' : 'light'} />;
}

export default function App() {
  const [ready, setReady] = useState(API_URL === '');
  useEffect(() => {
    if (!ready) void loadServer().finally(() => setReady(true));   // адрес сервера — до первого запроса
  }, [ready]);
  if (!ready) return null;
  return (
    <SafeAreaProvider>
      <SkinProvider>
      <FontScaleProvider>
        <AuthProvider>
          <LanguageProvider>
            <StudyLanguageProvider>
            <AppStateProvider>
              <HostIntegration />
              <LessonBasketProvider>
                <Root />
              </LessonBasketProvider>
            </AppStateProvider>
            </StudyLanguageProvider>
          </LanguageProvider>
        </AuthProvider>
        <AppStatusBar />
      </FontScaleProvider>
      </SkinProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 8,
    paddingHorizontal: 6,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    gap: 3,
  },
  tabGlyph: {
    fontSize: 20,
    lineHeight: 24,
  },
  tabLabel: {
    fontSize: 12,
    lineHeight: 16,
  },
});