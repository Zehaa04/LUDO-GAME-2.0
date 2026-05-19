import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, Alert } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useStore } from '../store/store';
import { getGames, createGame } from '../services/api';
import { wsService } from '../services/ws';
import { Game } from '../types/game.types';

/**
 * LobbyScreen
 * @remarks REST API für Game-Liste, WebSocket zum Beitreten
 * !!!: Backend muss GET /api/games (nur LOBBY-Status) und POST /api/games bereitstellen
 */
export function LobbyScreen() {
  const navigation = useNavigation<any>();
  const { user, setGameState, setGame } = useStore();
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const loadGames = async () => {
    try {
      setLoading(true);
      const list = await getGames();
      setGames(list);
    } catch (error) {
      Alert.alert('Fehler', 'Games konnten nicht geladen werden');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateGame = async () => {
    try {
      setCreating(true);
      const newGame = await createGame();
      wsService.send({ type: 'JOIN_GAME', gameId: newGame.id });
      setGame(newGame.id, 'RED');
      navigation.navigate('Game', { gameId: newGame.id });
    } catch (error) {
      Alert.alert('Fehler', 'Spiel konnte nicht erstellt werden');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinGame = (gameId: string) => {
    wsService.send({ type: 'JOIN_GAME', gameId });
    setGame(gameId, 'RED');
    navigation.navigate('Game', { gameId });
  };

  useEffect(() => {
    loadGames();
    const unsub = wsService.on('GAME_STATE', (data) => {
      if (data.gameState) setGameState(data.gameState);
    });
    return () => unsub();
  }, []);

  return (
    <LinearGradient colors={['#0f172a', '#1e293b', '#334155']} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>Game Lobby</Text>
              <Text style={styles.subtitle}>Willkommen, {user?.name || 'Spieler'}!</Text>
            </View>
            <TouchableOpacity onPress={handleCreateGame} disabled={creating} style={[styles.createButton, creating && styles.createButtonDisabled]}>
              <Text style={styles.createButtonText}>{creating ? 'Erstelle...' : '+ Neues Spiel'}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.listContainer}>
            <Text style={styles.sectionTitle}>Aktive Spiele</Text>
            {loading ? (
              <Text style={styles.emptyText}>Lade...</Text>
            ) : games.length === 0 ? (
              <Text style={styles.emptyText}>Keine Spiele. Erstelle das erste!</Text>
            ) : (
              games.map((game) => (
                <View key={game.id} style={styles.gameCard}>
                  <View>
                    <Text style={styles.gameId}>ID: {game.id.slice(0, 8)}...</Text>
                    <Text style={styles.gameStatus}>Level: {game.level} · {game.mode}</Text>
                  </View>
                  <TouchableOpacity onPress={() => handleJoinGame(game.id)} style={styles.joinButton}>
                    <Text style={styles.joinButtonText}>Beitreten</Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 12 },
  title: { fontSize: 32, fontWeight: '700', color: '#F8FAFC' },
  subtitle: { fontSize: 14, color: '#94A3B8', marginTop: 4 },
  createButton: { backgroundColor: '#3B82F6', paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12 },
  createButtonDisabled: { backgroundColor: '#64748B' },
  createButtonText: { color: 'white', fontWeight: '600', fontSize: 14 },
  listContainer: { backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 20, padding: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  sectionTitle: { fontSize: 18, fontWeight: '600', color: '#CBD5E1', marginBottom: 16 },
  gameCard: { backgroundColor: 'rgba(15,23,42,0.8)', borderRadius: 16, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, borderWidth: 1, borderColor: '#334155' },
  gameId: { color: '#F8FAFC', fontWeight: '600', marginBottom: 4 },
  gameStatus: { color: '#94A3B8', fontSize: 12 },
  joinButton: { backgroundColor: '#22C55E', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10 },
  joinButtonText: { color: 'white', fontWeight: '600', fontSize: 13 },
  emptyText: { color: '#94A3B8', textAlign: 'center', padding: 32 },
});