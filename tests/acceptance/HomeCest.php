<?php

class HomeCest
{
    public function homepageLoads(AcceptanceTester $I): void
    {
        $I->amOnPage('/');
        $I->waitForText('Welcome back', 10);
        $I->see('Continue as Guest');
    }

    public function loginJourneyNavigatesToLobby(AcceptanceTester $I): void
    {
        $I->amOnPage('/');
        $I->waitForText('Welcome back', 10);

        $I->click('Continue as Guest');

        $I->waitForText('Online Lobby', 10);
        $I->see('Create a lobby');
    }

    public function guestCreatesPrivateLobbyAndStartsGame(AcceptanceTester $I): void
    {
        $I->amOnPage('/');
        $I->waitForText('Welcome back', 10);
        $I->click('Continue as Guest');
        $I->waitForText('Online Lobby', 10);

        $I->click('Play');
        $I->waitForText('Choose how you want to start the next game.', 10);
        $I->click('Create Lobby');
        $I->waitForText('Choose players, level and generate a private invite code.', 10);
        $I->fillField('input[placeholder="Enter room name"]', 'E2E Private Lobby');
        $I->click('.level-choice-4');
        $I->click('//div[contains(@class, "create-room-modal")]//button[contains(., "Create Lobby")]');

        $I->waitForText('Admin Lobby', 10);
        $I->see('E2E Private Lobby');
        $I->see('1/4 players joined · Level 4');
        $I->see('Invite Code');
        $I->seeElement('button.start-game-btn[disabled]');

        $I->click('+ Add Bot');
        $I->waitForText('2/4 players joined · Level 4', 10);
        $I->click('Start Game');

        $I->waitForElementVisible('.premium-ludo-board', 10);
        $I->seeInCurrentUrl('/game');
        $I->seeElement('.game-controls-card');
        $I->seeElement('.compact-level-center');

        $I->click('Back to Lobby');
        $I->waitForText('Online Lobby', 10);
    }
}
