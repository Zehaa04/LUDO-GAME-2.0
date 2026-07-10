<?php

use Facebook\WebDriver\Remote\DesiredCapabilities;
use Facebook\WebDriver\Remote\RemoteWebDriver;
use Facebook\WebDriver\WebDriverExpectedCondition;
use Facebook\WebDriver\WebDriverBy;
use Facebook\WebDriver\WebDriverWait;

final class TwoGuestLobbyCest
{
    public function twoGuestsJoinAndStartTheSameLobby(AcceptanceTester $I): void
    {
        $seleniumUrl = getenv('SELENIUM_URL') ?: 'http://selenium:4444/wd/hub';
        $secondGuest = RemoteWebDriver::create($seleniumUrl, DesiredCapabilities::chrome());

        try {
            $I->amOnPage('/');
            $I->waitForText('Welcome back', 10);
            $I->click('Continue as Guest');
            $I->waitForText('Online Lobby', 10);
            $I->click('Play');
            $I->click('Create Lobby');
            $I->fillField('input[placeholder="Enter room name"]', 'Two Guest E2E Lobby');
            $I->click('//div[contains(@class, "create-room-modal")]//button[contains(., "Create Lobby")]');
            $I->waitForText('Admin Lobby', 10);

            $inviteCode = $I->grabTextFrom('.invite-code-box strong');
            $I->see('1/4 players joined');

            $secondGuest->get('http://frontend:5173/');
            $secondWait = new WebDriverWait($secondGuest, 10);
            $secondWait->until(
                WebDriverExpectedCondition::presenceOfElementLocated(
                    WebDriverBy::xpath("//*[contains(normalize-space(), 'Welcome back')]")
                )
            );
            $secondGuest->findElement(
                WebDriverBy::xpath("//button[contains(normalize-space(), 'Continue as Guest')]")
            )->click();
            $secondWait->until(
                WebDriverExpectedCondition::presenceOfElementLocated(
                    WebDriverBy::xpath("//*[contains(normalize-space(), 'Online Lobby')]")
                )
            );

            $secondGuest->findElement(WebDriverBy::id('join-code'))->sendKeys($inviteCode);
            $secondGuest->findElement(
                WebDriverBy::xpath("//button[contains(normalize-space(), 'Join')]")
            )->click();
            $secondWait->until(
                WebDriverExpectedCondition::presenceOfElementLocated(
                    WebDriverBy::xpath("//*[contains(normalize-space(), 'Joined lobby')]")
                )
            );

            $I->waitForText('2/4 players joined', 10);

            $secondGuest->findElement(
                WebDriverBy::xpath("//button[contains(normalize-space(), 'Start Game')]")
            )->click();
            $secondWait->until(
                WebDriverExpectedCondition::presenceOfElementLocated(
                    WebDriverBy::xpath("//*[contains(normalize-space(), 'Only the lobby admin can start')]")
                )
            );

            $I->click('Start Game');
            $I->waitForElementVisible('.premium-ludo-board', 10);
            $I->seeInCurrentUrl('/game');
            $secondWait->until(
                WebDriverExpectedCondition::presenceOfElementLocated(
                    WebDriverBy::cssSelector('.premium-ludo-board')
                )
            );
        } finally {
            $secondGuest->quit();
        }
    }
}
