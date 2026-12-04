Feature: Signing in and out of the web application
  As a person with an account on the web application
  I want to sign in and out, and get back in when I forget my password
  So that only I use my account

  Scenario: A user signs in and out
    Given the web application has a user "reader@example.com"
    And I am signed in to the web application as "reader@example.com"
    Then the web application should list the "note" "The harbour walk"
    And the web application's session cookies should be safe for its scheme
    When I sign out of the web application
    Then I should be signed out of the web application
    And the web application should have sent no request outside its address

  Scenario: A wrong password is refused
    Given the web application has a user "reader@example.com"
    When I try to sign in to the web application as "reader@example.com" with a wrong password
    Then the web application should say "Try another email address or password."
    And I should be signed out of the web application

  Scenario: A forgotten password is reset by mail, once
    Given the web application has a user "reader@example.com"
    When I ask the web application to reset the password of "reader@example.com"
    Then the web application should say "Password reset instructions sent"
    And the web application should have mailed "reader@example.com" a password reset link
    When I follow the password reset link and choose a new password
    Then the web application should say "Password has been reset."
    And the password reset link should be refused by the web application
    And I am signed in to the web application as "reader@example.com"
