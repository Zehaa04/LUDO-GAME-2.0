<?php

class HomeCest
{
    public function homepageLoads(AcceptanceTester $I): void
    {
        $I->amOnPage('/');
        $I->see('Ludo Game');
    }
}
