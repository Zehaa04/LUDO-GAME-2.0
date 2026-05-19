import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, Image, Dimensions, ActivityIndicator, Modal } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useStore } from '../store/store';
import { wsService } from '../services/ws';
import { colors, playerColors, charImages } from '../theme/theme';
import { BOARD_LAYOUT } from '../theme/boardLayout';

const { width, height } = Dimensions.get('window');
const BOARD_SIZE = Math.min(width - 24, height * 0.62);
const CELL = BOARD_SIZE / 15;

/**
 * BoardCell - Einzelfeld auf dem Ludo-Board
 */
function BoardCell({ cell, x, y }: { cell: any; x: number; y: number }) {
  const isRedLane = cell.type === 'redLane';
  const isGreenLane = cell.type === 'greenLane';
  const isYellowLane = cell.type === 'yellowLane';
  const isBlueLane = cell.type === 'blueLane';
  const isRedStart = cell.type === 'redStart';
  const isGreenStart = cell.type === 'greenStart';
  const isYellowStart = cell.type === 'yellowStart';
  const isBlueStart = cell.type === 'blueStart';
  const isLane = isRedLane || isGreenLane || isYellowLane || isBlueLane;
  const isStart = isRedStart || isGreenStart || isYellowStart || isBlueStart;

  const laneColor = isRedLane || isRedStart ? '#ef4444' :
                    isGreenLane || isGreenStart ? '#22c55e' :
                    isYellowLane || isYellowStart ? '#eab308' :
                    isBlueLane || isBlueStart ? '#3b82f6' : null;

  const homeColors: Record<string, string> = {
    redHome: '#ef4444', greenHome: '#22c55e', yellowHome: '#eab308', blueHome: '#3b82f6'
  };

  let bgColor = '#F3F4F6';
  if (cell.type === 'empty') bgColor = '#FFFFFF';
  else if (cell.type === 'center') bgColor = '#FFFFFF';
  else if (cell.type === 'path') bgColor = '#FFFFFF';
  else if (isLane) bgColor = '#FFFFFF';
  else if (cell.type === 'redHome') bgColor = homeColors.redHome;
  else if (cell.type === 'greenHome') bgColor = homeColors.greenHome;
  else if (cell.type === 'yellowHome') bgColor = homeColors.yellowHome;
  else if (cell.type === 'blueHome') bgColor = homeColors.blueHome;

  const isHome = cell.type === 'redHome' || cell.type === 'greenHome' || 
                 cell.type === 'yellowHome' || cell.type === 'blueHome';
  const textColor = isHome ? '#FFFFFF' : '#1F2937';

  return (
    <View style={{ width: CELL, height: CELL, backgroundColor: bgColor, borderWidth: isHome ? 0 : 0.5, borderColor: 'rgba(0,0,0,0.08)', alignItems: 'center', justifyContent: 'center' }}>
      {cell.avatar && !isLane && (
        <View style={{ width: CELL * 0.65, height: CELL * 0.65, borderRadius: CELL * 0.325, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#1F2937' }}>
          <Image source={charImages[cell.avatar]} style={{ width: CELL * 0.5, height: CELL * 0.5 }} resizeMode="contain" />
        </View>
      )}
      {(cell.type === 'path' || isLane || isStart) && !cell.avatar && (
        <View style={{ width: CELL * 0.65, height: CELL * 0.65, borderRadius: CELL * 0.325, backgroundColor: isLane || isStart ? laneColor : '#FFFFFF', borderWidth: 2, borderColor: '#1F2937', alignItems: 'center', justifyContent: 'center' }}>
          {cell.isStar && <Text style={{ fontSize: CELL * 0.35, fontWeight: '900', color: '#FBBF24' }}>★</Text>}
        </View>
      )}
      {cell.type === 'center' && (
        <View style={{ width: CELL * 0.8, height: CELL * 0.8, borderRadius: CELL * 0.4, backgroundColor: '#FEF3C7', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#1F2937' }}>
          <Text style={{ fontSize: CELL * 0.5 }}>👑</Text>
        </View>
      )}
    </View>
  );
}

/**
 * GameScreen - Hauptspiel-Bildschirm
 * @remarks WebSocket für Echtzeit-Updates
 * !!!: Backend muss ROLL_DICE, MOVE_PAWN über WebSocket verarbeiten
 * !!!: Backend muss movablePawns nach Würfelwurf berechnen
 */
export function GameScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute();
  const { gameId: routeGameId } = route.params as { gameId?: string };
  
  const { gameState, gameId, playerColor, movablePawns, lastDice, events, setGameState, setGame, setMovable, setLastDice, addEvent, clearGame } = useStore();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!routeGameId) { navigation.navigate('Start'); return; }
    setGame(routeGameId, playerColor || 'RED');
    wsService.send({ type: 'GET_GAME_STATE', gameId: routeGameId });
    
    const unsubState = wsService.on('GAME_STATE', (data) => { setGameState(data.gameState); setLoading(false); });
    const unsubDice = wsService.on('DICE_ROLLED', (data) => { setGameState(data.gameState); setLastDice(data.value); setMovable(data.movablePawns || []); });
    const unsubMove = wsService.on('PAWN_MOVED', (data) => { setGameState(data.gameState); setMovable([]); data.events?.forEach((e: any) => addEvent(e)); });
    const unsubOver = wsService.on('GAME_OVER', (data) => setGameState(data.gameState));
    
    return () => { unsubState(); unsubDice(); unsubMove(); unsubOver(); };
  }, [routeGameId]);

  const canRoll = gameState?.status === 'ACTIVE' && playerColor === gameState.currentTurn && !gameState.diceRolled;
  const handleRollDice = () => { if (canRoll) wsService.send({ type: 'ROLL_DICE', gameId }); };
  const handleMovePawn = (pawnId: string) => { wsService.send({ type: 'MOVE_PAWN', gameId, pawnId }); };

  if (loading || !gameState) {
    return (
      <LinearGradient colors={['#0f172a', '#1e293b']} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={colors.purple} />
      </LinearGradient>
    );
  }

  const diceEmoji = lastDice ? ['⚀','⚁','⚂','⚃','⚄','⚅'][lastDice - 1] : '🎲';
  const currentPlayer = gameState.players?.find((p: any) => p.color === gameState.currentTurn);

  return (
    <LinearGradient colors={['#0f172a', '#172b4d']} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingBottom: 20 }}>
          <View style={styles.topBar}>
            <View style={styles.turnInfo}>
              {currentPlayer && (
                <View style={[styles.avatar, { borderColor: playerColors[currentPlayer.color] }]}>
                  <Image source={charImages[currentPlayer.character]} style={styles.avatarImage} />
                </View>
              )}
              <View>
                <Text style={styles.turnLabel}>Am Zug</Text>
                <Text style={styles.turnName}>{currentPlayer?.name || '...'}</Text>
              </View>
            </View>
            <TouchableOpacity onPress={() => { clearGame(); navigation.navigate('Start'); }} style={styles.leaveButton}>
              <Text style={styles.leaveButtonText}>✕ Verlassen</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.boardWrapper}>
            <View style={styles.boardFrame}>
              <View style={[styles.boardGrid, { width: BOARD_SIZE, height: BOARD_SIZE }]}>
                {BOARD_LAYOUT.map((row, y) => (
                  <View key={y} style={{ flexDirection: 'row', height: CELL }}>
                    {row.map((cell, x) => <BoardCell key={`${x}-${y}`} cell={cell} x={x} y={y} />)}
                  </View>
                ))}
              </View>
            </View>
          </View>

          {movablePawns.length > 0 && (
            <View style={styles.movableHint}>
              <Text style={styles.movableHintText}>👆 {movablePawns.length} Figur(en) ziehbar</Text>
            </View>
          )}

          <View style={styles.diceContainer}>
            <TouchableOpacity onPress={handleRollDice} disabled={!canRoll} style={[styles.diceButton, canRoll ? styles.diceActive : styles.diceDisabled]}>
              <Text style={styles.diceEmoji}>{diceEmoji}</Text>
            </TouchableOpacity>
            <Text style={styles.diceHint}>{canRoll ? '✨ Würfeln!' : gameState.diceRolled ? 'Figur auswählen' : 'Warte...'}</Text>
          </View>

          <View style={styles.scoreContainer}>
            {gameState.players?.map((player: any) => (
              <View key={player.color} style={[styles.scoreCard, { borderLeftColor: playerColors[player.color] }]}>
                <Image source={charImages[player.character]} style={styles.scoreAvatar} />
                <View style={styles.scoreInfo}>
                  <Text style={styles.playerName}>{player.name}</Text>
                  <Text style={styles.playerStats}>Score: {player.score || 0} · XP: {player.xp || 0}</Text>
                </View>
                {player.color === gameState.currentTurn && (
                  <View style={styles.turnBadge}><Text style={styles.turnBadgeText}>TURN</Text></View>
                )}
              </View>
            ))}
          </View>

          {events.length > 0 && (
            <View style={styles.eventsContainer}>
              <Text style={styles.eventsTitle}>📢 Ereignisse</Text>
              {[...events].reverse().slice(0, 4).map((e, i) => <Text key={i} style={styles.eventText}>{e.message}</Text>)}
            </View>
          )}
        </ScrollView>

        {gameState.status === 'FINISHED' && (
          <Modal transparent animationType="fade">
            <View style={styles.modalOverlay}>
              <View style={styles.modalContent}>
                <Text style={styles.modalEmoji}>🏆</Text>
                <Text style={styles.modalTitle}>{gameState.winner === playerColor ? '🎉 Du gewinnst!' : 'Spiel beendet!'}</Text>
                <TouchableOpacity style={styles.modalButton} onPress={() => { clearGame(); navigation.navigate('Start'); }}>
                  <Text style={styles.modalButtonText}>Zurück zum Menü</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Modal>
        )}
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 12, backgroundColor: 'rgba(0,0,0,0.35)' },
  turnInfo: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 42, height: 42, borderRadius: 21, overflow: 'hidden', borderWidth: 2.5 },
  avatarImage: { width: '100%', height: '100%' },
  turnLabel: { fontSize: 10, color: '#94a3b8', textTransform: 'uppercase' },
  turnName: { fontWeight: '800', fontSize: 16, color: 'white' },
  leaveButton: { padding: 8, borderRadius: 8, backgroundColor: 'rgba(239,68,68,0.12)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)' },
  leaveButtonText: { color: '#ef4444', fontSize: 13, fontWeight: '600' },
  boardWrapper: { marginTop: 12, marginHorizontal: 12, alignItems: 'center' },
  boardFrame: { padding: 10, borderRadius: 28, borderWidth: 3, borderColor: '#d4af37', backgroundColor: '#e8ecf2', shadowColor: '#000', shadowOffset: { width: 0, height: 20 }, shadowOpacity: 0.55, shadowRadius: 40, elevation: 30 },
  boardGrid: { backgroundColor: '#FFFFFF', borderRadius: 20, overflow: 'hidden' },
  movableHint: { marginHorizontal: 16, marginTop: 12, padding: 10, backgroundColor: 'rgba(59,130,246,0.15)', borderRadius: 12, borderWidth: 1, borderColor: 'rgba(59,130,246,0.3)' },
  movableHintText: { color: '#60a5fa', textAlign: 'center', fontSize: 13, fontWeight: '600' },
  diceContainer: { alignItems: 'center', paddingVertical: 20 },
  diceButton: { width: 80, height: 80, borderRadius: 18, alignItems: 'center', justifyContent: 'center', shadowOffset: { width: 0, height: 8 }, shadowRadius: 16, elevation: 12, borderWidth: 1 },
  diceActive: { backgroundColor: '#1d4ed8', shadowColor: '#3b82f6', shadowOpacity: 0.55, borderColor: 'rgba(59,130,246,0.4)' },
  diceDisabled: { backgroundColor: '#334155', shadowColor: '#000', shadowOpacity: 0.2, borderColor: 'rgba(255,255,255,0.08)' },
  diceEmoji: { fontSize: 38 },
  diceHint: { color: '#94a3b8', fontSize: 12, marginTop: 10, fontWeight: '500' },
  scoreContainer: { marginHorizontal: 16, gap: 8 },
  scoreCard: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.06)', borderLeftWidth: 4, borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  scoreAvatar: { width: 46, height: 46, borderRadius: 23, marginRight: 12, borderWidth: 2 },
  scoreInfo: { flex: 1 },
  playerName: { color: 'white', fontSize: 15, fontWeight: '700' },
  playerStats: { color: '#94a3b8', fontSize: 12, marginTop: 1 },
  turnBadge: { backgroundColor: '#fbbf24', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10 },
  turnBadgeText: { color: '#0f172a', fontSize: 10, fontWeight: '800' },
  eventsContainer: { margin: 16, padding: 12, backgroundColor: 'rgba(0,0,0,0.4)', borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  eventsTitle: { color: '#94a3b8', fontSize: 11, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
  eventText: { color: '#f8fafc', fontSize: 12, paddingVertical: 2 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.88)', alignItems: 'center', justifyContent: 'center' },
  modalContent: { backgroundColor: '#1e293b', borderRadius: 28, padding: 36, width: '85%', borderWidth: 2, borderColor: '#d4af37', alignItems: 'center' },
  modalEmoji: { fontSize: 64 },
  modalTitle: { fontSize: 26, fontWeight: '900', color: '#f8fafc', textAlign: 'center', marginVertical: 14 },
  modalButton: { backgroundColor: '#3b82f6', padding: 16, borderRadius: 16, width: '100%', alignItems: 'center' },
  modalButtonText: { color: 'white', fontWeight: '700', fontSize: 16 },
});