export enum PlayerColor {
    Red = 'Red',
    Blue = 'Blue',
    Green = 'Green',
    Yellow = 'Yellow',
    Alien = 'Alien',
    Magician = 'Magician',
    Robot = 'Robot',
    Ghost = 'Ghost',
    Fox = 'Fox',
    Hare = 'Hare',
    Owl = 'Owl',
    Tortoise = 'Tortoise',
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
    Online = 'Online',
    Offline = 'Offline',
}

export enum GameFormat {
  Individual = 'Individual',
  OneVOne    =  '1v1',
  OneVTeam   =   '1vteam',
  TeamVTeam      = 'teamvteam',
  OneVAI         = '1vAI',
  OneVAITeam     = '1vAI_team',
  TeamVAITeam    = 'teamvAI_team'
}
