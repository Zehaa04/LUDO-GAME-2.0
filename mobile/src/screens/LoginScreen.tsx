import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useStore } from '../store/store';
import { authService } from '../services/auth';
import { wsService } from '../services/ws';
import { colors } from '../theme/theme';

/**
 * LoginScreen
 * @remarks Keycloak Authentifizierung (kein Mock)
 * !!!: Backend muss Keycloak-Realm 'isep-01' mit Client 'backend' haben
 */
export function LoginScreen() {
  const navigation = useNavigation<any>();
  const { setAuth } = useStore();
  const [loading, setLoading] = useState(false);

  const handleKeycloakLogin = async () => {
    setLoading(true);
    try {
      const success = await authService.login();
      if (!success) throw new Error('Login failed');

      const token = authService.getAccessToken();
      const userId = authService.getUserId();
      if (!token || !userId) throw new Error('No token');

      setAuth({
        id: userId,
        name: 'Spieler',
        email: '',
        level: 1,
        wins: 0,
        xp: 0,
        gamesPlayed: 0,
        character: 'FOX',
      }, token);

      await wsService.connect(token);
      navigation.navigate('Tabs');
    } catch (error) {
      Alert.alert('Fehler', 'Login fehlgeschlagen');
    } finally {
      setLoading(false);
    }
  };

  const handleGuestLogin = () => {
    const mockUser = {
      id: 'guest-' + Date.now(),
      name: 'Gast_' + Math.floor(Math.random() * 1000),
      email: '',
      level: 1,
      wins: 0,
      xp: 0,
      gamesPlayed: 0,
      character: 'FOX',
    };
    setAuth(mockUser, 'guest-token');
    navigation.navigate('Tabs');
  };

  return (
    <LinearGradient colors={['#0d0e1a', '#161829', '#1e2140']} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Text style={{ fontSize: 60, marginBottom: 8 }}>🎲</Text>
          <Text style={{ fontSize: 52, fontWeight: '900', letterSpacing: 6, color: '#a855f7', marginBottom: 4 }}>LUDO</Text>
          <Text style={{ color: colors.text2, fontSize: 14, marginBottom: 40 }}>Hof University Game Server</Text>
          
          <View style={styles.card}>
            <LinearGradient colors={['#7c3aed', '#4f46e5']} style={styles.ssoButton}>
              <TouchableOpacity onPress={handleKeycloakLogin} disabled={loading} style={styles.ssoButtonInner}>
                {loading ? <ActivityIndicator color="white" /> : <Text style={styles.ssoButtonText}>→ Mit Hochschul-SSO anmelden</Text>}
              </TouchableOpacity>
            </LinearGradient>
            
            <Text style={styles.orText}>oder</Text>
            
            <TouchableOpacity onPress={handleGuestLogin} style={styles.guestButton}>
              <Text style={styles.guestButtonText}>👤 Als Gast spielen</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: 400, backgroundColor: 'rgba(30,33,64,0.95)', borderRadius: 20, padding: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  ssoButton: { borderRadius: 14, marginBottom: 16, overflow: 'hidden' },
  ssoButtonInner: { padding: 16, alignItems: 'center' },
  ssoButtonText: { color: 'white', fontWeight: '700', fontSize: 16 },
  orText: { color: colors.text3, textAlign: 'center', marginBottom: 16 },
  guestButton: { padding: 14, borderRadius: 14, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.1)', alignItems: 'center' },
  guestButtonText: { color: colors.text2, fontWeight: '600', fontSize: 15 },
});