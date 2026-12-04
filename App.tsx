import { StatusBar } from 'expo-status-bar';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SoundSettingsProvider } from './src/audio/SoundSettingsProvider';
import { Phase3Game } from './src/game/phase3/Phase3Game';

export default function App() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SoundSettingsProvider>
        <StatusBar style="light" />
        <Phase3Game />
      </SoundSettingsProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
