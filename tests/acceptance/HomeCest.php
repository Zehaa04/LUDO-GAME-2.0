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
}
