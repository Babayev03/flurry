import { useFonts } from 'expo-font';
import { useKeepAwake } from 'expo-keep-awake';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Globe } from './src/Globe';

const HINT = Platform.OS === 'web' ? 'Tap it.  Spin it.  Hold it.  Press space.' : 'Tap it.  Spin it.  Hold it.  Shake it.';

export default function App() {
  useKeepAwake();
  const [fonts] = useFonts({ Marcellus: require('./assets/Marcellus-Regular.ttf') });
  const [error, setError] = useState<string>();
  const [ready, setReady] = useState(false);
  const curtain = useRef(new Animated.Value(1)).current;
  const hint = useRef(new Animated.Value(0)).current;
  const plays = useRef(0);
  const { width, height } = useWindowDimensions();

  useEffect(() => {
    if (!ready) return;
    Animated.timing(curtain, { toValue: 0, duration: 1400, useNativeDriver: true }).start();
    Animated.timing(hint, { toValue: 0.62, duration: 1200, delay: 1600, useNativeDriver: true }).start();
  }, [ready]);

  const played = () => {
    if (++plays.current === 3) Animated.timing(hint, { toValue: 0, duration: 900, useNativeDriver: true }).start();
  };

  return (
    <View style={styles.root}>
      <StatusBar hidden />
      <Globe onReady={() => setReady(true)} onPlay={played} onError={setError} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.curtain, { opacity: curtain }]} />
      {fonts && !error && <Animated.Text pointerEvents="none" style={[styles.hint, { opacity: hint, bottom: width > height ? 20 : 58 }]}>{HINT}</Animated.Text>}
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
