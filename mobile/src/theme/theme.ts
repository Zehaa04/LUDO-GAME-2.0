export const colors = {
  bg: '#0d0e1a',
  bg2: '#161829',
  bg3: '#1e2140',
  purple: '#7c3aed',
  purpleL: '#9f67f8',
  text: '#f0f0ff',
  text2: '#9194b8',
  text3: '#555878',
} as const;

export const playerColors: Record<string, string> = {
  RED: '#EF4444',
  BLUE: '#3B82F6',
  GREEN: '#22C55E',
  YELLOW: '#EAB308',
};

export const charImages: Record<string, any> = {
  FOX: require('../assets/fuchs.jpg'),
  HARE: require('../assets/hase.jpg'),
  OWL: require('../assets/eule.jpg'),
  TURTLE: require('../assets/schildkroete.png'),
};