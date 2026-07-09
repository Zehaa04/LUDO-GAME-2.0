// Mock the uuid module for Jest
jest.mock('uuid', () => ({
  v4: jest.fn(() => 'test-uuid-v4-1234-5678-9012-345678901234'),
}));
