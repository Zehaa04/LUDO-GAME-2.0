export enum PlayerColor {
    Red = 'red',
    Blue = 'blue',
    Green = 'green',
    Yellow = 'yellow',
    Alien = 'alien',
    Magician = 'magician',
    Robot = 'robot',
    Ghost = 'ghost',
    Fox = 'fox',
    Hare = 'hare',
    Owl = 'owl',
    Tortoise = 'tortoise',
}

export enum TileType {
    Home = 'home',
    Track = 'track',
    Safe = 'safe',
    Column = 'column',
    Finish = 'finish',
}

export enum FigureState {
    Home = 'home',
    Tile = 'tile',
    Finish = 'finish',
}

export enum Mode {
    Online = 'online',
    Offline = 'offline',
}

export enum GameFormat {
  Individual = 'individual',
  OneVOne    =  '1v1', 
  OneVTeam   =   '1vteam',
  TeamVTeam      = 'teamvteam',
  OneVAI         = '1vAI',
  OneVAITeam     = '1vAI_team',
  TeamVAITeam    = 'teamvAI_team'
}
