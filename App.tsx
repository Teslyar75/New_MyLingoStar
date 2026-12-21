import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { AuthProvider, useAuth } from './src/auth/AuthContext';
import { AppStateProvider, useAppState } from './src/context/AppStateContext';
import { LessonBasketProvider } from './src/context/LessonBasketContext';
import { LanguageProvider } from './src/i18n/LanguageContext';
import type { BasketStackParams, FrequencyStackParams, PathStackParams, RootTabs } from './src/navigation/types';
import { BasketHomeScreen, TaskDetailScreen } from './src/screens/BasketScreens';
import { FrequencyHomeScreen, FrequencySetScreen } from './src/screens/FrequencyScreens';
import { LessonPathScreen } from './src/screens/LessonPathScreen';
import { LevelPathScreen } from './src/screens/LevelPathScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { SetPathScreen } from './src/screens/SetPathScreen';
import { TeacherLessonBasketScreen } from './src/screens/TeacherLessonBasketScreen';
import { WordCardPathScreen } from './src/screens/WordCardPathScreen';
import { colors, useSkin } from './src/theme';
import { SkinProvider } from './src/theme/SkinContext';

const Tab = createBottomTabNavigator<RootTabs>();
const PathStack = createNativeStackNavigator<PathStackParams>();
const FreqStack = createNativeStackNavigator<FrequencyStackParams>();
const BasketStack = createNativeStackNavigator<BasketStackParams>();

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
      <FreqStack.Screen name="FrequencyHome" component={FrequencyHomeScreen} />
      <FreqStack.Screen name="FrequencySet" component={FrequencySetScreen} />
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
      <BasketStack.Screen name="WordCardPath" component={WordCardPathScreen} />
    </BasketStack.Navigator>
  );
}

function TabIcon({ glyph }: { glyph: string }) {
  return <Text style={{ fontSize: 20 }}>{glyph}</Text>;
}

function MainTabs() {
  const { skin } = useSkin();
  const { pilot } = useAuth();
  const teacher = !!(pilot?.is_teacher || pilot?.is_developer);
  return (
    <Tab.Navigator
      key={skin.id}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.line },
        tabBarLabelStyle: { fontSize: 13, fontWeight: '600' },
      }}
    >
      <Tab.Screen name="PathTab" component={PathNavigator} options={{ title: 'Путь', tabBarIcon: () => <TabIcon glyph="🛤️" /> }} />
      <Tab.Screen name="FrequencyTab" component={FrequencyNavigator} options={{ title: 'Частота', tabBarIcon: () => <TabIcon glyph="🔢" /> }} />
      <Tab.Screen
        name="BasketTab"
        component={BasketNavigator}
        options={{ title: teacher ? 'Корзина ДЗ' : 'Задания', tabBarIcon: () => <TabIcon glyph="🧺" /> }}
      />
      <Tab.Screen name="Profile" component={ProfileScreen} options={{ title: 'Профиль', tabBarIcon: () => <TabIcon glyph="👤" /> }} />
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
  return (
    <SafeAreaProvider>
      <SkinProvider>
        <AuthProvider>
          <LanguageProvider>
            <AppStateProvider>
              <LessonBasketProvider>
                <Root />
              </LessonBasketProvider>
            </AppStateProvider>
          </LanguageProvider>
        </AuthProvider>
        <AppStatusBar />
      </SkinProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
});
