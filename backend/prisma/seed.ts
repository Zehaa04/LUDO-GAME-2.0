import { PrismaClient as MainPrismaClient } from '@prisma/client-main'
import { PrismaClient as GamePrismaClient } from '@prisma/client-game'

const mainDb = new MainPrismaClient()
const gameDb = new GamePrismaClient()

async function main() {

  // ── Players ──────────────────────────────────────────────
  const alice = await mainDb.player.upsert({
    where:  { nickname: 'alice' },
    update: {},                          
    create: {
      id:       'a1a1a1a1-0000-0000-0000-000000000001',
      nickname: 'alice',
    }
  })

  const bob = await mainDb.player.upsert({
    where:  { nickname: 'bob' },
    update: {},                          
    create: {
      id:       'b2b2b2b2-0000-0000-0000-000000000002',
      nickname: 'bob',
    }
  })

  const carol = await mainDb.player.upsert({
    where:  { nickname: 'carol' },
    update: {},                          
    create: {
      id:       'c3c3c3c3-0000-0000-0000-000000000003',
      nickname: 'carol',
    }
  })

  const denny = await mainDb.player.upsert({  
    where:  { nickname: 'denny' },
    update: {},                               
    create: {
      id:       'd4d4d4d4-0000-0000-0000-000000000004',  
      nickname: 'denny',
    }
  })

  const emma = await mainDb.player.upsert({  
    where:  { nickname: 'emma' },
    update: {},                               
    create: {
      id:       'e5e5e5e5-0000-0000-0000-000000000005',  
      nickname: 'emma',
    }
  })

  const felicity = await mainDb.player.upsert({  
    where:  { nickname: 'felicity' },
    update: {},                               
    create: {
      id:       'f6f6f6f6-0000-0000-0000-000000000006',  
      nickname: 'felicity',
    }
  })

  const grace = await mainDb.player.upsert({  
    where:  { nickname: 'grace' },
    update: {},                               
    create: {
      id:       'a7a7a7a7-0000-0000-0000-000000000007',  
      nickname: 'grace',
    }
  })


  console.log('--- Players created:', alice.nickname, bob.nickname, carol.nickname, denny.nickname)  // FIX: was dp1/dp2/dp3/dp4

  // ── Lobby ─────────────────────────────────────────────────
  const lobby = await mainDb.lobby.upsert({
    where:  { lobbyCode: 'ABCDE' },
    update: {},                                                     
    create: {
      id:        'eeeeeeee-0000-0000-0000-000000000001',
      lobbyCode: 'ABCDE',
      lobbyMode: 'Online',
    }
  })

  console.log('--- Lobby created:', lobby.lobbyCode)

  // ── Players → Lobby ───────────────────────────────────────
  await mainDb.playerLobby.createMany({
    skipDuplicates: true,
    data: [
      { playerId: alice.id, lobbyId: lobby.id, host: true  },
      { playerId: bob.id,   lobbyId: lobby.id, host: false },
      { playerId: carol.id, lobbyId: lobby.id, host: false },
      { playerId: denny.id, lobbyId: lobby.id, host: false },
    ]
  })

  console.log('--- Players joined lobby ---')

  // ── Game ──────────────────────────────────────────────────
  const game = await mainDb.game.upsert({
    where:  { id: 'f0f0f0f0-0000-0000-0000-000000000001' },
    update: {},
    create: {
      id:         'f0f0f0f0-0000-0000-0000-000000000001',
      gameFormat: 'Individual',
      gameStatus: 'InProgress',
      level:      1,              
      mode:       'Online',
      initialState: {             
        pawns: {
          Fox:      [-1,-1,-1,-1],
          Owl:      [-1,-1,-1,-1],
          Tortoise: [-1,-1,-1,-1],
          Hare:     [-1,-1,-1,-1]
        }
      },
    }
  })

  console.log('--- Game created:', game.id)

  // ── Players → Game ────────────────────────────────────────
  await mainDb.playerGame.createMany({
    skipDuplicates: true,
    data: [
      { playerId: alice.id, gameId: game.id, playedAs: 'Fox',      won: false },
      { playerId: bob.id,   gameId: game.id, playedAs: 'Owl',      won: false },
      { playerId: carol.id, gameId: game.id, playedAs: 'Tortoise', won: false },
      { playerId: denny.id, gameId: game.id, playedAs: 'Hare',     won: false },  
    ]
  })

  console.log('--- Players assigned to game ---')

  // ── Stats ─────────────────────────────────────────────────
  await mainDb.statsPlayer.createMany({
    skipDuplicates: true,
    data: [
      { playerId: alice.id, gameFormat: 'Individual', level: 1, mode: 'Online', wins: 5, losses: 2, score: 340, xp: 120 },
      { playerId: bob.id,   gameFormat: 'Individual', level: 1, mode: 'Online', wins: 3, losses: 4, score: 210, xp: 80  },
      { playerId: carol.id, gameFormat: 'Individual', level: 1, mode: 'Online', wins: 7, losses: 1, score: 490, xp: 200 },
      { playerId: denny.id, gameFormat: 'Individual', level: 1, mode: 'Online', wins: 2, losses: 2, score: 200, xp: 100 }, 
      { playerId: emma.id, gameFormat: 'Individual', level: 1, mode: 'Online', wins: 3, losses: 1, score: 500, xp: 90 }, 
      { playerId: felicity.id, gameFormat: 'Individual', level: 1, mode: 'Online', wins: 0, losses: 2, score: 100, xp: 50 },
      { playerId: grace.id, gameFormat: 'Individual', level: 1, mode: 'Online', wins: 1, losses: 3, score: 50, xp: 10}, 
    ]
  })

  console.log('--- Stats created ---')

  // ── Game State snapshots (game DB) ────────────────────────
  await gameDb.gameState.createMany({
    skipDuplicates: true,
    data: [
      {
        gameId:   game.id,
        serialNo: 1,
        gameState: {
          currentTurn: alice.nickname,   
          event:       'dice_roll',
          outcome:     '5',
          pawns: { Fox: [-1,-1,-1,-1], Owl: [-1,-1,-1,-1], Tortoise: [-1,-1,-1,-1], Hare: [-1,-1,-1,-1] },
          message:     'alice rolled a 5'
        }
      },
      {
        gameId:   game.id,
        serialNo: 2,
        gameState: {
          currentTurn: bob.nickname,     
          event:       'dice_roll',
          outcome:     '4',
          pawns: { Fox: [-1,-1,-1,-1], Owl: [-1,-1,-1,-1], Tortoise: [-1,-1,-1,-1], Hare: [-1,-1,-1,-1] },
          message:     'bob rolled a 4'
        }
      },
      {
        gameId:   game.id,
        serialNo: 3,
        gameState: {
          currentTurn: carol.nickname,   
          event:       'dice_roll',
          outcome:     '1',
          pawns: { Fox: [-1,-1,-1,-1], Owl: [-1,-1,-1,-1], Tortoise: [-1,-1,-1,-1], Hare: [-1,-1,-1,-1] },
          message:     'carol rolled a 1'
        }
      },
      {
        gameId:   game.id,
        serialNo: 4,
        gameState: {
          currentTurn: denny.nickname,   
          event:       'dice_roll',
          outcome:     '5',
          pawns: { Fox: [-1,-1,-1,-1], Owl: [-1,-1,-1,-1], Tortoise: [-1,-1,-1,-1], Hare: [-1,-1,-1,-1] },
          message:     'denny rolled a 5'
        }
      },
    ]
  })

  console.log('--- Game state snapshots created ---')
}

main()
  .catch((e) => { console.error('--- Seed failed:', e); process.exit(1) })
  .finally(async () => {
    await mainDb.$disconnect()
    await gameDb.$disconnect()
  })
