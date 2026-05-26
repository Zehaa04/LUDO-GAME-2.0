<?php

class HomeCest
{
    public function homepageLoads(AcceptanceTester $I): void
    {
        $I->amOnPage('/');
        $I->waitForText('Ludo Login', 10);
        $I->see('Ludo Login');
    }

    public function loginJourneyNavigatesToLobby(AcceptanceTester $I): void
    {
        $I->amOnPage('/');
        $I->waitForText('Ludo Login', 10);

        $I->click('Login');
        // Alert timing differs across browsers/runs. Try to close it if present.
        for ($i = 0; $i < 3; $i++) {
            try {
                $I->acceptPopup();
                break;
            } catch (\Exception $e) {
                $I->wait(1);
            }
        }

        $I->waitForText('Game Lobby', 10);
        $I->see('Game Lobby');
    }
}
