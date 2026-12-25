import { useFonts } from 'expo-font';
import { useKeepAwake } from 'expo-keep-awake';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { Globe } from './src/Globe';

const HINT = Platform.OS === 'web' ? 'Tap it.  Spin it.  Hold it.  Press space.' : 'Tap it.  Spin it.  Hold it.  Shake it.';
const EASE = Easing.inOut(Easing.ease);

export default function App() {
  useKeepAwake();
  const [fonts] = useFonts({ Marcellus: require('./assets/Marcellus-Regular.ttf') });
  const [error, setError] = useState<string>();
  const [ready, setReady] = useState(false);
  const curtain = useSharedValue(1);
  const hint = useSharedValue(0);
  const curtainLook = useAnimatedStyle(() => ({ opacity: curtain.value }));
  const hintLook = useAnimatedStyle(() => ({ opacity: hint.value }));
  const plays = useRef(0);
  const { width, height } = useWindowDimensions();

  useEffect(() => {
    if (!ready) return;
    curtain.value = withTiming(0, { duration: 1400, easing: EASE });
    hint.value = withDelay(1600, withTiming(0.62, { duration: 1200, easing: EASE }));
  }, [ready]);

  const played = () => {
    if (++plays.current === 3) hint.value = withTiming(0, { duration: 900, easing: EASE });
  };

  return (
    <View style={styles.root}>
      <StatusBar hidden />
      <Globe onReady={() => setReady(true)} onPlay={played} onError={setError} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.curtain, curtainLook]} />
      {fonts && !error && <Animated.Text pointerEvents="none" style={[styles.hint, { bottom: width > height ? 20 : 58 }, hintLook]}>{HINT}</Animated.Text>}
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#05060c', overflow: 'hidden' },
  curtain: { backgroundColor: '#05060c' },
  hint: { position: 'absolute', width: '100%', textAlign: 'center', color: '#f3e6cf', fontFamily: 'Marcellus', fontSize: 16 },
  error: { position: 'absolute', top: '45%', width: '100%', textAlign: 'center', color: '#f3e6cf', padding: 24, fontSize: 16 },
});
