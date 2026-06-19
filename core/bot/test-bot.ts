#!/usr/bin/env ts-node
/**
 * Standalone test script for the bot.
 * Run with: npx ts-node bot/test-bot.ts
 */

import { BotTester } from "./BotTester";

async function main() {
  const tester = new BotTester();
  await tester.runAllTests();
}

main().catch(console.error);
