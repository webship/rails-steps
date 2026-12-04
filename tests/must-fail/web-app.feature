# Each scenario fails at its last step by design. What a scenario makes (a user, a note, a mail), it removes at its end.
@must-fail
Feature: The web application, asserted wrong
  Each scenario asserts something about the web application that is not true, at its last step.

  Scenario: A user the scenario did not make
    Fails with: The scenario has made no user "nobody@example.com".
    Given the web application has a user "reader@example.com"
    Then I am signed in to the web application as "nobody@example.com"

  Scenario: Signed in, taken for signed out
    Fails with: The web application still lets the browser in
    Given the web application has a user "reader@example.com"
    And I am signed in to the web application as "reader@example.com"
    Then I should be signed out of the web application

  Scenario: A note that is not there
    Fails with: The web application lists no note "The missing note"
    Given the web application has a user "reader@example.com"
    And I am signed in to the web application as "reader@example.com"
    Then the web application should list the "note" "The missing note"

  Scenario: A note that is there, taken for gone
    Fails with: The web application still lists the note "The harbour walk".
    Given the web application has a user "reader@example.com"
    And I am signed in to the web application as "reader@example.com"
    Then the web application should not list the "note" "The harbour walk"

  Scenario: Another notice
    Fails with: The web application does not say "Note was successfully destroyed."
    Given the web application has a user "reader@example.com"
    And I am signed in to the web application as "reader@example.com"
    When I create a "note" in the web application with:
      | Title | A note of the must-fail run |
    Then the web application should say "Note was successfully destroyed."

  Scenario: Another error
    Fails with: The web application's errors do not say "Body can't be blank"
    Given the web application has a user "reader@example.com"
    And I am signed in to the web application as "reader@example.com"
    When I try to create a "note" in the web application with:
      | Title |  |
    Then the web application should show the error "Body can't be blank"

  Scenario: A refused note, taken for a kept one
    Fails with: The web application answered the note's form with 302, not 422: it took the record.
    Given the web application has a user "reader@example.com"
    And I am signed in to the web application as "reader@example.com"
    When I try to create a "note" in the web application with:
      | Title | A note the app keeps |

  Scenario: A form with its token, taken for a forged one
    Fails with: The web application answered POST /up without its CSRF token with
    Then the web application should refuse a "POST /up" without its CSRF token

  Scenario: A mail never asked for
    Fails with: The web application's mail catcher holds no mail to "reader@example.com" since the reset was asked.
    Given the web application has a user "reader@example.com"
    Then the web application should have mailed "reader@example.com" a password reset link

  Scenario: A used link, taken for a fresh one
    Fails with: The web application shows no new-password form at the reset link.
    Given the web application has a user "reader@example.com"
    When I ask the web application to reset the password of "reader@example.com"
    And the web application should have mailed "reader@example.com" a password reset link
    And I follow the password reset link and choose a new password
    Then I follow the password reset link and choose a new password

  @unreachable
  Scenario: An app that does not answer, the secrets kept out of the failure
    Fails with: The web application's health check did not answer
    Then the web application's health check should answer 200
